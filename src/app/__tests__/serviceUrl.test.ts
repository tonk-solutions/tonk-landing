// @vitest-environment node

/**
 * `serviceUrl` es la única fuente de la URL canónica de un servicio. La usan la
 * metadata de la página, `/llms.txt`, el JSON-LD, el sitemap y el endpoint MCP,
 * así que este test fija el formato absoluto para los dos locales.
 */

import { describe, expect, it } from "vitest";
import { SITE_URL } from "../constants";
import { SERVICES_CATALOG, serviceUrl } from "../services/catalog";

describe("serviceUrl", () => {
  it.each(["es", "en"])("arma la URL absoluta del detalle en %s", (locale) => {
    expect(serviceUrl(locale, "applied-ai")).toBe(
      `${SITE_URL}/${locale}/services/applied-ai`,
    );
  });

  it("cubre todos los slugs publicados", () => {
    for (const entrada of SERVICES_CATALOG) {
      expect(serviceUrl("es", entrada.slug)).toBe(
        `${SITE_URL}/es/services/${entrada.slug}`,
      );
    }
  });
});
