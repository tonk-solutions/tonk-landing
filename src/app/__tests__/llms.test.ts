import { describe, expect, it } from "vitest";
import { MCP_URL } from "../constants";
import { buildLlmsFullTxt, buildLlmsInput, buildLlmsTxt } from "../seo/llms";
import messages from "../../../messages/es.json";

/**
 * El texto se arma con `buildLlmsInput(messages)` —el mismo cableado que usa la
 * ruta `/llms.txt`— para que un campo mal pasado en la ruta también falle acá.
 */
describe("buildLlmsTxt", () => {
  const text = buildLlmsTxt(buildLlmsInput(messages));

  it("arranca con el título H1", () => {
    expect(text.startsWith("# Tonk Solutions")).toBe(true);
  });

  it("el resumen es una sola frase con ciudad, huso y foco, sin duplicar la descripción SEO", () => {
    const summaryLines = text.split("\n").filter((line) => line.startsWith("> "));

    expect(summaryLines).toHaveLength(1);
    expect(summaryLines[0]).toContain("Buenos Aires");
    expect(summaryLines[0]).toContain("GMT−3");
    expect(summaryLines[0]).toContain("integraciones enterprise y producto desde cero");
    expect(text.match(/consultora boutique/gi)).toHaveLength(1);
  });

  it("lista a los tres co-founders sin afirmar nada sobre nóminas anteriores", () => {
    expect(text).toContain("Matías Castillo");
    expect(text).toContain("Nicolás Gómez");
    expect(text).toContain("Rodrigo Hernandez");
    expect(text).toContain("https://www.linkedin.com/company/tonk-solutions");
    expect(text).toContain("https://www.linkedin.com/in/rodrigoenzohernandez/");
    expect(text).toContain(messages.team.spokespersonLabel);
    expect(text).not.toMatch(/linkedin\.com\/in\/matias|linkedin\.com\/in\/nicolas/i);
    expect(text).not.toMatch(/nómina|fuentes desactualizadas|outdated sources/i);
  });

  it("enlaza las siete páginas de servicio con su URL canónica", () => {
    const serviceLinks = text.match(/^- \[[^\]]+\]\(https:\/\/tonksolutions\.com\.ar\/es\/services\/[a-z-]+\)/gm);

    expect(serviceLinks).toHaveLength(7);
    expect(text).toContain(
      "- [Integraciones y Sistemas Enterprise](https://tonksolutions.com.ar/es/services/enterprise-integrations):",
    );
  });

  it("describe el trabajo greenfield sin fichas de caso", () => {
    expect(text).toContain(messages.projects.intro);
    expect(text).not.toMatch(/Producto greenfield|Greenfield product|Konekta|\bClank\b|\bDUCE\b|BBVA|Santander|\bICBC\b|Endava|Rootstrap/i);
    expect(text).not.toMatch(/no se publican|Stack no publicado|Stack not published/i);
  });

  it("menciona AWS, Google Cloud, Firebase y ARCA", () => {
    expect(text).toContain("AWS");
    expect(text).toContain("Google Cloud");
    expect(text).toContain("Firebase");
    expect(text).toContain("ARCA");
  });

  it("toma los datos de contacto de contact.rows, no de footer.location ni CONTACT_PHONE", () => {
    expect(text).toContain("- Email: contact@tonksolutions.com.ar");
    expect(text).toContain(
      "- WhatsApp: +54 9 11 2390-8349 (https://wa.me/5491123908349)",
    );
    expect(text).toContain("- Ubicación: Buenos Aires, Argentina");
    // Las otras dos fuentes del mismo dato tienen otro formato: si alguna vuelve
    // a colarse, el archivo publica dos versiones del mismo hecho.
    expect(text).not.toContain("Buenos Aires, AR");
    expect(text).not.toContain("+54-9-11-2390-8349");
    expect(text).toContain("https://tonksolutions.com.ar/en");
    expect(text).not.toContain("{url}");
  });

  it("publica exactamente tres líneas de contacto con labels distintos", () => {
    const block = text.split(`## ${messages.llms.contactHeading}`)[1].split("\n## ")[0];
    const lines = block.split("\n").filter((line) => line.startsWith("- "));
    const labels = lines.map((line) => line.replace(/^- ([^:]+):.*$/, "$1"));

    expect(lines).toHaveLength(3);
    expect(new Set(labels).size).toBe(3);
  });

  it("no contiene Ignacio ni Sileo", () => {
    expect(text).not.toMatch(/Ignacio|Sileo/i);
  });

  it("tiene secciones H2", () => {
    expect(text).toContain("## Equipo fundador");
    expect(text).toContain("## Stack y plataformas");
    expect(text).toContain("## Servicios");
    expect(text).toContain("## Proyectos");
    expect(text).toContain("## Contacto");
    expect(text).toContain("## Enlaces");
  });
});

/**
 * `/llms-full.txt` sale del mismo `buildLlmsInput`, así que hereda el contacto de
 * `contact.rows` y no puede publicar un dato distinto al de `/llms.txt`.
 */
