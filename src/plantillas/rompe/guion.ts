/**
 * Contrato de la plantilla "rompe" (2026-11-26): una bola encerrada en capas concéntricas con VIDA (número
 * sobre cada ladrillo) tiene que romperlas para salir. Lo comparten el simulador de Node
 * (`scripts/simular-rompe.mts`) y el componente de Remotion. Sin React ni Node aquí: solo tipos y zod.
 */
import { z } from 'zod';

const palabras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/**
 * Forma de las capas:
 * - `ladrillos`: cada anillo partido en `ladrillos[k]` ladrillos curvos, cada uno con su vida. Hay que romper UNO y
 *   colarse por el hueco; cuando la bola toca la capa siguiente a través del hueco, la capa atravesada se desmorona.
 * - `anillos`: cada capa es un anillo entero con UNA vida; al llegar a 0 estalla completo.
 * - `espiral`: como `ladrillos`, pero cada anillo va desfasado medio ladrillo respecto del anterior y gira más
 *   rápido (se ve como una espiral de ladrillos que se enrosca).
 */
export const FORMAS_ROMPE = ['ladrillos', 'anillos', 'espiral'] as const;

/** Paletas (de adentro hacia afuera). Cada una con ≥ 7 colores; se toman los primeros `capas`. */
export const PALETAS_ROMPE = {
  arcoiris: ['#FF4D5B', '#FF8A3D', '#FFE23D', '#3DFF8F', '#2EF2FF', '#3D8BFF', '#9D5CFF', '#FF3DCA'],
  neon: ['#2EF2FF', '#C8FF3D', '#FFE23D', '#FF8A3D', '#FF3DCA', '#9D5CFF', '#3D8BFF', '#3DFF8F'],
  fuego: ['#FFF3A0', '#FFE23D', '#FFB43D', '#FF8A3D', '#FF5A3D', '#FF3D7A', '#C23DFF', '#7A3DFF'],
  hielo: ['#E8FBFF', '#9FF3FF', '#2EF2FF', '#3DC8FF', '#3D8BFF', '#5C6BFF', '#9D5CFF', '#C83DFF'],
} as const;
export type PaletaRompe = keyof typeof PALETAS_ROMPE;

export const GuionRompe = z.object({
  id: z.string().min(1),
  /** Única línea de texto, arriba, en INGLÉS (≤ 6 palabras). */
  texto: z.string().min(1).max(40).refine((t) => palabras(t) <= 6, 'texto: máximo 6 palabras'),
  forma: z.enum(FORMAS_ROMPE).default('ladrillos'),
  paleta: z.enum(Object.keys(PALETAS_ROMPE) as [PaletaRompe, ...PaletaRompe[]]).default('arcoiris'),
  /** Número de capas (anillos), de 3 a 7. */
  capas: z.number().int().min(3).max(7).default(6),
  /** Vida de cada ladrillo por capa (de adentro hacia afuera). Largo = `capas`. */
  vidas: z.array(z.number().int().min(1).max(9999)),
  /** Daño de la bola mientras rompe cada capa (sube al atravesar). Largo = `capas`. */
  danos: z.array(z.number().int().min(1).max(9999)),
  /** Ladrillos por capa (forma ladrillos/espiral). Largo = `capas`. En `anillos` se ignora (1 por capa). */
  ladrillos: z.array(z.number().int().min(1).max(24)).optional(),
  /** Rapidez de la bola por capa (px/s). Largo = `capas`. */
  velocidades: z.array(z.number().min(400).max(5000)),
  /** Giro de los anillos (rad/s, alterna el sentido). 0 = quietos. */
  giro: z.number().min(0).max(2).default(0.35),
  /** Semilla de la física (dirección inicial y fase de los anillos). */
  semilla: z.number().int().min(0),
  /** Duración del video (la escribe preparar-rompe). */
  duracionFrames: z.number().int().positive().optional(),
});
export type GuionRompe = z.infer<typeof GuionRompe>;

export const GuionRompeValidado = GuionRompe.superRefine((g, ctx) => {
  for (const campo of ['vidas', 'danos', 'velocidades', 'ladrillos'] as const) {
    const v = g[campo];
    if (v && v.length !== g.capas) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${campo}: debe tener ${g.capas} valores (uno por capa)` });
  }
  if (g.forma !== 'anillos' && !g.ladrillos) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'ladrillos: obligatorio en forma ladrillos/espiral' });
});

/** Geometría y eventos del sim (public/sim/<id>.json). Coordenadas en px enteros del lienzo 1080×1920. */
export type SimRompe = {
  version: 1;
  id: string;
  fps: number;
  /** La física arranca `preroll` cuadros antes del cuadro 0 del video (la bola ya viene lanzada). */
  preroll: number;
  semilla: number;
  forma: (typeof FORMAS_ROMPE)[number];
  duracionFrames: number;
  /** Cuadro (del video) en que la bola sale por fuera de la última capa. */
  escapeFrame: number;
  centro: [number, number];
  /** Radio interior de cada capa y radio exterior de la última: radios[k]..radios[k+1]. */
  radios: number[];
  /** Por capa: ladrillos, vida inicial, ángulo inicial (rad ×1000) y giro (rad/s ×1000) — ángulo(f) = a0 + w·(f + preroll)/fps. */
  capas: { n: number; vida: number; a0: number; w: number; dano: number }[];
  /** Radio de la bola por nivel (nivel = capa que está rompiendo). */
  radiosBola: number[];
  colores: string[];
  /** Posición de la bola desde el cuadro −preroll: el cuadro f del video está en el índice (f + preroll). */
  pos: number[];
  /**
   * Eventos ordenados por tiempo: [f×100, tipo, capa, ladrillo, vidaDespues, x, y]
   * tipo 0 = golpe, 1 = ladrillo roto, 2 = capa atravesada (se desmorona `capa`), 3 = escape.
   * f es el cuadro del video con decimales (×100, entero): el audio usa el instante exacto.
   */
  eventos: number[][];
};
export const EV = { golpe: 0, rompe: 1, cruce: 2, escape: 3 } as const;
