// Cliente de Defensa contra las Artes Oscuras: todo pasa por /api/defensa (el servidor decide y valida).
import { sb } from '../remote';

export type TipoJug = 'prof' | 'invitado' | 'admin';
export interface Jug { id: string; nombre: string; label: string; casa: string | null; tipo: TipoJug; sil?: number }
export interface EnSala extends Jug { conectado: boolean; listo: boolean; permisos?: { camara: boolean; orientacion: boolean; tactil?: boolean } | null; visto_at?: string | null }
export interface PartidaV { id: string; tipo: 'oficial' | 'prueba' | 'desempate'; estado: 'espera' | 'en_curso' | 'cancelada' | 'finalizada' | 'anulada'; seed: number | null; duracion_seg: number; inicio_at: number | null; fin_at: number | null; ajena?: boolean }
export interface Stats { vit: number; pm: number; kills: number; dementores: number; rescates: number; dano: number; caidas: number; caido: number | null; derrotadas: number[]; rescatado_por: { nombre: string; ct: number } | null }
export interface Caido extends Jug { hasta: number; n: number; bonificado: boolean }
export interface Fila { id: string; nombre: string; label: string; casa: string | null; tipo: TipoJug; sil?: number; pm: number; kills: number; dementores: number; rescates: number; dano: number; caidas: number }
export interface Resultado { ranking: Fila[]; ganador: string | null; empate: string[] | null; honores: { maestro: string[]; guardian: string[]; inquebrantable: string[]; cazador: string[] }; at: string; tipo: string }
export interface Foto { src: string; cromo: boolean; focus?: { x: number; y: number; z: number } }
export interface Vista {
  server_now: number; visible: boolean;
  yo?: Jug & { sin_nombre?: boolean; prueba_solo?: boolean; stats?: Stats };
  partida?: PartidaV | null; participo?: boolean; motivo?: 'ya_empezo' | 'excluido' | 'no_habilitado';
  sala?: EnSala[]; listos?: number; caidos?: Caido[]; resultado?: Resultado; fotos?: Record<string, Foto>;
}
export interface EventoJuego { tipo: 'derrota' | 'golpe' | 'protego'; c?: number; k?: number; h?: 'stupefy' | 'patronum'; ct: number }

const MSG: Record<string, string> = {
  credencial: 'Abrí la misión con tu enlace personal.',
  revocado: 'Este acceso de mago visitante fue revocado por la Dirección.',
  defensa_sin_configurar: 'La misión todavía no está preparada (falta correr 10-defensa.sql).',
  sin_permiso: 'Solo la Dirección puede hacer esto.',
  nombre_corto: 'Escribí tu nombre (al menos 2 letras).',
  sin_partida: 'No hay un combate en curso.',
  fuera_de_tiempo: 'El combate ya terminó.',
  incapacitado: 'Estás incapacitado: no podés lanzar hechizos.',
  sin_conexion: 'Sin conexión con el Ministerio. Revisá internet.',
  fecha_invalida: 'Fecha inválida.', duracion_invalida: 'La duración tiene que estar entre 30 y 900 segundos.',
  profesor_invalido: 'Profesor inválido.', partida_en_curso: 'Hay un combate en curso: esperá a que termine o cancelalo.',
  hay_sala_abierta: 'Ya hay una sala abierta. Cerrala o cancelala primero.', oficial_jugada: 'La partida oficial ya se jugó. Para repetirla, anulala primero.',
  sin_empate: 'La partida oficial no terminó empatada.', ya_resuelto: 'El empate ya se resolvió.',
  sin_sala: 'No hay una sala esperando.', mision_oculta: 'La misión todavía está oculta: habilitala y revisá la fecha.',
  nadie_listo: 'Nadie está listo todavía.', no_cancelada: 'Solo se puede reiniciar una partida cancelada.',
  falta_confirmar: 'Escribí ANULAR para confirmar.', sin_oficial: 'No hay partida oficial.',
  falta_permiso_base: 'El servidor no tiene permiso sobre las tablas de la misión (revisá los grants de 10-defensa.sql).',
};
export class DefensaError extends Error { code: string; constructor(code: string) { super(MSG[code] || 'Algo falló. Probá de nuevo en un momento.'); this.code = code; } }

