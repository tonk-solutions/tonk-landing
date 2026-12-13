// @vitest-environment node

/**
 * Prueba el endpoint real: importa el default export de la Netlify Function y
 * le manda Requests JSON-RPC como lo haría un cliente MCP. Cubre el handshake
 * en las dos versiones de protocolo que soporta el SDK, la superficie de tres
 * herramientas de solo lectura y las guardas HTTP antes del handler.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WHATSAPP_URL } from "../../constants";
import { MCP_MAX_BODY_BYTES, fetchMcp } from "../server";
import type {
  EstimarAlcanceResultado,
  ListarServiciosResultado,
  PlataformasSoportadasResultado,
} from "../tools";

const URL_MCP = "https://tonksolutions.com.ar/mcp";
const CABECERAS_JSON = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};

/**
 * La función de Netlify vive en un `.mts` que el `tsconfig` del repo no puede
 * importar sin cambiar la configuración global, y no se cambia la
 * configuración por un test. Su declaración (path público y cableado al
 * handler que se prueba acá) se verifica leyendo el archivo.
 */
const FUNCION_MCP = new URL(
  "../../../../netlify/functions/mcp.mts",
  import.meta.url,
);

interface RespuestaJsonRpc {
  jsonrpc: string;
  id: number;
  result?: {
    protocolVersion?: string;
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
  it("se monta en /mcp", () => {
    const fuente = readFileSync(FUNCION_MCP, "utf8");

    expect(fuente).toMatch(/path:\s*["']\/mcp["']/);
    expect(fuente).toMatch(/\bfetchMcp\b/);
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
    const { datos } = await llamarHerramienta("plataformas_soportadas", {
      plataforma: "SAP",
    });
    const resultado = datos as PlataformasSoportadasResultado;

    expect(resultado.consulta?.listada).toBe(false);
    expect(resultado.consulta?.mensaje).toMatch(/no está en la lista/);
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
