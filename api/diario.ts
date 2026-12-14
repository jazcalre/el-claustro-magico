// Función de servidor del Diario. Los archivos viven en el depósito privado "diario";
// el navegador solo recibe links que vencen en 1 hora.
//
//  GET                          → publicaciones con me gusta, comentarios y links temporales.
//  POST { accion: 'preparar' }  → permisos de subida directa (uno por archivo) para el autor.
//  POST { accion: 'publicar' }  → crea la publicación y, si Google Fotos está conectado, la suma al álbum.
//  POST { accion: 'like' | 'comentar' | 'borrar' }
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import { addToAlbum, connection, removeFromAlbum } from './_google.js';
import { cargar, comunicados } from './_copa.js';

const BUCKET = 'diario';
const TTL = 60 * 60;
const TYPES: Record<string, { kind: 'image' | 'video'; ext: string }> = {
  'image/jpeg': { kind: 'image', ext: 'jpg' }, 'image/png': { kind: 'image', ext: 'png' }, 'image/webp': { kind: 'image', ext: 'webp' }, 'image/gif': { kind: 'image', ext: 'gif' },
  'video/mp4': { kind: 'video', ext: 'mp4' }, 'video/quicktime': { kind: 'video', ext: 'mov' }, 'video/webm': { kind: 'video', ext: 'webm' },
};
type Media = { type: 'image' | 'video'; path: string; mime?: string; google_id?: string };

