/**
 * Plantilla "rompe": una bola encerrada en capas de ladrillos con vida tiene que romperlas para salir.
 * No calcula física: lee `public/sim/<id>.json` (scripts/simular-rompe.mts) y dibuja cada cuadro SIN ESTADO
 * en un solo <canvas> (todo — vida de cada ladrillo, fragmentos, sacudón, ondas — se deriva de los eventos del
 * sim hasta el cuadro pedido), así que Remotion puede renderizar cuadros sueltos en cualquier orden.
 * Audio: `public/audio/generado/<id>.wav`.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame,
  type CalculateMetadataFunction,
} from 'remotion';
import { FORMATO, PALETA, TIPO } from '../../marca/tokens';
import { loadFont as cargarBricolage } from '@remotion/google-fonts/BricolageGrotesque';
import { EV, type GuionRompe, type SimRompe } from './guion';

const rutaSim = (id: string) => staticFile(`sim/${id}.json`);
const rutaAudio = (id: string) => staticFile(`audio/generado/${id}.wav`);
const W = FORMATO.ancho, H = FORMATO.alto;
const TEXTO_Y = 318; // centro de la línea de arriba (zona segura: 220)
const PIPS_Y = 1548; // fila de capas restantes (zona segura abajo: 1580)

export const calcularMetadataRompe: CalculateMetadataFunction<GuionRompe> = async ({ props }) => {
  if (props.duracionFrames) return { durationInFrames: props.duracionFrames };
  const res = await fetch(rutaSim(props.id));
  if (!res.ok) throw new Error(`no existe el sim de "${props.id}": corre scripts/preparar-rompe.mts`);
  const sim = (await res.json()) as SimRompe;
  return { durationInFrames: sim.duracionFrames, props: { ...props, duracionFrames: sim.duracionFrames } };
};

const useSim = (id: string) => {
  const [sim, setSim] = useState<SimRompe | null>(null);
  const [handle] = useState(() => delayRender(`cargar sim ${id}`));
  useEffect(() => {
    let vivo = true;
    fetch(rutaSim(id))
      .then((r) => { if (!r.ok) throw new Error(`sim no encontrado: ${id}`); return r.json(); })
      .then((s: SimRompe) => { if (vivo) { setSim(s); continueRender(handle); } })
      .catch((e) => cancelRender(e));
    return () => { vivo = false; };
  }, [id, handle]);
  return sim;
};

/** Espera la fuente del canvas (el canvas no se redibuja solo cuando la fuente llega). */
const useFuente = () => {
  const [lista, setLista] = useState(false);
  const [handle] = useState(() => delayRender('fuente canvas'));
  useEffect(() => {
    cargarBricolage('normal', { weights: ['800'], subsets: ['latin'] }).waitUntilDone()
      .then(() => document.fonts.load(`800 80px "${TIPO.display}"`)).then(() => { setLista(true); continueRender(handle); }).catch((e) => cancelRender(e));
  }, [handle]);
  return lista;
};

/** Hash determinista 0..1 (nada de Math.random). */
const hash = (n: number) => {
  let x = (n * 374761393 + 668265263) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const rgba = (hex: string, a: number) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`; };
const mezcla = (hex: string, otro: string, u: number) => {
  const a = rgb(hex), b = rgb(otro);
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * u)).join(',')})`;
};

/** Historia de cada ladrillo, precalculada una vez a partir de los eventos. */
type Historia = {
  golpes: { f: number; vida: number }[];
  /** Cuadro en que se rompe (por golpe) o se desmorona (con la capa); null = no cae en el video. */
  muere: number | null;
  porGolpe: boolean;
  /** Dirección de salida de los fragmentos (unitaria) y fuerza. */
  fuerza: number;
};

type Precalc = {
  hist: Historia[][];
  cruces: { f: number; capa: number }[];
  rompes: { f: number; x: number; y: number }[];
  escape: { f: number; x: number; y: number } | null;
  golpesF: { f: number; capa: number; x: number; y: number }[];
};

