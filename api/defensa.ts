// Defensa contra las Artes Oscuras: misión extraordinaria multijugador (ver supabase/10-defensa.sql y api/_defensa.ts).
//
//  Quién juega: profesor (X-Claustro-Codigo), mago visitante (X-Defensa-Invitado) o la Dirección en partidas de prueba (?como=admin).
//  GET  ?aviso=1                 → ¿hay que mostrar la alerta en la web? (solo profesores; antes de la hora: nada)
//  GET  / POST {accion:'sync'}   → sala de espera, reloj del servidor, estado propio y quién necesita rescate.
//                                  En la partida, 'sync' trae los eventos del celular (derrotas, golpes, Protego).
//  POST {accion:'episkey', obj, n} → rescate (uno solo por caída, lo garantiza la base).
//  POST {accion:'nombre', nombre}  → el mago visitante dice cómo se llama.
//  GET  ?tv=1&k=CLAVE[&p=partida] → resultados para la televisión (clave del proyector de la Copa).
//  ?quidditch=1                    → Torneo de Quidditch (api/_quidditch.ts): comparte esta función porque Vercel Hobby admite 12.
//  GET  ?admin=1 · POST Dirección: config | excluir | invitado | revocar | crear | iniciar | cancelar | reiniciar | cerrar_sala | anular_oficial
import type { SupabaseClient } from '@supabase/supabase-js';
import { clean, errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import { consolidar, etapaEn, Evento, Fila, ganadorFinal, PartidaMin, R, Resultado, simular } from './_defensa.js';
import { handleQuidditch } from './_quidditch.js';

const T = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);
const PUNTOS_CASA = 10;
const CONECTADO_MS = 12_000;

interface Cfg { habilitada: boolean; disponible_at: string; duracion_seg: number; excluidos: string[]; partida_actual: string | null; oficial_id: string | null }
interface Prof { id: string; name: string; label: string; house: string | null; honorario: boolean; silhouette: number; slot: number; selfie_path?: string | null; cromo_path?: string | null; avatar?: string | null; cromo_focus?: any }
interface Inv { id: string; token: string; etiqueta: string; nombre: string | null; prueba: boolean; revocado: boolean; created_at: string }
interface Partida extends PartidaMin { seed: number; duracion_seg: number; entre: string[] | null; participantes: Jug[] | null; inicio_at: string | null; reemplaza: string | null; created_at: string }
interface Jug { id: string; nombre: string; label: string; casa: string | null; tipo: 'prof' | 'invitado' | 'admin'; sil?: number; compite?: boolean }
interface Pres { jugador: string; listo: boolean; permisos: any; visto_at: string }

const ok = (json: any) => ({ status: 200, json });
const bad = (error: string, status = 400) => ({ status, json: { error } });
const faltaTabla = (e: any) => /does not exist|relation|schema cache/i.test(String(e?.message));

async function cargarBase(sb: SupabaseClient) {
  const [c, pr] = await Promise.all([
    sb.from('defensa_config').select('*').eq('id', 1).maybeSingle(),
    sb.from('profesores').select('id,name,label,house,honorario,silhouette,slot,selfie_path,cromo_path,avatar,cromo_focus').order('slot'),
  ]);
  if (c.error) { if (faltaTabla(c.error)) return null; throw c.error; }
  if (pr.error) throw pr.error;
  if (!c.data) return null;
  const cfg = c.data as Cfg; cfg.excluidos ||= [];
  return { cfg, profs: (pr.data || []) as Prof[] };
}
type Base = NonNullable<Awaited<ReturnType<typeof cargarBase>>>;
const visible = (cfg: Cfg, now: number) => cfg.habilitada && now >= T(cfg.disponible_at);

async function partida(sb: SupabaseClient, id: string | null | undefined): Promise<Partida | null> {
  if (!id) return null;
  const { data, error } = await sb.from('defensa_partidas').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as Partida | null;
}
const jugProf = (p: Prof): Jug => ({ id: 'p:' + p.id, nombre: p.name, label: p.label, casa: p.house, tipo: 'prof', sil: p.silhouette, compite: !p.honorario && !!p.house });
const jugInv = (i: Inv): Jug => ({ id: 'g:' + i.id, nombre: i.nombre || 'Mago visitante', label: 'Mago visitante', casa: null, tipo: 'invitado' });
const ADMIN: Jug = { id: 'a', nombre: 'La Dirección', label: 'Modo prueba', casa: null, tipo: 'admin' };

