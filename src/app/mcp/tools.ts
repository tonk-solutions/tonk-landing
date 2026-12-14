/**
 * Lógica pura de las tres herramientas MCP.
 *
 * Todo sale de las fuentes ya publicadas: `SERVICES_CATALOG`,
 * `messages/{es,en}.json`, las constantes del sitio y `CASE_STUDIES`. No hay
 * LLM ni red: la heurística de `estimar_alcance` es determinista para que los
 * tests puedan verificar exactamente qué se publica.
 *
 * Regla de cifras: la salida solo puede repetir cifras que ya existan
 * textualmente en `messages` (por ejemplo las del Diagnóstico). El copy propio
 * de este módulo no agrega números, precios, plazos ni cantidades.
 */

import { CASE_STUDIES } from "../cases/catalog";
import { CONTACT_EMAIL, WHATSAPP_URL } from "../constants";
import {
  SERVICES_CATALOG,
  pickServiceContent,
  serviceUrl,
  type ServiceBranch,
  type ServiceContent,
} from "../services/catalog";
import {
  getMcpMessages,
  type McpDiagnosticRow,
  type McpLocale,
  type McpProcessStep,
} from "./messages";

export type { McpLocale } from "./messages";

export interface ContactoResultado {
  whatsapp: string;
  email: string;
}

export interface ServicioListado {
  slug: string;
  linea: ServiceBranch;
  titulo: string;
  descripcion: string;
  url: string;
}

export interface ListarServiciosResultado {
  locale: McpLocale;
  servicios: ServicioListado[];
  contacto: ContactoResultado;
}

export interface ConsultaPlataforma {
  plataforma: string;
  listada: boolean;
  /**
   * Nombre publicado con el que coincidió la consulta. Un alias (`WhatsApp`)
   * puede coincidir con otro producto publicado (`WhatsApp Business API`), así
   * que la respuesta siempre cita el nombre tal como está en el catálogo.
   */
  coincide_con: string | null;
  mensaje: string;
}

export interface PlataformasSoportadasResultado {
  locale: McpLocale;
  plataformas: string[];
  consulta: ConsultaPlataforma | null;
  /**
   * Nombres consultados que no se reconocen en la lista publicada. El campo
   * solo aparece cuando hay alguno: en consultas reconocidas o sin consulta no
   * existe, para que un cliente no lea una lista vacía como dato publicado.
   */
  no_verificadas?: string[];
  contacto: ContactoResultado;
}

export interface ServicioRelevante extends ServicioListado {
  /**
   * Evidencia del match: palabras de la consulta que coincidieron con el
   * título o la descripción publicados y, cuando el servicio se habilita por
   * señal, las señales de contratación detectadas en la consulta.
   */
  coincidencias: string[];
}

export interface EstimarAlcanceEntrada {
  descripcion: string;
  plataformas?: string[];
  locale?: McpLocale;
}

export interface DiagnosticoPublicado {
  label: string;
  rows: McpDiagnosticRow[];
}

export interface CasosPublicados {
  publicados: boolean;
  mensaje: string;
}

export interface ProximoPaso {
  mensaje: string;
  whatsapp: string;
}

export interface EstimarAlcanceResultado {
  locale: McpLocale;
  resumen: string;
  servicios_relevantes: ServicioRelevante[];
  plataformas: {
    listadas_en_catalogo: string[];
    mencionadas_listadas: string[];
    mencionadas_no_listadas: string[];
  };
  criterios: string[];
  diagnostico: DiagnosticoPublicado | null;
  etapas: McpProcessStep[];
  casos: CasosPublicados;
  proximo_paso: ProximoPaso;
  aviso: string;
}

interface McpCopy {
  resumen: string;
  aviso: string;
  casosSinPublicar: string;
  casosPublicados: string;
  criterioServicios: (titulos: string[]) => string;
  criterioSinServicios: string;
  criterioPlataformasListadas: (plataformas: string[]) => string;
  criterioPlataformasNoListadas: (plataformas: string[]) => string;
  criterioDiagnostico: (label: string) => string;
  criterioProceso: string;
  criterioAlcance: string;
  consultaListada: (publicada: string) => string;
  consultaAlias: (publicada: string) => string;
  consultaNoListada: (plataforma: string) => string;
}

/**
 * Copy propio del endpoint. Solo fraseo; los datos (servicios, plataformas,
 * diagnóstico, proceso, CTA y contacto) se toman de `messages` y las constantes.
 */
