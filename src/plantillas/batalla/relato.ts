/**
 * RELATO de una batalla, generado desde los eventos de la simulación (sin azar nuevo, sin voz):
 *  - narración en texto para el panel lateral (relator deportivo, ≤ 8 palabras, ≥ 1,5 s, sin repetir frase, callada
 *    cuando no pasa nada importante),
 *  - rótulos de poderes (al recogerlos y al rematar con ellos),
 *  - mapa de tiempo video→simulación con cámara lenta en cada eliminación.
 * Puro (sin React ni Node). Lo llama scripts/simular-batalla.mts --preparar.
 */
import { EV, ESTADO_N, RECOGIBLES, FUENTE, vidaMaxEn, type SimBatalla, type Relato, type LineaRelato, type Rotulo } from './guion';
import { PODERES, type ClavePoder } from './poderes';

const FRASES: Record<string, string[]> = {
  inicio: ['¡Arranca la batalla!', '¡Ocho entran, uno solo sale!'],
  primerGolpe: ['{A} pega primero.', '¡Primer golpe para {A}!'],
  elimina: ['¡{A} elimina a {B}!', '¡{B} queda fuera!', '¡Cae {B}! Lo saca {A}.', '¡Golpe final de {A} sobre {B}!', '¡{B} se despide de la arena!', '¡{A} deja fuera a {B}!', '¡Se apaga {B}!'],
  eliminaSolo: ['¡La arena se traga a {B}!', '¡{B} cae sin rival cerca!'],
  racha: ['¡{A} está imparable!', '¡Otra más para {A}!', '¡{A} no perdona a nadie!'],
  nivel: ['¡{A} sube a nivel {N}!', '{A} crece: nivel {N}.', '¡{A} ya es nivel {N}!', '¡Nivel {N} para {A}!'],
  hilo: ['¡{A} queda con un hilo de vida!', '¡{A} al borde del abismo!', '¡{A} a un golpe de caer!', '¡Ojo: {A} casi no tiene vida!'],
  casi: ['¡{A} sobrevive de milagro!', '¡Increíble, {A} sigue en pie!', '¡{A} se niega a caer!'],
  remontada: ['¡Remontada de {A}!', '¡{A} da vuelta la pelea!', '¡{A} vuelve desde el fondo!'],
  lider: ['{A} toma la delantera.', 'Nuevo líder: {A}.', '{A} pasa al frente.'],
  cierre: ['¡La arena empieza a cerrarse!', '¡Las paredes avanzan!'],
  subita: ['¡Muerte súbita! Todos pierden vida.'],
  puertaDiv2: ['¡{A} cruza la PUERTA MITAD!', '¡Ay! {A} pierde la mitad.'],
  puertaX2: ['¡{A} cruza la PUERTA DOBLE!'],
  base: ['¡Cae la base de {A}!', '{A} se queda sin base.'],
  quedan3: ['¡Quedan tres!'],
  duelo: ['¡Duelo final: {A} contra {B}!'],
  gana: ['¡{A} GANA LA BATALLA!'],
};
const PRIO: Record<string, number> = { gana: 10, duelo: 9, racha: 8, elimina: 7, eliminaSolo: 7, remontada: 7, casi: 6, hilo: 6, quedan3: 5, subita: 5, cierre: 5, inicio: 4, puertaDiv2: 4, puertaX2: 3, base: 3, nivel: 3, primerGolpe: 3, lider: 2 };
const COLOR: Record<string, string> = { gana: '#FFE23D', duelo: '#FFE23D', racha: '#FF8A3D', elimina: '#FF4D5B', eliminaSolo: '#FF4D5B', remontada: '#3DFF8F', casi: '#3DFF8F', hilo: '#FF4D5B', quedan3: '#FFE23D', subita: '#FF4D5B', cierre: '#FF8A3D', inicio: '#2EF2FF', puertaDiv2: '#FF4D5B', puertaX2: '#FFE23D', base: '#A9A9C7', nivel: '#C8FF3D', primerGolpe: '#2EF2FF', lider: '#2EF2FF' };

