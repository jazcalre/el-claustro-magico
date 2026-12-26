// Cliente del Umbral de Hogwarts: todo pasa por /api/umbral (el servidor decide el estado).
import { sb } from '../remote';
import type { HouseId } from '../data';

export type Fase = 'bloqueada' | 'esperando' | 'abierta' | 'casas' | 'ruleta' | 'elegidos' | 'decisiones' | 'validacion' | 'puntos' | 'finalizada';
export type Decision = 'acepta' | 'rechaza';
export interface PubProf { id: string; name: string; label: string; house: HouseId }
export interface Bono { pid: string; casa: HouseId; n: number; motivo: string }
export interface Vista {
  server_now?: number; abre_at: number; fase: Fase; yo?: { id: string; nombre: string } | null;
  ronda?: number;
  casas?: HouseId[] | null; desempate?: boolean; salteadas?: HouseId[];
  candidatos?: Record<string, PubProf[]> | null; elegidos?: string[] | null; ruleta_resta?: number;
  decisiones?: Record<string, Decision>; cumplido?: Record<string, boolean>; bonos?: Bono[];
  bono_acepta?: number; bono_cumple?: number;
}
export interface AdminV extends Vista {
  admin: {
    estado: string; habilitada: boolean; abre_at: string; ronda: number; elegidos: string[] | null; decisiones: Record<string, Decision>;
    cumplido: Record<string, boolean>; puntos_at: string | null; bono_acepta: number; bono_cumple: number;
    candidatos: Record<string, string[]> | null; casas: HouseId[] | null; salteadas: HouseId[] | null;
    totales: Record<HouseId, number>; escaneos: { prof: string; primero_at: string; ultimo_at: string; veces: number }[];
    disponibles: Record<HouseId, string[]>; bonos: Bono[]; proyector_clave: string;
  };
}

const MSG: Record<string, string> = {
  credencial: 'Credencial no reconocida.',
  umbral_sin_configurar: 'La ceremonia todavía no está preparada (falta correr 06-umbral.sql).',
  sin_permiso: 'Solo la Dirección puede hacer esto.',
  ceremonia_cerrada: 'La ceremonia todavía está cerrada: primero tiene que llegar la hora y la Dirección habilitarla.',
  ya_iniciada: 'La selección ya se hizo. Para repetirla, usá «Reiniciar ceremonia».',
  ya_sorteado: 'El Sombrero ya eligió: el sorteo se hace una sola vez.',
  faltan_profesores: 'No hay suficientes profesores disponibles en las casas elegidas.',
  fuera_de_tiempo: 'Ese paso no corresponde en este momento de la ceremonia.',
  no_elegido: 'Solo los profesores convocados pueden decidir.',
  ya_decidiste: 'Tu decisión ya quedó registrada.',
  faltan_decisiones: 'Faltan las decisiones de los profesores.',
  puntos_ya_asignados: 'Los puntos ya fueron asignados.',
  no_acepto: 'Ese profesor no aceptó el desafío.',
  elegir_puntos: 'Elegí qué hacer con los puntos ya otorgados.',
  puntos_invalidos: 'Los puntos tienen que estar entre 0 y 1000.',
  fecha_invalida: 'Fecha inválida.',
};
export class UmbralError extends Error { code: string; constructor(code: string) { super(MSG[code] || 'Algo falló. Probá de nuevo en un momento.'); this.code = code; } }

async function headers(code?: string) {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sb) { try { const { data } = await sb.auth.getSession(); if (data.session) h.Authorization = `Bearer ${data.session.access_token}`; } catch { /* sin sesión */ } }
  if (code) h['X-Claustro-Codigo'] = code;
  return h;
}
async function call(method: 'GET' | 'POST', code?: string, body?: unknown, query = '') {
  let res: Response;
  try { res = await fetch('/api/umbral' + query, { method, headers: await headers(code), body: body ? JSON.stringify(body) : undefined, signal: method === 'GET' ? AbortSignal.timeout?.(12000) : undefined }); }
  catch { throw new UmbralError('sin_conexion'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new UmbralError(j.error || String(res.status));
  return j;
}
export const umbralGet = (code?: string, query = '') => call('GET', code, undefined, query) as Promise<Vista>;
export const umbralAdmin = () => call('GET', undefined, undefined, '?admin=1') as Promise<AdminV>;
export const umbralPost = (code: string | undefined, body: any) => call('POST', code, body);
