import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HatArt } from '../ui/art';
import { Capa, CandadoIcon, LegadoLogo, LgDefs, MisionArt, SlytherinCrest } from './art';
import { diaLargo, hora, legadoGet, LegadoError, legadoPost, MisionAbierta, MisionV, Vista } from './api';

/* ── Acceso: /legado/<alumno>?k=<llave>. La llave queda guardada en este celular y en la dirección. ── */
const ALUMNO = (location.pathname.match(/^\/legado\/([a-z]+)/i)?.[1] || '').toLowerCase();
const KEY = 'legado-clave-' + ALUMNO;
function tomarClave(): string | undefined {
  try {
    const u = new URL(location.href);
    const k = (u.searchParams.get('k') || '').trim();
    if (k) localStorage.setItem(KEY, k);
    const c = localStorage.getItem(KEY) || undefined;
    // La llave queda en la dirección: así «Agregar a inicio» guarda el enlace completo y la app instalada entra sola.
    if (c && u.searchParams.get('k') !== c) { u.searchParams.set('k', c); history.replaceState(null, '', u.pathname + u.search); }
    return c;
  } catch { return undefined; }
}

const reduceSys = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
/** «El profesor Gera» → «al profesor Gera»; «La profesora Vicky» → «a la profesora Vicky». */
const alProfe = (p: string) => p.replace(/^El /, 'al ').replace(/^La /, 'a la ');
const minus = (p: string) => p.replace(/^El /, 'el ').replace(/^La /, 'la ');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function LegadoApp() {
  const clave = useRef(ALUMNO ? tomarClave() : undefined);
  const [v, setV] = useState<Vista>();
  const [err, setErr] = useState<LegadoError>();
  const [notice, setNotice] = useState('');
  const skew = useRef(0);
  const reduce = reduceSys();
  const [paso, setPaso] = useState<'carta' | 'asistencia' | 'sombrero' | null>(null);
  const [recien, setRecien] = useState(false);   // acaba de terminar la bienvenida: festejo de la misión 1

  const aplicar = (x: Vista) => { skew.current = x.server_now - Date.now(); setV(x); setErr(undefined); };
  const cargar = async () => {
    if (!ALUMNO || !clave.current) return setErr(new LegadoError('credencial'));
    try { aplicar(await legadoGet(ALUMNO, clave.current)); }
    catch (e: any) { if (e.code !== 'sin_conexion' || !v) setErr(e); }
  };
  useEffect(() => {
    cargar();
    // Se actualiza solo: cada 20 s con la página a la vista y al volver a ella.
    const iv = setInterval(() => document.visibilityState === 'visible' && cargar(), 20000);
    const vis = () => document.visibilityState === 'visible' && cargar();
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, []);
  // Cuando llega la hora de la próxima misión, se revela sin recargar.
  useEffect(() => {
    if (!v) return;
    const now = Date.now() + skew.current;
    const prox = v.misiones.filter(m => m.bloqueada && m.revela_at > now).map(m => m.revela_at).sort((a, b) => a - b)[0];
    if (!prox || prox - now > 2 ** 31 - 1) return;
    const t = setTimeout(cargar, prox - now + 1500);
    return () => clearTimeout(t);
  }, [v]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 5000); return () => clearTimeout(t); }, [notice]);
  useEffect(() => { if (v && !v.bienvenida && paso === null) setPaso('carta'); }, [v]);
  useEffect(() => { window.scrollTo(0, 0); }, [paso]);

  if (err && !v) return <Mensaje titulo={err.code === 'credencial' ? 'Enlace sin llave' : 'Un pequeño contratiempo'} texto={err.message} onRetry={err.code === 'credencial' ? undefined : cargar} />;
  if (!v) return <main className="lg lg-cargando"><LgDefs /><LegadoLogo size={110} /><p className="lg-k">Abriendo las puertas del colegio…</p></main>;

  const post = async (accion: 'asistencia' | 'sombrero' | 'capa', extra?: Record<string, unknown>) => {
    try { const x = await legadoPost(ALUMNO, clave.current!, accion, extra); aplicar(x); return x; }
    catch (e: any) { setNotice(e.message); return undefined; }
  };

  let view: React.ReactNode;
  if (paso === 'carta') view = <Carta v={v} reduce={reduce} onNext={() => setPaso(v.asistencia ? 'sombrero' : 'asistencia')} />;
  else if (paso === 'asistencia') view = <Asistencia v={v} onOk={async () => { if (await post('asistencia')) setPaso('sombrero'); }} />;
  else if (paso === 'sombrero') view = <Sombrero reduce={reduce} onAnswer={async i => !!(await post('sombrero', { respuesta: i }))} onDone={() => { setPaso(null); setRecien(true); }} />;
  else view = <Inicio v={v} skew={skew.current} recien={recien} onRecienVisto={() => setRecien(false)} reduce={reduce} onReclamar={() => post('capa')} />;

  return (
    <>
      <LgDefs />
      <div key={paso || 'inicio'} className="lg-fade">{view}</div>
      {notice && <div className="lg-toast" role="status">{notice}</div>}
      {__APP_ENV__ === 'preview' && <div className="env-badge" aria-hidden="true">Versión de prueba</div>}
    </>
  );
}

