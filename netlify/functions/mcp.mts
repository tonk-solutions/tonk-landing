/**
 * Netlify Function v2: monta el endpoint MCP en `POST /mcp`.
 *
 * Es una capa fina a propósito. La importación es relativa y sin alias `@/`
 * porque Netlify empaqueta la función con esbuild sin la resolución de paths
 * del tsconfig de Next.js.
 *
 * El proxy de next-intl (`src/proxy.ts`) solo matchea `/` y
 * `/(es|en)/:path*`, así que `/mcp` no compite con ninguna ruta de la landing.
 */

import type { Config } from "@netlify/functions";
import { fetchMcp } from "../../src/app/mcp/server";

async function mcpFunction(request: Request): Promise<Response> {
  return fetchMcp(request);
}

export default mcpFunction;

// Netlify extrae `config` por análisis estático en build time, no ejecutando el
// módulo: solo resuelve literales. Un identificador (`MCP_PATH`) deja
// `path: undefined` sin error ni warning y la ruta `/mcp` deja de publicarse.
// El literal es obligatorio; `handler.test.ts` acopla el valor a `MCP_PATH`.
export const config: Config = { path: "/mcp" };
