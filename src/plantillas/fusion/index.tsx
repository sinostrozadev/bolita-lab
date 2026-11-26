import React from 'react';
import { Composition } from 'remotion';
import { FORMATO } from '../../marca/tokens';
import { Fusion, calcularMetadataFusion } from './Fusion';
import { GuionFusion } from './guion';

export { GuionFusion } from './guion';
export type { SimFusion, EventoFusion } from './guion';

/** Registra la composición "Fusion". Las props reales llegan por --props desde salida/trabajo/<id>.props.json. */
export const registrar = (): React.ReactNode => (
  <Composition
    id="Fusion"
    component={Fusion}
    schema={GuionFusion}
    calculateMetadata={calcularMetadataFusion}
    width={FORMATO.ancho}
    height={FORMATO.alto}
    fps={FORMATO.fps}
    durationInFrames={24 * FORMATO.fps}
    defaultProps={{ id: '2026-11-26-fusion-2048', recipiente: 'caja', base: 2, peldanos: 11, paleta: 'neon' }}
  />
);
