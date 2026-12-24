// Examen extraordinario de los TIMOS (Prueba II del Torneo): reglas puras + servidor. Ver supabase/13-timos.sql.
//
// No es una ruta propia (Vercel Hobby permite 12 funciones): entra por /api/ceremonia?timos=1.
//
//  GET  (profesor)                    → su pantalla. La solución viaja recién cuando la pregunta se cerró; las preguntas futuras, nunca.
//  POST { accion:'listo' | 'responder' }
//  POST { accion:'pantalla' }         → registra un televisor y le da un código · GET ?pantalla=ID → lo que se proyecta.
//  GET  ?admin=1[&banco=1] · POST Dirección: habilitar | config | excluir | ensayo | ensayo_cerrar | iniciar | avanzar | cerrar |
//       desempate | confirmar | cancelar | anular | vincular | desvincular | pregunta_* | mover | subir | imagen | portada
//
//  El estado vive en una sola fila (timos_partidas) y cada avance exige la versión que se estaba viendo: un doble toque no saltea nada.
//  El cierre de cada pregunta y todos los puntajes se DERIVAN de las respuestas y de la hora del servidor: no hay procesos en segundo plano.
import type { SupabaseClient } from '@supabase/supabase-js';
import { randomInt, randomUUID } from 'node:crypto';
import { whoIs } from './_lib.js';
import { quidditchEnPantalla } from './_quidditch.js';
import { Casa, CASAS, cargar as cargarCopa, movimientos } from './_copa.js';

/* ════ Reglas ════ */
export const PREVIA_MS = 3500;     // «preparen sus varitas»: con este margen todos ven abrir la pregunta a la vez
export const GRACIA_MS = 800;      // lo que puede tardar en llegar un toque hecho dentro del tiempo
export const TODOS_MS = 800;       // respiro para ver encenderse el último retrato antes de revelar
const CONECTADO_MS = 12_000;
const VELOZ_MIN = 15;

export const MATERIAS = [
  { id: 'magia', nombre: 'Artes mágicas', sub: 'Harry Potter' },
  { id: 'farandula', nombre: 'Estudios muggles', sub: 'Farándula argentina' },
  { id: 'deportes', nombre: 'Deportes muggles', sub: 'Deportes argentinos' },
  { id: 'historia', nombre: 'Historia del mundo muggle', sub: 'Nostalgia de los años 90 y 2000' },
  { id: 'universal', nombre: 'Sabiduría universal', sub: 'Cultura general' },
  { id: 'secretos', nombre: 'Secretos del Claustro', sub: 'Los profesores y esta noche' },
] as const;
type Materia = typeof MATERIAS[number]['id'];
const mat = (id: string) => MATERIAS.find(m => m.id === id)!;
const matN = (id: string) => MATERIAS.findIndex(m => m.id === id);

export const TITULOS: { k: string; titulo: string; lema: string; materia?: Materia }[] = [
  { k: 'veloz', titulo: 'El hechicero más veloz', lema: 'El menor tiempo promedio en respuestas correctas' },
  { k: 'farandulero', titulo: 'El más farandulero', lema: 'La mejor puntuación en Estudios muggles', materia: 'farandula' },
  { k: 'deportivo', titulo: 'El muggle deportivo', lema: 'La mejor puntuación en Deportes muggles', materia: 'deportes' },
  { k: 'nostalgico', titulo: 'El nostálgico', lema: 'La mejor puntuación en Historia del mundo muggle', materia: 'historia' },
  { k: 'enciclopedia', titulo: 'La enciclopedia humana', lema: 'La mejor puntuación en Sabiduría universal', materia: 'universal' },
  { k: 'potterhead', titulo: 'El verdadero Potterhead', lema: 'La mejor puntuación en Artes mágicas', materia: 'magia' },
  { k: 'guardian', titulo: 'El guardián de los secretos', lema: 'La mejor puntuación en Secretos del Claustro', materia: 'secretos' },
  { k: 'inquebrantable', titulo: 'El inquebrantable', lema: 'La mayor racha de respuestas correctas' },
];

export interface Jug { id: string; nombre: string; label: string; casa: Casa | null; sil: number; ficticio?: boolean }
export interface Preg { id: string; materia: Materia; enunciado: string; opciones: string[]; correcta: number; imagen: string | null; entre?: string[] }
export interface Lanzada { abre: number; cierra: number; cerrada?: number }
export interface Partida {
  id: string; tipo: 'oficial' | 'ensayo'; estado: 'sala' | 'en_curso' | 'finalizada' | 'cancelada';
  fase: 'sala' | 'portada' | 'pregunta' | 'fin' | 'honores' | 'ranking' | 'puntos'; indice: number; paso: number; version: number;
  convocados: { reales?: string[]; simulados?: number }; participantes: Jug[] | null; preguntas: Preg[] | null; lanzadas: Record<string, Lanzada>;
  ganador: string | null; casa_ganadora: Casa | null; puntos: number; confirmada_at: string | null; created_at: string;
}
export interface Resp { indice: number; jugador: string; opcion: number; at: number; ms: number }

export const puntaje = (ms: number, dur: number) => 500 + Math.round(500 * (1 - Math.min(Math.max(ms, 0), dur) / dur));
const durDe = (l: Lanzada) => l.cierra - l.abre;
const deben = (p: Partida, i: number) => p.preguntas![i].entre || p.participantes!.map(j => j.id);

