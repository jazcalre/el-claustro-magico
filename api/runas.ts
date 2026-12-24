// El misterio de las runas: misión presencial por casas del 25/12 (ver supabase/12-runas.sql).
//
//  GET  (profesor)                       → si está habilitada: reloj de la ronda y si SU casa ya la resolvió. Nunca las palabras ni qué hicieron las demás.
//  POST { accion:'responder', palabra }  → la primera casa que acierta gana; lo decide la base (update … where ganadora is null).
//  GET ?admin=1 · POST Dirección: habilitar | config | iniciar | finalizar | anular
//
//  Los puntos no se suman acá: salen de la ronda oficial, como la Prueba I del Torneo (api/_copa.ts → pruebaRunas).
//  Los ensayos solo los ve la Dirección (administradora o anfitriona honoraria), que elige con qué casa responder.
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import { Casa, CASAS, cargar as cargarCopa, movimientos, rondaTerminada, RunasCfg, RunasRonda } from './_copa.js';

interface P { id: string; name: string; house: Casa | null; honorario: boolean }
interface Acierto { ronda: string; casa: Casa; prof: string | null; palabra: string; at: string }
interface Cfg extends RunasCfg { duracion_seg: number; palabras: string[]; ronda_actual: string | null }
interface D { cfg: Cfg; actual: RunasRonda | null; oficial: RunasRonda | null; aciertos: Acierto[]; profs: P[] }

/** Los celulares consultan cada 3 s: con este margen todos ven arrancar el reloj a la vez. */
export const CUENTA_MS = 6000;
const ok = (json: any) => ({ status: 200, json });
const bad = (error: string, status = 400) => ({ status, json: { error } });
const faltaTabla = (e: any) => /does not exist|schema cache|Could not find the table/i.test(String(e?.message));
const T = (s: string) => Date.parse(s);

/** Mayúsculas, sin tildes, espacios ni signos (el teclado del celular suele agregar un punto o un espacio al final). */
export const normalizar = (s: unknown) => String(s ?? '').normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '');

async function cargar(sb: SupabaseClient): Promise<D | null> {
  const [c, pr] = await Promise.all([
    sb.from('runas_config').select('*').eq('id', 1).maybeSingle(),
    sb.from('profesores').select('id,name,house,honorario').order('slot'),
  ]);
  if (c.error) { if (faltaTabla(c.error)) return null; throw c.error; }
  if (pr.error) throw pr.error;
  if (!c.data) return null;
  const cfg = c.data as Cfg;
  const ids = [...new Set([cfg.ronda_actual, cfg.oficial_id].filter(Boolean))] as string[];
  let rondas: RunasRonda[] = [], aciertos: Acierto[] = [];
  if (ids.length) {
    const [r, a] = await Promise.all([
      sb.from('runas_rondas').select('*').in('id', ids),
      sb.from('runas_aciertos').select('*').in('ronda', ids).order('at'),
    ]);
    if (r.error || a.error) throw r.error || a.error;
    rondas = (r.data || []) as RunasRonda[]; aciertos = (a.data || []) as Acierto[];
  }
  const ronda = (id: string | null) => rondas.find(r => r.id === id) || null;
  return { cfg, actual: ronda(cfg.ronda_actual), oficial: ronda(cfg.oficial_id), aciertos, profs: (pr.data || []) as P[] };
}

const estado = (r: RunasRonda, now: number) => (rondaTerminada(r, now) ? 'finalizada' : now < T(r.inicio_at) ? 'por_empezar' : 'en_curso');
const activa = (r: RunasRonda | null, now: number): r is RunasRonda => !!r && !rondaTerminada(r, now);
const resolvio = (d: D, r: RunasRonda, casa: Casa) => r.ganadora === casa || d.aciertos.some(a => a.ronda === r.id && a.casa === casa);

