// Torneo de Quidditch: página del jugador (/quidditch). Usa el motor de Defensa y sus estilos base (dd-).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CasaTag } from '../defensa/Resultados';
import { esIOS, hayMovimiento } from '../defensa/Defensa';
import { useDespierta } from '../timos/api';
import { ahora, Captura, Cred, credencial, decirNombre, escuchar, Fotos, QuidditchError, segundos, snitches, sync, Vista } from './api';
import { HudQ, MotorSnitch, precargar } from './motor';
import { Cara, cargo, Ranking, SnitchIcono } from './piezas';
import { cerrarAudio, iniciarAudio, S, silenciar, Sq, vibrar } from './sonido';
import '../defensa/defensa.css';
import './quidditch.css';

type Permisos = { camara: boolean; orientacion: boolean };
const ETAPAS = ['Vuelo sereno', 'Cambios de rumbo', 'Vuelo evasivo'];

export default function Quidditch() {
  const [cred] = useState<Cred>(credencial);
  const [v, setV] = useState<Vista>();
  const [err, setErr] = useState('');
  const [paso, setPaso] = useState<'intro' | 'permisos' | 'sala'>('intro');
  const [perm, setPerm] = useState<Permisos>();
  const [listo, setListo] = useState(false);
  const [fotos, setFotos] = useState<Fotos>({});
  const [carga, setCarga] = useState(0);
  const stream = useRef<MediaStream | null>(null), motor = useRef<MotorSnitch | null>(null);
  const listoR = useRef(false), ocupado = useRef(false), otra = useRef(false), clave = useRef(''), estado = useRef<string>(), n = useRef(0), aplicada = useRef(0);
  listoR.current = listo;

  const soltarCamara = useCallback(() => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; }, []);
  useEffect(() => { document.title = 'Torneo de Quidditch'; addEventListener('pagehide', soltarCamara); return () => { removeEventListener('pagehide', soltarCamara); soltarCamara(); cerrarAudio(); }; }, []);

  /** Consulta única: si ya hay una en camino, se repite apenas termina (una captura nunca espera al sondeo). */
  const actualizar = useCallback(async (extra: { listo?: boolean; permisos?: Permisos } = {}): Promise<void> => {
    if (ocupado.current && extra.listo === undefined) { otra.current = true; return; }
    ocupado.current = true;
    const m = motor.current, enviadas: Captura[] = m ? [...m.cola] : [], i = ++n.current;
    try {
      const k = clave.current, r = await sync(cred, { listo: estado.current === 'espera' ? listoR.current : undefined, ...extra, capturas: enviadas, fotos: !k });
      if (i > aplicada.current) {
        aplicada.current = i;
        if (m && motor.current === m && r.capturas) m.confirmar(r.capturas, enviadas);
        if (r.fotos) setFotos(r.fotos);
        // Sala nueva, alguien que entra o el final: se renuevan los retratos.
        const nk = r.partida ? `${r.partida.id}:${r.partida.estado === 'finalizada'}:${r.sala?.length ?? ''}` : '';
        clave.current = nk === k || r.fotos ? nk : r.partida?.estado === 'en_curso' ? k : '';
        estado.current = r.partida?.estado;
        setV(r); setErr('');
      }
    } catch (e: any) { setErr(e instanceof QuidditchError ? e.message : 'Sin conexión.'); }
    finally { ocupado.current = false; if (otra.current) { otra.current = false; actualizar(); } }
  }, []);
  useEffect(() => {
    let vivo = true, t = 0;
    const ciclo = async () => { if (document.visibilityState === 'visible') await actualizar(); if (vivo) t = window.setTimeout(ciclo, estado.current === 'en_curso' ? 1000 : 2500); };
    ciclo();
    const ya = () => { if (document.visibilityState === 'visible') actualizar(); };
    const chau = escuchar(['cambio'], ya);
    document.addEventListener('visibilitychange', ya); addEventListener('online', ya);
    return () => { vivo = false; clearTimeout(t); chau(); document.removeEventListener('visibilitychange', ya); removeEventListener('online', ya); };
  }, []);

  const p = v?.partida, jugando = !!(p && p.estado === 'en_curso' && v?.participo && p.inicio_at && p.seed != null);
  useDespierta(jugando || p?.estado === 'espera');
  useEffect(() => { if (v?.participo && (p?.estado === 'espera' || jugando)) precargar(setCarga).then(() => setCarga(1)).catch(() => { }); }, [p?.id, p?.estado, v?.participo]);
  // Cada sala empieza de cero: hay que volver a avisar que uno está listo (los permisos ya dados se conservan).
  useEffect(() => { setListo(false); if (p?.estado === 'espera') setPaso(perm ? 'sala' : 'intro'); }, [p?.id]);

  const pedirPermisos = async () => {
    iniciarAudio(); S.boton();
    // En iPhone el movimiento se pide pegado al toque, antes de esperar a la cámara: si no, Safari lo rechaza sin preguntar.
    const D: any = (window as any).DeviceOrientationEvent;
    const mov = (async () => { try { if (!D) return false; if (typeof D.requestPermission === 'function' && (await D.requestPermission()) !== 'granted') return false; return await hayMovimiento(); } catch { return false; } })();
    let camara = false;
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      soltarCamara(); stream.current = st; camara = true;
    } catch { /* juega en el estadio virtual */ }
    const r = { camara: camara || !!stream.current, orientacion: await mov };
    setPerm(r);
    return r;
  };
  const marcar = async (b: boolean) => { S.boton(); setListo(b); listoR.current = b; await actualizar({ listo: b, permisos: perm }); };
  const inicio = cred.codigo ? <a className="dd-sec qd-link" href="/">Volver al Claustro</a> : null;

  if (!v) return <Marco><p className="dd-cargando">{err || 'Abriendo las puertas del estadio…'}</p></Marco>;
  if (!v.visible) return <Marco><div className="dd-card"><span className="dd-kicker">Departamento de Deportes Mágicos</span><h1>El estadio está cerrado</h1><p>Todavía no hay ningún torneo convocado. Cuando la Dirección lo anuncie, vas a poder entrar desde acá.</p>{inicio}</div></Marco>;
  if (v.yo?.sin_nombre) return <Nombre onOk={async x => { setV(await decirNombre(cred, x)); actualizar(); }} />;
  if (!p) return <Marco><Intro /><div className="dd-card"><p>{v.yo?.tipo === 'admin' ? 'No hay ningún ensayo abierto. Creá uno desde el panel, pestaña «Torneo de Quidditch», y esta pantalla se actualiza sola.' : 'La Dirección todavía no abrió la sala de espera. Dejá esta pantalla abierta.'}</p>{inicio}</div></Marco>;
  if (p.estado === 'finalizada' && (v.mio || v.resultado)) return <Marco ancho><Final v={v} fotos={fotos} salir={inicio} /></Marco>;
  if (!v.participo) return <Marco><Intro /><div className="dd-card"><p>{v.motivo === 'excluido' ? 'Esta vez no participás del torneo. Tus puntos y tu perfil no cambian.' : v.motivo === 'desempate' ? 'Se está por jugar una ronda de desempate. Seguila en la pantalla.' : v.motivo === 'ya_empezo' ? 'La partida empezó sin vos. Seguila en la pantalla.' : 'Esta sala no está abierta para tu acceso.'}</p>{inicio}</div></Marco>;
  if (p.estado === 'cancelada' || p.estado === 'anulada') return <Marco><div className="dd-card"><span className="dd-kicker">Tiempo técnico</span><h1>Partida suspendida</h1><p>La Dirección detuvo el juego por un problema técnico. Quedate cerca: en un momento puede volver a abrir la sala.</p>{inicio}</div></Marco>;
  if (jugando) return <Juego key={p.id} v={v} perm={perm} stream={stream} motor={motor} actualizar={actualizar} pedir={pedirPermisos} sinRed={!!err} />;
  if (p.estado !== 'espera') return <Marco><p className="dd-cargando">Contando las Snitches…</p></Marco>;
  if (paso === 'intro') return <Marco><Intro /><Reglas seg={p.duracion_seg} /><button className="dd-cta" onClick={() => { iniciarAudio(); S.boton(); setPaso('permisos'); }}>Preparar mi escoba</button>{p.tipo === 'ensayo' && <p className="dd-prueba">Ensayo: no otorga puntos</p>}</Marco>;
  if (paso === 'permisos') return <Marco><PasoPermisos perm={perm} pedir={pedirPermisos} sigue={() => { setPaso('sala'); marcar(true); }} /></Marco>;
  const sala = v.sala || [];
  return <Marco><div className="dd-sala">
    <header className="dd-sala-h"><span className="dd-kicker">{p.tipo === 'ensayo' ? 'Ensayo · no otorga puntos' : p.desempate ? 'Ronda de desempate' : 'Vestuario de los buscadores'}</span><h1>Torneo de Quidditch</h1><p className="dd-listos"><b>{sala.filter(j => j.listo).length}</b> de {sala.length} listos para volar</p></header>
    <ul className="dd-lista">{sala.map(j => <li key={j.id} className={(j.conectado ? 'on' : 'off') + (j.listo ? ' listo' : '') + (j.id === v.yo?.id ? ' yo' : '')}>
      <Cara j={j} foto={fotos[j.id]} size={44} /><span className="dd-quien"><b>{j.nombre}{j.id === v.yo?.id ? ' (vos)' : ''}</b><small>{cargo(j)}</small>{j.tipo !== 'admin' && <CasaTag casa={j.casa} />}</span>
      <span className="dd-estado">{!j.conectado ? <i className="off">Sin conexión</i> : j.listo ? <i className="ok">Listo</i> : <i>Preparándose</i>}</span></li>)}</ul>
    <div className="dd-sala-pie">
      {carga < 1 && <p className="dd-soft">Despertando a la Snitch… {Math.round(carga * 100)}%</p>}
      {listo ? <button className="dd-sec" onClick={() => marcar(false)}>Todavía no estoy listo</button> : <button className="dd-cta" onClick={() => (perm ? marcar(true) : setPaso('permisos'))}>Estoy listo</button>}
      <p className="dd-soft">Quedate en un lugar con espacio para girar. Cuando la Dirección dé la señal, todos verán la misma cuenta regresiva.</p>
    </div></div>{err && <p className="dd-err">{err}</p>}</Marco>;
}

