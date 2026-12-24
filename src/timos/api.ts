// Examen extraordinario de los TIMOS: cliente de /api/ceremonia?timos=1 y reloj sincronizado con el servidor.
import { useEffect, useRef, useState } from 'react';
import { sb } from '../remote';
import type { HouseId } from '../data';

export type Fase = 'sala' | 'portada' | 'pregunta' | 'fin' | 'honores' | 'ranking' | 'puntos';
export interface Jug { id: string; nombre: string; label: string; casa: HouseId | null; sil: number; ficticio?: boolean; conectado?: boolean; listo?: boolean }
export interface Materia { id: string; nombre: string; sub: string; num: number; de: number; imagen?: string }
export interface Pregunta {
  n: number; total: number; desempate: boolean; materia: Materia; enunciado: string; opciones: string[];
  abre: number; cierra: number; gracia: number; cerrada: boolean; correcta: number | null;
}
interface Base { id: string; ensayo: boolean; estado: 'sala' | 'en_curso' | 'finalizada'; fase: Fase; indice: number; paso: number; version: number }
export interface Calificacion {
  nota: string; total: number; puntos: number; aciertos: number; errores: number; sin: number; promedio: number | null; racha: number;
  materias: { nombre: string; aciertos: number; total: number; puntos: number }[]; titulos: string[];
}
export interface Foto { avatar: string | null; esCromo: boolean; cromo: string | null; foco: { x: number; y: number; z: number } | null }
export type Fotos = Record<string, Foto>;
export interface PartidaJ extends Base {
  yo: Jug | null; participo: boolean; sala?: Jug[]; materia?: Materia;
  pregunta?: Pregunta & { imagen: boolean; juego: boolean; mia: number | null; acerto: boolean | null }; calificacion?: Calificacion;
}
export interface VistaJ { now: number; visible: boolean; partida: PartidaJ | null; fotos?: Fotos }
export interface PreguntaP extends Pregunta { imagen: string | null; fondo: string; juegan: string[]; contestaron: string[]; acertaron: string[] | null }
export interface PartidaP extends Base {
  participantes: Jug[]; materia?: Materia; pregunta?: PreguntaP;
  honor?: { n: number; de: number; k: string; titulo: string; lema: string; dato: string; quienes: Jug[] };
  puesto?: { puesto: number; total: number; quienes: (Jug & { puntos: number; aciertos: number })[] };
  premio?: { quien: Jug | null; casa: HouseId | null; puntos: number };
}
export interface VistaP { now: number; vinculada: boolean; quidditch?: boolean; codigo?: string; partida?: PartidaP | null; imagenes?: Record<string, string>; fotos?: Fotos }
export type Banco = 'oficial' | 'ensayo' | 'desempate';
export interface PregA { id: string; banco: Banco; materia: string; orden: number; enunciado: string; opciones: string[]; correcta: number; imagen: string | null }
export interface VistaA {
  now: number; habilitada: boolean; duracion_seg: number; puntos: number;
  profs: (Jug & { compite: boolean; excluido: boolean })[]; materias: { id: string; nombre: string; sub: string; portada: string; propia: boolean }[];
  partida: (Base & {
    proximo: { accion: 'iniciar' | 'avanzar' | 'desempate' | 'confirmar' | null; texto: string }; sala: Jug[]; confirmada: boolean; materia?: Materia; titulo?: string; empatados?: string[];
    pregunta?: Pregunta & { juegan: string[]; contestaron: string[]; acertaron: string[] | null };
    ranking?: { id: string; nombre: string; casa: HouseId; puesto: number; puntos: number; aciertos: number; errores: number; sin: number; promedio: number | null; nota: string }[];
  }) | null;
  oficial: { estado: string; casa: HouseId | null; ganador: string | null } | null; credito: { casa: HouseId; puntos: number } | null;
  pantallas: { id: string; codigo: string; conectada: boolean; precarga: string | null }[]; preguntas?: PregA[]; imagenes?: Record<string, string>;
}

