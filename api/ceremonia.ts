// Ceremonia del 25/12: estado compartido entre el proyector (/gran-comedor) y el control de la Dirección. Lógica en api/_ceremonia.ts.
//
//  GET ?k=<clave del proyector>  → escena activa y hora del servidor. Los puntajes y los ganadores solo viajan cuando
//                                  la Dirección ya los reveló (nunca antes).
//  GET (sesión de la Dirección)  → lo mismo; con ?completo=1, además distinciones, pruebas y próximos ganadores.
//  GET &recursos=1               → fotografías del álbum de Google Fotos y cromos, para precargar.
//  &modo=ensayo                  → ensayo: otra clave, otro estado y resultados ficticios. Nunca lee ni escribe la ceremonia oficial.
//  ?timos=1                      → Examen de los TIMOS (api/_timos.ts): comparte esta función porque Vercel Hobby admite 12.
//  POST (solo Dirección)         → { accion: 'escena' | 'sonido' | 'recuerdos' | 'distincion' | 'distinciones_guardar' | 'ensayo', version?, … }
import type { SupabaseClient } from '@supabase/supabase-js';
import { errorCode, makeClient, parseBody, whoIs } from './_lib.js';
import { campeon, cargar, cargarVista, Cfg, movimientos, ProfRow, totales } from './_copa.js';
import { sincronizar, sincronizarLuego, sinTabla } from './_album.js';
import { handleTimos } from './_timos.js';
import {
  avisar, casasEnsayo, cromos, definiciones, enCartel, Escena, ESCENAS, Estado, galeria, guardarEstado, leerEstado, leerResultados, limpiarDefs, Lista,
  listaEnsayo, listaOficial, Modo, moverRecuerdos, nuevaSemilla, RESERVADAS,
} from './_ceremonia.js';

const bad = (error: string, status = 400) => ({ status, json: { error } });

