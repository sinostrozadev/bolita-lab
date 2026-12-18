/**
 * Simulación + audio del LARGO "escape" (src/plantillas/escape): una bola rompe 100 capas en mundos anidados.
 *
 *   npx tsx scripts/simular-escape.mts <guion.json> --buscar <mundo> <N>   → ordena N semillas del mundo por DRAMA
 *   npx tsx scripts/simular-escape.mts <guion.json> --resumen              → duración y métricas de cada mundo
 *   npx tsx scripts/simular-escape.mts <guion.json> --preparar             → public/sim/<id>.json + wav + props
 *
 * Física: la de scripts/simular-rompe.mts (sin gravedad, paso 1/1200 s, rebote contra la pared que gira, rapidez fija
 * por nivel), generalizada a 16:9, varias bolas, ladrillos blindados y capas que se regeneran. Nada guionado.
 */
import fs from 'node:fs';
import path from 'node:path';
import { crearAzar } from '../src/lib/azar';
import { GuionEscape, PALETAS_ESCAPE, EVX, aVideoLocal, type Mundo, type SimEscape, type SimMundo } from '../src/plantillas/escape/guion';
import { crearPista, escribirWav, golpe, barrido, midiAHz, nota, campana, masterizar, SR } from './lib/wav.mjs';

export const FPS = 60;
const SUB = 20;
const DT = 1 / (FPS * SUB);
export const W = 1920, H = 1080;
const CX = W / 2, CY = H / 2;
const R0 = 110;
const R_EXT = 500;
const PREROLL = 3;
/** Cuadros tras el escape de cada mundo (destello + vuelo). */
export const FIN = 40;
/** Teaser inicial (s) y final con estadísticas (s). */
export const TEASER = 6;
export const OUTRO = 10;
/** El teaser termina este tiempo ANTES del escape del jefe (no revela el final). */
export const TEASER_ANTES = 1.2;
const T_MAX = 160;

type Lad = { capa: number; i: number; a0: number; a1: number; vida: number; tUlt: number; vivo: boolean; blind: boolean };
type Metricas = { curaMax: number; ultCapa: number; dur: number; golpes: number; maxHueco: number; primeraRotura: number; casi: number; tramoMax: number; cruces: number[]; puntaje: number };
type Res = { activa?: number[]; ok: boolean; escapeFrame: number; duracion: number; pos: number[][]; eventos: number[][]; capas: SimMundo['capas']; radios: number[]; radiosBola: number[]; m: Metricas };

const wrap = (a: number) => { const t = a % (2 * Math.PI); return t < 0 ? t + 2 * Math.PI : t; };

const geometria = (g: Mundo) => {
  const K = g.capas;
  const T = (R_EXT - R0) / K;
  const radios = Array.from({ length: K + 1 }, (_, k) => Math.round(R0 + k * T));
  const rb0 = g.bolas > 6 ? 15 : g.bolas > 1 ? 24 : 30;
  const radiosBola = Array.from({ length: K }, (_, k) => Math.round(rb0 + (k * 8) / Math.max(1, K - 1)));
  const ns = Array.from({ length: K }, (_, k) => (g.forma === 'anillos' ? 1 : g.ladrillos[k]));
  ns.forEach((n, k) => {
    if (n === 1) return;
    const arco = (2 * Math.PI * radios[k]) / n;
    if (arco < 2.3 * radiosBola[k] * 2 * 0.62) throw new Error(`${g.nombre} capa ${k}: ${n} ladrillos dejan un hueco de ${arco.toFixed(0)} px`);
  });
  return { K, radios, radiosBola, ns };
};

