// La Llegada del Búho Ministerial: overlay colectivo del 19/12 a las 23:30 (hora de Argentina).
//
//  GET  (profesor con X-Claustro-Codigo) → estado compartido, calculado con la hora del servidor.
//       Antes de la hora solo viaja la hora de activación. El primero y el bono NO viajan hasta que el Claustro está completo.
//  GET ?admin=1 (solo Dirección)        → todo: lista de profesores, quién fue el primero, bono, estado.
//  POST profesor: { accion: 'reclamar' } | { accion: 'visto' }
//  POST Dirección: config | activar | excluir | cerrar | reiniciar
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import type { Buho, Casa } from './_copa.js';

const T = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);
export type Fase = 'programada' | 'activa' | 'completada' | 'cerrada';
interface P { id: string; name: string; label: string; house: Casa | null; honorario: boolean; status: string; slot: number }
interface Reclamo { ronda: number; prof: string; created_at: string }
interface D { b: Buho; profs: P[]; reclamos: Reclamo[]; vistos: { ronda: number; prof: string }[] }

export function faseDe(b: Buho, now: number): Fase {
  if (b.cerrada) return 'cerrada';
  if (b.completada_at) return 'completada';
  return now >= T(b.activa_at) ? 'activa' : 'programada';
}
/** Profesores que cuentan para el contador (todos menos los excluidos por la Dirección). */
export const incluidos = (d: D) => d.profs.filter(p => !(d.b.excluidos || []).includes(p.id));
const reclamosRonda = (d: D) => d.reclamos.filter(r => r.ronda === d.b.ronda);
export function progreso(d: D) {
  const inc = incluidos(d);
  const ids = new Set(reclamosRonda(d).map(r => r.prof));
  const hechos = inc.filter(p => ids.has(p.id));
  return { total: inc.length, reclamados: hechos.length, ids: hechos.map(p => p.id) };   // ordenados por slot: no delatan el orden
}
const compite = (p?: P) => !!p && !p.honorario && !!p.house;

async function cargar(sb: SupabaseClient): Promise<D | null> {
  const b = await sb.from('buho').select('*').eq('id', 1).maybeSingle();
  if (b.error || !b.data) return null;
  const ronda = (b.data as Buho).ronda;
  const [profs, rec, vis] = await Promise.all([
    sb.from('profesores').select('id,name,label,house,honorario,status,slot').order('slot'),
    sb.from('buho_reclamos').select('*').eq('ronda', ronda).order('created_at'),
    sb.from('buho_vistos').select('ronda,prof').eq('ronda', ronda),
  ]);
  const err = profs.error || rec.error || vis.error;
  if (err) throw err;
  return { b: { ...(b.data as Buho), excluidos: (b.data as Buho).excluidos || [] }, profs: (profs.data || []) as P[], reclamos: (rec.data || []) as Reclamo[], vistos: (vis.data || []) as any };
}

async function guardar(sb: SupabaseClient, row: Partial<Buho>, accion: string, detalle?: any, donde?: (q: any) => any) {
  let q: any = sb.from('buho').update({ ...row, updated_at: new Date().toISOString() }).eq('id', 1);
  if (donde) q = donde(q);
  const { data, error } = await q.select('id');
  if (error) throw error;
  if (!data || !data.length) return false;
  if (accion) await sb.from('copa_log').insert({ accion: 'buho_' + accion, detalle: detalle ?? row });
  return true;
}

/** Aviso instantáneo a los celulares conectados (sin datos: cada uno vuelve a consultar). Si falla, el sondeo lo cubre. */
async function avisar(sb: SupabaseClient) {
  try {
    const ch: any = (sb as any).channel?.('claustro-buho');
    if (ch?.httpSend) await ch.httpSend('cambio', { t: Date.now() }, { timeout: 2500 });
    if (ch) (sb as any).removeChannel?.(ch);
  } catch { /* sin tiempo real: los celulares consultan solos cada pocos segundos */ }
}

/** Si ya reclamaron todos los incluidos (y hay al menos uno), el Claustro queda completo. Una sola vez. */
async function completarSiCorresponde(sb: SupabaseClient, d: D, now: number) {
  if (faseDe(d.b, now) !== 'activa') return false;
  const pr = progreso(d);
  if (pr.total < 1 || pr.reclamados < pr.total) return false;
  const at = new Date(now).toISOString();
  const okk = await guardar(sb, { completada_at: at }, 'completada', { ronda: d.b.ronda, total: pr.total, primero: d.b.primero, bono: d.b.bono },
    q => q.is('completada_at', null).eq('ronda', d.b.ronda).eq('cerrada', false));
  if (okk) d.b.completada_at = at;
  return okk;
}

