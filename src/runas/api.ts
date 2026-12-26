// El misterio de las runas: cliente de /api/runas y reloj sincronizado con el servidor.
import { useEffect, useRef, useState } from 'react';
import { sb } from '../remote';
import type { HouseId } from '../data';

export interface Ronda {
  id: string; ensayo: boolean; estado: 'por_empezar' | 'en_curso' | 'finalizada'; inicio: number; fin: number;
  casa: HouseId | null; resuelto: 'primera' | 'si' | null;
}
export interface RunasV { now: number; visible: boolean; ronda: Ronda | null }
export interface AdminRonda {
  id: string; tipo: 'oficial' | 'ensayo'; estado: Ronda['estado']; inicio: number; fin: number; manual: boolean; puntos: number; ganadora: HouseId | null;
  casas: { casa: HouseId; resuelto: boolean; gano: boolean; prof: string | null; palabra: string | null; tardo: number | null }[];
}
export interface AdminV {
  now: number; habilitada: boolean; duracion_seg: number; palabras: string[]; puntos: number;
  actual: AdminRonda | null; oficial: AdminRonda | null; credito: { casa: HouseId; puntos: number } | null;
}

const MSG: Record<string, string> = {
  conexion: 'Sin conexión con el Claustro. Revisá internet y probá de nuevo.',
  runas_sin_configurar: 'Falta correr el SQL 12 (12-runas.sql) en Supabase.',
  sin_permiso: 'No tenés permiso para hacer eso.', credencial: 'La sesión venció. Volvé a entrar.',
  vacia: 'Escribí la palabra secreta.', terminada: 'El tiempo se agotó: ya no se aceptan respuestas.',
  sin_empezar: 'Todavía no empezó. Esperá la señal.', sin_ronda: 'Esa ronda ya no está en juego.',
  sin_casa: 'Todavía no tenés casa. Avisale a la Dirección.', direccion: 'La Dirección acompaña: no ingresa respuestas.',
  ronda_en_curso: 'Hay una ronda en juego. Finalizala primero.', sin_habilitar: 'Primero habilitá la misión para que los profesores la vean.',
  ya_jugada: 'La ronda oficial ya se inició. Para repetirla, primero anulala.', proclamada: 'La Copa ya fue proclamada: los resultados no se pueden cambiar.',
  palabras_invalidas: 'Tienen que ser cuatro palabras distintas, sin dejar ninguna vacía.',
  duracion_invalida: 'La duración tiene que ser de entre 1 y 120 minutos enteros.', duracion_corta: 'Con esa duración la ronda ya habría terminado. Si querés cortarla, usá «Finalizar».',
};
export class RunasError extends Error { constructor(public code: string) { super(MSG[code] || 'Algo falló. Probá de nuevo en un momento.'); } }

let offset = 0, mejorViaje = Infinity;
export const ahora = () => Date.now() + offset;

async function call<X extends { now: number }>(method: 'GET' | 'POST', code?: string, body?: unknown, query = ''): Promise<X> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sb) { const { data } = await sb.auth.getSession(); if (data.session) h.Authorization = `Bearer ${data.session.access_token}`; }
  if (code) h['X-Claustro-Codigo'] = code;
  const t0 = Date.now();
  let res: Response;
  try { res = await fetch('/api/runas' + query, { method, headers: h, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new RunasError('conexion'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new RunasError(j.error || String(res.status));
  // La consulta más rápida es la que mejor dice la hora del servidor.
  const viaje = Date.now() - t0, o = j.now - (t0 + viaje / 2);
  if (method === 'GET' && (viaje <= mejorViaje || Math.abs(o - offset) > viaje + 1000)) { mejorViaje = viaje; offset = o; }
  return j;
}
export const runasGet = (code?: string, casa?: HouseId) => call<RunasV>('GET', code, undefined, casa ? '?casa=' + casa : '');
export const responder = (code: string | undefined, ronda: string, palabra: string, casa?: HouseId) => call<RunasV & { correcta: boolean }>('POST', code, { accion: 'responder', ronda, palabra, casa });
export const runasAdmin = () => call<AdminV>('GET', undefined, undefined, '?admin=1');
export const runasPost = (body: any) => call<AdminV>('POST', undefined, body);

export function useAhora(every = 250) {
  const [t, setT] = useState(ahora());
  useEffect(() => { const i = setInterval(() => setT(ahora()), every); return () => clearInterval(i); }, [every]);
  return t;
}
export const reloj = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return [String(Math.floor(s / 60)).padStart(2, '0'), String(s % 60).padStart(2, '0')]; };

/** Estado de la misión: cada 3 s si está a la vista, cada 15 s mientras sigue oculta. */
export function useRunas(code?: string, casa?: HouseId) {
  const [v, setV] = useState<RunasV>();
  const pedido = useRef(0);
  const refrescar = async () => {
    const n = ++pedido.current;
    try { const r = await runasGet(code, casa); if (n === pedido.current) setV(r); } catch { /* sin conexión o sin la tabla: queda lo último */ }
  };
  const poner = (r: RunasV) => { pedido.current++; setV(r); };   // una consulta vieja no pisa la respuesta recién validada
  const ms = v?.visible ? 3000 : 15000;
  useEffect(() => { refrescar(); }, [code, casa]);
  useEffect(() => {
    let en = false;   // de a una: si la base está lenta, las consultas no se acumulan
    const f = async () => { if (en || document.visibilityState !== 'visible') return; en = true; try { await refrescar(); } finally { en = false; } };
    const i = setInterval(f, ms);
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', f); };
  }, [ms, code, casa]);
  return { v, poner, refrescar };
}
