// El Gran Comedor (pantalla del proyector, /gran-comedor) y el Control de la ceremonia (admin).
// Se sincronizan por el servidor (/api/ceremonia): el proyector consulta cada segundo y usa la hora del servidor.
import React, { useEffect, useRef, useState } from 'react';
import { HOUSE, HouseId } from '../data';
import { Crest } from '../ui/art';
import { call } from './api';
import { CopaDefs, Hourglass, ORDEN } from './art';

type Escena = 'bienvenida' | 'custodia' | 'cuenta' | 'revelacion' | 'campeon';
interface Cer {
  server_now: number; escena: Escena; escena_at: number; cuenta_seg: number; fin_cuenta: number | null; revela_desde: number | null; sonido: boolean;
  casas: Record<HouseId, number> | null; campeon: { casas: HouseId[]; puntos: number; empate: boolean; nombres: string[] } | null;
  proyector_visto_at?: string | null; clave?: string; proclamado_at?: string | null; pruebas?: { listas: number; total: number };
}
const REVEAL_MS = 10000;

/* ── Sonido propio (sintetizado en el navegador: sin archivos de terceros) ── */
class Sonido {
  ctx?: AudioContext; on = true; drone?: { stop: () => void };
  unlock() { try { this.ctx ||= new (window.AudioContext || (window as any).webkitAudioContext)(); this.ctx.resume(); this.tone(660, 0.25, 0.05); } catch { } }
  tone(f: number, dur: number, vol = 0.12, type: OscillatorType = 'sine', at = 0) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  tick(last: boolean) { this.tone(last ? 880 : 440, 0.35, 0.18, 'triangle'); }
  suspense() {
    if (!this.ctx || !this.on || this.drone) return;
    const t = this.ctx.currentTime, g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 2);
    const os = [55, 82.4, 110.5].map(f => { const o = this.ctx!.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const lp = this.ctx!.createBiquadFilter(); lp.frequency.value = 420; o.connect(lp).connect(g); o.start(); return o; });
    g.connect(this.ctx.destination);
    this.drone = { stop: () => { const n = this.ctx!.currentTime; g.gain.linearRampToValueAtTime(0, n + 0.6); os.forEach(o => o.stop(n + 0.7)); this.drone = undefined; } };
  }
  stopDrone() { this.drone?.stop(); }
  chimes() { [0, 0.18, 0.36, 0.54, 0.9].forEach((at, i) => this.tone([784, 988, 1175, 1568, 1319][i], 1.4, 0.1, 'sine', at)); }
  fanfare() {
    const n = [[523, 0], [659, 0.18], [784, 0.36], [1047, 0.6], [784, 0.95], [1047, 1.15], [1319, 1.5]];
    n.forEach(([f, at]) => { this.tone(f, 0.9, 0.13, 'square', at); this.tone(f / 2, 0.9, 0.08, 'triangle', at); });
  }
}
export const sonido = new Sonido();

