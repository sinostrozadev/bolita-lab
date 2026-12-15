import React from 'react';
import { Composition } from 'remotion';
import { Escape, calcularMetadataEscape } from './Escape';
import { GuionEscape } from './guion';
import { Trailer, PropsTrailer } from './Trailer';

/** Composición "Escape" (largo 16:9, 60 fps). Props reales por --props desde salida/trabajo/<id>.props.json. */
export const registrar = (): React.ReactNode => (
  <Composition id="Escape" component={Escape} schema={GuionEscape} calculateMetadata={calcularMetadataEscape}
    width={1920} height={1080} fps={60} durationInFrames={600}
    defaultProps={{ id: '2026-12-15-escape-100', pregunta: 'Can it escape 100 layers?', mundos: [] }} />
);
export const registrarTrailer = (): React.ReactNode => (
  <Composition id="EscapeTrailer" component={Trailer} schema={PropsTrailer} width={1080} height={1920} fps={60} durationInFrames={1200}
    defaultProps={{ id: '2026-12-15-escape-100', pregunta: 'Can it escape 100 layers?', mundos: [], desde: 0, arriba: '', abajo: '' }} />
);
