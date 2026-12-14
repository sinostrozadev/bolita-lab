/**
 * Métricas del canal SOLO por API (Data API v3 + YouTube Analytics API), para GitHub Actions: sin piloto ni Studio.
 * MISMO ARCHIVO en linea-punteada, numeros-rojos y bolita-lab. Lo corre .github/workflows/metricas.yml cada día y
 * el bot commitea salida/metricas/<AAAA-MM-DD>/api.json (nombre propio: no pisa el metricas.json del cron local).
 * Así un agente en la nube (ritual del jueves), que no tiene los secretos, lee las vistas desde el repo.
 *
 *   npx tsx scripts/metricas-api.mts [--fecha AAAA-MM-DD]
 * Entorno: YOUTUBE_TOKEN_JSON, YOUTUBE_CLIENT_JSON (en local, secrets/youtube-*.json), YT_CANAL_ID.
 * Cuota: ~5 unidades del cubo general (channels/playlistItems/videos.list = 1 c/u); Analytics tiene cuota aparte.
 */
import fs from 'node:fs';
import path from 'node:path';
import { google } from 'googleapis';

const RAIZ = process.cwd();
const arg = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
const fecha = arg('--fecha') ?? hoy;
const leer = (env: string, archivo: string) => JSON.parse(process.env[env] || fs.readFileSync(path.join(RAIZ, archivo), 'utf8'));
const cj = leer('YOUTUBE_CLIENT_JSON', 'secrets/youtube-client.json');
const c = cj.installed ?? cj.web;
const auth = new google.auth.OAuth2(c.client_id, c.client_secret);
auth.setCredentials({ refresh_token: leer('YOUTUBE_TOKEN_JSON', 'secrets/youtube-token.json').refresh_token });
const yt = google.youtube({ version: 'v3', auth });
const ya = google.youtubeAnalytics({ version: 'v2', auth });

const dias = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date(Date.now() - n * 86400_000));
const errores: string[] = [];
const intentar = async <T,>(nombre: string, f: () => Promise<T>): Promise<T | null> => {
  try { return await f(); } catch (e) {
    const m = (e as { response?: { data?: { error?: { message?: string } } }; message?: string });
    errores.push(`${nombre}: ${m.response?.data?.error?.message ?? m.message}`);
    return null;
  }
};
const tabla = (r: { columnHeaders?: Array<{ name?: string | null }> | null; rows?: unknown[][] | null } | null) =>
  (r?.rows ?? []).map((fila) => Object.fromEntries((r!.columnHeaders ?? []).map((h, i) => [h.name, fila[i]])));

const canal = (await yt.channels.list({ part: ['snippet', 'statistics', 'contentDetails'], mine: true })).data.items?.[0];
if (!canal) throw new Error('el token no tiene canal');
if (process.env.YT_CANAL_ID && canal.id !== process.env.YT_CANAL_ID) throw new Error(`token de otro canal (${canal.id})`);
const uploads = canal.contentDetails?.relatedPlaylists?.uploads ?? '';

// Últimas 100 subidas (incluye privadas/programadas: la consulta es del dueño).
const ids: string[] = [];
let page: string | undefined;
for (let i = 0; i < 2 && uploads; i++) {
  const r = await yt.playlistItems.list({ part: ['contentDetails'], playlistId: uploads, maxResults: 50, pageToken: page });
  ids.push(...(r.data.items ?? []).map((x) => x.contentDetails?.videoId ?? '').filter(Boolean));
  page = r.data.nextPageToken ?? undefined;
  if (!page) break;
}
const videos: Record<string, unknown>[] = [];
for (let i = 0; i < ids.length; i += 50) {
  const r = await yt.videos.list({ part: ['snippet', 'statistics', 'contentDetails', 'status'], id: ids.slice(i, i + 50) });
  for (const v of r.data.items ?? []) {
    videos.push({
      id: v.id, titulo: v.snippet?.title, publicado: v.snippet?.publishedAt, duracion: v.contentDetails?.duration,
      privacidad: v.status?.privacyStatus, publishAt: v.status?.publishAt ?? null,
      vistas: Number(v.statistics?.viewCount ?? 0), likes: Number(v.statistics?.likeCount ?? 0), comentarios: Number(v.statistics?.commentCount ?? 0),
    });
  }
}

