/**
 * Contrato de la plantilla "fusion" (tipo 2048): props del guion (zod) y forma del sim precalculado
 * (`public/sim/<id>.json`). Lo comparten scripts/simular-fusion.mts y el componente de Remotion.
 * Sin React ni Node aquí: solo tipos y zod.
 */
import { z } from 'zod';

/** Recipientes implementados. */
export const RECIPIENTES = ['circulo', 'caja'] as const;
export type Recipiente = (typeof RECIPIENTES)[number];

/** Paletas por nivel (la del último nivel siempre es dorada: es la meta). */
export const PALETAS_FUSION = ['neon', 'fuego', 'hielo'] as const;

export const GuionFusion = z.object({
  id: z.string().min(1),
  /** Única línea de texto arriba, en inglés, ≤ 4 palabras. Si falta: "Reach <meta>?". */
  gancho: z.string().max(28).optional(),
  recipiente: z.enum(RECIPIENTES).default('circulo'),
  /** Base de la escalera: 2 → 2, 4, 8 … ; 3 → 3, 9, 27 … (con base 3 se funden TRES iguales que se tocan). */
  base: z.union([z.literal(2), z.literal(3)]).default(2),
  /** Cantidad de peldaños (niveles) de la escalera: base 2 con 11 → meta 2048; 10 → 1024; 9 → 512. */
  peldanos: z.number().int().min(6).max(11).default(11),
  paleta: z.enum(PALETAS_FUSION).default('neon'),
  /** Semilla de la física (la elige `simular-fusion.mts --buscar N`). Si falta, sale del id. */
  semilla: z.number().int().nonnegative().optional(),
  /** Física y ritmo (opcionales; los valores por defecto están calibrados para 20–26 s con meta 2048). */
  fisica: z.object({
    /** Segundos entre bolas que entran. */
    intervalo: z.number().min(0.08).max(2).optional(),
    /** La bola que entra puede ser hasta (nivel máximo actual − desfase). */
    desfase: z.number().int().min(1).max(8).optional(),
    gravedad: z.number().min(500).max(8000).optional(),
    restitucion: z.number().min(0.2).max(1).optional(),
    /** Probabilidad de que la boca suelte el número de un nivel "sin pareja" (si no, uno chico al azar). */
    ayuda: z.number().min(0).max(1).optional(),
  }).optional(),
  /** La escribe preparar-fusion (cuadros totales). */
  duracionFrames: z.number().int().positive().optional(),
});
export type GuionFusion = z.infer<typeof GuionFusion>;

/** Valor numérico del nivel k (0 = la bola más chica). */
export const valorNivel = (base: number, k: number) => Math.round(Math.pow(base, k + 1));

/** Evento del sim (t en segundos de video). */
export type EventoFusion =
  | { tipo: 'fusion'; frame: number; t: number; x: number; y: number; nivel: number; id: number; padres: [number, number, number][] /* x, y, r */ }
  | { tipo: 'rebote'; frame: number; t: number; x: number; y: number; fuerza: number; nivel: number }
  | { tipo: 'choque'; frame: number; t: number; x: number; y: number; fuerza: number; nivel: number }
  | { tipo: 'entra'; frame: number; t: number; x: number; y: number; nivel: number; id: number }
  | { tipo: 'meta'; frame: number; t: number; x: number; y: number; nivel: number; id: number };

export type SimFusion = {
  version: 1;
  id: string;
  fps: number;
  base: number;
  peldanos: number;
  recipiente: Recipiente;
  /** Geometría del recipiente: círculo (cx, cy, r) o caja (x0, y0, x1, y1). Boca = punto de entrada. */
  geo: { cx: number; cy: number; r: number; x0: number; y0: number; x1: number; y1: number; bocaX: number; bocaY: number };
  duracionFrames: number;
  /** Cuadro en que nace la meta. */
  metaFrame: number;
  semilla: number;
  /** Por cuadro: [id, x, y, r, nivel, …] (enteros). */
  cuadros: number[][];
  /** Nivel máximo presente/alcanzado por cuadro. */
  maxNivel: number[];
  eventos: EventoFusion[];
  /** Métricas de drama (las calcula el simulador; documentadas en el README). */
  drama: Record<string, number>;
};
