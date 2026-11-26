/**
 * Simulador determinista de la plantilla `ultimo` ("LAST ONE STANDING", largo 16:9).
 *
 * Uso:
 *   npx tsx scripts/simular-ultimo.mts <guion.json> [--semilla N]        → simula y escribe sim + wav
 *   npx tsx scripts/simular-ultimo.mts <guion.json> --buscar N [--desde S] → simula N semillas (sin audio) y las ordena por DRAMA
 *
 * Mundo: 1920 px de ancho (= pantalla, la cámara no escala, solo baja), pista de 1,5–4 pantallas de alto.
 * Física a 600 Hz (20 subpasos por cuadro de 30 fps): gravedad, rampas/bumpers/paredes (cápsulas), clavijas,
 * molinos que giran (velocidad del punto de contacto), choques bola–bola con grilla espacial.
 * "Agitador": si una bolita no cruzó y casi no se movió en 2 s, recibe un empujón con el azar de la semilla
 * (evita atascos eternos en embudos; es física con semilla, no se elige quién gana).
 *
 * Cada etapa: las que quedan parten apiladas (se asientan 1,5 s con la compuerta cerrada, fuera de cámara),
 * se abre la compuerta, y cuando cruza la PENÚLTIMA se decide: la que queda es eliminada. La duración objetivo de
 * la etapa baja con las que quedan (≈ 30 s con 50 → ≈ 12 s con 2); si la simulación cae lejos del objetivo se
 * agregan/quitan secciones de pista y se vuelve a correr (máx. 8 intentos, gana el más cercano).
 *
 * DRAMA (modo --buscar): promedio por etapa de 1 / (1 + d / 2r), con d = distancia de la eliminada a la meta en el
 * cuadro en que se decide (foto finish = 1) + 0,5 si la final se decide por < 1 diámetro − 0,5 por cada minuto fuera
 * de la ventana 18–24 min − 0,05 por etapa atascada (decisión > 2 × objetivo).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearAzar } from '../src/lib/azar';
import { GuionUltimo, type EtapaUltimo, type MolinoUltimo, type PaletaUltimo, type SegUltimo, type SimUltimo, type ClavijaUltimo } from '../src/plantillas/ultimo/guion';
import { SR, crearPista, nota, golpe, barrido, campana, piano, midiAHz, escribirWav } from './lib/wav.mjs';

const FPS = 30;
const SUB = 20;
const DT = 1 / (FPS * SUB);
const W = 1920;
const PANT = 1080;
const MURO = 26; // grosor visual de las paredes laterales
const L = MURO, R = W - MURO;
const G = 1700; // gravedad px/s²
const ARRASTRE = 0.12; // amortiguación lineal 1/s
const VMAX = 1700;
const REST = { rampa: 0.35, bumper: 0.75, pared: 0.4, bola: 0.3, clavija: 0.55, molino: 0.45 };
const CARTEL = 68; // 2,27 s
const FINAL_FR = 6 * FPS;
const ASENTAR = Math.round(1.5 * FPS);
const HOLD = 20; // cuadros después de decidirse (se ve a la eliminada sola)

export const PALETAS: PaletaUltimo[] = [
  { fondo1: '#2a0010', fondo2: '#86001f', rampa: '#2f7a22', bumper: '#1cc8c8', molino: '#ffd23d', borde: '#1d4e89' },
  { fondo1: '#050f2e', fondo2: '#123f80', rampa: '#f2a516', bumper: '#ff4d8d', molino: '#2ef2ff', borde: '#e8e8f0' },
  { fondo1: '#16042e', fondo2: '#4d137e', rampa: '#33e0a1', bumper: '#ffd23d', molino: '#ff5a3d', borde: '#9d5cff' },
  { fondo1: '#02262a', fondo2: '#0a5f5a', rampa: '#ff7a3d', bumper: '#e9f542', molino: '#ff3dca', borde: '#2ef2ff' },
  { fondo1: '#141414', fondo2: '#3d2a10', rampa: '#3d8bff', bumper: '#ff3d5a', molino: '#c8ff3d', borde: '#ff8a3d' },
  { fondo1: '#08200d', fondo2: '#1f5c27', rampa: '#f4f4ff', bumper: '#ff8a3d', molino: '#2ef2ff', borde: '#c8ff3d' },
  { fondo1: '#2b0626', fondo2: '#701060', rampa: '#2ef2ff', bumper: '#c8ff3d', molino: '#ffe23d', borde: '#ff3dca' },
  { fondo1: '#2a0f00', fondo2: '#7a3000', rampa: '#2b62ff', bumper: '#ffe23d', molino: '#3dff8f', borde: '#ffb43d' },
];

/** Radio de las bolitas según cuántas quedan (crece cuando quedan pocas). */
export const radioPara = (n: number) => Math.round(Math.min(66, Math.max(44, 44 + (24 - n) * 1.1)));
/** Duración objetivo (s) del tramo apertura → decisión. */
export const objetivoPara = (n: number) => 11 + 18 * Math.min(1, Math.max(0, (n - 2) / 48));

