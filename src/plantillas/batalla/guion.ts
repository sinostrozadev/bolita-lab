/**
 * Contrato del MOTOR "batalla en una pantalla" (2026-12-18). Un guion JSON describe la arena, las entidades (países,
 * héroes, jefes, oleadas), las armas, los recogibles, las trampas, la progresión de niveles y la regla de victoria.
 * Lo comparten el motor (motor.ts, sin React ni Node), scripts/simular-batalla.mts y el componente de Remotion.
 *
 * Cada video del banco (docs/IDEAS-BATALLA.md) es una CONFIGURACIÓN: "todos contra todos" (idea 3), "dos bandos"
 * (idea 2: `equipo` + victoria `ultimo-equipo`), "asedio" (idea 1: un `fijo` con mucha vida + `oleadas` + victoria
 * `objetivo`), "jefe final" (idea 8: igual que asedio con el jefe como cazador).
 */
import { z } from 'zod';

/** Banderas dibujadas en código (sin imágenes externas). `h`/`v` = franjas horizontales/verticales con proporciones. */
export const TIPOS_BANDERA = ['h', 'v', 'chile', 'japon', 'brasil', 'argentina', 'mexico', 'colombia', 'peru'] as const;
export const Bandera = z.object({
  tipo: z.enum(TIPOS_BANDERA),
  colores: z.array(z.string().regex(/^#[0-9A-Fa-f]{6}$/)).min(1).max(4),
  proporciones: z.array(z.number().positive()).optional(),
});
export type Bandera = z.infer<typeof Bandera>;

/** PIEL del combatiente (intercambiable, no toca el motor): bandera de país o cuerpo de color con patrón. La cara,
 *  las expresiones y los poderes son los mismos para cualquier piel. */
export const Piel = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('bandera'), bandera: Bandera }),
  z.object({ tipo: z.literal('color'), colores: z.array(z.string().regex(/^#[0-9A-Fa-f]{6}$/)).min(1).max(3), patron: z.enum(['liso', 'rayas', 'lunares', 'estrella']).default('liso') }),
]);
export type Piel = z.infer<typeof Piel>;

export const ARMAS = ['laser', 'sierra', 'misiles'] as const;
export type Arma = (typeof ARMAS)[number];
export const RECOGIBLES = ['laser', 'sierra', 'misiles', 'x2', 'escudo', 'botiquin'] as const;
export type Recogible = (typeof RECOGIBLES)[number];
export const TRAMPAS = ['pinchos', 'puerta-div2', 'puerta-x2'] as const;
export type Trampa = (typeof TRAMPAS)[number];

export const Entidad = z.object({
  /** En pantalla en MAYÚSCULAS (≤ 10 letras para que se lea en el teléfono). */
  nombre: z.string().min(1).max(10),
  /** Color de la entidad (anillo, estela, barra de vida). */
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  piel: Piel,
  vida: z.number().positive().default(100),
  radio: z.number().min(12).max(160).default(44),
  velocidad: z.number().min(0).max(600).default(190),
  /** Sin equipo = todos contra todos. Con equipo: no hay fuego amigo. */
  equipo: z.string().optional(),
  /** cazador: se mueve, recoge, pelea. fijo: no se mueve (fortaleza del asedio). */
  ia: z.enum(['cazador', 'fijo']).default('cazador'),
  armas: z.array(z.enum(ARMAS)).default([]),
  /** Posición inicial en fracción de la arena (0..1). Si falta, se reparten en el perímetro. */
  pos: z.tuple([z.number(), z.number()]).optional(),
});
export type Entidad = z.infer<typeof Entidad>;

const Pesos = <T extends readonly [string, ...string[]]>(k: T) => z.record(z.enum(k), z.number().min(0));

export const GuionBatalla = z.object({
  id: z.string().min(1),
  /** Título fijo arriba (≤ 34 letras). */
  titulo: z.string().max(34),
  semilla: z.number().int().min(0),
  arena: z.object({
    ancho: z.number().default(1400),
    alto: z.number().default(900),
    /** La arena se cierra hacia el centro entre `desde` y `hasta` (s) hasta `minimo` (fracción del lado). */
    cierre: z.object({ desde: z.number(), hasta: z.number(), minimo: z.number().min(0.1).max(1) }),
    /** Muerte súbita tras el cierre: vida/s que pierde cada uno (sube 50 % cada 10 s). */
    subita: z.number().min(0).default(2),
    obstaculos: z.array(z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })).default([]),
  }),
  entidades: z.array(Entidad).min(2).max(24),
  /** Entidades que entran a mitad (asedio, oleadas). Nacen en el borde. */
  oleadas: z.array(z.object({ en: z.number().positive(), entidades: z.array(Entidad).min(1) })).default([]),
  bases: z.boolean().default(true),
  recogibles: z.object({
    primero: z.number().min(0).default(1),
    /** Cuántos caen juntos al principio (arranque rápido). */
    inicial: z.number().int().min(0).default(5),
    cada: z.number().positive().default(2.4),
    max: z.number().int().min(1).default(6),
    pesos: Pesos(RECOGIBLES),
  }),
  trampas: z.object({
    primero: z.number().min(0).default(8),
    cada: z.number().positive().default(6),
    duracion: z.number().positive().default(14),
    max: z.number().int().min(0).default(3),
    pesos: Pesos(TRAMPAS),
  }),
  niveles: z.object({
    /** XP acumulado para llegar a cada nivel (índice 0 = nivel 1). */
    umbrales: z.array(z.number().min(0)).default([0, 30, 80, 150, 240, 360, 520]),
    xpPorDano: z.number().min(0).default(1),
    xpPorEliminar: z.number().min(0).default(70),
    /** Crecimiento del radio por nivel (fracción). */
    crecimiento: z.number().min(0).max(0.5).default(0.11),
    /** Vida máxima extra por nivel (fracción de la base). */
    vidaExtra: z.number().min(0).max(1).default(0.22),
  }).default({}),
  /** Multiplicador global de daño (afinar duración). */
  dano: z.number().positive().default(1),
  victoria: z.union([z.literal('ultimo'), z.literal('ultimo-equipo'), z.object({ objetivo: z.string() })]).default('ultimo'),
  duracionMax: z.number().positive().default(110),
  /** Segundos de presentación y de cierre (ganador). */
  intro: z.number().min(0).default(3.5),
  outro: z.number().min(0).default(6),
  duracionFrames: z.number().int().positive().optional(),
  sinHud: z.boolean().optional(),
});
export type GuionBatalla = z.infer<typeof GuionBatalla>;
export type GuionBatallaEntrada = z.input<typeof GuionBatalla>;