/* ── Pantalla del proyector ── */
export function GranComedor() {
  const k = new URLSearchParams(location.search).get('k') || '';
  const [c, setC] = useState<Cer>();
  const [err, setErr] = useState('');
  const [offline, setOffline] = useState(false);
  const [listo, setListo] = useState(false);
  const off = useRef(0);
  useEffect(() => {
    document.title = 'El Gran Comedor';
    let alive = true, timer = 0, fails = 0;
    const poll = async () => {
      try {
        const t0 = Date.now();
        const j: Cer = await call('/api/ceremonia', 'GET', undefined, undefined, `?k=${encodeURIComponent(k)}`);
        const rtt = Date.now() - t0;
        off.current = j.server_now + rtt / 2 - Date.now();
        if (alive) { setC(j); setErr(''); setOffline(false); fails = 0; }
      } catch (e: any) {
        fails++;
        if (alive) { if (/permiso/.test(e.message)) setErr('Esta pantalla necesita el enlace del proyector que figura en Control de la ceremonia.'); if (fails > 2) setOffline(true); }
      }
      if (alive) timer = window.setTimeout(poll, fails ? Math.min(5000, 1000 * fails) : 1000);
    };
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, []);
  useEffect(() => { if (c) sonido.on = c.sonido; }, [c?.sonido]);
  const start = () => { sonido.unlock(); setListo(true); try { document.documentElement.requestFullscreen?.(); } catch { } };
  if (err) return <div className="gc-root"><div className="gc-stage"><p className="gc-err">{err}</p></div></div>;
  return (
    <div className="gc-root" onDoubleClick={() => { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch { } }}>
      <CopaDefs />
      <div className="gc-stage">
        <Ambiente />
        {c && <Escenas c={c} now={() => Date.now() + off.current} />}
        {!listo && <button className="gc-start" onClick={start}>Activar sonido y pantalla completa</button>}
        {offline && <span className="gc-off" aria-hidden="true" />}
      </div>
    </div>
  );
}

function Ambiente() {
  const velas = useRef(Array.from({ length: 16 }, (_, i) => ({ x: 4 + ((i * 61) % 92), y: 4 + ((i * 37) % 30), d: (i % 5) * 0.8, s: 0.7 + (i % 3) * 0.2 }))).current;
  const parts = useRef(Array.from({ length: 40 }, (_, i) => ({ x: (i * 47) % 100, d: (i % 10) * 1.1, s: 6 + (i % 7) }))).current;
  return (
    <div className="gc-amb" aria-hidden="true">
      {velas.map((v, i) => <span key={i} className="vela" style={{ left: v.x + '%', top: v.y + '%', animationDelay: v.d + 's', transform: `scale(${v.s})` }}><i /></span>)}
      {parts.map((p, i) => <span key={i} className="mote" style={{ left: p.x + '%', animationDelay: p.d + 's', animationDuration: p.s + 's' }} />)}
    </div>
  );
}

function Escenas({ c, now }: { c: Cer; now: () => number }) {
  const [, force] = useState(0);
  useEffect(() => { const i = setInterval(() => force(x => x + 1), 100); return () => clearInterval(i); }, []);
  const t = now();
  const prev = useRef<Escena>();
  useEffect(() => {
    if (prev.current === c.escena) return;
    if (c.escena === 'cuenta') sonido.suspense(); else sonido.stopDrone();
    if (c.escena === 'revelacion' && prev.current) sonido.chimes();
    if (c.escena === 'campeon') sonido.fanfare();
    prev.current = c.escena;
  }, [c.escena]);
  return (
    <div key={c.escena === 'cuenta' ? 'cuenta' : c.escena} className={'gc-scene s-' + c.escena}>
      {c.escena === 'bienvenida' && (
        <div className="gc-center">
          <p className="gc-k">Ceremonia de reapertura</p>
          <h1 className="gc-h">Bienvenidos a Hogwarts</h1>
          <div className="gc-crests">{ORDEN.map(h => <Crest key={h} house={h} size={110} />)}</div>
          <p className="gc-foot">El Claustro Mágico · 25.12.2026</p>
        </div>
      )}
      {c.escena === 'custodia' && (
        <div className="gc-center">
          <h1 className="gc-h sm">Copa de las Casas</h1>
          <Relojes casas={null} covered />
          <p className="gc-foot">El destino de la Copa aún no está decidido</p>
        </div>
      )}
      {c.escena === 'cuenta' && <Cuenta c={c} t={t} />}
      {c.escena === 'revelacion' && c.casas && <Revelacion casas={c.casas} desde={c.revela_desde || t} t={t} />}
      {c.escena === 'campeon' && c.campeon && <Campeon c={c.campeon} />}
    </div>
  );
}

function Cuenta({ c, t }: { c: Cer; t: number }) {
  const left = Math.max(0, Math.ceil(((c.fin_cuenta || t) - t) / 1000));
  const last = useRef(left);
  useEffect(() => { if (left !== last.current && left > 0) sonido.tick(left <= 3); last.current = left; }, [left]);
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

function Revelacion({ casas, desde, t }: { casas: Record<HouseId, number>; desde: number; t: number }) {
  // 0–1,6 s: se retiran las telas · 1,6–10 s: caen las gemas y suben los números · después queda fijo.
  const el = t - desde;
  const k = Math.max(0, Math.min(1, (el - 1600) / (REVEAL_MS - 1600)));
  const prog = 1 - Math.pow(1 - k, 2.2);
  return (
    <div className="gc-center">
      <h1 className="gc-h sm">Copa de las Casas</h1>
      <Relojes casas={casas} covered={el < 1600} uncover prog={prog} />
      <p className="gc-foot">{k < 1 ? 'Las gemas revelan el destino de la Copa…' : 'Puntuaciones finales de la Temporada 2026'}</p>
    </div>
  );
}

function Campeon({ c }: { c: NonNullable<Cer['campeon']> }) {
  const h = c.casas[0];
  return (
    <div className="gc-center gc-champ" style={{ ['--hc' as any]: HOUSE[h].primary, ['--hs' as any]: HOUSE[h].secondary }}>
      <Fuegos colores={c.casas.flatMap(x => [HOUSE[x].primary, HOUSE[x].secondary])} />
      <div className="gc-champ-crests">{c.casas.map(x => <Crest key={x} house={x} size={c.empate ? 170 : 240} />)}</div>
      <p className="gc-k">{c.empate ? 'Empate histórico' : 'Campeones de la Copa de las Casas'}</p>
      <h1 className="gc-h">{c.casas.map(x => HOUSE[x].name).join(' · ')}</h1>
      <p className="gc-pts">{c.puntos} puntos</p>
      <p className="gc-names">{c.nombres.join(' · ')}</p>
      <p className="gc-foot">{c.empate ? 'El Cáliz de los Campeones será compartido' : 'Dignos del Cáliz de los Campeones'}</p>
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

/* ── Control de la ceremonia (celular de la Dirección) ── */
const BOTONES: [Escena, string, boolean][] = [
  ['bienvenida', '1 · Mostrar bienvenida', false], ['custodia', '2 · Mostrar relojes bajo custodia', false],
  ['cuenta', '3 · Iniciar cuenta regresiva', true], ['revelacion', '4 · Revelar puntuaciones', true], ['campeon', '5 · Proclamar casa ganadora', true],
];
const NOMBRE: Record<Escena, string> = { bienvenida: 'Bienvenida', custodia: 'Relojes bajo custodia', cuenta: 'Cuenta regresiva', revelacion: 'Revelación de puntuaciones', campeon: 'Proclamación' };
export function CeremoniaControl() {
  const [c, setC] = useState<Cer>();
  const [err, setErr] = useState('');
  const [secs, setSecs] = useState(10);
  const [conf, setConf] = useState<Escena>();
  const [ok, setOk] = useState('');
  const off = useRef(0);
  const load = async () => {
    try { const j: Cer = await call('/api/ceremonia', 'GET'); off.current = j.server_now - Date.now(); setC(j); setErr(''); }
    catch (e: any) { setErr(e.message); }
  };
  useEffect(() => { load(); const i = setInterval(load, 1500); return () => clearInterval(i); }, []);
  if (!c) return <p className="info">{err || 'Conectando con el Gran Comedor…'}</p>;
  const conectado = !!c.proyector_visto_at && Date.now() + off.current - Date.parse(c.proyector_visto_at) < 8000;
  const link = `${location.origin}/gran-comedor?k=${c.clave}`;
  const listas = c.pruebas!.listas === c.pruebas!.total;
  const go = async (escena: Escena) => {
    setConf(undefined);
    try { await call('/api/ceremonia', 'POST', undefined, { accion: 'escena', escena, cuenta_seg: secs }); setOk(`Escena: ${NOMBRE[escena]}`); await load(); }
    catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="a-form cer">
      <div className="a-card">
        <h2>Control de la ceremonia</h2>
        <p className={'cer-con ' + (conectado ? 'on' : 'off')}>{conectado ? 'Proyector conectado' : 'Proyector sin conexión'}</p>
        <p>Escena activa: <b>{NOMBRE[c.escena]}</b>{c.proclamado_at ? ' · Resultados publicados en los celulares' : ''}</p>
        <div className="a-btns">
          <a className="abtn" href={link} target="_blank" rel="noopener">Abrir pantalla de proyección</a>
          <button className="abtn" onClick={() => navigator.clipboard?.writeText(link).then(() => setOk('Enlace del proyector copiado.'))}>Copiar enlace</button>
        </div>
        <p className="a-hint">Abrí ese enlace en la computadora del proyector y tocá «Activar sonido y pantalla completa». No lo compartas: muestra los puntajes cuando se revelan.</p>
      </div>
      <div className="a-card">
        <h3>Vista previa</h3>
        <div className="cer-prev"><div className="cer-prev-in"><div className="gc-root mini"><div className="gc-stage"><Ambiente /><Escenas c={c} now={() => Date.now() + off.current} /></div></div></div></div>
      </div>
      <div className="a-card">
        {!listas && <p className="error left">Faltan pruebas presenciales por finalizar ({c.pruebas!.listas}/{c.pruebas!.total}). Hasta entonces solo se pueden mostrar las escenas ambientales.</p>}
        <label>Duración de la cuenta regresiva<select value={secs} onChange={e => setSecs(Number(e.target.value))}><option value={5}>5 segundos</option><option value={10}>10 segundos</option><option value={30}>30 segundos</option></select></label>
        <label className="chk"><input type="checkbox" checked={c.sonido} onChange={async e => { await call('/api/ceremonia', 'POST', undefined, { accion: 'sonido', sonido: e.target.checked }); load(); }} /> Sonido en el proyector</label>
        <div className="cer-btns">
          {BOTONES.map(([e, l, revela]) => conf === e
            ? <div key={e} className="cer-conf"><p>{e === 'campeon' ? '¿Proclamar ahora? Se publican los resultados en todos los celulares y en el Diario.' : '¿Seguro? Esto muestra los resultados reales en el proyector.'}</p><button className="abtn primary" onClick={() => go(e)}>Confirmar</button><button className="abtn" onClick={() => setConf(undefined)}>Cancelar</button></div>
            : <button key={e} className={'abtn' + (c.escena === e ? ' primary' : '')} disabled={revela && !listas} onClick={() => (revela ? setConf(e) : go(e))}>{l}</button>)}
        </div>
        {ok && <p className="ok-msg">{ok}</p>}
        {err && <p className="error left">{err}</p>}
      </div>
    </div>
  );
}