function Mensaje({ titulo, texto, onRetry }: { titulo: string; texto: string; onRetry?: () => void }) {
  return (
    <main className="lg lg-centro">
      <LgDefs />
      <LegadoLogo size={100} />
      <section className="lg-perg">
        <h1>{titulo}</h1>
        <p>{texto}</p>
        {onRetry && <button className="lg-btn" onClick={onRetry}>Probar de nuevo</button>}
      </section>
    </main>
  );
}

/* ── 1. Bienvenida ── */
function Carta({ v, reduce, onNext }: { v: Vista; reduce: boolean; onNext: () => void }) {
  const [abierta, setAbierta] = useState(reduce);
  return (
    <main className="lg lg-centro">
      <LegadoLogo size={120} />
      {!abierta ? (
        <button className="lg-sobre" onClick={() => setAbierta(true)} aria-label="Abrir mi carta">
          <span className="lg-sobre-papel" />
          <span className="lg-sobre-sello">L</span>
          <span className="lg-sobre-para">Para {v.alumno.nombre}</span>
          <span className="lg-sobre-toca">Tocá para abrir tu carta</span>
        </button>
      ) : (
        <section className="lg-perg lg-carta">
          <p className="lg-k">Colegio de Magia · Carta de admisión</p>
          <h1>¡Bienvenido{v.alumno.id === 'emma' ? 'a' : ''}, {v.alumno.nombre}!</h1>
          <p>Tenemos el honor de informarte que fuiste admitid{v.alumno.id === 'emma' ? 'a' : 'o'} en <b>El Legado Mágico</b>.</p>
          <p>Durante esta semana vas a vivir seis misiones secretas junto {alProfe(v.alumno.profesor)}, de {v.alumno.materia}. Cada misión te dará puntos para desbloquear tu <b>capa mágica</b>.</p>
          <p className="lg-firma">Jazmín<br /><small>Directora del colegio</small></p>
          <button className="lg-btn" onClick={onNext}>Comenzar mi aventura</button>
        </section>
      )}
    </main>
  );
}

/* ── 2. Confirmar la ceremonia ── */
function Asistencia({ v, onOk }: { v: Vista; onOk: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <main className="lg lg-centro">
      <section className="lg-perg">
        <p className="lg-k">Ceremonia de admisión</p>
        <h1>{cap(diaLargo(v.ceremonia.at))}</h1>
        <p className="lg-grande">a las {hora(v.ceremonia.at)} h</p>
        <p>Ese día vas a recibir tu diploma de admisión. ¿Confirmás que vas a estar?</p>
        <button className="lg-btn" disabled={busy} onClick={async () => { setBusy(true); await onOk(); setBusy(false); }}>{busy ? 'Enviando lechuza…' : '¡Sí, voy a estar!'}</button>
      </section>
    </main>
  );
}

