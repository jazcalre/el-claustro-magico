import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EVENT_TIME, HOUSE, HouseId, Prof, seedProfs } from '../data';
import { Crest, HatArt, SvgDefs } from '../ui/art';
import { ProfFrame, ProfPic } from '../ui/avatar';
import { CopaDefs, Gem, HourglassRow, ORDEN, useCountUp } from '../copa/art';
import { applyPhotos, fetchPhotos, fetchPublic, mergeProfs, REMOTE } from '../remote';
import './umbral.css';

/* ─────────────────────────────────────────────────────────────
   El Umbral de Hogwarts · DEMOSTRACIÓN VISUAL
   Todo corre en este navegador con datos de ejemplo: no escribe en la base
   ni suma puntos reales a la Copa. La lógica de selección es la real:
   las dos casas con menos puntos (desempate al azar) y un profesor por casa.
   ───────────────────────────────────────────────────────────── */

type Fase = 'bloqueada' | 'esperando' | 'abierta' | 'casas' | 'ruleta' | 'elegidos' | 'decisiones' | 'validacion' | 'puntos' | 'finalizada';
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
const idx = (f: Fase) => FASES.findIndex(x => x.id === f);

type Decision = 'acepta' | 'rechaza';
type Escenario = 'ejemplo' | 'empate';
const PUNTAJES: Record<Escenario, Record<HouseId, number>> = {
  ejemplo: { gryffindor: 170, slytherin: 130, ravenclaw: 95, hufflepuff: 65 },
  empate: { gryffindor: 150, slytherin: 90, ravenclaw: 90, hufflepuff: 90 },
};
const BONO = { acepta: 20, cumple: 80 };

interface Demo {
  fase: Fase;
  escenario: Escenario;
  casas?: HouseId[];          // congeladas al iniciar la selección
  desempate?: boolean;
  elegidos?: string[];        // un id por casa, mismo orden que casas
  decisiones: Record<string, Decision>;
  cumplido: Record<string, boolean>;
}
const KEY = 'umbral-demo-v1';
const nuevo = (escenario: Escenario = 'ejemplo'): Demo => ({ fase: 'bloqueada', escenario, decisiones: {}, cumplido: {} });
function cargar(): Demo { try { const j = JSON.parse(localStorage.getItem(KEY) || ''); if (j && j.fase) return j; } catch { /* nada */ } return nuevo(); }

const azar = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 2 ** 32; };
const esHonorario = (p: Prof) => /^jazm/i.test(p.name.trim());
const disponibles = (profs: Prof[], h: HouseId) => profs.filter(p => p.house === h && !p.houseUnset && p.status !== 'rechazado' && !esHonorario(p));

/** Las dos casas con menos puntos; empates resueltos al azar. Avisa si alguna no tiene profesores. */
function elegirCasas(pts: Record<HouseId, number>, profs: Prof[]) {
  const orden = ORDEN.map(h => ({ h, p: pts[h], r: azar() })).sort((a, b) => a.p - b.p || a.r - b.r);
  const conProfes = orden.filter(o => disponibles(profs, o.h).length > 0);
  const casas = conProfes.slice(0, 2).map(o => o.h);
  const corte = orden[1].p;
  const desempate = orden.filter(o => o.p === corte).length > 1 && orden.slice(2).some(o => o.p === corte);
  const salteadas = orden.slice(0, 2).filter(o => !casas.includes(o.h)).map(o => o.h);
  return { casas, desempate, salteadas };
}

function puntosDe(d: Demo) {
  const pts = { ...PUNTAJES[d.escenario] };
  const bonos: { pid: string; casa: HouseId; n: number; motivo: string }[] = [];
  (d.elegidos || []).forEach((pid, i) => {
    const casa = d.casas![i];
    if (d.decisiones[pid] === 'acepta') {
      bonos.push({ pid, casa, n: BONO.acepta, motivo: 'Aceptó la Poción de la Redención' });
      if (d.cumplido[pid]) bonos.push({ pid, casa, n: BONO.cumple, motivo: 'Cumplió el desafío' });
    }
  });
  return { base: pts, bonos };
}

