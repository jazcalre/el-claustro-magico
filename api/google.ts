// Conexión con Google Fotos (solo la administradora).
//  POST { accion: 'estado' }       → si está configurado/conectado y qué dirección registrar en Google.
//  POST { accion: 'url' }          → link para autorizar en Google.
//  GET  ?code=…&state=…            → vuelta de Google: guarda el permiso y crea el álbum.
//  POST { accion: 'sincronizar' }  → suma al álbum las fotos del Diario que falten.
//  POST { accion: 'desconectar' }  → olvida el permiso guardado.
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import { ALBUM_TITLE, authUrl, checkState, createAlbum, exchangeCode, googleConfigured, redirectUri } from './_google.js';
import { pushToGoogle } from './diario.js';

export async function handlePost(sb: SupabaseClient, headers: Record<string, any>, body: any) {
  const who = await whoIs(sb, headers);
  if (!who.admin) return { status: 403, json: { error: 'sin_permiso' } };
  const accion = body?.accion;
  if (accion === 'estado') {
    const { data } = await sb.from('google_conexion').select('album_id,conectado_at').eq('id', 1).maybeSingle();
    return { status: 200, json: { configurado: googleConfigured(), conectado: !!data, conectadoEn: data?.conectado_at, album: ALBUM_TITLE, redirect: redirectUri(headers) } };
  }
  if (!googleConfigured()) return { status: 400, json: { error: 'google_sin_configurar' } };
  if (accion === 'url') return { status: 200, json: { url: authUrl(headers) } };
  if (accion === 'desconectar') { await sb.from('google_conexion').delete().eq('id', 1); return { status: 200, json: { ok: true } }; }
  if (accion === 'sincronizar') {
    const { data: posts, error } = await sb.from('publicaciones').select('id,autor,texto,media').order('created_at');
    if (error) throw error;
    let n = 0;
    for (const p of posts || []) n += await pushToGoogle(sb, p as any);
    return { status: 200, json: { ok: true, subidas: n } };
  }
  return { status: 400, json: { error: 'accion' } };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const sb = makeClient();
    if (req.method === 'GET') {
      const q = req.query || Object.fromEntries(new URL(req.url, 'https://x').searchParams);
      const back = (r: string) => { res.statusCode = 302; res.setHeader('Location', `/#admin-google-${r}`); res.end(); };
      if (q.error || !q.code) return back('cancelado');
      if (!checkState(String(q.state))) return back('vencido');
      const t = await exchangeCode(String(q.code), req.headers || {});
      if (!t.refresh_token) return back('sin-permiso');
      const album = await createAlbum(t.access_token);
      const { error } = await sb.from('google_conexion').upsert({ id: 1, refresh_token: t.refresh_token, album_id: album, conectado_at: new Date().toISOString() });
      if (error) throw error;
      return back('ok');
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