/* ── 3. El Sombrero Seleccionador (misma animación del Claustro) ── */
const PREGUNTA = '¿Qué es lo que más te gustaría aprender en un colegio de magia?';
const RESPUESTAS = ['Hechizos y encantamientos', 'Pociones misteriosas', 'Cuidar criaturas mágicas', 'Volar en escoba'];
const LINEAS = ['Mmm… qué mente tan curiosa…', 'Veo ingenio, astucia y muchas ganas de aventura…', '¡Ya sé cuál es tu casa!'];

function Sombrero({ reduce, onAnswer, onDone }: { reduce: boolean; onAnswer: (i: number) => Promise<boolean>; onDone: () => void }) {
  const [fase, setFase] = useState<'ask' | 'think' | 'reveal'>('ask');
  const [pick, setPick] = useState<number>();
  const [line, setLine] = useState(0);
  const [listo, setListo] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const elegir = (i: number) => {
    setPick(i); setListo(false); setFase('think');
    onAnswer(i).then(ok => {
      if (!ok) { timers.current.forEach(clearTimeout); timers.current = []; setPick(undefined); setFase('ask'); }
      setListo(true);
    });
    const step = reduce ? 500 : 1400;
    LINEAS.forEach((_, k) => timers.current.push(window.setTimeout(() => setLine(k), step * k)));
    timers.current.push(window.setTimeout(() => setFase('reveal'), step * LINEAS.length + 300));
  };
  if (fase === 'reveal' && listo) return (
    <main className="reveal lg-reveal" style={{ ['--hp' as any]: '#1f5c3f', ['--hs' as any]: '#e2c27a', ['--hi' as any]: '#f3ecd8' }}>
      <div className="rv-wash" aria-hidden="true" />
      <Particulas n={reduce ? 0 : 26} />
      <div className="rv-in">
        <p className="rv-k">El Sombrero ha decidido</p>
        <div className="rv-crest"><SlytherinCrest size={150} /></div>
        <h1 className="rv-name">¡Slytherin!</h1>
        <p className="rv-trait">Astucia · Ingenio · Determinación</p>
        <p className="rv-text">Los magos de Slytherin son ingeniosos y decididos: siempre encuentran la manera de cumplir sus sueños.</p>
        <button className="btn rv-btn" onClick={onDone}>Entrar a El Legado Mágico</button>
      </div>
    </main>
  );
  return (
    <main className={'sorting lg-sorting' + (fase !== 'ask' ? ' thinking' : '')}>
      <div className="candles" aria-hidden="true"><i /><i /><i /></div>
      <div className="hat-wrap"><HatArt talking={fase !== 'ask'} /></div>
      {fase === 'ask' ? (
        <section className="hat-ask">
          <p className="hat-k">El Sombrero Seleccionador</p>
          <h1 className="hat-q">{PREGUNTA}</h1>
          <div className="hat-opts">
            {RESPUESTAS.map((a, i) => <button key={i} className={'slip' + (pick === i ? ' on' : '')} onClick={() => elegir(i)}>{a}</button>)}
          </div>
        </section>
      ) : (
        <section className="hat-think" aria-live="polite"><p key={line} className="hat-line">{LINEAS[line]}</p></section>
      )}
    </main>
  );
}

function Particulas({ n }: { n: number }) {
  const ps = useMemo(() => Array.from({ length: n }, (_, i) => ({ l: Math.random() * 100, d: Math.random() * 3, s: 4 + Math.random() * 7, t: 3 + Math.random() * 3, k: i })), [n]);
  return <div className="lg-parts" aria-hidden="true">{ps.map(p => <i key={p.k} style={{ left: p.l + '%', width: p.s, height: p.s, animationDelay: p.d + 's', animationDuration: p.t + 's' }} />)}</div>;
}

