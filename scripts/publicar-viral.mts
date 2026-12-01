/**
 * Deja listo para salir un Short YA subido (privado) en UNA llamada a la API (videos.update, 50 unidades):
 * título, descripción, etiquetas, idioma, localización (es) y fecha de publicación, desde su guion.
 *   npx tsx scripts/publicar-viral.mts <videoId> <guion.json> <ISO con offset, ej. 2026-12-04T12:00:00-03:00>
 * Título: `guion.titulo` sin hashtags (los hashtags van al final de la descripción). Idioma por defecto: `guion.idioma` ?? 'en'.
 * Localización opcional: `guion.localizaciones.es = { titulo, descripcion }`. Al terminar relee el video e imprime publishAt.
 */
import fs from 'node:fs';
import { google } from 'googleapis';
import { ARCHIVO_CLIENTE_YT, ARCHIVO_TOKEN_YT, escribirJson, leerJson } from './lib/operacion.mjs';

const [id, rutaGuion, iso] = process.argv.slice(2);
if (!id || !rutaGuion || !iso) { console.error('uso: npx tsx scripts/publicar-viral.mts <videoId> <guion.json> <ISO>'); process.exit(2); }
const cuando = new Date(iso);
if (Number.isNaN(cuando.getTime()) || cuando.getTime() < Date.now() + 15 * 60_000) { console.error('fecha inválida o a menos de 15 min'); process.exit(2); }
const g = JSON.parse(fs.readFileSync(rutaGuion, 'utf8'));
const sinHash = (t: string) => t.replace(/\s*#\S+/g, '').trim();
const titulo = sinHash(g.titulo);
if (/prueba|tmp/i.test(titulo)) { console.error(`título con PRUEBA/TMP: "${titulo}"`); process.exit(2); }
const hashtags: string[] = g.hashtags ?? [];
const base = sinHash(g.descripcion ?? '');
const descripcion = `${base}\n\n${hashtags.join(' ')}`.trim();
const tags = [...new Set(['bouncing ball', 'satisfying', 'simulation', 'physics simulation', 'asmr', ...hashtags.map((h) => h.replace(/^#/, ''))])];
const idioma = g.idioma ?? 'en';

const cj = leerJson<any>(ARCHIVO_CLIENTE_YT); const c = cj.installed ?? cj.web;
const cli = new google.auth.OAuth2(c.client_id, c.client_secret, 'http://127.0.0.1:8765');
const tok = leerJson<any>(ARCHIVO_TOKEN_YT); cli.setCredentials(tok); cli.on('tokens', (n) => escribirJson(ARCHIVO_TOKEN_YT, { ...tok, ...n }, 0o600));
const yt = google.youtube({ version: 'v3', auth: cli });
const v = (await yt.videos.list({ part: ['snippet', 'status'], id: [id] })).data.items?.[0];
if (!v) { console.error('video no encontrado o de otro canal:', id); process.exit(1); }
if (v.snippet?.channelId !== 'UCi1_1_ItZCLY4axLshZcuZQ') { console.error('el video no es de Bolita Lab:', v.snippet?.channelId); process.exit(1); }
if (v.status?.privacyStatus !== 'private') { console.error('solo videos privados (este es', v.status?.privacyStatus, ')'); process.exit(1); }
const es = g.localizaciones?.es;
const body: any = {
  id,
  snippet: { title: titulo, description: descripcion, tags, categoryId: v.snippet?.categoryId ?? '24', defaultLanguage: idioma },
  status: { privacyStatus: 'private', publishAt: cuando.toISOString(), selfDeclaredMadeForKids: false, containsSyntheticMedia: false },
};
const parts = ['snippet', 'status'];
if (es && idioma !== 'es') { body.localizations = { es: { title: sinHash(es.titulo), description: `${sinHash(es.descripcion)}\n\n${hashtags.join(' ')}` } }; parts.push('localizations'); }
// Ojo: videos.list justo después del update devuelve a veces el snippet VIEJO (caché); se imprime la respuesta del update
// y se recomienda reverificar con scripts/verificar-programado.mts unos segundos después.
const r = (await yt.videos.update({ part: parts, requestBody: body })).data;
console.log(`✓ ${id} · "${r?.snippet?.title}" · ${r?.status?.privacyStatus} · publishAt ${r?.status?.publishAt} · tags ${r?.snippet?.tags?.length ?? 0}`);
