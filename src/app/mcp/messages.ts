/**
 * Mensajes que consume el endpoint MCP.
 *
 * El endpoint no traduce copy propio: lee las mismas secciones de
 * `messages/{locale}.json` que usan la landing, `/llms.txt` y el JSON-LD, para
 * que las herramientas no publiquen una versión distinta de los servicios, las
 * plataformas, el diagnóstico o el proceso.
 */

import es from "../../../messages/es.json";
import en from "../../../messages/en.json";
import type { ServiceContent } from "../services/catalog";

export const MCP_LOCALES = ["es", "en"] as const;

export type McpLocale = (typeof MCP_LOCALES)[number];

export interface McpDiagnosticRow {
  label: string;
  value: string;
}

export interface McpProcessStep {
  title: string;
  description: string;
}

/** Subconjunto de los mensajes que necesitan las tres herramientas. */
export interface McpMessages {
  services: {
    craft: { services: ServiceContent[] };
    talent: { services: ServiceContent[] };
    detail: { ctaDescription: string };
  };
  integrations: { platforms: string[] };
  diagnostic: { label: string; rows: McpDiagnosticRow[] };
  process: { label: string; steps: McpProcessStep[] };
}

const MESSAGES: Record<McpLocale, McpMessages> = { es, en };

export function getMcpMessages(locale: McpLocale): McpMessages {
  return MESSAGES[locale];
}
