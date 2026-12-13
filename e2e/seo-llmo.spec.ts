import { expect, test, type Page } from "@playwright/test";
import { MCP_URL } from "../src/app/constants";

/**
 * Superficies SEO/LLMO servidas (spec S7 de `odd/tasks/seo-llmo-landing.md`): se
 * verifica el HTML y los archivos que recibe un crawler o un modelo, no lo que
 * arma el componente en memoria.
 */
const SITE_URL = "https://tonksolutions.com.ar";

interface JsonLdNode {
  "@type": string;
  "@id"?: string;
  [key: string]: unknown;
}

async function readGraph(page: Page, id: string) {
  const raw = await page.locator(`script#${id}`).textContent();
  expect(raw).toBeTruthy();

  return JSON.parse(raw as string) as { "@graph": JsonLdNode[] };
}

function typesOf(graph: { "@graph": JsonLdNode[] }): string[] {
  return graph["@graph"].map((node) => node["@type"]);
}

test.describe("head y datos estructurados", () => {
  test("la home publica canonical y hreflang con x-default", async ({ page }) => {
    await page.goto("/es");

    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      `${SITE_URL}/es`
    );

    for (const [hreflang, path] of [
      ["es", "/es"],
      ["en", "/en"],
      ["x-default", "/es"],
    ]) {
      await expect(
        page.locator(`link[rel="alternate"][hreflang="${hreflang}"]`)
      ).toHaveAttribute("href", `${SITE_URL}${path}`);
    }
  });

  test("la imagen social declarada existe y responde 200", async ({ page }) => {
    await page.goto("/es");

    const ogImage = await page.locator('meta[property="og:image"]').getAttribute("content");
    expect(ogImage?.startsWith(SITE_URL)).toBe(true);
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute(
      "content",
      /Tonk/,
    );

    // Ruta relativa a propósito: con la URL absoluta Playwright ignora
    // `use.baseURL` y el 200 lo daría producción, no el build de esta ronda.
    const { pathname, search } = new URL(ogImage as string);
    const response = await page.request.get(`${pathname}${search}`);
    expect(response.status()).toBe(200);
  });

  test("la home publica Organization, WebSite, servicios y los tres founders", async ({ page }) => {
    await page.goto("/es");

    const graph = await readGraph(page, "structured-data");
    const types = typesOf(graph);
    expect(types).toContain("Organization");
    expect(types).toContain("WebSite");
    expect(types).toContain("ItemList");

    // Los founders van inline en la Organization, no como nodos sueltos del grafo.
    const organization = graph["@graph"].find((node) => node["@type"] === "Organization");
    const founders = organization?.founder as Array<{ "@type": string }> | undefined;

    expect(founders).toHaveLength(3);
    expect(founders?.every((person) => person["@type"] === "Person")).toBe(true);
    expect(organization?.email).toBe("contact@tonksolutions.com.ar");

    const homePage = typesOf(await readGraph(page, "structured-data-home"));
    expect(homePage).toContain("WebPage");
  });

  test("el detalle de servicio publica Service y breadcrumb", async ({ page }) => {
    await page.goto("/es/services/enterprise-integrations");

    const types = typesOf(await readGraph(page, "structured-data-service"));
    expect(types).toEqual(expect.arrayContaining(["WebPage", "Service", "BreadcrumbList"]));

    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      `${SITE_URL}/es/services/enterprise-integrations`
    );
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute(
      "href",
      `${SITE_URL}/es/services/enterprise-integrations`
    );
  });

  test("el detalle no pierde la metadata social del layout", async ({ page }) => {
    // Next reemplaza el objeto `openGraph` entero: si la página lo declara a mano
    // en vez de con `buildOpenGraph`, estos tags desaparecen sin que nada falle.
    await page.goto("/es/services/enterprise-integrations");

    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute(
      "content",
      "es_AR"
    );
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
      "content",
      "Tonk Solutions"
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      `${SITE_URL}/es/opengraph-image`
    );
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute(
      "content",
      "Integraciones Enterprise en LatAm"
    );
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      "content",
      "summary_large_image"
    );
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute(
      "content",
      `${SITE_URL}/es/opengraph-image`
    );
  });
});

test.describe("artefactos para modelos y crawlers", () => {
  test("llms.txt se sirve como texto plano con el índice curado", async ({ request }) => {
    const response = await request.get("/llms.txt");

    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/plain");

    const body = await response.text();
    expect(body.startsWith("# Tonk Solutions")).toBe(true);
    expect(body).toContain("## Servicios");
    expect(body).toContain(`${SITE_URL}/es/services/enterprise-integrations`);
    // El endpoint MCP se descubre desde el archivo curado (TL-47).
    expect(body).toContain(MCP_URL);
    expect(body).toContain("Streamable HTTP");
  });

  test("llms-full.txt se sirve como texto plano con el contenido completo", async ({
    request,
  }) => {
    const response = await request.get("/llms-full.txt");

    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/plain");

    const body = await response.text();
    expect(body).toContain("## Equipo");
    expect(body).toContain("## Contacto");
    expect(body).toContain(MCP_URL);
  });

  test("robots.txt declara a los crawlers de IA sin bloquear rutas", async ({ request }) => {
    const response = await request.get("/robots.txt");

    expect(response.status()).toBe(200);

    const body = await response.text();
    for (const crawler of ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]) {
      expect(body).toContain(`User-Agent: ${crawler}`);
    }

    expect(body).not.toContain("Disallow: /");
    expect(body).toContain("Sitemap:");
  });

  test("el Link HTTP de x-default coincide con el hreflang del HTML", async ({ request }) => {
    for (const path of ["/es", "/en", "/es/services/digital-product-development", "/en/services/enterprise-integrations"]) {
      const response = await request.get(path);
      expect(response.status()).toBe(200);

      const html = await response.text();
      const tags = html.match(/<link\b[^>]*rel="alternate"[^>]*>/g) ?? [];
      const xDefault = tags.find((tag) => /hreflang="x-default"/i.test(tag));
      const href = xDefault?.match(/href="([^"]+)"/)?.[1];

      expect(href, path).toBeTruthy();
      expect(response.headers()["link"] ?? "", path).toContain(
        `<${href}>; rel="alternate"; hreflang="x-default"`,
      );
      expect(href, path).not.toBe(`${SITE_URL}${path.replace(/^\/(es|en)/, "") || "/"}`);
    }
  });

  test("sitemap.xml declara x-default en cada entrada", async ({ request }) => {
    const response = await request.get("/sitemap.xml");

    expect(response.status()).toBe(200);

    const body = await response.text();
    expect(body).toContain('hreflang="x-default"');
    expect(body).toContain("<lastmod>");
  });
});
