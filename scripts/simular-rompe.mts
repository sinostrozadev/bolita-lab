/**
 * Simulación determinista de la plantilla "rompe" + síntesis de su audio.
 *
 *   npx tsx scripts/simular-rompe.mts <guion.json>                 → sim + wav con la semilla del guion
 *   npx tsx scripts/simular-rompe.mts <guion.json> --semilla 42     → idem con otra semilla
 *   npx tsx scripts/simular-rompe.mts <guion.json> --buscar 400     → simula 400 semillas y las ordena por DRAMA
 *
 * Física (sin gravedad): bola de rapidez fija por nivel dentro de capas concéntricas de ladrillos que giran.
 * Rebote elástico contra la pared en movimiento (se refleja la velocidad RELATIVA a la pared, luego se fija la
 * rapidez del nivel). Paso fijo 1/1200 s (20 sub-pasos por cuadro de 60 fps). Nada guionado: el orden de los
 * golpes, qué ladrillo cae primero y cuánto tarda la bola en encontrar el hueco salen de la física.
 *
 * Escribe public/sim/<id>.json y public/audio/generado/<id>.wav.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearAzar } from '../src/lib/azar';
import { FORMATO } from '../src/marca/tokens';
import { GuionRompeValidado, PALETAS_ROMPE, EV, type GuionRompe, type SimRompe } from '../src/plantillas/rompe/guion';
import { crearPista, escribirWav, golpe, barrido, midiAHz, nota, campana, masterizar, SR } from './lib/wav.mjs';

const FPS = FORMATO.fps;
const SUB = 20;
const DT = 1 / (FPS * SUB);
const CX = FORMATO.ancho / 2;
const CY = 960;
/** Radio del hueco central y radio exterior de la estructura (≈ 97 % del ancho). */
const R0 = 150;
const R_EXT = 522;
const RB0 = 33; // radio de la bola en el nivel 0 (66 px = 6,1 % del ancho)
/** La bola parte a 60 px del centro y el video empieza PREROLL cuadros después: en el cuadro 0 ya viene lanzada. */
const PREROLL = 3;
/** Cuadros tras el escape (la bola sale disparada, estallido, fragmentos). */
const FIN = 24; // 0,4 s: el video corta dentro del destello
const T_MAX = 45; // s de simulación antes de rendirse

type Ladrillo = { capa: number; i: number; a0: number; a1: number; vida: number; vivo: boolean };
export type Resultado = {
  ok: boolean; duracionFrames: number; escapeFrame: number; pos: number[]; eventos: number[][];
  capas: SimRompe['capas']; radios: number[]; radiosBola: number[];
  metricas: Metricas;
};
type Metricas = { primeraRotura: number; dur: number; maxHueco: number; casi: number; ritmoIni: number; ritmoFin: number; cruces: number[]; golpes: number; puntaje: number };

const wrap = (a: number) => { const t = a % (2 * Math.PI); return t < 0 ? t + 2 * Math.PI : t; };

export const geometria = (g: GuionRompe) => {
  const K = g.capas;
  const T = (R_EXT - R0) / K;
  const radios = Array.from({ length: K + 1 }, (_, k) => Math.round(R0 + k * T));
  const radiosBola = Array.from({ length: K }, (_, k) => Math.round(RB0 + (k * 8) / Math.max(1, K - 1)));
  const ns = Array.from({ length: K }, (_, k) => (g.forma === 'anillos' ? 1 : g.ladrillos![k]));
  // El hueco de un ladrillo roto tiene que dejar pasar a la bola.
  ns.forEach((n, k) => {
    if (n === 1) return;
    const arco = (2 * Math.PI * radios[k]) / n;
    if (arco < 2.3 * radiosBola[k] * 2 * 0.62) throw new Error(`capa ${k}: ${n} ladrillos dejan un hueco de ${arco.toFixed(0)} px; la bola mide ${radiosBola[k] * 2}`);
  });
  return { K, radios, radiosBola, ns };
};

