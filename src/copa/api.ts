// Cliente de la Copa de las Casas: todo pasa por /api/copa y /api/ceremonia.
import { sb, subirOriginal } from '../remote';
import type { HouseId } from '../data';

export type Estado = 'bloqueada' | 'abierta' | 'cerrada' | 'votacion' | 'finalizada';
export type TipoCampo = 'texto' | 'largo' | 'numero' | 'imagen' | 'video' | 'opciones' | 'profesor';
export interface Campo { id: string; tipo: TipoCampo; etiqueta: string; requerido: boolean; opciones?: string[]; ayuda?: string }
export interface MediaV { type: 'image' | 'video'; src: string }
export type Datos = Record<string, any>;
export interface Social { likes: string[]; comentarios: { id: string; by: string; text: string; t: string; re?: string }[] }
export interface EntregaV extends Social { id: string; autor: string; casa: HouseId; datos: Datos; puedoVotar: boolean; votos?: number; gana?: boolean; t: string }
export interface MisionV {
  id: string; num: number; estado: Estado; unlock_at: string;
  titulo?: string; departamento?: string; comunicado?: string; consigna?: string; nota?: string; galeria?: string; estilo?: string; pregunta?: string;
  campos?: Campo[]; close_at?: string; vote_open_at?: string; vote_close_at?: string;
  puntos?: { entrega: number; voto: number; recibido: number; gana: number };
  ejemplo?: (Social & { id: string; autor: string | null; datos: Datos }) | null;
  contador?: { hechas: number; total: number };
  mia?: { id: string; datos: Datos; invalida: boolean; t: string } | null;
  entregas?: EntregaV[]; miVoto?: string | null; puedoVotar?: boolean; misPuntos?: number;
}
export interface SecretaV { estado: string; unlock_at: string; close_at?: string; abierta?: boolean; operacion?: string; consigna?: string; campos?: Campo[]; datos?: Datos | null; nota?: string | null; puntos?: number }
export interface PresencialV { id: string; num: number; titulo: string; icono: string; estado: 'bloqueada' | 'abierta'; clasificada?: boolean; runas?: boolean; timos?: boolean; quidditch?: boolean; unlock_at?: string; descripcion?: string; maximo?: number; puntos?: Record<HouseId, number | null> }
export interface Campeon { casas: HouseId[]; puntos: number; empate: boolean; profes: string[] }
export interface CopaV {
  now: string; granFinal: boolean; proclamado: boolean; final_at: string; inicio_at: string; simulado?: boolean;
  casas: Record<HouseId, number> | null; campeon: Campeon | null;
  yo: { id: string; casa: HouseId | null; honorario: boolean; compite: boolean; puntos: number | null; historial: { t: string; puntos: number; detalle: string }[] | null; progreso: { hechas: number; total: number } } | null;
  misiones: MisionV[]; secreta: SecretaV | null; presenciales: PresencialV[];
  cromos?: { descubiertos: number; total: number; activa: boolean; nueva: boolean };   // solo después del primer descubrimiento
}

