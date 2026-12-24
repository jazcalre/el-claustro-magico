// El álbum «El Claustro Mágico»: qué archivos van, cuáles ya están y cuáles faltan.
// Van las fotos y videos del Diario y de las misiones. No van cromos, avatares, imágenes de los juegos, entregas anuladas
// ni archivos que no pertenezcan a una publicación o una entrega.
// La tabla google_fotos (16-google-fotos.sql) lleva una fila por archivo; publicaciones, entregas y votos solo se leen.
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { waitUntil } from '@vercel/functions';
import { addToAlbum, Conexion, connection, GoogleError, idsEnAlbum, putInAlbum, removeFromAlbum } from './_google.js';

type Estado = 'pendiente' | 'subiendo' | 'subida' | 'error' | 'reservada' | 'excluida' | 'quitar';
export interface Archivo {
  id: string; ruta: string; origen: 'diario' | 'mision' | 'secreta'; tipo: 'image' | 'video'; mime: string | null; prof: string | null; titulo: string; creada_at: string;
  estado: Estado; google_id: string | null; en_album: boolean | null; original: boolean; error: string | null; intentos: number; tomada_at: string | null; subida_at: string | null;
}
const MAX_INTENTOS = 4;
const COLGADA_MS = 3 * 60e3;          // una subida que quedó por la mitad se retoma después de este tiempo
const REVISAR_MS = 10 * 60e3;
const ORIGINALES = 'originales';
/** Lo que la Dirección sube desde el panel: va al álbum sin ser una publicación. */
const DIRECTAS = 'diario/album/';
export const sinTabla = (e: any) => /does not exist|schema cache|Could not find/i.test(String(e?.message));
const partes = (ruta: string) => { const i = ruta.indexOf('/'); return { bucket: ruta.slice(0, i), path: ruta.slice(i + 1) }; };
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'image/heif': 'heic', 'image/avif': 'avif' };

export async function leerArchivos(sb: SupabaseClient): Promise<Archivo[]> {
  const out: Archivo[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await sb.from('google_fotos').select('*').order('creada_at').order('id').range(desde, desde + 999);
    if (error) throw error;
    out.push(...((data || []) as Archivo[]));
    if ((data || []).length < 1000) return out;
  }
}
async function guardar(sb: SupabaseClient, id: string, row: Partial<Archivo>) {
  const { error } = await sb.from('google_fotos').update(row).eq('id', id);
  if (error) throw error;
}