// ---------------- Salida de la simulación (public/sim/<id>.json) ----------------
/** Códigos de evento. Fila: [f, tipo, a, b, x, y, v, w] (f = cuadro de la simulación). */
export const EV = {
  golpe: 0, // a ataca a b (a=-1: trampa/muro), v = daño, w = fuente (FUENTE)
  bloqueo: 1, // escudo de b bloquea a a
  recoge: 2, // a recoge; v = índice en RECOGIBLES; w = id del ítem
  elimina: 3, // a elimina a b (a=-1: muro/trampa)
  nivel: 4, // a sube a nivel v
  puerta: 5, // a cruza puerta; v: 0 = ÷2, 1 = ×2
  base: 6, // cae la base de a
  cierre: 7, // empieza el cierre
  laser: 8, // a dispara a b; v = cuadros del rayo
  misil: 9, // a lanza misil w hacia b
  explota: 10, // misil w explota en (x,y); b = golpeado o -1
  gana: 11, // a gana
  casi: 12, // a sobrevive con poca vida (v = % de vida)
  oleada: 13, // entra a
  subita: 14, // empieza la muerte súbita
} as const;
export const FUENTE = { laser: 0, sierra: 1, misil: 2, choque: 3, pinchos: 4, muro: 5, subita: 6 } as const;

