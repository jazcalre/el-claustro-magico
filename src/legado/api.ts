// Cliente de El Legado Mágico: todo pasa por /api/legado (el servidor decide qué misiones se ven).

export interface MisionAbierta { n: number; bloqueada: false; revela_at: number; titulo: string; texto: string; puntos: number; imagen: string | null; completada: boolean }
export interface MisionBloqueada { n: number; bloqueada: true; revela_at: number }
export type MisionV = MisionAbierta | MisionBloqueada;
export interface Vista {
  server_now: number;
  alumno: { id: string; nombre: string; profesor: string; materia: string };
  asistencia: boolean; bienvenida: boolean;
  puntos: number; total: number;
  capa: { desbloqueada: boolean; reclamada: boolean };
  ceremonia: { at: number; lugar: string; info: string };
  misiones: MisionV[];
}
export interface AdminMision { n: number; titulo: string; texto: string; puntos: number; imagen: string | null; revela_at: string }
export interface AdminAlumno {
  id: string; nombre: string; profesor: string; materia: string; clave: string;
  asistencia_at: string | null; bienvenida_at: string | null; sombrero_respuesta: number | null; capa_reclamada_at: string | null;
  puntos: number; capa: boolean; progreso: { mision: number; por: 'auto' | 'directora'; at: string }[];
}
export interface AdminV { server_now: number; config: { ceremonia_at: string; ceremonia_lugar: string; ceremonia_info: string }; misiones: AdminMision[]; alumnos: AdminAlumno[] }

const MSG: Record<string, string> = {
  credencial: 'Este enlace no tiene la llave correcta. Pedile a la directora tu enlace personal.',
  sin_configurar: 'El Legado Mágico todavía no está preparado (falta correr 09-legado.sql en Supabase).',
  sin_permiso: 'Solo la directora puede hacer esto.',
  capa_bloqueada: 'La capa todavía está bloqueada.',
  fecha_invalida: 'Fecha inválida.',
  titulo: 'El título no puede quedar vacío.',
  texto: 'Las instrucciones no pueden quedar vacías.',
  imagen: 'Esa imagen no sirve (usá JPG o PNG, o una dirección https).',
  falta_confirmar: 'Escribí REINICIAR para confirmar.',
  sin_conexion: 'Sin conexión. Revisá internet y probá de nuevo.',
  falta_permiso_base: 'El servidor no tiene permiso sobre las tablas del Legado (revisá los grants de 09-legado.sql).',
  falta_configuracion: 'Falta configurar el servidor.',
};
export class LegadoError extends Error { code: string; constructor(code: string) { super(MSG[code] || 'Algo falló. Probá de nuevo en un momento.'); this.code = code; } }

export async function call(method: 'GET' | 'POST', h: Record<string, string>, query: string, body?: unknown) {
  let res: Response;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try { res = await fetch('/api/legado' + query, { method, headers: { 'Content-Type': 'application/json', ...h }, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: 'no-store' }); }
  catch { throw new LegadoError('sin_conexion'); }
  finally { clearTimeout(t); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new LegadoError(j.error || String(res.status));
  return j;
}

const kid = (alumno: string, clave: string) => ({ 'X-Legado-Clave': clave, _q: `?alumno=${encodeURIComponent(alumno)}` });
export function legadoGet(alumno: string, clave: string): Promise<Vista> { const { _q, ...h } = kid(alumno, clave); return call('GET', h, _q); }
export function legadoPost(alumno: string, clave: string, accion: 'asistencia' | 'sombrero' | 'capa', extra: Record<string, unknown> = {}): Promise<Vista> {
  const { _q, ...h } = kid(alumno, clave); return call('POST', h, _q, { accion, ...extra });
}

/* ── Fechas: siempre en hora de Argentina (Salta, UTC−3 sin horario de verano) ── */
export const TZ = 'America/Argentina/Salta';
export const fecha = (t: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-AR', { timeZone: TZ, ...o }).format(new Date(t));
export const diaLargo = (t: number) => fecha(t, { weekday: 'long', day: 'numeric', month: 'long' });
export const hora = (t: number) => fecha(t, { hour: '2-digit', minute: '2-digit', hour12: false });
/** Para <input type="datetime-local">: «2026-12-27T18:00» en hora de Argentina. */
export function toLocalInput(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t - 3 * 3600e3);
  return d.toISOString().slice(0, 16);
}
export const fromLocalInput = (v: string) => (v ? `${v}:00-03:00` : '');
