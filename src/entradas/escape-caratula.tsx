/** Entrada propia para las carátulas de respaldo del largo "escape". */
import React from 'react';
import { registerRoot } from 'remotion';
import { registrarCaratula, registrarCaratulaAnillos } from '../plantillas/escape/Caratula';

const Raiz: React.FC = () => <>{registrarCaratula()}{registrarCaratulaAnillos()}</>;
registerRoot(Raiz);
