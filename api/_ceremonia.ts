// Ceremonia final: estado de la proyección (oficial y ensayo, cada uno en su fila), distinciones individuales y recuerdos.
// Las distinciones se CALCULAN de los resultados oficiales confirmados; no suman puntos ni se cargan a mano.
import type { SupabaseClient } from '@supabase/supabase-js';
import { randomInt } from 'node:crypto';
import { consolidar, ganadorFinal } from './_defensa.js';
import { Casa, CASAS, Cfg, compiten, conteo, Datos_, estadoDe, movimientos, ProfRow } from './_copa.js';
import { fotosDelAlbum } from './_album.js';
import { nota } from './_timos.js';
import type { Resultado as ResQ } from './_snitch.js';

/* ════ Estado ════ */
export type Modo = 'oficial' | 'ensayo';
export const ESCENAS = ['bienvenida', 'recuerdos', 'custodia', 'distinciones', 'cuenta', 'revelacion', 'campeon'] as const;
export type Escena = typeof ESCENAS[number];
/** Las que esperan a que terminen las tres pruebas presenciales. */
export const RESERVADAS: Escena[] = ['distinciones', 'cuenta', 'revelacion', 'campeon'];
export interface Recuerdos { seg: number; base: number; desde: number | null; pausada: boolean }
export interface Ganador { id: string; nombre: string; label: string; casa: Casa | null }
export interface Revelada { ganadores: Ganador[]; dato: string }
export interface Estado {
  modo: Modo; clave: string; activo: boolean; escena: Escena; escena_at: string; cuenta_seg: number; sonido: boolean; recuerdos: Recuerdos; galeria_at: string | null;
  distinciones: Def[] | null; distincion: string | null; reveladas: Record<string, Revelada>; omitidas: string[]; pulso: number; semilla: number;
  visto_at: string | null; precarga: string | null; version: number;
  sinTabla?: boolean;   // todavía no se corrió 15-ceremonia.sql: funciona solo la ceremonia de antes
}
const sinTabla = (e: any) => /does not exist|schema cache|Could not find the table/i.test(String(e?.message));

export async function leerEstado(sb: SupabaseClient, modo: Modo, cfg: Cfg): Promise<Estado | null> {
  const { data, error } = await sb.from('ceremonia_estado').select('*').eq('modo', modo).maybeSingle();
  if (error && !sinTabla(error)) throw error;
  if (data) return data as Estado;
  if (modo === 'ensayo') return null;
  return {
    modo, clave: '', activo: true, escena: cfg.escena as Escena, escena_at: cfg.escena_at, cuenta_seg: cfg.cuenta_seg, sonido: cfg.sonido, recuerdos: { seg: 6, base: 0, desde: null, pausada: false }, galeria_at: null,
    distinciones: null, distincion: null, reveladas: {}, omitidas: [], pulso: 0, semilla: 1, visto_at: cfg.proyector_visto_at, precarga: null, version: 0, sinTabla: true,
  };
}
/** Guarda solo si nadie cambió la ceremonia mientras tanto. */
export async function guardarEstado(sb: SupabaseClient, e: Estado, row: Partial<Estado>): Promise<boolean> {
  const updated_at = new Date().toISOString();
  if (e.sinTabla) { const { error } = await sb.from('copa_config').update({ ...row, updated_at }).eq('id', 1); if (error) throw error; return true; }
  const { data, error } = await sb.from('ceremonia_estado').update({ ...row, version: e.version + 1, updated_at }).eq('modo', e.modo).eq('version', e.version).select('modo');
  if (error) throw error;
  return !!data?.length;
}
/** Aviso instantáneo sin datos: cada pantalla vuelve a consultar. Si falla, lo cubre el sondeo. */
export async function avisar(sb: SupabaseClient) {
  try {
    const ch: any = (sb as any).channel?.('claustro-ceremonia');
    if (ch?.httpSend) await ch.httpSend('cambio', { t: Date.now() }, { timeout: 1200 });
    if (ch) (sb as any).removeChannel?.(ch);
  } catch { /* sin tiempo real */ }
}