/** Los participantes ficticios contestan solos, siempre igual para la misma partida (no se guardan: se calculan). */
function azar(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function ficticia(p: Partida, i: number, j: string): Resp | null {
  const l = p.lanzadas[i], q = p.preguntas![i], r = (k: string) => azar(`${p.id}:${i}:${j}:${k}`);
  if (r('duerme') < 0.03) return null;
  const sabe = r('sabe') < 0.5 + 0.4 * azar(`${p.id}:${j}`);
  const ms = Math.round(durDe(l) * (0.12 + 0.6 * r('ms')));
  return { indice: i, jugador: j, opcion: sabe ? q.correcta : (q.correcta + 1 + Math.floor(r('cual') * 3)) % 4, at: l.abre + ms, ms };
}

/** Respuestas válidas de una pregunta hasta ahora (una por jugador; nada posterior al cierre anticipado). */
export function respuestasDe(p: Partida, i: number, todas: Resp[], manuales: Set<string>, now: number): Resp[] {
  const l = p.lanzadas[i];
  if (!l) return [];
  return deben(p, i).flatMap(id => {
    const fic = p.participantes!.find(j => j.id === id)?.ficticio && !manuales.has(id);
    const r = fic ? ficticia(p, i, id) : todas.find(x => x.indice === i && x.jugador === id);
    return r && r.at <= now && r.at <= (l.cerrada ?? Infinity) ? [r] : [];
  });
}
/** Momento en que se cierra: a mano, cuando contestaron todos o al agotarse el tiempo. null = sigue abierta. */
export function cierre(p: Partida, i: number, rs: Resp[], now: number): number | null {
  const l = p.lanzadas[i];
  if (!l) return null;
  const n = deben(p, i).length;
  const t = Math.min(l.cerrada ?? Infinity, l.cierra + GRACIA_MS, n && rs.length >= n ? Math.max(...rs.map(r => r.at)) + TODOS_MS : Infinity);
  return t <= now ? t : null;
}

export interface Parcial { aciertos: number; total: number; puntos: number; tiempo: number }
export interface Stat extends Jug { puntos: number; aciertos: number; errores: number; sin: number; tiempo: number; promedio: number | null; racha: number; materias: Partial<Record<Materia, Parcial>> }
export type Juego = { p: Partida; todas: Resp[]; manuales: Set<string>; now: number };

/** Estadísticas de cada participante con las preguntas ya cerradas (los desempates no suman). */
export function estadisticas({ p, todas, manuales, now }: Juego): Stat[] {
  const st = (p.participantes || []).map((j): Stat & { va: number } => ({ ...j, puntos: 0, aciertos: 0, errores: 0, sin: 0, tiempo: 0, promedio: null, racha: 0, materias: {}, va: 0 }));
  (p.preguntas || []).forEach((q, i) => {
    if (q.entre || !p.lanzadas[i]) return;
    const rs = respuestasDe(p, i, todas, manuales, now);
    if (cierre(p, i, rs, now) === null) return;
    for (const s of st) {
      const m = (s.materias[q.materia] ||= { aciertos: 0, total: 0, puntos: 0, tiempo: 0 });
      const r = rs.find(x => x.jugador === s.id);
      m.total++;
      if (r && r.opcion === q.correcta) {
        const pts = puntaje(r.ms, durDe(p.lanzadas[i]));
        s.aciertos++; s.puntos += pts; s.tiempo += r.ms; m.aciertos++; m.puntos += pts; m.tiempo += r.ms; s.racha = Math.max(s.racha, ++s.va);
      } else { s.va = 0; if (r) s.errores++; else s.sin++; }
    }
  });
  return st.map(({ va, ...s }) => ({ ...s, promedio: s.aciertos ? s.tiempo / s.aciertos : null }));
}
const mejorQue = (a: Omit<Parcial, 'total'>, b: Omit<Parcial, 'total'>) => b.puntos - a.puntos || b.aciertos - a.aciertos || a.tiempo - b.tiempo;

/** Ranking: puntos, aciertos, menor tiempo y, si sigue el empate en la cima, la pregunta de desempate. */
export function clasificar(g: Juego) {
  const st = estadisticas(g).sort(mejorQue);
  const filas = st.map(s => ({ ...s, puesto: 1 + st.filter(o => mejorQue(o, s) < 0).length }));
  let punta = filas.filter(f => f.puesto === 1 && f.puntos > 0).map(f => f.id);
  if (punta.length > 1) {
    const grupo = punta;
    (g.p.preguntas || []).forEach((q, i) => {
      if (!q.entre || punta.length < 2) return;
      const rs = respuestasDe(g.p, i, g.todas, g.manuales, g.now);
      if (cierre(g.p, i, rs, g.now) === null) return;
      const bien = rs.filter(r => r.opcion === q.correcta && punta.includes(r.jugador));
      if (bien.length) { const min = Math.min(...bien.map(r => r.ms)); punta = bien.filter(r => r.ms === min).map(r => r.jugador); }
    });
    if (punta.length === 1) { for (const f of filas) if (grupo.includes(f.id) && f.id !== punta[0]) f.puesto = 2; filas.sort((a, b) => a.puesto - b.puesto); }
  }
  return { filas, ganador: punta.length === 1 ? punta[0] : null, empate: punta.length > 1 ? punta : null };
}

const seg = (ms: number) => (ms / 1000).toFixed(2).replace('.', ',') + ' s';
const de = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const miles = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
/** Un reconocimiento: si el empate persiste después de puntos, aciertos y velocidad, lo comparten. */
export function honor(g: Juego, k: string): { ids: string[]; dato: string } {
  const t = TITULOS.find(x => x.k === k)!;
  const st = estadisticas(g);
  const total = (g.p.preguntas || []).filter(q => !q.entre).length;
  if (k === 'veloz') {
    // Con las cinco preguntas del ensayo, el mínimo baja a la mitad para poder ver la pantalla.
    const min = g.p.tipo === 'ensayo' ? Math.ceil(total / 2) : VELOZ_MIN;
    const c = st.filter(s => s.aciertos >= min && s.promedio !== null);
    if (!c.length) return { ids: [], dato: `Nadie llegó a las ${min} respuestas correctas necesarias` };
    const v = Math.min(...c.map(s => s.promedio!));
    return { ids: c.filter(s => s.promedio === v).map(s => s.id), dato: `${seg(v)} de promedio por respuesta correcta` };
  }
  if (k === 'inquebrantable') {
    const v = Math.max(0, ...st.map(s => s.racha));
    return v ? { ids: st.filter(s => s.racha === v).map(s => s.id), dato: `${de(v, 'respuesta correcta', 'respuestas correctas')} consecutiva${v === 1 ? '' : 's'}` } : { ids: [], dato: 'Nadie acertó ninguna pregunta' };
  }
  const hay = (g.p.preguntas || []).some(q => !q.entre && q.materia === t.materia);
  // El ensayo tiene una materia menos: en esa pantalla se usa el total, solo para poder verla.
  const par = (s: Stat): Parcial => (hay || g.p.tipo !== 'ensayo' ? s.materias[t.materia!] || { aciertos: 0, total: 0, puntos: 0, tiempo: 0 } : { aciertos: s.aciertos, total, puntos: s.puntos, tiempo: s.tiempo });
  const c = st.filter(s => par(s).puntos > 0).sort((a, b) => mejorQue(par(a), par(b)));
  if (!c.length) return { ids: [], dato: 'Nadie sumó puntos en esta materia' };
  const top = par(c[0]);
  return { ids: c.filter(s => mejorQue(par(s), top) === 0).map(s => s.id), dato: `${top.aciertos} de ${top.total} aciertos · ${miles(top.puntos)} puntos de examen` };
}

const NOTAS: [number, string][] = [[26, 'Extraordinario'], [20, 'Supera las expectativas'], [16, 'Aceptable'], [10, 'Insatisfactorio'], [6, 'Desastroso'], [0, 'Troll']];
/** La escala es sobre 30 preguntas; si el examen tiene otra cantidad, se lleva a la proporción equivalente. */
export function nota(aciertos: number, total: number) {
  const n = total === 30 || !total ? aciertos : Math.round((aciertos * 30) / total);
  return NOTAS.find(([m]) => n >= m)![1];
}

/* ════ Datos ════ */
interface Prof { id: string; name: string; label: string; house: Casa | null; honorario: boolean; silhouette: number; selfie_path?: string | null; cromo_path?: string | null; avatar?: string | null; cromo_focus?: any }
interface Cfg { habilitada_at: string | null; duracion_seg: number; puntos: number; excluidos: string[]; portadas: Record<string, string>; ensayo_id: string | null; oficial_id: string | null }
interface Pantalla { id: string; codigo: string; vinculada_at: string | null; visto_at: string; precarga: string | null; created_at: string }
interface Pres { jugador: string; listo: boolean; visto_at: string }
interface D { cfg: Cfg; profs: Prof[]; ensayo: Partida | null; oficial: Partida | null }
interface Sala { todas: Resp[]; pres: Pres[] }

const ok = (json: any) => ({ status: 200, json });
const bad = (error: string, status = 400) => ({ status, json: { error } });
const faltaTabla = (e: any) => /does not exist|schema cache|Could not find the table/i.test(String(e?.message));
const T = (s: string) => Date.parse(s);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const uno = async <X>(q: PromiseLike<{ data: any; error: any }>): Promise<X> => { const { data, error } = await q; if (error) throw error; return data as X; };

async function cargar(sb: SupabaseClient): Promise<D | null> {
  const [c, pr, pa] = await Promise.all([
    sb.from('timos_config').select('*').eq('id', 1).maybeSingle(),
    sb.from('profesores').select('id,name,label,house,honorario,silhouette,selfie_path,cromo_path,avatar,cromo_focus').order('slot'),
    sb.from('timos_partidas').select('*').neq('estado', 'cancelada'),
  ]);
  if (c.error) { if (faltaTabla(c.error)) return null; throw c.error; }
  if (pr.error || pa.error) throw pr.error || pa.error;
  if (!c.data) return null;
  const cfg = c.data as Cfg;
  const por = (id: string | null) => ((pa.data || []) as Partida[]).find(p => p.id === id) || null;
  return { cfg, profs: (pr.data || []) as Prof[], ensayo: por(cfg.ensayo_id), oficial: por(cfg.oficial_id) };
}
async function cargarSala(sb: SupabaseClient, p: Partida | null): Promise<Sala> {
  if (!p) return { todas: [], pres: [] };
  const [r, e] = await Promise.all([
    sb.from('timos_respuestas').select('indice,jugador,opcion,at,ms').eq('partida', p.id),
    sb.from('timos_presencia').select('jugador,listo,visto_at').eq('partida', p.id),
  ]);
  if (r.error || e.error) throw r.error || e.error;
  return { todas: (r.data || []).map((x: any) => ({ ...x, at: T(x.at) })), pres: (e.data || []) as Pres[] };
}
const juego = (p: Partida, s: Sala, now: number): Juego => ({ p, todas: s.todas, manuales: new Set(s.pres.map(x => x.jugador)), now });

const jugProf = (p: Prof): Jug => ({ id: p.id, nombre: p.name, label: p.label, casa: p.house, sil: p.silhouette });
const FICTICIOS = ['Merlina', 'Ignatius', 'Petronila', 'Barnabás', 'Ofelia', 'Casimiro', 'Griselda', 'Teodoro', 'Eudora'];
const jugFic = (n: number): Jug => ({ id: `s${n + 1}`, nombre: FICTICIOS[n], label: 'Participante ficticio', casa: CASAS[n % 4], sil: n, ficticio: true });
const compite = (p: Prof) => !p.honorario && !!p.house;

/** Quiénes juegan: al iniciar queda fijo; antes, sale de la configuración. */
function convocados(d: D, p: Partida): Jug[] {
  if (p.participantes) return p.participantes;
  if (p.tipo === 'oficial') return d.profs.filter(x => compite(x) && !d.cfg.excluidos.includes(x.id)).map(jugProf);
  return [...d.profs.filter(x => p.convocados.reales?.includes(x.id)).map(jugProf), ...FICTICIOS.slice(0, p.convocados.simulados || 0).map((_, i) => jugFic(i))];
}
const enSala = (d: D, p: Partida, s: Sala, now: number) => convocados(d, p).map(j => {
  const x = s.pres.find(y => y.jugador === j.id);
  return { ...j, conectado: x ? now - T(x.visto_at) < CONECTADO_MS : !!j.ficticio, listo: x ? x.listo : !!j.ficticio };
});

/** Aviso instantáneo sin datos: cada pantalla vuelve a consultar. Si falla, lo cubre el sondeo. */
async function avisar(sb: SupabaseClient, tipo: 'estado' | 'respuesta') {
  try {
    const ch: any = (sb as any).channel?.('claustro-timos');
    if (ch?.httpSend) await ch.httpSend(tipo, { t: Date.now() }, { timeout: 1500 });
    if (ch) (sb as any).removeChannel?.(ch);
  } catch { /* sin tiempo real */ }
}
const log = async (sb: SupabaseClient, accion: string, detalle: any) => { await sb.from('copa_log').insert({ accion: 'timos_' + accion, detalle }); };

/* ── Imágenes ── */
const portadaDe = (cfg: Cfg, m: string) => cfg.portadas?.[m] || `/timos/portada-${m}.webp`;
async function firmarRutas(sb: SupabaseClient, rutas: (string | null)[], bucket = 'copa') {
  const out: Record<string, string> = {};
  const priv = [...new Set(rutas.filter((r): r is string => !!r && !r.startsWith('/')))];
  for (const r of rutas) if (r?.startsWith('/')) out[r] = r;
  if (!priv.length) return out;
  const { data, error } = await sb.storage.from(bucket).createSignedUrls(priv, 6 * 3600);
  if (error) { console.error('timos imagenes', error.message); return out; }
  for (const s of data || []) if (s.path && s.signedUrl) out[s.path] = s.signedUrl;
  return out;
}
async function fotos(sb: SupabaseClient, d: D, ids: string[]) {
  const ps = d.profs.filter(p => ids.includes(p.id));
  const url = await firmarRutas(sb, ps.flatMap(p => [p.selfie_path || null, p.cromo_path || null]), 'retratos');
  return Object.fromEntries(ps.map(p => {
    const cromo = (p.cromo_path && url[p.cromo_path]) || null, selfie = (p.selfie_path && url[p.selfie_path]) || null;
    return [p.id, { avatar: p.avatar === 'cromo' && cromo ? cromo : selfie, esCromo: p.avatar === 'cromo' && !!cromo, cromo, foco: p.cromo_focus || null }];
  }));
}

/* ════ Lo que ve cada pantalla ════ */
const resumen = (p: Partida) => ({ id: p.id, ensayo: p.tipo === 'ensayo', estado: p.estado, fase: p.fase, indice: p.indice, paso: p.paso, version: p.version });
const materiaV = (p: Partida, i: number) => { const m = mat(p.preguntas![i].materia); const ms = [...new Set(p.preguntas!.filter(q => !q.entre).map(q => q.materia))]; return { ...m, num: ms.indexOf(m.id) + 1, de: ms.length }; };
const totalDe = (p: Partida) => p.preguntas!.filter(q => !q.entre).length;

function preguntaBase(g: Juego) {
  const { p, now } = g, i = p.indice, q = p.preguntas![i], l = p.lanzadas[i];
  const rs = respuestasDe(p, i, g.todas, g.manuales, now);
  const cerrada = cierre(p, i, rs, now) !== null;
  return {
    q, rs, cerrada,
    v: {
      n: i + 1, total: totalDe(p), desempate: !!q.entre, materia: materiaV(p, i), enunciado: q.enunciado, opciones: q.opciones,
      abre: l.abre, cierra: l.cierra, gracia: GRACIA_MS, cerrada, correcta: cerrada ? q.correcta : null,
    },
  };
}

function vistaJugador(d: D, p: Partida | null, s: Sala, yo: string, now: number) {
  const base = { now, visible: !!p, partida: null as any };
  if (!p) return base;
  const js = convocados(d, p);
  const mio = js.find(j => j.id === yo) || null;
  const out: any = { ...resumen(p), yo: mio, participo: !!mio };
  if (p.fase === 'sala') out.sala = enSala(d, p, s, now);
  if (p.fase === 'portada') out.materia = materiaV(p, p.indice);
  const g = juego(p, s, now);
  if (p.fase === 'pregunta') {
    const { q, rs, cerrada, v } = preguntaBase(g);
    const r = rs.find(x => x.jugador === yo);
    out.pregunta = { ...v, imagen: !!q.imagen, juego: deben(p, p.indice).includes(yo), mia: r ? r.opcion : null, acerto: cerrada ? !!r && r.opcion === q.correcta : null };
  }
  // La calificación se entrega después de la revelación: antes, nadie puede deducir el ranking comparando celulares.
  if (p.confirmada_at && mio) {
    const { filas, ganador } = clasificar(g);
    const f = filas.find(x => x.id === yo)!;
    out.calificacion = {
      nota: nota(f.aciertos, totalDe(p)), total: totalDe(p), puntos: f.puntos, aciertos: f.aciertos, errores: f.errores, sin: f.sin, promedio: f.promedio, racha: f.racha,
      materias: MATERIAS.filter(m => f.materias[m.id]).map(m => ({ nombre: m.nombre, ...f.materias[m.id]! })),
      titulos: [...(ganador === yo ? ['Excelencia en los TIMOS'] : []), ...TITULOS.filter(t => honor(g, t.k).ids.includes(yo)).map(t => t.titulo)],
    };
  }
  return { ...base, partida: out };
}

function vistaPantalla(d: D, p: Partida | null, s: Sala, now: number) {
  if (!p) return { now, vinculada: true, partida: null };
  const js = convocados(d, p);
  const out: any = { ...resumen(p), participantes: p.fase === 'sala' ? enSala(d, p, s, now) : js };
  const g = juego(p, s, now);
  const quien = (id: string) => js.find(j => j.id === id)!;
  if (p.fase === 'portada') out.materia = { ...materiaV(p, p.indice), imagen: portadaDe(d.cfg, p.preguntas![p.indice].materia) };
  if (p.fase === 'pregunta') {
    const { q, rs, cerrada, v } = preguntaBase(g);
    out.pregunta = {
      ...v, imagen: q.imagen, fondo: portadaDe(d.cfg, q.materia), juegan: deben(p, p.indice),
      contestaron: rs.map(r => r.jugador),   // quiénes, nunca qué
      acertaron: cerrada ? rs.filter(r => r.opcion === q.correcta).map(r => r.jugador) : null,
    };
  }
  // De los resultados viaja solo lo que la Dirección ya decidió mostrar.
  if (p.fase === 'honores') { const t = TITULOS[p.paso], h = honor(g, t.k); out.honor = { n: p.paso + 1, de: TITULOS.length, ...t, dato: h.dato, quienes: h.ids.map(quien) }; }
  if (p.fase === 'ranking' && p.paso > 0) out.puesto = { puesto: p.paso, total: totalDe(p), quienes: clasificar(g).filas.filter(f => f.puesto === p.paso && f.puntos > 0).map(f => ({ ...quien(f.id), puntos: f.puntos, aciertos: f.aciertos })) };
  if (p.fase === 'puntos') { const c = clasificar(g).ganador; out.premio = c ? { quien: quien(c), casa: quien(c).casa, puntos: d.cfg.puntos } : { quien: null, casa: null, puntos: 0 }; if (p.tipo === 'oficial' && p.casa_ganadora) out.premio = { quien: quien(p.ganador!), casa: p.casa_ganadora, puntos: p.puntos }; }
  return { now, vinculada: true, partida: out };
}

/** El próximo paso posible: es lo que hace el botón principal de la Dirección. */
function proximo(g: Juego): { accion: 'iniciar' | 'avanzar' | 'desempate' | 'confirmar' | null; texto: string; a?: Partial<Partida> & { lanzar?: number } } {
  const { p, now } = g;
  const nada = (texto: string) => ({ accion: null, texto });
  if (p.fase === 'sala') return { accion: 'iniciar', texto: 'Iniciar examen' };
  if (p.fase === 'portada') return { accion: 'avanzar', texto: `Lanzar la pregunta ${p.indice + 1}`, a: { fase: 'pregunta', lanzar: p.indice } };
  const aRanking = () => {
    const c = clasificar(g);
    return c.empate ? { accion: 'desempate' as const, texto: 'Lanzar una pregunta de desempate' } : { accion: 'avanzar' as const, texto: 'Pasar al ranking final', a: { fase: 'ranking' as const, paso: 0 } };
  };
  if (p.fase === 'pregunta') {
    const { cerrada, q } = preguntaBase(g);
    if (!cerrada) return nada('Esperando las respuestas');
    if (q.entre) return aRanking();
    const sig = p.preguntas![p.indice + 1];
    if (!sig || sig.entre) return { accion: 'avanzar', texto: 'Dar por terminado el examen', a: { fase: 'fin' } };
    if (sig.materia !== q.materia) return { accion: 'avanzar', texto: `Pasar a la materia ${mat(sig.materia).nombre}`, a: { fase: 'portada', indice: p.indice + 1 } };
    return { accion: 'avanzar', texto: `Lanzar la pregunta ${p.indice + 2}`, a: { fase: 'pregunta', indice: p.indice + 1, lanzar: p.indice + 1 } };
  }
  if (p.fase === 'fin') return { accion: 'avanzar', texto: 'Empezar los reconocimientos', a: { fase: 'honores', paso: 0 } };
  if (p.fase === 'honores') return p.paso < TITULOS.length - 1 ? { accion: 'avanzar', texto: `Siguiente: ${TITULOS[p.paso + 1].titulo}`, a: { paso: p.paso + 1 } } : aRanking();
  if (p.fase === 'ranking') {
    const { filas, ganador } = clasificar(g);
    if (p.paso !== 1) {
      const sig = [3, 2, 1].find(n => (p.paso === 0 || n < p.paso) && filas.some(f => f.puesto === n && f.puntos > 0));
      if (sig) return { accion: 'avanzar', texto: ({ 3: 'Mostrar el tercer puesto', 2: 'Mostrar el segundo puesto', 1: 'Revelar al ganador' } as any)[sig], a: { paso: sig } };
    }
    return { accion: 'confirmar', texto: !ganador ? 'Confirmar el examen sin ganador' : p.tipo === 'ensayo' ? 'Ver la animación de los puntos (ensayo)' : 'Confirmar y acreditar los puntos' };
  }
  return nada('El examen terminó');
}

async function vistaAdmin(sb: SupabaseClient, d: D, now: number, banco: boolean) {
  const p = d.ensayo || d.oficial;
  const [s, pant, pregs] = await Promise.all([
    cargarSala(sb, p),
    uno<Pantalla[]>(sb.from('timos_pantallas').select('*').order('created_at')),
    banco ? uno<any[]>(sb.from('timos_preguntas').select('*').order('orden')) : null,
  ]);
  let partida: any = null;
  if (p) {
    const g = juego(p, s, now);
    const { accion, texto } = proximo(g);
    partida = { ...resumen(p), proximo: { accion, texto }, sala: enSala(d, p, s, now), confirmada: !!p.confirmada_at };
    if (p.fase === 'portada') partida.materia = materiaV(p, p.indice);
    if (p.fase === 'pregunta') { const { rs, v } = preguntaBase(g); partida.pregunta = { ...v, juegan: deben(p, p.indice), contestaron: rs.map(r => r.jugador), acertaron: v.cerrada ? rs.filter(r => r.opcion === v.correcta).map(r => r.jugador) : null }; }
    if (p.fase === 'honores') partida.titulo = TITULOS[p.paso].titulo;
    if (accion === 'desempate') partida.empatados = clasificar(g).empate!.map(id => p.participantes!.find(j => j.id === id)!.nombre);
    // El resultado completo queda a la vista recién después de confirmar.
    if (p.confirmada_at) partida.ranking = clasificar(g).filas.map(f => ({ id: f.id, nombre: f.nombre, casa: f.casa, puesto: f.puesto, puntos: f.puntos, aciertos: f.aciertos, errores: f.errores, sin: f.sin, promedio: f.promedio, nota: nota(f.aciertos, totalDe(p)) }));
  }
  // La acreditación se lee de los movimientos reales de la Copa, no de esta tabla.
  let credito: { casa: Casa; puntos: number } | null = null;
  if (d.oficial?.casa_ganadora) {
    const m = movimientos(await cargarCopa(sb), now).filter(x => x.clave.startsWith('pres:p3:'));
    if (m.length === 1) credito = { casa: m[0].casa, puntos: m[0].puntos };
  }
  let preguntas: any, imagenes: any;
  if (pregs) {
    preguntas = pregs.sort((a, b) => a.banco.localeCompare(b.banco) || matN(a.materia) - matN(b.materia) || a.orden - b.orden).map(({ updated_at, ...q }) => q);
    imagenes = await firmarRutas(sb, [...pregs.map(q => q.imagen), ...MATERIAS.map(m => portadaDe(d.cfg, m.id))]);
  }
  return {
    now, habilitada: !!d.cfg.habilitada_at, duracion_seg: d.cfg.duracion_seg, puntos: d.cfg.puntos,
    profs: d.profs.map(x => ({ ...jugProf(x), compite: compite(x), excluido: d.cfg.excluidos.includes(x.id) })),
    materias: MATERIAS.map(m => ({ ...m, portada: portadaDe(d.cfg, m.id), propia: !!d.cfg.portadas?.[m.id] })),
    partida, oficial: d.oficial ? { estado: d.oficial.estado, casa: d.oficial.casa_ganadora, ganador: d.oficial.participantes?.find(j => j.id === d.oficial!.ganador)?.nombre || null } : null, credito,
    pantallas: pant.filter(x => x.vinculada_at).map(x => ({ id: x.id, codigo: x.codigo, conectada: now - T(x.visto_at) < CONECTADO_MS, precarga: x.precarga })),
    preguntas, imagenes,
  };
}

/* ════ Servidor ════ */
/** Qué partida le corresponde a quien juega: el ensayo solo a quienes fueron convocados; la oficial, si está habilitada. */
function partidaPara(d: D, yo: string): Partida | null {
  const ofi = d.cfg.habilitada_at ? d.oficial : null;
  if (d.ensayo && convocados(d, d.ensayo).some(j => j.id === yo)) return d.ensayo;
  return ofi;
}

async function pantalla(sb: SupabaseClient, body: any, now: number) {
  const at = new Date(now).toISOString();
  const c = await uno<any>(sb.from('copa_config').select('proyector_clave').eq('id', 1).maybeSingle());
  const conClave = !!body.k && String(body.k) === c?.proyector_clave;
  if (UUID.test(String(body.id || ''))) {
    const x = await uno<Pantalla | null>(sb.from('timos_pantallas').select('*').eq('id', body.id).maybeSingle());
    if (x) { if (conClave && !x.vinculada_at) await uno(sb.from('timos_pantallas').update({ vinculada_at: at }).eq('id', x.id)); return ok({ now, id: x.id, codigo: x.codigo, vinculada: conClave || !!x.vinculada_at }); }
  }
  // Este pedido no lleva credencial (el televisor todavía no la tiene): se limpian los viejos y hay un tope.
  const libres = (await uno<Pantalla[]>(sb.from('timos_pantallas').select('*').is('vinculada_at', null))) || [];
  const viejas = libres.filter(x => now - T(x.visto_at) > 6 * 3600e3).map(x => x.id);
  if (viejas.length) await uno(sb.from('timos_pantallas').delete().in('id', viejas));
  if (libres.length - viejas.length > 200) return bad('demasiadas_pantallas', 429);
  for (let i = 0; i < 6; i++) {
    const { data, error } = await sb.from('timos_pantallas').insert({ codigo: String(randomInt(10000, 100000)), visto_at: at, ...(conClave ? { vinculada_at: at } : {}) }).select('*').single();
    if (!error) return ok({ now, id: (data as any).id, codigo: (data as any).codigo, vinculada: conClave });
    if (faltaTabla(error)) return bad('timos_sin_configurar', 503);
    if (error.code !== '23505') throw error;
  }
  return bad('error_servidor', 500);
}

export async function handleTimos(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}, now = Date.now()) {
  const at = new Date(now).toISOString();
  const accion = method === 'POST' ? String(body?.accion || '') : '';

  /* ── Televisor o proyector ── */
  if (accion === 'pantalla') return pantalla(sb, body, now);
  if (method === 'GET' && query.pantalla) {
    if (!UUID.test(String(query.pantalla))) return bad('pantalla_invalida', 404);
    const [x, d] = await Promise.all([sb.from('timos_pantallas').select('*').eq('id', query.pantalla).maybeSingle(), cargar(sb)]);
    if (x.error) { if (faltaTabla(x.error)) return bad('timos_sin_configurar', 503); throw x.error; }
    if (!x.data || !d) return bad('pantalla_invalida', 404);
    const t = x.data as Pantalla, pre = /^\d{1,3}\/\d{1,3}$/.test(String(query.pre || '')) ? String(query.pre) : null;
    if (now - T(t.visto_at) > 4000 || (pre && pre !== t.precarga)) await uno(sb.from('timos_pantallas').update({ visto_at: at, ...(pre ? { precarga: pre } : {}) }).eq('id', t.id));
    if (!t.vinculada_at) return ok({ now, vinculada: false, codigo: t.codigo });
    if (await quidditchEnPantalla(sb)) return ok({ now, vinculada: true, quidditch: true });   // la misma pantalla proyecta el torneo
    const p = d.ensayo || (d.cfg.habilitada_at ? d.oficial : null);
    const v: any = vistaPantalla(d, p, await cargarSala(sb, p), now);
    if (query.medios) {
      // Todo lo que puede llegar a mostrarse, en orden de ruta: la lista no dice a qué pregunta corresponde cada imagen.
      const pregs = p?.preguntas || (p ? await uno<any[]>(sb.from('timos_preguntas').select('imagen').in('banco', [p.tipo, 'desempate'])) : []);
      v.imagenes = await firmarRutas(sb, [...pregs.map((q: any) => q.imagen), ...MATERIAS.map(m => portadaDe(d.cfg, m.id))].sort());
      v.fotos = p ? await fotos(sb, d, convocados(d, p).map(j => j.id)) : {};
    }
    return ok(v);
  }

  const [who, d] = await Promise.all([whoIs(sb, headers), cargar(sb)]);
  if (!who.admin && !who.profId) return bad('credencial', 401);
  if (!d) return bad('timos_sin_configurar', 503);

  /* ── Profesores (y la Dirección jugando como un participante ficticio del ensayo) ── */
  const como = who.admin && /^s[1-9]$/.test(String(query.como || '')) ? String(query.como) : null;
  const yo = como || who.profId;
  if ((method === 'GET' && !query.admin) || accion === 'listo' || accion === 'responder') {
    if (!yo) return bad('credencial', 401);
    const p = como ? d.ensayo : partidaPara(d, yo);
    const soy = !!p && convocados(d, p).some(j => j.id === yo);
    const presente = async (s: Sala, listo?: boolean) => {
      const x = s.pres.find(y => y.jugador === yo);
      if (!p || !soy || p.estado === 'finalizada' || (x && listo === undefined && now - T(x.visto_at) < 4000)) return;
      await uno(sb.from('timos_presencia').upsert({ partida: p.id, jugador: yo, visto_at: at, ...(listo === undefined ? {} : { listo }) }, { onConflict: 'partida,jugador' }));
      if (x) { x.visto_at = at; if (listo !== undefined) x.listo = listo; } else s.pres.push({ jugador: yo, listo: !!listo, visto_at: at });
      if (!x || listo !== undefined) await avisar(sb, 'respuesta');
    };
    if (method === 'GET') {
      const s = await cargarSala(sb, p);
      await presente(s);
      const v: any = vistaJugador(d, p, s, yo, now);
      if (query.fotos && p) v.fotos = await fotos(sb, d, convocados(d, p).map(j => j.id));
      return ok(v);
    }
    if (!p || p.id !== String(body.partida || '')) return bad('sin_partida', 409);
    if (!soy) return bad('no_participa', 403);
    if (accion === 'listo') { const s = await cargarSala(sb, p); await presente(s, !!body.valor); return ok(vistaJugador(d, p, s, yo, now)); }
    // responder
    const i = Number(body.indice), o = Number(body.opcion);
    if (p.fase !== 'pregunta' || p.indice !== i) return bad('cerrada', 409);
    if (!deben(p, i).includes(yo)) return bad('no_participa', 403);
    if (!Number.isInteger(o) || o < 0 || o > 3) return bad('opcion_invalida');
    const l = p.lanzadas[i];
    if (now < l.abre) return bad('sin_empezar', 409);
    const s = await cargarSala(sb, p);
    const g = juego(p, s, now);
    if (!s.todas.some(r => r.indice === i && r.jugador === yo)) {
      if (cierre(p, i, respuestasDe(p, i, s.todas, g.manuales, now), now) !== null) return bad('cerrada', 409);
      // La clave primaria deja entrar una sola: si llegan dos toques, vale la primera.
      await uno(sb.from('timos_respuestas').upsert({ partida: p.id, indice: i, jugador: yo, opcion: o, at, ms: Math.min(now - l.abre, durDe(l)) }, { onConflict: 'partida,indice,jugador', ignoreDuplicates: true }));
    }
    const [s2] = await Promise.all([cargarSala(sb, p), avisar(sb, 'respuesta')]);
    return ok(vistaJugador(d, p, s2, yo, now));
  }

  /* ── Dirección ── */
  if (!who.admin) return bad('sin_permiso', 403);
  if (method === 'GET') return ok(await vistaAdmin(sb, d, now, !!query.banco));
  if (method !== 'POST') return bad('metodo', 405);
  const fin = async (banco = false) => { const [v] = await Promise.all([cargar(sb).then(x => vistaAdmin(sb, x!, now, banco)), avisar(sb, 'estado')]); return ok(v); };
  const config = (row: Record<string, any>) => uno(sb.from('timos_config').update({ ...row, updated_at: at }).eq('id', 1));
  const proclamada = async () => !!(await uno<any>(sb.from('copa_config').select('proclamado_at').eq('id', 1).maybeSingle()))?.proclamado_at;
  /** Guarda un cambio solo si nadie avanzó mientras tanto. */
  const mover = async (p: Partida, row: Record<string, any>) => (await uno<any[]>(sb.from('timos_partidas').update({ ...row, version: p.version + 1 }).eq('id', p.id).eq('version', p.version).neq('estado', 'cancelada').select('id'))).length > 0;
  const abrirOficial = async () => {
    const n = await uno<any>(sb.from('timos_partidas').insert({ tipo: 'oficial' }).select('id').single());
    const r = await uno<any[]>(sb.from('timos_config').update({ oficial_id: n.id }).eq('id', 1).is('oficial_id', null).select('id'));
    if (!r.length) await uno(sb.from('timos_partidas').delete().eq('id', n.id));
  };

  if (accion === 'habilitar') {
    if (body.valor) {
      if (!d.oficial) { await config({ oficial_id: null }); await abrirOficial(); }
      if (!d.cfg.habilitada_at) await config({ habilitada_at: at });
    } else {
      if (d.oficial?.estado === 'en_curso') return bad('examen_en_curso', 409);
      await config({ habilitada_at: null });
      if (d.cfg.habilitada_at) { const { error } = await sb.from('notificaciones').delete().eq('clave', 'min:timos:' + d.cfg.habilitada_at); if (error) console.error('timos aviso', error.message); }
    }
    await log(sb, body.valor ? 'habilitar' : 'ocultar', {});
    return fin();
  }
  if (accion === 'config') {
    const n = Number(body.duracion_seg);
    if (!Number.isInteger(n) || n < 5 || n > 120) return bad('duracion_invalida');
    await config({ duracion_seg: n });
    return fin();
  }
  if (accion === 'excluir') {
    const x = d.profs.find(p => p.id === String(body.prof || ''));
    if (!x) return bad('profesor_invalido');
    if (d.oficial && d.oficial.estado !== 'sala') return bad('examen_en_curso', 409);
    await config({ excluidos: [...d.cfg.excluidos.filter(i => i !== x.id), ...(body.valor ? [x.id] : [])] });
    return fin();
  }

  /* Ensayos: siempre una fila nueva; el anterior se borra entero. Nunca tocan la oficial. */
  if (accion === 'ensayo') {
    if (d.oficial?.estado === 'en_curso') return bad('examen_en_curso', 409);
    const reales = (Array.isArray(body.reales) ? body.reales : []).map(String).filter((id: string) => d.profs.some(p => p.id === id));
    const simulados = Math.round(Number(body.simulados));
    if (!(simulados >= 0 && simulados <= FICTICIOS.length) || !(reales.length + simulados)) return bad('ensayo_vacio');
    const n = await uno<any>(sb.from('timos_partidas').insert({ tipo: 'ensayo', convocados: { reales, simulados } }).select('id').single());
    await config({ ensayo_id: n.id });
    await uno(sb.from('timos_partidas').delete().eq('tipo', 'ensayo').neq('id', n.id));
    return fin();
  }
  if (accion === 'ensayo_cerrar') {
    await config({ ensayo_id: null });
    await uno(sb.from('timos_partidas').delete().eq('tipo', 'ensayo'));
    return fin();
  }

  /* Conducción: todo actúa sobre la partida y la versión que la Dirección tenía a la vista. */
  if (['iniciar', 'avanzar', 'cerrar', 'desempate', 'confirmar', 'cancelar'].includes(accion)) {
    const p = d.ensayo || d.oficial;
    if (!p || p.id !== String(body.partida || '')) return bad('desactualizado', 409);
    if (accion === 'cancelar') {
      if (p.tipo === 'ensayo') return bad('accion');
      if (p.confirmada_at) return bad('ya_confirmada', 409);
      if (p.estado !== 'en_curso') return bad('sin_partida', 409);
      if (!(await mover(p, { estado: 'cancelada' }))) return bad('desactualizado', 409);
      await uno(sb.from('timos_config').update({ oficial_id: null }).eq('id', 1).eq('oficial_id', p.id));
      if (d.cfg.habilitada_at) await abrirOficial();   // vuelve a haber sala de espera
      await log(sb, 'cancelar', { partida: p.id, pregunta: p.indice + 1 });
      return fin();
    }
    if (p.version !== Number(body.version)) return bad('desactualizado', 409);
    const s = await cargarSala(sb, p), g = juego(p, s, now);
    const lanzar = (i: number): Record<string, Lanzada> => ({ ...p.lanzadas, [i]: { abre: now + PREVIA_MS, cierra: now + PREVIA_MS + d.cfg.duracion_seg * 1000 } });
    let row: Record<string, any>;
    if (accion === 'cerrar') {
      if (p.fase !== 'pregunta' || preguntaBase(g).cerrada) return bad('desactualizado', 409);
      row = { lanzadas: { ...p.lanzadas, [p.indice]: { ...p.lanzadas[p.indice], cerrada: now } } };
    } else {
      const px = proximo(g);
      if (px.accion !== accion) return bad(px.accion === 'desempate' ? 'hay_empate' : 'desactualizado', 409);
      if (accion === 'iniciar') {
        if (p.tipo === 'oficial' && !d.cfg.habilitada_at) return bad('sin_habilitar', 409);
        if (p.tipo === 'oficial' && await proclamada()) return bad('proclamada', 409);
        const participantes = convocados(d, p);
        if (!participantes.length) return bad('sin_participantes', 409);
        const pregs = await uno<any[]>(sb.from('timos_preguntas').select('*').eq('banco', p.tipo).order('orden'));
        const preguntas: Preg[] = pregs.sort((a, b) => matN(a.materia) - matN(b.materia) || a.orden - b.orden).map(q => ({ id: q.id, materia: q.materia, enunciado: q.enunciado, opciones: q.opciones, correcta: q.correcta, imagen: q.imagen }));
        if (!preguntas.length) return bad('sin_preguntas', 409);
        row = { estado: 'en_curso', fase: 'portada', indice: 0, participantes, preguntas };
      } else if (accion === 'avanzar') {
        const { lanzar: i, ...a } = px.a!;
        row = { ...a, ...(i !== undefined ? { lanzadas: lanzar(i) } : {}) };
      } else if (accion === 'desempate') {
        const usadas = new Set(p.preguntas!.map(q => q.id));
        const q = (await uno<any[]>(sb.from('timos_preguntas').select('*').eq('banco', 'desempate').order('orden'))).find(x => !usadas.has(x.id));
        if (!q) return bad('sin_desempate', 409);
        const i = p.preguntas!.length;
        row = { fase: 'pregunta', indice: i, preguntas: [...p.preguntas!, { id: q.id, materia: q.materia, enunciado: q.enunciado, opciones: q.opciones, correcta: q.correcta, imagen: q.imagen, entre: clasificar(g).empate! }], lanzadas: lanzar(i) };
      } else {
        const c = clasificar(g), w = c.filas.find(f => f.id === c.ganador);
        const ofi = p.tipo === 'oficial';
        if (ofi && await proclamada()) return bad('proclamada', 409);
        // Un único cambio de estado define el premio: la Copa lee de acá los puntos de la Prueba II, así que no puede haber dos.
        row = { estado: 'finalizada', fase: 'puntos', paso: 0, confirmada_at: at, ganador: c.ganador, resultado: { filas: c.filas, titulos: TITULOS.map(t => ({ k: t.k, ...honor(g, t.k) })) }, ...(ofi && w ? { casa_ganadora: w.casa, puntos: d.cfg.puntos } : {}) };
      }
    }
    if (!(await mover(p, row))) return bad('desactualizado', 409);
    if (accion === 'iniciar' || accion === 'confirmar') await log(sb, accion, { partida: p.id, tipo: p.tipo, ...(row.casa_ganadora ? { casa: row.casa_ganadora, ganador: row.ganador, puntos: row.puntos } : {}) });
    return fin();
  }
  if (accion === 'anular') {
    if (!d.oficial?.confirmada_at) return bad('sin_partida', 409);
    if (body.confirmar !== 'ANULAR') return bad('confirmar');
    if (await proclamada()) return bad('proclamada', 409);
    await uno(sb.from('timos_partidas').update({ estado: 'cancelada' }).eq('id', d.oficial.id));
    await uno(sb.from('timos_config').update({ oficial_id: null }).eq('id', 1).eq('oficial_id', d.oficial.id));
    if (d.cfg.habilitada_at) await abrirOficial();
    await log(sb, 'anular', { partida: d.oficial.id, casa: d.oficial.casa_ganadora, ganador: d.oficial.ganador });
    return fin();
  }

  /* Pantallas */
  if (accion === 'vincular') {
    const r = await uno<any[]>(sb.from('timos_pantallas').update({ vinculada_at: at }).eq('codigo', String(body.codigo || '').replace(/\D/g, '')).select('id'));
    return r.length ? fin() : bad('codigo_invalido', 404);
  }
  if (accion === 'desvincular') {
    if (!UUID.test(String(body.id || ''))) return bad('pantalla_invalida', 404);
    await uno(sb.from('timos_pantallas').delete().eq('id', body.id));
    return fin();
  }

  /* Banco de preguntas e imágenes */
  const enUso = (path: string) => [d.oficial, d.ensayo].some(p => p?.preguntas?.some(q => q.imagen === path));
  const descartar = async (path: string | null | undefined) => {
    if (!path || path.startsWith('/') || enUso(path)) return;   // las incluidas en la web no se borran; las de un examen en juego, tampoco
    const { error } = await sb.storage.from('copa').remove([path]); if (error) console.error('timos borrar', error.message);
  };
  const rutaOk = (v: unknown) => /^timos\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(String(v));
  if (accion === 'subir') {
    const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string, string>)[String(body.contentType)];
    if (!ext) return bad('tipo_archivo');
    const path = `timos/${randomUUID()}.${ext}`;
    const { data, error } = await sb.storage.from('copa').createSignedUploadUrl(path);
    if (error) throw error;
    return ok({ now, path, token: data.token });
  }
  if (accion === 'portada') {
    const m = MATERIAS.find(x => x.id === body.materia);
    if (!m || (body.path && !rutaOk(body.path))) return bad('archivo_ajeno');
    const { [m.id]: antes, ...resto } = d.cfg.portadas || {};
    await config({ portadas: body.path ? { ...resto, [m.id]: String(body.path) } : resto });
    if (antes !== body.path) await descartar(antes);
    return fin(true);
  }
  if (accion === 'pregunta_guardar') {
    const enunciado = String(body.enunciado || '').trim().slice(0, 300);
    const opciones = (Array.isArray(body.opciones) ? body.opciones : []).map((x: any) => String(x).trim().slice(0, 120));
    const correcta = Number(body.correcta);
    if (!enunciado || opciones.length !== 4 || opciones.some((x: string) => !x) || new Set(opciones.map((x: string) => x.toLowerCase())).size !== 4) return bad('pregunta_incompleta');
    if (![0, 1, 2, 3].includes(correcta)) return bad('falta_correcta');
    if (!MATERIAS.some(m => m.id === body.materia)) return bad('materia_invalida');
    const row = { enunciado, opciones, correcta, materia: body.materia, updated_at: at };
    if (body.id) {
      if (!UUID.test(String(body.id)) || !(await uno<any[]>(sb.from('timos_preguntas').update(row).eq('id', body.id).select('id'))).length) return bad('pregunta_invalida', 404);
    } else {
      if (!['oficial', 'ensayo', 'desempate'].includes(body.banco)) return bad('accion');
      const ult = await uno<any[]>(sb.from('timos_preguntas').select('orden').eq('banco', body.banco).order('orden', { ascending: false }).limit(1));
      await uno(sb.from('timos_preguntas').insert({ ...row, banco: body.banco, orden: (ult[0]?.orden || 0) + 1 }));
    }
    return fin(true);
  }
  if (['pregunta_borrar', 'mover', 'imagen'].includes(accion)) {
    const q = UUID.test(String(body.id || '')) ? await uno<any>(sb.from('timos_preguntas').select('*').eq('id', body.id).maybeSingle()) : null;
    if (!q) return bad('pregunta_invalida', 404);
    if (accion === 'pregunta_borrar') { await uno(sb.from('timos_preguntas').delete().eq('id', q.id)); await descartar(q.imagen); }
    if (accion === 'imagen') {
      if (body.path && !rutaOk(body.path)) return bad('archivo_ajeno');
      await uno(sb.from('timos_preguntas').update({ imagen: body.path ? String(body.path) : null, updated_at: at }).eq('id', q.id));
      if (q.imagen !== body.path) await descartar(q.imagen);
    }
    if (accion === 'mover') {
      const l = (await uno<any[]>(sb.from('timos_preguntas').select('id,orden').eq('banco', q.banco).eq('materia', q.materia).order('orden')));
      const i = l.findIndex(x => x.id === q.id), o = l[i + (Number(body.dir) < 0 ? -1 : 1)];
      if (o) { await uno(sb.from('timos_preguntas').update({ orden: o.orden }).eq('id', q.id)); await uno(sb.from('timos_preguntas').update({ orden: q.orden }).eq('id', o.id)); }
    }
    return fin(true);
  }
  return bad('accion');
}
