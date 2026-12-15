/**
 * Riesgo fotosensible aproximado: luminancia media por cuadro (30 fps, 64×36) y "destellos" = subidas de luminancia
 * media ≥ 10 % del rango seguidas de bajada ≥ 10 % en < 0,5 s. Informa el máximo de destellos por segundo (umbral WCAG: 3).
 *   npx tsx scripts/medir-destellos.mts <mp4>
 */
import { correrBinario, FFMPEG_R } from './lib/fotogramas.mjs';
const mp4 = process.argv[2];
const A = 64, H = 36, FPS = 30;
const r = await correrBinario(FFMPEG_R, ['-v', 'error', '-i', mp4, '-vf', `scale=${A}:${H},format=gray`, '-r', String(FPS), '-c:v', 'rawvideo', '-pix_fmt', 'gray', '-f', 'image2pipe', 'pipe:1']);
const n = Math.floor(r.datos.length / (A * H));
const L: number[] = [];
for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < A * H; j++) s += r.datos[i * A * H + j]; L.push(s / (A * H) / 255); }
const destellos: number[] = [];
for (let i = 1; i < n; i++) {
  if (L[i] - L[i - 1] < 0.1) continue;
  const pico = L[i];
  for (let j = i + 1; j < Math.min(n, i + FPS / 2); j++) if (pico - L[j] >= 0.1) { destellos.push(i / FPS); break; }
}
let max = 0, tMax = 0;
for (const t of destellos) { const c = destellos.filter((x) => x >= t && x < t + 1).length; if (c > max) { max = c; tMax = t; } }
console.log(`${n} cuadros · luminancia media ${(L.reduce((a, b) => a + b, 0) / n).toFixed(3)} · destellos ${destellos.length} · máx ${max}/s (en ${tMax.toFixed(1)} s)`);
console.log('instantes:', destellos.map((t) => t.toFixed(1)).join(' '));
