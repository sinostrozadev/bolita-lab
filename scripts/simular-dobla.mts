/**
 * Simulación determinista de la plantilla "dobla" + síntesis de su audio.
 *
 *   npx tsx scripts/simular-dobla.mts <guion.json> [--semilla N]     simula y escribe sim + wav
 *   npx tsx scripts/simular-dobla.mts <guion.json> --buscar N [--desde S]   prueba N semillas y las ordena por drama
 *
 * Regla: cada vez que una bola choca con la pared (velocidad normal ≥ VMIN y su enfriamiento cumplido) se PARTE en dos
 * (o tres): ella y una gemela salen en abanico desde la dirección de rebote, ambas una generación más (algo más
 * chicas y de otro color). Gravedad, choques entre bolas (rejilla espacial), paso fijo de 1/600 s. Cuando las bolas
 * cubren `LLENO_META` del área del recipiente, la pared REVIENTA y todas salen despedidas.
 * Escribe public/sim/<id>.json y public/audio/generado/<id>.wav. Mismo guion + semilla → mismo video.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearAzar, semillaDesde } from '../src/lib/azar';
import { FORMATO } from '../src/marca/tokens';
import { GuionDobla, type GuionDoblaValidado, type SimDobla, type FormaDobla } from '../src/plantillas/dobla/guion';
import { crearPista, escribirWav, golpe, barrido, midiAHz, nota, masterizar, campana, piano, SR } from './lib/wav.mjs';

// ---------- Escena ----------
const FPS = FORMATO.fps;
const SUBPASOS = 10; // 600 Hz
const DT = 1 / (FPS * SUBPASOS);
export const CX = 540;
export const CY = 1052;
/** Ancho útil ≈ 90 % del video. */
const ANCHO_RECIPIENTE = 0.9 * FORMATO.ancho;
const GROSOR = 14;
const GRAVEDAD = 3400;
const REST_PARED = 1.0;
const REST_BOLAS = 0.9;
const VMAX = 2600;
/** Velocidad mínima con la que salen las dos mitades tras partirse (la división "empuja"). */
const V_SALIDA = 1400;
/** Choque contra la pared que cuenta como rebote (px/s de velocidad normal). */
const VMIN = 320;
/** Enfriamiento por bola tras partirse (s). */
const ENFRIAMIENTO = 0.55;
/** Una bola QUIETA apoyada en la pared también cuenta como rebote, pero solo tras este tiempo extra (s) sin partirse:
 * así el borde del montón sigue brotando y la cosa no se estanca cuando ya no queda espacio para volar. */
const REPOSO = 0.45;
/** Abanico de la división: semiángulo (grados) entre min y max, al azar por división. */
const ABANICO_MIN = 20;
const ABANICO_MAX = 42;
/** 2026-12-01 (v2): 11 → 15 px. Con 11 px el fondo se volvía "arena" rosada comprimida y el recipiente reventaba viéndose medio vacío. */
const RADIO_MIN = 15;
const TOPE_BOLAS = 2600;
/** v2 (2026-12-01): el llenado ya NO es la suma de áreas de las bolas (con el montón comprimido la suma llegaba al 72 %
 * con el recipiente lleno solo hasta la mitad: el defecto de la v1). Ahora es la fracción del recipiente que queda
 * TAPADA DE VERDAD por bolas (rejilla de 18 px; lo solapado no cuenta doble = lo que el ojo ve lleno). Revienta en LLENO_META. */
export const LLENO_META = 0.8;
/** Cuadros del estallido (bolas despedidas) antes de cortar al cuadro 0. */
const FRAMES_ESTALLIDO = 78;
/** Duración aceptable hasta el estallido (s). */
const T_MIN = 15.5;
const T_MAX = 20;
const T_LIMITE = 24;
/** Arranque: bola grande cayendo, a esta distancia del fondo, con esta velocidad → 1.er rebote ≈ 0,1 s. */
const ARRANQUE_DIST = 150;
const ARRANQUE_VY = 1500;

const LADOS: Record<FormaDobla, number> = { circulo: 0, hexagono: 6, octogono: 8, cuadrado: 4 };

