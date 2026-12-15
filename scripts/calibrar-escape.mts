/**
 * Calibra cada mundo del largo "escape": escala sus vidas (factor c) y busca semilla para acercarse a `objetivo`
 * con el mejor puntaje de drama. Reescribe vidas (redondeadas a 2 cifras significativas) y semilla en el guion.
 *   npx tsx scripts/calibrar-escape.mts <guion.json> [mundo|all] [semillas=60]
 */
import fs from 'node:fs';
import { simularMundo } from './simular-escape.mjs';
import { GuionEscape, type Mundo } from '../src/plantillas/escape/guion';

const ruta = process.argv[2];
const cual = process.argv[3] ?? 'all';
const NS = Number(process.argv[4] ?? 60);
const crudo = JSON.parse(fs.readFileSync(ruta, 'utf8'));
const g = GuionEscape.parse(crudo);
const redondo = (v: number) => { if (v < 10) return Math.max(1, Math.round(v)); const p = 10 ** (Math.floor(Math.log10(v)) - 1); return Math.round(v / p) * p; };
const FACT = (process.env.FACT ?? "0.25,0.35,0.5,0.65,0.8,1,1.25,1.6,2").split(",").map(Number);
g.mundos.forEach((m, i) => {
  if (cual !== 'all' && Number(cual) !== i) return;
  let mejor: { p: number; c: number; s: number; dur: number } | null = null;
  for (const c of FACT) {
    const vidas = m.vidas.map((v) => Math.max(m.danos[0] > 1 ? 1 : 1, redondo(v * c)));
    const mm: Mundo = { ...m, vidas };
    for (let s = 0; s < NS; s++) {
      const r = simularMundo(mm, s);
      if (!mejor || r.m.puntaje < mejor.p) mejor = { p: r.m.puntaje, c, s, dur: r.m.dur };
    }
  }
  const vidas = m.vidas.map((v) => redondo(v * mejor!.c));
  crudo.mundos[i].vidas = vidas; crudo.mundos[i].semilla = mejor!.s;
  const r = simularMundo({ ...m, vidas }, mejor!.s).m;
  console.log(`${i} ${m.nombre}: c ${mejor!.c} semilla ${mejor!.s} · p ${r.puntaje} · ${r.dur}/${m.objetivo} s · hueco ${r.maxHueco} · casi ${r.casi} · tramo ${r.tramoMax} · vidas ${vidas.join(',')}`);
  fs.writeFileSync(ruta, JSON.stringify(crudo, null, 2) + '\n');
});
