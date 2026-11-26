/**
 * Prepara un guion de la plantilla "ultimo" (largo 16:9 LAST ONE STANDING):
 *   npx tsx scripts/preparar-ultimo.mts contenido/prototipos/viral-2026-11-26/<id>.json [--semilla N]
 * Corre el torneo completo (semilla del guion), sintetiza el wav y escribe salida/trabajo/<id>.props.json
 * (con `duracionFrames`). Render: ver src/plantillas/ultimo/README.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { leerGuion, simularYEscribir } from './simular-ultimo.mjs';

const args = process.argv.slice(2);
const i = args.indexOf('--semilla');
const semilla = i >= 0 ? Number(args.splice(i, 2)[1]) : undefined;
const ruta = args[0];
if (!ruta) { console.error('uso: npx tsx scripts/preparar-ultimo.mts <ruta-guion.json> [--semilla N]'); process.exit(2); }
const raiz = process.cwd();
const g = leerGuion(ruta);
const sim = simularYEscribir(g, raiz, semilla ?? g.semilla);
const finales = { ...g, semilla: sim.semilla, duracionFrames: sim.duracionFrames };
const salida = path.join(raiz, 'salida/trabajo', `${g.id}.props.json`);
fs.mkdirSync(path.dirname(salida), { recursive: true });
fs.writeFileSync(salida, JSON.stringify(finales, null, 2) + '\n');
console.log(`props → ${path.relative(raiz, salida)} (${(sim.duracionFrames / 30 / 60).toFixed(2)} min)`);
