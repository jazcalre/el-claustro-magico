// Los Cromos Perdidos: cliente de /api/cromos.
import { sb } from '../remote';
import type { HouseId } from '../data';

export interface CromoV { id: string; nombre: string; maldicion: boolean; puntos: number; src: string | null; frase: string }
export interface MisCromos { desbloqueada: boolean; nueva?: boolean; total?: number; descubiertos?: number; mios: (CromoV & { t: string })[] }
export type Reclamo = { estado: 'descubierto' | 'mio' | 'prueba'; cromo: CromoV; casa: HouseId } | { estado: 'revelado' };
export interface AdminCromo extends CromoV { num: number; token: string; prof: string | null; casa: HouseId | null; reclamado_at: string | null }
export interface AdminV { activa: boolean; desbloqueada_at: string | null; proclamada: boolean; cromos: AdminCromo[]; profesores: { id: string; name: string; casa: HouseId }[] }

const MSG: Record<string, string> = {
  cromos_sin_configurar: 'Falta correr el SQL 11 (11-cromos.sql) en Supabase.',
  sin_permiso: 'No tenés permiso para hacer eso.', credencial: 'La sesión venció. Volvé a entrar.',
  puntos_invalidos: 'Los puntos tienen que ser un número entero entre 0 y 500.',
  ya_descubierto: 'Ese cromo ya fue descubierto: cambiá sus puntos con «Corregir».',
  cambio_recien: 'Ese cromo cambió recién. Revisá cómo quedó y probá de nuevo.',
  hay_descubrimientos: 'Primero anulá los descubrimientos que quedan.',
  profesor_invalido: 'Elegí un profesor.', tipo_archivo: 'La imagen tiene que ser JPG, PNG o WebP.',
};
export class CromoError extends Error { constructor(public code: string) { super(MSG[code] || 'Algo falló. Probá de nuevo en un momento.'); } }

async function call(method: 'GET' | 'POST', code?: string, body?: unknown, query = '') {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sb) { const { data } = await sb.auth.getSession(); if (data.session) h.Authorization = `Bearer ${data.session.access_token}`; }
  if (code) h['X-Claustro-Codigo'] = code;
  let res: Response;
  try { res = await fetch('/api/cromos' + query, { method, headers: h, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new CromoError('conexion'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new CromoError(j.error || String(res.status));
  return j;
}
export const cromosGet = (code: string) => call('GET', code) as Promise<MisCromos>;
export const reclamar = (code: string | undefined, q: string) => call('POST', code, { accion: 'reclamar', q }) as Promise<Reclamo>;
export const cromosVisto = (code: string) => call('POST', code, { accion: 'visto' });
export const cromosAdmin = () => call('GET', undefined, undefined, '?admin=1') as Promise<AdminV>;
export const cromosPost = (body: any) => call('POST', undefined, body) as Promise<AdminV>;

/** Sube la imagen directo al depósito privado y la asocia al cromo. */
export async function subirImagen(id: string, blob: Blob) {
  const { path, token } = await call('POST', undefined, { accion: 'subir', id, contentType: blob.type });
  const { error } = await sb!.storage.from('copa').uploadToSignedUrl(path, token, blob, { contentType: blob.type });
  if (error) throw new Error('No se pudo subir la imagen. Probá de nuevo.');
  return cromosPost({ accion: 'imagen', id, path });
}

export const puntosTxt = (n: number) => (n === 1 ? '1 punto' : `${n} puntos`);
export const conSigno = (c: { maldicion: boolean; puntos: number }) => (c.maldicion ? '−' : '+') + c.puntos;
