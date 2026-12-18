/**
 * LARGO "escape" (16:9, 60 fps): una bola rompe 100 capas repartidas en mundos anidados.
 * Lee public/sim/<id>.json (scripts/simular-escape.mts) y dibuja cada cuadro SIN ESTADO en un <canvas>.
 * Estructura del video: teaser del jefe (sin revelar el final) → mundos 1..N (al escapar, la cámara se aleja y
 * revela la prisión siguiente) → final con estadísticas. HUD: pregunta + contador LAYER x/100 + cuadrícula de 100
 * casillas (izquierda); mundo, daño, bolas, tiempo (derecha).
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, type CalculateMetadataFunction } from 'remotion';
import { PALETA, TIPO } from '../../marca/tokens';
import { loadFont as cargarBricolage } from '@remotion/google-fonts/BricolageGrotesque';
import { EVX, corto, aSimLocal, aVideoLocal, type GuionEscape, type SimEscape, type SimMundo, type Mundo } from './guion';

const W = 1920, H = 1080;
const rutaSim = (id: string) => staticFile(`sim/${id}.json`);
const rutaAudio = (id: string) => staticFile(`audio/generado/${id}.wav`);
const R0 = 110, R_EXT = 500;
const ZOOM0 = R_EXT / R0; // al empezar un mundo, su hueco central mide lo que medía la prisión anterior
const ZOOM_DUR = 80; // cuadros del alejamiento
const TARJETA = 120; // cuadros de la tarjeta del mundo
const TEASER_A = 90; // cuadros del primer plano del teaser (un escape con alejamiento)

export const calcularMetadataEscape: CalculateMetadataFunction<GuionEscape> = async ({ props }) => {
  if (props.duracionFrames) return { durationInFrames: props.duracionFrames };
  const res = await fetch(rutaSim(props.id));
  if (!res.ok) throw new Error(`no existe el sim de "${props.id}": corre simular-escape --preparar`);
  const sim = (await res.json()) as SimEscape;
  return { durationInFrames: sim.duracionFrames, props: { ...props, duracionFrames: sim.duracionFrames } };
};

const useSim = (id: string) => {
  const [sim, setSim] = useState<SimEscape | null>(null);
  const [handle] = useState(() => delayRender(`cargar sim ${id}`));
  useEffect(() => {
    let vivo = true;
    fetch(rutaSim(id)).then((r) => { if (!r.ok) throw new Error(`sim no encontrado: ${id}`); return r.json(); })
      .then((s: SimEscape) => { if (vivo) { setSim(s); continueRender(handle); } }).catch((e) => cancelRender(e));
    return () => { vivo = false; };
  }, [id, handle]);
  return sim;
};
const useFuente = () => {
  const [lista, setLista] = useState(false);
  const [handle] = useState(() => delayRender('fuente canvas'));
  useEffect(() => {
    cargarBricolage('normal', { weights: ['800'], subsets: ['latin'] }).waitUntilDone()
      .then(() => document.fonts.load(`800 80px "${TIPO.display}"`)).then(() => { setLista(true); continueRender(handle); }).catch((e) => cancelRender(e));
  }, [handle]);
  return lista;
};

const hash = (n: number) => { let x = (n * 374761393 + 668265263) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const rgba = (hex: string, a: number) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`; };
const mezcla = (hex: string, otro: string, u: number) => { const a = rgb(hex), b = rgb(otro); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * u)).join(',')})`; };
const easeOut = (u: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);
const COLOR_AVISO: Record<string, string> = { mejora: '#3DFF8F', contra: '#FF4D5B', jefe: '#FFE23D', info: '#2EF2FF' };

type Hist = { golpes: { f: number; vida: number; cura?: boolean }[]; muere: number | null; porGolpe: boolean; fuerza: number; chispas: number[] };
type Pre = {
  hist: Hist[][]; cruces: { f: number; capa: number }[]; rompes: { f: number }[]; escape: { f: number; x: number; y: number } | null;
  golpesF: number[][]; // por bola, cuadros de golpe
  golpesTot: number[]; // todos los golpes (para el contador)
  curas: number[]; // cuadros de los pulsos de curación
  popups: { f: number; x: number; y: number; dano: number }[];
};

const precalcular = (sm: SimMundo, fps: number, preroll: number): Pre => {
  const hist: Hist[][] = sm.capas.map((c) => Array.from({ length: c.n }, () => ({ golpes: [], muere: null, porGolpe: false, fuerza: 1, chispas: [] })));
  const cruces: Pre['cruces'] = [], rompes: Pre['rompes'] = [];
  const golpesF: number[][] = sm.pos.map(() => []);
  const golpesTot: number[] = [];
  const curas: number[] = [];
  const popups: Pre['popups'] = [];
  let escape: Pre['escape'] = null;
  let nv = 0;
  for (const e of sm.eventos) {
    const [f100, tipo, capa, i, vida, x, y, b] = e;
    const f = f100 / 100;
    if (tipo === EVX.golpe || tipo === EVX.rompe) popups.push({ f, x, y, dano: sm.capas[Math.min(nv, sm.capas.length - 1)].dano });
    if (tipo === EVX.cura) { hist[capa][i].golpes.push({ f, vida, cura: true }); if (curas[curas.length - 1] !== f) curas.push(f); continue; }
    if (tipo === EVX.cruce) nv++;
    if (tipo === EVX.golpe) { hist[capa][i].golpes.push({ f, vida }); golpesF[b]?.push(f); golpesTot.push(f); }
    else if (tipo === EVX.blindado) { hist[capa][i].chispas.push(f); golpesF[b]?.push(f); golpesTot.push(f); }
    else if (tipo === EVX.rompe) { const h = hist[capa][i]; h.golpes.push({ f, vida: 0 }); h.muere = f; h.porGolpe = true; rompes.push({ f }); golpesF[b]?.push(f); golpesTot.push(f); }
    else if (tipo === EVX.escape) escape = { f, x, y };
    else if (tipo === EVX.cruce) {
      cruces.push({ f, capa });
      const c = sm.capas[capa];
      const angB = Math.atan2(y - 540, x - 960);
      const ang = c.a0 / 1000 + (c.w / 1000) * ((f + preroll) / fps);
      const final = !!escape && Math.abs(escape.f - f) < 0.01;
      hist[capa].forEach((h, k) => {
        if (h.muere !== null && h.muere <= f) return;
        const medio = ang + ((k + 0.5) * 2 * Math.PI) / c.n;
        const d = Math.abs(((medio - angB) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
        h.muere = f + (final ? d * 2.5 : d * 4.5); h.porGolpe = false; h.fuerza = final ? 3.2 : 1.2;
      });
    }
  }
  return { hist, cruces, rompes, escape, golpesF, golpesTot, curas, popups };
};

const sector = (ctx: CanvasRenderingContext2D, cx: number, cy: number, rin: number, rout: number, a0: number, a1: number, junta: number) => {
  ctx.beginPath();
  if (a1 - a0 >= 2 * Math.PI - 1e-6) { ctx.arc(cx, cy, rout - junta, 0, 2 * Math.PI); ctx.moveTo(cx + rin + junta, cy); ctx.arc(cx, cy, rin + junta, 0, 2 * Math.PI, true); return; }
  const di = junta / (rin + junta), de = junta / (rout - junta);
  ctx.arc(cx, cy, rout - junta, a0 + de, a1 - de);
  ctx.arc(cx, cy, rin + junta, a1 - di, a0 + di, true);
  ctx.closePath();
};

const texto = (ctx: CanvasRenderingContext2D, t: string, x: number, y: number, tam: number, color: string, align: CanvasTextAlign = 'center', maxAncho = 9999, borde = true) => {
  ctx.font = `800 ${tam}px "${TIPO.display}"`;
  const a = ctx.measureText(t).width;
  const e = Math.min(1, maxAncho / a);
  ctx.save(); ctx.translate(x, y); ctx.scale(e, e);
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  if (borde) { ctx.lineWidth = Math.max(4, tam * 0.14); ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(t, 0, 0); }
  ctx.fillStyle = color; ctx.fillText(t, 0, 0);
  ctx.restore();
};

/** Dibuja el mundo en su cuadro local `f` (coordenadas del sim; el llamador pone la cámara). */
const dibujarMundo = (ctx: CanvasRenderingContext2D, sim: SimEscape, sm: SimMundo, pre: Pre, f: number, sx: number, sy: number, zoom: number) => {
  const cx0 = 960, cy0 = 540;
  const cx = cx0 + sx, cy = cy0 + sy;
  const K = sm.capas.length, fps = sim.fps;
  const tAng = (fr: number) => (fr + sim.preroll) / fps;
  const nivel = Math.min(K - 1, pre.cruces.filter((c) => c.f <= f && !(pre.escape && c.f >= pre.escape.f - 0.01)).length);

  if (nivel > 0 && !(pre.escape && f >= pre.escape.f)) {
    const col = sm.colores[nivel - 1];
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, sm.radios[nivel]);
    g.addColorStop(0, rgba(col, 0.05)); g.addColorStop(1, rgba(col, 0.22));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, sm.radios[nivel], 0, 2 * Math.PI); ctx.fill();
  }
  const muchas = sm.pos.length > 3 || (sm.capas[Math.min(K - 1, pre.cruces.filter((q) => q.f <= f).length)]?.n ?? 0) >= 10;
  const numeros: { x: number; y: number; txt: string; tam: number; ancho: number; pop: number; color: string; prio: number; v?: number; k?: number }[] = [];
  for (let k = 0; k < K; k++) {
    const c = sm.capas[k];
    const rin = sm.radios[k], rout = sm.radios[k + 1];
    const ang = c.a0 / 1000 + (c.w / 1000) * tAng(f);
    const col = sm.colores[k];
    const grosor = rout - rin;
    const arco = (2 * Math.PI * (rin + grosor / 2)) / c.n;
    const tamN = Math.min(grosor * 0.95, arco * 0.55, 80) * (c.n > 1 && k === nivel ? 1.3 : 1);
    const anchoN = Math.min(grosor * 2.1, arco * 0.86);
    for (let i = 0; i < c.n; i++) {
      const h = pre.hist[k][i];
      if (h.muere !== null && h.muere <= f) continue;
      const a0 = ang + (i * 2 * Math.PI) / c.n, a1 = ang + ((i + 1) * 2 * Math.PI) / c.n;
      const am = (a0 + a1) / 2, rm = (rin + rout) / 2;
      const blind = c.blind.includes(i);
      sector(ctx, cx, cy, rin, rout, a0, a1, 2.5);
      if (blind) {
        let ult = 1e9; for (const s of h.chispas) { if (s > f) break; ult = f - s; }
        const fl = ult < 6 ? 1 - ult / 6 : 0;
        const gm = ctx.createLinearGradient(cx + rin * Math.cos(am), cy + rin * Math.sin(am), cx + rout * Math.cos(am), cy + rout * Math.sin(am));
        gm.addColorStop(0, mezcla('#6B7280', '#ffffff', 0.5 * fl)); gm.addColorStop(0.5, mezcla('#D1D5DB', '#ffffff', 0.5 * fl)); gm.addColorStop(1, '#4B5563');
        ctx.fillStyle = gm; ctx.fill('evenodd');
        ctx.lineWidth = 4; ctx.strokeStyle = '#E5E7EB'; ctx.stroke();
        // Remaches + escudo.
        for (const u of [0.22, 0.78]) {
          const a = a0 + (a1 - a0) * u;
          ctx.fillStyle = '#9CA3AF'; ctx.beginPath(); ctx.arc(cx + (rin + grosor * 0.25) * Math.cos(a), cy + (rin + grosor * 0.25) * Math.sin(a), 3.5, 0, 6.29); ctx.fill();
          ctx.beginPath(); ctx.arc(cx + (rout - grosor * 0.25) * Math.cos(a), cy + (rout - grosor * 0.25) * Math.sin(a), 3.5, 0, 6.29); ctx.fill();
        }
        const ex = cx + rm * Math.cos(am), ey = cy + rm * Math.sin(am), s = Math.min(grosor, arco) * 0.32;
        ctx.save(); ctx.translate(ex, ey);
        ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.85, -s * 0.6); ctx.lineTo(s * 0.7, s * 0.3); ctx.lineTo(0, s); ctx.lineTo(-s * 0.7, s * 0.3); ctx.lineTo(-s * 0.85, -s * 0.6); ctx.closePath();
        ctx.fillStyle = '#374151'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#F3F4F6'; ctx.stroke();
        ctx.restore();
        // Chispas del último golpe.
        if (ult < 10) for (let j = 0; j < 8; j++) {
          const t = ult / fps, dir = hash(k * 77 + i * 13 + j) * 6.28, v = 300 + 500 * hash(j + 91);
          ctx.fillStyle = `rgba(255,230,150,${1 - ult / 10})`;
          ctx.beginPath(); ctx.arc(ex + Math.cos(dir) * v * t, ey + Math.sin(dir) * v * t, 3, 0, 6.29); ctx.fill();
        }
        continue;
      }
      // Vida (con regeneración).
      let vida = c.vida, desde = 1e9, fUlt = -1e9;
      let curaHace = 1e9;
      for (const gp of h.golpes) { if (gp.f > f) break; vida = gp.vida; fUlt = gp.f; if (gp.cura) curaHace = f - gp.f; else { desde = f - gp.f; curaHace = 1e9; } }
      let sanando = false;
      if (c.regen > 0 && vida < c.vida && vida > 0) { const v2 = Math.min(c.vida, vida + (c.regen * (f - fUlt)) / fps); sanando = v2 < c.vida; vida = v2; }
      const flash = desde < 8 ? 1 - desde / 8 : 0;
      const dano = 1 - vida / c.vida;
      const verde = curaHace < 20 ? 1 - curaHace / 20 : 0;
      if (verde > 0) sanando = true;
      const unica = c.n > 1 && c.blind.length >= c.n - 1;
      if (unica) { ctx.save(); ctx.shadowColor = '#FFE23D'; ctx.shadowBlur = 30 + 14 * Math.sin(f * 0.25); ctx.lineWidth = 8; ctx.strokeStyle = '#FFE23D'; ctx.stroke(); ctx.restore(); }
      ctx.fillStyle = flash > 0 ? mezcla(col, '#ffffff', 0.35 + 0.65 * flash) : verde > 0 ? mezcla(mezcla(col, '#000000', 0.42 + 0.25 * dano), '#3DFF8F', 0.7 * verde) : mezcla(col, '#000000', 0.42 + 0.25 * dano);
      ctx.fill('evenodd');
      ctx.lineWidth = 5;
      const unico = c.n > 2 && c.blind.length === c.n - 1;
      const pul = unico ? 0.5 + 0.5 * Math.sin(f * 0.25) : 0;
      ctx.strokeStyle = flash > 0 ? '#ffffff' : unico ? mezcla('#FFE23D', '#ffffff', pul * 0.6) : sanando ? '#3DFF8F' : col;
      if (unico) ctx.lineWidth = 7 + 4 * pul;
      ctx.shadowColor = unico ? '#FFE23D' : sanando ? '#3DFF8F' : col; ctx.shadowBlur = 12 + 26 * flash + (unico ? 18 + 22 * pul : 0) + (sanando ? 10 + 8 * Math.sin(f * 0.3) : 0);
      ctx.stroke(); ctx.shadowBlur = 0;
      const nG = Math.floor(dano * 7 + 0.001);
      if (nG > 0) {
        ctx.save(); sector(ctx, cx, cy, rin, rout, a0, a1, 2.5); ctx.clip('evenodd');
        ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.3 * flash})`; ctx.lineWidth = 2.2;
        for (let gI = 0; gI < nG; gI++) {
          const s = k * 1000 + i * 37 + gI * 7;
          const u = hash(s), r = rin + (rout - rin) * (0.15 + 0.7 * hash(s + 1));
          // Para anillos enteros, las grietas se reparten por toda la vuelta.
          const aa = c.n === 1 ? hash(s + 3) * 6.283 + ang : a0 + (a1 - a0) * u;
          let px = cx + r * Math.cos(aa), py = cy + r * Math.sin(aa);
          ctx.beginPath(); ctx.moveTo(px, py);
          for (let seg = 0; seg < 4; seg++) { const dir = hash(s + 10 + seg) * 6.283; const lg = 12 + 20 * hash(s + 20 + seg); px += lg * Math.cos(dir); py += lg * Math.sin(dir); ctx.lineTo(px, py); }
          ctx.stroke();
        }
        ctx.restore();
      }
      const pop = desde < 10 ? 1 - desde / 10 : 0;
      const colN = sanando ? '#B6FFD0' : '#ffffff';
      if (c.n === 1 && k === nivel) { const aq = -Math.PI / 2; numeros.push({ x: cx + rm * Math.cos(aq), y: cy + rm * Math.sin(aq), txt: corto(vida), tam: Math.min(grosor * 1.05, 84), ancho: grosor * 5, pop, color: colN, prio: Math.abs(k - nivel) }); }
      else if (k === nivel) numeros.push({ x: cx + rm * Math.cos(am), y: cy + rm * Math.sin(am), txt: corto(vida), tam: tamN, ancho: anchoN, pop, color: colN, prio: Math.abs(k - nivel) + (k < nivel ? 5 : 0), v: vida + (desde < 30 ? -1e12 : 0), k });
    }
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // Prioridad: capa actual, luego la siguiente…; un número que se montaría sobre otro ya puesto no se dibuja.
  numeros.sort((a, b) => a.prio - b.prio);
  // Capas con muchos ladrillos (≥ 12): solo las 8 cifras más relevantes (golpeadas hace poco o con menos vida).
  if (sm.capas[nivel] && (sm.capas[nivel].n >= 12 || muchas)) {
    const deCapa = numeros.filter((n) => n.k === nivel).sort((a, b) => (a.v ?? 0) - (b.v ?? 0));
    const fuera = new Set(deCapa.slice(muchas ? 3 : 8));
    for (let q = numeros.length - 1; q >= 0; q--) if (fuera.has(numeros[q])) numeros.splice(q, 1);
  }
  const cajas: number[][] = [];
  // Las bolas reservan su lugar: ningún número se dibuja encima de una bola.
  for (const pos of sm.pos) {
    const j = Math.max(0, Math.min(pos.length / 2 - 1, Math.round(f + sim.preroll)));
    const r = sm.radiosBola[nivel] * 1.3;
    cajas.push([pos[2 * j] + sx, pos[2 * j + 1] + sy, r, r]);
  }
  for (const n of numeros) {
    ctx.font = `800 ${n.tam.toFixed(1)}px "${TIPO.display}"`;
    const rel = (ctx.measureText(n.txt).width + n.tam * 0.16) / n.tam;
    const tam = Math.min(n.tam, n.ancho / rel) * (muchas ? 1 : 1 + 0.3 * n.pop);
    // Legibilidad mínima en pantalla (con el zoom aplicado): si quedaría < 15 px no se dibuja.
    if (tam * zoom < 15 || zoom > 1.8) continue;
    const bw = (tam * rel) / 2 + 2, bh = tam * 0.42 + 2;
    if (cajas.some(([x, y, w2, h2]) => Math.abs(x - n.x) < bw + w2 && Math.abs(y - n.y) < bh + h2)) continue;
    cajas.push([n.x, n.y, bw, bh]);
    ctx.font = `800 ${tam.toFixed(1)}px "${TIPO.display}"`;
    ctx.lineWidth = Math.max(3.5, tam * 0.17); ctx.strokeStyle = 'rgba(0,0,0,0.88)'; ctx.lineJoin = 'round';
    ctx.strokeText(n.txt, n.x, n.y + tam * 0.04);
    ctx.fillStyle = n.color; ctx.fillText(n.txt, n.x, n.y + tam * 0.04);
  }
  // Fragmentos.
  const VF = 1.5, G = 1500;
  for (let k = 0; k < K; k++) {
    const c = sm.capas[k];
    const rin = sm.radios[k], rout = sm.radios[k + 1];
    for (let i = 0; i < c.n; i++) {
      const h = pre.hist[k][i];
      if (h.muere === null || h.muere > f) continue;
      const t = (f - h.muere) / fps;
      if (t > VF) continue;
      const angM = c.a0 / 1000 + (c.w / 1000) * tAng(h.muere);
      const a0 = angM + (i * 2 * Math.PI) / c.n, a1 = angM + ((i + 1) * 2 * Math.PI) / c.n;
      const final = h.fuerza > 3;
      const blind = c.blind.includes(i);
      const nFr = Math.round(Math.min(c.n === 1 ? 40 : 18, 6 + ((a1 - a0) * (rin + rout)) / 2 / 16) * (final ? 1.6 : 1));
      for (let j = 0; j < nFr; j++) {
        const s = k * 10007 + i * 101 + j * 13;
        const am = a0 + (a1 - a0) * hash(s), r0 = rin + (rout - rin) * hash(s + 1);
        const vr = (h.porGolpe ? 380 : 260) * h.fuerza * (0.5 + hash(s + 2));
        const vt = (hash(s + 3) - 0.5) * 520 * h.fuerza;
        const vx = vr * Math.cos(am) - vt * Math.sin(am), vy = vr * Math.sin(am) + vt * Math.cos(am);
        const x = cx0 + r0 * Math.cos(am) + vx * t, y = cy0 + r0 * Math.sin(am) + vy * t + 0.5 * G * t * t;
        const tam = (8 + 14 * hash(s + 4)) * (1 - (0.35 * t) / VF) * (final ? 1.6 : 1);
        const alfa = t < VF * 0.55 ? 1 : 1 - (t - VF * 0.55) / (VF * 0.45);
        ctx.save(); ctx.translate(x, y); ctx.rotate(hash(s + 5) * 6.28 + (hash(s + 6) - 0.5) * 18 * t);
        ctx.fillStyle = t < 0.06 ? '#ffffff' : rgba(blind ? '#9CA3AF' : final ? sm.colores[j % K] : sm.colores[k], alfa);
        ctx.beginPath(); ctx.moveTo(-tam * 0.6, -tam * 0.4); ctx.lineTo(tam * 0.7, -tam * 0.2); ctx.lineTo(tam * 0.1, tam * 0.6); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  }
  for (const cr of pre.cruces) {
    const t = (f - cr.f) / fps;
    if (t < 0 || t > 0.55) continue;
    const r = sm.radios[cr.capa + 1] + 300 * Math.sqrt(t / 0.55);
    ctx.strokeStyle = rgba(sm.colores[cr.capa], 0.85 * (1 - t / 0.55)); ctx.lineWidth = 14 * (1 - t / 0.55) + 2;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.stroke();
  }
  // Escape: destello que llena la pantalla.
  if (pre.escape) {
    const t = (f - pre.escape.f) / fps;
    if (t >= 0) {
      const ultimo = sim.mundos.indexOf(sm) === sim.mundos.length - 1;
      const brillo = Math.max(0, (ultimo ? 0.3 : 0.85) - 1.1 * t);
      const fondo = ctx.createRadialGradient(pre.escape.x, pre.escape.y, 0, pre.escape.x, pre.escape.y, 1700);
      fondo.addColorStop(0, `rgba(255,255,255,${brillo})`); fondo.addColorStop(0.35, rgba(sm.colores[K - 1], brillo * 0.9)); fondo.addColorStop(1, rgba(sm.colores[Math.max(0, K - 3)], brillo * 0.5));
      ctx.fillStyle = fondo; ctx.fillRect(-W, -H, 3 * W, 3 * H);
      for (let o = 0; o < 3; o++) {
        const to = t - o * 0.08; if (to < 0) continue;
        ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, 0.95 - to * 1.2)})`; ctx.lineWidth = 60 - 15 * o;
        ctx.beginPath(); ctx.arc(pre.escape.x, pre.escape.y, 60 + 2400 * Math.sqrt(to / 0.6), 0, 2 * Math.PI); ctx.stroke();
      }
      for (let j = 0; j < 90; j++) {
        const a = hash(9000 + j) * 6.283, v = 600 + 1700 * hash(9100 + j);
        const px = pre.escape.x + Math.cos(a) * v * t, py = pre.escape.y + Math.sin(a) * v * t + 450 * t * t;
        const tam = 16 + 30 * hash(9200 + j);
        ctx.save(); ctx.translate(px, py); ctx.rotate(hash(9300 + j) * 6.28 + 10 * t);
        ctx.fillStyle = sm.colores[j % K];
        ctx.beginPath(); ctx.moveTo(-tam * 0.6, -tam * 0.4); ctx.lineTo(tam * 0.7, -tam * 0.2); ctx.lineTo(tam * 0.1, tam * 0.6); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  }
  // Daño flotante de los últimos golpes (rojo en la maldición) y ola verde de cada curación.
  const rojo = sm.capas[0].dano < (sim.mundos[Math.max(0, sim.mundos.indexOf(sm) - 1)]?.capas.slice(-1)[0].dano ?? 0) / 4;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let q = pre.popups.length - 1, nP = 0; q >= 0 && nP < (muchas ? 3 : 10); q--) {
    const p = pre.popups[q];
    const t = (f - p.f) / fps;
    if (t < 0) continue;
    if (t > 0.45) break;
    nP++;
    const dx = p.x - cx0, dy = p.y - cy0, m = Math.hypot(dx, dy) || 1;
    const x = p.x - (dx / m) * 40 + sx, y = p.y - (dy / m) * 40 - 60 * t + sy;
    const tam = (rojo ? 44 : 38) * (t < 0.08 && !muchas ? 0.6 + 5 * t : 1);
    const txt = `-${corto(p.dano)}`;
    ctx.font = `800 ${tam}px "${TIPO.display}"`;
    const bw = ctx.measureText(txt).width / 2 + 4, bh = tam * 0.45;
    if (cajas.some(([x2, y2, w2, h2]) => Math.abs(x2 - x) < bw + w2 && Math.abs(y2 - y) < bh + h2)) continue;
    cajas.push([x, y, bw, bh]);
    ctx.globalAlpha = t < 0.35 ? 1 : 1 - (t - 0.35) / 0.2;
    ctx.font = `800 ${tam}px "${TIPO.display}"`;
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(`-${corto(p.dano)}`, x, y);
    ctx.fillStyle = rojo ? '#FF4D5B' : '#FFE23D'; ctx.fillText(`-${corto(p.dano)}`, x, y);
    ctx.globalAlpha = 1;
  }
  for (const fc of pre.curas) {
    const t = (f - fc) / fps;
    if (t < 0 || t > 0.9) continue;
    ctx.strokeStyle = `rgba(61,255,143,${0.8 * (1 - t / 0.9)})`; ctx.lineWidth = 18 * (1 - t / 0.9) + 3;
    ctx.beginPath(); ctx.arc(cx, cy, 80 + 520 * Math.sqrt(t / 0.9), 0, 2 * Math.PI); ctx.stroke();
  }
  // Bolas.
  const escapo = pre.escape && f >= pre.escape.f;
  const rb = sm.radiosBola[nivel] * (escapo ? 1.4 : 1);
  const colB = sm.colores[nivel];
  sm.pos.forEach((pos, b) => {
    if (sm.activa && f < sm.activa[b]) return;
    const idx = f + sim.preroll;
    const n = pos.length / 2;
    const P = (j: number) => {
      const a = Math.max(0, Math.min(n - 1, Math.floor(j))), b2 = Math.min(n - 1, a + 1), u = Math.max(0, Math.min(1, j - Math.floor(j)));
      return [pos[2 * a] + (pos[2 * b2] - pos[2 * a]) * u + sx, pos[2 * a + 1] + (pos[2 * b2 + 1] - pos[2 * a + 1]) * u + sy];
    };
    const pts: number[][] = [];
    for (let j = 9; j >= 0; j--) if (idx - j >= 0) pts.push(P(idx - j));
    const cinta = (am: number, color: string) => {
      if (pts.length < 2) return;
      const iz: number[][] = [], de: number[][] = [];
      pts.forEach((p, m) => {
        const q = pts[Math.min(pts.length - 1, m + 1)], o = pts[Math.max(0, m - 1)];
        let tx = q[0] - o[0], ty = q[1] - o[1]; const mm = Math.hypot(tx, ty) || 1; tx /= mm; ty /= mm;
        const w = am * (m / (pts.length - 1));
        iz.push([p[0] - ty * w, p[1] + tx * w]); de.push([p[0] + ty * w, p[1] - tx * w]);
      });
      ctx.beginPath(); ctx.moveTo(iz[0][0], iz[0][1]); for (const p of iz) ctx.lineTo(p[0], p[1]);
      for (let m = de.length - 1; m >= 0; m--) ctx.lineTo(de[m][0], de[m][1]);
      ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    };
    cinta(rb * 0.95, rgba(colB, 0.45)); cinta(rb * 0.5, 'rgba(255,255,255,0.35)');
    const [x, y] = P(idx);
    let ult = 1e9; for (const g of pre.golpesF[b] ?? []) { if (g > f) break; ult = f - g; }
    const pulso = ult < 6 ? 1 - ult / 6 : 0;
    const halo = ctx.createRadialGradient(x, y, rb * 0.6, x, y, rb * (2.8 + 1.2 * pulso));
    halo.addColorStop(0, rgba(colB, 0.75)); halo.addColorStop(1, rgba(colB, 0));
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, rb * (2.8 + 1.2 * pulso), 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, rb * (1 + 0.12 * pulso), 0, 2 * Math.PI); ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = colB; ctx.beginPath(); ctx.arc(x, y, rb * (1 + 0.12 * pulso) - 3, 0, 2 * Math.PI); ctx.stroke();
  });
  return { nivel, rotas: pre.cruces.filter((c) => c.f <= f).length };
};

