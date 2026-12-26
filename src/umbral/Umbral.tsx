import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EVENT_TIME, HOUSE, HouseId, Prof, seedProfs } from '../data';
import { Crest, HatArt, SvgDefs } from '../ui/art';
import { ProfFrame, ProfPic } from '../ui/avatar';
import { CopaDefs, Gem, HourglassRow, ORDEN } from '../copa/art';
import { applyPhotos, fetchPhotos, fetchPublic, mergeProfs, REMOTE } from '../remote';
import { Bono, Decision, Fase, PubProf, umbralGet, umbralPost, UmbralError, Vista } from './api';
import './umbral.css';

/* ─────────────────────────────────────────────────────────────
   El Umbral de Hogwarts
   /umbral?codigo=XXXX  → credencial personal (QR). El servidor decide la escena.
   /umbral?k=CLAVE      → pantalla para la TV (misma clave que el Gran Comedor).
   /umbral?demo=1       → demostración local con puntajes de ejemplo.
   Los totales de la Copa nunca se muestran acá: siguen bajo custodia hasta la Gran Final.
   ───────────────────────────────────────────────────────────── */

const FASES: { id: Fase; t: string }[] = [
  { id: 'bloqueada', t: 'Bloqueada por fecha' },
  { id: 'esperando', t: 'Esperando autorización' },
  { id: 'abierta', t: 'Abierta' },
  { id: 'casas', t: 'Casas seleccionadas' },
  { id: 'ruleta', t: 'Ruleta en ejecución' },
  { id: 'elegidos', t: 'Profesores seleccionados' },
  { id: 'decisiones', t: 'Esperando decisiones' },
  { id: 'validacion', t: 'Esperando validación' },
  { id: 'puntos', t: 'Puntos asignados' },
  { id: 'finalizada', t: 'Finalizada' },
];
export const FASE_T = Object.fromEntries(FASES.map((f, i) => [f.id, `${i + 1}. ${f.t}`])) as Record<Fase, string>;
const idx = (f: Fase) => FASES.findIndex(x => x.id === f);

const azar = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 2 ** 32; };
const sysReduce = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const userReduce = () => { try { return !!JSON.parse(localStorage.getItem('claustro-magico-v1') || '{}').reduce; } catch { return false; } };

/* ── Retratos: los reales si hay conexión (con las fotos que esta credencial puede ver), si no los del navegador ── */
function useProfes(code?: string) {
  const [profs, setProfs] = useState<Prof[]>(() => {
    try { const s = JSON.parse(localStorage.getItem('claustro-magico-v1') || ''); if (s?.profs?.length) return s.profs; } catch { /* nada */ }
    return seedProfs();
  });
  useEffect(() => {
    if (!REMOTE) return;
    let vivo = true;
    const cargar = async () => {
      try {
        const pub = mergeProfs(seedProfs(), await fetchPublic());
        let next = pub;
        try { const { fotos } = await fetchPhotos(code); next = applyPhotos(pub, fotos); } catch { /* sin fotos: siluetas */ }
        if (vivo) setProfs(next);
      } catch { /* sin conexión: quedan los del navegador */ }
    };
    cargar();
    const t = setInterval(cargar, 40 * 60e3);   // los links de las fotos vencen en 1 h
    return () => { vivo = false; clearInterval(t); };
  }, [code]);
  return profs;
}
/** Prof completo para dibujar (foto, silueta, marco); si no está en la lista usa los datos públicos. */
const perfil = (profs: Prof[], id: string, pub?: PubProf): Prof | undefined => {
  const p = profs.find(x => x.id === id);
  if (p) return pub ? { ...p, name: pub.name || p.name, label: pub.label || p.label, house: pub.house || p.house } : p;
  return pub ? { id, name: pub.name, label: pub.label, house: pub.house, status: 'confirmado', silhouette: 0, frame: 0, slot: 0, code: '' } : undefined;
};

/* ════════════════════════════════════════════════════════════
   Entrada: decide si es la demo o la ceremonia real
   ════════════════════════════════════════════════════════════ */
export function Umbral() {
  const q = new URLSearchParams(location.search);
  if (q.get('demo') !== null || !REMOTE) return <UmbralDemo />;
  return <UmbralReal />;
}