const MSG: Record<string, string> = {
  conexion: 'Sin conexión con el Claustro. Revisá internet y probá de nuevo.',
  timos_sin_configurar: 'Falta correr el SQL 13 (13-timos.sql) en Supabase.',
  sin_permiso: 'No tenés permiso para hacer eso.', credencial: 'La sesión venció. Volvé a entrar.',
  cerrada: 'La pregunta ya se cerró.', sin_empezar: 'Todavía no empezó.', no_participa: 'No estás en la lista de este examen.', sin_partida: 'Ese examen ya no está abierto.',
  desactualizado: 'La pantalla estaba un paso atrás. Ya se actualizó: volvé a tocar si hace falta.', examen_en_curso: 'El examen oficial está en curso.',
  sin_habilitar: 'Primero habilitá la misión.', sin_participantes: 'No hay participantes.', sin_preguntas: 'No hay preguntas cargadas.', ensayo_vacio: 'Elegí al menos un participante.',
  hay_empate: 'Hay un empate en el primer puesto: lanzá una pregunta de desempate.', sin_desempate: 'No quedan preguntas de desempate. Agregá una en la pestaña Preguntas.',
  ya_confirmada: 'El resultado ya fue confirmado.', proclamada: 'La Copa ya fue proclamada: los resultados no se pueden cambiar.', confirmar: 'Escribí ANULAR para confirmar.',
  codigo_invalido: 'Ese código no coincide con ninguna pantalla. Fijate en el que muestra ahora el televisor.', duracion_invalida: 'La duración tiene que ser de entre 5 y 120 segundos.',
  pregunta_incompleta: 'Completá el enunciado y cuatro opciones distintas.', falta_correcta: 'Marcá cuál es la respuesta correcta.', tipo_archivo: 'Usá una imagen JPG, PNG o WebP.',
  demasiadas_pantallas: 'Hay demasiadas pantallas esperando. Probá más tarde.',
};
export class TimosError extends Error { constructor(public code: string) { super(MSG[code] || 'Algo falló. Probá de nuevo en un momento.'); } }

/* ── Reloj común: vale la consulta más rápida, que es la que mejor dice la hora del servidor ── */
let offset = 0, mejor = Infinity;
export const ahora = () => Date.now() + offset;
export function useAhora(every = 100) {
  const [t, setT] = useState(ahora());
  useEffect(() => { const i = setInterval(() => setT(ahora()), every); return () => clearInterval(i); }, [every]);
  return t;
}

async function call<X extends { now: number }>(method: 'GET' | 'POST', q: Record<string, string | undefined>, o: { code?: string; body?: unknown; publica?: boolean } = {}): Promise<X> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sb && !o.publica) { const { data } = await sb.auth.getSession(); if (data.session) h.Authorization = `Bearer ${data.session.access_token}`; }
  if (o.code) h['X-Claustro-Codigo'] = o.code;
  const qs = new URLSearchParams({ timos: '1' });
  for (const [k, v] of Object.entries(q)) if (v) qs.set(k, v);
  const ctl = new AbortController(), corte = setTimeout(() => ctl.abort(), 9000), t0 = Date.now();
  let res: Response;
  try { res = await fetch('/api/ceremonia?' + qs, { method, headers: h, body: o.body ? JSON.stringify(o.body) : undefined, signal: ctl.signal, cache: 'no-store' }); }
  catch { throw new TimosError('conexion'); }
  finally { clearTimeout(corte); }
  const viaje = Date.now() - t0;
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new TimosError(j.error || String(res.status));
  if (method === 'GET' && j.now) { const n = j.now - (t0 + viaje / 2); if (viaje <= mejor || Math.abs(n - offset) > viaje + 1000) { mejor = viaje; offset = n; } }
  return j;
}
export const verJugador = (code?: string, como?: string, fotos = false) => call<VistaJ>('GET', { como, fotos: fotos ? '1' : undefined }, { code });
export const jugar = (code: string | undefined, como: string | undefined, body: object) => call<VistaJ>('POST', { como }, { code, body });
export const registrarPantalla = (body: { id?: string; k?: string }) => call<{ now: number; id: string; codigo: string; vinculada: boolean }>('POST', {}, { body: { accion: 'pantalla', ...body }, publica: true });
export const verPantalla = (id: string, pre?: string, medios = false) => call<VistaP>('GET', { pantalla: id, pre, medios: medios ? '1' : undefined }, { publica: true });
export const verAdmin = (banco = false) => call<VistaA>('GET', { admin: '1', banco: banco ? '1' : undefined });
export const dirigir = (body: object) => call<VistaA>('POST', {}, { body });
export async function subirImagen(blob: Blob) {
  const { path, token } = await call<{ now: number; path: string; token: string }>('POST', {}, { body: { accion: 'subir', contentType: blob.type } });
  const { error } = await sb!.storage.from('copa').uploadToSignedUrl(path, token, blob, { contentType: blob.type });
  if (error) throw new Error('No se pudo subir la imagen. Probá de nuevo.');
  return path;
}

