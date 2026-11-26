/** Entrada propia de Remotion para la plantilla "ultimo": registra SOLO sus composiciones (bundle independiente). */
import React from 'react';
import { registerRoot } from 'remotion';
import { registrar } from '../plantillas/ultimo';

const Raiz: React.FC = () => <>{registrar()}</>;
registerRoot(Raiz);