const Marco = ({ children, ancho }: { children: React.ReactNode; ancho?: boolean }) => <div className="dd-pag qd-pag"><div className="dd-velo" aria-hidden="true" /><div className={'dd-wrap' + (ancho ? ' ancho' : '')}>{children}</div></div>;
const Intro = () => <header className="dd-intro qd-intro"><span className="dd-kicker">Prueba III · El Torneo de las Cuatro Casas</span><h1>Torneo de Quidditch</h1><img src="/quidditch/snitch.webp" alt="Snitch dorada con las alas abiertas" width={1200} height={760} /></header>;
const Reglas = ({ seg }: { seg: number }) => <div className="dd-card qd-reglas"><p className="dd-lead">Esta noche todos son buscadores.</p><ol><li>Girá con el celular en alto hasta encontrar la Snitch.</li><li>Llevala al centro del aro.</li><li>Tocá «Capturar Snitch» antes de que se escape.</li></ol><p className="dd-soft">Tenés {seg} segundos. No hace falta caminar: se juega parado en tu lugar.</p></div>;
function Nombre({ onOk }: { onOk: (n: string) => Promise<void> }) {
  const [x, setX] = useState(''), [e, setE] = useState(''), [b, setB] = useState(false);
  return <Marco><Intro /><form className="dd-card" onSubmit={async ev => { ev.preventDefault(); setB(true); try { await onOk(x); } catch (z: any) { setE(z.message); } finally { setB(false); } }}>
    <label className="dd-lbl">Mago visitante: ¿cómo te llamás?<input value={x} onChange={z => setX(z.target.value)} maxLength={40} autoComplete="name" placeholder="Tu nombre" /></label>
    <button className="dd-cta" disabled={b || x.trim().length < 2}>Entrar al estadio</button>{e && <p className="dd-err">{e}</p>}</form></Marco>;
}
function PasoPermisos({ perm, pedir, sigue }: { perm?: Permisos; pedir: () => Promise<Permisos>; sigue: () => void }) {
  const [b, setB] = useState(false);
  const ir = async () => { setB(true); await pedir(); setB(false); };
  return <div className="dd-card"><span className="dd-kicker">Antes de volar</span><h2>Prepará tu escoba</h2>
    <p>La Snitch va a volar a tu alrededor. Para verla necesitamos la <b>cámara trasera</b> y los <b>sensores de movimiento</b>.</p>
    <p className="dd-soft">La imagen de la cámara se usa solo en tu celular: no se guarda ni se envía a ningún lado.</p>
    {!perm ? <button className="dd-cta" disabled={b} onClick={ir}>{b ? 'Esperando permisos…' : 'Permitir cámara y movimiento'}</button> : <>
      <ul className="dd-perm"><li className={perm.camara ? 'ok' : 'no'}>{perm.camara ? '✓ Cámara lista' : '✕ Sin cámara: vas a jugar en el estadio virtual'}</li><li className={perm.orientacion ? 'ok' : 'no'}>{perm.orientacion ? '✓ Sensores de movimiento listos' : '✕ Sin sensores: vas a mirar alrededor deslizando el dedo'}</li></ul>
      {(!perm.camara || !perm.orientacion) && <button className="dd-sec" disabled={b} onClick={ir}>Volver a intentar{esIOS() ? ' (en iPhone: tocá «Permitir» en los dos avisos)' : ''}</button>}
      <button className="dd-cta" disabled={b} onClick={sigue}>Estoy listo</button></>}</div>;
}

