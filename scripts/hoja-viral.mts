/**
 * Hoja de contacto de un Short candidato: un fotograma cada `paso` s (por defecto 0,5) con su marca de tiempo,
 * en filas de 8 de ~270 px de ancho.
 *   npx tsx scripts/hoja-viral.mts <video.mp4> <salida.jpg> [paso]
 */
import fs from 'node:fs';
import { correrBinario, FFMPEG_R, fotogramaCrudo, componerFila, aJpg } from './lib/fotogramas.mjs';

const [mp4, destino, pasoTxt] = process.argv.slice(2);
if (!mp4 || !destino) { console.error('uso: npx tsx scripts/hoja-viral.mts <mp4> <salida.jpg> [paso]'); process.exit(2); }
const paso = Number(pasoTxt ?? 0.5);
const info = await correrBinario(FFMPEG_R, ['-i', mp4]);
const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(info.error);
if (!m) throw new Error('no pude leer la duración');
const dur = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
const ANCHO = 270, ALTO = 480, POR_FILA = 8;
const ts: number[] = [];
for (let t = 0; t < dur - 0.3; t += paso) ts.push(Math.round(t * 1000) / 1000);
ts.push(Math.max(0, dur - 0.12));

// Dígitos 3×5 para la marca de tiempo (sin depender de fuentes en ffmpeg).
const DIG: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'], '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'], '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '001', '001', '001'], '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'], '.': ['000', '000', '000', '000', '010'], 's': ['000', '011', '010', '001', '011'],
};
const rotular = (buf: Buffer, texto: string) => {
  const esc = 4;
  const w = texto.length * 4 * esc + 8, h = 5 * esc + 8;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * ANCHO + x) * 3; buf[o] = buf[o + 1] = buf[o + 2] = 0; }
  [...texto].forEach((c, k) => {
    const d = DIG[c]; if (!d) return;
    for (let fy = 0; fy < 5; fy++) for (let fx = 0; fx < 3; fx++) if (d[fy][fx] === '1')
      for (let a = 0; a < esc; a++) for (let b = 0; b < esc; b++) {
        const x = 4 + k * 4 * esc + fx * esc + b, y = 4 + fy * esc + a;
        const o = (y * ANCHO + x) * 3; buf[o] = 255; buf[o + 1] = 230; buf[o + 2] = 60;
      }
  });
};
const filas: Buffer[] = [];
for (let i = 0; i < ts.length; i += POR_FILA) {
  const crudos: Buffer[] = [];
  for (let k = 0; k < POR_FILA; k++) {
    const t = ts[i + k];
    if (t === undefined) { crudos.push(Buffer.alloc(ANCHO * ALTO * 3)); continue; }
    const c = await fotogramaCrudo(mp4, t, ALTO, ANCHO);
    rotular(c, `${t.toFixed(2)}s`);
    crudos.push(c);
  }
  filas.push(componerFila(crudos, ANCHO, ALTO));
}
const hoja = Buffer.concat(filas);
await aJpg(hoja, ANCHO * POR_FILA, ALTO * filas.length, destino, undefined, 5);
console.log(`hoja → ${destino} (${ts.length} fotogramas, ${dur.toFixed(2)} s, ${(fs.statSync(destino).size / 1024).toFixed(0)} KB)`);
