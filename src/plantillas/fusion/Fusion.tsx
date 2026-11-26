/**
 * Plantilla "fusion" (tipo 2048): bolas con número; dos iguales que se tocan se funden en una del doble.
 * No calcula física: lee `public/sim/<id>.json` (scripts/simular-fusion.mts) y dibuja cada cuadro en UN canvas,
 * sin estado (todo sale del sim y de los eventos cercanos al cuadro): se puede renderizar cualquier cuadro suelto.
 * Audio: `public/audio/generado/<id>.wav`.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame,
  type CalculateMetadataFunction,
} from 'remotion';
import { FORMATO } from '../../marca/tokens';
import { loadFont } from '@remotion/google-fonts/BricolageGrotesque';
import { valorNivel, type EventoFusion, type GuionFusion, type SimFusion } from './guion';

const W = FORMATO.ancho, H = FORMATO.alto;
/** Fuente de marca para el canvas: se espera a que esté cargada antes de dibujar. */
const FUENTE = loadFont('normal', { weights: ['800'], subsets: ['latin'] });
const FAMILIA = FUENTE.fontFamily;
const ORO = '#FFC83D';
/** Paletas por nivel (sin la meta: la meta es siempre dorada). */
const PALETAS: Record<string, string[]> = {
  neon: ['#FF4D6D', '#FF8A3D', '#FFE23D', '#C8FF3D', '#3DFF8F', '#2EF2FF', '#3D8BFF', '#7A5CFF', '#C45CFF', '#FF3DCA'],
  fuego: ['#FFE6A8', '#FFD23D', '#FFB13D', '#FF8A3D', '#FF5F3D', '#FF3D5A', '#E0306E', '#B82E8A', '#8A2EB8', '#5A2EE0'],
  hielo: ['#E0FBFF', '#A8F4FF', '#6FE8FF', '#2EF2FF', '#2EC4FF', '#3D8BFF', '#5C6BFF', '#7A5CFF', '#9D5CFF', '#C45CFF'],
};
const Y_GANCHO = 262;
const Y_ESCALERA = 352;

const rutaSim = (id: string) => staticFile(`sim/${id}.json`);
const rutaAudio = (id: string) => staticFile(`audio/generado/${id}.wav`);

export const calcularMetadataFusion: CalculateMetadataFunction<GuionFusion> = async ({ props }) => {
  if (props.duracionFrames) return { durationInFrames: props.duracionFrames };
  const res = await fetch(rutaSim(props.id));
  if (!res.ok) throw new Error(`no existe el sim de "${props.id}": corre scripts/preparar-fusion.mts primero`);
  const sim = (await res.json()) as SimFusion;
  return { durationInFrames: sim.duracionFrames, props: { ...props, duracionFrames: sim.duracionFrames } };
};

const useSim = (id: string) => {
  const [sim, setSim] = useState<SimFusion | null>(null);
  const [handle] = useState(() => delayRender(`cargar sim ${id}`));
  useEffect(() => {
    let vivo = true;
    const fuente = FUENTE.waitUntilDone().then(() => document.fonts.load(`800 60px "${FAMILIA}"`));
    Promise.all([fetch(rutaSim(id)).then((r) => { if (!r.ok) throw new Error(`sim no encontrado: ${id}`); return r.json(); }), fuente])
      .then(([s]) => { if (vivo) { setSim(s as SimFusion); continueRender(handle); } })
      .catch((e) => cancelRender(e));
    return () => { vivo = false; };
  }, [id, handle]);
  return sim;
};

const hash = (n: number) => {
  let x = (n * 374761393 + 668265263) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
};
const aclarar = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * f));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};
const easeOut = (u: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);

