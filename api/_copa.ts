// Copa de las Casas: reglas, puntos y lo que puede ver cada persona.
// Los estados salen de las fechas y de la hora del servidor; los puntos se calculan siempre desde
// los datos (entregas, votos, secretas aprobadas, pruebas presenciales y ajustes), nunca se suman a mano:
// así no hay duplicados por recargas, reintentos o ediciones.
import type { SupabaseClient } from '@supabase/supabase-js';
import { ganadorFinal, PartidaMin } from './_defensa.js';
import { sinRespuesta } from './_lib.js';

export const CASAS = ['gryffindor', 'hufflepuff', 'slytherin', 'ravenclaw'] as const;
export type Casa = typeof CASAS[number];
export type Estado = 'bloqueada' | 'abierta' | 'cerrada' | 'votacion' | 'finalizada';
export type TipoCampo = 'texto' | 'largo' | 'numero' | 'imagen' | 'video' | 'opciones' | 'profesor';
export interface Campo { id: string; tipo: TipoCampo; etiqueta: string; requerido: boolean; opciones?: string[]; ayuda?: string }
export interface Media { path: string; type: 'image' | 'video'; mime?: string }
type Datos = Record<string, any>;

export interface Mision {
  id: string; num: number; titulo: string; departamento: string; comunicado: string; consigna: string; nota: string;
  galeria: string; estilo: string; pregunta: string; campos: Campo[]; unlock_at: string; close_at: string;
  vote_open_at: string; vote_close_at: string; puntos: { entrega: number; voto: number; recibido: number; gana: number };
  ejemplo: Datos | null; activa: boolean;
}
export interface Cfg {
  inicio_at: string; secretas_unlock_at: string; secretas_close_at: string; final_at: string; puntos_secreta: number;
  escena: string; cuenta_seg: number; escena_at: string; sonido: boolean; proyector_clave: string;
  proyector_visto_at: string | null; proclamado_at: string | null; resultado: any;
}
export interface ProfRow { id: string; name: string; label: string; house: Casa | null; honorario: boolean; status: string; slot: number }
export interface Entrega { id: string; mision: string; prof: string; datos: Datos; invalida: boolean; motivo: string | null; created_at: string; updated_at: string }
export interface Voto { mision: string; votante: string; entrega: string; created_at: string; updated_at: string }
export interface Secreta { prof: string; operacion: string; consigna: string; campos: Campo[]; datos: Datos | null; estado: string; nota: string | null; enviada_at: string | null; revisada_at: string | null }
export interface Presencial { id: string; num: number; titulo: string; icono: string; descripcion: string; maximo: number; puntos: Record<Casa, number | null>; finalizada: boolean; updated_at: string }
export interface Ajuste { id: string; prof: string | null; casa: Casa | null; puntos: number; motivo: string; anulado: boolean; created_at: string }
export interface Umbral {
  abre_at: string; habilitada: boolean; estado: 'abierta' | 'casas' | 'ruleta' | 'decisiones' | 'puntos' | 'finalizada'; ronda: number;
  casas: Casa[] | null; desempate: boolean; salteadas: Casa[] | null; candidatos: Record<string, string[]> | null; elegidos: string[] | null;
  ruleta_at: string | null; decisiones: Record<string, 'acepta' | 'rechaza'>; cumplido: Record<string, boolean>; puntos_at: string | null;
  bono_acepta: number; bono_cumple: number; updated_at: string;
}
export interface Buho {
  activa_at: string; bono: number; cerrada: boolean; ronda: number; excluidos: string[];
  primero: string | null; primero_at: string | null; completada_at: string | null; updated_at: string;
}
/** Los Cromos Perdidos (11-cromos.sql): puntos siempre positivo; si es maldición, resta. */
export interface CromosCfg { activa: boolean; desbloqueada_at: string | null }
export interface Cromo { id: string; num: number; nombre: string; maldicion: boolean; puntos: number; token: string; imagen: string | null; prof: string | null; reclamado_at: string | null }
/** El misterio de las runas (12-runas.sql): la ronda oficial ES la Prueba I del Torneo. */
export interface RunasCfg { habilitada_at: string | null; puntos: number; oficial_id: string | null }
export interface RunasRonda {
  id: string; tipo: 'oficial' | 'ensayo'; inicio_at: string; fin_at: string; cerrada_at: string | null; puntos: number;
  ganadora: Casa | null; gano_prof: string | null; gano_at: string | null;
}
/** Examen extraordinario de los TIMOS (13-timos.sql): la partida oficial ES la Prueba II del Torneo. */
export interface TimosCopa { habilitada_at: string | null; puntos: number; partida: { estado: string; casa_ganadora: Casa | null; puntos: number; confirmada_at: string | null; created_at: string } | null }
/** Torneo de Quidditch (14-quidditch.sql): la partida oficial ES la Prueba III del Torneo. `jugada`: ya empezó una partida oficial. */
export interface QuidditchCopa { habilitada_at: string | null; puntos: number; jugada: boolean; confirmada: { casa_ganadora: Casa | null; puntos: number; confirmada_at: string } | null }
export interface Datos_ {
  quidditch?: QuidditchCopa | null;
  timos?: TimosCopa | null;
  runas?: RunasCfg | null;
  cromos?: { cfg: CromosCfg; lista: Pick<Cromo, 'id' | 'nombre' | 'maldicion' | 'puntos' | 'prof' | 'reclamado_at'>[]; vistos: string[] } | null;
  umbral?: Umbral | null;
  buho?: Buho | null;
  defensa?: { oficial_id: string | null; partidas: PartidaMin[] } | null;
  cfg: Cfg; misiones: Mision[]; entregas: Entrega[]; votos: Voto[]; likes: { objetivo: string; prof: string }[];
  comentarios: { id: string; objetivo: string; autor: string; texto: string; created_at: string; responde_a?: string | null }[];
  secretas: Secreta[]; presenciales: Presencial[]; ajustes: Ajuste[]; profs: ProfRow[];
}