export const simular = (g: GuionRompe, semilla: number): Resultado => {
  const azar = crearAzar(semilla * 7919 + 13);
  const { K, radios, radiosBola, ns } = geometria(g);
  const capas: SimRompe['capas'] = [];
  const ladrillos: Ladrillo[][] = [];
  const fase = azar() * 2 * Math.PI;
  for (let k = 0; k < K; k++) {
    const n = ns[k];
    const sentido = k % 2 === 0 ? 1 : -1;
    let w = g.giro * sentido * (1 + 0.15 * k);
    let a0 = wrap(fase + azar() * 2 * Math.PI);
    if (g.forma === 'espiral') { w = g.giro * (0.6 + 0.35 * k); a0 = wrap(fase + (k * Math.PI) / n); }
    if (n === 1) w = 0;
    capas.push({ n, vida: g.vidas[k], a0: Math.round(a0 * 1000), w: Math.round(w * 1000), dano: g.danos[k] });
    ladrillos.push(Array.from({ length: n }, (_, i) => ({ capa: k, i, a0: (i * 2 * Math.PI) / n, a1: ((i + 1) * 2 * Math.PI) / n, vida: g.vidas[k], vivo: true })));
  }
  const angCapa = (k: number, t: number) => capas[k].a0 / 1000 + (capas[k].w / 1000) * t;
  const wCapa = (k: number) => capas[k].w / 1000;

  // Estado de la bola.
  const dir = azar() * 2 * Math.PI;
  let nivel = 0; // capa que está rompiendo (las de adentro ya se desmoronaron)
  let rapidez = g.velocidades[0];
  let x = CX - 60 * Math.cos(dir), y = CY - 60 * Math.sin(dir);
  let vx = rapidez * Math.cos(dir), vy = rapidez * Math.sin(dir);
  let ultimaRota = false; // ¿ya hay un hueco en la última capa?
  let escape = -1;
  const eventos: number[][] = [];
  const pos: number[] = [];
  const evento = (t: number, tipo: number, capa: number, i: number, vida: number, px: number, py: number) =>
    eventos.push([Math.round((t * FPS - PREROLL) * 100), tipo, capa, i, vida, Math.round(px), Math.round(py)]);

  const pasosMax = Math.round(T_MAX * FPS * SUB);
  let paso = 0;
  for (; paso < pasosMax; paso++) {
    const t = paso * DT;
    if (paso % SUB === 0) pos.push(Math.round(x), Math.round(y)); // desde el cuadro −PREROLL (estela del cuadro 0)
    if (escape >= 0 && t * FPS - PREROLL > escape + FIN) break;
    x += vx * DT; y += vy * DT;
    if (escape >= 0) continue;
    const rb = radiosBola[nivel];
    const dx = x - CX, dy = y - CY;
    const rho = Math.hypot(dx, dy);
    // Escape: fuera de la última capa.
    if (ultimaRota && rho > radios[K] + rb) {
      escape = t * FPS - PREROLL;
      evento(t, EV.escape, K - 1, -1, 0, x, y);
      evento(t, EV.cruce, K - 1, -1, 0, x, y);
      // Vuelo final más lento para que la bola se vea salir (sigue la misma dirección).
      const m = Math.hypot(vx, vy) || 1; vx = (vx / m) * 1500; vy = (vy / m) * 1500;
      continue;
    }
    // Colisión: el ladrillo vivo más penetrado de la capa actual o la siguiente.
    let mejor: { l: Ladrillo; nx: number; ny: number; px: number; py: number; pen: number } | null = null;
    for (let k = nivel; k <= Math.min(K - 1, nivel + 1); k++) {
      const rin = radios[k], rout = radios[k + 1];
      if (rho + rb < rin || rho - rb > rout) continue;
      const ang = angCapa(k, t);
      const phi = Math.atan2(dy, dx);
      for (const l of ladrillos[k]) {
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
            const dd = Math.hypot(x - qx, y - qy);
            if (dd < best) { best = dd; px = qx; py = qy; }
          }
        }
        let nx: number, ny: number, pen: number;
        if (dentro) {
          // Túnel (no debería pasar con paso de 1/1200 s): sale por la cara radial más cercana.
          const haciaAdentro = rho - rin < rout - rho;
          const s = haciaAdentro ? -1 : 1;
          nx = (s * dx) / rho; ny = (s * dy) / rho;
          pen = rb + Math.min(rho - rin, rout - rho);
          px = CX + ((haciaAdentro ? rin : rout) * dx) / rho; py = CY + ((haciaAdentro ? rin : rout) * dy) / rho;
        } else {
          const dd = Math.hypot(x - px, y - py);
          if (dd >= rb || dd < 1e-9) continue;
          nx = (x - px) / dd; ny = (y - py) / dd; pen = rb - dd;
        }
        if (!mejor || pen > mejor.pen) mejor = { l, nx, ny, px, py, pen };
      }
    }
    if (!mejor) continue;
    const { l, nx, ny, px, py } = mejor;
    // Velocidad de la pared en el punto de contacto (giro del anillo).
    const w = wCapa(l.capa);
    const wx = -w * (py - CY), wy = w * (px - CX);
    let rx = vx - wx, ry = vy - wy;
    const vn = rx * nx + ry * ny;
    x = px + nx * (radiosBola[nivel] + 0.01); y = py + ny * (radiosBola[nivel] + 0.01);
    if (vn >= 0) continue;
    rx -= 2 * vn * nx; ry -= 2 * vn * ny;
    vx = rx + wx; vy = ry + wy;
    const m = Math.hypot(vx, vy) || 1;
    vx = (vx / m) * rapidez; vy = (vy / m) * rapidez;
    // Daño.
    const dano = g.danos[nivel];
    l.vida = Math.max(0, l.vida - dano);
    if (l.vida === 0) {
      l.vivo = false;
      evento(t, EV.rompe, l.capa, l.i, 0, px, py);
      if (l.capa === K - 1) ultimaRota = true;
    } else evento(t, EV.golpe, l.capa, l.i, l.vida, px, py);
    // Capa atravesada: la bola tocó la capa siguiente por el hueco (o rompió un anillo entero).
    const atraviesa = (l.capa === nivel + 1) || (ns[nivel] === 1 && l.capa === nivel && !l.vivo);
    if (atraviesa && nivel < K - 1) {
      evento(t, EV.cruce, nivel, -1, 0, x, y);
      for (const o of ladrillos[nivel]) o.vivo = false;
      nivel++;
      rapidez = g.velocidades[nivel];
      const mm = Math.hypot(vx, vy) || 1;
      vx = (vx / mm) * rapidez; vy = (vy / mm) * rapidez;
    }
    if (ns[nivel] === 1 && nivel === K - 1 && !ladrillos[K - 1][0].vivo) ultimaRota = true;
  }
  const ok = escape >= 0;
  const escapeFrame = ok ? Math.round(escape) : pos.length / 2 - PREROLL;
  const duracionFrames = Math.min(pos.length / 2 - PREROLL, escapeFrame + FIN);
  return {
    ok, duracionFrames, escapeFrame, pos: pos.slice(0, (duracionFrames + PREROLL) * 2), eventos, capas, radios, radiosBola,
    metricas: medir(eventos, escapeFrame, duracionFrames, g, ok),
  };
};

