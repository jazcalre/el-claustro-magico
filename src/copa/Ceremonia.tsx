// El Gran Comedor (pantalla del proyector): /gran-comedor es la ceremonia oficial y /ensayo, el modo de prueba.
// Se sincroniza por el servidor (/api/ceremonia): avisos en tiempo real, consulta cada segundo y hora del servidor. El control está en ControlCeremonia.tsx.
import React, { useEffect, useRef, useState } from 'react';
import { HOUSE, HouseId } from '../data';
import { useDespierta } from '../timos/api';
import { Crest } from '../ui/art';
import { Logo } from '../ui/logo';
import { CopaDefs, Hourglass, ORDEN } from './art';
import { CromoVivo, DistincionEscena } from './Distincion';
import { Cer, Escena, escuchar, Recursos, useRecursos, verProyector } from './proyeccion';
import { RecuerdosEscena } from './Recuerdos';
import { sonido } from './sonido';
import './ceremonia.css';

const REVEAL_MS = 10000;

/* ── Pantalla del proyector ── */
export function GranComedor({ ensayo = false }: { ensayo?: boolean }) {
  const k = new URLSearchParams(location.search).get('k') || '', modo = ensayo ? 'ensayo' : 'oficial';
  const [c, setC] = useState<Cer>();
  const [err, setErr] = useState('');
  const [offline, setOffline] = useState(false);
  const [listo, setListo] = useState(false);
  const off = useRef(0), pre = useRef(''), refrescar = useRef(() => { });
  const rec = useRecursos({ modo, k, galeria_at: c?.galeria_at, enRecuerdos: c?.escena === 'recuerdos', precargar: true, activo: !!c });
  pre.current = rec.listo ? rec.precarga : '';
  useDespierta(true);
  useEffect(() => {
    document.title = ensayo ? 'Ensayo · El Gran Comedor' : 'El Gran Comedor';
    let alive = true, timer = 0, fails = 0, n = 0, ultima = 0, reloj = false;
    const poll = async () => {
      clearTimeout(timer);
      const yo = ++n;
      try {
        const t0 = Date.now();
        const j: Cer = await verProyector({ k, modo, pre: pre.current });
        const rtt = Date.now() - t0, o = j.server_now + rtt / 2 - Date.now();
        if (!reloj || Math.abs(o - off.current) > 400) { off.current = o; reloj = true; }   // sin saltitos: las fotos cambian una sola vez
        if (yo < ultima) return;
        ultima = yo;
        if (alive) { setC(j); setErr(''); setOffline(false); fails = 0; }
      } catch (e: any) {
        fails++;
        if (alive) {
          if (e.code === 'sin_permiso') setErr(ensayo ? 'Este ensayo necesita el enlace de proyección de prueba que figura en Ensayar ceremonia.' : 'Esta pantalla necesita el enlace del proyector que figura en Control de la ceremonia.');
          if (e.code === 'falta_sql_15') setErr('Falta correr el SQL 15 (15-ceremonia.sql) en Supabase.');
          if (fails > 2) setOffline(true);
        }
      }
      if (alive && yo === n) timer = window.setTimeout(poll, fails ? Math.min(5000, 1000 * fails) : 1000);
    };
    refrescar.current = poll; poll();
    const chau = escuchar(() => refrescar.current());
    return () => { alive = false; clearTimeout(timer); chau(); };
  }, []);
  useEffect(() => { if (c) sonido.on = c.sonido; }, [c?.sonido]);
  const start = () => { sonido.unlock(); setListo(true); try { document.documentElement.requestFullscreen?.()?.catch(() => { }); } catch { } };
  if (err) return <div className="gc-root"><div className="gc-stage"><p className="gc-err">{err}</p></div></div>;
  return (
    <div className="gc-root" onDoubleClick={() => { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch { } }}>
      <CopaDefs />
      <div className="gc-stage">
        <Ambiente despejada={c?.escena === 'distinciones'} />
        {c && <Escenas c={c} rec={rec} now={() => Date.now() + off.current} />}
        {!listo && <button className={'gc-start' + (c && c.escena !== 'bienvenida' && c.activo !== false ? ' chico' : '')} autoFocus onClick={start}>Activar sonido y pantalla completa</button>}
        {offline && <span className="gc-off" aria-hidden="true" />}
      </div>
    </div>
  );
}

