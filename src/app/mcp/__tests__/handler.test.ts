// @vitest-environment node

/**
 * Prueba el endpoint real: importa el default export de la Netlify Function y
 * le manda Requests JSON-RPC como lo haría un cliente MCP. Cubre el handshake
 * en las dos versiones de protocolo que soporta el SDK, la superficie de tres
 * herramientas de solo lectura y las guardas HTTP antes del handler.
 */

import { describe, expect, it } from "vitest";
import { MCP_PATH, MCP_URL, WHATSAPP_URL } from "../../constants";
// La función de Netlify vive en un `.mts`; se importa como `.mjs` porque es el
// especificador que TypeScript resuelve a `.mts` con `moduleResolution:
// "bundler"` sin habilitar `allowImportingTsExtensions`, y que Vite resuelve en
// vitest. Así el test verifica la función real, no una copia de su código.
import mcpFunction, { config } from "../../../../netlify/functions/mcp.mjs";
import messages from "../../../../messages/es.json";
import { MCP_MAX_BODY_BYTES, fetchMcp } from "../server";
import type {
  EstimarAlcanceResultado,
  ListarServiciosResultado,
  PlataformasSoportadasResultado,
} from "../tools";

const URL_MCP = MCP_URL;
const CABECERAS_JSON = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};

interface RespuestaJsonRpc {
  jsonrpc: string;
  id: number;
  result?: {
    protocolVersion?: string;
    serverInfo?: { name?: string; version?: string };
    tools?: Array<{
      name: string;
      annotations?: {
        readOnlyHint?: boolean;
        destructiveHint?: boolean;
        idempotentHint?: boolean;
        openWorldHint?: boolean;
      };
    }>;
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  error?: { code: number; message: string };
}

async function decodificar(response: Response): Promise<RespuestaJsonRpc> {
  const texto = await response.text();
  const tipo = response.headers.get("content-type") ?? "";

  if (tipo.includes("text/event-stream")) {
    const lineas = texto
      .split(/\r?\n/)
      .filter((linea) => linea.startsWith("data: "))
      .map((linea) => linea.slice("data: ".length));
    const ultima = lineas.at(-1);
    if (!ultima) throw new Error(`Respuesta SSE sin data: ${texto}`);
    return JSON.parse(ultima) as RespuestaJsonRpc;
  }

  return JSON.parse(texto) as RespuestaJsonRpc;
}

function solicitud(cuerpo: unknown, headers: Record<string, string> = {}) {
  return new Request(URL_MCP, {
    method: "POST",
    headers: { ...CABECERAS_JSON, ...headers },
    body: JSON.stringify(cuerpo),
  });
}

async function llamarHerramienta(
  name: string,
  arguments_: Record<string, unknown>,
) {
  const response = await fetchMcp(
    solicitud({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name, arguments: arguments_ },
    }),
  );

  expect(response.status).toBe(200);
  const cuerpo = await decodificar(response);
  expect(cuerpo.error).toBeUndefined();
  expect(cuerpo.result?.isError).not.toBe(true);

  const texto = cuerpo.result?.content?.[0]?.text;
  if (typeof texto !== "string") throw new Error("La herramienta no devolvió texto");

  return {
    structured: cuerpo.result?.structuredContent,
    datos: JSON.parse(texto) as unknown,
  };
}

