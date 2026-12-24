// Torneo de Quidditch (Prueba III del Torneo): servidor. Reglas del juego en api/_snitch.ts, tablas en supabase/14-quidditch.sql.
// Lo atiende /api/defensa?quidditch=1: el plan Hobby de Vercel admite 12 funciones y ya están todas.
//
//  Quién juega: profesor (X-Claustro-Codigo), mago visitante (X-Quidditch-Invitado) o la Dirección en un ensayo (?como=admin).
//  GET  ?aviso=1                      → ¿hay que invitar al profesor a entrar?
//  POST {accion:'sync', capturas}     → sala, reloj del servidor y capturas propias. Cada captura se valida contra el vuelo de la Snitch.
//  POST {accion:'nombre', nombre}     → el mago visitante dice cómo se llama.
//  GET  ?tv=1&k=CLAVE | &pantalla=ID  → proyección (clave del Gran Comedor o pantalla vinculada en /tv). Nunca incluye cantidades antes de revelarlas.
//  GET  ?admin=1 · POST Dirección: habilitar | config | excluir | invitado | revocar | crear | iniciar | cancelar | cerrar_sala | revelar | confirmar | proyectar | reproyectar | anular_oficial
import type { SupabaseClient } from '@supabase/supabase-js';
import { clean, whoIs } from './_lib.js';
import { capturasSimuladas, Captura, consolidar, Dificultad, etapaDe, Fila, Jug, limpiarDificultad, Partido, promedio, Q, Resultado, siguientePaso, Vuelo } from './_snitch.js';

const T = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);
const CONECTADO_MS = 12_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;
const CASAS = ['gryffindor', 'hufflepuff', 'slytherin', 'ravenclaw'];

interface Cfg { habilitada_at: string | null; duracion_seg: number; ensayo_seg: number; dificultad: Dificultad; puntos: number; excluidos: string[]; partida_actual: string | null; oficial_id: string | null; proyectar: boolean }
interface Prof { id: string; name: string; label: string; house: string | null; honorario: boolean; silhouette: number; slot: number; selfie_path?: string | null; cromo_path?: string | null; avatar?: string | null; cromo_focus?: any }
interface Inv { id: string; token: string; etiqueta: string; nombre: string | null; prueba: boolean; revocado: boolean }
interface Partida {
  id: string; tipo: 'oficial' | 'ensayo'; estado: 'espera' | 'en_curso' | 'finalizada' | 'cancelada' | 'anulada'; seed: number; duracion_seg: number; dificultad: Dificultad;
  convocados: { reales?: string[]; simulados?: number }; desempate_de: string | null; entre: string[] | null; participantes: Jug[] | null;
  inicio_at: string | null; fin_at: string | null; resultado: Resultado | null; paso: number; casa_ganadora: string | null; puntos: number; confirmada_at: string | null; created_at: string;
}
interface Pres { jugador: string; listo: boolean; permisos: any; visto_at: string }

const ok = (json: any) => ({ status: 200, json });
const bad = (error: string, status = 400) => ({ status, json: { error } });
const faltaTabla = (e: any) => /does not exist|relation|schema cache/i.test(String(e?.message));
async function uno<X>(q: PromiseLike<{ data: any; error: any }>): Promise<X> { const { data, error } = await q; if (error) throw error; return data as X; }

async function cargar(sb: SupabaseClient) {
  const [c, pr] = await Promise.all([
    sb.from('quidditch_config').select('*').eq('id', 1).maybeSingle(),
    sb.from('profesores').select('id,name,label,house,honorario,silhouette,slot,selfie_path,cromo_path,avatar,cromo_focus').order('slot'),
  ]);
  if (c.error) { if (faltaTabla(c.error)) return null; throw c.error; }
  if (pr.error) throw pr.error;
  if (!c.data) return null;
  const cfg = c.data as Cfg; cfg.excluidos ||= []; cfg.dificultad = limpiarDificultad(cfg.dificultad);
  return { cfg, profs: (pr.data || []) as Prof[] };
}
type Base = NonNullable<Awaited<ReturnType<typeof cargar>>>;
const leerPartida = async (sb: SupabaseClient, id: string | null | undefined) => (id ? uno<Partida | null>(sb.from('quidditch_partidas').select('*').eq('id', id).maybeSingle()) : null);
const leerInvitados = (sb: SupabaseClient) => uno<Inv[]>(sb.from('quidditch_invitados').select('*').order('created_at'));
const leerSala = (sb: SupabaseClient, p: Partida) => uno<Pres[]>(sb.from('quidditch_jugadores').select('jugador,listo,permisos,visto_at').eq('partida', p.id));

