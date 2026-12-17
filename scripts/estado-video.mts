/**
 * Cambia título y visibilidad de un video YA subido de Bolita Lab (videos.update, 50 unidades). Nunca borra.
 *   npx tsx scripts/estado-video.mts <videoId> prueba "<título>"            → privado SIN fecha, con ese título
 *   npx tsx scripts/estado-video.mts <videoId> programar "<título>" <ISO>   → privado + publishAt (ISO con offset)
 * Conserva descripción, tags, categoría e idiomas; "no es para niños". Verifica tras el cambio.
 */
import { google } from 'googleapis';
import { ARCHIVO_CLIENTE_YT, ARCHIVO_TOKEN_YT, escribirJson, leerJson } from './lib/operacion.mjs';

const [videoId, modo, titulo, iso] = process.argv.slice(2);
if (!videoId || !['prueba', 'programar'].includes(modo) || !titulo || (modo === 'programar' && !iso)) { console.error('uso: estado-video.mts <id> prueba|programar "<título>" [ISO]'); process.exit(2); }
const cuando = iso ? new Date(iso) : null;
if (cuando && (Number.isNaN(cuando.getTime()) || cuando.getTime() < Date.now() + 15 * 60_000)) { console.error('fecha inválida o a menos de 15 min'); process.exit(2); }
const cj = leerJson<{ installed?: { client_id: string; client_secret: string }; web?: { client_id: string; client_secret: string } }>(ARCHIVO_CLIENTE_YT);
const c = cj.installed ?? cj.web!;
const cliente = new google.auth.OAuth2(c.client_id, c.client_secret, 'http://127.0.0.1:8765');
const tokens = leerJson<Record<string, unknown>>(ARCHIVO_TOKEN_YT);
cliente.setCredentials(tokens);
cliente.on('tokens', (nuevos) => escribirJson(ARCHIVO_TOKEN_YT, { ...tokens, ...nuevos }, 0o600));
const yt = google.youtube({ version: 'v3', auth: cliente });
const v = (await yt.videos.list({ part: ['snippet', 'status'], id: [videoId] })).data.items?.[0];
if (!v) { console.error('video no encontrado:', videoId); process.exit(1); }
if (process.env.YT_CANAL_ID && v.snippet?.channelId !== process.env.YT_CANAL_ID) { console.error('el video es de otro canal'); process.exit(1); }
if (v.status?.privacyStatus === 'public') { console.error('ya es público: no se toca'); process.exit(1); }
const st = v.status ?? {};
await yt.videos.update({
  part: ['snippet', 'status'],
  requestBody: {
    id: videoId,
    snippet: { title: titulo, description: v.snippet?.description, tags: v.snippet?.tags, categoryId: v.snippet?.categoryId, defaultLanguage: v.snippet?.defaultLanguage, defaultAudioLanguage: v.snippet?.defaultAudioLanguage },
    status: { privacyStatus: 'private', selfDeclaredMadeForKids: false, embeddable: st.embeddable, license: st.license, publicStatsViewable: st.publicStatsViewable, containsSyntheticMedia: st.containsSyntheticMedia, ...(cuando ? { publishAt: cuando.toISOString() } : {}) },
  },
});
const w = (await yt.videos.list({ part: ['snippet', 'status', 'contentDetails', 'processingDetails'], id: [videoId] })).data.items?.[0];
console.log(JSON.stringify({ id: videoId, titulo: w?.snippet?.title, privacidad: w?.status?.privacyStatus, publishAt: w?.status?.publishAt ?? null, ninos: w?.status?.selfDeclaredMadeForKids, duracion: w?.contentDetails?.duration, procesado: w?.processingDetails?.processingStatus }));
