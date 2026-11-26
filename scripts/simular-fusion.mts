/**
 * Simulación determinista de la plantilla "fusion" (tipo 2048) + síntesis de su audio.
 *
 *   npx tsx scripts/simular-fusion.mts <guion.json>                 simula con la semilla del guion (o del id)
 *   npx tsx scripts/simular-fusion.mts <guion.json> --semilla 123    fuerza una semilla
 *   npx tsx scripts/simular-fusion.mts <guion.json> --buscar 300     prueba 300 semillas y las ordena por DRAMA
 *
 * Física en Node a paso fijo (60 fps × 20 sub-pasos = 1.200 Hz) con `crearAzar(semilla)`: gravedad, rebotes
 * con restitución, choques entre bolas por impulso. Regla del juego: dos bolas del MISMO nivel que se tocan se
 * funden en una del nivel siguiente (con base 3, tres iguales en contacto). La bola nueva nace en el centro de
 * masa de las padres, con su velocidad media (conserva el momento) y crece en 0,12 s hasta su radio.
 * Entra una bola nueva por la boca cada `intervalo` s; su nivel es al azar entre 0 y (máximo actual − desfase).
 * Cuando nace la meta (último peldaño) deja de entrar nada, una onda expansiva empuja a las demás y el video
 * sigue 1,5 s más. Escribe public/sim/<id>.json y public/audio/generado/<id>.wav.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearAzar, semillaDesde } from '../src/lib/azar';
import { FORMATO } from '../src/marca/tokens';
import { GuionFusion, valorNivel, type EventoFusion, type SimFusion } from '../src/plantillas/fusion/guion';
import { crearPista, nota, golpe, barrido, piano, campana, midiAHz, masterizar, escribirWav, mezclar, SR } from './lib/wav.mjs';

const FPS = FORMATO.fps;
const SUB = 20;
const DT = 1 / (FPS * SUB);
const CX = FORMATO.ancho / 2;
/** Tras nacer la meta: 1,5 s de remate y corte al inicio. */
export const FRAMES_FINAL = 90;
const MAX_SEG = 34;
/** Radio de la bola más chica (diámetro ≥ 6 % del ancho) y diámetro de la meta (≈ 40 % del ancho). */
const R_MIN = Number(process.env.FUSION_RMIN ?? 40);
const D_META = Number(process.env.FUSION_DMETA ?? 0.38) * FORMATO.ancho;
const CRECER_SEG = 0.12;
const VMAX = 3200;
const RESTITUCION_BOLAS = 0.72;
const ARRASTRE = 0.25; // 1/s
/** Si el área de las bolas pasa esta fracción del recipiente, el juego se tranca: semilla descartada. */
const LLENO = Number(process.env.FUSION_LLENO ?? 0.72);

// ---------- Geometría ----------
const GEO = {
  circulo: { cx: CX, cy: 950, r: 495, x0: 0, y0: 0, x1: 0, y1: 0, bocaX: CX, bocaY: 950 - 495 },
  caja: { cx: CX, cy: 980, r: 0, x0: 75, y0: 450, x1: FORMATO.ancho - 75, y1: 1520, bocaX: CX, bocaY: 450 },
} as const;
const areaRecipiente = (rec: 'circulo' | 'caja') => {
  const g = GEO[rec];
  return rec === 'circulo' ? Math.PI * g.r * g.r : (g.x1 - g.x0) * (g.y1 - g.y0);
};

type Bola = { id: number; x: number; y: number; vx: number; vy: number; r: number; rObj: number; rDesde: number; crece: number; nivel: number; ultimoRebote: number; nace: number };

export type Params = {
  semilla: number; recipiente: 'circulo' | 'caja'; base: number; peldanos: number;
  intervalo: number; desfase: number; gravedad: number; restitucion: number; ayuda: number;
};

export const paramsDe = (g: GuionFusion, semilla?: number): Params => ({
  semilla: semilla ?? g.semilla ?? semillaDesde(g.id),
  recipiente: g.recipiente,
  base: g.base,
  peldanos: g.peldanos,
  intervalo: g.fisica?.intervalo ?? 0.3,
  desfase: g.fisica?.desfase ?? 3,
  gravedad: g.fisica?.gravedad ?? 2600,
  restitucion: g.fisica?.restitucion ?? 0.8,
  ayuda: g.fisica?.ayuda ?? 0.75,
});

