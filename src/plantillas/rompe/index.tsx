import React from 'react';
import { Composition } from 'remotion';
import { FORMATO } from '../../marca/tokens';
import { Rompe, calcularMetadataRompe } from './Rompe';
import { GuionRompe } from './guion';

export { GuionRompe } from './guion';
export type { SimRompe } from './guion';

/** Registra la composición "Rompe". Las props reales llegan por --props desde salida/trabajo/<id>.props.json. */
export const registrar = (): React.ReactNode => (
  <Composition
    id="Rompe"
    component={Rompe}
    schema={GuionRompe}
    calculateMetadata={calcularMetadataRompe}
    width={FORMATO.ancho}
    height={FORMATO.alto}
    fps={FORMATO.fps}
    durationInFrames={20 * FORMATO.fps}
    defaultProps={{
      id: '2026-11-26-rompe-anillos',
      texto: 'Will it break out?',
      forma: 'ladrillos',
      paleta: 'arcoiris',
      capas: 6,
      vidas: [2, 6, 12, 32, 64, 128],
      danos: [1, 2, 4, 16, 16, 32],
      ladrillos: [4, 5, 6, 6, 7, 7],
      velocidades: [1200, 1550, 2000, 2600, 3300, 4100],
      giro: 0.35,
      semilla: 672,
    }}
  />
);