/* ── Ceremonia real ── */
function UmbralReal() {
  const q = new URLSearchParams(location.search);
  const k = q.get('k') || undefined;
  const code = useMemo(() => {
    const c = (q.get('codigo') || q.get('c') || '').trim();
    if (c) { try { localStorage.setItem('claustro-codigo', c); } catch { /* nada */ } return c; }
    if (k) return undefined;
    try { return localStorage.getItem('claustro-codigo') || undefined; } catch { return undefined; }
  }, []);
  const [v, setV] = useState<Vista>();
  const [err, setErr] = useState<string>();
  const [off, setOff] = useState(0);
  const [aviso, setAviso] = useState<string>();
  const primera = useRef(true);
  const profs = useProfes(code);
  const reduce = sysReduce() || userReduce();

  const [fallas, setFallas] = useState(0);   // seguidas: sin respuesta se vuelve a intentar solo, cada vez más espaciado
  const cargar = async () => {
    try {
      const j = await umbralGet(code, (k ? `?k=${encodeURIComponent(k)}` : '') + (primera.current ? '' : (k ? '&' : '?') + 'poll=1'));
      primera.current = false;
      if (j.server_now) setOff(j.server_now - Date.now());
      setV(j); setErr(undefined); setFallas(0);
    } catch (e: any) {
      const code = e instanceof UmbralError ? e.code : 'sin_conexion';
      // Sin conexión o con el servidor saturado queda la última escena; si todavía no hay ninguna, se avisa.
      if (code === 'credencial' || code === 'umbral_sin_configurar') setErr(code);
      else { if (!primera.current) setErr(undefined); else if (code !== 'sin_conexion') setErr(code); setFallas(n => n + 1); }
    }
  };
  useEffect(() => { cargar(); }, []);
  // Antes de la hora alcanza con mirar cada tanto; durante la ceremonia, cada 2 segundos.
  useEffect(() => {
    if (fallas) { const t = setTimeout(cargar, Math.min(20e3, 2000 * 2 ** fallas) * (0.75 + Math.random() / 2)); return () => clearTimeout(t); }
    if (!v) return;
    const falta = v.abre_at - (Date.now() + off);
    const ms = v.fase === 'bloqueada' ? Math.max(1000, Math.min(60e3, falta + 500)) : v.fase === 'finalizada' ? 20e3 : 2000;
    const t = setTimeout(cargar, ms);
    return () => clearTimeout(t);
  }, [v, fallas]);

  const decidir = async (_pid: string, d: Decision) => {
    setAviso(undefined);
    try { await umbralPost(code, { accion: 'decidir', decision: d }); await cargar(); }
    catch (e: any) { setAviso(e.message); }
  };

  if (err === 'credencial' || (!v && !code && !k && !err)) return <Marco><SinCredencial /></Marco>;
  if (err) return <Marco><section className="um-scene"><Sombrero modo="duerme" /><p className="um-lead">{err === 'umbral_sin_configurar' ? 'Las puertas del castillo todavía no fueron preparadas.' : 'El Sombrero no responde. Probá de nuevo en un momento.'}</p></section></Marco>;
  if (!v) return <Marco><section className="um-scene"><Sombrero modo="duerme" /><p className="um-soft">Leyendo tu credencial…</p></section></Marco>;
  return (
    <Marco fase={v.fase} reduce={reduce}>
      <Escena v={v} profs={profs} reduce={reduce} off={off}
        puedeDecidir={pid => !!v.yo && v.yo.id === pid}
        onDecidir={decidir} aviso={aviso} />
    </Marco>
  );
}

function SinCredencial() {
  return (
    <section className="um-scene">
      <Sombrero modo="duerme" />
      <p className="um-lead">Este umbral solo se abre con una credencial.</p>
      <p className="um-soft">Escaneá el código QR de tu credencial de profesor para continuar.</p>
    </section>
  );
}