const COPY: Record<McpLocale, McpCopy> = {
  es: {
    resumen:
      "Lectura orientativa de la descripción para ubicar servicios y plataformas relevantes.",
    aviso:
      "Aviso: esto no es un presupuesto ni un plazo. El alcance real se define en contacto.",
    casosSinPublicar: "No hay casos publicados.",
    casosPublicados: "Hay casos publicados.",
    criterioServicios: (titulos) =>
      `Servicios del catálogo relacionados: ${titulos.join(", ")}.`,
    criterioSinServicios:
      "No encontramos coincidencias directas en el catálogo de servicios; el alcance se define en contacto.",
    criterioPlataformasListadas: (plataformas) =>
      `Plataformas publicadas mencionadas: ${plataformas.join(", ")}.`,
    criterioPlataformasNoListadas: (plataformas) =>
      `Plataformas que no figuran en la lista publicada: ${plataformas.join(", ")}. No asumimos soporte hasta validarlo en contacto.`,
    criterioDiagnostico: (label) =>
      `Para ordenar sistemas y plataformas, el sitio publica el ${label} con sus criterios.`,
    criterioProceso: "El trabajo se ordena en las etapas publicadas del proceso.",
    criterioAlcance: "El alcance real se define en contacto.",
    consultaListada: (publicada) =>
      `"${publicada}" está en la lista de plataformas publicadas.`,
    consultaAlias: (publicada) => `Lo publicado es ${publicada}.`,
    consultaNoListada: (plataforma) =>
      `"${plataforma}" no está en la lista de plataformas publicadas. No asumimos soporte; consultanos por WhatsApp para evaluarlo.`,
  },
  en: {
    resumen:
      "Indicative reading of the description to locate relevant services and platforms.",
    aviso:
      "Notice: this is not a budget or a timeline. The real scope is defined on contact.",
    casosSinPublicar: "No published cases.",
    casosPublicados: "There are published cases.",
    criterioServicios: (titulos) => `Related catalog services: ${titulos.join(", ")}.`,
    criterioSinServicios:
      "We found no direct matches in the services catalog; the scope is defined on contact.",
    criterioPlataformasListadas: (plataformas) =>
      `Published platforms mentioned: ${plataformas.join(", ")}.`,
    criterioPlataformasNoListadas: (plataformas) =>
      `Platforms that are not on the published list: ${plataformas.join(", ")}. We do not assume support until it is validated on contact.`,
    criterioDiagnostico: (label) =>
      `To organize systems and platforms, the site publishes the ${label} with its criteria.`,
    criterioProceso: "The work follows the published stages of the process.",
    criterioAlcance: "The real scope is defined on contact.",
    consultaListada: (publicada) => `"${publicada}" is on the published platform list.`,
    consultaAlias: (publicada) => `The published name is ${publicada}.`,
    consultaNoListada: (plataforma) =>
      `"${plataforma}" is not on the published platform list. We do not assume support; contact us on WhatsApp to evaluate it.`,
  },
};

const PALABRAS_VACIAS = new Set([
  // Español
  "de", "la", "el", "los", "las", "un", "una", "unos", "unas", "y", "o", "u",
  "a", "al", "en", "con", "por", "para", "del", "que", "se", "su", "sus", "mi",
  "mis", "tu", "tus", "es", "son", "ser", "esta", "este", "esto", "estos",
  "estas", "como", "mas", "pero", "sin", "sobre", "entre", "desde", "hasta",
  "muy", "ya", "lo", "le", "les", "me", "te", "nos", "si", "no", "hay",
  "tiene", "tienen", "quiero", "necesito", "puedo", "podemos", "hacer", "hace",
  "hacen", "cual", "cuales", "cuando", "donde", "quien", "cuanto", "cuanta",
  "cuantos", "cuantas", "cuesta", "cuestan", "precio", "precios", "tema",
  "tipo", "cosa", "cosas", "algo", "algun", "algunos", "algunas", "tambien",
  "solo", "cada", "otro", "otra", "otros", "otras", "todo", "toda", "todos",
  "todas",
  // Inglés
  "the", "an", "and", "or", "of", "to", "in", "on", "at", "by", "for",
  "from", "with", "without", "about", "as", "is", "are", "was", "were", "be",
  "been", "being", "it", "its", "this", "that", "these", "those", "my", "me",
  "our", "your", "their", "we", "you", "they", "he", "she", "i", "do", "does",
  "did", "can", "could", "would", "should", "have", "has", "had", "want",
  "need", "like", "how", "much", "many", "price", "pricing", "cost", "costs",
  "what", "which", "when", "where", "who", "there", "here", "some", "any",
  "all", "each", "other", "also", "just", "more", "most", "very", "not",
  "yes", "if", "so", "up", "out",
]);