const T = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);
export const puntosDe = (m: Mision) => Object.assign({ entrega: 10, voto: 5, recibido: 2, gana: 5 }, m.puntos || {});

/**
 * Igual que `cargar`, para las consultas periódicas de muchas pantallas a la vez: cada carga son unas 20 consultas a la
 * base, así que las que llegan juntas comparten una sola y el resultado sirve 2 s. Nunca usarla para guardar algo.
 */
const MEMORIA_MS = Number(process.env.CLAUSTRO_MEMORIA_MS ?? 2000);
let memoria: { d: Promise<Datos_>; hasta: number } | null = null;
export async function cargarVista(sb: SupabaseClient): Promise<Datos_> {
  if (!memoria || Date.now() >= memoria.hasta) {
    const m = { d: cargar(sb), hasta: Infinity };
    memoria = m;
    m.d.then(() => { m.hasta = Date.now() + MEMORIA_MS; }, () => { if (memoria === m) memoria = null; });
  }
  return structuredClone(await memoria.d);
}
/** Después de guardar: la próxima consulta vuelve a leer la base. */
export const olvidarVista = () => { memoria = null; };

export async function cargar(sb: SupabaseClient): Promise<Datos_> {
  const q = await Promise.all([
    sb.from('copa_config').select('*').eq('id', 1).maybeSingle(),
    sb.from('misiones').select('*').order('num'),
    sb.from('entregas').select('*').order('created_at'),
    sb.from('votos').select('*'),
    sb.from('copa_likes').select('objetivo,prof'),
    sb.from('copa_comentarios').select('*').order('created_at'),   // * : incluye responde_a si ya se corrió el SQL 07
    sb.from('secretas').select('*'),
    sb.from('presenciales').select('*').order('num'),
    sb.from('copa_ajustes').select('*').order('created_at'),
    sb.from('profesores').select('id,name,label,house,honorario,status,slot').order('slot'),
  ]);
  // El Umbral es opcional: si todavía no se corrió 06-umbral.sql, la Copa sigue funcionando igual.
  const um = await sb.from('umbral').select('*').eq('id', 1).maybeSingle();
  // El Búho Ministerial también es opcional (08-buho.sql).
  const bu = await sb.from('buho').select('*').eq('id', 1).maybeSingle();
  // Defensa contra las Artes Oscuras también (10-defensa.sql): solo la partida oficial y sus desempates.
  const dc = await sb.from('defensa_config').select('oficial_id').eq('id', 1).maybeSingle();
  const dp = dc.error || !(dc.data as any)?.oficial_id ? null
    : await sb.from('defensa_partidas').select('id,tipo,estado,resultado,fin_at,desempate_de').in('tipo', ['oficial', 'desempate']).eq('estado', 'finalizada');
  // Los Cromos Perdidos también (11-cromos.sql).
  const [kc, kl, kv] = await Promise.all([
    sb.from('cromos_perdidos_config').select('activa,desbloqueada_at').eq('id', 1).maybeSingle(),
    sb.from('cromos_perdidos').select('id,nombre,maldicion,puntos,prof,reclamado_at').order('num'),
    sb.from('cromos_perdidos_vistos').select('prof'),
  ]);
  // El misterio de las runas también (12-runas.sql). Los ensayos no se leen acá: no pueden tocar los puntos.
  const rc = await sb.from('runas_config').select('habilitada_at,puntos,oficial_id').eq('id', 1).maybeSingle();
  const runas = rc.error ? null : (rc.data as RunasCfg | null);
  const ro = runas?.oficial_id ? await sb.from('runas_rondas').select('*').eq('id', runas.oficial_id).maybeSingle() : null;
  if (ro?.error) throw ro.error;
  // Y el Examen de los TIMOS (13-timos.sql), solo con su partida oficial.
  const tc = await sb.from('timos_config').select('habilitada_at,puntos,oficial_id').eq('id', 1).maybeSingle();
  const tp = tc.error || !(tc.data as any)?.oficial_id ? null : await sb.from('timos_partidas').select('estado,casa_ganadora,puntos,confirmada_at,created_at').eq('id', (tc.data as any).oficial_id).maybeSingle();
  if (tp?.error) throw tp.error;
  const timos: TimosCopa | null = tc.error || !tc.data ? null : { habilitada_at: (tc.data as any).habilitada_at, puntos: (tc.data as any).puntos, partida: (tp?.data as any) || null };
  // Y el Torneo de Quidditch (14-quidditch.sql), solo con sus partidas oficiales vigentes.
  const qc = await sb.from('quidditch_config').select('habilitada_at,puntos').eq('id', 1).maybeSingle();
  const qp = qc.error || !qc.data ? null : await sb.from('quidditch_partidas').select('casa_ganadora,puntos,confirmada_at').eq('tipo', 'oficial').in('estado', ['en_curso', 'finalizada']);
  if (qp?.error) throw qp.error;
  const quidditch: QuidditchCopa | null = !qp ? null : { ...(qc.data as any), jugada: !!qp.data?.length, confirmada: (qp.data || []).find((x: any) => x.confirmada_at) || null };
  // Que falte una tabla opcional está bien; que la base no conteste, no: sin este corte se calcularían puntos incompletos.
  const caida = [um, bu, dc, dp, kc, kl, kv, rc, tc, qc].find(r => sinRespuesta(r?.error))?.error;
  if (caida) throw caida;
  const err = q.find(r => r.error)?.error;
  if (err) throw err;
  if (!q[0].data) throw new Error('copa_sin_configurar');
  return {
    cfg: q[0].data as Cfg, misiones: (q[1].data || []) as Mision[], entregas: (q[2].data || []) as Entrega[],
    votos: (q[3].data || []) as Voto[], likes: (q[4].data || []) as any, comentarios: (q[5].data || []) as any,
    secretas: (q[6].data || []) as Secreta[], runas, timos, quidditch,
    presenciales: ((q[7].data || []) as Presencial[]).map(p => (runas && p.id === 'p1' ? pruebaRunas(p, runas, (ro?.data || null) as RunasRonda | null, Date.now()) : timos && p.id === 'p3' ? pruebaTimos(p, timos) : quidditch && p.id === 'p2' ? pruebaQuidditch(p, quidditch) : p))
      .map(p => ({ ...p, num: ORDEN_PRUEBAS[p.id] || p.num })).sort((a, b) => a.num - b.num),
    ajustes: (q[8].data || []) as Ajuste[], profs: (q[9].data || []) as ProfRow[],
    umbral: um.error ? null : (um.data as Umbral | null),
    buho: bu.error ? null : (bu.data as Buho | null),
    cromos: kc.error || kl.error || kv.error || !kc.data ? null : { cfg: kc.data as CromosCfg, lista: (kl.data || []) as any, vistos: (kv.data || []).map((v: any) => v.prof) },
    defensa: dc.error || !dc.data ? null : { oficial_id: (dc.data as any).oficial_id, partidas: dp && !dp.error ? (dp.data || []) as PartidaMin[] : [] },
  };
}

