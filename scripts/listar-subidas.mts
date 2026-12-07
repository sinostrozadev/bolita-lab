import { google } from 'googleapis';
import { ARCHIVO_CLIENTE_YT, ARCHIVO_TOKEN_YT, escribirJson, leerJson } from './lib/operacion.mjs';
/** Lista las últimas N subidas del canal con estado, publishAt y vistas: npx tsx scripts/listar-subidas.mts [N=40] */
const n = Number(process.argv[2] ?? 40);
const cj = leerJson<any>(ARCHIVO_CLIENTE_YT); const c = cj.installed ?? cj.web;
const cliente = new google.auth.OAuth2(c.client_id, c.client_secret, 'http://127.0.0.1:8765');
const tokens = leerJson<Record<string, unknown>>(ARCHIVO_TOKEN_YT);
cliente.setCredentials(tokens);
cliente.on('tokens', (nuevos) => escribirJson(ARCHIVO_TOKEN_YT, { ...tokens, ...nuevos }, 0o600));
const yt = google.youtube({ version: 'v3', auth: cliente });
const ch = await yt.channels.list({ part: ['contentDetails', 'statistics'], mine: true });
const up = ch.data.items![0].contentDetails!.relatedPlaylists!.uploads!;
console.log('canal', ch.data.items![0].id, ch.data.items![0].statistics);
const ids: string[] = []; let tok: string | undefined;
while (ids.length < n) { const p = await yt.playlistItems.list({ part: ['contentDetails'], playlistId: up, maxResults: 50, pageToken: tok }); ids.push(...p.data.items!.map((i) => i.contentDetails!.videoId!)); tok = p.data.nextPageToken ?? undefined; if (!tok) break; }
for (let i = 0; i < Math.min(n, ids.length); i += 50) {
  const r = await yt.videos.list({ part: ['status', 'snippet', 'statistics', 'contentDetails'], id: ids.slice(i, i + 50) });
  for (const v of r.data.items ?? []) console.log([v.id, v.status?.privacyStatus, v.status?.publishAt ?? v.snippet?.publishedAt, v.statistics?.viewCount, v.contentDetails?.duration, v.snippet?.title].join(' | '));
}