/** Todas las partidas de una misma definición: la primera y sus desempates. La última terminada es la que vale. */
async function definicion(sb: SupabaseClient, raiz: string | null): Promise<{ raiz: Partida | null; ultima: Partida | null }> {
  if (!raiz) return { raiz: null, ultima: null };
  const [r, d] = await Promise.all([leerPartida(sb, raiz), uno<Partida[]>(sb.from('quidditch_partidas').select('*').eq('desempate_de', raiz).eq('estado', 'finalizada'))]);
  if (!r || r.estado !== 'finalizada') return { raiz: r, ultima: null };
  return { raiz: r, ultima: [r, ...(d || [])].sort((a, b) => T(b.fin_at) - T(a.fin_at))[0] };
}

const jugProf = (p: Prof): Jug => ({ id: 'p:' + p.id, nombre: p.name, label: p.label, casa: p.house, tipo: 'prof', sil: p.silhouette, prof: p.id });
const jugInv = (i: Inv): Jug => ({ id: 'g:' + i.id, nombre: i.nombre || 'Mago visitante', label: 'Mago visitante', casa: null, tipo: 'invitado' });
const ADMIN: Jug = { id: 'a', nombre: 'La Dirección', label: 'Modo de prueba', casa: null, tipo: 'admin' };

/** Quién puede jugar esta partida (sin importar si se conectó). */
function elegibles(b: Base, p: Partida, invs: Inv[], base?: Fila[]): Jug[] {
  if (p.participantes) return p.participantes;
  if (p.entre) return (base || []).filter(f => p.entre!.includes(f.id)).map(({ capturas, promedio, des, ...j }) => j);
  const guests = invs.filter(i => !i.revocado && i.nombre);
  if (p.tipo === 'oficial') return [...b.profs.filter(x => !b.cfg.excluidos.includes(x.id)).map(jugProf), ...guests.filter(i => !i.prueba).map(jugInv)];
  const reales = p.convocados?.reales || [];
  // Los simulados toman el retrato de profesores que no están convocados: así se ensaya la pantalla con caras reales.
  const sim = b.profs.filter(x => !reales.includes(x.id)).slice(0, p.convocados?.simulados || 0).map((x): Jug => ({ ...jugProf(x), id: 's:' + x.id, tipo: 'simulado' }));
  return [ADMIN, ...b.profs.filter(x => reales.includes(x.id)).map(jugProf), ...guests.map(jugInv), ...sim];
}
const rankingBase = async (sb: SupabaseClient, p: Partida) => (p.desempate_de ? (await definicion(sb, p.desempate_de)).ultima?.resultado?.ranking : undefined);

async function firmarFotos(sb: SupabaseClient, b: Base, jugs: Jug[]) {
  const ps = jugs.filter(j => j.prof).map(j => ({ id: j.id, p: b.profs.find(x => x.id === j.prof)! })).filter(x => x.p);
  const rutas = [...new Set(ps.flatMap(({ p }) => [p.selfie_path, p.cromo_path]).filter((x): x is string => !!x))];
  const out: Record<string, { src: string; cromo: boolean; focus?: any; completo?: string }> = {};
  if (!rutas.length) return out;
  try {
    const { data } = await sb.storage.from('retratos').createSignedUrls(rutas, 6 * 3600);
    const url = new Map((data || []).map((s: any, i: number) => [rutas[i], s?.signedUrl as string | undefined]));
    for (const { id, p } of ps) {
      const cromo = p.cromo_path ? url.get(p.cromo_path) : undefined, selfie = p.selfie_path ? url.get(p.selfie_path) : undefined;
      const usa = p.avatar === 'cromo' && cromo ? cromo : selfie || cromo;
      if (usa) out[id] = { src: usa, cromo: usa === cromo, focus: p.cromo_focus || undefined, completo: cromo };
    }
  } catch { /* sin fotos: siluetas */ }
  return out;
}

/** Aviso instantáneo sin datos: cada pantalla vuelve a consultar. Si falla, lo cubre el sondeo. */
async function avisar(sb: SupabaseClient, tipo: 'cambio' | 'captura' = 'cambio') {
  try {
    const ch: any = (sb as any).channel?.('claustro-quidditch');
    if (ch?.httpSend) await ch.httpSend(tipo, { t: Date.now() }, { timeout: 1200 });
    if (ch) (sb as any).removeChannel?.(ch);
  } catch { /* sin tiempo real */ }
}