/** Quién puede jugar en esta partida (sin importar si se conectó). */
function elegibles(b: Base, p: Partida, invs: Inv[], vis: boolean): Jug[] {
  if (p.participantes) return p.participantes;
  const profs = b.profs.filter(x => !b.cfg.excluidos.includes(x.id)).map(jugProf);
  const guests = invs.filter(i => !i.revocado && i.nombre);
  if (p.tipo === 'desempate') {
    const all = [...b.profs.map(jugProf), ...guests.map(jugInv)];
    return (p.entre || []).map(id => all.find(j => j.id === id)).filter(Boolean) as Jug[];
  }
  if (p.tipo === 'oficial') return [...profs, ...guests.filter(i => !i.prueba).map(jugInv)];
  return [ADMIN, ...(vis ? profs : []), ...guests.map(jugInv)];
}

async function firmarAvatares(sb: SupabaseClient, profs: Prof[]) {
  const want = profs.map(p => ({ id: 'p:' + p.id, path: p.avatar === 'cromo' && p.cromo_path ? p.cromo_path : p.selfie_path, cromo: p.avatar === 'cromo' && !!p.cromo_path, focus: p.cromo_focus })).filter(w => w.path);
  const out: Record<string, { src: string; cromo: boolean; focus?: any }> = {};
  if (!want.length) return out;
  try {
    const { data } = await sb.storage.from('retratos').createSignedUrls(want.map(w => w.path!), 3600);
    (data || []).forEach((s: any, i: number) => { if (s?.signedUrl) out[want[i].id] = { src: s.signedUrl, cromo: want[i].cromo, focus: want[i].focus }; });
  } catch { /* sin fotos: siluetas */ }
  return out;
}

/** Aviso instantáneo a los celulares (sin datos: cada uno vuelve a consultar). Si falla, el sondeo lo cubre. */
async function avisar(sb: SupabaseClient, tipo = 'cambio') {
  try {
    const ch: any = (sb as any).channel?.('claustro-defensa');
    if (ch?.httpSend) await ch.httpSend(tipo, { t: Date.now() }, { timeout: 2000 });
    if (ch) (sb as any).removeChannel?.(ch);
  } catch { /* sin tiempo real */ }
}

async function eventos(sb: SupabaseClient, pid: string): Promise<Evento[]> {
  const { data, error } = await sb.from('defensa_eventos').select('id,jugador,tipo,clave,datos,ct').eq('partida', pid).order('id');
  if (error) throw error;
  return (data || []) as Evento[];
}
const filaDe = (j: Jug, s: any): Fila => ({ id: j.id, nombre: j.nombre, label: j.label, casa: j.casa, tipo: j.tipo, sil: j.sil, pm: s?.pm || 0, kills: s?.kills || 0, dementores: s?.dementores || 0, rescates: s?.rescates || 0, dano: s?.dano || 0, caidas: s?.caidas || 0 });

/** Si la partida terminó, consolida los resultados una sola vez (la condición «resultado is null» impide repetir). */
async function cerrarSiTermino(sb: SupabaseClient, b: Base, p: Partida, now: number, evs?: Evento[]) {
  if (p.estado !== 'en_curso' || !p.fin_at || now < T(p.fin_at) + R.MARGEN_MS) return false;
  evs ||= await eventos(sb, p.id);
  const parts = p.participantes || [];
  const dur = p.duracion_seg * 1000;
  const { st } = simular(p.seed, dur, parts.map(j => j.id), evs, dur);
  const res: Resultado = { ...consolidar(parts.map(j => filaDe(j, st.get(j.id)))), at: new Date(T(p.fin_at)).toISOString(), tipo: p.tipo };
  const { data, error } = await sb.from('defensa_partidas').update({ estado: 'finalizada', resultado: res, updated_at: new Date(now).toISOString() })
    .eq('id', p.id).eq('estado', 'en_curso').is('resultado', null).select('id');
  if (error) throw error;
  if (data && data.length) {
    p.estado = 'finalizada'; p.resultado = res;
    if (p.tipo === 'oficial') {
      const { data: c } = await sb.from('defensa_config').update({ oficial_id: p.id, updated_at: new Date(now).toISOString() }).eq('id', 1).is('oficial_id', null).select('id');
      if (c?.length) b.cfg.oficial_id = p.id;
    }
    await sb.from('copa_log').insert({ accion: 'defensa_fin', detalle: { partida: p.id, tipo: p.tipo, ganador: res.ganador, empate: res.empate } });
    await avisar(sb, 'fin');
    return true;
  }
  const again = await partida(sb, p.id); if (again) Object.assign(p, again);
  return false;
}

