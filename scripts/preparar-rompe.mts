/**
 * Prepara un guion de la plantilla "rompe" para renderizar:
 *   npx tsx scripts/preparar-rompe.mts contenido/prototipos/viral-2026-11-26/<id>.json
 * Corre la simulación (semilla del guion) y la síntesis de audio y escribe salida/trabajo/<id>.props.json. Luego:
 *   flock -w 7200 /tmp/bolita-render.lock npx remotion render src/entradas/rompe.tsx Rompe <mp4> --props=salida/trabajo/<id>.props.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { leerGuion, simularYSintetizar } from './simular-rompe.mjs';

const ruta = process.argv[2];
if (!ruta) { console.error('uso: npx tsx scripts/preparar-rompe.mts <ruta-guion.json>'); process.exit(2); }
const raiz = process.cwd();
const g = leerGuion(ruta);
const sim = simularYSintetizar(g, raiz);
const finales = { ...g, duracionFrames: sim.duracionFrames };
const salida = path.join(raiz, 'salida/trabajo', `${g.id}.props.json`);
fs.mkdirSync(path.dirname(salida), { recursive: true });
fs.writeFileSync(salida, JSON.stringify(finales, null, 2) + '\n');
console.log(`props → ${path.relative(raiz, salida)} (${(finales.duracionFrames / sim.fps).toFixed(2)} s)`);
