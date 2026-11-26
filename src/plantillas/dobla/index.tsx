import React from 'react';
import { Composition } from 'remotion';
import { FORMATO } from '../../marca/tokens';
import { Dobla, calcularMetadataDobla } from './Dobla';
import { GuionDobla } from './guion';

export { GuionDobla } from './guion';
export type { SimDobla } from './guion';

/** Registra la composición "Dobla". Las props reales llegan por --props desde salida/trabajo/<id>.props.json. */
export const registrar = (): React.ReactNode => (
  <Composition
    id="Dobla"
    component={Dobla}
    schema={GuionDobla}
    calculateMetadata={calcularMetadataDobla}
    width={FORMATO.ancho}
    height={FORMATO.alto}
    fps={FORMATO.fps}
    durationInFrames={20 * FORMATO.fps}
    defaultProps={{ id: '2026-11-26-dobla-llena', gancho: 'Every bounce = ×2', forma: 'circulo', paleta: 'arcoiris', regla: 'x2', radio: 70, achique: 0.86, tonica: 60 }}
  />
);