/* ── Recuerdos: la foto en pantalla sale del reloj del servidor, así el proyector y el celular ven la misma ── */
export const fotoEn = (r: Recuerdos, now: number) => (r.pausada || !r.desde ? r.base : r.base + Math.max(0, Math.floor((now - r.desde) / (r.seg * 1000))));
export function moverRecuerdos(r: Recuerdos, orden: string, now: number, seg?: number): Recuerdos | null {
  const i = fotoEn(r, now);
  if (orden === 'pausar') return { ...r, base: i, desde: null, pausada: true };
  if (orden === 'reanudar') return { ...r, base: i, desde: now, pausada: false };
  if (orden === 'siguiente' || orden === 'anterior') return { ...r, base: i + (orden === 'siguiente' ? 1 : -1), desde: r.pausada ? null : now };
  if (orden === 'duracion') return seg && Number.isInteger(seg) && seg >= 3 && seg <= 60 ? { ...r, seg, base: i, desde: r.pausada ? null : now } : null;
  return null;
}

/**
 * Fotografías del álbum «El Claustro Mágico» de Google Fotos, de la más vieja a la más nueva. Los videos no entran.
 * El álbum decide cuáles son; la imagen sale del archivo privado del Claustro, que no depende de los links de una hora de Google.
 * Mientras el álbum no tenga nada registrado, se usan las del Diario Encantado.
 */
export async function galeria(sb: SupabaseClient): Promise<{ fuente: 'album' | 'diario'; pendientes: number; fotos: { id: string; src: string }[] }> {
  const al = await fotosDelAlbum(sb);
  if (al) return { fuente: 'album', ...al };
  const { data, error } = await sb.from('publicaciones').select('id,media,created_at').order('created_at', { ascending: false }).limit(300);
  if (error) throw error;
  const fotos = (data || []).reverse().flatMap((p: any) => ((p.media || []) as { type: string; path: string }[]).map((m, i) => ({ id: `${p.id}:${i}`, type: m.type, path: m.path }))).filter(m => m.type === 'image');
  return { fuente: 'diario', pendientes: 0, fotos: await firmar(sb, 'diario', fotos.map(f => ({ id: f.id, path: f.path }))) };
}
async function firmar(sb: SupabaseClient, bucket: string, l: { id: string; path: string }[]) {
  if (!l.length) return [];
  const { data, error } = await sb.storage.from(bucket).createSignedUrls(l.map(x => x.path), 6 * 3600);
  if (error) throw error;
  const url = new Map((data || []).filter((s: any) => s.signedUrl && s.path).map((s: any) => [s.path, s.signedUrl as string]));
  return l.filter(x => url.has(x.path)).map(x => ({ id: x.id, src: url.get(x.path)! }));
}
/** Cromos de quienes compiten. Animado = GIF: el panel guarda cualquier otro formato como imagen fija. */
export async function cromos(sb: SupabaseClient) {
  const { data, error } = await sb.from('profesores').select('id,name,house,honorario,cromo_path').order('slot');
  if (error) throw error;
  const ps = ((data || []) as any[]).filter(p => !p.honorario && p.house);
  const f = await firmar(sb, 'retratos', ps.filter(p => p.cromo_path).map(p => ({ id: p.id, path: p.cromo_path })));
  return ps.map(p => ({ id: p.id as string, nombre: p.name as string, src: f.find(x => x.id === p.id)?.src || null, animado: /\.gif$/i.test(p.cromo_path || '') }));
}

