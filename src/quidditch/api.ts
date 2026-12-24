// Cliente del Torneo de Quidditch: todo pasa por /api/defensa?quidditch=1 (el servidor decide y valida).
import { sb } from '../remote';
import type { Captura, Dificultad, Fila, Jug, Resultado } from '../../api/_snitch';

export type { Captura, Dificultad, Fila, Jug, Resultado };
export interface Foto { src: string; cromo: boolean; focus?: { x: number; y: number; z: number }; completo?: string }
export type Fotos = Record<string, Foto>;
export interface EnSala extends Jug { conectado: boolean; listo: boolean }
export interface PartidaV { id: string; tipo: 'oficial' | 'ensayo'; estado: 'espera' | 'en_curso' | 'finalizada' | 'cancelada' | 'anulada'; desempate: boolean; paso: number; duracion_seg: number; dificultad: Dificultad; seed: number | null; inicio_at: number | null; fin_at: number | null }
export interface Vista {
  server_now: number; visible: boolean; yo?: Jug & { sin_nombre?: boolean }; partida?: PartidaV | null; participo?: boolean;
  motivo?: 'ya_empezo' | 'excluido' | 'no_habilitado' | 'desempate'; sala?: EnSala[]; capturas?: number[]; mio?: { capturas: number; promedio: number | null };
  resultado?: Resultado; credito?: { casa: string | null; puntos: number }; fotos?: Fotos;
}
export interface VistaTV {
  server_now: number; partida: PartidaV | null; participantes?: (EnSala & { ult: number | null })[]; fotos?: Fotos;
  podio?: { tercero: Fila | null; segundo: Fila | null; ganador: Fila | null }; empate?: Fila[]; ranking?: Fila[];
  credito?: { casa: string | null; puntos: number; tipo?: string; ensayo?: boolean };
}

const MSG: Record<string, string> = {
  credencial: 'Abrí el torneo con tu enlace personal.', revocado: 'La Dirección revocó esta invitación.',
  quidditch_sin_configurar: 'Falta correr el SQL 14 (14-quidditch.sql) en Supabase.', sin_permiso: 'Solo la Dirección puede hacer esto.',
  nombre_corto: 'Escribí tu nombre (al menos 2 letras).', sin_conexion: 'Sin conexión con el estadio. Revisá internet.',
  duracion_invalida: 'Revisá la duración: de 30 a 600 segundos la oficial y de 15 a 600 el ensayo.', partida_en_curso: 'Hay una partida en juego: esperá a que termine o cancelala.',
  hay_sala_abierta: 'Ya hay una sala abierta. Cerrala o cancelala primero.', oficial_jugada: 'La partida oficial ya se jugó. Para repetirla, anulala primero.',
  sin_empate: 'No hay ningún empate para resolver.', sin_sala: 'No hay una sala esperando.', sin_habilitar: 'Primero habilitá la misión.', nadie_listo: 'Nadie está listo todavía.',
  faltan_empatados: 'Para el desempate tienen que estar listos todos los empatados.', sin_resultado: 'La partida todavía no terminó.', desactualizado: 'La pantalla estaba un paso atrás. Ya se actualizó.',
  ya_confirmada: 'El resultado ya estaba confirmado.', hay_empate: 'Hay un empate en el primer puesto: abrí una ronda de desempate.', sin_revelar: 'Primero presentá al ganador en la pantalla.',
  no_vale: 'Esa partida no es la que define el torneo.', proclamada: 'La Copa ya fue proclamada: los resultados no se pueden cambiar.', falta_confirmar: 'Escribí ANULAR para confirmar.', sin_oficial: 'La partida oficial todavía no se jugó.',
  falta_permiso_base: 'El servidor no tiene permiso sobre las tablas del torneo (revisá que el SQL 14 haya terminado bien).',
};
export class QuidditchError extends Error { constructor(public code: string) { super(MSG[code] || 'Algo falló. Probá de nuevo en un momento.'); } }