/** `despejada`: apaga las velas más bajas, que quedarían detrás de los textos. */
export function Ambiente({ despejada = false }: { despejada?: boolean }) {
  const velas = useRef(Array.from({ length: 16 }, (_, i) => ({ x: 4 + ((i * 61) % 92), y: 4 + ((i * 37) % 30), d: (i % 5) * 0.8, s: 0.7 + (i % 3) * 0.2 }))).current;
  const parts = useRef(Array.from({ length: 40 }, (_, i) => ({ x: (i * 47) % 100, d: (i % 10) * 1.1, s: 6 + (i % 7) }))).current;
  return (
    <div className="gc-amb" aria-hidden="true">
      {velas.map((v, i) => <span key={i} className={'vela' + (despejada && v.y > 13 && v.x < 75 ? ' apagada' : '')} style={{ left: v.x + '%', top: v.y + '%', animationDelay: v.d + 's', transform: `scale(${v.s})` }}><i /></span>)}
      {parts.map((p, i) => <span key={i} className="mote" style={{ left: p.x + '%', animationDelay: p.d + 's', animationDuration: p.s + 's' }} />)}
    </div>
  );
}

/** Cada cuánto se redibuja: solo las escenas con reloj propio lo necesitan. */
const RITMO: Partial<Record<Escena, number>> = { cuenta: 100, revelacion: 100, recuerdos: 250 };
/** `muda`: vista previa del celular, que no toca el sonido. */
export function Escenas({ c, rec, now, muda = false }: { c: Cer; rec: Recursos; now: () => number; muda?: boolean }) {
  const [, force] = useState(0);
  useEffect(() => { const ms = RITMO[c.escena]; if (!ms) return; const i = setInterval(() => force(x => x + 1), ms); return () => clearInterval(i); }, [c.escena]);
  const t = now();
  const prev = useRef<Escena>();
  useEffect(() => {
    if (prev.current === c.escena || muda) return;
    if (c.escena === 'cuenta') sonido.suspense(); else sonido.stopDrone();
    if (c.escena === 'revelacion' && prev.current) sonido.chimes();
    if (c.escena === 'campeon') sonido.fanfare();
    prev.current = c.escena;
  }, [c.escena]);
  if (c.ensayo && c.activo === false) return <><div key="fin" className="gc-scene"><div className="gc-center rec-vacio ya"><Logo className="rec-logo" title="El Claustro Mágico" /><p className="gc-foot">El ensayo todavía no empezó</p></div></div><Prueba /></>;
  return (<>
    <div key={c.escena} className={'gc-scene s-' + c.escena}>
      {c.escena === 'bienvenida' && (
        <div className="gc-center">
          <p className="gc-k">Ceremonia de reapertura</p>
          <h1 className="gc-h">Bienvenidos a Hogwarts</h1>
          <div className="gc-crests">{ORDEN.map(h => <Crest key={h} house={h} size={110} />)}</div>
          <p className="gc-foot">El Claustro Mágico · 25.12.2026</p>
        </div>
      )}
      {c.escena === 'recuerdos' && <RecuerdosEscena fotos={rec.fotos} r={c.recuerdos} t={t} listo={rec.listo} />}
      {c.escena === 'distinciones' && c.dist && <DistincionEscena d={c.dist} cromos={rec.cromos} ensayo={c.ensayo} muda={muda} />}
      {c.escena === 'custodia' && (
        <div className="gc-center">
          <h1 className="gc-h sm">Copa de las Casas</h1>
          <Relojes casas={null} covered />
          <p className="gc-foot">El destino de la Copa aún no está decidido</p>
        </div>
      )}
      {c.escena === 'cuenta' && <Cuenta c={c} t={t} muda={muda} />}
      {c.escena === 'revelacion' && c.casas && <Revelacion casas={c.casas} desde={c.revela_desde || t} t={t} ensayo={c.ensayo} />}
      {c.escena === 'campeon' && c.campeon && <Campeon c={c.campeon} cromos={rec.cromos} ensayo={c.ensayo} />}
    </div>
    {c.ensayo && <Prueba />}
  </>);
}
const Prueba = () => <span className="gc-prueba">Modo prueba</span>;

function Cuenta({ c, t, muda }: { c: Cer; t: number; muda: boolean }) {
  const left = Math.max(0, Math.ceil(((c.fin_cuenta || t) - t) / 1000));
  const last = useRef(left);
  useEffect(() => { if (left !== last.current && left > 0 && !muda) sonido.tick(left <= 3); last.current = left; }, [left]);
  return (
    <div className="gc-center">
      <Relojes casas={null} covered />
      <div className="gc-count" key={left}>{left}</div>
      <p className="gc-foot">La ceremonia está por comenzar</p>
    </div>
  );
}