/** Estado empaquetado por entidad y cuadro: [x, y, vida, banderas, xp]. */
export const ESTADO_N = 5;
export const desempacar = (b: number) => ({
  nivel: b & 15,
  laser: (b >> 4) & 3,
  sierra: (b >> 6) & 3,
  misiles: (b >> 8) & 3,
  escudo: ((b >> 10) & 1) === 1,
  x2: ((b >> 11) & 1) === 1,
  vivo: ((b >> 12) & 1) === 1,
  objetivo: ((b >> 13) & 31) === 31 ? -1 : (b >> 13) & 31,
});
export const empacar = (o: ReturnType<typeof desempacar>) =>
  (o.nivel & 15) | ((o.laser & 3) << 4) | ((o.sierra & 3) << 6) | ((o.misiles & 3) << 8) | ((o.escudo ? 1 : 0) << 10) | ((o.x2 ? 1 : 0) << 11) |
  ((o.vivo ? 1 : 0) << 12) | (((o.objetivo < 0 ? 31 : o.objetivo) & 31) << 13);

export type SimEntidad = {
  nombre: string; color: string; piel: Piel; equipo: string | null; ia: 'cazador' | 'fijo';
  radio: number; vida: number; base: [number, number] | null; nace: number;
};
export type SimBatalla = {
  version: 1;
  id: string;
  fps: number;
  W: number; H: number;
  /** Cuadros de simulación grabados (incluye la celebración tras el final). */
  frames: number;
  /** Cuadro (sim) en que se decide el ganador. */
  finF: number;
  ganador: number;
  intro: number; // cuadros de video antes de la simulación
  duracionFrames: number; // video total
  ents: SimEntidad[];
  /** est[e] = [x,y,vida,banderas,xp] × frames (enteros). Antes de nacer: vida 0 y no vivo. */
  est: number[][];
  eventos: number[][];
  /** [id, f0, f1, tipoIdx, x, y, tomadoPor] */
  items: number[][];
  /** [id, f0, f1, tipoIdx, x, y, orientación (0 h, 1 v)] */
  trampas: number[][];
  /** {id, a, f0, pts:[x,y,…] por cuadro} */
  misiles: { id: number; a: number; f0: number; pts: number[] }[];
  obstaculos: { x: number; y: number; w: number; h: number }[];
  cierre: { desde: number; hasta: number; minimo: number };
  /** Nivel por umbral (para el HUD). */
  umbrales: number[];
  crecimiento: number; vidaExtra: number;
  drama: Drama;
  /** Relato (narración lateral, rótulos de poderes, cámara lenta): lo agrega relato.ts en --preparar. */
  relato?: Relato;
};
export type LineaRelato = { f0: number; f1: number; texto: string; color: string; prioridad: number };
export type Rotulo = { f0: number; f1: number; ent: number; poder: string; texto: string; uso: boolean };
/** Mapa video→simulación: nudos [cuadroVideo, cuadroSim] (lineal entre nudos). */
export type Relato = { narracion: LineaRelato[]; rotulos: Rotulo[]; tiempo: [number, number][] };
export type Drama = {
  duracion: number; cambiosLider: number; minGanador: number; liderEnDosTercios: boolean; fraccionLiderGanador: number;
  maxHuecoGrande: number; duelo: number; casis: number; primera: number; entre: number; puntaje: number; valido: boolean;
};

/** Rectángulo de la arena en el segundo t de simulación (se cierra hacia el centro con suavizado). */
export const arenaEn = (W: number, H: number, c: { desde: number; hasta: number; minimo: number }, t: number) => {
  const u0 = Math.max(0, Math.min(1, (t - c.desde) / (c.hasta - c.desde)));
  const u = u0 * u0 * (3 - 2 * u0);
  const s = 1 - (1 - c.minimo) * u;
  const w = W * s, h = H * s;
  return { x0: (W - w) / 2, y0: (H - h) / 2, x1: (W + w) / 2, y1: (H + h) / 2, u };
};
export const nivelDeXp = (umbrales: number[], xp: number) => { let n = 1; for (let i = 0; i < umbrales.length; i++) if (xp >= umbrales[i]) n = i + 1; return Math.min(15, n); };
export const radioEn = (base: number, nivel: number, crec: number) => base * (1 + crec * (nivel - 1));
export const vidaMaxEn = (base: number, nivel: number, extra: number) => base * (1 + extra * (nivel - 1));