/**
 * Criterio de DRAMA (documentado en el README):
 *  - duración total 18–24 s (ideal 21);
 *  - ningún tramo > 1,5 s sin golpe antes del escape;
 *  - "casi": la última capa tiene algún ladrillo a UN golpe de romperse (vida ≤ daño) durante ≥ 1 s antes de
 *    que la bola salga (ideal 1,5–3,5 s);
 *  - ritmo creciente: golpes/s del último tercio > golpes/s del primer tercio;
 *  - capas parejas: ninguna capa tarda más de 4,5 s.
 * Puntaje = suma de penalizaciones (menor es mejor).
 */
const medir = (eventos: number[][], escapeFrame: number, duracionFrames: number, g: GuionRompe, ok: boolean): Metricas => {
  const K = g.capas;
  const tGolpes = eventos.filter((e) => e[1] === EV.golpe || e[1] === EV.rompe).map((e) => e[0] / 100 / FPS);
  const tEsc = escapeFrame / FPS;
  let maxHueco = tGolpes.length ? tGolpes[0] : 99;
  for (let i = 1; i < tGolpes.length; i++) maxHueco = Math.max(maxHueco, tGolpes[i] - tGolpes[i - 1]);
  if (tGolpes.length) maxHueco = Math.max(maxHueco, tEsc - tGolpes[tGolpes.length - 1]);
  const primerCasi = eventos.find((e) => e[2] === K - 1 && (e[1] === EV.rompe || (e[1] === EV.golpe && e[4] <= g.danos[K - 1])));
  const casi = primerCasi ? tEsc - primerCasi[0] / 100 / FPS : 0;
  const tercio = tEsc / 3;
  const ritmoIni = tGolpes.filter((t) => t < tercio).length / tercio;
  const ritmoFin = tGolpes.filter((t) => t >= 2 * tercio && t <= tEsc).length / tercio;
  const cruces = eventos.filter((e) => e[1] === EV.cruce).map((e) => +(e[0] / 100 / FPS).toFixed(2));
  const tramos = cruces.map((c, i) => c - (i ? cruces[i - 1] : 0));
  const dur = duracionFrames / FPS;
  const r1 = eventos.find((e) => e[1] === EV.rompe);
  const primeraRotura = r1 ? r1[0] / 100 / FPS : 99;
  let p = 0;
  // Cambio de estado visible antes de 1 s: el primer ladrillo revienta en 0,4–0,9 s.
  p += primeraRotura > 0.9 ? 20 + (primeraRotura - 0.9) * 30 : 0;
  if (!ok) p += 1000;
  p += Math.abs(dur - 21) * 2 + (dur < 18 || dur > 24 ? 50 : 0);
  p += maxHueco > 1.5 ? 30 + (maxHueco - 1.5) * 20 : 0;
  p += casi < 1 ? 40 : casi < 1.5 ? 8 : casi > 4.5 ? (casi - 4.5) * 10 : 0;
  p += ritmoFin < ritmoIni ? 15 + (ritmoIni - ritmoFin) * 5 : -Math.min(5, ritmoFin - ritmoIni);
  p += tramos.filter((s) => s > 4.5).reduce((a, s) => a + (s - 4.5) * 8, 0);
  return { primeraRotura: +primeraRotura.toFixed(2), dur: +dur.toFixed(2), maxHueco: +maxHueco.toFixed(2), casi: +casi.toFixed(2), ritmoIni: +ritmoIni.toFixed(1), ritmoFin: +ritmoFin.toFixed(1), cruces, golpes: tGolpes.length, puntaje: +p.toFixed(1) };
};