export const simularMundo = (g: Mundo, semilla: number): Res => {
  const azar = crearAzar(semilla * 7919 + 13);
  const { K, radios, radiosBola, ns } = geometria(g);
  const capas: SimMundo['capas'] = [];
  const lads: Lad[][] = [];
  const fase = azar() * 2 * Math.PI;
  for (let k = 0; k < K; k++) {
    const n = ns[k];
    const sentido = k % 2 === 0 ? 1 : -1;
    let w = g.giro * sentido * (1 + 0.15 * k);
    let a0 = wrap(fase + azar() * 2 * Math.PI);
    if (g.forma === 'espiral') { w = g.giro * (0.6 + 0.35 * k); a0 = wrap(fase + (k * Math.PI) / n); }
    if (n === 1) w = 0;
    const nb = Math.min(n - 1, g.blindados?.[k] ?? 0);
    // Blindados repartidos (nunca todos): índices espaciados con desfase aleatorio.
    const blind: number[] = [];
    if (nb > 0) { const off = Math.floor(azar() * n); for (let j = 0; j < nb; j++) blind.push((off + Math.floor((j * n) / nb)) % n); }
    capas.push({ n, vida: g.vidas[k], a0: Math.round(a0 * 1000), w: Math.round(w * 1000), dano: g.danos[k], regen: g.regen?.[k] ?? 0, blind });
    lads.push(Array.from({ length: n }, (_, i) => ({ capa: k, i, a0: (i * 2 * Math.PI) / n, a1: ((i + 1) * 2 * Math.PI) / n, vida: g.vidas[k], tUlt: 0, vivo: true, blind: blind.includes(i) })));
  }
  const angCapa = (k: number, t: number) => capas[k].a0 / 1000 + (capas[k].w / 1000) * t;

  let nivel = 0;
  let rapidez = g.velocidades[0];
  const B = g.bolas + (g.refuerzo?.bolas ?? 0);
  const tRef = g.refuerzo?.en ?? Infinity;
  const activa: number[] = Array.from({ length: B }, (_, b) => (b < g.bolas ? 0 : -1));
  const bolas = Array.from({ length: B }, (_, b) => {
    const dir = azar() * 2 * Math.PI + (b * 2 * Math.PI) / B;
    return { x: CX - 50 * Math.cos(dir), y: CY - 50 * Math.sin(dir), vx: rapidez * Math.cos(dir), vy: rapidez * Math.sin(dir) };
  });
  let ultimaRota = false;
  let escape = -1;
  const eventos: number[][] = [];
  const pos: number[][] = bolas.map(() => []);
  const evento = (t: number, tipo: number, capa: number, i: number, vida: number, px: number, py: number, b: number) =>
    eventos.push([Math.round((t * FPS - PREROLL) * 100), tipo, capa, i, vida, Math.round(px), Math.round(py), b]);
  const vidaEn = (l: Lad, t: number) => Math.min(g.vidas[l.capa], l.vida + capas[l.capa].regen * (t - l.tUlt));

  const pasosMax = Math.round(T_MAX * FPS * SUB);
  let proxPulso = g.pulso ? g.pulso.cada : Infinity;
  for (let paso = 0; paso < pasosMax; paso++) {
    const t = paso * DT;
    if (t >= proxPulso && escape < 0) {
      proxPulso += g.pulso!.cada;
      for (let k = nivel; k < K; k++) for (const l of lads[k]) {
        if (!l.vivo || l.blind) continue;
        const v0 = vidaEn(l, t);
        if (v0 >= g.vidas[k]) continue;
        l.vida = Math.round(Math.min(g.vidas[k], v0 + g.pulso!.cura * g.vidas[k])); l.tUlt = t;
        evento(t, EVX.cura, k, l.i, l.vida, CX, CY, -1);
      }
    }
    if (paso % SUB === 0) bolas.forEach((o, b) => pos[b].push(Math.round(o.x), Math.round(o.y)));
    if (escape >= 0 && t * FPS - PREROLL > escape + FIN) break;
    if (t >= tRef && activa[B - 1] < 0 && escape < 0) {
      for (let b = g.bolas; b < B; b++) {
        const dir = azar() * 2 * Math.PI;
        bolas[b] = { x: CX, y: CY, vx: rapidez * Math.cos(dir), vy: rapidez * Math.sin(dir) };
        activa[b] = Math.round(t * FPS - PREROLL);
      }
    }
    for (let b = 0; b < B; b++) {
      const o = bolas[b];
      if (activa[b] < 0) continue;
      o.x += o.vx * DT; o.y += o.vy * DT;
      if (escape >= 0) continue;
      const rb = radiosBola[nivel];
      const dx = o.x - CX, dy = o.y - CY;
      const rho = Math.hypot(dx, dy);
      if (ultimaRota && rho > radios[K] + rb) {
        escape = t * FPS - PREROLL;
        evento(t, EVX.escape, K - 1, -1, 0, o.x, o.y, b);
        evento(t, EVX.cruce, K - 1, -1, 0, o.x, o.y, b);
        for (const q of bolas) { const m = Math.hypot(q.vx, q.vy) || 1; q.vx = (q.vx / m) * 1300; q.vy = (q.vy / m) * 1300; }
        break;
      }
      let mejor: { l: Lad; nx: number; ny: number; px: number; py: number; pen: number } | null = null;
      for (let k = nivel; k <= Math.min(K - 1, nivel + 1); k++) {
        const rin = radios[k], rout = radios[k + 1];
        if (rho + rb < rin || rho - rb > rout) continue;
        const ang = angCapa(k, t);
        const phi = Math.atan2(dy, dx);
        for (const l of lads[k]) {
          if (!l.vivo) continue;
          const ancho = l.a1 - l.a0;
          let px: number, py: number, dentro = false;
          const d = wrap(phi - ang - l.a0);
          if (ancho >= 2 * Math.PI - 1e-9 || d <= ancho) {
            const q = Math.min(rout, Math.max(rin, rho));
            if (q === rho) dentro = true;
            px = CX + (q * dx) / (rho || 1); py = CY + (q * dy) / (rho || 1);
          } else {
            let best = Infinity; px = 0; py = 0;
            for (const e of [l.a0, l.a1]) {
              const ux = Math.cos(ang + e), uy = Math.sin(ang + e);
              const s = Math.min(rout, Math.max(rin, dx * ux + dy * uy));
              const qx = CX + s * ux, qy = CY + s * uy;
              const dd = Math.hypot(o.x - qx, o.y - qy);
              if (dd < best) { best = dd; px = qx; py = qy; }
            }
          }
          let nx: number, ny: number, pen: number;
          if (dentro) {
            const haciaAdentro = rho - rin < rout - rho;
            const s = haciaAdentro ? -1 : 1;
            nx = (s * dx) / rho; ny = (s * dy) / rho;
            pen = rb + Math.min(rho - rin, rout - rho);
            px = CX + ((haciaAdentro ? rin : rout) * dx) / rho; py = CY + ((haciaAdentro ? rin : rout) * dy) / rho;
          } else {
            const dd = Math.hypot(o.x - px, o.y - py);
            if (dd >= rb || dd < 1e-9) continue;
            nx = (o.x - px) / dd; ny = (o.y - py) / dd; pen = rb - dd;
          }
          if (!mejor || pen > mejor.pen) mejor = { l, nx, ny, px, py, pen };
        }
      }
      if (!mejor) continue;
      const { l, nx, ny, px, py } = mejor;
      const w = capas[l.capa].w / 1000;
      const wx = -w * (py - CY), wy = w * (px - CX);
      let rx = o.vx - wx, ry = o.vy - wy;
      const vn = rx * nx + ry * ny;
      o.x = px + nx * (rb + 0.01); o.y = py + ny * (rb + 0.01);
      if (vn >= 0) continue;
      rx -= 2 * vn * nx; ry -= 2 * vn * ny;
      o.vx = rx + wx; o.vy = ry + wy;
      const m = Math.hypot(o.vx, o.vy) || 1;
      o.vx = (o.vx / m) * rapidez; o.vy = (o.vy / m) * rapidez;
      if (l.blind) evento(t, EVX.blindado, l.capa, l.i, -1, px, py, b);
      else {
        const v = Math.max(0, Math.round(vidaEn(l, t) - g.danos[nivel]));
        l.vida = v; l.tUlt = t;
        if (v === 0) { l.vivo = false; evento(t, EVX.rompe, l.capa, l.i, 0, px, py, b); if (l.capa === K - 1) ultimaRota = true; }
        else evento(t, EVX.golpe, l.capa, l.i, v, px, py, b);
      }
      const atraviesa = l.capa === nivel + 1 || (ns[nivel] === 1 && l.capa === nivel && !l.vivo);
      if (atraviesa && nivel < K - 1) {
        evento(t, EVX.cruce, nivel, -1, 0, o.x, o.y, b);
        for (const q of lads[nivel]) q.vivo = false;
        nivel++;
        rapidez = g.velocidades[nivel];
        for (const q of bolas) { const mm = Math.hypot(q.vx, q.vy) || 1; q.vx = (q.vx / mm) * rapidez; q.vy = (q.vy / mm) * rapidez; }
        // Las bolas que quedaron dentro de la capa recién caída siguen (ya no hay pared ahí).
      }
      if (ns[nivel] === 1 && nivel === K - 1 && !lads[K - 1][0].vivo) ultimaRota = true;
    }
  }
  const ok = escape >= 0;
  const n = pos[0].length / 2 - PREROLL;
  const escapeFrame = ok ? Math.round(escape) : n;
  const duracion = Math.min(n, escapeFrame + FIN);
  const posC = pos.map((p) => p.slice(0, (duracion + PREROLL) * 2));
  return { activa: activa.map((a) => Math.max(0, a)), ok, escapeFrame, duracion, pos: posC, eventos, capas, radios, radiosBola, m: medir(eventos, escapeFrame, g, ok) };
};

