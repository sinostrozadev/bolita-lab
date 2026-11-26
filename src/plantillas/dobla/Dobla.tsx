/**
 * Plantilla "dobla": cada rebote contra la pared duplica la bola hasta llenar el recipiente, que revienta.
 * No calcula física: lee `public/sim/<id>.json` (scripts/simular-dobla.mts) y dibuja cada cuadro SIN ESTADO en un
 * solo <canvas> (todo sale del sim y del número de cuadro: se puede renderizar en cualquier orden).
 * El audio viene de `public/audio/generado/<id>.wav`.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame,
  type CalculateMetadataFunction,
} from 'remotion';
import { FORMATO, PALETA, TIPO } from '../../marca/tokens';
import { cargarFuentes } from '../../marca/fuentes';
import type { GuionDobla, SimDobla } from './guion';

const rutaSim = (id: string) => staticFile(`sim/${id}.json`);
const rutaAudio = (id: string) => staticFile(`audio/generado/${id}.wav`);

/** Colores por generación (cada generación un color: se ve la exponencial). */
const PALETAS: Record<string, string[]> = {
  arcoiris: ['#FFE23D', '#FF8A3D', '#FF4D5B', '#FF3DCA', '#9D5CFF', '#3D8BFF', '#2EF2FF', '#3DFF8F', '#C8FF3D', '#FFE23D', '#FF8A3D', '#FF4D5B', '#FF3DCA'],
  fuego: ['#FFF6D5', '#FFE23D', '#FFC23D', '#FF9A3D', '#FF6A3D', '#FF4D5B', '#E8336B', '#C22A7A', '#FF8A3D', '#FFE23D', '#FFF6D5'],
  hielo: ['#F0FFFF', '#BFF6FF', '#2EF2FF', '#3DC8FF', '#3D8BFF', '#6A6BFF', '#9D5CFF', '#C8A8FF', '#2EF2FF', '#F0FFFF'],
  neon: ['#C8FF3D', '#2EF2FF', '#FF3DCA', '#FFE23D', '#9D5CFF', '#FF8A3D', '#3DFF8F', '#FF4D5B', '#3D8BFF'],
};

export const calcularMetadataDobla: CalculateMetadataFunction<GuionDobla> = async ({ props }) => {
  if (props.duracionFrames) return { durationInFrames: props.duracionFrames };
  const res = await fetch(rutaSim(props.id));
  if (!res.ok) throw new Error(`no existe el sim de "${props.id}": corre scripts/preparar-dobla.mts primero`);
  const sim = (await res.json()) as SimDobla;
  return { durationInFrames: sim.duracionFrames, props: { ...props, duracionFrames: sim.duracionFrames } };
};

const useSim = (id: string) => {
  const [sim, setSim] = useState<SimDobla | null>(null);
  const [handle] = useState(() => delayRender(`cargar sim ${id}`, { timeoutInMilliseconds: 120000 }));
  useEffect(() => {
    let vivo = true;
    fetch(rutaSim(id))
      .then((r) => { if (!r.ok) throw new Error(`sim no encontrado: ${id}`); return r.json(); })
      .then((s: SimDobla) => { if (vivo) { setSim(s); continueRender(handle); } })
      .catch((e) => cancelRender(e));
    return () => { vivo = false; };
  }, [id, handle]);
  return sim;
};

/** Hash determinista (nada de Math.random). */
const hash = (n: number) => {
  let x = (n * 374761393 + 668265263) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

/** Decodifica las posiciones de un cuadro (Int16 LE, ×2). */
const posiciones = (sim: SimDobla, f: number): Int16Array => {
  const b64 = sim.pos[Math.max(0, Math.min(sim.pos.length - 1, f))];
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer);
};