/* ── Credenciales ── */
const INV_KEY = 'defensa-invitado';
export function tomarInvitado(): string | undefined {
  try {
    const u = new URL(location.href);
    const i = u.searchParams.get('i');
    if (i) localStorage.setItem(INV_KEY, i.trim());
    return localStorage.getItem(INV_KEY) || undefined;
  } catch { return undefined; }
}
export const codigoProf = () => { try { const u = new URL(location.href).searchParams.get('c'); if (u) localStorage.setItem('claustro-codigo', u); return localStorage.getItem('claustro-codigo') || undefined; } catch { return undefined; } };

export interface Cred { codigo?: string; invitado?: string; admin?: boolean }
async function headers(c: Cred) {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sb) { try { const { data } = await sb.auth.getSession(); if (data.session) h.Authorization = `Bearer ${data.session.access_token}`; } catch { } }
  if (c.invitado) h['X-Defensa-Invitado'] = c.invitado;
  else if (c.codigo) h['X-Claustro-Codigo'] = c.codigo;
  return h;
}

/* ── Reloj común: el desfase con el servidor se estima con la respuesta más rápida ── */
let offset = 0, mejorRtt = Infinity, muestras = 0;
export const ahoraServidor = () => Date.now() + offset;
function medir(t0: number, t1: number, server: number) {
  const rtt = t1 - t0;
  muestras++;
  if (rtt <= mejorRtt * 1.3 || muestras < 3) { mejorRtt = Math.min(mejorRtt, rtt); offset = server - (t0 + t1) / 2; }
}

async function call(method: 'GET' | 'POST', c: Cred, body?: unknown, query = '', ms = 10000) {
  let res: Response;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  const t0 = Date.now();
  try { res = await fetch('/api/defensa' + query, { method, headers: await headers(c), body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: 'no-store' }); }
  catch { throw new DefensaError('sin_conexion'); }
  finally { clearTimeout(t); }
  const t1 = Date.now();
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new DefensaError(j.error || String(res.status));
  if (typeof j.server_now === 'number') medir(t0, t1, j.server_now);
  return j;
}
const q = (c: Cred) => (c.admin ? '?como=admin' : '');
export const sync = (c: Cred, body: { listo?: boolean; permisos?: any; eventos?: EventoJuego[]; fotos?: boolean } = {}) => call('POST', c, { accion: 'sync', ...body }, q(c)) as Promise<Vista>;
export const decirNombre = (c: Cred, nombre: string) => call('POST', c, { accion: 'nombre', nombre }) as Promise<Vista>;
export const episkey = (c: Cred, obj: string) => call('POST', c, { accion: 'episkey', obj }, q(c)) as Promise<{ rescate: boolean; pm?: number; nombre?: string; motivo?: string }>;
export const aviso = (codigo: string) => call('GET', { codigo }, undefined, '?aviso=1') as Promise<{ visible: boolean; excluido?: boolean; partida?: { tipo: string; estado: string } | null }>;
export const tv = (k: string | null, p?: string | null) => call('GET', {}, undefined, `?tv=1${k ? '&k=' + encodeURIComponent(k) : ''}${p ? '&p=' + encodeURIComponent(p) : ''}`);
export const adminGet = () => call('GET', {}, undefined, '?admin=1');
export const adminPost = (body: any) => call('POST', {}, body);

/** Avisos en tiempo real (Supabase Broadcast): inicio, caídas, rescates, final. El sondeo cubre si falla. */
export function escuchar(cb: (tipo: string) => void): () => void {
  if (!sb) return () => { };
  try {
    const ch = sb.channel('claustro-defensa');
    for (const ev of ['cambio', 'inicio', 'caida', 'rescate', 'fin']) ch.on('broadcast', { event: ev }, () => cb(ev));
    ch.subscribe();
    return () => { try { sb!.removeChannel(ch); } catch { } };
  } catch { return () => { }; }
}
