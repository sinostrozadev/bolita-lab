/** Entrada propia de Remotion con SOLO la composición "Fusion" (no depende de otras plantillas). */
import React from 'react';
import { registerRoot } from 'remotion';
import { registrar } from '../plantillas/fusion';

const RaizFusion: React.FC = () => <>{registrar()}</>;
registerRoot(RaizFusion);