const id = `channel==MINE`;
const porVideo28 = await intentar('analytics por video 28 d', async () => tabla((await ya.reports.query({
  ids: id, startDate: dias(28), endDate: dias(1), dimensions: 'video', sort: '-views', maxResults: 200,
  metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,likes,comments,shares',
})).data));
const porDia = await intentar('analytics por día 28 d', async () => tabla((await ya.reports.query({
  ids: id, startDate: dias(28), endDate: dias(1), dimensions: 'day', sort: 'day',
  metrics: 'views,estimatedMinutesWatched,subscribersGained,subscribersLost',
})).data));
const porTipo = (desde: number) => intentar(`analytics por tipo ${desde} d`, async () => tabla((await ya.reports.query({
  ids: id, startDate: dias(desde), endDate: dias(1), dimensions: 'creatorContentType',
  metrics: 'views,estimatedMinutesWatched,subscribersGained',
})).data));
const tipo90 = await porTipo(90);
const tipo365 = await porTipo(365);
const trafico28 = await intentar('analytics tráfico 28 d', async () => tabla((await ya.reports.query({
  ids: id, startDate: dias(28), endDate: dias(1), dimensions: 'insightTrafficSourceType', sort: '-views', metrics: 'views,estimatedMinutesWatched',
})).data));

// La API devuelve 'shorts' / 'videoOnDemand' (camelCase); se compara sin guiones ni mayúsculas.
const norma = (s: unknown) => String(s).replace(/_/g, '').toLowerCase();
const fila = (t: Record<string, unknown>[] | null, k: string) => t?.find((x) => norma(x.creatorContentType) === norma(k));
const horasLargos365 = Math.round(Number(fila(tipo365, 'VIDEO_ON_DEMAND')?.estimatedMinutesWatched ?? 0) / 60);
const vistasShorts90 = Number(fila(tipo90, 'SHORTS')?.views ?? 0);
const subs = Number(canal.statistics?.subscriberCount ?? 0);

const salida = {
  fecha, generadoEn: new Date().toISOString(), fuente: 'Data API v3 + YouTube Analytics API v2 (metricas.yml)',
  nota: 'Analytics llega con 1–2 días de retraso; "hoy" no está. Impresiones y CTR NO salen por esta API (solo Studio).',
  canal: { id: canal.id, titulo: canal.snippet?.title, suscriptores: subs, vistas: Number(canal.statistics?.viewCount ?? 0), videos: Number(canal.statistics?.videoCount ?? 0) },
  ypp: {
    suscriptores: subs, metaSuscriptores: 1000,
    horasLargos365: horasLargos365, metaHoras: 4000,
    vistasShorts90: vistasShorts90, metaVistasShorts90: 10_000_000,
    nota: 'Desde 2027-02-01 las metas suben (ver skill monetizacion-youtube). Las horas oficiales del YPP solo cuentan videos públicos: esto es aproximado.',
  },
  porTipo90: tipo90, porTipo365: tipo365, porDia28: porDia, trafico28, porVideo28,
  videos, errores,
};
const dir = path.join(RAIZ, 'salida/metricas', fecha);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'api.json'), JSON.stringify(salida, null, 2) + '\n');
console.log(`✓ salida/metricas/${fecha}/api.json · ${canal.snippet?.title} · ${subs} subs · ${videos.length} videos · horas largos 365 d ≈ ${horasLargos365} · Shorts 90 d ${vistasShorts90}${errores.length ? ` · ⚠ ${errores.length} error(es): ${errores.join(' | ')}` : ''}`);