/** Orden de la noche. Los identificadores no cambian (p2 sigue siendo Quidditch y p3 los TIMOS): así se conserva todo lo ya cargado. */
const ORDEN_PRUEBAS: Record<string, number> = { p1: 1, p3: 2, p2: 3 };

/* ── El misterio de las runas = Prueba I ── */
export const rondaTerminada = (r: RunasRonda, now: number) => !!r.cerrada_at || now >= T(r.fin_at);
/** Con una ronda oficial, puntos y cierre de la Prueba I salen de ella. Sin ronda oficial, vale lo que la Dirección cargue a mano. */
export function pruebaRunas(p: Presencial, cfg: RunasCfg, r: RunasRonda | null, now: number): Presencial {
  const base = { ...p, titulo: 'El misterio de las runas', descripcion: 'Cada casa recibirá un pergamino con un acertijo escrito en runas. La primera en resolverlo gana la prueba.', maximo: r?.puntos ?? cfg.puntos };
  if (!r) return base;
  const fin = rondaTerminada(r, now);
  const puntos = Object.fromEntries(CASAS.map(c => [c, r.ganadora === c ? r.puntos : fin ? 0 : null])) as Record<Casa, number | null>;
  return { ...base, puntos, finalizada: fin, updated_at: r.gano_at || r.inicio_at };
}

/** Desde que el examen oficial empieza, puntos y cierre de la Prueba II salen de él: 10 a la casa ganadora al confirmar. */
export const timosEnJuego = (t: TimosCopa | null | undefined) => !!t?.partida && ['en_curso', 'finalizada'].includes(t.partida.estado);
export function pruebaTimos(p: Presencial, t: TimosCopa): Presencial {
  const base = { ...p, descripcion: 'Un examen individual de seis materias, con preguntas contra reloj. El profesor con la mejor calificación gana la prueba para su casa.', maximo: t.puntos };
  const x = t.partida;
  if (!x || !timosEnJuego(t)) return base;
  const puntos = Object.fromEntries(CASAS.map(c => [c, !x.confirmada_at ? null : x.casa_ganadora === c ? x.puntos : 0])) as Record<Casa, number | null>;
  return { ...base, puntos, finalizada: !!x.confirmada_at, updated_at: x.confirmada_at || x.created_at };
}

