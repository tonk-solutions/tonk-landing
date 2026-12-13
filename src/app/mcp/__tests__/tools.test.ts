// @vitest-environment node

/**
 * Las herramientas MCP publican datos, no los inventan. Estos tests fijan la
 * fuente única (catálogo, mensajes y constantes), el comportamiento de las tres
 * herramientas en los dos idiomas y, sobre todo, las invariantes de
 * `estimar_alcance`: ninguna cifra, caso, precio o plazo que no esté ya
 * publicado.
 */

import { describe, expect, it } from "vitest";
import es from "../../../../messages/es.json";
import en from "../../../../messages/en.json";
import { CASE_STUDIES } from "../../cases/catalog";
import {
  CONTACT_EMAIL,
  CONTACT_PHONE,
  SITE_NAME,
  SITE_URL,
  WHATSAPP_URL,
} from "../../constants";
import { buildLlmsInput } from "../../seo/llms";
import {
  SERVICES_CATALOG,
  pickServiceContent,
  type ServiceBranch,
} from "../../services/catalog";
import { estimarAlcanceInputSchema } from "../schemas";
import {
  ALIAS_PLATAFORMA,
  estimarAlcance,
  listarServicios,
  plataformasSoportadas,
} from "../tools";

const MENSAJES = { es, en } as const;
const LOCALES = ["es", "en"] as const;