/**
 * Sinónimos explícitos que no aparecen en la lista publicada pero identifican
 * la misma plataforma. Se usan solo para responder consultas y detectar
 * menciones; nunca agregan plataformas nuevas a la respuesta.
 *
 * La clave es el nombre publicado normalizado. Es privado a propósito: el
 * contrato es la respuesta de `plataformasSoportadas`.
 *
 * La tabla de `tools.test.ts` enumera estos alias a mano, junto a este mapa, y
 * verifica cada uno por la API pública. No hay sincronización automática: hay
 * que actualizar ambas al agregar o quitar un alias.
 */
const ALIAS_PLATAFORMA: Record<string, string[]> = {
  "dynamics 365": ["dynamics"],
  "google cloud": ["gcp"],
  "mercado pago": ["mercadopago"],
  "whatsapp business api": ["whatsapp business", "whatsapp"],
  "apis propias": ["api propia"],
  "own apis": ["own api"],
};

const SYSTEM_CATEGORIES = [
  "erp",
  "crm",
  "api",
  "sistema",
  "tienda",
  "ecommerce",
  "facturacion",
  "database",
  "base",
];

/**
 * Señales inequívocas de que la consulta busca o contrata personas: no
 * aparecen en el copy comercial de otros servicios, así que habilitan la línea
 * talent por sí solas.
 *
 * Cada patrón se aplica a una palabra ya normalizada y completa (`^…$`), nunca
 * a un substring: así `screen` no matchea `screenshot` ni `contrat` matchea
 * `contratos`.
 */
const SENALES_TALENT_DIRECTAS: RegExp[] = [
  /^reclut\w*$/, // reclutamiento, reclutar, reclutador
  /^candidat\w*$/, // candidato, candidatos, candidata
  /^talento?s?$/, // talento, talentos, talent, talents
  /^recruit\w*$/, // recruit, recruiting, recruiter, recruitment
  /^headhunt\w*$/,
  /^staffing$/,
];

/**
 * Frases completas que habilitan talent por sí solas.
 *
 * `augmentation` suelta no es señal: en la línea de IA, "data augmentation" o
 * "image augmentation" son pedidos técnicos legítimos. Lo que habla de sumar
 * personas es la frase ("staff augmentation", "aumento de staff"). El español
 * no tiene un término único para esa práctica y `aumento` suelto daría falsos
 * positivos ("aumento de precios"), así que la señal vuelve a ser la secuencia.
 *
 * Los tokens llegan normalizados, en minúsculas y sin palabras vacías, por eso
 * "aumento de staff" se compara como `["aumento", "staff"]`. La frase inglesa
 * se lista en los dos órdenes posibles ("staff augmentation", "augmentation of
 * staff") para no depender del orden.
 */
const SENALES_TALENT_FRASES: string[][] = [
  ["staff", "augmentation"],
  ["augmentation", "staff"],
  ["aumento", "staff"],
  ["aumento", "plantilla"],
];

/**
 * Señales ambiguas: también describen acciones comerciales sobre servicios o
 * cosas ("contratar un servicio", "seleccionar un ERP", "incorporar IA",
 * "onboarding de una herramienta"). Solo cuentan si la descripción además
 * nombra personas con un sustantivo inequívoco (`SUJETOS_PERSONAS`); los
 * colectivos y grupos tienen su propia tabla de verbos.
 *
 * Las conjugaciones se enumeran sobre la palabra completa: `hir` acepta
 * `hire`/`hires`/`hired`/`hiring` y `contrat` acepta `contratar`, `contrata`
 * o `contratamos`, pero no el sustantivo `contratos`.
 */
const SENALES_CONTRATACION_AMBIGUAS: RegExp[] = [
  /^contrat(?:a|e|en|o|as|ar|amos|ando|ado|ada|ados|adas|aron|acion|aciones)$/,
  /^seleccion(?:a|e|en|o|as|ar|amos|ando|ado|ada|ados|adas|es)?$/,
  /^perfil(?:es)?$/,
  /^profiles?$/,
  /^hir(?:e|es|ed|ing)$/,
  /^screen(?:s|ed|ing)?$/,
  /^entrevist\w*$/,
  /^onboard(?:s|ed|ing)?$/,
  /^incorpora\w*$/,
  /^interview(?:s|ed|ing)?$/,
];

/** Búsqueda genérica: solo cuenta si la descripción además nombra personas. */
const SENALES_BUSQUEDA: RegExp[] = [/^busc\w*$/, /^busq\w*$/, /^search\w*$/];

