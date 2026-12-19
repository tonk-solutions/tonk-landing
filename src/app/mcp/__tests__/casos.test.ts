// @vitest-environment node

/**
 * La rama "hay casos publicados" solo se ejecuta cuando `CASE_STUDIES` no está
 * vacío, y hoy el catálogo está vacío. Se cubre con el módulo mockeado para que
 * la rama no quede sin test y el mensaje siga siendo solo informativo: el
 * endpoint no puede afirmar una política (por ejemplo, cómo se comparten los
 * detalles) que el sitio no publica.
 */

import { describe, expect, it, vi } from "vitest";
import type { CaseStudy } from "../../cases/catalog";
import { estimarAlcance } from "../tools";

vi.mock("../../cases/catalog", () => ({
  // La rama solo mira `CASE_STUDIES.length`: no hace falta copy de caso real.
  CASE_STUDIES: [{} as CaseStudy],
}));

const LOCALES = ["es", "en"] as const;

describe("estimar_alcance · casos publicados", () => {
  it.each(LOCALES)(
    "con CASE_STUDIES cargado el mensaje solo informa que hay casos (%s)",
    (locale) => {
      const resultado = estimarAlcance({
        descripcion: "¿tienen casos de éxito en retail?",
        locale,
      });

      expect(resultado.casos.publicados).toBe(true);
      expect(resultado.casos.mensaje).toBe(
        locale === "es"
          ? "Hay casos publicados."
          : "There are published cases.",
      );
    },
  );
});
