/**
 * Qué piezas de contenido/semana/ faltan por producir y subir (lo usa .github/workflows/semana.yml; sin API, sin red).
 * MISMO ARCHIVO en linea-punteada, numeros-rojos y bolita-lab.
 *
 *   node scripts/encolar-semana.mjs [--largos tesis,largo] [--margen-min 120]
 *
 * Una pieza = un guion APROBADO en contenido/semana/<AAAA-MM-DD-HHMM-plantilla-slug>.json (lo deja ahí el ritual del jueves
 * solo tras pasar el revisor). Imprime una línea JSON por pieza:
 *   {"clave","ruta","plantilla","tipo","ranura","estado"}
 * estado: "subida"  (existe salida/subidas/<clave>.json)
 *         "pendiente" (sin subir y la ranura está a más de --margen-min minutos: hay tiempo de renderizar)
 *         "tarde"   (sin subir, ranura futura pero a menos de --margen-min: ya no alcanza; la decide una sesión)
 *         "vencida" (sin subir y la ranura ya pasó: nunca se sube fuera de su hora)
 *         "sin-ranura" (el nombre no trae AAAA-MM-DD-HHMM: no se produce)
 * Las horas del nombre son de Chile (America/Santiago).
 */
// Es .mjs (JS puro) a propósito: semana.yml lo corre con node sin npm ci.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values: opc } = parseArgs({
  args: process.argv.slice(2),
  options: { largos: { type: 'string', default: 'largo,tesis' }, 'margen-min': { type: 'string', default: '120' } },
});
const LARGOS = new Set(opc.largos.split(',').map((s) => s.trim()));
const MARGEN = Number(opc['margen-min']) * 60_000;
const RAIZ = process.cwd();
const DIR = path.join(RAIZ, 'contenido/semana');

const desfaseMin = (t) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Santiago', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(t).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t.getTime()) / 60000);
};
const horaChile = (f, h, mi) => {
  const [a, m, d] = f.split('-').map(Number);
  let t = Date.UTC(a, m - 1, d, h, mi);
  for (let i = 0; i < 2; i++) t = Date.UTC(a, m - 1, d, h, mi) - desfaseMin(new Date(t)) * 60000;
  return new Date(t);
};

const archivos = fs.existsSync(DIR)
  ? fs.readdirSync(DIR, { recursive: true }).map(String).filter((f) => f.endsWith('.json') && !f.includes('hechos/')).sort()
  : [];
for (const f of archivos) {
  const ruta = path.join('contenido/semana', f);
  const clave = path.basename(f, '.json');
  let plantilla = '';
  try { plantilla = JSON.parse(fs.readFileSync(path.join(RAIZ, ruta), 'utf8')).plantilla ?? ''; } catch { plantilla = '?'; }
  const tipo = LARGOS.has(plantilla) ? 'largo' : 'short';
  const m = /^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})-/.exec(clave);
  const ranura = m ? horaChile(m[1], Number(m[2]), Number(m[3])) : null;
  const subida = fs.existsSync(path.join(RAIZ, 'salida/subidas', `${clave.replace(/[^\w.-]+/g, '_')}.json`));
  const falta = ranura ? ranura.getTime() - Date.now() : 0;
  const estado = subida ? 'subida' : !ranura ? 'sin-ranura' : falta <= 0 ? 'vencida' : falta < MARGEN ? 'tarde' : 'pendiente';
  const caratula = ['png', 'jpg'].some((x) => fs.existsSync(path.join(RAIZ, 'contenido/caratulas', `${clave}.${x}`)));
  console.log(JSON.stringify({ clave, ruta, plantilla, tipo, ranura: ranura?.toISOString() ?? null, estado, caratula }));
}