/** Qué ronda le corresponde a quien llama: la Dirección ve los ensayos; el resto, solo la oficial. */
function rondaPara(d: D, dir: boolean, now: number) {
  const ensayo = dir && d.actual?.tipo === 'ensayo' && (activa(d.actual, now) || !d.cfg.habilitada_at) ? d.actual : null;
  return ensayo || (d.cfg.habilitada_at ? d.oficial : null);
}

function vista(d: D, yo: P | undefined, dir: boolean, casaEnsayo: Casa | undefined, now: number) {
  const r = rondaPara(d, dir, now);
  const base = { now, visible: !!r || !!d.cfg.habilitada_at, ronda: null as any };
  if (!r) return base;
  const ensayo = r.tipo === 'ensayo';
  const casa = ensayo ? casaEnsayo : yo && !yo.honorario ? yo.house : null;
  return {
    ...base,
    ronda: {
      id: r.id, ensayo, estado: estado(r, now), inicio: T(r.inicio_at), fin: T(r.fin_at),
      casa: casa || null,
      // Solo la propia casa: a nadie se le cuenta que otra ya respondió.
      resuelto: casa && resolvio(d, r, casa) ? (r.ganadora === casa ? 'primera' : 'si') : null,
    },
  };
}

async function vistaAdmin(sb: SupabaseClient, d: D, now: number) {
  const nombre = (id: string | null) => d.profs.find(p => p.id === id)?.name || null;
  const detalle = (r: RunasRonda | null) => r && {
    id: r.id, tipo: r.tipo, estado: estado(r, now), inicio: T(r.inicio_at), fin: r.cerrada_at ? T(r.cerrada_at) : T(r.fin_at), manual: !!r.cerrada_at,
    puntos: r.puntos, ganadora: r.ganadora,
    casas: CASAS.map(casa => {
      const a = d.aciertos.find(x => x.ronda === r.id && x.casa === casa);
      const gano = r.ganadora === casa;
      const at = gano ? r.gano_at : a?.at;
      return { casa, resuelto: !!a || gano, gano, prof: nombre(gano ? r.gano_prof : a?.prof || null), palabra: a?.palabra || null, tardo: at ? T(at) - T(r.inicio_at) : null };
    }),
  };
  // La acreditación se lee de los movimientos reales de la Copa, no de esta tabla.
  let credito: { casa: Casa; puntos: number } | null = null;
  if (d.oficial?.ganadora) {
    const m = movimientos(await cargarCopa(sb), now).filter(x => x.clave.startsWith('pres:p1:'));
    if (m.length === 1) credito = { casa: m[0].casa, puntos: m[0].puntos };
  }
  return {
    now, habilitada: !!d.cfg.habilitada_at, duracion_seg: d.cfg.duracion_seg, palabras: d.cfg.palabras, puntos: d.cfg.puntos,
    actual: detalle(d.actual), oficial: detalle(d.oficial), credito,
  };
}

