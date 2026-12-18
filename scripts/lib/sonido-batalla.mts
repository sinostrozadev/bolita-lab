/**
 * Audio sintetizado de la BATALLA (sin muestras externas): base rítmica que sube de intensidad con el cierre, y un
 * sonido por evento (rayo, sierra, misil, explosión, recogida, escudo, nivel, puertas, eliminación, victoria),
 * colocado en el tiempo de VIDEO (respeta la cámara lenta del relato).
 */
import { crearAzar } from '../../src/lib/azar';
import { crearPista, escribirWav, golpe, barrido, midiAHz, nota, campana, masterizar, SR } from './wav.mjs';
import { EV, FUENTE, RECOGIBLES, TRAMPAS, type SimBatalla } from '../../src/plantillas/batalla/guion';
import { videoDeSim } from '../../src/plantillas/batalla/relato';
import fs from 'node:fs';
import path from 'node:path';

class Mezcla {
  L: Float32Array; R: Float32Array;
  constructor(seg: number) { this.L = crearPista(seg); this.R = crearPista(seg); }
  sonar(t: number, largo: number, fn: (p: Float32Array) => void, pan = 0, vol = 1) {
    if (t < 0) return;
    const tmp = crearPista(largo);
    fn(tmp);
    const p = Math.max(-1, Math.min(1, pan)) * 0.6;
    const gl = vol * Math.sqrt((1 - p) / 2) * Math.SQRT2, gr = vol * Math.sqrt((1 + p) / 2) * Math.SQRT2;
    const i0 = Math.round(t * SR);
    for (let i = 0; i < tmp.length && i0 + i < this.L.length; i++) { const v = tmp[i]; if (v) { this.L[i0 + i] += v * gl; this.R[i0 + i] += v * gr; } }
  }
}
const ruido = (p: Float32Array, t: number, dur: number, vol: number, semilla: number, brillo = 0.5) => golpe(p, t, { duracion: dur, volumen: vol, tono: brillo, semilla });