const precalcular = (sim: SimRompe): Precalc => {
  const hist: Historia[][] = sim.capas.map((c) => Array.from({ length: c.n }, () => ({ golpes: [], muere: null, porGolpe: false, fuerza: 1 })));
  const cruces: Precalc['cruces'] = [];
  const rompes: Precalc['rompes'] = [];
  const golpesF: Precalc['golpesF'] = [];
  let escape: Precalc['escape'] = null;
  for (const [f100, tipo, capa, i, vida, x, y] of sim.eventos) {
    const f = f100 / 100;
    if (tipo === EV.golpe) { hist[capa][i].golpes.push({ f, vida }); golpesF.push({ f, capa, x, y }); }
    else if (tipo === EV.rompe) {
      const h = hist[capa][i];
      h.golpes.push({ f, vida: 0 }); h.muere = f; h.porGolpe = true; h.fuerza = 1;
      rompes.push({ f, x, y }); golpesF.push({ f, capa, x, y });
    } else if (tipo === EV.escape) escape = { f, x, y };
    else if (tipo === EV.cruce) {
      cruces.push({ f, capa });
      // Los ladrillos que quedaban en pie se desmoronan en ola, desde donde está la bola.
      const c = sim.capas[capa];
      const angBola = Math.atan2(y - sim.centro[1], x - sim.centro[0]);
      const ang = c.a0 / 1000 + (c.w / 1000) * ((f + sim.preroll) / sim.fps);
      hist[capa].forEach((h, k) => {
        if (h.muere !== null && h.muere <= f) return;
        const medio = ang + ((k + 0.5) * 2 * Math.PI) / c.n;
        let d = Math.abs(((medio - angBola) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
        const final = tipo === EV.cruce && escape && Math.abs(escape.f - f) < 0.01;
        h.muere = f + (final ? d * 2.5 : d * 4.5);
        h.porGolpe = false;
        h.fuerza = final ? 3.2 : 1.2;
      });
    }
  }
  return { hist, cruces, rompes, escape, golpesF };
};

/** Vida del ladrillo en el cuadro f (y cuadros desde el último golpe). */
const estadoLadrillo = (h: Historia, vidaIni: number, f: number) => {
  let vida = vidaIni, desde = 1e9;
  for (const g of h.golpes) { if (g.f > f) break; vida = g.vida; desde = f - g.f; }
  return { vida, desde };
};

/** Trazo de un ladrillo (sector de corona). */
const sector = (ctx: CanvasRenderingContext2D, cx: number, cy: number, rin: number, rout: number, a0: number, a1: number, junta: number) => {
  const completo = a1 - a0 >= 2 * Math.PI - 1e-6;
  ctx.beginPath();
  if (completo) {
    ctx.arc(cx, cy, rout - junta, 0, 2 * Math.PI);
    ctx.moveTo(cx + rin + junta, cy);
    ctx.arc(cx, cy, rin + junta, 0, 2 * Math.PI, true);
    return;
  }
  const di = junta / (rin + junta), de = junta / (rout - junta);
  ctx.arc(cx, cy, rout - junta, a0 + de, a1 - de);
  ctx.arc(cx, cy, rin + junta, a1 - di, a0 + di, true);
  ctx.closePath();
};

const dibujar = (ctx: CanvasRenderingContext2D, sim: SimRompe, pre: Precalc, f: number, texto: string) => {
  const [cx0, cy0] = sim.centro;
  const K = sim.capas.length;
  const fps = sim.fps;
  const tAng = (fr: number) => (fr + sim.preroll) / fps;
  const nivel = Math.min(K - 1, pre.cruces.filter((c) => c.f <= f && !(pre.escape && c.f >= pre.escape.f - 0.01)).length);
  const escapo = pre.escape && f >= pre.escape.f;

  // Sacudón (sin estado): suma de golpes recientes amortiguados.
  let sx = 0, sy = 0;
  const sacude = (f0: number, amp: number, semilla: number) => {
    const dt = (f - f0) / fps;
    if (dt < 0 || dt > 0.6) return;
    const a = amp * Math.exp(-dt / 0.11);
    sx += a * Math.sin(dt * 70 + semilla); sy += a * Math.cos(dt * 83 + semilla * 1.7);
  };
  for (const r of pre.rompes) sacude(r.f, 7, r.f);
  for (const c of pre.cruces) sacude(c.f, 16, c.f * 0.3);
  if (pre.escape) sacude(pre.escape.f, 38, 5);
  const cx = cx0 + sx, cy = cy0 + sy;

  // Fondo.
  ctx.fillStyle = PALETA.fondo;
  ctx.fillRect(0, 0, W, H);
  const viñ = ctx.createRadialGradient(cx0, cy0, 200, cx0, cy0, 1150);
  viñ.addColorStop(0, '#15152a');
  viñ.addColorStop(1, '#06060c');
  ctx.fillStyle = viñ;
  ctx.fillRect(0, 0, W, H);

  // Interior ganado: se tiñe del color de la última capa rota.
  if (nivel > 0 && !escapo) {
    const col = sim.colores[nivel - 1];
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, sim.radios[nivel]);
    g.addColorStop(0, rgba(col, 0.05));
    g.addColorStop(1, rgba(col, 0.22));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, sim.radios[nivel], 0, 2 * Math.PI); ctx.fill();
  }

  // Ladrillos vivos.
  const tamNum = (k: number) => {
    const c = sim.capas[k];
    const grosor = sim.radios[k + 1] - sim.radios[k];
    const arco = (2 * Math.PI * (sim.radios[k] + grosor / 2)) / c.n;
    // 2026-12-01: números más grandes (antes min(grosor·0,86, arco·0,5, 62) → en el celular se leían chicos).
    return Math.min(grosor * 1.0, arco * 0.55, 86);
  };
  // 2026-12-14: ancho máximo del número según su ladrillo (antes no había: "1024" se montaba en los anillos vecinos y se cortaba en el borde).
  const anchoNum = (k: number) => {
    const c = sim.capas[k];
    const grosor = sim.radios[k + 1] - sim.radios[k];
    const arco = (2 * Math.PI * (sim.radios[k] + grosor / 2)) / c.n;
    return Math.min(grosor * 1.7, arco * 0.8);
  };
  const numeros: { x: number; y: number; txt: string; tam: number; ancho: number; pop: number }[] = [];
  for (let k = 0; k < K; k++) {
    const c = sim.capas[k];
    const rin = sim.radios[k], rout = sim.radios[k + 1];
    const ang = c.a0 / 1000 + (c.w / 1000) * tAng(f);
    const col = sim.colores[k];
    for (let i = 0; i < c.n; i++) {
      const h = pre.hist[k][i];
      if (h.muere !== null && h.muere <= f) continue;
      const { vida, desde } = estadoLadrillo(h, c.vida, f);
      const a0 = ang + (i * 2 * Math.PI) / c.n, a1 = ang + ((i + 1) * 2 * Math.PI) / c.n;
      const flash = desde < 8 ? 1 - desde / 8 : 0;
      const dano = 1 - vida / c.vida;
      // Relleno: color de la capa, más oscuro a medida que pierde vida, blanco en el golpe.
      sector(ctx, cx, cy, rin, rout, a0, a1, 2.5);
      const base = mezcla(col, '#000000', 0.42 + 0.25 * dano);
      ctx.fillStyle = flash > 0 ? mezcla(col, '#ffffff', 0.35 + 0.65 * flash) : base;
      ctx.fill('evenodd');
      ctx.lineWidth = 5;
      ctx.strokeStyle = flash > 0 ? '#ffffff' : col;
      ctx.shadowColor = col; ctx.shadowBlur = 14 + 30 * flash;
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Grietas: más cuanto menos vida (dibujadas dentro del ladrillo).
      const nGrietas = Math.floor(dano * 7 + 0.001);
      if (nGrietas > 0) {
        ctx.save();
        sector(ctx, cx, cy, rin, rout, a0, a1, 2.5); ctx.clip('evenodd');
        ctx.strokeStyle = `rgba(255,255,255,${0.55 + 0.3 * flash})`;
        ctx.lineWidth = 2.2;
        for (let gI = 0; gI < nGrietas; gI++) {
          const s = k * 1000 + i * 37 + gI * 7;
          let u = hash(s), r = rin + (rout - rin) * (0.15 + 0.7 * hash(s + 1));
          ctx.beginPath();
          let px = cx + r * Math.cos(a0 + (a1 - a0) * u), py = cy + r * Math.sin(a0 + (a1 - a0) * u);
          ctx.moveTo(px, py);
          for (let seg = 0; seg < 4; seg++) {
            const dir = hash(s + 10 + seg) * 2 * Math.PI;
            const largo = 14 + 22 * hash(s + 20 + seg);
            px += largo * Math.cos(dir); py += largo * Math.sin(dir);
            ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
      const am = (a0 + a1) / 2, rm = (rin + rout) / 2;
      const completo = c.n === 1;
      const pop = desde < 10 ? 1 - desde / 10 : 0;
      if (completo) {
        // Anillo entero: el número se repite en 4 puntos para leerse desde cualquier lado.
        for (let q = 0; q < 4; q++) numeros.push({ x: cx + rm * Math.cos(ang + (q * Math.PI) / 2 + Math.PI / 4), y: cy + rm * Math.sin(ang + (q * Math.PI) / 2 + Math.PI / 4), txt: String(vida), tam: tamNum(k), ancho: anchoNum(k), pop });
      } else numeros.push({ x: cx + rm * Math.cos(am), y: cy + rm * Math.sin(am), txt: String(vida), tam: tamNum(k), ancho: anchoNum(k), pop });
    }
  }
  // Números encima de todos los ladrillos.
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const MARGEN = 14;
  for (const n of numeros) {
    // Letra adaptativa al número de dígitos: el ancho (con contorno) no pasa del máximo del ladrillo.
    ctx.font = `800 ${n.tam.toFixed(1)}px "${TIPO.display}"`;
    const anchoRel = (ctx.measureText(n.txt).width + n.tam * 0.16) / n.tam;
    let tam = Math.min(n.tam, n.ancho / anchoRel) * (1 + 0.35 * n.pop);
    // Nunca toca el borde del lienzo: primero se achica (hasta 85 %), luego se corre hacia adentro.
    const libre = Math.min(n.x, W - n.x) - MARGEN;
    if ((tam * anchoRel) / 2 > libre) tam = Math.max(tam * 0.85, (2 * libre) / anchoRel);
    const medio = (tam * anchoRel) / 2;
    const x = Math.min(W - MARGEN - medio, Math.max(MARGEN + medio, n.x));
    ctx.font = `800 ${tam.toFixed(1)}px "${TIPO.display}"`;
    ctx.lineWidth = Math.max(4, tam * 0.16); ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineJoin = 'round';
    ctx.strokeText(n.txt, x, n.y + tam * 0.04);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(n.txt, x, n.y + tam * 0.04);
  }

  // Fragmentos de cada ladrillo caído (física simple, sin estado: posición = p0 + v·t + ½·g·t²).
  const VIDA_FRAG = 1.5, G = 1500;
  for (let k = 0; k < K; k++) {
    const c = sim.capas[k];
    const rin = sim.radios[k], rout = sim.radios[k + 1];
    const col = sim.colores[k];
    for (let i = 0; i < c.n; i++) {
      const h = pre.hist[k][i];
      if (h.muere === null || h.muere > f) continue;
      const t = (f - h.muere) / fps;
      if (t > VIDA_FRAG) continue;
      const angM = c.a0 / 1000 + (c.w / 1000) * tAng(h.muere);
      const a0 = angM + (i * 2 * Math.PI) / c.n, a1 = angM + ((i + 1) * 2 * Math.PI) / c.n;
      const final = h.fuerza > 3;
      const nFr = Math.round(Math.min(22, 6 + ((a1 - a0) * (rin + rout)) / 2 / 16) * (final ? 2 : 1));
      for (let j = 0; j < nFr; j++) {
        const s = k * 10007 + i * 101 + j * 13;
        const u = hash(s), w = hash(s + 1);
        const am = a0 + (a1 - a0) * u, r0 = rin + (rout - rin) * w;
        const vr = (h.porGolpe ? 380 : 260) * h.fuerza * (0.5 + hash(s + 2));
        const vt = (hash(s + 3) - 0.5) * 520 * h.fuerza;
        const vx = vr * Math.cos(am) - vt * Math.sin(am), vy = vr * Math.sin(am) + vt * Math.cos(am);
        const x = cx0 + r0 * Math.cos(am) + vx * t;
        const y = cy0 + r0 * Math.sin(am) + vy * t + 0.5 * G * t * t;
        const tam = (8 + 16 * hash(s + 4)) * (1 - 0.35 * t / VIDA_FRAG) * (final ? 1.8 : 1);
        const rot = hash(s + 5) * 6.28 + (hash(s + 6) - 0.5) * 18 * t;
        const alfa = t < VIDA_FRAG * 0.55 ? 1 : 1 - (t - VIDA_FRAG * 0.55) / (VIDA_FRAG * 0.45);
        ctx.save();
        ctx.translate(x, y); ctx.rotate(rot);
        ctx.fillStyle = t < 0.06 ? '#ffffff' : rgba(final ? sim.colores[j % K] : col, alfa);
        ctx.beginPath();
        ctx.moveTo(-tam * 0.6, -tam * 0.4); ctx.lineTo(tam * 0.7, -tam * 0.2); ctx.lineTo(tam * 0.1, tam * 0.6);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  }

  // Ondas: capa atravesada y escape.
  for (const cr of pre.cruces) {
    const t = (f - cr.f) / fps;
    if (t < 0 || t > 0.55) continue;
    const r = sim.radios[cr.capa + 1] + 320 * Math.sqrt(t / 0.55);
    ctx.strokeStyle = rgba(sim.colores[cr.capa], 0.85 * (1 - t / 0.55));
    ctx.lineWidth = 14 * (1 - t / 0.55) + 2;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.stroke();
  }

  // Remate (debajo de la bola): fondo que se enciende con el color de la bola + onda blanca que llena la
  // pantalla + estallido arcoíris. El video corta DENTRO del destello (≈ 0,4 s después de la rotura).
  if (pre.escape) {
    const t = (f - pre.escape.f) / fps;
    if (t >= 0) {
      const brillo = Math.max(0.35, 0.85 - 1.2 * t);
      const fondo = ctx.createRadialGradient(pre.escape.x, pre.escape.y, 0, pre.escape.x, pre.escape.y, 1500);
      fondo.addColorStop(0, `rgba(255,255,255,${brillo})`);
      fondo.addColorStop(0.35, rgba(sim.colores[K - 1], brillo * 0.9));
      fondo.addColorStop(1, rgba(sim.colores[Math.max(0, K - 3)], brillo * 0.55));
      ctx.fillStyle = fondo; ctx.fillRect(0, 0, W, H);
      for (let o = 0; o < 3; o++) {
        const to = t - o * 0.08;
        if (to < 0) continue;
        const r = 60 + 2200 * Math.sqrt(to / 0.6);
        ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, 0.95 - to * 1.2)})`;
        ctx.lineWidth = 60 - 15 * o;
        ctx.beginPath(); ctx.arc(pre.escape.x, pre.escape.y, r, 0, 2 * Math.PI); ctx.stroke();
      }
      for (let j = 0; j < 110; j++) {
        const a = hash(9000 + j) * 2 * Math.PI, v = 600 + 1700 * hash(9100 + j);
        const px = pre.escape.x + Math.cos(a) * v * t, py = pre.escape.y + Math.sin(a) * v * t + 0.5 * 900 * t * t;
        const tam = 18 + 34 * hash(9200 + j);
        ctx.save(); ctx.translate(px, py); ctx.rotate(hash(9300 + j) * 6.28 + 10 * t);
        ctx.fillStyle = sim.colores[j % K];
        ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-tam * 0.6, -tam * 0.4); ctx.lineTo(tam * 0.7, -tam * 0.2); ctx.lineTo(tam * 0.1, tam * 0.6); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Bola: estela (posiciones de los cuadros anteriores) + halo + núcleo.
  const idx = f + sim.preroll;
  const nPos = sim.pos.length / 2;
  const P = (j: number) => { const q = Math.max(0, Math.min(nPos - 1, j)); return [sim.pos[2 * q], sim.pos[2 * q + 1]]; };
  const rb = sim.radiosBola[nivel] * (escapo ? 1.5 : 1);
  const colBola = sim.colores[nivel];
  // Estela como UNA cinta que se afina (un solo relleno: sin "cuentas" por solapamiento).
  const LARGO = 9;
  const pts: number[][] = [];
  for (let j = LARGO; j >= 0; j--) if (idx - j >= 0) { const [ax, ay] = P(idx - j); pts.push([ax + sx, ay + sy]); }
  const cinta = (anchoMax: number, color: string) => {
    if (pts.length < 2) return;
    const izq: number[][] = [], der: number[][] = [];
    pts.forEach((p, n) => {
      const q = pts[Math.min(pts.length - 1, n + 1)], o = pts[Math.max(0, n - 1)];
      let tx = q[0] - o[0], ty = q[1] - o[1];
      const m = Math.hypot(tx, ty) || 1; tx /= m; ty /= m;
      const w = anchoMax * (n / (pts.length - 1));
      izq.push([p[0] - ty * w, p[1] + tx * w]); der.push([p[0] + ty * w, p[1] - tx * w]);
    });
    ctx.beginPath();
    ctx.moveTo(izq[0][0], izq[0][1]);
    for (const p of izq) ctx.lineTo(p[0], p[1]);
    for (let n = der.length - 1; n >= 0; n--) ctx.lineTo(der[n][0], der[n][1]);
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
  };
  cinta(rb * 0.95, rgba(colBola, 0.45));
  cinta(rb * 0.5, rgba('#ffffff', 0.35));
  const [bx, by] = P(idx);
  const x = bx + sx, y = by + sy;
  if (x > -200 && x < W + 200 && y > -200 && y < H + 200) {
    // Pulso de la bola en cada golpe.
    let ultimo = 1e9;
    for (const gF of pre.golpesF) { if (gF.f > f) break; ultimo = f - gF.f; }
    const pulso = ultimo < 6 ? 1 - ultimo / 6 : 0;
    const halo = ctx.createRadialGradient(x, y, rb * 0.6, x, y, rb * (2.8 + 1.2 * pulso));
    halo.addColorStop(0, rgba(colBola, 0.75));
    halo.addColorStop(1, rgba(colBola, 0));
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(x, y, rb * (2.8 + 1.2 * pulso), 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, y, rb * (1 + 0.12 * pulso), 0, 2 * Math.PI); ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = colBola;
    ctx.beginPath(); ctx.arc(x, y, rb * (1 + 0.12 * pulso) - 3, 0, 2 * Math.PI); ctx.stroke();
  }

  // Capas que quedan (fila de anillos abajo, sin texto).
  const paso = 50, x0 = W / 2 - ((K - 1) * paso) / 2;
  for (let k = 0; k < K; k++) {
    const roto = pre.cruces.some((c) => c.capa === k && c.f <= f);
    ctx.beginPath(); ctx.arc(x0 + k * paso, PIPS_Y, 15, 0, 2 * Math.PI);
    if (roto) { ctx.lineWidth = 3; ctx.strokeStyle = rgba(sim.colores[k], 0.3); ctx.stroke(); }
    else { ctx.fillStyle = sim.colores[k]; ctx.shadowColor = sim.colores[k]; ctx.shadowBlur = k === nivel ? 18 : 0; ctx.fill(); ctx.shadowBlur = 0; }
  }

  // Línea de arriba, fija desde el cuadro 0.
  ctx.font = `800 84px "${TIPO.display}"`;
  const ancho = ctx.measureText(texto).width;
  const esc = Math.min(1, 940 / ancho);
  ctx.save();
  ctx.translate(W / 2, TEXTO_Y); ctx.scale(esc, esc);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineJoin = 'round';
  ctx.strokeText(texto, 0, 0);
  ctx.fillStyle = PALETA.tinta;
  ctx.fillText(texto, 0, 0);
  ctx.restore();
};

export const Rompe: React.FC<GuionRompe> = (props) => {
  const frame = useCurrentFrame();
  const sim = useSim(props.id);
  const fuente = useFuente();
  const ref = useRef<HTMLCanvasElement>(null);
  const pre = useMemo(() => (sim ? precalcular(sim) : null), [sim]);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx || !sim || !pre || !fuente) return;
    dibujar(ctx, sim, pre, frame, props.texto.toUpperCase());
  }, [frame, sim, pre, fuente, props.texto]);
  return (
    <AbsoluteFill style={{ backgroundColor: PALETA.fondo }}>
      <canvas ref={ref} width={W} height={H} style={{ width: '100%', height: '100%' }} />
      {sim ? <Audio src={rutaAudio(props.id)} /> : null}
    </AbsoluteFill>
  );
};