/* ════ Distinciones ════ */
export interface Def { id: string; titulo: string; descripcion: string; activa: boolean; sin?: string[]; ids?: string[]; motivo?: string }
export const DISTINCIONES: Def[] = [
  { id: 'vuelo', titulo: 'Maestro del vuelo', descripcion: 'A quien persiguió y atrapó más Snitches doradas en el Torneo de Quidditch.', activa: true },
  { id: 'academica', titulo: 'Excelencia académica', descripcion: 'A la calificación más alta del Examen extraordinario de los TIMOS.', activa: true },
  { id: 'protector', titulo: 'Protector del Claustro', descripcion: 'A quien defendió el Claustro con mayor poder mágico frente a las Artes Oscuras.', activa: true },
  { id: 'cronista', titulo: 'Cronista mágico', descripcion: 'A quien más votos conquistó con sus creaciones en las misiones del Diario Encantado.', activa: true },
  { id: 'anio', titulo: 'Profesor del año', descripcion: 'El mayor reconocimiento del Claustro: a quien más aportó, por mérito propio, a la gloria de su casa.', activa: true },
  { id: 'especial', titulo: 'Mención especial de la Dirección', descripcion: 'Un reconocimiento que ningún hechizo puede medir.', activa: false, ids: [], motivo: '' },
];
/** Configuración guardada, completada con lo que falte. */
export function definiciones(e: Pick<Estado, 'distinciones'>): Def[] {
  const g = (Array.isArray(e.distinciones) ? e.distinciones : []).filter(x => DISTINCIONES.some(d => d.id === x.id));
  return [...g.map(x => ({ ...DISTINCIONES.find(d => d.id === x.id)!, ...x })), ...DISTINCIONES.filter(d => !g.some(x => x.id === d.id))];
}
export function limpiarDefs(raw: any, profIds: string[]): Def[] | null {
  if (!Array.isArray(raw)) return null;
  const ids = (v: any) => (Array.isArray(v) ? v : []).map(String).filter((x: string) => profIds.includes(x));
  const out: Def[] = [];
  for (const x of raw) {
    const b = DISTINCIONES.find(d => d.id === x?.id);
    if (!b || out.some(o => o.id === b.id)) return null;
    const def: Def = { id: b.id, titulo: String(x.titulo || '').trim().slice(0, 60) || b.titulo, descripcion: String(x.descripcion || '').trim().slice(0, 200) || b.descripcion, activa: !!x.activa };
    if (b.id === 'especial') { def.ids = ids(x.ids); def.motivo = String(x.motivo || '').trim().slice(0, 120); } else if (ids(x.sin).length) def.sin = ids(x.sin);
    out.push(def);
  }
  return out;
}

export interface Resultados { quidditch: ResQ | null; timos: { filas: { id: string; puesto: number; puntos: number; aciertos: number }[]; total: number; ganador: string | null } | null }
/** Resultados individuales de las pruebas oficiales ya confirmadas. Los ensayos nunca se leen. */
export async function leerResultados(sb: SupabaseClient): Promise<Resultados> {
  const [q, c] = await Promise.all([
    sb.from('quidditch_partidas').select('resultado,confirmada_at').eq('tipo', 'oficial').eq('estado', 'finalizada'),
    sb.from('timos_config').select('oficial_id').eq('id', 1).maybeSingle(),
  ]);
  for (const r of [q, c]) if (r.error && !sinTabla(r.error)) throw r.error;
  const of = (c.data as any)?.oficial_id;
  const t = of ? await sb.from('timos_partidas').select('tipo,resultado,preguntas,ganador,confirmada_at').eq('id', of).maybeSingle() : null;
  if (t?.error) throw t.error;
  const x = t?.data as any;
  return {
    quidditch: ((q.data || []) as any[]).find(p => p.confirmada_at)?.resultado || null,
    timos: x?.confirmada_at && x.tipo === 'oficial' && x.resultado?.filas ? { filas: x.resultado.filas, total: (x.preguntas || []).filter((p: any) => !p.entre).length, ganador: x.ganador } : null,
  };
}

const n = (v: number, uno: string, varios: string) => `${v} ${v === 1 ? uno : varios}`;
const miles = (v: number) => String(v).replace(/\B(?=(\d{3})+$)/g, '.');
const TIPO: Record<string, string> = { entrega: 'misiones completadas', voto: 'votos emitidos', recibido: 'votos recibidos', gana: 'votaciones ganadas', secreta: 'misión secreta', ajuste: 'ajustes', umbral: 'Umbral', buho: 'Búho Ministerial', defensa: 'Defensa', cromo: 'Cromos Perdidos', timos: 'TIMOS', quidditch: 'Quidditch' };