function Marco({ children, fase = 'bloqueada', reduce = false, pie }: { children: React.ReactNode; fase?: Fase; reduce?: boolean; pie?: React.ReactNode }) {
  return (
    <div className={'um' + (reduce ? ' rm' : '') + ' um-' + fase}>
      <SvgDefs /><CopaDefs />
      <div className="um-sky" aria-hidden="true"><i /><i /><i /></div>
      <div className="um-mist" aria-hidden="true" />
      <main className={'um-stage' + (pie ? ' con-pie' : '')} key={fase}>
        <header className="um-head">
          <span className="um-kicker">Ceremonia del Umbral</span>
          <h1>El Umbral de Hogwarts</h1>
        </header>
        {children}
      </main>
      {pie}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════
   La escena: dibuja lo que dice la vista (real o de la demo)
   ════════════════════════════════════════════════════════════ */
export function Escena({ v, profs, reduce, off = 0, onInvocar, puedeDecidir, onDecidir, aviso, onRuletaFin }: {
  v: Vista; profs: Prof[]; reduce: boolean; off?: number;
  onInvocar?: () => void; puedeDecidir: (pid: string) => boolean; onDecidir: (pid: string, d: Decision) => void | Promise<void>; aviso?: string;
  onRuletaFin?: () => void;
}) {
  const pubs = Object.values(v.candidatos || {}).flat();
  const prof = (id: string) => perfil(profs, id, pubs.find(p => p.id === id));
  const elegidos = (v.elegidos || []).map(prof).filter(Boolean) as Prof[];
  // La ruleta solo se anima si queda tiempo; quien llega tarde ve directamente a los elegidos.
  const [ruletaVista, setRuletaVista] = useState(false);
  const [tarde] = useState(() => v.fase === 'ruleta' && (v.ruleta_resta ?? 0) < 8000);
  let fase = v.fase;
  if (fase === 'ruleta' && (ruletaVista || tarde)) fase = 'elegidos';
  switch (fase) {
    case 'bloqueada': return <Bloqueada to={v.abre_at} off={off} nombre={v.yo?.nombre} />;
    case 'esperando': return <Esperando />;
    case 'abierta': return <Abierta />;
    case 'casas': return <Casas casas={v.casas || []} desempate={!!v.desempate} salteadas={v.salteadas || []} onInvocar={onInvocar} />;
    case 'ruleta': return <Ruleta casas={v.casas || []} elegidos={v.elegidos || []} pool={c => (v.candidatos?.[c] || []).map(p => prof(p.id)!).filter(Boolean)} reduce={reduce} onFin={() => { setRuletaVista(true); onRuletaFin?.(); }} />;
    case 'elegidos': return <Revelacion elegidos={elegidos} />;
    case 'decisiones': case 'validacion': return <Pocion elegidos={elegidos} v={v} puedeDecidir={puedeDecidir} onDecidir={onDecidir} aviso={aviso} />;
    case 'puntos': return <Puntos bonos={v.bonos || []} casas={v.casas || []} prof={prof} reduce={reduce} />;
    case 'finalizada': return <Final elegidos={elegidos} casas={v.casas || []} bonos={v.bonos || []} />;
  }
  return null;
}

/* ── El Sombrero: dormido, despierto o hablando ── */
function Sombrero({ modo, size }: { modo: 'duerme' | 'despierto' | 'habla'; size?: 'sm' | 'lg' }) {
  return (
    <div className={'um-hat ' + modo + (size ? ' ' + size : '')}>
      <div className="um-halo" aria-hidden="true" />
      <HatArt talking={modo === 'habla'} />
      {modo === 'duerme' && <div className="um-zzz" aria-hidden="true"><span>z</span><span>z</span><span>Z</span></div>}
    </div>
  );
}

/** Texto que el Sombrero "dice" letra por letra; mientras habla, mueve la boca. */
function useHabla(lineas: string[], start = true, vel = 34) {
  const reduce = sysReduce() || userReduce();
  const [n, setN] = useState(0);
  const [c, setC] = useState(0);
  const total = lineas.length;
  useEffect(() => {
    if (!start || n >= total) return;
    const l = lineas[n];
    if (reduce) { const t = setTimeout(() => { setC(0); setN(n + 1); }, 900); return () => clearTimeout(t); }
    if (c < l.length) { const t = setTimeout(() => setC(c + 1), l[c] === '.' || l[c] === ',' ? vel * 5 : vel); return () => clearTimeout(t); }
    const t = setTimeout(() => { if (n + 1 < total) { setC(0); } setN(n + 1); }, 1500);
    return () => clearTimeout(t);
  }, [n, c, start]);
  const done = n >= total;
  const shown = lineas.slice(0, Math.min(n, total)).concat(done ? [] : [reduce ? lineas[n] : lineas[n].slice(0, c)]);
  return { shown, done, talking: !done && !reduce && start };
}

function Dialogo({ shown }: { shown: string[] }) {
  return (
    <div className="um-speech" aria-live="polite">
      {shown.map((l, i) => <p key={i} className={i === shown.length - 1 ? 'cur' : ''}>«{l}»</p>)}
    </div>
  );
}

/* ── 1 · Bloqueada por fecha ── */
function Bloqueada({ to, off, nombre }: { to: number; off: number; nombre?: string }) {
  return (
    <section className="um-scene">
      <Sombrero modo="duerme" />
      <Cuenta to={to} off={off} />
      <div className="um-cred">
        <span className="um-seal" aria-hidden="true">✦</span>
        {nombre && <p className="um-cred-n">Credencial de {nombre}</p>}
        <p className="um-lead">Tu credencial ha sido reconocida, profesor. Sin embargo, las puertas del castillo aún permanecen selladas.</p>
        <p className="um-soft">Conservá esta credencial. Será necesaria para superar la última prueba antes de ingresar al castillo.</p>
      </div>
    </section>
  );
}

function Cuenta({ to, off }: { to: number; off: number }) {
  const [now, setNow] = useState(Date.now() + off);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() + off), 1000); return () => clearInterval(t); }, [off]);
  const ms = Math.max(0, to - now);
  const u = [
    { n: Math.floor(ms / 864e5), t: 'días' },
    { n: Math.floor(ms / 36e5) % 24, t: 'horas' },
    { n: Math.floor(ms / 6e4) % 60, t: 'minutos' },
    { n: Math.floor(ms / 1e3) % 60, t: 'segundos' },
  ];
  const fecha = new Date(to).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', ' ·');
  return (
    <div className="um-cd" role="timer" aria-label={`Faltan ${u[0].n} días, ${u[1].n} horas y ${u[2].n} minutos`}>
      <p className="um-cd-t">Las puertas se abrirán en</p>
      <div className="um-cd-row">
        {u.map(x => <div key={x.t} className="um-cd-c"><b>{String(x.n).padStart(2, '0')}</b><span>{x.t}</span></div>)}
      </div>
      <p className="um-cd-date">{fecha.charAt(0).toUpperCase() + fecha.slice(1)} h</p>
    </div>
  );
}

