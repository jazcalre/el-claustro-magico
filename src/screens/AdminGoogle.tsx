// Google Fotos: conexión, estado de la sincronización y archivos del álbum «El Claustro Mágico».
import React, { useEffect, useRef, useState } from 'react';
import { ArchivoGoogle, EstadoGoogle, GOOGLE_ERROR, googleCall } from '../remote';

const VUELTA: Record<string, { ok: boolean; t: string }> = {
  ok: { ok: true, t: 'Google Fotos conectado al álbum «El Claustro Mágico».' },
  cancelado: { ok: false, t: 'Se canceló la autorización en Google.' },
  vencido: { ok: false, t: 'La autorización tardó demasiado. Probá de nuevo.' },
  'sin-permiso': { ok: false, t: 'Google no entregó todos los permisos. Probá de nuevo y dejá marcadas todas las casillas.' },
  'otro-album': { ok: false, t: 'Esa cuenta de Google no tiene el álbum «El Claustro Mágico» que creó la app. No se cambió nada ni se creó otro álbum: volvé a conectar con la cuenta donde está.' },
  error: { ok: false, t: 'Algo falló al conectar con Google. Revisá las claves en Vercel y la dirección autorizada.' },
  'error-clave': { ok: false, t: 'Google rechazó las claves: revisá que GOOGLE_CLIENT_SECRET en Vercel sea el del mismo cliente que GOOGLE_CLIENT_ID (y hacé Redeploy).' },
  'error-api': { ok: false, t: 'Google no dejó usar el álbum: activá «Photos Library API» en Google Cloud (APIs y servicios → Biblioteca) y volvé a conectar.' },
  'error-google': { ok: false, t: 'Google Fotos respondió con un error. Esperá unos minutos y volvé a conectar.' },
  'error-config': { ok: false, t: 'Faltan claves en Vercel (Supabase o Google).' },
  'error-base': { ok: false, t: 'No se pudo guardar la conexión en Supabase. Puede faltar el permiso de la tabla google_conexion.' },
};
type E = ArchivoGoogle['estado'];
const ESTADO: Record<E, string> = { subida: 'En el álbum', pendiente: 'Pendiente', error: 'Con error', fuera: 'Fuera del álbum', reservada: 'Misión secreta, sin sumar', excluida: 'Excluida' };
const ORDEN: E[] = ['error', 'fuera', 'pendiente', 'reservada', 'subida', 'excluida'];
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const hora = (s: string) => new Date(s).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) + ' h';

