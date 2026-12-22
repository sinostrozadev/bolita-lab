/**
 * Sube un clip de MUESTRA como privado, sin fecha y sin avisar a suscriptores (no es contenido del canal).
 *   npx tsx scripts/subir-prueba.mts <mp4> "<titulo>" "<descripcion>"
 * No repite un archivo ya subido (sha256 en ../_propuestas/ops/pruebas-subidas.md).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { google } from 'googleapis';

const CANAL = 'UCi1_1_ItZCLY4axLshZcuZQ';
const REGISTRO = path.resolve(process.cwd(), '../_propuestas/ops/pruebas-subidas.md');
const [mp4, titulo, descripcion] = process.argv.slice(2);
if (!mp4 || !titulo?.startsWith('[PRUEBA INTERNA]') || !descripcion) throw new Error('uso: subir-prueba.mts <mp4> "[PRUEBA INTERNA] …" "<descripcion>"');

const sha = crypto.createHash('sha256').update(fs.readFileSync(mp4)).digest('hex').slice(0, 16);
if (!fs.existsSync(REGISTRO)) fs.writeFileSync(REGISTRO, '# Clips de prueba subidos como privados (Bolita Lab)\n\n| archivo | sha256 | id | URL | hora | verificado |\n|---|---|---|---|---|---|\n');
if (fs.readFileSync(REGISTRO, 'utf8').includes(`| ${sha} |`)) { console.log(`= ya subido: ${path.basename(mp4)} (${sha})`); process.exit(0); }

const cj = JSON.parse(fs.readFileSync('secrets/youtube-client.json', 'utf8'));
const tok = JSON.parse(fs.readFileSync('secrets/youtube-token.json', 'utf8'));
const c = cj.installed ?? cj.web;
const auth = new google.auth.OAuth2(c.client_id, c.client_secret);
auth.setCredentials({ refresh_token: tok.refresh_token });
const yt = google.youtube({ version: 'v3', auth });

const canal = (await yt.channels.list({ part: ['id'], mine: true })).data.items?.[0]?.id;
if (canal !== CANAL) throw new Error(`token de otro canal (${canal}): no se sube`);

const r = await yt.videos.insert({
  part: ['snippet', 'status'],
  notifySubscribers: false,
  requestBody: {
    snippet: { title: titulo.slice(0, 100), description: descripcion, categoryId: '20' },
    status: { privacyStatus: 'private', selfDeclaredMadeForKids: false },
  },
  media: { mimeType: 'video/mp4', body: fs.createReadStream(mp4) },
});
const id = r.data.id!;
const v = (await yt.videos.list({ part: ['status'], id: [id] })).data.items?.[0]?.status;
const ok = v?.privacyStatus === 'private' && !v.publishAt;
const hora = new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'short' }).format(new Date());
fs.appendFileSync(REGISTRO, `| ${path.basename(mp4)} | ${sha} | ${id} | https://youtu.be/${id} | ${hora} | ${ok ? 'private, sin publishAt' : `REVISAR ${v?.privacyStatus} ${v?.publishAt ?? ''}`} |\n`);
console.log(`${ok ? '✓' : '✗'} ${path.basename(mp4)} → https://youtu.be/${id} (${v?.privacyStatus}${v?.publishAt ? ` publishAt ${v.publishAt}` : ', sin publishAt'})`);
if (!ok) process.exit(1);
