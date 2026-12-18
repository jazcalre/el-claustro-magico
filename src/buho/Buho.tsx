// La Llegada del Búho Ministerial: overlay a pantalla completa por encima del Claustro.
// BuhoOverlay es solo la presentación (la usan los profesores y el modo prueba de la Dirección);
// BuhoMinisterial trae el estado real del servidor y lo mantiene sincronizado.
import React, { useEffect, useRef, useState } from 'react';
import { HOUSE, Prof } from '../data';
import { Avatar } from '../ui/avatar';
import { Crest } from '../ui/art';
import { Owl, OwlHead, OwlMood } from './Owl';
import { buhoGet, buhoPost, escucharCambios, Ganador, Vista } from './api';
import './buho.css';

export type Etapa = 'llegada' | 'espera' | 'final';
export interface OverlayProps {
  etapa: Etapa;
  total: number;
  reclamaron: string[];
  participantes: string[];          // ids incluidos, en orden de slot
  profs: Prof[];
  ganador?: Ganador | null;
  busy?: boolean;
  error?: string;
  reduce?: boolean;
  prueba?: boolean;
  yoId?: string;                    // quien mira: el ganador reclama sus puntos, el resto vuelve al Claustro
  onTap: () => void;
  onMinimize?: () => void;
  onClose: () => void;
}

const DUST = Array.from({ length: 26 }, (_, i) => ({
  x: (i * 37 + 11) % 100, y: (i * 53 + 7) % 100, d: (i * 0.73) % 7, s: 2 + ((i * 7) % 5), t: 6 + ((i * 3) % 7),
}));
const BURST = Array.from({ length: 16 }, (_, i) => ({ a: (i / 16) * 360 + (i % 2) * 9, r: 90 + ((i * 29) % 70), s: 6 + ((i * 5) % 8), d: (i % 4) * 0.04 }));

function Contador({ n, total }: { n: number; total: number }) {
  return (
    <p className="bh-count" aria-live="polite">
      <b key={n} className="bh-num">{n}/{total}</b> profesores han reclamado su correspondencia
    </p>
  );
}

function Sellos({ participantes, reclamaron, profs }: { participantes: string[]; reclamaron: string[]; profs: Prof[] }) {
  return (
    <ul className="bh-seals" aria-hidden="true">
      {participantes.map(id => {
        const p = profs.find(x => x.id === id);
        const on = reclamaron.includes(id);
        return <li key={id} className={on ? 'on' : ''} title={p?.name}><Avatar p={p} size={30} /></li>;
      })}
    </ul>
  );
}