/** Mapa de tiempo con cámara lenta: [cuadroVideo, cuadroSim]. */
export const mapaTiempo = (sim: SimBatalla): [number, number][] => {
  const segs: { a: number; b: number; k: number }[] = [];
  const elims = sim.eventos.filter((e) => e[1] === EV.elimina).map((e) => e[0]);
  elims.forEach((f, i) => {
    const ult = i === elims.length - 1;
    segs.push(ult ? { a: f - 24, b: f + 36, k: 0.3 } : { a: f - 8, b: f + 22, k: 0.45 });
  });
  segs.sort((x, y) => x.a - y.a);
  const n: [number, number][] = [[0, 0], [sim.intro, 0]];
  let v = sim.intro, s = 0;
  for (const g of segs) {
    const a = Math.max(g.a, s);
    if (g.b <= a) continue;
    v += a - s; s = a; n.push([v, s]);
    v += (g.b - a) / g.k; s = g.b; n.push([Math.round(v), s]); v = Math.round(v);
  }
  v += sim.frames - 1 - s; n.push([v, sim.frames - 1]);
  return n;
};
export const simDeVideo = (m: [number, number][], v: number) => {
  if (v <= m[0][0]) return m[0][1];
  for (let i = 1; i < m.length; i++) if (v <= m[i][0]) { const [v0, s0] = m[i - 1], [v1, s1] = m[i]; return v1 === v0 ? s1 : s0 + ((v - v0) * (s1 - s0)) / (v1 - v0); }
  return m[m.length - 1][1];
};
export const videoDeSim = (m: [number, number][], s: number) => {
  for (let i = 1; i < m.length; i++) if (s <= m[i][1] && m[i][1] > m[i - 1][1]) { const [v0, s0] = m[i - 1], [v1, s1] = m[i]; if (s >= s0) return v0 + ((s - s0) * (v1 - v0)) / (s1 - s0); }
  return m[m.length - 1][0] + (s - m[m.length - 1][1]);
};

