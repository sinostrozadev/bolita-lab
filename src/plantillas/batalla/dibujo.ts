/**
 * Dibujo en canvas 2D de la batalla: pieles (banderas en código, cuerpos de color), personaje con cara y expresiones,
 * íconos de poderes, hojas de sierra, misiles, torreta. Todo sin estado: cada función recibe lo que necesita.
 */
import type { Piel, Bandera } from './guion';

export type Ctx = CanvasRenderingContext2D;
export const FUENTE_D = '"Bricolage Grotesque"';
export const FUENTE_T = 'Inter';

const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
export const rgba = (hex: string, a: number) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`; };
export const mezcla = (hex: string, otro: string, u: number) => { const a = rgb(hex), b = rgb(otro); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, u)))).join(',')})`; };
export const hash = (n: number) => { let x = (n * 374761393 + 668265263) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const easeOut = (u: number) => 1 - Math.pow(1 - clamp(u), 3);
export const easeOutBack = (u: number) => { const c = 1.9; const x = clamp(u) - 1; return 1 + (c + 1) * x * x * x + c * x * x; };

// ---------------- Pieles ----------------
const estrella = (c: Ctx, x: number, y: number, r: number, puntas = 5, giro = -Math.PI / 2, interior = 0.42) => {
  c.beginPath();
  for (let i = 0; i < puntas * 2; i++) { const a = giro + (i * Math.PI) / puntas; const rr = i % 2 ? r * interior : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath();
};
const franjas = (c: Ctx, cols: string[], prop: number[] | undefined, x: number, y: number, w: number, h: number, vertical: boolean) => {
  const p = prop ?? cols.map(() => 1);
  const tot = p.reduce((a, b) => a + b, 0);
  let acc = 0;
  cols.forEach((col, i) => {
    c.fillStyle = col;
    const a = (acc / tot), b = ((acc + p[i]) / tot);
    if (vertical) c.fillRect(x + a * w - 0.5, y, (b - a) * w + 1, h); else c.fillRect(x, y + a * h - 0.5, w, (b - a) * h + 1);
    acc += p[i];
  });
};
/** Dibuja la bandera dentro del cuadrado [x,y,s,s] (se recorta afuera). */
export const dibujarBandera = (c: Ctx, b: Bandera, x: number, y: number, w: number, h: number) => {
  const k = b.colores;
  switch (b.tipo) {
    case 'h': franjas(c, k, b.proporciones, x, y, w, h, false); break;
    case 'v': franjas(c, k, b.proporciones, x, y, w, h, true); break;
    case 'chile': {
      c.fillStyle = k[0]; c.fillRect(x, y, w, h / 2 + 1);
      c.fillStyle = k[1]; c.fillRect(x, y + h / 2, w, h / 2);
      c.fillStyle = k[2]; c.fillRect(x, y, w * 0.42, h / 2 + 0.5);
      c.fillStyle = '#FFFFFF'; estrella(c, x + w * 0.21, y + h * 0.25, h * 0.15); c.fill();
      break;
    }
    case 'argentina': {
      franjas(c, [k[0], k[1], k[0]], undefined, x, y, w, h, false);
      c.fillStyle = k[2]; estrella(c, x + w / 2, y + h / 2, h * 0.15, 16, 0, 0.62); c.fill();
      c.beginPath(); c.arc(x + w / 2, y + h / 2, h * 0.075, 0, Math.PI * 2); c.fillStyle = '#E8A200'; c.fill();
      break;
    }
    case 'brasil': {
      c.fillStyle = k[0]; c.fillRect(x, y, w, h);
      c.fillStyle = k[1]; c.beginPath(); c.moveTo(x + w * 0.06, y + h / 2); c.lineTo(x + w / 2, y + h * 0.1); c.lineTo(x + w * 0.94, y + h / 2); c.lineTo(x + w / 2, y + h * 0.9); c.closePath(); c.fill();
      c.fillStyle = k[2]; c.beginPath(); c.arc(x + w / 2, y + h / 2, h * 0.22, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#FFFFFF'; c.lineWidth = h * 0.035; c.beginPath(); c.arc(x + w / 2, y + h * 0.95, h * 0.5, -Math.PI * 0.66, -Math.PI * 0.34); c.stroke();
      break;
    }
    case 'mexico': {
      franjas(c, k, undefined, x, y, w, h, true);
      c.fillStyle = '#8C5A2B'; c.beginPath(); c.ellipse(x + w / 2, y + h / 2, w * 0.07, h * 0.08, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#3B7A2A'; c.lineWidth = h * 0.025; c.beginPath(); c.arc(x + w / 2, y + h / 2 + h * 0.02, w * 0.1, Math.PI * 0.15, Math.PI * 0.85); c.stroke();
      break;
    }
    case 'colombia': franjas(c, k, [2, 1, 1], x, y, w, h, false); break;
    case 'peru': franjas(c, [k[0], k[1] ?? '#FFFFFF', k[0]], undefined, x, y, w, h, true); break;
    case 'japon': {
      c.fillStyle = k[0]; c.fillRect(x, y, w, h);
      c.fillStyle = k[1]; c.beginPath(); c.arc(x + w / 2, y + h / 2, h * 0.3, 0, Math.PI * 2); c.fill();
      break;
    }
  }
};
export const coloresPiel = (p: Piel) => (p.tipo === 'bandera' ? p.bandera.colores : p.colores);
export const dibujarPiel = (c: Ctx, p: Piel, x: number, y: number, s: number) => {
  if (p.tipo === 'bandera') { dibujarBandera(c, p.bandera, x, y, s, s); return; }
  const k = p.colores;
  c.fillStyle = k[0]; c.fillRect(x, y, s, s);
  if (p.patron === 'rayas' && k[1]) { c.fillStyle = k[1]; for (let i = -4; i < 8; i += 2) { c.beginPath(); c.moveTo(x + (i * s) / 6, y + s); c.lineTo(x + ((i + 1) * s) / 6, y + s); c.lineTo(x + ((i + 4) * s) / 6, y); c.lineTo(x + ((i + 3) * s) / 6, y); c.fill(); } }
  if (p.patron === 'lunares' && k[1]) { c.fillStyle = k[1]; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(x + s * (0.17 + 0.33 * (i % 3)), y + s * (0.17 + 0.33 * Math.floor(i / 3)), s * 0.07, 0, Math.PI * 2); c.fill(); } }
  if (p.patron === 'estrella') { c.fillStyle = k[1] ?? '#FFFFFF'; estrella(c, x + s / 2, y + s / 2, s * 0.32); c.fill(); }
};

// ---------------- Personaje ----------------
export type Expresion = 'normal' | 'furia' | 'dolor' | 'miedo' | 'feliz' | 'ko' | 'gana';
export type EstadoDibujo = {
  expresion: Expresion; mirar: number; mirarK: number; sx: number; sy: number; giroSquash: number;
  flash: number; sudor: boolean; parpadeo: number; color: string; contorno: number;
};
/** Cuerpo esférico con piel, brillo, sombra interior, contorno y CARA (ojos que miran, cejas y boca según expresión). */
export const dibujarPersonaje = (c: Ctx, piel: Piel, x: number, y: number, r: number, o: EstadoDibujo) => {
  c.save();
  c.translate(x, y);
  c.rotate(o.giroSquash); c.scale(o.sx, o.sy); c.rotate(-o.giroSquash);
  // Cuerpo + piel.
  c.save();
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.clip();
  dibujarPiel(c, piel, -r, -r, 2 * r);
  // Volumen: brillo arriba-izquierda, sombra abajo-derecha.
  let g = c.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.05, -r * 0.2, -r * 0.2, r * 1.25);
  g.addColorStop(0, 'rgba(255,255,255,0.42)'); g.addColorStop(0.35, 'rgba(255,255,255,0.08)'); g.addColorStop(0.75, 'rgba(0,0,0,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0.5)');
  c.fillStyle = g; c.fillRect(-r, -r, 2 * r, 2 * r);
  if (o.flash > 0) { c.fillStyle = `rgba(255,255,255,${clamp(o.flash) * 0.85})`; c.fillRect(-r, -r, 2 * r, 2 * r); }
  c.restore();
  // Contorno.
  c.lineWidth = Math.max(2.5, r * 0.09); c.strokeStyle = '#0B0B12';
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
  c.lineWidth = Math.max(2, r * 0.06); c.strokeStyle = o.contorno > 0 ? mezcla(o.color, '#FF2D2D', o.contorno) : o.color;
  c.beginPath(); c.arc(0, 0, r + r * 0.08, 0, Math.PI * 2); c.stroke();
  // Brillo especular.
  c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.ellipse(-r * 0.42, -r * 0.55, r * 0.17, r * 0.09, -0.6, 0, Math.PI * 2); c.fill();
  dibujarCara(c, r, o);
  c.restore();
};

const dibujarCara = (c: Ctx, r: number, o: EstadoDibujo) => {
  const ex = r * 0.33, ey = -r * 0.1, rx = r * 0.23, ry = r * 0.28;
  const lx = Math.cos(o.mirar) * r * 0.09 * o.mirarK, ly = Math.sin(o.mirar) * r * 0.08 * o.mirarK;
  const tinta = '#0B0B12';
  c.lineCap = 'round'; c.lineJoin = 'round';
  const e = o.expresion;
  const ojoBlanco = (sx: number, esc = 1) => {
    c.fillStyle = '#FFFFFF'; c.strokeStyle = tinta; c.lineWidth = r * 0.055;
    c.beginPath(); c.ellipse(sx * ex, ey, rx * esc, ry * esc * (1 - o.parpadeo * 0.92), 0, 0, Math.PI * 2); c.fill(); c.stroke();
  };
  const pupila = (sx: number, k = 1) => {
    if (o.parpadeo > 0.6) return;
    c.fillStyle = tinta; c.beginPath(); c.arc(sx * ex + lx, ey + ly + r * 0.02, r * 0.115 * k, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(sx * ex + lx - r * 0.04, ey + ly - r * 0.03, r * 0.038 * k, 0, Math.PI * 2); c.fill();
  };
  const ceja = (sx: number, dentro: number, fuera: number, alto = 0) => {
    c.strokeStyle = tinta; c.lineWidth = r * 0.085;
    c.beginPath(); c.moveTo(sx * (ex - rx * 0.9), ey - ry - r * (0.06 + fuera) - alto); c.lineTo(sx * (ex + rx * 0.9) - sx * r * 0.34, ey - ry - r * (0.06 + dentro) - alto); c.stroke();
  };
  if (e === 'ko') {
    c.strokeStyle = tinta; c.lineWidth = r * 0.09;
    for (const sx of [-1, 1]) { const cx = sx * ex; c.beginPath(); c.moveTo(cx - rx * 0.8, ey - rx * 0.8); c.lineTo(cx + rx * 0.8, ey + rx * 0.8); c.moveTo(cx + rx * 0.8, ey - rx * 0.8); c.lineTo(cx - rx * 0.8, ey + rx * 0.8); c.stroke(); }
    c.beginPath(); c.ellipse(0, r * 0.42, r * 0.16, r * 0.1, 0, 0, Math.PI * 2); c.fillStyle = tinta; c.fill();
    return;
  }
  if (e === 'dolor') {
    // > <  y boca abierta de grito.
    c.strokeStyle = tinta; c.lineWidth = r * 0.1;
    for (const sx of [-1, 1]) { const cx = sx * ex; c.beginPath(); c.moveTo(cx - sx * rx, ey - ry * 0.7); c.lineTo(cx + sx * rx * 0.7, ey); c.lineTo(cx - sx * rx, ey + ry * 0.7); c.stroke(); }
    c.fillStyle = tinta; c.beginPath(); c.ellipse(0, r * 0.42, r * 0.2, r * 0.2, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#FF6B7A'; c.beginPath(); c.ellipse(0, r * 0.52, r * 0.11, r * 0.07, 0, 0, Math.PI * 2); c.fill();
    return;
  }
  if (e === 'feliz' || e === 'gana') {
    c.strokeStyle = tinta; c.lineWidth = r * 0.1;
    for (const sx of [-1, 1]) { c.beginPath(); c.arc(sx * ex, ey + ry * 0.3, rx * 0.85, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
    c.fillStyle = tinta; c.beginPath(); c.moveTo(-r * 0.32, r * 0.25); c.quadraticCurveTo(0, r * 0.25, r * 0.32, r * 0.25); c.quadraticCurveTo(r * 0.28, r * 0.68, 0, r * 0.68); c.quadraticCurveTo(-r * 0.28, r * 0.68, -r * 0.32, r * 0.25); c.fill();
    c.fillStyle = '#FF6B7A'; c.beginPath(); c.ellipse(0, r * 0.56, r * 0.14, r * 0.08, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#FFFFFF'; c.fillRect(-r * 0.22, r * 0.25, r * 0.44, r * 0.08);
    // Mejillas.
    c.fillStyle = 'rgba(255,90,120,0.45)'; for (const sx of [-1, 1]) { c.beginPath(); c.ellipse(sx * r * 0.58, r * 0.22, r * 0.12, r * 0.07, 0, 0, Math.PI * 2); c.fill(); }
    return;
  }
  if (e === 'miedo') {
    ojoBlanco(-1, 1.08); ojoBlanco(1, 1.08); pupila(-1, 0.6); pupila(1, 0.6);
    ceja(-1, 0.16, 0.0, r * 0.04); ceja(1, 0.16, 0.0, r * 0.04);
    c.strokeStyle = tinta; c.lineWidth = r * 0.07; c.beginPath();
    for (let i = 0; i <= 8; i++) { const xx = -r * 0.25 + (i * r * 0.5) / 8; const yy = r * 0.45 + Math.sin(i * 1.7) * r * 0.045; if (i) c.lineTo(xx, yy); else c.moveTo(xx, yy); }
    c.stroke();
  } else if (e === 'furia') {
    ojoBlanco(-1, 0.92); ojoBlanco(1, 0.92);
    // Párpado superior caído (mirada decidida).
    c.fillStyle = tinta;
    for (const sx of [-1, 1]) { c.beginPath(); c.moveTo(sx * (ex + rx * 1.05), ey - ry * 1.1); c.lineTo(sx * (ex - rx * 1.05), ey - ry * 1.1); c.lineTo(sx * (ex - rx * 1.05), ey - ry * 0.05); c.closePath(); c.fill(); }
    pupila(-1, 0.95); pupila(1, 0.95);
    ceja(-1, -0.06, 0.12); ceja(1, -0.06, 0.12);
    c.fillStyle = tinta; c.beginPath(); c.roundRect(-r * 0.26, r * 0.33, r * 0.52, r * 0.17, r * 0.06); c.fill();
    c.fillStyle = '#FFFFFF'; c.fillRect(-r * 0.22, r * 0.36, r * 0.44, r * 0.05); c.fillRect(-r * 0.22, r * 0.43, r * 0.44, r * 0.04);
  } else {
    ojoBlanco(-1); ojoBlanco(1); pupila(-1); pupila(1);
    ceja(-1, 0.02, 0.08); ceja(1, 0.02, 0.08);
    c.strokeStyle = tinta; c.lineWidth = r * 0.075; c.beginPath(); c.arc(0, r * 0.22, r * 0.22, Math.PI * 0.2, Math.PI * 0.8); c.stroke();
  }
  if (o.sudor) {
    c.fillStyle = '#9FE6FF'; c.strokeStyle = tinta; c.lineWidth = r * 0.04;
    c.beginPath(); const sx = r * 0.78, sy = -r * 0.5; c.moveTo(sx, sy - r * 0.2); c.quadraticCurveTo(sx + r * 0.14, sy + r * 0.02, sx, sy + r * 0.08); c.quadraticCurveTo(sx - r * 0.14, sy + r * 0.02, sx, sy - r * 0.2); c.fill(); c.stroke();
  }
};

export const dibujarCorona = (c: Ctx, x: number, y: number, s: number, brillo = 1) => {
  c.save(); c.translate(x, y);
  const g = c.createLinearGradient(0, -s, 0, s * 0.3);
  g.addColorStop(0, '#FFF6B0'); g.addColorStop(0.5, '#FFD23D'); g.addColorStop(1, '#E09A00');
  c.fillStyle = g; c.strokeStyle = '#5A3A00'; c.lineWidth = s * 0.08;
  c.beginPath(); c.moveTo(-s, s * 0.3); c.lineTo(-s, -s * 0.35); c.lineTo(-s * 0.5, s * 0.02); c.lineTo(0, -s * 0.7); c.lineTo(s * 0.5, s * 0.02); c.lineTo(s, -s * 0.35); c.lineTo(s, s * 0.3); c.closePath(); c.fill(); c.stroke();
  for (const [px, py, col] of [[-s * 0.55, s * 0.12, '#FF3D7A'], [0, s * 0.1, '#2EF2FF'], [s * 0.55, s * 0.12, '#3DFF8F']] as const) { c.fillStyle = col; c.beginPath(); c.arc(px, py, s * 0.12, 0, Math.PI * 2); c.fill(); }
  c.globalAlpha = 0.5 * brillo; c.fillStyle = '#FFFFFF'; c.beginPath(); c.ellipse(-s * 0.5, -s * 0.15, s * 0.12, s * 0.3, 0.3, 0, Math.PI * 2); c.fill();
  c.restore();
};

// ---------------- Armas ----------------
export const dibujarHoja = (c: Ctx, x: number, y: number, r: number, giro: number, color: string) => {
  c.save(); c.translate(x, y); c.rotate(giro);
  const n = 10;
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const a0 = (i * 2 * Math.PI) / n, a1 = a0 + (Math.PI * 2) / n * 0.62;
    c.lineTo(Math.cos(a0) * r * 0.78, Math.sin(a0) * r * 0.78); c.lineTo(Math.cos(a1) * r * 1.12, Math.sin(a1) * r * 1.12);
  }
  c.closePath();
  const g = c.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r * 1.1);
  g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.45, '#C9CEDB'); g.addColorStop(1, '#5B6275');
  c.fillStyle = g; c.fill(); c.lineWidth = r * 0.1; c.strokeStyle = '#1A1A26'; c.stroke();
  c.fillStyle = color; c.beginPath(); c.arc(0, 0, r * 0.34, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = '#1A1A26'; c.beginPath(); c.arc(0, 0, r * 0.12, 0, Math.PI * 2); c.fill();
  c.restore();
};
/** Torreta del láser montada en el borde del cuerpo, apuntando a `ang`; `carga` 0..1 brilla antes del disparo. */
export const dibujarTorreta = (c: Ctx, x: number, y: number, r: number, ang: number, carga: number, retroceso: number, color: string) => {
  c.save(); c.translate(x, y); c.rotate(ang);
  const L = r * 0.62, A = r * 0.26, x0 = r * 0.72 - retroceso * r * 0.2;
  c.fillStyle = '#20263A'; c.strokeStyle = '#0B0B12'; c.lineWidth = r * 0.06;
  c.beginPath(); c.roundRect(x0, -A / 2, L, A, A * 0.35); c.fill(); c.stroke();
  c.fillStyle = color; c.fillRect(x0 + L * 0.2, -A * 0.18, L * 0.6, A * 0.36);
  c.beginPath(); c.arc(r * 0.72, 0, A * 0.75, 0, Math.PI * 2); c.fillStyle = '#2C344D'; c.fill(); c.stroke();
  if (carga > 0) {
    const tx = x0 + L + 2;
    const g = c.createRadialGradient(tx, 0, 0, tx, 0, A * (1 + 2.5 * carga));
    g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.3, rgba(color, 0.8)); g.addColorStop(1, rgba(color, 0));
    c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.beginPath(); c.arc(tx, 0, A * (1 + 2.5 * carga), 0, Math.PI * 2); c.fill();
  }
  c.restore();
};
export const puntaTorreta = (x: number, y: number, r: number, ang: number) => [x + Math.cos(ang) * (r * 0.72 + r * 0.62 + 2), y + Math.sin(ang) * (r * 0.72 + r * 0.62 + 2)];
/** Lanzador de misiles: dos tubos en el lomo (opuesto al objetivo). */
export const dibujarLanzador = (c: Ctx, x: number, y: number, r: number, ang: number, nivel: number, brillo: number) => {
  c.save(); c.translate(x, y); c.rotate(ang + Math.PI);
  const n = nivel + 1;
  for (let k = 0; k < n; k++) {
    const off = (k - (n - 1) / 2) * r * 0.3;
    c.fillStyle = '#3A2140'; c.strokeStyle = '#0B0B12'; c.lineWidth = r * 0.05;
    c.beginPath(); c.roundRect(r * 0.6, off - r * 0.12, r * 0.55, r * 0.24, r * 0.08); c.fill(); c.stroke();
    c.fillStyle = brillo > 0 ? mezcla('#FF3DCA', '#FFFFFF', brillo) : '#FF3DCA';
    c.beginPath(); c.arc(r * 1.13, off, r * 0.07, 0, Math.PI * 2); c.fill();
  }
  c.restore();
};
export const dibujarMisil = (c: Ctx, x: number, y: number, ang: number, s: number, t: number) => {
  c.save(); c.translate(x, y); c.rotate(ang);
  // Llama.
  const fl = 0.7 + 0.3 * Math.sin(t * 60);
  c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(-s * 1.2, 0, 0, -s * 1.2, 0, s * 1.4 * fl);
  g.addColorStop(0, 'rgba(255,255,220,1)'); g.addColorStop(0.4, 'rgba(255,170,60,0.8)'); g.addColorStop(1, 'rgba(255,60,120,0)');
  c.fillStyle = g; c.beginPath(); c.ellipse(-s * 1.3, 0, s * 1.4 * fl, s * 0.55, 0, 0, Math.PI * 2); c.fill();
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = '#FF3DCA'; c.strokeStyle = '#0B0B12'; c.lineWidth = s * 0.15;
  c.beginPath(); c.moveTo(s * 1.1, 0); c.quadraticCurveTo(s * 0.7, -s * 0.42, -s * 0.8, -s * 0.36); c.lineTo(-s * 0.8, s * 0.36); c.quadraticCurveTo(s * 0.7, s * 0.42, s * 1.1, 0); c.fill(); c.stroke();
  c.fillStyle = '#FFFFFF'; c.beginPath(); c.moveTo(s * 1.1, 0); c.quadraticCurveTo(s * 0.9, -s * 0.3, s * 0.55, -s * 0.33); c.lineTo(s * 0.55, s * 0.33); c.quadraticCurveTo(s * 0.9, s * 0.3, s * 1.1, 0); c.fill();
  c.fillStyle = '#B0157F'; c.beginPath(); c.moveTo(-s * 0.5, -s * 0.36); c.lineTo(-s * 0.95, -s * 0.75); c.lineTo(-s * 0.85, -s * 0.3); c.fill(); c.beginPath(); c.moveTo(-s * 0.5, s * 0.36); c.lineTo(-s * 0.95, s * 0.75); c.lineTo(-s * 0.85, s * 0.3); c.fill();
  c.restore();
};

// ---------------- Íconos de poderes (en una caja de lado s centrada en x,y) ----------------
export const dibujarIcono = (c: Ctx, poder: string, x: number, y: number, s: number, color = '#FFFFFF') => {
  c.save(); c.translate(x, y);
  c.fillStyle = color; c.strokeStyle = color; c.lineCap = 'round'; c.lineJoin = 'round';
  const k = s / 2;
  switch (poder) {
    case 'laser': c.beginPath(); c.moveTo(k * 0.2, -k * 0.95); c.lineTo(-k * 0.55, k * 0.12); c.lineTo(-k * 0.02, k * 0.12); c.lineTo(-k * 0.25, k * 0.95); c.lineTo(k * 0.6, -k * 0.2); c.lineTo(k * 0.05, -k * 0.2); c.closePath(); c.fill(); break;
    case 'sierra': {
      c.beginPath();
      for (let i = 0; i < 8; i++) { const a0 = (i * Math.PI) / 4, a1 = a0 + Math.PI / 4 * 0.6; c.lineTo(Math.cos(a0) * k * 0.6, Math.sin(a0) * k * 0.6); c.lineTo(Math.cos(a1) * k * 0.95, Math.sin(a1) * k * 0.95); }
      c.closePath(); c.fill();
      c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(0, 0, k * 0.25, 0, Math.PI * 2); c.fill();
      break;
    }
    case 'misiles': {
      c.rotate(-Math.PI / 4);
      c.beginPath(); c.moveTo(k * 0.95, 0); c.quadraticCurveTo(k * 0.5, -k * 0.32, -k * 0.5, -k * 0.27); c.lineTo(-k * 0.5, k * 0.27); c.quadraticCurveTo(k * 0.5, k * 0.32, k * 0.95, 0); c.fill();
      c.beginPath(); c.moveTo(-k * 0.3, -k * 0.27); c.lineTo(-k * 0.8, -k * 0.65); c.lineTo(-k * 0.65, -k * 0.2); c.fill();
      c.beginPath(); c.moveTo(-k * 0.3, k * 0.27); c.lineTo(-k * 0.8, k * 0.65); c.lineTo(-k * 0.65, k * 0.2); c.fill();
      break;
    }
    case 'x2': case 'puerta-x2': case 'puerta-div2':
      c.font = `800 ${k * 1.35}px ${FUENTE_D}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(poder === 'puerta-div2' ? '÷2' : '×2', 0, k * 0.06); break;
    case 'escudo': c.beginPath(); c.moveTo(0, -k * 0.95); c.lineTo(k * 0.8, -k * 0.6); c.quadraticCurveTo(k * 0.75, k * 0.5, 0, k * 0.95); c.quadraticCurveTo(-k * 0.75, k * 0.5, -k * 0.8, -k * 0.6); c.closePath(); c.fill(); break;
    case 'botiquin': {
      c.beginPath(); c.moveTo(-k * 0.85, -k * 0.05); c.lineTo(k * 0.85, -k * 0.05); c.quadraticCurveTo(k * 0.8, k * 0.8, 0, k * 0.8); c.quadraticCurveTo(-k * 0.8, k * 0.8, -k * 0.85, -k * 0.05); c.fill();
      c.lineWidth = k * 0.16;
      for (const dx of [-0.35, 0, 0.35]) { c.beginPath(); c.moveTo(dx * k, -k * 0.25); c.bezierCurveTo(dx * k + k * 0.2, -k * 0.45, dx * k - k * 0.2, -k * 0.6, dx * k, -k * 0.85); c.stroke(); }
      break;
    }
    case 'pinchos': for (const [dx, h] of [[-0.5, 0.8], [0, 1.1], [0.5, 0.8]]) { c.beginPath(); c.moveTo(dx * k - k * 0.3, k * 0.7); c.lineTo(dx * k, k * 0.7 - h * k * 1.3); c.lineTo(dx * k + k * 0.3, k * 0.7); c.fill(); } break;
  }
  c.restore();
};

/** Texto con contorno grueso (legible sobre cualquier fondo). */
export const textoBorde = (c: Ctx, s: string, x: number, y: number, tam: number, color: string, o: { align?: CanvasTextAlign; borde?: number; fuente?: string; peso?: number; base?: CanvasTextBaseline; colorBorde?: string } = {}) => {
  c.font = `${o.peso ?? 800} ${tam}px ${o.fuente ?? FUENTE_D}`;
  c.textAlign = o.align ?? 'center'; c.textBaseline = o.base ?? 'middle';
  c.lineJoin = 'round';
  if ((o.borde ?? 0.18) > 0) { c.lineWidth = tam * (o.borde ?? 0.18); c.strokeStyle = o.colorBorde ?? '#0B0B12'; c.strokeText(s, x, y); }
  c.fillStyle = color; c.fillText(s, x, y);
};
