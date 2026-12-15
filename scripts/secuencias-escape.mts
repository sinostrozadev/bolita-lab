/**
 * Hojas de SECUENCIAS del video real (12 cuadros seguidos en 2 s por hoja) para la revisión en movimiento.
 *   npx tsx scripts/secuencias-escape.mts <mp4> <dir> nombre:segundo [nombre:segundo …]
 */
import fs from 'node:fs';
import path from 'node:path';
import { correrBinario, FFMPEG_R, componerFila, aJpg } from './lib/fotogramas.mjs';
const [mp4, dir, ...pares] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
const A = 480, H = 270, N = 12;
for (const par of pares) {
  const [nombre, s] = par.split(':');
  const r = await correrBinario(FFMPEG_R, ['-v', 'error', '-ss', s, '-i', mp4, '-vf', `scale=${A}:${H}`, '-r', '6', '-frames:v', String(N), '-c:v', 'rawvideo', '-pix_fmt', 'rgb24', '-f', 'image2pipe', 'pipe:1']);
  const tam = A * H * 3;
  const crudos: Buffer[] = [];
  for (let i = 0; i + tam <= r.datos.length; i += tam) crudos.push(r.datos.subarray(i, i + tam));
  const filas: Buffer[] = [];
  for (let i = 0; i < crudos.length; i += 4) { const f = crudos.slice(i, i + 4); while (f.length < 4) f.push(Buffer.alloc(tam)); filas.push(componerFila(f, A, H)); }
  const salida = path.join(dir, `${nombre}-${s}s.jpg`);
  await aJpg(Buffer.concat(filas), A * 4, H * filas.length, salida, undefined, 3);
  console.log(salida, crudos.length, 'cuadros');
}