/** Radio por nivel: potencia suave entre R_MIN (nivel 0) y D_META/2 (meta). */
export const radioNivel = (k: number, peldanos: number) => R_MIN * Math.pow(D_META / 2 / R_MIN, k / (peldanos - 1));

export const simular = (p: Params) => {
  const azar = crearAzar(p.semilla);
  const g = GEO[p.recipiente];
  const META = p.peldanos - 1;
  const radio = (k: number) => radioNivel(k, p.peldanos);
  const bolas: Bola[] = [];
  let sigId = 0;
  const nueva = (x: number, y: number, vx: number, vy: number, k: number, t: number): Bola => {
    const r = radio(k);
    const b = { id: sigId++, x, y, vx, vy, r, rObj: r, rDesde: r, crece: -1, nivel: k, ultimoRebote: -9, nace: t };
    bolas.push(b);
    return b;
  };
  const eventos: EventoFusion[] = [];
  const r1 = (n: number) => Math.round(n);

  // ---- Estado inicial: el juego ya está en marcha en el cuadro 0 ----
  // Pareja de "2" que se acerca (1.ª fusión ≈ 0,15–0,25 s) + un puñado de bolas chicas moviéndose rápido.
  const yPar = p.recipiente === 'circulo' ? g.cy + 60 + azar() * 80 : (g.y0 + g.y1) / 2 + 80 + azar() * 80;
  const xPar = CX + (azar() - 0.5) * 160;
  const sepPar = 150 + azar() * 60;
  nueva(xPar - R_MIN - sepPar / 2, yPar, 720, -120, 0, 0);
  nueva(xPar + R_MIN + sepPar / 2, yPar, -720, -120, 0, 0);
  const iniciales = [4, 3, 2, 2, 1, 1, 1, 0, 0, 0, 2, 3, 1, 0];
  const dentro = (x: number, y: number, r: number) => p.recipiente === 'circulo'
    ? Math.hypot(x - g.cx, y - g.cy) + r < g.r - 4
    : x - r > g.x0 + 4 && x + r < g.x1 - 4 && y - r > g.y0 + 4 && y + r < g.y1 - 4;
  for (const k of iniciales) {
    const r = radio(k);
    for (let intento = 0; intento < 400; intento++) {
      const x = p.recipiente === 'circulo' ? g.cx + (azar() * 2 - 1) * g.r : g.x0 + azar() * (g.x1 - g.x0);
      const y = p.recipiente === 'circulo' ? g.cy - g.r * 0.5 + azar() * g.r * 1.5 : g.y0 + (g.y1 - g.y0) * (0.25 + azar() * 0.75);
      if (!dentro(x, y, r)) continue;
      if (bolas.some((b) => Math.hypot(b.x - x, b.y - y) < b.r + r + 25)) continue;
      // Que no se toque con un igual de entrada (la 1.ª fusión es la de la pareja).
      const ang = azar() * Math.PI * 2, v = 600 + azar() * 500;
      nueva(x, y, Math.cos(ang) * v, Math.sin(ang) * v, k, 0);
      break;
    }
  }

  const cuadros: number[][] = [];
  const maxNivelPorCuadro: number[] = [];
  let maxNivel = Math.max(...bolas.map((b) => b.nivel));
  let metaFrame = -1;
  let fallo = '';
  let proximaEntrada = 0.55; // la boca empieza a soltar bolas a los 0,55 s
  const subidas: number[] = []; // instantes en que sube el máximo
  const fusiones: number[] = [];
  let casiDesde = -1; // primer instante con dos bolas del nivel META-1 (base 2)
  let casiMinGap = Infinity;
  const ultimoChoque = new Map<string, number>();
  const area = areaRecipiente(p.recipiente);

  const limitar = (b: Bola) => { const v = Math.hypot(b.vx, b.vy); if (v > VMAX) { b.vx *= VMAX / v; b.vy *= VMAX / v; } };
  const pared = (b: Bola, t: number, frame: number) => {
    let vnMax = 0, px = 0, py = 0;
    if (p.recipiente === 'circulo') {
      const dx = b.x - g.cx, dy = b.y - g.cy;
      const d = Math.hypot(dx, dy) || 1e-6;
      if (d + b.r > g.r) {
        const nx = dx / d, ny = dy / d;
        b.x = g.cx + nx * (g.r - b.r); b.y = g.cy + ny * (g.r - b.r);
        const vn = b.vx * nx + b.vy * ny;
        if (vn > 0) { b.vx -= (1 + p.restitucion) * vn * nx; b.vy -= (1 + p.restitucion) * vn * ny; vnMax = vn; px = g.cx + nx * g.r; py = g.cy + ny * g.r; }
      }
    } else {
      if (b.x - b.r < g.x0) { b.x = g.x0 + b.r; if (b.vx < 0) { vnMax = Math.max(vnMax, -b.vx); b.vx = -b.vx * p.restitucion; px = g.x0; py = b.y; } }
      if (b.x + b.r > g.x1) { b.x = g.x1 - b.r; if (b.vx > 0) { vnMax = Math.max(vnMax, b.vx); b.vx = -b.vx * p.restitucion; px = g.x1; py = b.y; } }
      if (b.y - b.r < g.y0) { b.y = g.y0 + b.r; if (b.vy < 0) { vnMax = Math.max(vnMax, -b.vy); b.vy = -b.vy * p.restitucion; px = b.x; py = g.y0; } }
      if (b.y + b.r > g.y1) { b.y = g.y1 - b.r; if (b.vy > 0) { vnMax = Math.max(vnMax, b.vy); b.vy = -b.vy * p.restitucion; px = b.x; py = g.y1; } }
    }
    if (vnMax > 650 && t - b.ultimoRebote > 0.06) {
      b.ultimoRebote = t;
      eventos.push({ tipo: 'rebote', frame, t, x: r1(px), y: r1(py), fuerza: Math.round(Math.min(1, vnMax / 2400) * 100) / 100, nivel: b.nivel });
    }
  };

  // Unión de componentes (para base 3: tres iguales en contacto).
  const fundir = (grupo: Bola[], t: number, frame: number) => {
    const k = grupo[0].nivel + 1;
    let x = 0, y = 0, vx = 0, vy = 0;
    for (const b of grupo) { x += b.x; y += b.y; vx += b.vx; vy += b.vy; }
    const n = grupo.length;
    x /= n; y /= n; vx /= n; vy /= n;
    const padres = grupo.map((b) => [r1(b.x), r1(b.y), r1(b.r)] as [number, number, number]);
    for (const b of grupo) bolas.splice(bolas.indexOf(b), 1);
    const hija = nueva(x, y, vx, vy, k, t);
    hija.rDesde = Math.max(...grupo.map((b) => b.r));
    hija.r = hija.rDesde;
    hija.crece = 0;
    // Que la hija no quede atravesando la pared mientras crece.
    eventos.push({ tipo: 'fusion', frame, t, x: r1(x), y: r1(y), nivel: k, id: hija.id, padres });
    fusiones.push(t);
    if (k > maxNivel) { maxNivel = k; subidas.push(t); }
    if (k === META && metaFrame < 0) {
      metaFrame = frame;
      eventos.push({ tipo: 'meta', frame, t, x: r1(x), y: r1(y), nivel: k, id: hija.id });
      // Onda expansiva: empuja a todas hacia fuera desde la meta (más fuerte cerca).
      for (const b of bolas) {
        if (b === hija) continue;
        const dx = b.x - x, dy = b.y - y;
        const d = Math.hypot(dx, dy) || 1;
        const f = 2600 * Math.max(0.25, 1 - d / 1100);
        b.vx += (dx / d) * f; b.vy += (dy / d) * f - 300;
      }
    }
  };

  for (let frame = 0; frame < MAX_SEG * FPS; frame++) {
    for (let s = 0; s < SUB; s++) {
      const t = (frame + s / SUB) / FPS;
      // Entrada de bolas por la boca.
      if (metaFrame < 0 && t >= proximaEntrada) {
        // Regla de la boca: suelta el número de un nivel que hoy está "sin pareja" (cantidad impar), entre 0 y
        // (máximo − desfase); si no hay ninguno, uno al azar en ese rango (más probable el chico).
        const cap = Math.max(0, maxNivel - p.desfase);
        const cuenta = new Array(p.peldanos).fill(0);
        for (const b of bolas) cuenta[b.nivel]++;
        const solos = cuenta.map((c, k) => (k <= cap && c % p.base !== 0 ? k : -1)).filter((k) => k >= 0);
        const tirada = azar();
        const k = solos.length && tirada < p.ayuda
          ? solos[Math.floor(azar() * solos.length)]
          : Math.min(cap, Math.floor(Math.pow(azar(), 1.3) * (cap + 1)));
        const r = radio(k);
        const x = g.bocaX + (azar() - 0.5) * 2 * Math.min(170, p.recipiente === 'circulo' ? 170 : 300);
        const y = g.bocaY + r + 10;
        const libre = bolas.every((b) => Math.hypot(b.x - x, b.y - y) > b.r + r + 4) && dentro(x, y, r);
        if (libre) {
          const b = nueva(x, y, (azar() - 0.5) * 500, 350 + azar() * 350, k, t);
          eventos.push({ tipo: 'entra', frame, t, x: r1(x), y: r1(y), nivel: k, id: b.id });
          proximaEntrada = t + p.intervalo;
        } else {
          proximaEntrada = t + 0.05;
        }
      }
      // Integración (Euler semi-implícito) y crecimiento de las recién fundidas.
      const arr = 1 - ARRASTRE * DT;
      for (const b of bolas) {
        b.vy += p.gravedad * DT;
        b.vx *= arr; b.vy *= arr;
        b.x += b.vx * DT; b.y += b.vy * DT;
        if (b.crece >= 0) {
          b.crece += DT;
          const u = Math.min(1, b.crece / CRECER_SEG);
          b.r = b.rDesde + (b.rObj - b.rDesde) * (1 - Math.pow(1 - u, 2));
          if (u >= 1) b.crece = -1;
        }
      }
      // Choques entre bolas (dos pasadas de corrección de posición).
      for (let pasada = 0; pasada < 2; pasada++) {
        for (let i = 0; i < bolas.length; i++) for (let j = i + 1; j < bolas.length; j++) {
          const a = bolas[i], b = bolas[j];
          const dx = b.x - a.x, dy = b.y - a.y;
          const minD = a.r + b.r;
          if (Math.abs(dx) >= minD || Math.abs(dy) >= minD) continue;
          const d = Math.hypot(dx, dy);
          if (d >= minD || d === 0) continue;
          const nx = dx / d, ny = dy / d;
          const ma = a.r * a.r, mb = b.r * b.r;
          const sobra = minD - d;
          a.x -= nx * sobra * (mb / (ma + mb)); a.y -= ny * sobra * (mb / (ma + mb));
          b.x += nx * sobra * (ma / (ma + mb)); b.y += ny * sobra * (ma / (ma + mb));
          if (pasada > 0) continue;
          const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (vn <= 0) continue;
          const jImp = (1 + RESTITUCION_BOLAS) * vn / (1 / ma + 1 / mb);
          a.vx -= (jImp / ma) * nx; a.vy -= (jImp / ma) * ny;
          b.vx += (jImp / mb) * nx; b.vy += (jImp / mb) * ny;
          const clave = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
          if (vn > 900 && a.nivel !== b.nivel && t - (ultimoChoque.get(clave) ?? -9) > 0.15) {
            ultimoChoque.set(clave, t);
            eventos.push({ tipo: 'choque', frame, t, x: r1(a.x + nx * a.r), y: r1(a.y + ny * a.r), fuerza: Math.round(Math.min(1, vn / 2400) * 100) / 100, nivel: Math.max(a.nivel, b.nivel) });
          }
        }
        for (const b of bolas) { pared(b, t, frame); limitar(b); }
      }
      // Fusiones: componentes de iguales en contacto con ≥ base miembros.
      for (let k = 0; k < p.peldanos - 1; k++) {
        const mismos = bolas.filter((b) => b.nivel === k);
        if (mismos.length < p.base) continue;
        const padre = mismos.map((_, i) => i);
        const raiz = (i: number): number => (padre[i] === i ? i : (padre[i] = raiz(padre[i])));
        for (let i = 0; i < mismos.length; i++) for (let j = i + 1; j < mismos.length; j++) {
          const a = mismos[i], b = mismos[j];
          if (Math.hypot(b.x - a.x, b.y - a.y) < a.r + b.r + 1.5) padre[raiz(i)] = raiz(j);
        }
        const grupos = new Map<number, Bola[]>();
        mismos.forEach((b, i) => { const r = raiz(i); if (!grupos.has(r)) grupos.set(r, []); grupos.get(r)!.push(b); });
        for (const grupo of grupos.values()) if (grupo.length >= p.base) fundir(grupo.slice(0, p.base), t, frame);
      }
    }
    // "Casi": dos bolas del penúltimo nivel a la vez (base 2): cuánto duran y cuánto se acercan.
    if (metaFrame < 0) {
      const pen = bolas.filter((b) => b.nivel === p.peldanos - 2);
      if (pen.length >= 2) {
        if (casiDesde < 0) casiDesde = frame / FPS;
        casiMinGap = Math.min(casiMinGap, Math.hypot(pen[0].x - pen[1].x, pen[0].y - pen[1].y) - pen[0].r - pen[1].r);
      }
      const ocupado = bolas.reduce((s, b) => s + Math.PI * b.r * b.r, 0) / area;
      if (ocupado > LLENO) { fallo = `lleno a los ${(frame / FPS).toFixed(1)} s`; break; }
    }
    const fila: number[] = [];
    for (const b of bolas) fila.push(b.id, r1(b.x), r1(b.y), r1(b.r), b.nivel);
    cuadros.push(fila);
    maxNivelPorCuadro.push(maxNivel);
    if (metaFrame >= 0 && frame >= metaFrame + FRAMES_FINAL - 1) break;
  }
  if (metaFrame < 0 && !fallo) fallo = `no llegó a la meta en ${MAX_SEG} s (máximo ${valorNivel(p.base, maxNivel)})`;

  // ---- Métricas de drama ----
  const tMeta = metaFrame / FPS;
  const duracion = cuadros.length / FPS;
  const marcas = [0, ...fusiones.filter((t) => t <= tMeta)];
  let huecoMax = 0;
  for (let i = 1; i < marcas.length; i++) huecoMax = Math.max(huecoMax, marcas[i] - marcas[i - 1]);
  const ints = subidas.slice(1).map((t, i) => t - subidas[i]);
  const escalonMax = ints.length ? Math.max(...ints) : 99;
  const media = ints.reduce((a, b) => a + b, 0) / Math.max(1, ints.length);
  const desvio = Math.sqrt(ints.reduce((a, b) => a + (b - media) ** 2, 0) / Math.max(1, ints.length));
  const casi = casiDesde >= 0 ? tMeta - casiDesde : 0;
  const primera = fusiones[0] ?? 99;
  const drama = {
    duracion: +duracion.toFixed(2), metaSeg: +tMeta.toFixed(2), fusiones: fusiones.length, huecoMax: +huecoMax.toFixed(2),
    escalonMax: +escalonMax.toFixed(2), escalonMedio: +media.toFixed(2), escalonDesvio: +desvio.toFixed(2),
    casi: +casi.toFixed(2), casiMinGap: Number.isFinite(casiMinGap) ? Math.round(casiMinGap) : -1, primeraFusion: +primera.toFixed(2),
    bolasFinal: bolas.length,
  };
  return { cuadros, maxNivel: maxNivelPorCuadro, eventos, metaFrame, fallo, drama, geo: g };
};