/** Capturas de todos, ya validadas al guardarse, más las de los participantes simulados. */
async function todasLasCapturas(sb: SupabaseClient, p: Partida) {
  const m = new Map<string, number[]>((p.participantes || []).map((j, i) => [j.id, j.tipo === 'simulado' ? capturasSimuladas(p.seed, i, p.duracion_seg * 1000) : []]));
  // De a mil: es el máximo que devuelve Supabase por consulta.
  for (let i = 0; ; i += 1000) {
    const q: any = sb.from('quidditch_capturas').select('jugador,n,ct').eq('partida', p.id).order('jugador').order('n');
    const f = await uno<{ jugador: string; ct: number }[]>(q.range ? q.range(i, i + 999) : q);
    for (const c of f || []) m.get(c.jugador)?.push(c.ct);
    if (!q.range || !f || f.length < 1000) return m;
  }
}

/** Al terminar el tiempo consolida una sola vez: la condición «en_curso» impide repetirlo. */
async function cerrarSiTermino(sb: SupabaseClient, b: Base, p: Partida | null, now: number) {
  if (!p || p.estado !== 'en_curso' || now < T(p.fin_at) + Q.CIERRE_MS) return;
  const resultado = consolidar(p.participantes || [], await todasLasCapturas(sb, p), await rankingBase(sb, p));
  const hecho = await uno<any[]>(sb.from('quidditch_partidas').update({ estado: 'finalizada', resultado }).eq('id', p.id).eq('estado', 'en_curso').select('id'));
  if (hecho?.length) {
    Object.assign(p, { estado: 'finalizada', resultado });
    await sb.from('copa_log').insert({ accion: 'quidditch_fin', detalle: { partida: p.id, tipo: p.tipo, ganador: resultado.ganador, empate: resultado.empate } });
    await avisar(sb);
  } else Object.assign(p, await leerPartida(sb, p.id));
  // Aparte del cierre, para que se complete aunque la consulta anterior se haya cortado justo en el medio.
  await fijarOficial(sb, b, p);
}
async function fijarOficial(sb: SupabaseClient, b: Base, p: Partida | null) {
  if (!p || p.tipo !== 'oficial' || p.desempate_de || p.estado !== 'finalizada' || b.cfg.oficial_id) return;
  await uno(sb.from('quidditch_config').update({ oficial_id: p.id }).eq('id', 1).is('oficial_id', null));
  b.cfg.oficial_id = p.id;
}

const publica = (p: Partida) => ({
  id: p.id, tipo: p.tipo, estado: p.estado, desempate: !!p.desempate_de, paso: p.paso, duracion_seg: p.duracion_seg, dificultad: limpiarDificultad(p.dificultad),
  seed: p.estado === 'en_curso' ? p.seed : null, inicio_at: T(p.inicio_at) || null, fin_at: T(p.fin_at) || null,
});
const conSala = (jugs: Jug[], pres: Pres[], now: number) => {
  const P = new Map(pres.map(r => [r.jugador, r]));
  return jugs.map(j => { const r = P.get(j.id), sim = j.tipo === 'simulado', con = sim || (!!r && now - T(r.visto_at) < CONECTADO_MS); return { ...j, conectado: con, listo: sim || (!!r?.listo && con), permisos: r?.permisos || null }; });
};

/** ¿La pantalla vinculada en /tv tiene que mostrar el torneo en vez del Examen de los TIMOS? */
export async function quidditchEnPantalla(sb: SupabaseClient): Promise<boolean> {
  const { data, error } = await sb.from('quidditch_config').select('proyectar').eq('id', 1).maybeSingle();
  return !error && !!(data as any)?.proyectar;
}