/** Avisos instantáneos, sin datos: al recibirlos se vuelve a consultar. */
function escuchar(tipos: string[], cb: () => void) {
  if (!sb) return () => { };
  try {
    const ch = sb.channel('claustro-timos');
    for (const event of tipos) ch.on('broadcast', { event }, cb);
    ch.subscribe();
    return () => { try { sb!.removeChannel(ch); } catch { /* ya cerrado */ } };
  } catch { return () => { }; }
}

/**
 * Mantiene al día una vista: aviso instantáneo + sondeo + vuelta de una desconexión.
 * `corte` es la hora (del servidor) en la que se cierra la pregunta: ahí se consulta sin esperar el sondeo.
 */
export function useVivo<X extends { now: number }>(pedir: () => Promise<X>, o: { cada: (v?: X) => number; corte?: (v: X) => number | undefined; avisos?: string[]; clave?: string }) {
  const [v, setV] = useState<X>();
  const [err, setErr] = useState<TimosError>();
  const n = useRef(0), listo = useRef(0), f = useRef(pedir), ult = useRef<X>();
  f.current = pedir;
  const poner = (x: X) => { listo.current = ++n.current; ult.current = x; setErr(undefined); setV(x); };
  const refrescar = async () => {
    const i = ++n.current;
    // Una respuesta que llega tarde no pisa a otra más nueva.
    try { const x = await f.current(); if (i > listo.current) { listo.current = i; ult.current = x; setErr(undefined); setV(x); } }
    catch (e: any) { if (i > listo.current) setErr(e instanceof TimosError ? e : new TimosError('')); }
  };
  useEffect(() => {
    let vivo = true, t = 0, pend = 0;
    const ciclo = async () => { if (document.visibilityState === 'visible' || !ult.current) await refrescar(); if (vivo) t = window.setTimeout(ciclo, o.cada(ult.current)); };
    ciclo();
    const ya = () => { if (vivo && document.visibilityState === 'visible' && !pend) pend = window.setTimeout(() => { pend = 0; if (vivo) refrescar(); }, 60); };
    document.addEventListener('visibilitychange', ya); addEventListener('online', ya);
    const chau = escuchar(o.avisos || ['estado'], ya);
    return () => { vivo = false; clearTimeout(t); clearTimeout(pend); document.removeEventListener('visibilitychange', ya); removeEventListener('online', ya); chau(); };
  }, [o.clave]);
  const corte = v && o.corte?.(v);
  useEffect(() => { if (!corte) return; const ms = corte - ahora(); if (ms < 0) return; const t = setTimeout(refrescar, ms + 80); return () => clearTimeout(t); }, [corte]);
  return { v, err, poner, refrescar };
}

/** Que no se apague la pantalla durante el examen (donde el navegador lo permite). */
export function useDespierta(activa: boolean) {
  useEffect(() => {
    if (!activa) return;
    let lock: any, vivo = true;
    const pedir = async () => { try { if (document.visibilityState === 'visible') { lock = await (navigator as any).wakeLock?.request('screen'); if (!vivo) lock?.release(); } } catch { /* sin permiso o sin soporte */ } };
    pedir(); document.addEventListener('visibilitychange', pedir);
    return () => { vivo = false; document.removeEventListener('visibilitychange', pedir); try { lock?.release(); } catch { /* ya suelta */ } };
  }, [activa]);
}
export const LETRAS = ['A', 'B', 'C', 'D'];
export const miles = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
export const segundos = (ms: number) => (ms / 1000).toFixed(1).replace('.', ',') + '\u00a0s';
