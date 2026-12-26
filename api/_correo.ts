// Correspondencia mágica: notificaciones individuales y persistentes de cada profesor.
//
//  * Las acciones de los profesores (comentar, responder, reaccionar, publicar) dejan su carta en el momento.
//  * Los avisos del Ministerio (misión habilitada, votación abierta, comunicados, actividades presenciales)
//    salen de las mismas fechas que usa la Copa: `sincronizar` reparte los que ya ocurrieron, una sola vez
//    (tabla notif_eventos). La llaman el reloj automático de Supabase y cada consulta de la campana.
//  * Web Push: un aviso silencioso que actualiza el número del ícono. Si faltan las claves VAPID, todo lo
//    demás funciona igual (campana, contador y centro de notificaciones).
//
// Nada de esto puede hacer fallar una acción existente: los errores se registran y se siguen de largo.
import type { SupabaseClient } from '@supabase/supabase-js';
import webpush from 'web-push';
import { clean } from './_lib.js';
import { cargar, cargarVista, comunicados, compiten, Datos_ } from './_copa.js';

export type TipoNotif = 'comentario' | 'respuesta' | 'reaccion' | 'publicacion' | 'mision' | 'votacion' | 'comunicado' | 'presencial';
export interface NotifIn {
  para: string; de: string | null; tipo: TipoNotif; clave: string; texto: string;
  extracto?: string | null; destino: string; publicacion?: string | null; created_at?: string;
}

const T = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);
const corto = (s: string, n = 160) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const num = (n: number) => String(n).padStart(2, '0');
/** Los avisos del Ministerio que llegan muy tarde (por ejemplo, si el reloj estuvo apagado) se guardan sin aviso al celular. */
const PUSH_HASTA_MS = 6 * 3600e3;

/* ── Web Push ── */
export function vapid() {
  const pub = clean(process.env.VAPID_PUBLIC_KEY), priv = clean(process.env.VAPID_PRIVATE_KEY);
  return pub && priv ? { pub, priv, subject: clean(process.env.VAPID_SUBJECT) || 'https://el-claustro-magico.vercel.app' } : null;
}

async function noLeidas(sb: SupabaseClient, profs: string[]) {
  const n = new Map<string, number>(profs.map(p => [p, 0]));
  if (!profs.length) return n;
  const { data } = await sb.from('notificaciones').select('para').in('para', profs).is('leida_at', null);
  for (const r of data || []) n.set(r.para, (n.get(r.para) || 0) + 1);
  return n;
}

/** Manda a cada celular suscripto el número de cartas sin leer y la última novedad (un solo aviso que se reemplaza). */
export async function avisar(sb: SupabaseClient, porProf: Map<string, { titulo: string; cuerpo: string; destino: string }>) {
  const v = vapid();
  if (!v || !porProf.size) return 0;
  const profs = [...porProf.keys()];
  const { data: subs } = await sb.from('notif_suscripciones').select('endpoint,prof,p256dh,auth').in('prof', profs);
  if (!subs?.length) return 0;
  const cuenta = await noLeidas(sb, profs);
  let enviados = 0;
  await Promise.all(subs.map(async s => {
    const n = porProf.get(s.prof)!;
    const payload = JSON.stringify({ titulo: n.titulo, cuerpo: n.cuerpo, destino: n.destino, n: cuenta.get(s.prof) || 0 });
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
        vapidDetails: { subject: v.subject, publicKey: v.pub, privateKey: v.priv }, TTL: 6 * 3600, urgency: 'normal', timeout: 8000,   // con 'low' el celular lo retiene hasta estar cargando y con Wi-Fi
      });
      enviados++;
      await sb.from('notif_suscripciones').update({ ultimo_ok_at: new Date().toISOString() }).eq('endpoint', s.endpoint);
    } catch (e: any) {
      // 404/410: el celular desactivó los avisos o desinstaló la app.
      if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from('notif_suscripciones').delete().eq('endpoint', s.endpoint);
      else console.error('push', e?.statusCode || '', e?.body || e?.message || e);
    }
  }));
  return enviados;
}

async function nombres(sb: SupabaseClient) {
  const { data } = await sb.from('profesores').select('id,name');
  return new Map<string, string>((data || []).map((p: any) => [p.id, p.name || 'Un profesor']));
}
export const tituloDe = (n: { de: string | null; texto: string }, nom: Map<string, string>) =>
  `${n.de ? nom.get(n.de) || 'Un profesor' : 'Ministerio de Magia'} ${n.texto}`;

