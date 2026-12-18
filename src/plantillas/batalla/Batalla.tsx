/**
 * MOTOR "batalla en una pantalla" (16:9, 60 fps): lee public/sim/<id>.json (scripts/simular-batalla.mts --preparar)
 * y dibuja cada cuadro SIN ESTADO en un <canvas>. El video usa un mapa de tiempo (cámara lenta en eliminaciones):
 * todo lo del mundo se anima en tiempo de simulación; el HUD y el relato en tiempo de video.
 * Pantalla: arena a la izquierda (cámara que se acerca a medida que se cierra), marcador + relato a la derecha.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, type CalculateMetadataFunction } from 'remotion';
import { loadFont as cargarBricolage } from '@remotion/google-fonts/BricolageGrotesque';
import { loadFont as cargarInter } from '@remotion/google-fonts/Inter';
import { EV, FUENTE, ESTADO_N, RECOGIBLES, TRAMPAS, desempacar, arenaEn, radioEn, vidaMaxEn, type GuionBatalla, type SimBatalla } from './guion';
import { simDeVideo, videoDeSim } from './relato';
import { PODERES, type ClavePoder } from './poderes';
import {
  type Ctx, type Expresion, FUENTE_D, FUENTE_T, rgba, mezcla, hash, clamp, easeOut, easeOutBack, coloresPiel, dibujarPiel, dibujarPersonaje,
  dibujarCorona, dibujarHoja, dibujarTorreta, puntaTorreta, dibujarLanzador, dibujarMisil, dibujarIcono, textoBorde,
} from './dibujo';
import { PARAM } from './motor';

const W = 1920, H = 1080;
const VX = 700, VY = 588, VW = 1340, VH = 920; // ventana de la arena en pantalla
const PX = 1398, PW = 498; // panel lateral
const rutaSim = (id: string) => staticFile(`sim/${id}.json`);
const rutaAudio = (id: string) => staticFile(`audio/generado/${id}.wav`);

export const calcularMetadataBatalla: CalculateMetadataFunction<GuionBatalla> = async ({ props }) => {
  if (props.duracionFrames) return { durationInFrames: props.duracionFrames };
  const res = await fetch(rutaSim(props.id));
  if (!res.ok) throw new Error(`no existe el sim de "${props.id}": corre simular-batalla --preparar`);
  const sim = (await res.json()) as SimBatalla;
  return { durationInFrames: sim.duracionFrames, props: { ...props, duracionFrames: sim.duracionFrames } };
};

const useSim = (id: string) => {
  const [sim, setSim] = useState<SimBatalla | null>(null);
  const [handle] = useState(() => delayRender(`cargar sim ${id}`));
  useEffect(() => {
    let vivo = true;
    fetch(rutaSim(id)).then((r) => { if (!r.ok) throw new Error(`sim no encontrado: ${id}`); return r.json(); })
      .then((s: SimBatalla) => { if (vivo) { setSim(s); continueRender(handle); } }).catch((e) => cancelRender(e));
    return () => { vivo = false; };
  }, [id, handle]);
  return sim;
};
const useFuentes = () => {
  const [lista, setLista] = useState(false);
  const [handle] = useState(() => delayRender('fuentes canvas'));
  useEffect(() => {
    Promise.all([
      cargarBricolage('normal', { weights: ['800'], subsets: ['latin', 'latin-ext'] }).waitUntilDone(),
      cargarInter('normal', { weights: ['700'], subsets: ['latin', 'latin-ext'] }).waitUntilDone(),
    ]).then(() => Promise.all([document.fonts.load(`800 80px ${FUENTE_D}`), document.fonts.load(`700 40px ${FUENTE_T}`)]))
      .then(() => { setLista(true); continueRender(handle); }).catch((e) => cancelRender(e));
  }, [handle]);
  return lista;
};

// ---------------- Precálculo ----------------
type Golpe = { f: number; a: number; d: number; fu: number; x: number; y: number };
type Pre = {
  golpes: Golpe[][]; lasers: { f: number; b: number }[][]; lanzan: number[][]; niveles: { f: number; n: number }[][];
  recoge: { f: number; tipo: number }[][]; bloqueos: number[][]; muere: { f: number; k: number; x: number; y: number }[]; kills: number[][];
  chispas: { f: number; x: number; y: number; n: number; color: string; vel: number; vida: number; tam: number; semilla: number; arriba?: boolean }[];
  explosiones: { f: number; x: number; y: number }[]; numeros: { f: number; x: number; y: number; d: number; x2: boolean }[];
  elims: { f: number; v: number; b: number; k: number; x: number; y: number }[];
  cierreF: number; subitaF: number;
};
const buscar = (arr: { f: number }[] | number[], s: number) => {
  // índice del último elemento con f ≤ s (−1 si ninguno)
  let lo = 0, hi = arr.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; const f = typeof arr[m] === 'number' ? (arr[m] as number) : (arr[m] as { f: number }).f; if (f <= s) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
};
const precalcular = (sim: SimBatalla): Pre => {
  const E = sim.ents.length;
  const P: Pre = {
    golpes: Array.from({ length: E }, () => []), lasers: Array.from({ length: E }, () => []), lanzan: Array.from({ length: E }, () => []),
    niveles: Array.from({ length: E }, () => []), recoge: Array.from({ length: E }, () => []), bloqueos: Array.from({ length: E }, () => []),
    muere: Array.from({ length: E }, () => ({ f: Infinity, k: -1, x: 0, y: 0 })), kills: Array.from({ length: E }, () => []),
    chispas: [], explosiones: [], numeros: [], elims: [], cierreF: Infinity, subitaF: Infinity,
  };
  const colorFuente = (fu: number, a: number) => fu === FUENTE.laser ? PODERES.laser.color : fu === FUENTE.sierra ? '#FFC27A' : fu === FUENTE.misil ? '#FF8A3D' : fu === FUENTE.pinchos ? '#FF4D5B' : a >= 0 ? sim.ents[a].color : '#FF4D5B';
  const ultNum: number[] = Array(E).fill(-99);
  sim.eventos.forEach((e, i) => {
    const [f, t, a, b, x, y, v, w] = e;
    if (t === EV.golpe) {
      P.golpes[b].push({ f, a, d: v, fu: w, x, y });
      if (w !== FUENTE.subita && w !== FUENTE.muro) {
        const ax = a >= 0 ? sim.est[a][f * ESTADO_N] : x, ay = a >= 0 ? sim.est[a][f * ESTADO_N + 1] : y;
        const ang = Math.atan2(y - ay, x - ax), r = radioEn(sim.ents[b].radio, sim.est[b][f * ESTADO_N + 3] & 15, sim.crecimiento);
        P.chispas.push({ f, x: x - Math.cos(ang) * r * 0.8, y: y - Math.sin(ang) * r * 0.8, n: w === FUENTE.sierra ? 4 : 8, color: colorFuente(w, a), vel: w === FUENTE.sierra ? 420 : 320, vida: 0.35, tam: 3.5, semilla: i });
      }
      if (v >= 2.5 && f - ultNum[b] > 20) { ultNum[b] = f; P.numeros.push({ f, x, y, d: v, x2: a >= 0 && desempacar(sim.est[a][f * ESTADO_N + 3]).x2 }); }
    }
    if (t === EV.laser) P.lasers[a].push({ f, b });
    if (t === EV.misil) { const l = P.lanzan[a]; if (!l.length || l[l.length - 1] !== f) l.push(f); }
    if (t === EV.nivel) { P.niveles[a].push({ f, n: v }); P.chispas.push({ f, x, y, n: 22, color: '#C8FF3D', vel: 260, vida: 0.9, tam: 4, semilla: i, arriba: true }); }
    if (t === EV.recoge) { P.recoge[a].push({ f, tipo: v }); P.chispas.push({ f, x, y, n: 18, color: PODERES[RECOGIBLES[v] as ClavePoder].color, vel: 380, vida: 0.6, tam: 4.5, semilla: i }); }
    if (t === EV.bloqueo) { P.bloqueos[b].push(f); P.chispas.push({ f, x, y, n: 8, color: PODERES.escudo.color, vel: 300, vida: 0.4, tam: 3.5, semilla: i }); }
    if (t === EV.explota) { P.explosiones.push({ f, x, y }); P.chispas.push({ f, x, y, n: 14, color: '#FFB43D', vel: 420, vida: 0.55, tam: 4, semilla: i }); }
    if (t === EV.elimina) {
      P.muere[b] = { f, k: a, x, y }; if (a >= 0) P.kills[a].push(f);
      P.elims.push({ f, v: videoDeSim(sim.relato!.tiempo, f), b, k: a, x, y });
      coloresPiel(sim.ents[b].piel).forEach((col, j) => P.chispas.push({ f, x, y, n: 16, color: col, vel: 520, vida: 1.3, tam: 7, semilla: i * 10 + j }));
      P.chispas.push({ f, x, y, n: 20, color: '#FFFFFF', vel: 700, vida: 0.5, tam: 3, semilla: i * 10 + 7 });
    }
    if (t === EV.puerta) P.chispas.push({ f, x, y, n: 24, color: v ? '#FFE23D' : '#FF4D5B', vel: 420, vida: 0.7, tam: 5, semilla: i });
    if (t === EV.base) P.chispas.push({ f, x, y, n: 18, color: '#A9A9C7', vel: 250, vida: 0.9, tam: 6, semilla: i });
    if (t === EV.cierre) P.cierreF = f;
    if (t === EV.subita) P.subitaF = f;
  });
  P.chispas.sort((p, q) => p.f - q.f);
  return P;
};

// ---------------- Componente ----------------
export const Batalla: React.FC<GuionBatalla> = (props) => {
  const v = useCurrentFrame();
  const sim = useSim(props.id);
  const fuentes = useFuentes();
  const ref = useRef<HTMLCanvasElement>(null);
  const pre = useMemo(() => (sim ? precalcular(sim) : null), [sim]);
  useLayoutEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c || !sim || !pre || !fuentes) return;
    dibujarCuadro(c, sim, pre, v, props);
  }, [v, sim, pre, fuentes, props]);
  return (
    <AbsoluteFill style={{ backgroundColor: '#07070F' }}>
      <canvas ref={ref} width={W} height={H} style={{ width: '100%', height: '100%' }} />
      {sim && !props.sinHud ? <Audio src={rutaAudio(props.id)} /> : null}
    </AbsoluteFill>
  );
};

// ---------------- Cuadro ----------------
const dibujarCuadro = (c: Ctx, sim: SimBatalla, P: Pre, v: number, g: GuionBatalla) => {
  const R = sim.relato!;
  const s = simDeVideo(R.tiempo, v);
  const fi = Math.min(sim.frames - 1, Math.floor(s)), fj = Math.min(sim.frames - 1, fi + 1), u = s - fi;
  const ts = s / sim.fps;
  const E = sim.ents.length;
  const vFin = videoDeSim(R.tiempo, sim.finF);
  const est = (e: number, f: number, k: number) => sim.est[e][f * ESTADO_N + k];
  const pos = (e: number) => [est(e, fi, 0) + (est(e, fj, 0) - est(e, fi, 0)) * u, est(e, fi, 1) + (est(e, fj, 1) - est(e, fi, 1)) * u];
  const bandera = (e: number, f = fi) => desempacar(est(e, f, 3));
  const radio = (e: number, f = fi) => radioEn(sim.ents[e].radio, bandera(e, f).nivel, sim.crecimiento);
  const vmax = (e: number, f = fi) => vidaMaxEn(sim.ents[e].vida, bandera(e, f).nivel, sim.vidaExtra);

  // ---- cámara
  const ar = arenaEn(sim.W, sim.H, sim.cierre, ts);
  const aw = ar.x1 - ar.x0, ah = ar.y1 - ar.y0;
  let zoom = Math.min(1.85, Math.min(VW / (aw + 90), VH / (ah + 90)));
  let cx = (ar.x0 + ar.x1) / 2, cy = (ar.y0 + ar.y1) / 2;
  if (v > vFin && sim.ganador >= 0) {
    const k = easeOut((v - vFin - 30) / 90);
    const [wx, wy] = pos(sim.ganador);
    zoom *= 1 + 0.45 * k; cx += (wx - cx) * k * 0.85; cy += (wy - 110 / zoom - cy) * k * 0.85;
  }
  let sx = 0, sy = 0;
  for (const el of P.elims) {
    const d = v - el.v;
    if (d >= 0 && d < 30) { const a = 18 * (1 - d / 30) * (el.f === sim.finF ? 1.6 : 1); sx += (hash(v * 3 + el.b) - 0.5) * 2 * a; sy += (hash(v * 7 + el.b + 99) - 0.5) * 2 * a; }
  }
  for (let i = buscar(P.explosiones, s); i >= 0 && s - P.explosiones[i].f < 10; i--) { const a = 4 * (1 - (s - P.explosiones[i].f) / 10); sx += (hash(v * 11 + i) - 0.5) * a; sy += (hash(v * 13 + i) - 0.5) * a; }
  const aPant = (x: number, y: number) => [VX + (x - cx) * zoom + sx, VY + (y - cy) * zoom + sy];

  // ---- fondo de pantalla
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  let gr = c.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#0A0A18'); gr.addColorStop(1, '#151030');
  c.fillStyle = gr; c.fillRect(0, 0, W, H);
  // Bokeh con paralaje.
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {
    const px = ((hash(i) * W + v * (0.15 + hash(i + 40) * 0.35)) % (W + 200)) - 100, py = hash(i + 80) * H + Math.sin(v / 90 + i) * 12;
    const rr = 20 + hash(i + 120) * 60;
    const gg = c.createRadialGradient(px - (cx - 700) * 0.05, py, 0, px - (cx - 700) * 0.05, py, rr);
    const col = ['#3D8BFF', '#9D5CFF', '#FF3DCA', '#2EF2FF'][i % 4];
    gg.addColorStop(0, rgba(col, 0.09)); gg.addColorStop(1, rgba(col, 0));
    c.fillStyle = gg; c.beginPath(); c.arc(px - (cx - 700) * 0.05, py, rr, 0, Math.PI * 2); c.fill();
  }
  c.globalCompositeOperation = 'source-over';

  // ---- mundo
  c.save();
  c.beginPath(); c.roundRect(VX - VW / 2, VY - VH / 2, VW, VH, 28); c.clip();
  c.setTransform(zoom, 0, 0, zoom, VX - cx * zoom + sx, VY - cy * zoom + sy);
  dibujarSuelo(c, sim, ar, ts, v, P);
  dibujarBases(c, sim, s, ts, fi, pos);
  dibujarTrampas(c, sim, s, ts);
  dibujarItems(c, sim, s, ts);
  // Estelas y sombras.
  for (let e = 0; e < E; e++) {
    if (!bandera(e).vivo) continue;
    const r = radio(e);
    c.globalCompositeOperation = 'lighter';
    for (let k = 10; k >= 1; k--) {
      const f = Math.max(0, fi - k * 2);
      if (!bandera(e, f).vivo) continue;
      c.fillStyle = rgba(sim.ents[e].color, 0.05 * (1 - k / 11));
      c.beginPath(); c.arc(est(e, f, 0), est(e, f, 1), r * (1 - k / 14), 0, Math.PI * 2); c.fill();
    }
    c.globalCompositeOperation = 'source-over';
    const [x, y] = pos(e);
    c.fillStyle = 'rgba(0,0,0,0.38)'; c.beginPath(); c.ellipse(x + r * 0.18, y + r * 0.9, r * 0.95, r * 0.32, 0, 0, Math.PI * 2); c.fill();
  }
  // Humo de misiles.
  for (const m of sim.misiles) {
    const n = m.pts.length / 2;
    const k = s - m.f0;
    if (k < 0 || k > n + 40) continue;
    const hasta = Math.min(n - 1, Math.floor(k));
    for (let j = Math.max(0, hasta - 30); j <= hasta; j += 2) {
      const age = (k - j) / 60;
      if (age > 0.6) continue;
      const a = (1 - age / 0.6);
      c.fillStyle = `rgba(200,190,220,${0.22 * a})`;
      c.beginPath(); c.arc(m.pts[2 * j] + (hash(j + m.id) - 0.5) * 6, m.pts[2 * j + 1] + (hash(j * 3 + m.id) - 0.5) * 6, 4 + age * 22, 0, Math.PI * 2); c.fill();
    }
  }
  // Entidades.
  const orden = Array.from({ length: E }, (_, i) => i).sort((a, b) => pos(a)[1] - pos(b)[1]);
  for (const e of orden) dibujarEntidad(c, sim, P, e, s, ts, fi, v, pos, radio, vmax, bandera, est);
  // Misiles.
  for (const m of sim.misiles) {
    const n = m.pts.length / 2, k = s - m.f0;
    if (k < 0 || k >= n - 1) continue;
    const j = Math.floor(k), w = k - j;
    const x = m.pts[2 * j] + (m.pts[2 * j + 2] - m.pts[2 * j]) * w, y = m.pts[2 * j + 1] + (m.pts[2 * j + 3] - m.pts[2 * j + 1]) * w;
    const j0 = Math.max(0, j - 2);
    const ang = Math.atan2(y - m.pts[2 * j0 + 1], x - m.pts[2 * j0]);
    c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba('#FF3DCA', 0.35); c.lineWidth = 5; c.beginPath();
    for (let q = Math.max(0, j - 10); q <= j; q++) { if (q === Math.max(0, j - 10)) c.moveTo(m.pts[2 * q], m.pts[2 * q + 1]); else c.lineTo(m.pts[2 * q], m.pts[2 * q + 1]); }
    c.stroke(); c.globalCompositeOperation = 'source-over';
    dibujarMisil(c, x, y, ang, 11, ts + m.id);
  }
  // Rayos.
  for (let e = 0; e < E; e++) {
    const L = P.lasers[e];
    for (let i = buscar(L, s); i >= 0 && s - L[i].f < PARAM.laser.rayo; i--) {
      const age = (s - L[i].f) / PARAM.laser.rayo;
      const fa = Math.min(sim.frames - 1, L[i].f);
      const ra = radio(e, fa);
      const [ox, oy] = [est(e, fa, 0), est(e, fa, 1)];
      const b = L[i].b;
      const [bx0, by0] = [est(b, fa, 0), est(b, fa, 1)];
      const ang = Math.atan2(by0 - oy, bx0 - ox);
      const rb = radio(b, fa) * 0.85, bx = bx0 - Math.cos(ang) * rb, by = by0 - Math.sin(ang) * rb;
      const [tx, ty] = puntaTorreta(ox, oy, ra, ang);
      const anch = (1 - age) * (1 - age);
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (const [wd, col, al] of [[34, PODERES.laser.color, 0.18], [16, PODERES.laser.color, 0.5], [6, '#FFFFFF', 0.95]] as const) {
        c.strokeStyle = rgba(col, al); c.lineWidth = wd * anch + 1;
        c.beginPath(); c.moveTo(tx, ty);
        // Zigzag eléctrico leve.
        const seg = 7, dx = bx - tx, dy = by - ty, nx = -dy, ny = dx, m = Math.hypot(dx, dy) || 1;
        for (let k = 1; k < seg; k++) { const jit = (hash(L[i].f * 31 + k + v) - 0.5) * 16 * anch; c.lineTo(tx + (dx * k) / seg + (nx / m) * jit, ty + (dy * k) / seg + (ny / m) * jit); }
        c.lineTo(bx, by); c.stroke();
      }
      const gg = c.createRadialGradient(bx, by, 0, bx, by, 38 * anch + 8);
      gg.addColorStop(0, 'rgba(255,255,255,0.9)'); gg.addColorStop(0.3, rgba(PODERES.laser.color, 0.6)); gg.addColorStop(1, rgba(PODERES.laser.color, 0));
      c.fillStyle = gg; c.beginPath(); c.arc(bx, by, 38 * anch + 8, 0, Math.PI * 2); c.fill();
      c.globalCompositeOperation = 'source-over';
    }
  }
  // Explosiones.
  c.globalCompositeOperation = 'lighter';
  for (let i = buscar(P.explosiones, s); i >= 0 && s - P.explosiones[i].f < 30; i--) {
    const ex = P.explosiones[i], a = (s - ex.f) / 30;
    const rr = 14 + 62 * easeOut(a * 1.6);
    const gg = c.createRadialGradient(ex.x, ex.y, 0, ex.x, ex.y, rr);
    gg.addColorStop(0, `rgba(255,255,230,${0.95 * (1 - a)})`); gg.addColorStop(0.35, `rgba(255,190,60,${0.8 * (1 - a)})`); gg.addColorStop(0.7, `rgba(255,60,120,${0.4 * (1 - a)})`); gg.addColorStop(1, 'rgba(255,60,120,0)');
    c.fillStyle = gg; c.beginPath(); c.arc(ex.x, ex.y, rr, 0, Math.PI * 2); c.fill();
    c.strokeStyle = `rgba(255,220,180,${0.6 * (1 - a)})`; c.lineWidth = 4 * (1 - a); c.beginPath(); c.arc(ex.x, ex.y, 20 + 90 * easeOut(a), 0, Math.PI * 2); c.stroke();
  }
  // Chispas.
  for (let i = buscar(P.chispas, s); i >= 0 && s - P.chispas[i].f < 90; i--) {
    const ch = P.chispas[i];
    const age = (s - ch.f) / 60;
    if (age > ch.vida) continue;
    const a = 1 - age / ch.vida;
    for (let k = 0; k < ch.n; k++) {
      const h1 = hash(ch.semilla * 97 + k), h2 = hash(ch.semilla * 131 + k * 7);
      const ang = h1 * Math.PI * 2, vel = ch.vel * (0.35 + 0.65 * h2);
      const d = (vel * (1 - Math.exp(-4 * age))) / 4;
      let x = ch.x + Math.cos(ang) * d, y = ch.y + Math.sin(ang) * d;
      if (ch.arriba) y -= 120 * age;
      const t2 = ch.tam * (0.5 + h2) * a;
      c.strokeStyle = rgba(ch.color, a); c.lineWidth = t2; c.lineCap = 'round';
      const st = Math.min(14, (vel * Math.exp(-4 * age)) / 30);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - Math.cos(ang) * st, y - Math.sin(ang) * st + (ch.arriba ? 4 : 0)); c.stroke();
      x = 0; y = 0;
    }
  }
  c.globalCompositeOperation = 'source-over';
  // Eliminaciones: cuñas de la piel que vuelan, onda, fantasma, sello K.O.
  for (const el of P.elims) {
    const age = (s - el.f) / 60;
    if (age < 0 || age > 1.6) continue;
    const ent = sim.ents[el.b];
    const r = radioEn(ent.radio, bandera(el.b, Math.max(0, el.f - 1)).nivel, sim.crecimiento);
    c.globalCompositeOperation = 'lighter';
    const fl = Math.max(0, 1 - age / 0.25);
    if (fl > 0) { const gg = c.createRadialGradient(el.x, el.y, 0, el.x, el.y, r * 4); gg.addColorStop(0, `rgba(255,255,255,${fl})`); gg.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gg; c.beginPath(); c.arc(el.x, el.y, r * 4, 0, Math.PI * 2); c.fill(); }
    for (const [dl, col] of [[0, '#FFFFFF'], [0.12, ent.color]] as const) {
      const a2 = clamp((age - dl) / 0.7);
      if (a2 <= 0 || a2 >= 1) continue;
      c.strokeStyle = rgba(col, 1 - a2); c.lineWidth = 10 * (1 - a2); c.beginPath(); c.arc(el.x, el.y, r + 260 * easeOut(a2), 0, Math.PI * 2); c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
    const nC = 7;
    for (let k = 0; k < nC; k++) {
      const a0 = (k * 2 * Math.PI) / nC + hash(el.b + k) * 0.3, a1 = a0 + (2 * Math.PI) / nC;
      const am = (a0 + a1) / 2, d = 210 * (1 - Math.exp(-3 * age)) * (0.7 + 0.5 * hash(k + el.b * 9));
      const al = 1 - clamp((age - 0.7) / 0.6);
      if (al <= 0) continue;
      c.save(); c.globalAlpha = al;
      c.translate(el.x + Math.cos(am) * d, el.y + Math.sin(am) * d); c.rotate(age * (hash(k * 5 + el.b) - 0.5) * 12);
      c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, a0, a1); c.closePath(); c.clip();
      dibujarPiel(c, ent.piel, -r, -r, 2 * r);
      c.restore();
    }
    // Fantasma con ojos en X que sube.
    const ga = clamp((age - 0.2) / 1.2);
    if (ga > 0 && ga < 1) {
      c.save(); c.globalAlpha = 0.55 * (1 - ga);
      dibujarPersonaje(c, ent.piel, el.x + Math.sin(ga * 9) * 10, el.y - 30 - 140 * ga, r * 0.75, { expresion: 'ko', mirar: 0, mirarK: 0, sx: 1, sy: 1, giroSquash: 0, flash: 0.4, sudor: false, parpadeo: 0, color: ent.color, contorno: 0 });
      c.restore();
    }
  }
  // Números de daño.
  for (let i = buscar(P.numeros, s); i >= 0 && s - P.numeros[i].f < 40; i--) {
    const n = P.numeros[i], a = (s - n.f) / 40;
    const tam = (n.x2 ? 28 : 22) * (1 + 0.4 * Math.max(0, 1 - a * 5));
    c.globalAlpha = 1 - a * a;
    textoBorde(c, `-${Math.round(n.d * 10) / 10 >= 10 ? Math.round(n.d) : Math.round(n.d * 10) / 10}`.replace('.', ','), n.x + 46, n.y - 10 - 50 * easeOut(a), tam, n.x2 ? '#FFE23D' : '#FFFFFF', { borde: 0.22 });
    c.globalAlpha = 1;
  }
  // Barras de vida y nombres encima de todo.
  for (const e of orden) {
    if (!bandera(e).vivo) continue;
    const [x, y] = pos(e); const r = radio(e);
    const hp = est(e, fi, 2), mx = vmax(e), lag = Math.max(hp, est(e, Math.max(0, fi - 24), 2));
    const bw = Math.max(76, 2 * r + 16), by = y - r - 26;
    c.fillStyle = 'rgba(11,11,18,0.85)'; c.beginPath(); c.roundRect(x - bw / 2 - 3, by - 3, bw + 6, 16, 8); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.roundRect(x - bw / 2, by, bw * clamp(lag / mx), 10, 5); c.fill();
    const fr = clamp(hp / mx);
    c.fillStyle = fr < 0.25 ? (Math.floor(v / 8) % 2 ? '#FF2D2D' : '#FF8A8A') : mezcla('#FF4D5B', sim.ents[e].color, clamp((fr - 0.2) / 0.4));
    c.beginPath(); c.roundRect(x - bw / 2, by, Math.max(4, bw * fr), 10, 5); c.fill();
    textoBorde(c, sim.ents[e].nombre, x, y + r + 24, 25, '#FFFFFF', { borde: 0.24 });
    // Insignia de nivel.
    const nv = bandera(e).nivel;
    const lx = x + bw / 2 + 10, ly = by + 5;
    c.fillStyle = '#0B0B12'; c.beginPath(); c.arc(lx, ly, 15, 0, Math.PI * 2); c.fill();
    c.fillStyle = nv >= 5 ? '#FFE23D' : nv >= 3 ? '#C8FF3D' : '#2EF2FF'; c.beginPath(); c.arc(lx, ly, 12.5, 0, Math.PI * 2); c.fill();
    textoBorde(c, String(nv), lx, ly + 1, 18, '#0B0B12', { borde: 0 });
  }
  // Sellos K.O.
  for (const el of P.elims) {
    const age = (s - el.f) / 60, fin = el.f === sim.finF;
    if (age < 0 || age > (fin ? 0.5 : 1.1)) continue;
    const k = easeOutBack(age / 0.18), al = 1 - clamp((age - (fin ? 0.3 : 0.8)) / (fin ? 0.2 : 0.3));
    c.save(); c.globalAlpha = al; c.translate(el.x, el.y - 20); c.rotate(-0.15); c.scale(2.2 - 1.2 * k, 2.2 - 1.2 * k);
    textoBorde(c, 'K.O.', 0, 0, 88, '#FF4D5B', { borde: 0.2, colorBorde: '#FFFFFF' });
    c.restore();
  }
  c.restore();
  c.setTransform(1, 0, 0, 1, 0, 0);
  // Marco de la arena.
  c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 3; c.beginPath(); c.roundRect(VX - VW / 2, VY - VH / 2, VW, VH, 28); c.stroke();
  // Viñeta.
  gr = c.createRadialGradient(VX, VY, VH * 0.4, VX, VY, VW * 0.75);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.45)');
  c.fillStyle = gr; c.beginPath(); c.roundRect(VX - VW / 2, VY - VH / 2, VW, VH, 28); c.fill();
  // Pulso rojo en eliminaciones.
  for (const el of P.elims) { const d = v - el.v; if (d >= 0 && d < 24) { c.fillStyle = `rgba(255,40,60,${0.16 * (1 - d / 24)})`; c.fillRect(0, 0, W, H); } }

  if (!g.sinHud) {
    dibujarRotulos(c, sim, v, s, aPant, zoom, pos, radio);
    dibujarCabecera(c, sim, g, v, fi, s, P);
    dibujarPanel(c, sim, P, v, fi, s, bandera, vmax);
    dibujarRelato(c, sim, v);
    dibujarIntro(c, sim, g, v);
    dibujarFinal(c, sim, P, v, vFin, fi);
  }
};

// ---------------- Piezas del mundo ----------------
const dibujarSuelo = (c: Ctx, sim: SimBatalla, ar: ReturnType<typeof arenaEn>, ts: number, v: number, P: Pre) => {
  const { W: AW, H: AH } = sim;
  // Placa.
  let g = c.createRadialGradient(AW / 2, AH / 2, 50, AW / 2, AH / 2, AW * 0.7);
  g.addColorStop(0, '#1F2147'); g.addColorStop(1, '#0E0F24');
  c.fillStyle = g; c.beginPath(); c.roundRect(-20, -20, AW + 40, AH + 40, 30); c.fill();
  // Baldosas.
  c.strokeStyle = 'rgba(140,160,255,0.07)'; c.lineWidth = 2;
  c.beginPath(); for (let x = 0; x <= AW; x += 50) { c.moveTo(x, 0); c.lineTo(x, AH); } for (let y = 0; y <= AH; y += 50) { c.moveTo(0, y); c.lineTo(AW, y); } c.stroke();
  c.strokeStyle = 'rgba(140,160,255,0.13)'; c.lineWidth = 3;
  c.beginPath(); for (let x = 0; x <= AW; x += 250) { c.moveTo(x, 0); c.lineTo(x, AH); } for (let y = 0; y <= AH; y += 225) { c.moveTo(0, y); c.lineTo(AW, y); } c.stroke();
  // Círculo central decorativo.
  c.strokeStyle = 'rgba(46,242,255,0.10)'; c.lineWidth = 6; c.beginPath(); c.arc(AW / 2, AH / 2, 150, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.arc(AW / 2, AH / 2, 40, 0, Math.PI * 2); c.stroke();
  // Obstáculos con bisel.
  for (const o of sim.obstaculos) {
    c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath(); c.roundRect(o.x + 8, o.y + 12, o.w, o.h, 10); c.fill();
    g = c.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    g.addColorStop(0, '#5B6488'); g.addColorStop(1, '#2C3150');
    c.fillStyle = g; c.beginPath(); c.roundRect(o.x, o.y, o.w, o.h, 10); c.fill();
    c.strokeStyle = '#0B0B12'; c.lineWidth = 4; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.roundRect(o.x + 6, o.y + 6, o.w - 12, o.h * 0.3, 6); c.fill();
    c.fillStyle = '#8F98BF'; for (const [px, py] of [[0.2, 0.75], [0.8, 0.75]]) { c.beginPath(); c.arc(o.x + o.w * px, o.y + o.h * py, 4, 0, Math.PI * 2); c.fill(); }
  }
  // Tormenta fuera del rectángulo vivo.
  if (ar.u > 0) {
    c.save();
    c.beginPath(); c.rect(-400, -400, AW + 800, AH + 800); c.rect(ar.x1, ar.y0, -(ar.x1 - ar.x0), ar.y1 - ar.y0); c.clip('evenodd');
    c.fillStyle = 'rgba(70,8,30,0.72)'; c.fillRect(-400, -400, AW + 800, AH + 800);
    c.strokeStyle = 'rgba(255,60,90,0.16)'; c.lineWidth = 18;
    const off = (ts * 80) % 60;
    c.beginPath(); for (let k = -AH - 400; k < AW + 400; k += 60) { c.moveTo(k + off, -400); c.lineTo(k + off + AH + 800, AH + 400); } c.stroke();
    c.restore();
  }
  // Muro vivo (neón).
  const cerr = ar.u > 0 && ar.u < 1;
  const col = ar.u > 0 ? '#FF4D5B' : '#2EF2FF';
  const pulso = cerr ? 0.6 + 0.4 * Math.sin(v / 5) : 0.8;
  c.globalCompositeOperation = 'lighter';
  for (const [wd, al] of [[26, 0.12], [12, 0.3], [4, 0.95]] as const) { c.strokeStyle = rgba(col, al * pulso); c.lineWidth = wd; c.beginPath(); c.roundRect(ar.x0, ar.y0, ar.x1 - ar.x0, ar.y1 - ar.y0, 14); c.stroke(); }
  c.globalCompositeOperation = 'source-over';
  if (cerr) {
    // Chevrones hacia adentro.
    c.fillStyle = rgba('#FF4D5B', 0.85);
    const cvs = (x: number, y: number, a: number) => { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(-10, -12); c.lineTo(4, 0); c.lineTo(-10, 12); c.lineTo(-4, 0); c.closePath(); c.fill(); c.restore(); };
    const mx = (ar.x0 + ar.x1) / 2, my = (ar.y0 + ar.y1) / 2;
    for (const dk of [-1, 0, 1]) { cvs(ar.x0 + 22, my + dk * 120, 0); cvs(ar.x1 - 22, my + dk * 120, Math.PI); cvs(mx + dk * 200, ar.y0 + 22, Math.PI / 2); cvs(mx + dk * 200, ar.y1 - 22, -Math.PI / 2); }
  }
  void P;
};

const dibujarBases = (c: Ctx, sim: SimBatalla, s: number, ts: number, fi: number, pos: (e: number) => number[]) => {
  sim.eventos; // (las caídas se leen de los eventos)
  sim.ents.forEach((ent, e) => {
    if (!ent.base) return;
    const [bx, by] = ent.base;
    const caida = sim.eventos.find((x) => x[1] === EV.base && x[2] === e);
    const fc = caida ? caida[0] : Infinity;
    const rota = s >= fc;
    c.save(); c.translate(bx, by);
    // Plataforma hexagonal.
    c.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * Math.PI) / 3; c.lineTo(Math.cos(a) * 62, Math.sin(a) * 52); } c.closePath();
    c.fillStyle = rota ? 'rgba(40,40,60,0.6)' : rgba(ent.color, 0.13); c.fill();
    c.lineWidth = 4; c.strokeStyle = rota ? 'rgba(120,120,140,0.5)' : rgba(ent.color, 0.7); c.setLineDash(rota ? [8, 10] : []); c.stroke(); c.setLineDash([]);
    if (!rota) {
      // Mástil y bandera que flamea.
      c.strokeStyle = '#C9CEDB'; c.lineWidth = 4; c.beginPath(); c.moveTo(-6, 18); c.lineTo(-6, -58); c.stroke();
      c.save(); c.beginPath();
      const fw = 48, fh = 32;
      for (let i = 0; i <= 8; i++) c.lineTo(-6 + (i * fw) / 8, -58 + Math.sin(ts * 6 + i * 0.7) * 3 * (i / 8));
      for (let i = 8; i >= 0; i--) c.lineTo(-6 + (i * fw) / 8, -58 + fh + Math.sin(ts * 6 + i * 0.7) * 3 * (i / 8));
      c.closePath(); c.clip(); dibujarPiel(c, ent.piel, -6, -58, fw); c.restore();
      // Aura de curación cuando el dueño está dentro.
      const vivo = desempacar(sim.est[e][fi * ESTADO_N + 3]).vivo;
      const [x, y] = pos(e);
      if (vivo && Math.hypot(x - bx, y - by) < PARAM.base.radio) {
        c.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 6; k++) { const ph = (ts * 0.8 + k / 6) % 1; c.fillStyle = rgba('#3DFF8F', 0.7 * (1 - ph)); textoBorde(c, '+', (hash(k + e * 7) - 0.5) * 80, 20 - ph * 70, 22, rgba('#3DFF8F', 0.8 * (1 - ph)), { borde: 0 }); }
        c.globalCompositeOperation = 'source-over';
      }
    } else {
      // Escombros.
      c.fillStyle = '#3A3F58';
      for (let k = 0; k < 7; k++) { c.beginPath(); c.arc((hash(k + e * 13) - 0.5) * 70, (hash(k * 3 + e) - 0.5) * 50, 5 + hash(k + 5) * 7, 0, Math.PI * 2); c.fill(); }
    }
    c.restore();
  });
};

const dibujarTrampas = (c: Ctx, sim: SimBatalla, s: number, ts: number) => {
  for (const [id, f0, f1, tipoI, x, y, o] of sim.trampas) {
    if (s < f0 || s > f1 + 30) continue;
    const tipo = TRAMPAS[tipoI];
    const age = (s - f0) / 60, fin = clamp((s - f1) / 30);
    if (tipo === 'pinchos') {
      const R0 = PARAM.pinchos.radio;
      // Aviso → suben los pinchos.
      const sube = easeOutBack(clamp((age - 0.5) / 0.35)) * (1 - fin);
      c.strokeStyle = rgba('#FF4D5B', (age < 0.6 ? 0.5 + 0.5 * Math.sin(age * 40) : 0.45) * (1 - fin)); c.lineWidth = 4; c.setLineDash([10, 8]);
      c.beginPath(); c.arc(x, y, R0 + 12, ts, ts + Math.PI * 2); c.stroke(); c.setLineDash([]);
      c.fillStyle = rgba('#3A0E18', 0.8 * (1 - fin)); c.beginPath(); c.arc(x, y, R0, 0, Math.PI * 2); c.fill();
      if (sube > 0.01) {
        const n = 11;
        for (let k = 0; k < n; k++) {
          const a = (k * 2 * Math.PI) / n + id;
          for (const [rr, hh] of [[R0 * 0.65, 1], [R0 * 0.22, 1.25]] as const) {
            if (rr < R0 * 0.3 && k % 3) continue;
            const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
            const h = 26 * hh * sube;
            const gg = c.createLinearGradient(px, py - h, px, py + 6);
            gg.addColorStop(0, '#FFFFFF'); gg.addColorStop(0.5, '#B9C0D6'); gg.addColorStop(1, '#4A5070');
            c.fillStyle = gg; c.strokeStyle = '#0B0B12'; c.lineWidth = 2;
            c.beginPath(); c.moveTo(px - 8, py + 6); c.lineTo(px, py - h); c.lineTo(px + 8, py + 6); c.closePath(); c.fill(); c.stroke();
          }
        }
      }
      if (age < 0.6) textoBorde(c, '¡CUIDADO!', x, y - R0 - 28, 26, '#FF4D5B', { borde: 0.24 });
    } else {
      const L2 = PARAM.puerta.largo / 2, div = tipo === 'puerta-div2';
      const col = div ? '#FF4D5B' : '#FFE23D';
      const ap = easeOutBack(clamp(age / 0.4)) * (1 - fin);
      if (ap <= 0.01) continue;
      c.save(); c.translate(x, y); if (o === 1) c.rotate(Math.PI / 2); c.scale(ap, ap);
      // Barra de energía con rayas que corren.
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = rgba(col, 0.25); c.fillRect(-L2, -14, 2 * L2, 28);
      c.strokeStyle = rgba(col, 0.7); c.lineWidth = 6;
      const off = (ts * 120) % 30;
      c.save(); c.beginPath(); c.rect(-L2, -14, 2 * L2, 28); c.clip();
      c.beginPath(); for (let k = -L2 - 30; k < L2 + 30; k += 30) { c.moveTo(k + off, -14); c.lineTo(k + off + 14, 14); } c.stroke(); c.restore();
      c.globalCompositeOperation = 'source-over';
      for (const sx of [-1, 1]) { c.fillStyle = '#2C3150'; c.strokeStyle = col; c.lineWidth = 4; c.beginPath(); c.arc(sx * L2, 0, 15, 0, Math.PI * 2); c.fill(); c.stroke(); }
      c.restore();
      // Rótulo grande del portal (siempre horizontal).
      c.save(); c.translate(x, y - (o === 1 ? L2 + 34 : 44)); c.scale(ap, ap);
      c.fillStyle = 'rgba(11,11,18,0.85)'; c.beginPath(); c.roundRect(-46, -28, 92, 56, 14); c.fill();
      c.strokeStyle = col; c.lineWidth = 4; c.stroke();
      textoBorde(c, div ? '÷2' : '×2', 0, 2, 44, col, { borde: 0 });
      c.restore();
    }
  }
};

const dibujarItems = (c: Ctx, sim: SimBatalla, s: number, ts: number) => {
  for (const [id, f0, f1, tipoI, x, y] of sim.items) {
    if (s < f0 || s > f1) continue;
    const tipo = RECOGIBLES[tipoI] as ClavePoder;
    const col = PODERES[tipo].color;
    const age = (s - f0) / 60;
    const cae = clamp(age / 0.45);
    const dy = -(1 - cae) * (1 - cae) * 420 + (cae >= 1 ? Math.sin(ts * 4 + id) * 5 : 0);
    const reb = cae >= 1 ? 1 + 0.18 * Math.exp(-(age - 0.45) * 10) * Math.sin((age - 0.45) * 30) : 1;
    // Columna de luz al caer.
    if (age < 0.7) { c.globalCompositeOperation = 'lighter'; const gg = c.createLinearGradient(x, y - 420, x, y); gg.addColorStop(0, rgba(col, 0)); gg.addColorStop(1, rgba(col, 0.35 * (1 - age / 0.7))); c.fillStyle = gg; c.fillRect(x - 24, y - 420, 48, 420); c.globalCompositeOperation = 'source-over'; }
    // Sombra.
    c.fillStyle = `rgba(0,0,0,${0.35 * cae})`; c.beginPath(); c.ellipse(x, y + 26, 26 * (0.5 + 0.5 * cae), 8, 0, 0, Math.PI * 2); c.fill();
    // Halo pulsante.
    c.globalCompositeOperation = 'lighter';
    const p = 0.7 + 0.3 * Math.sin(ts * 6 + id);
    const gg = c.createRadialGradient(x, y + dy, 0, x, y + dy, 56 * p);
    gg.addColorStop(0, rgba(col, 0.55)); gg.addColorStop(1, rgba(col, 0));
    c.fillStyle = gg; c.beginPath(); c.arc(x, y + dy, 56 * p, 0, Math.PI * 2); c.fill();
    c.globalCompositeOperation = 'source-over';
    c.save(); c.translate(x, y + dy); c.rotate(Math.sin(ts * 2 + id) * 0.12); c.scale(reb, 2 - reb);
    const g2 = c.createLinearGradient(0, -24, 0, 24);
    g2.addColorStop(0, mezcla(col, '#FFFFFF', 0.35)); g2.addColorStop(1, mezcla(col, '#000000', 0.35));
    c.fillStyle = g2; c.strokeStyle = '#0B0B12'; c.lineWidth = 4;
    c.beginPath(); c.roundRect(-24, -24, 48, 48, 12); c.fill(); c.stroke();
    dibujarIcono(c, tipo, 0, 1, 32, '#0B0B12');
    c.restore();
  }
};

// ---------------- Entidad ----------------
const dibujarEntidad = (
  c: Ctx, sim: SimBatalla, P: Pre, e: number, s: number, ts: number, fi: number, v: number,
  pos: (e: number) => number[], radio: (e: number, f?: number) => number, vmax: (e: number, f?: number) => number,
  bandera: (e: number, f?: number) => ReturnType<typeof desempacar>, est: (e: number, f: number, k: number) => number,
) => {
  const ent = sim.ents[e];
  const b = bandera(e);
  const muere = P.muere[e];
  if (!b.vivo) return;
  const [x, y] = pos(e);
  let r = radio(e);
  // Subida de nivel: pop + columna de luz + anillo.
  const nv = P.niveles[e][buscar(P.niveles[e], s)];
  const ageNv = nv ? (s - nv.f) / 60 : 99;
  if (ageNv < 0.6) r *= 1 + 0.28 * Math.exp(-ageNv * 6) * Math.cos(ageNv * 18);
  if (ageNv < 1) {
    c.globalCompositeOperation = 'lighter';
    const a = 1 - ageNv;
    const gg = c.createLinearGradient(x, y - 300, x, y);
    gg.addColorStop(0, 'rgba(200,255,61,0)'); gg.addColorStop(1, `rgba(200,255,61,${0.45 * a})`);
    c.fillStyle = gg; c.fillRect(x - r * 0.9, y - 300, r * 1.8, 300);
    c.strokeStyle = `rgba(200,255,61,${a})`; c.lineWidth = 6 * a; c.beginPath(); c.arc(x, y, r + 140 * easeOut(ageNv), 0, Math.PI * 2); c.stroke();
    c.globalCompositeOperation = 'source-over';
    if (ageNv < 0.9) { const k = easeOutBack(ageNv / 0.25); c.globalAlpha = 1 - clamp((ageNv - 0.7) / 0.2); textoBorde(c, `NIVEL ${nv.n}`, x, y - r - 70 - 30 * ageNv, 34 * k, '#C8FF3D', { borde: 0.22 }); c.globalAlpha = 1; }
  }
  // Aura por nivel (anillos que giran; más pinchos de luz con el nivel).
  if (b.nivel >= 2) {
    c.save(); c.translate(x, y); c.globalCompositeOperation = 'lighter';
    const col = b.nivel >= 5 ? '#FFE23D' : b.nivel >= 3 ? '#C8FF3D' : ent.color;
    c.rotate(ts * 1.4); c.strokeStyle = rgba(col, 0.55); c.lineWidth = 3; c.setLineDash([14, 10]);
    c.beginPath(); c.arc(0, 0, r + 12, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    if (b.nivel >= 4) {
      const n = 4 + b.nivel;
      c.rotate(-ts * 2.6);
      for (let k = 0; k < n; k++) { const a = (k * 2 * Math.PI) / n; const L = 10 + 6 * Math.sin(ts * 5 + k); c.strokeStyle = rgba(col, 0.6); c.lineWidth = 4; c.beginPath(); c.moveTo(Math.cos(a) * (r + 18), Math.sin(a) * (r + 18)); c.lineTo(Math.cos(a) * (r + 18 + L), Math.sin(a) * (r + 18 + L)); c.stroke(); }
    }
    c.restore();
  }
  // FURIA DOBLE: llamas doradas.
  if (b.x2) {
    c.save(); c.translate(x, y); c.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 14; k++) {
      const a = (k * 2 * Math.PI) / 14 + ts * 0.8, L = r * (0.5 + 0.35 * Math.sin(ts * 11 + k * 2.3));
      const gg = c.createRadialGradient(Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(a) * r, Math.sin(a) * r, L);
      gg.addColorStop(0, 'rgba(255,240,120,0.55)'); gg.addColorStop(1, 'rgba(255,140,0,0)');
      c.fillStyle = gg; c.beginPath(); c.arc(Math.cos(a) * r, Math.sin(a) * r, L, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }
  // Objetivo / mirada.
  const L = P.lasers[e]; const li = buscar(L, s + 18);
  const tgt = li >= 0 && L[li].f >= s - 30 ? L[li].b : b.objetivo;
  const [tx, ty] = tgt >= 0 && bandera(tgt).vivo ? pos(tgt) : [x + est(e, fi, 0) - est(e, Math.max(0, fi - 6), 0), y + est(e, fi, 1) - est(e, Math.max(0, fi - 6), 1)];
  const angT = Math.atan2(ty - y, tx - x);
  // Expresión.
  const G = P.golpes[e]; const gi = buscar(G, s);
  const ultG = gi >= 0 ? G[gi] : null;
  const ageG = ultG ? (s - ultG.f) / 60 : 99;
  const fr = est(e, fi, 2) / vmax(e);
  const proxL = li >= 0 ? L[li].f : -999;
  const carga = proxL > s ? 1 - (proxL - s) / 18 : 0;
  const ageL = li >= 0 && L[li].f <= s ? (s - L[li].f) / 60 : 99;
  const lz = P.lanzan[e]; const lzi = buscar(lz, s + 14);
  const cargaM = lzi >= 0 && lz[lzi] > s ? 1 - (lz[lzi] - s) / 14 : 0;
  const ageM = lzi >= 0 && lz[lzi] <= s ? (s - lz[lzi]) / 60 : 99;
  const rc = P.recoge[e][buscar(P.recoge[e], s)];
  const ageR = rc ? (s - rc.f) / 60 : 99;
  const ageMuere = (muere.f - s) / 60; // > 0 antes de morir
  let ex: Expresion = 'normal';
  if (fr < 0.25) ex = 'miedo';
  if (carga > 0 || ageL < 0.15 || cargaM > 0 || ageM < 0.2 || (b.sierra > 0 && tgt >= 0 && Math.hypot(tx - x, ty - y) < r + 120)) ex = 'furia';
  if (ageNv < 1.0 || ageR < 0.5) ex = 'feliz';
  if (ultG && ageG < (ultG.fu === FUENTE.sierra || ultG.fu === FUENTE.subita || ultG.fu === FUENTE.muro ? 0.08 : 0.22)) ex = 'dolor';
  if (ageMuere >= 0 && ageMuere < 0.15) ex = 'dolor';
  if (sim.finF >= 0 && s > sim.finF + 20 && e === sim.ganador) ex = 'gana';
  // Squash: golpe en la dirección del impacto; anticipación del ataque (se encoge hacia atrás).
  let sxq = 1, syq = 1, gq = 0;
  if (ultG && ageG < 0.35) {
    const k = 0.22 * Math.exp(-ageG * 10) * Math.cos(ageG * 34);
    const ax = ultG.a >= 0 ? est(ultG.a, Math.min(sim.frames - 1, ultG.f), 0) : ultG.x - 1, ay = ultG.a >= 0 ? est(ultG.a, Math.min(sim.frames - 1, ultG.f), 1) : ultG.y;
    gq = Math.atan2(y - ay, x - ax); sxq = 1 - k; syq = 1 + k * 0.8;
  } else if (carga > 0 || cargaM > 0) {
    const k = 0.1 * Math.max(carga, cargaM); gq = angT; sxq = 1 - k; syq = 1 + k * 0.6;
  } else {
    const vx = est(e, fi, 0) - est(e, Math.max(0, fi - 3), 0), vy = est(e, fi, 1) - est(e, Math.max(0, fi - 3), 1);
    const sp = Math.min(0.08, Math.hypot(vx, vy) / 120);
    gq = Math.atan2(vy, vx); sxq = 1 + sp; syq = 1 - sp;
  }
  // Temblor al borde de la muerte.
  let jx = 0, jy = 0;
  if (ageMuere >= 0 && ageMuere < 0.15) { jx = (hash(v * 5 + e) - 0.5) * 8; jy = (hash(v * 9 + e) - 0.5) * 8; }
  const flash = ultG ? Math.max(0, 1 - ageG / 0.09) * (ultG.fu === FUENTE.sierra ? 0.3 : 0.6) : 0;
  const parp = (() => { const per = 190 + Math.floor(hash(e) * 80), k = (v + e * 37) % per; return k < 8 ? Math.sin((k / 8) * Math.PI) : 0; })();
  // Sierras (detrás y delante: se dibujan después del cuerpo para que se vean).
  // Lanzador (atrás).
  if (b.misiles > 0) dibujarLanzador(c, x + jx, y + jy, r, angT, b.misiles, ageM < 0.25 ? 1 - ageM / 0.25 : cargaM);
  dibujarPersonaje(c, ent.piel, x + jx, y + jy, r, {
    expresion: ex, mirar: angT, mirarK: 1, sx: sxq, sy: syq, giroSquash: gq, flash, sudor: fr < 0.3, parpadeo: ex === 'normal' || ex === 'miedo' ? parp : 0,
    color: ent.color, contorno: fr < 0.25 ? 0.5 + 0.5 * Math.sin(v / 4) : 0,
  });
  if (b.laser > 0) dibujarTorreta(c, x + jx, y + jy, r, angT, carga, ageL < 0.2 ? 1 - ageL / 0.2 : 0, PODERES.laser.color);
  if (b.sierra > 0) {
    const nh = PARAM.sierra.hojas[b.sierra], ro = r + 20;
    for (let h = 0; h < nh; h++) {
      const a = ts * PARAM.sierra.vel + (h * 2 * Math.PI) / nh;
      // Estela de giro.
      c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba(PODERES.sierra.color, 0.35); c.lineWidth = 12; c.lineCap = 'round';
      c.beginPath(); c.arc(x, y, ro, a - 0.7, a); c.stroke(); c.globalCompositeOperation = 'source-over';
      dibujarHoja(c, x + Math.cos(a) * ro, y + Math.sin(a) * ro, PARAM.sierra.hoja + 2 * b.sierra, ts * 26, PODERES.sierra.color);
    }
  }
  // BURBUJA TITÁN.
  if (b.escudo) {
    const rs = r + 22;
    const bl = P.bloqueos[e]; const bi = buscar(bl, s); const ageB = bi >= 0 ? (s - bl[bi]) / 60 : 99;
    const ini = P.recoge[e].filter((q) => RECOGIBLES[q.tipo] === 'escudo' && q.f <= s).pop();
    const ap = ini ? easeOutBack(clamp((s - ini.f) / 15)) : 1;
    c.save(); c.translate(x, y); c.scale(ap, ap);
    c.globalCompositeOperation = 'lighter';
    const gg = c.createRadialGradient(0, 0, rs * 0.6, 0, 0, rs);
    gg.addColorStop(0, 'rgba(143,216,255,0)'); gg.addColorStop(0.85, `rgba(143,216,255,${0.25 + (ageB < 0.3 ? 0.5 * (1 - ageB / 0.3) : 0)})`); gg.addColorStop(1, 'rgba(200,240,255,0.7)');
    c.fillStyle = gg; c.beginPath(); c.arc(0, 0, rs, 0, Math.PI * 2); c.fill();
    // Panal hexagonal.
    c.strokeStyle = 'rgba(200,240,255,0.25)'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(0, 0, rs, 0, Math.PI * 2); c.clip();
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const hx = i * 22 + (j % 2) * 11, hy = j * 19; c.beginPath(); for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; c.lineTo(hx + Math.cos(a) * 11, hy + Math.sin(a) * 11); } c.closePath(); c.stroke(); }
    c.restore();
    c.save(); c.translate(x, y); c.globalCompositeOperation = 'lighter';
    c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, rs * ap, ts * 3, ts * 3 + 1); c.stroke();
    if (ageB < 0.4) { c.strokeStyle = `rgba(143,216,255,${1 - ageB / 0.4})`; c.lineWidth = 6; c.beginPath(); c.arc(0, 0, rs + 40 * ageB / 0.4, 0, Math.PI * 2); c.stroke(); }
    c.restore();
  }
  if (e === sim.ganador && s > sim.finF + 30) {
    const k = easeOutBack(clamp((s - sim.finF - 30) / 24));
    dibujarCorona(c, x + jx, y + jy - r - 14 - (1 - k) * 260, r * 0.55);
  }
  if (b.x2) { c.save(); c.translate(x - r - 8, y - r + 4); c.rotate(-0.2); textoBorde(c, '×2', 0, 0, 28, '#FFE23D', { borde: 0.25 }); c.restore(); }
};

// ---------------- HUD ----------------
const dibujarRotulos = (c: Ctx, sim: SimBatalla, v: number, s: number, aPant: (x: number, y: number) => number[], zoom: number, pos: (e: number) => number[], radio: (e: number) => number) => {
  const R = sim.relato!;
  const activos = R.rotulos.filter((r) => v >= r.f0 && v < r.f1);
  activos.forEach((ro, idx) => {
    const age = v - ro.f0, dur = ro.f1 - ro.f0;
    const [x, y] = pos(ro.ent);
    const [px, py0] = aPant(x, y - radio(ro.ent) - 60);
    const col = PODERES[ro.poder as ClavePoder].color;
    const tam = ro.uso ? 46 : 38;
    c.font = `800 ${tam}px ${FUENTE_D}`;
    const tw = c.measureText(ro.texto).width;
    const w = tw + tam * 1.7 + 30, h = tam * 1.55;
    const xx = clamp(px, VX - VW / 2 + w / 2 + 12, VX + VW / 2 - w / 2 - 12);
    const py = clamp(py0 - idx * 0 - 20 * easeOut(age / dur), VY - VH / 2 + h / 2 + 12, VY + VH / 2 - h / 2 - 12);
    const k = easeOutBack(age / 10), al = 1 - clamp((age - (dur - 12)) / 12);
    c.save(); c.globalAlpha = al; c.translate(xx, py); c.scale(k, k); c.rotate(ro.uso ? -0.04 : 0);
    if (ro.uso) {
      c.globalCompositeOperation = 'lighter';
      for (let q = 0; q < 12; q++) { const a = (q * Math.PI) / 6 + age * 0.03; c.strokeStyle = rgba(col, 0.5 * (1 - age / dur)); c.lineWidth = 6; c.beginPath(); c.moveTo(Math.cos(a) * w * 0.45, Math.sin(a) * h * 0.8); c.lineTo(Math.cos(a) * w * 0.62, Math.sin(a) * h * 1.3); c.stroke(); }
      c.globalCompositeOperation = 'source-over';
    }
    c.fillStyle = 'rgba(11,11,18,0.92)'; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, h / 2); c.fill();
    c.strokeStyle = col; c.lineWidth = 5; c.stroke();
    c.fillStyle = col; c.beginPath(); c.arc(-w / 2 + h / 2, 0, h / 2 - 7, 0, Math.PI * 2); c.fill();
    dibujarIcono(c, ro.poder, -w / 2 + h / 2, 1, h * 0.55, '#0B0B12');
    textoBorde(c, ro.texto, -w / 2 + h + 8 + tw / 2, 2, tam, col, { borde: 0 });
    c.restore();
  });
  void zoom;
};

const dibujarCabecera = (c: Ctx, sim: SimBatalla, g: GuionBatalla, v: number, fi: number, s: number, P: Pre) => {
  const vivos = sim.ents.filter((_, e) => desempacar(sim.est[e][fi * ESTADO_N + 3]).vivo).length;
  textoBorde(c, g.titulo, 40, 66, 46, '#FFFFFF', { align: 'left', borde: 0 });
  // QUEDAN n
  const txt = `QUEDAN ${vivos}`;
  c.font = `800 40px ${FUENTE_D}`;
  const w = c.measureText(txt).width + 48;
  const x1 = VX + VW / 2;
  const pulso = P.elims.some((el) => v - el.v >= 0 && v - el.v < 30) ? 1 : 0;
  c.fillStyle = pulso ? '#FF4D5B' : '#FFE23D'; c.beginPath(); c.roundRect(x1 - w, 34, w, 62, 31); c.fill();
  textoBorde(c, txt, x1 - w / 2, 67, 40, '#0B0B12', { borde: 0 });
  // Aviso de cierre / muerte súbita.
  let aviso = '', col = '#FF8A3D';
  if (s >= P.subitaF) { aviso = 'MUERTE SÚBITA'; col = '#FF4D5B'; }
  else if (s >= P.cierreF) aviso = '¡SE CIERRA!';
  if (aviso && s < sim.finF) {
    c.font = `800 32px ${FUENTE_D}`; const aw = c.measureText(aviso).width + 40, ax = x1 - w - 20 - aw;
    c.globalAlpha = 0.75 + 0.25 * Math.sin(v / 6);
    c.strokeStyle = col; c.lineWidth = 4; c.beginPath(); c.roundRect(ax, 38, aw, 54, 27); c.stroke();
    textoBorde(c, aviso, ax + aw / 2, 67, 32, col, { borde: 0 });
    c.globalAlpha = 1;
  }
};

const dibujarPanel = (c: Ctx, sim: SimBatalla, P: Pre, v: number, fi: number, s: number, bandera: (e: number, f?: number) => ReturnType<typeof desempacar>, vmax: (e: number, f?: number) => number) => {
  const y0 = 128 - 0, E = sim.ents.length;
  const rowH = Math.min(68, 540 / E);
  c.fillStyle = 'rgba(20,20,44,0.78)'; c.beginPath(); c.roundRect(PX, y0 - 0, PW, rowH * E + 18, 22); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.1)'; c.lineWidth = 2; c.stroke();
  // Líder (más vida).
  let lider = -1, mv = 0; for (let e = 0; e < E; e++) { const h = sim.est[e][fi * ESTADO_N + 2]; if (h > mv) { mv = h; lider = e; } }
  // Orden de eliminación (puesto).
  const orden = P.elims.filter((el) => el.f <= s).map((el) => el.b);
  for (let e = 0; e < E; e++) {
    const ent = sim.ents[e];
    const b = bandera(e);
    const y = y0 + 9 + e * rowH, cyR = y + rowH / 2;
    const vivo = b.vivo;
    c.save(); c.globalAlpha = vivo ? 1 : 0.38;
    // Destello de fila.
    const G = P.golpes[e]; const gi = buscar(G, s); const ageG = gi >= 0 ? (s - G[gi].f) / 60 : 99;
    const nvI = buscar(P.niveles[e], s); const ageN = nvI >= 0 ? (s - P.niveles[e][nvI].f) / 60 : 99;
    const rcI = buscar(P.recoge[e], s); const ageR = rcI >= 0 ? (s - P.recoge[e][rcI].f) / 60 : 99;
    let fl = '', fa = 0;
    if (ageG < 0.15 && G[gi].fu !== FUENTE.sierra) { fl = '#FF4D5B'; fa = 0.35 * (1 - ageG / 0.15); }
    if (ageR < 0.5) { fl = PODERES[RECOGIBLES[P.recoge[e][rcI].tipo] as ClavePoder].color; fa = 0.3 * (1 - ageR / 0.5); }
    if (ageN < 0.8) { fl = '#C8FF3D'; fa = 0.4 * (1 - ageN / 0.8); }
    if (fl && vivo) { c.fillStyle = rgba(fl, fa); c.beginPath(); c.roundRect(PX + 6, y + 2, PW - 12, rowH - 4, 14); c.fill(); }
    // Cabeza con expresión.
    const fr = sim.est[e][fi * ESTADO_N + 2] / vmax(e);
    const ex: Expresion = !vivo ? 'ko' : ageG < 0.2 && G[gi].fu !== FUENTE.sierra ? 'dolor' : ageN < 1 || ageR < 0.5 ? 'feliz' : fr < 0.25 ? 'miedo' : 'normal';
    dibujarPersonaje(c, ent.piel, PX + 40, cyR, rowH * 0.36, { expresion: ex, mirar: 0, mirarK: 0.5, sx: 1, sy: 1, giroSquash: 0, flash: 0, sudor: vivo && fr < 0.3, parpadeo: 0, color: ent.color, contorno: 0 });
    // Nombre + nivel.
    textoBorde(c, ent.nombre, PX + 80, cyR - 13, 28, vivo ? '#FFFFFF' : '#A9A9C7', { align: 'left', borde: 0 });
    c.font = `800 28px ${FUENTE_D}`; const nw = c.measureText(ent.nombre).width;
    if (e === lider && vivo && s > 60) dibujarCorona(c, PX + 80 + nw + 22, cyR - 16, 12);
    if (!vivo) { c.strokeStyle = '#FF4D5B'; c.lineWidth = 4; c.beginPath(); c.moveTo(PX + 76, cyR - 13); c.lineTo(PX + 84 + nw, cyR - 13); c.stroke(); }
    // Barra de vida.
    const bx = PX + 80, bw = 250, by = cyR + 10;
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.beginPath(); c.roundRect(bx, by, bw, 13, 6.5); c.fill();
    const lag = Math.max(sim.est[e][fi * ESTADO_N + 2], sim.est[e][Math.max(0, fi - 24) * ESTADO_N + 2]) / vmax(e);
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.beginPath(); c.roundRect(bx, by, bw * clamp(lag), 13, 6.5); c.fill();
    c.fillStyle = fr < 0.25 ? '#FF4D5B' : ent.color; if (vivo) { c.beginPath(); c.roundRect(bx, by, Math.max(6, bw * clamp(fr)), 13, 6.5); c.fill(); }
    // Derecha: nivel o puesto.
    if (vivo) {
      c.fillStyle = b.nivel >= 5 ? '#FFE23D' : b.nivel >= 3 ? '#C8FF3D' : '#2EF2FF';
      c.beginPath(); c.roundRect(PX + PW - 92, cyR - 30, 78, 30, 10); c.fill();
      textoBorde(c, `NV ${b.nivel}`, PX + PW - 53, cyR - 14, 22, '#0B0B12', { borde: 0 });
      // Poderes que lleva (íconos con puntos de nivel).
      const ps: [ClavePoder, number][] = [['laser', b.laser], ['sierra', b.sierra], ['misiles', b.misiles]];
      ps.forEach(([p, n], k) => {
        const ix = PX + PW - 84 + k * 30, iy = cyR + 15;
        dibujarIcono(c, p, ix, iy, 26, n > 0 ? PODERES[p].color : 'rgba(255,255,255,0.15)');
      });
      if (b.escudo) dibujarIcono(c, 'escudo', PX + PW - 122, cyR + 15, 26, PODERES.escudo.color);
    } else {
      const puesto = E - orden.indexOf(e);
      textoBorde(c, `#${puesto}`, PX + PW - 50, cyR, 34, '#A9A9C7', { borde: 0 });
    }
    c.restore();
  }
  void v;
};

const dibujarRelato = (c: Ctx, sim: SimBatalla, v: number) => {
  const R = sim.relato!;
  const y0 = 128 + Math.min(68, 540 / sim.ents.length) * sim.ents.length + 40, x0 = PX, w = PW, h = VY + VH / 2 - y0;
  c.fillStyle = 'rgba(20,20,44,0.78)'; c.beginPath(); c.roundRect(x0, y0, w, h, 22); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.1)'; c.lineWidth = 2; c.stroke();
  // Cabecera "EN VIVO".
  c.fillStyle = Math.floor(v / 30) % 2 ? '#FF4D5B' : '#8A2030'; c.beginPath(); c.arc(x0 + 30, y0 + 34, 9, 0, Math.PI * 2); c.fill();
  textoBorde(c, 'EN VIVO · RELATO', x0 + 48, y0 + 35, 24, '#A9A9C7', { align: 'left', borde: 0, fuente: FUENTE_T, peso: 700 });
  const idx = R.narracion.findIndex((l) => v >= l.f0 && v < l.f1);
  const nombres = new Map(sim.ents.map((e) => [e.nombre, e.color]));
  const escribir = (texto: string, x: number, y: number, tam: number, colorBase: string, maxW: number, alpha: number) => {
    c.font = `800 ${tam}px ${FUENTE_D}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    const pal = texto.split(' ');
    const lineas: string[][] = [[]]; let ancho = 0;
    for (const p of pal) { const pw = c.measureText(p + ' ').width; if (ancho + pw > maxW && lineas[lineas.length - 1].length) { lineas.push([]); ancho = 0; } lineas[lineas.length - 1].push(p); ancho += pw; }
    c.globalAlpha = alpha;
    lineas.forEach((ln, i) => {
      let xx = x;
      for (const p of ln) {
        const limpio = p.replace(/[¡!¿?.,:]/g, '');
        c.fillStyle = nombres.get(limpio) ?? colorBase;
        c.fillText(p, xx, y + i * tam * 1.12); xx += c.measureText(p + ' ').width;
      }
    });
    c.globalAlpha = 1;
    return lineas.length;
  };
  let nLin = 0;
  if (idx >= 0) {
    const l = R.narracion[idx];
    const age = v - l.f0, k = easeOut(age / 12);
    const quedan = l.f1 - v;
    const al = Math.min(k, clamp(quedan / 10));
    c.fillStyle = rgba(l.color, al); c.beginPath(); c.roundRect(x0 + 22, y0 + 70, 8, h - 100, 4); c.fill();
    c.save(); c.translate((1 - k) * 40, 0);
    nLin = escribir(l.texto, x0 + 48, y0 + 128, 52, '#FFFFFF', w - 76, al);
    c.restore();
  }
  // Línea anterior, tenue (si fue hace poco).
  const prevI = idx >= 0 ? idx - 1 : R.narracion.findIndex((l, i) => v >= l.f1 && (R.narracion[i + 1]?.f0 ?? 1e9) > v);
  if (prevI >= 0 && v - R.narracion[prevI].f1 < 240 && nLin <= 2) {
    const pl = R.narracion[prevI];
    c.font = `800 26px ${FUENTE_D}`;
    if (c.measureText(pl.texto).width <= w - 76) escribir(pl.texto, x0 + 48, y0 + h - 30, 26, '#6F6F92', w - 76, idx >= 0 ? 0.9 : 0.6);
  }
};

const dibujarIntro = (c: Ctx, sim: SimBatalla, g: GuionBatalla, v: number) => {
  const I = sim.intro;
  if (v > I + 40) return;
  if (v < I) {
    const al = clamp((I - v) / 14) * 0.78;
    c.fillStyle = `rgba(7,7,15,${al})`; c.fillRect(0, 0, W, H);
    if (v < 10) { c.fillStyle = `rgba(0,0,0,${1 - v / 10})`; c.fillRect(0, 0, W, H); }
    const fade = clamp((I - 12 - v) / 10);
    const [t1, t2] = g.titulo.split('·').map((x) => x.trim());
    c.globalAlpha = fade;
    const k1 = easeOutBack((v - 4) / 14);
    c.save(); c.translate(VX, 250); c.scale(k1, k1); textoBorde(c, t1 ?? g.titulo, 0, 0, 130, '#FFFFFF', { borde: 0.12 }); c.restore();
    const k2 = easeOutBack((v - 16) / 14);
    if (t2) { c.save(); c.translate(VX, 375); c.scale(k2, k2); textoBorde(c, t2, 0, 0, 84, '#FFE23D', { borde: 0.14 }); c.restore(); }
    const E = sim.ents.length, paso = Math.min(220, (VW - 120) / E);
    sim.ents.forEach((ent, e) => {
      const kk = easeOutBack((v - 34 - e * 9) / 14);
      if (kk <= 0) return;
      const x = VX + (e - (E - 1) / 2) * paso, y = 640;
      c.save(); c.translate(x, y); c.scale(kk, kk);
      dibujarPersonaje(c, ent.piel, 0, 0, Math.min(72, paso * 0.4), { expresion: (v + e * 13) % 70 < 35 ? 'furia' : 'normal', mirar: Math.PI / 2, mirarK: 0.6, sx: 1, sy: 1, giroSquash: 0, flash: 0, sudor: false, parpadeo: 0, color: ent.color, contorno: 0 });
      textoBorde(c, ent.nombre, 0, 115, Math.min(32, paso * 0.17), ent.color, { borde: 0.2 });
      c.restore();
    });
    c.globalAlpha = 1;
  }
  // ¡PELEA!
  const d = v - (I - 14);
  if (d >= 0 && d < 54) {
    const k = easeOutBack(d / 12), al = 1 - clamp((d - 36) / 18);
    c.save(); c.globalAlpha = al; c.translate(VX, VY); c.rotate(-0.06); c.scale(k * 1.0, k * 1.0);
    textoBorde(c, '¡PELEA!', 0, 0, 190, '#FF4D5B', { borde: 0.1, colorBorde: '#FFFFFF' });
    c.restore();
  }
};

const dibujarFinal = (c: Ctx, sim: SimBatalla, P: Pre, v: number, vFin: number, fi: number) => {
  const gnr = sim.ganador;
  if (gnr < 0 || v < vFin + 50) return;
  const ent = sim.ents[gnr];
  const d = v - vFin - 50;
  // Rayos detrás del texto + confeti.
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.translate(VX, 300);
  for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8 + d / 80; c.fillStyle = rgba(ent.color, 0.08 * clamp(d / 20)); c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 900, a, a + 0.12); c.closePath(); c.fill(); }
  c.restore();
  for (let k = 0; k < 90; k++) {
    const t0 = hash(k) * 40, age = (d - t0) / 60;
    if (age < 0) continue;
    const x = VX - VW / 2 + hash(k + 300) * VW + Math.sin(age * 3 + k) * 30, y = VY - VH / 2 - 20 + age * (180 + hash(k + 7) * 160);
    if (y > VY + VH / 2) continue;
    c.save(); c.translate(x, y); c.rotate(age * 6 + k);
    c.fillStyle = k % 3 === 0 ? '#FFE23D' : k % 3 === 1 ? ent.color : coloresPiel(ent.piel)[k % coloresPiel(ent.piel).length];
    c.fillRect(-7, -4, 14, 8); c.restore();
  }
  const k = easeOutBack(d / 16);
  c.save(); c.translate(VX, 250); c.scale(k, k);
  textoBorde(c, `¡${ent.nombre} GANA!`, 0, 0, 128, '#FFE23D', { borde: 0.12 });
  c.restore();
  const kills = P.kills[gnr].filter((f) => f <= sim.finF).length;
  const nivel = desempacar(sim.est[gnr][fi * ESTADO_N + 3]).nivel;
  if (d > 20) {
    c.globalAlpha = clamp((d - 20) / 12);
    textoBorde(c, `${kills} ELIMINACIONES · NIVEL ${nivel}`, VX, 360, 48, '#FFFFFF', { borde: 0.16 });
    c.globalAlpha = 1;
  }
  if (d > 70) {
    c.globalAlpha = clamp((d - 70) / 12);
    c.fillStyle = 'rgba(11,11,18,0.85)'; c.beginPath(); c.roundRect(VX - 470, VY + VH / 2 - 130, 940, 88, 44); c.fill();
    textoBorde(c, '¿QUIÉN GANA LA REVANCHA? COMENTA', VX, VY + VH / 2 - 86, 44, '#2EF2FF', { borde: 0 });
    c.globalAlpha = 1;
  }
  // Corona que cae sobre el ganador (en pantalla, sigue la cámara aproximada: se dibuja en el mundo en dibujarEntidad? aquí simple).
};