const medir = (eventos: number[][], escapeFrame: number, g: Mundo, ok: boolean): Metricas => {
  const K = g.capas;
  const tG = eventos.filter((e) => e[1] === EVX.golpe || e[1] === EVX.rompe || e[1] === EVX.blindado).map((e) => e[0] / 100 / FPS);
  const tEsc = escapeFrame / FPS;
  let maxHueco = tG.length ? tG[0] : 99;
  for (let i = 1; i < tG.length; i++) maxHueco = Math.max(maxHueco, tG[i] - tG[i - 1]);
  if (tG.length) maxHueco = Math.max(maxHueco, tEsc - tG[tG.length - 1]);
  const r1 = eventos.find((e) => e[1] === EVX.rompe);
  const primeraRotura = r1 ? r1[0] / 100 / FPS : 99;
  const primerCasi = eventos.find((e) => e[2] === K - 1 && (e[1] === EVX.rompe || (e[1] === EVX.golpe && e[4] <= g.danos[K - 1])));
  const casi = primerCasi ? tEsc - primerCasi[0] / 100 / FPS : 0;
  const cruces = eventos.filter((e) => e[1] === EVX.cruce).map((e) => +(e[0] / 100 / FPS).toFixed(1));
  const tramos = cruces.map((c, i) => c - (i ? cruces[i - 1] : 0));
  const tramoMax = Math.max(0, ...tramos);
  const dur = tEsc;
  // Drama del jefe: cuánto llegó a perder la última capa antes de una cura que la devolvió (fracción).
  let minUlt = 1, curaMax = 0;
  for (const e of eventos) {
    if (e[2] !== K - 1) continue;
    const fr = e[4] / g.vidas[K - 1];
    if (e[1] === EVX.golpe) minUlt = Math.min(minUlt, fr);
    if (e[1] === EVX.cura) curaMax = Math.max(curaMax, fr - minUlt);
  }
  const ultCapa = tEsc - (cruces[K - 2] ?? 0);
  let p = 0;
  if (!ok) p += 1000;
  p += Math.abs(dur - g.objetivo) * 1.5;
  p += maxHueco > 1.2 ? 30 + (maxHueco - 1.2) * 25 : 0;
  p += primeraRotura > 1.5 ? 10 + (primeraRotura - 1.5) * 10 : 0;
  p += casi < 1.5 ? 25 : casi > 10 ? (casi - 10) * 3 : 0;
  // Ninguna capa se come más de un tercio del mundo (salvo mundos de 1–2 capas).
  if (g.pulso) { p += ultCapa < 25 ? (25 - ultCapa) * 4 : ultCapa > 40 ? (ultCapa - 40) * 4 : 0; p += curaMax < 0.3 ? 40 + (0.3 - curaMax) * 100 : 0; }
  if (K > 2) p += tramos.filter((s) => s > g.objetivo / 3).reduce((a, s) => a + (s - g.objetivo / 3) * 4, 0);
  return { curaMax: +curaMax.toFixed(2), ultCapa: +ultCapa.toFixed(1), dur: +dur.toFixed(1), golpes: tG.length, maxHueco: +maxHueco.toFixed(2), primeraRotura: +primeraRotura.toFixed(2), casi: +casi.toFixed(1), tramoMax: +tramoMax.toFixed(1), cruces, puntaje: +p.toFixed(1) };
};

