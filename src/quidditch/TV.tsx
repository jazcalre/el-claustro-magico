// Proyección del Torneo de Quidditch en 16:9. Se abre sola en las pantallas vinculadas (/tv) o con la clave del proyector (/quidditch/tv?k=…).
import React, { useEffect, useRef, useState } from 'react';
import { casaDe, CasaTag } from '../defensa/Resultados';
import { useDespierta } from '../timos/api';
import { ahora, escuchar, Fila, QuidditchError, segundos, snitches, verTV, VistaTV } from './api';
import { Cara, cargo } from './piezas';
import { iniciarAudio, S, Sq } from './sonido';
import '../defensa/defensa.css';
import './quidditch.css';

const BRILLO_MS = 1900;
export default function QuidditchTV({ pantalla }: { pantalla?: string }) {
  const [k] = useState(() => new URL(location.href).searchParams.get('k') || undefined);
  const [v, setV] = useState<VistaTV>(), [err, setErr] = useState(''), [abierto, setAbierto] = useState(!!pantalla), [, tic] = useState(0);
  const claveF = useRef(''), visto = useRef<Record<string, number>>({}), brillo = useRef<Record<string, number>>({}), n = useRef(0), ultima = useRef(0), pid = useRef('');
  useDespierta(true);
  // En una pantalla vinculada el botón de sonido es el de /tv: el audio del torneo se activa con ese mismo toque (o ya estaba habilitado).
  useEffect(() => { if (!pantalla) return; iniciarAudio(); document.addEventListener('click', iniciarAudio); return () => document.removeEventListener('click', iniciarAudio); }, []);
  useEffect(() => {
    let vivo = true, t = 0, est = '';
    const pedir = async () => {
      const i = ++n.current, k0 = claveF.current;
      try {
        const r = await verTV({ k, pantalla }, !k0);
        if (!vivo || i < ultima.current) return;
        ultima.current = i; est = r.partida?.estado || '';
        if (pid.current !== (r.partida?.id || '')) { pid.current = r.partida?.id || ''; visto.current = {}; brillo.current = {}; }
        for (const j of r.participantes || []) if (j.ult != null && j.ult !== visto.current[j.id]) {
          visto.current[j.id] = j.ult;
          if (ahora() - (r.partida!.inicio_at! + j.ult) < 6000) { brillo.current[j.id] = Date.now(); Sq.captura(); }
        }
        const nk = `${r.partida?.id}:${(r.participantes || []).map(j => j.id).join()}`;
        claveF.current = r.fotos || nk === k0 ? nk : '';
        setV(o => ({ ...r, fotos: r.fotos || o?.fotos })); setErr('');
      } catch (e: any) { if (vivo) setErr(e instanceof QuidditchError ? e.message : 'Sin conexión'); }
    };
    const ciclo = async () => { await pedir(); if (vivo) t = window.setTimeout(ciclo, est === 'en_curso' ? 900 : 1500); };
    ciclo(); const chau = escuchar(['cambio', 'captura'], pedir);
    return () => { vivo = false; clearTimeout(t); chau(); };
  }, []);
  // Reloj: sale de la hora común, igual que en los celulares
  const p = v?.partida, ini = p?.inicio_at || 0, corre = p?.estado === 'en_curso', seg = useRef<number>();
  useEffect(() => {
    if (!corre) return;
    const i = setInterval(() => {
      const ms = ahora() - ini, s = ms < 0 ? Math.floor(ms / 1000) : Math.ceil((p!.duracion_seg * 1000 - ms) / 1000);
      if (s !== seg.current) { if (s < 0 && s >= -5) S.cuenta(-s); else if (seg.current !== undefined && seg.current < 0 && s > 0) S.cuenta(0); else if (s <= 10 && s > 0) S.tic(s <= 3); else if (s === 0) Sq.silbato(); seg.current = s; }
      tic(x => x + 1);
    }, 100);
    return () => { clearInterval(i); seg.current = undefined; };
  }, [corre, ini]);
  const escena = p?.estado === 'finalizada' ? p.paso : -1;
  useEffect(() => { if (escena === 1 || escena === 2) Sq.etapa(); if (escena === 3) { v?.empate ? Sq.etapa() : Sq.fanfarria(); } if (escena === 5) Sq.fanfarria(); }, [escena, p?.id]);

  const entrar = () => { iniciarAudio(); setAbierto(true); try { document.documentElement.requestFullscreen?.()?.catch?.(() => { }); } catch { /* sin pantalla completa */ } };
  const marco = (x: React.ReactNode, clase = '') => <div className={'qt ' + clase}><div className="qt-l">{x}</div>{!abierto && <button className="tt-empezar qt-empezar" autoFocus onClick={entrar}>Activar sonido y pantalla completa</button>}{err && v && <span className="qt-off">Sin conexión</span>}</div>;
  const titulo = <span className="qt-k">{p?.tipo === 'ensayo' ? 'Ensayo · sin puntos' : p?.desempate ? 'Ronda de desempate' : 'Prueba III · El Torneo de las Cuatro Casas'}</span>;
  if (!v || !p || p.estado === 'cancelada') return marco(<div className="qt-c">{titulo}<h1>Torneo de Quidditch</h1><img className="qt-sn" src="/quidditch/snitch.webp" alt="" /><p>{!v ? err || 'Conectando…' : p ? 'Tiempo técnico: la Dirección suspendió la partida' : 'El estadio abre en unos instantes'}</p></div>);

  const gente = v.participantes || [], fotos = v.fotos || {};
  if (p.estado === 'finalizada') return marco(<Podio v={v} titulo={titulo} />, 'fin');
  const ms = corre ? ahora() - ini : -Infinity, dur = p.duracion_seg * 1000, resta = Math.min(p.duracion_seg, Math.max(0, Math.ceil((dur - ms) / 1000))), cuenta = Math.ceil(-ms / 1000), listos = gente.filter(j => j.listo).length;
  const cols = gente.length <= 5 ? Math.max(3, gente.length) : gente.length <= 10 ? 5 : Math.ceil(gente.length / 2);
  return marco(<>
    <header className="qt-h"><div>{titulo}<h1>Torneo de Quidditch</h1></div>{corre ? <div className={'qt-reloj' + (resta <= 10 && ms > 0 ? ' tension' : '')}><b>{Math.floor(resta / 60)}:{String(resta % 60).padStart(2, '0')}</b></div> : <div className="qt-listos"><b>{listos}</b> de {gente.length} listos</div>}</header>
    <ul className={'qt-gente' + (gente.length > 10 ? ' muchos' : '')} style={{ ['--n' as any]: cols }}>{gente.map(j => {
      const on = Date.now() - (brillo.current[j.id] || 0) < BRILLO_MS, casa = casaDe(j.casa);
      return <li key={j.id} className={(j.conectado ? '' : 'off') + (on ? ' brilla' : '')} style={{ ['--c' as any]: casa?.secondary || '#9fb6d6' }}>
        <span className="qt-ret"><Cara j={j} foto={fotos[j.id]} size={100} />{on && <span key={brillo.current[j.id]} className="qt-polvo" aria-hidden="true">{[...Array(14)].map((_, i) => <i key={i} style={{ ['--a' as any]: `${i * 25.7}deg`, ['--d' as any]: `${7 + (i * 5) % 6}em` }} />)}</span>}</span>
        <b>{j.nombre}</b>{on ? <em>¡Captura!</em> : <small>{!j.conectado ? 'Sin conexión' : corre ? 'En vuelo' : j.listo ? 'Listo para volar' : 'Preparándose'}</small>}</li>;
    })}</ul>
    {corre && ms < 700 && <div className="qt-cuenta">{cuenta <= 5 && <b key={cuenta}>{cuenta > 0 ? cuenta : '¡A volar!'}</b>}</div>}
    {corre && ms >= dur && <div className="qt-cuenta"><b className="txt">¡Final del partido!</b></div>}
  </>);
}