/* ── Partida ── */
function Juego({ v, perm, stream, motor, actualizar, pedir, sinRed }: { v: Vista; perm?: Permisos; stream: React.MutableRefObject<MediaStream | null>; motor: React.MutableRefObject<MotorSnitch | null>; actualizar: () => Promise<void>; pedir: () => Promise<Permisos>; sinRed: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), video = useRef<HTMLVideoElement>(null), drag = useRef<{ x: number; y: number } | null>(null);
  const [hud, setHud] = useState<HudQ>(), [fx, setFx] = useState<{ t: string; k: number }>(), [mudo, setMudo] = useState(false), [tactil, setTactil] = useState(false), [fallo, setFallo] = useState(false);
  const [sinPerm, setSinPerm] = useState(!perm);   // recargó la página en plena partida
  const p = v.partida!, dur = p.duracion_seg * 1000, reloj = () => ahora() - p.inicio_at!;
  const [cuenta, setCuenta] = useState(() => Math.ceil(-reloj() / 1000));
  useEffect(() => {
    let m: MotorSnitch;
    try {
      m = new MotorSnitch({ canvas: canvas.current!, seed: p.seed!, durMs: dur, dificultad: p.dificultad, previas: v.capturas || [], reloj, sinCamara: !stream.current, hud: h => { setHud(h); setTactil(m.usarTactil); }, alCapturar: () => { actualizar(); },
        efecto: t => { setFx({ t, k: Date.now() }); if (t === 'fin') { actualizar(); setTimeout(actualizar, 2700); } } });
    } catch { setFallo(true); return; }
    motor.current = m; m.usarTactil = !perm?.orientacion;
    if (location.search.includes('e2e')) (window as any).__qd = m;   // solo para las pruebas automáticas
    addEventListener('deviceorientation', m.orientacion);
    m.cargar().catch(() => m.cargar()).catch(() => setFallo(true)); m.iniciar(); iniciarAudio();
    return () => { removeEventListener('deviceorientation', m.orientacion); m.destruir(); motor.current = null; };
  }, []);
  useEffect(() => { const x = video.current; if (x && stream.current) { x.srcObject = stream.current; x.play().catch(() => { }); } }, [sinPerm]);
  useEffect(() => {
    let last = 99;
    const i = setInterval(() => { const c = Math.ceil(-reloj() / 1000); if (c !== last) { last = c; setCuenta(c); if (c >= 0 && c <= 5) { S.cuenta(c); vibrar(c ? 30 : [60, 40, 120]); } } if (c < -1) clearInterval(i); }, 80);
    return () => clearInterval(i);
  }, []);
  const ms = hud?.ms ?? reloj(), resta = Math.max(0, dur - Math.max(0, ms)), s = Math.ceil(resta / 1000), fin = !!hud?.fin, r = hud?.radio || 60;
  return (
    <div className={'dd-juego qd-juego' + (s <= 10 && ms > 0 && !fin ? ' tension' : '')}
      onPointerDown={e => { if (tactil && (e.target as HTMLElement).tagName === 'CANVAS') drag.current = { x: e.clientX, y: e.clientY }; }}
      onPointerMove={e => { if (drag.current) { motor.current?.arrastrar(e.clientX - drag.current.x, e.clientY - drag.current.y); drag.current = { x: e.clientX, y: e.clientY }; } }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <video ref={video} className="dd-video" playsInline muted autoPlay /><canvas ref={canvas} className="dd-canvas" /><div className="qd-luz" />
      {fx && <div key={fx.k} className={'qd-fx ' + fx.t} />}
      <div className="dd-top qd-top">
        <div className="qd-cont" aria-label={`${hud?.n ?? 0} Snitches capturadas`}><SnitchIcono size={22} /><b key={hud?.n}>{hud?.n ?? v.capturas?.length ?? 0}</b></div>
        <div className="dd-reloj"><b>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</b><small>{ETAPAS[hud?.etapa ?? -1] || 'Preparados'}</small></div>
        <button className="qd-mudo" onClick={() => { setMudo(!mudo); silenciar(!mudo); }}>{mudo ? 'Activar sonido' : 'Silenciar'}</button>
      </div>
      {tactil ? !fin && <p className="dd-tactil">Deslizá el dedo para mirar alrededor</p> : <button className="dd-centrar" onClick={() => motor.current?.centrar()}>Centrar</button>}
      {sinRed && !fin && <p className="qd-red" role="status">Sin conexión: tus capturas se envían al volver</p>}
      {ms > -300 && !fin && <div className={'qd-aro' + (hud?.apuntando ? ' fija' : '')} style={{ width: r * 2, height: r * 2 }} aria-hidden="true"><i /><i /><i /><i /></div>}
      {hud?.flecha && <span className="qd-flecha" style={{ left: `${hud.flecha.x * 100}%`, top: `${hud.flecha.y * 100}%`, transform: `translate(-50%,-50%) rotate(${hud.flecha.ang}rad)` }} aria-hidden="true"><svg viewBox="0 0 40 40" width="46"><path d="M6 6 34 20 6 34 13 20Z" fill="#ffdf8c" stroke="#7a4a0c" strokeWidth="1.5" /></svg></span>}
      {fx?.t === 'captura' && !fin && <p key={'m' + fx.k} className="qd-msg">¡Capturada!</p>}
      {fx?.t === 'etapa' && !fin && <p key={'e' + fx.k} className="qd-msg etapa">{ETAPAS[hud?.etapa ?? 0]}</p>}
      {!fin && <div className="qd-bot"><button className={'qd-capturar' + (hud?.apuntando ? ' ya' : '')} disabled={ms < 0} onPointerDown={e => { e.preventDefault(); motor.current?.capturar(); }} onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); motor.current?.capturar(); } }}>Capturar Snitch</button></div>}
      {cuenta >= 0 && cuenta <= 5 && ms < 500 && <div className="dd-cuenta"><span className="dd-kicker">{p.tipo === 'ensayo' ? 'Ensayo' : p.desempate ? 'Desempate' : 'Torneo de Quidditch'}</span><b key={cuenta}>{cuenta || '¡A volar!'}</b><p>Buscá la Snitch a tu alrededor</p></div>}
      {fin && <div className="dd-cine fin"><SnitchIcono size={44} /><h2>¡Final del partido!</h2><p>Atrapaste {snitches(hud!.n)}</p></div>}
      {fallo && <div className="dd-cine permisos"><p>No se pudo preparar el juego en este celular. Revisá la conexión y volvé a cargar: tus capturas no se pierden.</p><button className="dd-cta" onClick={() => location.reload()}>Volver a cargar</button></div>}
      {sinPerm && !fallo && <div className="dd-cine permisos"><p>La partida sigue en juego. Volvé a habilitar la cámara y el movimiento para continuar.</p><button className="dd-cta" onClick={async () => { const x = await pedir(); if (motor.current) { motor.current.usarTactil = !x.orientacion; motor.current.centrar(); if (motor.current.fondo) motor.current.fondo.visible = !x.camara; } setSinPerm(false); }}>Seguir jugando</button></div>}
    </div>
  );
}