/** Guarda las cartas (sin duplicar ni avisarse a uno mismo) y avisa a los celulares. Nunca lanza errores. */
export async function notificar(sb: SupabaseClient, filas: NotifIn[], opts: { push?: boolean } = {}) {
  try {
    const rows = filas.filter(f => f.para && f.para !== f.de);
    if (!rows.length) return 0;
    const { data, error } = await sb.from('notificaciones')
      .upsert(rows.map(r => ({ ...r, texto: corto(r.texto, 400), extracto: r.extracto ? corto(r.extracto, 600) : null })), { onConflict: 'para,clave', ignoreDuplicates: true })
      .select('para,de,texto,extracto,destino,created_at');
    if (error) throw error;
    const nuevas = data || [];
    if (opts.push !== false && nuevas.length) {
      const nom = await nombres(sb);
      const porProf = new Map<string, { titulo: string; cuerpo: string; destino: string }>();
      for (const n of nuevas) {
        if (Date.now() - T(n.created_at) > PUSH_HASTA_MS) continue;
        porProf.set(n.para, { titulo: 'Correspondencia mágica', cuerpo: corto(tituloDe(n, nom), 180), destino: n.destino });
      }
      await avisar(sb, porProf);
    }
    return nuevas.length;
  } catch (e: any) {
    console.error('correspondencia', e?.message || e);
    return 0;
  }
}

/** Quita una carta (por ejemplo, cuando alguien saca su me gusta). */
export async function retirar(sb: SupabaseClient, para: string, clave: string) {
  try { await sb.from('notificaciones').delete().eq('para', para).eq('clave', clave); }
  catch (e: any) { console.error('correspondencia', e?.message || e); }
}

/* ── Avisos del Ministerio: salen de las fechas, igual que los comunicados del Diario ── */
export interface Evento { clave: string; t: number; tipo: TipoNotif; texto: string; extracto?: string; destino: string; para: string[] }