/* ── 2 · Despierto, esperando a la Dirección ── */
function Esperando() {
  const h = useHabla(['Mmm... ya es la hora. Huelo a magia en el aire...', 'Pero ninguna puerta se abre sin la venia de la Dirección.']);
  return (
    <section className="um-scene">
      <Sombrero modo={h.talking ? 'habla' : 'despierto'} />
      <Dialogo shown={h.shown} />
      <div className="um-wait"><span className="um-dots"><i /><i /><i /></span>Esperando que la Dirección abra la ceremonia</div>
    </section>
  );
}

/* ── 3 · Abierta ── */
function Abierta() {
  const h = useHabla(['Bienvenidos al Umbral, profesores.', 'Antes de cruzar estas puertas, las casas deberán rendir cuentas...']);
  return (
    <section className="um-scene">
      <Sombrero modo={h.talking ? 'habla' : 'despierto'} />
      <Dialogo shown={h.shown} />
      <div className="um-wait"><span className="um-dots"><i /><i /><i /></span>La Dirección está por consultar los relojes de arena</div>
    </section>
  );
}

/* ── 4 · Casas elegidas (sin mostrar puntajes: siguen bajo custodia) ── */
function Casas({ casas, desempate, salteadas, onInvocar }: { casas: HouseId[]; desempate: boolean; salteadas: HouseId[]; onInvocar?: () => void }) {
  const h = useHabla(['Vaya, vaya... parece que algunas casas necesitan un pequeño empujón para recuperar su honor.', 'El destino ha decidido ofrecerles una última oportunidad.']);
  return (
    <section className="um-scene">
      <Sombrero modo={h.talking ? 'habla' : 'despierto'} size="sm" />
      <Dialogo shown={h.shown} />
      <div className="um-houses">
        {ORDEN.map(c => {
          const H = HOUSE[c]; const sel = casas.includes(c);
          return (
            <div key={c} className={'um-house' + (sel ? ' sel' : '')} style={{ ['--c' as any]: H.primary, ['--c2' as any]: H.secondary }}>
              <Crest house={c} size={sel ? 62 : 46} />
              <b>{H.name}</b>
              {sel && <em>Elegida por el destino</em>}
            </div>
          );
        })}
      </div>
      <p className="um-note">Los relojes de arena señalaron a las dos casas con menos puntos.{desempate ? ' Hubo empate: el destino desempató al azar.' : ''} Los totales siguen bajo custodia hasta la Gran Final.</p>
      {salteadas.length > 0 && <p className="um-note">{salteadas.map(c => HOUSE[c].name).join(' y ')} no tenía profesores presentes: el destino pasó a la casa siguiente.</p>}
      {onInvocar
        ? <button className={'um-btn' + (h.done ? ' ready' : '')} onClick={onInvocar}><span>Invocar al Sombrero</span></button>
        : <div className="um-wait"><span className="um-dots"><i /><i /><i /></span>La Dirección invocará al Sombrero</div>}
    </section>
  );
}

/* ── 5 · Ruleta ── */
function Ruleta({ casas, elegidos, pool, reduce, onFin }: { casas: HouseId[]; elegidos: string[]; pool: (c: HouseId) => Prof[]; reduce: boolean; onFin: () => void }) {
  const [listos, setListos] = useState(0);
  useEffect(() => { if (listos >= 2) { const t = setTimeout(onFin, reduce ? 600 : 1700); return () => clearTimeout(t); } }, [listos]);
  return (
    <section className="um-scene">
      <p className="um-lead center">El Sombrero busca entre los retratos...</p>
      <div className="um-reels">
        {casas.map((c, i) => (
          <Rodillo key={c} casa={c} pool={pool(c)} ganador={elegidos[i]} reduce={reduce} demora={i * 700} pasos={26 + i * 7} onStop={() => setListos(n => n + 1)} />
        ))}
      </div>
    </section>
  );
}
function Rodillo({ casa, pool, ganador, reduce, demora, pasos, onStop }: { casa: HouseId; pool: Prof[]; ganador: string; reduce: boolean; demora: number; pasos: number; onStop: () => void }) {
  const fin = Math.max(0, pool.findIndex(p => p.id === ganador));
  const L = Math.max(1, pool.length);
  // Arranca en el lugar justo para terminar, después de "pasos" saltos, en el retrato ya sorteado.
  const inicio = ((fin - pasos) % L + L * 100) % L;
  const [k, setK] = useState(reduce ? pasos : 0);
  const [stop, setStop] = useState(reduce);
  useEffect(() => {
    if (reduce) { onStop(); return; }
    let paso = 0; let t: number;
    const tick = () => {
      paso++; setK(paso);
      if (paso >= pasos) { setStop(true); onStop(); return; }
      const x = paso / pasos;
      t = window.setTimeout(tick, 55 + 520 * x * x * x);   // desacelera
    };
    t = window.setTimeout(tick, 400 + demora);
    return () => clearTimeout(t);
  }, []);
  const p = pool[(inicio + k) % L];
  const H = HOUSE[casa];
  return (
    <div className={'um-reel' + (stop ? ' stop' : '')} style={{ ['--c' as any]: H.primary, ['--c2' as any]: H.secondary }}>
      <div className="um-orb">
        <svg className="um-runes" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeWidth=".6" strokeDasharray="1 3.2" />
          <circle cx="50" cy="50" r="43.5" fill="none" stroke="currentColor" strokeWidth=".35" />
        </svg>
        <div className="um-port" key={k}><ProfPic p={p} alt={p?.name} /></div>
        {stop && <Chispas n={10} />}
      </div>
      <Crest house={casa} size={30} />
      <b className="um-rn">{stop ? p?.name : <span className="blur">{p?.name}</span>}</b>
      <span className="um-rh">{H.name}</span>
    </div>
  );
}