function vista(d: D, now: number, profId?: string) {
  const fase = faseDe(d.b, now);
  const base = { server_now: now, activa_at: T(d.b.activa_at), fase, ronda: d.b.ronda };
  if (fase === 'programada' || fase === 'cerrada') return base;
  const pr = progreso(d);
  const yo = profId ? d.profs.find(p => p.id === profId) : undefined;
  const out: any = {
    ...base, total: pr.total, reclamados: pr.reclamados, reclamaron: pr.ids, participantes: incluidos(d).map(p => p.id),
    yo: yo ? {
      id: yo.id, incluido: !d.b.excluidos.includes(yo.id),
      reclamado: reclamosRonda(d).some(r => r.prof === yo.id),
      visto: d.vistos.some(v => v.prof === yo.id),
    } : null,
  };
  // La sorpresa viaja recién con el Claustro completo.
  if (fase === 'completada') {
    const g = d.profs.find(p => p.id === d.b.primero);
    out.ganador = g && compite(g) && d.b.bono > 0 ? { id: g.id, name: g.name, label: g.label, house: g.house, puntos: d.b.bono } : null;
  }
  return out;
}

function vistaAdmin(d: D, now: number) {
  const fase = faseDe(d.b, now);
  const pr = progreso(d);
  const rec = new Map(reclamosRonda(d).map(r => [r.prof, r.created_at]));
  const g = d.profs.find(p => p.id === d.b.primero);
  return {
    server_now: now, fase, total: pr.total, reclamados: pr.reclamados,
    config: { activa_at: d.b.activa_at, bono: d.b.bono, cerrada: d.b.cerrada, ronda: d.b.ronda, completada_at: d.b.completada_at },
    primero: g ? { id: g.id, name: g.name, house: g.house, at: d.b.primero_at } : null,
    acreditado: !!(d.b.completada_at && g && compite(g) && d.b.bono > 0),
    profesores: d.profs.map(p => ({
      id: p.id, name: p.name, label: p.label, house: p.house, honorario: p.honorario, invitacion: p.status,
      excluido: d.b.excluidos.includes(p.id), reclamo_at: rec.get(p.id) || null,
      estado: d.b.excluidos.includes(p.id) ? 'excluido' : rec.has(p.id) ? 'reclamado' : 'pendiente',
      visto: d.vistos.some(v => v.prof === p.id),
    })),
  };
}