/** Desde que empieza la partida oficial, puntos y cierre de la Prueba III salen de ella, al confirmar al ganador. */
export function pruebaQuidditch(p: Presencial, q: QuidditchCopa): Presencial {
  const base = { ...p, titulo: 'Torneo de Quidditch', descripcion: 'Cada profesor es un buscador: a la cuenta de cinco, todos persiguen Snitches doradas con su celular. Quien atrape más gana la prueba para su casa.', maximo: q.puntos };
  if (!q.jugada) return base;
  const c = q.confirmada;
  const puntos = Object.fromEntries(CASAS.map(x => [x, !c ? null : c.casa_ganadora === x ? c.puntos : 0])) as Record<Casa, number | null>;
  return { ...base, puntos, finalizada: !!c, updated_at: c?.confirmada_at || p.updated_at };
}

/* ── Estados ── */
export function estadoDe(m: Mision, now: number): Estado {
  if (now < T(m.unlock_at)) return 'bloqueada';
  if (now < T(m.close_at)) return 'abierta';
  if (now < T(m.vote_open_at)) return 'cerrada';
  if (now < T(m.vote_close_at)) return 'votacion';
  return 'finalizada';
}
export const proclamado = (cfg: Cfg, now: number) => !!cfg.proclamado_at && T(cfg.proclamado_at) <= now;
/** Modo Gran Final: desde el 25/12 00:00 hasta la proclamación, los resultados quedan bajo custodia. */
export const granFinal = (cfg: Cfg, now: number) => now >= T(cfg.final_at) && !proclamado(cfg, now);
export const secretasAbiertas = (cfg: Cfg, now: number) => now >= T(cfg.secretas_unlock_at) && now < T(cfg.secretas_close_at);
export const compiten = (d: Datos_) => d.profs.filter(p => !p.honorario && p.house);

/* ── Puntos ── */
export interface Mov { clave: string; t: string; tipo: 'entrega' | 'voto' | 'recibido' | 'gana' | 'secreta' | 'presencial' | 'ajuste' | 'umbral' | 'buho' | 'defensa' | 'cromo'; prof: string | null; casa: Casa; puntos: number; mision?: string; detalle: string }

/** Votos válidos por entrega de una misión (excluye propios, misma casa, honorarios e inválidas). */
export function conteo(d: Datos_, m: Mision) {
  const casa = new Map(d.profs.map(p => [p.id, p]));
  const validas = new Map(d.entregas.filter(e => e.mision === m.id && !e.invalida && casa.get(e.prof) && !casa.get(e.prof)!.honorario).map(e => [e.id, e]));
  const n = new Map<string, number>();
  for (const v of d.votos) {
    if (v.mision !== m.id) continue;
    const e = validas.get(v.entrega); const vot = casa.get(v.votante);
    if (!e || !vot || vot.honorario || !vot.house) continue;
    if (e.prof === v.votante || casa.get(e.prof)!.house === vot.house) continue;
    n.set(e.id, (n.get(e.id) || 0) + 1);
  }
  const max = Math.max(0, ...n.values());
  return { votos: n, ganadoras: max > 0 ? [...n.entries()].filter(([, c]) => c === max).map(([id]) => id) : [], max, validas };
}

export function movimientos(d: Datos_, now: number): Mov[] {
  const P = new Map(d.profs.map(p => [p.id, p]));
  const comp = (id: string | null) => { const p = id ? P.get(id) : undefined; return p && !p.honorario && p.house ? p : undefined; };
  const out: Mov[] = [];
  for (const m of d.misiones) {
    if (!m.activa) continue;
    const pts = puntosDe(m);
    const est = estadoDe(m, now);
    const { votos, ganadoras, validas } = conteo(d, m);
    for (const e of validas.values()) {
      const p = comp(e.prof);
      if (p && T(e.created_at) <= now) out.push({ clave: `m:${m.id}:entrega:${p.id}`, t: e.created_at, tipo: 'entrega', prof: p.id, casa: p.house!, puntos: pts.entrega, mision: m.id, detalle: `Completó la misión ${m.num}` });
    }
    for (const v of d.votos) {
      const p = comp(v.votante);
      if (v.mision === m.id && p && T(v.created_at) <= now) out.push({ clave: `m:${m.id}:voto:${p.id}`, t: v.created_at, tipo: 'voto', prof: p.id, casa: p.house!, puntos: pts.voto, mision: m.id, detalle: `Votó en la misión ${m.num}` });
    }
    if (est === 'finalizada') {
      for (const [id, c] of votos) {
        const p = comp(validas.get(id)!.prof);
        if (p) out.push({ clave: `m:${m.id}:recibidos:${id}`, t: m.vote_close_at, tipo: 'recibido', prof: p.id, casa: p.house!, puntos: c * pts.recibido, mision: m.id, detalle: `${c} ${c === 1 ? 'voto recibido' : 'votos recibidos'} en la misión ${m.num}` });
      }
      for (const id of ganadoras) {
        const p = comp(validas.get(id)!.prof);
        if (p) out.push({ clave: `m:${m.id}:gana:${id}`, t: m.vote_close_at, tipo: 'gana', prof: p.id, casa: p.house!, puntos: pts.gana, mision: m.id, detalle: `Ganó la votación de la misión ${m.num}${ganadoras.length > 1 ? ' (empate)' : ''}` });
      }
    }
  }
  for (const s of d.secretas) {
    const p = comp(s.prof);
    if (p && s.estado === 'aprobada' && s.revisada_at && T(s.revisada_at) <= now) out.push({ clave: `secreta:${p.id}`, t: s.revisada_at, tipo: 'secreta', prof: p.id, casa: p.house!, puntos: d.cfg.puntos_secreta, detalle: `Misión secreta aprobada: ${s.operacion}` });
  }
  for (const pr of d.presenciales) {
    for (const c of CASAS) {
      const v = pr.puntos?.[c];
      if (typeof v === 'number' && v !== 0) out.push({ clave: `pres:${pr.id}:${c}`, t: pr.updated_at, tipo: 'presencial', prof: null, casa: c, puntos: v, detalle: `Prueba ${['I', 'II', 'III'][pr.num - 1] || pr.num}: ${pr.titulo}` });
    }
  }
  for (const a of d.ajustes) {
    if (a.anulado || T(a.created_at) > now) continue;
    const casa = a.casa || P.get(a.prof || '')?.house;
    if (casa) out.push({ clave: `ajuste:${a.id}`, t: a.created_at, tipo: 'ajuste', prof: a.prof, casa, puntos: a.puntos, detalle: `Ajuste: ${a.motivo}` });
  }
  out.push(...bonosUmbral(d, now));
  out.push(...bonoBuho(d, now));
  out.push(...bonosCromos(d, now));
  out.push(...bonoDefensa(d, now));
  return out.sort((a, b) => T(a.t) - T(b.t));
}

