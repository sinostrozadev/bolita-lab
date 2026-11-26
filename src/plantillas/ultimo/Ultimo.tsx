/**
 * LARGO 16:9 "LAST ONE STANDING" (1920 × 1080, 30 fps). Lee `public/sim/<id>.json` (scripts/simular-ultimo.mts):
 * por etapa la pista, la cámara (y superior) y las posiciones por cuadro. Todo se dibuja en UN canvas sin estado:
 * el giro de cada bolita se reconstruye sumando su avance horizontal desde el inicio de la etapa (cualquier cuadro
 * se puede renderizar suelto). Encima, en DOM: HUD mínimo ("50 LEFT", "STAGE 1"), pregunta de los primeros 3 s,
 * cartel de eliminación a pantalla completa ("50. CHILE" + bandera grande) y cartel final "WINNER".
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AbsoluteFill, Audio, cancelRender, continueRender, delayRender, interpolate, staticFile, useCurrentFrame,
  type CalculateMetadataFunction,
} from 'remotion';
import { loadFont as cargarBricolage } from '@remotion/google-fonts/BricolageGrotesque';
import { FORMATO_LARGO, TIPO } from '../../marca/tokens';
import type { EtapaUltimo, GuionUltimo, SimUltimo } from './guion';

const W = FORMATO_LARGO.ancho, H = FORMATO_LARGO.alto;
const FUENTE_EMOJI = '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
const SPRITE = 192;
const ROJO = '#FF3B4E';
const ORO = '#FFD34D';

export const calcularMetadataUltimo: CalculateMetadataFunction<GuionUltimo> = async ({ props }) => {
  if (props.duracionFrames) return { durationInFrames: props.duracionFrames };
  const res = await fetch(staticFile(`sim/${props.id}.json`));
  if (!res.ok) throw new Error(`no existe el sim de "${props.id}": corre scripts/preparar-ultimo.mts`);
  const sim = (await res.json()) as SimUltimo;
  return { durationInFrames: sim.duracionFrames, props: { ...props, duracionFrames: sim.duracionFrames } };
};

const useSim = (id: string) => {
  const [sim, setSim] = useState<SimUltimo | null>(null);
  const [handle] = useState(() => delayRender(`cargar sim ${id}`, { timeoutInMilliseconds: 170000 }));
  useEffect(() => {
    let vivo = true;
    fetch(staticFile(`sim/${id}.json`))
      .then((r) => { if (!r.ok) throw new Error(`sim no encontrado: ${id}`); return r.json(); })
      .then((s: SimUltimo) => { if (vivo) { setSim(s); continueRender(handle); } })
      .catch((e) => cancelRender(e));
    return () => { vivo = false; };
  }, [id, handle]);
  return sim;
};

/** Fuentes: la display para el HUD y el emoji para las banderas (el canvas no redibuja cuando llegan). */
const useFuentes = () => {
  const [lista, setLista] = useState(false);
  const [handle] = useState(() => delayRender('fuentes'));
  useEffect(() => {
    cargarBricolage('normal', { weights: ['800'], subsets: ['latin'] }).waitUntilDone()
      .then(() => Promise.all([document.fonts.load(`800 80px "${TIPO.display}"`), document.fonts.load(`80px "Noto Color Emoji"`, '🇨🇱')]))
      .then(() => { setLista(true); continueRender(handle); })
      .catch((e) => cancelRender(e));
  }, [handle]);
  return lista;
};

