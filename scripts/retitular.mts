import { google } from 'googleapis';
import { ARCHIVO_CLIENTE_YT, ARCHIVO_TOKEN_YT, escribirJson, leerJson } from './lib/operacion.mjs';
/** Cambia solo el título de un video del canal (conserva el resto del snippet): npx tsx scripts/retitular.mts <videoId> "<título>" */
const [id, titulo] = process.argv.slice(2);
if (!id || !titulo) { console.error('uso: npx tsx scripts/retitular.mts <videoId> "<título>"'); process.exit(2); }
const cj = leerJson<any>(ARCHIVO_CLIENTE_YT); const c = cj.installed ?? cj.web;
const cli = new google.auth.OAuth2(c.client_id, c.client_secret); const tok = leerJson<any>(ARCHIVO_TOKEN_YT); cli.setCredentials(tok); cli.on('tokens', (n) => escribirJson(ARCHIVO_TOKEN_YT, { ...tok, ...n }, 0o600));
const yt = google.youtube({ version: 'v3', auth: cli });
const v = (await yt.videos.list({ part: ['snippet'], id: [id] })).data.items?.[0];
if (!v || v.snippet?.channelId !== 'UCi1_1_ItZCLY4axLshZcuZQ') { console.error('no encontrado o de otro canal'); process.exit(1); }
const s = v.snippet!;
const r = await yt.videos.update({ part: ['snippet'], requestBody: { id, snippet: { title: titulo, description: s.description, tags: s.tags, categoryId: s.categoryId, defaultLanguage: s.defaultLanguage } } });
console.log('✓', id, '·', r.data.snippet?.title);