/* ── Credenciales ── */
const LLAVE = 'quidditch-invitado';
export interface Cred { codigo?: string; invitado?: string; admin?: boolean }
export function credencial(): Cred {
  try {
    const u = new URL(location.href).searchParams, i = u.get('i')?.trim(), c = u.get('c');
    if (u.get('como') === 'admin') return { admin: true };
    if (i) { localStorage.setItem(LLAVE, i); return { invitado: i }; }
    if (c) localStorage.setItem('claustro-codigo', c);
    // En el celular de un profesor manda su propio código, aunque alguna vez haya abierto una invitación.
    const codigo = c || localStorage.getItem('claustro-codigo') || undefined;
    return codigo ? { codigo } : { invitado: localStorage.getItem(LLAVE) || undefined };
  } catch { return {}; }
}

/* ── Reloj común: vale la consulta más rápida, que es la que mejor dice la hora del servidor ── */
let offset = 0, mejor = Infinity;
export const ahora = () => Date.now() + offset;

async function call<X>(method: 'GET' | 'POST', cred: Cred, q: Record<string, string | undefined>, body?: unknown, publica = false): Promise<X> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sb && !publica) { try { const { data } = await sb.auth.getSession(); if (data.session) h.Authorization = `Bearer ${data.session.access_token}`; } catch { /* sin sesión */ } }
  if (cred.invitado) h['X-Quidditch-Invitado'] = cred.invitado; else if (cred.codigo) h['X-Claustro-Codigo'] = cred.codigo;
  const qs = new URLSearchParams({ quidditch: '1' });
  if (cred.admin) qs.set('como', 'admin');
  for (const [k, v] of Object.entries(q)) if (v) qs.set(k, v);
  const ctl = new AbortController(), corte = setTimeout(() => ctl.abort(), 9000), t0 = Date.now();
  let res: Response, j: any;
  try { res = await fetch('/api/defensa?' + qs, { method, headers: h, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: 'no-store' }); j = await res.json().catch(() => ({})); }
  catch { throw new QuidditchError('sin_conexion'); }
  finally { clearTimeout(corte); }
  const viaje = Date.now() - t0;
  if (!res.ok) throw new QuidditchError(j.error || String(res.status));
  if (j.server_now) { const n = j.server_now - (t0 + viaje / 2); if (viaje <= mejor || Math.abs(n - offset) > viaje + 1000) { mejor = viaje; offset = n; } }
  return j;
}
export const sync = (c: Cred, body: { listo?: boolean; permisos?: { camara: boolean; orientacion: boolean }; capturas?: Captura[]; fotos?: boolean } = {}) => call<Vista>('POST', c, {}, { accion: 'sync', ...body });
export const decirNombre = (c: Cred, nombre: string) => call<Vista>('POST', c, {}, { accion: 'nombre', nombre });
export const aviso = (codigo: string) => call<{ visible: boolean; ensayo?: boolean; terminada?: boolean; clave?: string }>('GET', { codigo }, { aviso: '1' });
export const verTV = (o: { k?: string; pantalla?: string }, fotos: boolean) => call<VistaTV>('GET', {}, { tv: '1', ...o, fotos: fotos ? '1' : undefined }, undefined, !!(o.k || o.pantalla));
export const adminGet = () => call<any>('GET', {}, { admin: '1' });
export const adminPost = (body: any) => call<any>('POST', {}, {}, body);

/** Avisos en tiempo real, sin datos. El sondeo cubre si fallan. */
export function escuchar(tipos: ('cambio' | 'captura')[], cb: () => void): () => void {
  if (!sb) return () => { };
  try {
    const ch = sb.channel('claustro-quidditch');
    for (const event of tipos) ch.on('broadcast', { event }, cb);
    ch.subscribe();
    return () => { try { sb!.removeChannel(ch); } catch { /* ya cerrado */ } };
  } catch { return () => { }; }
}
export const segundos = (ms: number | null | undefined) => (ms == null ? '—' : (ms / 1000).toFixed(2).replace('.', ',') + '\u00a0s');
export const snitches = (n: number) => `${n} ${n === 1 ? 'Snitch' : 'Snitches'}`;
