// El Umbral de Hogwarts: ceremonia del 25/12 antes de entrar a la fiesta.
//
//  GET  (credencial X-Claustro-Codigo, sesión de la Dirección o ?k=<clave del proyector>)
//       → la escena actual, calculada en el servidor. Antes de la hora no viaja nada más que la cuenta regresiva.
//         Nunca se envían los totales de la Copa (quedan en secreto hasta la Gran Final).
//  GET ?admin=1 (solo Dirección) → todo, más quién escaneó, totales reales y candidatos.
//  POST profesor elegido: { accion: 'decidir', decision }
//  POST Dirección: habilitar | bloquear | iniciar | girar | desafio | decidir (por otro) | cumplido | asignar | cerrar | config | reiniciar
import { randomInt } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import { bonosUmbral, cargar, cargarVista, CASAS, Casa, Datos_, movimientos, olvidarVista, totales, Umbral } from './_copa.js';

export const RULETA_MS = 14000;   // lo que dura la animación; después todos ven la revelación
const T = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);

export type Fase = 'bloqueada' | 'esperando' | 'abierta' | 'casas' | 'ruleta' | 'elegidos' | 'decisiones' | 'validacion' | 'puntos' | 'finalizada';
export function faseDe(u: Umbral, now: number): Fase {
  if (now < T(u.abre_at)) return 'bloqueada';
  if (!u.habilitada) return 'esperando';
  if (u.estado === 'ruleta') return now < T(u.ruleta_at) + RULETA_MS ? 'ruleta' : 'elegidos';
  if (u.estado === 'decisiones') return (u.elegidos || []).every(id => u.decisiones?.[id]) ? 'validacion' : 'decisiones';
  return u.estado;
}

/** Profesores que pueden ser elegidos: compiten, tienen casa y no rechazaron la invitación. */
export const disponibles = (d: Datos_, casa: Casa) => d.profs.filter(p => p.house === casa && !p.honorario && p.status !== 'rechazado').map(p => p.id);

/** Las dos casas con menos puntos reales (desempate al azar), salteando las que no tienen profesores. */
export function elegirCasas(d: Datos_, now: number, rnd = (n: number) => randomInt(n)) {
  const { casas: tot } = totales(movimientos(d, now));
  const r = new Map(CASAS.map(c => [c, rnd(1_000_000)]));
  const orden = [...CASAS].sort((a, b) => tot[a] - tot[b] || r.get(a)! - r.get(b)!);
  const con = orden.filter(c => disponibles(d, c).length > 0);
  const casas = con.slice(0, 2);
  const corte = tot[orden[1]];
  const desempate = orden.slice(0, 2).some(c => tot[c] === corte) && orden.slice(2).some(c => tot[c] === corte);
  const salteadas = orden.slice(0, 2).filter(c => !casas.includes(c));
  return { casas, desempate, salteadas, totales: tot };
}

function vista(d: Datos_, now: number, who: { admin?: boolean; profId?: string }) {
  const u = d.umbral!;
  const fase = faseDe(u, now);
  const yo = who.profId ? d.profs.find(p => p.id === who.profId) : undefined;
  const base = { server_now: now, abre_at: T(u.abre_at), fase, yo: yo ? { id: yo.id, nombre: yo.name } : null };
  if (fase === 'bloqueada' || fase === 'esperando' || fase === 'abierta') return base;
  const i = ['casas', 'ruleta', 'elegidos', 'decisiones', 'validacion', 'puntos', 'finalizada'].indexOf(fase);
  const pub = (id: string) => { const p = d.profs.find(x => x.id === id); return p ? { id, name: p.name, label: p.label, house: p.house } : null; };
  return {
    ...base,
    ronda: u.ronda,
    casas: u.casas, desempate: u.desempate, salteadas: u.salteadas || [],
    // Los rostros de la ruleta: solo nombres públicos de los candidatos congelados.
    candidatos: i >= 1 && u.candidatos ? Object.fromEntries(Object.entries(u.candidatos).map(([c, ids]) => [c, ids.map(pub).filter(Boolean)])) : null,
    // El resultado del sorteo viaja recién cuando empieza la ruleta (ya está guardado: la animación solo lo representa).
    elegidos: i >= 1 ? u.elegidos : null,
    ruleta_resta: fase === 'ruleta' ? Math.max(0, T(u.ruleta_at) + RULETA_MS - now) : 0,
    decisiones: i >= 3 ? u.decisiones : {},
    cumplido: i >= 5 ? u.cumplido : {},
    bonos: i >= 5 ? bonosUmbral(d, now).map(b => ({ pid: b.prof, casa: b.casa, n: b.puntos, motivo: b.detalle.replace(/^Umbral: /, '') })) : [],
    bono_acepta: u.bono_acepta, bono_cumple: u.bono_cumple,
  };
}