// ---------------- Audio ----------------
/** Escala y raíz por mundo: el color armónico cambia con cada prisión. */
const ESCALAS = [
  [0, 3, 5, 7, 10], // pentatónica menor
  [0, 2, 4, 7, 9], // pentatónica mayor
  [0, 2, 3, 7, 8], // hirajoshi-ish
  [0, 2, 4, 6, 9], // lidia
  [0, 1, 5, 7, 10], // in sen
];
const RAICES = [57, 60, 55, 62, 58, 53, 59, 56, 61, 54, 57, 60, 52, 55, 50];

const cristal = (p: Float32Array, t: number, vol: number, semilla: number, granos = 10, largo = 0.28) => {
  const az = crearAzar(semilla);
  golpe(p, t, { duracion: 0.09, volumen: vol * 0.9, tono: 0.92, semilla: semilla + 1 });
  golpe(p, t + 0.004, { duracion: 0.22, volumen: vol * 0.35, tono: 0.55, semilla: semilla + 2 });
  for (let j = 0; j < granos; j++) {
    const dt = az() * largo;
    nota(p, { inicio: t + dt, hz: 2400 + az() * 4200, duracion: 0.012, volumen: vol * 0.16 * (1 - dt / (largo * 1.3)), timbre: 'seno', ataque: 0.001, caida: 0.01, sostenido: 0.3, liberacion: 0.05 });
  }
};

