import React from 'react';
import { Composition } from 'remotion';
import { FORMATO_LARGO } from '../../marca/tokens';
import { MiniaturaUltimo, Ultimo, calcularMetadataUltimo } from './Ultimo';
import { GuionUltimo } from './guion';

export { GuionUltimo } from './guion';

const EJEMPLO = {
  id: '2026-11-26-ultimo-50-countries', pregunta: 'WHICH COUNTRY SURVIVES?', semilla: 1,
  participantes: [{ nombre: 'CHILE', bandera: '🇨🇱' }, { nombre: 'PERU', bandera: '🇵🇪' }, { nombre: 'JAPAN', bandera: '🇯🇵' }],
};

/** LARGO 16:9 "LAST ONE STANDING" + still de miniatura 1920 × 1080 (props reales por --props). */
export const registrar = (): React.ReactNode => (
  <>
    <Composition id="Ultimo" component={Ultimo} schema={GuionUltimo} calculateMetadata={calcularMetadataUltimo}
      width={FORMATO_LARGO.ancho} height={FORMATO_LARGO.alto} fps={FORMATO_LARGO.fps} durationInFrames={1200 * FORMATO_LARGO.fps} defaultProps={EJEMPLO} />
    <Composition id="MiniaturaUltimo" component={MiniaturaUltimo} schema={GuionUltimo}
      width={FORMATO_LARGO.ancho} height={FORMATO_LARGO.alto} fps={FORMATO_LARGO.fps} durationInFrames={1} defaultProps={EJEMPLO} />
  </>
);