describe("buildLlmsFullTxt", () => {
  const full = buildLlmsFullTxt(buildLlmsInput(messages));
  const branches = [...messages.services.craft.services, ...messages.services.talent.services];

  it("arranca con el título, el resumen y el hero", () => {
    expect(full.startsWith("# Tonk Solutions")).toBe(true);
    expect(full).toContain(`> ${messages.llms.intro}`);
    expect(full).toContain(`${messages.hero.titleLine1} ${messages.hero.titleLine2}`);
    expect(full).toContain(messages.hero.lede);
  });

  it("publica todas las secciones de la landing", () => {
    for (const heading of [
      messages.llms.stackHeading,
      messages.llms.servicesHeading,
      messages.llms.projectsHeading,
      messages.diagnostic.label,
      messages.process.label,
      messages.criterio.label,
      messages.team.label,
      messages.llms.contactHeading,
      messages.llms.linksHeading,
    ]) {
      expect(full).toContain(`## ${heading}`);
    }
  });

  it("incluye cada servicio, proyecto, etapa y fila del diagnóstico", () => {
    for (const service of branches) {
      expect(full).toContain(`### ${service.title}`);
      expect(full).toContain(service.description);
    }

    expect(messages.projects.items).toEqual([]);
    expect(full).toContain(messages.projects.intro);
    expect(full).not.toMatch(/### Producto greenfield|### Greenfield product/);

    messages.process.steps.forEach((step, index) => {
      expect(full).toContain(`${index + 1}. **${step.title}** — ${step.description}`);
    });

    for (const row of messages.diagnostic.rows) {
      expect(full).toContain(`- **${row.label}:** ${row.value}`);
    }
  });

  it("publica a los founders con su bio y solo el LinkedIn autorizado", () => {
    for (const member of messages.team.members) {
      expect(full).toContain(`### ${member.name}`);
      expect(full).toContain(member.bio);
      if ("linkedin" in member && member.linkedin) expect(full).toContain(member.linkedin);
    }

    expect(full).toContain("https://www.linkedin.com/company/tonk-solutions");
    expect(full).toContain(messages.team.spokespersonLabel);
    expect(full).not.toMatch(/linkedin\.com\/in\/matias|linkedin\.com\/in\/nicolas/i);
    expect(full).not.toMatch(/millones|millions/i);
    expect(full).not.toMatch(/Konekta|\bClank\b|BBVA|Santander|\bICBC\b|Endava|Rootstrap/i);
    expect(full).not.toContain(messages.criterio.evidenceLabel);
  });

  it("hereda el contacto de contact.rows y no deja placeholders", () => {
    expect(full).toContain("- **Ubicación:** Buenos Aires, Argentina");
    expect(full).toContain("- **WhatsApp:** https://wa.me/5491123908349");
    expect(full).not.toContain("Buenos Aires, AR");
    expect(full).not.toContain("{url}");
    expect(full).not.toMatch(/\bSAP\b/i);
  });
});

/**
 * Sección MCP (TL-47): el endpoint público se publica en los dos artefactos LLMO
 * para que un modelo descubra la herramienta desde el archivo curado.
 *
 * Los datos son los del endpoint real (`src/app/mcp/server.ts`): URL canónica de
 * `MCP_URL`, transporte Streamable HTTP, solo POST y las tres herramientas de
 * solo lectura. La sección no publica autenticación, precios ni plazos: las
 * respuestas derivan al contacto por WhatsApp.
 */
describe("sección MCP de los artefactos LLMO", () => {
  const text = buildLlmsTxt(buildLlmsInput(messages));
  const full = buildLlmsFullTxt(buildLlmsInput(messages));
  const { mcp } = messages.llms;
  // Los nombres son los que registra el endpoint; `handler.test.ts` verifica que
  // el endpoint publique exactamente estos tres, así que un rename cae ahí.
  const HERRAMIENTAS = ["listar_servicios", "plataformas_soportadas", "estimar_alcance"];

  it("la URL del endpoint sale de la constante compartida", () => {
    expect(MCP_URL).toBe("https://tonksolutions.com.ar/mcp");
  });

  it.each([
    ["llms.txt", text],
    ["llms-full.txt", full],
  ])("%s publica endpoint, transporte y solo lectura", (_archivo, documento) => {
    expect(documento).toContain(`## ${mcp.heading}`);
    expect(documento).toContain(`${mcp.endpointLabel}: ${MCP_URL}`);
    expect(documento).toContain("Streamable HTTP");
    expect(documento).toContain(mcp.access);
    expect(mcp.access).toMatch(/solo lectura/);
    expect(mcp.access).toMatch(/sin autenticaci[oó]n/);
    expect(mcp.access).toMatch(/POST/);
    expect(mcp.access).toMatch(/405/);
  });

  it.each([
    ["llms.txt", text],
    ["llms-full.txt", full],
  ])("%s publica las tres herramientas con su línea", (_archivo, documento) => {
    expect(mcp.tools.map((herramienta) => herramienta.name)).toEqual(HERRAMIENTAS);

    for (const herramienta of mcp.tools) {
      expect(documento).toContain(`${herramienta.name}: ${herramienta.line}`);
    }
  });

  it.each([
    ["llms.txt", text],
    ["llms-full.txt", full],
  ])("%s aclara que la respuesta no es presupuesto ni plazo", (_archivo, documento) => {
    expect(documento).toContain(mcp.note);
    expect(mcp.note).toMatch(/WhatsApp/);
    expect(mcp.note).toMatch(/presupuesto/);
    expect(mcp.note).toMatch(/plazo/);
  });

  it("no publica autenticación, precios ni cifras en la sección MCP", () => {
    for (const documento of [text, full]) {
      const seccion = documento.split(`## ${mcp.heading}`)[1]?.split("\n## ")[0];
      if (seccion === undefined) throw new Error("Falta la sección MCP");

      expect(seccion).not.toMatch(/OAuth/i);
      expect(seccion).not.toMatch(/precio|price/i);
      expect(seccion).not.toMatch(/\bUSD\b|\$\s?\d/);
    }
  });
});