/* ── Lo que ve un jugador ── */
async function vistaJugador(sb: SupabaseClient, b: Base, yo: Jug, inv: Inv | null, now: number, body: any) {
  let p = await leerPartida(sb, b.cfg.partida_actual);
  await cerrarSiTermino(sb, b, p, now);
  const abierta = !!b.cfg.habilitada_at;
  const invs = p && !p.participantes ? await leerInvitados(sb) : [];
  let jugs = p ? elegibles(b, p, invs, p.entre && !p.participantes ? await rankingBase(sb, p) : undefined) : [];
  let soy = jugs.some(j => j.id === yo.id);
  const sin_nombre = !!inv && !inv.nombre;
  // Un ensayo ajeno no se le muestra a nadie más; si el torneo oficial ya se jugó, sigue viendo ese resultado.
  if (p?.tipo === 'ensayo' && !soy && !(sin_nombre && p.estado === 'espera')) p = null;
  if (!p && abierta && yo.tipo !== 'admin') { p = (await definicion(sb, b.cfg.oficial_id)).ultima; jugs = p?.participantes || []; soy = jugs.some(j => j.id === yo.id); }
  if (yo.tipo !== 'admin' && !abierta && p?.tipo !== 'ensayo') return { server_now: now, visible: false };
  const out: any = { server_now: now, visible: true, yo: { ...yo, sin_nombre }, partida: p ? publica(p) : null, participo: soy };
  if (sin_nombre) return { ...out, partida: null };
  if (!p) return out;
  if (body.fotos) out.fotos = await firmarFotos(sb, b, p.resultado?.ranking || jugs);
  if (p.estado === 'finalizada' && p.resultado) {
    const f = p.resultado.ranking.find(x => x.id === yo.id);
    if (f) out.mio = p.desempate_de && f.des ? f.des : { capturas: f.capturas, promedio: f.promedio };
    if (p.paso >= 3) out.resultado = p.resultado;       // el podio se descubre primero en la pantalla
    if (p.paso >= 5) out.credito = { casa: p.casa_ganadora, puntos: p.puntos };
    return out;
  }
  if (!soy) { out.motivo = p.participantes ? 'ya_empezo' : p.entre ? 'desempate' : b.cfg.excluidos.includes(yo.prof || '') ? 'excluido' : 'no_habilitado'; return out; }

  if (p.estado === 'espera' || p.estado === 'en_curso') {
    const row: any = { partida: p.id, jugador: yo.id, visto_at: new Date(now).toISOString() };
    if (p.estado === 'espera' && typeof body.listo === 'boolean') row.listo = body.listo;
    if (body.permisos && typeof body.permisos === 'object') row.permisos = { camara: !!body.permisos.camara, orientacion: !!body.permisos.orientacion };
    await uno(sb.from('quidditch_jugadores').upsert(row, { onConflict: 'partida,jugador' }));
  }
  if (p.estado === 'espera') { out.sala = conSala(jugs, await leerSala(sb, p), now).map(({ permisos, ...j }) => j); return out; }
  if (p.estado === 'en_curso') {
    const dur = p.duracion_seg * 1000, ms = now - T(p.inicio_at);
    const mias = await uno<{ n: number; ct: number }[]>(sb.from('quidditch_capturas').select('n,ct').eq('partida', p.id).eq('jugador', yo.id).order('n'));
    const juego = new Partido(new Vuelo(p.seed, dur, limpiarDificultad(p.dificultad)), (mias || []).map(c => c.ct));
    const lista: any[] = Array.isArray(body.capturas) ? body.capturas.slice(0, 60) : [], nuevas: any[] = [];
    for (const x of lista) {
      const c: Captura = { n: Number(x?.n), ct: Number(x?.ct), az: Number(x?.az), el: Number(x?.el) };
      if (c.n < juego.actual.n) continue;                                   // reenvío de una captura ya contada
      if (c.ct > ms + Q.ADELANTO_MS || !juego.probar(c)) break;             // las siguientes dependen de esta
      juego.anotar(c.ct); nuevas.push({ partida: p.id, jugador: yo.id, n: c.n, ct: c.ct });
    }
    if (nuevas.length) {
      // Si otra pestaña del mismo jugador guardó antes la misma Snitch, vale la primera.
      const g = await uno<{ n: number }[]>(sb.from('quidditch_capturas').upsert(nuevas, { onConflict: 'partida,jugador,n', ignoreDuplicates: true }).select('n'));
      if (!g || g.length < nuevas.length) out.capturas = (await uno<{ ct: number }[]>(sb.from('quidditch_capturas').select('n,ct').eq('partida', p.id).eq('jugador', yo.id).order('n'))).map(c => c.ct);
      await avisar(sb, 'captura');
    }
    out.capturas ||= juego.cts;
  }
  return out;
}