describe("endpoint MCP", () => {
  it("se monta en /mcp", async () => {
    // Netlify extrae `config` por análisis estático: el literal del módulo y la
    // constante compartida podrían separarse sin que nada falle en runtime.
    expect(config.path).toBe("/mcp");
    expect(config.path).toBe(MCP_PATH);

    const response = await mcpFunction(
      solicitud({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "tonk-test", version: "1.0.0" },
        },
      }),
    );

    expect(response.status).toBe(200);
    const cuerpo = await decodificar(response);
    expect(cuerpo.error).toBeUndefined();
    expect(cuerpo.result?.serverInfo?.name).toBe("tonk-solutions");

    const get = await mcpFunction(new Request(URL_MCP, { method: "GET" }));
    expect(get.status).toBe(405);
  });

  it.each(["2025-11-25", "2025-06-18"])(
    "negocia el protocolo %s en initialize",
    async (protocolVersion) => {
      const response = await fetchMcp(
        solicitud({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion,
            capabilities: {},
            clientInfo: { name: "tonk-test", version: "1.0.0" },
          },
        }),
      );

      expect(response.status).toBe(200);
      const cuerpo = await decodificar(response);
      expect(cuerpo.error).toBeUndefined();
      expect(cuerpo.result?.protocolVersion).toBe(protocolVersion);
    },
  );

  it("publica exactamente tres herramientas de solo lectura", async () => {
    const response = await fetchMcp(
      solicitud({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    );

    expect(response.status).toBe(200);
    const cuerpo = await decodificar(response);
    const herramientas = cuerpo.result?.tools ?? [];

    expect(herramientas.map((herramienta) => herramienta.name).sort()).toEqual([
      "estimar_alcance",
      "listar_servicios",
      "plataformas_soportadas",
    ]);

    for (const herramienta of herramientas) {
      expect(herramienta.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      });
    }
  });

  it("publica las mismas herramientas que el copy de /llms.txt", async () => {
    const response = await fetchMcp(
      solicitud({ jsonrpc: "2.0", id: 12, method: "tools/list" }),
    );

    expect(response.status).toBe(200);
    const cuerpo = await decodificar(response);
    const nombres = (cuerpo.result?.tools ?? [])
      .map((herramienta) => herramienta.name)
      .sort();

    // El copy de la sección MCP en messages es texto propio; este cruce evita
    // que un rename en el endpoint deje a /llms.txt publicando un nombre viejo.
    expect(nombres).toEqual(
      messages.llms.mcp.tools.map((herramienta) => herramienta.name).sort(),
    );
  });

  it("ejecuta listar_servicios", async () => {
    const { datos, structured } = await llamarHerramienta("listar_servicios", {
      locale: "en",
    });
    const resultado = datos as ListarServiciosResultado;

    expect(resultado.servicios).toHaveLength(7);
    expect(
      resultado.servicios.every((servicio) => servicio.url.includes("/en/services/")),
    ).toBe(true);
    expect(resultado.contacto.whatsapp).toBe(WHATSAPP_URL);
    expect(structured).toBeTruthy();
  });

  it("ejecuta plataformas_soportadas y no inventa soporte para SAP", async () => {
    const { datos, structured } = await llamarHerramienta(
      "plataformas_soportadas",
      { plataforma: "SAP" },
    );
    const resultado = datos as PlataformasSoportadasResultado;

    expect(resultado.consulta?.listada).toBe(false);
    expect(resultado.consulta?.mensaje).toMatch(/no está en la lista/);
    expect(resultado.no_verificadas).toEqual(["SAP"]);
    expect(structured?.no_verificadas).toEqual(["SAP"]);
    expect(resultado.contacto.whatsapp).toBe(WHATSAPP_URL);
  });

  it("ejecuta estimar_alcance y siempre devuelve el próximo paso", async () => {
    const { datos, structured } = await llamarHerramienta("estimar_alcance", {
      descripcion: "¿cuánto cuesta integrar Salesforce con mi ERP?",
    });
    const resultado = datos as EstimarAlcanceResultado;

    expect(resultado.servicios_relevantes.map((servicio) => servicio.slug)).toContain(
      "enterprise-integrations",
    );
    expect(resultado.diagnostico).not.toBeNull();
    expect(resultado.casos.publicados).toBe(false);
    expect(resultado.proximo_paso.whatsapp).toBe(WHATSAPP_URL);
    expect(structured).toBeTruthy();
  });

  it("rechaza una entrada de herramienta demasiado larga como error de validación", async () => {
    const response = await fetchMcp(
      solicitud({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "estimar_alcance",
          arguments: { descripcion: "a".repeat(2001) },
        },
      }),
    );

    expect(response.status).toBe(200);
    const cuerpo = await decodificar(response);
    expect(cuerpo.result?.isError).toBe(true);
    expect(cuerpo.result?.content?.[0]?.text).toMatch(/2000/);
  });

  it("rechaza con 413 un body mayor a 16 KB usando content-length", async () => {
    const payload = {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: {
        name: "estimar_alcance",
        arguments: { descripcion: "a".repeat(20_000) },
      },
    };
    const cuerpo = JSON.stringify(payload);

    // Un `Request` de la Fetch API no declara `content-length` por sí solo:
    // como un cliente HTTP real, el test lo declara para ejercitar la guarda
    // barata, que responde el contrato JSON propio sin leer el stream.
    const request = new Request(URL_MCP, {
      method: "POST",
      headers: {
        ...CABECERAS_JSON,
        "content-length": String(new TextEncoder().encode(cuerpo).byteLength),
      },
      body: cuerpo,
    });

    const response = await fetchMcp(request);

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toEqual({
      error: "payload_too_large",
      max_bytes: MCP_MAX_BODY_BYTES,
    });
  });

  it("rechaza con 413 un body grande en streaming aunque no declare content-length", async () => {
    const bytes = new TextEncoder().encode(
      "x".repeat(MCP_MAX_BODY_BYTES + 1),
    );
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
    const request = new Request(URL_MCP, {
      method: "POST",
      headers: CABECERAS_JSON,
      body: stream,
      duplex: "half",
    } as RequestInit & { duplex: "half" });

    expect(request.headers.get("content-length")).toBeNull();

    // Sin `content-length` el corte por tamaño lo aplica el SDK con
    // `maxRequestBodySize`: 413 antes de parsear el JSON-RPC.
    const response = await fetchMcp(request);

    expect(response.status).toBe(413);
    expect(response.headers.get("content-type")).toContain("application/json");
  });

  it.each(["GET", "DELETE"])("responde 405 a %s", async (method) => {
    const response = await fetchMcp(new Request(URL_MCP, { method }));

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });

  it("rechaza un Origin que no está permitido", async () => {
    const response = await fetchMcp(
      solicitud(
        { jsonrpc: "2.0", id: 6, method: "tools/list" },
        { origin: "https://evil.example" },
      ),
    );

    expect(response.status).toBe(403);
  });
});

