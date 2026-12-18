/**
 * MOTOR de "batalla en una pantalla": guion (configuración) + semilla → simulación determinista grabada cuadro a cuadro.
 * Sin React ni Node: lo usan scripts/simular-batalla.mts (buscar semillas, preparar) y nada más; Remotion solo lee el
 * JSON resultante. Todo azar sale de crearAzar(semilla) → misma semilla, mismo video.
 *
 * Piezas: arena rectangular que se cierra (+ muerte súbita), obstáculos, bases que curan, armas (láser, sierra, misiles;
 * nivel 1–3 cada una), recogibles (armas, ×2, escudo, botiquín), trampas (pinchos, puerta ÷2, puerta ×2), niveles por XP
 * (daño hecho + eliminaciones: más grande, más vida, arma gratis), equipos, oleadas y reglas de victoria.
 */
import { crearAzar } from '../../lib/azar';
import {
  EV, FUENTE, ESTADO_N, RECOGIBLES, TRAMPAS, ARMAS, empacar, arenaEn, nivelDeXp, radioEn, vidaMaxEn,
  type GuionBatalla, type Entidad, type SimBatalla, type SimEntidad, type Drama, type Arma, type Recogible, type Trampa,
} from './guion';

export const FPS = 60;
const SUB = 2;
const DT = 1 / (FPS * SUB);

/** Parámetros de las armas por nivel (1..3). Afinados para que una pelea dure 60–90 s con 8 entidades. */
export const PARAM = {
  laser: { alcance: [0, 340, 390, 440], cada: [0, 1.15, 0.9, 0.7], dano: [0, 8, 10, 12], rayo: 14 },
  sierra: { hojas: [0, 2, 3, 4], dano: [0, 3.2, 3.6, 4], cada: 0.22, hoja: 18, vel: 7 },
  misiles: { cada: [0, 2.4, 2.1, 1.8], cuantos: [0, 2, 3, 4], dano: 7, vel: 430, giro: 4.2, vida: 2.6, radio: 70, salpica: 3 },
  choque: { dano: 3, cada: 0.7 },
  pinchos: { radio: 42, dano: 11, cada: 0.6 },
  puerta: { largo: 170, grosor: 14 },
  x2: 9, escudo: 6, botiquin: 0.35, base: { radio: 95, cura: 2.5 },
  muro: 7, // vida/s al quedar aplastado contra el muro mientras se cierra
};

type Ent = {
  i: number; cfg: Entidad; x: number; y: number; vx: number; vy: number; hp: number; xp: number; nivel: number;
  armas: Record<Arma, number>; escudoHasta: number; x2Hasta: number; vivo: boolean; nace: number; muere: number;
  objetivo: number; reObj: number; proxLaser: number; proxMisil: number; proxSierra: number; deambula: number;
  ultAtacante: number; ultAtaqueT: number; base: [number, number] | null; baseViva: boolean; equipo: string | null;
  choque: Map<number, number>; pincho: Map<number, number>; minHp: number; casiDicho: boolean; az: () => number;
};
type Item = { id: number; f0: number; f1: number; tipo: number; x: number; y: number; por: number };
type Tram = { id: number; f0: number; f1: number; tipo: number; x: number; y: number; o: number; usada: boolean };
type Mis = { id: number; a: number; b: number; x: number; y: number; vx: number; vy: number; f0: number; t: number; pts: number[]; vivo: boolean };

const norm = (x: number, y: number) => { const m = Math.hypot(x, y) || 1; return [x / m, y / m]; };
const elegir = <K extends string>(pesos: Partial<Record<K, number>>, orden: readonly K[], u: number): K => {
  const tot = orden.reduce((a, k) => a + (pesos[k] ?? 0), 0);
  let r = u * tot;
  for (const k of orden) { r -= pesos[k] ?? 0; if (r <= 0 && (pesos[k] ?? 0) > 0) return k; }
  return orden.find((k) => (pesos[k] ?? 0) > 0) ?? orden[0];
};