class Mezcla {
  L: Float32Array; R: Float32Array;
  constructor(seg: number) { this.L = crearPista(seg); this.R = crearPista(seg); }
  /** Sintetiza en un búfer corto y lo suma en `t` con paneo (−1..1). */
  sonar(t: number, largo: number, fn: (p: Float32Array, t0: number) => void, pan = 0, vol = 1) {
    if (t < 0) return;
    const tmp = crearPista(largo);
    fn(tmp, 0);
    const p = Math.max(-1, Math.min(1, pan)) * 0.55;
    const gl = vol * Math.sqrt((1 - p) / 2) * Math.SQRT2, gr = vol * Math.sqrt((1 + p) / 2) * Math.SQRT2;
    const i0 = Math.round(t * SR);
    for (let i = 0; i < tmp.length && i0 + i < this.L.length; i++) { const v = tmp[i]; if (v) { this.L[i0 + i] += v * gl; this.R[i0 + i] += v * gr; } }
  }
}

const sintetizarMundo = (mx: Mezcla, sm: SimMundo, idx: number, total: number, t0: number, jefe: boolean) => {
  const esc = ESCALAS[idx % ESCALAS.length];
  const raiz = RAICES[idx % RAICES.length];
  const grado = (i: number) => raiz + 12 * Math.floor(i / 5) + esc[((i % 5) + 5) % 5];
  const K = sm.capas.length;
  const tEsc = sm.escapeFrame / FPS;
  const pan = (px: number) => (px - CX) / 560;
  const avance = idx / Math.max(1, total - 1); // 0..1 a lo largo del video
  const timbre = (['pluck', 'pluck', 'triangulo', 'pluck', 'seno'] as const)[idx % 5];
  const M = (t: number) => aVideoLocal(sm, t * FPS) / FPS; // tiempo de la simulación → tiempo del video (cámara lenta)
  let ultCura = -1, ultGolpe = -1;
  for (const [f100, tipo, capa, , vida, px] of sm.eventos) {
    const t = f100 / 100 / FPS;
    if (t < 0 || t > tEsc + 0.01) continue;
    const T = t0 + M(t);
    if (tipo === EVX.cura) {
      if (f100 === ultCura) continue;
      ultCura = f100;
      // Curación: barrido ascendente + acorde mayor brillante (suena a "se recupera").
      mx.sonar(T, 2, (p) => {
        barrido(p, 0, 220, 880, 0.7, 0.18, 'triangulo');
        for (const [k, m] of [0, 4, 7, 12].entries()) campana(p, { inicio: 0.08 * k, hz: midiAHz(raiz + 12 + m), volumen: 0.11, largo: 1.2 });
      });
      continue;
    }
    const vidaIni = sm.capas[capa]?.vida ?? 1;
    const inten = 0.6 + 0.4 * (capa / Math.max(1, K - 1));
    if (tipo === EVX.golpe || tipo === EVX.blindado) {
      // Con muchas bolas, un golpe cada 35 ms como máximo (más sería ruido, no notas).
      if (T - ultGolpe < 0.035) continue;
      ultGolpe = T;
    }
    if (tipo === EVX.golpe) {
      const pasos = Math.min(2, Math.max(0, Math.floor(3 * (1 - vida / vidaIni))));
      const midi = grado(Math.min(9, 2 * Math.floor((capa * 4) / Math.max(1, K)) + pasos));
      mx.sonar(T, 0.4, (p) => {
        nota(p, { inicio: 0, hz: midiAHz(midi), duracion: 0.09, volumen: 0.3 * inten, timbre, liberacion: 0.18 });
        nota(p, { inicio: 0, hz: midiAHz(midi + 12), duracion: 0.03, volumen: 0.06 * inten, timbre: 'triangulo', ataque: 0.001, caida: 0.03, sostenido: 0.2, liberacion: 0.06 });
        golpe(p, 0, { duracion: 0.025, volumen: 0.16 * inten, tono: 0.7, semilla: f100 });
      }, pan(px));
    } else if (tipo === EVX.blindado) {
      // Metal: golpe seco grave + ping inarmónico (no hace daño).
      mx.sonar(T, 0.5, (p) => {
        golpe(p, 0, { duracion: 0.05, volumen: 0.22, tono: 0.25, semilla: f100 });
        nota(p, { inicio: 0, hz: 1870, duracion: 0.05, volumen: 0.05, timbre: 'seno', ataque: 0.001, caida: 0.2, sostenido: 0.1, liberacion: 0.2 });
        nota(p, { inicio: 0, hz: 2793, duracion: 0.05, volumen: 0.035, timbre: 'seno', ataque: 0.001, caida: 0.15, sostenido: 0.1, liberacion: 0.15 });
      }, pan(px));
    } else if (tipo === EVX.rompe) {
      const r = Math.min(10, 2 * Math.floor((capa * 4) / Math.max(1, K)) + 2);
      mx.sonar(T, 1.6, (p) => {
        for (const [k, gi] of [0, 2, 4].entries()) campana(p, { inicio: k * 0.012, hz: midiAHz(grado(r + gi)), volumen: 0.12 * inten, largo: 1.1 });
        cristal(p, 0, 0.5 * inten, f100 + 7, 12);
        nota(p, { inicio: 0, hz: midiAHz(grado(r) - 24), duracion: 0.12, volumen: 0.3, timbre: 'seno', ataque: 0.002, caida: 0.1, sostenido: 0.3, liberacion: 0.25 });
      }, pan(px));
    } else if (tipo === EVX.cruce && t < tEsc - 0.01) {
      const n = sm.capas[capa].n;
      for (let j = 0; j < Math.min(n, 10); j++) mx.sonar(T + 0.03 * j, 0.6, (p) => cristal(p, 0, 0.28, f100 + 31 * j, 5, 0.18), Math.cos(j * 2.4) * 0.7);
      mx.sonar(T, 2, (p) => {
        barrido(p, 0, 140, 45, 0.45, 0.5, 'seno');
        for (const gi of [0, 2, 4, 5]) campana(p, { inicio: 0, hz: midiAHz(grado(Math.min(9, capa + 1) + gi)), volumen: 0.1, largo: 1.6 });
      });
    }
  }
  // Pulso grave: más rápido con cada capa y con el avance del video.
  const cruces = sm.eventos.filter((e) => e[1] === EVX.cruce).map((e) => e[0] / 100 / FPS);
  for (let t = 0; t < tEsc; ) {
    const nv = cruces.filter((c) => c <= t).length;
    const u = nv / Math.max(1, K);
    mx.sonar(t0 + M(t), 0.6, (p) => nota(p, { inicio: 0, hz: midiAHz(raiz - 24 + (nv % 2 ? 7 : 0)), duracion: 0.16, volumen: 0.1 + 0.07 * u + 0.04 * avance, timbre: 'triangulo', ataque: 0.004, caida: 0.15, sostenido: 0.4, liberacion: 0.2 }));
    t += Math.max(0.22, 0.62 - 0.22 * u - 0.12 * avance);
  }
  // Colchón (pad) suave del mundo: quinta + tercera de la escala, para que nunca haya silencio.
  const padDur = M(tEsc) + 0.6;
  mx.sonar(t0, padDur + 1, (p) => {
    for (const [gi, v] of [[0, 0.035], [2, 0.022], [4, 0.018]] as const) {
      nota(p, { inicio: 0, hz: midiAHz(grado(gi) - 12), duracion: padDur, volumen: v * (jefe ? 1.4 : 1), timbre: 'seno', ataque: 1.2, caida: 0.5, sostenido: 0.9, liberacion: 0.8 });
    }
  });
  // Riser en la última capa.
  const tRiser = Math.max(0, Math.min(cruces[K - 2] ?? tEsc - 4, tEsc - 2.5), jefe ? tEsc - 9 : 0);
  const largo = M(tEsc) - M(tRiser);
  if (largo > 0.3) {
    mx.sonar(t0 + M(tRiser), largo + 0.1, (p) => {
      barrido(p, 0, 180, jefe ? 2000 : 1400, largo, jefe ? 0.07 : 0.045, 'sierra');
      const az = crearAzar(77 + idx);
      let prev = 0;
      const n = Math.floor(largo * SR);
      for (let i = 0; i < n; i++) { const u = i / n; prev += 0.35 * (az() * 2 - 1 - prev); p[i] += prev * (jefe ? 0.16 : 0.1) * u * u; }
    });
  }
  // Remate del escape.
  mx.sonar(t0 + M(tEsc), jefe ? 4 : 2.5, (p) => {
    barrido(p, 0, 160, 32, 0.9, 0.9, 'seno');
    golpe(p, 0, { duracion: 0.6, volumen: 0.55, tono: 0.35, semilla: 91 + idx });
    for (const s of [0, 1, 2]) cristal(p, 0.02 * s, 0.6, 500 + s + idx * 10, 18, 0.5);
    for (const gi of [0, 2, 4, 5, 7]) campana(p, { inicio: 0, hz: midiAHz(grado(gi + 5)), volumen: jefe ? 0.2 : 0.14, largo: jefe ? 3 : 1.4 });
  });
};