// ---------- Audio ----------
/** Pentatónica menor de La: el tono sube con la capa (2 grados por capa) y con los golpes que lleva el ladrillo. */
const PENTA = [0, 3, 5, 7, 10];
const BASE_MIDI = 57; // La3
const grado = (i: number) => BASE_MIDI + 12 * Math.floor(i / 5) + PENTA[((i % 5) + 5) % 5];

/** Cristal sintetizado: ráfaga de "tinks" agudos (senos cortos inarmónicos) + crujido de ruido brillante. */
const cristal = (pista: Float32Array, t: number, vol: number, semilla: number, granos = 10, largo = 0.28) => {
  const az = crearAzar(semilla);
  golpe(pista, t, { duracion: 0.09, volumen: vol * 0.9, tono: 0.92, semilla: semilla + 1 });
  golpe(pista, t + 0.004, { duracion: 0.22, volumen: vol * 0.35, tono: 0.55, semilla: semilla + 2 });
  for (let j = 0; j < granos; j++) {
    const dt = az() * largo;
    nota(pista, { inicio: t + dt, hz: 2400 + az() * 4200, duracion: 0.012, volumen: vol * 0.16 * (1 - dt / (largo * 1.3)), timbre: 'seno', ataque: 0.001, caida: 0.01, sostenido: 0.3, liberacion: 0.05 });
  }
};