export const simular = (g: GuionBatalla, semilla = g.semilla): SimBatalla => {
  const az = crearAzar(semilla * 2654435761 + 97);
  const W = g.arena.ancho, H = g.arena.alto;
  const N = g.niveles;
  const eventos: number[][] = [];
  const items: Item[] = [], trampas: Tram[] = [], misiles: Mis[] = [];
  let idSig = 1;
  const ev = (f: number, tipo: number, a: number, b: number, x: number, y: number, v = 0, w = 0) =>
    eventos.push([f, tipo, a, b, Math.round(x), Math.round(y), Math.round(v * 10) / 10, w]);

  // ---- entidades
  const todas: { cfg: Entidad; nace: number }[] = [...g.entidades.map((cfg) => ({ cfg, nace: 0 })), ...g.oleadas.flatMap((o) => o.entidades.map((cfg) => ({ cfg, nace: Math.round(o.en * FPS) })))];
  const n0 = g.entidades.length;
  const fase = az() * Math.PI * 2;
  const ents: Ent[] = todas.map(({ cfg, nace }, i) => {
    let x: number, y: number;
    if (cfg.pos) { x = cfg.pos[0] * W; y = cfg.pos[1] * H; }
    else if (i < n0) { const a = fase + (i * 2 * Math.PI) / n0; x = W / 2 + Math.cos(a) * (W / 2 - 120); y = H / 2 + Math.sin(a) * (H / 2 - 110); }
    else { const a = az() * Math.PI * 2; x = W / 2 + Math.cos(a) * (W / 2 - 60); y = H / 2 + Math.sin(a) * (H / 2 - 60); }
    const armas = { laser: 0, sierra: 0, misiles: 0 } as Record<Arma, number>;
    for (const a of cfg.armas) armas[a] = Math.min(3, armas[a] + 1);
    return {
      i, cfg, x, y, vx: 0, vy: 0, hp: cfg.vida, xp: 0, nivel: 1, armas, escudoHasta: 0, x2Hasta: 0, vivo: nace === 0, nace, muere: -1,
      objetivo: -1, reObj: 0, proxLaser: 0.5 + az(), proxMisil: 1 + az(), proxSierra: 0, deambula: az() * 100, ultAtacante: -1, ultAtaqueT: -99,
      base: g.bases && nace === 0 && cfg.ia === 'cazador' ? [x, y] : null, baseViva: g.bases && nace === 0 && cfg.ia === 'cazador', equipo: cfg.equipo ?? null,
      choque: new Map(), pincho: new Map(), minHp: 1, casiDicho: false, az: crearAzar(semilla * 31 + i * 7717 + 5),
    };
  });
  const E = ents.length;
  const enemigos = (a: Ent, b: Ent) => a !== b && (a.equipo === null || a.equipo !== b.equipo);
  const radio = (e: Ent) => radioEn(e.cfg.radio, e.nivel, N.crecimiento);
  const vmax = (e: Ent) => vidaMaxEn(e.cfg.vida, e.nivel, N.vidaExtra);
  const vivos = () => ents.filter((e) => e.vivo);

  const fMax = Math.round(g.duracionMax * FPS);
  const est: number[][] = ents.map(() => []);
  let finF = -1, ganador = -1, cierreDicho = false, subitaDicha = false;
  const post = Math.round((g.outro + 0.5) * FPS);

  const terminado = (): number | null => {
    const v = vivos();
    if (typeof g.victoria === 'object') {
      const obj = ents.find((e) => e.cfg.nombre === (g.victoria as { objetivo: string }).objetivo);
      if (obj && !obj.vivo) return obj.ultAtacante >= 0 ? obj.ultAtacante : v[0]?.i ?? -1;
      if (obj && v.every((e) => !enemigos(e, obj) || e === obj) && ents.every((e) => e.nace <= f0g)) return obj.i;
      return null;
    }
    const pendientes = ents.some((e) => e.nace > f0g);
    if (pendientes) return null;
    if (g.victoria === 'ultimo-equipo') { const eq = new Set(v.map((e) => e.equipo)); return eq.size <= 1 ? (v.sort((a, b) => b.hp - a.hp)[0]?.i ?? -1) : null; }
    return v.length <= 1 ? (v[0]?.i ?? -1) : null;
  };
  let f0g = 0;

  const danar = (f: number, a: Ent | null, b: Ent, d: number, fuente: number, t: number) => {
    if (!b.vivo || d <= 0) return;
    if (b.escudoHasta > t && fuente !== FUENTE.subita) { ev(f, EV.bloqueo, a?.i ?? -1, b.i, b.x, b.y); return; }
    const mult = a && a.x2Hasta > t ? 2 : 1;
    const dd = d * mult * g.dano;
    b.hp -= dd;
    ev(f, EV.golpe, a?.i ?? -1, b.i, b.x, b.y, dd, fuente);
    if (a) { b.ultAtacante = a.i; b.ultAtaqueT = t; if (a.vivo) ganarXp(f, a, dd * N.xpPorDano, t); }
    if (b.hp <= 0) {
      b.hp = 0; b.vivo = false; b.muere = f;
      const k = t - b.ultAtaqueT < 5 ? b.ultAtacante : -1;
      ev(f, EV.elimina, k, b.i, b.x, b.y);
      if (k >= 0 && ents[k].vivo) ganarXp(f, ents[k], N.xpPorEliminar, t);
    }
  };
  const ganarXp = (f: number, e: Ent, xp: number, t: number) => {
    e.xp += xp;
    const n = nivelDeXp(N.umbrales, e.xp);
    while (e.nivel < n) {
      const antes = vmax(e);
      e.nivel++;
      e.hp = Math.min(vmax(e), e.hp + (vmax(e) - antes) + 0.25 * vmax(e));
      // Arma gratis en niveles impares (3, 5, 7…): sube la que menos tiene.
      const libres = ARMAS.filter((a) => e.armas[a] < 3);
      if (libres.length && e.nivel % 2 === 1) { const a = libres.sort((p, q) => e.armas[p] - e.armas[q] || e.az() - 0.5)[0]; e.armas[a]++; }
      ev(f, EV.nivel, e.i, -1, e.x, e.y, e.nivel);
      void t;
    }
  };

  const libreEn = (ar: ReturnType<typeof arenaEn>, margen: number) => {
    for (let k = 0; k < 30; k++) {
      const x = ar.x0 + margen + az() * (ar.x1 - ar.x0 - 2 * margen), y = ar.y0 + margen + az() * (ar.y1 - ar.y0 - 2 * margen);
      if (g.arena.obstaculos.some((o) => x > o.x - margen && x < o.x + o.w + margen && y > o.y - margen && y < o.y + o.h + margen)) continue;
      if (ents.some((e) => e.vivo && Math.hypot(e.x - x, e.y - y) < radio(e) + margen)) continue;
      return [x, y];
    }
    return [(ar.x0 + ar.x1) / 2, (ar.y0 + ar.y1) / 2];
  };

  let proxItem = g.recogibles.primero, proxTrampa = g.trampas.primero;
  for (let f = 0; f < fMax + post; f++) {
    f0g = f;
    for (let s = 0; s < SUB; s++) {
      const t = (f * SUB + s) * DT;
      const ar = arenaEn(W, H, g.arena.cierre, t);
      const enJuego = finF < 0;
      if (s === 0 && enJuego) {
        if (!cierreDicho && t >= g.arena.cierre.desde) { cierreDicho = true; ev(f, EV.cierre, -1, -1, W / 2, H / 2); }
        // Nacen las oleadas.
        for (const e of ents) if (!e.vivo && e.muere < 0 && e.nace === f && f > 0) { e.vivo = true; ev(f, EV.oleada, e.i, -1, e.x, e.y); }
        // Recogibles.
        const activos = items.filter((it) => it.f1 < 0);
        const tocaInicial = f === Math.round(g.recogibles.primero * FPS);
        if ((t >= proxItem && activos.length < g.recogibles.max) || tocaInicial) {
          const cuantos = tocaInicial ? g.recogibles.inicial : 1;
          for (let k = 0; k < cuantos; k++) {
            const tipo = elegir(g.recogibles.pesos, RECOGIBLES, az());
            const [x, y] = libreEn(ar, 70);
            items.push({ id: idSig++, f0: f, f1: -1, tipo: RECOGIBLES.indexOf(tipo as Recogible), x, y, por: -1 });
          }
          proxItem = t + g.recogibles.cada * (0.7 + 0.6 * az());
        }
        // Trampas.
        const tActivas = trampas.filter((tr) => tr.f1 > f && !tr.usada).length;
        if (t >= proxTrampa && tActivas < g.trampas.max) {
          const tipo = elegir(g.trampas.pesos, TRAMPAS, az());
          const [x, y] = libreEn(ar, 110);
          trampas.push({ id: idSig++, f0: f, f1: f + Math.round(g.trampas.duracion * FPS), tipo: TRAMPAS.indexOf(tipo as Trampa), x, y, o: az() < 0.5 ? 0 : 1, usada: false });
          proxTrampa = t + g.trampas.cada * (0.75 + 0.5 * az());
        }
        // Muerte súbita.
        if (t > g.arena.cierre.hasta && g.arena.subita > 0) {
          if (!subitaDicha) { subitaDicha = true; ev(f, EV.subita, -1, -1, W / 2, H / 2); }
          if (f % 15 === 0) {
            const tasa = g.arena.subita * Math.pow(1.5, (t - g.arena.cierre.hasta) / 10);
            for (const e of vivos()) danar(f, null, e, tasa / 4, FUENTE.subita, t);
          }
        }
      }

      // ---- IA y movimiento
      for (const e of ents) {
        if (!e.vivo) continue;
        const r = radio(e);
        if (e.cfg.ia === 'cazador') {
          if (t >= e.reObj) {
            e.reObj = t + 0.8 + 0.4 * e.az();
            let mejor = -1, mp = Infinity;
            for (const o of ents) if (o.vivo && enemigos(e, o)) {
              const d = Math.hypot(o.x - e.x, o.y - e.y);
              const p = d * (0.6 + 0.4 * (o.hp / vmax(o))) * (o.i === e.objetivo ? 0.8 : 1);
              if (p < mp) { mp = p; mejor = o.i; }
            }
            e.objetivo = mejor;
          }
          let dx = 0, dy = 0;
          const frac = e.hp / vmax(e);
          const tgt = e.objetivo >= 0 ? ents[e.objetivo] : null;
          const armado = e.armas.laser + e.armas.misiles > 0;
          // Huir con poca vida del enemigo más cercano.
          let huye = false;
          if (frac < 0.3 && enJuego) {
            let cerca: Ent | null = null, dc = 320;
            for (const o of ents) if (o.vivo && enemigos(e, o)) { const d = Math.hypot(o.x - e.x, o.y - e.y); if (d < dc) { dc = d; cerca = o; } }
            if (cerca) { const [ux, uy] = norm(e.x - cerca.x, e.y - cerca.y); dx += ux * 1.4; dy += uy * 1.4; huye = true; }
            if (e.baseViva && e.base) { const [ux, uy] = norm(e.base[0] - e.x, e.base[1] - e.y); dx += ux * 0.8; dy += uy * 0.8; }
          }
          // Recogibles (prefiere botiquín si está mal; ignora ×2 si no tiene armas).
          let bi: Item | null = null, bd = Infinity;
          for (const it of items) if (it.f1 < 0) {
            const tipo = RECOGIBLES[it.tipo];
            let peso = 1;
            if (tipo === 'botiquin') peso = frac < 0.5 ? 0.45 : 1.6;
            if ((tipo === 'laser' || tipo === 'sierra' || tipo === 'misiles') && e.armas[tipo as Arma] >= 3) peso = 3;
            if ((tipo === 'laser' || tipo === 'sierra' || tipo === 'misiles') && e.armas.laser + e.armas.sierra + e.armas.misiles === 0) peso = 0.5;
            const d = Math.hypot(it.x - e.x, it.y - e.y) * peso;
            if (d < bd) { bd = d; bi = it; }
          }
          if (bi && bd < 520) { const [ux, uy] = norm(bi.x - e.x, bi.y - e.y); const w = huye ? 0.6 : 1.1; dx += ux * w; dy += uy * w; }
          if (tgt && !huye) {
            const d = Math.hypot(tgt.x - e.x, tgt.y - e.y);
            const [ux, uy] = norm(tgt.x - e.x, tgt.y - e.y);
            const pref = e.armas.sierra > 0 || !armado ? 0 : 230 + 30 * e.armas.laser;
            const w = bi && bd < 300 ? 0.5 : 0.95;
            if (d > pref + 40) { dx += ux * w; dy += uy * w; } else if (d < pref - 40) { dx -= ux * w; dy -= uy * w; }
            const lado = Math.sin(t * 0.7 + e.deambula) > 0 ? 1 : -1;
            dx += -uy * 0.45 * lado; dy += ux * 0.45 * lado;
          }
          // Deambular.
          const ang = e.deambula + t * 0.9 + Math.sin(t * 0.37 + e.deambula) * 2;
          dx += Math.cos(ang) * 0.35; dy += Math.sin(ang) * 0.35;
          // Evitar pinchos y muros.
          for (const tr of trampas) if (tr.f1 > f && tr.f0 <= f && TRAMPAS[tr.tipo] === 'pinchos') {
            const d = Math.hypot(e.x - tr.x, e.y - tr.y);
            if (d < 150) { const [ux, uy] = norm(e.x - tr.x, e.y - tr.y); dx += ux * 1.6 * (1 - d / 150); dy += uy * 1.6 * (1 - d / 150); }
          }
          const m = 90;
          if (e.x - ar.x0 < m) dx += (1 - (e.x - ar.x0) / m) * 1.2;
          if (ar.x1 - e.x < m) dx -= (1 - (ar.x1 - e.x) / m) * 1.2;
          if (e.y - ar.y0 < m) dy += (1 - (e.y - ar.y0) / m) * 1.2;
          if (ar.y1 - e.y < m) dy -= (1 - (ar.y1 - e.y) / m) * 1.2;
          const vel = e.cfg.velocidad * (1 - 0.04 * (e.nivel - 1)) * (huye ? 1.12 : 1);
          const [ux, uy] = norm(dx, dy);
          const k = Math.min(1, 3.2 * DT * 1);
          e.vx += (ux * vel - e.vx) * k * 1.6; e.vy += (uy * vel - e.vy) * k * 1.6;
          e.x += e.vx * DT; e.y += e.vy * DT;
        }
        // Obstáculos (rectángulos sólidos).
        for (const o of g.arena.obstaculos) {
          const cx = Math.max(o.x, Math.min(e.x, o.x + o.w)), cy = Math.max(o.y, Math.min(e.y, o.y + o.h));
          const d = Math.hypot(e.x - cx, e.y - cy);
          if (d < r) { const [ux, uy] = d > 0.01 ? norm(e.x - cx, e.y - cy) : [1, 0]; e.x = cx + ux * r; e.y = cy + uy * r; }
        }
        // Muros de la arena (aplastan mientras se cierra).
        let aplasta = false;
        if (e.x < ar.x0 + r) { e.x = ar.x0 + r; e.vx = Math.abs(e.vx); aplasta = true; }
        if (e.x > ar.x1 - r) { e.x = ar.x1 - r; e.vx = -Math.abs(e.vx); aplasta = true; }
        if (e.y < ar.y0 + r) { e.y = ar.y0 + r; e.vy = Math.abs(e.vy); aplasta = true; }
        if (e.y > ar.y1 - r) { e.y = ar.y1 - r; e.vy = -Math.abs(e.vy); aplasta = true; }
        if (aplasta && ar.u > 0 && ar.u < 1 && enJuego && s === 0 && f % 15 === 0) danar(f, null, e, PARAM.muro / 4, FUENTE.muro, t);
      }
      // ---- choques entre entidades
      for (let a = 0; a < E; a++) for (let b = a + 1; b < E; b++) {
        const p = ents[a], q = ents[b];
        if (!p.vivo || !q.vivo) continue;
        const rp = radio(p), rq = radio(q);
        const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
        if (d >= rp + rq || d === 0) continue;
        const [ux, uy] = [dx / d, dy / d];
        const sol = rp + rq - d;
        const mp = p.cfg.ia === 'fijo' ? 0 : rq * rq, mq = q.cfg.ia === 'fijo' ? 0 : rp * rp;
        const tot = mp + mq || 1;
        p.x -= ux * sol * (mp / tot); p.y -= uy * sol * (mp / tot);
        q.x += ux * sol * (mq / tot); q.y += uy * sol * (mq / tot);
        const rel = (q.vx - p.vx) * ux + (q.vy - p.vy) * uy;
        if (rel < 0) { p.vx += ux * rel * 1.2; p.vy += uy * rel * 1.2; q.vx -= ux * rel * 1.2; q.vy -= uy * rel * 1.2; }
        if (enJuego && enemigos(p, q)) {
          const t = (f * SUB + s) * DT;
          const k = b;
          if ((p.choque.get(k) ?? -9) + PARAM.choque.cada < t) {
            p.choque.set(k, t);
            danar(f, p, q, PARAM.choque.dano, FUENTE.choque, t);
            danar(f, q, p, PARAM.choque.dano, FUENTE.choque, t);
          }
        }
      }
      if (!enJuego) continue;
      // ---- armas, recogibles, trampas, bases (una vez por cuadro)
      if (s !== 0) continue;
      for (const e of ents) {
        if (!e.vivo) continue;
        const r = radio(e);
        // Láser: al enemigo más cercano en alcance.
        if (e.armas.laser > 0 && t >= e.proxLaser) {
          const L = e.armas.laser;
          let mejor: Ent | null = null, md = PARAM.laser.alcance[L];
          for (const o of ents) if (o.vivo && enemigos(e, o)) { const d = Math.hypot(o.x - e.x, o.y - e.y) - radio(o); if (d < md) { md = d; mejor = o; } }
          if (mejor) {
            ev(f, EV.laser, e.i, mejor.i, mejor.x, mejor.y, PARAM.laser.rayo);
            danar(f, e, mejor, PARAM.laser.dano[L], FUENTE.laser, t);
            e.proxLaser = t + PARAM.laser.cada[L];
          } else e.proxLaser = t + 0.15;
        }
        // Sierra: hojas que orbitan; daña lo que toque.
        if (e.armas.sierra > 0 && t >= e.proxSierra) {
          e.proxSierra = t + PARAM.sierra.cada;
          const L = e.armas.sierra, nh = PARAM.sierra.hojas[L];
          const ro = r + 20;
          for (let h = 0; h < nh; h++) {
            const a = (t * PARAM.sierra.vel) + (h * 2 * Math.PI) / nh;
            const hx = e.x + Math.cos(a) * ro, hy = e.y + Math.sin(a) * ro;
            for (const o of ents) if (o.vivo && enemigos(e, o) && Math.hypot(o.x - hx, o.y - hy) < radio(o) + PARAM.sierra.hoja) {
              danar(f, e, o, PARAM.sierra.dano[L], FUENTE.sierra, t);
            }
          }
        }
        // Misiles: ráfaga teledirigida.
        if (e.armas.misiles > 0 && t >= e.proxMisil) {
          const L = e.armas.misiles;
          let mejor: Ent | null = null, md = 900;
          for (const o of ents) if (o.vivo && enemigos(e, o)) { const d = Math.hypot(o.x - e.x, o.y - e.y); if (d < md) { md = d; mejor = o; } }
          if (mejor) {
            for (let k = 0; k < PARAM.misiles.cuantos[L]; k++) {
              const a0 = Math.atan2(mejor.y - e.y, mejor.x - e.x) + (k - (PARAM.misiles.cuantos[L] - 1) / 2) * 0.9 + Math.PI * (k % 2 ? 0.25 : -0.25);
              const id = idSig++;
              misiles.push({ id, a: e.i, b: mejor.i, x: e.x + Math.cos(a0) * r, y: e.y + Math.sin(a0) * r, vx: Math.cos(a0) * 260, vy: Math.sin(a0) * 260, f0: f, t: 0, pts: [], vivo: true });
              ev(f, EV.misil, e.i, mejor.i, e.x, e.y, 0, id);
            }
            e.proxMisil = t + PARAM.misiles.cada[L];
          } else e.proxMisil = t + 0.3;
        }
        // Recogibles.
        for (const it of items) if (it.f1 < 0 && Math.hypot(it.x - e.x, it.y - e.y) < r + 26) {
          it.f1 = f; it.por = e.i;
          const tipo = RECOGIBLES[it.tipo];
          ev(f, EV.recoge, e.i, -1, it.x, it.y, it.tipo, it.id);
          if (tipo === 'x2') e.x2Hasta = t + PARAM.x2;
          else if (tipo === 'escudo') e.escudoHasta = t + PARAM.escudo;
          else if (tipo === 'botiquin') e.hp = Math.min(vmax(e), e.hp + PARAM.botiquin * vmax(e));
          else { const a = tipo as Arma; if (e.armas[a] < 3) e.armas[a]++; else ganarXp(f, e, 25, t); }
        }
        // Trampas.
        for (const tr of trampas) {
          if (tr.f0 > f || tr.f1 <= f || tr.usada) continue;
          const tipo = TRAMPAS[tr.tipo];
          if (tipo === 'pinchos') {
            if (Math.hypot(tr.x - e.x, tr.y - e.y) < r + PARAM.pinchos.radio - 8 && (e.pincho.get(tr.id) ?? -9) + PARAM.pinchos.cada < t) {
              e.pincho.set(tr.id, t); danar(f, null, e, PARAM.pinchos.dano, FUENTE.pinchos, t);
            }
          } else {
            const L2 = PARAM.puerta.largo / 2;
            const dentro = tr.o === 0 ? Math.abs(e.x - tr.x) < L2 && Math.abs(e.y - tr.y) < r * 0.6 : Math.abs(e.y - tr.y) < L2 && Math.abs(e.x - tr.x) < r * 0.6;
            if (dentro) {
              tr.usada = true; tr.f1 = f;
              if (tipo === 'puerta-div2') {
                if (e.escudoHasta > t) ev(f, EV.bloqueo, -1, e.i, e.x, e.y);
                else { const d = e.hp / 2; e.hp -= d; ev(f, EV.puerta, e.i, -1, tr.x, tr.y, 0); ev(f, EV.golpe, -1, e.i, e.x, e.y, d, FUENTE.pinchos); }
              } else { e.x2Hasta = t + PARAM.x2; ev(f, EV.puerta, e.i, -1, tr.x, tr.y, 1); }
            }
          }
        }
        // Base: cura al dueño; cae si el muro la alcanza.
        if (e.base && e.baseViva) {
          const [bx, by] = e.base;
          if (bx < ar.x0 + 30 || bx > ar.x1 - 30 || by < ar.y0 + 30 || by > ar.y1 - 30) { e.baseViva = false; ev(f, EV.base, e.i, -1, bx, by); }
          else if (Math.hypot(bx - e.x, by - e.y) < PARAM.base.radio) e.hp = Math.min(vmax(e), e.hp + PARAM.base.cura / FPS);
        }
      }
      // Bases de los muertos también caen con el muro.
      for (const e of ents) if (!e.vivo && e.base && e.baseViva) {
        const [bx, by] = e.base;
        if (bx < ar.x0 + 30 || bx > ar.x1 - 30 || by < ar.y0 + 30 || by > ar.y1 - 30) { e.baseViva = false; ev(f, EV.base, e.i, -1, bx, by); }
      }
      // Misiles (paso de cuadro).
      for (const m of misiles) {
        if (!m.vivo) continue;
        m.t += 1 / FPS;
        const b = ents[m.b];
        if (b.vivo) {
          const [ux, uy] = norm(b.x - m.x, b.y - m.y);
          const v = Math.min(PARAM.misiles.vel, 260 + m.t * 500);
          const k = Math.min(1, PARAM.misiles.giro / FPS);
          const [cx, cy] = norm(m.vx + (ux * v - m.vx) * k * 3, m.vy + (uy * v - m.vy) * k * 3);
          m.vx = cx * v; m.vy = cy * v;
        }
        m.x += m.vx / FPS; m.y += m.vy / FPS;
        m.pts.push(Math.round(m.x), Math.round(m.y));
        let golpeado: Ent | null = null;
        for (const o of ents) if (o.vivo && enemigos(ents[m.a], o) && Math.hypot(o.x - m.x, o.y - m.y) < radio(o) + 6) { golpeado = o; break; }
        const fuera = m.x < ar.x0 || m.x > ar.x1 || m.y < ar.y0 || m.y > ar.y1;
        if (golpeado || m.t > PARAM.misiles.vida || fuera) {
          m.vivo = false;
          ev(f, EV.explota, m.a, golpeado ? golpeado.i : -1, m.x, m.y, 0, m.id);
          const atac = ents[m.a];
          if (golpeado) danar(f, atac, golpeado, PARAM.misiles.dano, FUENTE.misil, t);
          for (const o of ents) if (o.vivo && o !== golpeado && enemigos(atac, o) && Math.hypot(o.x - m.x, o.y - m.y) < PARAM.misiles.radio + radio(o)) danar(f, atac, o, PARAM.misiles.salpica, FUENTE.misil, t);
        }
      }
      // Expiran recogibles viejos (14 s).
      for (const it of items) if (it.f1 < 0 && f - it.f0 > 14 * FPS) it.f1 = f, it.por = -1;
      // "Casi": baja de 12 % y sigue vivo 1,5 s después (se marca al volver a 25 %).
      for (const e of ents) if (e.vivo) {
        const fr = e.hp / vmax(e);
        e.minHp = Math.min(e.minHp, fr);
        if (!e.casiDicho && e.minHp < 0.12 && fr > 0.25) { e.casiDicho = true; ev(f, EV.casi, e.i, -1, e.x, e.y, Math.round(e.minHp * 100)); }
        if (e.casiDicho && fr < 0.1) e.casiDicho = false;
      }
      // ¿Final?
      const fin = terminado();
      if (fin !== null) { finF = f; ganador = fin; if (fin >= 0) ev(f, EV.gana, fin, -1, ents[fin].x, ents[fin].y); }
    }
    // ---- grabar
    for (const e of ents) {
      const t = f / FPS;
      est[e.i].push(Math.round(e.x), Math.round(e.y), Math.ceil(e.vivo ? e.hp : 0),
        empacar({ nivel: e.nivel, laser: e.armas.laser, sierra: e.armas.sierra, misiles: e.armas.misiles, escudo: e.escudoHasta > t, x2: e.x2Hasta > t, vivo: e.vivo, objetivo: e.objetivo }),
        Math.round(e.xp));
    }
    if (finF >= 0 && f >= finF + post) break;
    if (finF < 0 && f === fMax - 1) { // nadie ganó a tiempo: gana el de más vida
      const v = vivos().sort((a, b) => b.hp - a.hp); finF = f; ganador = v[0]?.i ?? -1;
      if (ganador >= 0) ev(f, EV.gana, ganador, -1, ents[ganador].x, ents[ganador].y);
    }
  }
  const frames = est[0].length / ESTADO_N;
  const intro = Math.round(g.intro * FPS);
  const simEnts: SimEntidad[] = ents.map((e) => ({ nombre: e.cfg.nombre, color: e.cfg.color, piel: e.cfg.piel, equipo: e.equipo, ia: e.cfg.ia, radio: e.cfg.radio, vida: e.cfg.vida, base: e.base ? [Math.round(e.base[0]), Math.round(e.base[1])] : null, nace: e.nace }));
  const sim: SimBatalla = {
    version: 1, id: g.id, fps: FPS, W, H, frames, finF, ganador, intro, duracionFrames: intro + frames,
    ents: simEnts, est, eventos,
    items: items.map((it) => [it.id, it.f0, it.f1 < 0 ? frames : it.f1, it.tipo, Math.round(it.x), Math.round(it.y), it.por]),
    trampas: trampas.map((tr) => [tr.id, tr.f0, Math.min(tr.f1, frames), tr.tipo, Math.round(tr.x), Math.round(tr.y), tr.o]),
    misiles: misiles.map((m) => ({ id: m.id, a: m.a, f0: m.f0, pts: m.pts })),
    obstaculos: g.arena.obstaculos, cierre: g.arena.cierre, umbrales: N.umbrales, crecimiento: N.crecimiento, vidaExtra: N.vidaExtra,
    drama: medirDrama(est, eventos, finF, ganador, E, ents.map((e) => (n: number) => vidaMaxEn(e.cfg.vida, n, N.vidaExtra))),
  };
  return sim;
};