export const construirRelato = (sim: SimBatalla): Relato => {
  const tiempo = mapaTiempo(sim);
  const V = (f: number) => Math.round(videoDeSim(tiempo, f));
  const nombre = (i: number) => sim.ents[i]?.nombre ?? '';
  const E = sim.ents.length;
  const hp = (e: number, f: number) => sim.est[e][f * ESTADO_N + 2];
  const vmax = (e: number, f: number) => vidaMaxEn(sim.ents[e].vida, sim.est[e][f * ESTADO_N + 3] & 15, sim.vidaExtra);

  // 1) Candidatos (cuadro de VIDEO).
  type Cand = { v: number; clave: string; A?: number; B?: number; N?: number };
  const cands: Cand[] = [{ v: sim.intro + 6, clave: 'inicio' }];
  const golpe1 = sim.eventos.find((e) => e[1] === EV.golpe && e[2] >= 0);
  if (golpe1) cands.push({ v: V(golpe1[0]), clave: 'primerGolpe', A: golpe1[2] });
  const kills: Record<number, number[]> = {};
  let vivos = E;
  const elims = sim.eventos.filter((e) => e[1] === EV.elimina);
  for (const e of sim.eventos) {
    const [f, tipo, a, b] = e;
    if (f > sim.finF) break;
    if (tipo === EV.elimina) {
      vivos--;
      if (vivos >= 1) cands.push({ v: V(f), clave: a >= 0 ? 'elimina' : 'eliminaSolo', A: a, B: b });
      if (a >= 0) { (kills[a] ??= []).push(f); const k = kills[a]; if (k.length >= 2 && vivos > 2) cands.push({ v: V(f) + 100, clave: 'racha', A: a }); }
      if (vivos === 3) cands.push({ v: V(f) + 110, clave: 'quedan3' });
      if (vivos === 2) {
        const dos = sim.ents.map((_, i) => i).filter((i) => hp(i, Math.min(sim.frames - 1, f + 1)) > 0);
        cands.push({ v: V(f) + 110, clave: 'duelo', A: dos[0], B: dos[1] });
      }
    }
    if (tipo === EV.nivel && e[6] >= 3) cands.push({ v: V(f), clave: 'nivel', A: a, N: e[6] });
    if (tipo === EV.casi) cands.push({ v: V(f), clave: 'casi', A: a });
    if (tipo === EV.puerta) cands.push({ v: V(f), clave: e[6] ? 'puertaX2' : 'puertaDiv2', A: a });
    if (tipo === EV.base && hp(a, f) > 0) cands.push({ v: V(f), clave: 'base', A: a });
    if (tipo === EV.cierre) cands.push({ v: V(f), clave: 'cierre' });
    if (tipo === EV.subita) cands.push({ v: V(f), clave: 'subita' });
    if (tipo === EV.gana) cands.push({ v: V(f) + 40, clave: 'gana', A: a });
  }
  void elims;
  // Hilo de vida (< 12 %) y líder / remontada (muestras cada 0,25 s).
  const hilo = new Set<number>();
  let lider = -1, cand = -1, desde = 0;
  const bajo: number[] = Array(E).fill(-999);
  for (let f = 60; f <= sim.finF; f += 15) {
    for (let e = 0; e < E; e++) {
      const h = hp(e, f); if (h <= 0) continue;
      const fr = h / vmax(e, f);
      if (fr < 0.3) bajo[e] = f;
      if (fr < 0.12 && !hilo.has(e)) { hilo.add(e); cands.push({ v: V(f), clave: 'hilo', A: e }); }
      if (fr > 0.4) hilo.delete(e);
    }
    let m = -1, mv = -1;
    for (let e = 0; e < E; e++) if (hp(e, f) > mv) { mv = hp(e, f); m = e; }
    if (m !== cand) { cand = m; desde = f; }
    if (cand !== lider && f - desde >= 120) {
      if (lider >= 0) cands.push({ v: V(f), clave: f - bajo[cand] < 20 * 60 ? 'remontada' : 'lider', A: cand });
      lider = cand;
    }
  }
  cands.sort((x, y) => x.v - y.v || PRIO[y.clave] - PRIO[x.clave]);

  // 2) Agenda: una línea a la vez, ≥ 1,67 s; una de prioridad mayor puede entrar tras 1,5 s; las que no caben se
  //    esperan ≤ 1,3 s (si son de prioridad ≥ 6) o se descartan. Ninguna plantilla se repite.
  const usadas = new Set<string>();
  const MIN = 100, MAXV = 200, CORTE = 90, ESPERA = 80;
  const lineas: LineaRelato[] = [];
  const frase = (c: Cand) => {
    const lista = FRASES[c.clave].filter((p) => !usadas.has(p));
    if (!lista.length) return null;
    const p = lista[(c.v * 7 + (c.A ?? 0) * 3 + (c.B ?? 0)) % lista.length];
    usadas.add(p);
    return p.replace('{A}', nombre(c.A ?? -1)).replace('{B}', nombre(c.B ?? -1)).replace('{N}', String(c.N ?? ''));
  };
  for (const c of cands) {
    const p = PRIO[c.clave];
    const prev = lineas[lineas.length - 1];
    let v = c.v;
    if (prev && v < prev.f1) {
      const puede = v - prev.f0 >= MIN || (p > prev.prioridad && v - prev.f0 >= CORTE);
      if (!puede) {
        const libre = prev.f0 + (p > prev.prioridad ? CORTE : MIN);
        if (p >= 6 && libre - v <= ESPERA) v = libre; else continue;
      }
    }
    // Nada sobre alguien que ya cayó (salvo su propia eliminación) y una sola racha / un solo "hilo" por combatiente.
    if (c.A !== undefined && c.A >= 0 && !['elimina', 'eliminaSolo', 'gana'].includes(c.clave)) {
      const fs = Math.min(sim.frames - 1, Math.round(simDeVideo(tiempo, v)));
      if (hp(c.A, fs) <= 0) continue;
    }
    if (c.clave === 'racha' || c.clave === 'hilo') { const k = `${c.clave}:${c.A}`; if (usadas.has(k)) continue; usadas.add(k); }
    const t = frase(c);
    if (!t) continue;
    if (prev && v < prev.f1) prev.f1 = v;
    lineas.push({ f0: v, f1: v + MAXV, texto: t, color: COLOR[c.clave], prioridad: p });
  }
  // La del ganador queda hasta el final.
  const ult = lineas[lineas.length - 1];
  if (ult && ult.prioridad === 10) ult.f1 = 1e9;

  // 3) Rótulos de poderes: al recoger y al rematar con un poder. Uno por entidad a la vez; máximo 2 en pantalla.
  const rotulos: Rotulo[] = [];
  const DUR = 78;
  const meter = (r: Rotulo) => {
    const enPantalla = rotulos.filter((o) => o.f1 > r.f0);
    if (enPantalla.some((o) => o.ent === r.ent)) { if (!r.uso) return; for (const o of enPantalla) if (o.ent === r.ent) o.f1 = r.f0; }
    if (rotulos.filter((o) => o.f1 > r.f0).length >= 2 && !r.uso) return;
    rotulos.push(r);
  };
  const fuenteAPoder: Record<number, ClavePoder> = { [FUENTE.laser]: 'laser', [FUENTE.sierra]: 'sierra', [FUENTE.misil]: 'misiles' };
  for (let k = 0; k < sim.eventos.length; k++) {
    const e = sim.eventos[k];
    if (e[0] > sim.finF) break;
    if (e[1] === EV.recoge) { const p = RECOGIBLES[e[6]] as ClavePoder; meter({ f0: V(e[0]), f1: V(e[0]) + DUR, ent: e[2], poder: p, texto: PODERES[p].nombre, uso: false }); }
    if (e[1] === EV.puerta) { const p: ClavePoder = e[6] ? 'puerta-x2' : 'puerta-div2'; meter({ f0: V(e[0]), f1: V(e[0]) + DUR, ent: e[2], poder: p, texto: PODERES[p].nombre, uso: true }); }
    if (e[1] === EV.elimina && e[2] >= 0) {
      // ¿Con qué lo remató? El último golpe de A sobre B.
      for (let j = k - 1; j >= 0 && j > k - 40; j--) {
        const h = sim.eventos[j];
        if (h[1] === EV.golpe && h[2] === e[2] && h[3] === e[3]) { const p = fuenteAPoder[h[7]]; if (p) meter({ f0: V(e[0]) + 4, f1: V(e[0]) + 4 + DUR + 12, ent: e[2], poder: p, texto: `¡${PODERES[p].nombre}!`, uso: true }); break; }
      }
    }
  }
  return { narracion: lineas, rotulos, tiempo };
};