type Ctx = { sim: SimEscape; pres: Pre[]; mundos: Mundo[]; colores100: string[]; inicioCapa: number[]; golpesAcum: number[]; mitad: number | null };

const fondo = (ctx: CanvasRenderingContext2D, tinte?: string) => {
  ctx.fillStyle = PALETA.fondo; ctx.fillRect(0, 0, W, H);
  const v = ctx.createRadialGradient(960, 540, 150, 960, 540, 1150);
  v.addColorStop(0, '#16162c'); v.addColorStop(1, '#05050a');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  if (tinte) { const t = ctx.createRadialGradient(960, 540, 300, 960, 540, 1000); t.addColorStop(0, rgba(tinte, 0)); t.addColorStop(1, rgba(tinte, 0.22)); ctx.fillStyle = t; ctx.fillRect(0, 0, W, H); }
};

const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** HUD izquierdo: pregunta, LAYER x/100 y cuadrícula de 100 casillas. */
const hudIzq = (ctx: CanvasRenderingContext2D, c: Ctx, rotas: number, fPop: number[], pregunta: string, f: number) => {
  const x0 = 70;
  const pal = pregunta.toUpperCase().split(' ');
  const corte = Math.ceil(pal.length / 2);
  texto(ctx, pal.slice(0, corte).join(' '), x0, 70, 50, PALETA.tinta, 'left', 380);
  texto(ctx, pal.slice(corte).join(' '), x0, 128, 50, '#FFE23D', 'left', 380);
  texto(ctx, 'LAYERS BROKEN', x0, 200, 36, PALETA.tintaSuave, 'left', 380);
  const pop = fPop.length ? Math.max(0, 1 - (f - fPop[fPop.length - 1]) / 12) : 0;
  texto(ctx, String(rotas), x0, 285, 130 * (1 + 0.12 * pop), '#ffffff', 'left');
  ctx.font = `800 130px "${TIPO.display}"`;
  const an = ctx.measureText(String(rotas)).width;
  texto(ctx, `/${c.sim.totalCapas}`, x0 + an + 12, 309, 58, PALETA.tintaSuave, 'left');
  // Cuadrícula 10×10 (sobre una placa propia para leerse aunque pase un anillo por detrás).
  const cel = 30, gap = 6, gx = x0, gy = 400;
  ctx.fillStyle = 'rgba(5,5,10,0.7)'; ctx.beginPath(); ctx.roundRect(gx - 14, gy - 14, 10 * (cel + gap) + 22, 10 * (cel + gap) + 22, 14); ctx.fill();
  for (let k = 0; k < c.sim.totalCapas; k++) {
    const fila = Math.floor(k / 10), col = k % 10;
    const x = gx + col * (cel + gap), y = gy + fila * (cel + gap);
    const lleno = k < rotas;
    if (lleno) {
      const reciente = k === rotas - 1 ? pop : 0;
      const s = cel * (1 + 0.35 * reciente);
      ctx.fillStyle = c.colores100[k]; ctx.shadowColor = c.colores100[k]; ctx.shadowBlur = 8 + 20 * reciente;
      ctx.fillRect(x + cel / 2 - s / 2, y + cel / 2 - s / 2, s, s); ctx.shadowBlur = 0;
    } else {
      ctx.strokeStyle = k === rotas ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.18)'; ctx.lineWidth = k === rotas ? 3 : 2;
      ctx.strokeRect(x + 1, y + 1, cel - 2, cel - 2);
    }
  }
  // Las 3 últimas casillas: el jefe (marco dorado).
};

