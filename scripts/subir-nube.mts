/**
 * Subida a YouTube por la Data API, pensada para GitHub Actions (sin PC, sin piloto, sin Studio).
 * MISMO ARCHIVO en linea-punteada, numeros-rojos y bolita-lab: lo propio de cada canal llega por variables de entorno.
 *
 *   npx tsx scripts/subir-nube.mts subir --meta <json> --mp4 <mp4> --clave <clave> (--publicar-en <cuándo> | --ranura-de <ruta>) [--tipo short|largo] [--miniatura <png>] [--dry-run]
 *   npx tsx scripts/subir-nube.mts verificar <videoId> [--publicar-en <cuándo>]
 *   npx tsx scripts/subir-nube.mts ranura <ruta>          # imprime el publishAt que saldría del nombre del archivo (sin API)
 *   npx tsx scripts/subir-nube.mts canal                  # comprueba que el token es del canal esperado
 *   npx tsx scripts/subir-nube.mts tras-estreno           # comenta la pregunta en los videos subidos AQUÍ que ya son públicos
 *   npx tsx scripts/subir-nube.mts vigia                  # próximas 48 h vs plan: ranuras sin video, sin procesar, privados sin fecha → vigia.md
 *   npx tsx scripts/subir-nube.mts desprogramar           # registros con "desprogramar": "<motivo>" → privado sin fecha + "(revisar)"
 * --hoja     ruta de la hoja de contacto (se guarda en el registro para la revisión diaria de hojas).
 *
 * --meta     json con titulo, descripcion, hashtags[], plantilla, tipo, (idioma, localizaciones, miniatura, contieneSintetico):
 *            sirve el json de bandeja o el guion mismo.
 * --clave    identificador estable de la pieza (normalmente el nombre del guion de origen sin .json). Registro de idempotencia:
 *            salida/subidas/<clave>.json (se commitea). Si existe, NO se vuelve a subir.
 * --publicar-en  ISO con zona ("2026-12-17T12:00:00-03:00") o "AAAA-MM-DD HH:MM" en hora de Chile.
 * --ranura-de    toma la ranura del NOMBRE del archivo: "AAAA-MM-DD-HHMM-…" (fecha y hora de Chile) o "AAAA-MM-DD-…"
 *                (solo fecha: hora YT_HORA_SHORT / YT_HORA_LARGO). Sin fecha en el nombre → no sube (nunca adivina).
 *
 * Sube SIEMPRE privado con publishAt (YouTube lo publica solo a su hora), "no es para niños", idioma, categoría y
 * containsSyntheticMedia (false salvo que el json diga contieneSintetico: true). Largos: carátula con thumbnails.set.
 * Idempotente por dos vías: el registro salida/subidas/<clave>.json y una búsqueda del título exacto entre las últimas
 * 100 subidas del canal (playlist "uploads"). Tras subir, verifica por API: private, publishAt, procesamiento y
 * restricciones (edad, región, rechazo).
 *
 * Entorno:
 *   YOUTUBE_TOKEN_JSON, YOUTUBE_CLIENT_JSON  contenido de los secretos (en local, si faltan, lee secrets/youtube-*.json)
 *   YT_CANAL_ID                              canal esperado (obligatorio): si el token es de otro canal, aborta sin subir
 *   YT_CATEGORIA_SHORT / YT_CATEGORIA_LARGO  (27 = Educación por defecto)
 *   YT_HORA_SHORT / YT_HORA_LARGO            hora por defecto cuando el nombre trae solo fecha (ej. "13:00")
 *   YT_IDIOMA                                idioma por defecto (es); el json puede traer "idioma"
 *   YT_TAGS_EXTRA                            etiquetas fijas del canal, separadas por coma (se suman a las de los hashtags)
 *   YT_ESPERAR_MIN                           minutos máximos esperando el procesamiento (15)
 *
 * Cuota (doc oficial, revisada 2026-12-14): videos.insert va a su propio cubo, 1 unidad por llamada, 100 subidas/día por
 * proyecto. thumbnails.set 50 y videos.list/channels.list/playlistItems.list 1 unidad, del cubo general de 10.000/día.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { google, type youtube_v3 } from 'googleapis';
import type { OAuth2Client } from 'google-auth-library';

const RAIZ = process.cwd();
const DIR_SUBIDAS = path.join(RAIZ, 'salida/subidas');
const ZONA = 'America/Santiago';
const TROZO = 8 * 1024 * 1024;

const { values: opc, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    meta: { type: 'string' },
    mp4: { type: 'string' },
    clave: { type: 'string' },
    'publicar-en': { type: 'string' },
    'ranura-de': { type: 'string' },
    tipo: { type: 'string' },
    miniatura: { type: 'string' },
    hoja: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});
const [sub, arg1] = positionals;

// ---------------------------------------------------------------- utilidades
const rel = (p: string) => path.relative(RAIZ, p) || p;
const fallar = (msg: string, codigo = 1): never => {
  console.error(`✗ ${msg}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::error::${msg.replace(/\n/g, ' ')}`);
  process.exit(codigo);
};
const avisar = (msg: string) => {
  console.log(`⚠ ${msg}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::warning::${msg.replace(/\n/g, ' ')}`);
};

/** Desfase (min) de la zona en un instante dado: local - UTC. */
const desfaseMin = (instante: Date, zona: string) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(instante).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]),
  );
  const comoUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((comoUtc - instante.getTime()) / 60000);
};