export function BuhoOverlay(o: OverlayProps) {
  const [mood, setMood] = useState<OwlMood>(o.etapa === 'final' ? 'open' : 'idle');
  const [burst, setBurst] = useState(0);
  const [sorpresa, setSorpresa] = useState(false);
  const [listo, setListo] = useState(false);
  const cheerT = useRef<number>();
  const raiz = useRef<HTMLDivElement>(null);

  // Al llegar al final: la lechuza festeja, el sobre se abre y, un momento después, la sorpresa.
  useEffect(() => {
    if (o.etapa !== 'final') { setSorpresa(false); setListo(false); return; }
    setMood('open'); setBurst(b => b + 1);
    const t1 = setTimeout(() => setSorpresa(true), o.reduce ? 600 : 3200);
    const t2 = setTimeout(() => setListo(true), o.reduce ? 900 : o.ganador ? 5600 : 3600);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [o.etapa, !!o.ganador]);
  useEffect(() => () => clearTimeout(cheerT.current), []);
  useEffect(() => { raiz.current?.focus({ preventScroll: true }); }, []);

  const festejar = () => {
    if (o.etapa === 'final') return;
    setMood('cheer'); setBurst(b => b + 1);
    clearTimeout(cheerT.current);
    cheerT.current = window.setTimeout(() => setMood('idle'), 1700);
  };
  const tocar = () => {
    festejar();
    if (o.etapa === 'llegada' && !o.busy) o.onTap();
  };

  const titulo = o.etapa === 'final' ? '¡El Claustro está completo!' : o.etapa === 'espera' ? '¡Correspondencia reclamada!' : '¡Un mensaje urgente del Ministerio de Magia!';
  const g = o.ganador;
  return (
    <div ref={raiz} tabIndex={-1} className={`bh-ov e-${o.etapa}${o.reduce ? ' rm' : ''}`} role="dialog" aria-modal="true" aria-labelledby="bh-title">
      <div className="bh-glow" aria-hidden="true" />
      {!o.reduce && <div className="bh-dust" aria-hidden="true">{DUST.map((d, i) => <i key={i} style={{ left: d.x + '%', top: d.y + '%', width: d.s, height: d.s, animationDelay: `-${d.d}s`, animationDuration: d.t + 's' }} />)}</div>}
      {o.prueba && <div className="bh-test" aria-hidden="true">Modo prueba · no suma puntos</div>}

      <div className="bh-wrap">
        <header className="bh-head-txt">
          <span className="bh-kicker">Ministerio de Magia · Lechucería Oficial</span>
          <h1 id="bh-title" key={o.etapa}>{titulo}</h1>
        </header>

        <div className="bh-stage">
          <button type="button" className={`bh-owlbtn${o.etapa === 'llegada' ? ' tap' : ''}`} onClick={tocar} disabled={o.busy}
            aria-label={o.etapa === 'llegada' ? 'Tocar la lechuza para reclamar tu correspondencia' : 'La lechuza del Ministerio'}>
            {o.etapa === 'llegada' && <span className="bh-ring" aria-hidden="true" />}
            <span className="bh-owlwrap"><Owl mood={mood} /></span>
            {o.etapa === 'llegada' && <span className="bh-tapchip" aria-hidden="true">Tocá la lechuza</span>}
          </button>
          {!o.reduce && <div key={burst} className="bh-burst" aria-hidden="true">{burst > 0 && BURST.map((b, i) => <i key={i} style={{ ['--a' as any]: b.a + 'deg', ['--r' as any]: b.r + 'px', width: b.s, height: b.s, animationDelay: b.d + 's' }} />)}</div>}
        </div>

        <section className="bh-paper" key={o.etapa + (sorpresa ? 's' : '')}>
          {o.etapa === 'llegada' && <>
            <p className="bh-lead">Una lechuza ha llegado con una encomienda especial para el profesorado de El Claustro Mágico.</p>
            <p className="bh-soft">Pero antes de continuar, necesita confirmar que todos estén presentes.</p>
            <p className="bh-do">Tocá la lechuza para reclamar tu correspondencia</p>
            <Contador n={o.reclamaron.length} total={o.total} />
            <Sellos {...o} />
            {o.busy && <p className="bh-soft small">Enviando tu respuesta al Ministerio…</p>}
            {o.error && <p className="bh-err" role="alert">{o.error}</p>}
          </>}
          {o.etapa === 'espera' && <>
            <p className="bh-lead">El Ministerio ha registrado tu presencia.</p>
            <p className="bh-soft">Ahora debemos esperar a que el resto del profesorado reclame su encomienda.</p>
            <Contador n={o.reclamaron.length} total={o.total} />
            <Sellos {...o} />
            {o.onMinimize && <button type="button" className="bh-ghost" onClick={o.onMinimize}>Seguir explorando el Claustro</button>}
          </>}
          {o.etapa === 'final' && !sorpresa && <>
            <p className="bh-lead">Todos los profesores han reclamado su correspondencia.</p>
            <p className="bh-soft">El Ministerio de Magia confirma que el profesorado está preparado para recibir sus materiales mágicos.</p>
            <Contador n={o.reclamaron.length} total={o.total} />
          </>}
          {o.etapa === 'final' && sorpresa && <>
            {g ? (
              <div className="bh-prize" style={{ ['--hc' as any]: HOUSE[g.house].primary, ['--hs' as any]: HOUSE[g.house].secondary }}>
                <h2>¡El Ministerio tiene una última sorpresa!</h2>
                <div className="bh-winner">
                  <span className="bh-wpic"><Avatar p={o.profs.find(p => p.id === g.id)} size={92} /></span>
                  <span className="bh-wcrest"><Crest house={g.house} size={44} /></span>
                  <span className="bh-plus" aria-hidden="true">+{g.puntos}</span>
                </div>
                <p className="bh-wname">{g.name}</p>
                {o.yoId === g.id
                  ? <p className="bh-lead">Por ser quien primero respondió al llamado del búho, <b>conseguiste {g.puntos} puntos</b> para <b>{HOUSE[g.house].name}</b>. ¡Felicitaciones!</p>
                  : <p className="bh-lead">Por ser quien primero respondió al llamado del búho, <b>{g.name}</b> ha conseguido <b>{g.puntos} puntos</b> para <b>{HOUSE[g.house].name}</b>.</p>}
              </div>
            ) : <>
              <p className="bh-lead">Todos los profesores han reclamado su correspondencia.</p>
              <p className="bh-soft">El Ministerio de Magia confirma que el profesorado está preparado para recibir sus materiales mágicos.</p>
            </>}
            <button type="button" className={'bh-cta' + (listo ? ' on' : '')} onClick={o.onClose} disabled={!listo && !o.reduce}>{g && o.yoId === g.id ? 'Reclamar al Ministerio' : 'Volver al Claustro'}</button>
          </>}
        </section>
      </div>
    </div>
  );
}

/** Indicador discreto cuando el profesor minimiza la espera. */
export function BuhoPill({ n, total, onOpen }: { n: number; total: number; onOpen: () => void }) {
  return (
    <button type="button" className="bh-pill" onClick={onOpen} aria-label={`Llegada del búho: ${n} de ${total} profesores reclamaron. Abrir.`}>
      <OwlHead /><b>{n}/{total}</b>
    </button>
  );
}

/* ────────────────────────── Estado real ────────────────────────── */

const LS = (r: number) => `claustro-buho-${r}`;
const leerLS = (r: number) => { try { return JSON.parse(localStorage.getItem(LS(r)) || '{}'); } catch { return {}; } };
const guardarLS = (r: number, v: any) => { try { localStorage.setItem(LS(r), JSON.stringify({ ...leerLS(r), ...v })); } catch { } };

export function BuhoMinisterial({ code, profs, reduce }: { code: string; profs: Prof[]; reduce: boolean }) {
  const [v, setV] = useState<Vista>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [min, setMin] = useState(false);
  const [cerrado, setCerrado] = useState(false);   // tocó «Reclamar al Ministerio» en este dispositivo
  const offset = useRef(0);
  const vRef = useRef<Vista>();
  const carga = useRef<Promise<void> | null>(null);

  const aplicar = (x: Vista) => {
    offset.current = x.server_now - Date.now();
    vRef.current = x; setV(x);
    const ls = leerLS(x.ronda);
    setMin(!!ls.min); setCerrado(!!ls.visto);
    // Si el aviso de «visto» no llegó al servidor la vez pasada, se reintenta.
    if (ls.visto && x.fase === 'completada' && x.yo && !x.yo.visto) buhoPost(code, 'visto').catch(() => { });
  };
  const refrescar = () => {
    if (carga.current) return carga.current;
    carga.current = buhoGet(code).then(aplicar, () => { /* sin conexión: se reintenta en el próximo ciclo */ }).finally(() => { carga.current = null; });
    return carga.current;
  };

  // Primer pedido, al volver a la app y por aviso en tiempo real.
  useEffect(() => {
    refrescar();
    const vis = () => { if (document.visibilityState === 'visible') refrescar(); };
    document.addEventListener('visibilitychange', vis);
    addEventListener('online', vis);
    return () => { document.removeEventListener('visibilitychange', vis); removeEventListener('online', vis); };
  }, [code]);

  const fase = v?.fase;
  const visto = !!(v?.yo?.visto || cerrado);
  const enVivo = fase === 'activa' || (fase === 'completada' && !visto);
  useEffect(() => {
    if (!enVivo) return;
    return escucharCambios(() => refrescar());
  }, [enVivo]);

  // Sondeo como alternativa: rápido durante la dinámica, lento el resto del tiempo.
  useEffect(() => {
    if (!v) return;
    const ms = enVivo ? 6000 : fase === 'programada' ? 5 * 60e3 : 2 * 60e3;
    const iv = setInterval(() => { if (document.visibilityState === 'visible') refrescar(); }, ms);
    // Justo a la hora de activación (según el reloj del servidor), aunque la página ya esté abierta.
    let t: number | undefined;
    if (fase === 'programada') {
      const falta = v.activa_at - (Date.now() + offset.current);
      if (falta > 0 && falta < 2 ** 31 - 1) t = window.setTimeout(refrescar, falta + 400);
    }
    return () => { clearInterval(iv); clearTimeout(t); };
  }, [fase, enVivo, v?.activa_at]);

  if (!v || !v.yo) return null;
  if (fase === 'activa' && !v.yo.incluido) return null;
  if (fase === 'completada' && (visto || (!v.yo.incluido && !v.yo.reclamado))) return null;
  if (fase !== 'activa' && fase !== 'completada') return null;

  const etapa: Etapa = fase === 'completada' ? 'final' : v.yo.reclamado ? 'espera' : 'llegada';
  const total = v.total || 0;
  const rec = v.reclamaron || [];

  if (etapa === 'espera' && min) return <BuhoPill n={rec.length} total={total} onOpen={() => { setMin(false); guardarLS(v.ronda, { min: false }); }} />;

  const reclamar = async () => {
    setBusy(true); setErr('');
    try { aplicar(await buhoPost(code, 'reclamar')); }
    catch (e: any) { setErr(e.message); refrescar(); }
    finally { setBusy(false); }
  };
  const cerrar = () => {
    guardarLS(v.ronda, { visto: true }); setCerrado(true);
    buhoPost(code, 'visto').catch(() => { /* queda guardado en este dispositivo; se reintenta en la próxima visita */ });
  };
  return (
    <BuhoOverlay etapa={etapa} total={total} reclamaron={rec} participantes={v.participantes || []} profs={profs} ganador={v.ganador} yoId={v.yo.id}
      busy={busy} error={err} reduce={reduce} onTap={reclamar}
      onMinimize={() => { setMin(true); guardarLS(v.ronda, { min: true }); }} onClose={cerrar} />
  );
}

