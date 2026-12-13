/**
 * Servidor MCP de solo lectura.
 *
 * `createMcpHandler` devuelve un `{ fetch }` web-standard y llama a la factory
 * una vez por request: cada intercambio estrena `McpServer`, así no hay estado
 * entre clientes. El SDK 2.5.x sirve la era 2025 (`initialize`, con
 * `2025-11-25` y `2025-06-18` entre las versiones soportadas) y la era 2026
 * desde la misma entrada.
 *
 * Antes de delegar se aplican las guardas del endpoint: solo POST, Origin del
 * sitio, localhost y orígenes web de clientes MCP conocidos, y un cuerpo máximo
 * de 16 KB. El tope real lo aplica el SDK con `maxRequestBodySize` (declarado o
 * en streaming); la guarda propia solo cubre el caso barato de
 * `content-length` declarado.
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
 * Dominios web oficiales de cada proveedor: `claude.ai` y `claude.com` son de
 * Anthropic (la app web y el sitio de documentación/corporativo), `chatgpt.com`
 * y `chat.openai.com` de OpenAI, y `cursor.com` de Anysphere.
 *
 * No son evidencia de que esos clientes manden `Origin`: la documentación de
 * los tres no publica el valor y sus conectores remotos se conectan servidor a
 * servidor. Se permiten por compatibilidad preventiva, para no responder 403 si
 * alguno llega desde su web. La protección contra navegadores ajenos se
 * mantiene: el allowlist sigue acotando qué páginas pueden hacer un `fetch`
 * cross-origin, y cualquier hostname fuera de la lista sigue recibiendo 403.
 */
const ORIGENES_CLIENTES_CONOCIDOS = [
  // Anthropic: app web (claude.ai) y sitio de documentación (claude.com).
  "claude.ai",
  "www.claude.ai",
  "claude.com",
  // OpenAI.
  "chatgpt.com",
  "chat.openai.com",
  // Anysphere.
  "cursor.com",
];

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
 * Origin sí se valida: el spec de Streamable HTTP (2025-11-25) exige que el
 * servidor valide `Origin` en toda conexión entrante para frenar DNS rebinding,
 * y `originValidationResponse` del SDK lo hace comparando **solo hostnames**
 * (`new URL(origin).hostname` contra esta allowlist). Sin `Origin` el SDK deja
 * pasar: los clientes que no son navegadores no lo mandan. Un `Origin` presente
 * que no se puede parsear —incluido el literal `null` que manda un iframe con
 * sandbox, que es un Origin de navegador— o cuyo hostname no está en la lista se
 * rechaza con un 403 JSON-RPC. La comparación es por hostname exacto, no por
 * sufijo: `claude.ai.evil.example` y `notclaude.ai` no pasan.
 *
 * Qué se permite y por qué: el sitio propio, localhost (MCP Inspector y pruebas
 * locales) y los dominios web oficiales de los proveedores de los tres clientes
 * que se documentan como conectores remotos —Anthropic, OpenAI y
 * Anysphere—, por compatibilidad preventiva y no porque haya evidencia de que
 * manden `Origin`. La razón de validar es acotar el uso desde una página de
 * terceros en el navegador de un visitante (un `fetch` cross-origin manda
 * `Origin`); no protege datos, porque acá no hay auth ni escrituras.
 *
 * Por qué no se amplía más: la documentación oficial no publica el valor de
 * `Origin` de esos conectores. Anthropic dice que los conectores remotos se
 * conectan desde su infraestructura (servidor a servidor, no desde el navegador)
 * y lista "Strict Origin-header validation" entre las causas comunes de timeouts
 * en `initialize`; OpenAI y Cursor documentan el conector remoto sin publicar
 * `Origin`. Por eso se mantiene la validación (el spec la exige), se deja pasar
 * sin Origin y se permiten los dominios web oficiales de esos proveedores por
 * compatibilidad preventiva. Si un conector legítimo recibiera un 403 real por
 * mandar un `Origin` que no está acá, la corrección consistente con esa razón
 * —endpoint público, sin estado, sin auth y de solo lectura— es quitar esta
 * validación, no seguir ampliando el allowlist.
 *
 * Fuentes: https://claude.com/docs/connectors/building/testing ,
 * https://support.claude.com/en/articles/11175166 ,
 * https://developers.openai.com/api/docs/guides/custom-mcp-server ,
 * https://cursor.com/docs/mcp
 */
const ORIGENES_PERMITIDOS = [
  "tonksolutions.com.ar",
  "www.tonksolutions.com.ar",
  ...localhostAllowedOrigins(),
  ...ORIGENES_CLIENTES_CONOCIDOS,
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
          "Devuelve las plataformas publicadas con las que Tonk Solutions integra. Si se pasa plataforma, indica si figura en la lista, sin distinguir mayúsculas ni acentos. Si no figura, lo dice explícitamente, devuelve el nombre consultado en el campo no_verificadas (presente solo cuando hay alguna consulta no reconocida) y deriva a contacto: no se asume soporte.",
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