/**
 * Nivel 1 — sustantivos de persona inequívocos: nombran a alguien a quien se
 * contrata, así que habilitan la línea talent por sí solos o junto con
 * cualquier señal ambigua.
 *
 * Se comparan por palabra completa con plural simple o en `-es`
 * (`developer`/`developers`, `candidato`/`candidatos`), no por prefijo suelto:
 * `dev` no debe habilitar `devoluciones` ni `ingenier` a `ingeniería`.
 *
 * Fuera de la lista, a propósito:
 * - `perfil`/`profile`: describen la ficha de una persona o de una empresa, no
 *   a una persona a contratar. Quedan solo como señal ambigua
 *   (`SENALES_CONTRATACION_AMBIGUAS`): "Quiero actualizar mi perfil de usuario"
 *   no pide personal; "Busco perfiles de ingenieros" habilita por `ingenieros`.
 * - `staff` y `personal`: son colectivos y sueltos no dicen que se busquen
 *   personas; viven en `COLECTIVOS_CON_VERBO` y piden el verbo en el token
 *   inmediatamente anterior.
 * - `equipo`/`team`: un equipo existente es el destinatario del pedido
 *   ("incorporar IA a mi equipo de ventas"), no personal a contratar; viven en
 *   `GRUPOS_PERSONAS` y solo habilitan con verbo de contratación cercano.
 */
const SUJETOS_PERSONAS = [
  "desarrollador",
  "desarrolladora",
  "developer",
  "ingeniero",
  "ingeniera",
  "engineer",
  "dev",
  "candidato",
  "candidata",
  "talento",
  "persona",
  "gente",
  "people",
  "empleado",
  "empleada",
  "employee",
  "programador",
  "programadora",
  "programmer",
];

/**
 * Nivel 2a — verbos que convierten `staff` en un pedido de personas. Solo
 * cuentan en el token inmediatamente anterior al colectivo, nunca en cualquier
 * posición del texto: "Quiero sumar IA a mi staff de soporte" no pide personas.
 *
 * `necesit*`, `need` y `requer*`/`require*` están porque así se enuncia un
 * pedido real de personal ("Necesito staff para el proyecto"), aunque no sean
 * verbos de contratación.
 *
 * Las formas de `contrat*` se acotan a mano: `contrato` y `contratos` son
 * sustantivos ("el contrato de mi personal"), no contrataciones.
 */
const VERBOS_STAFF: RegExp[] = [
  /^contrat(?!o$|os$)\w*$/, // contratar, contratamos, contratación; no contrato/contratos
  /^hir\w*$/, // hire, hires, hired, hiring
  /^suma\w*$/, // sumar, suma, sumamos, sumando
  /^add(?:s|ed|ing)?$/, // add, adds, added, adding
  /^busc\w*$/, // buscar, busco, buscamos
  /^busq\w*$/, // búsqueda, búsquedas
  /^search\w*$/, // search, searching, searched
  /^necesit\w*$/, // necesito, necesitamos, necesidad
  /^need(?:s|ed)?$/, // need, needs, needed
  /^requer\w*$/, // requerimos, requerir, requerimiento
  /^require(?:s|d)?$/, // require, requires, required
];

/**
 * Nivel 2a — verbos que convierten `personal` en un pedido de personas, también
 * solo en el token inmediatamente anterior. La lista es más corta a propósito:
 * `personal` es homógrafo del adjetivo ("hosting personal", "personal
 * trainer", "personal data"), así que `add`, `busc*`, `search*` y `necesit*` no
 * habilitan nada ("Add a personal note to each invoice", "We are searching for
 * a personal trainer"); solo lo hacen sumar o contratar gente.
 *
 * Límite conocido y aceptado: sin verbo pegado, "Necesito personal capacitado
 * en IA" queda sin talent.
 */
const VERBOS_PERSONAL: RegExp[] = [
  /^contrat(?!o$|os$)\w*$/, // contratar, contratamos; no contrato/contratos
  /^hir\w*$/, // hire, hires, hired, hiring
  /^suma\w*$/, // sumar, suma, sumamos, sumando
];

/**
 * Nivel 2a — colectivos de personas y los verbos que los habilitan. Sueltos no
 * alcanzan ("datos personales") y tampoco alcanzan con el verbo en cualquier
 * lugar del texto: la regla es de adyacencia sobre la secuencia normalizada de
 * la descripción, la misma que usan las frases de `SENALES_TALENT_FRASES` (ver
 * `objetivosConVerbo`).
 *
 * Match EXACTO de la palabra, sin plural: `personal` + `es` da `personales`, el
 * adjetivo de "datos personales", que no es el colectivo de gente.
 */
const COLECTIVOS_CON_VERBO = [
  { colectivo: "staff", verbos: VERBOS_STAFF },
  { colectivo: "personal", verbos: VERBOS_PERSONAL },
];

/**
 * Nivel 2b — grupos. Un equipo puede ser el destinatario del pedido, así que
 * habilitan solo con verbo de contratación (`VERBOS_CONTRATAR_GRUPO`) a lo sumo
 * tres tokens antes: nunca con `incorporar`, `sumar`, `add` ni `onboarding`
 * ("Quiero incorporar IA a mi equipo de ventas", "I want to add AI to my sales
 * team", "onboarding de una herramienta para mi equipo"). Aceptan singular o
 * plural simple.
 */
