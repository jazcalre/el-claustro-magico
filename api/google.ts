// Google Fotos (solo la administradora). La lógica de la sincronización está en api/_album.ts.
//  POST { accion: 'estado' }       → conexión, resumen y lista de archivos.
//  POST { accion: 'url' }          → link para autorizar en Google.
//  GET  ?code=…&state=…            → vuelta de Google: guarda el permiso, siempre sobre el mismo álbum.
//  POST { accion: 'sincronizar', reintentar? } → sube lo que falte. Trabaja unos 35 s por pedido: el panel repite hasta terminar.
//  POST { accion: 'excluir' | 'incluir', id }  → saca o suma un archivo. { accion: 'reponer' } → los que ya no están en el álbum.
//  POST { accion: 'preparar' | 'sumar' }       → fotos y videos que la Dirección sube desde el panel.
//  POST { accion: 'desconectar' }  → olvida el permiso, pero recuerda cuál es el álbum.
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import { ALBUM_TITLE, authUrl, checkState, connection, elegirAlbum, exchangeCode, GoogleError, googleConfigured, redirectUri } from './_google.js';
import { decidir, descubrir, firmarRutas, leerArchivos, prepararDirecta, registrarDirecta, reintentar, reponer, sincronizar, sinTabla } from './_album.js';

const bad = (error: string) => ({ status: 400, json: { error } });

async function estado(sb: SupabaseClient, headers: Record<string, any>) {
  const { data, error } = await sb.from('google_conexion').select('*').eq('id', 1).maybeSingle();
  if (error) throw error;
  const g = data as any, conectado = !!g?.refresh_token;
  const base = { configurado: googleConfigured(), conectado, conectadoEn: g?.conectado_at, album: ALBUM_TITLE, redirect: redirectUri(headers), revisadoEn: g?.revisado_at || null, sincronizadoEn: g?.sync_at || null };
  let lee = false, problema: string | null = null;
  if (conectado && base.configurado) try { lee = !!(await connection(sb))?.lee; } catch (e) { if (!(e instanceof GoogleError)) throw e; problema = e.codigo; }
  try {
    const { enEspera } = await descubrir(sb);
    const [l, p] = await Promise.all([leerArchivos(sb), sb.from('profesores').select('id,name')]);
    const url = await firmarRutas(sb, l, 3600), nombre = new Map(((p.data || []) as any[]).map(x => [x.id, x.name]));
    return {
      ...base, lee, problema, enEspera,
      archivos: l.filter(a => a.estado !== 'quitar').reverse().map(a => ({
        id: a.id, tipo: a.tipo, origen: a.origen, prof: nombre.get(a.prof) || '', titulo: a.titulo, t: Date.parse(a.creada_at), original: a.original, error: a.error, src: url.get(a.ruta) || null,
        estado: a.estado === 'subida' && a.en_album === false ? 'fuera' : a.estado === 'subiendo' ? 'pendiente' : a.estado,
      })),
    };
  } catch (e) { if (sinTabla(e)) return { ...base, lee, problema, falta_sql: true, enEspera: 0, archivos: [] }; throw e; }
}

export async function handlePost(sb: SupabaseClient, headers: Record<string, any>, body: any): Promise<{ status: number; json: any }> {
  const who = await whoIs(sb, headers);
  if (!who.admin) return { status: 403, json: { error: 'sin_permiso' } };
  const accion = body?.accion;
  if (accion === 'estado') return { status: 200, json: await estado(sb, headers) };
  if (!googleConfigured()) return bad('google_sin_configurar');
  if (accion === 'url') return { status: 200, json: { url: authUrl(headers) } };
  if (accion === 'desconectar') {
    const { error } = await sb.from('google_conexion').update({ refresh_token: '' }).eq('id', 1);
    if (error) throw error;
    return { status: 200, json: { ok: true } };
  }
  try {
    if (accion === 'sincronizar') {
      if (body.reintentar) await reintentar(sb);
      return { status: 200, json: await sincronizar(sb, { revisar: true }) };
    }
    if (accion === 'preparar') { const p = await prepararDirecta(sb, String(body.contentType), !!body.original); return p ? { status: 200, json: p } : bad('tipo_archivo'); }
    if (accion === 'sumar') return await registrarDirecta(sb, String(body.path || ''), String(body.contentType)) ? { status: 200, json: { ok: true } } : bad('tipo_archivo');
    if (accion === 'reponer') { const n = await reponer(sb); return n === null ? bad('google_desconectado') : { status: 200, json: { ok: true, repuestas: n } }; }
    if (accion === 'excluir' || accion === 'incluir') { const err = await decidir(sb, accion, String(body.id || '')); return err ? bad(err) : { status: 200, json: { ok: true } }; }
  } catch (e) {
    if (sinTabla(e)) return bad('falta_sql_16');
    if (e instanceof GoogleError) { console.error('google', e.message); return bad(e.codigo); }
    throw e;
  }
  return bad('accion');
}

/** Vuelta de Google. La conexión anterior queda intacta si algo falla. */
export async function volver(sb: SupabaseClient, headers: Record<string, any>, q: Record<string, any>): Promise<string> {
  if (q.error || !q.code) return 'cancelado';
  if (!checkState(String(q.state))) return 'vencido';
  const t = await exchangeCode(String(q.code), headers);
  if (!t.refresh_token || !String(t.scope || '').includes('photoslibrary.appendonly')) return 'sin-permiso';
  const { data: antes, error: e0 } = await sb.from('google_conexion').select('album_id').eq('id', 1).maybeSingle();
  if (e0) throw e0;
  let album: string;
  try { album = await elegirAlbum(t, (antes as any)?.album_id || null); }
  catch (e) { if (e instanceof GoogleError && e.codigo === 'album_no_encontrado') return 'otro-album'; if (e instanceof GoogleError && e.codigo === 'sin_lectura') return 'sin-permiso'; throw e; }
  const { error } = await sb.from('google_conexion').upsert({ id: 1, refresh_token: t.refresh_token, album_id: album, conectado_at: new Date().toISOString() });
  if (error) throw error;
  return 'ok';
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const sb = makeClient();
    if (req.method === 'GET') {
      const q = req.query || Object.fromEntries(new URL(req.url, 'https://x').searchParams);
      const r = await volver(sb, req.headers || {}, q);
      res.statusCode = 302; res.setHeader('Location', `/#admin-google-${r}`); return res.end();
    }
    const out = await handlePost(sb, req.headers || {}, parseBody(req));
    res.status(out.status).json(out.json);
  } catch (e: any) {
    const m = String(e?.message || e);
    console.error('google', m);
    if (req.method === 'GET') {
      // Motivo concreto (sin datos privados) para que el panel diga qué revisar.
      const why = m.startsWith('google_token') ? 'error-clave'
        : /google_api 403/.test(m) ? 'error-api'
        : m.startsWith('google_api') ? 'error-google'
        : m === 'config' ? 'error-config' : 'error-base';
      res.statusCode = 302; res.setHeader('Location', `/#admin-google-${why}`); return res.end();
    }
    res.status(500).json({ error: errorCode(e) });
  }
}