/** HUD derecho: mundo, daño, bolas, tiempo. */
const hudDer = (ctx: CanvasRenderingContext2D, c: Ctx, w: number, nivel: number, f: number, tiempo: number, golpes: number, pre: Pre) => {
  const xR = 1850;
  const m = c.mundos[w], sm = c.sim.mundos[w];
  const col = sm.colores[Math.min(nivel, sm.colores.length - 1)];
  texto(ctx, `WORLD ${w + 1}/${c.mundos.length}`, xR, 92, 40, PALETA.tintaSuave, 'right', 380);
  texto(ctx, m.nombre, xR, 160, 74, col, 'right', 390);
  texto(ctx, 'DAMAGE', xR, 262, 36, PALETA.tintaSuave, 'right');
  texto(ctx, corto(sm.capas[nivel].dano), xR, 326, 92, '#ffffff', 'right', 390);
  const nB = sm.activa ? sm.activa.filter((a) => a <= f).length : m.bolas;
  texto(ctx, nB > 1 ? `BALLS` : 'BALL', xR, 430, 36, PALETA.tintaSuave, 'right');
  if (nB > 4) texto(ctx, `× ${nB}`, xR - 80, 488, 60, '#ffffff', 'right');
  for (let b = 0; b < Math.min(4, nB > 4 ? 1 : nB); b++) {
    const x = xR - 24 - b * 62;
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, 488, 22, 0, 6.29); ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = col; ctx.stroke();
  }
  // Reglas activas del mundo.
  let yR = 580;
  const chip = (t: string, colr: string) => {
    ctx.font = `800 34px "${TIPO.display}"`;
    const a = ctx.measureText(t).width + 40;
    ctx.fillStyle = rgba(colr, 0.18); ctx.strokeStyle = colr; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(xR - a, yR - 26, a, 52, 26); ctx.fill(); ctx.stroke();
    texto(ctx, t, xR - a / 2, yR + 1, 34, colr, 'center', 9999, false);
    yR += 68;
  };
  const unaSalida = sm.capas.every((q) => q.n > 1 && q.blind.length >= q.n - 1);
  if (unaSalida) chip('1 WEAK BRICK', '#FFE23D');
  else if (sm.capas.some((q) => q.blind.length)) chip('ARMOR', '#D1D5DB');
  if (sm.capas.some((q) => q.regen > 0)) chip('WALLS HEAL', '#3DFF8F');
  if (m.forma === 'anillos') chip('SOLID RINGS', '#FF8A3D');
  if (m.forma === 'espiral' && !unaSalida) chip('SPIRAL', '#2EF2FF');
  // Anillos enteros: barra de vida del anillo actual (con la curación en verde).
  if (m.forma === 'anillos') {
    const q = sm.capas[nivel], h = pre.hist[nivel][0];
    let vida = q.vida, fUlt = -1e9;
    for (const gp of h.golpes) { if (gp.f > f) break; vida = gp.vida; fUlt = gp.f; }
    const vivo = !(h.muere !== null && h.muere <= f);
    let sana = false;
    if (q.regen > 0 && vida > 0 && vida < q.vida) { const v2 = Math.min(q.vida, vida + (q.regen * (f - fUlt)) / c.sim.fps); sana = v2 > vida + 1; vida = v2; }
    if (!vivo) vida = 0;
    const yB = yR + 10, an = 360, x0 = xR - an;
    texto(ctx, m.tipoAviso === 'jefe' ? 'CORE HP' : 'RING HP', x0, yB, 32, PALETA.tintaSuave, 'left', 145);
    texto(ctx, `${corto(vida)} / ${corto(q.vida)}`, xR, yB, 36, sana ? '#3DFF8F' : '#ffffff', 'right', 195);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x0, yB + 30, an, 26);
    const u = Math.max(0, Math.min(1, vida / q.vida));
    ctx.fillStyle = sana ? '#3DFF8F' : sm.colores[nivel]; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12;
    ctx.fillRect(x0, yB + 30, an * u, 26); ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.strokeRect(x0, yB + 30, an, 26);
  }
  if (tiempo >= 0) { texto(ctx, 'TIME', xR, 900, 36, PALETA.tintaSuave, 'right'); texto(ctx, fmtT(tiempo), xR, 958, 72, '#ffffff', 'right'); }
  void golpes;
};

