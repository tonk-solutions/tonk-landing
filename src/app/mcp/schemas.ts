/**
 * Esquemas de entrada de las herramientas MCP.
 *
 * Viven separados de la lógica pura para que el servidor y los tests validen
 * exactamente lo mismo, y para que los límites de tamaño queden en un solo
 * lugar. Las herramientas son de solo lectura: acá no hay defaults que cambien
 * datos ni campos que acepten estructuras abiertas.
 */

import * as z from "zod/v4";

import { MCP_LOCALES } from "./messages";

export const MCP_MAX_DESCRIPTION_LENGTH = 2000;
export const MCP_MAX_PLATFORMS = 20;
export const MCP_MAX_PLATFORM_LENGTH = 60;

export const localeSchema = z.enum(MCP_LOCALES);

export const listarServiciosInputSchema = z.object({
  locale: localeSchema.optional(),
  linea: z.enum(["craft", "talent"]).optional(),
});

export const plataformasSoportadasInputSchema = z.object({
  locale: localeSchema.optional(),
  plataforma: z.string().trim().min(1).max(MCP_MAX_PLATFORM_LENGTH).optional(),
});

export const estimarAlcanceInputSchema = z.object({
  descripcion: z.string().trim().min(1).max(MCP_MAX_DESCRIPTION_LENGTH),
  plataformas: z
    .array(z.string().trim().min(1).max(MCP_MAX_PLATFORM_LENGTH))
    .max(MCP_MAX_PLATFORMS)
    .optional(),
  locale: localeSchema.optional(),
});

export type ListarServiciosInput = z.infer<typeof listarServiciosInputSchema>;
export type PlataformasSoportadasInput = z.infer<typeof plataformasSoportadasInputSchema>;
export type EstimarAlcanceInput = z.infer<typeof estimarAlcanceInputSchema>;