/** Aporte individual: movimientos con nombre propio, más los puntos que TIMOS y Quidditch le dieron a la casa por el triunfo de UN profesor. */
export function aportes(d: Datos_, r: Resultados, now: number) {
  const out: Record<string, { total: number; por: Record<string, number> }> = {};
  const sumar = (id: string, tipo: string, pts: number) => { const a = (out[id] ||= { total: 0, por: {} }); a.total += pts; a.por[tipo] = (a.por[tipo] || 0) + pts; };
  const elig = compiten(d);
  // Las runas son un logro de toda la casa: no se le adjudican a nadie.
  const q = r.quidditch?.ganador ? r.quidditch.ranking.find(f => f.id === r.quidditch!.ganador) : undefined;
  const autor: Record<string, [string | null | undefined, string]> = { p3: [r.timos?.ganador, 'timos'], p2: [q?.tipo === 'prof' ? q.prof : null, 'quidditch'] };
  for (const m of movimientos(d, now)) {
    if (m.prof) { if (elig.some(p => p.id === m.prof)) sumar(m.prof, m.tipo, m.puntos); continue; }
    const [, pres] = /^pres:(\w+):/.exec(m.clave) || [], [id, tipo] = autor[pres || ''] || [];
    const p = id ? elig.find(x => x.id === id) : undefined;
    if (p && p.house === m.casa) sumar(p.id, tipo!, m.puntos);
  }
  return out;
}

export interface Calculada { ids: string[]; dato: string; detalle?: string; falta?: string }
/** Quién gana cada distinción. `detalle` es solo para la Dirección. */
export function calcular(d: Datos_, r: Resultados, now: number): Record<string, Calculada> {
  const elig = compiten(d), es = (id: string | undefined) => elig.some(p => p.id === id);
  const nada = (falta: string): Calculada => ({ ids: [], dato: '', falta });
  const tope = (l: { id: string; v: number }[]) => { const max = Math.max(0, ...l.map(x => x.v)); return { max, ids: max > 0 ? l.filter(x => x.v === max).map(x => x.id) : [] }; };
  const out: Record<string, Calculada> = {};

  if (!r.quidditch) out.vuelo = nada('El Torneo de Quidditch todavía no tiene un resultado confirmado.');
  else {
    const { max, ids } = tope(r.quidditch.ranking.filter(f => f.tipo === 'prof' && es(f.prof)).map(f => ({ id: f.prof!, v: f.capturas })));
    out.vuelo = ids.length ? { ids, dato: `${n(max, 'Snitch capturada', 'Snitches capturadas')}` } : nada('Ningún profesor en competencia atrapó una Snitch.');
  }

  if (!r.timos) out.academica = nada('El Examen de los TIMOS todavía no tiene un resultado confirmado.');
  else {
    const f = r.timos.filas.filter(x => es(x.id) && x.puntos > 0), min = Math.min(...f.map(x => x.puesto)), top = f.filter(x => x.puesto === min);
    out.academica = top.length ? { ids: top.map(x => x.id), dato: `${top[0].aciertos} de ${r.timos.total} aciertos · ${nota(top[0].aciertos, r.timos.total)}`, detalle: `${miles(top[0].puntos)} puntos de examen` } : nada('Nadie sumó puntos en el examen.');
  }

  const of = d.defensa?.partidas.find(p => p.id === d.defensa!.oficial_id && p.estado === 'finalizada' && p.resultado);
  const filas = (of?.resultado?.ranking || []).filter(f => f.tipo === 'prof' && f.pm > 0 && es(f.id.slice(2)));
  if (!of) out.protector = nada('La misión Defensa contra las Artes Oscuras no tiene una partida oficial terminada.');
  else if (!filas.length) out.protector = nada('Ningún profesor en competencia sumó poder mágico.');
  else {
    // Vale el ganador oficial (con su desempate, si hubo). Si ganó un mago visitante, el mejor profesor del ranking.
    const g = ganadorFinal(d.defensa!.oficial_id, d.defensa!.partidas), propio = filas.find(f => f.id === g?.id);
    const ids = propio ? [propio.id] : consolidar(filas).honores.maestro;
    out.protector = { ids: ids.map(x => x.slice(2)), dato: `${miles(filas.find(f => f.id === ids[0])!.pm)} de poder mágico` };
  }

  const votos = new Map<string, number>(); let cerradas = 0;
  for (const m of d.misiones) {
    if (!m.activa || estadoDe(m, now) !== 'finalizada') continue;
    cerradas++;
    const c = conteo(d, m);
    for (const [e, v] of c.votos) { const p = c.validas.get(e)!.prof; votos.set(p, (votos.get(p) || 0) + v); }
  }
  const v = tope([...votos].filter(([id]) => es(id)).map(([id, x]) => ({ id, v: x })));
  out.cronista = v.ids.length ? { ids: v.ids, dato: n(v.max, 'voto recibido', 'votos recibidos'), detalle: `En ${n(cerradas, 'misión finalizada', 'misiones finalizadas')}` } : nada('Todavía no hay votos en misiones finalizadas.');

  const ap = aportes(d, r, now), a = tope(Object.entries(ap).map(([id, x]) => ({ id, v: x.total })));
  // En pantalla no va el número: sería un anticipo del reloj de su casa.
  out.anio = a.ids.length ? { ids: a.ids, dato: 'El mayor aporte individual de toda la competición', detalle: `${a.max} puntos: ${Object.entries(ap[a.ids[0]].por).sort((x, y) => y[1] - x[1]).map(([k, x]) => `${TIPO[k] || k} ${x}`).join(', ')}` } : nada('Todavía no hay puntos individuales.');
  return out;
}