/** Registra los archivos que todavía no están en la tabla y olvida los pendientes que ya no pertenecen a nada. Devuelve cuántos esperan a que abra su votación. */
export async function descubrir(sb: SupabaseClient, now = Date.now()): Promise<{ enEspera: number }> {
  const [pu, en, mi, se, pr] = await Promise.all([
    sb.from('publicaciones').select('id,autor,texto,media,created_at'),
    sb.from('entregas').select('id,mision,prof,datos,invalida,created_at'),
    sb.from('misiones').select('id,num,titulo,ejemplo,activa,unlock_at,vote_open_at'),
    sb.from('secretas').select('prof,operacion,datos,enviada_at'),
    sb.from('profesores').select('id,name,honorario'),
  ]);
  for (const r of [pu, en, mi, se, pr]) if (r.error) throw r.error;
  // Registradas cuando las secretas todavía esperaban esa decisión.
  const rs = await sb.from('google_fotos').update({ estado: 'pendiente' }).eq('estado', 'reservada');
  if (rs.error) throw rs.error;
  const ya = await leerArchivos(sb);
  const nombre = new Map(((pr.data || []) as any[]).map(p => [p.id, p.name as string]));
  const anfitriona = ((pr.data || []) as any[]).find(p => p.honorario)?.id || null;
  type Nuevo = Pick<Archivo, 'ruta' | 'origen' | 'tipo' | 'prof' | 'titulo' | 'creada_at' | 'estado'> & { mime: string | null; google_id: string | null };
  const van = new Map<string, Nuevo>();
  const sumar = (bucket: string, m: any, x: Omit<Nuevo, 'ruta' | 'tipo' | 'mime' | 'google_id'>) => {
    if (!m || typeof m !== 'object' || typeof m.path !== 'string') return 0;
    van.set(`${bucket}/${m.path}`, { ...x, ruta: `${bucket}/${m.path}`, tipo: m.type === 'video' ? 'video' : 'image', mime: m.mime || null, google_id: m.google_id || null, estado: m.google_id ? 'subida' : x.estado });
    return 1;
  };
  for (const p of (pu.data || []) as any[]) for (const m of p.media || []) sumar('diario', m, { origen: 'diario', prof: p.autor, titulo: `${nombre.get(p.autor) || ''} · Diario Encantado${p.texto ? ` — ${p.texto}` : ''}`, creada_at: p.created_at, estado: 'pendiente' });
  let enEspera = 0;
  const anuladas = new Set<string>();
  const misiones = new Map(((mi.data || []) as any[]).map(m => [m.id, m]));
  for (const e of (en.data || []) as any[]) {
    const m = misiones.get(e.mision); if (!m) continue;
    for (const f of Object.values(e.datos || {}) as any[]) {
      if (typeof f?.path !== 'string') continue;
      if (e.invalida || !m.activa) { anuladas.add(`copa/${f.path}`); continue; }
      // Hasta que abre la votación las entregas son secretas para el resto: recién ahí pasan al álbum.
      if (now < Date.parse(m.vote_open_at)) { enEspera++; continue; }
      sumar('copa', f, { origen: 'mision', prof: e.prof, titulo: `${nombre.get(e.prof) || ''} · Misión ${m.num}: ${m.titulo}`, creada_at: e.created_at, estado: 'pendiente' });
    }
  }
  for (const m of misiones.values()) if (m.activa && now >= Date.parse(m.vote_open_at)) for (const f of Object.values(m.ejemplo || {})) sumar('copa', f, { origen: 'mision', prof: anfitriona, titulo: `La Dirección · Misión ${m.num}: ${m.titulo}`, creada_at: m.unlock_at, estado: 'pendiente' });
  // Las misiones secretas también van, por decisión de la Dirección.
  for (const s of (se.data || []) as any[]) for (const f of Object.values(s.datos || {})) sumar('copa', f, { origen: 'secreta', prof: s.prof, titulo: `${nombre.get(s.prof) || ''} · Misión secreta: ${s.operacion}`, creada_at: s.enviada_at || new Date(now).toISOString(), estado: 'pendiente' });

  const conocidas = new Set(ya.map(a => a.ruta)), nuevas = [...van.values()].filter(v => !conocidas.has(v.ruta));
  if (nuevas.length) { const { error } = await sb.from('google_fotos').upsert(nuevas, { onConflict: 'ruta', ignoreDuplicates: true }); if (error) throw error; }
  // Nunca se toca lo que ya subió: sacar algo del álbum es siempre una acción explícita.
  const huerfanas = ya.filter(a => !a.google_id && !a.ruta.startsWith(DIRECTAS) && ['pendiente', 'error'].includes(a.estado) && (!van.has(a.ruta) || anuladas.has(a.ruta)));
  for (const h of huerfanas) { const { error } = await sb.from('google_fotos').delete().eq('id', h.id).eq('estado', h.estado); if (error) throw error; }
  return { enEspera };
}

/* ── Una sola sincronización por vez: Google pide no superponer escrituras de una misma cuenta ── */
async function tomarTurno(sb: SupabaseClient, now: number, ms: number): Promise<string | null> {
  const { data, error } = await sb.from('google_conexion').select('sync_hasta').eq('id', 1).maybeSingle();
  if (error) throw error;
  const antes = (data as any)?.sync_hasta as string | null | undefined;
  if (!data || (antes && Date.parse(antes) > now)) return null;
  const hasta = new Date(now + ms).toISOString();
  const q = sb.from('google_conexion').update({ sync_hasta: hasta }).eq('id', 1);
  const r = await (antes ? q.eq('sync_hasta', antes) : q.is('sync_hasta', null)).select('id');
  if (r.error) throw r.error;
  return r.data?.length ? hasta : null;
}