export type Geometria = { cx: number; cy: number; r: number; lados: number; apotema: number; normales: [number, number][]; area: number };

export const geometria = (forma: FormaDobla): Geometria => {
  const lados = LADOS[forma];
  if (!lados) {
    const r = ANCHO_RECIPIENTE / 2 - GROSOR;
    return { cx: CX, cy: CY, r, lados: 0, apotema: r, normales: [], area: Math.PI * r * r };
  }
  // Polígono regular con un LADO abajo: normales salientes en 90° + k·360/n (y hacia abajo).
  // Ancho horizontal = 2·r·max|cos(vértices)|; se ajusta r para que el ancho sea ANCHO_RECIPIENTE.
  const verts = Array.from({ length: lados }, (_, k) => (Math.PI / 2 + Math.PI / lados + (k * 2 * Math.PI) / lados));
  const maxCos = Math.max(...verts.map((a) => Math.abs(Math.cos(a))));
  const r = (ANCHO_RECIPIENTE / 2 - GROSOR) / maxCos;
  const apotema = r * Math.cos(Math.PI / lados);
  const normales = Array.from({ length: lados }, (_, k) => {
    const a = Math.PI / 2 + (k * 2 * Math.PI) / lados;
    return [Math.cos(a), Math.sin(a)] as [number, number];
  });
  return { cx: CX, cy: CY, r, lados, apotema, normales, area: (lados / 2) * r * r * Math.sin((2 * Math.PI) / lados) };
};

export type Resultado = {
  sim: SimDobla;
  /** Golpes de pared sin división (para sonido): [segundo, velocidad, x]. */
  golpes: [number, number, number][];
  /** Divisiones: [segundo, generación, x, n]. */
  divisiones: [number, number, number, number][];
  tEstallido: number;
  drama: Drama;
};

export type Drama = {
  puntaje: number;
  t2: number; t4: number; t8: number; t16: number;
  hold2: number; hold4: number; hold8: number;
  huecoMax: number; tEstallido: number; bolas: number; llenoMenos3: number;
  motivo?: string;
};

export const leerProps = (ruta: string): GuionDoblaValidado => {
  const g = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  if (g.plantilla !== 'dobla') throw new Error(`plantilla "${g.plantilla}" ≠ dobla`);
  if (g.props?.id !== g.id) throw new Error('props.id debe ser igual a id');
  return GuionDobla.parse(g.props);
};