/** "AAAA-MM-DD" + "HH:MM" en hora de Chile → Date (UTC correcto, con horario de verano). */
export const horaChile = (fecha: string, hhmm: string): Date => {
  const [a, m, d] = fecha.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  let t = Date.UTC(a, m - 1, d, h, mi);
  for (let i = 0; i < 2; i++) t = Date.UTC(a, m - 1, d, h, mi) - desfaseMin(new Date(t), ZONA) * 60000;
  return new Date(t);
};

const parsearCuando = (texto: string): Date => {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):?(\d{2})$/.exec(texto.trim());
  const d = m ? horaChile(m[1], `${m[2]}:${m[3]}`) : new Date(texto);
  if (Number.isNaN(d.getTime())) fallar(`fecha inválida: "${texto}" (usa ISO con zona o "AAAA-MM-DD HH:MM" de Chile)`, 2);
  return d;
};

/** Ranura desde el nombre del archivo. null si el nombre no trae fecha. */
export const ranuraDeNombre = (ruta: string, tipo: 'short' | 'largo'): Date | null => {
  const base = path.basename(ruta);
  const m = /^(\d{4}-\d{2}-\d{2})(?:-(\d{2})(\d{2}))?-/.exec(base);
  if (!m) return null;
  const porDefecto = tipo === 'largo' ? process.env.YT_HORA_LARGO : process.env.YT_HORA_SHORT;
  const hhmm = m[2] ? `${m[2]}:${m[3]}` : porDefecto;
  if (!hhmm) return null;
  return horaChile(m[1], hhmm);
};

// ---------------------------------------------------------------- credenciales
const leerSecreto = (env: string, archivo: string): Record<string, unknown> => {
  const texto = process.env[env] || (fs.existsSync(path.join(RAIZ, archivo)) ? fs.readFileSync(path.join(RAIZ, archivo), 'utf8') : '');
  if (!texto) fallar(`falta ${env} (secreto de GitHub) o ${archivo}`);
  try { return JSON.parse(texto); } catch { return fallar(`${env} no es JSON válido`); }
};

const cliente = (): OAuth2Client => {
  const cj = leerSecreto('YOUTUBE_CLIENT_JSON', 'secrets/youtube-client.json') as { installed?: Record<string, string>; web?: Record<string, string> };
  const c = cj.installed ?? cj.web;
  if (!c?.client_id || !c.client_secret) fallar('YOUTUBE_CLIENT_JSON sin client_id/client_secret');
  const tok = leerSecreto('YOUTUBE_TOKEN_JSON', 'secrets/youtube-token.json') as { refresh_token?: string };
  if (!tok.refresh_token) fallar('YOUTUBE_TOKEN_JSON sin refresh_token: hay que renovar el token del canal (subir.mts autorizar) y volver a cargar el secreto');
  const o = new google.auth.OAuth2(c!.client_id, c!.client_secret);
  o.setCredentials({ refresh_token: tok.refresh_token });
  return o;
};

const errorApi = (e: unknown): string => {
  const err = e as { response?: { status?: number; data?: { error?: { errors?: Array<{ reason?: string }>; message?: string } | string; error_description?: string } }; message?: string };
  const d = err.response?.data;
  const razon = typeof d?.error === 'object' ? d.error.errors?.[0]?.reason ?? '' : String(d?.error ?? '');
  const texto = typeof d?.error === 'object' ? d.error.message ?? '' : d?.error_description ?? err.message ?? String(e);
  if (/invalid_grant/i.test(razon + texto)) return `TOKEN REVOCADO O VENCIDO (invalid_grant): renovar con "npx tsx scripts/subir.mts autorizar" y recargar el secreto YOUTUBE_TOKEN_JSON`;
  if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/.test(razon)) return `CUOTA AGOTADA (${razon}); se reinicia a medianoche del Pacífico`;
  if (razon === 'uploadLimitExceeded') return 'LÍMITE DE SUBIDAS DEL CANAL (uploadLimitExceeded): reintentar en 24 h';
  return `HTTP ${err.response?.status ?? '?'} ${razon} ${texto}`.trim();
};

/** Canal del token; aborta si no es el esperado. */
const comprobarCanal = async (yt: youtube_v3.Youtube) => {
  const esperado = process.env.YT_CANAL_ID;
  if (!esperado) fallar('falta YT_CANAL_ID (id del canal esperado)');
  const r = await yt.channels.list({ part: ['snippet', 'contentDetails'], mine: true }).catch((e) => fallar(`channels.list: ${errorApi(e)}`));
  const c = r.data.items?.[0];
  if (!c) fallar('el token no tiene canal');
  if (c!.id !== esperado) fallar(`el token es del canal ${c!.id} (${c!.snippet?.title}), no del esperado ${esperado}: NO se sube nada`);
  console.log(`✓ canal ${c!.snippet?.title} (${c!.id})`);
  return { uploads: c!.contentDetails?.relatedPlaylists?.uploads ?? '' };
};

