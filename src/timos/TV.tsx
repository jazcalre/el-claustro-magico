// /tv — pantalla de proyección del Examen de los TIMOS. Muestra un código; la Dirección la vincula desde su celular.
import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { sonido } from '../copa/Ceremonia';
import { Fotos, registrarPantalla, TimosError, useDespierta, useVivo, verPantalla, VistaP } from './api';
import { Centro, Escena, Lienzo, Medios } from './Escena';

// La misma pantalla proyecta el Torneo de Quidditch cuando la Dirección lo pide desde su panel.
const QuidditchTV = lazy(() => import('../quidditch/TV'));

const LLAVE = 'timos-pantalla';
const leer = () => { try { return localStorage.getItem(LLAVE) || undefined; } catch { return undefined; } };

export default function TimosTV() {
  const [id, setId] = useState<string>();
  const [err, setErr] = useState('');
  useEffect(() => {
    document.title = 'Examen de los TIMOS';
    let vivo = true, t = 0;
    const reg = async (viejo?: string) => {
      try {
        const u = new URL(location.href), r = await registrarPantalla({ id: viejo, k: u.searchParams.get('k') || undefined });
        if (!vivo) return;
        try { localStorage.setItem(LLAVE, r.id); } catch { /* sin almacenamiento: pide código en cada recarga */ }
        // La clave no queda a la vista en la barra de direcciones del proyector.
        if (u.searchParams.has('k')) { u.searchParams.delete('k'); history.replaceState(null, '', u.pathname + u.search); }
        setErr(''); setId(r.id);
      } catch (e: any) { if (vivo) { setErr(e.message); t = window.setTimeout(() => reg(viejo), 4000); } }
    };
    reg(leer());
    return () => { vivo = false; clearTimeout(t); };
  }, []);
  if (!id) return <Lienzo><Centro k="El Claustro Mágico"><h1>Examen de los TIMOS</h1><p>{err || 'Conectando…'}</p></Centro></Lienzo>;
  return <Conectada key={id} id={id} perdida={() => { try { localStorage.removeItem(LLAVE); } catch { /* nada */ } location.reload(); }} />;
}

function Conectada({ id, perdida }: { id: string; perdida: () => void }) {
  const [fotos, setFotos] = useState<Fotos>({});
  const [medios, setMedios] = useState<Medios>({});
  const [listo, setListo] = useState(false);
  const pre = useRef<string>(), clave = useRef(''), vence = useRef(0), guardadas = useRef<HTMLImageElement[]>([]);
  // Baja todo antes de empezar y conserva los mismos links: al mostrarse, cada imagen ya está en memoria.
  const precargar = (urls: string[]) => {
    const t = urls.length; let ok = 0; pre.current = `0/${t}`;
    guardadas.current = urls.map(u => { const i = new Image(); i.onload = () => { ok++; pre.current = `${ok}/${t}`; i.decode?.().catch(() => { }); }; i.src = u; return i; });
  };
  const { v, err } = useVivo<VistaP>(async () => {
    const pide = !!clave.current && Date.now() > vence.current;
    const r = await verPantalla(id, pre.current, pide);
    if (r.imagenes) { vence.current = Date.now() + 4 * 3600e3; setMedios(r.imagenes); setFotos(r.fotos || {}); precargar([...Object.values(r.imagenes), ...Object.values(r.fotos || {}).flatMap(f => [f.avatar, f.cromo]).filter((x): x is string => !!x)]); }
    // Una sala nueva, un cambio de participantes o el comienzo del examen renuevan las imágenes.
    const k = r.partida ? `${r.partida.id}:${r.partida.estado}:${r.partida.participantes.length}` : '';
    if (k && k !== clave.current) { clave.current = k; vence.current = 0; }
    return r;
  }, {
    cada: x => (!x?.vinculada ? 2500 : x.partida?.fase === 'pregunta' ? 1000 : 1500), avisos: ['estado', 'respuesta'],
    corte: x => { const q = x.partida?.pregunta; return q && !q.cerrada ? q.cierra + q.gracia : undefined; },
  });
  useDespierta(true);
  useEffect(() => { if (err?.code === 'pantalla_invalida') perdida(); }, [err]);
  const empezar = () => { sonido.unlock(); setListo(true); try { document.documentElement.requestFullscreen?.()?.catch?.(() => { }); } catch { /* sin pantalla completa */ } };
  let view: React.ReactNode;
  if (!v) view = <Lienzo><Centro k="El Claustro Mágico"><h1>Examen de los TIMOS</h1><p>{err instanceof TimosError ? err.message : 'Conectando…'}</p></Centro></Lienzo>;
  else if (!v.vinculada) view = <Lienzo><Centro k="Vincular esta pantalla"><h1 className="tt-codigo">{v.codigo}</h1><p>Escribí este código en el panel de la Dirección, pestaña «Examen de los TIMOS»</p></Centro></Lienzo>;
  else if (v.quidditch) view = <Suspense fallback={<Lienzo><Centro k="El Claustro Mágico"><h1>Torneo de Quidditch</h1></Centro></Lienzo>}><QuidditchTV pantalla={id} /></Suspense>;
  else if (!v.partida) view = <Lienzo><Centro k="El Torneo de las Cuatro Casas"><h1>Examen extraordinario de los TIMOS</h1><p>La sala se abrirá en unos instantes</p></Centro></Lienzo>;
  else view = <Escena p={v.partida} fotos={fotos} medios={medios} />;
  return <>{view}
    {!listo && <button className="tt-empezar" autoFocus onClick={empezar}>Activar sonido y pantalla completa</button>}
    {err?.code === 'conexion' && <span className="tt-off" title="Sin conexión" />}
  </>;
}