type Pista = EtapaUltimo['pista'];
type Construida = Pista & { gateY: number };

// ---------------------------------------------------------------- pista por procedimiento
const construirPista = (azar: () => number, r: number, nSecciones: number, filas: number): Construida => {
  const segs: SegUltimo[] = [];
  const molinos: MolinoUltimo[] = [];
  const clavijas: ClavijaUltimo[] = [];
  const triangulos: number[][] = [];
  const gateY = Math.round(110 + 2 * r + (filas - 1) * 1.732 * r + 6);
  const compuerta: SegUltimo = [L, gateY, R, gateY, 12, 3];
  let y = gateY + 2.6 * r + 30;
  const tipos = ['zigzag', 'bumpers', 'molinos', 'embudo', 'clavijas', 'aspa'] as const;
  let previo = '';
  for (let s = 0; s < nSecciones; s++) {
    let t: (typeof tipos)[number];
    do { t = tipos[Math.floor(azar() * tipos.length)]; } while (t === previo || (s === 0 && t === 'embudo'));
    previo = t;
    if (t === 'zigzag') {
      const k = 2 + Math.floor(azar() * 2);
      let izq = azar() < 0.5;
      for (let i = 0; i < k; i++) {
        const largo = W * (0.7 + azar() * 0.08);
        const pend = 0.1 + azar() * 0.09;
        const x1 = izq ? L : R, x2 = izq ? L + largo : R - largo;
        const y2 = y + largo * pend;
        segs.push([x1, y, x2, y2, 22, 0]);
        y = y2 + 2.5 * r + 26;
        izq = !izq;
      }
    } else if (t === 'bumpers') {
      const filasB = 2 + Math.floor(azar() * 2);
      const base = r * (1.5 + azar() * 0.5), alto = base * (0.8 + azar() * 0.3);
      const paso = base + 2.9 * r;
      for (let f = 0; f < filasB; f++) {
        const off = (f % 2 ? paso / 2 : 0) + azar() * 20;
        for (let x = L + paso / 2 + off - paso; x < R; x += paso) {
          const xa = x - base / 2, xb = x + base / 2;
          if (xa < L + 10 || xb > R - 10) continue;
          const yb = y + alto;
          segs.push([xa, yb, x, y, 8, 1], [x, y, xb, yb, 8, 1], [xb, yb, xa, yb, 8, 1]);
          triangulos.push([xa, yb, x, y, xb, yb]);
        }
        y += alto + 2.4 * r;
      }
      y += 20;
    } else if (t === 'molinos') {
      const m = 2 + Math.floor(azar() * 3);
      const paso = (R - L) / m;
      const largo = Math.min(4.2 * r, (paso - 2.5 * r) / 2);
      const cy = y + largo + r * 0.5;
      const sentido = azar() < 0.5 ? 1 : -1;
      for (let i = 0; i < m; i++) {
        molinos.push({ cx: L + paso * (i + 0.5), cy, largo, grosor: 16, w: sentido * (i % 2 ? -1 : 1) * (1.3 + azar() * 0.9), fase: azar() * Math.PI, barras: 2 });
      }
      y = cy + largo + 2.2 * r;
    } else if (t === 'embudo') {
      const boca = r * (5.2 + azar() * 1.2);
      const cx = W * (0.32 + azar() * 0.36);
      const hf = 380 + azar() * 140;
      segs.push([L, y, cx - boca / 2, y + hf, 22, 0], [R, y, cx + boca / 2, y + hf, 22, 0]);
      y += hf + 1.4 * r;
      // divisor bajo la boca (triángulo bumper)
      const b = r * 1.6, a = r * 1.1;
      segs.push([cx - b / 2, y + a, cx, y, 8, 1], [cx, y, cx + b / 2, y + a, 8, 1], [cx + b / 2, y + a, cx - b / 2, y + a, 8, 1]);
      triangulos.push([cx - b / 2, y + a, cx, y, cx + b / 2, y + a]);
      y += a + 2.2 * r;
    } else if (t === 'clavijas') {
      const filasC = 3 + Math.floor(azar() * 3);
      const rc = 13;
      const paso = 2 * r + 2 * rc + 0.95 * r;
      const dy = 1.6 * r + 2 * rc;
      for (let f = 0; f < filasC; f++) {
        const off = f % 2 ? paso / 2 : 0;
        for (let x = L + rc + 8 + off; x < R - rc - 8; x += paso) clavijas.push([Math.round(x), Math.round(y), rc]);
        y += dy;
      }
      y += r;
    } else {
      // aspa: una barra larga que gira en el centro, con dos rampas que llevan hacia ella
      const pend = 0.2;
      const lg = W * 0.3;
      segs.push([L, y, L + lg, y + lg * pend, 22, 0], [R, y, R - lg, y + lg * pend, 22, 0]);
      y += lg * pend + 1.5 * r;
      const largo = Math.min(W * 0.2, 5.5 * r);
      const cy = y + largo * 0.5 + r;
      molinos.push({ cx: W / 2 + (azar() - 0.5) * 200, cy, largo, grosor: 20, w: (azar() < 0.5 ? 1 : -1) * (1.1 + azar() * 0.6), fase: azar() * Math.PI, barras: 1 });
      y = cy + largo * 0.7 + 2.2 * r;
    }
    y += 0.8 * r;
  }
  const meta = Math.round(Math.max(y + 140, gateY + PANT * 0.75));
  const alto = Math.max(PANT, meta + 120);
  const red = (s: SegUltimo): SegUltimo => [Math.round(s[0]), Math.round(s[1]), Math.round(s[2]), Math.round(s[3]), s[4], s[5]];
  return {
    gateY, alto, meta, compuerta: red(compuerta), segmentos: segs.map(red),
    molinos: molinos.map((m) => ({ ...m, cx: Math.round(m.cx), cy: Math.round(m.cy), largo: Math.round(m.largo), w: Math.round(m.w * 1000) / 1000, fase: Math.round(m.fase * 1000) / 1000 })),
    clavijas, triangulos: triangulos.map((t) => t.map(Math.round)),
  };
};