export const sintetizar = (sim: SimRompe, g: GuionRompe, ruta: string) => {
  const dur = sim.duracionFrames / FPS;
  const L = crearPista(dur + 0.05), Rr = crearPista(dur + 0.05);
  const graves = crearPista(dur + 0.05);
  const K = sim.capas.length;
  const tEsc = sim.escapeFrame / FPS;
  const pan = (px: number) => Math.max(-1, Math.min(1, (px - CX) / 540));
  const estereo = (fn: (p: Float32Array) => void, px: number, vol = 1) => {
    const tmp = crearPista(dur + 0.05);
    fn(tmp);
    const p = pan(px) * 0.55;
    const gl = vol * Math.sqrt((1 - p) / 2) * Math.SQRT2, gr = vol * Math.sqrt((1 + p) / 2) * Math.SQRT2;
    for (let i = 0; i < tmp.length; i++) if (tmp[i]) { L[i] += tmp[i] * gl; Rr[i] += tmp[i] * gr; }
  };
  // Golpes y roturas.
  for (const [f100, tipo, capa, , vida, px] of sim.eventos) {
    const t = f100 / 100 / FPS;
    if (t < 0 || t > dur) continue;
    const vidaIni = sim.capas[capa]?.vida ?? 1;
    const intensidad = 0.55 + 0.45 * (capa / Math.max(1, K - 1));
    if (tipo === EV.golpe) {
      const pasos = Math.min(2, Math.floor((3 * (1 - vida / vidaIni))));
      const midi = grado(2 * capa + pasos);
      estereo((p) => {
        nota(p, { inicio: t, hz: midiAHz(midi), duracion: 0.09, volumen: 0.34 * intensidad, timbre: 'pluck', liberacion: 0.18 });
        nota(p, { inicio: t, hz: midiAHz(midi + 12), duracion: 0.03, volumen: 0.07 * intensidad, timbre: 'triangulo', ataque: 0.001, caida: 0.03, sostenido: 0.2, liberacion: 0.06 });
        golpe(p, t, { duracion: 0.025, volumen: 0.18 * intensidad, tono: 0.7, semilla: f100 });
      }, px);
    } else if (tipo === EV.rompe) {
      const r = 2 * capa + 2;
      estereo((p) => {
        for (const [k, gi] of [0, 2, 4].entries()) campana(p, { inicio: t + k * 0.012, hz: midiAHz(grado(r + gi)), volumen: 0.14 * intensidad, largo: 1.1 });
        cristal(p, t, 0.55 * intensidad, f100 + 7, 12);
      }, px);
      nota(graves, { inicio: t, hz: midiAHz(grado(r) - 24), duracion: 0.12, volumen: 0.35, timbre: 'seno', ataque: 0.002, caida: 0.1, sostenido: 0.3, liberacion: 0.25 });
    } else if (tipo === EV.cruce && t < tEsc - 0.01) {
      // La capa atravesada se desmorona: crujidos en cadena + golpe grave + acorde que abre el nivel nuevo.
      const n = sim.capas[capa].n;
      for (let j = 0; j < Math.min(n, 10); j++) estereo((p) => cristal(p, t + 0.03 * j, 0.32, f100 + 31 * j, 5, 0.18), CX + 400 * Math.cos(j * 2.4), 1);
      barrido(graves, t, 140, 45, 0.45, 0.55, 'seno');
      estereo((p) => { for (const gi of [0, 2, 4, 5]) campana(p, { inicio: t, hz: midiAHz(grado(2 * (capa + 1) + gi)), volumen: 0.11, largo: 1.6 }); }, CX);
    }
  }
  // Pulso grave que acompaña: una nota por segundo en La, más fuerte y más rápido con cada nivel.
  const cruces = sim.eventos.filter((e) => e[1] === EV.cruce).map((e) => e[0] / 100 / FPS);
  const nivelEn = (t: number) => cruces.filter((c) => c <= t).length;
  for (let t = 0; t < tEsc; ) {
    const nv = nivelEn(t);
    nota(graves, { inicio: t, hz: midiAHz(BASE_MIDI - 24 + (nv % 2 ? 7 : 0)), duracion: 0.18, volumen: 0.12 + 0.05 * nv, timbre: 'triangulo', ataque: 0.004, caida: 0.15, sostenido: 0.4, liberacion: 0.2 });
    t += Math.max(0.25, 0.6 - 0.06 * nv);
  }
  // Riser: desde que empieza la última capa (o 4 s antes del escape) hasta el escape.
  const tRiser = Math.max(0, Math.min(cruces[K - 2] ?? tEsc - 4, tEsc - 2.5));
  const largoRiser = tEsc - tRiser;
  if (largoRiser > 0.3) {
    barrido(L, tRiser, 180, 1400, largoRiser, 0.05, 'sierra');
    barrido(Rr, tRiser, 182, 1410, largoRiser, 0.05, 'sierra');
    // Ruido que crece (aire).
    const az = crearAzar(77);
    let prev = 0;
    const i0 = Math.floor(tRiser * SR), i1 = Math.floor(tEsc * SR);
    for (let i = i0; i < i1 && i < L.length; i++) {
      const u = (i - i0) / (i1 - i0);
      prev += 0.35 * (az() * 2 - 1 - prev);
      const v = prev * 0.11 * u * u;
      L[i] += v; Rr[i] += v * 0.9;
    }
  }
  // Remate: escape.
  barrido(graves, tEsc, 160, 32, 0.9, 1.0, 'seno');
  golpe(L, tEsc, { duracion: 0.6, volumen: 0.6, tono: 0.35, semilla: 91 });
  golpe(Rr, tEsc, { duracion: 0.6, volumen: 0.6, tono: 0.36, semilla: 92 });
  for (const s of [0, 1, 2]) { cristal(L, tEsc + 0.02 * s, 0.7, 500 + s, 18, 0.5); cristal(Rr, tEsc + 0.015 + 0.02 * s, 0.7, 600 + s, 18, 0.5); }
  for (const gi of [0, 2, 4, 5, 7]) { campana(L, { inicio: tEsc, hz: midiAHz(grado(2 * K + gi)), volumen: 0.16, largo: 1.4 }); campana(Rr, { inicio: tEsc + 0.006, hz: midiAHz(grado(2 * K + gi)), volumen: 0.16, largo: 1.4 }); }
  // Los graves en el centro; corte al final para que el bucle empalme sin cola.
  for (let i = 0; i < L.length; i++) { L[i] += graves[i]; Rr[i] += graves[i]; }
  const n = Math.round(dur * SR);
  const canales = [L.slice(0, n), Rr.slice(0, n)];
  const fade = Math.round(0.03 * SR);
  for (const c of canales) for (let i = 0; i < fade; i++) c[n - 1 - i] *= i / fade;
  masterizar(canales, { rmsDb: -16, techoDb: -1 });
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  escribirWav(ruta, canales);
};

