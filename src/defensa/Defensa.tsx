// Defensa contra las Artes Oscuras: página del jugador (/defensa). Se carga aparte (Three.js no pesa en el resto de la web).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { R } from '../../api/_defensa';
import { ahoraServidor, Caido, codigoProf, Cred, decirNombre, DefensaError, episkey, escuchar, sync, tomarInvitado, Vista, Foto, EventoJuego } from './api';
import { Hud, Motor, precargar } from './motor';
import { CasaTag, Ranking, Retrato } from './Resultados';
import { cerrarAudio, iniciarAudio, S, silenciar, vibrar } from './sonido';
import './defensa.css';

type Permisos = { camara: boolean; orientacion: boolean; tactil: boolean };
export const esIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Espera una lectura real del giroscopio (algunos Android tardan en mandar la primera). */
export function hayMovimiento(ms = 3000): Promise<boolean> {
  return new Promise(ok => {
    const f = (e: DeviceOrientationEvent) => { if (e.alpha != null || e.beta != null) { fin(); ok(true); } };
    const fin = () => { removeEventListener('deviceorientation', f); clearTimeout(t); };
    const t = setTimeout(() => { fin(); ok(false); }, ms);
    addEventListener('deviceorientation', f);
  });
}

export default function Defensa() {
  const [cred] = useState<Cred>(() => {
    const admin = new URL(location.href).searchParams.get('como') === 'admin';
    const invitado = tomarInvitado();
    return admin ? { admin: true } : invitado ? { invitado } : { codigo: codigoProf() };
  });
  const [v, setV] = useState<Vista>();
  const [err, setErr] = useState('');
  const [paso, setPaso] = useState<'intro' | 'permisos' | 'sala'>('intro');
  const [perm, setPerm] = useState<Permisos>({ camara: false, orientacion: false, tactil: false });
  const [listo, setListo] = useState(false);
  const [fotos, setFotos] = useState<Record<string, Foto>>({});
  const [carga, setCarga] = useState(0);
  const stream = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const motorRef = useRef<Motor | null>(null);
  const enCurso = useRef(false);
  const busy = useRef(false);

  // Cámara: se libera siempre al salir.
  const soltarCamara = useCallback(() => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; if (video.current) video.current.srcObject = null; }, []);
  useEffect(() => { const f = () => soltarCamara(); addEventListener('pagehide', f); return () => { removeEventListener('pagehide', f); soltarCamara(); cerrarAudio(); }; }, []);

  const actualizar = useCallback(async (extra: Parameters<typeof sync>[1] = {}) => {
    if (busy.current && !extra.eventos) return;
    busy.current = true;
    const m = motorRef.current;
    const eventos: EventoJuego[] = m ? m.tomarEventos() : [];
    try {
      const r = await sync(cred, { ...extra, eventos, listo: v?.partida?.estado === 'espera' ? listoRef.current : undefined, fotos: extra.fotos || !Object.keys(fotosRef.current).length });
      if (r.fotos) setFotos(r.fotos);
      if (m && r.yo?.stats) m.servidor(r.yo.stats);
      setV(r); setErr('');
    } catch (e: any) {
      if (m) { m.cola.unshift(...eventos); m.servidor({ vit: 0, pm: 0, caido: null, derrotadas: [] }, false); }
      setErr(e instanceof DefensaError ? e.message : 'Sin conexión.');
    } finally { busy.current = false; }
  }, [cred, v?.partida?.estado]);
  const listoRef = useRef(listo); listoRef.current = listo;
  const fotosRef = useRef(fotos); fotosRef.current = fotos;
  const actRef = useRef(actualizar); actRef.current = actualizar;

  // Sondeo: 2,5 s en la sala, 1 s en combate; y al instante con cada aviso en tiempo real.
  useEffect(() => {
    actRef.current({ fotos: true });
    const off = escuchar(() => actRef.current());
    let t: any;
    const tick = () => { t = setTimeout(async () => { if (document.visibilityState === 'visible') await actRef.current(); tick(); }, enCurso.current ? 1000 : 2500); };
    tick();
    const vis = () => { if (document.visibilityState === 'visible') actRef.current(); };
    document.addEventListener('visibilitychange', vis);
    return () => { off(); clearTimeout(t); document.removeEventListener('visibilitychange', vis); };
  }, []);

  const p = v?.partida;
  const jugando = !!(p && p.estado === 'en_curso' && v?.participo && p.inicio_at && p.seed != null);
  enCurso.current = jugando;
  useEffect(() => { if (v?.partida?.estado === 'espera' && v.participo) precargar(setCarga).then(() => setCarga(1)).catch(() => { }); }, [v?.partida?.estado, v?.participo]);
  // Si ya estaba jugando (recarga o reconexión), vuelve directo al combate.
  useEffect(() => { if (jugando && paso !== 'sala') setPaso('sala'); }, [jugando]);

  /* ── Permisos ── */
  const pedirPermisos = async () => {
    iniciarAudio(); S.boton();
    const nuevo: Permisos = { camara: false, orientacion: false, tactil: false };
    // En iPhone el permiso de movimiento hay que pedirlo enseguida del toque, antes de esperar a la cámara:
    // si se pide después, Safari ya no lo considera un gesto del usuario y lo rechaza sin preguntar.
    const DOE: any = (window as any).DeviceOrientationEvent;
    const pideMov: Promise<boolean> = (async () => {
      try {
        if (DOE && typeof DOE.requestPermission === 'function') { if ((await DOE.requestPermission()) !== 'granted') return false; }
        else if (!DOE) return false;
        return await hayMovimiento();
      } catch { return false; }
    })();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('sin');
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      stream.current?.getTracks().forEach(t => t.stop());
      stream.current = st; nuevo.camara = true;
    } catch { nuevo.camara = false; }
    nuevo.orientacion = await pideMov;
    nuevo.tactil = !nuevo.orientacion;
    setPerm(nuevo);
    return nuevo;
  };
  const marcarListo = async (b: boolean) => {
    S.boton(); setListo(b); listoRef.current = b;
    try { const r = await sync(cred, { listo: b, permisos: perm }); setV(r); } catch (e: any) { setErr(e.message); }
  };

  /* ── Pantallas ── */
  if (!v) return <Marco><p className="dd-cargando">{err || 'Consultando al Ministerio de Magia…'}</p></Marco>;
  if (!v.visible) return <Marco><div className="dd-card"><span className="dd-kicker">Ministerio de Magia</span><h1>Sin misiones extraordinarias</h1><p>Por ahora no hay ninguna convocatoria abierta. Cuando el Ministerio la anuncie, vas a verla en el Claustro.</p>{cred.invitado && <p className="dd-soft">Tu acceso de mago visitante ya está guardado en este celular.</p>}</div></Marco>;
  if (v.yo?.sin_nombre) return <Nombre onOk={async n => { const r = await decirNombre(cred, n); setV(r); }} />;
  if (!p || p.ajena) return <Marco><Intro /><div className="dd-card"><p>{p?.ajena ? 'La partida oficial está abierta: la Dirección no juega en ella. Seguila desde el panel.' : (v.yo?.tipo === 'admin' ? 'No hay ninguna sala abierta. Abrí una partida de prueba desde Admin → Defensa contra las Artes Oscuras y esta pantalla se actualiza sola.' : 'La Dirección todavía no abrió la sala. Dejá esta pantalla abierta.')}</p></div></Marco>;
  if (!v.participo && p.estado !== 'finalizada') {
    const t = v.motivo === 'excluido' ? 'Esta vez no participás de esta misión. Tus puntos y tu perfil no cambian.' : v.motivo === 'ya_empezo' ? 'El combate ya comenzó sin vos. Podrás ver los resultados al terminar.' : 'Esta sala no está abierta para tu acceso.';
    return <Marco><Intro /><div className="dd-card"><p>{t}</p></div></Marco>;
  }
  if (p.estado === 'cancelada') return <Marco><div className="dd-card"><span className="dd-kicker">Ministerio de Magia</span><h1>Combate suspendido</h1><p>La Dirección suspendió el combate por un problema técnico. Quedate cerca: puede volver a convocarlo.</p></div></Marco>;
  if (p.estado === 'finalizada' && v.resultado) return <Marco ancho><ResultadoJugador v={v} fotos={fotos} onSalir={() => { soltarCamara(); location.href = cred.invitado ? '/defensa' : '/'; }} /></Marco>;
  if (jugando) return <Juego v={v} cred={cred} perm={perm} stream={stream} video={video} fotos={fotos} motorRef={motorRef} actualizar={() => actRef.current({ eventos: [] })} onPermisos={pedirPermisos} />;
  if (p.estado === 'en_curso' || p.estado === 'finalizada') return <Marco><p className="dd-cargando">Consolidando los resultados del combate…</p></Marco>;

  // Sala de espera
  if (paso === 'intro') return <Marco><Intro /><button className="dd-cta" onClick={() => { iniciarAudio(); S.boton(); setPaso('permisos'); }}>Preparar mi varita</button>{p.tipo !== 'oficial' && <p className="dd-prueba">{p.tipo === 'prueba' ? 'Partida de práctica: no otorga puntos' : 'Ronda de desempate'}</p>}</Marco>;
  if (paso === 'permisos') return <Marco><PasoPermisos perm={perm} pedir={pedirPermisos} sigue={async () => { setPaso('sala'); await marcarListo(true); }} /></Marco>;
  return <Marco><Sala v={v} fotos={fotos} listo={listo} carga={carga} perm={perm} onListo={marcarListo} onPermisos={() => setPaso('permisos')} />{err && <p className="dd-err">{err}</p>}</Marco>;
}

