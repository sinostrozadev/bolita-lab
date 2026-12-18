/**
 * Simulación + audio del MOTOR "batalla" (src/plantillas/batalla).
 *   npx tsx scripts/simular-batalla.mts <guion.json> --buscar <N> [desde]  → N semillas ordenadas por DRAMA (desc)
 *   npx tsx scripts/simular-batalla.mts <guion.json> --resumen             → la semilla del guion, eventos y drama
 *   npx tsx scripts/simular-batalla.mts <guion.json> --preparar            → public/sim/<id>.json + wav + props
 */
import fs from 'node:fs';
import path from 'node:path';
import { GuionBatalla, EV } from '../src/plantillas/batalla/guion';
import { simular, FPS } from '../src/plantillas/batalla/motor';
import { construirRelato } from '../src/plantillas/batalla/relato';
import { sintetizarBatalla } from './lib/sonido-batalla.mjs';

export const leerGuion = (ruta: string) => GuionBatalla.parse(JSON.parse(fs.readFileSync(ruta, 'utf8')));
const fmt = (f: number) => { const s = f / FPS; return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`; };

export const preparar = (ruta: string, raiz = process.cwd()) => {
  const g = leerGuion(ruta);
  const sim = simular(g);
  sim.relato = construirRelato(sim);
  sim.duracionFrames = sim.relato.tiempo[sim.relato.tiempo.length - 1][0] + 1;
  const rutaSim = path.join(raiz, 'public/sim', `${g.id}.json`);
  fs.mkdirSync(path.dirname(rutaSim), { recursive: true });
  fs.writeFileSync(rutaSim, JSON.stringify(sim));
  sintetizarBatalla(sim, path.join(raiz, 'public/audio/generado', `${g.id}.wav`));
  const props = { ...g, duracionFrames: sim.duracionFrames };
  const rutaProps = path.join(raiz, 'salida/trabajo', `${g.id}.props.json`);
  fs.mkdirSync(path.dirname(rutaProps), { recursive: true });
  fs.writeFileSync(rutaProps, JSON.stringify(props, null, 2) + '\n');
  console.log(`semilla ${g.semilla} · ${(sim.duracionFrames / FPS).toFixed(1)} s · gana ${sim.ents[sim.ganador]?.nombre} · drama ${JSON.stringify(sim.drama)}`);
  console.log(`sim ${(fs.statSync(rutaSim).size / 1e6).toFixed(2)} MB → ${rutaProps}`);
  return sim;
};

const principal = process.argv[1]?.endsWith('simular-batalla.mts');
if (principal) {
  const [ruta, op, ...a] = process.argv.slice(2);
  if (!ruta) { console.error('uso: simular-batalla.mts <guion> --buscar N [desde] | --resumen | --preparar'); process.exit(2); }
  const g = leerGuion(ruta);
  if (op === '--buscar') {
    const N = Number(a[0] ?? 500), desde = Number(a[1] ?? 0);
    const filas: { s: number; d: ReturnType<typeof simular>['drama']; gana: string }[] = [];
    const t0 = Date.now();
    for (let s = desde; s < desde + N; s++) { const sim = simular(g, s); filas.push({ s, d: sim.drama, gana: sim.ents[sim.ganador]?.nombre ?? '-' }); }
    filas.sort((x, y) => y.d.puntaje - x.d.puntaje);
    const durs = filas.map((f) => f.d.duracion).sort((a, b) => a - b);
    console.log(`${N} semillas en ${((Date.now() - t0) / 1000).toFixed(1)} s · duración mediana ${durs[N >> 1]} s (p10 ${durs[Math.floor(N * 0.1)]}, p90 ${durs[Math.floor(N * 0.9)]})`);
    const gan: Record<string, number> = {};
    for (const f of filas) gan[f.gana] = (gan[f.gana] ?? 0) + 1;
    console.log('victorias:', JSON.stringify(gan));
    for (const f of filas.slice(0, 12)) console.log(`  semilla ${f.s} · ${f.gana.padEnd(9)} · p ${f.d.puntaje} · ${f.d.duracion} s · líder×${f.d.cambiosLider} · min ${f.d.minGanador} · lider2/3 ${f.d.liderEnDosTercios} · fl ${f.d.fraccionLiderGanador} · hueco ${f.d.maxHuecoGrande} · duelo ${f.d.duelo} · casi ${f.d.casis} · 1.ª ${f.d.primera} · entre ${f.d.entre}`);
  } else if (op === '--resumen') {
    const sim = simular(g);
    const n = (i: number) => (i >= 0 ? sim.ents[i].nombre : 'MURO');
    for (const e of sim.eventos) {
      if (e[1] === EV.elimina) console.log(`${fmt(e[0])} ✖ ${n(e[2])} elimina a ${n(e[3])}`);
      if (e[1] === EV.nivel) console.log(`${fmt(e[0])} ▲ ${n(e[2])} nivel ${e[6]}`);
      if (e[1] === EV.casi) console.log(`${fmt(e[0])} ! ${n(e[2])} casi muere (${e[6]} %)`);
      if (e[1] === EV.puerta) console.log(`${fmt(e[0])} ⊘ ${n(e[2])} puerta ${e[6] ? '×2' : '÷2'}`);
      if (e[1] === EV.base) console.log(`${fmt(e[0])} ⌂ cae la base de ${n(e[2])}`);
      if (e[1] === EV.gana) console.log(`${fmt(e[0])} ★ GANA ${n(e[2])}`);
    }
    console.log(JSON.stringify(sim.drama));
  } else if (op === '--relato') {
    const sim = simular(g); const r = construirRelato(sim);
    for (const l of r.narracion) console.log(`${fmt(l.f0)}–${l.f1 > 1e8 ? 'fin' : fmt(l.f1)} [${l.prioridad}] ${l.texto} (${l.texto.split(/\s+/).length} pal.)`);
    console.log(`rótulos ${r.rotulos.length} · video ${(r.tiempo[r.tiempo.length - 1][0] / FPS).toFixed(1)} s · nudos ${r.tiempo.length}`);
  } else if (op === '--preparar') preparar(ruta);
}
