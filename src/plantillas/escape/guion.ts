/**
 * Contrato de la plantilla LARGA "escape" (2026-12-15): una bola rompe 100 capas repartidas en MUNDOS anidados
 * (cada mundo es una prisión de capas con vida numerada, como la plantilla `rompe`, pero 16:9 y con mecánicas
 * nuevas por mundo: ladrillos blindados, capas que se regeneran, varias bolas). Al escapar de un mundo la cámara
 * se aleja y revela que estaba dentro de una prisión más grande. Lo comparten scripts/simular-escape.mts y el
 * componente de Remotion. Sin React ni Node aquí.
 */
import { z } from 'zod';

export const FORMAS_ESCAPE = ['ladrillos', 'anillos', 'espiral'] as const;

/** Paletas (de adentro hacia afuera), ≥ 8 colores. */
export const PALETAS_ESCAPE = {
  arcoiris: ['#FF4D5B', '#FF8A3D', '#FFE23D', '#3DFF8F', '#2EF2FF', '#3D8BFF', '#9D5CFF', '#FF3DCA'],
  neon: ['#2EF2FF', '#C8FF3D', '#FFE23D', '#FF8A3D', '#FF3DCA', '#9D5CFF', '#3D8BFF', '#3DFF8F'],
  fuego: ['#FFF3A0', '#FFE23D', '#FFB43D', '#FF8A3D', '#FF5A3D', '#FF3D7A', '#C23DFF', '#7A3DFF'],
  hielo: ['#E8FBFF', '#9FF3FF', '#2EF2FF', '#3DC8FF', '#3D8BFF', '#5C6BFF', '#9D5CFF', '#C83DFF'],
  selva: ['#E9FF8A', '#C8FF3D', '#7DFF5C', '#3DFF8F', '#3DFFC8', '#2EF2FF', '#3DC8FF', '#FFE23D'],
  oro: ['#FFF6C8', '#FFE23D', '#FFC83D', '#FFA83D', '#E8B04A', '#FFD27A', '#FFF09A', '#FFB43D'],
  sangre: ['#FFC8C8', '#FF8A8A', '#FF4D5B', '#FF3D7A', '#E0245A', '#C2185B', '#9D1C4A', '#FF2D2D'],
  vacio: ['#C8C8FF', '#A99CFF', '#9D5CFF', '#7A5CFF', '#5C6BFF', '#C83DFF', '#FF3DCA', '#E8E8FF'],
} as const;
export type PaletaEscape = keyof typeof PALETAS_ESCAPE;

export const Mundo = z.object({
  /** Nombre corto en INGLÉS, en mayúsculas en pantalla (≤ 14 letras). */
  nombre: z.string().min(1).max(14),
  /** Línea de la tarjeta al entrar (mejora o contratiempo), ≤ 22 letras, inglés. */
  aviso: z.string().max(22).optional(),
  /** Tipo del aviso: mejora (verde), contratiempo (rojo), jefe (oro). */
  tipoAviso: z.enum(['mejora', 'contra', 'jefe', 'info']).default('info'),
  forma: z.enum(FORMAS_ESCAPE).default('ladrillos'),
  paleta: z.enum(Object.keys(PALETAS_ESCAPE) as [PaletaEscape, ...PaletaEscape[]]),
  capas: z.number().int().min(1).max(8),
  vidas: z.array(z.number().int().min(1)),
  danos: z.array(z.number().int().min(1)),
  ladrillos: z.array(z.number().int().min(1).max(28)),
  velocidades: z.array(z.number().min(300).max(5000)),
  giro: z.number().min(0).max(2).default(0.35),
  /** Ladrillos blindados por capa (no se rompen a golpes; caen con la capa). */
  blindados: z.array(z.number().int().min(0)).optional(),
  /** Regeneración por capa (vida por segundo). */
  regen: z.array(z.number().min(0)).optional(),
  /** Cuántas bolas (1–40). */
  bolas: z.number().int().min(1).max(40).default(1),
  semilla: z.number().int().min(0),
  /** Duración ideal del mundo (s) para --buscar. */
  objetivo: z.number().positive().default(40),
  /** Pulso de curación: cada `cada` s, todo ladrillo vivo recupera `cura`·vida máxima (tope: la máxima). */
  pulso: z.object({ cada: z.number().positive(), cura: z.number().min(0).max(1) }).optional(),
  /** Cámara lenta en el escape (factor, p. ej. 3). Solo el jefe. */
  lento: z.number().min(1).max(6).optional(),
  /** Refuerzo a mitad de mundo: a los `en` s entran `bolas` bolas nuevas desde el centro (evento visible). */
  refuerzo: z.object({ en: z.number().positive(), bolas: z.number().int().min(1).max(8) }).optional(),
});
export type Mundo = z.infer<typeof Mundo>;