/**
 * Validación de `Origin` (spec MCP Streamable HTTP 2025-11-25: el servidor
 * MUST validar `Origin` para frenar DNS rebinding).
 *
 * El SDK compara solo el hostname (`new URL(origin).hostname` contra la
 * allowlist), así que un subdominio no listado, un dominio que solo contiene el
 * nombre del proveedor o un puerto distinto no pasan. Un Origin presente pero
 * imposible de parsear —incluido el literal `null` que manda un iframe con
 * sandbox— también se rechaza. Sin Origin el SDK deja pasar: los clientes que no
 * son navegadores no lo mandan, y los conectores remotos de Claude, ChatGPT y
 * Cursor hablan servidor a servidor.
 */
describe("validación de Origin", () => {
  function initialize(origin?: string) {
    return solicitud(
      {
        jsonrpc: "2.0",
        id: 7,
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "tonk-test", version: "1.0.0" },
        },
      },
      origin === undefined ? {} : { origin },
    );
  }

  function origenRechazado(cuerpo: RespuestaJsonRpc, mensaje: RegExp) {
    expect(cuerpo.jsonrpc).toBe("2.0");
    expect(cuerpo.id).toBeNull();
    expect(cuerpo.error?.code).toBe(-32000);
    expect(cuerpo.error?.message).toMatch(mensaje);
  }

  it("acepta un initialize sin Origin", async () => {
    const request = initialize();
    expect(request.headers.get("origin")).toBeNull();

    const response = await fetchMcp(request);

    expect(response.status).toBe(200);
    const cuerpo = await decodificar(response);
    expect(cuerpo.error).toBeUndefined();
    expect(cuerpo.result?.serverInfo?.name).toBe("tonk-solutions");
  });

  it.each([
    ["sitio de producción", "https://tonksolutions.com.ar"],
    ["www del sitio", "https://www.tonksolutions.com.ar"],
    ["localhost con puerto", "http://localhost:3000"],
    ["127.0.0.1 con puerto", "http://127.0.0.1:8888"],
    ["IPv6 de loopback", "http://[::1]:6274"],
    ["Claude web", "https://claude.ai"],
    ["Claude web con www", "https://www.claude.ai"],
    ["Claude dominio principal", "https://claude.com"],
    ["ChatGPT", "https://chatgpt.com"],
    ["ChatGPT heredado", "https://chat.openai.com"],
    ["Cursor", "https://cursor.com"],
    // El SDK compara hostname, no esquema: cualquier esquema con un hostname
    // permitido pasa. No es un agujero real (un navegador no manda un Origin
    // `ftp://` en un fetch a https), pero queda fijado para que un cambio de
    // SDK se note.
    ["un esquema no web con hostname permitido", "ftp://claude.ai"],
  ])("acepta el Origin del %s en initialize", async (_caso, origin) => {
    const response = await fetchMcp(initialize(origin));

    expect(response.status).toBe(200);
    const cuerpo = await decodificar(response);
    expect(cuerpo.error).toBeUndefined();
    expect(cuerpo.result?.protocolVersion).toBe("2025-11-25");
  });

  it.each([
    ["un dominio cualquiera", "https://evil.example"],
    ["un subdominio que arranca con un proveedor permitido", "https://claude.ai.evil.example"],
    ["el dominio propio usado como subdominio", "http://tonksolutions.com.ar.evil.example"],
    ["un dominio que solo contiene el nombre del proveedor", "https://notclaude.ai"],
  ])("rechaza con 403 %s", async (_caso, origin) => {
    const response = await fetchMcp(
      solicitud({ jsonrpc: "2.0", id: 8, method: "tools/list" }, { origin }),
    );

    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toContain("application/json");
    origenRechazado(await decodificar(response), /^Invalid Origin/);
  });

  it("rechaza el Origin `null` de un iframe con sandbox", async () => {
    const response = await fetchMcp(
      solicitud({ jsonrpc: "2.0", id: 9, method: "tools/list" }, { origin: "null" }),
    );

    // `null` es un Origin de navegador (contexto opaco), no un cliente sin
    // Origin: se rechaza con el error de Origin inválido del SDK.
    expect(response.status).toBe(403);
    origenRechazado(await decodificar(response), /^Invalid Origin header/);
  });
});