const ok = (json: any) => ({ status: 200, json });
const bad = (error: string, status = 400) => ({ status, json: { error } });

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}, now = Date.now()) {
  const who = await whoIs(sb, headers);
  if (!who.admin && !who.profId) return bad('credencial', 401);
  const d = await cargar(sb);
  if (!d) return bad('buho_sin_configurar', 503);

  if (method === 'GET') {
    if (query.admin) {
      if (!who.admin) return bad('sin_permiso', 403);
      if (await completarSiCorresponde(sb, d, now)) await avisar(sb);
      return ok(vistaAdmin(d, now));
    }
    if (await completarSiCorresponde(sb, d, now)) await avisar(sb);
    return ok(vista(d, now, who.profId));
  }
  if (method !== 'POST') return bad('metodo', 405);
  const accion = String(body?.accion || '');
  const fase = faseDe(d.b, now);

  // ── Acciones del profesor ──
  if (accion === 'reclamar') {
    const pid = who.profId;
    const yo = d.profs.find(p => p.id === pid);
    if (!pid || !yo) return bad('sin_permiso', 403);
    if (fase === 'programada') return bad('todavia_no', 409);
    if (fase === 'cerrada') return bad('cerrada', 409);
    if (d.b.excluidos.includes(pid)) return bad('excluido', 409);
    if (fase === 'activa' && !reclamosRonda(d).some(r => r.prof === pid)) {
      const at = new Date(now).toISOString();
      const ins = await sb.from('buho_reclamos').insert({ ronda: d.b.ronda, prof: pid, created_at: at });
      if (ins.error && ins.error.code !== '23505') throw ins.error;   // 23505 = ya había reclamado: no cuenta dos veces
      if (!ins.error) {
        d.reclamos.push({ ronda: d.b.ronda, prof: pid, created_at: at });
        await sb.from('copa_log').insert({ accion: 'buho_reclamo', detalle: { ronda: d.b.ronda, prof: pid } });
        // El primero se fija una sola vez: la condición "primero is null" en la base impide un segundo ganador.
        if (compite(yo) && !d.b.primero) {
          const fijo = await guardar(sb, { primero: pid, primero_at: at }, '', undefined, q => q.is('primero', null).eq('ronda', d.b.ronda));
          if (fijo) { d.b.primero = pid; d.b.primero_at = at; }
        }
        await completarSiCorresponde(sb, d, now);
        await avisar(sb);
      }
    }
    return ok(vista(d, now, pid));
  }
  if (accion === 'visto') {
    const pid = who.profId;
    if (!pid) return bad('sin_permiso', 403);
    if (fase !== 'completada') return bad('fuera_de_tiempo', 409);
    const ins = await sb.from('buho_vistos').insert({ ronda: d.b.ronda, prof: pid });
    if (ins.error && ins.error.code !== '23505') throw ins.error;
    if (!d.vistos.some(v => v.prof === pid)) d.vistos.push({ ronda: d.b.ronda, prof: pid });
    return ok(vista(d, now, pid));
  }

  // ── Acciones de la Dirección ──
  if (!who.admin) return bad('sin_permiso', 403);
  const fin = async (extra: any = {}) => { await completarSiCorresponde(sb, d, now); await avisar(sb); return ok({ ...vistaAdmin(d, now), ...extra }); };
  switch (accion) {
    case 'config': {
      const row: Partial<Buho> = {};
      if (body.bono !== undefined) {
        const n = Math.round(Number(body.bono));
        if (!(n >= 0 && n <= 1000)) return bad('puntos_invalidos');
        if (d.b.completada_at) return bad('bono_acreditado', 409);
        row.bono = n;
      }
      if (body.activa_at !== undefined) { const t = T(body.activa_at); if (!t) return bad('fecha_invalida'); row.activa_at = new Date(t).toISOString(); }
      await guardar(sb, row, 'config');
      Object.assign(d.b, row);
      return fin();
    }
    case 'activar': {
      // Adelanta la activación a este momento (prueba real con los profesores).
      const row = { activa_at: new Date(now).toISOString(), cerrada: false };
      await guardar(sb, row, 'activar');
      Object.assign(d.b, row);
      return fin();
    }
    case 'excluir': {
      const pid = String(body.prof || '');
      if (!d.profs.some(p => p.id === pid)) return bad('profesor_invalido');
      const fuera = !!body.excluido;
      const reclamo = reclamosRonda(d).some(r => r.prof === pid);
      if (fuera && reclamo && body.confirmar !== true) return bad('confirmar_reclamado', 409);
      const set = new Set(d.b.excluidos);
      if (fuera) set.add(pid); else set.delete(pid);
      const excluidos = d.profs.map(p => p.id).filter(id => set.has(id));
      await guardar(sb, { excluidos }, fuera ? 'excluir' : 'incluir', { prof: pid, reclamo });
      d.b.excluidos = excluidos;
      return fin();
    }
    case 'cerrar': {
      const valor = body.valor !== false;
      await guardar(sb, { cerrada: valor }, valor ? 'cerrar' : 'reabrir');
      d.b.cerrada = valor;
      return fin();
    }
    case 'reiniciar': {
      if (body.confirmar !== 'REINICIAR') return bad('falta_confirmar');
      const g = d.profs.find(p => p.id === d.b.primero);
      const acreditado = !!(d.b.completada_at && g && compite(g) && d.b.bono > 0);
      if (acreditado && body.puntos !== 'conservar' && body.puntos !== 'quitar') return bad('elegir_puntos', 409);
      if (acreditado && body.puntos === 'conservar') {
        // El bono ya otorgado pasa a ser un ajuste fijo de la Copa: no se pierde ni se duplica.
        const { error } = await sb.from('copa_ajustes').insert({ prof: g!.id, casa: null, puntos: d.b.bono, motivo: `Búho Ministerial: primero en reclamar su correspondencia (ronda ${d.b.ronda})` });
        if (error) throw error;
      }
      const row = { ronda: d.b.ronda + 1, primero: null, primero_at: null, completada_at: null, cerrada: false };
      await guardar(sb, row as any, 'reiniciar', { ronda: d.b.ronda, puntos: acreditado ? body.puntos : 'sin_puntos', primero: d.b.primero });
      Object.assign(d.b, row);
      d.reclamos = []; d.vistos = [];
      await avisar(sb);
      return ok(vistaAdmin(d, now));
    }
  }
  return bad('accion');
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const out = await handle(makeClient(), req.method, req.headers || {}, parseBody(req), req.query || {});
    res.status(out.status).json(out.json);
  } catch (e: any) {
    console.error('buho', e?.message || e);
    res.status(500).json({ error: errorCode(e) });
  }
}
