// El Legado Mágico: experiencia aparte para Gero y Emma. Usa SOLO las tablas legado_* (ver supabase/09-legado.sql).
//
//  GET  ?alumno=gero  + X-Legado-Clave        → vista del alumno. Las misiones bloqueadas viajan sin título,
//                                                texto, imagen ni puntos: solo su número y la fecha en que se revelan.
//  GET  ?img=N&alumno=gero&k=CLAVE&v=…         → imagen subida de una misión ya revelada (para <img>).
//  POST alumno: { accion: 'asistencia' | 'sombrero' (respuesta) | 'capa' }
//  GET  ?admin=1 (solo Dirección)              → todo, con claves y progreso de los dos.
//  POST Dirección: marcar | mision | desbloquear | config | reiniciar
import type { SupabaseClient } from '@supabase/supabase-js';
import { clean, errorCode, makeClient, parseBody, whoIs } from './_lib.js';

export interface Config { id: number; ceremonia_at: string; ceremonia_lugar: string; ceremonia_info: string }
export interface Alumno {
  id: string; nombre: string; profesor: string; materia: string; clave: string;
  asistencia_at: string | null; sombrero_respuesta: number | null; bienvenida_at: string | null; capa_reclamada_at: string | null;
}
export interface Mision { n: number; titulo: string; texto: string; puntos: number; imagen: string | null; revela_at: string; updated_at?: string }
interface Prog { alumno: string; mision: number; por: string; created_at: string }
interface D { cfg: Config; alumnos: Alumno[]; misiones: Mision[]; prog: Prog[] }

const T = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);
const TOTAL = 100;

async function cargar(sb: SupabaseClient): Promise<D | null> {
  const [cfg, al, mi, pr] = await Promise.all([
    sb.from('legado_config').select('*').eq('id', 1).maybeSingle(),
    sb.from('legado_alumnos').select('*').order('id'),
    sb.from('legado_misiones').select('*').order('n'),
    sb.from('legado_progreso').select('*'),
  ]);
  const err = cfg.error || al.error || mi.error || pr.error;
  if (err) {
    if (/does not exist|relation|schema cache/i.test(String(err.message))) return null;
    throw err;
  }
  if (!cfg.data) return null;
  const misiones = ((mi.data || []) as Mision[]).sort((a, b) => a.n - b.n);
  const alumnos = ((al.data || []) as Alumno[]).sort((a, b) => b.id.localeCompare(a.id));   // Gero, Emma
  return { cfg: cfg.data as Config, alumnos, misiones, prog: (pr.data || []) as Prog[] };
}

/** Un pequeño número que cambia cuando cambia la imagen (para que el celular no muestre una vieja). */
function hash(s: string) { let h = 0; for (let i = 0; i < s.length; i += 97) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length.toString(36); }

export function progresoDe(d: D, alumno: string) {
  const hechas = d.prog.filter(p => p.alumno === alumno).map(p => p.mision);
  const set = new Set(hechas);
  const puntos = d.misiones.filter(m => set.has(m.n)).reduce((a, m) => a + m.puntos, 0);
  const todas = d.misiones.length === 6 && d.misiones.every(m => set.has(m.n));
  return { completadas: [...set].sort((a, b) => a - b), puntos, capa: todas && puntos >= TOTAL };
}

/** Lo que ve un alumno. Nada de una misión bloqueada sale de acá. */
export function vista(d: D, a: Alumno, now: number) {
  const pr = progresoDe(d, a.id);
  const hechas = new Set(pr.completadas);
  const misiones = d.misiones.map(m => {
    const abierta = now >= T(m.revela_at) || hechas.has(m.n);
    if (!abierta) return { n: m.n, bloqueada: true as const, revela_at: T(m.revela_at) };
    const imagen = !m.imagen ? null : m.imagen.startsWith('data:')
      ? `/api/legado?img=${m.n}&alumno=${a.id}&k=${a.clave}&v=${hash(m.imagen)}`
      : m.imagen;
    return { n: m.n, bloqueada: false as const, revela_at: T(m.revela_at), titulo: m.titulo, texto: m.texto, puntos: m.puntos, imagen, completada: hechas.has(m.n) };
  });
  return {
    server_now: now,
    alumno: { id: a.id, nombre: a.nombre, profesor: a.profesor, materia: a.materia },
    asistencia: !!a.asistencia_at,
    bienvenida: !!a.bienvenida_at,
    puntos: pr.puntos, total: TOTAL,
    capa: { desbloqueada: pr.capa, reclamada: !!a.capa_reclamada_at },
    ceremonia: { at: T(d.cfg.ceremonia_at), lugar: d.cfg.ceremonia_lugar || '', info: d.cfg.ceremonia_info || '' },
    misiones,
  };
}