const mezclarHex = (a: string, b: string, t: number) => {
  const pa = [1, 3, 5].map((k) => parseInt(a.slice(k, k + 2), 16));
  const pb = [1, 3, 5].map((k) => parseInt(b.slice(k, k + 2), 16));
  const c = pa.map((v, k) => Math.round(v + (pb[k] - v) * Math.max(0, Math.min(1, t))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

/** Contorno del recipiente (círculo o polígono regular con un lado abajo) a radio `r`. */
const trazarRecipiente = (ctx: CanvasRenderingContext2D, sim: SimDobla, r: number, dx = 0, dy = 0) => {
  const { cx, cy, lados } = sim.recipiente;
  ctx.beginPath();
  if (!lados) { ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2); return; }
  for (let k = 0; k < lados; k++) {
    const a = Math.PI / 2 + Math.PI / lados + (k * 2 * Math.PI) / lados;
    const px = cx + dx + r * Math.cos(a), py = cy + dy + r * Math.sin(a);
    if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
};

/** Punto del contorno en el ángulo `a` (para los trozos del estallido). */
const puntoContorno = (sim: SimDobla, a: number, r: number) => {
  const { cx, cy, lados } = sim.recipiente;
  if (!lados) return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  // Intersección del rayo con el polígono: distancia = apotema / cos(a − normal más cercana).
  const apo = r * Math.cos(Math.PI / lados);
  const paso = (2 * Math.PI) / lados;
  const rel = a - Math.PI / 2;
  const k = Math.round(rel / paso);
  const d = apo / Math.cos(rel - k * paso);
  return [cx + d * Math.cos(a), cy + d * Math.sin(a)];
};

const Lienzo: React.FC<{ sim: SimDobla; frame: number; colores: string[] }> = ({ sim, frame, colores }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  // Generación de cada bola por cuadro: se reconstruye aplicando las divisiones anteriores (sin estado).
  const gens = useMemo(() => {
    const g = new Int32Array(sim.nacimiento.length);
    for (const [fr, i, j, gn] of sim.splits) { if (fr >= frame) break; g[i] = gn; g[j] = gn; }
    return g;
  }, [sim, frame]);

  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const W = FORMATO.ancho, H = FORMATO.alto;
    const { cx, cy, r: R, grosor } = sim.recipiente;
    const fE = sim.frameEstallido;
    const estallo = fE >= 0 && frame >= fE;
    const tras = estallo ? frame - fE : -1;
    const lleno = Math.min(1, sim.llenado[Math.min(frame, sim.llenado.length - 1)] / sim.llenadoMeta);
    ctx.clearRect(0, 0, W, H);

    // Interior del recipiente: un poco más claro que el fondo (el recipiente es "objeto" desde el cuadro 0).
    if (!estallo) {
      const g = ctx.createRadialGradient(cx, cy - R * 0.4, R * 0.1, cx, cy, R * 1.05);
      g.addColorStop(0, '#1E1E3A');
      g.addColorStop(1, '#121224');
      trazarRecipiente(ctx, sim, R);
      ctx.fillStyle = g;
      ctx.fill();
    }

    const p = posiciones(sim, frame);
    const n = p.length / 2;
    const radio = (i: number) => sim.radios[gens[i]] ?? sim.radios[sim.radios.length - 1];

    // Estela del arranque (pocas bolas): posiciones anteriores, extrapoladas hacia atrás en los primeros cuadros.
    if (n <= 16 && !estallo) {
      const p1 = posiciones(sim, 1);
      for (let k = 6; k >= 1; k--) {
        const fa = frame - k * 2;
        const pa = fa >= 0 ? posiciones(sim, fa) : null;
        for (let i = 0; i < n; i++) {
          let px: number, py: number;
          if (pa && i < pa.length / 2) { px = pa[2 * i] / 2; py = pa[2 * i + 1] / 2; }
          else if (i === 0 && frame < 12) { px = p[0] / 2 - ((p1[0] - p[0]) / 2) * k * 2; py = p[1] / 2 - ((p1[1] - p[1]) / 2) * k * 2; }
          else continue;
          ctx.globalAlpha = 0.16 * (1 - k / 7);
          ctx.fillStyle = colores[Math.min(gens[i], colores.length - 1)];
          ctx.beginPath(); ctx.arc(px, py, radio(i) * (1 - k * 0.06), 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    // Bolas
    const brillo = n < 120;
    for (let i = 0; i < n; i++) {
      const x = p[2 * i] / 2, y = p[2 * i + 1] / 2, r = radio(i);
      if (x < -r || x > W + r || y < -r || y > H + r) continue;
      const col = colores[Math.min(gens[i], colores.length - 1)];
      if (brillo) { ctx.shadowColor = col; ctx.shadowBlur = Math.min(40, r * 0.7); }
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      if (brillo) ctx.shadowBlur = 0;
      if (r >= 12) {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath(); ctx.arc(x - r * 0.32, y - r * 0.32, r * 0.3, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.shadowBlur = 0;

    // Destello de cada división reciente (anillo que se expande); solo mientras son pocas, si no es ruido.
    if (!estallo) {
      for (let s = sim.splits.length - 1; s >= 0; s--) {
        const [fr, , j, gn] = sim.splits[s];
        if (fr >= frame) continue;
        const edad = frame - fr;
        if (edad > 14) break;
        if (j > 200) continue;
        if (j >= n) continue;
        const x = p[2 * j] / 2, y = p[2 * j + 1] / 2;
        const k = edad / 14;
        ctx.strokeStyle = colores[Math.min(gn, colores.length - 1)];
        ctx.globalAlpha = (1 - k) * (j < 16 ? 0.9 : 0.5);
        ctx.lineWidth = j < 16 ? 6 : 3;
        ctx.beginPath(); ctx.arc(x, y, sim.radios[gn] * (1.1 + 1.8 * k), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Pared: color de calma → naranja → rojo con el llenado; tiembla y se raja al final.
    if (!estallo) {
      const tension = Math.max(0, (lleno - 0.7) / 0.3);
      const amp = tension * tension * 7;
      const dx = amp * (hash(frame * 7 + 1) - 0.5) * 2, dy = amp * (hash(frame * 7 + 2) - 0.5) * 2;
      const col = lleno < 0.6 ? mezclarHex('#E8E8FF', '#FFE23D', lleno / 0.6) : mezclarHex('#FFE23D', '#FF3B3B', (lleno - 0.6) / 0.4);
      const rr = R + grosor / 2;
      ctx.save();
      ctx.shadowColor = col; ctx.shadowBlur = 18 + 30 * tension;
      ctx.strokeStyle = col; ctx.lineWidth = grosor;
      trazarRecipiente(ctx, sim, rr, dx, dy); ctx.stroke();
      ctx.restore();
      // Grietas: aparecen desde el 80 % del llenado, cada vez más.
      const grietas = Math.floor(Math.max(0, (lleno - 0.8) / 0.2) * 14);
      ctx.strokeStyle = '#0B0B12'; ctx.lineWidth = 4;
      for (let k = 0; k < grietas; k++) {
        const a = hash(k * 31 + 5) * Math.PI * 2;
        const [px, py] = puntoContorno(sim, a, rr);
        ctx.beginPath(); ctx.moveTo(px + dx, py + dy);
        let qx = px, qy = py;
        for (let z = 0; z < 3; z++) {
          const aa = a + (hash(k * 97 + z) - 0.5) * 1.6;
          qx += Math.cos(aa) * 9; qy += Math.sin(aa) * 9;
          ctx.lineTo(qx + dx, qy + dy);
        }
        ctx.stroke();
      }
    } else {
      // Trozos de la pared volando hacia afuera.
      const t = tras / 60;
      const trozos = 28;
      const rr = R + grosor / 2;
      ctx.save();
      ctx.lineCap = 'round';
      for (let k = 0; k < trozos; k++) {
        const a0 = (k / trozos) * Math.PI * 2, a1 = ((k + 1) / trozos) * Math.PI * 2;
        const am = (a0 + a1) / 2;
        const v = 900 + 900 * hash(k * 13 + 3);
        const desp = v * t, giro = (hash(k * 17 + 9) - 0.5) * 6 * t;
        const [mx, my] = puntoContorno(sim, am, rr);
        const ox = Math.cos(am) * desp, oy = Math.sin(am) * desp + 600 * t * t;
        ctx.save();
        ctx.translate(mx + ox, my + oy); ctx.rotate(giro);
        ctx.strokeStyle = '#FF3B3B'; ctx.lineWidth = grosor; ctx.globalAlpha = Math.max(0, 1 - t * 0.9);
        ctx.shadowColor = '#FF3B3B'; ctx.shadowBlur = 20;
        const [ax, ay] = puntoContorno(sim, a0, rr), [bx, by] = puntoContorno(sim, a1, rr);
        ctx.beginPath(); ctx.moveTo(ax - mx, ay - my); ctx.lineTo(bx - mx, by - my); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      // Destello blanco del estallido.
      if (tras < 10) {
        ctx.fillStyle = `rgba(255,255,255,${0.55 * (1 - tras / 10)})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }, [sim, frame, gens, colores]);

  return <canvas ref={ref} width={FORMATO.ancho} height={FORMATO.alto} style={{ position: 'absolute', inset: 0 }} />;
};

/** Contador grande con "pop" cada vez que cruza una potencia de 2 (o de 3). */
const Contador: React.FC<{ sim: SimDobla; frame: number; colores: string[]; base: number }> = ({ sim, frame, colores, base }) => {
  const n = useMemo(() => posiciones(sim, frame).length / 2, [sim, frame]);
  // Último cuadro en que n cruzó una potencia de la base.
  const ultimoSalto = useMemo(() => {
    const nivel = (v: number) => Math.floor(Math.log(v) / Math.log(base) + 1e-9);
    const actual = nivel(n);
    for (let f = frame; f > 0; f--) {
      const m = posiciones(sim, f - 1).length / 2;
      if (nivel(m) < actual) return f;
      if (frame - f > 40) break;
    }
    return -999;
  }, [sim, frame, n, base]);
  const edad = frame - ultimoSalto;
  const pop = edad >= 0 && edad < 14 ? 1 + 0.28 * Math.sin((edad / 14) * Math.PI) * (1 - edad / 14) * 2 : 1;
  const ultimoSplit = (() => { for (let s = sim.splits.length - 1; s >= 0; s--) if (sim.splits[s][0] < frame) return sim.splits[s]; return null; })();
  const col = ultimoSplit ? colores[Math.min(ultimoSplit[3], colores.length - 1)] : colores[0];
  const lleno = Math.min(1, sim.llenado[Math.min(frame, sim.llenado.length - 1)] / sim.llenadoMeta);
  const estallo = sim.frameEstallido >= 0 && frame >= sim.frameEstallido;
  const pct = estallo ? 100 : Math.min(99, Math.floor(lleno * 100));
  const xDos = edad >= 0 && edad < 24 && n < 5000;
  const barraCol = lleno < 0.6 ? mezclarHex('#3DFF8F', '#FFE23D', lleno / 0.6) : mezclarHex('#FFE23D', '#FF3B3B', (lleno - 0.6) / 0.4);
  const BARRA_W = 640;
  return (
    <>
      <div style={{
        position: 'absolute', left: 0, right: 0, top: 292, height: 190, display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <div style={{
          fontFamily: TIPO.display, fontWeight: 800, fontSize: 190, lineHeight: 1, color: '#FFFFFF',
          transform: `scale(${pop})`, textShadow: `0 0 28px ${col}, 0 0 6px ${col}, 0 6px 0 rgba(0,0,0,0.5)`,
          fontVariantNumeric: 'tabular-nums', letterSpacing: -4,
        }}>
          {n.toLocaleString('en-US')}
        </div>
        {xDos ? (
          <div style={{
            position: 'absolute', left: 540 + 60 + String(n).length * 56, top: 20, fontFamily: TIPO.display, fontWeight: 800, fontSize: 70,
            color: col, opacity: 1 - edad / 24, transform: `translateY(${-edad * 1.5}px) rotate(-8deg)`, textShadow: '0 4px 0 rgba(0,0,0,0.6)',
          }}>
            {base === 3 ? '×3' : '×2'}
          </div>
        ) : null}
      </div>
      {/* Barra de llenado */}
      <div style={{ position: 'absolute', left: 540 - BARRA_W / 2, top: 492, width: BARRA_W, height: 26, borderRadius: 13, background: '#22223A', overflow: 'hidden', border: '3px solid #3A3A5C' }}>
        <div style={{ width: `${Math.min(1, lleno) * 100}%`, height: '100%', background: barraCol, boxShadow: `0 0 18px ${barraCol}` }} />
      </div>
      <div style={{
        position: 'absolute', left: 540 + BARRA_W / 2 + 14, top: 482, fontFamily: TIPO.texto, fontWeight: 800, fontSize: 40, color: barraCol,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {pct}%
      </div>
    </>
  );
};

const Gancho: React.FC<{ texto: string }> = ({ texto }) => {
  // "×2" / "×3" resaltado en amarillo.
  const partes = texto.split(/(×\d)/);
  return (
    <div style={{
      position: 'absolute', left: 60, right: 60, top: FORMATO.seguro.arriba + 4, textAlign: 'center',
      fontFamily: TIPO.display, fontWeight: 800, fontSize: 66, lineHeight: 1.05, color: PALETA.tinta, letterSpacing: -1,
      textShadow: '0 4px 0 rgba(0,0,0,0.55)',
    }}>
      {partes.map((p, i) => (/^×\d$/.test(p) ? <span key={i} style={{ color: PALETA.neon.amarillo }}>{p}</span> : <span key={i}>{p}</span>))}
    </div>
  );
};

export const Dobla: React.FC<GuionDobla> = (props) => {
  cargarFuentes();
  const frame = useCurrentFrame();
  const sim = useSim(props.id);
  const colores = PALETAS[props.paleta ?? 'arcoiris'] ?? PALETAS.arcoiris;
  if (!sim) return <AbsoluteFill style={{ background: PALETA.fondo }} />;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 55%, #15152A 0%, ${PALETA.fondo} 70%)` }}>
      <Lienzo sim={sim} frame={frame} colores={colores} />
      <Contador sim={sim} frame={frame} colores={colores} base={props.regla === 'x3' ? 3 : 2} />
      <Gancho texto={props.gancho} />
      <Audio src={rutaAudio(props.id)} />
    </AbsoluteFill>
  );
};