/** Bolita-bandera: círculo blanco, bandera emoji recortada en círculo, brillo y borde. */
const crearSprite = (bandera: string): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = c.height = SPRITE;
  const g = c.getContext('2d')!;
  const R = SPRITE / 2;
  g.save();
  g.beginPath(); g.arc(R, R, R - 3, 0, Math.PI * 2); g.closePath();
  g.fillStyle = '#ffffff'; g.fill();
  g.clip();
  // El glifo de bandera de Noto ocupa ~0,75 em de alto: a 1,75 × diámetro cubre el círculo entero.
  const fs = SPRITE * 1.75;
  g.font = `${fs}px ${FUENTE_EMOJI}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(bandera, R, R + fs * 0.04);
  // volumen: luz arriba a la izquierda, sombra abajo
  const luz = g.createRadialGradient(R * 0.65, R * 0.55, R * 0.05, R, R, R * 1.05);
  luz.addColorStop(0, 'rgba(255,255,255,0.35)');
  luz.addColorStop(0.45, 'rgba(255,255,255,0)');
  luz.addColorStop(1, 'rgba(0,0,0,0.38)');
  g.fillStyle = luz; g.fillRect(0, 0, SPRITE, SPRITE);
  g.restore();
  g.beginPath(); g.arc(R, R, R - 3, 0, Math.PI * 2);
  g.lineWidth = 5; g.strokeStyle = 'rgba(10,10,20,0.85)'; g.stroke();
  return c;
};

type Momento =
  | { tipo: 'etapa'; k: number; f: number }
  | { tipo: 'cartel'; k: number; f: number }
  | { tipo: 'final'; f: number };

const momento = (sim: SimUltimo, frame: number): Momento => {
  for (let k = 0; k < sim.etapas.length; k++) {
    const e = sim.etapas[k];
    if (frame < e.inicio + e.frames) return { tipo: 'etapa', k, f: Math.max(0, frame - e.inicio) };
    if (frame < e.inicio + e.frames + e.cartel) return { tipo: 'cartel', k, f: frame - e.inicio - e.frames };
  }
  return { tipo: 'final', f: frame - sim.final.inicio };
};

const tiempoMolino = (e: EtapaUltimo, f: number) => f / 30;

/** Dibuja la etapa `e` en el cuadro local `f`. */
const dibujarEtapa = (g: CanvasRenderingContext2D, e: EtapaUltimo, f: number, sprites: HTMLCanvasElement[], nombres: string[]) => {
  const p = e.paleta;
  const cam = e.cam[Math.min(f, e.cam.length - 1)];
  // fondo: degradado vertical (se desplaza un poco con la cámara para dar sensación de bajada)
  const fondo = g.createLinearGradient(0, -cam * 0.15, 0, H + 400 - cam * 0.15);
  fondo.addColorStop(0, p.fondo1); fondo.addColorStop(1, p.fondo2);
  g.fillStyle = fondo; g.fillRect(0, 0, W, H);
  g.save();
  g.translate(0, -cam);
  const visible = (y1: number, y2: number) => Math.max(y1, y2) > cam - 120 && Math.min(y1, y2) < cam + H + 120;
  // meta: franja a cuadros
  const meta = e.pista.meta;
  if (visible(meta - 40, meta + 40)) {
    const lado = 24;
    for (let fila = 0; fila < 2; fila++) for (let x = 0, c = 0; x < W; x += lado, c++) {
      g.fillStyle = (c + fila) % 2 ? '#111' : '#f4f4f4';
      g.fillRect(x, meta - lado + fila * lado, lado, lado);
    }
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, meta + lado, W, e.pista.alto - meta);
  }
  // rampas y paredes (cápsulas)
  g.lineCap = 'round';
  for (const s of e.pista.segmentos) {
    if (s[5] === 1 || !visible(s[1], s[3])) continue;
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = s[4] + 8;
    g.beginPath(); g.moveTo(s[0], s[1] + 5); g.lineTo(s[2], s[3] + 5); g.stroke();
    g.strokeStyle = p.rampa; g.lineWidth = s[4];
    g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = Math.max(3, s[4] * 0.22);
    g.beginPath(); g.moveTo(s[0], s[1] - s[4] * 0.22); g.lineTo(s[2], s[3] - s[4] * 0.22); g.stroke();
  }
  // bumpers triangulares
  g.lineJoin = 'round';
  for (const t of e.pista.triangulos) {
    if (!visible(t[3], t[1])) continue;
    g.beginPath(); g.moveTo(t[0], t[1]); g.lineTo(t[2], t[3]); g.lineTo(t[4], t[5]); g.closePath();
    g.fillStyle = p.bumper; g.fill();
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.stroke();
  }
  // clavijas
  for (const c of e.pista.clavijas) {
    if (!visible(c[1], c[1])) continue;
    g.beginPath(); g.arc(c[0], c[1], c[2], 0, Math.PI * 2); g.fillStyle = p.bumper; g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.4)'; g.stroke();
  }
  // molinos
  const tm = tiempoMolino(e, f);
  for (const m of e.pista.molinos) {
    if (!visible(m.cy - m.largo, m.cy + m.largo)) continue;
    for (let k = 0; k < m.barras; k++) {
      const a = m.fase + m.w * tm + (k * Math.PI) / 2;
      const cx = Math.cos(a) * m.largo, sy = Math.sin(a) * m.largo;
      g.strokeStyle = m.barras === 1 ? p.bumper : p.molino; g.lineWidth = m.grosor;
      g.beginPath(); g.moveTo(m.cx - cx, m.cy - sy); g.lineTo(m.cx + cx, m.cy + sy); g.stroke();
    }
    g.beginPath(); g.arc(m.cx, m.cy, m.grosor * 0.9, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
  }
  // compuerta: se abre deslizándose hacia los lados en 8 cuadros
  const c = e.pista.compuerta;
  const ab = Math.max(0, Math.min(1, (f - e.abre) / 8));
  if (ab < 1 && visible(c[1], c[1])) {
    const mitad = (c[2] - c[0]) / 2;
    g.strokeStyle = '#f4f4f4'; g.lineWidth = c[4]; g.lineCap = 'butt';
    g.beginPath(); g.moveTo(c[0], c[1]); g.lineTo(c[0] + mitad * (1 - ab), c[1]); g.stroke();
    g.beginPath(); g.moveTo(c[2] - mitad * (1 - ab), c[1]); g.lineTo(c[2], c[1]); g.stroke();
    g.lineCap = 'round';
  }
  // bolitas
  const fi = Math.min(f, e.pos.length - 1);
  const fila = e.pos[fi];
  const n = e.ranuras.length;
  const r = e.r;
  const ordenY: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = fila[2 * i], y = fila[2 * i + 1];
    if (y - r > cam + H || y + r < cam) continue;
    // giro = avance horizontal acumulado / r (rodar sin deslizar)
    let giro = 0;
    for (let q = 1; q <= fi; q++) giro += (e.pos[q][2 * i] - e.pos[q - 1][2 * i]) / r;
    g.save(); g.translate(x, y); g.rotate(giro);
    g.drawImage(sprites[e.ranuras[i]], -r, -r, 2 * r, 2 * r);
    g.restore();
    if (e.llegadas[i] < 0 || e.llegadas[i] > fi) ordenY.push(i);
  }
  // rezagadas: cuando faltan ≤ 3 por cruzar, sus nombres (la última en rojo)
  const faltan: number[] = [];
  for (let i = 0; i < n; i++) if (e.llegadas[i] < 0 || e.llegadas[i] > fi) faltan.push(i);
  if (faltan.length <= 3 && fi > e.abre + 30 && n > 2) {
    faltan.sort((a, b) => fila[2 * a + 1] - fila[2 * b + 1]);
    g.font = `800 ${Math.round(26 + r * 0.25)}px "${TIPO.display}"`;
    g.textAlign = 'center'; g.textBaseline = 'top';
    faltan.forEach((i, k) => {
      const x = fila[2 * i], y = fila[2 * i + 1];
      const ultima = k === 0;
      const decidido = fi >= e.decide && i === e.eliminada;
      const color = ultima ? ROJO : '#ffffff';
      g.lineWidth = 6; g.strokeStyle = color;
      g.beginPath(); g.arc(x, y, r + 7, 0, Math.PI * 2); g.stroke();
      const txt = decidido ? 'ELIMINATED' : nombres[e.ranuras[i]];
      g.lineWidth = 8; g.strokeStyle = '#000'; g.strokeText(txt, x, y + r + 12);
      g.fillStyle = color; g.fillText(txt, x, y + r + 12);
    });
  }
  g.restore();
  // paredes laterales (marco)
  g.fillStyle = p.borde; g.fillRect(0, 0, 26, H); g.fillRect(W - 26, 0, 26, H);
};

const Hud: React.FC<{ quedan: number; etapa: number; final: boolean }> = ({ quedan, etapa, final }) => (
  <>
    <div style={{ position: 'absolute', left: 50, top: 26, display: 'flex', alignItems: 'baseline', gap: 14, fontFamily: TIPO.display, fontWeight: 800, color: '#fff', textShadow: '0 4px 0 #000, 0 0 18px #000' }}>
      <span style={{ fontSize: 104, lineHeight: 1 }}>{quedan}</span>
      <span style={{ fontSize: 46, lineHeight: 1 }}>LEFT</span>
    </div>
    <div style={{ position: 'absolute', right: 50, top: 34, fontFamily: TIPO.display, fontWeight: 800, fontSize: 58, color: final ? ORO : '#fff', textShadow: '0 4px 0 #000, 0 0 18px #000' }}>
      {final ? 'FINAL' : `STAGE ${etapa}`}
    </div>
  </>
);

/** Bandera grande en círculo (DOM). */
const BanderaGrande: React.FC<{ bandera: string; tam: number }> = ({ bandera, tam }) => (
  <div style={{ width: tam, height: tam, borderRadius: '50%', overflow: 'hidden', background: '#fff', position: 'relative', boxShadow: '0 20px 60px rgba(0,0,0,0.6), 0 0 0 10px rgba(0,0,0,0.6)' }}>
    <div style={{ position: 'absolute', left: '50%', top: '52%', transform: 'translate(-50%, -50%)', fontFamily: FUENTE_EMOJI, fontSize: tam * 1.75, lineHeight: 1 }}>{bandera}</div>
    <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'radial-gradient(circle at 33% 28%, rgba(255,255,255,0.35), rgba(255,255,255,0) 45%, rgba(0,0,0,0.35) 100%)' }} />
  </div>
);

const Cartel: React.FC<{ puesto: number; nombre: string; bandera: string; f: number; color: string; etiqueta?: string }> = ({ puesto, nombre, bandera, f, color, etiqueta }) => {
  const e = interpolate(f, [0, 8], [0, 1], { extrapolateRight: 'clamp' });
  const tam = 520 * (0.6 + 0.4 * e);
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 60%, ${color}55, #07070c 70%)` }}>
      <div style={{ position: 'absolute', left: 60, top: 40, fontFamily: TIPO.display, fontWeight: 800, fontSize: 96, color: '#fff', textShadow: '0 6px 0 #000', whiteSpace: 'nowrap' }}>
        {puesto}. {nombre}
      </div>
      {etiqueta && <div style={{ position: 'absolute', right: 60, top: 56, fontFamily: TIPO.display, fontWeight: 800, fontSize: 76, color, textShadow: '0 6px 0 #000' }}>{etiqueta}</div>}
      <div style={{ position: 'absolute', left: W / 2 - tam / 2, top: 600 - tam / 2 }}>
        <BanderaGrande bandera={bandera} tam={tam} />
      </div>
    </AbsoluteFill>
  );
};