export async function handle(sb: SupabaseClient, method: string, headers: Record<string, any>, body: any, query: Record<string, any> = {}) {
  const now = Date.now(), at = new Date(now).toISOString();
  const modo: Modo = (method === 'GET' ? query.modo : body?.modo) === 'ensayo' ? 'ensayo' : 'oficial', ensayo = modo === 'ensayo';
  const { data: cfg0, error: e0 } = await sb.from('copa_config').select('*').eq('id', 1).maybeSingle();
  if (e0) throw e0;
  if (!cfg0) throw new Error('copa_sin_configurar');
  const cfg = cfg0 as Cfg;
  const e = await leerEstado(sb, modo, cfg);
  const proyector = method === 'GET' && !!query.k && String(query.k) === (ensayo ? e?.clave : cfg.proyector_clave);
  const admin = !!(await (proyector && !headers.authorization ? null : whoIs(sb, headers)))?.admin;
  if (!admin && !proyector) return bad('sin_permiso', 403);
  if (!e) return bad('falta_sql_15');

  const profesores = async () => { const r = await sb.from('profesores').select('id,name,label,house,honorario,status,slot').order('slot'); if (r.error) throw r.error; return (r.data || []) as ProfRow[]; };
  const oficial = async () => (ensayo ? await leerEstado(sb, 'oficial', cfg) : e)!;
  const lista = async (): Promise<Lista[]> => {
    if (ensayo) return listaEnsayo(e, await oficial(), await profesores());
    const [d, r] = await Promise.all([cargar(sb), leerResultados(sb)]);
    return listaOficial(e, d, r, now);
  };

  if (method === 'GET') {
    if (query.recursos) {
      const [g, c] = await Promise.all([galeria(sb), cromos(sb)]);
      if (!ensayo) sincronizarLuego(sb);   // con la proyección abierta, lo que haya quedado pendiente entra solo al álbum
      return { status: 200, json: { server_now: now, fotos: g.fotos, cromos: c, ...(admin ? { fuente: g.fuente, pendientes: g.pendientes } : {}) } };
    }
    if (proyector) {
      const pre = /^\d{1,2}\/\d{1,2}$/.test(String(query.pre || '')) ? String(query.pre) : null;
      if (now - (e.visto_at ? Date.parse(e.visto_at) : 0) > 4000 || (pre && pre !== e.precarga)) {
        if (e.sinTabla) await sb.from('copa_config').update({ proyector_visto_at: at }).eq('id', 1);
        else await sb.from('ceremonia_estado').update({ visto_at: at, ...(pre ? { precarga: pre } : {}) }).eq('modo', modo);
      }
    }
    const ini = Date.parse(e.escena_at);
    let escena: Escena = e.escena;
    let revelaDesde: number | null = null;
    if (escena === 'cuenta' && now >= ini + e.cuenta_seg * 1000) { escena = 'revelacion'; revelaDesde = ini + e.cuenta_seg * 1000; }
    else if (escena === 'revelacion') revelaDesde = ini;
    const muestra = escena === 'revelacion' || escena === 'campeon';
    const completo = admin && !!query.completo;
    // Los totales se calculan solo cuando hacen falta: durante la cena, el proyector consulta sin tocar los puntos.
    let casas: any = null, camp: any = null, extra: any = {};
    if (ensayo) {
      if (muestra) { const ps = await profesores(), x = casasEnsayo(e, ps); casas = x.casas; if (escena === 'campeon') camp = { ...x.campeon, nombres: x.campeon.profes.map(id => ps.find(p => p.id === id)!.name) }; }
      if (completo) extra = { distinciones: await lista(), pruebas: { listas: 3, total: 3 } };
    } else if (muestra || completo) {
      const [d, r] = await Promise.all([admin ? cargar(sb) : cargarVista(sb), completo ? leerResultados(sb) : null]);
      if (muestra) casas = totales(movimientos(d, now)).casas;
      if (escena === 'campeon') { const x = cfg.resultado?.campeon || campeon(d, casas); camp = { ...x, nombres: x.profes.map((id: string) => d.profs.find(p => p.id === id)?.name).filter(Boolean) }; }
      if (completo) extra = {
        distinciones: listaOficial(e, d, r!, now), definiciones: definiciones(e), pruebas: { listas: d.presenciales.filter(p => p.finalizada).length, total: d.presenciales.length },
        profes: d.profs.filter(p => !p.honorario && p.house).map(p => ({ id: p.id, nombre: p.name })),
      };
    }
    let dist: any = null;
    if (escena === 'distinciones' && e.distincion) {
      const def = definiciones(await oficial()).find(x => x.id === e.distincion);
      if (def) dist = { id: def.id, titulo: def.titulo, descripcion: def.descripcion, pulso: e.pulso, revelada: e.reveladas[def.id] || null };
    }
    return {
      status: 200, json: {
        server_now: now, modo, ensayo, activo: e.activo, escena, escena_at: ini, cuenta_seg: e.cuenta_seg, fin_cuenta: e.escena === 'cuenta' ? ini + e.cuenta_seg * 1000 : null,
        revela_desde: revelaDesde, sonido: e.sonido, casas, campeon: camp, dist, recuerdos: e.recuerdos, galeria_at: e.galeria_at,
        ...(admin ? {
          version: e.version, proyector_visto_at: e.visto_at, precarga: e.precarga, clave: ensayo ? e.clave : cfg.proyector_clave, proclamado_at: ensayo ? null : cfg.proclamado_at,
          distincion: e.distincion, reveladas: Object.keys(e.reveladas), omitidas: e.omitidas, falta_sql: !!e.sinTabla, ...extra,
        } : {}),
      },
    };
  }

  if (method !== 'POST' || !admin) return bad('sin_permiso', 403);
  const accion = String(body?.accion || '');
  if (body.version !== undefined && Number(body.version) !== e.version) return bad('desactualizado', 409);
  if (e.sinTabla && !['escena', 'sonido'].includes(accion)) return bad('falta_sql_15');
  const fin = async (row: Partial<Estado>) => { if (!(await guardarEstado(sb, e, row))) return bad('desactualizado', 409); await avisar(sb); return { status: 200, json: { ok: true } }; };
  const faltan = async () => !ensayo && (await cargar(sb)).presenciales.some(p => !p.finalizada);

  if (accion === 'sonido') return fin({ sonido: !!body.sonido });

  if (accion === 'escena') {
    const escena = String(body.escena || '') as Escena;
    if (!ESCENAS.includes(escena)) return bad('escena_invalida');
    if (e.sinTabla && (escena === 'recuerdos' || escena === 'distinciones')) return bad('falta_sql_15');
    if (RESERVADAS.includes(escena) && await faltan()) return bad('pruebas_sin_finalizar');
    const row: Partial<Estado> = { escena, escena_at: at, ...(e.sinTabla ? {} : { activo: true }) };
    if (escena === 'recuerdos' && !e.recuerdos.pausada && !e.recuerdos.desde) row.recuerdos = { ...e.recuerdos, desde: now };
    if (escena === 'distinciones') {
      const l = enCartel(await lista(), e.omitidas);
      if (!l.length) return bad('sin_distinciones');
      if (!l.some(x => x.id === e.distincion)) row.distincion = l[0].id;
    }
    if (escena === 'cuenta') { const s = Number(body.cuenta_seg); row.cuenta_seg = [5, 10, 30].includes(s) ? s : e.cuenta_seg; }
    if (escena === 'campeon' && !ensayo) {
      // Proclamación oficial: se guarda el resultado de la temporada y se libera en los celulares.
      const d = await cargar(sb), tot = totales(movimientos(d, now));
      const r = await fin(row);
      if (r.status !== 200) return r;
      const { error } = await sb.from('copa_config').update({
        resultado: { casas: tot.casas, campeon: campeon(d, tot.casas), porTipo: tot.porTipo, fecha: at }, updated_at: at, ...(cfg.proclamado_at ? {} : { proclamado_at: at }),
      }).eq('id', 1);
      if (error) throw error;
      await sb.from('copa_log').insert({ accion: 'ceremonia', detalle: { escena } });
      return r;
    }
    const r = await fin(row);
    if (r.status === 200 && !ensayo) await sb.from('copa_log').insert({ accion: 'ceremonia', detalle: { escena, cuenta_seg: row.cuenta_seg } });
    return r;
  }

  if (accion === 'recuerdos') {
    if (body.orden === 'actualizar') {
      if (!ensayo) try { await sincronizar(sb, { ms: 8_000, revisar: true }); } catch (x: any) { if (!sinTabla(x)) console.error('google', x?.message || x); }
      return fin({ galeria_at: at });
    }
    const recuerdos = moverRecuerdos(e.recuerdos, String(body.orden || ''), now, Number(body.seg));
    return recuerdos ? fin({ recuerdos }) : bad('duracion_invalida');
  }

  if (accion === 'distincion') {
    if (await faltan()) return bad('pruebas_sin_finalizar');
    const orden = String(body.orden || ''), l = await lista();
    const escena = { escena: 'distinciones' as const, escena_at: at, activo: true };
    if (orden === 'presentar') {
      // Presentar siempre empieza con el nombre oculto (y recupera una omitida).
      const omitidas = body.id ? e.omitidas.filter(x => x !== body.id) : e.omitidas, cartel = enCartel(l, omitidas);
      const x = body.id ? cartel.find(y => y.id === body.id) : cartel.find(y => y.id === e.distincion) || cartel[0];
      if (!x) return bad('sin_distinciones');
      const { [x.id]: _, ...reveladas } = e.reveladas;
      return fin({ ...escena, distincion: x.id, reveladas, omitidas, pulso: e.pulso + 1 });
    }
    const cartel = enCartel(l, e.omitidas), i = cartel.findIndex(x => x.id === e.distincion);
    if (i < 0) return bad('sin_distinciones');
    if (orden === 'revelar') return e.escena === 'distinciones' ? fin({ reveladas: { ...e.reveladas, [cartel[i].id]: { ganadores: cartel[i].ganadores, dato: cartel[i].dato } }, pulso: e.pulso + 1 }) : bad('sin_presentar');
    if (orden === 'repetir') return fin({ ...escena, pulso: e.pulso + 1 });
    if (orden === 'siguiente' || orden === 'anterior') { const x = cartel[i + (orden === 'siguiente' ? 1 : -1)]; return x ? fin({ ...escena, distincion: x.id, pulso: e.pulso + 1 }) : bad('sin_mas'); }
    if (orden === 'omitir') {
      const x = cartel[i + 1], omitidas = [...e.omitidas, cartel[i].id];
      // Al omitir la última, la pantalla vuelve a los relojes: la cuenta regresiva nunca empieza sola.
      return x ? fin({ ...escena, omitidas, distincion: x.id, pulso: e.pulso + 1 }) : fin({ omitidas, distincion: cartel[i - 1]?.id || null, escena: 'custodia', escena_at: at });
    }
    return bad('accion');
  }

  if (accion === 'distinciones_guardar') {
    if (ensayo) return bad('accion');
    const l = limpiarDefs(body.lista, (await profesores()).filter(p => !p.honorario && p.house).map(p => p.id));
    return l ? fin({ distinciones: l }) : bad('datos_invalidos');
  }

  if (accion === 'ensayo') {
    if (!ensayo) return bad('accion');
    if (body.orden === 'finalizar') return fin({ activo: false, escena: 'bienvenida', escena_at: at });
    if (body.orden !== 'iniciar' && body.orden !== 'reiniciar') return bad('accion');
    return fin({ activo: true, escena: 'bienvenida', escena_at: at, distincion: null, reveladas: {}, omitidas: [], pulso: 0, semilla: nuevaSemilla(), recuerdos: { seg: e.recuerdos.seg, base: 0, desde: null, pausada: false } });
  }
  return bad('accion');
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