/** Corre la física. Si `soloMedir`, no guarda posiciones (más rápido) y corta temprano cuando ya fracasó. */
export const simular = (props: GuionDoblaValidado, semilla: number, soloMedir = false): Resultado => {
  const azar = crearAzar(semilla);
  const geo = geometria(props.forma);
  const hijos = props.regla === 'x3' ? 3 : 2;
  const radios: number[] = [];
  for (let g = 0; g < 40; g++) radios.push(Math.max(RADIO_MIN, props.radio * Math.pow(props.achique, g)));

  const N = TOPE_BOLAS;
  const x = new Float64Array(N), y = new Float64Array(N), vx = new Float64Array(N), vy = new Float64Array(N);
  const gen = new Int32Array(N), enfr = new Float64Array(N), nac = new Int32Array(N);
  let n = 1;
  // Bola inicial: cerca del fondo, cayendo; leve desvío horizontal según la semilla.
  const fondo = geo.lados ? geo.apotema : geo.r;
  x[0] = CX + (azar() - 0.5) * 60;
  y[0] = CY + fondo - props.radio - ARRANQUE_DIST;
  vx[0] = (azar() - 0.5) * 300;
  vy[0] = ARRANQUE_VY;

  const pos: string[] = [];
  const llenado: number[] = [];
  const splits: [number, number, number, number][] = [];
  const golpes: [number, number, number][] = [];
  const divisiones: [number, number, number, number][] = [];
  let area = Math.PI * props.radio * props.radio;
  let frameEstallido = -1;

  // Rejilla espacial (celda = diámetro mayor presente).
  let celda = 2 * props.radio;
  const COLS_MAX = 200;
  let cabeza = new Int32Array(COLS_MAX * COLS_MAX).fill(-1);
  const sig = new Int32Array(N);

  const guardar = () => {
    if (soloMedir) return;
    const buf = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) {
      buf.writeInt16LE(Math.max(-32000, Math.min(32000, Math.round(x[i] * 2))), i * 4);
      buf.writeInt16LE(Math.max(-32000, Math.min(32000, Math.round(y[i] * 2))), i * 4 + 2);
    }
    pos.push(buf.toString('base64'));
  };

  const partir = (i: number, nx: number, ny: number, frame: number, t: number) => {
    const sp = Math.max(Math.hypot(vx[i], vy[i]), V_SALIDA);
    // Si venía casi quieta (apoyada), la división sale hacia adentro (normal de la pared).
    const base = Math.hypot(vx[i], vy[i]) < V_SALIDA * 0.5 ? Math.atan2(-ny, -nx) : Math.atan2(vy[i], vx[i]);
    const semi = ((ABANICO_MIN + azar() * (ABANICO_MAX - ABANICO_MIN)) * Math.PI) / 180;
    const g = Math.min(gen[i] + 1, radios.length - 1);
    const rN = radios[g];
    area -= Math.PI * radios[gen[i]] ** 2;
    const angulos = hijos === 3 ? [base - semi, base, base + semi] : [base - semi, base + semi];
    const x0 = x[i], y0 = y[i];
    for (let k = 0; k < angulos.length; k++) {
      const a = angulos[k];
      const j = k === 0 ? i : n;
      if (j >= N) break;
      if (k > 0) { n++; nac[j] = frame; splits.push([frame, i, j, g]); }
      // Separa las mitades a lo largo de la tangente de la pared.
      const off = (k - (angulos.length - 1) / 2) * rN * 1.05;
      x[j] = x0 - ny * off - nx * 2; y[j] = y0 + nx * off - ny * 2;
      vx[j] = Math.cos(a) * sp; vy[j] = Math.sin(a) * sp;
      gen[j] = g; enfr[j] = ENFRIAMIENTO;
      area += Math.PI * rN * rN;
    }
    divisiones.push([t, g, x0, n]);
  };

  const pared = (i: number, frame: number, t: number, conPared: boolean) => {
    if (!conPared) return;
    const r = radios[gen[i]];
    if (!geo.lados) {
      const dx = x[i] - CX, dy = y[i] - CY;
      const d = Math.hypot(dx, dy);
      if (d > geo.r - r) {
        const nx = dx / d, ny = dy / d;
        x[i] = CX + nx * (geo.r - r); y[i] = CY + ny * (geo.r - r);
        const vn = vx[i] * nx + vy[i] * ny;
        if (vn > 0) {
          vx[i] -= (1 + REST_PARED) * vn * nx; vy[i] -= (1 + REST_PARED) * vn * ny;
          golpeOPartir(i, nx, ny, vn, frame, t);
        }
      }
      return;
    }
    for (const [nx, ny] of geo.normales) {
      const d = (x[i] - CX) * nx + (y[i] - CY) * ny;
      if (d > geo.apotema - r) {
        x[i] -= (d - (geo.apotema - r)) * nx; y[i] -= (d - (geo.apotema - r)) * ny;
        const vn = vx[i] * nx + vy[i] * ny;
        if (vn > 0) {
          vx[i] -= (1 + REST_PARED) * vn * nx; vy[i] -= (1 + REST_PARED) * vn * ny;
          golpeOPartir(i, nx, ny, vn, frame, t);
        }
      }
    }
  };

  const golpeOPartir = (i: number, nx: number, ny: number, vn: number, frame: number, t: number) => {
    const puede = enfr[i] <= 0 && (vn >= VMIN || enfr[i] <= -REPOSO);
    if (puede && n + hijos - 1 <= N) partir(i, nx, ny, frame, t);
    if (vn < VMIN) return;
    if (puede) return;
    else if (golpes.length < 4000 && n < 40) golpes.push([t, vn, x[i]]);
  };

  const choques = () => {
    // Rejilla
    let rMax = 0;
    for (let i = 0; i < n; i++) if (radios[gen[i]] > rMax) rMax = radios[gen[i]];
    celda = Math.max(2 * rMax, 20);
    const x0 = CX - 600, y0 = CY - 700;
    const cols = Math.min(COLS_MAX, Math.ceil(1200 / celda) + 1);
    const filas = Math.min(COLS_MAX, Math.ceil(1400 / celda) + 1);
    cabeza.fill(-1, 0, cols * filas);
    const cel = (v: number, m: number) => Math.max(0, Math.min(m - 1, Math.floor(v / celda)));
    for (let i = 0; i < n; i++) {
      const c = cel(y[i] - y0, filas) * cols + cel(x[i] - x0, cols);
      sig[i] = cabeza[c]; cabeza[c] = i;
    }
    for (let i = 0; i < n; i++) {
      const ci = cel(x[i] - x0, cols), fi = cel(y[i] - y0, filas);
      const ri = radios[gen[i]];
      for (let df = -1; df <= 1; df++) {
        const f = fi + df; if (f < 0 || f >= filas) continue;
        for (let dc = -1; dc <= 1; dc++) {
          const c = ci + dc; if (c < 0 || c >= cols) continue;
          for (let j = cabeza[f * cols + c]; j !== -1; j = sig[j]) {
            if (j <= i) continue;
            const rj = radios[gen[j]];
            const dx = x[j] - x[i], dy = y[j] - y[i];
            const d2 = dx * dx + dy * dy, s = ri + rj;
            if (d2 >= s * s || d2 === 0) continue;
            const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
            const mi = ri * ri, mj = rj * rj, mt = mi + mj;
            const solape = (s - d) * 0.8;
            x[i] -= nx * solape * (mj / mt); y[i] -= ny * solape * (mj / mt);
            x[j] += nx * solape * (mi / mt); y[j] += ny * solape * (mi / mt);
            const vr = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny;
            if (vr < 0) {
              const imp = (-(1 + REST_BOLAS) * vr) / (1 / mi + 1 / mj);
              vx[i] -= (imp / mi) * nx; vy[i] -= (imp / mi) * ny;
              vx[j] += (imp / mj) * nx; vy[j] += (imp / mj) * ny;
            }
          }
        }
      }
    }
  };

  const metaArea = LLENO_META * geo.area;
  // Cobertura VISUAL: rejilla de 18 px sobre el recipiente; una celda cuenta si su centro está dentro del recipiente y
  // tapado por alguna bola. Las bolas que se solapan (montón comprimido) no cuentan doble: mide lo que el ojo ve lleno.
  const CEL = 18;
  const fondoGeo = geo.lados ? geo.apotema : geo.r;
  const colsC = Math.ceil((2 * fondoGeo) / CEL), x0C = CX - fondoGeo, y0C = CY - fondoGeo;
  const dentro = new Uint8Array(colsC * colsC);
  let totalC = 0;
  for (let f = 0; f < colsC; f++) for (let c = 0; c < colsC; c++) {
    const px = x0C + (c + 0.5) * CEL, py = y0C + (f + 0.5) * CEL;
    let ok: boolean;
    if (!geo.lados) ok = Math.hypot(px - CX, py - CY) <= geo.r;
    else ok = geo.normales.every(([nx, ny]) => (px - CX) * nx + (py - CY) * ny <= geo.apotema);
    if (ok) { dentro[f * colsC + c] = 1; totalC++; }
  }
  const tapada = new Uint8Array(colsC * colsC);
  let llenoVisto = 0;
  const medirLleno = () => {
    tapada.fill(0);
    let cub = 0;
    for (let i = 0; i < n; i++) {
      const r = radios[gen[i]];
      const c0 = Math.max(0, Math.floor((x[i] - r - x0C) / CEL)), c1 = Math.min(colsC - 1, Math.floor((x[i] + r - x0C) / CEL));
      const f0 = Math.max(0, Math.floor((y[i] - r - y0C) / CEL)), f1 = Math.min(colsC - 1, Math.floor((y[i] + r - y0C) / CEL));
      for (let f = f0; f <= f1; f++) for (let c = c0; c <= c1; c++) {
        const k = f * colsC + c;
        if (tapada[k] || !dentro[k]) continue;
        const dx = x0C + (c + 0.5) * CEL - x[i], dy = y0C + (f + 0.5) * CEL - y[i];
        if (dx * dx + dy * dy <= r * r) { tapada[k] = 1; cub++; }
      }
    }
    return cub / totalC;
  };
  const conteoPorFrame: number[] = [];
  let frame = 0;
  for (; ; frame++) {
    const t = frame / FPS;
    // Registrar el estado del cuadro ANTES de avanzarlo (cuadro 0 = posición inicial).
    guardar();
    conteoPorFrame.push(n);
    if (frameEstallido < 0) llenoVisto = Math.max(llenoVisto, medirLleno()); // la barra nunca baja
    llenado.push(Math.round(Math.min(llenoVisto, LLENO_META * 1.2) * 1000));
    if (frameEstallido < 0 && llenoVisto >= LLENO_META) {
      frameEstallido = frame;
      // ¡Revienta! Empuje radial a todas las bolas.
      for (let i = 0; i < n; i++) {
        const dx = x[i] - CX, dy = y[i] - CY;
        const d = Math.hypot(dx, dy) || 1;
        const v = 900 + 1700 * azar() + 900 * (d / geo.r);
        vx[i] = vx[i] * 0.3 + (dx / d) * v; vy[i] = vy[i] * 0.3 + (dy / d) * v - 500;
      }
    }
    if (frameEstallido >= 0 && frame >= frameEstallido + FRAMES_ESTALLIDO - 1) break;
    if (t > T_LIMITE) break;
    if (soloMedir && t > 4.5 && conteoPorFrame[Math.round(3.5 * FPS)] < 6) break; // demasiado lento: fracasa
    const conPared = frameEstallido < 0;
    for (let s = 0; s < SUBPASOS; s++) {
      const ts = t + s * DT;
      for (let i = 0; i < n; i++) {
        vy[i] += GRAVEDAD * (conPared ? 1 : 0.35) * DT;
        const v = Math.hypot(vx[i], vy[i]);
        if (conPared && v > VMAX) { vx[i] *= VMAX / v; vy[i] *= VMAX / v; }
        x[i] += vx[i] * DT; y[i] += vy[i] * DT;
        enfr[i] -= DT;
      }
      if (conPared) {
        choques();
        const nAntes = n;
        for (let i = 0; i < nAntes; i++) pared(i, frame, ts, true);
      }
    }
  }

  const tEstallido = frameEstallido >= 0 ? frameEstallido / FPS : Infinity;
  const drama = medirDrama(conteoPorFrame, divisiones, tEstallido, llenado);
  const sim: SimDobla = {
    version: 1, fps: FPS, duracionFrames: pos.length, forma: props.forma,
    recipiente: { cx: CX, cy: CY, r: Math.round(geo.r * 10) / 10, lados: geo.lados, grosor: GROSOR },
    frameEstallido, radios: radios.map((r) => Math.round(r * 10) / 10),
    nacimiento: Array.from(nac.slice(0, n)), splits, llenado, llenadoMeta: Math.round(LLENO_META * 1000), pos,
  };
  return { sim, golpes, divisiones, tEstallido, drama };
};

