// Ceremonia del 25/12: estado compartido entre el proyector (/gran-comedor) y el control de la Dirección.
//
//  GET ?k=<clave del proyector>  → escena activa y hora del servidor. Los puntajes solo viajan cuando la escena
//                                  es la revelación o la proclamación (nunca antes).
//  GET (sesión de la Dirección)  → lo mismo, más el estado de conexión del proyector y de las pruebas.
//  ?timos=1                      → Examen de los TIMOS (api/_timos.ts): comparte esta función porque Vercel Hobby admite 12.
//  POST (solo Dirección)         → { accion: 'escena', escena, cuenta_seg? } | { accion: 'sonido', sonido }
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import { cargar, campeon, movimientos, totales } from './_copa.js';
import { handleTimos } from './_timos.js';

const ESCENAS = ['bienvenida', 'custodia', 'cuenta', 'revelacion', 'campeon'];
const REVELAN = ['cuenta', 'revelacion', 'campeon'];

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}) {
  const who = await whoIs(sb, headers);
  const now = Date.now();
  const d = await cargar(sb);
  const proyector = !!query.k && String(query.k) === d.cfg.proyector_clave;
  if (!who.admin && !proyector) return { status: 403, json: { error: 'sin_permiso' } };

  if (method === 'GET') {
    if (proyector) {
      const visto = d.cfg.proyector_visto_at ? Date.parse(d.cfg.proyector_visto_at) : 0;
      if (now - visto > 4000) await sb.from('copa_config').update({ proyector_visto_at: new Date(now).toISOString() }).eq('id', 1);
    }
    const ini = Date.parse(d.cfg.escena_at);
    let escena = d.cfg.escena;
    let revelaDesde: number | null = null;
    if (escena === 'cuenta' && now >= ini + d.cfg.cuenta_seg * 1000) { escena = 'revelacion'; revelaDesde = ini + d.cfg.cuenta_seg * 1000; }
    else if (escena === 'revelacion') revelaDesde = ini;
    const muestra = escena === 'revelacion' || escena === 'campeon';
    const tot = muestra || who.admin ? totales(movimientos(d, now)) : null;
    const camp = escena === 'campeon' || who.admin ? (d.cfg.resultado?.campeon || campeon(d, tot!.casas)) : null;
    const listas = d.presenciales.filter(p => p.finalizada).length;
    return {
      status: 200, json: {
        server_now: now, escena, escena_at: ini, cuenta_seg: d.cfg.cuenta_seg, fin_cuenta: d.cfg.escena === 'cuenta' ? ini + d.cfg.cuenta_seg * 1000 : null,
        revela_desde: revelaDesde, sonido: d.cfg.sonido,
        casas: muestra || who.admin ? tot!.casas : null,
        campeon: escena === 'campeon' || who.admin ? { ...camp, nombres: camp.profes.map((id: string) => d.profs.find(p => p.id === id)?.name).filter(Boolean) } : null,
        ...(who.admin ? {
          proyector_visto_at: d.cfg.proyector_visto_at, clave: d.cfg.proyector_clave, proclamado_at: d.cfg.proclamado_at,
          pruebas: { listas, total: d.presenciales.length },
        } : {}),
      },
    };
  }

  if (method !== 'POST' || !who.admin) return { status: 403, json: { error: 'sin_permiso' } };
  const accion = String(body?.accion || '');
  if (accion === 'sonido') {
    const { error } = await sb.from('copa_config').update({ sonido: !!body.sonido }).eq('id', 1);
    if (error) throw error;
    return { status: 200, json: { ok: true } };
  }
  if (accion === 'escena') {
    const escena = String(body.escena || '');
    if (!ESCENAS.includes(escena)) return { status: 400, json: { error: 'escena_invalida' } };
    if (REVELAN.includes(escena) && d.presenciales.some(p => !p.finalizada)) return { status: 400, json: { error: 'pruebas_sin_finalizar' } };
    const row: Record<string, any> = { escena, escena_at: new Date(now).toISOString(), updated_at: new Date(now).toISOString() };
    if (escena === 'cuenta') { const s = Number(body.cuenta_seg); row.cuenta_seg = [5, 10, 30].includes(s) ? s : d.cfg.cuenta_seg; }
    if (escena === 'campeon') {
      // Proclamación oficial: se guarda el resultado de la temporada y se libera en los celulares.
      const tot = totales(movimientos(d, now));
      row.resultado = { casas: tot.casas, campeon: campeon(d, tot.casas), porTipo: tot.porTipo, fecha: new Date(now).toISOString() };
      if (!d.cfg.proclamado_at) row.proclamado_at = new Date(now).toISOString();
    }
    const { error } = await sb.from('copa_config').update(row).eq('id', 1);
    if (error) throw error;
    await sb.from('copa_log').insert({ accion: 'ceremonia', detalle: { escena, cuenta_seg: row.cuenta_seg } });
    return { status: 200, json: { ok: true } };
  }
  return { status: 400, json: { error: 'accion' } };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const timos = !!req.query?.timos;
  try {
    const out = await (timos ? handleTimos : handle)(makeClient(), req.method, req.headers || {}, parseBody(req), req.query || {});
    res.status(out.status).json(out.json);
  } catch (e: any) {
    console.error(timos ? 'timos' : 'ceremonia', e?.message || e);
    res.status(500).json({ error: errorCode(e) });
  }
}