function Chispas({ n = 18 }: { n?: number }) {
  const s = useMemo(() => Array.from({ length: n }, () => ({ x: azar() * 100, y: azar() * 100, d: azar() * 1.6, z: 4 + azar() * 7 })), [n]);
  return <div className="um-sparks" aria-hidden="true">{s.map((v, i) => <i key={i} style={{ left: v.x + '%', top: v.y + '%', animationDelay: v.d + 's', width: v.z, height: v.z }} />)}</div>;
}

/* ── 6 · Revelación ── */
function Revelacion({ elegidos }: { elegidos: Prof[] }) {
  const h = useHabla(['¡El destino ha hablado! Dos profesores han sido convocados para recuperar la gloria de sus casas.']);
  return (
    <section className="um-scene">
      <Chispas n={26} />
      <div className="um-duo">
        {elegidos.map((p, i) => <Retrato key={p.id} p={p} i={i} />)}
      </div>
      <div className="um-reveal-hat">
        <Sombrero modo={h.talking ? 'habla' : 'despierto'} size="sm" />
        <Dialogo shown={h.shown} />
      </div>
    </section>
  );
}
function Retrato({ p, i, children }: { p: Prof; i: number; children?: React.ReactNode }) {
  const H = HOUSE[p.house];
  return (
    <figure className="um-pr" style={{ ['--c' as any]: H.primary, ['--c2' as any]: H.secondary, ['--ink' as any]: H.ink, animationDelay: i * .35 + 's' }}>
      <div className="um-pr-glow" aria-hidden="true" />
      <ProfFrame p={p} size="100%" />
      <figcaption>
        <b>{p.name}</b>
        <span>{p.label}</span>
        <span className="um-pr-h"><Crest house={p.house} size={20} /> {H.name}</span>
      </figcaption>
      {children}
    </figure>
  );
}

/* ── 7-8 · La Poción de la Redención ── */
function Pocion({ elegidos, v, puedeDecidir, onDecidir, aviso }: { elegidos: Prof[]; v: Vista; puedeDecidir: (pid: string) => boolean; onDecidir: (id: string, d: Decision) => void | Promise<void>; aviso?: string }) {
  const espera = v.fase === 'validacion';
  const [busy, setBusy] = useState<string>();
  const bA = v.bono_acepta ?? 20, bC = v.bono_cumple ?? 80;
  const elegir = async (id: string, d: Decision) => { setBusy(id); try { await onDecidir(id, d); } finally { setBusy(undefined); } };
  return (
    <section className="um-scene">
      <div className="um-potion-head">
        <PocionArt />
        <h2>La Poción de la Redención</h2>
      </div>
      <p className="um-lead">Dos casas han sido elegidas para recibir una última oportunidad. Sus representantes deberán decidir si aceptan beber la misteriosa poción preparada por la Dirección.</p>
      <p className="um-soft">La valentía será recompensada, pero la decisión es completamente suya.</p>
      <div className="um-duo small">
        {elegidos.map((p, i) => {
          const d = v.decisiones?.[p.id];
          return (
            <Retrato key={p.id} p={p} i={i}>
              {d ? (
                <div className={'um-dec ' + d}>{d === 'acepta' ? 'Aceptó el desafío' : 'Rechazó el desafío'}{espera && d === 'acepta' && <small>{v.cumplido?.[p.id] ? 'Desafío cumplido ✓' : 'Esperando validación de la Dirección'}</small>}</div>
              ) : puedeDecidir(p.id) ? (
                <div className="um-choose">
                  <button className="um-yes" disabled={!!busy} onClick={() => elegir(p.id, 'acepta')}>Acepto el desafío</button>
                  <button className="um-no" disabled={!!busy} onClick={() => elegir(p.id, 'rechaza')}>Rechazo el desafío</button>
                </div>
              ) : (
                <div className="um-dec pend"><span className="um-dots"><i /><i /><i /></span> Decidiendo…</div>
              )}
            </Retrato>
          );
        })}
      </div>
      {aviso && <p className="um-alert" role="alert">{aviso}</p>}
      <div className="um-rules">
        <p><Gem house="gryffindor" size={13} /> Aceptar: <b>+{bA}</b> para su casa. Cumplir el desafío: <b>+{bC}</b> más.</p>
        <p>Quien prefiera no beber puede cumplir una prueba equivalente que propondrá la Dirección, con el mismo puntaje.</p>
      </div>
    </section>
  );
}
function PocionArt() {
  return (
    <svg className="um-flask" viewBox="0 0 80 100" aria-hidden="true">
      <defs>
        <radialGradient id="umLiq" cx="50%" cy="40%" r="60%"><stop offset="0" stopColor="#c6f27a" /><stop offset=".6" stopColor="#4f9a3a" /><stop offset="1" stopColor="#1f4a1c" /></radialGradient>
      </defs>
      <path d="M31 6h18v4h-3v22l22 38c6 11-1 24-14 24H26c-13 0-20-13-14-24l22-38V10h-3z" fill="rgba(240,230,200,.12)" stroke="#d9b25f" strokeWidth="2" />
      <path d="M20 64h40l7 12c4 8-1 15-10 15H23c-9 0-14-7-10-15z" fill="url(#umLiq)" />
      <circle className="b1" cx="34" cy="76" r="2.6" fill="#e6ffb8" />
      <circle className="b2" cx="46" cy="80" r="1.8" fill="#e6ffb8" />
      <circle className="b3" cx="40" cy="72" r="1.4" fill="#e6ffb8" />
      <rect x="30" y="1" width="20" height="7" rx="2" fill="#7a4a22" />
    </svg>
  );
}