async function subirUno(sb: SupabaseClient, c: Conexion, a: Archivo): Promise<'subida' | 'falla'> {
  const n = a.intentos + 1;
  const { data: mia, error } = await sb.from('google_fotos').update({ estado: 'subiendo', intentos: n, tomada_at: new Date().toISOString() }).eq('id', a.id).eq('estado', a.estado).eq('intentos', a.intentos).select('id');
  if (error) throw error;
  if (!mia?.length) return 'falla';
  const { bucket, path } = partes(a.ruta);
  try {
    // El original, si el navegador lo mandó; si no, la versión que se ve en la web.
    const o = await sb.storage.from(ORIGINALES).download(a.ruta);
    const original = !o.error && !!o.data?.size;
    const f = original ? o : await sb.storage.from(bucket).download(path);
    if (f.error || !f.data) throw new GoogleError('archivo_no_encontrado', true);
    const mime = (original ? f.data.type : a.mime || f.data.type) || (a.tipo === 'video' ? 'video/mp4' : 'image/jpeg');
    const base = path.split('/').pop()!, nombre = original && EXT[mime] ? base.replace(/\.\w+$/, '.' + EXT[mime]) : base;
    const google_id = await addToAlbum(c, await f.data.arrayBuffer(), mime, nombre, a.titulo);
    const g = await sb.from('google_fotos').update({ estado: 'subida', google_id, en_album: true, original, error: null, subida_at: new Date().toISOString() }).eq('id', a.id).eq('estado', 'subiendo').select('id');
    if (g.error) throw g.error;
    // La borraron o la excluyeron mientras subía: no tiene que quedar en el álbum.
    if (!g.data?.length) { await removeFromAlbum(c, [google_id]); await sb.from('google_fotos').update({ google_id, en_album: false }).eq('id', a.id); }
    if (original) await sb.storage.from(ORIGINALES).remove([a.ruta]);
    return 'subida';
  } catch (e: any) {
    const g = e instanceof GoogleError ? e : null, corta = !!g?.corta;
    // Un problema de la conexión o del cupo no es culpa del archivo: no le gasta intentos.
    await sb.from('google_fotos').update({ estado: g?.definitivo || (!corta && n >= MAX_INTENTOS) ? 'error' : 'pendiente', intentos: corta ? a.intentos : n, error: String(g?.codigo || 'error_servidor').slice(0, 200) }).eq('id', a.id).eq('estado', 'subiendo');
    console.error('google subir', e?.message || e);
    if (corta) throw e;
    return 'falla';
  }
}

export interface Resultado { conectado: boolean; ocupado?: boolean; subidas: number; fallas: number; faltan: number; error?: string }
/** Sube lo que falte, de a uno y en orden, hasta terminar o hasta agotar el tiempo de la función. */
export async function sincronizar(sb: SupabaseClient, o: { ms?: number; revisar?: boolean } = {}): Promise<Resultado> {
  const t0 = Date.now(), ms = o.ms ?? 35_000, r: Resultado = { conectado: true, subidas: 0, fallas: 0, faltan: 0 };
  await descubrir(sb);
  const turno = await tomarTurno(sb, t0, 75_000);
  if (!turno) {
    const { data } = await sb.from('google_conexion').select('id').eq('id', 1).maybeSingle();
    return { ...r, conectado: !!data, ocupado: !!data };
  }
  try {
    const c = await connection(sb);
    if (!c) return { ...r, conectado: false };
    const vistos = new Set<string>();
    const cola = async () => {
      const l = await leerArchivos(sb), now = Date.now();
      const colgada = (a: Archivo) => a.estado === 'subiendo' && now - Date.parse(a.tomada_at || '') > COLGADA_MS;
      return { quitar: l.filter(a => a.estado === 'quitar'), subir: l.filter(a => !vistos.has(a.id) && (a.estado === 'pendiente' || colgada(a))) };
    };
    let q = await cola();
    if (q.quitar.length) await sacar(sb, c, q.quitar);
    while (q.subir.length && Date.now() - t0 < ms) {
      const a = q.subir[0]; vistos.add(a.id);
      if (await subirUno(sb, c, a) === 'subida') r.subidas++; else r.fallas++;
      // Al terminar la tanda vuelve a mirar: puede haber llegado una publicación nueva mientras tanto.
      q = q.subir.length > 1 ? { ...q, subir: q.subir.slice(1) } : (await descubrir(sb), await cola());
    }
    r.faltan = q.subir.length;
    if (c.lee && Date.now() - t0 < ms) await revisar(sb, c, !!o.revisar);
    await sb.from('google_conexion').update({ sync_at: new Date().toISOString() }).eq('id', 1);
  } catch (e: any) {
    if (!(e instanceof GoogleError)) throw e;
    r.error = e.codigo;
    r.faltan = (await leerArchivos(sb)).filter(a => a.estado === 'pendiente').length;
  } finally {
    await sb.from('google_conexion').update({ sync_hasta: null }).eq('id', 1).eq('sync_hasta', turno);
  }
  return r;
}
/** Sincroniza después de responder: quien publica no espera a Google. Si falla, el archivo queda pendiente y se reintenta solo. */
export function sincronizarLuego(sb: SupabaseClient) {
  waitUntil(sincronizar(sb).then(() => { }, e => { if (!sinTabla(e)) console.error('google', e?.message || e); }));
}