/* ── Televisión ── */
async function vistaTV(sb: SupabaseClient, b: Base, query: any, now: number, admin: boolean) {
  let puede = admin;
  if (!puede && query.k) puede = String(query.k) === (await uno<any>(sb.from('copa_config').select('proyector_clave').eq('id', 1).maybeSingle()))?.proyector_clave;
  if (!puede && UUID.test(String(query.pantalla || ''))) puede = !!(await uno<any>(sb.from('timos_pantallas').select('vinculada_at').eq('id', query.pantalla).maybeSingle()))?.vinculada_at;
  if (!puede) return bad('sin_permiso', 403);
  const p = await leerPartida(sb, b.cfg.partida_actual);
  await cerrarSiTermino(sb, b, p, now);
  if (!p || p.estado === 'anulada') return ok({ server_now: now, partida: null });
  const jugs = elegibles(b, p, p.participantes ? [] : await leerInvitados(sb), p.entre && !p.participantes ? await rankingBase(sb, p) : undefined);
  const ms = now - T(p.inicio_at);
  const ult: Record<string, number> = {};
  if (p.estado === 'en_curso' && ms >= 0) for (const [id, c] of await todasLasCapturas(sb, p)) { const x = c.filter(t => t <= ms); if (x.length) ult[id] = Math.max(...x); }
  // Sin cantidades: solo cuándo fue la última captura de cada uno, para encender su retrato.
  const sala = conSala(jugs, p.estado === 'finalizada' ? [] : await leerSala(sb, p), now).filter(j => p.estado !== 'espera' || j.tipo !== 'admin' || j.conectado)
    .map(({ permisos, ...j }) => ({ ...j, ult: ult[j.id] ?? null }));
  const r = p.estado === 'finalizada' ? p.resultado : null, out: any = {};
  if (r) {
    const [g, s, t] = r.ranking;
    if (r.empate) { if (p.paso >= 3) out.empate = r.ranking.filter(f => r.empate!.includes(f.id)); }
    else out.podio = { tercero: p.paso >= 1 ? t || null : null, segundo: p.paso >= 2 ? s || null : null, ganador: p.paso >= 3 ? g : null };
    if (p.paso >= 4) out.ranking = r.ranking;
    // Si en un ensayo gana la Dirección, que no tiene casa, se usa la del mejor profesor para poder ver la animación.
    const ejemplo = g?.tipo === 'admin' ? r.ranking.find(f => creditoDe(b, f, 1).casa) || g : g;
    if (p.paso >= 5) out.credito = p.tipo === 'ensayo' ? { ...creditoDe(b, ejemplo, b.cfg.puntos), ensayo: true } : { casa: p.casa_ganadora, puntos: p.puntos, tipo: g.tipo };
  }
  return ok({ server_now: now, partida: { ...publica(p), seed: null }, participantes: sala, ...out, ...(query.fotos ? { fotos: await firmarFotos(sb, b, r?.ranking || jugs) } : {}) });
}
/** Solo un profesor en competencia suma para su casa. Un visitante o la anfitriona honoraria, no; y el premio no pasa al segundo. */
function creditoDe(b: Base, f: Fila | undefined, puntos: number) {
  const pr = f?.prof && (f.tipo === 'prof' || f.tipo === 'simulado') ? b.profs.find(x => x.id === f.prof) : undefined;
  const casa = pr && !pr.honorario && pr.house && CASAS.includes(pr.house) ? pr.house : null;
  return { casa, puntos: casa ? puntos : 0, tipo: f?.tipo };
}

/* ── Dirección ── */
async function vistaAdmin(sb: SupabaseClient, b: Base, now: number) {
  const p = await leerPartida(sb, b.cfg.partida_actual);
  await cerrarSiTermino(sb, b, p, now); await fijarOficial(sb, b, p);
  const [invs, partidas, cc, tv, def] = await Promise.all([
    leerInvitados(sb), uno<Partida[]>(sb.from('quidditch_partidas').select('*').order('created_at', { ascending: false }).limit(30)),
    uno<any>(sb.from('copa_config').select('proyector_clave').eq('id', 1).maybeSingle()),
    sb.from('timos_pantallas').select('vinculada_at,visto_at'), definicion(sb, b.cfg.oficial_id),
  ]);
  let sala: any[] = [], vivo: any = null;
  if (p) {
    sala = conSala(elegibles(b, p, invs, p.entre && !p.participantes ? await rankingBase(sb, p) : undefined), await leerSala(sb, p), now);
    if (p.estado === 'en_curso') {
      const ms = now - T(p.inicio_at), dur = p.duracion_seg * 1000, c = await todasLasCapturas(sb, p);
      vivo = { ms, etapa: etapaDe(dur, ms), capturas: Object.fromEntries([...c].map(([id, x]) => [id, x.filter(t => t <= ms).length])) };
    }
  }
  const u = def.ultima, r = p?.estado === 'finalizada' ? p.resultado : null;
  const esUltima = !!p && (p.tipo === 'ensayo' || p.id === u?.id);
  return {
    server_now: now, habilitada: !!b.cfg.habilitada_at, config: { duracion_seg: b.cfg.duracion_seg, ensayo_seg: b.cfg.ensayo_seg, dificultad: b.cfg.dificultad, puntos: b.cfg.puntos, proyectar: b.cfg.proyectar },
    profesores: b.profs.map(x => ({ id: x.id, name: x.name, label: x.label, house: x.house, honorario: x.honorario, excluido: b.cfg.excluidos.includes(x.id) })),
    invitados: invs.map(i => ({ id: i.id, token: i.token, etiqueta: i.etiqueta, nombre: i.nombre, prueba: i.prueba, revocado: i.revocado })),
    actual: p ? { ...publica(p), seed: null, resultado: p.resultado, confirmada: !!p.confirmada_at, siguiente: r ? siguientePaso(r, p.paso) : null,
      puedeConfirmar: !!r && !p.confirmada_at && esUltima && (p.paso >= 3), puedeDesempatar: !!r?.empate && !p.confirmada_at && esUltima, credito: r?.ganador ? creditoDe(b, r.ranking[0], b.cfg.puntos) : null } : null,
    sala, vivo, oficial_jugada: !!b.cfg.oficial_id,
    oficial: u ? { id: u.id, confirmada_at: u.confirmada_at, casa: u.casa_ganadora, puntos: u.puntos, empate: !!u.resultado?.empate, ganador: u.resultado?.ganador ? u.resultado.ranking[0] : null } : null,
    partidas: partidas.filter(x => x.estado !== 'espera' && x.estado !== 'en_curso').map(x => ({ id: x.id, tipo: x.tipo, estado: x.estado, desempate: !!x.desempate_de, created_at: x.created_at, n: x.participantes?.length || 0, resultado: x.resultado, vale: x.id === u?.id, confirmada: !!x.confirmada_at })),
    pantallas: tv.error ? 0 : ((tv.data || []) as any[]).filter(x => x.vinculada_at && now - T(x.visto_at) < CONECTADO_MS).length,
    proyector_clave: cc?.proyector_clave || null,
  };
}