/** Bonos de la Poción de la Redención: cuentan una sola vez, desde que la Dirección asigna los puntos. */
export function bonosUmbral(d: Datos_, now: number, forzar = false): Mov[] {
  const u = d.umbral;
  if (!u || !u.elegidos || !u.casas) return [];
  if (!forzar && (!u.puntos_at || T(u.puntos_at) > now)) return [];
  const t = u.puntos_at || new Date(now).toISOString();
  const out: Mov[] = [];
  u.elegidos.forEach((pid, i) => {
    const casa = u.casas![i];
    if (!casa || u.decisiones?.[pid] !== 'acepta') return;
    if (u.bono_acepta) out.push({ clave: `umbral:${u.ronda}:${pid}:acepta`, t, tipo: 'umbral', prof: pid, casa, puntos: u.bono_acepta, detalle: 'Umbral: aceptó la Poción de la Redención' });
    if (u.cumplido?.[pid] && u.bono_cumple) out.push({ clave: `umbral:${u.ronda}:${pid}:cumple`, t, tipo: 'umbral', prof: pid, casa, puntos: u.bono_cumple, detalle: 'Umbral: cumplió el desafío' });
  });
  return out;
}

/** Bonificación secreta del Búho Ministerial: una sola, para la casa del primero, y solo desde que el Claustro quedó completo. */
export function bonoBuho(d: Datos_, now: number, forzar = false): Mov[] {
  const b = d.buho;
  if (!b || !b.primero || !b.bono) return [];
  if (!forzar && (!b.completada_at || T(b.completada_at) > now)) return [];
  const p = d.profs.find(x => x.id === b.primero);
  if (!p || p.honorario || !p.house) return [];
  return [{ clave: `buho:${b.ronda}`, t: b.completada_at || new Date(now).toISOString(), tipo: 'buho', prof: p.id, casa: p.house, puntos: b.bono, detalle: 'Búho Ministerial: primero en reclamar su correspondencia' }];
}

/** Defensa contra las Artes Oscuras: 10 puntos a la casa del profesor ganador, una sola vez, desde el final de la partida que lo definió. */
export const PUNTOS_DEFENSA = 10;
export function bonoDefensa(d: Datos_, now: number): Mov[] {
  const g = d.defensa ? ganadorFinal(d.defensa.oficial_id, d.defensa.partidas) : null;
  if (!g || !g.id.startsWith('p:') || T(g.at) > now) return [];
  const p = d.profs.find(x => x.id === g.id.slice(2));
  if (!p || p.honorario || !p.house) return [];   // magos visitantes y la anfitriona honoraria no suman para ninguna casa
  return [{ clave: `defensa:${g.partida}`, t: g.at, tipo: 'defensa', prof: p.id, casa: p.house, puntos: PUNTOS_DEFENSA, detalle: 'Defensa contra las Artes Oscuras: Maestro de Defensa contra las Artes Oscuras' }];
}

/** Los Cromos Perdidos: un movimiento por cromo descubierto (sale de la fila del cromo, así que no puede haber dos). */
export function bonosCromos(d: Datos_, now: number): Mov[] {
  return (d.cromos?.lista || []).flatMap((c): Mov[] => {
    const p = c.prof ? d.profs.find(x => x.id === c.prof) : undefined;
    if (!p || p.honorario || !p.house || !c.puntos || !(T(c.reclamado_at) <= now)) return [];
    return [{ clave: `cromo:${c.id}`, t: c.reclamado_at!, tipo: 'cromo', prof: p.id, casa: p.house, puntos: c.maldicion ? -c.puntos : c.puntos, detalle: `Los Cromos Perdidos: ${c.nombre}` }];
  });
}

