// Lo que se proyecta: un lienzo fijo de 1920×1080 que se escala a cualquier televisor o proyector. No tiene ningún control.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HOUSE } from '../data';
import { Crest } from '../ui/art';
import { Fuegos } from '../copa/Ceremonia';
import { sonido } from '../copa/sonido';
import { Fotos, Jug, LETRAS, miles, PartidaP, PreguntaP, useAhora } from './api';
import { Retrato } from './Retrato';
import './timos.css';

const ROMANO = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
export type Medios = Record<string, string>;

/** Escala el lienzo al espacio disponible (pantalla completa o vista previa). */
export function Lienzo({ children, fondo }: { children: React.ReactNode; fondo?: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  useLayoutEffect(() => {
    const m = () => { const r = caja.current?.getBoundingClientRect(); if (r) setK(Math.min(r.width / 1920, r.height / 1080)); };
    m(); addEventListener('resize', m);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(m); if (caja.current) ro?.observe(caja.current);
    return () => { removeEventListener('resize', m); ro?.disconnect(); };
  }, []);
  return (
    <div className="tt-root" ref={caja}>
      <div className="tt-lienzo" style={{ transform: `translate(-50%,-50%) scale(${k})` }}>
        {fondo && <img key={fondo} className="tt-fondo" src={fondo} alt="" />}
        <Motas />{children}<Marco />
      </div>
    </div>
  );
}
const Motas = React.memo(() => <div className="tt-motas" aria-hidden="true">{[...Array(22)].map((_, i) => <i key={i} style={{ left: `${(i * 47 + 5) % 100}%`, animationDelay: `${-(i * 1.37) % 12}s`, animationDuration: `${10 + (i % 6)}s` }} />)}</div>);
/** Marco ornamental dorado, igual en todas las escenas. */
const Marco = React.memo(() => {
  const esq = <g fill="none" stroke="#d9b25f" strokeWidth="3"><path d="M4 150V40Q4 4 40 4H150" /><path d="M18 128V52Q18 18 52 18H128" strokeWidth="1.5" /><path d="M18 70c34 0 52-18 52-52M34 86c30 4 56-22 52-52" strokeWidth="2" /><circle cx="42" cy="42" r="9" fill="#d9b25f" /><circle cx="86" cy="24" r="4" fill="#d9b25f" stroke="none" /><circle cx="24" cy="86" r="4" fill="#d9b25f" stroke="none" /></g>;
  return <svg className="tt-marco" viewBox="0 0 1920 1080" aria-hidden="true">
    <path d="M190 24H1730M190 1056H1730M24 190V890M1896 190V890" stroke="#d9b25f" strokeWidth="2" opacity=".55" />
    <g transform="translate(20 20)">{esq}</g><g transform="translate(1900 20) scale(-1 1)">{esq}</g><g transform="translate(20 1060) scale(1 -1)">{esq}</g><g transform="translate(1900 1060) scale(-1 -1)">{esq}</g>
  </svg>;
});

export function Escena({ p, fotos, medios }: { p: PartidaP; fotos: Fotos; medios: Medios }) {
  const img = (r?: string | null) => (r ? medios[r] || (r.startsWith('/') ? r : undefined) : undefined);
  const fondo = p.fase === 'portada' ? img(p.materia?.imagen) : undefined;
  const sello = p.ensayo && <span className="tt-ensayo">Ensayo · sin puntos</span>;
  return <Lienzo fondo={fondo}>
    {sello}
    {p.fase === 'sala' && <Sala p={p} fotos={fotos} />}
    {p.fase === 'portada' && <Portada key={p.indice} p={p} />}
    {p.fase === 'pregunta' && <PreguntaTV key={p.indice} q={p.pregunta!} jugs={p.participantes} fotos={fotos} imagen={img(p.pregunta!.imagen)} />}
    {p.fase === 'fin' && <Centro k="Examen extraordinario de los TIMOS"><h1>El examen ha concluido</h1><p>El Tribunal de Exámenes Mágicos delibera…</p></Centro>}
    {p.fase === 'honores' && <Honor key={p.paso} p={p} fotos={fotos} />}
    {p.fase === 'ranking' && (p.puesto ? <Puesto key={p.paso} p={p} fotos={fotos} /> : <Centro k="Ranking general"><h1>Los tres mejores del examen</h1><p>Ha llegado la hora de la verdad</p></Centro>)}
    {p.fase === 'puntos' && <Premio p={p} fotos={fotos} />}
  </Lienzo>;
}

export const Centro = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="tt-centro"><span className="tt-k">{k}</span>{children}</div>;

function Sala({ p, fotos }: { p: PartidaP; fotos: Fotos }) {
  const js = p.participantes, con = js.filter(j => j.conectado).length, lis = js.filter(j => j.conectado && j.listo).length;
  const antes = useRef(lis);
  useEffect(() => { if (lis > antes.current) sonido.tone(880, 0.7, 0.07); antes.current = lis; }, [lis]);
  return <div className="tt-centro"><span className="tt-k">Prueba II · El Torneo de las Cuatro Casas</span>
    <h1>Examen extraordinario de los TIMOS</h1>
    <p>Abran El Claustro Mágico en su celular y toquen «Estoy preparado»</p>
    <ul className={'tt-sala' + (js.length > 5 ? ' dos' : '')}>{js.map(j => <li key={j.id} className={j.conectado && j.listo ? 'listo' : j.conectado ? 'con' : ''}><Retrato j={j} foto={fotos[j.id]} /><b>{j.nombre}</b><small>{!j.conectado ? 'Por llegar' : j.listo ? '✓ Preparado' : 'Conectado'}</small></li>)}</ul>
    <p className="tt-cuenta">{con} de {js.length} conectados · {lis} preparados</p>
  </div>;
}

function Portada({ p }: { p: PartidaP }) {
  useEffect(() => { sonido.chimes(); }, []);
  const m = p.materia!;
  return <div className="tt-portada"><span className="tt-k">Materia {ROMANO[m.num - 1]} de {ROMANO[m.de - 1]}</span><h1>{m.nombre}</h1><i className="tt-raya" /><p>{m.sub}</p></div>;
}

export function PreguntaTV({ q, jugs, fotos, imagen, previa }: { q: PreguntaP; jugs: Jug[]; fotos: Fotos; imagen?: string; previa?: boolean }) {
  const ahora = useAhora();
  const now = previa ? q.abre : ahora;
  const antes = now < q.abre, dur = q.cierra - q.abre, resta = q.cerrada ? 0 : Math.max(0, Math.min(dur, q.cierra - now)), s = Math.ceil(resta / 1000);
  const cuenta = Math.min(3, Math.ceil((q.abre - now) / 1000));
  const n = q.contestaron.length, previo = useRef(n), cerro = useRef(q.cerrada);
  const juegan = jugs.filter(j => q.juegan.includes(j.id));
  const bien = q.acertaron?.length ?? 0;
  useEffect(() => { if (!previa && antes) sonido.tone(330 + (3 - cuenta) * 110, 0.4, 0.12, 'triangle'); }, [antes, cuenta]);
  useEffect(() => { if (!previa && !antes && !q.cerrada && s <= 5 && s > 0) sonido.tick(s <= 2); }, [s]);
  useEffect(() => { if (n > previo.current && !q.cerrada) [0, 0.09].forEach((t, i) => sonido.tone([988, 1480][i], 0.5, 0.08, 'sine', t)); previo.current = n; }, [n]);
  useEffect(() => { if (q.cerrada && !cerro.current) sonido.chimes(); cerro.current = q.cerrada; }, [q.cerrada]);
  if (antes) return <Centro k={q.desempate ? 'Empate en el primer puesto' : q.materia.nombre}><h1>{q.desempate ? 'Pregunta de desempate' : <>Pregunta <span className="tt-num">{q.n}</span></>}</h1>{q.desempate && <p>{juegan.map(j => j.nombre).join(' · ')}</p>}<b className="tt-tres" key={cuenta}>{cuenta}</b></Centro>;
  const largo = Math.max(...q.opciones.map(o => o.length));
  return (
    <div className={'tt-preg' + (q.cerrada ? ' cerrada' : '') + (imagen ? ' foto' : '')}>
      <header><div><span className="tt-k">{q.materia.nombre}</span><b>{q.desempate ? 'Desempate' : <>Pregunta {q.n} <small>de {q.total}</small></>}</b></div>
        <div className={'tt-reloj' + (!q.cerrada && s <= 5 ? ' ultimo' : '')}><svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="70" /><circle className="arco" cx="80" cy="80" r="70" strokeDasharray={440} strokeDashoffset={440 * (1 - resta / dur)} transform="rotate(-90 80 80)" /></svg><b>{s}</b></div>
      </header>
      <div className={'tt-perg' + (imagen ? ' con-img' : '')}>{imagen && <img src={imagen} alt="" />}<h1 className={q.enunciado.length > 70 ? 'largo' : ''}>{q.enunciado}</h1></div>
      <ol className="tt-ops">{q.opciones.map((o, i) => <li key={i} className={q.cerrada ? (i === q.correcta ? 'bien' : 'no') : ''}><b>{LETRAS[i]}</b><span className={largo > 26 ? 'largo' : ''}>{o}</span>{q.cerrada && i === q.correcta && <em>✓</em>}</li>)}</ol>
      <footer>
        <ul>{juegan.map(j => {
          const hizo = q.contestaron.includes(j.id), ok = q.acertaron?.includes(j.id);
          return <li key={j.id} className={q.cerrada ? (ok ? 'bien' : 'mal') : hizo ? 'hizo' : ''}><Retrato j={j} foto={fotos[j.id]} />{(hizo || q.cerrada) && <em aria-hidden="true">{q.cerrada && !ok ? '✕' : '✓'}</em>}<b>{j.nombre}</b></li>;
        })}</ul>
        <p>{q.cerrada ? <><b>{bien}</b> de {juegan.length} {bien === 1 ? 'acertó' : 'acertaron'}</> : <><b>{n}</b> de {juegan.length} {n === 1 ? 'respondió' : 'respondieron'}</>}</p>
      </footer>
    </div>
  );
}

/** Cromo completo si existe; si no, el retrato. */
function Figura({ j, fotos, alto }: { j: Jug; fotos: Fotos; alto: number }) {
  const c = fotos[j.id]?.cromo;
  const [mal, setMal] = useState(false);
  return c && !mal ? <span className="tt-cromo" style={{ height: alto }}><img src={c} alt="" style={{ height: alto }} onError={() => setMal(true)} /></span> : <span className="tt-fig" style={{ width: alto * 0.8, height: alto * 0.8 }}><Retrato j={j} foto={fotos[j.id]} /></span>;
}

function Honor({ p, fotos }: { p: PartidaP; fotos: Fotos }) {
  const h = p.honor!, uno = h.quienes.length === 1;
  const [ya, setYa] = useState(false);
  useEffect(() => { sonido.suspense(); const t = setTimeout(() => { sonido.stopDrone(); sonido.chimes(); setYa(true); }, 3200); return () => { clearTimeout(t); sonido.stopDrone(); }; }, []);
  const alto = h.quienes.length > 5 ? 200 : h.quienes.length > 3 ? 270 : uno ? 470 : 380;
  return <div className={'tt-honor' + (ya ? ' ya' : '')}>
    <div className="tt-cinta"><span className="tt-k">Reconocimiento {ROMANO[h.n - 1]} de {ROMANO[h.de - 1]}</span><h1>{h.titulo}</h1><p>{h.lema}</p></div>
    {!ya ? <div className="tt-orbe" aria-hidden="true" /> : h.quienes.length ? <>
      <div className="tt-quienes">{h.quienes.map(j => <div key={j.id}><Figura j={j} fotos={fotos} alto={alto} /><h2>{j.nombre}</h2><small>{j.label}</small></div>)}</div>
      <p className="tt-dato">{h.dato}</p>
    </> : <div className="tt-desierto"><h2>Reconocimiento desierto</h2><p>{h.dato}</p></div>}
  </div>;
}

function Puesto({ p, fotos }: { p: PartidaP; fotos: Fotos }) {
  const x = p.puesto!, gana = x.puesto === 1;
  const [ya, setYa] = useState(false);
  useEffect(() => {
    sonido.suspense();
    const t = setTimeout(() => { sonido.stopDrone(); gana ? sonido.fanfare() : sonido.chimes(); setYa(true); }, gana ? 4500 : 2600);
    return () => { clearTimeout(t); sonido.stopDrone(); };
  }, []);
  const nombre = gana ? 'Excelencia en los TIMOS' : x.puesto === 2 ? 'Segundo puesto' : 'Tercer puesto';
  if (!ya) return <Centro k="Ranking general"><h1>{gana ? 'Y la máxima calificación es para…' : nombre}</h1><div className="tt-orbe" aria-hidden="true" /></Centro>;
  const j = x.quienes[0], casa = gana && j.casa ? HOUSE[j.casa] : null;
  return <div className={'tt-honor ya' + (gana ? ' tt-gana' : '')} style={casa ? { ['--c1' as any]: casa.primary, ['--c2' as any]: casa.secondary } : undefined}>
    {gana && <Fuegos colores={casa ? [casa.primary, casa.secondary] : []} />}
    <div className="tt-cinta"><span className="tt-k">{gana ? 'Ganador del examen' : 'Ranking general'}</span><h1>{nombre}</h1></div>
    <div className="tt-quienes">{gana && j.casa && <div className="tt-escudo"><Crest house={j.casa} size={210} /></div>}{x.quienes.map(q => <div key={q.id} className="fig"><Figura j={q} fotos={fotos} alto={gana ? 440 : x.quienes.length > 3 ? 260 : 400} /><h2>{q.nombre}</h2><small>{q.label}</small></div>)}
      {gana && <div className="tt-cifras"><b>{miles(j.puntos)}</b><span>puntos de examen</span><b>{j.aciertos} <small>de {x.total}</small></b><span>respuestas correctas</span></div>}</div>
    {!gana && <p className="tt-dato">{miles(j.puntos)} puntos de examen · {j.aciertos} de {x.total} aciertos</p>}
  </div>;
}

function Premio({ p, fotos }: { p: PartidaP; fotos: Fotos }) {
  const x = p.premio!;
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!x.casa || !x.puntos) return;
    let i = 0; const t = setInterval(() => { i++; setN(i); sonido.tone(500 + i * 60, 0.5, 0.09); if (i >= x.puntos) { clearInterval(t); sonido.fanfare(); } }, Math.max(60, 2200 / x.puntos));
    return () => clearInterval(t);
  }, []);
  if (!x.casa || !x.quien) return <Centro k="Examen extraordinario de los TIMOS"><h1>El examen ha terminado</h1><p>Esta vez, ninguna casa suma puntos</p></Centro>;
  const h = HOUSE[x.casa], listo = n >= x.puntos;
  return <div className="tt-premio" style={{ ['--c1' as any]: h.primary, ['--c2' as any]: h.secondary }}>
    {listo && <Fuegos colores={[h.primary, h.secondary]} />}
    <div className="tt-gemas" aria-hidden="true">{[...Array(Math.min(n, 30))].map((_, i) => <i key={i} style={{ left: `${12 + (i * 37) % 76}%` }} />)}</div>
    <Crest house={x.casa} size={300} />
    <h1><b>{n}</b> puntos para {h.name}</h1>
    <p className="tt-quien"><Retrato j={x.quien} foto={fotos[x.quien.id]} /> {x.quien.nombre} · Excelencia en los TIMOS</p>
    {p.ensayo && <p className="tt-cuenta">Ensayo: estos puntos no se suman a la Copa</p>}
  </div>;
}