function vistaAdmin(d: D, now: number) {
  return {
    server_now: now,
    config: d.cfg,
    misiones: d.misiones,
    alumnos: d.alumnos.map(a => {
      const pr = progresoDe(d, a.id);
      return {
        id: a.id, nombre: a.nombre, profesor: a.profesor, materia: a.materia, clave: a.clave,
        asistencia_at: a.asistencia_at, bienvenida_at: a.bienvenida_at, sombrero_respuesta: a.sombrero_respuesta,
        capa_reclamada_at: a.capa_reclamada_at, puntos: pr.puntos, capa: pr.capa,
        progreso: d.prog.filter(p => p.alumno === a.id).map(p => ({ mision: p.mision, por: p.por, at: p.created_at })),
      };
    }),
  };
}

async function log(sb: SupabaseClient, accion: string, detalle: any) {
  try { await sb.from('legado_log').insert({ accion, detalle }); } catch { /* el registro no frena la acción */ }
}

const IMG_RE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const validImg = (v: unknown) => v === null || (typeof v === 'string' && ((v.length < 2_000_000 && IMG_RE.test(v)) || /^https:\/\/[^\s"'<>]{4,500}$/.test(v)));

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}, now = Date.now()) {
  const ok = (json: any) => ({ status: 200, json });
  const bad = (error: string, status = 400) => ({ status, json: { error } });

  // ── Alumno ──
  const alumnoId = clean(String(query.alumno || body?.alumno || '')).toLowerCase();
  const clave = clean(String(headers['x-legado-clave'] || query.k || ''));
  const admin = String(query.admin || '') === '1' || !!body?.admin;

  if (!admin) {
    if (!alumnoId || !clave) return bad('credencial', 401);
    const d = await cargar(sb);
    if (!d) return bad('sin_configurar', 503);
    const a = d.alumnos.find(x => x.id === alumnoId);
    if (!a || a.clave !== clave) return bad('credencial', 401);

    if (method === 'GET' && query.img) {
      const m = d.misiones.find(x => x.n === Number(query.img));
      const abierta = m && (now >= T(m.revela_at) || d.prog.some(p => p.alumno === a.id && p.mision === m.n));
      if (!m || !abierta || !m.imagen?.startsWith('data:')) return bad('sin_imagen', 404);
      const [meta, b64] = m.imagen.split(',');
      return { status: 200, json: null, bin: { type: meta.slice(5, meta.indexOf(';')), data: Buffer.from(b64, 'base64') } };
    }
    if (method === 'GET') return ok(vista(d, a, now));
    if (method !== 'POST') return bad('metodo', 405);

    const upd = async (row: Partial<Alumno>, donde?: (q: any) => any) => {
      let q: any = sb.from('legado_alumnos').update(row).eq('id', a.id);
      if (donde) q = donde(q);
      const { data, error } = await q.select('id');
      if (error) throw error;
      return !!(data && data.length);
    };
    const acc = String(body.accion || '');
    if (acc === 'asistencia') {
      if (!a.asistencia_at) { const at = new Date(now).toISOString(); if (await upd({ asistencia_at: at }, q => q.is('asistencia_at', null))) a.asistencia_at = at; }
      return ok(vista(d, a, now));
    }
    if (acc === 'sombrero') {
      const r = Number(body.respuesta);
      if (!Number.isInteger(r) || r < 0 || r > 9) return bad('respuesta');
      if (!a.bienvenida_at) {
        const at = new Date(now).toISOString();
        // Solo la primera vez: el update condicional evita que dos toques acrediten dos veces.
        const primera = await upd({ bienvenida_at: at, sombrero_respuesta: r, asistencia_at: a.asistencia_at || at }, q => q.is('bienvenida_at', null));
        if (primera) {
          Object.assign(a, { bienvenida_at: at, sombrero_respuesta: r, asistencia_at: a.asistencia_at || at });
          const { error } = await sb.from('legado_progreso').insert({ alumno: a.id, mision: 1, por: 'auto' });
          if (error && error.code !== '23505') throw error;
          if (!error) d.prog.push({ alumno: a.id, mision: 1, por: 'auto', created_at: at });
          await log(sb, 'mision1_auto', { alumno: a.id });
        }
      }
      return ok(vista(d, a, now));
    }
    if (acc === 'capa') {
      if (!progresoDe(d, a.id).capa) return bad('capa_bloqueada', 409);
      if (!a.capa_reclamada_at) {
        const at = new Date(now).toISOString();
        if (await upd({ capa_reclamada_at: at }, q => q.is('capa_reclamada_at', null))) { a.capa_reclamada_at = at; await log(sb, 'capa_reclamada', { alumno: a.id }); }
      }
      return ok(vista(d, a, now));
    }
    return bad('accion');
  }

  // ── Dirección ──
  const who = await whoIs(sb, headers);
  if (!who.admin) return bad('sin_permiso', 403);
  const d = await cargar(sb);
  if (!d) return bad('sin_configurar', 503);
  if (method === 'GET') return ok(vistaAdmin(d, now));
  if (method !== 'POST') return bad('metodo', 405);

  const acc = String(body.accion || '');
  const alumno = d.alumnos.find(x => x.id === String(body.alumno || ''));
  const mision = d.misiones.find(x => x.n === Number(body.n ?? body.mision));

  if (acc === 'marcar') {
    if (!alumno || !mision) return bad('datos');
    if (body.hecho) {
      const { error } = await sb.from('legado_progreso').insert({ alumno: alumno.id, mision: mision.n, por: 'directora' });
      if (error && error.code !== '23505') throw error;
      if (!error) d.prog.push({ alumno: alumno.id, mision: mision.n, por: 'directora', created_at: new Date(now).toISOString() });
    } else {
      const { error } = await sb.from('legado_progreso').delete().eq('alumno', alumno.id).eq('mision', mision.n);
      if (error) throw error;
      d.prog = d.prog.filter(p => !(p.alumno === alumno.id && p.mision === mision.n));
    }
    await log(sb, body.hecho ? 'marcar' : 'desmarcar', { alumno: alumno.id, mision: mision.n });
    return ok(vistaAdmin(d, now));
  }
  if (acc === 'mision' || acc === 'desbloquear') {
    if (!mision) return bad('datos');
    const row: Partial<Mision> = {};
    if (acc === 'desbloquear') row.revela_at = new Date(now).toISOString();
    else {
      if (body.titulo !== undefined) { const t = String(body.titulo).trim(); if (!t || t.length > 120) return bad('titulo'); row.titulo = t; }
      if (body.texto !== undefined) { const t = String(body.texto).trim(); if (!t || t.length > 3000) return bad('texto'); row.texto = t; }
      if (body.revela_at !== undefined) { const t = Date.parse(String(body.revela_at)); if (!Number.isFinite(t)) return bad('fecha_invalida'); row.revela_at = new Date(t).toISOString(); }
      if (body.imagen !== undefined) { if (!validImg(body.imagen)) return bad('imagen'); row.imagen = body.imagen; }
      if (!Object.keys(row).length) return bad('datos');
    }
    const { error } = await sb.from('legado_misiones').update({ ...row, updated_at: new Date(now).toISOString() }).eq('n', mision.n);
    if (error) throw error;
    Object.assign(mision, row);
    await log(sb, acc, { n: mision.n, campos: Object.keys(row), revela_at: row.revela_at });
    return ok(vistaAdmin(d, now));
  }
  if (acc === 'config') {
    const row: Partial<Config> = {};
    if (body.ceremonia_at !== undefined) { const t = Date.parse(String(body.ceremonia_at)); if (!Number.isFinite(t)) return bad('fecha_invalida'); row.ceremonia_at = new Date(t).toISOString(); }
    if (body.ceremonia_lugar !== undefined) row.ceremonia_lugar = String(body.ceremonia_lugar).trim().slice(0, 300);
    if (body.ceremonia_info !== undefined) row.ceremonia_info = String(body.ceremonia_info).trim().slice(0, 1000);
    if (!Object.keys(row).length) return bad('datos');
    const { error } = await sb.from('legado_config').update({ ...row, updated_at: new Date(now).toISOString() }).eq('id', 1);
    if (error) throw error;
    Object.assign(d.cfg, row);
    await log(sb, 'config', row);
    return ok(vistaAdmin(d, now));
  }
  if (acc === 'reiniciar') {
    // Solo para pruebas de la directora: vuelve a un alumno al principio (bienvenida, Sombrero, puntos y capa).
    if (!alumno) return bad('datos');
    if (body.confirmar !== 'REINICIAR') return bad('falta_confirmar');
    const { error } = await sb.from('legado_progreso').delete().eq('alumno', alumno.id);
    if (error) throw error;
    const row = { asistencia_at: null, sombrero_respuesta: null, bienvenida_at: null, capa_reclamada_at: null };
    const u = await sb.from('legado_alumnos').update(row).eq('id', alumno.id);
    if (u.error) throw u.error;
    Object.assign(alumno, row);
    d.prog = d.prog.filter(p => p.alumno !== alumno.id);
    await log(sb, 'reiniciar', { alumno: alumno.id });
    return ok(vistaAdmin(d, now));
  }
  return bad('accion');
}

export default async function handler(req: any, res: any) {
  try {
    const out: any = await handle(makeClient(), req.method, req.headers || {}, parseBody(req), req.query || {});
    if (out.bin) {
      res.setHeader('Content-Type', out.bin.type);
      res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
      res.status(200).send(out.bin.data);
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(out.status).json(out.json);
  } catch (e: any) {
    console.error('legado', e?.message || e);
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: errorCode(e) });
  }
}