export function eventosSistema(d: Datos_, now: number): Evento[] {
  const todos = d.profs.filter(p => p.status !== 'rechazado').map(p => p.id);
  const out: Evento[] = [];
  const mis = new Map(d.misiones.map(m => [m.id, m]));
  for (const c of comunicados(d, now)) {
    const m = /^min-(.+)-(abre|vota|fin)$/.exec(c.id);
    const mi = m ? mis.get(m[1]) : undefined;
    const destino = c.enlace;
    if (m && mi && m[2] === 'abre') out.push({ clave: c.id, t: c.t, tipo: 'mision', texto: `habilitó la Misión ${num(mi.num)}: «${mi.titulo}»`, extracto: c.text, destino, para: todos });
    else if (m && mi && m[2] === 'vota') out.push({ clave: c.id, t: c.t, tipo: 'votacion', texto: `abrió la votación de la Misión ${num(mi.num)}: «${mi.titulo}»`, extracto: c.text, destino, para: todos });
    else if (c.id === 'min-presencial') out.push({ clave: c.id, t: c.t, tipo: 'presencial', texto: 'desbloqueó las pruebas presenciales del Torneo de las Cuatro Casas', extracto: c.text, destino, para: todos });
    else out.push({ clave: c.id, t: c.t, tipo: 'comunicado', texto: 'publicó un comunicado oficial', extracto: c.text, destino: 'diario/' + c.id, para: todos });
  }
  // Misiones secretas: cada expediente le llega SOLO a su profesor (nadie más se entera de que existe).
  const sec = T(d.cfg.secretas_unlock_at);
  if (now >= sec) {
    const comp = new Set(compiten(d).map(p => p.id));
    for (const s of d.secretas) {
      if (comp.has(s.prof)) out.push({ clave: `secreta:${s.prof}`, t: sec, tipo: 'mision', texto: 'te entregó un expediente confidencial: tu misión secreta ya está disponible', destino: 'copa/secreta', para: [s.prof] });
    }
  }
  // Los Cromos Perdidos: cuando alguien descubre el primero (sin contar quién ni cuál).
  const k = d.cromos?.cfg.desbloqueada_at;
  if (k && now >= T(k)) {
    out.push({ clave: `cromos:${k}`, t: T(k), tipo: 'mision', texto: 'desclasificó una misión secreta: «Los Cromos Perdidos»', extracto: 'Diez antiguos cromos mágicos han sido dispersados por Hogwarts.', destino: 'copa/cromos', para: todos });
  }
  // El misterio de las runas (Prueba I): cuando la Dirección la habilita. Los ensayos no avisan a nadie.
  const ru = d.runas?.habilitada_at;
  if (ru && now >= T(ru)) {
    out.push({ clave: `runas:${ru}`, t: T(ru), tipo: 'presencial', texto: 'desbloqueó una prueba presencial: «El misterio de las runas»', extracto: 'Reúnanse con su casa y esperen el pergamino.', destino: 'copa/runas', para: todos });
  }
  // Examen extraordinario de los TIMOS (Prueba II): igual, solo al habilitarlo.
  const ti = d.timos?.habilitada_at;
  if (ti && now >= T(ti)) {
    out.push({ clave: `timos:${ti}`, t: T(ti), tipo: 'presencial', texto: 'convocó al «Examen extraordinario de los TIMOS»', extracto: 'Entren a la sala de espera y avisen que están preparados.', destino: 'copa/timos', para: todos });
  }
  // Torneo de Quidditch (Prueba III): lo mismo.
  const qu = d.quidditch?.habilitada_at;
  if (qu && now >= T(qu)) {
    out.push({ clave: `quidditch:${qu}`, t: T(qu), tipo: 'presencial', texto: 'convocó al «Torneo de Quidditch»', extracto: 'Preparen sus escobas: hay Snitches doradas sueltas en el Claustro.', destino: 'copa/quidditch', para: todos });
  }
  // El Umbral de Hogwarts (actividad presencial del 25/12): cuando llega la hora y la Dirección lo habilita.
  const u = d.umbral;
  if (u && u.habilitada && now >= T(u.abre_at)) {
    out.push({ clave: `umbral:${u.abre_at}`, t: T(u.abre_at), tipo: 'presencial', texto: 'abrió El Umbral de Hogwarts', extracto: 'La ceremonia de entrada comenzó. Escaneá tu credencial en la puerta.', destino: 'umbral', para: todos });
  }
  return out;
}

/** Reparte los avisos del Ministerio que ya ocurrieron y todavía no se repartieron. */
export async function sincronizar(sb: SupabaseClient, now = Date.now(), forzar = false) {
  try {
    const { data: cfg, error } = await sb.from('notif_config').select('desde,sync_at').eq('id', 1).maybeSingle();
    if (error || !cfg) return 0;
    if (!forzar && cfg.sync_at && now - T(cfg.sync_at) < 30e3) return 0;
    await sb.from('notif_config').update({ sync_at: new Date(now).toISOString() }).eq('id', 1);
    let d: Datos_;
    try { d = await (forzar ? cargar(sb) : cargarVista(sb)); } catch { return 0; }   // la Copa todavía no está instalada
    const desde = T(cfg.desde);
    const ev = eventosSistema(d, now).filter(e => e.t >= desde && e.t <= now);
    if (!ev.length) return 0;
    const { data: ya } = await sb.from('notif_eventos').select('clave').in('clave', ev.map(e => e.clave));
    const hechos = new Set((ya || []).map(r => r.clave));
    const pend = ev.filter(e => !hechos.has(e.clave));
    if (!pend.length) return 0;
    // Solo reparte quien logra "reservar" el evento: dos llamadas al mismo tiempo no duplican nada.
    const { data: mios, error: e2 } = await sb.from('notif_eventos').upsert(pend.map(e => ({ clave: e.clave })), { onConflict: 'clave', ignoreDuplicates: true }).select('clave');
    if (e2) throw e2;
    const reservados = new Set((mios || []).map(r => r.clave));
    const filas: NotifIn[] = pend.filter(e => reservados.has(e.clave)).flatMap(e => e.para.map(p => ({
      para: p, de: null, tipo: e.tipo, clave: 'min:' + e.clave, texto: e.texto, extracto: e.extracto || null, destino: e.destino,
      created_at: new Date(e.t).toISOString(),
    })));
    return await notificar(sb, filas);
  } catch (e: any) {
    console.error('correspondencia sync', e?.message || e);
    return 0;
  }
}