const ganador = (profs: ProfRow[], id: string): Ganador[] => { const p = profs.find(x => x.id === id); return p ? [{ id: p.id, nombre: p.name, label: p.label, casa: p.house }] : []; };
export interface Lista { id: string; titulo: string; descripcion: string; activa: boolean; empatados: Ganador[]; ganadores: Ganador[]; dato: string; detalle?: string; falta?: string }
/** Las distinciones configuradas con su resultado oficial. */
export function listaOficial(e: Estado, d: Datos_, r: Resultados, now: number): Lista[] {
  const c = calcular(d, r, now);
  return definiciones(e).map(x => {
    const y: Calculada = x.id === 'especial' ? { ids: x.ids || [], dato: x.motivo || '', falta: x.ids?.length ? undefined : 'Elegí a quién reconocer.' } : c[x.id];
    const elegidos = y.ids.filter(i => !x.sin?.includes(i));
    const de = (l: string[]) => l.flatMap(i => ganador(d.profs, i));
    return { id: x.id, titulo: x.titulo, descripcion: x.descripcion, activa: x.activa, empatados: de(y.ids), ganadores: de(elegidos.length ? elegidos : y.ids), dato: y.dato, detalle: y.detalle, falta: y.falta };
  });
}

/* ── Ensayo: ganadores y puntajes inventados, sin mirar ningún resultado ── */
function azar(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const FICTICIO: Record<string, string> = { vuelo: '17 Snitches capturadas', academica: '28 de 30 aciertos · Extraordinario', protector: '1.240 de poder mágico', cronista: '23 votos recibidos', anio: 'El mayor aporte individual de toda la competición', especial: 'Por su magia fuera de todo reglamento' };
export function listaEnsayo(e: Estado, oficial: Pick<Estado, 'distinciones'>, profs: ProfRow[]): Lista[] {
  const l = profs.filter(p => !p.honorario && p.house).sort((a, b) => azar(`${e.semilla}:${a.id}`) - azar(`${e.semilla}:${b.id}`));
  return definiciones(oficial).map((x, i) => { const g = l.length ? ganador(profs, l[i % l.length].id) : []; return { id: x.id, titulo: x.titulo, descripcion: x.descripcion, activa: x.activa, empatados: g, ganadores: g, dato: FICTICIO[x.id], falta: g.length ? undefined : 'No hay profesores con casa asignada.' }; });
}
export function casasEnsayo(e: Estado, profs: ProfRow[]) {
  const orden = [...CASAS].sort((a, b) => azar(`${e.semilla}:c:${a}`) - azar(`${e.semilla}:c:${b}`));
  const casas = Object.fromEntries(orden.map((c, i) => [c, [300, 265, 240, 205][i] + Math.floor(azar(`${e.semilla}:v:${c}`) * 25)])) as Record<Casa, number>;
  const integra = profs.filter(p => !p.honorario && p.house === orden[0]);
  return { casas, campeon: { casas: [orden[0]], puntos: casas[orden[0]], empate: false, profes: integra.map(p => p.id) } };
}
export const nuevaSemilla = () => randomInt(1, 1_000_000);

/** Las que se presentan, en orden: activas, con resultado y sin omitir. */
export const enCartel = (l: Lista[], omitidas: string[]) => l.filter(x => x.activa && x.ganadores.length && !omitidas.includes(x.id));
