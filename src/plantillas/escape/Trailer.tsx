/**
 * Short tráiler del largo "escape" (9:16): recorte del centro de la arena del largo (mismo canvas, mismo audio)
 * desde el cuadro `desde` del largo, con una línea arriba y otra abajo. No revela el final (termina antes del escape).
 */
import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import { z } from 'zod';
import { Escape } from './Escape';
import { GuionEscape } from './guion';
import { PALETA, TIPO } from '../../marca/tokens';

export const PropsTrailer = GuionEscape.extend({ desde: z.number().int(), arriba: z.string(), abajo: z.string() });
type P = z.infer<typeof PropsTrailer>;

export const Trailer: React.FC<P> = ({ desde, arriba, abajo, ...largo }) => {
  const f = useCurrentFrame();
  const estilo: React.CSSProperties = { fontFamily: TIPO.display, fontWeight: 800, color: PALETA.tinta, textAlign: 'center', WebkitTextStroke: '0px', textShadow: '0 4px 0 #000, 0 0 18px #000' };
  return (
    <AbsoluteFill style={{ backgroundColor: PALETA.fondo, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: -420, top: 420, width: 1920, height: 1080 }}>
        <Sequence from={-desde} durationInFrames={desde + 100000}>
          <Escape {...largo} />
        </Sequence>
      </div>
      <div style={{ ...estilo, position: 'absolute', top: 250, width: '100%', fontSize: 86, lineHeight: 1.05, padding: '0 60px' }}>{arriba}</div>
      <div style={{ ...estilo, position: 'absolute', top: 1560, width: '100%', fontSize: 54, color: '#FFE23D', opacity: f > 60 ? 1 : f / 60 }}>{abajo}</div>
    </AbsoluteFill>
  );
};