const GRUPOS_PERSONAS = ["equipo", "team"];

/**
 * Verbos que habilitan un grupo (`equipo`/`team`) dentro de una ventana de tres
 * tokens: "hire a dedicated development team" cuenta, un verbo a media frase
 * del grupo no. Sumar, incorporar o agregar algo a un equipo existente no pide
 * personas.
 *
 * `contrato` y `contratos` son sustantivos: "Necesito el contrato para mi
 * equipo de ventas" no contrata a nadie.
 */
const VERBOS_CONTRATAR_GRUPO: RegExp[] = [
  /^contrat(?!o$|os$)\w*$/, // contratar, contratamos, contratación; no contrato/contratos
  /^hir\w*$/, // hire, hires, hired, hiring
];

/** Señales que además habilitan el servicio de onboarding. */
const SENALES_ONBOARDING: RegExp[] = [
  /^onboard(?:s|ed|ing)?$/,
  /^incorpora\w*$/,
];

interface SenalesTalent {
  /** La descripción pide contratar o buscar personas. */
  habilitada: boolean;
  /** Palabras de la descripción que habilitaron la línea talent. */
  senales: string[];
  /** La señal es de onboarding o incorporación. */
  onboarding: boolean;
}

/** Palabras ya normalizadas que coinciden con alguno de los patrones. */
function palabrasQueCoinciden(tokens: string[], patrones: RegExp[]): string[] {
  return [
    ...new Set(
      tokens.filter((token) => patrones.some((patron) => patron.test(token))),
    ),
  ];
}

/** Singular, plural simple o plural en `-es` de un sujeto de persona. */
function esSujetoPersona(token: string): boolean {
  return SUJETOS_PERSONAS.some(
    (sujeto) =>
      token === sujeto || token === `${sujeto}s` || token === `${sujeto}es`,
  );
}

/** Grupo de personas: singular o plural simple (`equipo`/`equipos`). */
function esGrupoPersona(token: string): boolean {
  return GRUPOS_PERSONAS.some(
    (grupo) => token === grupo || token === `${grupo}s`,
  );
}

/**
 * Colectivo o grupo que cumple la regla de vecindad, junto con el verbo que lo
 * habilita. Se exige el orden: el verbo tiene que aparecer dentro de `ventana`
 * tokens hacia atrás del objetivo, nunca en cualquier posición del texto.
 */
function objetivosConVerbo(
  tokens: string[],
  esObjetivo: (token: string) => boolean,
  verbos: RegExp[],
  ventana: number,
): string[] {
  const coincidencias: string[] = [];

  tokens.forEach((token, indice) => {
    if (!esObjetivo(token)) return;

    const desde = Math.max(0, indice - ventana);
    for (let anterior = indice - 1; anterior >= desde; anterior -= 1) {
      if (verbos.some((patron) => patron.test(tokens[anterior]))) {
        coincidencias.push(token, tokens[anterior]);
        return;
      }
    }
  });

  return coincidencias;
}

function detectarSenalesTalent(descripcion: string): SenalesTalent {
  const tokens = terminos(descripcion);

  const directas = [
    ...palabrasQueCoinciden(tokens, SENALES_TALENT_DIRECTAS),
    ...SENALES_TALENT_FRASES.flatMap((frase) =>
      secuenciaContenida(frase, tokens) ? [frase.join(" ")] : [],
    ),
  ];
  const ambiguas = palabrasQueCoinciden(tokens, SENALES_CONTRATACION_AMBIGUAS);
  const personas = [...new Set(tokens.filter(esSujetoPersona))];

  // Las ambiguas y la búsqueda genérica solo valen si la consulta nombra
  // personas: "contratar un servicio" o "incorporar IA" no contratan gente.
  const contextuales =
    personas.length > 0
      ? [
          ...ambiguas,
          ...palabrasQueCoinciden(tokens, SENALES_BUSQUEDA),
          ...personas,
        ]
      : [];

  // Colectivos y grupos no alcanzan sueltos ni con el verbo en cualquier
  // posición del texto: el verbo tiene que estar en su vecindad inmediata. Por
  // eso esta comparación usa una secuencia que conserva esos verbos aunque
  // `PALABRAS_VACIAS` los descarte ("Necesito staff para el proyecto").
  const tokensVecindad = terminosConVerbos(descripcion);
  const colectivos = COLECTIVOS_CON_VERBO.flatMap(({ colectivo, verbos }) =>
    objetivosConVerbo(
      tokensVecindad,
      (token) => token === colectivo,
      verbos,
      1,
    ),
  );
  const grupos = objetivosConVerbo(
    tokensVecindad,
    esGrupoPersona,
    VERBOS_CONTRATAR_GRUPO,
    3,
  );

  const senales = [
    ...new Set([...directas, ...contextuales, ...colectivos, ...grupos]),
  ];

  return {
    habilitada: senales.length > 0,
    senales,
    onboarding: senales.some((senal) =>
      SENALES_ONBOARDING.some((patron) => patron.test(senal)),
    ),
  };
}