// ---------- Orquestación ----------
export const leerGuion = (rutaGuion: string): GuionRompe => {
  const crudo = JSON.parse(fs.readFileSync(rutaGuion, 'utf8'));
  const props = crudo.props ?? crudo;
  if (crudo.plantilla && crudo.plantilla !== 'rompe') throw new Error(`el guion es de la plantilla "${crudo.plantilla}", no "rompe"`);
  if (crudo.id && !props.id) props.id = crudo.id;
  return GuionRompeValidado.parse(props);
};

export const aSim = (g: GuionRompe, semilla: number, r: Resultado): SimRompe => ({
  version: 1, id: g.id, fps: FPS, preroll: PREROLL, semilla, forma: g.forma, duracionFrames: r.duracionFrames, escapeFrame: r.escapeFrame,
  centro: [CX, CY], radios: r.radios, capas: r.capas, radiosBola: r.radiosBola,
  colores: PALETAS_ROMPE[g.paleta].slice(0, g.capas) as string[], pos: r.pos, eventos: r.eventos,
});

export const simularYSintetizar = (g: GuionRompe, raiz = process.cwd(), semilla = g.semilla): SimRompe => {
  const r = simular(g, semilla);
  if (!r.ok) throw new Error(`semilla ${semilla}: la bola no escapa en ${T_MAX} s; usa --buscar`);
  const sim = aSim(g, semilla, r);
  const rutaSim = path.join(raiz, 'public/sim', `${g.id}.json`);
  fs.mkdirSync(path.dirname(rutaSim), { recursive: true });
  fs.writeFileSync(rutaSim, JSON.stringify(sim));
  const rutaWav = path.join(raiz, 'public/audio/generado', `${g.id}.wav`);
  sintetizar(sim, g, rutaWav);
  const m = r.metricas;
  console.log(`sim ${g.id}: semilla ${semilla} · ${m.dur} s · escape ${(r.escapeFrame / FPS).toFixed(2)} s · ${m.golpes} golpes · hueco máx ${m.maxHueco} s · 1.ª rotura ${m.primeraRotura} s · casi ${m.casi} s · ritmo ${m.ritmoIni}→${m.ritmoFin}/s · cruces ${m.cruces.join(' ')} · puntaje ${m.puntaje}`);
  console.log(`  → ${path.relative(raiz, rutaSim)} (${(fs.statSync(rutaSim).size / 1024).toFixed(0)} KB), ${path.relative(raiz, rutaWav)}`);
  return sim;
};

