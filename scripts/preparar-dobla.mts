/**
 * Prepara un guion de la plantilla "dobla" para renderizar:
 *   npx tsx scripts/preparar-dobla.mts contenido/prototipos/viral-2026-11-26/<id>.json [--semilla N]
 * Corre la física y el audio (public/sim/<id>.json, public/audio/generado/<id>.wav) y escribe
 * salida/trabajo/<id>.props.json (props finales con `semilla` y `duracionFrames`). Luego:
 *   flock -w 7200 /tmp/bolita-render.lock npx remotion render src/entradas/dobla.tsx Dobla <salida.mp4> \
 *     --props=salida/trabajo/<id>.props.json --codec=h264 --crf=18 --concurrency=1 --x264-preset=veryfast --timeout=180000
 */
import fs from 'node:fs';
import path from 'node:path';
import { leerProps, simularYSintetizar } from './simular-dobla.mjs';

const args = process.argv.slice(2);
const ruta = args[0];
if (!ruta) { console.error('uso: npx tsx scripts/preparar-dobla.mts <guion.json> [--semilla N]'); process.exit(2); }
const i = args.indexOf('--semilla');
const raiz = process.cwd();
const props = leerProps(ruta);
const res = simularYSintetizar(props, raiz, i >= 0 ? Number(args[i + 1]) : undefined);
const finales = { ...props, semilla: res.semilla, duracionFrames: res.sim.duracionFrames };
const salida = path.join(raiz, 'salida/trabajo', `${props.id}.props.json`);
fs.mkdirSync(path.dirname(salida), { recursive: true });
fs.writeFileSync(salida, JSON.stringify(finales, null, 2) + '\n');
console.log(`props → ${path.relative(raiz, salida)} (${(finales.duracionFrames / 60).toFixed(2)} s)`);
