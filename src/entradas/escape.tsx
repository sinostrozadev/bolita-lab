/** Entrada propia de Remotion para el largo "escape": registra SOLO su composición. */
import React from 'react';
import { registerRoot } from 'remotion';
import { registrar, registrarTrailer } from '../plantillas/escape';

const Raiz: React.FC = () => <>{registrar()}{registrarTrailer()}</>;
registerRoot(Raiz);