/* ── Pantalla principal ── */
function useAhora(skew: number) {
  const [t, setT] = useState(() => Date.now() + skew);
  useEffect(() => { const iv = setInterval(() => setT(Date.now() + skew), 1000); setT(Date.now() + skew); return () => clearInterval(iv); }, [skew]);
  return t;
}

function Inicio({ v, skew, recien, onRecienVisto, reduce, onReclamar }: { v: Vista; skew: number; recien: boolean; onRecienVisto: () => void; reduce: boolean; onReclamar: () => Promise<unknown> }) {
  const ahora = useAhora(skew);
  const llego = ahora >= v.ceremonia.at;
  const [verCapa, setVerCapa] = useState(false);
  const revelar = v.capa.desbloqueada && !v.capa.reclamada;
  useEffect(() => { if (recien) { const t = setTimeout(onRecienVisto, 7000); return () => clearTimeout(t); } }, [recien]);
  const pct = Math.max(0, Math.min(100, Math.round((v.puntos / v.total) * 100)));
  return (
    <main className="lg lg-inicio">
      <header className="lg-head">
        <LegadoLogo size={76} />
        <div className="lg-alumno">
          <SlytherinCrest size={64} />
          <div>
            <p className="lg-k">Alumn{v.alumno.id === 'emma' ? 'a' : 'o'} de Slytherin</p>
            <h1>{v.alumno.nombre}</h1>
            <p className="lg-sub">Te acompaña {minus(v.alumno.profesor)}, de {v.alumno.materia}.</p>
          </div>
        </div>
      </header>

      {recien && (
        <div className="lg-logro" role="status">
          <b>¡Misión 1 completada!</b><span>Ganaste tus primeros 10 puntos.</span>
        </div>
      )}

      {llego ? (
        <section className="lg-card lg-granDia">
          <p className="lg-k">Domingo 27 de diciembre</p>
          <h2>¡El gran día ha llegado!</h2>
          <p>Las puertas de El Legado Mágico están abiertas.</p>
          <p>Hoy comienza una nueva aventura. Recordá que, sin importar a qué colegio vayas, siempre tendrás un lugar en esta escuela de magia.</p>
        </section>
      ) : <Cuenta ahora={ahora} at={v.ceremonia.at} />}

      <GuardarApp />

      <section className={'lg-card lg-capaCard' + (v.capa.reclamada ? ' on' : '')}>
        <h2>Tu capa mágica</h2>
        <div className="lg-capaFig"><Capa abierta={v.capa.desbloqueada} /></div>
        <div className="lg-barra" role="progressbar" aria-valuemin={0} aria-valuemax={v.total} aria-valuenow={v.puntos} aria-label="Puntos"><i style={{ width: pct + '%' }} /></div>
        <p className="lg-pts"><b>{v.puntos}</b> / {v.total} puntos</p>
        {v.capa.reclamada ? <p>¡Capa obtenida! {cap(minus(v.alumno.profesor))} te la entrega para la ceremonia.</p>
          : v.capa.desbloqueada ? <button className="lg-btn" onClick={() => setVerCapa(true)}>Ver mi capa</button>
            : <p>Completá tus misiones para desbloquearla.</p>}
      </section>

      <section className="lg-misiones" aria-labelledby="lg-mt">
        <h2 id="lg-mt">Tus seis misiones</h2>
        <ol>{v.misiones.map(m => <li key={m.n}><MisionCard m={m} /></li>)}</ol>
      </section>

      <section className="lg-card lg-ceremonia">
        <p className="lg-k">Ceremonia de admisión</p>
        <h2>{cap(diaLargo(v.ceremonia.at))} · {hora(v.ceremonia.at)} h</h2>
        {v.ceremonia.lugar && <p className="lg-lugar">{v.ceremonia.lugar}</p>}
        {v.ceremonia.info && <p>{v.ceremonia.info}</p>}
        <ul className="lg-traer"><li>Tu capa mágica</li><li>Tu kit escolar</li></ul>
      </section>
      <footer className="lg-pie">El Legado Mágico · Colegio de magia</footer>

      {(revelar || verCapa) && <RevelarCapa v={v} reduce={reduce} reclamada={v.capa.reclamada} onClose={async () => { if (!v.capa.reclamada) await onReclamar(); setVerCapa(false); }} />}
    </main>
  );
}