/**
 * Puntaje de DRAMA (menor = mejor; Infinity = descartada). Criterios del brief:
 * duración total 20–26 s; nunca > 2 s sin una fusión; el máximo sube en escalones regulares (ninguno > 3 s,
 * poca dispersión); un "casi" (dos bolas del penúltimo nivel vivas a la vez) de ≥ 0,8 s antes de la fusión final
 * (ideal 1–2,5 s) y que en ese rato se rocen (hueco mínimo chico); 1.ª fusión ≤ 0,3 s.
 */
export const puntaje = (d: ReturnType<typeof simular>['drama'], fallo: string) => {
  if (fallo) return Infinity;
  let s = 0;
  s += 10 * Math.max(0, 20 - d.duracion) + 10 * Math.max(0, d.duracion - 26);
  s += 6 * Math.max(0, d.huecoMax - 2);
  s += 3 * Math.max(0, d.escalonMax - 3) + 1.5 * d.escalonDesvio;
  s += 10 * Math.max(0, 0.8 - d.casi) + 2 * Math.max(0, d.casi - 2.5);
  s += d.casiMinGap < 0 ? 3 : Math.min(3, d.casiMinGap / 60);
  s += 20 * Math.max(0, d.primeraFusion - 0.3);
  return +s.toFixed(3);
};