/**
 * CRITERIO DE DRAMA (documentado en el README):
 *  - obligatorio: primer rebote/división ≤ 0,2 s y estallido entre T_MIN y T_MAX;
 *  - nitidez del arranque: segundos que el contador se queda EXACTO en 2, 4 y 8 (cada uno topado en 0,6 s) → que se
 *    lea 1 → 2 → 4 → 8; que el 4 llegue antes de 1 s y el 8 antes de 2,2 s (cambio visible constante);
 *  - sin tramos muertos: el hueco más largo entre divisiones (desde 0,2 s hasta el estallido) castiga si pasa de 0,9 s;
 *  - tensión final: que 3 s antes del estallido el llenado esté entre 55 % y 90 % de la meta (sube visible al final);
 *  - duración: premio por quedar cerca de 17,5 s.
 */
const medirDrama = (conteo: number[], div: [number, number, number, number][], tEst: number, llenado: number[]): Drama => {
  const enT = (k: number) => { const f = conteo.findIndex((c) => c >= k); return f < 0 ? Infinity : f / FPS; };
  const hold = (k: number) => Math.min(0.6, conteo.filter((c) => c === k).length / FPS);
  const t2 = enT(2), t4 = enT(4), t8 = enT(8), t16 = enT(16);
  const h2 = hold(2), h4 = hold(4), h8 = hold(8);
  let hueco = 0, prev = 0.2;
  for (const [t] of div) { if (t > tEst) break; if (t > 0.2) { hueco = Math.max(hueco, t - prev); prev = t; } }
  if (Number.isFinite(tEst)) hueco = Math.max(hueco, tEst - prev);
  const f3 = Number.isFinite(tEst) ? llenado[Math.max(0, Math.round((tEst - 3) * FPS))] / (LLENO_META * 1000) : 0;
  const bolas = conteo[conteo.length - 1];
  const d: Drama = { puntaje: 0, t2, t4, t8, t16, hold2: h2, hold4: h4, hold8: h8, huecoMax: hueco, tEstallido: tEst, bolas, llenoMenos3: f3 };
  if (t2 > 0.2) { d.puntaje = -100; d.motivo = 'primer rebote tarde'; return d; }
  if (!(tEst >= T_MIN && tEst <= T_MAX)) { d.puntaje = -50 - Math.min(40, Math.abs((Number.isFinite(tEst) ? tEst : 30) - 18)); d.motivo = `estalla en ${tEst.toFixed(1)} s`; return d; }
  let p = 0;
  p += 3 * (h2 + h4 + h8);
  p += t4 <= 1.0 ? 1.5 : -4 * (t4 - 1.0);
  p += t8 <= 2.2 ? 1 : -2 * (t8 - 2.2);
  p -= Math.max(0, hueco - 0.9) * 4;
  p += f3 >= 0.55 && f3 <= 0.9 ? 1 : -2 * Math.min(Math.abs(f3 - 0.55), Math.abs(f3 - 0.9));
  p -= Math.abs(tEst - 17.5) * 0.3;
  d.puntaje = Math.round(p * 100) / 100;
  return d;
};