export function totales(movs: Mov[]) {
  const casas = Object.fromEntries(CASAS.map(c => [c, 0])) as Record<Casa, number>;
  const profs: Record<string, number> = {};
  const porTipo = Object.fromEntries(CASAS.map(c => [c, { digital: 0, secreta: 0, presencial: 0, ajuste: 0 }])) as unknown as Record<Casa, Record<string, number>>;
  for (const m of movs) {
    casas[m.casa] += m.puntos;
    if (m.prof) profs[m.prof] = (profs[m.prof] || 0) + m.puntos;
    const k = m.tipo === 'secreta' ? 'secreta' : m.tipo === 'presencial' || m.tipo === 'umbral' || m.tipo === 'cromo' ? 'presencial' : m.tipo === 'ajuste' ? 'ajuste' : 'digital';
    porTipo[m.casa][k] += m.puntos;
  }
  return { casas, profs, porTipo };
}

/** Casa(s) con más puntos. Si hay empate, no se elige una arbitrariamente. */
export function campeon(d: Datos_, casas: Record<Casa, number>) {
  const max = Math.max(...CASAS.map(c => casas[c]));
  const ganan = CASAS.filter(c => casas[c] === max);
  return { casas: ganan, puntos: max, empate: ganan.length > 1, profes: compiten(d).filter(p => ganan.includes(p.house!)).map(p => p.id) };
}

/* ── Validación de formularios ── */
const MEDIA_RE = /^[a-z0-9_-]+\/[a-z0-9_-]+\/[0-9a-f-]{36}\.(jpg|png|webp|gif|mp4|mov|webm)$/;
export function validar(campos: Campo[], datos: any, prefijo: string, profIds: string[], previo?: Datos | null): { ok: true; datos: Datos } | { ok: false; error: string; campo?: string } {
  const out: Datos = {};
  const src = datos && typeof datos === 'object' ? datos : {};
  for (const c of campos) {
    let v = src[c.id];
    // {conservar: true} = dejar el archivo que ya estaba (el navegador nunca conoce la ruta interna)
    if (v && typeof v === 'object' && v.conservar) v = previo?.[c.id] && typeof previo[c.id] === 'object' ? previo[c.id] : null;
    const vacio = v === undefined || v === null || v === '';
    if (vacio) { if (c.requerido) return { ok: false, error: 'campo_obligatorio', campo: c.etiqueta }; continue; }
    if (c.tipo === 'texto' || c.tipo === 'largo') {
      const s = String(v).trim().slice(0, c.tipo === 'texto' ? 160 : 2000);
      if (!s) { if (c.requerido) return { ok: false, error: 'campo_obligatorio', campo: c.etiqueta }; continue; }
      out[c.id] = s;
    } else if (c.tipo === 'numero') {
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0 || n > 1e12) return { ok: false, error: 'numero_invalido', campo: c.etiqueta };
      out[c.id] = Math.round(n * 100) / 100;
    } else if (c.tipo === 'opciones') {
      if (!(c.opciones || []).includes(String(v))) return { ok: false, error: 'opcion_invalida', campo: c.etiqueta };
      out[c.id] = String(v);
    } else if (c.tipo === 'profesor') {
      if (!profIds.includes(String(v))) return { ok: false, error: 'opcion_invalida', campo: c.etiqueta };
      out[c.id] = String(v);
    } else if (c.tipo === 'imagen' || c.tipo === 'video') {
      const path = String(v?.path || '');
      if (!path.startsWith(prefijo) || !MEDIA_RE.test(path)) return { ok: false, error: 'archivo_ajeno', campo: c.etiqueta };
      const isVid = /\.(mp4|mov|webm)$/.test(path);
      if ((c.tipo === 'video') !== isVid) return { ok: false, error: 'tipo_archivo', campo: c.etiqueta };
      out[c.id] = { path, type: isVid ? 'video' : 'image', mime: typeof v.mime === 'string' ? v.mime.slice(0, 40) : undefined } as Media;
    }
  }
  return { ok: true, datos: out };
}
export const mediaDe = (datos: Datos | null | undefined): string[] =>
  Object.values(datos || {}).filter((v: any) => v && typeof v === 'object' && typeof v.path === 'string').map((v: any) => v.path);

/** Cambia cada {path} por un link temporal {src}. Nunca se envían rutas internas. */
export async function firmar(sb: SupabaseClient, obj: any, ttl = 3600) {
  const nodes: any[] = [];
  const walk = (o: any) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach(walk);
    if (typeof o.path === 'string' && (o.type === 'image' || o.type === 'video')) nodes.push(o);
    else Object.values(o).forEach(walk);
  };
  walk(obj);
  if (!nodes.length) return obj;
  const paths = [...new Set(nodes.map(n => n.path))];
  const { data, error } = await sb.storage.from('copa').createSignedUrls(paths, ttl);
  if (error) throw error;
  const urls = new Map((data || []).filter(s => s.signedUrl && s.path).map(s => [s.path!, s.signedUrl]));
  for (const n of nodes) { n.src = urls.get(n.path) || ''; delete n.path; delete n.mime; }
  return obj;
}

