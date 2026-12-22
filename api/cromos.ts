// Los Cromos Perdidos: diez cromos físicos con QR (ver supabase/11-cromos.sql).
//
//  GET  (profesor)            → si la misión ya se desbloqueó, contador público, y SUS cromos descubiertos. Nunca los de otros.
//  POST { accion:'reclamar', q } → el QR escaneado. Lo gana una sola persona: lo decide la base (update … where prof is null).
//  POST { accion:'visto' }    → abrió la misión (apaga el indicador «Nueva»).
//  GET ?admin=1 · POST Dirección: activar | puntos | subir | imagen | corregir | anular | ocultar
//
//  La Dirección (sesión de administradora o anfitriona honoraria) nunca reclama: al escanear ve la experiencia en modo prueba.
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { clean, errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import type { Casa, Cromo, CromosCfg } from './_copa.js';

interface P { id: string; name: string; house: Casa | null; honorario: boolean }
interface D { cfg: CromosCfg; cromos: Cromo[]; profs: P[]; proclamada: boolean }

/** {X} = «10 puntos», con los puntos configurados en el momento. */
const FRASE: Record<string, string> = {
  dumbledore: '¡La sabiduría siempre encuentra su recompensa!',
  harry: '¡El elegido ha decidido favorecer a tu casa!',
  mcgonagall: '¡Excelente trabajo! Tu esfuerzo merece puntos',
  hermione: '¡La inteligencia y la curiosidad siempre se recompensan!',
  dobby: '¡Dobby está feliz de ayudar a un profesor!',
  luna: '¡Los descubrimientos más extraños traen buena fortuna!',
  sirius: '¡Los secretos mejor guardados tienen recompensa!',
  umbridge: '¡Por incumplir el Decreto Educativo N.º 27, tu casa pierde {X}!',
  voldemort: '¡Has despertado al Señor Tenebroso! Tu casa pierde {X}',
  bellatrix: '¡Tu curiosidad ha liberado una maldición de Bellatrix! Tu casa pierde {X}',
};
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const ok = (json: any) => ({ status: 200, json });
const bad = (error: string, status = 400) => ({ status, json: { error } });
const faltaTabla = (e: any) => /does not exist|schema cache|Could not find the table/i.test(String(e?.message));

async function cargar(sb: SupabaseClient, now: number): Promise<D | null> {
  const [cfg, cr, pr, cc] = await Promise.all([
    sb.from('cromos_perdidos_config').select('*').eq('id', 1).maybeSingle(),
    sb.from('cromos_perdidos').select('*').order('num'),
    sb.from('profesores').select('id,name,house,honorario').order('slot'),
    sb.from('copa_config').select('proclamado_at').eq('id', 1).maybeSingle(),
  ]);
  const err = cfg.error || cr.error;
  if (err) { if (faltaTabla(err)) return null; throw err; }
  if (pr.error || cc.error) throw pr.error || cc.error;
  if (!cfg.data) return null;
  const pa = (cc.data as any)?.proclamado_at;
  return { cfg: cfg.data as CromosCfg, cromos: (cr.data || []) as Cromo[], profs: (pr.data || []) as P[], proclamada: !!pa && Date.parse(pa) <= now };
}

/** Links temporales de las imágenes. Si fallan, el cromo se muestra con su emblema. */
async function imagenes(sb: SupabaseClient, cromos: Cromo[]) {
  const paths = cromos.map(c => c.imagen).filter(Boolean) as string[];
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const { data, error } = await sb.storage.from('copa').createSignedUrls(paths, 3600);
  if (error) { console.error('cromos imagenes', error.message); return out; }
  for (const s of data || []) if (s.path && s.signedUrl) out.set(s.path, s.signedUrl);
  return out;
}

const compite = (p?: P): p is P & { house: Casa } => !!p && !p.honorario && !!p.house;
const ficha = (c: Cromo, urls: Map<string, string>) => ({
  id: c.id, nombre: c.nombre, maldicion: c.maldicion, puntos: c.puntos, src: (c.imagen && urls.get(c.imagen)) || null,
  frase: (FRASE[c.id] || '').replace('{X}', c.puntos === 1 ? '1 punto' : `${c.puntos} puntos`),
});

async function vista(sb: SupabaseClient, d: D, profId?: string) {
  const mios = d.cromos.filter(c => c.prof && c.prof === profId);
  const base = { desbloqueada: !!d.cfg.desbloqueada_at, mios: [] as any[] };
  // Antes del primer descubrimiento la misión no existe para nadie: no viaja ni el contador.
  if (!base.desbloqueada) return base;
  const urls = await imagenes(sb, mios);
  let nueva = false;
  if (profId) {
    const v = await sb.from('cromos_perdidos_vistos').select('prof').eq('prof', profId).maybeSingle();
    if (v.error) throw v.error;
    nueva = !v.data;
  }
  return {
    ...base, nueva, total: d.cromos.length, descubiertos: d.cromos.filter(c => c.prof).length,
    mios: mios.map(c => ({ ...ficha(c, urls), t: c.reclamado_at })).sort((a, b) => Date.parse(b.t!) - Date.parse(a.t!)),
  };
}

async function vistaAdmin(sb: SupabaseClient, d: D) {
  const urls = await imagenes(sb, d.cromos);
  return {
    activa: d.cfg.activa, desbloqueada_at: d.cfg.desbloqueada_at, proclamada: d.proclamada,
    cromos: d.cromos.map(c => {
      const p = d.profs.find(x => x.id === c.prof);
      return { ...ficha(c, urls), num: c.num, token: c.token, prof: c.prof, casa: p?.house || null, reclamado_at: c.prof ? c.reclamado_at : null };
    }),
    profesores: d.profs.filter(compite).map(p => ({ id: p.id, name: p.name, casa: p.house })),
  };
}

const log = async (sb: SupabaseClient, accion: string, detalle: any) => { await sb.from('copa_log').insert({ accion: 'cromos_' + accion, detalle }); };

/** El primer descubrimiento abre la misión para todos. El aviso de la campana lo reparte _correo.ts en la próxima consulta. */
async function desbloquear(sb: SupabaseClient, d: D, now: number) {
  if (d.cfg.desbloqueada_at) return;
  const at = new Date(now).toISOString();
  const { error } = await sb.from('cromos_perdidos_config').update({ desbloqueada_at: at, updated_at: at }).eq('id', 1).is('desbloqueada_at', null);
  if (error) throw error;
  d.cfg.desbloqueada_at = at;
}

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}, now = Date.now()) {
  const who = await whoIs(sb, headers);
  if (!who.admin && !who.profId) return bad('credencial', 401);
  const d = await cargar(sb, now);
  if (!d) return bad('cromos_sin_configurar', 503);

  if (method === 'GET') {
    if (query.admin) return who.admin ? ok(await vistaAdmin(sb, d)) : bad('sin_permiso', 403);
    return ok(await vista(sb, d, who.profId));
  }
  if (method !== 'POST') return bad('metodo', 405);
  const accion = String(body?.accion || '');
  const at = new Date(now).toISOString();

  /* ── Profesores ── */
  if (accion === 'reclamar') {
    const q = clean(String(body.q || ''));
    const c = q ? d.cromos.find(x => x.token === q) : undefined;
    if (!c) return bad('desconocido', 404);
    const yo = d.profs.find(p => p.id === who.profId);
    const muestra = async (x: Cromo, casa: Casa, extra: any) => ok({ cromo: ficha(x, await imagenes(sb, [x])), casa, ...extra });
    if (who.admin || yo?.honorario) return muestra(c, yo?.house || 'gryffindor', { estado: 'prueba' });
    if (!compite(yo)) return bad('sin_casa', 409);
    if (c.prof === yo.id) {   // recarga o segundo escaneo del mismo profesor: se lo vuelve a mostrar, sin sumar de nuevo
      await desbloquear(sb, d, now);
      return muestra(c, yo.house, { estado: 'mio' });
    }
    if (c.prof) return ok({ estado: 'revelado' });
    if (d.proclamada) return bad('terminada', 409);
    if (!d.cfg.activa) return bad('dormido', 409);
    const { data, error } = await sb.from('cromos_perdidos').update({ prof: yo.id, reclamado_at: at, updated_at: at }).eq('id', c.id).is('prof', null).select('*');
    if (error) throw error;
    if (!data?.length) {
      // Alguien llegó una fracción de segundo antes (o fue el doble toque de la misma persona).
      const again = await sb.from('cromos_perdidos').select('*').eq('id', c.id).maybeSingle();
      if (again.error) throw again.error;
      const x = again.data as Cromo | null;
      return x?.prof === yo.id ? muestra(x, yo.house, { estado: 'mio' }) : ok({ estado: 'revelado' });
    }
    const x = data[0] as Cromo;
    await log(sb, 'reclamo', { cromo: x.id, prof: yo.id, casa: yo.house, puntos: x.maldicion ? -x.puntos : x.puntos });
    await desbloquear(sb, d, now);
    return muestra(x, yo.house, { estado: 'descubierto' });
  }
  if (accion === 'visto') {
    if (!who.profId) return bad('sin_permiso', 403);
    if (!d.cfg.desbloqueada_at) return ok({ ok: true });
    const { error } = await sb.from('cromos_perdidos_vistos').insert({ prof: who.profId });
    if (error && (error as any).code !== '23505') throw error;
    return ok({ ok: true });
  }

  /* ── Dirección ── */
  if (!who.admin) return bad('sin_permiso', 403);
  const fin = async () => ok(await vistaAdmin(sb, (await cargar(sb, now))!));
  if (accion === 'activar') {
    const { error } = await sb.from('cromos_perdidos_config').update({ activa: !!body.valor, updated_at: at }).eq('id', 1);
    if (error) throw error;
    await log(sb, body.valor ? 'activar' : 'desactivar', {});
    return fin();
  }
  if (accion === 'ocultar') {
    // Después de una prueba real: vuelve a ser secreta (solo si no queda ningún descubrimiento).
    if (d.cromos.some(c => c.prof)) return bad('hay_descubrimientos', 409);
    const r = await Promise.all([
      sb.from('cromos_perdidos_config').update({ desbloqueada_at: null, updated_at: at }).eq('id', 1),
      sb.from('cromos_perdidos_vistos').delete().in('prof', d.profs.map(p => p.id)),
      ...(d.cfg.desbloqueada_at ? [sb.from('notificaciones').delete().eq('clave', 'min:cromos:' + d.cfg.desbloqueada_at)] : []),
    ]);
    const err = r.find(x => x.error)?.error;
    if (err) throw err;
    await log(sb, 'ocultar', {});
    return fin();
  }

  const c = d.cromos.find(x => x.id === String(body.id || ''));
  if (!c) return bad(['puntos', 'subir', 'imagen', 'corregir', 'anular'].includes(accion) ? 'cromo_invalido' : 'accion');
  const pts = () => { const n = Number(body.puntos); return body.puntos !== '' && body.puntos != null && Number.isInteger(n) && n >= 0 && n <= 500 ? n : null; };

  if (accion === 'puntos') {
    const n = pts();
    if (n === null) return bad('puntos_invalidos');
    // Un cromo ya descubierto se cambia con «corregir»: así nunca se mueve un puntaje de la Copa sin querer.
    const { data, error } = await sb.from('cromos_perdidos').update({ puntos: n, updated_at: at }).eq('id', c.id).is('prof', null).select('id');
    if (error) throw error;
    if (!data?.length) return bad('ya_descubierto', 409);
    await log(sb, 'puntos', { cromo: c.id, antes: c.puntos, puntos: n });
    return fin();
  }
  if (accion === 'subir') {
    const ext = EXT[String(body.contentType)];
    if (!ext) return bad('tipo_archivo');
    const path = `cromos/${c.id}/${randomUUID()}.${ext}`;
    const { data, error } = await sb.storage.from('copa').createSignedUploadUrl(path);
    if (error) throw error;
    return ok({ path, token: data.token });
  }
  if (accion === 'imagen') {
    const path = body.path ? String(body.path) : null;
    if (path && !(path.startsWith(`cromos/${c.id}/`) && /^[a-z/]+[0-9a-f-]{36}\.(jpg|png|webp)$/.test(path))) return bad('archivo_ajeno');
    const { error } = await sb.from('cromos_perdidos').update({ imagen: path, updated_at: at }).eq('id', c.id);
    if (error) throw error;
    if (c.imagen && c.imagen !== path) { const r = await sb.storage.from('copa').remove([c.imagen]); if (r.error) console.error('cromos borrar', r.error.message); }
    return fin();
  }
  if (accion === 'corregir') {
    // Cambia quién lo encontró y/o los puntos. También sirve para anotar a mano uno pendiente (si a alguien le falló el celular).
    const p = d.profs.find(x => x.id === String(body.prof || ''));
    const n = pts();
    if (!compite(p)) return bad('profesor_invalido');
    if (n === null) return bad('puntos_invalidos');
    const row = { prof: p.id, puntos: n, reclamado_at: c.prof ? c.reclamado_at : at, updated_at: at };
    const u = sb.from('cromos_perdidos').update(row).eq('id', c.id);
    const { data, error } = await (c.prof ? u.eq('prof', c.prof) : u.is('prof', null)).select('id');
    if (error) throw error;
    if (!data?.length) return bad('cambio_recien', 409);
    await log(sb, 'corregir', { cromo: c.id, antes: { prof: c.prof, puntos: c.puntos }, ahora: { prof: p.id, puntos: n } });
    await desbloquear(sb, d, now);
    return fin();
  }
  if (accion === 'anular') {
    if (!c.prof) return bad('sin_descubrir', 409);
    const { data, error } = await sb.from('cromos_perdidos').update({ prof: null, reclamado_at: null, updated_at: at }).eq('id', c.id).eq('prof', c.prof).select('id');
    if (error) throw error;
    if (!data?.length) return bad('cambio_recien', 409);
    await log(sb, 'anular', { cromo: c.id, prof: c.prof, puntos: c.puntos, reclamado_at: c.reclamado_at });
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
    console.error('cromos', e?.message || e);
    res.status(500).json({ error: errorCode(e) });
  }
}