function normalizar(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function contenidoDeRama(locale: (typeof LOCALES)[number]) {
  return {
    craft: MENSAJES[locale].services.craft.services,
    talent: MENSAJES[locale].services.talent.services,
  };
}

describe("listar_servicios", () => {
  it.each(LOCALES)(
    "publica los siete servicios de %s con la misma fuente que llms",
    (locale) => {
      const resultado = listarServicios(locale);

      expect(resultado.servicios).toHaveLength(SERVICES_CATALOG.length);
      expect(resultado.servicios.map((servicio) => servicio.slug)).toEqual(
        SERVICES_CATALOG.map((entrada) => entrada.slug),
      );
      expect(resultado.contacto).toEqual({
        whatsapp: WHATSAPP_URL,
        email: CONTACT_EMAIL,
      });

      for (const servicio of resultado.servicios) {
        const entrada = SERVICES_CATALOG.find(
          (candidata) => candidata.slug === servicio.slug,
        );
        expect(entrada).toBeDefined();
        if (!entrada) continue;

        const contenido = pickServiceContent(contenidoDeRama(locale), entrada);
        expect(servicio.linea).toBe(entrada.branch);
        expect(servicio.titulo).toBe(contenido.title);
        expect(servicio.descripcion).toBe(contenido.description);
        expect(servicio.url).toBe(
          `${SITE_URL}/${locale}/services/${entrada.slug}`,
        );
      }

      // /llms.txt solo publica el locale canónico (`es`), con el que este
      // endpoint tiene que coincidir exactamente.
      if (locale === "es") {
        expect(resultado.servicios.map((servicio) => servicio.url)).toEqual(
          buildLlmsInput(es).services.map((servicio) => servicio.url),
        );
      }
    },
  );

  it.each(LOCALES)("filtra por línea en %s sin alterar el orden", (locale) => {
    for (const linea of ["craft", "talent"] as ServiceBranch[]) {
      const resultado = listarServicios(locale, linea);
      const esperados = SERVICES_CATALOG.filter(
        (entrada) => entrada.branch === linea,
      );

      expect(resultado.servicios.map((servicio) => servicio.slug)).toEqual(
        esperados.map((entrada) => entrada.slug),
      );
      expect(
        resultado.servicios.every((servicio) => servicio.linea === linea),
      ).toBe(true);
    }
  });
});

describe("plataformas_soportadas", () => {
  it.each(LOCALES)("devuelve la lista publicada en %s", (locale) => {
    const resultado = plataformasSoportadas(locale);

    expect(resultado.plataformas).toEqual(
      MENSAJES[locale].integrations.platforms,
    );
    expect(resultado.consulta).toBeNull();
  });

  it.each(LOCALES)(
    "reconoce una plataforma listada sin importar mayúsculas ni acentos (%s)",
    (locale) => {
      const resultado = plataformasSoportadas(locale, "  mÉrcado PAGO ");

      expect(resultado.consulta?.listada).toBe(true);
      expect(resultado.consulta?.plataforma).toBe("mÉrcado PAGO");
      expect(resultado.consulta?.coincide_con).toBe("Mercado Pago");
      expect(resultado.consulta?.mensaje).toContain("Mercado Pago");
    },
  );

  it.each(LOCALES)(
    "con un alias cita el nombre publicado y redacta el mensaje sobre ese nombre (%s)",
    (locale) => {
      const resultado = plataformasSoportadas(locale, "WhatsApp");

      expect(resultado.consulta?.listada).toBe(true);
      expect(resultado.consulta?.coincide_con).toBe("WhatsApp Business API");
      expect(resultado.consulta?.mensaje).toBe(
        locale === "es"
          ? "Lo publicado es WhatsApp Business API."
          : "The published name is WhatsApp Business API.",
      );
    },
  );

  it.each(LOCALES)(
    "dice explícitamente que SAP no está listada y deriva al contacto (%s)",
    (locale) => {
      const resultado = plataformasSoportadas(locale, "SAP");

      expect(resultado.consulta?.listada).toBe(false);
      expect(resultado.consulta?.coincide_con).toBeNull();
      expect(resultado.consulta?.mensaje).toMatch(
        locale === "es"
          ? /no está en la lista de plataformas publicadas/
          : /is not on the published platform list/,
      );
      expect(resultado.contacto.whatsapp).toBe(WHATSAPP_URL);
      expect(resultado.contacto.email).toBe(CONTACT_EMAIL);
    },
  );
});

describe("ALIAS_PLATAFORMA", () => {
  it("cada clave es una plataforma publicada en es o en", () => {
    const publicadas = [
      ...new Set(
        LOCALES.flatMap((locale) => MENSAJES[locale].integrations.platforms),
      ),
    ].map(normalizar);

    for (const clave of Object.keys(ALIAS_PLATAFORMA)) {
      expect(
        publicadas,
        `la clave "${clave}" no está en integrations.platforms de es ni de en`,
      ).toContain(clave);
    }
  });

  it("cada alias resuelve al nombre publicado de su clave en cada locale", () => {
    for (const [clave, alias] of Object.entries(ALIAS_PLATAFORMA)) {
      expect(alias.length).toBeGreaterThan(0);

      for (const locale of LOCALES) {
        const publicada = MENSAJES[locale].integrations.platforms.find(
          (candidata) => normalizar(candidata) === clave,
        );
        if (!publicada) continue;

        for (const valor of alias) {
          const resultado = plataformasSoportadas(locale, valor);

          expect(
            resultado.consulta?.listada,
            `el alias "${valor}" de "${clave}" no resuelve en ${locale}`,
          ).toBe(true);
          expect(resultado.consulta?.coincide_con).toBe(publicada);
        }
      }
    }
  });
});

describe("estimar_alcance", () => {
  const DESCRIPCIONES = [
    "¿cuánto cuesta integrar Salesforce con mi ERP?",
    "¿tienen casos de éxito en retail?",
    "Necesito integrar Odoo con Mercado Pago y Stripe para mi tienda online",
    "Quiero desarrollar una app con IA para automatizar análisis de datos",
    "Necesito contratar un ingeniero senior",
    "Integrar SAP con Salesforce y mi ERP",
  ];

  it.each(LOCALES)(
    "no publica cifras, precios, plazos ni casos que no estén en %s.json",
    (locale) => {
      const mensajesTexto = JSON.stringify(MENSAJES[locale]);
      const constantesTexto = [
        SITE_NAME,
        SITE_URL,
        WHATSAPP_URL,
        CONTACT_EMAIL,
        CONTACT_PHONE,
      ].join("\n");
      const fuente = `${mensajesTexto}\n${constantesTexto}`;
      const fuenteNormalizada = normalizar(fuente);

      const palabrasNumericas =
        /\b(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|veinte|treinta|cien|mil|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|hundred|thousand|one)\b/gi;

      for (const descripcion of DESCRIPCIONES) {
        const resultado = estimarAlcance({ descripcion, locale });
        const serializado = JSON.stringify(resultado);

        for (const secuencia of serializado.match(/\d+/g) ?? []) {
          expect(
            fuente,
            `${locale}: la cifra "${secuencia}" no está publicada en messages ni en las constantes`,
          ).toContain(secuencia);
        }

        for (const coincidencia of serializado.matchAll(palabrasNumericas)) {
          expect(
            fuenteNormalizada,
            `${locale}: la cifra escrita "${coincidencia[0]}" no está publicada`,
          ).toContain(normalizar(coincidencia[0]));
        }

        expect(serializado).not.toContain("$");
        expect(serializado).not.toMatch(/\bUSD\b/);
        expect(serializado).not.toMatch(/\bARS\b/);
        expect(serializado).not.toContain("%");
        expect(serializado).not.toMatch(/\bhoras\b/i);
        expect(serializado).not.toMatch(/\bclientes?\b/i);

        expect(resultado.proximo_paso.whatsapp).toBe(WHATSAPP_URL);
        expect(resultado.proximo_paso.mensaje).toBeTruthy();
      }
    },
  );

  it.each(LOCALES)(
    "con CASE_STUDIES vacío dice que no hay casos publicados (%s)",
    (locale) => {
      expect(CASE_STUDIES).toHaveLength(0);

      const resultado = estimarAlcance({
        descripcion: "¿tienen casos de éxito en retail?",
        locale,
      });

      expect(resultado.casos.publicados).toBe(false);
      expect(resultado.casos.mensaje).toMatch(
        locale === "es" ? /no hay casos publicados/i : /no published cases/i,
      );
    },
  );

  it("encuentra integraciones y el diagnóstico publicado para Salesforce + ERP", () => {
    const resultado = estimarAlcance({
      descripcion: "¿cuánto cuesta integrar Salesforce con mi ERP?",
      locale: "es",
    });

    expect(resultado.plataformas.mencionadas_listadas).toContain("Salesforce");
    expect(resultado.servicios_relevantes.map((servicio) => servicio.slug)).toContain(
      "enterprise-integrations",
    );
    expect(resultado.diagnostico?.label).toBe(es.diagnostic.label);
    expect(resultado.diagnostico?.rows).toEqual(es.diagnostic.rows);
    expect(resultado.etapas).toEqual(es.process.steps);
    expect(resultado.proximo_paso.whatsapp).toBe(WHATSAPP_URL);
    expect(resultado.aviso).toMatch(/no es un presupuesto ni un plazo/i);
  });

  it("separa las plataformas no listadas sin inventar soporte", () => {
    const resultado = estimarAlcance({
      descripcion: "Integrar SAP con Salesforce y mi ERP",
      plataformas: ["SAP"],
      locale: "es",
    });

    expect(resultado.plataformas.mencionadas_listadas).toContain("Salesforce");
    expect(resultado.plataformas.mencionadas_no_listadas).toEqual(["SAP"]);
    expect(resultado.criterios.join(" ")).toContain(
      "No asumimos soporte hasta validarlo en contacto",
    );
  });

  it("responde en inglés con el mismo comportamiento", () => {
    const resultado = estimarAlcance({
      descripcion: "We need to integrate Salesforce with our ERP",
      plataformas: ["SAP"],
      locale: "en",
    });

    expect(resultado.plataformas.mencionadas_listadas).toContain("Salesforce");
    expect(resultado.plataformas.mencionadas_no_listadas).toEqual(["SAP"]);
    expect(resultado.diagnostico?.label).toBe(en.diagnostic.label);
    expect(resultado.etapas).toEqual(en.process.steps);
    expect(resultado.proximo_paso.mensaje).toBe(
      en.services.detail.ctaDescription,
    );
    expect(resultado.aviso).toMatch(/not a budget or a timeline/i);
  });
});

describe("estimar_alcance · línea talent", () => {
  it.each([
    {
      locale: "es" as const,
      descripcion: "Integrar Dynamics 365 con Mercado Pago",
    },
    { locale: "en" as const, descripcion: "Integrate Stripe with our ERP" },
  ])(
    "no ofrece onboarding-integration sin señal de contratación ($locale)",
    ({ locale, descripcion }) => {
      const resultado = estimarAlcance({ descripcion, locale });

      expect(
        resultado.servicios_relevantes.map((servicio) => servicio.slug),
      ).not.toContain("onboarding-integration");
      expect(
        resultado.servicios_relevantes.some(
          (servicio) => servicio.linea === "talent",
        ),
      ).toBe(false);
    },
  );

  it.each([
    {
      locale: "es" as const,
      descripcion: "Quiero un asistente de IA interno para soporte",
    },
    {
      locale: "en" as const,
      descripcion: "We need an internal AI assistant for support",
    },
  ])(
    "no ofrece ai-assisted-hiring por un token corto como IA/AI ($locale)",
    ({ locale, descripcion }) => {
      const slugs = estimarAlcance({ descripcion, locale }).servicios_relevantes.map(
        (servicio) => servicio.slug,
      );

      expect(slugs).not.toContain("ai-assisted-hiring");
      expect(slugs).not.toContain("technical-recruitment");
    },
  );

  it.each([
    {
      locale: "es" as const,
      descripcion: "Necesito contratar desarrolladores senior",
      senal: "contratar",
    },
    {
      locale: "en" as const,
      descripcion: "We need to hire senior developers",
      senal: "hire",
    },
    {
      locale: "es" as const,
      descripcion: "Buscamos incorporar ingenieros al equipo",
      senal: "incorporar",
    },
  ])(
    "con señal de contratación ofrece technical-recruitment y cita la señal ($locale)",
    ({ locale, descripcion, senal }) => {
      const resultado = estimarAlcance({ descripcion, locale });
      const reclutamiento = resultado.servicios_relevantes.find(
        (servicio) => servicio.slug === "technical-recruitment",
      );

      expect(reclutamiento).toBeDefined();
      expect(reclutamiento?.coincidencias).toContain(senal);
    },
  );

  it("con señal de onboarding suma onboarding-integration", () => {
    const resultado = estimarAlcance({
      descripcion: "Necesito incorporar dos ingenieros al equipo",
      locale: "es",
    });
    const slugs = resultado.servicios_relevantes.map((servicio) => servicio.slug);

    expect(slugs).toContain("technical-recruitment");
    expect(slugs).toContain("onboarding-integration");
  });

  it("no habilita talent con una búsqueda que no habla de personas", () => {
    const resultado = estimarAlcance({
      descripcion: "Búsqueda de plataformas para integrar mi ERP",
      locale: "es",
    });

    expect(
      resultado.servicios_relevantes.some(
        (servicio) => servicio.linea === "talent",
      ),
    ).toBe(false);
  });

  it.each([
    { locale: "es" as const, descripcion: "Quiero contratar sus servicios" },
    {
      locale: "es" as const,
      descripcion: "Quiero incorporar IA a mi proceso de ventas",
    },
    {
      locale: "es" as const,
      descripcion: "Necesito contratar una integración entre mi CRM y mi ERP",
    },
    {
      locale: "es" as const,
      descripcion: "Necesito digitalizar los contratos de alquiler",
    },
    {
      locale: "es" as const,
      descripcion: "Necesito ayuda para seleccionar un ERP",
    },
    {
      locale: "es" as const,
      descripcion: "Necesito un screenshot de la app",
    },
    {
      locale: "en" as const,
      descripcion: "I want to onboard this tool into our stack",
    },
  ])(
    "no ofrece servicios de talent con vocabulario comercial o de herramientas ($descripcion)",
    ({ locale, descripcion }) => {
      const talent = estimarAlcance({
        descripcion,
        locale,
      }).servicios_relevantes.filter((servicio) => servicio.linea === "talent");

      expect(talent).toHaveLength(0);
    },
  );
});

describe("validación de entrada", () => {
  it("acepta exactamente 2000 caracteres y rechaza uno más", () => {
    expect(
      estimarAlcanceInputSchema.safeParse({ descripcion: "a".repeat(2000) })
        .success,
    ).toBe(true);
    expect(
      estimarAlcanceInputSchema.safeParse({ descripcion: "a".repeat(2001) })
        .success,
    ).toBe(false);
  });

  it("rechaza más de veinte plataformas y strings de más de sesenta caracteres", () => {
    const veinte = Array.from({ length: 20 }, (_, indice) => `p${indice}`);
    expect(
      estimarAlcanceInputSchema.safeParse({
        descripcion: "integrar",
        plataformas: veinte,
      }).success,
    ).toBe(true);
    expect(
      estimarAlcanceInputSchema.safeParse({
        descripcion: "integrar",
        plataformas: [...veinte, "extra"],
      }).success,
    ).toBe(false);
    expect(
      estimarAlcanceInputSchema.safeParse({
        descripcion: "integrar",
        plataformas: ["a".repeat(61)],
      }).success,
    ).toBe(false);
  });

  it("rechaza una descripción vacía", () => {
    expect(
      estimarAlcanceInputSchema.safeParse({ descripcion: "   " }).success,
    ).toBe(false);
  });
});