/* ── Lo que ve un profesor (o la Dirección cuando simula) ── */
export function vistaProfesor(d: Datos_, now: number, profId: string | undefined) {
  const yo = d.profs.find(p => p.id === profId);
  const final = granFinal(d.cfg, now);
  const procl = proclamado(d.cfg, now);
  const comp = compiten(d);
  const movs = movimientos(d, now);
  const tot = totales(movs);
  const compito = !!yo && !yo.honorario && !!yo.house;
  const iso = (n: number) => new Date(n).toISOString();
  const autorEj = d.profs.find(p => p.honorario)?.id || null;
  const social = (obj: string) => ({
    likes: d.likes.filter(l => l.objetivo === obj).map(l => l.prof),
    comentarios: d.comentarios.filter(c => c.objetivo === obj).map(c => ({ id: c.id, by: c.autor, text: c.texto, t: c.created_at, ...(c.responde_a ? { re: c.responde_a } : {}) })),
  });

  const misiones = d.misiones.filter(m => m.activa).map(m => {
    const est = estadoDe(m, now);
    if (est === 'bloqueada') return { id: m.id, num: m.num, estado: est, unlock_at: m.unlock_at };
    const pts = puntosDe(m);
    const { votos, ganadoras, validas } = conteo(d, m);
    const hechas = [...validas.values()].filter(e => T(e.created_at) <= now).length;
    const mia = yo ? d.entregas.find(e => e.mision === m.id && e.prof === yo.id && T(e.created_at) <= now) : undefined;
    const reveladas = est === 'votacion' || est === 'finalizada';
    const resultados = est === 'finalizada' && !final;
    const miVoto = yo ? d.votos.find(v => v.mision === m.id && v.votante === yo.id && T(v.created_at) <= now) : undefined;
    const misPuntos = resultados && yo ? movs.filter(x => x.mision === m.id && x.prof === yo.id).reduce((a, x) => a + x.puntos, 0) : undefined;
    return {
      id: m.id, num: m.num, estado: est, titulo: m.titulo, departamento: m.departamento, comunicado: m.comunicado, consigna: m.consigna,
      nota: m.nota, galeria: m.galeria, estilo: m.estilo, pregunta: m.pregunta, campos: m.campos,
      unlock_at: m.unlock_at, close_at: m.close_at, vote_open_at: m.vote_open_at, vote_close_at: m.vote_close_at, puntos: pts,
      ejemplo: m.ejemplo ? { id: `ej:${m.id}`, autor: autorEj, datos: structuredClone(m.ejemplo), ...(reveladas ? social(`ej:${m.id}`) : { likes: [], comentarios: [] }) } : null,
      contador: { hechas, total: comp.length },
      mia: mia ? { id: mia.id, datos: structuredClone(mia.datos), invalida: mia.invalida, t: mia.updated_at } : null,
      entregas: reveladas ? [...validas.values()].map(e => {
        const autor = d.profs.find(p => p.id === e.prof)!;
        const puedo = est === 'votacion' && compito && e.prof !== yo!.id && autor.house !== yo!.house;
        return {
          id: e.id, autor: e.prof, casa: autor.house, datos: structuredClone(e.datos), puedoVotar: puedo, t: e.created_at,
          ...social(e.id),
          ...(resultados ? { votos: votos.get(e.id) || 0, gana: ganadoras.includes(e.id) } : {}),
        };
      }) : [],
      miVoto: reveladas ? miVoto?.entrega || null : null,
      puedoVotar: est === 'votacion' && compito,
      misPuntos,
    };
  });

  const sec = yo ? d.secretas.find(s => s.prof === yo.id) : undefined;
  const secretasDesde = T(d.cfg.secretas_unlock_at);
  const secreta = !compito || !sec ? null
    : now < secretasDesde ? { estado: 'bloqueada', unlock_at: d.cfg.secretas_unlock_at }
      : {
        estado: sec.estado, abierta: secretasAbiertas(d.cfg, now), unlock_at: d.cfg.secretas_unlock_at, close_at: d.cfg.secretas_close_at,
        operacion: sec.operacion, consigna: sec.consigna, campos: sec.campos, datos: sec.datos ? structuredClone(sec.datos) : null,
        nota: sec.estado === 'rechazada' ? sec.nota : null, puntos: d.cfg.puntos_secreta,
        // en el Gran Final no se informa si sumó (sería un resultado)
        ...(final && sec.estado === 'aprobada' ? { estado: 'enviada' } : {}),
      };

  const presAbiertas = now >= T(d.cfg.final_at);
  // Las pruebas con misión propia: hasta que la Dirección las habilita se ve solo el nombre (pedido de Jaz), ni consigna ni acceso.
  const mision: Record<string, { habilitada_at: string | null; marca: object } | undefined> = {
    p1: d.runas ? { habilitada_at: d.runas.habilitada_at, marca: { runas: true } } : undefined,
    p2: d.quidditch ? { habilitada_at: d.quidditch.habilitada_at, marca: { quidditch: true } } : undefined,
    p3: d.timos ? { habilitada_at: d.timos.habilitada_at, marca: { timos: true } } : undefined,
  };
  const presenciales = d.presenciales.map(p => {
    const m = mision[p.id];
    if (m && !m.habilitada_at && !procl) return { id: p.id, num: p.num, titulo: p.titulo, icono: p.icono, estado: 'bloqueada', clasificada: true };
    return {
      id: p.id, num: p.num, titulo: p.titulo, icono: p.icono,
      ...(presAbiertas || m ? { estado: 'abierta', descripcion: p.descripcion, maximo: p.maximo } : { estado: 'bloqueada', unlock_at: d.cfg.final_at }),
      ...(m?.habilitada_at ? m.marca : {}),
      ...(procl ? { puntos: p.puntos } : {}),
    };
  });

  // Misión secreta: hasta el primer descubrimiento no viaja nada. Después, solo el contador (ni quién, ni qué personajes, ni puntos).
  const k = d.cromos;
  const cromos = k && T(k.cfg.desbloqueada_at) <= now ? {
    cromos: {
      descubiertos: k.lista.filter(c => c.prof && T(c.reclamado_at) <= now).length, total: k.lista.length,
      activa: k.cfg.activa && !procl, nueva: !!yo && !k.vistos.includes(yo.id),
    },
  } : {};

  const misMovs = compito ? movs.filter(x => x.prof === yo!.id) : [];
  const publicas = d.misiones.filter(m => m.activa);
  return {
    now: iso(now), granFinal: final, proclamado: procl, final_at: d.cfg.final_at, inicio_at: d.cfg.inicio_at,
    casas: final ? null : tot.casas,
    campeon: procl ? (d.cfg.resultado?.campeon || campeon(d, tot.casas)) : null,
    yo: yo ? {
      id: yo.id, casa: yo.house, honorario: yo.honorario, compite: compito,
      puntos: final || !compito ? null : (tot.profs[yo.id] || 0),
      historial: final ? null : misMovs.map(x => ({ t: x.t, puntos: x.puntos, detalle: x.detalle })),
      progreso: { hechas: publicas.filter(m => d.entregas.some(e => e.mision === m.id && e.prof === yo.id && !e.invalida && T(e.created_at) <= now)).length, total: publicas.length },
    } : null,
    misiones, secreta, presenciales, ...cromos,
  };
}