// ---------- Audio ----------
const PENTA = [0, 2, 4, 7, 9];
const notaEscala = (tonica: number, paso: number) => tonica + 12 * Math.floor(paso / 5) + PENTA[((paso % 5) + 5) % 5];

/** Paneo de igual potencia por la x en pantalla. */
const paneo = (x: number) => {
  const p = Math.max(-1, Math.min(1, (x - CX) / 540)) * 0.7;
  const a = ((p + 1) * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
};

export const sintetizar = (props: GuionDoblaValidado, res: Resultado, ruta: string) => {
  const seg = res.sim.duracionFrames / FPS;
  const L = crearPista(seg), R = crearPista(seg);
  const azar = crearAzar(semillaDesde(props.id + ':audio'));
  const tE = res.tEstallido;
  const tonica = props.tonica;

  // 1) Divisiones: capa principal (≤ 22 notas/s, la nota sube con la generación) + "granizo" (resto, suave, ≤ 3 por cuadro).
  let ultimaPrincipal = -1;
  const porCuadro = new Map<number, number>();
  for (const [t, g, xx, nTot] of res.divisiones) {
    if (t >= tE) continue;
    const [gl, gr] = paneo(xx);
    const paso = Math.min(18, g * 2 + Math.floor(azar() * 3));
    const hz = midiAHz(notaEscala(tonica, paso));
    if (t - ultimaPrincipal >= 1 / 22) {
      ultimaPrincipal = t;
      const vol = nTot < 16 ? 0.55 : 0.32;
      const dur = nTot < 16 ? 0.35 : 0.14;
      if (nTot < 16) {
        // Arranque: campana clara (cada duplicación se oye entera).
        campana(L, { inicio: t, hz, volumen: vol * gl, largo: 1.6, semilla: 7 });
        campana(R, { inicio: t, hz, volumen: vol * gr, largo: 1.6, semilla: 7 });
      } else {
        nota(L, { inicio: t, hz, duracion: dur, volumen: vol * gl, timbre: 'pluck', liberacion: 0.1 });
        nota(R, { inicio: t, hz, duracion: dur, volumen: vol * gr, timbre: 'pluck', liberacion: 0.1 });
      }
    } else {
      const f = Math.round(t * FPS);
      const k = porCuadro.get(f) ?? 0;
      if (k >= 3) continue;
      porCuadro.set(f, k + 1);
      const vol = 0.05 + 0.1 * Math.min(1, nTot / 1500);
      const hz2 = midiAHz(notaEscala(tonica + 12, Math.floor(azar() * 10)));
      nota(L, { inicio: t, hz: hz2, duracion: 0.05, volumen: vol * gl, timbre: 'seno', ataque: 0.002, caida: 0.03, sostenido: 0.3, liberacion: 0.06 });
      nota(R, { inicio: t, hz: hz2, duracion: 0.05, volumen: vol * gr, timbre: 'seno', ataque: 0.002, caida: 0.03, sostenido: 0.3, liberacion: 0.06 });
    }
  }
  // 2) Golpes de pared sin división (solo al principio): "toc" grave suave.
  for (const [t, v, xx] of res.golpes) {
    if (t >= Math.min(tE, 5)) continue;
    const [gl, gr] = paneo(xx);
    const vol = 0.12 * Math.min(1, v / 1500);
    nota(L, { inicio: t, hz: midiAHz(tonica - 12), duracion: 0.06, volumen: vol * gl, timbre: 'seno', liberacion: 0.08 });
    nota(R, { inicio: t, hz: midiAHz(tonica - 12), duracion: 0.06, volumen: vol * gr, timbre: 'seno', liberacion: 0.08 });
  }
  // 3) Bajo que crece con el llenado (tónica y quinta graves, volumen ∝ llenado) + riser de los últimos 4 s.
  const bajoHz = midiAHz(tonica - 24), quintaHz = midiAHz(tonica - 17);
  const meta = res.sim.llenadoMeta;
  let fase1 = 0, fase2 = 0;
  const nE = Math.floor(tE * SR);
  for (let i = 0; i < Math.min(L.length, nE); i++) {
    const f = Math.min(res.sim.llenado.length - 1, Math.floor((i / SR) * FPS));
    const lleno = Math.min(1, res.sim.llenado[f] / meta);
    const amp = 0.02 + 0.2 * Math.pow(lleno, 1.6);
    fase1 += bajoHz / SR; fase2 += quintaHz / SR;
    const pulso = 0.75 + 0.25 * Math.sin(2 * Math.PI * (i / SR) * (1 + 5 * lleno)); // trémolo que se acelera
    const s = (Math.sin(2 * Math.PI * fase1) + 0.5 * Math.sin(2 * Math.PI * fase2)) * amp * pulso;
    L[i] += s; R[i] += s;
  }
  const tRiser = Math.max(0.5, tE - 4);
  const riser = crearPista(seg);
  barrido(riser, tRiser, midiAHz(tonica - 12), midiAHz(tonica + 12), tE - tRiser, 0.09, 'sierra');
  barrido(riser, tRiser, midiAHz(tonica - 5), midiAHz(tonica + 19), tE - tRiser, 0.06, 'triangulo');
  for (let i = 0; i < riser.length; i++) {
    const t = i / SR;
    const k = t < tRiser ? 0 : Math.pow((t - tRiser) / (tE - tRiser), 1.5) / Math.max(0.05, Math.sin(Math.PI * Math.min(0.999, (t - tRiser) / (tE - tRiser))));
    // barrido trae envolvente seno: la compensamos para que CREZCA hasta el final (sin pasar de 2×).
    const v = riser[i] * Math.min(2, k);
    L[i] += v; R[i] += v;
  }
  // 4) Estallido: golpe grave + caída de sub + acorde mayor abierto (campana + piano).
  if (Number.isFinite(tE)) {
    for (const P of [L, R]) {
      golpe(P, tE, { duracion: 0.5, volumen: 0.9, tono: 0.08, semilla: 11 });
      golpe(P, tE, { duracion: 0.12, volumen: 0.5, tono: 0.6, semilla: 13 });
      barrido(P, tE, 110, 34, 0.7, 0.55, 'seno');
    }
    const acorde = [tonica - 12, tonica, tonica + 4, tonica + 7, tonica + 12, tonica + 16];
    acorde.forEach((m, k) => {
      const [gl, gr] = paneo(CX + (k - 2.5) * 180);
      piano(L, { inicio: tE + 0.01, hz: midiAHz(m), duracion: 1.2, volumen: 0.28 * gl });
      piano(R, { inicio: tE + 0.01, hz: midiAHz(m), duracion: 1.2, volumen: 0.28 * gr });
      campana(L, { inicio: tE + 0.02, hz: midiAHz(m + 12), volumen: 0.12 * gl, largo: 1.4 });
      campana(R, { inicio: tE + 0.02, hz: midiAHz(m + 12), volumen: 0.12 * gr, largo: 1.4 });
    });
  }
  // Cola: los últimos 40 ms en fundido corto para que el bucle no haga clic (el cuadro 0 empieza con la caída).
  const cola = Math.floor(0.04 * SR);
  for (const P of [L, R]) for (let i = 0; i < cola; i++) P[P.length - 1 - i] *= i / cola;
  masterizar([L, R], { rmsDb: -16, techoDb: -1 });
  escribirWav(ruta, [L, R]);
};

export const semillaDe = (props: GuionDoblaValidado) => props.semilla ?? semillaDesde(props.id) % 100000;

export const simularYSintetizar = (props: GuionDoblaValidado, raiz: string, semillaForzada?: number) => {
  const semilla = semillaForzada ?? semillaDe(props);
  const t0 = Date.now();
  const res = simular(props, semilla);
  const rutaSim = path.join(raiz, 'public/sim', `${props.id}.json`);
  fs.mkdirSync(path.dirname(rutaSim), { recursive: true });
  fs.writeFileSync(rutaSim, JSON.stringify(res.sim));
  const rutaWav = path.join(raiz, 'public/audio/generado', `${props.id}.wav`);
  sintetizar(props, res, rutaWav);
  const mb = fs.statSync(rutaSim).size / 1e6;
  console.log(`semilla ${semilla} · ${res.sim.duracionFrames} cuadros (${(res.sim.duracionFrames / FPS).toFixed(2)} s) · estalla ${res.tEstallido.toFixed(2)} s · ${res.drama.bolas} bolas · sim ${mb.toFixed(1)} MB · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  console.log('drama', JSON.stringify(res.drama));
  return { ...res, semilla };
};

const esPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const args = process.argv.slice(2);
  const ruta = args[0];
  if (!ruta) { console.error('uso: npx tsx scripts/simular-dobla.mts <guion.json> [--semilla N | --buscar N [--desde S]]'); process.exit(2); }
  const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? Number(args[i + 1]) : undefined; };
  const props = leerProps(ruta);
  const buscar = opt('--buscar');
  if (buscar) {
    const desde = opt('--desde') ?? 1;
    const filas: (Drama & { semilla: number })[] = [];
    for (let s = desde; s < desde + buscar; s++) {
      const t0 = Date.now();
      const { drama } = simular(props, s, true);
      filas.push({ ...drama, semilla: s });
      const f = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '—');
      console.log(`semilla ${s}: puntaje ${drama.puntaje} · t2/4/8/16 ${f(drama.t2)}/${f(drama.t4)}/${f(drama.t8)}/${f(drama.t16)} · hold2/4/8 ${f(drama.hold2)}/${f(drama.hold4)}/${f(drama.hold8)} · hueco ${f(drama.huecoMax)} · estalla ${f(drama.tEstallido)} · bolas ${drama.bolas} · lleno-3s ${f(drama.llenoMenos3)} ${drama.motivo ?? ''} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    }
    filas.sort((a, b) => b.puntaje - a.puntaje);
    console.log('MEJORES:', filas.slice(0, 5).map((f) => `${f.semilla} (${f.puntaje})`).join(', '));
  } else {
    simularYSintetizar(props, process.cwd(), opt('--semilla'));
  }
}