/**
 * Métrica de DRAMA (más alto = mejor). Componentes: cambios de líder (líder = más vida absoluta, sostenido ≥ 1,5 s),
 * vida mínima del ganador (menos = más "casi muere"), que el ganador NO lidere al cumplirse 2/3 de la pelea, poco tiempo
 * del ganador como líder antes de eso, duelo final largo, sin huecos de más de 5 s sin un evento grande, y duración
 * dentro de 55–72 s; la primera eliminación entre 12 y 22 s y ≤ 14 s entre eliminaciones.
 */
export const medirDrama = (est: number[][], eventos: number[][], finF: number, ganador: number, E: number, vmaxDe: ((n: number) => number)[]): Drama => {
  const malo: Drama = { duracion: finF / FPS, cambiosLider: 0, minGanador: 1, liderEnDosTercios: true, fraccionLiderGanador: 1, maxHuecoGrande: 99, duelo: 0, casis: 0, primera: 99, entre: 99, puntaje: -999, valido: false };
  if (ganador < 0 || finF < 0) return malo;
  const D = finF / FPS;
  let lider = -1, cand = -1, desde = 0, cambios = 0, liderGan = 0, tot = 0;
  let minG = 1;
  const f23 = Math.round((finF * 2) / 3);
  let liderEn23 = -1;
  for (let f = 0; f <= finF; f += 6) {
    let m = -1, mv = -1;
    for (let e = 0; e < E; e++) { const hp = est[e][f * ESTADO_N + 2]; if (hp > mv) { mv = hp; m = e; } }
    if (m !== cand) { cand = m; desde = f; }
    if (cand !== lider && f - desde >= 90) { if (lider >= 0) cambios++; lider = cand; }
    if (f <= f23) { tot++; if (lider === ganador) liderGan++; }
    if (Math.abs(f - f23) < 6) liderEn23 = lider;
    if (f > 300) {
      const hp = est[ganador][f * ESTADO_N + 2], niv = est[ganador][f * ESTADO_N + 3] & 15;
      minG = Math.min(minG, hp / vmaxDe[ganador](niv));
    }
  }
  const grandes = eventos.filter((e) => e[0] <= finF && [EV.recoge, EV.elimina, EV.nivel, EV.puerta, EV.base, EV.cierre, EV.laser, EV.misil, EV.casi].includes(e[1] as never)).map((e) => e[0]).sort((a, b) => a - b);
  let hueco = grandes.length ? grandes[0] / FPS : D;
  for (let i = 1; i < grandes.length; i++) hueco = Math.max(hueco, (grandes[i] - grandes[i - 1]) / FPS);
  const elims = eventos.filter((e) => e[1] === EV.elimina).map((e) => e[0]);
  const duelo = elims.length >= 2 ? (finF - elims[elims.length - 2]) / FPS : 0;
  const casis = eventos.filter((e) => e[1] === EV.casi && e[0] <= finF).length;
  const fl = tot ? liderGan / tot : 1;
  let p = 0;
  p += cambios * 3;
  p += (1 - minG) * 25 + (minG < 0.15 ? 10 : 0);
  p += liderEn23 === ganador ? -25 : 10;
  p += (1 - fl) * 10;
  p += Math.min(duelo, 15) * 0.8;
  p += Math.min(casis, 4) * 2;
  if (hueco > 5) p -= (hueco - 5) * 6;
  if (D < 55) p -= (55 - D) * 2;
  if (D > 72) p -= (D - 72) * 3;
  // Eliminaciones repartidas: la primera después de 12 s.
  if (elims[0] !== undefined && elims[0] / FPS < 12) p -= (12 - elims[0] / FPS) * 2;
  // …y que no tarde: la primera antes de 22 s y nunca más de 14 s entre una eliminación y la siguiente.
  const primera = elims.length ? elims[0] / FPS : D;
  if (primera > 22) p -= (primera - 22) * 3;
  let entre = 0;
  for (let i = 1; i < elims.length; i++) entre = Math.max(entre, (elims[i] - elims[i - 1]) / FPS);
  if (entre > 14) p -= (entre - 14) * 3;
  return { duracion: +D.toFixed(1), cambiosLider: cambios, minGanador: +minG.toFixed(3), liderEnDosTercios: liderEn23 === ganador, fraccionLiderGanador: +fl.toFixed(2), maxHuecoGrande: +hueco.toFixed(1), duelo: +duelo.toFixed(1), casis, primera: +primera.toFixed(1), entre: +entre.toFixed(1), puntaje: +p.toFixed(1), valido: true };
};
