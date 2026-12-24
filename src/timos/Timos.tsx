// Examen extraordinario de los TIMOS: lo que ven los profesores en su celular.
import React, { useEffect, useRef, useState } from 'react';
import { MinistrySeal } from '../copa/art';
import { ahora, Calificacion, Fotos, jugar, LETRAS, miles, PartidaJ, segundos, TimosError, useAhora, useDespierta, useVivo, verJugador, VistaJ } from './api';
import { Retrato } from './Retrato';
import './timos.css';

const ROMANO = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const viva = (p?: PartidaJ | null) => !!p && p.estado !== 'finalizada';

function useExamen(code?: string, como?: string) {
  const [fotos, setFotos] = useState<Fotos>({});
  const visto = useRef(''), vence = useRef(0);
  const x = useVivo<VistaJ>(async () => {
    const conFotos = !!visto.current && Date.now() > vence.current;
    const r = await verJugador(code, como, conFotos);
    if (r.fotos) { setFotos(r.fotos); vence.current = Date.now() + 4 * 3600e3; }
    const k = r.partida ? r.partida.id + r.partida.estado : '';
    if (k && k !== visto.current) { visto.current = k; vence.current = 0; }
    return r;
  }, {
    cada: v => (!v?.visible ? 12000 : !viva(v.partida) ? 15000 : v.partida!.fase === 'sala' ? 3000 : 1500),
    corte: v => { const q = v.partida?.pregunta; return q && !q.cerrada ? q.cierra + q.gracia : undefined; }, clave: `${code}|${como}`,
  });
  return { ...x, fotos };
}

function Cabeza({ p }: { p: PartidaJ | null }) {
  return <>{p?.ensayo && <p className="ti-ensayo"><b>Ensayo.</b> No suma puntos ni cuenta para el examen oficial.</p>}</>;
}

export function TimosPantalla({ v, fotos, err, code, como, poner, refrescar, onClose }: {
  v: VistaJ; fotos: Fotos; err?: TimosError; code?: string; como?: string; poner: (v: VistaJ) => void; refrescar: () => void; onClose?: () => void;
}) {
  const p = v.partida;
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o; }; }, []);
  useDespierta(viva(p));
  const chico = p?.fase === 'pregunta';
  return (
    <div className="ti-pag" role="dialog" aria-modal="true" aria-labelledby="ti-t">
      <div className="ti-in">
        {onClose && <button className="link back" onClick={onClose}>Volver al Claustro</button>}
        <Cabeza p={p} />
        {err?.code === 'conexion' && <p className="ti-red" role="status">Sin conexión. Reintentando…</p>}
        {chico ? <h1 id="ti-t" className="sr-only">Examen extraordinario de los TIMOS</h1> : (
          <header className="mi-head"><MinistrySeal size={58} /><p className="mi-dep">El Torneo de las Cuatro Casas</p><h1 id="ti-t">Examen extraordinario de los TIMOS</h1></header>
        )}
        {!p ? <Caja><p>La Dirección todavía no abrió el examen.</p></Caja>
          : !p.participo ? <Caja><h2>Acompañás el examen</h2><p>{p.estado === 'sala' ? 'No estás en la lista de participantes. Si es un error, avisale a la Dirección antes de empezar.' : 'No estás en la lista de participantes. Seguilo en la pantalla del salón.'}</p></Caja>
            : p.fase === 'sala' ? <Sala p={p} fotos={fotos} listo={async valor => { try { poner(await jugar(code, como, { accion: 'listo', partida: p.id, valor })); } catch { refrescar(); } }} />
              : p.fase === 'portada' ? <Caja key={'m' + p.indice}><p className="mi-dep">Materia {ROMANO[p.materia!.num - 1]} de {ROMANO[p.materia!.de - 1]}</p><h2>{p.materia!.nombre}</h2><p>{p.materia!.sub}</p><p className="ti-espera"><Varita /> Preparen sus varitas</p></Caja>
                : p.fase === 'pregunta' ? <Pregunta key={p.id + p.indice} p={p} code={code} como={como} poner={poner} refrescar={refrescar} />
                  : p.calificacion ? <Boletin c={p.calificacion} />
                    : <Caja key="fin"><h2>El examen ha concluido</h2><p>El Tribunal está calificando. Miren la pantalla del salón: tu calificación aparecerá acá al terminar la ceremonia.</p><p className="ti-espera"><Varita /></p></Caja>}
      </div>
    </div>
  );
}
const Caja = ({ children }: { children: React.ReactNode }) => <div className="ti-caja" role="status">{children}</div>;
const Varita = () => <span className="ti-varita" aria-hidden="true"><i /><i /><i /></span>;