/** Vista pública de una partida (sin estadísticas ajenas mientras se juega). */
function partidaPublica(p: Partida | null) {
  if (!p) return null;
  return { id: p.id, tipo: p.tipo, estado: p.estado, seed: p.estado === 'espera' ? null : p.seed, duracion_seg: p.duracion_seg, inicio_at: T(p.inicio_at) || null, fin_at: T(p.fin_at) || null };
}

/* ── Identidad del jugador ── */
async function identidad(sb: SupabaseClient, headers: Record<string, any>, query: any, b: Base) {
  const who = await whoIs(sb, headers);
  const tok = clean(String(headers['x-defensa-invitado'] || ''));
  let inv: Inv | null = null;
  if (tok) {
    const { data, error } = await sb.from('defensa_invitados').select('*').eq('token', tok).maybeSingle();
    if (error && !faltaTabla(error)) throw error;
    inv = (data as Inv) || null;
  }
  let yo: Jug | null = null;
  if (query.como === 'admin' && who.admin) yo = ADMIN;
  else if (inv && !inv.revocado) yo = jugInv(inv);
  else if (who.profId && (visible(b.cfg, Date.now()) || !who.admin)) { const p = b.profs.find(x => x.id === who.profId); if (p) yo = jugProf(p); }
  // La Dirección con sesión iniciada juega las pruebas aunque abra /defensa sin ?como=admin.
  else if (who.admin) yo = ADMIN;
  return { who, inv, yo };
}