export async function handleQuidditch(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}, now = Date.now()) {
  const b = await cargar(sb);
  if (!b) return query.aviso ? ok({ server_now: now, visible: false }) : bad('quidditch_sin_configurar', 503);
  const accion = method === 'GET' ? 'sync' : String(body?.accion || '');
  const who = await whoIs(sb, headers);

  if (method === 'GET' && query.tv) return vistaTV(sb, b, query, now, !!who.admin);
  if (method === 'GET' && query.admin) return who.admin ? ok(await vistaAdmin(sb, b, now)) : bad('sin_permiso', 403);
  if (method === 'GET' && query.aviso) {
    const p = who.profId ? await leerPartida(sb, b.cfg.partida_actual) : null;
    const ens = p?.tipo === 'ensayo' && (p.estado === 'espera' || p.estado === 'en_curso') && !!p.convocados?.reales?.includes(who.profId!);
    const vis = !!who.profId && (ens || (!!b.cfg.habilitada_at && !b.cfg.excluidos.includes(who.profId)));
    return ok({ server_now: now, visible: vis, ensayo: ens, terminada: !ens && !!b.cfg.oficial_id, clave: ens ? p!.id : b.cfg.habilitada_at });
  }

  // ── Jugadores ──
  if (accion === 'sync' || accion === 'nombre') {
    const tok = clean(String(headers['x-quidditch-invitado'] || ''));
    const inv = tok ? await uno<Inv | null>(sb.from('quidditch_invitados').select('*').eq('token', tok).maybeSingle()) : null;
    if (inv?.revocado) return bad('revocado', 401);
    let yo: Jug | null = null;
    if (query.como === 'admin' && who.admin) yo = ADMIN;
    else if (inv) yo = jugInv(inv);
    else if (who.profId) { const x = b.profs.find(y => y.id === who.profId); if (x) yo = jugProf(x); }
    else if (who.admin) yo = ADMIN;
    if (!yo) return bad('credencial', 401);
    if (accion === 'nombre') {
      if (!inv) return bad('sin_permiso', 403);
      const nombre = String(body.nombre || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (nombre.length < 2) return bad('nombre_corto');
      await uno(sb.from('quidditch_invitados').update({ nombre }).eq('id', inv.id));
      inv.nombre = nombre; yo = jugInv(inv);
    }
    return ok(await vistaJugador(sb, b, yo, inv, now, method === 'GET' ? { fotos: query.fotos } : body || {}));
  }

  // ── Dirección ──
  if (!who.admin) return bad('sin_permiso', 403);
  const at = new Date(now).toISOString();
  const log = (a: string, detalle: any = {}) => sb.from('copa_log').insert({ accion: 'quidditch_' + a, detalle });
  const config = async (row: Partial<Cfg>) => { await uno(sb.from('quidditch_config').update({ ...row, updated_at: at }).eq('id', 1)); Object.assign(b.cfg, row); };
  const fin = async () => { await avisar(sb); return ok(await vistaAdmin(sb, b, now)); };
  const p = await leerPartida(sb, b.cfg.partida_actual);
  await cerrarSiTermino(sb, b, p, now); await fijarOficial(sb, b, p);
  const abierta = !!p && (p.estado === 'espera' || p.estado === 'en_curso');
  const proclamada = async () => !!(await uno<any>(sb.from('copa_config').select('proclamado_at').eq('id', 1).maybeSingle()))?.proclamado_at;

  switch (accion) {
    case 'habilitar': {
      if (body.valor) { if (!b.cfg.habilitada_at) await config({ habilitada_at: at }); }
      else {
        if (p?.tipo === 'oficial' && p.estado === 'en_curso') return bad('partida_en_curso', 409);
        const antes = b.cfg.habilitada_at;
        await config({ habilitada_at: null });
        if (antes) { const { error } = await sb.from('notificaciones').delete().eq('clave', 'min:quidditch:' + antes); if (error) console.error('quidditch aviso', error.message); }
      }
      await log(body.valor ? 'habilitar' : 'ocultar');
      return fin();
    }
    case 'config': {
      const row: Partial<Cfg> = {};
      if (body.duracion_seg !== undefined) { const n = Number(body.duracion_seg); if (!Number.isInteger(n) || n < 30 || n > 600) return bad('duracion_invalida'); row.duracion_seg = n; }
      if (body.ensayo_seg !== undefined) { const n = Number(body.ensayo_seg); if (!Number.isInteger(n) || n < 15 || n > 600) return bad('duracion_invalida'); row.ensayo_seg = n; }
      if (body.dificultad) row.dificultad = limpiarDificultad(body.dificultad);
      await config(row); await log('config', row);
      return fin();
    }
    case 'excluir': {
      const x = b.profs.find(y => y.id === String(body.prof || ''));
      if (!x) return bad('profesor_invalido');
      if (p?.tipo === 'oficial' && p.estado === 'en_curso') return bad('partida_en_curso', 409);
      await config({ excluidos: [...b.cfg.excluidos.filter(i => i !== x.id), ...(body.valor ? [x.id] : [])] });
      return fin();
    }
    case 'invitado':
      await uno(sb.from('quidditch_invitados').insert({ etiqueta: String(body.etiqueta || '').slice(0, 60), prueba: !!body.prueba }));
      return fin();
    case 'revocar':
      if (!UUID.test(String(body.id || ''))) return bad('invitado_invalido');
      await uno(sb.from('quidditch_invitados').update({ revocado: body.valor !== false }).eq('id', body.id));
      return fin();
    case 'crear': {
      if (abierta) return bad('hay_sala_abierta', 409);
      const row: any = { tipo: 'oficial', seed: Math.floor(Math.random() * 2 ** 31), duracion_seg: b.cfg.duracion_seg, dificultad: b.cfg.dificultad };
      if (body.tipo === 'desempate') {
        // La definición en pantalla: la de un ensayo o la oficial. Una partida de desempate cancelada se puede volver a abrir.
        const raiz = p && p.estado !== 'anulada' ? p.desempate_de || p.id : null;
        const u = raiz ? (await definicion(sb, raiz)).ultima : null;
        if (!u?.resultado?.empate || u.confirmada_at) return bad('sin_empate', 409);
        Object.assign(row, { tipo: u.tipo, desempate_de: raiz, entre: u.resultado.empate, duracion_seg: u.tipo === 'ensayo' ? b.cfg.ensayo_seg : b.cfg.duracion_seg });
      } else if (body.tipo === 'ensayo') {
        const reales = (Array.isArray(body.reales) ? body.reales : []).map(String).filter((id: string) => b.profs.some(x => x.id === id));
        Object.assign(row, { tipo: 'ensayo', duracion_seg: b.cfg.ensayo_seg, convocados: { reales, simulados: Math.min(9, Math.max(0, Math.round(Number(body.simulados)) || 0)) } });
      } else if (body.tipo !== 'oficial') return bad('tipo_invalido');
      else if (b.cfg.oficial_id) return bad('oficial_jugada', 409);
      const n = await uno<{ id: string }>(sb.from('quidditch_partidas').insert(row).select('id').single());
      await config({ partida_actual: n.id, proyectar: true });
      await log('sala', { tipo: row.tipo, desempate: !!row.desempate_de, id: n.id });
      return fin();
    }
    case 'iniciar': {
      if (!p || p.estado !== 'espera') return bad('sin_sala', 409);
      if (p.tipo === 'oficial' && !b.cfg.habilitada_at) return bad('sin_habilitar', 409);
      const sala = conSala(elegibles(b, p, await leerInvitados(sb), await rankingBase(sb, p)), await leerSala(sb, p), now);
      const parts: Jug[] = sala.filter(j => j.listo).map(({ conectado, listo, permisos, ...j }) => j);
      if (!parts.length) return bad('nadie_listo', 409);
      if (p.entre && parts.length < p.entre.length) return bad('faltan_empatados', 409);
      const seg = p.tipo === 'ensayo' ? b.cfg.ensayo_seg : b.cfg.duracion_seg, ini = now + Q.CUENTA_MS + Q.ANTICIPO_MS;
      const h = await uno<any[]>(sb.from('quidditch_partidas').update({ estado: 'en_curso', participantes: parts, duracion_seg: seg, dificultad: b.cfg.dificultad, inicio_at: new Date(ini).toISOString(), fin_at: new Date(ini + seg * 1000).toISOString() }).eq('id', p.id).eq('estado', 'espera').select('id'));
      if (!h?.length) return bad('sin_sala', 409);
      await log('iniciar', { partida: p.id, tipo: p.tipo, jugadores: parts.map(j => j.id) });
      return fin();
    }
    case 'cancelar': {
      if (!p || !abierta) return bad('sin_sala', 409);
      await uno(sb.from('quidditch_partidas').update({ estado: 'cancelada' }).eq('id', p.id).in('estado', ['espera', 'en_curso']));
      await log('cancelar', { partida: p.id, estado: p.estado });
      return fin();
    }
    case 'cerrar_sala': {
      if (p?.estado === 'en_curso') return bad('partida_en_curso', 409);
      if (p?.estado === 'espera') await uno(sb.from('quidditch_partidas').update({ estado: 'cancelada' }).eq('id', p.id).eq('estado', 'espera'));
      await config({ partida_actual: null, proyectar: false });
      return fin();
    }
    case 'revelar': {
      if (!p?.resultado || p.estado !== 'finalizada') return bad('sin_resultado', 409);
      const s = siguientePaso(p.resultado, p.paso);
      // `desde` evita que un doble toque se saltee un puesto.
      if (!s || Number(body.desde) !== p.paso) return bad('desactualizado', 409);
      const h = await uno<any[]>(sb.from('quidditch_partidas').update({ paso: s }).eq('id', p.id).eq('paso', p.paso).select('id'));
      if (!h?.length) return bad('desactualizado', 409);
      return fin();
    }
    case 'confirmar': {
      if (!p?.resultado || p.estado !== 'finalizada') return bad('sin_resultado', 409);
      if (p.confirmada_at) return bad('ya_confirmada', 409);
      if (p.resultado.empate && !body.sin_ganador) return bad('hay_empate', 409);
      if (p.paso < 3) return bad('sin_revelar', 409);
      const c = p.resultado.ganador && p.tipo === 'oficial' ? creditoDe(b, p.resultado.ranking[0], b.cfg.puntos) : { casa: null, puntos: 0 };
      if (p.tipo === 'oficial') {
        if (await proclamada()) return bad('proclamada', 409);
        if ((await definicion(sb, b.cfg.oficial_id)).ultima?.id !== p.id) return bad('no_vale', 409);
      }
      // Un único cambio de estado define el premio: la Copa lo lee de acá, así que no puede acreditarse dos veces.
      const h = await uno<any[]>(sb.from('quidditch_partidas').update({ confirmada_at: at, casa_ganadora: c.casa, puntos: c.puntos, paso: p.resultado.empate ? 3 : 5 }).eq('id', p.id).eq('estado', 'finalizada').is('confirmada_at', null).select('id'));
      if (!h?.length) return bad('ya_confirmada', 409);
      await log('confirmar', { partida: p.id, tipo: p.tipo, ganador: p.resultado.ganador, ...c });
      return fin();
    }
    case 'proyectar':
      await config({ proyectar: !!body.valor });
      return fin();
    case 'reproyectar': {
      if (abierta) return bad('hay_sala_abierta', 409);
      const u = (await definicion(sb, b.cfg.oficial_id)).ultima;
      if (!u) return bad('sin_oficial', 409);
      await config({ partida_actual: u.id, proyectar: true });
      return fin();
    }
    case 'anular_oficial': {
      if (body.confirmar !== 'ANULAR') return bad('falta_confirmar');
      const id = b.cfg.oficial_id;
      if (!id) return bad('sin_oficial', 409);
      if (await proclamada()) return bad('proclamada', 409);
      if (abierta && p!.desempate_de === id && p!.estado === 'en_curso') return bad('partida_en_curso', 409);
      await uno(sb.from('quidditch_partidas').update({ estado: 'anulada' }).eq('desempate_de', id));
      await uno(sb.from('quidditch_partidas').update({ estado: 'anulada' }).eq('id', id));
      await config({ oficial_id: null, ...(p && (p.id === id || p.desempate_de === id) ? { partida_actual: null } : {}) });
      await log('anular_oficial', { partida: id });
      return fin();
    }
  }
  return bad('accion');
}