// ---------------------------------------------------------------- metadatos
interface Meta {
  titulo: string; descripcion?: string; hashtags?: string[]; plantilla?: string; tipo?: string;
  comentario?: string; pregunta?: string; props?: { pregunta?: string; remate?: string };
  idioma?: string; miniatura?: string; contieneSintetico?: boolean;
  localizaciones?: Record<string, { titulo: string; descripcion?: string }>;
}
const sinHashtags = (t: string) => t.replace(/\s*#[\p{L}\p{N}_]+/gu, '').trim();
const normalizarHashtag = (h: string) => '#' + h.replace(/^#+/, '').replace(/\s+/g, '');
const quitarHashtagsFinales = (texto: string) => {
  const l = texto.trimEnd().split('\n');
  while (l.length && /^\s*(#[\p{L}\p{N}_]+\s*)+$/u.test(l[l.length - 1])) l.pop();
  return l.join('\n').trimEnd();
};


/** YouTube rechaza descripciones de 5000 bytes o más (UTF-8) y títulos de más de 100 caracteres. Se recorta ANTES de la API:
 *  1) líneas repetidas fuera (créditos de fotos duplicados), 2) si aún sobra, se quitan líneas enteras desde el final,
 *  nunca las protegidas (contenido sintético / IA, fuentes, hashtags), ni se corta a media línea. */
const LIMITE_DESC = 4900;
const bytes = (t: string) => Buffer.byteLength(t, 'utf8');
const PROTEGIDA = /(sint[eé]tic|synthetic|\bIA\b|\bAI\b|inteligencia artificial|fuente|source|datos:|^\s*#)/i;
export const recortarDescripcion = (texto: string): string => {
  const vistas = new Set<string>();
  let l = texto.split('\n').filter((x) => { const k = x.trim(); if (!k) return true; if (vistas.has(k)) return false; vistas.add(k); return true; });
  let t = l.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  for (let i = l.length - 1; bytes(t) >= LIMITE_DESC && i >= 0; i--) {
    if (!l[i].trim() || PROTEGIDA.test(l[i])) continue;
    l.splice(i, 1); t = l.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  if (bytes(t) >= LIMITE_DESC) fallar(`descripción de ${bytes(t)} bytes aun sin líneas prescindibles (tope ${LIMITE_DESC}); acorta las fuentes en el guion`);
  if (t !== texto.trim()) avisar(`descripción recortada a ${bytes(t)} bytes (${texto.split('\n').length - l.length} línea(s) fuera)`);
  return t;
};
const recortarTitulo = (t: string) => ([...t].length > 100 ? [...t].slice(0, 99).join('').trimEnd() + '…' : t);

const cuerpoDe = (m: Meta, tipo: 'short' | 'largo', publicarEn: Date): youtube_v3.Schema$Video => {
  const esShort = tipo === 'short';
  const hashtags = (m.hashtags ?? []).map(normalizarHashtag).filter((h) => h.length > 1 && (esShort || h.toLowerCase() !== '#shorts'));
  if (esShort && !hashtags.some((h) => h.toLowerCase() === '#shorts')) hashtags.unshift('#Shorts');
  const unicos = [...new Set(hashtags)];
  const descripcion = recortarDescripcion(`${quitarHashtagsFinales((m.descripcion ?? '').trim())}\n\n${unicos.join(' ')}`.trim());
  const extra = (process.env.YT_TAGS_EXTRA ?? '').split(',').map((t) => t.trim()).filter(Boolean);
  let tags = [...new Set([...extra, ...unicos.map((h) => h.slice(1))])].filter((t) => t.length <= 30);
  while (tags.join(',').length > 480) tags.pop();
  let titulo = sinHashtags(m.titulo);
  titulo = recortarTitulo(titulo);
  if (!titulo) fallar('el json no trae titulo');
  if (/\b(prueba|test|tmp)\b/i.test(titulo)) fallar(`título con PRUEBA/TEST/TMP: "${titulo}"`);
  if (/[<>]/.test(titulo)) fallar(`YouTube rechaza < y > en el título: "${titulo}"`);
  const idioma = m.idioma ?? process.env.YT_IDIOMA ?? 'es';
  const cat = (esShort ? process.env.YT_CATEGORIA_SHORT : process.env.YT_CATEGORIA_LARGO) ?? '27';
  const cuerpo: youtube_v3.Schema$Video = {
    snippet: { title: titulo, description: descripcion, tags, categoryId: cat, defaultLanguage: idioma, defaultAudioLanguage: idioma },
    status: {
      privacyStatus: 'private',
      publishAt: publicarEn.toISOString(),
      selfDeclaredMadeForKids: false,
      embeddable: true,
      containsSyntheticMedia: m.contieneSintetico === true,
    },
  };
  const loc = Object.entries(m.localizaciones ?? {}).filter(([k]) => k !== idioma);
  if (loc.length) {
    cuerpo.localizations = Object.fromEntries(loc.map(([k, v]) => [k, { title: recortarTitulo(sinHashtags(v.titulo)), description: recortarDescripcion(`${sinHashtags(v.descripcion ?? '')}\n\n${unicos.join(' ')}`.trim()) }]));
  }
  return cuerpo;
};

// ---------------------------------------------------------------- subida resumable
const cabecera = (h: unknown, n: string): string | undefined => {
  if (h && typeof (h as Headers).get === 'function') return (h as Headers).get(n) ?? undefined;
  const o = h as Record<string, string | string[]> | undefined;
  const v = o?.[n] ?? o?.[n.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
};

const subirResumable = async (cli: OAuth2Client, mp4: string, cuerpo: unknown, partes: string): Promise<string> => {
  const total = fs.statSync(mp4).size;
  const ini = await cli.request({
    url: `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=${partes}`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(total) },
    data: cuerpo,
  });
  const sesion = cabecera(ini.headers, 'location');
  if (!sesion) throw new Error('YouTube no devolvió la URL de sesión resumable');
  const progreso = async () => {
    const r = await cli.request({ url: sesion, method: 'PUT', headers: { 'Content-Range': `bytes */${total}` }, data: '', validateStatus: () => true });
    const rango = r.status === 308 ? cabecera(r.headers, 'range') : undefined;
    return rango ? parseInt(rango.split('-')[1], 10) + 1 : 0;
  };
  const fd = fs.openSync(mp4, 'r');
  try {
    let desde = 0, intentos = 0;
    while (desde < total) {
      const largo = Math.min(TROZO, total - desde);
      const buf = Buffer.alloc(largo);
      fs.readSync(fd, buf, 0, largo, desde);
      let r;
      try {
        r = await cli.request<{ id?: string }>({
          url: sesion, method: 'PUT', data: buf, responseType: 'json', validateStatus: () => true,
          headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${desde}-${desde + largo - 1}/${total}` },
        });
      } catch (e) {
        if (++intentos > 5) throw e;
        await new Promise((ok) => setTimeout(ok, 2000 * intentos));
        desde = await progreso();
        continue;
      }
      if (r.status === 308) { const g = cabecera(r.headers, 'range'); desde = g ? parseInt(g.split('-')[1], 10) + 1 : desde + largo; continue; }
      if (r.status === 200 || r.status === 201) {
        if (!r.data?.id) throw new Error('subida completa sin id de video');
        return r.data.id;
      }
      if (r.status >= 500 && ++intentos <= 5) { await new Promise((ok) => setTimeout(ok, 2000 * intentos)); desde = await progreso(); continue; }
      throw Object.assign(new Error(`HTTP ${r.status}`), { response: { status: r.status, data: r.data } });
    }
    throw new Error('la subida terminó sin respuesta final');
  } finally {
    fs.closeSync(fd);
  }
};

// ---------------------------------------------------------------- idempotencia
interface Registro {
  clave: string; videoId: string; titulo: string; publishAt: string; canal: string; subidoEn: string; run?: string;
  verificado?: Record<string, unknown>;
  /** true solo si ESTE script subió el video (no si lo encontró por título: ese lo gestiona quien lo subió). */
  subidoAqui?: boolean;
  /** Pregunta que tras-estreno publica como comentario al hacerse público (fijarlo sigue siendo Studio/piloto). */
  comentario?: string | null; comentadoEn?: string; comentarioId?: string;
  /** Hoja de contacto commiteada; la marca hojaRevisada la escribe la revisión diaria (prompts/revision-hojas.md). */
  hoja?: string; hojaRevisada?: { en: string; ok: boolean; nota?: string };
  /** Lo escribe la revisión de hojas (o una sesión) para que la nube lo saque de la programación; nunca se borra. */
  desprogramar?: string; desprogramadoEn?: string;
}
const leerRegistros = (): Array<{ ruta: string; r: Registro }> =>
  fs.existsSync(DIR_SUBIDAS)
    ? fs.readdirSync(DIR_SUBIDAS).filter((f) => f.endsWith('.json')).map((f) => path.join(DIR_SUBIDAS, f)).map((ruta) => ({ ruta, r: JSON.parse(fs.readFileSync(ruta, 'utf8')) as Registro }))
    : [];
const escribirRegistro = (ruta: string, r: Registro) => fs.writeFileSync(ruta, JSON.stringify(r, null, 2) + '\n');

/** La pregunta del comentario: campo explícito, la del guion, el remate-dilema, o el título si es pregunta. */
const preguntaDe = (m: Meta, titulo: string): string | null => {
  const t = (m.comentario ?? m.pregunta ?? m.props?.pregunta ?? m.props?.remate ?? '').trim();
  if (t) return t.length > 500 ? t.slice(0, 497) + '…' : t;
  return /\?\s*\S*$/.test(titulo) && titulo.includes('?') ? `${titulo} 👇` : null;
};
const rutaRegistro = (clave: string) => path.join(DIR_SUBIDAS, `${clave.replace(/[^\w.-]+/g, '_')}.json`);
const guardarRegistro = (r: Registro) => {
  fs.mkdirSync(DIR_SUBIDAS, { recursive: true });
  const previo = fs.existsSync(rutaRegistro(r.clave)) ? JSON.parse(fs.readFileSync(rutaRegistro(r.clave), 'utf8')) : {};
  fs.writeFileSync(rutaRegistro(r.clave), JSON.stringify({ ...previo, ...r }, null, 2) + '\n');
};

/** Busca el título exacto entre las últimas 100 subidas (incluye privadas y programadas: la consulta es del dueño). */
const buscarPorTitulo = async (yt: youtube_v3.Youtube, uploads: string, titulo: string) => {
  if (!uploads) return undefined;
  let pageToken: string | undefined;
  for (let pag = 0; pag < 2; pag++) {
    const r = await yt.playlistItems.list({ part: ['snippet'], playlistId: uploads, maxResults: 50, pageToken });
    const hit = r.data.items?.find((i) => (i.snippet?.title ?? '').trim() === titulo.trim());
    if (hit) return hit.snippet?.resourceId?.videoId ?? undefined;
    pageToken = r.data.nextPageToken ?? undefined;
    if (!pageToken) break;
  }
  return undefined;
};

// ---------------------------------------------------------------- verificación
const verificar = async (yt: youtube_v3.Youtube, videoId: string, esperado?: Date, esperarMin = Number(process.env.YT_ESPERAR_MIN ?? 15)) => {
  const limite = Date.now() + esperarMin * 60_000;
  let v: youtube_v3.Schema$Video | undefined;
  for (;;) {
    v = (await yt.videos.list({ part: ['status', 'processingDetails', 'contentDetails', 'snippet'], id: [videoId] })).data.items?.[0];
    if (!v) fallar(`el video ${videoId} no existe (¿borrado?) o es de otro canal`);
    const proc = v!.processingDetails?.processingStatus;
    if (proc !== 'processing' || Date.now() > limite) break;
    await new Promise((ok) => setTimeout(ok, 30_000));
  }
  const st = v!.status ?? {};
  const cd = v!.contentDetails ?? {};
  const res = {
    videoId,
    titulo: v!.snippet?.title,
    privacyStatus: st.privacyStatus,
    publishAt: st.publishAt,
    uploadStatus: st.uploadStatus,
    rejectionReason: st.rejectionReason,
    failureReason: st.failureReason,
    madeForKids: st.madeForKids,
    containsSyntheticMedia: st.containsSyntheticMedia,
    processingStatus: v!.processingDetails?.processingStatus,
    duracion: cd.duration,
    ytRating: cd.contentRating?.ytRating,
    regionRestriction: cd.regionRestriction ?? null,
    verificadoEn: new Date().toISOString(),
  };
  console.log('  verificación:', JSON.stringify(res));
  const problemas: string[] = [];
  if (st.privacyStatus !== 'private') problemas.push(`privacyStatus=${st.privacyStatus} (se esperaba private hasta la hora)`);
  if (esperado && (!st.publishAt || Math.abs(new Date(st.publishAt).getTime() - esperado.getTime()) > 60_000)) problemas.push(`publishAt=${st.publishAt ?? '(vacío)'} ≠ ${esperado.toISOString()}`);
  if (st.uploadStatus === 'rejected' || st.uploadStatus === 'failed') problemas.push(`uploadStatus=${st.uploadStatus} ${st.rejectionReason ?? st.failureReason ?? ''}`);
  if (st.madeForKids) problemas.push('madeForKids=true');
  if (cd.contentRating?.ytRating === 'ytAgeRestricted') problemas.push('restringido por edad');
  if (cd.regionRestriction) problemas.push(`restricción de región ${JSON.stringify(cd.regionRestriction)}`);
  if (res.processingStatus === 'failed' || res.processingStatus === 'terminated') problemas.push(`processingStatus=${res.processingStatus}`);
  if (res.processingStatus === 'processing') avisar(`${videoId} sigue procesando tras ${esperarMin} min (no es error; revisar más tarde con "verificar")`);
  else if (cd.duration === 'P0D') problemas.push('duración P0D: subido pero sin procesar (gotcha conocido)');
  return { res, problemas };
};

// ---------------------------------------------------------------- comandos
const subir = async () => {
  const dry = opc['dry-run'];
  if (!opc.meta || !opc.clave) fallar('faltan --meta y --clave', 2);
  const m = JSON.parse(fs.readFileSync(opc.meta!, 'utf8')) as Meta;
  const tipo: 'short' | 'largo' = (opc.tipo ?? m.tipo) === 'largo' ? 'largo' : 'short';
  let cuando: Date | null = null;
  if (opc['publicar-en']) cuando = parsearCuando(opc['publicar-en']);
  else if (opc['ranura-de']) cuando = ranuraDeNombre(opc['ranura-de'], tipo);
  if (!cuando) fallar(`sin ranura: pasa --publicar-en o un --ranura-de cuyo nombre empiece con AAAA-MM-DD[-HHMM]- (${opc['ranura-de'] ?? '—'}). No se sube nada sin fecha.`, 3);
  if (cuando!.getTime() < Date.now() + 15 * 60_000) fallar(`la ranura ${cuando!.toISOString()} ya pasó o está a menos de 15 min: no se sube (decide la sesión: otra ranura o dejarla vacía)`, 3);
  const cuerpo = cuerpoDe(m, tipo, cuando!);
  // Carátula: --miniatura, si no contenido/caratulas/<clave>.(png|jpg) (commiteada), si no la del json (si existe en el checkout).
  const convenida = ['png', 'jpg'].map((x) => `contenido/caratulas/${opc.clave}.${x}`).find((p) => fs.existsSync(path.join(RAIZ, p)));
  const miniatura = opc.miniatura || convenida || m.miniatura;
  const rutaMini = miniatura ? (path.isAbsolute(miniatura) ? miniatura : path.join(RAIZ, miniatura)) : undefined;
  console.log(`▶ ${opc.clave} · ${tipo} · ${new Intl.DateTimeFormat('es-CL', { timeZone: ZONA, dateStyle: 'full', timeStyle: 'short' }).format(cuando!)} (publishAt ${cuando!.toISOString()})`);
  console.log(`  título: ${cuerpo.snippet!.title}\n  categoría ${cuerpo.snippet!.categoryId} · idioma ${cuerpo.snippet!.defaultLanguage} · tags ${cuerpo.snippet!.tags!.length} · sintético ${cuerpo.status!.containsSyntheticMedia}${rutaMini ? ` · carátula ${rel(rutaMini)}` : ''}`);
  if (tipo === 'largo' && (!rutaMini || !fs.existsSync(rutaMini))) {
    // Regla de los canales: ningún largo sale sin carátula GPT (CTR 2,7 % con GPT vs 1,0 % sin ella en NR).
    if (process.env.YT_LARGO_SIN_CARATULA !== '1') fallar(`largo SIN carátula (${miniatura ?? 'ninguna indicada'}): commitea contenido/caratulas/${opc.clave}.png o pasa --miniatura. No se sube.`, 4);
    avisar('largo SIN carátula (YT_LARGO_SIN_CARATULA=1): ponerla antes de la hora');
  }

  const reg = rutaRegistro(opc.clave!);
  if (fs.existsSync(reg)) {
    const r = JSON.parse(fs.readFileSync(reg, 'utf8')) as Registro;
    console.log(`= ya subido antes (${rel(reg)}): ${r.videoId}. No se vuelve a subir.`);
    if (dry) return;
    const yt = google.youtube({ version: 'v3', auth: cliente() });
    const { problemas } = await verificar(yt, r.videoId, new Date(r.publishAt), 0);
    if (problemas.length) fallar(`el video ya subido tiene problemas: ${problemas.join('; ')}`);
    return;
  }
  if (dry) { console.log('  [dry-run] no se llama a la API.'); return; }
  if (!opc.mp4 || !fs.existsSync(opc.mp4)) fallar(`no existe el mp4 ${opc.mp4}`);

  const cli = cliente();
  const yt = google.youtube({ version: 'v3', auth: cli });
  const { uploads } = await comprobarCanal(yt);
  const canal = process.env.YT_CANAL_ID!;
  const run = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : undefined;

  const previo = await buscarPorTitulo(yt, uploads, cuerpo.snippet!.title!).catch((e) => { avisar(`no pude revisar las subidas previas (${errorApi(e)})`); return undefined; });
  let videoId: string;
  if (previo) {
    console.log(`= ya existe un video con ese título en el canal: ${previo}. No se sube de nuevo; se registra y se verifica.`);
    videoId = previo;
  } else {
    const partes = cuerpo.localizations ? 'snippet,status,localizations' : 'snippet,status';
    videoId = await subirResumable(cli, opc.mp4!, cuerpo, partes).catch((e) => fallar(`subida: ${errorApi(e)}`));
    console.log(`  ✓ subido https://youtu.be/${videoId}`);
  }
  // El registro va ANTES de carátula y verificación: si algo de eso falla, una segunda corrida no duplica el video.
  guardarRegistro({
    clave: opc.clave!, videoId, titulo: cuerpo.snippet!.title!, publishAt: cuando!.toISOString(), canal, subidoEn: new Date().toISOString(), run,
    subidoAqui: !previo, comentario: preguntaDe(m, cuerpo.snippet!.title!), ...(opc.hoja ? { hoja: opc.hoja } : {}),
  });

  if (rutaMini && fs.existsSync(rutaMini) && !previo) {
    if (fs.statSync(rutaMini).size > 2 * 1024 * 1024) avisar(`carátula > 2 MB (${rel(rutaMini)}): thumbnails.set la rechazará`);
    await yt.thumbnails.set({ videoId, media: { mimeType: /\.jpe?g$/i.test(rutaMini) ? 'image/jpeg' : 'image/png', body: fs.createReadStream(rutaMini) } })
      .then(() => console.log(`  ✓ carátula ${rel(rutaMini)}`))
      .catch((e) => avisar(`carátula NO puesta (${errorApi(e)}): ponerla antes de la hora`));
  }

  const { res, problemas } = await verificar(yt, videoId, cuando!);
  guardarRegistro({ clave: opc.clave!, videoId, titulo: cuerpo.snippet!.title!, publishAt: cuando!.toISOString(), canal, subidoEn: new Date().toISOString(), run, verificado: res } as Registro);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Subida ${problemas.length ? '⚠' : '✓'} ${opc.clave}\n- https://youtu.be/${videoId} · ${res.privacyStatus} · publishAt ${res.publishAt} · ${res.processingStatus}\n${problemas.map((p) => `- ✗ ${p}`).join('\n')}\n`);
  }
  if (problemas.length) fallar(`subido (${videoId}) pero con problemas: ${problemas.join('; ')}`);
  console.log(`✓ LISTO ${videoId} · private · publishAt ${res.publishAt} · ${res.processingStatus}`);
};

/** Comenta la pregunta en los videos que ESTE flujo subió y que ya son públicos (ventana: 48 h desde publishAt). */
const trasEstreno = async () => {
  const yt = google.youtube({ version: 'v3', auth: cliente() });
  const ahora = Date.now();
  let hechos = 0;
  for (const { ruta, r } of leerRegistros()) {
    if (!r.subidoAqui || r.comentadoEn || !r.comentario || r.desprogramar) continue;
    const t = new Date(r.publishAt).getTime();
    if (t > ahora || ahora - t > 48 * 3600_000) continue;
    const v = (await yt.videos.list({ part: ['status'], id: [r.videoId] })).data.items?.[0];
    if (!v) { avisar(`${r.clave}: el video ${r.videoId} ya no existe`); continue; }
    if (v.status?.privacyStatus !== 'public') {
      if (ahora - t > 3600_000) avisar(`${r.clave}: ${r.videoId} sigue ${v.status?.privacyStatus} ${Math.round((ahora - t) / 60000)} min después de su hora`);
      continue;
    }
    const c = await yt.commentThreads.insert({ part: ['snippet'], requestBody: { snippet: { videoId: r.videoId, topLevelComment: { snippet: { textOriginal: r.comentario } } } } })
      .catch((e) => { avisar(`${r.clave}: no pude comentar (${errorApi(e)})`); return null; });
    if (!c) continue;
    r.comentadoEn = new Date().toISOString(); r.comentarioId = c.data.id ?? undefined;
    escribirRegistro(ruta, r); hechos++;
    console.log(`✓ comentado ${r.videoId} (${r.clave}): ${r.comentario}  → fijarlo en Studio (piloto)`);
  }
  console.log(`tras-estreno: ${hechos} comentario(s)`);
};

/** Saca de la programación (privado SIN fecha, título con "(revisar)") los registros marcados con "desprogramar". Nunca borra. */
const desprogramar = async () => {
  const yt = google.youtube({ version: 'v3', auth: cliente() });
  let hechos = 0;
  for (const { ruta, r } of leerRegistros()) {
    if (!r.desprogramar || r.desprogramadoEn) continue;
    const v = (await yt.videos.list({ part: ['snippet', 'status'], id: [r.videoId] })).data.items?.[0];
    if (!v) { avisar(`${r.clave}: ${r.videoId} no existe`); continue; }
    if (v.snippet?.channelId !== process.env.YT_CANAL_ID) { avisar(`${r.clave}: ${r.videoId} es de otro canal; no se toca`); continue; }
    if (v.status?.privacyStatus === 'public') { avisar(`${r.clave}: ${r.videoId} YA es público; no se desprograma (decide una sesión)`); continue; }
    const titulo = /\(revisar\)$/.test(v.snippet?.title ?? '') ? v.snippet!.title! : `${(v.snippet?.title ?? '').slice(0, 90)} (revisar)`;
    // videos.update reemplaza snippet y status completos: se conservan los campos escribibles.
    const st = v.status ?? {};
    await yt.videos.update({
      part: ['snippet', 'status'],
      requestBody: {
        id: r.videoId,
        snippet: { title: titulo, description: v.snippet?.description, tags: v.snippet?.tags, categoryId: v.snippet?.categoryId, defaultLanguage: v.snippet?.defaultLanguage, defaultAudioLanguage: v.snippet?.defaultAudioLanguage },
        status: { privacyStatus: 'private', selfDeclaredMadeForKids: false, embeddable: st.embeddable, license: st.license, publicStatsViewable: st.publicStatsViewable, containsSyntheticMedia: st.containsSyntheticMedia },
      },
    });
    const w = (await yt.videos.list({ part: ['status'], id: [r.videoId] })).data.items?.[0];
    if (w?.status?.publishAt) { avisar(`${r.clave}: tras el update sigue con publishAt ${w.status.publishAt}`); continue; }
    r.desprogramadoEn = new Date().toISOString(); escribirRegistro(ruta, r); hechos++;
    console.log(`✓ desprogramado ${r.videoId} (${r.clave}): privado sin fecha, "${titulo}". Motivo: ${r.desprogramar}`);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ⏸ desprogramado ${r.videoId} (${r.clave}): ${r.desprogramar}\n`);
  }
  console.log(`desprogramar: ${hechos} video(s)`);
};


/** Vigía: revisa por API las próximas N horas (VIGIA_HORAS, 48) contra el plan (docs/PLAN-SEMANAL.md, bloque JSON
 *  "ranuras") y contenido/semana/. Problemas: ranura sin video a esa hora, video de la ventana no "processed",
 *  video privado SIN fecha subido en los últimos 7 días (salvo "(versión anterior)", "(revisar)", "(prueba"). Escribe
 *  vigia.md (vacío si todo bien) para que el workflow abra un issue. Cuota: ~3 unidades. */
const vigia = async () => {
  const yt = google.youtube({ version: 'v3', auth: cliente() });
  const { uploads } = await comprobarCanal(yt);
  const canal = process.env.YT_CANAL_ID!;
  const horas = Number(process.env.VIGIA_HORAS ?? 48);
  const ahora = Date.now(), hasta = ahora + horas * 3600_000;
  type Ranura = { cuando: Date; que: string; videoId?: string };
  const ranuras: Ranura[] = [];
  const vacias: string[] = [];
  const plan = fs.existsSync('docs/PLAN-SEMANAL.md') ? fs.readFileSync('docs/PLAN-SEMANAL.md', 'utf8') : '';
  let planLeido = false;
  for (const b of plan.matchAll(/```json[ \t]*\n?([\s\S]*?)```/g)) {
    try {
      const j = JSON.parse(b[1]); if (Array.isArray(j.ranuras)) planLeido = true;
      for (const r of (j.ranuras ?? []) as Array<Record<string, string>>) {
        if (!r.fecha || !r.hora) continue;
        const c = horaChile(r.fecha, r.hora);
        if (/vac[ií]a|cancel|descart/i.test(`${r.estado ?? ''}`)) {
          if (+c > ahora && +c <= ahora + 7 * 86400_000) vacias.push(`${r.fecha} ${r.hora} ${r.formato ?? ''}`);
          continue;
        }
        if (+c > ahora && +c <= hasta) ranuras.push({ cuando: c, que: `${r.formato ?? ''} «${r.tema ?? r.id ?? ''}»`, videoId: r.videoId || undefined });
      }
    } catch { avisar('PLAN-SEMANAL: bloque JSON inválido'); }
  }
  const dirSemana = 'contenido/semana';
  for (const f of fs.existsSync(dirSemana) ? fs.readdirSync(dirSemana).filter((x) => x.endsWith('.json')) : []) {
    const c = ranuraDeNombre(f, /largo|tesis/.test(f) ? 'largo' : 'short');
    if (c && +c > ahora && +c <= hasta && !ranuras.some((r) => Math.abs(+r.cuando - +c) < 60_000)) ranuras.push({ cuando: c, que: `contenido/semana/${f}` });
  }
  const ids = ((await yt.playlistItems.list({ part: ['contentDetails'], playlistId: uploads, maxResults: 50 })).data.items ?? []).map((i) => i.contentDetails!.videoId!);
  for (const r of ranuras) if (r.videoId && !ids.includes(r.videoId)) ids.push(r.videoId);
  const videos = ids.length ? (await yt.videos.list({ part: ['snippet', 'status', 'contentDetails'], id: ids.slice(0, 50) })).data.items ?? [] : [];
  const cuandoDe = (v: youtube_v3.Schema$Video) => new Date(v.status?.publishAt ?? (v.status?.privacyStatus === 'public' ? v.snippet?.publishedAt ?? 0 : 0));
  const fmt = (d: Date) => d.toLocaleString('es-CL', { timeZone: 'America/Santiago', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const problemas: string[] = [];
  for (const r of ranuras.sort((a, b) => +a.cuando - +b.cuando)) {
    const v = videos.find((x) => x.id === r.videoId) ?? videos.find((x) => !/\(versi[oó]n anterior\)/i.test(x.snippet?.title ?? '') && Math.abs(+cuandoDe(x) - +r.cuando) <= 10 * 60_000);
    if (!v) { problemas.push(`- **Ranura sin video**: ${fmt(r.cuando)} ${r.que}${r.videoId ? ` (el plan dice ${r.videoId})` : ''}`); continue; }
    const fecha = cuandoDe(v);
    if (Math.abs(+fecha - +r.cuando) > 10 * 60_000) problemas.push(`- **Hora distinta**: ${r.que} debía salir ${fmt(r.cuando)}; ${v.id} está para ${+fecha ? fmt(fecha) : 'SIN FECHA'}`);
    if (v.status?.uploadStatus !== 'processed') problemas.push(`- **No procesado**: ${v.id} «${v.snippet?.title}» (${v.status?.uploadStatus}) para ${fmt(r.cuando)}`);
    if (v.contentDetails?.duration === 'P0D') problemas.push(`- **Duración 0**: ${v.id} «${v.snippet?.title}» para ${fmt(r.cuando)}`);
  }
  for (const v of videos) {
    const subido = +new Date(v.snippet?.publishedAt ?? 0);
    if (v.status?.privacyStatus === 'private' && !v.status?.publishAt && ahora - subido < 7 * 86400_000 && !/(\((versi[oó]n anterior|revisar|prueba)|\[prueba)/i.test(v.snippet?.title ?? ''))
      problemas.push(`- **Privado sin fecha** (subido ${fmt(new Date(subido))}): ${v.id} «${v.snippet?.title}» → ¿programarlo o marcarlo "(versión anterior)"?`);
  }
  if (vacias.length) problemas.push(`- **${vacias.length} ranura(s) declaradas VACÍAS en los próximos 7 días** (no saldrá nada): ${vacias.slice(0, 15).join(' · ')}${vacias.length > 15 ? ' …' : ''}`);
  if (!planLeido) problemas.push('- **docs/PLAN-SEMANAL.md sin bloque JSON de ranuras legible**: la vigía no puede comparar contra el plan (revisa el bloque ```json).');
  const titulo = process.env.VIGIA_CANAL ?? canal;
  const cuerpo = problemas.length
    ? `Revisión automática de las próximas ${horas} h (${ranuras.length} ranuras, ${videos.length} videos mirados).\n\n${problemas.join('\n')}\n\nNada se borró ni se cambió: esto solo avisa.`
    : '';
  fs.writeFileSync('vigia.md', cuerpo);
  console.log(problemas.length ? `⚠ ${titulo}: ${problemas.length} problema(s)\n${problemas.join('\n')}` : `✓ ${titulo}: ${ranuras.length} ranuras en ${horas} h, todo en orden`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `problemas=${problemas.length}\n`);
};

// Pasada posterior de carátula: el video ya está subido (registro en salida/subidas/<clave>.json) y llega la carátula
// (la GPT, o la provisional del plan B). Pone la imagen con thumbnails.set y anota en el registro cuál quedó puesta.
const caratula = async () => {
  if (!opc.clave || !opc.miniatura) fallar('uso: caratula --clave <clave> --miniatura <png|jpg>', 2);
  const reg = rutaRegistro(opc.clave!);
  if (!fs.existsSync(reg)) fallar(`sin registro ${rel(reg)}: el video no está subido`);
  const r = JSON.parse(fs.readFileSync(reg, 'utf8')) as Registro & { caratula?: { ruta: string; puestaEn: string } };
  const ruta = path.isAbsolute(opc.miniatura!) ? opc.miniatura! : path.join(RAIZ, opc.miniatura!);
  if (!fs.existsSync(ruta)) fallar(`no existe ${opc.miniatura}`);
  if (r.caratula?.ruta === rel(ruta)) return console.log(`= ${r.videoId} ya tiene ${rel(ruta)}`);
  if (fs.statSync(ruta).size > 2 * 1024 * 1024) fallar(`carátula > 2 MB (${rel(ruta)}): thumbnails.set la rechaza`);
  const yt = google.youtube({ version: 'v3', auth: cliente() });
  await yt.thumbnails.set({ videoId: r.videoId, media: { mimeType: /\.jpe?g$/i.test(ruta) ? 'image/jpeg' : 'image/png', body: fs.createReadStream(ruta) } });
  fs.writeFileSync(reg, JSON.stringify({ ...r, caratula: { ruta: rel(ruta), puestaEn: new Date().toISOString() } }, null, 2) + '\n');
  console.log(`  ✓ carátula ${rel(ruta)} puesta en ${r.videoId}`);
};

const main = async () => {
  switch (sub) {
    case 'caratula': return caratula();
    case 'tras-estreno': return trasEstreno();
    case 'vigia': return vigia();
    case 'desprogramar': return desprogramar();
    case 'subir': return subir();
    case 'verificar': {
      if (!arg1) fallar('uso: verificar <videoId> [--publicar-en <cuándo>]', 2);
      const yt = google.youtube({ version: 'v3', auth: cliente() });
      const { problemas } = await verificar(yt, arg1, opc['publicar-en'] ? parsearCuando(opc['publicar-en']) : undefined, 0);
      if (problemas.length) fallar(problemas.join('; '));
      return console.log('✓ sin problemas');
    }
    case 'ranura': {
      const d = ranuraDeNombre(arg1 ?? '', (opc.tipo as 'short' | 'largo') ?? 'short');
      return console.log(d ? d.toISOString() : 'sin ranura en el nombre');
    }
    case 'canal': return void (await comprobarCanal(google.youtube({ version: 'v3', auth: cliente() })));
    default: fallar('uso: subir | verificar <id> | ranura <ruta> | canal | tras-estreno | desprogramar | vigia', 2);
  }
};
main().catch((e) => fallar(errorApi(e)));
