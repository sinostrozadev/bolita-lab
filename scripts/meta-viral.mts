/**
 * Metadatos finales de un prototipo viral ya subido PRIVADO por Studio (no cambia privacidad ni fecha):
 * título EN del guion, descripción EN + hashtags, `localizations.es`, categoría 24, idioma en / audio zxx (sin voz).
 *   npx tsx scripts/meta-viral.mts <videoId> contenido/prototipos/viral-2026-11-26/<id>.json [--leer]
 */
import fs from 'node:fs';
import { google } from 'googleapis';
import { ARCHIVO_CLIENTE_YT, ARCHIVO_TOKEN_YT, escribirJson, leerJson } from './lib/operacion.mjs';

const [id, rutaGuion] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const soloLeer = process.argv.includes('--leer');
if (!id || !rutaGuion) { console.error('uso: npx tsx scripts/meta-viral.mts <videoId> <guion.json> [--leer]'); process.exit(2); }
const g = JSON.parse(fs.readFileSync(rutaGuion, 'utf8'));
const cj = leerJson<any>(ARCHIVO_CLIENTE_YT); const c = cj.installed ?? cj.web;
const cli = new google.auth.OAuth2(c.client_id, c.client_secret, 'http://127.0.0.1:8765');
const tok = leerJson<any>(ARCHIVO_TOKEN_YT); cli.setCredentials(tok); cli.on('tokens', (n) => escribirJson(ARCHIVO_TOKEN_YT, { ...tok, ...n }, 0o600));
const yt = google.youtube({ version: 'v3', auth: cli });
const leer = async () => (await yt.videos.list({ part: ['snippet', 'status', 'localizations', 'contentDetails'], id: [id] })).data.items?.[0];
let v = await leer();
if (!v) { console.error('no encontrado:', id); process.exit(1); }
if (!soloLeer) {
  if (v.status?.privacyStatus !== 'private' || v.status?.publishAt) { console.error('no es privado sin fecha: no lo toco', v.status); process.exit(1); }
  const tags = (g.hashtags as string[]).map((h) => h.replace(/^#/, ''));
  const conTags = (d: string) => (/#\w/.test(d) ? d : `${d}\n\n${(g.hashtags as string[]).join(' ')}`);
  const es = g.localizaciones?.es;
  const poner = (audio: string) => yt.videos.update({ part: ['snippet', 'localizations'], requestBody: { id,
    snippet: { title: String(g.titulo).slice(0, 100), description: conTags(g.descripcion), tags, categoryId: '24', defaultLanguage: 'en', defaultAudioLanguage: audio },
    localizations: es ? { en: { title: String(g.titulo).slice(0, 100), description: conTags(g.descripcion) }, es: { title: String(es.titulo).slice(0, 100), description: conTags(es.descripcion) } } : undefined } });
  // 'zxx' (sin contenido lingüístico) es lo correcto para un video sin voz; si la API lo rechaza, 'en'.
  try { await poner('zxx'); } catch (e) { console.error('zxx rechazado:', (e as Error).message, '→ en'); await poner('en'); }
  v = await leer();
}
console.log(JSON.stringify({ id, titulo: v!.snippet?.title, privacidad: v!.status?.privacyStatus, publishAt: v!.status?.publishAt ?? null, uploadStatus: v!.status?.uploadStatus,
  duracion: v!.contentDetails?.duration, idioma: v!.snippet?.defaultLanguage, audio: v!.snippet?.defaultAudioLanguage, categoria: v!.snippet?.categoryId, loc: Object.keys(v!.localizations ?? {}) }));