/** Tarjeta del mundo: "whoosh" + dos notas que anuncian (mejora sube, contratiempo baja). */
const sintetizarTarjeta = (mx: Mezcla, t: number, tipo: string, idx: number) => {
  const raiz = RAICES[idx % RAICES.length];
  mx.sonar(t, 1.6, (p) => {
    barrido(p, 0, 300, 1200, 0.35, 0.06, 'seno');
    const [a, b] = tipo === 'contra' ? [raiz + 7, raiz + 1] : tipo === 'jefe' ? [raiz - 5, raiz - 12] : [raiz + 7, raiz + 12];
    campana(p, { inicio: 0.18, hz: midiAHz(a), volumen: 0.13, largo: 1 });
    campana(p, { inicio: 0.38, hz: midiAHz(b), volumen: 0.15, largo: 1.2 });
    if (tipo === 'jefe') barrido(p, 0.2, 90, 40, 1.2, 0.5, 'seno');
  });
};

// ---------------- Orquestación ----------------
export const leerGuion = (ruta: string) => GuionEscape.parse(JSON.parse(fs.readFileSync(ruta, 'utf8')));

const aSimMundo = (g: Mundo, r: Res, inicio: number, capaBase: number): SimMundo => ({
  inicio, duracion: r.duracion, escapeFrame: r.escapeFrame, capaBase, radios: r.radios, capas: r.capas, radiosBola: r.radiosBola,
  colores: PALETAS_ESCAPE[g.paleta].slice(0, g.capas) as string[], pos: r.pos, eventos: r.eventos,
  ...(g.refuerzo ? { activa: r.activa } : {}),
});

