/**
 * Contrato de la plantilla "ultimo" (LARGO 16:9, 2026-11-26): "LAST ONE STANDING". N países (bolitas-bandera)
 * parten apilados arriba en cada etapa, bajan por una pista de obstáculos distinta (generada con semilla) y el
 * ÚLTIMO en cruzar la meta queda eliminado (cartel a pantalla completa "50. NOMBRE"). La siguiente etapa corre
 * con uno menos, hasta el duelo final. Lo comparten el simulador de Node (`scripts/simular-ultimo.mts`) y el
 * componente de Remotion. Sin React ni Node aquí: solo tipos y zod.
 */
import { z } from 'zod';

export const ParticipanteUltimo = z.object({
  /** Nombre en INGLÉS, en mayúsculas (va en el cartel de eliminación y en las etiquetas de los rezagados). */
  nombre: z.string().min(1).max(24),
  /** Emoji de bandera (se dibuja con Noto Color Emoji dentro de la bolita). */
  bandera: z.string().min(1),
});

export const GuionUltimo = z.object({
  id: z.string().min(1),
  /** Pregunta grande de los primeros 3 s (inglés). */
  pregunta: z.string().min(1).max(40).default('WHICH COUNTRY SURVIVES?'),
  participantes: z.array(ParticipanteUltimo).min(3).max(64),
  /** Semilla del torneo completo (pistas, apilado, agitador). El resultado sale de la física. */
  semilla: z.number().int().min(0),
  /** Lo pone el preparar (duración total del sim en cuadros de 30 fps). */
  duracionFrames: z.number().int().positive().optional(),
});
export type GuionUltimo = z.infer<typeof GuionUltimo>;

/** Segmento de pista: [x1, y1, x2, y2, grosor, tipo] (tipo 0 rampa, 1 bumper, 2 pared, 3 compuerta). */
export type SegUltimo = [number, number, number, number, number, number];
/** Molino: centro, largo del brazo (centro → punta), grosor, velocidad angular (rad/s), fase, brazos (2 = cruz, 1 = barra). */
export type MolinoUltimo = { cx: number; cy: number; largo: number; grosor: number; w: number; fase: number; barras: number };
/** Clavija redonda: [x, y, radio]. */
export type ClavijaUltimo = [number, number, number];

export type PaletaUltimo = { fondo1: string; fondo2: string; rampa: string; bumper: string; molino: string; borde: string };

export type EtapaUltimo = {
  /** Número de etapa (1..). */
  n: number;
  /** Cuántas bolitas corren (las que quedan). */
  quedan: number;
  /** Cuadro global en que empieza la etapa y cuántos cuadros dura la carrera (sin el cartel). */
  inicio: number;
  frames: number;
  /** Cuadros del cartel de eliminación que sigue a la carrera. */
  cartel: number;
  /** Radio de las bolitas en esta etapa (px de mundo = px de pantalla: la cámara no escala). */
  r: number;
  /** Participante de cada ranura (índice en `participantes`). */
  ranuras: number[];
  /** Cuadro local en que se abre la compuerta. */
  abre: number;
  /** Cuadro local en que cruza cada ranura (−1: no cruzó; es la eliminada). */
  llegadas: number[];
  /** Cuadro local en que se decide (cruza la penúltima). */
  decide: number;
  /** Ranura eliminada (la última) y puesto final que se lleva. En la final: ranura perdedora (2.º). */
  eliminada: number;
  puesto: number;
  /** Ganadora (solo en la final). */
  ganadora?: number;
  paleta: PaletaUltimo;
  pista: { alto: number; meta: number; compuerta: SegUltimo; segmentos: SegUltimo[]; molinos: MolinoUltimo[]; clavijas: ClavijaUltimo[]; triangulos: number[][] };
  /** Cámara: y superior por cuadro local. */
  cam: number[];
  /** Posiciones por cuadro local: [x0, y0, x1, y1, …] (enteros, px de mundo). */
  pos: number[][];
};

export type SimUltimo = {
  id: string;
  fps: number;
  semilla: number;
  duracionFrames: number;
  /** Cuadros del cartel final del campeón. */
  final: { inicio: number; frames: number; ganador: number };
  etapas: EtapaUltimo[];
};