function Sala({ p, fotos, listo }: { p: PartidaJ; fotos: Fotos; listo: (v: boolean) => Promise<void> }) {
  const yo = p.sala!.find(j => j.id === p.yo!.id);
  const [busy, setBusy] = useState(false);
  return <>
    <Caja>
      <p>Es un examen individual contra reloj. Cada pregunta admite una sola respuesta y, entre las correctas, las más rápidas suman más.</p>
    </Caja>
    <button className={'btn wide ' + (yo?.listo ? 'ghost' : 'cta-gold')} disabled={busy} onClick={async () => { setBusy(true); await listo(!yo?.listo); setBusy(false); }}>{yo?.listo ? '✓ Estás preparado' : 'Estoy preparado'}</button>
    <p className="info">Empieza cuando la Dirección dé la señal. Dejá esta pantalla abierta.</p>
    <ul className="ti-sala">{p.sala!.map(j => (
      <li key={j.id} className={j.listo && j.conectado ? 'listo' : j.conectado ? 'con' : ''}><Retrato j={j} foto={fotos[j.id]} /><b>{j.nombre}</b><small>{!j.conectado ? 'Por llegar' : j.listo ? 'Preparado' : 'Conectado'}</small></li>
    ))}</ul>
  </>;
}

function Pregunta({ p, code, como, poner, refrescar }: { p: PartidaJ; code?: string; como?: string; poner: (v: VistaJ) => void; refrescar: () => void }) {
  const q = p.pregunta!;
  const now = useAhora();
  const [toque, setToque] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const antes = now < q.abre, agotado = now >= q.cierra, dur = q.cierra - q.abre;
  const mia = q.mia ?? toque;
  const resta = Math.max(0, Math.min(dur, q.cierra - now));
  // El toque queda marcado al instante. Si la red falla se reintenta: el servidor acepta una sola respuesta, la primera.
  const responder = async (o: number) => {
    if (mia !== null || q.cerrada || agotado || antes) return;
    setToque(o); setMsg('');
    for (let i = 0; ; i++) {
      try { poner(await jugar(code, como, { accion: 'responder', partida: p.id, indice: p.indice, opcion: o })); return; }
      catch (e: any) {
        if (e.code === 'conexion' && ahora() < q.cierra + 400) { setMsg('Sin señal: enviando de nuevo…'); await new Promise(r => setTimeout(r, 350)); continue; }
        if (e.code === 'sin_empezar' && i < 5) { await new Promise(r => setTimeout(r, 250)); continue; }
        setToque(null); setMsg(e.code === 'conexion' ? 'Tu respuesta no llegó a tiempo.' : e.message); refrescar(); return;
      }
    }
  };
  if (antes) {
    return <Caja><p className="mi-dep">{q.desempate ? 'Desempate' : q.materia.nombre}</p><h2>{q.desempate ? 'Pregunta de desempate' : <>Pregunta <span className="tt-num">{q.n}</span></>}</h2><p className="ti-tres" key={Math.ceil((q.abre - now) / 1000)}>{Math.min(3, Math.ceil((q.abre - now) / 1000))}</p></Caja>;
  }
  return (
    <div className="ti-preg">
      <div className="ti-top">
        <div><p className="mi-dep">{q.materia.nombre}</p><b>{q.desempate ? 'Desempate' : `Pregunta ${q.n} de ${q.total}`}</b></div>
        {!q.cerrada && <span className={'ti-seg' + (resta <= 5000 ? ' ultimo' : '')} role="timer" aria-label={`Quedan ${Math.ceil(resta / 1000)} segundos`}>{Math.ceil(resta / 1000)}</span>}
      </div>
      {!q.cerrada && <div className="ti-barra" aria-hidden="true"><i style={{ transform: `scaleX(${resta / dur})` }} /></div>}
      <p className="ti-enun">{q.enunciado}{q.imagen && <small>Mirá la imagen en la pantalla del salón.</small>}</p>
      <div className="ti-ops">{q.opciones.map((t, i) => {
        const c = q.cerrada ? (i === q.correcta ? ' bien' : i === mia ? ' mal' : ' no') : mia === null ? '' : i === mia ? ' mia' : ' no';
        return <button key={i} className={'ti-op' + c} disabled={!q.juego || mia !== null || q.cerrada || agotado} aria-pressed={i === mia} onClick={() => responder(i)}><b>{LETRAS[i]}</b><span>{t}</span>{q.cerrada && i === q.correcta && <em aria-label="Respuesta correcta">✓</em>}{q.cerrada && i === mia && i !== q.correcta && <em aria-label="Tu respuesta">✕</em>}</button>;
      })}</div>
      <div className="ti-pie" role="status">
        {msg && q.mia === null ? <p>{msg}</p>
          : !q.juego ? <p>Este desempate lo definen otros profesores. Miralo en la pantalla.</p>
            : q.cerrada ? <><h2 className={q.acerto ? 'si' : 'no'}>{q.acerto ? '¡Respuesta correcta!' : mia === null ? 'Sin respuesta' : 'Respuesta incorrecta'}</h2><p>Esperá la siguiente pregunta.</p></>
              : q.mia !== null ? <><Varita /><p>Respuesta registrada. Esperando a los demás profesores.</p></>
                : toque !== null ? <p>Enviando tu respuesta…</p>
                  : agotado ? <p>Se agotó el tiempo.</p> : <p>Una vez que elijas, no se puede cambiar.</p>}
      </div>
    </div>
  );
}