export const preparar = (ruta: string, raiz = process.cwd()) => {
  const guion = leerGuion(ruta);
  const teaser = Math.round(TEASER * FPS);
  let f = teaser, capaBase = 0;
  const mundos: SimMundo[] = [];
  guion.mundos.forEach((g, i) => {
    const r = simularMundo(g, g.semilla);
    if (!r.ok) throw new Error(`mundo ${i} (${g.nombre}): no escapa con la semilla ${g.semilla}`);
    const sm = aSimMundo(g, r, f, capaBase);
    if (g.lento && g.lento > 1) {
      const desde = r.escapeFrame - 60, largo = r.duracion - desde;
      sm.lento = { desde, largo, factor: g.lento };
      sm.duracion = r.duracion + Math.round(largo * (g.lento - 1));
      r.duracion = sm.duracion;
    }
    mundos.push(sm);
    console.log(`  ${String(i + 1).padStart(2)} ${g.nombre.padEnd(14)} ${fmt(f)} → ${fmt(f + r.duracion)} · ${r.m.dur} s · golpes ${r.m.golpes} · hueco ${r.m.maxHueco} · casi ${r.m.casi} · tramo máx ${r.m.tramoMax}`);
    f += r.duracion; capaBase += g.capas;
  });
  const finalFrame = f;
  const total = f + Math.round(OUTRO * FPS);
  const sim: SimEscape = { version: 1, id: guion.id, fps: FPS, preroll: PREROLL, centro: [CX, CY], duracionFrames: total, finalFrame, totalCapas: capaBase, mundos,
    teaser: { frames: teaser, desde: desdeTeaser(mundos[mundos.length - 1]) } };
  const rutaSim = path.join(raiz, 'public/sim', `${guion.id}.json`);
  fs.mkdirSync(path.dirname(rutaSim), { recursive: true });
  fs.writeFileSync(rutaSim, JSON.stringify(sim));
  // Audio.
  const seg = total / FPS + 3;
  const mx = new Mezcla(seg);
  mundos.forEach((sm, i) => {
    const g = guion.mundos[i];
    sintetizarMundo(mx, sm, i, mundos.length, sm.inicio / FPS, g.tipoAviso === 'jefe');
    if (i > 0) sintetizarTarjeta(mx, sm.inicio / FPS, g.tipoAviso, i);
  });
  // Teaser: copia el audio del clímax del jefe (los TEASER s antes de su escape) en el arranque, con fundidos.
  const ult = mundos[mundos.length - 1];
  const tFuente = (ult.inicio + sim.teaser.desde) / FPS;
  // 0–1,5 s: VOID en pleno (mismo cuadro que muestra el video) (mismo cuadro que muestra el video); luego el jefe.
  const nA = Math.round(1.5 * SR), iA = Math.round(((mundos[12].inicio + 300) / FPS) * SR);
  const nT = Math.round(TEASER * SR), i0 = Math.round(tFuente * SR), fade = Math.round(0.25 * SR);
  for (const c of [mx.L, mx.R]) for (let i = 0; i < nT; i++) {
    const env = Math.min(1, i / (0.05 * SR), (nT - i) / fade);
    const src = i < nA ? iA + i : i0 + i;
    c[i] += c[src] * env * 0.9;
  }
  // Outro: acorde largo y arpegio lento de cierre.
  const tF = finalFrame / FPS;
  mx.sonar(tF, OUTRO + 2, (p) => {
    const notas = [57, 60, 64, 67, 69, 72, 76, 79];
    notas.forEach((m, k) => campana(p, { inicio: 0.2 + k * 0.35, hz: midiAHz(m), volumen: 0.12, largo: 3 }));
    for (const m of [45, 52, 57]) nota(p, { inicio: 0, hz: midiAHz(m), duracion: OUTRO - 2, volumen: 0.05, timbre: 'seno', ataque: 1.5, caida: 0.5, sostenido: 0.9, liberacion: 1.5 });
  });
  const n = Math.round((total / FPS) * SR);
  const canales = [mx.L.slice(0, n), mx.R.slice(0, n)];
  const fd = Math.round(1.5 * SR);
  for (const c of canales) for (let i = 0; i < fd; i++) c[n - 1 - i] *= i / fd;
  masterizar(canales, { rmsDb: -16, techoDb: -2.5 });
  const rutaWav = path.join(raiz, 'public/audio/generado', `${guion.id}.wav`);
  fs.mkdirSync(path.dirname(rutaWav), { recursive: true });
  escribirWav(rutaWav, canales);
  const props = { ...guion, duracionFrames: total };
  const rutaProps = path.join(raiz, 'salida/trabajo', `${guion.id}.props.json`);
  fs.mkdirSync(path.dirname(rutaProps), { recursive: true });
  fs.writeFileSync(rutaProps, JSON.stringify(props, null, 2) + '\n');
  console.log(`total ${fmt(total)} (${(total / FPS / 60).toFixed(2)} min) · ${capaBase} capas · sim ${(fs.statSync(rutaSim).size / 1e6).toFixed(1)} MB → ${rutaProps}`);
  return { sim, props };
};