export const barrasDe = (m: MolinoUltimo, t: number): [number, number, number, number][] => {
  const out: [number, number, number, number][] = [];
  for (let k = 0; k < m.barras; k++) {
    const a = m.fase + m.w * t + (k * Math.PI) / 2;
    const c = Math.cos(a) * m.largo, s = Math.sin(a) * m.largo;
    out.push([m.cx - c, m.cy - s, m.cx + c, m.cy + s]);
  }
  return out;
};

// ---------------------------------------------------------------- una etapa
type Evento = { t: number; tipo: 'golpe' | 'bola' | 'llega' | 'abre'; ranura: number; fuerza: number };
type ResEtapa = {
  pista: Construida; r: number; ranuras: number[]; abre: number; llegadas: number[]; decide: number; eliminada: number;
  distElim: number; frames: number; cam: number[]; pos: number[][]; eventos: Evento[]; tDecide: number;
};

export const correrEtapa = (ranuras: number[], semilla: number, nSecciones: number, abreFr: number, esFinal: boolean): ResEtapa => {
  const azar = crearAzar(semilla);
  const n = ranuras.length;
  const r = radioPara(n);
  const porFila = Math.floor((R - L) / (2 * r + 2));
  const filas = Math.ceil(n / (porFila - 0.5));
  const pista = construirPista(azar, r, nSecciones, filas);
  const { gateY, meta } = pista;
  // bandas para buscar segmentos/clavijas cerca de una y
  const BANDA = 128;
  const nb = Math.ceil((pista.alto + 400) / BANDA) + 2;
  const bandSeg: number[][] = Array.from({ length: nb }, () => []);
  const bandCla: number[][] = Array.from({ length: nb }, () => []);
  const margen = r + 30;
  pista.segmentos.forEach((s, i) => {
    const a = Math.max(0, Math.floor((Math.min(s[1], s[3]) - margen) / BANDA)), b = Math.min(nb - 1, Math.floor((Math.max(s[1], s[3]) + margen) / BANDA));
    for (let k = a; k <= b; k++) bandSeg[k].push(i);
  });
  pista.clavijas.forEach((c, i) => {
    const a = Math.max(0, Math.floor((c[1] - margen) / BANDA)), b = Math.min(nb - 1, Math.floor((c[1] + margen) / BANDA));
    for (let k = a; k <= b; k++) bandCla[k].push(i);
  });
  // apilado hexagonal sobre la compuerta
  const x = new Float64Array(n), y = new Float64Array(n), vx = new Float64Array(n), vy = new Float64Array(n);
  const orden = ranuras.map((_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [orden[i], orden[j]] = [orden[j], orden[i]]; }
  let k = 0;
  for (let f = 0; k < n; f++) {
    const cuantos = f % 2 ? porFila - 1 : porFila;
    const resto = n - k;
    const usa = Math.min(cuantos, resto);
    const ancho = usa * 2 * r;
    const x0 = resto < cuantos ? L + r + azar() * (R - L - ancho) : L + r + 1 + (f % 2 ? r : 0);
    for (let c = 0; c < usa; c++, k++) {
      const i = orden[k];
      x[i] = x0 + c * (2 * r + (resto < cuantos ? 0 : 0.5)) + (azar() - 0.5) * 2;
      y[i] = gateY - 6 - r - f * 1.732 * (r + 0.5);
      vx[i] = (azar() - 0.5) * 20;
    }
  }
  const llegadas = new Array(n).fill(-1);
  const fuera = new Uint8Array(n);
  const ultGolpe = new Float64Array(n).fill(-9);
  const quietoRef = Array.from({ length: n }, (_, i) => [x[i], y[i]]);
  const quietoT = new Float64Array(n);
  const eventos: Evento[] = [];
  const pos: number[][] = [];
  const cam: number[] = [];
  let camY = 0, camV = 0;
  let decide = -1, eliminada = -1, distElim = 0, tDecide = 0;
  let cruzadas = 0;
  const tope = abreFr + Math.round(objetivoPara(n) * 3.2 * FPS) + 200;
  const celda = 2 * r + 2;
  const cols = Math.ceil(W / celda) + 2, filasG = Math.ceil((pista.alto + 600) / celda) + 2;
  const cabeza = new Int32Array(cols * filasG), sig = new Int32Array(n);
  const rr = 2 * r;
  let i = 0; // bola actual del bucle de entorno (la usa `choque`, definida una sola vez)
  let tAct = 0, frameAct = 0;
  const choque = (px: number, py: number, rad: number, rest: number, tipo: number, ux = 0, uy = 0) => {
    const dx = x[i] - px, dy = y[i] - py, d2 = dx * dx + dy * dy, lim = r + rad;
    if (d2 >= lim * lim || d2 === 0) return;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
    x[i] = px + nx * lim; y[i] = py + ny * lim;
    const rvx = vx[i] - ux, rvy = vy[i] - uy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      vx[i] -= (1 + rest) * vn * nx; vy[i] -= (1 + rest) * vn * ny;
      const tx = -ny, ty = nx, vt = rvx * tx + rvy * ty;
      vx[i] -= vt * 0.002 * tx; vy[i] -= vt * 0.002 * ty;
      if (-vn > 200 && tAct - ultGolpe[i] > 0.09 && frameAct >= 0) { ultGolpe[i] = tAct; eventos.push({ t: tAct, tipo: 'golpe', ranura: i, fuerza: Math.min(1, -vn / 1300) * (tipo === 1 ? 1.2 : 1) }); }
    }
  };
  let frame = -ASENTAR;
  let fin = -1;
  for (; ; frame++) {
    const abierto = frame >= abreFr;
    for (let s = 0; s < SUB; s++) {
      const t = (frame + s / SUB) / FPS;
      tAct = t; frameAct = frame;
      const barras = pista.molinos.map((m) => barrasDe(m, t));
      for (i = 0; i < n; i++) {
        if (fuera[i]) continue;
        vy[i] += G * DT;
        const amort = 1 - ARRASTRE * DT;
        vx[i] *= amort; vy[i] *= amort;
        const v = Math.hypot(vx[i], vy[i]);
        if (v > VMAX) { vx[i] *= VMAX / v; vy[i] *= VMAX / v; }
        x[i] += vx[i] * DT; y[i] += vy[i] * DT;
      }
      // bola–bola (grilla)
      cabeza.fill(-1);
      for (let a = 0; a < n; a++) {
        if (fuera[a]) continue;
        const cx = Math.min(cols - 1, Math.max(0, Math.floor(x[a] / celda))), cy = Math.min(filasG - 1, Math.max(0, Math.floor(y[a] / celda)));
        const c = cx + cy * cols; sig[a] = cabeza[c]; cabeza[c] = a;
      }
      for (let a = 0; a < n; a++) {
        if (fuera[a]) continue;
        const cx = Math.floor(x[a] / celda), cy = Math.floor(y[a] / celda);
        for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
          const qx = cx + ox, qy = cy + oy;
          if (qx < 0 || qy < 0 || qx >= cols || qy >= filasG) continue;
          for (let j = cabeza[qx + qy * cols]; j >= 0; j = sig[j]) {
            if (j <= a) continue;
            const dx = x[j] - x[a], dy = y[j] - y[a];
            const d2 = dx * dx + dy * dy;
            if (d2 >= rr * rr || d2 === 0) continue;
            const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
            const pen = (rr - d) / 2;
            x[a] -= nx * pen; y[a] -= ny * pen; x[j] += nx * pen; y[j] += ny * pen;
            const vn = (vx[j] - vx[a]) * nx + (vy[j] - vy[a]) * ny;
            if (vn < 0) {
              const imp = -(1 + REST.bola) * vn / 2;
              vx[a] -= imp * nx; vy[a] -= imp * ny; vx[j] += imp * nx; vy[j] += imp * ny;
              if (-vn > 260 && t - ultGolpe[a] > 0.12 && frame >= 0) { ultGolpe[a] = t; eventos.push({ t, tipo: 'bola', ranura: a, fuerza: Math.min(1, -vn / 1400) }); }
            }
          }
        }
      }
      // entorno
      for (i = 0; i < n; i++) {
        if (fuera[i]) continue;
        // paredes laterales
        if (x[i] < L + r) { x[i] = L + r; if (vx[i] < 0) vx[i] = -vx[i] * REST.pared; }
        if (x[i] > R - r) { x[i] = R - r; if (vx[i] > 0) vx[i] = -vx[i] * REST.pared; }
        if (y[i] < r) { y[i] = r; if (vy[i] < 0) vy[i] = 0; }
        const banda = Math.floor(y[i] / BANDA);
        if (banda < 0 || banda >= nb) continue;
        if (!abierto) {
          const c = pista.compuerta;
          if (y[i] + r > c[1] - c[4] / 2) choque(x[i], c[1], c[4] / 2, 0.1, 3);
        }
        for (const si of bandSeg[banda]) {
          const sg = pista.segmentos[si];
          const ex = sg[2] - sg[0], ey = sg[3] - sg[1], l2 = ex * ex + ey * ey;
          let u = ((x[i] - sg[0]) * ex + (y[i] - sg[1]) * ey) / l2; u = u < 0 ? 0 : u > 1 ? 1 : u;
          choque(sg[0] + ex * u, sg[1] + ey * u, sg[4] / 2, sg[5] === 1 ? REST.bumper : REST.rampa, sg[5]);
        }
        for (const ci of bandCla[banda]) { const c = pista.clavijas[ci]; choque(c[0], c[1], c[2], REST.clavija, 1); }
        for (let mi = 0; mi < pista.molinos.length; mi++) {
          const m = pista.molinos[mi];
          if (Math.abs(y[i] - m.cy) > m.largo + r + 12 || Math.abs(x[i] - m.cx) > m.largo + r + 12) continue;
          for (const [x1, y1, x2, y2] of barras[mi]) {
            const ex = x2 - x1, ey = y2 - y1, l2 = ex * ex + ey * ey;
            let u = ((x[i] - x1) * ex + (y[i] - y1) * ey) / l2; u = u < 0 ? 0 : u > 1 ? 1 : u;
            const px = x1 + ex * u, py = y1 + ey * u;
            choque(px, py, m.grosor / 2, REST.molino, 2, -m.w * (py - m.cy), m.w * (px - m.cx));
          }
        }
      }
    }
    if (frame < 0) continue;
    // llegadas
    for (let i = 0; i < n; i++) {
      if (llegadas[i] < 0 && y[i] > meta) {
        llegadas[i] = frame; cruzadas++;
        eventos.push({ t: frame / FPS, tipo: 'llega', ranura: i, fuerza: 1 });
      }
      if (y[i] > pista.alto + 3 * r) fuera[i] = 1;
    }
    if (decide < 0 && cruzadas >= n - 1) {
      decide = frame; tDecide = (frame - abreFr) / FPS;
      eliminada = llegadas.findIndex((v) => v < 0);
      if (eliminada < 0) { // cruzaron las dos en el mismo cuadro: la de menor y es la última
        const mismo = llegadas.map((v, i) => [v, i]).filter(([v]) => v === frame).map(([, i]) => i);
        eliminada = mismo.sort((a, b) => y[a] - y[b])[0];
        llegadas[eliminada] = -1;
      }
      distElim = Math.max(0, meta - y[eliminada]);
      fin = frame + (esFinal ? 40 : HOLD);
    }
    // agitador anti-atasco
    if (abierto) for (let i = 0; i < n; i++) {
      if (llegadas[i] >= 0 || fuera[i]) continue;
      if (Math.hypot(x[i] - quietoRef[i][0], y[i] - quietoRef[i][1]) > 0.6 * r) { quietoRef[i] = [x[i], y[i]]; quietoT[i] = frame; continue; }
      if (frame - quietoT[i] > 2 * FPS) {
        vx[i] += (azar() < 0.5 ? -1 : 1) * (220 + azar() * 200); vy[i] -= 250 + azar() * 150;
        quietoT[i] = frame;
      }
    }
    // registro
    const fila: number[] = [];
    for (let i = 0; i < n; i++) fila.push(Math.round(x[i]), Math.round(y[i]));
    pos.push(fila);
    // cámara: mediana de las que no cruzaron → últimas 3 a medida que avanza
    const vivas: number[] = [];
    for (let i = 0; i < n; i++) if (llegadas[i] < 0 || frame - llegadas[i] < 8) vivas.push(y[i]);
    vivas.sort((a, b) => a - b);
    let objetivo = 0;
    if (frame > abreFr + 8 && vivas.length) {
      const fr = Math.min(1, cruzadas / Math.max(1, n - 3));
      const med = vivas[Math.floor(vivas.length / 2)];
      const ult = vivas.slice(0, Math.min(3, vivas.length)).reduce((a, b) => a + b, 0) / Math.min(3, vivas.length);
      const foco = med * (1 - fr) + ult * fr;
      objetivo = foco - PANT * 0.45;
    }
    if (decide >= 0) objetivo = Math.min(objetivo, y[eliminada] - PANT * 0.45);
    objetivo = Math.max(0, Math.min(pista.alto - PANT, objetivo));
    // resorte críticamente amortiguado (tau ≈ 0,45 s)
    const w0 = 1 / 0.45, h = 1 / FPS;
    const a = w0 * w0 * (objetivo - camY) - 2 * w0 * camV;
    camV += a * h; camY += camV * h;
    camY = Math.max(0, Math.min(pista.alto - PANT, camY));
    cam.push(Math.round(camY));
    if (fin >= 0 && frame >= fin) break;
    if (frame >= tope) {
      // nadie más cruza: la de menor y entre las que faltan es la eliminada
      const faltan = llegadas.map((v, i) => [v, i]).filter(([v]) => v < 0).map(([, i]) => i).sort((p, q) => y[p] - y[q]);
      eliminada = faltan[0]; decide = frame; distElim = meta - y[eliminada]; tDecide = (frame - abreFr) / FPS;
      break;
    }
  }
  return { pista, r, ranuras, abre: abreFr, llegadas, decide, eliminada, distElim, frames: pos.length, cam, pos, eventos, tDecide };
};