function Podio({ v, titulo }: { v: VistaTV; titulo: React.ReactNode }) {
  const p = v.partida!, fotos = v.fotos || {}, g = v.podio?.ganador;
  const puesto = (f: Fila, n: string, c: string) => <div key={c} className={'qt-puesto ' + c}><Cara j={f} foto={fotos[f.id]} size={100} /><span className="qt-k">{n}</span><h2>{f.nombre}</h2><p>{cargo(f)}</p>{f.tipo !== 'admin' && <CasaTag casa={f.casa} />}<b className="qt-num">{snitches(f.capturas)}</b></div>;
  if (v.empate) return <div className="qt-c">{titulo}<h1>¡Empate en la cima!</h1><div className="qt-emp">{v.empate.map(f => <div key={f.id}><Cara j={f} foto={fotos[f.id]} size={100} /><b>{f.nombre}</b></div>)}</div><p>{v.empate[0].capturas ? `${snitches(v.empate[0].capturas)} cada uno y el mismo ritmo. ` : ''}Se define en una ronda de desempate</p></div>;
  if (p.paso === 5 && v.credito) {
    const c = casaDe(v.credito.casa);
    return <div className="qt-c qt-pts">{titulo}{c ? <><div className="qt-escudo" style={{ ['--c1' as any]: c.primary, ['--c2' as any]: c.secondary, color: c.ink }}><b>+{v.credito.puntos}</b><span>puntos</span></div><h1>{c.name}</h1><p>{v.credito.ensayo ? 'Ejemplo de la entrega: estos puntos no se suman a la Copa' : `Gracias a ${g?.nombre}, Buscador de Oro del Claustro`}</p></>
      : <><img className="qt-sn" src="/quidditch/snitch.webp" alt="" /><h1>{g?.nombre || 'Sin ganador'}</h1><p>{v.credito.tipo === 'invitado' ? 'Gloria eterna para un mago visitante. Ninguna casa suma puntos.' : 'Esta victoria no suma puntos para ninguna casa.'}</p></>}</div>;
  }
  if (p.paso === 4 && v.ranking) return <div className="qt-c">{titulo}<h1 className="chico">Ranking final</h1><ol className="qt-rank" style={{ gridTemplateRows: `repeat(${Math.max(5, Math.ceil(v.ranking.length / 2))}, auto)` }}>{v.ranking.map((f, i) => <li key={f.id} className={i ? '' : 'uno'} style={{ animationDelay: `${i * 0.12}s` }}><b>{i + 1}</b><Cara j={f} foto={fotos[f.id]} size={60} /><span><strong>{f.nombre}</strong><small>{[casaDe(f.casa)?.name || (f.tipo === 'invitado' ? 'Mago visitante' : ''), f.capturas > 1 ? `una cada ${segundos(f.promedio)}` : ''].filter(Boolean).join(' · ')}</small></span><b className="n">{f.capturas}</b></li>)}</ol></div>;
  if (g) {
    const f = fotos[g.id];
    return <div className="qt-gana"><div className="qt-rayos" aria-hidden="true" />{f?.completo ? <img className="qt-cromo" src={f.completo} alt={`Cromo de ${g.nombre}`} /> : <div className="qt-gret"><Cara j={g} foto={f} size={100} /></div>}
      <div><span className="qt-k">Buscador de Oro del Claustro</span><h1>{g.nombre}</h1><p>{cargo(g)}</p>{g.tipo !== 'admin' && <CasaTag casa={g.casa} />}<div className="qt-num g">{snitches(g.capturas)}</div>{g.des && <p>Desempate: {snitches(g.des.capturas)}</p>}</div></div>;
  }
  if (v.podio?.tercero || v.podio?.segundo) return <div className="qt-c">{titulo}<div className="qt-podio">{v.podio.segundo && puesto(v.podio.segundo, 'Segundo puesto', 'dos')}{v.podio.tercero && puesto(v.podio.tercero, 'Tercer puesto', 'tres')}</div></div>;
  return <div className="qt-c">{titulo}<h1>¡Final del partido!</h1><img className="qt-sn" src="/quidditch/snitch.webp" alt="" /><p>Las Snitches están contadas. Llega el podio…</p></div>;
}