/* ── Final ── */
function Final({ v, fotos, salir }: { v: Vista; fotos: Fotos; salir: React.ReactNode }) {
  const r = v.resultado, p = v.partida!, g = r?.ganador ? r.ranking[0] : null, pos = r ? r.ranking.findIndex(f => f.id === v.yo?.id) + 1 : 0, soy = !!g && g.id === v.yo?.id;
  useEffect(() => { if (g) soy ? Sq.fanfarria() : Sq.etapa(); }, [!!g]);
  return <div className="dd-final qd-final">
    <span className="dd-kicker">{p.tipo === 'ensayo' ? 'Ensayo · sin puntos' : p.desempate ? 'Ronda de desempate' : 'Torneo de Quidditch'}</span>
    {!r ? <><h1>¡Buen vuelo!</h1><img src="/quidditch/snitch.webp" alt="" width={1200} height={760} /></> : g ? <><h1>{soy ? '¡Sos el Buscador de Oro del Claustro!' : 'Buscador de Oro del Claustro'}</h1><div className="dd-campeon"><Cara j={g} foto={fotos[g.id]} size={112} /><h2>{g.nombre}</h2><p>{cargo(g)}</p>{g.tipo !== 'admin' && <CasaTag casa={g.casa} />}<p>{snitches(g.capturas)}</p>
      {v.credito && p.tipo === 'oficial' && <p className="dd-credito neutro">{v.credito.casa ? <>+{v.credito.puntos} puntos para <CasaTag casa={v.credito.casa} /></> : 'Esta victoria no suma puntos para ninguna casa.'}</p>}</div></> : <h1>¡Empate en la cima!</h1>}
    {v.mio && <p className="dd-mio">Atrapaste <b>{snitches(v.mio.capturas)}</b>{v.mio.capturas > 1 && <>, una cada <b>{segundos(v.mio.promedio)}</b></>}.{pos > 0 && <> Terminaste en el puesto <b>{pos}</b>.</>}</p>}
    {r ? <Ranking filas={r.ranking} fotos={fotos} yo={v.yo?.id} ganador={r.ganador} /> : <p className="dd-lead">Mirá la pantalla: la Dirección está por revelar el podio.</p>}
    {salir}
  </div>;
}
