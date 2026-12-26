// Función de servidor de la Copa de las Casas.
//
//  GET                                  → lo que puede ver quien llama (profesor con su código, o la Dirección).
//  GET ?simular=<fecha>&como=<profId>   → solo Dirección: cómo lo vería ese profesor en esa fecha (no guarda nada).
//  POST { accion }                      → entregar, votar, like, comentar, subir archivo, misión secreta y acciones de la Dirección.
//
// Todas las reglas (plazos, casa, elegibilidad, privacidad, Gran Final) se validan acá, con la hora del servidor.
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import {
  CASAS, Campo, Casa, cargar, cargarVista, campeon, compiten, conteo, estadoDe, firmar, mediaDe, movimientos, olvidarVista, secretasAbiertas, totales, validar, vistaProfesor, timosEnJuego,
} from './_copa.js';
import { notificar, retirar } from './_correo.js';
import { olvidar, permisoOriginal, sincronizarLuego } from './_album.js';

const TYPES: Record<string, { kind: 'image' | 'video'; ext: string }> = {
  'image/jpeg': { kind: 'image', ext: 'jpg' }, 'image/png': { kind: 'image', ext: 'png' }, 'image/webp': { kind: 'image', ext: 'webp' }, 'image/gif': { kind: 'image', ext: 'gif' },
  'video/mp4': { kind: 'video', ext: 'mp4' }, 'video/quicktime': { kind: 'video', ext: 'mov' }, 'video/webm': { kind: 'video', ext: 'webm' },
};
const TIPOS = ['texto', 'largo', 'numero', 'imagen', 'video', 'opciones', 'profesor'];
type Out = { status: number; json: any };
const bad = (error: string, extra: any = {}): Out => ({ status: 400, json: { error, ...extra } });
const ok = (json: any = { ok: true }): Out => ({ status: 200, json });

async function log(sb: SupabaseClient, accion: string, detalle: any) {
  await sb.from('copa_log').insert({ accion, detalle });
}
async function borrarArchivos(sb: SupabaseClient, paths: string[]) {
  if (!paths.length) return;
  const { error } = await sb.storage.from('copa').remove(paths);
  if (error) console.error('copa borrar', error.message);
  await olvidar(sb, 'copa', paths);
}
function limpiarCampos(raw: any): Campo[] | null {
  if (!Array.isArray(raw) || raw.length > 20) return null;
  const ids = new Set<string>();
  const out: Campo[] = [];
  for (const c of raw) {
    const id = String(c?.id || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30);
    if (!id || ids.has(id) || !TIPOS.includes(c?.tipo)) return null;
    ids.add(id);
    const campo: Campo = { id, tipo: c.tipo, etiqueta: String(c.etiqueta || id).slice(0, 120), requerido: !!c.requerido };
    if (c.tipo === 'opciones') { campo.opciones = (Array.isArray(c.opciones) ? c.opciones : []).map((o: any) => String(o).trim().slice(0, 80)).filter(Boolean).slice(0, 12); if (!campo.opciones!.length) return null; }
    if (c.ayuda) campo.ayuda = String(c.ayuda).slice(0, 200);
    out.push(campo);
  }
  return out;
}
const fecha = (v: any) => { const n = Date.parse(String(v || '')); return Number.isFinite(n) ? new Date(n).toISOString() : null; };