/** Suma al álbum los archivos de una publicación que todavía no están. No hace fallar la publicación. */
export async function pushToGoogle(sb: SupabaseClient, post: { id: string; autor: string; texto: string; media: Media[] }) {
  const pending = post.media.filter(m => !m.google_id);
  if (!pending.length) return 0;
  const c = await connection(sb);
  if (!c) return 0;
  const { data: prof } = await sb.from('profesores').select('name,label').eq('id', post.autor).maybeSingle();
  const desc = `${prof?.name || ''} · ${prof?.label || ''}${post.texto ? ' — ' + post.texto : ''}`;
  let n = 0;
  for (const m of pending) {
    const { data: file, error } = await sb.storage.from(BUCKET).download(m.path);
    if (error || !file) continue;
    m.google_id = await addToAlbum(c, await file.arrayBuffer(), m.mime || file.type || (m.type === 'video' ? 'video/mp4' : 'image/jpeg'), m.path.split('/').pop()!, desc);
    n++;
  }
  await sb.from('publicaciones').update({ media: post.media }).eq('id', post.id);
  return n;
}

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any): Promise<{ status: number; json: any }> {
  const who = await whoIs(sb, headers);
  if (!who.admin && !who.profId) return method === 'GET' ? { status: 200, json: { posts: [] } } : { status: 403, json: { error: 'sin_permiso' } };

  if (method === 'GET') {
    const [{ data: posts, error: e1 }, { data: likes, error: e2 }, { data: cmts, error: e3 }] = await Promise.all([
      sb.from('publicaciones').select('id,autor,texto,media,created_at').order('created_at', { ascending: false }).limit(300),
      sb.from('me_gusta').select('publicacion,prof'),
      sb.from('comentarios').select('publicacion,autor,texto,created_at').order('created_at'),
    ]);
    if (e1 || e2 || e3) throw e1 || e2 || e3;
    const paths = (posts || []).flatMap((p: any) => (p.media as Media[]).map(m => m.path));
    const urls = new Map<string, string>();
    if (paths.length) {
      const { data: signed, error } = await sb.storage.from(BUCKET).createSignedUrls(paths, TTL);
      if (error) throw error;
      signed!.forEach(s => { if (s.signedUrl && s.path) urls.set(s.path, s.signedUrl); });
    }
    // Comunicados oficiales del Ministerio (Copa de las Casas): salen de las fechas, no se guardan como publicaciones.
    let oficiales: ReturnType<typeof comunicados> = [];
    try { oficiales = comunicados(await cargar(sb), Date.now()); } catch { /* la Copa todavía no está instalada */ }
    return {
      status: 200, json: {
        vence: Date.now() + TTL * 1000, oficiales,
        posts: (posts || []).map((p: any) => ({
          id: p.id, by: p.autor, text: p.texto, t: Date.parse(p.created_at),
          media: (p.media as Media[]).filter(m => urls.has(m.path)).map(m => ({ type: m.type, src: urls.get(m.path)!, google: !!m.google_id })),
          likes: (likes || []).filter((l: any) => l.publicacion === p.id).map((l: any) => l.prof),
          comments: (cmts || []).filter((c: any) => c.publicacion === p.id).map((c: any) => ({ by: c.autor, text: c.texto })),
        })),
      },
    };
  }

  if (method !== 'POST') return { status: 405, json: { error: 'metodo' } };
  const accion = body?.accion;

  if (accion === 'preparar') {
    if (!who.profId) return { status: 403, json: { error: 'sin_permiso' } };
    const archivos = Array.isArray(body.archivos) ? body.archivos.slice(0, 10) : [];
    const out = [];
    for (const a of archivos) {
      const t = TYPES[String(a?.contentType)];
      if (!t) return { status: 400, json: { error: 'tipo_archivo' } };
      const path = `${who.profId}/${randomUUID()}.${t.ext}`;
      const { data, error } = await sb.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error) throw error;
      out.push({ path, token: data.token });
    }
    return { status: 200, json: { subidas: out } };
  }

  if (accion === 'publicar') {
    if (!who.profId) return { status: 403, json: { error: 'sin_permiso' } };
    const texto = String(body.texto || '').trim().slice(0, 2000);
    const media: Media[] = (Array.isArray(body.media) ? body.media : []).slice(0, 10).map((m: any) => ({ type: m?.type === 'video' ? 'video' : 'image', path: String(m?.path || ''), mime: TYPES[String(m?.mime)] ? String(m.mime) : undefined }));
    if (media.some(m => !m.path.startsWith(`${who.profId}/`) || m.path.includes('..'))) return { status: 400, json: { error: 'archivo_ajeno' } };
    if (!texto && !media.length) return { status: 400, json: { error: 'vacio' } };
    const { data: post, error } = await sb.from('publicaciones').insert({ autor: who.profId, texto, media }).select('id').single();
    if (error) throw error;
    let google = 0, googleError = false;
    try { google = await pushToGoogle(sb, { id: post.id, autor: who.profId, texto, media }); }
    catch (e: any) { googleError = true; console.error('google', e?.message || e); }
    return { status: 200, json: { ok: true, id: post.id, google, googleError } };
  }

  const id = String(body?.id || '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return { status: 400, json: { error: 'publicacion_invalida' } };

  if (accion === 'like') {
    if (!who.profId) return { status: 403, json: { error: 'sin_permiso' } };
    const { data: ya } = await sb.from('me_gusta').select('prof').eq('publicacion', id).eq('prof', who.profId).maybeSingle();
    const { error } = ya
      ? await sb.from('me_gusta').delete().eq('publicacion', id).eq('prof', who.profId)
      : await sb.from('me_gusta').insert({ publicacion: id, prof: who.profId });
    if (error) throw error;
    return { status: 200, json: { ok: true, liked: !ya } };
  }

  if (accion === 'comentar') {
    if (!who.profId) return { status: 403, json: { error: 'sin_permiso' } };
    const texto = String(body.texto || '').trim().slice(0, 500);
    if (!texto) return { status: 400, json: { error: 'vacio' } };
    const { error } = await sb.from('comentarios').insert({ publicacion: id, autor: who.profId, texto });
    if (error) throw error;
    return { status: 200, json: { ok: true } };
  }

  if (accion === 'borrar') {
    const { data: post, error } = await sb.from('publicaciones').select('id,autor,media').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!post) return { status: 404, json: { error: 'no_existe' } };
    if (!who.admin && post.autor !== who.profId) return { status: 403, json: { error: 'sin_permiso' } };
    const media = post.media as Media[];
    const gids = media.map(m => m.google_id).filter(Boolean) as string[];
    if (gids.length) { try { const c = await connection(sb); if (c) await removeFromAlbum(c, gids); } catch (e: any) { console.error('google', e?.message || e); } }
    const { error: e2 } = await sb.from('publicaciones').delete().eq('id', id);
    if (e2) throw e2;
    if (media.length) await sb.storage.from(BUCKET).remove(media.map(m => m.path));
    return { status: 200, json: { ok: true } };
  }

  return { status: 400, json: { error: 'accion' } };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const out = await handle(makeClient(), req.method, req.headers || {}, parseBody(req));
    res.status(out.status).json(out.json);
  } catch (e: any) {
    console.error('diario', e?.message || e);
    res.status(500).json({ error: errorCode(e) });
  }
}

