// Google Fotos (Library API). Permisos mínimos:
//  - photoslibrary.appendonly: subir fotos y crear el álbum.
//  - photoslibrary.edit.appcreateddata: sacar del álbum lo que la propia app subió (al borrar una publicación).
// Desde 2025 la API solo ve lo que crea esta app: no puede leer ni borrar el resto de la cuenta.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { clean } from './_lib.js';

export const ALBUM_TITLE = 'El Claustro Mágico';
export const SCOPES = [
  'https://www.googleapis.com/auth/photoslibrary.appendonly',
  'https://www.googleapis.com/auth/photoslibrary.edit.appcreateddata',
];
const API = 'https://photoslibrary.googleapis.com/v1';

export const googleConfigured = () => !!(clean(process.env.GOOGLE_CLIENT_ID) && clean(process.env.GOOGLE_CLIENT_SECRET));
const cid = () => clean(process.env.GOOGLE_CLIENT_ID);
const secret = () => clean(process.env.GOOGLE_CLIENT_SECRET);

export function redirectUri(headers: Record<string, any>) {
  const host = clean(String(headers['x-forwarded-host'] || headers.host || ''));
  return `https://${host}/api/google`;
}

// "state" firmado para que nadie más pueda completar la conexión.
const sign = (v: string) => createHmac('sha256', secret()).update(v).digest('base64url');
export const makeState = () => { const ts = String(Date.now()); return `${ts}.${sign(ts)}`; };
export function checkState(state: string) {
  const [ts, sig] = String(state || '').split('.');
  if (!ts || !sig || Date.now() - Number(ts) > 15 * 60e3) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(ts));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function authUrl(headers: Record<string, any>) {
  const q = new URLSearchParams({
    client_id: cid(), redirect_uri: redirectUri(headers), response_type: 'code', scope: SCOPES.join(' '),
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state: makeState(),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function tokenCall(params: Record<string, string>) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cid(), client_secret: secret(), ...params }),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`google_token: ${j.error || r.status}`);
  return j;
}
export const exchangeCode = (code: string, headers: Record<string, any>) =>
  tokenCall({ code, grant_type: 'authorization_code', redirect_uri: redirectUri(headers) });

async function gfetch(token: string, path: string, init: RequestInit = {}) {
  const r = await fetch(path.startsWith('http') ? path : API + path, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`google_api ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r;
}

export async function createAlbum(accessToken: string) {
  const r = await gfetch(accessToken, '/albums', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ album: { title: ALBUM_TITLE } }) });
  return ((await r.json()) as any).id as string;
}

/** Devuelve la conexión guardada con un token de acceso fresco, o null si no hay conexión. */
export async function connection(sb: SupabaseClient) {
  if (!googleConfigured()) return null;
  const { data, error } = await sb.from('google_conexion').select('refresh_token,album_id').eq('id', 1).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const t = await tokenCall({ refresh_token: data.refresh_token, grant_type: 'refresh_token' });
  let album = data.album_id as string | null;
  if (!album) { album = await createAlbum(t.access_token); await sb.from('google_conexion').update({ album_id: album }).eq('id', 1); }
  return { token: t.access_token as string, album };
}

/** Sube bytes al álbum y devuelve el id del elemento en Google Fotos. */
export async function addToAlbum(c: { token: string; album: string }, bytes: ArrayBuffer | Buffer, mime: string, fileName: string, description: string) {
  const up = await gfetch(c.token, '/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-Goog-Upload-Content-Type': mime, 'X-Goog-Upload-Protocol': 'raw' },
    body: bytes as any,
  });
  const uploadToken = await up.text();
  const r = await gfetch(c.token, '/mediaItems:batchCreate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ albumId: c.album, newMediaItems: [{ description: description.slice(0, 1000), simpleMediaItem: { uploadToken, fileName } }] }),
  });
  const j: any = await r.json();
  const res = j.newMediaItemResults?.[0];
  if (!res?.mediaItem?.id) throw new Error(`google_batch: ${res?.status?.message || 'sin id'}`);
  return res.mediaItem.id as string;
}

export async function removeFromAlbum(c: { token: string; album: string }, ids: string[]) {
  if (!ids.length) return;
  await gfetch(c.token, `/albums/${encodeURIComponent(c.album)}:batchRemoveMediaItems`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mediaItemIds: ids }),
  });
}
