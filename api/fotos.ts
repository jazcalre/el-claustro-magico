// Función de servidor (Vercel): única puerta a las fotos privadas.
// Usa la llave SECRETA de Supabase, que vive solo en Vercel (SUPABASE_SECRET_KEY) y nunca llega al navegador.
//
//  GET    → links temporales (1 h). Admin: todo. Invitado con código: sus dos imágenes + el avatar de los demás.
//  POST   → sube una imagen { tipo: 'selfie' | 'cromo', profId, imagen: dataURL }. Selfie: su dueño o la admin. Cromo: solo la admin.
//  DELETE → borra { tipo, profId }. Solo la admin.
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const BUCKET = 'retratos';
const MAX_BYTES = 4 * 1024 * 1024;
const TTL = 60 * 60;
const clean = (v?: string) => (v || '').replace(/[^\x21-\x7E]/g, '');

type Who = { admin?: boolean; profId?: string };
type Row = { id: string; selfie_path: string | null; cromo_path: string | null; avatar: string };

export function makeClient(): SupabaseClient {
  const url = clean(process.env.SUPABASE_URL) || clean(process.env.VITE_SUPABASE_URL);
  const key = clean(process.env.SUPABASE_SECRET_KEY);
  if (!url || !key) throw new Error('config');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function whoIs(sb: SupabaseClient, headers: Record<string, any>): Promise<Who> {
  const auth = String(headers.authorization || '');
  if (auth.startsWith('Bearer ')) {
    const { data } = await sb.auth.getUser(auth.slice(7));
    if (data?.user) {
      const { data: a, error } = await sb.from('admins').select('user_id').eq('user_id', data.user.id).maybeSingle();
      if (error) throw error;
      if (a) return { admin: true };
    }
  }
  const code = clean(String(headers['x-claustro-codigo'] || ''));
  if (code) {
    const { data, error } = await sb.from('profesores').select('id').eq('codigo', code).maybeSingle();
    if (error) throw error;
    if (data) return { profId: data.id };
  }
  return {};
}

const avatarPath = (r: Row) => (r.avatar === 'cromo' && r.cromo_path ? r.cromo_path : r.selfie_path);

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any): Promise<{ status: number; json: any }> {
  const who = await whoIs(sb, headers);

  if (method === 'GET') {
    if (!who.admin && !who.profId) return { status: 200, json: { fotos: {} } };
    const { data, error } = await sb.from('profesores').select('id,selfie_path,cromo_path,avatar');
    if (error) throw error;
    const want: { id: string; kind: 'selfie' | 'cromo'; path: string }[] = [];
    for (const r of data as Row[]) {
      const full = who.admin || r.id === who.profId;
      if (full) {
        if (r.selfie_path) want.push({ id: r.id, kind: 'selfie', path: r.selfie_path });
        if (r.cromo_path) want.push({ id: r.id, kind: 'cromo', path: r.cromo_path });
      } else {
        const p = avatarPath(r);
        if (p) want.push({ id: r.id, kind: p === r.cromo_path ? 'cromo' : 'selfie', path: p });
      }
    }
    const fotos: Record<string, { selfie?: string; cromo?: string }> = {};
    if (want.length) {
      const { data: signed, error: e2 } = await sb.storage.from(BUCKET).createSignedUrls(want.map(w => w.path), TTL);
      if (e2) throw e2;
      signed!.forEach((s, i) => { if (s.signedUrl) (fotos[want[i].id] ||= {})[want[i].kind] = s.signedUrl; });
    }
    return { status: 200, json: { fotos, vence: Date.now() + TTL * 1000 } };
  }

  const tipo = body?.tipo, profId = String(body?.profId || '');
  if (tipo !== 'selfie' && tipo !== 'cromo') return { status: 400, json: { error: 'tipo_invalido' } };
  if (!/^p\d{1,2}$/.test(profId)) return { status: 400, json: { error: 'perfil_invalido' } };
  const allowed = who.admin || (tipo === 'selfie' && who.profId === profId);
  if (!allowed) return { status: 403, json: { error: 'sin_permiso' } };

  const { data: row, error: e0 } = await sb.from('profesores').select('id,selfie_path,cromo_path,avatar').eq('id', profId).maybeSingle();
  if (e0) throw e0;
  if (!row) return { status: 404, json: { error: 'perfil_inexistente' } };
  const old = (row as Row)[`${tipo}_path` as 'selfie_path'];

  if (method === 'POST') {
    const m = /^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body?.imagen || ''));
    if (!m) return { status: 400, json: { error: 'imagen_invalida' } };
    const buf = Buffer.from(m[3], 'base64');
    if (!buf.length || buf.length > MAX_BYTES) return { status: 413, json: { error: 'imagen_grande' } };
    const path = `${profId}/${tipo}-${Date.now()}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`;
    const { error: e1 } = await sb.storage.from(BUCKET).upload(path, buf, { contentType: m[1], upsert: false });
    if (e1) throw e1;
    const { error: e2 } = await sb.from('profesores').update({ [`${tipo}_path`]: path }).eq('id', profId);
    if (e2) throw e2;
    if (old) await sb.storage.from(BUCKET).remove([old]);
    return { status: 200, json: { ok: true } };
  }

  if (method === 'DELETE') {
    if (!who.admin) return { status: 403, json: { error: 'sin_permiso' } };
    const upd: Record<string, unknown> = { [`${tipo}_path`]: null };
    if (tipo === 'cromo' && (row as Row).avatar === 'cromo') upd.avatar = 'selfie';
    const { error } = await sb.from('profesores').update(upd).eq('id', profId);
    if (error) throw error;
    if (old) await sb.storage.from(BUCKET).remove([old]);
    return { status: 200, json: { ok: true } };
  }

  return { status: 405, json: { error: 'metodo' } };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
    const out = await handle(makeClient(), req.method, req.headers || {}, body);
    res.status(out.status).json(out.json);
  } catch (e: any) {
    console.error('fotos', e?.message || e);
    const m = String(e?.message || '');
    res.status(500).json({ error: m === 'config' ? 'falta_configuracion' : /permission denied/i.test(m) ? 'falta_permiso_base' : 'error_servidor' });
  }
}
