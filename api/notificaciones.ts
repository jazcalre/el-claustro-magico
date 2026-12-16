// Función de servidor de la Correspondencia mágica (notificaciones).
//
//  GET                     → las cartas de quien llama (con su código personal), cuántas faltan leer y la clave pública de Web Push.
//  GET ?tick=<clave>       → el reloj automático de Supabase: reparte los avisos del Ministerio que ya ocurrieron.
//  POST { accion: 'leer', ids } | { accion: 'leer_todas' }
//  POST { accion: 'suscribir', sub, dispositivo } | { accion: 'desuscribir', endpoint }
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import { sincronizar, vapid } from './_correo.js';

const LIMITE = 80;
const UUID = /^[0-9a-f-]{36}$/;

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}, now = Date.now()): Promise<{ status: number; json: any }> {
  if (method === 'GET' && query.tick) {
    const { data: cfg } = await sb.from('notif_config').select('tick_clave').eq('id', 1).maybeSingle();
    if (!cfg || String(query.tick) !== cfg.tick_clave) return { status: 403, json: { error: 'sin_permiso' } };
    return { status: 200, json: { ok: true, repartidas: await sincronizar(sb, now, true) } };
  }

  const who = await whoIs(sb, headers);
  const pub = vapid()?.pub || null;
  // La Dirección sin enlace de profesor no tiene correspondencia propia.
  if (!who.profId) return method === 'GET' ? { status: 200, json: { items: [], noLeidas: 0, vapid: pub } } : { status: 403, json: { error: 'sin_permiso' } };
  const yo = who.profId;

  if (method === 'GET') {
    await sincronizar(sb, now);
    const [{ data, error }, { count, error: e2 }] = await Promise.all([
      sb.from('notificaciones').select('id,de,tipo,texto,extracto,destino,created_at,leida_at').eq('para', yo).order('created_at', { ascending: false }).limit(LIMITE),
      sb.from('notificaciones').select('id', { count: 'exact', head: true }).eq('para', yo).is('leida_at', null),
    ]);
    if (error || e2) {
      // Todavía no se corrió el SQL 07: la campana queda vacía, sin romper nada.
      if (/notificaciones|relation|does not exist|schema cache/i.test(String((error || e2)?.message))) return { status: 200, json: { items: [], noLeidas: 0, vapid: pub, sinInstalar: true } };
      throw error || e2;
    }
    return {
      status: 200, json: {
        noLeidas: count || 0, vapid: pub,
        items: (data || []).map((n: any) => ({ id: n.id, de: n.de, tipo: n.tipo, texto: n.texto, extracto: n.extracto, destino: n.destino, t: Date.parse(n.created_at), leida: !!n.leida_at })),
      },
    };
  }
  if (method !== 'POST') return { status: 405, json: { error: 'metodo' } };
  const accion = String(body?.accion || '');
  const at = new Date(now).toISOString();

  if (accion === 'leer') {
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((x: string) => UUID.test(x)).slice(0, 100);
    if (ids.length) { const { error } = await sb.from('notificaciones').update({ leida_at: at }).eq('para', yo).in('id', ids).is('leida_at', null); if (error) throw error; }
    return { status: 200, json: { ok: true } };
  }
  if (accion === 'leer_todas') {
    const { error } = await sb.from('notificaciones').update({ leida_at: at }).eq('para', yo).is('leida_at', null);
    if (error) throw error;
    return { status: 200, json: { ok: true } };
  }
  if (accion === 'suscribir') {
    const s = body.sub || {};
    const endpoint = String(s.endpoint || ''), p256dh = String(s.keys?.p256dh || ''), auth = String(s.keys?.auth || '');
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) return { status: 400, json: { error: 'suscripcion_invalida' } };
    const { error } = await sb.from('notif_suscripciones').upsert({ endpoint, prof: yo, p256dh, auth, dispositivo: String(body.dispositivo || '').slice(0, 120) || null }, { onConflict: 'endpoint' });
    if (error) throw error;
    return { status: 200, json: { ok: true } };
  }
  if (accion === 'desuscribir') {
    const endpoint = String(body.endpoint || '');
    if (endpoint) await sb.from('notif_suscripciones').delete().eq('endpoint', endpoint).eq('prof', yo);
    return { status: 200, json: { ok: true } };
  }
  return { status: 400, json: { error: 'accion' } };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const out = await handle(makeClient(), req.method, req.headers || {}, parseBody(req), req.query || {});
    res.status(out.status).json(out.json);
  } catch (e: any) {
    console.error('notificaciones', e?.message || e);
    res.status(500).json({ error: errorCode(e) });
  }
}