/* ── Lo que ve un jugador ── */
async function vistaJugador(sb: SupabaseClient, b: Base, yo: Jug, inv: Inv | null, now: number, body: any) {
  const vis = visible(b.cfg, now);
  const base: any = { server_now: now, visible: vis, yo: { ...yo, sin_nombre: !!inv && !inv.nombre, prueba_solo: !!inv?.prueba } };
  // Antes de la hora (o sin habilitar) la misión no existe para nadie más que la Dirección y los invitados de prueba.
  const p = await partida(sb, b.cfg.partida_actual);
  const puedeVer = yo.tipo === 'admin' || vis || (inv?.prueba && p?.tipo === 'prueba');
  if (!puedeVer) return { server_now: now, visible: false };
  base.visible = true;
  if (base.yo.sin_nombre) return { ...base, partida: null };
  if (!p) return { ...base, partida: null, sala: [] };
  if (p.tipo === 'oficial' && yo.tipo === 'admin') return { ...base, partida: { ...partidaPublica(p), ajena: true } };
  const { data: invs } = await sb.from('defensa_invitados').select('*');
  const eleg = elegibles(b, p, (invs || []) as Inv[], vis);
  const soy = eleg.some(j => j.id === yo.id);
  const out: any = { ...base, partida: partidaPublica(p), participo: soy };
  if (p.tipo === 'prueba' && yo.tipo === 'prof' && !vis) return { server_now: now, visible: false };
  if (!soy) { out.motivo = p.participantes ? 'ya_empezo' : b.cfg.excluidos.includes(yo.id.slice(2)) ? 'excluido' : 'no_habilitado'; return out; }

  // Presencia y «listo» (en la sala y durante la partida, para el panel de la Dirección)
  if (p.estado === 'espera' || p.estado === 'en_curso') {
    const row: any = { partida: p.id, jugador: yo.id, visto_at: new Date(now).toISOString() };
    if (p.estado === 'espera' && typeof body.listo === 'boolean') row.listo = body.listo;
    if (body.permisos && typeof body.permisos === 'object') row.permisos = { camara: !!body.permisos.camara, orientacion: !!body.permisos.orientacion, tactil: !!body.permisos.tactil };
    const { error } = await sb.from('defensa_jugadores').upsert(row, { onConflict: 'partida,jugador' });
    if (error) throw error;
  }
  const dur = p.duracion_seg * 1000;
  let evs: Evento[] | undefined;
  if (p.estado === 'en_curso' && p.inicio_at) {
    const ms = now - T(p.inicio_at);
    const lista = Array.isArray(body.eventos) ? body.eventos.slice(0, 60) : [];
    if (lista.length && ms >= -500 && ms <= dur + R.GRACIA_FIN) {
      const rows: any[] = [];
      for (const e of lista) {
        const ct = Math.round(Math.min(Math.max(Number(e?.ct) || 0, ms - R.TOL_RELOJ), ms + 400, dur + R.GRACIA_FIN));
        const c = Math.round(Number(e?.c)), k = Math.round(Number(e?.k));
        if (e?.tipo === 'derrota' && c >= 0) rows.push({ partida: p.id, jugador: yo.id, tipo: 'derrota', clave: `d:${yo.id}:${c}:${ct}`, datos: { c, h: e.h === 'patronum' ? 'patronum' : 'stupefy' }, ct });
        else if (e?.tipo === 'golpe' && c >= 0 && k >= 0) rows.push({ partida: p.id, jugador: yo.id, tipo: 'golpe', clave: `g:${yo.id}:${c}:${k}`, datos: { c, k }, ct });
        else if (e?.tipo === 'protego') rows.push({ partida: p.id, jugador: yo.id, tipo: 'protego', clave: `p:${yo.id}:${ct}`, datos: {}, ct });
      }
      if (rows.length) {
        const { error } = await sb.from('defensa_eventos').upsert(rows, { onConflict: 'partida,clave', ignoreDuplicates: true });
        if (error) throw error;
      }
    }
    evs = await eventos(sb, p.id);
    await cerrarSiTermino(sb, b, p, now, evs);
  } else if (p.estado === 'finalizada') {
    // nada: el resultado ya está consolidado
  }
  out.partida = partidaPublica(p);
  if (p.participantes) {
    const parts = p.participantes;
    if (p.estado === 'en_curso' || p.estado === 'finalizada') {
      evs ||= await eventos(sb, p.id);
      const ms = Math.min(now - T(p.inicio_at), dur);
      const { st } = simular(p.seed, dur, parts.map(j => j.id), evs, ms);
      const s = st.get(yo.id)!;
      out.yo.stats = { vit: s.vit, pm: s.pm, kills: s.kills, dementores: s.dementores, rescates: s.rescates, dano: s.dano, caidas: s.caidas, caido: s.caido, derrotadas: [...s.derrotadas], rescatado_por: s.rescatadoPor ? { nombre: parts.find(j => j.id === s.rescatadoPor!.por)?.nombre || '', ct: s.rescatadoPor.ct } : null };
      if (p.estado === 'en_curso') {
        out.caidos = parts.filter(j => j.id !== yo.id).map(j => ({ j, s: st.get(j.id)! })).filter(x => x.s.caido != null)
          .map(({ j, s }) => ({ id: j.id, nombre: j.nombre, label: j.label, casa: j.casa, tipo: j.tipo, sil: j.sil, hasta: s.caido! + R.CAIDO_MS, n: s.caidas, bonificado: s.bonif < R.MAX_BONIF }));
        if (s.caido != null && ms - s.caido < 2500 && body.eventos?.length) await avisar(sb, 'caida');
      }
    }
    if (p.estado === 'finalizada' && p.resultado) out.resultado = p.resultado;
  }
  if (p.estado === 'espera' || body.fotos) {
    const { data: pres } = await sb.from('defensa_jugadores').select('jugador,listo,permisos,visto_at').eq('partida', p.id);
    const P = new Map(((pres || []) as Pres[]).map(r => [r.jugador, r]));
    out.sala = eleg.map(j => { const r = P.get(j.id); return { ...j, compite: undefined, conectado: !!r && now - T(r.visto_at) < CONECTADO_MS, listo: !!r?.listo }; });
    out.listos = out.sala.filter((j: any) => j.listo && j.conectado).length;
    if (body.fotos) out.fotos = await firmarAvatares(sb, b.profs.filter(x => eleg.some(j => j.id === 'p:' + x.id)));
  }
  return out;
}

