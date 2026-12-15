/** Mide un wav (16 bits o float): pico, RMS global y por segundo, huecos de silencio. npx tsx scripts/medir-audio.mts <wav> */
import fs from 'node:fs';
const b = fs.readFileSync(process.argv[2]);
const ch = b.readUInt16LE(22), sr = b.readUInt32LE(24), bits = b.readUInt16LE(34);
let off = 12; while (b.toString('ascii', off, off + 4) !== 'data') off += 8 + b.readUInt32LE(off + 4);
const data = off + 8, n = Math.floor((b.length - data) / (bits / 8) / ch);
const rd = (i: number, c: number) => bits === 16 ? b.readInt16LE(data + (i * ch + c) * 2) / 32768 : b.readFloatLE(data + (i * ch + c) * 4);
let pico = 0, tot = 0; const seg: number[] = [];
for (let s = 0; s < n; s += sr) { let a = 0, m = 0; for (let i = s; i < Math.min(n, s + sr); i++) for (let c = 0; c < ch; c++) { const v = rd(i, c); a += v * v; m++; pico = Math.max(pico, Math.abs(v)); } tot += a; seg.push(10 * Math.log10(a / m + 1e-12)); }
const o = [...seg].sort((x, y) => x - y);
console.log(`dur ${(n / sr).toFixed(1)} s · pico ${(20 * Math.log10(pico)).toFixed(2)} dBFS · RMS global ${(10 * Math.log10(tot / (n * ch))).toFixed(1)} dB · por segundo: min ${o[0].toFixed(1)} p10 ${o[Math.floor(o.length * 0.1)].toFixed(1)} med ${o[o.length >> 1].toFixed(1)} p90 ${o[Math.floor(o.length * 0.9)].toFixed(1)} max ${o[o.length - 1].toFixed(1)}`);
console.log('segundos < -35 dB:', seg.map((v, i) => [i, v]).filter(([, v]) => v < -35).map(([i]) => i).join(' ') || 'ninguno');