// ---------- Audio ----------
/** Pentatónica mayor de Do: un grado por nivel (sube con el valor). */
const PENTA = [0, 2, 4, 7, 9];
const midiNivel = (k: number) => 60 + 12 * Math.floor(k / 5) + PENTA[k % 5];

/** Mezcla en estéreo con paneo: sintetiza en una pista corta y la suma a L/R. */
const conPaneo = (L: Float32Array, R: Float32Array, inicio: number, largo: number, pan: number, fn: (p: Float32Array) => void) => {
  const corta = crearPista(largo);
  fn(corta);
  const a = (Math.max(-1, Math.min(1, pan)) + 1) * Math.PI / 4;
  mezclar(L, corta, Math.cos(a) * Math.SQRT2, inicio);
  mezclar(R, corta, Math.sin(a) * Math.SQRT2, inicio);
};

export const sintetizar = (sim: SimFusion, ruta: string) => {
  const total = sim.duracionFrames / sim.fps;
  const L = crearPista(total + 0.01), R = crearPista(total + 0.01);
  const pan = (x: number) => ((x - CX) / CX) * 0.6;
  const tMeta = sim.metaFrame / sim.fps;
  const META = sim.peldanos - 1;
  // Cama: Do grave muy discreto que crece hacia el final.
  for (const [hz, v] of [[65.41, 0.05], [65.8, 0.04], [98, 0.025]] as const) {
    const n = crearPista(total);
    nota(n, { inicio: 0, hz, duracion: total, volumen: v, timbre: 'seno', ataque: 0.02, caida: 0.1, sostenido: 1, liberacion: 0.01 });
    for (let i = 0; i < n.length; i++) n[i] *= 0.6 + 0.8 * Math.min(1, i / (tMeta * SR));
    mezclar(L, n); mezclar(R, n);
  }
  let ultimoClic = -1, semilla = 3;
  for (const e of sim.eventos) {
    const t = e.t;
    if (e.tipo === 'fusion' && e.nivel < META) {
      const k = e.nivel;
      const midi = midiNivel(k);
      const vol = 0.28 + 0.035 * k;
      const cola = k >= 6 ? 1.4 : 0.7;
      conPaneo(L, R, t, cola + 0.2, pan(e.x), (p) => {
        piano(p, { inicio: 0, hz: midiAHz(midi), duracion: 0.25 + 0.06 * k, volumen: vol, semilla: k + 1 });
        nota(p, { inicio: 0, hz: midiAHz(midi + 12), duracion: 0.08, volumen: 0.07, timbre: 'pluck' });
        if (k >= 5) campana(p, { inicio: 0, hz: midiAHz(midi), volumen: 0.1 + 0.02 * k, largo: cola });
        if (k >= 6) nota(p, { inicio: 0, hz: midiAHz(midi - 24), duracion: 0.35, volumen: 0.22 + 0.03 * (k - 6), timbre: 'seno', ataque: 0.004, caida: 0.2, sostenido: 0.5, liberacion: 0.6 });
      });
      // "Pop" de absorción: golpecito corto.
      golpe(L, t, { duracion: 0.03, volumen: 0.05, tono: 0.5, semilla: k * 7 + 1 });
      golpe(R, t, { duracion: 0.03, volumen: 0.05, tono: 0.5, semilla: k * 7 + 2 });
    } else if (e.tipo === 'rebote' || e.tipo === 'choque') {
      if (t - ultimoClic < 0.05 || t > tMeta + 0.05) continue;
      ultimoClic = t;
      semilla = (semilla * 31 + 7) >>> 0;
      // Clic suave afinado: nota de la pentatónica alta según el nivel de la bola.
      const midi = 84 + PENTA[e.nivel % 5] - (e.tipo === 'choque' ? 12 : 0);
      conPaneo(L, R, t, 0.12, pan(e.x), (p) => {
        nota(p, { inicio: 0, hz: midiAHz(midi), duracion: 0.03, volumen: 0.035 + 0.05 * e.fuerza, timbre: 'pluck', liberacion: 0.05 });
        golpe(p, 0, { duracion: 0.015, volumen: 0.04 + 0.05 * e.fuerza, tono: 0.35, semilla });
      });
    } else if (e.tipo === 'entra') {
      conPaneo(L, R, t, 0.12, pan(e.x), (p) => barrido(p, 0, 1300, 700, 0.07, 0.05, 'seno'));
    }
  }
  // "Casi": latido grave cada 0,42 s mientras conviven las dos penúltimas (desde que nace la 2.ª).
  const fusPen = sim.eventos.filter((e) => e.tipo === 'fusion' && e.nivel === META - 1);
  const tCasi = fusPen.length >= 2 ? fusPen[1].t : -1;
  if (tCasi >= 0) {
    for (let t = tCasi + 0.2, i = 0; t < tMeta - 0.1; t += 0.42, i++) {
      for (const P of [L, R]) {
        nota(P, { inicio: t, hz: 55, duracion: 0.12, volumen: 0.28, timbre: 'seno', ataque: 0.003, caida: 0.08, sostenido: 0.3, liberacion: 0.12 });
        nota(P, { inicio: t + 0.14, hz: 55, duracion: 0.08, volumen: 0.18, timbre: 'seno', ataque: 0.003, caida: 0.06, sostenido: 0.3, liberacion: 0.1 });
      }
    }
  }
  // Riser de 3 s que remata en la meta.
  const dr = Math.min(3, tMeta);
  for (const P of [L, R]) {
    barrido(P, tMeta - dr, 110, 1500, dr, 0.11, 'triangulo');
    barrido(P, tMeta - dr, 55, 880, dr, 0.08, 'seno');
  }
  // Meta: acorde brillante de Do mayor + golpe grave + destello descendente.
  const acorde = [36, 48, 55, 60, 64, 67, 72, 76, 79, 84];
  acorde.forEach((m, i) => {
    const P = i % 2 ? R : L, Q = i % 2 ? L : R;
    nota(P, { inicio: tMeta, hz: midiAHz(m), duracion: 1.2, volumen: m < 50 ? 0.22 : 0.11, timbre: 'triangulo', ataque: 0.005, caida: 0.3, sostenido: 0.55, liberacion: 0.5 });
    nota(Q, { inicio: tMeta, hz: midiAHz(m), duracion: 1.2, volumen: m < 50 ? 0.16 : 0.06, timbre: 'triangulo', ataque: 0.005, caida: 0.3, sostenido: 0.55, liberacion: 0.5 });
  });
  for (const P of [L, R]) {
    campana(P, { inicio: tMeta, hz: midiAHz(84), volumen: 0.18, largo: 1.4 });
    campana(P, { inicio: tMeta + 0.06, hz: midiAHz(91), volumen: 0.12, largo: 1.3 });
    golpe(P, tMeta, { duracion: 0.35, volumen: 0.6, tono: 0.1, semilla: 99 });
    nota(P, { inicio: tMeta, hz: 42, duracion: 0.6, volumen: 0.5, timbre: 'seno', ataque: 0.003, caida: 0.25, sostenido: 0.6, liberacion: 0.6 });
    barrido(P, tMeta, 2400, 300, 0.9, 0.06, 'seno');
  }
  masterizar([L, R], { rmsDb: -16, techoDb: -1 });
  // Fundido de 40 ms al final para que el corte al inicio no haga clic.
  const n = Math.floor(total * SR), f = Math.floor(0.04 * SR);
  for (let i = n - f; i < n; i++) { const g = (n - i) / f; L[i] *= g; R[i] *= g; }
  escribirWav(ruta, [L.subarray(0, n), R.subarray(0, n)]);
};

