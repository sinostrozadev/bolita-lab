import React from 'react';
import { Composition } from 'remotion';
import { Batalla, calcularMetadataBatalla } from './Batalla';
import { GuionBatalla } from './guion';

/** Composición "Batalla" (16:9, 60 fps). Props reales por --props desde salida/trabajo/<id>.props.json. */
export const registrar = (): React.ReactNode => (
  <Composition id="Batalla" component={Batalla} schema={GuionBatalla} calculateMetadata={calcularMetadataBatalla}
    width={1920} height={1080} fps={60} durationInFrames={600}
    defaultProps={GuionBatalla.parse({ id: '2026-12-18-batalla-paises', titulo: 'BATALLA', semilla: 0,
      arena: { cierre: { desde: 30, hasta: 70, minimo: 0.35 } },
      entidades: [{ nombre: 'A', color: '#FF4D5B', piel: { tipo: 'color', colores: ['#FF4D5B'] } }, { nombre: 'B', color: '#2EF2FF', piel: { tipo: 'color', colores: ['#2EF2FF'] } }],
      recogibles: { pesos: { laser: 1 } }, trampas: { pesos: { pinchos: 1 } } })} />
);