export const GuionEscape = z.object({
  id: z.string().min(1),
  /** Pregunta fija arriba a la izquierda (inglés, ≤ 6 palabras). */
  pregunta: z.string().max(40),
  mundos: z.array(Mundo).min(1),
  duracionFrames: z.number().int().positive().optional(),
  /** Solo la arena, sin HUD (para la carátula). */
  sinHud: z.boolean().optional(),
});
export type GuionEscape = z.infer<typeof GuionEscape>;

/** Sim de un mundo, con tiempos LOCALES (cuadro 0 = inicio del mundo en el video). */
export type SimMundo = {
  inicio: number; // cuadro global de inicio
  duracion: number; // cuadros que ocupa (incluye el destello final)
  escapeFrame: number; // cuadro local del escape
  capaBase: number; // capas rotas antes de este mundo
  radios: number[];
  capas: { n: number; vida: number; a0: number; w: number; dano: number; regen: number; blind: number[] }[];
  radiosBola: number[];
  colores: string[];
  /** Posiciones por bola: pos[b][2*(f+preroll)] */
  pos: number[][];
  /** [f×100, tipo, capa, ladrillo, vidaDespues, x, y, bola] — tipo 0 golpe, 1 rompe, 2 cruce, 3 escape, 4 golpe blindado, 5 pulso de curación (vida nueva). */
  eventos: number[][];
  /** Cámara lenta en cuadros LOCALES de la simulación: [desde, desde+largo] se muestran a 1/factor. */
  lento?: { desde: number; largo: number; factor: number };
  /** Cuadro local (sim) en que entra cada bola (0 = desde el inicio). */
  activa?: number[];
};

/** Cuadro local de video → cuadro (fraccionario) de la simulación, con la cámara lenta. */
export const aSimLocal = (sm: Pick<SimMundo, 'lento'>, v: number) => {
  const l = sm.lento;
  if (!l || v < l.desde) return v;
  if (v < l.desde + l.largo * l.factor) return l.desde + (v - l.desde) / l.factor;
  return v - l.largo * (l.factor - 1);
};
/** Inversa: cuadro de la simulación → cuadro local de video. */
export const aVideoLocal = (sm: Pick<SimMundo, 'lento'>, f: number) => {
  const l = sm.lento;
  if (!l || f < l.desde) return f;
  if (f < l.desde + l.largo) return l.desde + (f - l.desde) * l.factor;
  return f + l.largo * (l.factor - 1);
};

export type SimEscape = {
  version: 1;
  id: string;
  fps: number;
  preroll: number;
  centro: [number, number];
  duracionFrames: number;
  /** Cuadro en que empieza el final (estadísticas). */
  finalFrame: number;
  totalCapas: number;
  mundos: SimMundo[];
  /** Teaser: los primeros `frames` cuadros muestran el jefe desde su cuadro local `desde`. */
  teaser: { frames: number; desde: number };
};
export const EVX = { golpe: 0, rompe: 1, cruce: 2, escape: 3, blindado: 4, cura: 5 } as const;

/** 1234 → "1,234"; 12_345 → "12.3K"; 1_234_567 → "1.23M". Máximo ~5 caracteres visibles. */
export const corto = (v: number): string => {
  const n = Math.max(0, Math.floor(v));
  if (n < 10_000) return n >= 1000 ? `${Math.floor(n / 1000)},${String(n % 1000).padStart(3, '0')}` : String(n);
  if (n < 1_000_000) { const k = n / 1000; return `${k < 100 ? k.toFixed(1).replace(/\.0$/, '') : Math.floor(k)}K`; }
  const m = n / 1_000_000; return `${m < 10 ? m.toFixed(2).replace(/\.?0+$/, '') : m < 100 ? m.toFixed(1).replace(/\.0$/, '') : Math.floor(m)}M`;
};