/* ── 9 · Puntos: entran a los relojes, que siguen tapados (Gran Final) ── */
function Puntos({ bonos, casas, prof, reduce }: { bonos: Bono[]; casas: HouseId[]; prof: (id: string) => Prof | undefined; reduce: boolean }) {
  const [paso, setPaso] = useState(reduce ? bonos.length : 0);
  useEffect(() => {
    if (paso >= bonos.length) return;
    const t = setTimeout(() => setPaso(paso + 1), paso === 0 ? 1200 : 2400);
    return () => clearTimeout(t);
  }, [paso, bonos.length]);
  const ult = paso > 0 ? bonos[paso - 1] : undefined;
  const suma = (c: HouseId) => bonos.slice(0, paso).filter(b => b.casa === c).reduce((a, b) => a + b.n, 0);
  return (
    <section className="um-scene">
      <h2 className="um-h2">La Copa recibe los puntos</h2>
      <div className="um-glasses">
        <HourglassRow casas={null} covered mini />
        {ult && <div className="um-pour" key={paso} style={{ left: `${(ORDEN.indexOf(ult.casa) + .5) * 25}%` }} aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => <span key={i} style={{ ['--i' as any]: i }}><Gem house={ult.casa} size={16} /></span>)}
        </div>}
      </div>
      <div className="um-gain">
        {casas.map(c => (
          <div key={c} className={'um-gain-c' + (ult?.casa === c ? ' on' : '')} style={{ ['--c' as any]: HOUSE[c].primary, ['--c2' as any]: HOUSE[c].secondary }}>
            <Crest house={c} size={34} />
            <b>+{suma(c)}</b>
            <span>{HOUSE[c].name}</span>
          </div>
        ))}
      </div>
      {ult && <div className="um-burst" key={'b' + paso}>
        <p><b>+{ult.n}</b> para {HOUSE[ult.casa].name} · {prof(ult.pid)?.name}: {ult.motivo.toLowerCase()}</p>
      </div>}
      {bonos.length === 0 && <p className="um-note">Ningún representante sumó puntos esta vez: las casas conservan los que tenían.</p>}
      <p className="um-note">Los totales siguen bajo custodia hasta la Gran Final.</p>
      <ul className="um-hist">
        {bonos.slice(0, paso).map((b, i) => <li key={i}><Gem house={b.casa} size={12} /> <b>+{b.n}</b> {HOUSE[b.casa].name} — {prof(b.pid)?.name} · {b.motivo}</li>)}
      </ul>
    </section>
  );
}

/* ── 10 · Finalizada ── */
function Final({ elegidos, casas, bonos }: { elegidos: Prof[]; casas: HouseId[]; bonos: Bono[] }) {
  const h = useHabla(['La deuda de honor ha sido saldada.', 'Crucen el umbral, profesores. El castillo los espera.']);
  return (
    <section className="um-scene">
      <div className="um-gate" aria-hidden="true"><span className="l" /><span className="r" /></div>
      <Sombrero modo={h.talking ? 'habla' : 'despierto'} size="sm" />
      <Dialogo shown={h.shown} />
      <div className="um-sum">
        {elegidos.map((p, i) => {
          const n = bonos.filter(b => b.pid === p.id).reduce((a, b) => a + b.n, 0);
          const c = casas[i] || p.house;
          return <p key={p.id}><Crest house={c} size={22} /> <b>{p.name}</b> · {n ? `+${n} para ${HOUSE[c].name}` : 'sin puntos extra'}</p>;
        })}
      </div>
      <p className="um-soft center">La ceremonia del Umbral ha finalizado.</p>
    </section>
  );
}

