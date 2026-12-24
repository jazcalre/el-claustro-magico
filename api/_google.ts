// Google Fotos (Library API). Permisos mínimos:
//  - photoslibrary.appendonly: subir fotos y crear el álbum.
//  - photoslibrary.edit.appcreateddata: sumar y sacar del álbum lo que la propia app subió.
//  - photoslibrary.readonly.appcreateddata: leer el álbum, solo lo que subió la app. Las conexiones viejas no lo tienen y siguen andando.
// Desde 2025 la API solo ve lo que crea esta app: no puede leer ni borrar el resto de la cuenta.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { clean } from './_lib.js';

export const ALBUM_TITLE = 'El Claustro Mágico';
export const SCOPES = [
  'https://www.googleapis.com/auth/photoslibrary.appendonly',
  'https://www.googleapis.com/auth/photoslibrary.edit.appcreateddata',
  'https://www.googleapis.com/auth/photoslibrary.readonly.appcreateddata',
];
const API = 'https://photoslibrary.googleapis.com/v1';

/** corta: problema de la conexión o del cupo, no del archivo. definitivo: reintentar no lo arregla. */
export class GoogleError extends Error {
  constructor(public codigo: string, public definitivo = false, public corta = false, detalle = '', public status = 0) { super(detalle || codigo); }
}
export interface Conexion { token: string; album: string; lee: boolean }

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
  if (!r.ok) throw new GoogleError(j.error === 'invalid_grant' ? 'conexion_vencida' : 'google_claves', false, true, `google_token: ${j.error || r.status}`);
  return j;
}
export const exchangeCode = (code: string, headers: Record<string, any>) =>
  tokenCall({ code, grant_type: 'authorization_code', redirect_uri: redirectUri(headers) });

async function gfetch(token: string, path: string, init: RequestInit = {}) {
  const r = await fetch(path.startsWith('http') ? path : API + path, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  if (!r.ok) {
    const t = `google_api ${r.status}: ${(await r.text()).slice(0, 200)}`;
    if (r.status === 429) throw new GoogleError('google_cupo', false, true, t, 429);
    if (r.status === 401 || r.status === 403) throw new GoogleError('google_sin_permiso', false, true, t, r.status);
    if (r.status === 404) throw new GoogleError('album_no_encontrado', false, true, t, 404);
    throw new GoogleError('google_error', false, r.status >= 500, t, r.status);
  }
  return r;
}
const post = (token: string, path: string, body: any) => gfetch(token, path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/**
 * El álbum de siempre. Reconectar nunca crea otro: se usa el guardado y, si no hay, el que ya creó la app con ese nombre.
 * Solo se crea uno en la primera conexión de todas.
 */
export async function elegirAlbum(t: { access_token: string; scope?: string }, guardado: string | null): Promise<string> {
  const lee = String(t.scope || '').includes('photoslibrary.readonly.appcreateddata');
  if (!lee) { if (guardado) return guardado; throw new GoogleError('sin_lectura'); }
  if (guardado) {
    try { await gfetch(t.access_token, `/albums/${encodeURIComponent(guardado)}`); return guardado; }
    catch (e) { if (!(e instanceof GoogleError) || ![400, 403, 404].includes(e.status)) throw e; }
  }
  let mejor: any = null, page = '';
  do {
    const j: any = await (await gfetch(t.access_token, `/albums?pageSize=50${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`)).json();
    for (const a of j.albums || []) if (a.title === ALBUM_TITLE && (!mejor || Number(a.mediaItemsCount || 0) > Number(mejor.mediaItemsCount || 0))) mejor = a;
    page = j.nextPageToken || '';
  } while (page);
  if (mejor) return mejor.id;
  if (guardado) throw new GoogleError('album_no_encontrado');   // otra cuenta, o borraron el álbum: decide la Dirección
  return ((await (await post(t.access_token, '/albums', { album: { title: ALBUM_TITLE } })).json()) as any).id as string;
}

/** Devuelve la conexión guardada con un token de acceso fresco, o null si no hay conexión. */
export async function connection(sb: SupabaseClient): Promise<Conexion | null> {
  if (!googleConfigured()) return null;
  const { data, error } = await sb.from('google_conexion').select('refresh_token,album_id').eq('id', 1).maybeSingle();
  if (error) throw error;
  if (!data?.refresh_token || !data.album_id) return null;
  const t = await tokenCall({ refresh_token: data.refresh_token, grant_type: 'refresh_token' });
  return { token: t.access_token, album: data.album_id, lee: String(t.scope || '').includes('photoslibrary.readonly.appcreateddata') };
}

/** Sube bytes al álbum y devuelve el id del elemento en Google Fotos. */
export async function addToAlbum(c: Conexion, bytes: ArrayBuffer | Buffer, mime: string, fileName: string, description: string) {
  const up = await gfetch(c.token, '/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-Goog-Upload-Content-Type': mime, 'X-Goog-Upload-Protocol': 'raw' },
    body: bytes as any,
  });
  const uploadToken = await up.text();
  const j: any = await (await post(c.token, '/mediaItems:batchCreate', { albumId: c.album, newMediaItems: [{ description: description.slice(0, 1000), simpleMediaItem: { uploadToken, fileName } }] })).json();
  const res = j.newMediaItemResults?.[0];
  // Código 3 = Google no acepta el archivo (por ejemplo, un video WebM).
  if (!res?.mediaItem?.id) throw new GoogleError(res?.status?.code === 3 ? 'formato_no_admitido' : 'google_error', res?.status?.code === 3, false, `google_batch: ${res?.status?.message || 'sin id'}`);
  return res.mediaItem.id as string;
}

/** Suma o saca del álbum elementos que ya están en Google Fotos (de a 50, el máximo de la API). */
const mover = (accion: string) => async (c: Conexion, ids: string[]) => {
  for (let i = 0; i < ids.length; i += 50) await post(c.token, `/albums/${encodeURIComponent(c.album)}:${accion}`, { mediaItemIds: ids.slice(i, i + 50) });
};
export const removeFromAlbum = mover('batchRemoveMediaItems');
export const putInAlbum = mover('batchAddMediaItems');

/** Lo que hay hoy en el álbum. Google solo deja ver lo que subió esta app: lo agregado a mano no aparece. */
export async function idsEnAlbum(c: Conexion): Promise<Set<string>> {
  const out = new Set<string>(); let pageToken = '';
  do {
    const j: any = await (await post(c.token, '/mediaItems:search', { albumId: c.album, pageSize: 100, ...(pageToken ? { pageToken } : {}) })).json();
    for (const m of j.mediaItems || []) out.add(m.id);
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return out;
}
