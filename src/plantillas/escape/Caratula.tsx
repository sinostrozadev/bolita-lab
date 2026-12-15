/** Carátula de respaldo (si GPT no llega): un cuadro real del largo, sin HUD, con "100 LAYERS" gigante. */
import React from 'react';
import { AbsoluteFill, Sequence, Composition } from 'remotion';
import { z } from 'zod';
import { Escape } from './Escape';
import { GuionEscape } from './guion';
import { TIPO } from '../../marca/tokens';
import { loadFont as cargarBricolage } from '@remotion/google-fonts/BricolageGrotesque';

cargarBricolage('normal', { weights: ['800'], subsets: ['latin'] });

export const PropsCaratula = GuionEscape.extend({ cuadro: z.number().int(), zoom: z.number().default(1.25) });
type P = z.infer<typeof PropsCaratula>;
const borde = '0 0 0 #000, 6px 6px 0 #000, -6px 6px 0 #000, 6px -6px 0 #000, -6px -6px 0 #000, 0 0 40px rgba(0,0,0,0.9)';

const Caratula: React.FC<P> = ({ cuadro, zoom, ...largo }) => (
  <AbsoluteFill style={{ backgroundColor: '#0B0B12', overflow: 'hidden' }}>
    <div style={{ position: 'absolute', left: 1920 * 0.62 - 960 * zoom, top: 540 - 540 * zoom, width: 1920, height: 1080, transform: `scale(${zoom})`, transformOrigin: '0 0' }}>
      <Sequence from={-cuadro}><Escape {...largo} sinHud /></Sequence>
    </div>
    <div style={{ position: 'absolute', left: 50, top: 60, fontFamily: TIPO.display, fontWeight: 800, lineHeight: 0.9 }}>
      <div style={{ fontSize: 400, color: '#FFE23D', textShadow: borde }}>100</div>
      <div style={{ fontSize: 150, color: '#ffffff', textShadow: borde, marginTop: 10 }}>LAYERS</div>
      <div style={{ fontSize: 86, color: '#ffffff', textShadow: borde, marginTop: 40 }}>CAN IT</div>
      <div style={{ fontSize: 86, color: '#ffffff', textShadow: borde }}>ESCAPE?</div>
    </div>
  </AbsoluteFill>
);

export const registrarCaratula = (): React.ReactNode => (
  <Composition id="EscapeCaratula" component={Caratula} schema={PropsCaratula} width={1920} height={1080} fps={60} durationInFrames={1}
    defaultProps={{ id: '2026-12-15-escape-100', pregunta: '', mundos: [], cuadro: 0, zoom: 1.25 }} />
);

/** Carátula sintética "1 ball vs 100 layers": UNA bola al centro rompiendo el 1.er anillo, 11 anillos de mundos distintos llenando el cuadro. */
const COLORES_ANILLOS = ['#FF3DCA', '#FFE23D', '#2EF2FF', '#3DFF8F', '#FF8A3D', '#9D5CFF', '#FF4D5B', '#3D8BFF', '#C8FF3D', '#FFB43D', '#C83DFF'];
const CaratulaAnillos: React.FC = () => {
  const cx = 1240, cy = 560, r0 = 150, paso = 62, grosor = 40;
  const arco = (r: number, a0: number, a1: number) => {
    const p = (a: number) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
    return `M ${p(a0)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}`;
  };
  const anillos = COLORES_ANILLOS.map((c, i) => {
    const r = r0 + i * paso, n = 8 + i * 2, hueco = 0.05, giro = i * 0.37;
    const segs = [];
    for (let k = 0; k < n; k++) {
      const a0 = giro + (k / n) * Math.PI * 2 + hueco / 2, a1 = giro + ((k + 1) / n) * Math.PI * 2 - hueco / 2;
      // primer anillo: hueco roto hacia arriba a la derecha (donde pega la bola)
      if (i === 0 && (k === 1)) continue;
      segs.push(<path key={k} d={arco(r, a0, a1)} stroke={c} strokeWidth={grosor} fill="none" strokeLinecap="butt" opacity={i === 0 ? 1 : 0.92} />);
    }
    return <g key={i} style={{ filter: `drop-shadow(0 0 ${i === 0 ? 22 : 12}px ${c})` }}>{segs}</g>;
  });
  const aRoto = 0.37 * 0 + (1.5 / 8) * Math.PI * 2; // centro del segmento quitado del 1.er anillo
  const bx = cx + (r0 - 10) * Math.cos(aRoto), by = cy + (r0 - 34) * Math.sin(aRoto);
  const esquirlas = Array.from({ length: 14 }, (_, j) => {
    const a = aRoto + (j - 6.5) * 0.12, d = r0 + 40 + (j % 4) * 34;
    const x = cx + d * Math.cos(a), y = cy + d * Math.sin(a);
    return <rect key={j} x={x - 17} y={y - 11} width={34} height={22} fill="#FF3DCA" transform={`rotate(${(j * 47) % 180} ${x} ${y})`} style={{ filter: 'drop-shadow(0 0 10px #FF3DCA)' }} />;
  });
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(circle at 65% 52%, #2A1640 0%, #0B0B12 70%)', overflow: 'hidden' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
        {anillos}
        {esquirlas}
        <line x1={cx} y1={cy} x2={bx} y2={by} stroke="#ffffff" strokeWidth={30} strokeLinecap="round" opacity={0.25} />
        <circle cx={bx} cy={by} r={95} fill="#ffffff" opacity={0.3} style={{ filter: 'blur(18px)' }} />
        <circle cx={bx} cy={by} r={52} fill="#ffffff" style={{ filter: 'drop-shadow(0 0 30px #ffffff) drop-shadow(0 0 60px #FF3DCA)' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(11,11,18,0.95) 0%, rgba(11,11,18,0.85) 30%, rgba(11,11,18,0) 50%)' }} />
      <div style={{ position: 'absolute', left: 40, top: 150, fontFamily: TIPO.display, fontWeight: 800, lineHeight: 0.88 }}>
        <div style={{ fontSize: 460, color: '#FFE23D', textShadow: borde }}>100</div>
        <div style={{ fontSize: 178, color: '#ffffff', textShadow: borde, marginTop: 14 }}>LAYERS</div>
      </div>
    </AbsoluteFill>
  );
};

export const registrarCaratulaAnillos = (): React.ReactNode => (
  <Composition id="EscapeCaratulaAnillos" component={CaratulaAnillos} width={1920} height={1080} fps={60} durationInFrames={1} />
);