const log = async (sb: SupabaseClient, accion: string, detalle: any) => { await sb.from('copa_log').insert({ accion: 'runas_' + accion, detalle }); };

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}, now = Date.now()) {
  const who = await whoIs(sb, headers);
  if (!who.admin && !who.profId) return bad('credencial', 401);
  const d = await cargar(sb);
  if (!d) return bad('runas_sin_configurar', 503);
  const yo = d.profs.find(p => p.id === who.profId);
  const dir = !!who.admin || !!yo?.honorario;
  const casaDe = (v: unknown) => CASAS.find(c => c === v);

  if (method === 'GET') {
    if (query.admin) return who.admin ? ok(await vistaAdmin(sb, d, now)) : bad('sin_permiso', 403);
    return ok(vista(d, yo, dir, casaDe(query.casa), now));
  }
  if (method !== 'POST') return bad('metodo', 405);
  const accion = String(body?.accion || '');
  const at = new Date(now).toISOString();

  /* ── Profesores ── */
  if (accion === 'responder') {
    const r = rondaPara(d, dir, now);
    // La pantalla dice qué ronda estaba viendo: una respuesta de un ensayo nunca cae en la oficial.
    if (!r || r.id !== String(body.ronda || '')) return bad('sin_ronda', 409);
    const ensayo = r.tipo === 'ensayo';
    if (!ensayo && yo?.honorario) return bad('direccion', 403);
    const casa = ensayo ? casaDe(body.casa) : yo?.house;
    if (!casa || (!ensayo && !yo)) return bad('sin_casa', 409);
    const ver = async (x: D, correcta: boolean) => ok({ ...vista(x, yo, dir, casa, now), correcta });
    if (resolvio(d, r, casa)) return ver(d, true);
    if (estado(r, now) !== 'en_curso') return bad(now < T(r.inicio_at) ? 'sin_empezar' : 'terminada', 409);
    const p = normalizar(body.palabra);
    if (!p) return bad('vacia');
    if (!d.cfg.palabras.some(w => normalizar(w) === p)) return ver(d, false);
    // Primero se define la ganadora en un único update condicionado: aunque lleguen varias a la vez, la base deja pasar una sola.
    const prof = ensayo ? null : yo!.id;
    const g = await sb.from('runas_rondas').update({ ganadora: casa, gano_prof: prof, gano_at: at }).eq('id', r.id).is('ganadora', null).is('cerrada_at', null).select('id');
    if (g.error) throw g.error;
    const x1 = (await cargar(sb))!;
    const r1 = [x1.actual, x1.oficial].find(x => x?.id === r.id);
    if (!r1 || r1.cerrada_at) { if (!r1 || !resolvio(x1, r1, casa)) return bad('terminada', 409); }
    const i = await sb.from('runas_aciertos').upsert({ ronda: r.id, casa, prof, palabra: p, at }, { onConflict: 'ronda,casa', ignoreDuplicates: true });
    if (i.error) throw i.error;
    if (g.data?.length && !ensayo) await log(sb, 'ganadora', { ronda: r.id, casa, prof, puntos: r.puntos });
    return ver((await cargar(sb))!, true);
  }

  /* ── Dirección ── */
  if (!who.admin) return bad('sin_permiso', 403);
  const fin = async () => ok(await vistaAdmin(sb, (await cargar(sb))!, now));
  const config = async (row: Record<string, any>) => { const { error } = await sb.from('runas_config').update({ ...row, updated_at: at }).eq('id', 1); if (error) throw error; };

  if (accion === 'habilitar') {
    if (body.valor) { if (!d.cfg.habilitada_at) await config({ habilitada_at: at }); }
    else {
      if (d.oficial && activa(d.oficial, now)) return bad('ronda_en_curso', 409);
      await config({ habilitada_at: null });
      // Al ocultarla también se retira el aviso de la campana.
      if (d.cfg.habilitada_at) { const { error } = await sb.from('notificaciones').delete().eq('clave', 'min:runas:' + d.cfg.habilitada_at); if (error) console.error('runas aviso', error.message); }
    }
    await log(sb, body.valor ? 'habilitar' : 'ocultar', {});
    return fin();
  }
  if (accion === 'config') {
    const row: Record<string, any> = {};
    if (body.palabras !== undefined) {
      const w = (Array.isArray(body.palabras) ? body.palabras : []).map((x: any) => String(x).trim().toUpperCase().slice(0, 40));
      if (w.length !== 4 || w.some((x: string) => !normalizar(x)) || new Set(w.map(normalizar)).size !== 4) return bad('palabras_invalidas');
      row.palabras = w;
    }
    if (body.duracion_seg !== undefined) {
      const n = Number(body.duracion_seg);
      if (!Number.isInteger(n) || n < 60 || n > 7200) return bad('duracion_invalida');
      row.duracion_seg = n;
      // Con una ronda en juego, el reloj de todos cambia en el momento.
      if (activa(d.actual, now)) {
        const f = T(d.actual.inicio_at) + n * 1000;
        if (f <= now) return bad('duracion_corta');
        const { error } = await sb.from('runas_rondas').update({ fin_at: new Date(f).toISOString() }).eq('id', d.actual.id).is('cerrada_at', null);
        if (error) throw error;
      }
    }
    if (!Object.keys(row).length) return bad('accion');
    await config(row);
    await log(sb, 'config', row.duracion_seg ? { duracion_seg: row.duracion_seg } : { palabras: true });
    return fin();
  }
  if (accion === 'iniciar') {
    const tipo = body.tipo === 'oficial' ? 'oficial' : body.tipo === 'ensayo' ? 'ensayo' : null;
    if (!tipo) return bad('accion');
    if (activa(d.actual, now) || activa(d.oficial, now)) return bad('ronda_en_curso', 409);
    if (tipo === 'oficial') {
      if (!d.cfg.habilitada_at) return bad('sin_habilitar', 409);
      if (d.oficial) return bad('ya_jugada', 409);
      const c = await sb.from('copa_config').select('proclamado_at').eq('id', 1).maybeSingle();
      if (c.error) throw c.error;
      if ((c.data as any)?.proclamado_at) return bad('proclamada', 409);
    }
    const ini = now + CUENTA_MS;
    const { data, error } = await sb.from('runas_rondas').insert({ tipo, inicio_at: new Date(ini).toISOString(), fin_at: new Date(ini + d.cfg.duracion_seg * 1000).toISOString(), puntos: d.cfg.puntos }).select('id').single();
    if (error) throw error;
    const id = (data as any).id;
    // Doble toque: solo una de las dos queda como ronda actual; la otra se descarta.
    let u = sb.from('runas_config').update({ ronda_actual: id, ...(tipo === 'oficial' ? { oficial_id: id } : {}), updated_at: at }).eq('id', 1);
    u = d.cfg.ronda_actual ? u.eq('ronda_actual', d.cfg.ronda_actual) : u.is('ronda_actual', null);
    const r = await u.select('id');
    if (r.error) throw r.error;
    if (!r.data?.length) { await sb.from('runas_rondas').delete().eq('id', id); return bad('ronda_en_curso', 409); }
    await log(sb, 'iniciar', { ronda: id, tipo });
    return fin();
  }
  if (accion === 'finalizar') {
    if (!activa(d.actual, now)) return bad('sin_ronda', 409);
    const { error } = await sb.from('runas_rondas').update({ cerrada_at: at }).eq('id', d.actual.id).is('cerrada_at', null);
    if (error) throw error;
    await log(sb, 'finalizar', { ronda: d.actual.id, tipo: d.actual.tipo });
    return fin();
  }
  if (accion === 'anular') {
    if (!d.oficial) return bad('sin_ronda', 409);
    if (body.confirmar !== 'ANULAR') return bad('confirmar');
    const c = await sb.from('copa_config').select('proclamado_at').eq('id', 1).maybeSingle();
    if (c.error) throw c.error;
    if ((c.data as any)?.proclamado_at) return bad('proclamada', 409);
    const { error } = await sb.from('runas_rondas').update({ anulada: true, cerrada_at: d.oficial.cerrada_at || at }).eq('id', d.oficial.id);
    if (error) throw error;
    const u = await sb.from('runas_config').update({ oficial_id: null, updated_at: at }).eq('id', 1).eq('oficial_id', d.oficial.id);
    if (u.error) throw u.error;
    await log(sb, 'anular', { ronda: d.oficial.id, ganadora: d.oficial.ganadora });
    return fin();
  }
  return bad('accion');
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const out = await handle(makeClient(), req.method, req.headers || {}, parseBody(req), req.query || {});
    res.status(out.status).json(out.json);
  } catch (e: any) {
    console.error('runas', e?.message || e);
    res.status(500).json({ error: errorCode(e) });
  }
}