function Marco({ children, ancho }: { children: React.ReactNode; ancho?: boolean }) {
  return <div className="dd-pag"><div className="dd-velo" aria-hidden="true" /><div className={'dd-wrap' + (ancho ? ' ancho' : '')}>{children}</div></div>;
}
function Intro() {
  return (
    <header className="dd-intro">
      <span className="dd-kicker">Misión extraordinaria</span>
      <h1>Defensa contra las Artes Oscuras</h1>
      <div className="dd-sello" aria-hidden="true">✦</div>
      <p className="dd-lead">El Ministerio de Magia ha detectado una presencia de criaturas oscuras. Se requiere la intervención inmediata de los profesores del Claustro.</p>
      <p>Preparen sus varitas, protejan a sus compañeros y demuestren su dominio de las artes mágicas.</p>
    </header>
  );
}
function Nombre({ onOk }: { onOk: (n: string) => Promise<void> }) {
  const [n, setN] = useState(''); const [e, setE] = useState(''); const [b, setB] = useState(false);
  return <Marco><Intro /><form className="dd-card" onSubmit={async ev => { ev.preventDefault(); setB(true); try { await onOk(n); } catch (x: any) { setE(x.message); } finally { setB(false); } }}>
    <label className="dd-lbl">Mago visitante: ¿cómo te llamás?<input value={n} onChange={x => setN(x.target.value)} maxLength={40} autoComplete="name" placeholder="Tu nombre" /></label>
    <button className="dd-cta" disabled={b || n.trim().length < 2}>Entrar al Claustro</button>{e && <p className="dd-err">{e}</p>}
  </form></Marco>;
}
function PasoPermisos({ perm, pedir, sigue }: { perm: Permisos; pedir: () => Promise<Permisos>; sigue: () => void }) {
  const [hecho, setHecho] = useState(false); const [b, setB] = useState(false);
  return (
    <div className="dd-card">
      <span className="dd-kicker">Antes del combate</span>
      <h2>Habilitá tu varita</h2>
      <p>Vas a buscar criaturas moviendo el celular a tu alrededor. Para eso necesitamos la <b>cámara trasera</b> y los <b>sensores de movimiento</b>.</p>
      <p className="dd-soft">La imagen de la cámara se usa solo en tu celular: no se guarda ni se envía a ningún lado.</p>
      {!hecho
        ? <button className="dd-cta" disabled={b} onClick={async () => { setB(true); await pedir(); setHecho(true); setB(false); }}>{b ? 'Esperando permisos…' : 'Permitir cámara y movimiento'}</button>
        : <>
          <ul className="dd-perm">
            <li className={perm.camara ? 'ok' : 'no'}>{perm.camara ? '✓ Cámara lista' : '✕ Sin cámara: vas a combatir en un patio virtual del castillo'}</li>
            <li className={perm.orientacion ? 'ok' : 'no'}>{perm.orientacion ? '✓ Sensores de movimiento listos' : '✕ Sin sensores: vas a mirar alrededor deslizando el dedo'}</li>
          </ul>
          {(!perm.camara || !perm.orientacion) && <button className="dd-sec" onClick={() => pedir()}>Volver a intentar{esIOS() ? ' (en iPhone: tocá «Permitir» en los dos avisos)' : ''}</button>}
          <button className="dd-cta" onClick={sigue}>Estoy listo</button>
        </>}
    </div>
  );
}
function Sala({ v, fotos, listo, carga, perm, onListo, onPermisos }: { v: Vista; fotos: Record<string, Foto>; listo: boolean; carga: number; perm: Permisos; onListo: (b: boolean) => void; onPermisos: () => void }) {
  const sala = v.sala || [];
  return (
    <div className="dd-sala">
      <header className="dd-sala-h">
        <span className="dd-kicker">{v.partida?.tipo === 'prueba' ? 'Práctica · no otorga puntos' : v.partida?.tipo === 'desempate' ? 'Ronda de desempate' : 'Sala de espera'}</span>
        <h1>Defensa contra las Artes Oscuras</h1>
        <p className="dd-listos"><b>{v.listos ?? 0}</b> de {sala.length} listos para combatir</p>
      </header>
      <ul className="dd-lista">
        {sala.map(j => (
          <li key={j.id} className={(j.conectado ? 'on' : 'off') + (j.listo ? ' listo' : '') + (j.id === v.yo?.id ? ' yo' : '')}>
            <Retrato j={j} foto={fotos[j.id]} size={44} />
            <span className="dd-quien"><b>{j.nombre}{j.id === v.yo?.id ? ' (vos)' : ''}</b><small>{j.tipo === 'prof' ? j.label : j.tipo === 'admin' ? 'Modo prueba' : 'Mago visitante'}</small>{j.tipo !== 'admin' && <CasaTag casa={j.casa} />}</span>
            <span className="dd-estado">{!j.conectado ? <i className="off">Sin conexión</i> : j.listo ? <i className="ok">Listo</i> : <i>Preparando…</i>}</span>
          </li>
        ))}
      </ul>
      <div className="dd-sala-pie">
        {carga < 1 && <p className="dd-soft">Invocando criaturas… {Math.round(carga * 100)}%</p>}
        {listo ? <button className="dd-sec" onClick={() => onListo(false)}>Todavía no estoy listo</button> : <button className="dd-cta" onClick={() => (perm.camara || perm.orientacion || perm.tactil ? onListo(true) : onPermisos())}>Estoy listo</button>}
        <p className="dd-soft">Cuando la Dirección inicie el combate, todos verán una cuenta regresiva de cinco segundos. Sostené el celular frente a vos.</p>
      </div>
    </div>
  );
}