async function guardar(sb: SupabaseClient, row: Partial<Umbral>, accion: string, detalle?: any, donde?: (q: any) => any) {
  let q: any = sb.from('umbral').update({ ...row, updated_at: new Date().toISOString() }).eq('id', 1);
  if (donde) q = donde(q);
  const { data, error } = await q.select('id');
  if (error) throw error;
  olvidarVista();
  if (!data || !data.length) return false;
  await sb.from('copa_log').insert({ accion: 'umbral_' + accion, detalle: detalle ?? row });
  return true;
}
const ok = (extra: any = {}) => ({ status: 200, json: { ok: true, ...extra } });
const bad = (error: string, status = 400) => ({ status, json: { error } });

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}, now = Date.now()) {
  const who = await whoIs(sb, headers);
  if (!who.admin && !who.profId && !query.k) return bad('credencial', 401);
  const d = await (method === 'GET' ? cargarVista(sb) : cargar(sb));
  if (!d.umbral) return bad('umbral_sin_configurar', 503);
  const u = d.umbral;
  const proyector = !!query.k && String(query.k) === d.cfg.proyector_clave;
  if (!who.admin && !who.profId && !proyector) return bad('credencial', 401);

  if (method === 'GET') {
    if (who.profId && !query.admin) {
      // Registro de escaneos de la credencial (cuántas veces y cuándo).
      const { data: e } = await sb.from('umbral_escaneos').select('veces').eq('prof', who.profId).maybeSingle();
      const at = new Date(now).toISOString();
      if (e) { if (!query.poll) await sb.from('umbral_escaneos').update({ ultimo_at: at, veces: (e.veces || 0) + 1 }).eq('prof', who.profId); }
      else await sb.from('umbral_escaneos').insert({ prof: who.profId, primero_at: at, ultimo_at: at, veces: 1 });
    }
    if (query.admin) {
      if (!who.admin) return bad('sin_permiso', 403);
      const { data: esc } = await sb.from('umbral_escaneos').select('*');
      const tot = totales(movimientos(d, now)).casas;
      return {
        status: 200, json: {
          ...vista(d, now, who), admin: {
            estado: u.estado, habilitada: u.habilitada, abre_at: u.abre_at, ronda: u.ronda, elegidos: u.elegidos, decisiones: u.decisiones,
            cumplido: u.cumplido, puntos_at: u.puntos_at, bono_acepta: u.bono_acepta, bono_cumple: u.bono_cumple, candidatos: u.candidatos,
            casas: u.casas, salteadas: u.salteadas, totales: tot, escaneos: esc || [],
            disponibles: Object.fromEntries(CASAS.map(c => [c, disponibles(d, c)])),
            bonos: bonosUmbral(d, now, true).map(b => ({ pid: b.prof, casa: b.casa, n: b.puntos, motivo: b.detalle })),
            proyector_clave: d.cfg.proyector_clave,
          },
        },
      };
    }
    return { status: 200, json: vista(d, now, who) };
  }
  if (method !== 'POST') return bad('metodo', 405);

  const accion = String(body?.accion || '');
  const fase = faseDe(u, now);

  // ── El profesor elegido decide en su propio celular ──
  if (accion === 'decidir') {
    const pid = who.admin && body.prof ? String(body.prof) : who.profId;
    const v = body.decision;
    if (!pid) return bad('sin_permiso', 403);
    if (v !== 'acepta' && v !== 'rechaza' && !(who.admin && v === null)) return bad('decision_invalida');
    if (!(u.elegidos || []).includes(pid)) return bad('no_elegido', 403);
    if (fase !== 'decisiones' && fase !== 'validacion' && !(who.admin && fase === 'elegidos')) return bad('fuera_de_tiempo', 409);
    if (!who.admin && u.decisiones?.[pid]) return bad('ya_decidiste', 409);
    const dec = { ...(u.decisiones || {}) };
    if (v === null) delete dec[pid]; else dec[pid] = v;
    const cum = { ...(u.cumplido || {}) };
    if (v !== 'acepta') delete cum[pid];
    await guardar(sb, { decisiones: dec, cumplido: cum, ...(u.estado === 'ruleta' ? { estado: 'decisiones' } : {}) } as any, 'decidir', { prof: pid, decision: v, por: who.admin && body.prof ? 'direccion' : 'profesor' },
      q => q.eq('estado', u.estado).is('puntos_at', null));
    return ok();
  }

  if (!who.admin) return bad('sin_permiso', 403);

  switch (accion) {
    case 'habilitar':
    case 'bloquear':
      await guardar(sb, { habilitada: accion === 'habilitar' }, accion);
      return ok();
    case 'config': {
      const row: Partial<Umbral> = {};
      for (const k of ['bono_acepta', 'bono_cumple'] as const) if (body[k] !== undefined) {
        const n = Math.round(Number(body[k]));
        if (!(n >= 0 && n <= 1000)) return bad('puntos_invalidos');
        row[k] = n;
      }
      if (body.abre_at !== undefined) { const t = T(body.abre_at); if (!t) return bad('fecha_invalida'); row.abre_at = new Date(t).toISOString(); }
      if (u.puntos_at && (row.bono_acepta !== undefined || row.bono_cumple !== undefined)) return bad('puntos_ya_asignados', 409);
      await guardar(sb, row, 'config');
      return ok();
    }
    case 'iniciar': {
      if (fase !== 'abierta') return bad(fase === 'bloqueada' || fase === 'esperando' ? 'ceremonia_cerrada' : 'ya_iniciada', 409);
      const r = elegirCasas(d, now);
      if (r.casas.length < 2) return bad('faltan_profesores', 409);
      const candidatos = Object.fromEntries(r.casas.map(c => [c, disponibles(d, c)]));
      const okk = await guardar(sb, { estado: 'casas', casas: r.casas, desempate: r.desempate, salteadas: r.salteadas, candidatos, elegidos: null, decisiones: {}, cumplido: {} } as any,
        'iniciar', { casas: r.casas, desempate: r.desempate, salteadas: r.salteadas, totales: r.totales }, q => q.eq('estado', 'abierta'));
      return okk ? ok({ casas: r.casas }) : bad('ya_iniciada', 409);
    }
    case 'girar': {
      // El sorteo se hace una sola vez. La condición "elegidos is null" evita un segundo sorteo aunque se toque dos veces.
      if (u.estado !== 'casas' || u.elegidos) return bad('ya_sorteado', 409);
      const elegidos = (u.casas || []).map(c => { const ids = u.candidatos?.[c] || []; return ids[randomInt(ids.length)]; });
      if (elegidos.length !== 2 || elegidos.some(x => !x)) return bad('faltan_profesores', 409);
      const okk = await guardar(sb, { estado: 'ruleta', elegidos, ruleta_at: new Date(now).toISOString() } as any, 'girar', { elegidos },
        q => q.eq('estado', 'casas').is('elegidos', null));
      return okk ? ok() : bad('ya_sorteado', 409);
    }
    case 'desafio':
      if (fase !== 'elegidos') return bad('fuera_de_tiempo', 409);
      await guardar(sb, { estado: 'decisiones' }, 'desafio', undefined, q => q.eq('estado', 'ruleta'));
      return ok();
    case 'cumplido': {
      const pid = String(body.prof || '');
      if (!(u.elegidos || []).includes(pid)) return bad('no_elegido');
      if (u.decisiones?.[pid] !== 'acepta') return bad('no_acepto', 409);
      if (u.puntos_at) return bad('puntos_ya_asignados', 409);
      await guardar(sb, { cumplido: { ...(u.cumplido || {}), [pid]: !!body.valor } }, 'cumplido', { prof: pid, valor: !!body.valor });
      return ok();
    }
    case 'asignar': {
      if (fase !== 'validacion') return bad('faltan_decisiones', 409);
      // puntos_at se fija una sola vez: los bonos se calculan desde estos datos, así que no pueden duplicarse.
      const okk = await guardar(sb, { estado: 'puntos', puntos_at: new Date(now).toISOString() } as any, 'asignar',
        { bonos: bonosUmbral(d, now, true).map(b => [b.prof, b.puntos, b.detalle]) }, q => q.eq('estado', 'decisiones').is('puntos_at', null));
      return okk ? ok() : bad('puntos_ya_asignados', 409);
    }
    case 'cerrar':
      if (u.estado !== 'puntos') return bad('fuera_de_tiempo', 409);
      await guardar(sb, { estado: 'finalizada' }, 'cerrar');
      return ok();
    case 'reiniciar': {
      if (body.confirmar !== 'REINICIAR') return bad('falta_confirmar');
      const acreditados = bonosUmbral(d, now);
      if (acreditados.length && body.puntos !== 'conservar' && body.puntos !== 'quitar') return bad('elegir_puntos', 409);
      if (acreditados.length && body.puntos === 'conservar') {
        // Los puntos ya otorgados pasan a ser ajustes fijos de la Copa: nada se pierde ni se duplica.
        const { error } = await sb.from('copa_ajustes').insert(acreditados.map(b => ({ prof: b.prof, casa: null, puntos: b.puntos, motivo: `${b.detalle} (ronda ${u.ronda})` })));
        if (error) throw error;
      }
      await guardar(sb, {
        estado: 'abierta', ronda: u.ronda + 1, casas: null, desempate: false, salteadas: null, candidatos: null, elegidos: null,
        ruleta_at: null, decisiones: {}, cumplido: {}, puntos_at: null,
      } as any, 'reiniciar', { ronda: u.ronda, puntos: acreditados.length ? body.puntos : 'sin_puntos', acreditados: acreditados.map(b => [b.prof, b.puntos]) });
      return ok();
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
    console.error('umbral', e?.message || e);
    res.status(500).json({ error: errorCode(e) });
  }
}
