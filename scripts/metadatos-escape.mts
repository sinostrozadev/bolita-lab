/**
 * Metadatos del largo "escape": capítulos (desde public/sim/<id>.json) + título/descripción → salida/trabajo/<id>.meta.json
 *   npx tsx scripts/metadatos-escape.mts <guion.json> "<título>"
 */
import fs from 'node:fs';
import type { SimEscape, GuionEscape } from '../src/plantillas/escape/guion';

const g = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) as GuionEscape;
const titulo = process.argv[3];
const sim = JSON.parse(fs.readFileSync(`public/sim/${g.id}.json`, 'utf8')) as SimEscape;
const mmss = (f: number) => { const s = Math.floor(f / sim.fps); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const caps: string[] = []; // capítulos ≥ 10 s: el teaser (6 s) y START (8 s) van juntos en 0:00
sim.mundos.forEach((m, i) => {
  const w = g.mundos[i];
  const capas = `layers ${m.capaBase + 1}–${m.capaBase + w.capas}`;
  const extra = w.aviso ? ` · ${w.aviso.replace('x', '×')}` : '';
  caps.push(`${i === 0 ? '0:00' : mmss(m.inicio)} World ${i + 1}: ${w.nombre.toLowerCase().replace(/\b\w/g, (x) => x.toUpperCase())} (${capas})${extra}`);
});
caps.push(`${mmss(sim.finalFrame)} Did it escape?`);
const descripcion = [
  `One ball. 100 layers. Every layer has its own HP, and every hit takes off the ball's damage. Break one brick, squeeze through the gap, and the whole layer collapses... and then the camera pulls back to show the prison was inside a bigger one.`,
  ``,
  `14 worlds, each with a new rule: armored bricks, walls that heal, solid rings, a damage curse, extra balls, and a final boss with 300,000,000 HP that regenerates. Numbers go from 1 to hundreds of millions.`,
  ``,
  `Guess before you watch: how long does it take to break all 100 layers? Write your time in the comments, and tell us which world was the hardest.`,
  ``,
  ...caps,
  ``,
  `Every bounce plays a note: the scale, the key and the tempo change with every world. All physics are simulated (nothing is scripted): which brick breaks first and how long the ball takes to find the gap come from the simulation. Sound synthesized from scratch for this video.`,
  ``,
  `#satisfying #simulation #physics`,
].join('\n');
const meta = { titulo, descripcion, hashtags: ['satisfying', 'simulation', 'physics'], plantilla: 'escape', tipo: 'largo', idioma: 'en', contieneSintetico: false,
  tags: ['ball escape', 'escape the circle', 'satisfying simulation', 'physics simulation', 'bouncing ball', 'ball breaks rings', '100 layers', 'marble', 'asmr', 'oddly satisfying'] };
fs.writeFileSync(`salida/trabajo/${g.id}.meta.json`, JSON.stringify(meta, null, 2) + '\n');
console.log(descripcion);