const tarjeta = (ctx: CanvasRenderingContext2D, c: Ctx, w: number, lf: number) => {
  if (lf < 0 || lf > TARJETA) return;
  const m = c.mundos[w];
  const a = lf < 10 ? lf / 10 : lf > TARJETA - 20 ? (TARJETA - lf) / 20 : 1;
  const s = 0.85 + 0.15 * easeOut(lf / 14);
  ctx.save(); ctx.globalAlpha = a;
  // Banda superior opaca: nunca tapa el centro del anillo (la acción sigue a la vista).
  ctx.translate(960, 0); ctx.scale(s, s); ctx.translate(-960, 0);
  // Franja delgada arriba (≈ 64 px): solo roza el borde del anillo exterior.
  const colM = c.sim.mundos[w].colores[0];
  const et = m.tipoAviso === 'jefe' ? 'LAYERS 93–100' : `WORLD ${w + 1}`;
  ctx.font = `800 52px "${TIPO.display}"`; const aN = ctx.measureText(m.nombre).width;
  ctx.font = `800 28px "${TIPO.display}"`; const aE = ctx.measureText(et).width;
  ctx.font = `800 32px "${TIPO.display}"`; const aA = m.aviso ? ctx.measureText(m.aviso).width + 40 : 0;
  const ancho = aE + 24 + aN + (m.aviso ? 24 + aA : 0) + 60;
  const x0 = 960 - ancho / 2;
  ctx.fillStyle = 'rgba(8,8,18,0.97)'; ctx.beginPath(); ctx.roundRect(x0, 6, ancho, 64, 20); ctx.fill();
  ctx.strokeStyle = colM; ctx.lineWidth = 3; ctx.stroke();
  texto(ctx, et, x0 + 30, 39, 28, PALETA.tintaSuave, 'left', 9999, false);
  texto(ctx, m.nombre, x0 + 30 + aE + 24, 40, 52, colM, 'left', 9999, false);
  if (m.aviso) {
    const xa = x0 + 30 + aE + 24 + aN + 24;
    ctx.fillStyle = COLOR_AVISO[m.tipoAviso]; ctx.beginPath(); ctx.roundRect(xa, 18, aA, 42, 21); ctx.fill();
    texto(ctx, m.aviso, xa + aA / 2, 40, 32, '#0B0B12', 'center', 9999, false);
  }
  ctx.restore();
};