function Cuenta({ ahora, at }: { ahora: number; at: number }) {
  const s = Math.max(0, Math.floor((at - ahora) / 1000));
  const u = [[Math.floor(s / 86400), 'días'], [Math.floor(s / 3600) % 24, 'horas'], [Math.floor(s / 60) % 60, 'min'], [s % 60, 'seg']] as const;
  return (
    <section className="lg-card lg-cuenta" aria-label="Cuenta regresiva para la ceremonia">
      <p className="lg-k">Faltan para la ceremonia de admisión</p>
      <div className="lg-reloj">{u.map(([n, l]) => <div key={l}><b>{String(n).padStart(2, '0')}</b><span>{l}</span></div>)}</div>
      <p className="lg-sub">{cap(diaLargo(at))} · {hora(at)} h</p>
    </section>
  );
}

function Parrafos({ t }: { t: string }) {
  const lines = t.split('\n').map(l => l.trim()).filter(Boolean);
  const out: React.ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => { if (bullets.length) out.push(<ul key={'u' + out.length}>{bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>); bullets = []; };
  lines.forEach(l => { if (/^[•\-*]\s*/.test(l)) bullets.push(l.replace(/^[•\-*]\s*/, '')); else { flush(); out.push(<p key={'p' + out.length}>{l}</p>); } });
  flush();
  return <>{out}</>;
}

function MisionCard({ m }: { m: MisionV }) {
  const dia = cap(diaLargo(m.revela_at));
  if (m.bloqueada) return (
    <article className="lg-mision bloqueada">
      <div className="lg-candado"><CandadoIcon size={30} /></div>
      <div>
        <h3>Misión secreta {m.n}</h3>
        <p className="lg-sub">Se revela el {diaLargo(m.revela_at)} a las {hora(m.revela_at)} h</p>
      </div>
    </article>
  );
  return <MisionAbiertaCard m={m} dia={dia} />;
}
function MisionAbiertaCard({ m, dia }: { m: MisionAbierta; dia: string }) {
  const [imgMal, setImgMal] = useState(false);
  return (
    <article className={'lg-mision' + (m.completada ? ' hecha' : '')}>
      <div className="lg-mimg">{m.imagen && !imgMal ? <img src={m.imagen} alt="" onError={() => setImgMal(true)} /> : <MisionArt n={m.n} />}
        {m.completada && <span className="lg-sello" aria-hidden="true">✓</span>}</div>
      <div className="lg-mbody">
        <p className="lg-k">Misión {m.n} · {dia}</p>
        <h3>{m.titulo}</h3>
        <div className="lg-mtexto"><Parrafos t={m.texto} /></div>
        <p className={'lg-estado' + (m.completada ? ' ok' : '')}>{m.completada ? `Completada · +${m.puntos} puntos` : `Recompensa: ${m.puntos} puntos`}</p>
      </div>
    </article>
  );
}

function RevelarCapa({ v, reduce, reclamada, onClose }: { v: Vista; reduce: boolean; reclamada: boolean; onClose: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const quien = v.alumno.id === 'emma' ? 'La profesora Vicky' : v.alumno.id === 'gero' ? 'El profesor Gera' : v.alumno.profesor;
  return createPortal(
    <div className="lg-capaOv" role="dialog" aria-modal="true" aria-labelledby="lg-capa-t">
      <Particulas n={reduce ? 0 : 40} />
      <div className="lg-capaIn">
        <div className="lg-capaGrande"><Capa abierta /></div>
        <h2 id="lg-capa-t">¡Lo conseguiste!</h2>
        <p>Has demostrado que poseés las habilidades necesarias para comenzar tu aventura en El Legado Mágico.</p>
        <p>Tu capa oficial ha sido desbloqueada. Buscá a tu profesor acompañante para recibirla y prepararte para la ceremonia de mañana.</p>
        <p className="lg-quien">{quien} tiene una recompensa especial para vos.</p>
        <button className="lg-btn oro" disabled={busy} onClick={async () => { setBusy(true); await onClose(); setBusy(false); }}>{reclamada ? 'Cerrar' : busy ? 'Reclamando…' : 'Reclamar mi capa'}</button>
      </div>
    </div>, document.body);
}

/* ── Guardar como app ── */
declare global { interface Window { __lgPrompt?: any } }
const esIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
const instalada = () => { try { return matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true || localStorage.getItem('legado-instalada') === '1'; } catch { return false; } };

function GuardarApp() {
  const [oculto, setOculto] = useState(instalada);
  const [ayuda, setAyuda] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    const p = () => setTick(t => t + 1);
    const ok = () => { try { localStorage.setItem('legado-instalada', '1'); } catch { } setOculto(true); };
    addEventListener('legado-prompt', p); addEventListener('appinstalled', ok);
    return () => { removeEventListener('legado-prompt', p); removeEventListener('appinstalled', ok); };
  }, []);
  if (oculto) return null;
  const guardar = async () => {
    const pr = window.__lgPrompt;
    if (pr && !esIOS()) {
      try { pr.prompt(); const r = await pr.userChoice; window.__lgPrompt = undefined; if (r?.outcome === 'accepted') { try { localStorage.setItem('legado-instalada', '1'); } catch { } setOculto(true); } return; }
      catch { /* sigue con las instrucciones */ }
    }
    setAyuda(true);
  };
  const ios = esIOS();
  const otroNav = ios && /CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
  return (
    <section className="lg-card lg-app">
      <div className="lg-appIco" aria-hidden="true"><LegadoLogo size={52} nombre={false} /></div>
      <div>
        <h2>Guardar como app</h2>
        <p>Llevá la magia con vos. Guardá El Legado Mágico en tu pantalla de inicio para acceder a tus próximas misiones.</p>
        <button className="lg-btn" onClick={guardar}>Guardar como app</button>
      </div>
      {ayuda && createPortal(
        <div className="lg-sheet" role="dialog" aria-modal="true" aria-labelledby="lg-app-t" onClick={e => e.target === e.currentTarget && setAyuda(false)}>
          <div className="lg-sheetIn">
            <h2 id="lg-app-t">Guardar El Legado Mágico</h2>
            {ios ? (
              <ol>
                {otroNav && <li>Abrí este mismo enlace en <b>Safari</b>.</li>}
                <li>Tocá el botón <b>Compartir</b> <span className="lg-share" aria-hidden="true">⬆︎</span> (abajo en el iPhone, arriba en el iPad).</li>
                <li>Bajá y elegí <b>Agregar a inicio</b>.</li>
                <li>Tocá <b>Agregar</b>. ¡Listo! El escudo del Legado queda en tu pantalla.</li>
              </ol>
            ) : (
              <ol>
                <li>Tocá el menú <b>⋮</b> del navegador (arriba a la derecha).</li>
                <li>Elegí <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.</li>
                <li>Confirmá con <b>Instalar</b> o <b>Agregar</b>.</li>
              </ol>
            )}
            <p className="lg-sub">Tu llave secreta queda guardada: al abrir la app entrás directo a tus misiones.</p>
            <button className="lg-btn" onClick={() => setAyuda(false)}>Entendido</button>
          </div>
        </div>, document.body)}
    </section>
  );
}
