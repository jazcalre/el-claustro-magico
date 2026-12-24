// Conexión con Supabase (Etapa 2). Si faltan las variables de entorno, la app sigue
// funcionando como prototipo local, igual que antes.
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Focus, HouseId, Post, Prof, Status } from './data';

// Limpia espacios, comillas o caracteres invisibles que se cuelan al copiar y pegar.
const clean = (v?: string) => (v || '').replace(/[^\x21-\x7E]/g, '').replace(/^["']|["']$/g, '') || undefined;
const URL_ = clean(import.meta.env.VITE_SUPABASE_URL as string | undefined);
const KEY_ = clean(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined);

export const sb: SupabaseClient | null = URL_ && KEY_ ? createClient(URL_, KEY_) : null;
export const REMOTE = !!sb;

/* ── Código personal del invitado (llega en el enlace ?c=… o en el NFC) ── */
const CODE_KEY = 'claustro-codigo';
export function takeCodeFromUrl(): string | undefined {
  try {
    const u = new URL(location.href);
    const c = u.searchParams.get('c');
    if (c) localStorage.setItem(CODE_KEY, c.trim());
    const code = localStorage.getItem(CODE_KEY) || undefined;
    // El código queda en la dirección: el manifiesto no fija start_url, así que al "Agregar a inicio"
    // el celular guarda esta dirección completa y la app instalada (que tiene su propio almacenamiento) abre con tu cuenta.
    if (code && !location.hash.startsWith('#admin')) {
      if (u.searchParams.get('c') !== code) { u.searchParams.set('c', code); history.replaceState(null, '', u.pathname + u.search + u.hash); }
    }
    return code;
  } catch { return undefined; }
}
export const forgetCode = () => {
  try { localStorage.removeItem(CODE_KEY); const u = new URL(location.href); if (u.searchParams.has('c')) { u.searchParams.delete('c'); history.replaceState(null, '', u.pathname + u.search + u.hash); } } catch { }
};

/* ── Filas de la base → campos del perfil ── */
interface Row {
  id: string; slot: number; label: string; name: string; status: Status; silhouette: number; frame: number;
  house: HouseId | null; house_revealed: boolean; confirmed_at: string | null; hat_answer?: number | null; codigo?: string;
  avatar?: 'selfie' | 'cromo'; cromo_focus?: Focus | null;
}
export function rowToProf(r: Row): Partial<Prof> & { id: string } {
  const p: Partial<Prof> & { id: string } = {
    id: r.id, slot: r.slot, label: r.label, name: r.name, status: r.status, silhouette: r.silhouette, frame: r.frame,
    houseRevealed: r.house_revealed, confirmedAt: r.confirmed_at ? Date.parse(r.confirmed_at) : undefined,
  };
  if (r.avatar) p.avatar = r.avatar;
  if (r.cromo_focus !== undefined) p.cromoFocus = r.cromo_focus ?? undefined;
  if (r.codigo !== undefined) p.houseUnset = !r.house;   // solo la administradora sabe si falta asignar
  if (r.house) p.house = r.house;
  if (r.hat_answer !== undefined) p.hatAnswer = r.hat_answer ?? undefined;
  if (r.codigo) p.code = r.codigo;
  return p;
}

/** Combina los datos de la base con los locales. Selfies, cromos y avatar siguen en el navegador hasta la Etapa 4. */
export function mergeProfs(local: Prof[], rows: (Partial<Prof> & { id: string })[]): Prof[] {
  return rows
    .map(r => {
      const l = local.find(x => x.id === r.id);
      const base: Prof = l || { id: r.id, name: '', label: '', house: 'gryffindor', status: 'pendiente', silhouette: 0, frame: 0, slot: 0, code: '' };
      return { ...base, ...r } as Prof;
    })
    .sort((a, b) => a.slot - b.slot);
}

/** Qué pasó con Google, en palabras de la Dirección. */
export const GOOGLE_ERROR: Record<string, string> = {
  conexion_vencida: 'La conexión con Google venció o se quitó el permiso. Tocá «Volver a conectar».',
  google_claves: 'Google rechazó las claves cargadas en Vercel.',
  google_cupo: 'Google pidió esperar un momento. Los archivos quedan pendientes y se vuelven a intentar.',
  google_sin_permiso: 'Google no dio permiso para esa acción. Tocá «Volver a conectar» y aceptá todos los permisos.',
  album_no_encontrado: 'Google no encuentra el álbum «El Claustro Mágico» en la cuenta conectada. No se creó ninguno nuevo.',
  formato_no_admitido: 'Google Fotos no acepta este formato de archivo.',
  archivo_no_encontrado: 'El archivo ya no está guardado en el Claustro.',
  google_error: 'Google Fotos respondió con un error.',
};
const msg = (e: unknown): string => {
  const t = String((e as any)?.message || e || '');
  if (t.includes('codigo_invalido')) return 'Tu enlace personal no es válido. Pedile uno nuevo a la organización.';
  if (t.includes('casa_sin_asignar')) return 'El Sombrero todavía no recibió tu casa. Avisale a la organización y probá en un rato.';
  if (t.includes('ceremonia_hecha')) return 'Tu casa ya fue revelada: la asistencia ya no se puede cambiar desde acá.';
  if (t.includes('falta_configuracion')) return 'El guardado de fotos todavía no está configurado en el servidor.';
  if (t.includes('falta_permiso_base')) return 'El servidor no tiene permiso sobre la base: falta correr la última parte del SQL de la Etapa 4.';
  if (t.includes('video_grande')) return 'El video es demasiado pesado (máximo 50 MB). Probá con uno más corto.';
  if (t.includes('imagen_grande')) return 'La imagen es demasiado pesada. Probá con otra.';
  if (t.includes('sin_permiso')) return 'No tenés permiso para hacer eso. Abrí la web con tu enlace personal.';
  if (t.includes('falta_sql_16')) return 'Falta correr el SQL 16 (16-google-fotos.sql) en Supabase.';
  if (t.includes('google_desconectado')) return 'Google Fotos no está conectado.';
  for (const [k, v] of Object.entries(GOOGLE_ERROR)) if (t.includes(k)) return v;
  if (t.includes('google_sin_configurar')) return 'Falta cargar las claves de Google en Vercel.';
  if (t.includes('tipo_archivo')) return 'Ese tipo de archivo no se puede publicar. Probá con una foto o un video MP4/MOV.';
  if (t.includes('sin_confirmar')) return 'Primero tenés que aceptar tu nombramiento.';
  if (/fetch|network|Failed/i.test(t)) return 'Sin conexión con el Claustro. Revisá internet y probá de nuevo.';
  return 'Algo falló al guardar. Probá de nuevo en un momento.';
};
export class RemoteError extends Error { constructor(e: unknown) { super(msg(e)); } }

/* ── Invitados ── */
export async function fetchPublic() {
  const { data, error } = await sb!.rpc('profes_publicos');
  if (error) throw new RemoteError(error);
  return (data as Row[]).map(rowToProf);
}
export async function fetchMine(code: string) {
  const { data, error } = await sb!.rpc('mi_perfil', { p_codigo: code });
  if (error) throw new RemoteError(error);
  const r = (data as Row[])[0];
  return r ? rowToProf(r) : undefined;
}
export async function setAttendance(code: string, estado: Status) {
  const { error } = await sb!.rpc('confirmar_asistencia', { p_codigo: code, p_estado: estado });
  if (error) throw new RemoteError(error);
}
export async function answerHat(code: string, answer: number): Promise<HouseId> {
  const { data, error } = await sb!.rpc('responder_sombrero', { p_codigo: code, p_respuesta: answer });
  if (error) throw new RemoteError(error);
  return data as HouseId;
}

/* ── Administración ── */
export async function adminSignIn(email: string, password: string) {
  const { error } = await sb!.auth.signInWithPassword({ email, password });
  if (error) {
    const t = error.message || '';
    if (/invalid login credentials/i.test(t)) throw new Error('Email o contraseña incorrectos (Supabase no reconoce esa combinación).');
    if (/not confirmed/i.test(t)) throw new Error('Tu usuario todavía no está confirmado en Supabase: recrealo con «Auto Confirm User».');
    if (/api key|apikey/i.test(t)) throw new Error('La clave de Supabase cargada en Vercel no es válida.');
    throw new Error(`Supabase respondió: ${t}`);
  }
  if (!(await isAdmin())) { await sb!.auth.signOut(); throw new Error('Esta cuenta no tiene permisos de administración.'); }
}
export async function isAdmin(): Promise<boolean> {
  const { data: s } = await sb!.auth.getSession();
  if (!s.session) return false;
  const { data, error } = await sb!.rpc('es_admin');
  return !error && data === true;
}
export const adminSignOut = () => sb!.auth.signOut();

export async function adminFetch() {
  const { data, error } = await sb!.from('profesores')
    .select('id,slot,label,name,status,silhouette,frame,house,house_revealed,confirmed_at,hat_answer,codigo,avatar,cromo_focus').order('slot');
  if (error) throw new RemoteError(error);
  return (data as Row[]).map(rowToProf);
}

// Campos que viven en la base. El resto (fotos, cromos, avatar) sigue local por ahora.
const COLS: Partial<Record<keyof Prof, string>> = {
  name: 'name', label: 'label', house: 'house', status: 'status', silhouette: 'silhouette', frame: 'frame',
  hatAnswer: 'hat_answer', houseRevealed: 'house_revealed', confirmedAt: 'confirmed_at',
  avatar: 'avatar', cromoFocus: 'cromo_focus',
};
export function toCols(p: Partial<Prof>) {
  const out: Record<string, unknown> = {};
  (Object.keys(p) as (keyof Prof)[]).forEach(k => {
    const c = COLS[k]; if (!c) return;
    let v: unknown = p[k];
    if (k === 'confirmedAt') v = v ? new Date(v as number).toISOString() : null;
    if (v === undefined) v = null;
    out[c] = v;
  });
  return out;
}

// Agrupa los cambios (por ejemplo, al tipear un nombre) y los guarda cada ~0,7 s.
const pending = new Map<string, Record<string, unknown>>();
let timer: number | undefined;
export function queueAdminUpdate(id: string, p: Partial<Prof>, onResult: (err?: string) => void) {
  const cols = toCols(p);
  if (!Object.keys(cols).length) return;
  pending.set(id, { ...(pending.get(id) || {}), ...cols });
  clearTimeout(timer);
  timer = window.setTimeout(async () => {
    const batch = [...pending.entries()]; pending.clear();
    for (const [pid, c] of batch) {
      const { error } = await sb!.from('profesores').update(c).eq('id', pid);
      if (error) return onResult(new RemoteError(error).message);
    }
    onResult();
  }, 700);
}

export async function chooseAvatar(code: string, avatar: 'selfie' | 'cromo') {
  const { error } = await sb!.rpc('elegir_avatar', { p_codigo: code, p_avatar: avatar });
  if (error) throw new RemoteError(error);
}

/* ── Fotos privadas (Etapa 4): pasan por la función /api/fotos del servidor ── */
export type Fotos = Record<string, { selfie?: string; cromo?: string }>;
async function apiHeaders(code?: string) {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const { data } = await sb!.auth.getSession();
  if (data.session) h.Authorization = `Bearer ${data.session.access_token}`;
  if (code) h['X-Claustro-Codigo'] = code;
  return h;
}
export async function api(method: string, code?: string, body?: unknown, endpoint = '/api/fotos') {
  let res: Response;
  try { res = await fetch(endpoint, { method, headers: await apiHeaders(code), body: body ? JSON.stringify(body) : undefined }); }
  catch (e) { throw new RemoteError(e); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new RemoteError(j.error || res.status);
  return j;
}
export async function fetchPhotos(code?: string): Promise<{ fotos: Fotos; vence: number }> {
  const j = await api('GET', code);
  return { fotos: j.fotos || {}, vence: j.vence || Date.now() + 30 * 60e3 };
}
export const uploadPhoto = (tipo: 'selfie' | 'cromo', profId: string, imagen: string, code?: string) => api('POST', code, { tipo, profId, imagen });
export const deletePhoto = (tipo: 'selfie' | 'cromo', profId: string) => api('DELETE', undefined, { tipo, profId });

/** Reemplaza las imágenes locales por las del servidor (links temporales). */
export const applyPhotos = (profs: Prof[], fotos: Fotos): Prof[] =>
  profs.map(p => ({ ...p, photo: fotos[p.id]?.selfie, portrait: fotos[p.id]?.cromo }));

/** Descarga un archivo de un link temporal con un nombre legible. */
export async function downloadFrom(url: string, name: string) {
  const blob = await (await fetch(url)).blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ── Diario compartido (Etapa 5): todo pasa por /api/diario ── */
export function agoText(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'Recién';
  if (m < 60) return `Hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `Hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'Ayer' : `Hace ${d} días`;
}
type ApiPost = { id: string; by: string; text: string; t: number; media: { type: 'image' | 'video'; src: string }[]; likes: string[]; comments: { id?: string; by: string; text: string; re?: string }[] };
export async function fetchDiary(code?: string): Promise<{ posts: Post[]; vence: number }> {
  const j = await api('GET', code, undefined, '/api/diario');
  const oficiales: Post[] = (j.oficiales || []).map((o: { id: string; t: number; text: string; enlace: string }) => ({ id: o.id, by: 'ministerio', text: o.text, t: o.t, ago: agoText(o.t), media: [], likes: [], comments: [], oficial: o.enlace }));
  return { vence: j.vence || 0, posts: [...(j.posts as ApiPost[]).map(p => ({ ...p, ago: agoText(p.t) })), ...oficiales] };
}
/** Conserva los links ya cargados (misma imagen) para que el feed no parpadee en cada actualización. */
export function mergeDiary(old: Post[], next: Post[], keepUrls: boolean): Post[] {
  if (!keepUrls) return next;
  const key = (u: string) => u.split('?')[0];
  const known = new Map(old.flatMap(p => p.media.map(m => [key(m.src), m.src] as const)));
  return next.map(p => ({ ...p, media: p.media.map(m => ({ ...m, src: known.get(key(m.src)) || m.src })) }));
}
/**
 * Sube también el archivo original, solo para el álbum de Google Fotos: la web sigue usando la copia liviana.
 * Nunca frena la publicación: si tarda demasiado o falla, al álbum va la copia.
 */
export async function subirOriginal(permiso: { ruta: string; token: string } | null | undefined, original?: Blob) {
  if (!permiso || !original || original.size > 48e6) return;
  const sube = sb!.storage.from('originales').uploadToSignedUrl(permiso.ruta, permiso.token, original, { contentType: original.type || 'image/jpeg' });
  await Promise.race([sube.then(() => { }, () => { }), new Promise<void>(r => setTimeout(r, 45_000))]);
}
export async function publishPost(code: string, text: string, media: Post['media']) {
  const blobs = await Promise.all(media.map(async m => (await fetch(m.src)).blob()));
  // Algunos celulares marcan los videos de la galería con tipos raros (x-m4v, 3gpp) o vacíos: se suben como mp4.
  const okVideo = ['video/mp4', 'video/quicktime', 'video/webm'];
  const archivos = blobs.map((b, i) => ({ contentType: media[i].type === 'video' ? (okVideo.includes(b.type) ? b.type : 'video/mp4') : (b.type || 'image/jpeg'), original: !!media[i].original }));
  const prep = archivos.length ? (await api('POST', code, { accion: 'preparar', archivos }, '/api/diario')).subidas as { path: string; token: string; original?: { ruta: string; token: string } | null }[] : [];
  const originales = Promise.all(prep.map((p, i) => subirOriginal(p.original, media[i].original)));
  for (let i = 0; i < prep.length; i++) {
    const { error } = await sb!.storage.from('diario').uploadToSignedUrl(prep[i].path, prep[i].token, blobs[i], { contentType: archivos[i].contentType });
    if (error) throw new RemoteError(/size|large|exceed/i.test(error.message) ? (media[i].type === 'video' ? 'video_grande' : 'imagen_grande') : error);
  }
  await originales;
  return api('POST', code, { accion: 'publicar', texto: text, media: prep.map((p, i) => ({ type: media[i].type, path: p.path, mime: archivos[i].contentType })) }, '/api/diario');
}
export const likePost = (code: string, id: string) => api('POST', code, { accion: 'like', id }, '/api/diario');
export const commentPost = (code: string, id: string, texto: string, responde_a?: string) => api('POST', code, { accion: 'comentar', id, texto, ...(responde_a ? { responde_a } : {}) }, '/api/diario');
export const deletePost = (id: string, code?: string) => api('POST', code, { accion: 'borrar', id }, '/api/diario');

/* ── Google Fotos (solo admin) ── */
export interface ArchivoGoogle { id: string; tipo: 'image' | 'video'; origen: 'diario' | 'mision' | 'secreta'; prof: string; titulo: string; t: number; original: boolean; error: string | null; src: string | null; estado: 'pendiente' | 'subida' | 'fuera' | 'error' | 'excluida' }
export interface EstadoGoogle { configurado: boolean; conectado: boolean; album: string; redirect: string; lee: boolean; problema: string | null; falta_sql?: boolean; enEspera: number; revisadoEn: string | null; sincronizadoEn: string | null; archivos: ArchivoGoogle[] }
export const googleCall = (accion: 'estado' | 'url' | 'sincronizar' | 'desconectar' | 'excluir' | 'incluir' | 'reponer' | 'preparar' | 'sumar', extra: Record<string, unknown> = {}) => api('POST', undefined, { accion, ...extra }, '/api/google');
/** Sube una foto o un video desde el panel, directo al álbum: copia liviana para «Recuerdos» y el original para Google. */
export async function subirAlAlbum(blob: Blob, contentType: string, original?: Blob) {
  const p = await googleCall('preparar', { contentType, original: !!original });
  const aparte = subirOriginal(p.original, original);
  const { error } = await sb!.storage.from('diario').uploadToSignedUrl(p.path, p.token, blob, { contentType });
  if (error) throw new RemoteError(/size|large|exceed/i.test(error.message) ? 'video_grande' : error);
  await aparte;
  await googleCall('sumar', { path: p.path, contentType });
}