/* ── Vista de la Dirección ── */
async function vistaAdmin(sb: SupabaseClient, b: Base, now: number) {
  const pa = await partida(sb, b.cfg.partida_actual);
  if (pa) await cerrarSiTermino(sb, b, pa, now);
  const [inv, pts, cc] = await Promise.all([
    sb.from('defensa_invitados').select('*').order('created_at'),
    sb.from('defensa_partidas').select('id,tipo,estado,seed,duracion_seg,entre,desempate_de,participantes,inicio_at,fin_at,resultado,reemplaza,created_at').order('created_at', { ascending: false }).limit(40),
    sb.from('copa_config').select('proyector_clave').eq('id', 1).maybeSingle(),
  ]);
  if (inv.error) throw inv.error; if (pts.error) throw pts.error;
  const invs = (inv.data || []) as Inv[], partidas = (pts.data || []) as Partida[];
  const vis = visible(b.cfg, now);
  const actual = pa;
  let sala: any[] = [], vivo: any = null;
  if (actual) {
    const { data: pres } = await sb.from('defensa_jugadores').select('jugador,listo,permisos,visto_at').eq('partida', actual.id);
    const P = new Map(((pres || []) as Pres[]).map(r => [r.jugador, r]));
    sala = elegibles(b, actual, invs, true).map(j => { const r = P.get(j.id); return { ...j, conectado: !!r && now - T(r.visto_at) < CONECTADO_MS, listo: !!r?.listo, permisos: r?.permisos || null, visto_at: r?.visto_at || null }; });
    if (actual.estado === 'en_curso' && actual.participantes) {
      const dur = actual.duracion_seg * 1000, ms = Math.min(now - T(actual.inicio_at), dur);
      const { st } = simular(actual.seed, dur, actual.participantes.map(j => j.id), await eventos(sb, actual.id), ms);
      vivo = { ms, etapa: etapaEn(dur, Math.max(0, ms)), jugadores: actual.participantes.map(j => ({ ...filaDe(j, st.get(j.id)), vit: st.get(j.id)!.vit, caido: st.get(j.id)!.caido })) };
    }
  }
  // Acreditación de la casa ganadora
  const gf = ganadorFinal(b.cfg.oficial_id, partidas);
  const profG = gf && gf.id.startsWith('p:') ? b.profs.find(p => 'p:' + p.id === gf.id) : null;
  const oficial = partidas.find(p => p.id === b.cfg.oficial_id) || null;
  return {
    server_now: now, visible: vis,
    config: { habilitada: b.cfg.habilitada, disponible_at: b.cfg.disponible_at, duracion_seg: b.cfg.duracion_seg, partida_actual: b.cfg.partida_actual, oficial_id: b.cfg.oficial_id },
    profesores: b.profs.map(p => ({ id: p.id, name: p.name, label: p.label, house: p.house, honorario: p.honorario, excluido: b.cfg.excluidos.includes(p.id) })),
    invitados: invs.map(i => ({ id: i.id, token: i.token, etiqueta: i.etiqueta, nombre: i.nombre, prueba: i.prueba, revocado: i.revocado, created_at: i.created_at })),
    actual: actual ? { ...partidaPublica(actual), seed: actual.seed, entre: actual.entre, participantes: actual.participantes, reemplaza: actual.reemplaza, resultado: actual.resultado } : null,
    sala, listos: sala.filter(j => j.listo && j.conectado).length, conectados: sala.filter(j => j.conectado).length, vivo,
    partidas: partidas.map(p => ({ id: p.id, tipo: p.tipo, estado: p.estado, created_at: p.created_at, inicio_at: p.inicio_at, fin_at: p.fin_at, desempate_de: p.desempate_de, n: p.participantes?.length || 0, resultado: p.resultado })),
    oficial: oficial ? { id: oficial.id, estado: oficial.estado, resultado: oficial.resultado, fin_at: oficial.fin_at } : null,
    ganador: gf ? { ...gf.fila, partida: gf.partida, at: gf.at } : null,
    credito: gf ? (profG && !profG.honorario && profG.house ? { casa: profG.house, puntos: PUNTOS_CASA, at: gf.at, prof: profG.id, nombre: profG.name } : { casa: null, puntos: 0, motivo: gf.id.startsWith('p:') ? 'honorario' : 'visitante' }) : null,
    proyector_clave: (cc.data as any)?.proyector_clave || null,
  };
}