// ---------------------------------------------------------------- torneo
type ResTorneo = { sim: SimUltimo; eventos: { t: number; tipo: string; ranura: number; fuerza: number; participante: number; etapa: number }[]; drama: number; segundos: number };

export const simularTorneo = (g: GuionUltimo, semilla: number, log = false): ResTorneo => {
  const azar = crearAzar(semilla);
  let quedan = g.participantes.map((_, i) => i);
  const etapas: EtapaUltimo[] = [];
  const eventos: ResTorneo['eventos'] = [];
  let inicio = 0;
  let drama = 0, atascadas = 0, distFinal = Infinity;
  let nEtapa = 0;
  const total = g.participantes.length;
  while (quedan.length >= 2) {
    nEtapa++;
    const n = quedan.length;
    const esFinal = n === 2;
    const obj = objetivoPara(n);
    const abre = nEtapa === 1 ? 2 * FPS : Math.round(1.1 * FPS);
    let nSec = Math.max(2, Math.min(7, Math.round(obj / 5.5)));
    let mejor: ResEtapa | null = null;
    let mejorErr = Infinity;
    const base = Math.floor(azar() * 1e9);
    for (let intento = 0; intento < 8; intento++) {
      const res = correrEtapa(quedan, base + intento * 7919, nSec, abre, esFinal);
      const err = Math.abs(Math.log(res.tDecide / obj));
      if (err < mejorErr) { mejor = res; mejorErr = err; }
      if (res.tDecide >= obj * 0.8 && res.tDecide <= obj * 1.25) break;
      if (res.tDecide < obj * 0.8) nSec = Math.min(9, nSec + 1); else nSec = Math.max(1, nSec - 1);
    }
    const e = mejor!;
    const paleta = PALETAS[Math.floor(azar() * PALETAS.length)];
    const puesto = total - nEtapa + 1;
    let ganadora: number | undefined;
    if (esFinal) ganadora = e.llegadas.findIndex((v) => v >= 0);
    const cartel = esFinal ? 0 : CARTEL;
    etapas.push({
      n: nEtapa, quedan: n, inicio, frames: e.frames, cartel, r: e.r, ranuras: quedan.slice(), abre: e.abre, llegadas: e.llegadas,
      decide: e.decide, eliminada: e.eliminada, puesto, ganadora, paleta,
      pista: { alto: e.pista.alto, meta: e.pista.meta, compuerta: e.pista.compuerta, segmentos: e.pista.segmentos, molinos: e.pista.molinos, clavijas: e.pista.clavijas, triangulos: e.pista.triangulos },
      cam: e.cam, pos: e.pos,
    });
    for (const ev of e.eventos) eventos.push({ ...ev, t: ev.t + inicio / FPS, participante: quedan[ev.ranura], etapa: nEtapa });
    eventos.push({ t: (inicio + e.abre) / FPS, tipo: 'abre', ranura: -1, fuerza: 1, participante: -1, etapa: nEtapa });
    eventos.push({ t: (inicio + e.frames) / FPS, tipo: esFinal ? 'campeon' : 'elimina', ranura: e.eliminada, fuerza: 1, participante: quedan[e.eliminada], etapa: nEtapa });
    drama += 1 / (1 + e.distElim / (2 * e.r));
    if (e.tDecide > 2 * obj) atascadas++;
    if (esFinal) distFinal = e.distElim;
    if (log) console.log(`etapa ${String(nEtapa).padStart(2)} · ${String(n).padStart(2)} bolitas · r ${e.r} · decide ${e.tDecide.toFixed(1)} s (obj ${obj.toFixed(1)}) · alto ${e.pista.alto} · fuera: ${g.participantes[quedan[e.eliminada]].nombre} (a ${Math.round(e.distElim)} px)`);
    inicio += e.frames + cartel;
    quedan = quedan.filter((_, i) => i !== e.eliminada);
    if (esFinal) quedan = [quedan[0]];
  }
  const ultima = etapas[etapas.length - 1];
  const ganador = ultima.ranuras[ultima.ganadora ?? 0];
  const final = { inicio, frames: FINAL_FR, ganador };
  const duracionFrames = inicio + FINAL_FR;
  const segundos = duracionFrames / FPS;
  let puntaje = drama / etapas.length;
  // final apretada: la perdedora a menos de un diámetro de la meta cuando cruza la ganadora
  if (distFinal < 2 * ultima.r) puntaje += 0.5;
  // etapas atascadas (decisión > 2 × objetivo) aburren
  puntaje -= 0.05 * atascadas;
  const min = segundos / 60;
  if (min < 18) puntaje -= 0.5 * (18 - min); else if (min > 24) puntaje -= 0.5 * (min - 24);
  eventos.sort((a, b) => a.t - b.t);
  return { sim: { id: g.id, fps: FPS, semilla, duracionFrames, final, etapas }, eventos, drama: puntaje, segundos };
};