/* ── Combate ── */
interface Msg { id: number; t: string; tipo: string }
function Juego({ v, cred, perm, stream, video, fotos, motorRef, actualizar, onPermisos }: {
  v: Vista; cred: Cred; perm: Permisos; stream: React.MutableRefObject<MediaStream | null>; video: React.RefObject<HTMLVideoElement>; fotos: Record<string, Foto>;
  motorRef: React.MutableRefObject<Motor | null>; actualizar: () => void; onPermisos: () => Promise<Permisos>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hud, setHud] = useState<Hud>();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [fx, setFx] = useState<Record<string, number>>({});
  const [cine, setCine] = useState<'dementores' | 'fin' | null>(null);
  const [rescatando, setRescatando] = useState<string | null>(null);
  const [mudo, setMudo] = useState(false);
  const [sinPerm, setSinPerm] = useState(false);
  const p = v.partida!;
  const inicio = p.inicio_at!, dur = p.duracion_seg * 1000;
  const reloj = () => ahoraServidor() - inicio;
  const [cuenta, setCuenta] = useState(() => Math.ceil(-reloj() / 1000));
  const nid = useRef(0);
  const mensaje = useCallback((t: string, tipo = '') => {
    const id = ++nid.current;
    setMsgs(m => [...m.filter(x => !(tipo && x.tipo === tipo)).slice(-2), { id, t, tipo }]);
    setTimeout(() => setMsgs(m => m.filter(x => x.id !== id)), tipo === 'dementores' ? 3500 : 1700);
  }, []);
  const efecto = useCallback((t: string) => {
    setFx(f => ({ ...f, [t]: Date.now() }));
    if (t === 'dementores') { setCine('dementores'); setTimeout(() => setCine(null), 3200); }
    if (t === 'fin') { setCine('fin'); setTimeout(() => actualizar(), 2500); }
  }, []);

  // Motor
  useEffect(() => {
    if (!canvas.current) return;
    // Si se recargó sin permisos (por ejemplo, otra pestaña), se ofrece habilitarlos de nuevo.
    if (!stream.current && !perm.tactil && !perm.orientacion) setSinPerm(true);
    const m = new Motor({
      canvas: canvas.current, seed: p.seed!, durMs: dur, reloj, derrotadas: v.yo?.stats?.derrotadas,
      emitir: () => { }, mensaje, efecto, hud: setHud, sinCamara: !stream.current,
    });
    if (v.yo?.stats) m.servidor(v.yo.stats);
    motorRef.current = m;
    if (location.search.includes('e2e')) (window as any).__dd = m;   // solo para las pruebas automáticas
    m.usarTactil = !perm.orientacion;
    addEventListener('deviceorientation', m.orientacion);
    m.cargar().then(() => m.iniciar()).catch(() => mensaje('No se pudieron cargar las criaturas. Revisá la conexión.'));
    iniciarAudio();
    return () => { removeEventListener('deviceorientation', m.orientacion); m.destruir(); motorRef.current = null; };
  }, []);
  // Video de la cámara
  useEffect(() => { if (video.current && stream.current) { video.current.srcObject = stream.current; video.current.play().catch(() => { }); } }, [sinPerm]);
  // Cuenta regresiva sincronizada
  useEffect(() => {
    let last = 99;
    const i = setInterval(() => {
      const c = Math.ceil(-reloj() / 1000);
      if (c !== last) { last = c; setCuenta(c); if (c >= 0 && c <= 5) { S.cuenta(c > 0 ? c : 0); vibrar(c > 0 ? 30 : [60, 40, 120]); } }
      if (c < -1) clearInterval(i);
    }, 100);
    return () => clearInterval(i);
  }, []);
  // Rescates: alerta cuando alguien cae y animación cuando me salvan a mí
  const vistos = useRef(new Set<string>());
  const rescateVisto = useRef(v.yo?.stats?.rescatado_por?.ct ?? -1);
  useEffect(() => {
    for (const c of v.caidos || []) { const k = c.id + ':' + c.n; if (!vistos.current.has(k)) { vistos.current.add(k); mensaje(c.tipo === 'invitado' ? '¡Un mago visitante necesita tu ayuda!' : '¡Un profesor necesita tu ayuda!', 'ayuda'); S.alerta(); vibrar([50, 50, 50]); } }
    const rp = v.yo?.stats?.rescatado_por;
    if (rp && rp.ct > rescateVisto.current) { rescateVisto.current = rp.ct; motorRef.current?.revivir(); S.rescate(); vibrar([40, 30, 80]); efecto('rescatado'); mensaje(`¡Rescate exitoso! ${rp.nombre} te salvó`, 'rescate'); }
  }, [v]);
  const lanzarEpiskey = async (c: Caido) => {
    if (rescatando) return;
    setRescatando(c.id); S.boton();
    try {
      const r = await episkey(cred, c.id);
      if (r.rescate) { S.rescate(); efecto('episkey'); mensaje(r.pm ? `¡Rescate exitoso! +${r.pm} PM` : '¡Rescate exitoso!', 'rescate'); vibrar([30, 30, 60]); }
      else mensaje(r.motivo === 'otro_primero' ? 'Otro profesor llegó primero' : 'Ya volvió al combate', 'rescate');
      actualizar();
    } catch (e: any) { mensaje(e.message); }
    finally { setRescatando(null); }
  };
  // Arrastre táctil (sin sensores)
  const drag = useRef<{ x: number; y: number } | null>(null);
  const ms = hud?.ms ?? reloj();
  const caido = hud?.caidoHasta != null && ms < hud.caidoHasta;
  const etapa = hud?.etapa ?? -1;
  const resta = Math.max(0, dur - Math.max(0, ms));
  const mmss = `${Math.floor(resta / 60000)}:${String(Math.floor((resta % 60000) / 1000)).padStart(2, '0')}`;
  const reciente = (k: string, t = 700) => fx[k] && Date.now() - fx[k] < t;
  const caidos = (v.caidos || []).filter(c => c.hasta > ms).slice(0, 2);
  const cuentaVisible = cuenta >= 0 && cuenta <= 5 && ms < 400;

  return (
    <div className={'dd-juego' + (etapa === 2 ? ' frio' : '') + (caido ? ' caido' : '') + (resta <= 10000 && ms > 0 && !hud?.fin ? ' tension' : '') + (hud?.fin ? ' fin' : '')}
      onPointerDown={e => { if (motorRef.current?.usarTactil && (e.target as HTMLElement).tagName === 'CANVAS') drag.current = { x: e.clientX, y: e.clientY }; }}
      onPointerMove={e => { if (drag.current && motorRef.current) { motorRef.current.arrastrar(e.clientX - drag.current.x, e.clientY - drag.current.y); drag.current = { x: e.clientX, y: e.clientY }; } }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <video ref={video} className="dd-video" playsInline muted autoPlay />
      {!stream.current && <div className="dd-sin-camara" />}
      <canvas ref={canvas} className="dd-canvas" />
      <div className="dd-velo-frio" />
      <div className={'dd-fx dano' + (reciente('dano', 500) ? ' on' : '')} />
      <div className={'dd-fx drenaje' + (reciente('drenaje', 900) ? ' on' : '')} />
      <div className={'dd-fx patronum' + (reciente('patronum', 600) ? ' on' : '')} />
      <div className={'dd-fx bloqueo' + (reciente('bloqueo', 500) ? ' on' : '')} />
      <div className={'dd-fx sanar' + (reciente('rescatado', 1800) || reciente('episkey', 1400) ? ' on' : '')}>{[...Array(18)].map((_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 6) * 0.12}s` }} />)}</div>

      {/* Parte superior */}
      <div className="dd-top">
        <div className="dd-vit" aria-label={`Vitalidad ${hud?.vit ?? 100}`}><span className="dd-vit-l">Vitalidad</span><div className="dd-barra"><i style={{ width: `${hud?.vit ?? 100}%` }} className={(hud?.vit ?? 100) <= 30 ? 'baja' : ''} /></div><b>{hud?.vit ?? 100}</b></div>
        <div className="dd-reloj"><b>{mmss}</b><small>{['Duendecillos', 'Acromántulas', 'Dementores'][etapa] || 'Preparados'}</small></div>
        <div className="dd-pmtot"><b>{hud?.pm ?? 0}</b><small>PM</small></div>
      </div>
      <button className="dd-mudo" onClick={() => { setMudo(!mudo); silenciar(!mudo); }} aria-label={mudo ? 'Activar sonido' : 'Silenciar'}>{mudo ? '🔇' : '🔊'}</button>
      {motorRef.current?.usarTactil && !hud?.fin && <p className="dd-tactil">Deslizá el dedo para mirar alrededor</p>}
      {!motorRef.current?.usarTactil && <button className="dd-centrar" onClick={() => motorRef.current?.centrar()}>Centrar</button>}

      {/* Centro */}
      <div className={'dd-mira' + (hud?.apuntando ? ' fija' : '') + (hud?.hechizo === 'patronum' ? ' patronum' : '')} aria-hidden="true"><i /><i /><i /><i /></div>
      {hud?.indicadores.map((d, i) => <span key={i} className={'dd-flecha ' + d.tipo + (d.urg ? ' urg' : '')} style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, transform: `translate(-50%,-50%) rotate(${d.ang}rad)` }} />)}
      <div className="dd-msgs" aria-live="polite">{msgs.map(m => <p key={m.id} className={'dd-msg ' + m.tipo}>{m.t}</p>)}</div>

      {/* Episkey contextual */}
      {!caido && !hud?.fin && caidos.length > 0 && <div className="dd-ayuda">
        {caidos.map(c => (
          <div key={c.id + c.n} className="dd-ayuda-c">
            <Retrato j={c} foto={fotos[c.id]} size={42} />
            <span className="dd-quien"><b>{c.nombre}</b><small>{c.tipo === 'prof' ? c.label : 'Mago visitante'}</small>{c.casa && <CasaTag casa={c.casa} />}</span>
            <span className="dd-ayuda-t"><b>{Math.max(0, Math.ceil((c.hasta - ms) / 1000))}s</b><i style={{ width: `${Math.max(0, Math.min(100, ((c.hasta - ms) / R.CAIDO_MS) * 100))}%` }} /></span>
            <button className="dd-episkey" disabled={!!rescatando} onClick={() => lanzarEpiskey(c)}>{rescatando === c.id ? '…' : 'Lanzar Episkey'}</button>
          </div>
        ))}
      </div>}

      {/* Parte inferior */}
      {!hud?.fin && <div className="dd-bot">
        <button className={'dd-protego' + (hud?.protego.activo ? ' activo' : '') + ((hud?.protego.listo ?? 1) < 1 ? ' carga' : '')} disabled={caido || ms < 0 || (hud?.protego.listo ?? 1) < 1}
          onPointerDown={e => { e.preventDefault(); motorRef.current?.protego(); }} aria-label="Protego">
          <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" className="pista" /><circle cx="32" cy="32" r="29" className="prog" style={{ strokeDashoffset: 182.2 * (1 - (hud?.protego.listo ?? 1)) }} /></svg>
          <span>Protego</span>
        </button>
        <button className={'dd-hechizo ' + (hud?.hechizo || 'stupefy') + ((hud?.carga ?? 0) > 0 ? ' carga' : '')} disabled={caido || ms < 0}
          onPointerDown={e => { e.preventDefault(); motorRef.current?.lanzar(); }}>
          <span>{hud?.hechizo === 'patronum' ? 'Expecto Patronum' : 'Stupefy'}</span>
        </button>
      </div>}

      {/* Incapacitado */}
      {caido && !hud?.fin && <div className="dd-caido"><span className="dd-kicker">Incapacitado</span><b>{Math.max(0, Math.ceil((hud!.caidoHasta! - ms) / 1000))}</b><p>Tus compañeros pueden rescatarte con Episkey.<br />Si nadie llega, volverás solo al combate.</p></div>}
      {cuentaVisible && <div className="dd-cuenta"><span className="dd-kicker">{p.tipo === 'prueba' ? 'Práctica' : 'Defensa contra las Artes Oscuras'}</span><b key={cuenta}>{cuenta > 0 ? cuenta : '¡Ya!'}</b><p>Mové el celular para encontrar a las criaturas</p></div>}
      {cine === 'dementores' && <div className="dd-cine frio"><i className="barra a" /><i className="barra b" /><h2>¡Los dementores han llegado!</h2><p>Solo Expecto Patronum puede detenerlos</p></div>}
      {cine === 'fin' && <div className="dd-cine fin"><span className="dd-kicker">Ministerio de Magia</span><h2>La amenaza ha sido contenida</h2><p>Consolidando el informe del combate…</p></div>}
      {sinPerm && <div className="dd-cine permisos"><p>Para ver las criaturas a tu alrededor, volvé a habilitar la cámara y el movimiento.</p><button className="dd-cta" onClick={async () => { const r = await onPermisos(); if (motorRef.current) motorRef.current.usarTactil = !r.orientacion; setSinPerm(false); }}>Habilitar</button><button className="dd-sec" onClick={() => { if (motorRef.current) motorRef.current.usarTactil = true; setSinPerm(false); }}>Seguir sin cámara</button></div>}
    </div>
  );
}

function ResultadoJugador({ v, fotos, onSalir }: { v: Vista; fotos: Record<string, Foto>; onSalir: () => void }) {
  const r = v.resultado!;
  const yo = r.ranking.find(f => f.id === v.yo?.id);
  const pos = yo ? r.ranking.indexOf(yo) + 1 : 0;
  const credito = r.ganador && (v.partida?.tipo !== 'prueba') ? (() => { const g = r.ranking.find(f => f.id === r.ganador)!; return { casa: g.tipo === 'prof' ? g.casa : null, puntos: g.tipo === 'prof' && g.casa ? 10 : 0 }; })() : null;
  useEffect(() => { S.fin(); }, []);
  return (
    <div className="dd-final">
      <span className="dd-kicker">{v.partida?.tipo === 'prueba' ? 'Práctica terminada · sin puntos' : 'Informe del Ministerio'}</span>
      <h1>Resultados del combate</h1>
      {yo && <p className="dd-mio">Terminaste en el puesto <b>{pos}</b> con <b>{yo.pm} PM</b>.</p>}
      <Ranking r={r} fotos={fotos} sil={Object.fromEntries((v.sala || []).map(j => [j.id, j.sil ?? 0]))} yo={v.yo?.id} credito={credito} />
      <button className="dd-cta" onClick={onSalir}>Guardar la varita</button>
    </div>
  );
}