const sysReduce = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/* ── Datos de los profesores: los reales si hay conexión, si no los de este navegador ── */
function useProfes() {
  const [profs, setProfs] = useState<Prof[]>(() => {
    try { const s = JSON.parse(localStorage.getItem('claustro-magico-v1') || ''); if (s?.profs?.length) return s.profs; } catch { /* nada */ }
    return seedProfs();
  });
  useEffect(() => {
    if (!REMOTE) return;
    (async () => {
      try {
        const pub = mergeProfs(seedProfs(), await fetchPublic());
        let next = pub;
        try { const { fotos } = await fetchPhotos(localStorage.getItem('claustro-codigo') || undefined); next = applyPhotos(pub, fotos); } catch { /* sin fotos: siluetas */ }
        setProfs(next);
      } catch { /* sin conexión: quedan los del navegador */ }
    })();
  }, []);
  return profs;
}

/* ════════════════════════════════════════════════════════════ */
export function Umbral() {
  const [d, setD] = useState<Demo>(cargar);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* nada */ } }, [d]);
  const profs = useProfes();
  const reduce = sysReduce() || (() => { try { return JSON.parse(localStorage.getItem('claustro-magico-v1') || '{}').reduce; } catch { return false; } })();
  const byId = (id?: string) => profs.find(p => p.id === id);
  const [aviso, setAviso] = useState<string>();

  const set = (p: Partial<Demo>) => setD(x => ({ ...x, ...p }));
  const iniciarSeleccion = (base = d) => {
    const r = elegirCasas(PUNTAJES[base.escenario], profs);
    setAviso(r.salteadas.length ? `Atención: ${r.salteadas.map(h => HOUSE[h].name).join(' y ')} no tiene profesores disponibles; pasa a la casa siguiente.` : undefined);
    return { casas: r.casas, desempate: r.desempate };
  };
  // El sorteo se hace UNA vez y se guarda; la ruleta solo lo representa.
  const sortear = (casas: HouseId[]) => casas.map(h => { const c = disponibles(profs, h); return c[Math.floor(azar() * c.length)].id; });

  /** Saltar a cualquier estado completando lo que falte (solo para probar la demo). */
  const ir = (f: Fase) => setD(x => {
    let y: Demo = { ...x, fase: f };
    if (idx(f) >= idx('casas') && !y.casas) y = { ...y, ...iniciarSeleccion(y) };
    if (idx(f) < idx('casas')) y = { ...y, casas: undefined, elegidos: undefined, decisiones: {}, cumplido: {} };
    if (idx(f) >= idx('elegidos') && !y.elegidos && y.casas) y.elegidos = sortear(y.casas);
    if (f === 'ruleta' && !y.elegidos && y.casas) y.elegidos = sortear(y.casas);
    if (idx(f) < idx('ruleta')) y = { ...y, elegidos: undefined, decisiones: {}, cumplido: {} };
    if (idx(f) >= idx('validacion') && y.elegidos) y.elegidos.forEach(id => { if (!y.decisiones[id]) y.decisiones = { ...y.decisiones, [id]: 'acepta' }; });
    if (idx(f) < idx('validacion')) y.cumplido = {};
    if (idx(f) >= idx('puntos') && y.elegidos) y.elegidos.forEach(id => { if (y.decisiones[id] === 'acepta' && y.cumplido[id] === undefined) y.cumplido = { ...y.cumplido, [id]: true }; });
    return y;
  });

  const elegidos = (d.elegidos || []).map(byId).filter(Boolean) as Prof[];
  const fase = d.fase;

  return (
    <div className={'um' + (reduce ? ' rm' : '') + ' um-' + fase}>
      <SvgDefs /><CopaDefs />
      <div className="um-sky" aria-hidden="true"><i /><i /><i /></div>
      <div className="um-mist" aria-hidden="true" />
      <main className="um-stage" key={fase}>
        <header className="um-head">
          <span className="um-kicker">Ceremonia del Umbral</span>
          <h1>El Umbral de Hogwarts</h1>
        </header>

        {fase === 'bloqueada' && <Bloqueada />}
        {fase === 'esperando' && <Esperando />}
        {fase === 'abierta' && <Abierta />}
        {fase === 'casas' && d.casas && <Casas d={d} aviso={aviso} onInvocar={() => set({ fase: 'ruleta', elegidos: d.elegidos || sortear(d.casas!) })} />}
        {fase === 'ruleta' && d.casas && d.elegidos && <Ruleta casas={d.casas} elegidos={d.elegidos} profs={profs} reduce={reduce} onFin={() => set({ fase: 'elegidos' })} />}
        {fase === 'elegidos' && <Revelacion elegidos={elegidos} />}
        {(fase === 'decisiones' || fase === 'validacion') && <Pocion elegidos={elegidos} d={d} onDecide={(id, v) => setD(x => ({ ...x, decisiones: { ...x.decisiones, [id]: v } }))} />}
        {fase === 'puntos' && <Puntos d={d} profs={profs} reduce={reduce} />}
        {fase === 'finalizada' && <Final d={d} profs={profs} />}
      </main>

      <PanelDemo d={d} elegidos={elegidos} ir={ir}
        habilitar={() => set({ fase: 'abierta' })}
        fecha={() => set({ fase: 'esperando' })}
        iniciar={() => set({ fase: 'casas', ...iniciarSeleccion() })}
        pedir={() => set({ fase: 'decisiones' })}
        validar={() => set({ fase: 'validacion' })}
        cumplir={(id, v) => setD(x => ({ ...x, cumplido: { ...x.cumplido, [id]: v } }))}
        asignar={() => set({ fase: 'puntos' })}
        cerrar={() => set({ fase: 'finalizada' })}
        escenario={e => { setAviso(undefined); setD(nuevo(e)); }}
        reiniciar={() => { setAviso(undefined); setD(nuevo(d.escenario)); }} />
    </div>
  );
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
  const reduce = sysReduce();
  const [n, setN] = useState(0);      // línea actual
  const [c, setC] = useState(0);      // letras mostradas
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
function Bloqueada() {
  return (
    <section className="um-scene">
      <Sombrero modo="duerme" />
      <Cuenta to={EVENT_TIME} />
      <div className="um-cred">
        <span className="um-seal" aria-hidden="true">✦</span>
        <p className="um-lead">Tu credencial ha sido reconocida, profesor. Sin embargo, las puertas del castillo aún permanecen selladas.</p>
        <p className="um-soft">Conservá esta credencial. Será necesaria para superar la última prueba antes de ingresar al castillo.</p>
      </div>
    </section>
  );
}