// ---------------------------------------------------------------- audio
const ESCALA = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79]; // La menor pentatónica

export const sintetizar = (res: ResTorneo, ruta: string) => {
  const seg = res.segundos + 1;
  const pista = crearPista(seg);
  const { sim } = res;
  // cama rítmica: 112 bpm, solo durante las carreras
  const bpm = 112, negra = 60 / bpm;
  const bajos = [45, 45, 48, 43, 45, 45, 40, 43]; // La, La, Do, Sol, La, La, Mi, Sol
  for (const e of sim.etapas) {
    const t0 = e.inicio / FPS, t1 = (e.inicio + e.frames) / FPS;
    const tensa = (e.inicio + e.decide - 4 * FPS) / FPS;
    let b = 0;
    for (let t = t0; t < t1 - 0.05; t += negra / 2, b++) {
      const tiempo = b % 8;
      if (tiempo % 4 === 0) barrido(pista, t, 130, 42, 0.16, 0.34, 'seno'); // bombo
      if (tiempo % 4 === 2) golpe(pista, t, { duracion: 0.09, volumen: 0.10, tono: 0.55, semilla: b }); // caja suave
      golpe(pista, t, { duracion: 0.025, volumen: 0.035, tono: 0.95, semilla: b + 7 }); // hat
      if (t > tensa) golpe(pista, t + negra / 4, { duracion: 0.02, volumen: 0.03, tono: 0.97, semilla: b + 11 });
      if (tiempo % 2 === 0) nota(pista, { inicio: t, hz: midiAHz(bajos[Math.floor(b / 4) % 8]), duracion: negra * 0.8, volumen: 0.16, timbre: 'triangulo', liberacion: 0.08 });
    }
  }
  // golpes afinados (densidad limitada: ≥ 28 ms entre clics)
  let ultimo = -1;
  let ultimoLlega = -1;
  for (const ev of res.eventos) {
    if (ev.tipo === 'golpe' || ev.tipo === 'bola') {
      if (ev.t - ultimo < 0.028) continue;
      ultimo = ev.t;
      const hz = midiAHz(ESCALA[ev.participante % ESCALA.length] + 12);
      nota(pista, { inicio: ev.t, hz, duracion: 0.05, volumen: 0.05 + 0.10 * ev.fuerza, timbre: 'pluck', liberacion: 0.12 });
    } else if (ev.tipo === 'llega') {
      if (ev.t - ultimoLlega < 0.06) continue;
      ultimoLlega = ev.t;
      nota(pista, { inicio: ev.t, hz: midiAHz(88), duracion: 0.04, volumen: 0.05, timbre: 'seno', liberacion: 0.2 });
    } else if (ev.tipo === 'abre') {
      barrido(pista, ev.t, 250, 900, 0.5, 0.12, 'triangulo');
      golpe(pista, ev.t, { duracion: 0.12, volumen: 0.25, tono: 0.4, semilla: 3 });
    } else if (ev.tipo === 'elimina') {
      // gong grave + acorde menor (La menor)
      campana(pista, { inicio: ev.t, hz: 55, volumen: 0.5, largo: 2.6, semilla: 9 });
      barrido(pista, ev.t, 80, 40, 0.5, 0.35, 'seno');
      for (const m of [57, 60, 64]) piano(pista, { inicio: ev.t + 0.05, hz: midiAHz(m), duracion: 1.6, volumen: 0.22 });
    } else if (ev.tipo === 'campeon') {
      campana(pista, { inicio: ev.t, hz: 110, volumen: 0.4, largo: 3, semilla: 4 });
      [60, 64, 67, 72, 76, 79, 84].forEach((m, k) => piano(pista, { inicio: ev.t + 0.12 * k, hz: midiAHz(m), duracion: 2.5, volumen: 0.22 }));
      for (const m of [48, 55, 60, 64]) piano(pista, { inicio: ev.t + 1.0, hz: midiAHz(m), duracion: 3.5, volumen: 0.2 });
    }
  }
  // master liviano (el `masterizar` compartido usa ~8 B/muestra extra: con 20 min no cabe junto a otros renders):
  // ganancia por RMS (−16 dB, compuerta −50 dB) + saturación suave tanh con techo −1,2 dBFS (nunca clipea).
  const bloque = Math.floor(0.4 * SR);
  let suma = 0, cuenta = 0;
  for (let i = 0; i + bloque <= pista.length; i += bloque) {
    let e = 0; for (let j = i; j < i + bloque; j++) e += pista[j] * pista[j];
    e /= bloque; if (e > 1e-5) { suma += e; cuenta++; }
  }
  const g0 = cuenta ? Math.pow(10, -16 / 20) / Math.sqrt(suma / cuenta) : 1;
  const techo = Math.pow(10, -1.2 / 20);
  for (let i = 0; i < pista.length; i++) pista[i] = techo * Math.tanh((pista[i] * g0) / techo);
  escribirWav(ruta, [pista, pista]);
};

