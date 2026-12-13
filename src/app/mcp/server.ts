/**
 * Servidor MCP de solo lectura.
 *
 * `createMcpHandler` devuelve un `{ fetch }` web-standard y llama a la factory
 * una vez por request: cada intercambio estrena `McpServer`, así no hay estado
 * entre clientes. El SDK 2.5.x sirve la era 2025 (`initialize`, con
 * `2025-11-25` y `2025-06-18` entre las versiones soportadas) y la era 2026
 * desde la misma entrada.
 *
 * Antes de delegar se aplican las guardas del endpoint: solo POST, Origin de
 * producción/localhost y un cuerpo máximo de 16 KB. El tope real lo aplica el
 * SDK con `maxRequestBodySize` (declarado o en streaming); la guarda propia
 * solo cubre el caso barato de `content-length` declarado.
 */

import {
  McpServer,
  createMcpHandler,
  localhostAllowedOrigins,
  originValidationResponse,
} from "@modelcontextprotocol/server";
import {
  estimarAlcanceInputSchema,
  listarServiciosInputSchema,
  plataformasSoportadasInputSchema,
} from "./schemas";
import { estimarAlcance, listarServicios, plataformasSoportadas } from "./tools";

/** Límite duro del cuerpo HTTP, aplicado antes de mirar el JSON-RPC. */
export const MCP_MAX_BODY_BYTES = 16 * 1024;

/**
 * Host: a propósito no se valida.
 *
 * Los deploy previews y branch deploys de Netlify usan un hostname distinto por
 * build (`deploy-preview-<n>--<sitio>.netlify.app`), y
 * `hostHeaderValidationResponse` solo compara hostnames exactos: no hay
 * wildcard. Un allowlist que dejara afuera los previews rompería la prueba del
 * endpoint en cada PR. El riesgo de DNS rebinding aplica a servidores locales
 * con capacidades privilegiadas; acá el endpoint es público, sin estado, sin
 * auth, sin credenciales y de solo lectura, así que un Host forjado no alcanza
 * nada que no alcance un POST normal.
 *
 * Origin sí se valida: es barato y no afecta a los clientes MCP que no son
 * navegadores, porque esos no mandan `Origin`. Localhost queda permitido para
 * herramientas de desarrollo (por ejemplo MCP Inspector). La razón de
 * validarlo es acotar el uso desde una página de terceros en el navegador de
 * un visitante (un `fetch` cross-origin manda `Origin`); no protege datos,
 * porque acá no hay auth ni escrituras. Si un conector legítimo recibiera un
 * 403 por mandar su propio `Origin`, la corrección consistente con esa razón
 * —endpoint público, sin estado y de solo lectura— es quitar esta validación,
 * no ampliar el allowlist.
 */
const ORIGENES_PERMITIDOS = [
  "tonksolutions.com.ar",
  "www.tonksolutions.com.ar",
  ...localhostAllowedOrigins(),
];

const ANOTACIONES_SOLO_LECTURA = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

function resultadoHerramienta<T extends object>(datos: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(datos, null, 2) }],
    structuredContent: { ...datos },
  };
}

const handler = createMcpHandler(
  () => {
    const server = new McpServer({ name: "tonk-solutions", version: "1.0.0" });

    server.registerTool(
      "listar_servicios",
      {
        title: "Listar servicios",
        description:
          "Lista los servicios publicados de Tonk Solutions con slug, línea (craft o talent), título, descripción y URL de detalle. Incluye el contacto de WhatsApp y email. Solo lectura.",
        inputSchema: listarServiciosInputSchema,
        annotations: ANOTACIONES_SOLO_LECTURA,
      },
      async ({ locale, linea }) =>
        resultadoHerramienta(listarServicios(locale ?? "es", linea)),
    );

    server.registerTool(
      "plataformas_soportadas",
      {
        title: "Plataformas soportadas",
        description:
          "Devuelve las plataformas publicadas con las que Tonk Solutions integra. Si se pasa plataforma, indica si figura en la lista, sin distinguir mayúsculas ni acentos. Si no figura, lo dice explícitamente y deriva a contacto: no se asume soporte.",
        inputSchema: plataformasSoportadasInputSchema,
        annotations: ANOTACIONES_SOLO_LECTURA,
      },
      async ({ locale, plataforma }) =>
        resultadoHerramienta(plataformasSoportadas(locale ?? "es", plataforma)),
    );

    server.registerTool(
      "estimar_alcance",
      {
        title: "Estimar alcance",
        description:
          "Estimación orientativa y determinista del alcance a partir de una descripción y plataformas declaradas. Devuelve servicios relevantes del catálogo, plataformas listadas y no listadas, criterios publicados y el próximo paso por WhatsApp. No es un presupuesto ni un plazo y no inventa cifras, casos ni soporte.",
        inputSchema: estimarAlcanceInputSchema,
        annotations: ANOTACIONES_SOLO_LECTURA,
      },
      async ({ descripcion, plataformas, locale }) =>
        resultadoHerramienta(
          estimarAlcance({ descripcion, plataformas, locale: locale ?? "es" }),
        ),
    );

    return server;
  },
  // El SDK corta el cuerpo declarado (`content-length`) y el que llega por
  // streaming con 413 antes de parsear nada. La guarda de `fetchMcp` existe
  // solo para conservar el contrato JSON propio en el caso declarado.
  { maxRequestBodySize: MCP_MAX_BODY_BYTES },
);

function metodoNoPermitido(): Response {
  return new Response(
    JSON.stringify({ error: "method_not_allowed", allowed: ["POST"] }),
    {
      status: 405,
      headers: {
        "content-type": "application/json; charset=utf-8",
        allow: "POST",
      },
    },
  );
}

function cuerpoDemasiadoGrande(): Response {
  return new Response(
    JSON.stringify({ error: "payload_too_large", max_bytes: MCP_MAX_BODY_BYTES }),
    {
      status: 413,
      headers: { "content-type": "application/json; charset=utf-8" },
    },
  );
}

/**
 * Guarda barata: si el cliente ya declara un cuerpo sobre el límite, se
 * responde el contrato JSON propio sin leer el stream. Un cuerpo grande que no
 * declara `content-length` lo corta el SDK (`maxRequestBodySize`) con su 413
 * JSON-RPC, porque ahí hace falta consumir el stream para saber el tamaño.
 */
function declaraCuerpoDemasiadoGrande(request: Request): boolean {
  const declarado = request.headers.get("content-length");
  if (declarado === null) return false;

  const bytes = Number(declarado);
  return Number.isFinite(bytes) && bytes > MCP_MAX_BODY_BYTES;
}

/** Cara web-standard que monta la función de Netlify y consumen los tests. */
export async function fetchMcp(request: Request): Promise<Response> {
  if (request.method !== "POST") return metodoNoPermitido();

  const origenRechazado = originValidationResponse(request, ORIGENES_PERMITIDOS);
  if (origenRechazado) return origenRechazado;

  if (declaraCuerpoDemasiadoGrande(request)) return cuerpoDemasiadoGrande();

  return handler.fetch(request);
}