function Cuenta({ to }: { to: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const ms = Math.max(0, to - now);
  const u = [
    { n: Math.floor(ms / 864e5), t: 'días' },
    { n: Math.floor(ms / 36e5) % 24, t: 'horas' },
    { n: Math.floor(ms / 6e4) % 60, t: 'minutos' },
    { n: Math.floor(ms / 1e3) % 60, t: 'segundos' },
  ];
  return (
    <div className="um-cd" role="timer" aria-label={`Faltan ${u[0].n} días, ${u[1].n} horas y ${u[2].n} minutos`}>
      <p className="um-cd-t">Las puertas se abrirán en</p>
      <div className="um-cd-row">
        {u.map(x => <div key={x.t} className="um-cd-c"><b>{String(x.n).padStart(2, '0')}</b><span>{x.t}</span></div>)}
      </div>
      <p className="um-cd-date">Viernes 25 de diciembre · 21:30</p>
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

/* ── 4 · Clasificación y casas elegidas ── */
function Casas({ d, aviso, onInvocar }: { d: Demo; aviso?: string; onInvocar: () => void }) {
  const pts = PUNTAJES[d.escenario];
  const h = useHabla(['Vaya, vaya... parece que algunas casas necesitan un pequeño empujón para recuperar su honor.', 'El destino ha decidido ofrecerles una última oportunidad.']);
  const orden = [...ORDEN].sort((a, b) => pts[b] - pts[a]);
  return (
    <section className="um-scene">
      <Sombrero modo={h.talking ? 'habla' : 'despierto'} size="sm" />
      <Dialogo shown={h.shown} />
      <ol className="um-rank">
        {orden.map((c, i) => <RankRow key={c} casa={c} pos={i + 1} pts={pts[c]} elegida={d.casas!.includes(c)} />)}
      </ol>
      {d.desempate && <p className="um-note">Hubo empate en el último puesto: el destino desempató al azar.</p>}
      {aviso && <p className="um-alert" role="alert">{aviso}</p>}
      <button className={'um-btn' + (h.done ? ' ready' : '')} onClick={onInvocar}>
        <span>Invocar al Sombrero</span>
      </button>
    </section>
  );
}
function RankRow({ casa, pos, pts, elegida, plus }: { casa: HouseId; pos: number; pts: number; elegida?: boolean; plus?: number }) {
  const n = useCountUp(pts, 1300);
  const H = HOUSE[casa];
  return (
    <li className={'um-rr' + (elegida ? ' sel' : '')} style={{ ['--c' as any]: H.primary, ['--c2' as any]: H.secondary }}>
      <span className="um-pos">{pos}</span>
      <Crest house={casa} size={34} />
      <span className="um-hn">{H.name}{elegida && <em>Elegida por el destino</em>}</span>
      <b className="um-pts">{n}</b>
      {plus ? <span className="um-plus" key={plus + '-' + pts}>+{plus}</span> : null}
    </li>
  );
}

/* ── 5 · Ruleta ── */
function Ruleta({ casas, elegidos, profs, reduce, onFin }: { casas: HouseId[]; elegidos: string[]; profs: Prof[]; reduce: boolean; onFin: () => void }) {
  const [listos, setListos] = useState(0);
  useEffect(() => { if (listos >= 2) { const t = setTimeout(onFin, reduce ? 600 : 1700); return () => clearTimeout(t); } }, [listos]);
  return (
    <section className="um-scene">
      <p className="um-lead center">El Sombrero busca entre los retratos...</p>
      <div className="um-reels">
        {casas.map((c, i) => (
          <Rodillo key={c} casa={c} pool={disponibles(profs, c)} ganador={elegidos[i]} reduce={reduce} demora={i * 700} pasos={26 + i * 7} onStop={() => setListos(n => n + 1)} />
        ))}
      </div>
    </section>
  );
}
function Rodillo({ casa, pool, ganador, reduce, demora, pasos, onStop }: { casa: HouseId; pool: Prof[]; ganador: string; reduce: boolean; demora: number; pasos: number; onStop: () => void }) {
  const fin = Math.max(0, pool.findIndex(p => p.id === ganador));
  const L = pool.length;
  // Arranca en el lugar justo para terminar, después de "pasos" saltos, en el retrato sorteado.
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
function Pocion({ elegidos, d, onDecide }: { elegidos: Prof[]; d: Demo; onDecide: (id: string, v: Decision) => void }) {
  const espera = d.fase === 'validacion';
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
          const v = d.decisiones[p.id];
          return (
            <Retrato key={p.id} p={p} i={i}>
              {v ? (
                <div className={'um-dec ' + v}>{v === 'acepta' ? 'Aceptó el desafío' : 'Rechazó el desafío'}{espera && v === 'acepta' && <small>{d.cumplido[p.id] ? 'Desafío cumplido ✓' : 'Esperando validación de la Dirección'}</small>}</div>
              ) : (
                <div className="um-choose">
                  <button className="um-yes" onClick={() => onDecide(p.id, 'acepta')}>Acepto el desafío</button>
                  <button className="um-no" onClick={() => onDecide(p.id, 'rechaza')}>Rechazo el desafío</button>
                </div>
              )}
            </Retrato>
          );
        })}
      </div>
      <div className="um-rules">
        <p><Gem house="gryffindor" size={13} /> Aceptar: <b>+{BONO.acepta}</b> para su casa. Cumplir el desafío: <b>+{BONO.cumple}</b> más.</p>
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

/* ── 9 · Puntos ── */
function Puntos({ d, profs, reduce }: { d: Demo; profs: Prof[]; reduce: boolean }) {
  const { base, bonos } = puntosDe(d);
  const [paso, setPaso] = useState(reduce ? bonos.length : 0);
  useEffect(() => {
    if (paso >= bonos.length) return;
    const t = setTimeout(() => setPaso(paso + 1), paso === 0 ? 1200 : 2300);
    return () => clearTimeout(t);
  }, [paso]);
  const tot = { ...base };
  bonos.slice(0, paso).forEach(b => { tot[b.casa] += b.n; });
  const orden = [...ORDEN].sort((a, b) => tot[b] - tot[a] || ORDEN.indexOf(a) - ORDEN.indexOf(b));
  const ult = paso > 0 ? bonos[paso - 1] : undefined;
  const nombre = (id: string) => profs.find(p => p.id === id)?.name || '';
  const sinBonos = bonos.length === 0;
  return (
    <section className="um-scene">
      <h2 className="um-h2">La Copa se actualiza</h2>
      <HourglassRow casas={tot} mini />
      <div className="um-rank live" style={{ height: ORDEN.length * 62 }}>
        {ORDEN.map(c => (
          <div key={c} className="um-slot" style={{ transform: `translateY(${orden.indexOf(c) * 62}px)` }}>
            <RankRow casa={c} pos={orden.indexOf(c) + 1} pts={tot[c]} elegida={d.casas?.includes(c)} plus={ult && ult.casa === c ? ult.n : undefined} />
          </div>
        ))}
      </div>
      {ult && <div className="um-burst" key={paso}>
        <div className="um-burst-gems" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <span key={i} style={{ ['--i' as any]: i }}><Gem house={ult.casa} size={18} /></span>)}</div>
        <p><b>+{ult.n}</b> para {HOUSE[ult.casa].name} · {nombre(ult.pid)}: {ult.motivo.toLowerCase()}</p>
      </div>}
      {sinBonos && <p className="um-note">Ningún representante aceptó el desafío: las casas conservan sus puntos.</p>}
      <ul className="um-hist">
        {bonos.slice(0, paso).map((b, i) => <li key={i}><Gem house={b.casa} size={12} /> <b>+{b.n}</b> {HOUSE[b.casa].name} — {nombre(b.pid)} · {b.motivo}</li>)}
      </ul>
    </section>
  );
}

/* ── 10 · Finalizada ── */
function Final({ d, profs }: { d: Demo; profs: Prof[] }) {
  const { bonos } = puntosDe(d);
  const h = useHabla(['La deuda de honor ha sido saldada.', 'Crucen el umbral, profesores. El castillo los espera.']);
  return (
    <section className="um-scene">
      <div className="um-gate" aria-hidden="true"><span className="l" /><span className="r" /></div>
      <Sombrero modo={h.talking ? 'habla' : 'despierto'} size="sm" />
      <Dialogo shown={h.shown} />
      <div className="um-sum">
        {(d.elegidos || []).map((id, i) => {
          const p = profs.find(x => x.id === id); if (!p) return null;
          const n = bonos.filter(b => b.pid === id).reduce((a, b) => a + b.n, 0);
          return <p key={id}><Crest house={d.casas![i]} size={22} /> <b>{p.name}</b> · {n ? `+${n} para ${HOUSE[d.casas![i]].name}` : 'sin puntos extra'}</p>;
        })}
      </div>
      <p className="um-soft center">La ceremonia del Umbral ha finalizado.</p>
    </section>
  );
}

/* ── Panel de la demostración: hace de "Dirección" para probar los estados ── */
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