// ---------------------------------------------------------------- CLI
export const leerGuion = (ruta: string): GuionUltimo => {
  const crudo = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  return GuionUltimo.parse(crudo.props ?? crudo);
};

export const simularYEscribir = (g: GuionUltimo, raiz: string, semilla = g.semilla) => {
  const t0 = Date.now();
  const res = simularTorneo(g, semilla, true);
  const rutaSim = path.join(raiz, 'public/sim', `${g.id}.json`);
  fs.mkdirSync(path.dirname(rutaSim), { recursive: true });
  fs.writeFileSync(rutaSim, JSON.stringify(res.sim));
  const rutaWav = path.join(raiz, 'public/audio/generado', `${g.id}.wav`);
  sintetizar(res, rutaWav);
  const s = res.sim;
  const nombre = (i: number) => g.participantes[i].nombre;
  const ult = s.etapas[s.etapas.length - 1];
  console.log(`\nsemilla ${semilla} · ${s.etapas.length} etapas · ${(res.segundos / 60).toFixed(2)} min (${s.duracionFrames} cuadros) · drama ${res.drama.toFixed(3)} · sim ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log(`podio: 1. ${nombre(s.final.ganador)} · 2. ${nombre(ult.ranuras[ult.eliminada])} · 3. ${nombre(s.etapas[s.etapas.length - 2].ranuras[s.etapas[s.etapas.length - 2].eliminada])}`);
  console.log(`sim → ${path.relative(raiz, rutaSim)} (${(fs.statSync(rutaSim).size / 1e6).toFixed(1)} MB) · wav → ${path.relative(raiz, rutaWav)}`);
  return res.sim;
};

const esPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const args = process.argv.slice(2);
  const opc = (n: string) => { const i = args.indexOf(n); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
  const sem = opc('--semilla'), buscar = opc('--buscar'), desde = opc('--desde');
  const ruta = args[0];
  if (!ruta) { console.error('uso: npx tsx scripts/simular-ultimo.mts <guion.json> [--semilla N] [--buscar N --desde S]'); process.exit(2); }
  const g = leerGuion(ruta);
  if (buscar) {
    const filas: { semilla: number; drama: number; min: number; ganador: string }[] = [];
    const s0 = Number(desde ?? g.semilla);
    for (let k = 0; k < Number(buscar); k++) {
      const res = simularTorneo(g, s0 + k);
      filas.push({ semilla: s0 + k, drama: res.drama, min: res.segundos / 60, ganador: g.participantes[res.sim.final.ganador].nombre });
      console.log(`semilla ${s0 + k}: drama ${res.drama.toFixed(3)} · ${(res.segundos / 60).toFixed(2)} min · gana ${filas[k].ganador}`);
    }
    filas.sort((a, b) => b.drama - a.drama);
    console.log('\nranking por drama:'); for (const f of filas) console.log(`  ${f.semilla}\t${f.drama.toFixed(3)}\t${f.min.toFixed(2)} min\t${f.ganador}`);
  } else {
    simularYEscribir(g, process.cwd(), sem !== undefined ? Number(sem) : g.semilla);
  }
}