export const buscar = (g: GuionRompe, n: number) => {
  const filas: { semilla: number; m: Metricas }[] = [];
  for (let s = 0; s < n; s++) filas.push({ semilla: s, m: simular(g, s).metricas });
  filas.sort((a, b) => a.m.puntaje - b.m.puntaje);
  return filas;
};

const esPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const ruta = process.argv[2];
  if (!ruta) { console.error('uso: npx tsx scripts/simular-rompe.mts <guion.json> [--semilla N | --buscar N]'); process.exit(2); }
  const g = leerGuion(ruta);
  const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : undefined; };
  const nBuscar = arg('--buscar');
  if (nBuscar) {
    const filas = buscar(g, nBuscar);
    const ok = filas.filter((f) => f.m.puntaje < 1000).length;
    console.log(`${ok}/${nBuscar} semillas escapan. Mejores (menor puntaje = más drama):`);
    for (const f of filas.slice(0, 15)) console.log(`  semilla ${String(f.semilla).padStart(4)} · puntaje ${String(f.m.puntaje).padStart(6)} · ${f.m.dur} s · golpes ${f.m.golpes} · hueco máx ${f.m.maxHueco} · 1.ª rotura ${f.m.primeraRotura} · casi ${f.m.casi} · ritmo ${f.m.ritmoIni}→${f.m.ritmoFin} · cruces ${f.m.cruces.join(' ')}`);
    const durs = filas.filter((f) => f.m.puntaje < 1000).map((f) => f.m.dur).sort((a, b) => a - b);
    if (durs.length) console.log(`duraciones: min ${durs[0]} · mediana ${durs[Math.floor(durs.length / 2)]} · max ${durs[durs.length - 1]}`);
  } else simularYSintetizar(g, process.cwd(), arg('--semilla') ?? g.semilla);
}