export const sintetizarBatalla = (sim: SimBatalla, ruta: string) => {
  const R = sim.relato!;
  const fps = sim.fps;
  const T = (f: number) => videoDeSim(R.tiempo, f) / fps;
  const total = sim.duracionFrames / fps;
  const mx = new Mezcla(total + 3);
  const pan = (x: number) => (x - sim.W / 2) / (sim.W / 2);
  const tIntro = sim.intro / fps;
  const tFin = T(sim.finF);

  // ---- Intro: cada personaje que aparece suena con una nota que sube; "¡PELEA!" con golpe grande.
  sim.ents.forEach((_, e) => {
    const t = (34 + e * 9) / fps;
    mx.sonar(t, 0.6, (p) => { nota(p, { inicio: 0, hz: midiAHz(57 + [0, 3, 5, 7, 10, 12, 15, 17, 19, 22][e % 10]), duracion: 0.1, volumen: 0.22, timbre: 'pluck' }); ruido(p, 0, 0.03, 0.08, e + 1, 0.9); }, (e / Math.max(1, sim.ents.length - 1)) * 2 - 1);
  });
  mx.sonar(0.05, 1.2, (p) => barrido(p, 0, 80, 900, 1.0, 0.12, 'sierra'));
  mx.sonar(tIntro - 14 / fps, 2.5, (p) => {
    barrido(p, 0, 140, 38, 0.8, 0.8, 'seno'); ruido(p, 0, 0.5, 0.5, 77, 0.35);
    for (const m of [45, 52, 57, 64]) nota(p, { inicio: 0, hz: midiAHz(m), duracion: 0.6, volumen: 0.09, timbre: 'sierra', ataque: 0.005, caida: 0.3, sostenido: 0.5, liberacion: 0.8 });
  });

  // ---- Base rítmica (128 bpm) desde el "¡PELEA!" hasta el final; más densa con el cierre.
  const beat = 60 / 128;
  const cierreT = (() => { const e = sim.eventos.find((x) => x[1] === EV.cierre); return e ? T(e[0]) : Infinity; })();
  const subitaT = (() => { const e = sim.eventos.find((x) => x[1] === EV.subita); return e ? T(e[0]) : Infinity; })();
  const lentos: [number, number][] = [];
  for (let i = 1; i < R.tiempo.length; i++) { const [v0, s0] = R.tiempo[i - 1], [v1, s1] = R.tiempo[i]; if (v1 - v0 > (s1 - s0) * 1.2 && s1 > s0) lentos.push([v0 / fps, v1 / fps]); }
  const enLento = (t: number) => lentos.some(([a, b]) => t >= a && t < b);
  const bajo = [45, 45, 48, 43, 45, 45, 50, 48];
  let n = 0;
  for (let t = tIntro; t < tFin + 0.2; t += beat / 2, n++) {
    const fuerte = t >= cierreT, sub = t >= subitaT;
    const duck = enLento(t) ? 0.35 : 1;
    if (n % 2 === 0) mx.sonar(t, 0.4, (p) => { barrido(p, 0, 130, 42, 0.16, 0.55 * duck, 'seno'); ruido(p, 0, 0.012, 0.12 * duck, n, 0.9); });
    else mx.sonar(t, 0.1, (p) => ruido(p, 0, 0.025, (fuerte ? 0.09 : 0.06) * duck, n * 3, 0.97), n % 4 === 1 ? -0.4 : 0.4);
    if (fuerte) mx.sonar(t + beat / 4, 0.1, (p) => ruido(p, 0, 0.018, 0.045 * duck, n * 5 + 1, 0.98), 0.2);
    if (n % 4 === 2) mx.sonar(t, 0.3, (p) => ruido(p, 0, 0.12, 0.16 * duck, n * 7, 0.6));
    const m = bajo[Math.floor(n / 4) % bajo.length] - 12 + (sub ? 2 : 0);
    mx.sonar(t, 0.4, (p) => nota(p, { inicio: 0, hz: midiAHz(m), duracion: beat / 2 - 0.03, volumen: 0.13 * duck * (fuerte ? 1.25 : 1), timbre: 'triangulo', ataque: 0.004, caida: 0.1, sostenido: 0.7, liberacion: 0.05 }));
  }
  // Colchón armónico (cambia cada 2 compases).
  for (let t = tIntro, k = 0; t < tFin; t += beat * 8, k++) {
    const raiz = bajo[(k * 2) % bajo.length] + 12;
    const menor = raiz % 12 !== 0;
    mx.sonar(t, beat * 8 + 1.5, (p) => { for (const iv of [0, menor ? 3 : 4, 7]) nota(p, { inicio: 0, hz: midiAHz(raiz + iv), duracion: beat * 8, volumen: 0.025, timbre: 'seno', ataque: 0.8, caida: 0.3, sostenido: 0.9, liberacion: 1.2 }); });
  }

  // ---- Eventos.
  let ultSierra = -1, ultChoque = -1, ultGolpe = -1;
  const az = crearAzar(5);
  for (const e of sim.eventos) {
    const [f, tipo, a, b, x, y, v] = e;
    if (f > sim.finF + 2) break;
    const t = T(f), pn = pan(x);
    void y; void b;
    if (tipo === EV.laser) {
      mx.sonar(Math.max(0, t - 0.3), 0.35, (p) => barrido(p, 0, 300, 1500, 0.3, 0.04, 'seno'), pn);
      mx.sonar(t, 0.3, (p) => { barrido(p, 0, 2600, 260, 0.16, 0.11, 'sierra'); barrido(p, 0, 1300, 180, 0.2, 0.08, 'cuadrada'); ruido(p, 0, 0.05, 0.1, f, 0.95); }, pn);
    } else if (tipo === EV.golpe) {
      if (e[7] === FUENTE.sierra) {
        if (t - ultSierra < 0.07) continue; ultSierra = t;
        mx.sonar(t, 0.15, (p) => { ruido(p, 0, 0.06, 0.16, f + 3, 0.95); nota(p, { inicio: 0, hz: 820 + az() * 300, duracion: 0.05, volumen: 0.05, timbre: 'cuadrada', liberacion: 0.03 }); }, pn);
      } else if (e[7] === FUENTE.choque) {
        if (t - ultChoque < 0.1) continue; ultChoque = t;
        mx.sonar(t, 0.25, (p) => { barrido(p, 0, 220, 70, 0.1, 0.3, 'seno'); ruido(p, 0, 0.05, 0.15, f + 9, 0.4); }, pn);
      } else if (e[7] === FUENTE.pinchos) {
        mx.sonar(t, 0.4, (p) => { ruido(p, 0, 0.08, 0.25, f + 5, 0.8); nota(p, { inicio: 0, hz: 1720, duracion: 0.05, volumen: 0.05, timbre: 'seno', caida: 0.2, sostenido: 0.1, liberacion: 0.25 }); }, pn);
      } else if (e[7] === FUENTE.laser || e[7] === FUENTE.misil) {
        if (t - ultGolpe < 0.04) continue; ultGolpe = t;
        mx.sonar(t, 0.2, (p) => { ruido(p, 0, 0.04, 0.14, f + 11, 0.7); barrido(p, 0, 400, 120, 0.06, 0.12, 'triangulo'); }, pn);
      }
    } else if (tipo === EV.misil) {
      mx.sonar(t, 0.4, (p) => { barrido(p, 0, 180, 900, 0.22, 0.06, 'sierra'); ruido(p, 0, 0.25, 0.09, f + e[7], 0.6); }, pn);
    } else if (tipo === EV.explota) {
      mx.sonar(t, 0.8, (p) => { barrido(p, 0, 150, 38, 0.4, 0.4, 'seno'); ruido(p, 0, 0.35, 0.3, f + e[7], 0.3); }, pn);
    } else if (tipo === EV.recoge) {
      const tp = RECOGIBLES[v];
      const raiz = { laser: 76, sierra: 69, misiles: 72, x2: 79, escudo: 74, botiquin: 67 }[tp] ?? 72;
      mx.sonar(t, 1.4, (p) => { [0, 4, 7, 12].forEach((iv, k) => campana(p, { inicio: k * 0.055, hz: midiAHz(raiz + iv), volumen: 0.07, largo: 0.9 })); barrido(p, 0, 400, 1600, 0.18, 0.05, 'seno'); }, pn);
      // Rótulo: golpe de presentación.
      mx.sonar(t + 0.02, 0.4, (p) => { barrido(p, 0, 90, 50, 0.18, 0.22, 'seno'); }, pn);
    } else if (tipo === EV.bloqueo) {
      mx.sonar(t, 0.6, (p) => { nota(p, { inicio: 0, hz: 1568, duracion: 0.05, volumen: 0.06, timbre: 'seno', caida: 0.3, sostenido: 0.2, liberacion: 0.4 }); nota(p, { inicio: 0, hz: 2349, duracion: 0.05, volumen: 0.04, timbre: 'seno', caida: 0.2, sostenido: 0.2, liberacion: 0.3 }); }, pn);
    } else if (tipo === EV.nivel) {
      mx.sonar(t, 1.6, (p) => { [60, 64, 67, 72, 76].forEach((m, k) => nota(p, { inicio: k * 0.06, hz: midiAHz(m + 7), duracion: 0.08, volumen: 0.07, timbre: 'cuadrada', liberacion: 0.1 })); campana(p, { inicio: 0.3, hz: midiAHz(91), volumen: 0.08, largo: 1.1 }); }, pn);
    } else if (tipo === EV.puerta) {
      if (v === 0) mx.sonar(t, 1.2, (p) => { barrido(p, 0, 900, 120, 0.6, 0.16, 'sierra'); nota(p, { inicio: 0.05, hz: midiAHz(62), duracion: 0.2, volumen: 0.1, timbre: 'cuadrada' }); nota(p, { inicio: 0.3, hz: midiAHz(55), duracion: 0.35, volumen: 0.1, timbre: 'cuadrada' }); }, pn);
      else mx.sonar(t, 1.2, (p) => { barrido(p, 0, 200, 1400, 0.5, 0.12, 'sierra'); [72, 76, 79, 84].forEach((m, k) => campana(p, { inicio: k * 0.05, hz: midiAHz(m), volumen: 0.07, largo: 0.8 })); }, pn);
    } else if (tipo === EV.base) {
      mx.sonar(t, 1, (p) => { ruido(p, 0, 0.5, 0.18, f + 13, 0.25); barrido(p, 0, 90, 40, 0.5, 0.18, 'seno'); }, pn);
    } else if (tipo === EV.cierre || tipo === EV.subita) {
      const rapido = tipo === EV.subita;
      mx.sonar(t, 2.2, (p) => { for (let k = 0; k < 4; k++) { nota(p, { inicio: k * (rapido ? 0.2 : 0.4), hz: rapido ? 988 : 784, duracion: 0.14, volumen: 0.06, timbre: 'cuadrada' }); nota(p, { inicio: k * (rapido ? 0.2 : 0.4) + (rapido ? 0.1 : 0.2), hz: rapido ? 740 : 587, duracion: 0.14, volumen: 0.06, timbre: 'cuadrada' }); } });
    } else if (tipo === EV.elimina) {
      // Inspiración antes (cámara lenta) y gran golpe.
      mx.sonar(Math.max(0, t - 0.35), 0.4, (p) => barrido(p, 0, 120, 900, 0.35, 0.07, 'seno'), pn);
      mx.sonar(t, 3, (p) => {
        barrido(p, 0, 170, 28, 1.1, 0.9, 'seno'); ruido(p, 0, 0.7, 0.5, f + 31, 0.3); ruido(p, 0, 0.12, 0.3, f + 32, 0.95);
        for (let k = 0; k < 10; k++) nota(p, { inicio: 0.02 + k * 0.03, hz: 2400 + az() * 3600, duracion: 0.015, volumen: 0.05, timbre: 'seno', liberacion: 0.06 });
        [57, 60, 64].forEach((m) => campana(p, { inicio: 0.05, hz: midiAHz(m), volumen: 0.07, largo: 1.6 }));
      }, pn);
    } else if (tipo === EV.gana) {
      mx.sonar(t + 0.8, 6, (p) => {
        const acordes = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79, 84]];
        acordes.forEach((ac, k) => ac.forEach((m) => { nota(p, { inicio: k * 0.32, hz: midiAHz(m), duracion: k === 3 ? 1.8 : 0.26, volumen: 0.07, timbre: 'cuadrada', liberacion: k === 3 ? 1.2 : 0.1 }); campana(p, { inicio: k * 0.32, hz: midiAHz(m + 12), volumen: 0.05, largo: 1.4 }); }));
        barrido(p, 0, 60, 30, 1.2, 0.4, 'seno');
      });
    }
  }
  // Trampas que aparecen.
  for (const [, f0, , tipoI, x] of sim.trampas) {
    if (f0 > sim.finF) continue;
    const t = T(f0) + (TRAMPAS[tipoI] === 'pinchos' ? 0.5 : 0);
    mx.sonar(t, 0.6, (p) => { barrido(p, 0, 1200, 3200, 0.18, 0.05, 'sierra'); ruido(p, 0, 0.1, 0.12, f0, 0.85); }, pan(x));
  }
  // Recogibles que caen.
  for (const [id, f0, , , x] of sim.items) {
    if (f0 > sim.finF) continue;
    mx.sonar(T(f0), 0.6, (p) => { barrido(p, 0, 1500, 400, 0.4, 0.035, 'seno'); }, pan(x));
    mx.sonar(T(f0) + 0.45, 0.3, (p) => ruido(p, 0, 0.06, 0.1, id, 0.4), pan(x));
  }
  // Relato: un "tic" suave por línea nueva.
  for (const l of R.narracion) mx.sonar(l.f0 / fps, 0.2, (p) => nota(p, { inicio: 0, hz: 1318, duracion: 0.03, volumen: 0.035, timbre: 'seno', liberacion: 0.08 }), 0.8);
  // Cola: acorde largo.
  mx.sonar(tFin + 2, total - tFin, (p) => { for (const m of [48, 55, 60, 64]) nota(p, { inicio: 0, hz: midiAHz(m), duracion: Math.max(0.5, total - tFin - 4), volumen: 0.035, timbre: 'seno', ataque: 1, caida: 0.5, sostenido: 0.9, liberacion: 1.5 }); });

  const N = Math.round(total * SR);
  const canales = [mx.L.slice(0, N), mx.R.slice(0, N)];
  const fd = Math.round(1.2 * SR);
  for (const ch of canales) for (let i = 0; i < fd; i++) ch[N - 1 - i] *= i / fd;
  masterizar(canales, { rmsDb: -16, techoDb: -2 });
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  escribirWav(ruta, canales);
};
