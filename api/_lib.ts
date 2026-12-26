// Utilidades compartidas por las funciones del servidor (los archivos que empiezan con _ no son rutas).
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const clean = (v?: string) => (v || '').replace(/[^\x21-\x7E]/g, '');
export type Who = { admin?: boolean; profId?: string };

/**
 * Corte para las lecturas de la base: si no responde, se falla rápido en vez de dejar la función colgada 60 s sumando
 * más consultas a una base ya saturada. Las escrituras no se cortan (no se sabría si llegaron a guardarse).
 */
const LECTURA_MS = 8000;
export const conCorte: typeof fetch = (input, init) => {
  const url = String(input instanceof Request ? input.url : input), m = (init?.method || 'GET').toUpperCase();
  if ((m !== 'GET' && m !== 'HEAD') || !url.includes('/rest/v1/')) return fetch(input, init);
  // Con abort() y no AbortSignal.timeout(): supabase-js reintenta 3 veces los TimeoutError, y acá se quiere soltar la base.
  const corte = new AbortController(), t = setTimeout(() => corte.abort(), LECTURA_MS);
  (t as any).unref?.();
  return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, corte.signal]) : corte.signal });
};
/** La base no contestó o está saturada (no es que falte una tabla opcional). */
export const sinRespuesta = (e: any) => !!e && (!e.code || /^(08|53|57|PGRST00)/.test(String(e.code)));

export function makeClient(): SupabaseClient {
  const url = clean(process.env.SUPABASE_URL) || clean(process.env.VITE_SUPABASE_URL);
  const key = clean(process.env.SUPABASE_SECRET_KEY);
  if (!url || !key) throw new Error('config');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: conCorte } });
}

/** Quién llama: la administradora (sesión de Supabase) o un invitado (código personal). */
export async function whoIs(sb: SupabaseClient, headers: Record<string, any>): Promise<Who> {
  // Puede ser las dos cosas a la vez (la admin probando con el enlace de un profe en el mismo navegador).
  const who: Who = {};
  const auth = String(headers.authorization || '');
  if (auth.startsWith('Bearer ')) {
    const { data } = await sb.auth.getUser(auth.slice(7));
    if (data?.user) {
      const { data: a, error } = await sb.from('admins').select('user_id').eq('user_id', data.user.id).maybeSingle();
      if (error) throw error;
      if (a) who.admin = true;
    }
  }
  const code = clean(String(headers['x-claustro-codigo'] || ''));
  if (code) {
    const { data, error } = await sb.from('profesores').select('id').eq('codigo', code).maybeSingle();
    if (error) throw error;
    if (data) who.profId = data.id;
  }
  return who;
}

export function errorCode(e: any): string {
  const m = String(e?.message || '');
  return m === 'config' ? 'falta_configuracion' : /permission denied/i.test(m) ? 'falta_permiso_base' : 'error_servidor';
}

export function parseBody(req: any) {
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  return body || {};
}