/**
 * Recorrido de cliente sobre HTTP con un `fetch` inyectado que enruta a
 * `fetchMcp`: initialize → notifications/initialized → tools/list.
 *
 * El cliente oficial del SDK (`@modelcontextprotocol/client`) no está instalado
 * en este repo —solo `@modelcontextprotocol/server` y
 * `@modelcontextprotocol/core`, que trae esquemas Zod— y no se agregan
 * dependencias para un test, así que este helper hace el mismo recorrido
 * JSON-RPC a mano. Cuando el paquete oficial esté disponible, este bloque se
 * reemplaza por `Client` + `StreamableHTTPClientTransport` sin tocar el endpoint.
 */
interface PasoCliente {
  status: number;
  cuerpo: RespuestaJsonRpc;
}

async function recorrerConCliente(
  fetchInyectado: (url: string, init: RequestInit) => Promise<Response>,
  cabeceras: Record<string, string> = {},
) {
  const enviar = async (cuerpo: unknown): Promise<PasoCliente> => {
    const response = await fetchInyectado(URL_MCP, {
      method: "POST",
      headers: { ...CABECERAS_JSON, ...cabeceras },
      body: JSON.stringify(cuerpo),
    });

    return { status: response.status, cuerpo: await decodificar(response) };
  };

  const initialize = await enviar({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "tonk-cliente", version: "1.0.0" },
    },
  });

  // Notificación del handshake: no lleva id ni respuesta JSON-RPC.
  const notificacion = await fetchInyectado(URL_MCP, {
    method: "POST",
    headers: { ...CABECERAS_JSON, ...cabeceras },
    body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
  });

  const herramientas = await enviar({ jsonrpc: "2.0", id: 2, method: "tools/list" });

  return { initialize, notificacion, herramientas };
}

describe("cliente MCP contra fetchMcp", () => {
  const fetchInyectado = (url: string, init: RequestInit) =>
    fetchMcp(new Request(url, init));

  it.each([
    ["sin Origin", {}],
    ["con Origin propio de un cliente conocido", { origin: "https://claude.ai" }],
    ["con Origin del sitio", { origin: "https://tonksolutions.com.ar" }],
  ])("completa el handshake y lista las herramientas %s", async (_caso, cabeceras) => {
    const { initialize, notificacion, herramientas } = await recorrerConCliente(
      fetchInyectado,
      cabeceras,
    );

    expect(initialize.status).toBe(200);
    expect(initialize.cuerpo.error).toBeUndefined();
    expect(initialize.cuerpo.result?.serverInfo?.name).toBe("tonk-solutions");
    expect(notificacion.status).toBeLessThan(300);

    expect(herramientas.status).toBe(200);
    expect(herramientas.cuerpo.error).toBeUndefined();
    expect(
      herramientas.cuerpo.result?.tools?.map((herramienta) => herramienta.name).sort(),
    ).toEqual(["estimar_alcance", "listar_servicios", "plataformas_soportadas"]);
  });

  it("recibe el 403 del endpoint cuando manda un Origin ajeno", async () => {
    const { initialize } = await recorrerConCliente(fetchInyectado, {
      origin: "https://evil.example",
    });

    expect(initialize.status).toBe(403);
    expect(initialize.cuerpo.error?.message).toMatch(/^Invalid Origin/);
  });
});
