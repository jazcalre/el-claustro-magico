// Cliente de la Llegada del Búho Ministerial: todo pasa por /api/buho (el servidor decide el estado).
import { sb } from '../remote';
import type { HouseId } from '../data';

export type Fase = 'programada' | 'activa' | 'completada' | 'cerrada';
export interface Ganador { id: string; name: string; label: string; house: HouseId; puntos: number }
export interface Vista {
  server_now: number; activa_at: number; fase: Fase; ronda: number;
  total?: number; reclamados?: number; reclamaron?: string[]; participantes?: string[];
  yo?: { id: string; incluido: boolean; reclamado: boolean; visto: boolean } | null;
  ganador?: Ganador | null;
}
export interface AdminProf {
  id: string; name: string; label: string; house: HouseId | null; honorario: boolean; invitacion: string;
  excluido: boolean; reclamo_at: string | null; estado: 'pendiente' | 'reclamado' | 'excluido'; visto: boolean;
}
export interface AdminV {
  server_now: number; fase: Fase; total: number; reclamados: number;
  config: { activa_at: string; bono: number; cerrada: boolean; ronda: number; completada_at: string | null };
  primero: { id: string; name: string; house: HouseId | null; at: string } | null;
  acreditado: boolean; profesores: AdminProf[];
}

const MSG: Record<string, string> = {
  credencial: 'Abrí la web con tu enlace personal.',
  buho_sin_configurar: 'La lechuza todavía no está preparada (falta correr 08-buho.sql).',
  sin_permiso: 'Solo la Dirección puede hacer esto.',
  todavia_no: 'La lechuza todavía no llegó.',
  cerrada: 'La Dirección cerró la llegada del búho.',
  excluido: 'Esta vez no participás de la llegada del búho.',
  fuera_de_tiempo: 'Ese paso no corresponde todavía.',
  puntos_invalidos: 'La bonificación tiene que estar entre 0 y 1000 puntos.',
  bono_acreditado: 'La bonificación ya se acreditó: no se puede cambiar.',
  fecha_invalida: 'Fecha inválida.',
  confirmar_reclamado: 'Ese profesor ya reclamó: confirmá la exclusión.',
  elegir_puntos: 'Elegí qué hacer con la bonificación ya acreditada.',
  falta_confirmar: 'Escribí REINICIAR para confirmar.',
  sin_conexion: 'Sin conexión con el Ministerio. Revisá internet y volvé a tocar la lechuza.',
  falta_permiso_base: 'El servidor no tiene permiso sobre las tablas del búho (revisá los grants de 08-buho.sql).',
};
export class BuhoError extends Error { code: string; constructor(code: string) { super(MSG[code] || 'Algo falló. Probá de nuevo en un momento.'); this.code = code; } }

async function headers(code?: string) {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sb) { try { const { data } = await sb.auth.getSession(); if (data.session) h.Authorization = `Bearer ${data.session.access_token}`; } catch { /* sin sesión */ } }
  if (code) h['X-Claustro-Codigo'] = code;
  return h;
}
async function call(method: 'GET' | 'POST', code?: string, body?: unknown, query = '', ms = 12000) {
  let res: Response;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { res = await fetch('/api/buho' + query, { method, headers: await headers(code), body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: 'no-store' }); }
  catch { throw new BuhoError('sin_conexion'); }
  finally { clearTimeout(t); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new BuhoError(j.error || String(res.status));
  return j;
}
export const buhoGet = (code: string) => call('GET', code) as Promise<Vista>;
export const buhoPost = (code: string, accion: 'reclamar' | 'visto') => call('POST', code, { accion }) as Promise<Vista>;
export const buhoAdmin = () => call('GET', undefined, undefined, '?admin=1') as Promise<AdminV>;
export const buhoAdminPost = (body: any) => call('POST', undefined, body) as Promise<AdminV>;

/** Aviso en tiempo real (Supabase Broadcast). Si el canal no conecta, el sondeo sigue funcionando. */
export function escucharCambios(cb: () => void): () => void {
  if (!sb) return () => { };
  try {
    const ch = sb.channel('claustro-buho').on('broadcast', { event: 'cambio' }, () => cb()).subscribe();
    return () => { try { sb!.removeChannel(ch); } catch { } };
  } catch { return () => { }; }
}