const MSG: Record<string, string> = {
  fuera_de_plazo: 'Fuera de plazo: el Ministerio ya no acepta esta acción (o todavía no la habilitó).',
  campo_obligatorio: 'Falta completar un campo obligatorio',
  numero_invalido: 'El número tiene que ser mayor que cero',
  opcion_invalida: 'Elegí una opción de la lista',
  archivo_ajeno: 'Volvé a cargar la imagen',
  tipo_archivo: 'Ese tipo de archivo no se puede subir',
  fuera_de_competencia: 'La Dirección participa de forma honorífica: no entrega ni vota.',
  voto_propio: 'No podés votar tu propia entrega.',
  voto_misma_casa: 'No se puede votar a la propia casa.',
  entrega_invalida: 'Esa entrega ya no está disponible.',
  ya_aprobada: 'Tu misión secreta ya fue aprobada.',
  copa_sin_configurar: 'La Copa todavía no está instalada en la base (falta correr el SQL 04).',
  sin_permiso: 'No tenés permiso para hacer eso. Abrí la web con tu enlace personal.',
  pruebas_sin_finalizar: 'Primero hay que guardar y finalizar las tres pruebas presenciales.',
  falta_sql_15: 'Falta correr el SQL 15 (15-ceremonia.sql) en Supabase.',
  desactualizado: 'La pantalla estaba un paso atrás. Ya se actualizó: probá de nuevo.',
  sin_distinciones: 'No hay distinciones con resultados para presentar.', sin_presentar: 'Primero presentá la distinción.', sin_mas: 'No hay más distinciones en esa dirección.',
  duracion_invalida: 'La duración va de 3 a 60 segundos.', datos_invalidos: 'Revisá los datos de las distinciones.',
  faltan_puntos: 'Para finalizar la prueba hay que completar las cuatro casas (puede ser 0).',
  puntos_fuera_de_rango: 'Hay un puntaje fuera del máximo permitido.',
  falta_motivo: 'Escribí el motivo.',
  fechas_desordenadas: 'Las fechas tienen que ir en orden: desbloqueo, cierre, apertura y cierre de votación.',
  fecha_invalida: 'Hay una fecha inválida.',
  campos_invalidos: 'Revisá los campos del formulario (cada uno con nombre, y las listas con opciones).',
  prueba_automatica: 'Los puntos de esta prueba se cargan solos: se administran desde la pestaña de su misión.',
  puntos_invalidos: 'Puntaje inválido.', falta_destino: 'Elegí un profesor o una casa.',
};
export class CopaError extends Error { constructor(code: string, campo?: string) { super((MSG[code] || 'Algo falló. Probá de nuevo en un momento.') + (campo ? `: ${campo}.` : '')); } }

async function headers(code?: string) {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sb) { const { data } = await sb.auth.getSession(); if (data.session) h.Authorization = `Bearer ${data.session.access_token}`; }
  if (code) h['X-Claustro-Codigo'] = code;
  return h;
}
export async function call(endpoint: string, method: 'GET' | 'POST', code?: string, body?: unknown, query = '') {
  let res: Response;
  try { res = await fetch(endpoint + query, { method, headers: await headers(code), body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error('Sin conexión con el Claustro. Revisá internet y probá de nuevo.'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new CopaError(j.error || String(res.status), j.campo);
  return j;
}
export const fetchCopa = (code?: string, query = '') => call('/api/copa', 'GET', code, undefined, query) as Promise<CopaV>;
export const copaPost = (code: string | undefined, body: any) => call('/api/copa', 'POST', code, body);

/** Sube un archivo directo al depósito privado "copa" y devuelve la referencia para el formulario. */
export async function subirArchivo(code: string | undefined, blob: Blob, extra: Record<string, any>, original?: Blob) {
  const ok = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/webm'];
  const contentType = ok.includes(blob.type) ? blob.type : blob.type.startsWith('video/') ? 'video/mp4' : 'image/jpeg';
  const { path, token, original: permiso } = await copaPost(code, { accion: 'subir', contentType, original: !!original, ...extra });
  const aparte = subirOriginal(permiso, original);
  const { error } = await sb!.storage.from('copa').uploadToSignedUrl(path, token, blob, { contentType });
  if (error) throw new Error(/size|large|exceed/i.test(error.message) ? 'El archivo es demasiado pesado (máximo 50 MB).' : 'No se pudo subir el archivo. Probá de nuevo.');
  await aparte;
  return { path, type: contentType.startsWith('video/') ? 'video' : 'image', mime: contentType };
}

/* ── Fechas (siempre en hora de Argentina) ── */
const TZ = 'America/Argentina/Buenos_Aires';
export const fmtFecha = (s: string | number) => new Date(s).toLocaleString('es-AR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') + ' h';
export const fmtCorta = (s: string | number) => new Date(s).toLocaleString('es-AR', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', ' ·') + ' h';
export const fmtDia = (s: string | number) => new Date(s).toLocaleString('es-AR', { timeZone: TZ, day: 'numeric', month: 'long' });
/** Para inputs datetime-local en hora argentina. */
export const toLocalInput = (s: string) => new Date(Date.parse(s) - 3 * 3600e3).toISOString().slice(0, 16);
export const fromLocalInput = (v: string) => new Date(v + ':00-03:00').toISOString();