export function AdminGoogle() {
  const [st, setSt] = useState<EstadoGoogle>();
  const [msg, setMsg] = useState<{ ok: boolean; t: string }>();
  const [busy, setBusy] = useState('');
  const [ver, setVer] = useState<E>();
  const [conf, setConf] = useState('');
  const vivo = useRef(true);
  const refresh = () => googleCall('estado').then(j => { if (vivo.current) setSt(j); }, (e: Error) => setMsg({ ok: false, t: e.message }));
  useEffect(() => {
    vivo.current = true; refresh();
    const m = /^#admin-google-(\w[\w-]*)/.exec(location.hash);
    if (m) {
      setMsg(VUELTA[m[1]] || VUELTA.error);
      try { history.replaceState(null, '', location.pathname + location.search + '#admin'); } catch { }
    }
    return () => { vivo.current = false; };
  }, []);

  const hacer = async (texto: string, f: () => Promise<{ ok: boolean; t: string } | void>) => {
    setBusy(texto); setMsg(undefined); setConf('');
    let r: { ok: boolean; t: string } | void;
    try { r = await f(); } catch (e: any) { r = { ok: false, t: e.message }; }
    await refresh(); setBusy(''); if (r) setMsg(r);
  };
  // Cada pedido trabaja unos segundos: se repite hasta que no quede nada, sin insistir si no avanza.
  const correr = async (reintentar = false) => {
    let subidas = 0, quietas = 0, r: any;
    for (let i = 0; vivo.current && quietas < 6; i++) {
      r = await googleCall('sincronizar', { reintentar: reintentar && i === 0 });
      if (!r.conectado) return { ok: false, t: 'Google Fotos no está conectado.' };
      subidas += r.subidas;
      if (r.error) return { ok: false, t: `${subidas ? `Se sumaron ${subidas}. ` : ''}${GOOGLE_ERROR[r.error] || GOOGLE_ERROR.google_error}` };
      if (!r.ocupado && !r.faltan) break;
      quietas = r.subidas ? 0 : quietas + 1;
      setBusy(r.ocupado ? 'Ya hay una sincronización en marcha, esperando…' : `Sincronizando… faltan ${r.faltan}`);
      refresh();
      if (r.ocupado) await new Promise(x => setTimeout(x, 4000));
    }
    if (r?.ocupado) return { ok: false, t: 'Hay otra sincronización en marcha. Volvé a mirar en un minuto.' };
    if (r?.fallas) return { ok: false, t: `${subidas ? `Se sumaron ${subidas}. ` : ''}Algunos archivos no entraron: están marcados abajo.` };
    return { ok: true, t: subidas ? `Listo: ${cuantos(subidas, 'archivo nuevo', 'archivos nuevos')} en el álbum.` : 'El álbum ya estaba al día.' };
  };
  const sincronizar = (reintentar = false) => hacer('Sincronizando…', () => correr(reintentar));

  if (!st) return <section className="a-list"><div className="a-card"><h2>Google Fotos</h2>{msg ? <p className="error left" role="alert">{msg.t}</p> : <p className="info">Consultando…</p>}</div></section>;
  const n = Object.fromEntries(ORDEN.map(e => [e, st.archivos.filter(a => a.estado === e).length])) as Record<E, number>;
  const lista = ver ? st.archivos.filter(a => a.estado === ver) : [];
  const conectar = () => hacer('Abriendo Google…', async () => { location.href = (await googleCall('url')).url; });
  return (
    <section className="a-list">
      <div className="a-card">
        <h2>Sincronizar con Google Fotos</h2>
        {msg && <p className={msg.ok ? 'ok-msg' : 'error left'} role="status">{msg.t}</p>}
        {!st.configurado ? <p>Falta configurar Google en Vercel (<code>GOOGLE_CLIENT_ID</code> y <code>GOOGLE_CLIENT_SECRET</code>). En Google Cloud, la dirección autorizada tiene que ser exactamente: <code className="a-link">{st.redirect}</code></p>
          : !st.conectado ? <>
            <p>Conectá tu cuenta para que las fotos y los videos del Diario y de las misiones se sumen solos al álbum <strong>{st.album}</strong>. La app solo puede ver y ordenar lo que ella misma subió, no el resto de tus fotos.</p>
            <p className="proto-note">Dirección autorizada para Google Cloud: <code className="a-link">{st.redirect}</code></p>
            <button className="abtn primary" disabled={!!busy} onClick={conectar}>Conectar Google Fotos</button>
          </> : <>
            {st.falta_sql && <p className="error left" role="alert">Falta correr el SQL 16 (16-google-fotos.sql) en Supabase. Hasta entonces las fotos nuevas se publican en la web, pero no pasan al álbum.</p>}
            {st.problema && <p className="error left" role="alert">{GOOGLE_ERROR[st.problema] || GOOGLE_ERROR.google_error}</p>}
            <p>Las fotos y los videos del Diario y de las misiones se suman solos al álbum <strong>{st.album}</strong>. Las entregas entran cuando abre su votación.</p>
            <div className="a-stats g-stats">{ORDEN.filter(e => n[e] || e === 'subida' || e === 'pendiente').map(e => (
              <button key={e} type="button" className={ver === e ? 'on' : ''} aria-pressed={ver === e} onClick={() => setVer(ver === e ? undefined : e)}><b>{n[e]}</b><span>{ESTADO[e]}</span></button>))}</div>
            {st.enEspera > 0 && <p className="a-hint">{cuantos(st.enEspera, 'archivo espera', 'archivos esperan')} a que abra la votación de su misión.</p>}
            <p role="status" className="a-hint">{busy || (st.sincronizadoEn ? `Última sincronización: ${hora(st.sincronizadoEn)}.` : 'Todavía no se sincronizó desde este panel.')}</p>
            <div className="a-btns">
              <button className="abtn primary" disabled={!!busy || st.falta_sql} onClick={() => sincronizar()}>Sincronizar ahora</button>
              {n.error > 0 && <button className="abtn" disabled={!!busy} onClick={() => sincronizar(true)}>Reintentar los que fallaron ({n.error})</button>}
              {n.fuera > 0 && <button className="abtn" disabled={!!busy} onClick={() => hacer('Volviendo a sumar…', async () => { const r = await googleCall('reponer'); return { ok: true, t: `Se volvieron a sumar ${r.repuestas}.` }; })}>Volver a sumar los que faltan ({n.fuera})</button>}
            </div>
            {n.reservada > 0 && (conf === 'secretas' ? <div className="a-confirm"><span>Se van a ver en el álbum y en «Recuerdos del Claustro». ¿Sumarlas?</span>
              <button className="abtn small primary" onClick={() => hacer('Sumando…', async () => { await googleCall('secretas'); return correr(); })}>Sí, sumarlas</button>
              <button className="abtn small" onClick={() => setConf('')}>No</button></div>
              : <p className="a-hint">Hay {cuantos(n.reservada, 'archivo', 'archivos')} de misiones secretas sin sumar, porque solo los conocen su autor y vos. <button className="abtn small" disabled={!!busy} onClick={() => setConf('secretas')}>Sumar las misiones secretas</button></p>)}
          </>}
      </div>

      {ver && <div className="a-card">
        <h3>{ESTADO[ver]} ({lista.length})</h3>
        {ver === 'fuera' && <p className="a-hint">Se subieron, pero ya no están en el álbum: alguien las sacó en Google Fotos o quedaron en otro álbum. No se proyectan en «Recuerdos».</p>}
        {!lista.length && <p className="info">No hay archivos en este estado.</p>}
        <ul className="g-lista">{lista.map(a => (
          <li key={a.id}>
            {a.src ? a.tipo === 'video' ? <video src={a.src + '#t=0.1'} preload="metadata" muted playsInline /> : <img src={a.src} alt="" loading="lazy" /> : <span className="g-nada" aria-hidden="true" />}
            <div className="grow"><span>{a.titulo}</span>
              <small>{a.tipo === 'video' ? 'Video' : 'Foto'} · {hora(new Date(a.t).toISOString())}{a.original ? ' · Archivo original' : ''}</small>
              {a.error && <small className="g-error">{GOOGLE_ERROR[a.error] || GOOGLE_ERROR.google_error}</small>}</div>
            {a.estado === 'excluida' || a.estado === 'reservada' ? <button className="abtn small" disabled={!!busy} onClick={() => hacer('Sumando…', async () => { await googleCall('incluir', { id: a.id }); return correr(); })}>Sumar</button>
              : <button className="abtn small" disabled={!!busy} onClick={() => hacer('Excluyendo…', async () => { await googleCall('excluir', { id: a.id }); return { ok: true, t: 'Excluida del álbum y de «Recuerdos». Su publicación sigue igual.' }; })}>Excluir</button>}
          </li>))}</ul>
      </div>}

      {st.conectado && <div className="a-card">
        <h3>Conexión</h3>
        {st.lee ? <p className="a-hint">La app compara con el álbum real{st.revisadoEn ? ` (última lectura: ${hora(st.revisadoEn)})` : ''}. Google solo le muestra lo que ella subió: las fotos que agregues a mano en Google Fotos no aparecen en «Recuerdos».</p>
          : <p className="a-hint">Opcional: esta conexión es anterior al permiso de lectura. Si volvés a conectar, la app también detecta las fotos que saques a mano del álbum. Se usa el mismo álbum, no se crea otro.</p>}
        <div className="a-btns">
          <button className="abtn" disabled={!!busy} onClick={conectar}>Volver a conectar</button>
          {conf === 'desconectar' ? <><button className="abtn danger" onClick={() => hacer('Desconectando…', async () => { await googleCall('desconectar'); return { ok: true, t: 'Google Fotos desconectado. El álbum y sus fotos siguen en tu cuenta.' }; })}>Sí, desconectar</button><button className="abtn" onClick={() => setConf('')}>No</button></>
            : <button className="abtn danger" disabled={!!busy} onClick={() => setConf('desconectar')}>Desconectar</button>}
        </div>
      </div>}
    </section>
  );
}