/** Lee el álbum y anota qué sigue estando. Solo con el permiso de lectura de lo que subió la app. */
async function revisar(sb: SupabaseClient, c: Conexion, forzar: boolean) {
  const { data } = await sb.from('google_conexion').select('revisado_at').eq('id', 1).maybeSingle();
  if (!forzar && (data as any)?.revisado_at && Date.now() - Date.parse((data as any).revisado_at) < REVISAR_MS) return;
  const ids = await idsEnAlbum(c);
  // Lo recién subido puede tardar en aparecer en la lectura.
  const l = (await leerArchivos(sb)).filter(a => a.estado === 'subida' && a.google_id);
  for (const esta of [true, false]) {
    const cambian = l.filter(a => ids.has(a.google_id!) === esta && a.en_album !== esta && (esta || !a.subida_at || Date.now() - Date.parse(a.subida_at) > 5 * 60e3)).map(a => a.id);
    for (let i = 0; i < cambian.length; i += 50) { const { error } = await sb.from('google_fotos').update({ en_album: esta }).in('id', cambian.slice(i, i + 50)); if (error) throw error; }
  }
  await sb.from('google_conexion').update({ revisado_at: new Date().toISOString() }).eq('id', 1);
}

/** Saca del álbum y olvida. Si otra publicación usa el mismo archivo de Google, esa lo conserva. */
async function sacar(sb: SupabaseClient, c: Conexion, l: Archivo[]) {
  const usados = new Set((await leerArchivos(sb)).filter(a => a.estado === 'subida').map(a => a.google_id));
  await removeFromAlbum(c, [...new Set(l.map(a => a.google_id).filter((g): g is string => !!g && !usados.has(g)))]);
  for (const a of l) await sb.from('google_fotos').delete().eq('id', a.id);
}
/** Se borró el archivo de la web (publicación eliminada o entrega reemplazada): sale también del álbum. Nunca hace fallar el borrado. */
export async function olvidar(sb: SupabaseClient, bucket: string, paths: string[], gids: string[] = []) {
  if (!paths.length) return;
  try {
    const rutas = paths.map(p => `${bucket}/${p}`), l: Archivo[] = [];
    const { data, error } = await sb.from('google_fotos').update({ estado: 'quitar' }).in('ruta', rutas).select('*');
    if (error && !sinTabla(error)) throw error;
    l.push(...((data || []) as Archivo[]));
    if (!error) await sb.storage.from(ORIGINALES).remove(rutas);
    const sueltos = gids.filter(g => !l.some(a => a.google_id === g));   // subidos antes de que existiera el registro
    if (!l.some(a => a.google_id) && !sueltos.length) { for (const a of l) await sb.from('google_fotos').delete().eq('id', a.id); return; }
    const c = await connection(sb);
    if (!c) return;
    if (l.length) await sacar(sb, c, l);
    if (sueltos.length) await removeFromAlbum(c, sueltos);
  } catch (e: any) { console.error('google quitar', e?.message || e); }   // queda marcado: la próxima sincronización lo saca
}

/* ── Subidas directas de la Dirección ── */
const DIRECTOS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };
export async function prepararDirecta(sb: SupabaseClient, contentType: string, original: boolean) {
  const ext = DIRECTOS[contentType];
  if (!ext) return null;
  const path = `album/${randomUUID()}.${ext}`;
  const { data, error } = await sb.storage.from('diario').createSignedUploadUrl(path);
  if (error) throw error;
  return { path, token: data.token, original: original ? await permisoOriginal(sb, `diario/${path}`) : null };
}
export async function registrarDirecta(sb: SupabaseClient, path: string, contentType: string): Promise<boolean> {
  if (!/^album\/[0-9a-f-]{36}\.(jpg|gif|mp4|mov)$/.test(path) || !DIRECTOS[contentType]) return false;
  const { error } = await sb.from('google_fotos').upsert([{ ruta: `diario/${path}`, origen: 'diario', tipo: contentType.startsWith('video/') ? 'video' : 'image', mime: contentType, titulo: 'La Dirección · El Claustro Mágico', creada_at: new Date().toISOString() }], { onConflict: 'ruta', ignoreDuplicates: true });
  if (error) throw error;
  return true;
}

