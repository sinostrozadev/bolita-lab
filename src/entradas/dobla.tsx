/** Entrada propia de Remotion para la plantilla "dobla": registra SOLO su composición (bundle independiente). */
import React from 'react';
import { registerRoot } from 'remotion';
import { registrar } from '../plantillas/dobla';

const Raiz: React.FC = () => <>{registrar()}</>;
registerRoot(Raiz);