/* ════════════════════════════════════════════════════════════
   DEMOSTRACIÓN (solo en este navegador, puntajes de ejemplo)
   ════════════════════════════════════════════════════════════ */
type Escenario = 'ejemplo' | 'empate';
const PUNTAJES: Record<Escenario, Record<HouseId, number>> = {
  ejemplo: { gryffindor: 170, slytherin: 130, ravenclaw: 95, hufflepuff: 65 },
  empate: { gryffindor: 150, slytherin: 90, ravenclaw: 90, hufflepuff: 90 },
};
const BONO = { acepta: 20, cumple: 80 };
interface Demo {
  fase: Fase; escenario: Escenario; casas?: HouseId[]; desempate?: boolean; salteadas?: HouseId[];
  elegidos?: string[]; decisiones: Record<string, Decision>; cumplido: Record<string, boolean>;
}
const KEY = 'umbral-demo-v1';
const nuevo = (escenario: Escenario = 'ejemplo'): Demo => ({ fase: 'bloqueada', escenario, decisiones: {}, cumplido: {} });
function cargarDemo(): Demo { try { const j = JSON.parse(localStorage.getItem(KEY) || ''); if (j && j.fase) return j; } catch { /* nada */ } return nuevo(); }
const esHonorario = (p: Prof) => /^jazm/i.test(p.name.trim());
const disponibles = (profs: Prof[], h: HouseId) => profs.filter(p => p.house === h && !p.houseUnset && p.status !== 'rechazado' && !esHonorario(p));
function elegirCasas(pts: Record<HouseId, number>, profs: Prof[]) {
  const orden = ORDEN.map(h => ({ h, p: pts[h], r: azar() })).sort((a, b) => a.p - b.p || a.r - b.r);
  const casas = orden.filter(o => disponibles(profs, o.h).length > 0).slice(0, 2).map(o => o.h);
  const corte = orden[1].p;
  const desempate = orden.slice(0, 2).some(o => o.p === corte) && orden.slice(2).some(o => o.p === corte);
  return { casas, desempate, salteadas: orden.slice(0, 2).filter(o => !casas.includes(o.h)).map(o => o.h) };
}
function bonosDemo(d: Demo): Bono[] {
  const out: Bono[] = [];
  (d.elegidos || []).forEach((pid, i) => {
    const casa = d.casas![i];
    if (d.decisiones[pid] === 'acepta') {
      out.push({ pid, casa, n: BONO.acepta, motivo: 'Aceptó la Poción de la Redención' });
      if (d.cumplido[pid]) out.push({ pid, casa, n: BONO.cumple, motivo: 'Cumplió el desafío' });
    }
  });
  return out;
}

function UmbralDemo() {
  const [d, setD] = useState<Demo>(cargarDemo);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* nada */ } }, [d]);
  const profs = useProfes(REMOTE ? (localStorage.getItem('claustro-codigo') || undefined) : undefined);
  const reduce = sysReduce() || userReduce();
  const set = (p: Partial<Demo>) => setD(x => ({ ...x, ...p }));
  const sortear = (casas: HouseId[]) => casas.map(h => { const c = disponibles(profs, h); return c[Math.floor(azar() * c.length)].id; });

  /** Saltar a cualquier estado completando lo que falte (solo para probar la demo). */
  const ir = (f: Fase) => setD(x => {
    let y: Demo = { ...x, fase: f };
    if (idx(f) < idx('casas')) return { ...y, casas: undefined, elegidos: undefined, decisiones: {}, cumplido: {} };
    if (!y.casas) y = { ...y, ...elegirCasas(PUNTAJES[y.escenario], profs) };
    if (idx(f) < idx('ruleta')) return { ...y, elegidos: undefined, decisiones: {}, cumplido: {} };
    if (!y.elegidos) y.elegidos = sortear(y.casas!);
    if (idx(f) < idx('decisiones')) return { ...y, decisiones: {}, cumplido: {} };
    if (idx(f) >= idx('validacion')) y.elegidos!.forEach(id => { if (!y.decisiones[id]) y.decisiones = { ...y.decisiones, [id]: 'acepta' }; });
    if (idx(f) >= idx('puntos')) y.elegidos!.forEach(id => { if (y.decisiones[id] === 'acepta' && y.cumplido[id] === undefined) y.cumplido = { ...y.cumplido, [id]: true }; });
    return y;
  });

  const v: Vista = {
    fase: d.fase, abre_at: EVENT_TIME, casas: d.casas, desempate: d.desempate, salteadas: d.salteadas,
    candidatos: d.casas ? Object.fromEntries(d.casas.map(c => [c, disponibles(profs, c).map(p => ({ id: p.id, name: p.name, label: p.label, house: p.house }))])) : null,
    elegidos: d.elegidos, ruleta_resta: 14000, decisiones: d.decisiones, cumplido: d.cumplido,
    bonos: idx(d.fase) >= idx('puntos') ? bonosDemo(d) : [], bono_acepta: BONO.acepta, bono_cumple: BONO.cumple,
  };
  const elegidos = (d.elegidos || []).map(id => profs.find(p => p.id === id)).filter(Boolean) as Prof[];

  return (
    <Marco fase={d.fase} reduce={reduce} pie={
      <PanelDemo d={d} elegidos={elegidos} ir={ir}
        fecha={() => set({ fase: 'esperando' })}
        habilitar={() => set({ fase: 'abierta' })}
        iniciar={() => set({ fase: 'casas', ...elegirCasas(PUNTAJES[d.escenario], profs) })}
        pedir={() => set({ fase: 'decisiones' })}
        validar={() => set({ fase: 'validacion' })}
        cumplir={(id, val) => setD(x => ({ ...x, cumplido: { ...x.cumplido, [id]: val } }))}
        asignar={() => set({ fase: 'puntos' })}
        cerrar={() => set({ fase: 'finalizada' })}
        escenario={e => setD(nuevo(e))}
        reiniciar={() => setD(nuevo(d.escenario))} />
    }>
      <Escena v={v} profs={profs} reduce={reduce}
        onInvocar={() => set({ fase: 'ruleta', elegidos: d.elegidos || sortear(d.casas!) })}
        onRuletaFin={() => set({ fase: 'elegidos' })}
        puedeDecidir={() => true}
        onDecidir={(id, val) => setD(x => ({ ...x, decisiones: { ...x.decisiones, [id]: val } }))} />
    </Marco>
  );
}

