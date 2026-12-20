// Llamadas de la directora (con su sesión de Supabase del admin del Claustro).
import { sb } from '../remote';
import { AdminV, call } from './api';

async function adminHeaders() {
  const h: Record<string, string> = {};
  if (sb) { try { const { data } = await sb.auth.getSession(); if (data.session) h.Authorization = `Bearer ${data.session.access_token}`; } catch { /* sin sesión */ } }
  return h;
}
export const adminGet = async (): Promise<AdminV> => call('GET', await adminHeaders(), '?admin=1');
export const adminPost = async (body: Record<string, unknown>): Promise<AdminV> => call('POST', await adminHeaders(), '?admin=1', { ...body, admin: true });

