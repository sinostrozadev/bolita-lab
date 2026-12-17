#!/usr/bin/env node
/**
 * Compara una pieza rompe/dobla con las GANADORAS (las que pasaron 2× la mediana) DESPUÉS de correr
 * `npx tsx scripts/preparar-<plantilla>.mts <guion>` (lee public/sim/<id>.json):
 *   node scripts/ritmo-viral.mjs <guion.json> [...]      → exit 1 si alguna queda fuera de banda
 * Bandas medidas el 2026-12-17 sobre rompe hielo LmJr4vGanDw (3.916), rompe v2 DAvJRCSEkUg, 1→1024, espiral
 * (18,9–20,3 s; 4,6–5,1 golpes/s) y dobla v2 Nv4cWb0UlhI / hexágono j9LFNstT7iQ (18,7–20,4 s; 34–36 divisiones/s).
 * Las velocidades de rompe van por la receta ganadora según capas (VELOCIDADES abajo): no se bajan para alargar.
 */
import fs from 'node:fs';
export const BANDAS = {
  rompe: { durMin: 17, durMax: 23, ritmoMin: 4.3, unidad: 'golpes/s' },
  dobla: { durMin: 17, durMax: 25, ritmoMin: 32, unidad: 'divisiones/s' },
};
export const VELOCIDADES = {
  5: [1200, 1600, 2100, 2800, 3600],
  6: [1200, 1550, 1950, 2450, 3050, 3700],
  7: [1250, 1550, 1900, 2300, 2750, 3250, 3800],
};
let malas = 0;
for (const ruta of process.argv.slice(2)) {
  const g = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  const p = g.props ?? g; const b = BANDAS[g.plantilla];
  if (!b) { console.log(`· ${ruta}: plantilla ${g.plantilla} sin banda`); continue; }
  const simRuta = `public/sim/${p.id}.json`;
  if (!fs.existsSync(simRuta)) { console.log(`✗ ${ruta}: falta ${simRuta} (corre preparar-${g.plantilla}.mts antes)`); malas++; continue; }
  const s = JSON.parse(fs.readFileSync(simRuta, 'utf8'));
  const dur = s.duracionFrames / (s.fps ?? 60);
  let n, final = true;
  if (g.plantilla === 'rompe') { n = s.eventos.filter((e) => e[1] === 0 || e[1] === 1).length; final = s.eventos.some((e) => e[1] === 3); }
  else n = s.splits.length;
  const r = n / dur; const fallas = [];
  if (dur < b.durMin || dur > b.durMax) fallas.push(`duración ${dur.toFixed(1)} s fuera de ${b.durMin}–${b.durMax}`);
  if (r < b.ritmoMin) fallas.push(`ritmo ${r.toFixed(2)} ${b.unidad} < ${b.ritmoMin} (bolas frenadas)`);
  if (!final) fallas.push('el final no ocurre');
  if (g.plantilla === 'rompe') {
    const v = VELOCIDADES[p.capas];
    if (v && JSON.stringify(p.velocidades) !== JSON.stringify(v)) fallas.push(`velocidades ${JSON.stringify(p.velocidades)} ≠ receta ganadora ${JSON.stringify(v)}`);
  }
  if (fallas.length) malas++;
  console.log(`${fallas.length ? '✗' : '✓'} ${ruta}: ${dur.toFixed(1)} s · ${r.toFixed(2)} ${b.unidad}${fallas.length ? ' — ' + fallas.join('; ') : ''}`);
}
process.exit(malas ? 1 : 0);