const avisoCura = (ctx: CanvasRenderingContext2D, c: Ctx, w: number, pre: Pre, fs: number, siempre = false) => {
  const previas = pre.curas.filter((x) => x <= fs);
  const ultCura = previas.pop();
  if (!siempre && previas.length >= 2) return;
  if (ultCura !== undefined && fs - ultCura < 50) {
    const u = (fs - ultCura) / 50;
    ctx.globalAlpha = u < 0.8 ? 1 : (1 - u) / 0.2;
    const q = c.mundos[w].pulso?.cura ?? 0;
    texto(ctx, 'HEALED', 960, 500, 66, '#3DFF8F'); texto(ctx, `+${Math.round(q * 100)}%`, 960, 580 - 10 * (1 - easeOut(u * 4)), 84, '#3DFF8F');
    ctx.globalAlpha = 1;
  }
};

const dibujar = (ctx: CanvasRenderingContext2D, c: Ctx, f: number, pregunta: string, sinHud = false) => {
  const { sim } = c;
  const t0 = sim.teaser.frames;
  // ---- Final con estadísticas ----
  if (f >= sim.finalFrame) {
    fondo(ctx);
    const lf = f - sim.finalFrame;
    const u = easeOut(lf / 40);
    // La cuadrícula de las 100 capas, grande, a la izquierda (cada casilla con el color de su capa, en cascada).
    const cel = 66, gap = 8, gx = 140, gy = 170;
    for (let k = 0; k < sim.totalCapas; k++) {
      const fila = Math.floor(k / 10), col = k % 10;
      const ap = easeOut((lf - k * 0.6) / 14);
      if (ap <= 0) continue;
      const s2 = cel * ap * (lf > 60 ? 1 + 0.07 * Math.max(0, Math.sin(lf * 0.07 - (k % 10) * 0.35 - Math.floor(k / 10) * 0.35)) : 1);
      ctx.fillStyle = c.colores100[k]; ctx.shadowColor = c.colores100[k]; ctx.shadowBlur = 14;
      ctx.fillRect(gx + col * (cel + gap) + (cel - s2) / 2, gy + fila * (cel + gap) + (cel - s2) / 2, s2, s2);
      ctx.shadowBlur = 0;
    }
    // La bola libre vuela rebotando sobre la cuadrícula (y la ilumina al pasar).
    {
      const tri = (t: number, p: number) => { const x = (t / p) % 2; return x < 1 ? x : 2 - x; };
      const area = 10 * (cel + gap) - gap;
      for (let j = 10; j >= 0; j--) {
        const t = Math.max(0, lf - j * 1.5) / sim.fps;
        const bx = gx + 30 + (area - 60) * tri(t + 0.3, 1.7), by = gy + 30 + (area - 60) * tri(t + 0.9, 1.3);
        if (j === 0) {
          const halo = ctx.createRadialGradient(bx, by, 10, bx, by, 90);
          halo.addColorStop(0, 'rgba(255,226,61,0.8)'); halo.addColorStop(1, 'rgba(255,226,61,0)');
          ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(bx, by, 90, 0, 6.29); ctx.fill();
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(bx, by, 30, 0, 6.29); ctx.fill();
          ctx.lineWidth = 7; ctx.strokeStyle = '#FFE23D'; ctx.stroke();
        } else { ctx.fillStyle = `rgba(255,255,255,${0.35 * (1 - j / 11)})`; ctx.beginPath(); ctx.arc(bx, by, 30 * (1 - j / 14), 0, 6.29); ctx.fill(); }
      }
    }
    ctx.globalAlpha = u;
    const xT = 1420;
    texto(ctx, 'IT ESCAPED!', xT, 250, 130, '#FFE23D', 'center', 760);
    texto(ctx, `${sim.totalCapas} / ${sim.totalCapas} LAYERS`, xT, 390, 76, '#ffffff', 'center', 760);
    const ultM = sim.mundos[sim.mundos.length - 1];
    const tiempo = (ultM.inicio + aVideoLocal(ultM, ultM.escapeFrame)) / sim.fps;
    const golpes = c.golpesAcum[c.golpesAcum.length - 1];
    texto(ctx, `TIME ${fmtT(tiempo)}  ·  ${golpes.toLocaleString('en-US')} HITS`, xT, 490, 52, PALETA.tintaSuave, 'center', 760);
    if (lf > 45) { ctx.globalAlpha = Math.min(1, (lf - 45) / 20); texto(ctx, 'WHICH WORLD WAS', xT, 640, 60, '#2EF2FF', 'center', 760); texto(ctx, 'THE HARDEST?', xT, 710, 60, '#2EF2FF', 'center', 760); texto(ctx, 'TELL US IN THE COMMENTS', xT, 800, 42, PALETA.tintaSuave, 'center', 760); }
    ctx.globalAlpha = 1;
    return;
  }
  // ---- Teaser: el jefe, sin el final ----
  let w: number, lf: number, teaser = false;
  // Teaser A (0–2 s): un escape con alejamiento (lo propio del video). Teaser B: el jefe, sin el final.
  const teaserA = f < TEASER_A;
  const fx = teaserA ? sim.mundos[12].inicio + 300 + f : f;
  if (f < t0 && !teaserA) { w = sim.mundos.length - 1; lf = sim.teaser.desde + f; teaser = true; }
  else { w = sim.mundos.findIndex((m) => fx >= m.inicio && fx < m.inicio + m.duracion); if (w < 0) w = sim.mundos.length - 1; lf = fx - sim.mundos[w].inicio; }
  fondo(ctx, sim.mundos[w].colores[Math.min(2, sim.mundos[w].colores.length - 1)]);
  const sm = sim.mundos[w], pre = c.pres[w];
  const fs = teaser ? lf : aSimLocal(sm, lf); // cuadro de la simulación (cámara lenta del jefe)
  // Cámara: alejamiento al entrar (el hueco del mundo nuevo = la prisión anterior).
  let zoom = teaser || w === 0 ? 1 : 1 + (ZOOM0 - 1) * (1 - easeOut(lf / ZOOM_DUR));
  // Golpe final del jefe: cámara lenta con acercamiento (y vuelta al escapar).
  const esFinal = !teaser && w === sim.mundos.length - 1 && !!sm.lento && !!pre.escape;
  const vEsc = esFinal ? aVideoLocal(sm, pre.escape!.f) : 0;
  let uLento = 0;
  if (esFinal && lf >= sm.lento!.desde) {
    uLento = Math.min(1, (lf - sm.lento!.desde) / Math.max(1, vEsc - sm.lento!.desde));
    const vuelta = lf > vEsc ? easeOut((lf - vEsc) / 50) : 0;
    void vuelta; // sin acercamiento: el anillo exterior (r = 500) llena el alto del cuadro
  }
  let sx = 0, sy = 0;
  const sacude = (f0: number, amp: number, s: number) => { const dt = (fs - f0) / sim.fps; if (dt < 0 || dt > 0.6) return; const a = amp * Math.exp(-dt / 0.11); sx += a * Math.sin(dt * 70 + s); sy += a * Math.cos(dt * 83 + s * 1.7); };
  for (const r of pre.rompes) sacude(r.f, 6, r.f);
  for (const cr of pre.cruces) sacude(cr.f, 14, cr.f * 0.3);
  if (pre.escape) sacude(pre.escape.f, 34, 5);
  ctx.save();
  ctx.translate(960, 540); ctx.scale(zoom, zoom); ctx.translate(-960, -540);
  // Fantasma de la prisión anterior dentro del hueco (se desvanece).
  if (!teaser && w > 0 && lf < ZOOM_DUR + 20) {
    const prev = sim.mundos[w - 1];
    const esc = R0 / R_EXT;
    const al = 0.55 * (1 - lf / (ZOOM_DUR + 20));
    prev.radios.forEach((r, k) => { ctx.strokeStyle = rgba(prev.colores[Math.min(k, prev.colores.length - 1)], al); ctx.lineWidth = 3 / zoom + 2; ctx.beginPath(); ctx.arc(960, 540, r * esc, 0, 6.29); ctx.stroke(); });
  }
  const { nivel, rotas } = dibujarMundo(ctx, sim, sm, pre, fs, sx, sy, zoom);
  ctx.restore();
  // Destello de entrada (sigue al de salida del mundo anterior).
  if (!teaser && w > 0 && lf < 18) { ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - lf / 18)})`; ctx.fillRect(0, 0, W, H); }
  // Paneles laterales con fondo para que el HUD se lea aunque pasen fragmentos.
  if (sinHud) return;
  if (teaserA) {
    texto(ctx, '100', 70, 200, 230, '#FFE23D', 'left', 420);
    texto(ctx, 'LAYERS.', 70, 350, 96, '#ffffff', 'left', 420);
    texto(ctx, 'CAN IT', 70, 500, 96, '#2EF2FF', 'left', 420);
    texto(ctx, 'ESCAPE?', 70, 600, 96, '#2EF2FF', 'left', 420);
    return;
  }
  if (teaser) {
    texto(ctx, 'LAYER 100', 70, 130, 90, '#FFE23D', 'left', 400);
    texto(ctx, '300,000,000 HP', 70, 230, 62, '#ffffff', 'left', 400);
    texto(ctx, 'IT HEALS.', 70, 330, 80, '#3DFF8F', 'left', 400);
    texto(ctx, 'STARTING AT', 70, 440, 46, '#ffffff', 'left', 360);
    texto(ctx, 'LAYER 1…', 70, 500, 46, '#ffffff', 'left', 360);
    // Barra de vida grande del jefe, abajo al centro.
    {
      const q = sm.capas[sm.capas.length - 1], h = pre.hist[sm.capas.length - 1][0];
      let vida = q.vida, fU = -1e9;
      for (const gp of h.golpes) { if (gp.f > fs) break; vida = gp.vida; fU = gp.f; }
      if (q.regen > 0 && vida < q.vida) vida = Math.min(q.vida, vida + (q.regen * (fs - fU)) / sim.fps);
      ctx.fillStyle = 'rgba(5,5,10,0.85)'; ctx.fillRect(540, 990, 840, 70);
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(560, 1004, 800, 42);
      ctx.fillStyle = '#FFE23D'; ctx.fillRect(560, 1004, 800 * (vida / q.vida), 42);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(560, 1004, 800, 42);
      texto(ctx, `${corto(vida)} / 300M`, 960, 1026, 34, '#ffffff', 'center', 780);
    }
    // Vida del anillo 100 en el teaser.
    avisoCura(ctx, c, w, pre, fs, true);
    // Corte al negro en los últimos cuadros del teaser.
    if (f > t0 - 12) { ctx.fillStyle = `rgba(0,0,0,${(f - (t0 - 12)) / 12})`; ctx.fillRect(0, 0, W, H); }
    return;
  }
  const enEscape = !!pre.escape && fs >= pre.escape.f;
  const aHud = enEscape ? 0.3 : w > 0 && lf < 30 ? 0.3 + (0.7 * lf) / 30 : 1;
  if (esFinal && uLento > 0 && !enEscape) {
    const v = ctx.createRadialGradient(960, 540, 350, 960, 540, 1100);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${0.55 * easeOut(uLento * 3)})`);
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }
  const rotasTot = sm.capaBase + rotas;
  const fPop = pre.cruces.filter((cr) => cr.f <= fs).map((cr) => cr.f);
  ctx.globalAlpha = aHud;
  hudIzq(ctx, c, rotasTot, fPop, pregunta, fs);
  const golpes = (c.golpesAcum[w - 1] ?? 0) + pre.golpesTot.filter((g) => g <= fs).length;
  hudDer(ctx, c, w, nivel, fs, f / sim.fps, golpes, pre);
  ctx.globalAlpha = 1;
  if (!enEscape) avisoCura(ctx, c, w, pre, fs);
  // Refuerzo a mitad de mundo (+N BALL) y, en el jefe, hito por anillo caído.
  const hito = (txt: string, f0: number, color: string) => {
    const d = fs - f0; if (d < 0 || d > 60) return;
    ctx.globalAlpha = d < 48 ? 1 : (60 - d) / 12;
    const sH = 0.7 + 0.3 * easeOut(d / 10);
    ctx.save(); ctx.translate(960, 540); ctx.scale(sH, sH);
    texto(ctx, txt, 0, 0, 84, color, 'center', 700);
    ctx.restore(); ctx.globalAlpha = 1;
  };
  if (sm.activa) { const fR = Math.max(...sm.activa); if (fR > 0) hito(`+${sm.activa.filter((a) => a === fR).length} BALL!`, fR, '#2EF2FF'); }
  if (c.mundos[w].tipoAviso === 'jefe' && !enEscape) pre.cruces.forEach((cr, k) => { if (k < sm.capas.length - 1) hito(`RING ${k + 1}/${sm.capas.length} DOWN`, cr.f, '#FFE23D'); });
  if (esFinal && uLento > 0 && !enEscape) {
    ctx.globalAlpha = Math.min(1, uLento * 4);
    ctx.fillStyle = 'rgba(5,5,10,0.85)'; ctx.beginPath(); ctx.roundRect(56, 790, 380, 70, 20); ctx.fill();
    ctx.strokeStyle = '#FFE23D'; ctx.lineWidth = 3; ctx.stroke();
    texto(ctx, 'SLOW MOTION', 246, 826, 44, '#FFE23D', 'center', 350);
    ctx.globalAlpha = 1;
  }
  if (esFinal && enEscape) {
    if (lf - vEsc > 40) {
      const u2 = (lf - vEsc - 40) / 30;
      const sE2 = 0.6 + 0.4 * easeOut(u2);
      ctx.save(); ctx.globalAlpha = Math.min(1, u2 * 2); ctx.translate(960, 540); ctx.scale(sE2, sE2);
      ctx.fillStyle = 'rgba(5,5,10,0.8)'; ctx.beginPath(); ctx.roundRect(-450, -120, 900, 300, 36); ctx.fill();
      texto(ctx, 'IT ESCAPED!', 0, -20, 150, '#FFE23D', 'center', 860);
      texto(ctx, '100 / 100', 0, 110, 80, '#ffffff', 'center', 860);
      ctx.restore();
    }
  }
  // Mitad del camino: la capa 50.
  if (c.mitad !== null && f >= c.mitad && f < c.mitad + 150) {
    const u = (f - c.mitad) / 150;
    ctx.globalAlpha = u < 0.08 ? u / 0.08 : u > 0.85 ? (1 - u) / 0.15 : 1;
    ctx.fillStyle = 'rgba(8,8,18,0.95)'; ctx.beginPath(); ctx.roundRect(580, 6, 760, 64, 20); ctx.fill();
    ctx.strokeStyle = '#FFE23D'; ctx.lineWidth = 3; ctx.stroke();
    texto(ctx, 'HALFWAY! 50/100 · NOW IT GETS HARD', 960, 40, 40, '#FFE23D', 'center', 720, false);
    ctx.globalAlpha = 1;
  }
  tarjeta(ctx, c, w, lf);
};