/** Teaser: la última capa del jefe justo antes de su mayor curación (se ve bajar la vida y volver a subir). Nunca el escape. */
const desdeTeaser = (u: SimMundo) => {
  const K = u.capas.length, max = u.capas[K - 1].vida;
  const tope = u.escapeFrame - (TEASER + TEASER_ANTES) * FPS;
  let minV = max, mejor = -1, salto = 0;
  for (const e of u.eventos) {
    if (e[2] !== K - 1) continue;
    const f = e[0] / 100;
    if (e[1] === EVX.golpe) minV = Math.min(minV, e[4]);
    if (e[1] === EVX.cura && (e[4] - minV) / max > salto && f - 3.5 * FPS < tope) { salto = (e[4] - minV) / max; mejor = f; }
  }
  return Math.round(mejor > 0 ? Math.min(tope, mejor - 3.5 * FPS) : tope);
};
const fmt = (f: number) => { const s = f / FPS; return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };

const principal = process.argv[1]?.endsWith("simular-escape.mts");
if (principal) {
  const ruta = process.argv[2];
  const a = process.argv.slice(3);
  if (!ruta) { console.error('uso: simular-escape.mts <guion> --buscar <mundo> <N> | --resumen | --preparar'); process.exit(2); }
  const g = leerGuion(ruta);
  if (a[0] === '--buscar') {
    const i = Number(a[1]), N = Number(a[2] ?? 200), desde = Number(a[3] ?? 0);
    const m = g.mundos[i];
    const filas = [];
    for (let s = desde; s < desde + N; s++) filas.push({ s, m: simularMundo(m, s).m });
    filas.sort((x, y) => x.m.puntaje - y.m.puntaje);
    console.log(`${m.nombre}: ${filas.filter((f) => f.m.puntaje < 1000).length}/${N} escapan (objetivo ${m.objetivo} s)`);
    for (const f of filas.slice(0, 8)) console.log(`  semilla ${f.s} · p ${f.m.puntaje} · ${f.m.dur} s · golpes ${f.m.golpes} · hueco ${f.m.maxHueco} · 1.ª ${f.m.primeraRotura} · casi ${f.m.casi} · tramo ${f.m.tramoMax} · ult ${f.m.ultCapa} · cura ${f.m.curaMax} · cruces ${f.m.cruces.join(' ')}`);
  } else if (a[0] === '--resumen') {
    let tot = TEASER;
    g.mundos.forEach((m, i) => { const r = simularMundo(m, m.semilla); tot += r.duracion / FPS; console.log(`${i} ${m.nombre}: ok ${r.ok} · ${r.m.dur} s · p ${r.m.puntaje} · golpes ${r.m.golpes} · hueco ${r.m.maxHueco} · casi ${r.m.casi} · tramo ${r.m.tramoMax}`); });
    console.log(`total ≈ ${(tot + OUTRO).toFixed(0)} s = ${((tot + OUTRO) / 60).toFixed(2)} min`);
  } else if (a[0] === '--preparar') preparar(ruta);
}