/* ── Decisiones de la Dirección sobre un archivo ── */
export async function decidir(sb: SupabaseClient, orden: 'excluir' | 'incluir', id: string): Promise<string | null> {
  const l = await leerArchivos(sb), a = l.find(x => x.id === id);
  if (!a) return 'no_existe';
  if (orden === 'excluir') {
    if (a.estado === 'excluida') return null;
    if (a.google_id && a.en_album !== false && !l.some(x => x.id !== id && x.google_id === a.google_id && x.estado === 'subida')) {
      const c = await connection(sb); if (!c) return 'google_desconectado';
      await removeFromAlbum(c, [a.google_id]);
    }
    await guardar(sb, id, { estado: 'excluida', en_album: a.google_id ? false : null, error: null });
    return null;
  }
  if (!a.google_id) { await guardar(sb, id, { estado: 'pendiente', intentos: 0, error: null }); return null; }
  const c = await connection(sb); if (!c) return 'google_desconectado';
  await putInAlbum(c, [a.google_id]);
  await guardar(sb, id, { estado: 'subida', en_album: true, error: null, subida_at: new Date().toISOString() });
  return null;
}
/** Vuelve a intentar los que fallaron. */
export async function reintentar(sb: SupabaseClient) {
  const { error } = await sb.from('google_fotos').update({ estado: 'pendiente', intentos: 0, error: null }).eq('estado', 'error');
  if (error) throw error;
}
/** Vuelve a sumar los que subieron pero ya no están en el álbum. */
export async function reponer(sb: SupabaseClient) {
  const l = (await leerArchivos(sb)).filter(a => a.estado === 'subida' && a.en_album === false && a.google_id);
  if (!l.length) return 0;
  const c = await connection(sb); if (!c) return null;
  await putInAlbum(c, [...new Set(l.map(a => a.google_id!))]);
  for (const a of l) await guardar(sb, a.id, { en_album: true, subida_at: new Date().toISOString() });
  return l.length;
}

/** Permiso para que el navegador suba también el original. Sin el SQL 16 no hay dónde: va solo la copia de la web. */
export async function permisoOriginal(sb: SupabaseClient, ruta: string): Promise<{ ruta: string; token: string } | null> {
  const { data, error } = await sb.storage.from(ORIGINALES).createSignedUploadUrl(ruta);
  return error || !data ? null : { ruta, token: data.token };
}

export async function firmarRutas(sb: SupabaseClient, l: { ruta: string }[], ttl: number): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const b of [...new Set(l.map(a => partes(a.ruta).bucket))]) {
    const { data, error } = await sb.storage.from(b).createSignedUrls(l.filter(a => partes(a.ruta).bucket === b).map(a => partes(a.ruta).path), ttl);
    if (error) throw error;
    for (const s of data || []) if (s.signedUrl && s.path) out.set(`${b}/${s.path}`, s.signedUrl);
  }
  return out;
}

/** Fotografías que están en el álbum, de la más vieja a la más nueva y sin repetir. null: todavía no hay un álbum con qué trabajar. */
export async function fotosDelAlbum(sb: SupabaseClient): Promise<{ fotos: { id: string; src: string }[]; pendientes: number } | null> {
  let l: Archivo[];
  try { l = await leerArchivos(sb); } catch (e) { if (sinTabla(e)) return null; throw e; }
  if (!l.some(a => a.estado === 'subida')) return null;
  const vistos = new Set<string>();
  const f = l.filter(a => a.estado === 'subida' && a.en_album !== false && a.tipo === 'image' && !vistos.has(a.google_id!) && !!vistos.add(a.google_id!));
  const url = await firmarRutas(sb, f, 6 * 3600);
  return {
    fotos: f.filter(a => url.has(a.ruta)).map(a => ({ id: a.id, src: url.get(a.ruta)! })),
    pendientes: l.filter(a => a.tipo === 'image' && ['pendiente', 'subiendo', 'error'].includes(a.estado)).length,
  };
}