function normalizar(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Palabras normalizadas, incluidas las cortas (`ERP`, `IA`, `AWS`). */
function palabras(value: string): string[] {
  return normalizar(value)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Palabras significativas para comparar contra el catálogo. */
function terminos(value: string): string[] {
  return palabras(value).filter(
    (palabra) => palabra.length >= 2 && !PALABRAS_VACIAS.has(palabra),
  );
}

/**
 * Tokens para las reglas de vecindad: como `terminos`, pero conserva los verbos
 * de colectivos y grupos que `PALABRAS_VACIAS` descarta (`necesito`, `need`).
 * Sin ellos, "Necesito staff para el proyecto" perdería el único verbo que
 * acompaña al colectivo. El resto de las señales sigue mirando `terminos`.
 */
function terminosConVerbos(value: string): string[] {
  const verbosDePersonas = [
    ...VERBOS_STAFF,
    ...VERBOS_PERSONAL,
    ...VERBOS_CONTRATAR_GRUPO,
  ];

  return palabras(value).filter(
    (palabra) =>
      palabra.length >= 2 &&
      (!PALABRAS_VACIAS.has(palabra) ||
        verbosDePersonas.some((patron) => patron.test(palabra))),
  );
}

/** ¿`aguja` aparece como secuencia contigua dentro de `pajar`? */
function secuenciaContenida(aguja: string[], pajar: string[]): boolean {
  if (aguja.length === 0 || aguja.length > pajar.length) return false;

  for (let inicio = 0; inicio <= pajar.length - aguja.length; inicio += 1) {
    let coincide = true;
    for (let indice = 0; indice < aguja.length; indice += 1) {
      if (pajar[inicio + indice] !== aguja[indice]) {
        coincide = false;
        break;
      }
    }
    if (coincide) return true;
  }

  return false;
}

function candidatosPlataforma(plataforma: string): string[] {
  return [plataforma, ...(ALIAS_PLATAFORMA[normalizar(plataforma)] ?? [])];
}

/**
 * Match de una consulta corta contra una plataforma publicada:
 * - igualdad normalizada (`Salesforce`, `salesforce`, `MÉRCADO PAGO`);
 * - el nombre publicado con palabras extra (`Google Cloud Platform`);
 * - un prefijo de varias palabras (`WhatsApp Business`).
 * No usa substring suelto: `cloud` por sí solo no es `Google Cloud`.
 */
function plataformaCoincide(consulta: string, plataforma: string): boolean {
  const consultaTokens = palabras(consulta);
  if (consultaTokens.length === 0) return false;

  return candidatosPlataforma(plataforma).some((candidato) => {
    const candidatoTokens = palabras(candidato);
    if (secuenciaContenida(candidatoTokens, consultaTokens)) return true;
    if (
      consultaTokens.length >= 2 &&
      consultaTokens.length <= candidatoTokens.length &&
      consultaTokens.every((token, indice) => candidatoTokens[indice] === token)
    ) {
      return true;
    }
    return false;
  });
}

function plataformaEnTexto(texto: string, plataforma: string): boolean {
  const textoTokens = palabras(texto);
  return candidatosPlataforma(plataforma).some((candidato) =>
    secuenciaContenida(palabras(candidato), textoTokens),
  );
}

function prefijoComun(a: string, b: string): number {
  let indice = 0;
  while (indice < a.length && indice < b.length && a[indice] === b[indice]) {
    indice += 1;
  }
  return indice;
}

/**
 * Heurística de coincidencia entre palabras: igualdad, plural simple o un
 * prefijo compartido suficientemente largo (`integrar` / `integraciones`).
 */
function terminoCoincide(a: string, b: string): boolean {
  if (a === b) return true;
  if (`${a}s` === b || `${b}s` === a) return true;
  return Math.min(a.length, b.length) >= 5 && prefijoComun(a, b) >= 5;
}

function contacto(): ContactoResultado {
  return { whatsapp: WHATSAPP_URL, email: CONTACT_EMAIL };
}

function contenidoPorRama(locale: McpLocale): Record<ServiceBranch, ServiceContent[]> {
  const messages = getMcpMessages(locale);
  return {
    craft: messages.services.craft.services,
    talent: messages.services.talent.services,
  };
}

/**
 * Devuelve los servicios publicados en el orden del catálogo. El `linea`
 * opcional filtra por rama sin alterar el orden.
 */
export function listarServicios(
  locale: McpLocale = "es",
  linea?: ServiceBranch,
): ListarServiciosResultado {
  const porRama = contenidoPorRama(locale);
  const servicios = SERVICES_CATALOG.filter(
    (entrada) => linea === undefined || entrada.branch === linea,
  ).map((entrada) => {
    const contenido = pickServiceContent(porRama, entrada);
    return {
      slug: entrada.slug,
      linea: entrada.branch,
      titulo: contenido.title,
      descripcion: contenido.description,
      url: serviceUrl(locale, entrada.slug),
    };
  });

  return { locale, servicios, contacto: contacto() };
}

/**
 * Lista las plataformas publicadas y, si se consulta una en particular,
 * responde si figura en la lista. Nunca infiere soporte para una que no está.
 */
export function plataformasSoportadas(
  locale: McpLocale = "es",
  plataforma?: string,
): PlataformasSoportadasResultado {
  const messages = getMcpMessages(locale);
  const plataformas = [...messages.integrations.platforms];
  const consultaTexto = plataforma?.trim();

  const consulta = consultaTexto
    ? consultaPlataforma(locale, consultaTexto, plataformas)
    : null;
  const noVerificadas =
    consulta && !consulta.listada ? [consulta.plataforma] : [];

  return {
    locale,
    plataformas,
    consulta,
    ...(noVerificadas.length > 0 ? { no_verificadas: noVerificadas } : {}),
    contacto: contacto(),
  };
}

function consultaPlataforma(
  locale: McpLocale,
  consultaTexto: string,
  plataformas: string[],
): ConsultaPlataforma {
  const publicada = plataformas.find((candidata) =>
    plataformaCoincide(consultaTexto, candidata),
  );

  if (!publicada) {
    return {
      plataforma: consultaTexto,
      listada: false,
      coincide_con: null,
      mensaje: COPY[locale].consultaNoListada(consultaTexto),
    };
  }

  // Un alias puede llegar a otro producto publicado (`WhatsApp` → `WhatsApp
  // Business API`): el mensaje se redacta sobre el nombre publicado, no sobre
  // la consulta, para no afirmar más de lo que dice el catálogo.
  const mismoNombre = normalizar(consultaTexto) === normalizar(publicada);
  return {
    plataforma: consultaTexto,
    listada: true,
    coincide_con: publicada,
    mensaje: mismoNombre
      ? COPY[locale].consultaListada(publicada)
      : COPY[locale].consultaAlias(publicada),
  };
}

/**
 * Cruza la descripción y las plataformas declaradas contra la lista publicada.
 * Las no listadas salen solo del input `plataformas`: no hay un catálogo
 * público de plataformas no soportadas del que inferirlas sin inventar.
 */
function plataformasMencionadas(
  locale: McpLocale,
  descripcion: string,
  plataformas: string[],
): { listadas: string[]; noListadas: string[] } {
  const publicadas = getMcpMessages(locale).integrations.platforms;
  const texto = [descripcion, ...plataformas].join(" ");

  const listadas = publicadas.filter((publicada) =>
    plataformaEnTexto(texto, publicada),
  );

  const noListadas: string[] = [];
  const vistas = new Set<string>();
  for (const plataforma of plataformas) {
    const limpia = plataforma.trim();
    if (!limpia) continue;
    if (publicadas.some((publicada) => plataformaCoincide(limpia, publicada))) {
      continue;
    }
    const clave = normalizar(limpia);
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    noListadas.push(limpia);
  }

  return { listadas, noListadas };
}

function serviciosRelevantes(
  locale: McpLocale,
  entrada: string[],
  talent: SenalesTalent,
): ServicioRelevante[] {
  const porRama = contenidoPorRama(locale);
  const terminosEntrada = [...new Set(entrada)];

  const evaluados = SERVICES_CATALOG.map((catalogo, orden) => {
    const contenido = pickServiceContent(porRama, catalogo);
    const terminosContenido = [
      ...new Set(terminos(`${contenido.title} ${contenido.description}`)),
    ];
    const coincidencias = terminosEntrada.filter((termino) =>
      terminosContenido.some((candidato) => terminoCoincide(termino, candidato)),
    );

    return {
      orden,
      servicio: {
        slug: catalogo.slug,
        linea: catalogo.branch,
        titulo: contenido.title,
        descripcion: contenido.description,
        url: serviceUrl(locale, catalogo.slug),
        coincidencias,
      } satisfies ServicioRelevante,
    };
  });

  /**
   * Cada servicio de talent se habilita por su propia señal, nunca por una
   * señal genérica que abra toda la línea: la contratación habilita
   * `technical-recruitment` y solo la incorporación habilita
   * `onboarding-integration`. `ai-assisted-hiring` no tiene señal propia y
   * queda fuera de la estimación.
   */
  const habilitadoPorSenal = (slug: string): boolean =>
    talent.habilitada &&
    (slug === "technical-recruitment" ||
      (slug === "onboarding-integration" && talent.onboarding));

  return evaluados
    .map(({ orden, servicio }) => {
      if (
        servicio.linea !== "talent" ||
        servicio.coincidencias.length > 0 ||
        !habilitadoPorSenal(servicio.slug)
      ) {
        return { orden, servicio };
      }

      // El copy publicado no repite el léxico de la consulta ("contratar
      // desarrolladores" no está en los títulos): se ofrece el servicio con la
      // señal detectada como coincidencia explícita.
      return {
        orden,
        servicio: { ...servicio, coincidencias: [...talent.senales] },
      };
    })
    .filter(({ servicio }) =>
      servicio.linea === "craft"
        ? servicio.coincidencias.length > 0
        : habilitadoPorSenal(servicio.slug),
    )
    .sort(
      (a, b) =>
        b.servicio.coincidencias.length - a.servicio.coincidencias.length ||
        a.orden - b.orden,
    )
    .slice(0, 5)
    .map((entrada) => entrada.servicio);
}

function hayVariosSistemas(descripcion: string): boolean {
  const deLaDescripcion = terminos(descripcion);
  const categorias = SYSTEM_CATEGORIES.filter((categoria) =>
    deLaDescripcion.some((termino) => terminoCoincide(termino, categoria)),
  );
  return categorias.length >= 2;
}

/**
 * Estimación orientativa y determinista: cruza la descripción y las
 * plataformas declaradas con el catálogo publicado. No consulta un LLM, no
 * llama a la red y no completa datos que no estén en `messages`.
 */
export function estimarAlcance(
  entrada: EstimarAlcanceEntrada,
): EstimarAlcanceResultado {
  const locale = entrada.locale ?? "es";
  const plataformas = entrada.plataformas ?? [];
  const messages = getMcpMessages(locale);
  const copy = COPY[locale];

  const mencionadas = plataformasMencionadas(locale, entrada.descripcion, plataformas);
  const terminosEntrada = [
    ...new Set([
      ...terminos(entrada.descripcion),
      ...terminos(plataformas.join(" ")),
      ...mencionadas.listadas.flatMap((plataforma) => terminos(plataforma)),
    ]),
  ];
  const relevantes = serviciosRelevantes(
    locale,
    terminosEntrada,
    detectarSenalesTalent(entrada.descripcion),
  );

  const intencionIntegracion = terminos(entrada.descripcion).some(
    (termino) => /^integr/.test(termino) || /^conect/.test(termino),
  );
  const plataformasDetectadas =
    mencionadas.listadas.length + mencionadas.noListadas.length;
  const diagnosticoSugerido =
    plataformasDetectadas >= 2 ||
    hayVariosSistemas(entrada.descripcion) ||
    (plataformasDetectadas >= 1 && intencionIntegracion);

  const criterios: string[] = [];
  if (relevantes.length > 0) {
    criterios.push(copy.criterioServicios(relevantes.map((servicio) => servicio.titulo)));
  } else {
    criterios.push(copy.criterioSinServicios);
  }
  if (mencionadas.listadas.length > 0) {
    criterios.push(copy.criterioPlataformasListadas(mencionadas.listadas));
  }
  if (mencionadas.noListadas.length > 0) {
    criterios.push(copy.criterioPlataformasNoListadas(mencionadas.noListadas));
  }
  if (diagnosticoSugerido) {
    criterios.push(copy.criterioDiagnostico(messages.diagnostic.label));
  }
  criterios.push(copy.criterioProceso);
  criterios.push(copy.criterioAlcance);

  return {
    locale,
    resumen: copy.resumen,
    servicios_relevantes: relevantes,
    plataformas: {
      listadas_en_catalogo: [...messages.integrations.platforms],
      mencionadas_listadas: mencionadas.listadas,
      mencionadas_no_listadas: mencionadas.noListadas,
    },
    criterios,
    diagnostico: diagnosticoSugerido
      ? { label: messages.diagnostic.label, rows: messages.diagnostic.rows }
      : null,
    etapas: messages.process.steps,
    casos:
      CASE_STUDIES.length === 0
        ? { publicados: false, mensaje: copy.casosSinPublicar }
        : { publicados: true, mensaje: copy.casosPublicados },
    proximo_paso: {
      mensaje: messages.services.detail.ctaDescription,
      whatsapp: WHATSAPP_URL,
    },
    aviso: copy.aviso,
  };
}
