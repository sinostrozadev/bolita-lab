/**
 * Contrato de la plantilla "dobla": cada rebote contra la pared DUPLICA la bola (1 → 2 → 4 → 8 …) hasta llenar el
 * recipiente, que revienta al final. Props del guion (zod) y forma del sim precalculado (`public/sim/<id>.json`).
 * Lo comparten `scripts/simular-dobla.mts` (Node) y el componente. Sin React ni Node aquí.
 */
import { z } from 'zod';

/** Palabras "de verdad" (con letras o cifras): los emoji no cuentan. */
const palabras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** Formas de recipiente implementadas (polígonos convexos regulares con un lado abajo, o círculo). */
export const FORMAS_DOBLA = ['circulo', 'hexagono', 'octogono', 'cuadrado'] as const;
export type FormaDobla = (typeof FORMAS_DOBLA)[number];

/** Paletas por generación (cada generación = un color: se VE la exponencial). */
export const PALETAS_DOBLA = ['arcoiris', 'fuego', 'hielo', 'neon'] as const;

export const GuionDobla = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** Línea fija de arriba, en inglés, ≤ 6 palabras (la imagen explica la regla). */
  gancho: z.string().min(1).max(40).refine((t) => palabras(t) <= 6, 'gancho: máximo 6 palabras'),
  forma: z.enum(FORMAS_DOBLA).default('circulo'),
  paleta: z.enum(PALETAS_DOBLA).default('arcoiris'),
  /** Regla: en cuántas bolas se parte cada una al rebotar (×2 o ×3). */
  regla: z.enum(['x2', 'x3']).default('x2'),
  /** Semilla de la física; si falta se deriva del id. `preparar-dobla --buscar N` elige una. */
  semilla: z.number().int().nonnegative().optional(),
  /** Radio inicial de la bola (px) y factor de achique por generación. */
  radio: z.number().min(30).max(110).default(70),
  achique: z.number().min(0.7).max(0.98).default(0.86),
  /** Semitono base de la escala (MIDI) para las notas de duplicación. */
  tonica: z.number().int().min(36).max(72).default(60),
  /** Lo escribe preparar-dobla (cuadros totales). */
  duracionFrames: z.number().int().positive().optional(),
});
export type GuionDobla = z.input<typeof GuionDobla>;
export type GuionDoblaValidado = z.output<typeof GuionDobla>;

/**
 * Sim compacto. Posiciones: por cuadro, un string base64 de Int16 little-endian [x0*2, y0*2, x1*2, y1*2, …] con las
 * bolas vivas en ese cuadro (las bolas nunca mueren: el índice es estable y se agregan al final).
 */
export type SimDobla = {
  version: 1;
  fps: number;
  duracionFrames: number;
  forma: FormaDobla;
  /** Recipiente: centro, "radio" (circunradio del polígono o radio del círculo), lados (0 = círculo), grosor. */
  recipiente: { cx: number; cy: number; r: number; lados: number; grosor: number };
  /** Cuadro en que revienta (desde ahí no hay pared). */
  frameEstallido: number;
  /** Radio (px) por generación. */
  radios: number[];
  /** Por bola: cuadro en que nace. */
  nacimiento: number[];
  /** Duplicaciones: [cuadro, índice de la bola que rebotó, índice de la nueva, generación nueva]. */
  splits: [number, number, number, number][];
  /** Llenado (0–1000) por cuadro. */
  llenado: number[];
  /** Llenado al que revienta (0–1000). */
  llenadoMeta: number;
  pos: string[];
};