/* ── Comunicados oficiales del Ministerio para el Diario (se derivan de las fechas: nunca se duplican) ── */
export function comunicados(d: Datos_, now: number) {
  const final = granFinal(d.cfg, now);
  const out: { id: string; t: number; text: string; enlace: string }[] = [];
  const add = (id: string, t: string | null, text: string, enlace = 'copa') => { const n = T(t); if (n <= now) out.push({ id, t: n, text, enlace }); };
  add('min-inicio', d.cfg.inicio_at, 'Queda oficialmente inaugurada la Copa de las Casas · Temporada 2026. Cuatro casas, ocho profesores y un solo destino: que prevalezca la excelencia mágica. Consulten el reglamento en la sección Copa.');
  for (const m of d.misiones.filter(x => x.activa)) {
    add(`min-${m.id}-abre`, m.unlock_at, `Misión ${String(m.num).padStart(2, '0')} desclasificada: «${m.titulo}». ${m.departamento} convoca al profesorado. Hay tiempo hasta el cierre de entregas.`, `copa/${m.id}`);
    add(`min-${m.id}-vota`, m.vote_open_at, `Se abrió la votación de la Misión ${String(m.num).padStart(2, '0')}, «${m.titulo}». Todas las entregas fueron reveladas. ${m.pregunta}`, `copa/${m.id}`);
    if (now >= T(m.vote_close_at)) {
      let res = '';
      if (!final) {
        const { ganadoras, max } = conteo(d, m);
        const names = ganadoras.map(id => d.profs.find(p => p.id === d.entregas.find(e => e.id === id)?.prof)?.name).filter(Boolean);
        res = names.length ? ` ${names.length > 1 ? 'Empate entre' : 'La entrega más votada fue la de'} ${names.join(' y ')} (${max} ${max === 1 ? 'voto' : 'votos'}).` : ' No se registraron votos válidos.';
      }
      add(`min-${m.id}-fin`, m.vote_close_at, `Finalizó la votación de la Misión ${String(m.num).padStart(2, '0')}, «${m.titulo}».${res}${final ? ' Los resultados permanecen bajo custodia de la Dirección hasta la ceremonia.' : ' Los relojes de arena ya fueron actualizados.'}`, `copa/${m.id}`);
    }
  }
  add('min-presencial', d.cfg.final_at, 'Por orden del Ministerio, las puntuaciones de las cuatro casas han quedado bajo custodia de la Dirección. El destino de la Copa aún no está decidido. Los resultados serán revelados durante la ceremonia de premiación. Comienza El Torneo de las Cuatro Casas.');
  if (proclamado(d.cfg, now)) {
    const c = d.cfg.resultado?.campeon;
    const nom: Record<string, string> = { gryffindor: 'Gryffindor', hufflepuff: 'Hufflepuff', slytherin: 'Slytherin', ravenclaw: 'Ravenclaw' };
    const txt = c ? (c.empate ? `La Copa de las Casas 2026 termina en empate entre ${c.casas.map((x: string) => nom[x]).join(' y ')}, con ${c.puntos} puntos.` : `${nom[c.casas[0]]} es la casa campeona de la Copa de las Casas 2026, con ${c.puntos} puntos. ¡Felicitaciones a sus profesores, dignos del Cáliz de los Campeones!`) : 'La Copa de las Casas 2026 tiene campeón.';
    add('min-campeon', d.cfg.proclamado_at, txt);
  }
  return out;
}