function Relojes({ casas, covered, prog = 1, uncover = false }: { casas: Record<HouseId, number> | null; covered?: boolean; prog?: number; uncover?: boolean }) {
  const max = Math.max(40, ...ORDEN.map(h => casas?.[h] ?? 0)) * 1.12;
  return (
    <div className={'gc-glasses' + (uncover ? ' uncover' : '')}>
      {ORDEN.map(h => (
        <figure key={h}>
          <Hourglass house={h} level={casas ? (casas[h] * prog) / max : 0} covered={!!covered} flowing={!!casas && prog < 1} />
          <figcaption><Crest house={h} size={44} /><span>{HOUSE[h].name}</span><b>{casas ? Math.round(casas[h] * prog) : ''}</b></figcaption>
        </figure>
      ))}
    </div>
  );
}

function Revelacion({ casas, desde, t, ensayo }: { casas: Record<HouseId, number>; desde: number; t: number; ensayo?: boolean }) {
  // 0–1,6 s: se retiran las telas · 1,6–10 s: caen las gemas y suben los números · después queda fijo.
  const el = t - desde;
  const k = Math.max(0, Math.min(1, (el - 1600) / (REVEAL_MS - 1600)));
  const prog = 1 - Math.pow(1 - k, 2.2);
  return (
    <div className="gc-center">
      <h1 className="gc-h sm">Copa de las Casas</h1>
      <Relojes casas={casas} covered={el < 1600} uncover prog={prog} />
      <p className="gc-foot">{k < 1 ? 'Las gemas revelan el destino de la Copa…' : ensayo ? 'Puntuaciones ficticias de ensayo' : 'Puntuaciones finales de la Temporada 2026'}</p>
    </div>
  );
}

function Campeon({ c, cromos, ensayo }: { c: NonNullable<Cer['campeon']>; cromos: Record<string, string>; ensayo?: boolean }) {
  const h = c.casas[0];
  // Los integrantes, con su cromo animado, a los lados de los escudos.
  const con = (c.profes || []).filter(id => cromos[id]), mitad = Math.ceil(con.length / 2);
  const lado = (ids: string[]) => ids.length > 0 && <div className="gc-champ-cromos">{ids.map(id => <CromoVivo key={id} g={{ nombre: '', casa: h }} src={cromos[id]} />)}</div>;
  return (
    <div className="gc-center gc-champ" style={{ ['--hc' as any]: HOUSE[h].primary, ['--hs' as any]: HOUSE[h].secondary }}>
      <Fuegos colores={c.casas.flatMap(x => [HOUSE[x].primary, HOUSE[x].secondary])} />
      <div className={'gc-champ-fila' + (con.length > 4 ? ' muchos' : '')}>{lado(con.slice(0, mitad))}<div className="gc-champ-crests">{c.casas.map(x => <Crest key={x} house={x} size={c.empate ? 170 : 240} />)}</div>{lado(con.slice(mitad))}</div>
      <p className="gc-k">{c.empate ? 'Empate histórico' : 'Campeones de la Copa de las Casas'}</p>
      <h1 className="gc-h">{c.casas.map(x => HOUSE[x].name).join(' · ')}</h1>
      <p className="gc-pts">{c.puntos} puntos</p>
      <p className="gc-names">{c.nombres.join(' · ')}</p>
      <p className="gc-foot">{ensayo ? 'Resultado ficticio de ensayo' : c.empate ? 'El Cáliz de los Campeones será compartido' : 'Dignos del Cáliz de los Campeones'}</p>
    </div>
  );
}

export function Fuegos({ colores }: { colores: string[] }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = cv.current!; const x = el.getContext('2d')!;
    let raf = 0; const ps: { x: number; y: number; vx: number; vy: number; l: number; c: string }[] = [];
    const resize = () => { el.width = el.clientWidth; el.height = el.clientHeight; }; resize();
    const pal = [...colores, '#f6d77a', '#fff3c4'];
    const boom = () => { const cx = el.width * (0.15 + Math.random() * 0.7), cy = el.height * (0.12 + Math.random() * 0.35); const c = pal[Math.floor(Math.random() * pal.length)]; for (let i = 0; i < 70; i++) { const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 4.5; ps.push({ x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 1, c }); } };
    let last = 0;
    const step = (t: number) => {
      if (t - last > 650) { boom(); last = t; }
      x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(0, 0, el.width, el.height);
      x.globalCompositeOperation = 'lighter';
      for (let i = ps.length - 1; i >= 0; i--) { const p = ps[i]; p.x += p.vx; p.y += p.vy; p.vy += 0.045; p.vx *= 0.985; p.l -= 0.012; if (p.l <= 0) { ps.splice(i, 1); continue; } x.globalAlpha = p.l; x.fillStyle = p.c; x.beginPath(); x.arc(p.x, p.y, 2.2, 0, 7); x.fill(); }
      x.globalAlpha = 1; raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step); addEventListener('resize', resize);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
  }, []);
  return <canvas ref={cv} className="gc-fire" aria-hidden="true" />;
}