/** Vista completa para la Dirección (incluye todo lo oculto). */
async function vistaAdmin(sb: SupabaseClient, now: number) {
  const d = await cargar(sb);
  const movs = movimientos(d, now);
  const tot = totales(movs);
  const misiones = d.misiones.map(m => {
    const { votos, ganadoras } = conteo(d, m);
    return {
      ...m, estado: estadoDe(m, now),
      entregas: d.entregas.filter(e => e.mision === m.id).map(e => ({
        ...e, votos: votos.get(e.id) || 0, gana: ganadoras.includes(e.id),
        likes: d.likes.filter(l => l.objetivo === e.id).length,
        comentarios: d.comentarios.filter(c => c.objetivo === e.id).map(c => ({ id: c.id, by: c.autor, text: c.texto })),
      })),
      votantes: d.votos.filter(v => v.mision === m.id).length,
    };
  });
  const json = {
    now: new Date(now).toISOString(), cfg: d.cfg, misiones, secretas: d.secretas, presenciales: d.presenciales,
    pruebasAutomaticas: [...(d.runas?.oficial_id ? ['p1'] : []), ...(timosEnJuego(d.timos) ? ['p3'] : []), ...(d.quidditch?.jugada ? ['p2'] : [])], ajustes: d.ajustes, profs: d.profs, movimientos: movs, totales: tot, campeon: campeon(d, tot.casas),
    compiten: compiten(d).map(p => p.id),
  };
  return firmar(sb, json);
}

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}): Promise<Out> {
  const who = await whoIs(sb, headers);
  if (!who.admin && !who.profId) return { status: 403, json: { error: 'sin_permiso' } };
  const now = Date.now();

  if (method === 'GET') {
    if (who.admin && query.simular) {
      const t = Date.parse(String(query.simular));
      if (!Number.isFinite(t)) return bad('fecha_invalida');
      const d = await cargar(sb);
      return ok(await firmar(sb, { ...vistaProfesor(d, t, String(query.como || '') || undefined), simulado: true }));
    }
    if (who.admin && query.admin) return ok(await vistaAdmin(sb, now));
    const d = await cargarVista(sb);
    return ok(await firmar(sb, vistaProfesor(d, now, who.profId)));
  }
  if (method !== 'POST') return { status: 405, json: { error: 'metodo' } };

  const accion = String(body?.accion || '');
  const d = await cargar(sb);
  const yo = d.profs.find(p => p.id === who.profId);
  const compito = !!yo && !yo.honorario && !!yo.house;
  const mision = d.misiones.find(m => m.id === String(body?.mision || '') && m.activa);
  const profIds = d.profs.map(p => p.id);

  /* ── Profesores ── */
  if (accion === 'subir') {
    const t = TYPES[String(body.contentType)];
    if (!t) return bad('tipo_archivo');
    let prefijo: string;
    if (body.destino === 'ejemplo') {
      if (!who.admin || !mision) return { status: 403, json: { error: 'sin_permiso' } };
      prefijo = `${mision.id}/direccion/`;
    } else if (body.destino === 'secreta') {
      const prof = who.admin && body.prof ? String(body.prof) : who.profId;
      if (!prof || !d.secretas.some(s => s.prof === prof)) return { status: 403, json: { error: 'sin_permiso' } };
      if (!who.admin && !secretasAbiertas(d.cfg, now)) return bad('fuera_de_plazo');
      prefijo = `secretas/${prof}/`;
    } else {
      if (!mision || !compito) return { status: 403, json: { error: 'sin_permiso' } };
      if (estadoDe(mision, now) !== 'abierta') return bad('fuera_de_plazo');
      prefijo = `${mision.id}/${yo!.id}/`;
    }
    const path = `${prefijo}${randomUUID()}.${t.ext}`;
    const { data, error } = await sb.storage.from('copa').createSignedUploadUrl(path);
    if (error) throw error;
    return ok({ path, token: data.token, original: body.original ? await permisoOriginal(sb, `copa/${path}`) : null });
  }

  if (accion === 'entregar') {
    if (!mision) return bad('mision_invalida');
    if (!compito) return { status: 403, json: { error: who.profId ? 'fuera_de_competencia' : 'sin_permiso' } };
    if (estadoDe(mision, now) !== 'abierta') return bad('fuera_de_plazo');
    const prev = d.entregas.find(e => e.mision === mision.id && e.prof === yo!.id);
    const v = validar(mision.campos, body.datos, `${mision.id}/${yo!.id}/`, profIds, prev?.datos);
    if (!v.ok) return bad(v.error, { campo: v.campo });
    if (prev) {
      // Editar no vuelve a acreditar puntos: se conserva la fecha de creación.
      const { error } = await sb.from('entregas').update({ datos: v.datos, updated_at: new Date().toISOString() }).eq('id', prev.id);
      if (error) throw error;
      const usados = new Set(mediaDe(v.datos));
      await borrarArchivos(sb, mediaDe(prev.datos).filter(p => !usados.has(p)));
      return ok({ ok: true, nueva: false });
    }
    const { error } = await sb.from('entregas').insert({ mision: mision.id, prof: yo!.id, datos: v.datos });
    if (error) {
      if ((error as any).code === '23505') return ok({ ok: true, nueva: false }); // doble toque: ya existe
      throw error;
    }
    return ok({ ok: true, nueva: true, puntos: mision.puntos?.entrega ?? 10 });
  }

  if (accion === 'votar') {
    if (!mision) return bad('mision_invalida');
    if (!compito) return { status: 403, json: { error: who.profId ? 'fuera_de_competencia' : 'sin_permiso' } };
    if (estadoDe(mision, now) !== 'votacion') return bad('fuera_de_plazo');
    const e = d.entregas.find(x => x.id === String(body.entrega || '') && x.mision === mision.id && !x.invalida);
    const autor = e && d.profs.find(p => p.id === e.prof);
    if (!e || !autor || autor.honorario) return bad('entrega_invalida');
    if (e.prof === yo!.id) return bad('voto_propio');
    if (autor.house === yo!.house) return bad('voto_misma_casa');
    const prev = d.votos.find(v => v.mision === mision.id && v.votante === yo!.id);
    const { error } = prev
      ? await sb.from('votos').update({ entrega: e.id, updated_at: new Date().toISOString() }).eq('mision', mision.id).eq('votante', yo!.id)
      : await sb.from('votos').insert({ mision: mision.id, votante: yo!.id, entrega: e.id });
    if (error && (error as any).code !== '23505') throw error;
    sincronizarLuego(sb);   // con la votación abierta, las entregas ya pueden estar en el álbum
    return ok({ ok: true, nuevo: !prev, puntos: prev ? 0 : mision.puntos?.voto ?? 5 });
  }

  if (accion === 'like' || accion === 'comentar') {
    if (!who.profId) return { status: 403, json: { error: 'sin_permiso' } };
    const obj = String(body.objetivo || '');
    let m = d.misiones.find(x => obj === `ej:${x.id}` && x.ejemplo);
    if (!m) { const e = d.entregas.find(x => x.id === obj && !x.invalida); m = e && d.misiones.find(x => x.id === e.mision); }
    if (!m || !m.activa) return bad('publicacion_invalida');
    const est = estadoDe(m, now);
    if (est !== 'votacion' && est !== 'finalizada') return bad('fuera_de_plazo');
    // Correspondencia: autor de la entrega (o la Dirección, autora del ejemplo).
    const autor = obj.startsWith('ej:') ? d.profs.find(p => p.honorario)?.id : d.entregas.find(x => x.id === obj)?.prof;
    const deMision = `la Misión ${String(m.num).padStart(2, '0')}`;
    const destino = `copa/${m.id}/${obj}`;
    if (accion === 'like') {
      const ya = d.likes.some(l => l.objetivo === obj && l.prof === who.profId);
      const { error } = ya
        ? await sb.from('copa_likes').delete().eq('objetivo', obj).eq('prof', who.profId)
        : await sb.from('copa_likes').insert({ objetivo: obj, prof: who.profId });
      if (error && (error as any).code !== '23505') throw error;
      if (autor) {
        const clave = `clike:${obj}:${who.profId}`;
        if (ya) await retirar(sb, autor, clave);
        else await notificar(sb, [{ para: autor, de: who.profId, tipo: 'reaccion', clave, texto: `reaccionó a tu entrega de ${deMision}`, destino }]);
      }
      return ok({ ok: true, liked: !ya });
    }
    const texto = String(body.texto || '').trim().slice(0, 500);
    if (!texto) return bad('vacio');
    const padre = body.responde_a ? d.comentarios.find(c => c.id === String(body.responde_a) && c.objetivo === obj) : undefined;
    const fila: any = { objetivo: obj, autor: who.profId, texto };
    if (padre) fila.responde_a = padre.id;
    const { data: cm, error } = await sb.from('copa_comentarios').insert(fila).select('id').single();
    if (error) throw error;
    const avisos: any[] = [];
    if (padre) avisos.push({ para: padre.autor, de: who.profId, tipo: 'respuesta', clave: `ccmt:${cm.id}`, texto: `respondió tu comentario en ${deMision}`, extracto: texto, destino: `${destino}/${cm.id}` });
    if (autor && autor !== padre?.autor) avisos.push({ para: autor, de: who.profId, tipo: 'comentario', clave: `ccmt:${cm.id}`, texto: `comentó tu entrega de ${deMision}`, extracto: texto, destino: `${destino}/${cm.id}` });
    await notificar(sb, avisos);
    return ok({ ok: true, id: cm.id });
  }

  if (accion === 'secreta_entregar') {
    const prof = who.profId;
    const s = d.secretas.find(x => x.prof === prof);
    if (!s || !compito) return { status: 403, json: { error: 'sin_permiso' } };
    if (!secretasAbiertas(d.cfg, now)) return bad('fuera_de_plazo');
    if (s.estado === 'aprobada') return bad('ya_aprobada');
    const v = validar(s.campos, body.datos, `secretas/${prof}/`, profIds, s.datos);
    if (!v.ok) return bad(v.error, { campo: v.campo });
    const { error } = await sb.from('secretas').update({ datos: v.datos, estado: 'enviada', enviada_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('prof', prof);
    if (error) throw error;
    const usados = new Set(mediaDe(v.datos));
    await borrarArchivos(sb, mediaDe(s.datos).filter(p => !usados.has(p)));
    sincronizarLuego(sb);
    return ok();
  }

  /* ── Dirección ── */
  if (!who.admin) return { status: 403, json: { error: 'sin_permiso' } };

  if (accion === 'mision_guardar') {
    const b = body.datos || {};
    const id = String(b.id || '');
    const existe = d.misiones.find(m => m.id === id);
    const campos = limpiarCampos(b.campos ?? existe?.campos);
    if (!campos || !campos.length) return bad('campos_invalidos');
    const f = { unlock_at: fecha(b.unlock_at ?? existe?.unlock_at), close_at: fecha(b.close_at ?? existe?.close_at), vote_open_at: fecha(b.vote_open_at ?? existe?.vote_open_at), vote_close_at: fecha(b.vote_close_at ?? existe?.vote_close_at) };
    if (!f.unlock_at || !f.close_at || !f.vote_open_at || !f.vote_close_at) return bad('fecha_invalida');
    if (!(Date.parse(f.unlock_at) < Date.parse(f.close_at) && Date.parse(f.close_at) <= Date.parse(f.vote_open_at) && Date.parse(f.vote_open_at) < Date.parse(f.vote_close_at))) return bad('fechas_desordenadas');
    const p = b.puntos || existe?.puntos || {};
    const num = (x: any, def: number) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n >= 0 && n <= 100 ? n : def; };
    const s = (k: string, max: number) => String(b[k] ?? (existe as any)?.[k] ?? '').slice(0, max);
    const row = {
      titulo: s('titulo', 120) || 'Nueva misión', departamento: s('departamento', 160), comunicado: s('comunicado', 2000), consigna: s('consigna', 4000),
      nota: s('nota', 500), galeria: s('galeria', 80), estilo: ['mercado', 'caldero', 'bestiario', 'profeta', 'generico'].includes(b.estilo) ? b.estilo : existe?.estilo || 'generico',
      pregunta: s('pregunta', 300), campos, ...f, activa: b.activa === undefined ? existe?.activa ?? true : !!b.activa,
      puntos: { entrega: num(p.entrega, 10), voto: num(p.voto, 5), recibido: num(p.recibido, 2), gana: num(p.gana, 5) },
      updated_at: new Date().toISOString(),
    };
    if (existe) {
      const { error } = await sb.from('misiones').update(row).eq('id', id);
      if (error) throw error;
      await log(sb, 'mision_editada', { id });
      return ok({ ok: true, id });
    }
    const n = Math.max(0, ...d.misiones.map(m => m.num)) + 1;
    const nid = `m${n}`;
    const { error } = await sb.from('misiones').insert({ id: nid, num: n, ...row });
    if (error) throw error;
    await log(sb, 'mision_creada', { id: nid });
    return ok({ ok: true, id: nid });
  }

  if (accion === 'ejemplo_guardar') {
    if (!mision) return bad('mision_invalida');
    let datos = null;
    if (body.datos) {
      const v = validar(mision.campos, body.datos, `${mision.id}/direccion/`, profIds, mision.ejemplo);
      if (!v.ok) return bad(v.error, { campo: v.campo });
      datos = v.datos;
    }
    const { error } = await sb.from('misiones').update({ ejemplo: datos, updated_at: new Date().toISOString() }).eq('id', mision.id);
    if (error) throw error;
    const usados = new Set(mediaDe(datos));
    await borrarArchivos(sb, mediaDe(mision.ejemplo).filter(p => !usados.has(p)));
    sincronizarLuego(sb);
    await log(sb, 'ejemplo_guardado', { mision: mision.id });
    return ok();
  }

  if (accion === 'entrega_invalidar') {
    const e = d.entregas.find(x => x.id === String(body.id || ''));
    if (!e) return bad('entrega_invalida');
    const invalida = !!body.invalida;
    const motivo = String(body.motivo || '').trim().slice(0, 300);
    if (invalida && motivo.length < 3) return bad('falta_motivo');
    const { error } = await sb.from('entregas').update({ invalida, motivo: invalida ? motivo : null }).eq('id', e.id);
    if (error) throw error;
    await log(sb, invalida ? 'entrega_invalidada' : 'entrega_restaurada', { id: e.id, mision: e.mision, prof: e.prof, motivo });
    return ok();
  }

  if (accion === 'secreta_guardar') {
    const prof = String(body.prof || '');
    const p = d.profs.find(x => x.id === prof);
    if (!p || p.honorario) return bad('profesor_invalido');
    const campos = limpiarCampos(body.campos ?? d.secretas.find(s => s.prof === prof)?.campos ?? [{ id: 'texto', tipo: 'largo', etiqueta: 'Tu informe', requerido: true }]);
    if (!campos || !campos.length) return bad('campos_invalidos');
    const { error } = await sb.from('secretas').upsert({ prof, operacion: String(body.operacion || '').slice(0, 120), consigna: String(body.consigna || '').slice(0, 2000), campos, updated_at: new Date().toISOString() });
    if (error) throw error;
    await log(sb, 'secreta_editada', { prof });
    return ok();
  }

  if (accion === 'secreta_revisar') {
    const s = d.secretas.find(x => x.prof === String(body.prof || ''));
    if (!s) return bad('profesor_invalido');
    const estado = String(body.estado || '');
    if (!['aprobada', 'rechazada', 'enviada', 'pendiente'].includes(estado)) return bad('estado_invalido');
    // Aprobar dos veces no suma dos veces: el puntaje sale del estado "aprobada", no de un contador.
    const { error } = await sb.from('secretas').update({ estado, nota: String(body.nota || '').slice(0, 500) || null, revisada_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('prof', s.prof);
    if (error) throw error;
    await log(sb, 'secreta_revisada', { prof: s.prof, estado });
    return ok();
  }

  if (accion === 'ajuste') {
    const puntos = Math.round(Number(body.puntos));
    const motivo = String(body.motivo || '').trim().slice(0, 300);
    const prof = body.prof ? String(body.prof) : null;
    const casa = body.casa && CASAS.includes(body.casa) ? body.casa as Casa : null;
    if (!Number.isFinite(puntos) || puntos === 0 || Math.abs(puntos) > 1000) return bad('puntos_invalidos');
    if (motivo.length < 3) return bad('falta_motivo');
    if (!prof && !casa) return bad('falta_destino');
    if (prof && !d.profs.some(p => p.id === prof && !p.honorario && p.house)) return bad('profesor_invalido');
    const { error } = await sb.from('copa_ajustes').insert({ id: /^[0-9a-f-]{36}$/.test(body.id || '') ? body.id : undefined, prof, casa: prof ? null : casa, puntos, motivo });
    if (error && (error as any).code !== '23505') throw error;   // mismo id = mismo ajuste: no se duplica
    await log(sb, 'ajuste', { prof, casa, puntos, motivo });
    return ok();
  }
  if (accion === 'ajuste_anular') {
    const { error } = await sb.from('copa_ajustes').update({ anulado: true }).eq('id', String(body.id || ''));
    if (error) throw error;
    await log(sb, 'ajuste_anulado', { id: body.id });
    return ok();
  }

  if (accion === 'presencial_guardar') {
    const p = d.presenciales.find(x => x.id === String(body.id || ''));
    if (!p) return bad('prueba_invalida');
    if (p.id === 'p1' && d.runas?.oficial_id) return bad('prueba_automatica');   // sus puntos salen de la ronda de las runas
    if (p.id === 'p3' && timosEnJuego(d.timos)) return bad('prueba_automatica');
    if (p.id === 'p2' && d.quidditch?.jugada) return bad('prueba_automatica');
    const maximo = Math.round(Number(body.maximo ?? p.maximo));
    if (!Number.isFinite(maximo) || maximo < 0 || maximo > 1000) return bad('maximo_invalido');
    const puntos: Record<string, number | null> = {};
    for (const c of CASAS) {
      const v = body.puntos?.[c];
      if (v === null || v === undefined || v === '') { puntos[c] = null; continue; }
      const n = Math.round(Number(v));
      if (!Number.isFinite(n) || n < 0 || n > maximo) return bad('puntos_fuera_de_rango', { casa: c, maximo });
      puntos[c] = n;
    }
    const finalizada = !!body.finalizada;
    if (finalizada && CASAS.some(c => puntos[c] === null)) return bad('faltan_puntos');
    const { error } = await sb.from('presenciales').update({ puntos, maximo, finalizada, updated_at: new Date().toISOString() }).eq('id', p.id);
    if (error) throw error;
    await log(sb, 'presencial_guardada', { id: p.id, puntos, maximo, finalizada });
    return ok();
  }

  if (accion === 'config_guardar') {
    const b = body.datos || {};
    const row: Record<string, any> = {};
    for (const k of ['inicio_at', 'secretas_unlock_at', 'secretas_close_at', 'final_at']) if (b[k] !== undefined) { const f = fecha(b[k]); if (!f) return bad('fecha_invalida'); row[k] = f; }
    if (b.puntos_secreta !== undefined) { const n = Math.round(Number(b.puntos_secreta)); if (!(n >= 0 && n <= 200)) return bad('puntos_invalidos'); row.puntos_secreta = n; }
    row.updated_at = new Date().toISOString();
    const { error } = await sb.from('copa_config').update(row).eq('id', 1);
    if (error) throw error;
    await log(sb, 'config', row);
    return ok();
  }

  return bad('accion');
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const out = await handle(makeClient(), req.method, req.headers || {}, parseBody(req), req.query || {});
    if (req.method !== 'GET') olvidarVista();
    res.status(out.status).json(out.json);
  } catch (e: any) {
    console.error('copa', e?.message || e);
    res.status(500).json({ error: /copa_sin_configurar|relation .* does not exist|Could not find the table/i.test(String(e?.message)) ? 'copa_sin_configurar' : errorCode(e) });
  }
}
