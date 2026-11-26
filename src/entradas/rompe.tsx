/** Entrada propia de Remotion para la plantilla "rompe": registra SOLO su composición (bundle independiente). */
import React from 'react';
import { registerRoot } from 'remotion';
import { registrar } from '../plantillas/rompe';

const Raiz: React.FC = () => <>{registrar()}</>;
registerRoot(Raiz);