export const Fusion: React.FC<GuionFusion> = (props) => {
  const frame = useCurrentFrame();
  const sim = useSim(props.id);
  const ref = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv || !sim) return;
    const ctx = cv.getContext('2d')!;
    const f = Math.min(frame, sim.duracionFrames - 1);
    const META = sim.peldanos - 1;
    const pal = PALETAS[props.paleta ?? 'neon'] ?? PALETAS.neon;
    const color = (k: number) => (k >= META ? ORO : pal[Math.min(pal.length - 1, k)]);
    const fila = sim.cuadros[f];
    const maxK = sim.maxNivel[f];
    const tMeta = sim.metaFrame;
    const dm = f - tMeta; // cuadros desde la meta (negativo antes)
    const g = sim.geo;

    // ---- Fondo ----
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#07070D';
    ctx.fillRect(0, 0, W, H);
    const fondo = ctx.createRadialGradient(W / 2, 980, 50, W / 2, 980, 1100);
    fondo.addColorStop(0, rgba(color(maxK), 0.16));
    fondo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fondo;
    ctx.fillRect(0, 0, W, H);

    // Sacudida de cámara breve en fusiones grandes y en la meta (determinista).
    let sx = 0, sy = 0;
    for (const e of sim.eventos) {
      if (e.tipo !== 'fusion' || e.nivel < 6 || e.frame > f || f - e.frame > 12) continue;
      const a = (1 - (f - e.frame) / 12) * (e.nivel - 5) * 2.2 * (e.nivel >= META ? 4 : 1);
      sx += (hash(f * 7 + e.id) - 0.5) * 2 * a; sy += (hash(f * 13 + e.id) - 0.5) * 2 * a;
    }
    ctx.setTransform(1, 0, 0, 1, sx, sy);

    // ---- Recipiente ----
    const cRec = color(maxK);
    const dibujarRecipiente = () => {
      ctx.beginPath();
      if (sim.recipiente === 'circulo') ctx.arc(g.cx, g.cy, g.r, 0, Math.PI * 2);
      else ctx.roundRect(g.x0, g.y0, g.x1 - g.x0, g.y1 - g.y0, 26);
    };
    dibujarRecipiente();
    ctx.fillStyle = rgba(cRec, 0.07);
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = rgba(cRec, 0.95);
    ctx.shadowColor = cRec;
    ctx.shadowBlur = 28;
    dibujarRecipiente();
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Boca de entrada (arriba al centro): una muesca más brillante.
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(g.bocaX - 70, g.bocaY); ctx.lineTo(g.bocaX + 70, g.bocaY);
    ctx.stroke();

    // ---- Eventos cercanos ----
    const recientes: EventoFusion[] = [];
    for (const e of sim.eventos) if (e.frame <= f && f - e.frame <= 40) recientes.push(e);
    const popDe = new Map<number, number>(); // id → escala extra
    for (const e of recientes) {
      if (e.tipo === 'fusion' || e.tipo === 'meta') {
        const d = f - e.frame;
        const amp = e.tipo === 'meta' ? 0.35 : 0.28;
        if (d < 16) popDe.set(e.id, Math.max(popDe.get(e.id) ?? 0, amp * Math.sin((d / 16) * Math.PI) * (1 - d / 22)));
      } else if (e.tipo === 'entra') {
        const d = f - e.frame;
        if (d < 7) popDe.set(e.id, -(1 - easeOut(d / 7)) * 0.9);
      }
    }
    const pos = new Map<number, [number, number, number, number]>();
    for (let i = 0; i < fila.length; i += 5) pos.set(fila[i], [fila[i + 1], fila[i + 2], fila[i + 3], fila[i + 4]]);

    // Ondas de fusión (detrás de las bolas).
    for (const e of recientes) {
      if (e.tipo !== 'fusion') continue;
      const d = f - e.frame;
      const dur = 18 + e.nivel * 2;
      if (d > dur) continue;
      const u = d / dur;
      const r0 = 30 + e.nivel * 8;
      const rr = r0 + easeOut(u) * (90 + e.nivel * 22);
      ctx.lineWidth = 10 * (1 - u) + 2;
      ctx.strokeStyle = rgba(color(e.nivel), 0.85 * (1 - u));
      ctx.beginPath(); ctx.arc(e.x, e.y, rr, 0, Math.PI * 2); ctx.stroke();
    }

    // Fantasmas de absorción: las madres viajan al centro de la hija y se encogen (6 cuadros).
    for (const e of recientes) {
      if (e.tipo !== 'fusion') continue;
      const d = f - e.frame;
      if (d > 6) continue;
      const u = easeOut(d / 6);
      const hija = pos.get(e.id);
      const hx = hija ? hija[0] : e.x, hy = hija ? hija[1] : e.y;
      for (const [px, py, pr] of e.padres) {
        const x = px + (hx - px) * u, y = py + (hy - py) * u, r = pr * (1 - 0.7 * u);
        ctx.fillStyle = rgba(color(e.nivel - 1), 0.8 * (1 - u));
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
    }

    // "Casi": dos bolas del penúltimo nivel vivas a la vez → línea de tensión que late entre ellas.
    if (dm < 0) {
      const pen: [number, number, number][] = [];
      for (const [, [x, y, r, k]] of pos) if (k === META - 1) pen.push([x, y, r]);
      if (pen.length >= 2) {
        const [a, b] = pen;
        const late = 0.5 + 0.5 * Math.sin(f * 0.45);
        ctx.setLineDash([22, 18]);
        ctx.lineDashOffset = -f * 3;
        ctx.lineWidth = 5 + 3 * late;
        ctx.strokeStyle = rgba(ORO, 0.45 + 0.45 * late);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        ctx.setLineDash([]);
        for (const [x, y, r] of [a, b]) {
          ctx.lineWidth = 6;
          ctx.strokeStyle = rgba(ORO, 0.35 + 0.5 * late);
          ctx.beginPath(); ctx.arc(x, y, r + 10 + 8 * late, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }

    // ---- Bolas ----
    const lista = [...pos.entries()].sort((p, q) => p[1][2] - q[1][2]);
    for (const [id, [x, y, r0, k]] of lista) {
      const esc = 1 + (popDe.get(id) ?? 0);
      const r = Math.max(2, r0 * esc);
      const c = color(k);
      // Halo
      ctx.shadowColor = c;
      ctx.shadowBlur = k >= META ? 70 + 20 * Math.sin(f * 0.3) : 18 + k * 2;
      const grad = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      grad.addColorStop(0, aclarar(c, 0.55));
      grad.addColorStop(0.55, c);
      grad.addColorStop(1, rgba(c, 0.85));
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(3, r * 0.06);
      ctx.strokeStyle = aclarar(c, 0.7);
      ctx.stroke();
      // Número
      const txt = String(valorNivel(sim.base, k));
      const fs = Math.min(r * 1.05, (r * 1.62) / (txt.length * 0.6));
      ctx.font = `800 ${fs.toFixed(1)}px "${FAMILIA}"`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(4, fs * 0.16);
      ctx.strokeStyle = 'rgba(10,10,20,0.85)';
      ctx.strokeText(txt, x, y + fs * 0.04);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(txt, x, y + fs * 0.04);
    }

    // Destellos de fusión (encima).
    for (const e of recientes) {
      if (e.tipo !== 'fusion') continue;
      const d = f - e.frame;
      if (d > 8) continue;
      const u = d / 8;
      const rr = 40 + e.nivel * 14;
      const fl = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, rr * (1 + u));
      fl.addColorStop(0, `rgba(255,255,255,${0.9 * (1 - u)})`);
      fl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = fl;
      ctx.beginPath(); ctx.arc(e.x, e.y, rr * (1 + u), 0, Math.PI * 2); ctx.fill();
    }

    // ---- Remate de la meta ----
    if (dm >= 0) {
      const me = sim.eventos.find((e) => e.tipo === 'meta')!;
      const u = dm / 90;
      // Onda expansiva dorada (dos anillos) que barre toda la pantalla.
      for (const [retraso, grosor] of [[0, 34], [8, 16]] as const) {
        const d = dm - retraso;
        if (d < 0) continue;
        const rr = easeOut(d / 50) * 1900;
        ctx.lineWidth = grosor * (1 - Math.min(1, d / 60)) + 2;
        ctx.strokeStyle = rgba(ORO, 0.9 * (1 - Math.min(1, d / 60)));
        ctx.shadowColor = ORO; ctx.shadowBlur = 40;
        ctx.beginPath(); ctx.arc(me.x, me.y, rr, 0, Math.PI * 2); ctx.stroke();
        ctx.shadowBlur = 0;
      }
      // Chispas.
      for (let i = 0; i < 90; i++) {
        const ang = hash(i * 3 + 1) * Math.PI * 2;
        const vel = 500 + hash(i * 3 + 2) * 1500;
        const tt = dm / 60;
        const dist = vel * tt * (1 - 0.35 * tt);
        const x = me.x + Math.cos(ang) * dist, y = me.y + Math.sin(ang) * dist + 300 * tt * tt;
        const a = 1 - Math.min(1, dm / 85);
        ctx.fillStyle = i % 3 === 0 ? rgba('#FFFFFF', a) : rgba(i % 3 === 1 ? ORO : pal[i % pal.length], a);
        ctx.beginPath(); ctx.arc(x, y, 5 + hash(i) * 7, 0, Math.PI * 2); ctx.fill();
      }
      // Brillo que llena la pantalla: pico al nacer, se queda alto hasta el corte.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const brillo = dm < 6 ? 0.75 * (dm / 6) + 0.1 : 0.85 * Math.exp(-(dm - 6) / 18) + 0.12 * u;
      const lg = ctx.createRadialGradient(me.x, me.y, 0, me.x, me.y, 1500);
      lg.addColorStop(0, rgba('#FFF4C8', Math.min(0.9, brillo)));
      lg.addColorStop(0.5, rgba(ORO, Math.min(0.6, brillo * 0.6)));
      lg.addColorStop(1, rgba(ORO, Math.min(0.3, brillo * 0.25)));
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, W, H);
    }

    // ---- Texto y escalera (sin sacudida) ----
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const gancho = props.gancho ?? `Reach ${valorNivel(sim.base, META)}?`;
    ctx.font = `800 70px "${FAMILIA}"`;
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(gancho, W / 2, Y_GANCHO);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(gancho, W / 2, Y_GANCHO);

    // Escalera: un chip por peldaño; los alcanzados encendidos, el actual grande, la meta dorada y vacía.
    const n = sim.peldanos;
    const margen = 62, hueco = 6;
    const ancho = (W - 2 * margen - hueco * (n - 1)) / n;
    let subida = -999; // cuadro en que subió el máximo por última vez
    for (let k = f; k > 0 && f - k < 30; k--) if (sim.maxNivel[k] > sim.maxNivel[k - 1]) { subida = k; break; }
    for (let k = 0; k < n; k++) {
      const x = margen + k * (ancho + hueco) + ancho / 2;
      const alcanzado = k <= maxK;
      const actual = k === maxK;
      const c = color(k);
      let esc = 1;
      if (actual) esc = 1.16 + (f - subida < 20 ? 0.35 * Math.sin(((f - subida) / 20) * Math.PI) : 0);
      const w = ancho * esc, h = 62 * esc;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, Y_ESCALERA - h / 2, w, h, 14);
      if (alcanzado) {
        ctx.shadowColor = c; ctx.shadowBlur = actual ? 30 : 10;
        ctx.fillStyle = c; ctx.fill();
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill();
        ctx.lineWidth = k === n - 1 ? 4 : 2.5;
        ctx.strokeStyle = k === n - 1 ? rgba(ORO, 0.6 + 0.3 * Math.sin(f * 0.2)) : rgba(c, 0.45);
        ctx.stroke();
      }
      const txt = String(valorNivel(sim.base, k));
      const fs = Math.min(36, (w * 0.86) / (txt.length * 0.6)) * (actual ? 1.05 : 1);
      ctx.font = `800 ${fs.toFixed(1)}px "${FAMILIA}"`;
      if (alcanzado) {
        ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(10,10,20,0.75)';
        ctx.strokeText(txt, x, Y_ESCALERA + 2);
        ctx.fillStyle = '#FFFFFF';
      } else ctx.fillStyle = k === n - 1 ? rgba(ORO, 0.9) : rgba(c, 0.6);
      ctx.fillText(txt, x, Y_ESCALERA + 2);
    }
  }, [frame, sim, props.paleta, props.gancho]);

  return (
    <AbsoluteFill style={{ backgroundColor: '#07070D' }}>
      <canvas ref={ref} width={W} height={H} style={{ width: '100%', height: '100%' }} />
      {sim ? <Audio src={rutaAudio(props.id)} /> : null}
    </AbsoluteFill>
  );
};