function Boletin({ c }: { c: Calificacion }) {
  return <div className="ti-bol">
    <Caja><p className="mi-dep">Tu calificación</p><h2 className="ti-nota">{c.nota}</h2><p><b>{c.aciertos}</b> de {c.total} aciertos · <b>{miles(c.puntos)}</b> puntos de examen</p></Caja>
    {c.titulos.length > 0 && <Caja><p className="mi-dep">Tus reconocimientos</p>{c.titulos.map(t => <p key={t} className="ti-tit">✦ {t}</p>)}</Caja>}
    <dl className="ti-stats">
      <div><dt>Errores</dt><dd>{c.errores}</dd></div><div><dt>Sin responder</dt><dd>{c.sin}</dd></div>
      <div><dt>Tiempo promedio</dt><dd>{c.promedio === null ? '—' : segundos(c.promedio)}</dd></div><div><dt>Mejor racha</dt><dd>{c.racha}</dd></div>
    </dl>
    <table className="ti-mat"><thead><tr><th>Materia</th><th>Aciertos</th><th>Puntos</th></tr></thead><tbody>{c.materias.map(m => <tr key={m.nombre}><td>{m.nombre}</td><td>{m.aciertos}/{m.total}</td><td>{miles(m.puntos)}</td></tr>)}</tbody></table>
  </div>;
}

/** Vive en toda la app: se abre sola cuando se abre la sala y cuando empieza el examen, y deja un acceso a mano. */
export function TimosMision({ code, abrir }: { code: string; abrir: number }) {
  const x = useExamen(code);
  const [abierta, setAbierta] = useState(false);
  const visto = useRef(abrir);
  useEffect(() => { if (abrir !== visto.current) { visto.current = abrir; x.refrescar(); setAbierta(true); } }, [abrir]);
  const p = x.v?.partida;
  const llama = p?.participo && viva(p) ? `${p.id}:${p.estado}` : '';
  useEffect(() => {
    if (!llama) return;
    // En la sala se abre una sola vez. Con el examen en marcha, también después de recargar: nadie se queda afuera por un corte.
    if (p!.estado === 'sala') { try { if (sessionStorage.getItem('timos-sala') === llama) return; sessionStorage.setItem('timos-sala', llama); } catch { /* sin almacenamiento */ } }
    setAbierta(true);
  }, [llama]);
  if (!x.v?.visible) return null;
  if (abierta) return <TimosPantalla {...x} v={x.v} code={code} onClose={() => setAbierta(false)} />;
  if (!viva(p)) return null;
  return <button className="ru-pill ti-pill" onClick={() => setAbierta(true)}>✦ Examen de los TIMOS{p!.ensayo ? ' · ensayo' : ''}</button>;
}

/** /timos?como=s1 — la Dirección juega un ensayo como participante ficticio, desde cualquier dispositivo con su sesión. */
export default function TimosFicticio() {
  const como = new URLSearchParams(location.search).get('como') || undefined;
  const x = useExamen(undefined, como);
  if (!como) return <div className="ti-pag"><div className="ti-in"><Caja><p>Entrá al examen desde tu enlace personal del Claustro.</p></Caja></div></div>;
  if (!x.v) return <div className="ti-pag"><div className="ti-in"><Caja><p>{x.err ? x.err.message : 'Abriendo el examen…'}</p></Caja></div></div>;
  return <TimosPantalla {...x} v={x.v} como={como} />;
}