// ---------- Orquestación ----------
export const leerGuion = (ruta: string): GuionFusion => {
  const crudo = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  const props = crudo.props ?? crudo;
  if (crudo.plantilla && crudo.plantilla !== 'fusion') throw new Error(`el guion es de la plantilla "${crudo.plantilla}", no "fusion"`);
  if (crudo.id && !props.id) props.id = crudo.id;
  if (crudo.id && props.id !== crudo.id) throw new Error('props.id debe ser igual al id del guion');
  return GuionFusion.parse(props);
};

export const armarSim = (g: GuionFusion, p: Params, res: ReturnType<typeof simular>): SimFusion => ({
  version: 1, id: g.id, fps: FPS, base: p.base, peldanos: p.peldanos, recipiente: p.recipiente,
  geo: { ...res.geo }, duracionFrames: res.cuadros.length, metaFrame: res.metaFrame, semilla: p.semilla,
  cuadros: res.cuadros, maxNivel: res.maxNivel, eventos: res.eventos, drama: res.drama,
});

export const simularYSintetizar = (g: GuionFusion, raiz = process.cwd(), semilla?: number): SimFusion => {
  const p = paramsDe(g, semilla);
  const res = simular(p);
  if (res.fallo) throw new Error(`semilla ${p.semilla}: ${res.fallo} (usa --buscar para elegir otra)`);
  const sim = armarSim(g, p, res);
  const rutaSim = path.join(raiz, 'public/sim', `${g.id}.json`);
  fs.mkdirSync(path.dirname(rutaSim), { recursive: true });
  fs.writeFileSync(rutaSim, JSON.stringify(sim));
  const rutaWav = path.join(raiz, 'public/audio/generado', `${g.id}.wav`);
  sintetizar(sim, rutaWav);
  console.log(`sim ${g.id}: semilla ${p.semilla} · ${JSON.stringify(res.drama)} · drama ${puntaje(res.drama, '')}`);
  console.log(`  → ${path.relative(raiz, rutaSim)} (${(fs.statSync(rutaSim).size / 1024).toFixed(0)} KB), ${path.relative(raiz, rutaWav)}`);
  return sim;
};

const esPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const args = process.argv.slice(2);
  const ruta = args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a));
  if (!ruta) { console.error('uso: npx tsx scripts/simular-fusion.mts <guion.json> [--semilla N | --buscar N [--desde S]]'); process.exit(2); }
  const g = leerGuion(ruta);
  const val = (k: string) => { const i = args.indexOf(k); return i >= 0 ? Number(args[i + 1]) : undefined; };
  const nBuscar = val('--buscar');
  if (nBuscar) {
    const desde = val('--desde') ?? 1;
    const filas: { semilla: number; s: number; d: ReturnType<typeof simular>['drama']; fallo: string }[] = [];
    const fallos = new Map<string, number>();
    for (let i = 0; i < nBuscar; i++) {
      const p = paramsDe(g, desde + i);
      const res = simular(p);
      const s = puntaje(res.drama, res.fallo);
      if (res.fallo) { const c = res.fallo.replace(/[\d.,]+ s/, 'X s').replace(/máximo \d+/, 'máximo N'); fallos.set(c, (fallos.get(c) ?? 0) + 1); }
      filas.push({ semilla: p.semilla, s, d: res.drama, fallo: res.fallo });
    }
    filas.sort((a, b) => a.s - b.s);
    const ok = filas.filter((f) => Number.isFinite(f.s));
    console.log(`${ok.length}/${nBuscar} semillas llegan a la meta. Fallos: ${JSON.stringify(Object.fromEntries(fallos))}`);
    for (const f of ok.slice(0, 12)) console.log(`  semilla ${f.semilla}  drama ${f.s}  ${JSON.stringify(f.d)}`);
    if (!ok.length) {
      const muestra = filas.slice(0, 5);
      for (const f of muestra) console.log(`  semilla ${f.semilla}: ${f.fallo} ${JSON.stringify(f.d)}`);
    }
  } else {
    simularYSintetizar(g, process.cwd(), val('--semilla'));
  }
}