function PanelDemo(props: {
  d: Demo; elegidos: Prof[]; ir: (f: Fase) => void;
  fecha: () => void; habilitar: () => void; iniciar: () => void; pedir: () => void; validar: () => void;
  cumplir: (id: string, v: boolean) => void; asignar: () => void; cerrar: () => void;
  escenario: (e: Escenario) => void; reiniciar: () => void;
}) {
  const { d, elegidos } = props;
  const [open, setOpen] = useState(true);
  const [seguro, setSeguro] = useState(false);
  const i = idx(d.fase);
  const decididos = elegidos.length > 0 && elegidos.every(p => d.decisiones[p.id]);
  let accion: React.ReactNode = null;
  switch (d.fase) {
    case 'bloqueada': accion = <button onClick={props.fecha}>Simular que ya son las 21:30 del 25/12</button>; break;
    case 'esperando': accion = <button onClick={props.habilitar}>Habilitar ceremonia</button>; break;
    case 'abierta': accion = <button onClick={props.iniciar}>Iniciar selección</button>; break;
    case 'casas': accion = <span>Tocá «Invocar al Sombrero» para girar la ruleta.</span>; break;
    case 'ruleta': accion = <span>La ruleta muestra el resultado ya sorteado…</span>; break;
    case 'elegidos': accion = <button onClick={props.pedir}>Pasar al desafío</button>; break;
    case 'decisiones': accion = decididos ? <button onClick={props.validar}>Registrar decisiones</button> : <span>Cada profesor elige en su retrato.</span>; break;
    case 'validacion': accion = <>
      {elegidos.filter(p => d.decisiones[p.id] === 'acepta').map(p => (
        <label key={p.id} className="um-chk"><input type="checkbox" checked={!!d.cumplido[p.id]} onChange={e => props.cumplir(p.id, e.target.checked)} /> {p.name} cumplió el desafío</label>
      ))}
      <button onClick={props.asignar}>Asignar puntos</button>
    </>; break;
    case 'puntos': accion = <button onClick={props.cerrar}>Cerrar ceremonia</button>; break;
    case 'finalizada': accion = <span>Ceremonia cerrada.</span>; break;
  }
  return (
    <aside className={'um-panel' + (open ? ' open' : '')}>
      <button className="um-panel-tab" onClick={() => setOpen(!open)} aria-expanded={open}>
        Demo · {i + 1}/10 · {FASES[i].t} <span>{open ? '▾' : '▴'}</span>
      </button>
      {open && <div className="um-panel-in">
        <div className="um-panel-act">{accion}</div>
        <div className="um-panel-row">
          <select value={d.fase} onChange={e => props.ir(e.target.value as Fase)} aria-label="Ir a un estado">
            {FASES.map((f, n) => <option key={f.id} value={f.id}>{n + 1}. {f.t}</option>)}
          </select>
          <select value={d.escenario} onChange={e => props.escenario(e.target.value as Escenario)} aria-label="Puntajes de ejemplo">
            <option value="ejemplo">Puntajes: ejemplo</option>
            <option value="empate">Puntajes: empate abajo</option>
          </select>
          {seguro
            ? <><button className="warn" onClick={() => { props.reiniciar(); setSeguro(false); }}>Sí, reiniciar</button><button onClick={() => setSeguro(false)}>No</button></>
            : <button onClick={() => setSeguro(true)}>Reiniciar</button>}
        </div>
        <p className="um-panel-note">Demo con puntajes de ejemplo: no toca la base ni la Copa real. Si recargás, sigue en el mismo estado.</p>
      </div>}
    </aside>
  );
}
