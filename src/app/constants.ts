export const SITE_URL = "https://tonksolutions.com.ar";
/**
 * Ruta pública del endpoint MCP. La función `netlify/functions/mcp.mts` usa el
 * literal "/mcp" (Netlify lo extrae por análisis estático y no lee este
 * módulo); este valor queda acoplado a ese literal por un test en
 * `handler.test.ts`.
 */
export const MCP_PATH = "/mcp";
export const MCP_URL = `${SITE_URL}${MCP_PATH}`;
/** Página de empresa ya publicada en el JSON-LD. No es un perfil personal. */
export const COMPANY_LINKEDIN_URL = "https://www.linkedin.com/company/tonk-solutions";
export const SITE_NAME = "Tonk Solutions";
export const CONTACT_EMAIL = "contact@tonksolutions.com.ar";
export const CONTACT_PHONE = "+54-9-11-2390-8349";
export const WHATSAPP_URL = "https://wa.me/5491123908349";