/* ── Televisión ── */
async function vistaTV(sb: SupabaseClient, b: Base, query: any, now: number, admin: boolean) {
  const { data: cc } = await sb.from('copa_config').select('proyector_clave').eq('id', 1).maybeSingle();
  if (!admin && (!query.k || String(query.k) !== (cc as any)?.proyector_clave)) return bad('sin_permiso', 403);
  const { data, error } = await sb.from('defensa_partidas').select('id,tipo,estado,resultado,fin_at,desempate_de,participantes,created_at,inicio_at,duracion_seg').order('created_at', { ascending: false }).limit(40);
  if (error) throw error;
  const partidas = (data || []) as Partida[];
  let p: Partida | undefined;
  if (query.p) p = partidas.find(x => x.id === String(query.p));
  else {
    const gf = ganadorFinal(b.cfg.oficial_id, partidas);
    p = gf ? partidas.find(x => x.id === gf.partida) : partidas.find(x => x.id === b.cfg.oficial_id);
    if (!p) p = partidas.find(x => x.id === b.cfg.partida_actual);
  }
  if (!p) return ok({ server_now: now, partida: null });
  const fotos = await firmarAvatares(sb, b.profs);
  let credito: any = null;
  if (p.estado === 'finalizada' && p.resultado?.ganador && (p.tipo === 'oficial' || p.tipo === 'desempate')) {
    const gf = ganadorFinal(b.cfg.oficial_id, partidas);
    if (gf && gf.partida === p.id) {
      const pr = gf.id.startsWith('p:') ? b.profs.find(x => 'p:' + x.id === gf.id) : null;
      credito = pr && !pr.honorario && pr.house ? { casa: pr.house, puntos: PUNTOS_CASA } : { casa: null, puntos: 0 };
    }
  }
  return ok({
    server_now: now, partida: { id: p.id, tipo: p.tipo, estado: p.estado, inicio_at: T(p.inicio_at) || null, fin_at: T(p.fin_at) || null, duracion_seg: p.duracion_seg },
    participantes: p.participantes || [], resultado: p.estado === 'finalizada' ? p.resultado : null, credito, fotos,
    sil: Object.fromEntries(b.profs.map(x => ['p:' + x.id, x.silhouette])),
  });
}

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}, now = Date.now()) {
  const b = await cargarBase(sb);
  if (!b) return bad('defensa_sin_configurar', 503);
  const accion = String(body?.accion || (method === 'GET' ? 'sync' : ''));

  if (method === 'GET' && query.tv) { const who = await whoIs(sb, headers); return vistaTV(sb, b, query, now, !!who.admin); }
  if (method === 'GET' && query.aviso) {
    const who = await whoIs(sb, headers);
    if (!who.profId || !visible(b.cfg, now)) return ok({ server_now: now, visible: false });
    const p = await partida(sb, b.cfg.partida_actual);
    if (p) await cerrarSiTermino(sb, b, p, now);
    const excl = b.cfg.excluidos.includes(who.profId);
    return ok({ server_now: now, visible: true, excluido: excl, partida: p ? { tipo: p.tipo, estado: p.estado } : null });
  }
  if (method === 'GET' && query.admin) {
    const who = await whoIs(sb, headers);
    if (!who.admin) return bad('sin_permiso', 403);
    return ok(await vistaAdmin(sb, b, now));
  }

  // ── Jugadores ──
  if (accion === 'sync' || accion === 'nombre' || accion === 'episkey') {
    const { inv, yo } = await identidad(sb, headers, query, b);
    if (!yo) return bad(inv?.revocado ? 'revocado' : 'credencial', 401);
    if (accion === 'nombre') {
      if (!inv) return bad('sin_permiso', 403);
      const nombre = String(body.nombre || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (nombre.length < 2) return bad('nombre_corto');
      const { error } = await sb.from('defensa_invitados').update({ nombre }).eq('id', inv.id);
      if (error) throw error;
      inv.nombre = nombre;
      return ok(await vistaJugador(sb, b, jugInv(inv), inv, now, {}));
    }
    if (accion === 'episkey') {
      const p = await partida(sb, b.cfg.partida_actual);
      if (!p || p.estado !== 'en_curso' || !p.participantes || !p.inicio_at) return bad('sin_partida', 409);
      const dur = p.duracion_seg * 1000, ms = now - T(p.inicio_at);
      if (ms < 0 || ms >= dur) return bad('fuera_de_tiempo', 409);
      const ids = p.participantes.map(j => j.id);
      const obj = String(body.obj || '');
      if (!ids.includes(yo.id) || !ids.includes(obj) || obj === yo.id) return bad('sin_permiso', 403);
      const evs = await eventos(sb, p.id);
      const { st } = simular(p.seed, dur, ids, evs, ms);
      const o = st.get(obj)!, s = st.get(yo.id)!;
      if (s.caido != null) return bad('incapacitado', 409);
      if (o.caido == null) return ok({ server_now: now, rescate: false, motivo: 'ya_de_pie' });
      const ins = await sb.from('defensa_eventos').insert({ partida: p.id, jugador: yo.id, tipo: 'episkey', clave: `r:${obj}:${o.caidas}`, datos: { obj, n: o.caidas }, ct: ms });
      if (ins.error) { if (ins.error.code === '23505') return ok({ server_now: now, rescate: false, motivo: 'otro_primero' }); throw ins.error; }
      const bonif = o.bonif < R.MAX_BONIF;
      await avisar(sb, 'rescate');
      return ok({ server_now: now, rescate: true, pm: bonif ? R.RESCATE_PM : 0, nombre: p.participantes.find(j => j.id === obj)?.nombre });
    }
    return ok(await vistaJugador(sb, b, yo, inv, now, body || {}));
  }

  // ── Dirección ──
  const who = await whoIs(sb, headers);
  if (!who.admin) return bad('sin_permiso', 403);
  const log = (a: string, detalle: any) => sb.from('copa_log').insert({ accion: 'defensa_' + a, detalle });
  const setCfg = async (row: Partial<Cfg>, a?: string, extra?: (q: any) => any) => {
    let q: any = sb.from('defensa_config').update({ ...row, updated_at: new Date(now).toISOString() }).eq('id', 1);
    if (extra) q = extra(q);
    const { data, error } = await q.select('id'); if (error) throw error;
    if (a) await log(a, row);
    Object.assign(b.cfg, row);
    return !!data?.length;
  };
  const fin = async () => { await avisar(sb); return ok(await vistaAdmin(sb, b, now)); };
  const actual = await partida(sb, b.cfg.partida_actual);
  switch (accion) {
    case 'config': {
      const row: Partial<Cfg> = {};
      if (typeof body.habilitada === 'boolean') row.habilitada = body.habilitada;
      if (body.disponible_at !== undefined) { const t = T(body.disponible_at); if (!t) return bad('fecha_invalida'); row.disponible_at = new Date(t).toISOString(); }
      if (body.duracion_seg !== undefined) { const n = Math.round(Number(body.duracion_seg)); if (!(n >= 30 && n <= 900)) return bad('duracion_invalida'); row.duracion_seg = n; }
      await setCfg(row, 'config');
      return fin();
    }
    case 'excluir': {
      const pid = String(body.prof || '');
      if (!b.profs.some(p => p.id === pid)) return bad('profesor_invalido');
      if (actual?.participantes && actual.estado === 'en_curso') return bad('partida_en_curso', 409);
      const set = new Set(b.cfg.excluidos); if (body.excluido) set.add(pid); else set.delete(pid);
      await setCfg({ excluidos: b.profs.map(p => p.id).filter(id => set.has(id)) }, body.excluido ? 'excluir' : 'incluir');
      return fin();
    }
    case 'invitado': {
      const { error } = await sb.from('defensa_invitados').insert({ etiqueta: String(body.etiqueta || '').slice(0, 60), prueba: !!body.prueba });
      if (error) throw error;
      await log('invitado', { etiqueta: body.etiqueta, prueba: !!body.prueba });
      return fin();
    }
    case 'revocar': {
      const { error } = await sb.from('defensa_invitados').update({ revocado: body.revocado !== false }).eq('id', String(body.id || ''));
      if (error) throw error;
      await log(body.revocado !== false ? 'revocar' : 'restituir', { id: body.id });
      return fin();
    }
    case 'crear': {
      const tipo = String(body.tipo);
      if (!['oficial', 'prueba', 'desempate'].includes(tipo)) return bad('tipo_invalido');
      if (actual && (actual.estado === 'espera' || actual.estado === 'en_curso')) return bad('hay_sala_abierta', 409);
      const row: any = { tipo, seed: Math.floor(Math.random() * 2 ** 31), duracion_seg: b.cfg.duracion_seg };
      if (tipo === 'oficial' && b.cfg.oficial_id) return bad('oficial_jugada', 409);
      if (tipo === 'desempate') {
        const of = await partida(sb, b.cfg.oficial_id);
        if (!of?.resultado?.empate) return bad('sin_empate', 409);
        const { data: prev } = await sb.from('defensa_partidas').select('id,tipo,estado,resultado,fin_at,desempate_de').eq('desempate_de', of.id);
        if (ganadorFinal(of.id, [of, ...((prev || []) as PartidaMin[])])) return bad('ya_resuelto', 409);
        const ult = ((prev || []) as PartidaMin[]).filter(p => p.estado === 'finalizada' && p.resultado?.empate).sort((a, z) => Date.parse(z.fin_at || '') - Date.parse(a.fin_at || ''))[0];
        row.entre = ult?.resultado?.empate || of.resultado.empate; row.desempate_de = of.id;
      }
      const { data, error } = await sb.from('defensa_partidas').insert(row).select('id').single();
      if (error) throw error;
      await setCfg({ partida_actual: (data as any).id }, 'crear', undefined);
      await log('sala', { tipo, id: (data as any).id });
      return fin();
    }
    case 'iniciar': {
      if (!actual || actual.estado !== 'espera') return bad('sin_sala', 409);
      if (actual.tipo === 'oficial' && !visible(b.cfg, now)) return bad('mision_oculta', 409);
      const { data: invs } = await sb.from('defensa_invitados').select('*');
      const eleg = elegibles(b, actual, (invs || []) as Inv[], visible(b.cfg, now));
      const { data: pres } = await sb.from('defensa_jugadores').select('jugador,listo,visto_at').eq('partida', actual.id);
      const listos = new Set(((pres || []) as Pres[]).filter(r => r.listo && now - T(r.visto_at) < CONECTADO_MS * 2).map(r => r.jugador));
      const parts = eleg.filter(j => listos.has(j.id));
      if (!parts.length) return bad('nadie_listo', 409);
      const dur = actual.duracion_seg * 1000;
      const inicio = now + R.CUENTA_MS + R.MARGEN_MS;
      const { data, error } = await sb.from('defensa_partidas').update({ estado: 'en_curso', participantes: parts, inicio_at: new Date(inicio).toISOString(), fin_at: new Date(inicio + dur).toISOString(), updated_at: new Date(now).toISOString() })
        .eq('id', actual.id).eq('estado', 'espera').select('id');
      if (error) throw error;
      if (!data?.length) return bad('sin_sala', 409);
      await log('iniciar', { partida: actual.id, tipo: actual.tipo, jugadores: parts.map(j => j.id) });
      await avisar(sb, 'inicio');
      return ok(await vistaAdmin(sb, b, now));
    }
    case 'cancelar': {
      if (!actual || (actual.estado !== 'espera' && actual.estado !== 'en_curso')) return bad('sin_sala', 409);
      const { error } = await sb.from('defensa_partidas').update({ estado: 'cancelada', updated_at: new Date(now).toISOString() }).eq('id', actual.id).in('estado', ['espera', 'en_curso']);
      if (error) throw error;
      await log('cancelar', { partida: actual.id, estado: actual.estado });
      return fin();
    }
    case 'reiniciar': {
      // Una partida cancelada vuelve a empezar como una sala nueva (las criaturas y los eventos viejos no se reutilizan).
      const vieja = await partida(sb, String(body.partida || b.cfg.partida_actual || ''));
      if (!vieja || vieja.estado !== 'cancelada') return bad('no_cancelada', 409);
      if (actual && (actual.estado === 'espera' || actual.estado === 'en_curso')) return bad('hay_sala_abierta', 409);
      if (vieja.tipo === 'oficial' && b.cfg.oficial_id) return bad('oficial_jugada', 409);
      const { data, error } = await sb.from('defensa_partidas').insert({ tipo: vieja.tipo, seed: Math.floor(Math.random() * 2 ** 31), duracion_seg: b.cfg.duracion_seg, entre: vieja.entre, desempate_de: vieja.desempate_de, reemplaza: vieja.id }).select('id').single();
      if (error) throw error;
      await setCfg({ partida_actual: (data as any).id }, 'reiniciar');
      return fin();
    }
    case 'cerrar_sala': {
      if (actual && actual.estado === 'en_curso') return bad('partida_en_curso', 409);
      if (actual?.estado === 'espera') await sb.from('defensa_partidas').update({ estado: 'cancelada', updated_at: new Date(now).toISOString() }).eq('id', actual.id).eq('estado', 'espera');
      await setCfg({ partida_actual: null }, 'cerrar_sala');
      return fin();
    }
    case 'anular_oficial': {
      // Solo por problemas graves: la partida oficial deja de contar (y con ella los 10 puntos).
      if (body.confirmar !== 'ANULAR') return bad('falta_confirmar');
      if (!b.cfg.oficial_id) return bad('sin_oficial', 409);
      await sb.from('defensa_partidas').update({ estado: 'anulada', updated_at: new Date(now).toISOString() }).eq('id', b.cfg.oficial_id);
      await sb.from('defensa_partidas').update({ estado: 'anulada', updated_at: new Date(now).toISOString() }).eq('desempate_de', b.cfg.oficial_id);
      await log('anular_oficial', { partida: b.cfg.oficial_id });
      await setCfg({ oficial_id: null });
      return fin();
    }
  }
  return bad('accion');
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const quidditch = !!req.query?.quidditch;
  try {
    const out = await (quidditch ? handleQuidditch : handle)(makeClient(), req.method, req.headers || {}, parseBody(req), req.query || {});
    res.status(out.status).json(out.json);
  } catch (e: any) {
    console.error(quidditch ? 'quidditch' : 'defensa', e?.message || e);
    res.status(500).json({ error: errorCode(e) });
  }
}

