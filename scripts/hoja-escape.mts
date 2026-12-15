/** Hoja de contacto 4×N desde una lista de JPG (mismo tamaño): npx tsx scripts/hoja-escape.mts <salida.jpg> <img…> */
import { correrBinario, FFMPEG_R, componerFila, aJpg } from './lib/fotogramas.mjs';
const [salida, ...imgs] = process.argv.slice(2);
const A = 480, H = 270;
const crudo = async (i: string) => {
  const r = await correrBinario(FFMPEG_R, ['-v', 'error', '-i', i, '-frames:v', '1', '-vf', `scale=${A}:${H}`, '-c:v', 'rawvideo', '-pix_fmt', 'rgb24', '-f', 'image2pipe', 'pipe:1']);
  if (r.datos.length !== A * H * 3) throw new Error(`${i}: ${r.error}`);
  return r.datos;
};
const crudos: Buffer[] = [];
for (const i of imgs) crudos.push(await crudo(i));
const filas: Buffer[] = [];
for (let i = 0; i < crudos.length; i += 4) {
  const f = crudos.slice(i, i + 4);
  while (f.length < 4) f.push(Buffer.alloc(A * H * 3));
  filas.push(componerFila(f, A, H));
}
await aJpg(Buffer.concat(filas), A * 4, H * filas.length, salida, undefined, 3);
console.log(salida);
