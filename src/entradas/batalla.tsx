/** Entrada propia de Remotion para el motor "batalla": registra SOLO su composición. */
import React from 'react';
import { registerRoot } from 'remotion';
import { registrar } from '../plantillas/batalla';

const Raiz: React.FC = () => <>{registrar()}</>;
registerRoot(Raiz);