export const Ultimo: React.FC<GuionUltimo> = (props) => {
  const frame = useCurrentFrame();
  const sim = useSim(props.id);
  const fuentes = useFuentes();
  const ref = useRef<HTMLCanvasElement>(null);
  const sprites = useMemo(() => (fuentes ? props.participantes.map((p) => crearSprite(p.bandera)) : null), [fuentes, props.participantes]);
  const nombres = useMemo(() => props.participantes.map((p) => p.nombre), [props.participantes]);
  const m = sim ? momento(sim, frame) : null;
  useLayoutEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g || !sim || !sprites || !m) return;
    if (m.tipo === 'etapa') dibujarEtapa(g, sim.etapas[m.k], m.f, sprites, nombres);
    else { g.fillStyle = '#07070c'; g.fillRect(0, 0, W, H); }
  }, [frame, sim, sprites, m?.tipo, nombres]); // eslint-disable-line react-hooks/exhaustive-deps
  let capa: React.ReactNode = null;
  if (sim && m) {
    if (m.tipo === 'etapa') {
      const e = sim.etapas[m.k];
      const fi = Math.min(m.f, e.pos.length - 1);
      const cruzaron = e.llegadas.filter((v) => v >= 0 && v <= fi).length;
      const final = e.quedan === 2;
      const pregunta = m.k === 0 ? interpolate(frame, [75, 92], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
      void cruzaron;
      capa = (
        <>
          <Hud quedan={e.quedan} etapa={e.n} final={final} />
          {pregunta > 0 && (
            <div style={{ position: 'absolute', top: 560, width: W, textAlign: 'center', fontFamily: TIPO.display, fontWeight: 800, fontSize: 112, color: '#2EF2FF', opacity: pregunta, textShadow: '0 7px 0 #000, 0 0 30px #000', fontStyle: 'italic', letterSpacing: 1 }}>
              {props.pregunta}
            </div>
          )}
          {final && m.f < e.abre + 30 && (
            <div style={{ position: 'absolute', top: 560, width: W, textAlign: 'center', fontFamily: TIPO.display, fontWeight: 800, fontSize: 120, color: ORO, textShadow: '0 7px 0 #000' }}>FINAL DUEL</div>
          )}
        </>
      );
    } else if (m.tipo === 'cartel') {
      const e = sim.etapas[m.k];
      const p = props.participantes[e.ranuras[e.eliminada]];
      capa = <><Cartel puesto={e.puesto} nombre={p.nombre} bandera={p.bandera} f={m.f} color={ROJO} /><Hud quedan={e.quedan - 1} etapa={e.n} final={false} /></>;
    } else {
      const p = props.participantes[sim.final.ganador];
      capa = <Cartel puesto={1} nombre={p.nombre} bandera={p.bandera} f={m.f} color={ORO} etiqueta="WINNER" />;
    }
  }
  return (
    <AbsoluteFill style={{ backgroundColor: '#07070c' }}>
      <canvas ref={ref} width={W} height={H} style={{ width: '100%', height: '100%' }} />
      {capa}
      {sim ? <Audio src={staticFile(`audio/generado/${props.id}.wav`)} /> : null}
    </AbsoluteFill>
  );
};

/** Still para miniatura: el pelotón apilado sobre la pista, sin texto. */
export const MiniaturaUltimo: React.FC<GuionUltimo> = (props) => {
  const sim = useSim(props.id);
  const fuentes = useFuentes();
  const ref = useRef<HTMLCanvasElement>(null);
  const sprites = useMemo(() => (fuentes ? props.participantes.map((p) => crearSprite(p.bandera)) : null), [fuentes, props.participantes]);
  useLayoutEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g || !sim || !sprites) return;
    dibujarEtapa(g, sim.etapas[0], 0, sprites, props.participantes.map((p) => p.nombre));
  }, [sim, sprites, props.participantes]);
  return <AbsoluteFill><canvas ref={ref} width={W} height={H} style={{ width: '100%', height: '100%' }} /></AbsoluteFill>;
};