export const Escape: React.FC<GuionEscape> = (props) => {
  const frame = useCurrentFrame();
  const sim = useSim(props.id);
  const fuente = useFuente();
  const ref = useRef<HTMLCanvasElement>(null);
  const c = useMemo<Ctx | null>(() => {
    if (!sim) return null;
    const pres = sim.mundos.map((m) => precalcular(m, sim.fps, sim.preroll));
    const colores100 = sim.mundos.flatMap((m) => m.colores);
    const inicioCapa = sim.mundos.map((m) => m.capaBase);
    let acc = 0; const golpesAcum = pres.map((p) => (acc += p.golpesTot.length));
    // Cuadro global en que cae la capa 50.
    let mitad: number | null = null;
    sim.mundos.forEach((m, i) => {
      const k = 50 - m.capaBase;
      if (k >= 1 && k <= m.capas.length && mitad === null) {
        const cr = pres[i].cruces[k - 1];
        if (cr) mitad = m.inicio + Math.round(cr.f + (m.lento && cr.f > m.lento.desde ? 0 : 0));
      }
    });
    return { sim, pres, mundos: props.mundos, colores100, inicioCapa, golpesAcum, mitad };
  }, [sim, props.mundos]);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx || !c || !fuente) return;
    dibujar(ctx, c, frame, props.pregunta, props.sinHud);
  }, [frame, c, fuente, props.pregunta, props.sinHud]);
  return (
    <AbsoluteFill style={{ backgroundColor: PALETA.fondo }}>
      <canvas ref={ref} width={W} height={H} style={{ width: '100%', height: '100%' }} />
      {sim ? <Audio src={rutaAudio(props.id)} /> : null}
    </AbsoluteFill>
  );
};
