// Control de la ceremonia (celular de la Dirección). El ensayo usa exactamente los mismos controles, sobre otro estado y otro enlace.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { call } from './api';
import { Ambiente, Escenas } from './Ceremonia';
import { Cer, CerAdmin, Def, Escena, escuchar, fotoDe, fotoEn, Lista, Modo, Recursos, useRecursos } from './proyeccion';

const BOTONES: [Escena, string, boolean, boolean][] = [   // escena, texto, espera a las pruebas, pide confirmación
  ['bienvenida', '1 · Mostrar bienvenida', false, false], ['recuerdos', '2 · Proyectar recuerdos del Claustro', false, false], ['custodia', '3 · Mostrar relojes bajo custodia', false, false],
  ['distinciones', '4 · Distinciones del Claustro', true, false], ['cuenta', '5 · Iniciar cuenta regresiva', true, true], ['revelacion', '6 · Revelar puntuaciones', true, true], ['campeon', '7 · Proclamar casa ganadora', true, true],
];
const NOMBRE: Record<Escena, string> = { bienvenida: 'Bienvenida', recuerdos: 'Recuerdos del Claustro', custodia: 'Relojes bajo custodia', distinciones: 'Distinciones del Claustro', cuenta: 'Cuenta regresiva', revelacion: 'Revelación de puntuaciones', campeon: 'Proclamación' };
const nombres = (l: { nombre: string }[]) => l.map(x => x.nombre).join(' y ');

export function CeremoniaControl() {
  const [modo, setModo] = useState<Modo>('oficial');
  return <Control key={modo} modo={modo} cambiar={setModo} />;
}

/** El escenario del proyector en miniatura, al ancho de la tarjeta. */
function Mini({ c, rec, now }: { c: Cer; rec: Recursos; now: () => number }) {
  const caja = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = caja.current!, medir = () => el.style.setProperty('--k', String(el.clientWidth / 1280)); medir();
    if (typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(medir); o.observe(el); return () => o.disconnect();
  }, []);
  return <div className="cer-prev" ref={caja}><div className="cer-prev-in"><div className="gc-root mini"><div className="gc-stage"><Ambiente despejada={c.escena === 'distinciones'} /><Escenas c={c} rec={rec} now={now} muda /></div></div></div></div>;
}

function Control({ modo, cambiar }: { modo: Modo; cambiar: (m: Modo) => void }) {
  const ensayo = modo === 'ensayo';
  const [c, setC] = useState<CerAdmin>();
  const [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const [secs, setSecs] = useState<number>(), [conf, setConf] = useState<Escena>(), [segF, setSegF] = useState('');
  const [, tic] = useState(0);
  const off = useRef(0), n = useRef(0), ultima = useRef(0), botones = useRef<HTMLDivElement>(null);
  const now = () => Date.now() + off.current;
  const load = async (completo = false) => {
    const yo = ++n.current;
    try {
      const j: CerAdmin = await call('/api/ceremonia', 'GET', undefined, undefined, `?modo=${modo}${completo ? '&completo=1' : ''}`);
      if (yo < ultima.current && !completo) return;
      const o = j.server_now - Date.now(); if (Math.abs(o - off.current) > 400) off.current = o;
      if (yo >= ultima.current) { ultima.current = yo; setC(x => ({ ...x, ...j })); }
      else setC(x => ({ ...j, ...x, distinciones: j.distinciones, definiciones: j.definiciones, pruebas: j.pruebas, profes: j.profes }));   // llegó tarde: solo aporta lo que las consultas cortas no traen
      setErr('');
    } catch (e: any) { setErr(e.message); }
  };
  useEffect(() => {
    let i = 0; load(true);
    const iv = setInterval(() => { if (document.visibilityState === 'visible') { load(++i % 6 === 0); } tic(x => x + 1); }, 1500), chau = escuchar(() => load());
    return () => { clearInterval(iv); chau(); };
  }, []);
  useEffect(() => { if (ok) { const t = setTimeout(() => setOk(''), 4000); return () => clearTimeout(t); } }, [ok]);
  useEffect(() => { if (c && !segF) setSegF(String(c.recuerdos.seg)); }, [c?.recuerdos.seg]);
  const rec = useRecursos({ modo, galeria_at: c?.galeria_at, enRecuerdos: c?.escena === 'recuerdos', activo: !!c });
  if (!c) return <div className="a-form cer"><p className="info">{err || 'Conectando con el Gran Comedor…'}</p>{ensayo && <button className="abtn" onClick={() => cambiar('oficial')}>Volver a la ceremonia oficial</button>}</div>;

  const act = async (body: any, msg: string) => {
    setBusy(true); setConf(undefined); setErr('');
    try { await call('/api/ceremonia', 'POST', undefined, { modo, version: c.version, ...body }); await load(true); setOk(msg); return true; }
    catch (e: any) { await load(true); setErr(e.message); return false; }
    finally { setBusy(false); }
  };
  const conectado = !!c.proyector_visto_at && now() - Date.parse(c.proyector_visto_at) < 8000;
  const link = `${location.origin}/${ensayo ? 'ensayo' : 'gran-comedor'}?k=${c.clave}`;
  const p = c.pruebas, listas = ensayo || (!!p && p.listas === p.total);
  const go = (escena: Escena) => act({ accion: 'escena', escena, cuenta_seg: secs ?? c.cuenta_seg }, `En pantalla: ${NOMBRE[escena]}`);

  /* Distinciones: en cartel, la actual y lo que viene */
  const todas = c.distinciones || [], cartel = todas.filter(x => x.activa && x.ganadores.length && !c.omitidas.includes(x.id));
  const enDist = c.escena === 'distinciones' && !!c.dist, i = Math.max(0, cartel.findIndex(x => x.id === c.distincion)), actual: Lista | undefined = cartel[i];
  const revelada = enDist && !!c.dist!.revelada, sigue = cartel[i + 1];
  const prox: { x: Lista; revela: boolean } | null = !actual ? null : !enDist ? { x: actual, revela: c.reveladas.includes(actual.id) } : !revelada ? { x: actual, revela: true } : sigue ? { x: sigue, revela: c.reveladas.includes(sigue.id) } : null;
  const dia = (k: number, rev: boolean) => `Diapositiva ${k * 2 + (rev ? 2 : 1)} de ${cartel.length * 2}`;
  const dist = (orden: string, msg: string, extra: any = {}) => act({ accion: 'distincion', orden, ...extra }, msg);
  const verProx = listas && prox && (enDist || c.escena === 'custodia');
  const sin = rec.lista.filter(x => !x.src), fijos = rec.lista.filter(x => x.src && !x.animado);
  const omit = todas.filter(x => c.omitidas.includes(x.id)), faltan = todas.filter(x => x.activa && !x.ganadores.length);
  const nf = rec.fotos.length, fi = fotoEn(c.recuerdos, now()), fpos = nf ? ((fi % nf) + nf) % nf + 1 : 0;
  const recu = (orden: string, msg: string, extra: any = {}) => act({ accion: 'recuerdos', orden, ...extra }, msg);

  return (
    <div className={'a-form cer' + (ensayo ? ' cer-ens' : '')}>
      {c.falta_sql && <p className="a-hint warn" role="alert">Para usar los recuerdos, las distinciones y el ensayo falta correr el SQL 15 (15-ceremonia.sql) en Supabase. El resto de la ceremonia funciona como siempre.</p>}
      <div className="a-card">
        <h2>{ensayo ? 'Ensayo de la ceremonia' : 'Control de la ceremonia'}</h2>
        {ensayo && <p className="a-hint">Modo prueba: los ganadores y los puntajes son ficticios. Nada de lo que hagas acá toca la ceremonia oficial, los puntos ni las misiones.</p>}
        <p className={'cer-con ' + (conectado ? 'on' : 'off')}>{conectado ? 'Proyector conectado' : 'Proyector sin conexión'}{conectado && c.precarga ? ` · Cromos precargados ${c.precarga}` : ''}</p>
        <p>{ensayo && c.activo === false ? 'El ensayo no está iniciado.' : <>Escena activa: <b>{NOMBRE[c.escena]}</b></>}{c.proclamado_at ? ' · Resultados publicados en los celulares' : ''}</p>
        {ensayo && <div className="a-btns">
          {c.activo === false ? <button className="abtn primary" disabled={busy} onClick={() => act({ accion: 'ensayo', orden: 'iniciar' }, 'Ensayo iniciado.')}>Iniciar ensayo</button> : <>
            <button className="abtn" disabled={busy} onClick={() => act({ accion: 'ensayo', orden: 'reiniciar' }, 'Ensayo reiniciado, con otros ganadores ficticios.')}>Reiniciar ensayo</button>
            <button className="abtn" disabled={busy} onClick={() => act({ accion: 'ensayo', orden: 'finalizar' }, 'Ensayo finalizado.')}>Finalizar ensayo</button></>}
        </div>}
        <div className="a-btns">
          <a className="abtn" href={link} target="_blank" rel="noopener">{ensayo ? 'Abrir proyección de prueba' : 'Abrir pantalla de proyección'}</a>
          <button className="abtn" onClick={() => navigator.clipboard?.writeText(link).then(() => setOk(ensayo ? 'Enlace de prueba copiado.' : 'Enlace del proyector copiado.'), () => setErr('El navegador no permitió copiar.'))}>{ensayo ? 'Copiar enlace de proyección de prueba' : 'Copiar enlace'}</button>
        </div>
        {ensayo ? <p className="a-hint">En el navegador de la tele podés escribir: <b className="cer-url">{link.replace(/^https?:\/\//, '')}</b></p>
          : <p className="a-hint">Abrí ese enlace en la computadora del proyector o en la tele y tocá «Activar sonido y pantalla completa». No lo compartas: muestra los puntajes cuando se revelan.</p>}
        {ensayo ? <button className="abtn" onClick={() => cambiar('oficial')}>Volver a la ceremonia oficial</button> : <button className="abtn" disabled={c.falta_sql} onClick={() => cambiar('ensayo')}>Ensayar ceremonia</button>}
        {rec.listo && (sin.length > 0 || fijos.length > 0) && <p className="error left" role="alert">
          {sin.length > 0 && <>Sin cromo cargado: {sin.map(x => x.nombre).join(', ')}. En su lugar aparece el escudo de su casa. </>}
          {fijos.length > 0 && <>Con cromo sin animación: {fijos.map(x => x.nombre).join(', ')}. </>}Los cromos animados (GIF) se cargan en Administración → Fotos.</p>}
      </div>

      <div className="a-card">
        <div className={verProx ? 'cer-dos' : ''}>
        <div><h3>En la pantalla ahora</h3>
        <Mini c={c} rec={rec} now={now} /></div>
        {verProx && <div>
          <h3>Próxima diapositiva</h3>
          <Mini c={{ ...c, activo: true, escena: 'distinciones', dist: { id: prox.x.id, titulo: prox.x.titulo, descripcion: prox.x.descripcion, pulso: 0, revelada: prox.revela ? { ganadores: prox.x.ganadores, dato: prox.x.dato } : null } }} rec={rec} now={now} />
        </div>}
        </div>
      </div>

      {c.escena === 'recuerdos' && <div className="a-card">
        <h3>Recuerdos del Claustro</h3>
        <p>{!rec.listo ? 'Buscando las fotografías…' : nf ? <>Foto <b>{fpos}</b> de {nf}{c.recuerdos.pausada ? ' · En pausa' : ` · Cambia cada ${c.recuerdos.seg} segundos`}</> : 'Todavía no hay fotografías. La pantalla muestra el escudo del Claustro.'}</p>
        <div className="cer-par">
          <button className="abtn" disabled={busy || !nf} onClick={() => recu('anterior', 'Foto anterior.')}>‹ Fotografía anterior</button>
          <button className="abtn" disabled={busy || !nf} onClick={() => recu('siguiente', 'Foto siguiente.')}>Siguiente fotografía ›</button>
        </div>
        <button className="abtn primary" disabled={busy} onClick={() => (c.recuerdos.pausada ? recu('reanudar', 'Reproducción reanudada.') : recu('pausar', 'Reproducción en pausa.'))}>{c.recuerdos.pausada ? 'Reanudar reproducción' : 'Pausar reproducción'}</button>
        <div className="cer-seg"><label>Segundos por foto<input type="number" inputMode="numeric" min={3} max={60} value={segF} onChange={e => setSegF(e.target.value)} /></label>
          <button className="abtn" disabled={busy || Number(segF) === c.recuerdos.seg} onClick={() => recu('duracion', 'Duración guardada.', { seg: Number(segF) })}>Guardar duración</button></div>
        <button className="abtn" disabled={busy} onClick={() => recu('actualizar', 'Galería actualizada.')}>Actualizar galería</button>
        {rec.fuente === 'album' ? <p className="a-hint">Son las fotos del álbum «El Claustro Mágico» de Google Fotos: las del Diario y las de las misiones. Las nuevas entran solas en uno o dos minutos; los videos no se proyectan. Para sacar una, usá «Excluir» en Administración → Google Fotos.</p>
          : <p className="a-hint">El álbum de Google Fotos todavía no tiene nada sincronizado: mientras tanto se usan las fotos del Diario. Sincronizalo en Administración → Google Fotos.</p>}
        {!!rec.pendientes && <p className="a-hint warn">{rec.pendientes === 1 ? 'Hay 1 foto que todavía no entró' : `Hay ${rec.pendientes} fotos que todavía no entraron`} al álbum. Tocá «Actualizar galería» o revisá Administración → Google Fotos.</p>}
      </div>}

      {(enDist || (listas && c.escena === 'custodia' && actual)) && <div className="a-card cer-dist">
        <h3>Distinciones del Claustro</h3>
        {actual ? <>
          <p>{enDist ? <><b>{c.dist!.titulo}</b> · {revelada ? 'Ganador revelado' : 'Presentada, sin revelar'}<br /><small>{dia(i, revelada)} · Distinción {i + 1} de {cartel.length}</small></> : <>Lista para presentar: <b>{actual.titulo}</b></>}</p>
          {(!enDist || !revelada) ? <p className="cer-secreto"><small>Solo para vos</small>{actual.titulo}: <b>{nombres(actual.ganadores)}</b>{actual.ganadores.length > 1 ? ' (empate)' : ''}<br />{actual.dato}{actual.detalle ? ` · ${actual.detalle}` : ''}</p>
            : sigue ? <p className="cer-secreto"><small>Solo para vos · Próxima</small>{sigue.titulo}: <b>{nombres(sigue.ganadores)}</b>{sigue.ganadores.length > 1 ? ' (empate)' : ''}<br />{sigue.dato}{sigue.detalle ? ` · ${sigue.detalle}` : ''}</p>
              : <p className="a-hint">Era la última distinción. La cuenta regresiva empieza solo cuando vos lo decidas.</p>}
          {!enDist ? <button className="abtn primary cer-grande" disabled={busy} onClick={() => go('distinciones')}>Presentar distinción</button>
            : !revelada ? <button className="abtn primary cer-grande" disabled={busy} onClick={() => dist('revelar', 'Ganador revelado.')}>Revelar ganador</button>
              : sigue ? <button className="abtn primary cer-grande" disabled={busy} onClick={() => dist('siguiente', `Presentada: ${sigue.titulo}`)}>Siguiente distinción</button>
                : <button className="abtn primary cer-grande" disabled={busy} onClick={() => { setConf('cuenta'); botones.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>Continuar hacia la cuenta regresiva</button>}
          {enDist && <>
            <div className="cer-par">
              <button className="abtn" disabled={busy || i === 0} onClick={() => dist('anterior', 'Distinción anterior.')}>‹ Distinción anterior</button>
              {!revelada ? <button className="abtn" disabled={busy || !sigue} onClick={() => dist('siguiente', 'Distinción siguiente.')}>Siguiente distinción ›</button> : <button className="abtn" disabled={busy} onClick={() => dist('presentar', 'Nombre oculto otra vez.', { id: actual.id })}>Volver a ocultar</button>}
              <button className="abtn" disabled={busy} onClick={() => dist('repetir', 'Animación repetida.')}>Repetir animación</button>
              <button className="abtn" disabled={busy} onClick={() => dist('omitir', 'Distinción omitida.')}>Omitir distinción</button>
            </div>
            <button className="abtn" disabled={busy} onClick={() => go('custodia')}>Volver a la pantalla ambiental</button>
            {(!revelada || sigue) && <button className="abtn" disabled={busy} onClick={() => { setConf('cuenta'); botones.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>Continuar hacia la cuenta regresiva</button>}
          </>}
        </> : <p className="info">No quedan distinciones para presentar.</p>}
        {omit.length > 0 && <div className="cer-omit"><p className="a-hint">Omitidas:</p>{omit.map(x => <button key={x.id} className="abtn small" disabled={busy} onClick={() => dist('presentar', `Presentada: ${x.titulo}`, { id: x.id })}>Recuperar «{x.titulo}»</button>)}</div>}
      </div>}

      <div className="a-card" ref={botones}>
        <h3>Escenas</h3>
        {p && !listas && <p className="error left">Faltan pruebas presenciales por finalizar ({p.listas}/{p.total}). Hasta entonces solo se pueden proyectar las escenas ambientales: bienvenida, recuerdos del Claustro y relojes bajo custodia. Las distinciones, la cuenta regresiva, las puntuaciones y la proclamación se habilitan al terminar las {p.total}.</p>}
        <label>Duración de la cuenta regresiva<select value={secs ?? c.cuenta_seg} onChange={e => setSecs(Number(e.target.value))}><option value={5}>5 segundos</option><option value={10}>10 segundos</option><option value={30}>30 segundos</option></select></label>
        <label className="chk"><input type="checkbox" checked={c.sonido} onChange={e => act({ accion: 'sonido', sonido: e.target.checked }, e.target.checked ? 'Sonido activado.' : 'Sonido desactivado.')} /> Sonido en el proyector</label>
        <div className="cer-btns">
          {BOTONES.map(([e, l, espera, pide]) => conf === e
            ? <div key={e} className="cer-conf"><p>{ensayo ? (e === 'campeon' ? '¿Proclamar ahora? Es una casa ficticia: no se publica nada.' : '¿Seguro? En el ensayo se muestran puntuaciones ficticias.') : e === 'campeon' ? '¿Proclamar ahora? Se publican los resultados en todos los celulares y en el Diario.' : '¿Seguro? Esto muestra los resultados reales en el proyector.'}</p><button className="abtn primary" disabled={busy} onClick={() => go(e)}>Confirmar</button><button className="abtn" onClick={() => setConf(undefined)}>Cancelar</button></div>
            : <button key={e} className={'abtn' + (c.escena === e && c.activo !== false ? ' primary' : '')} disabled={busy || (espera && !listas) || (c.falta_sql && (e === 'recuerdos' || e === 'distinciones')) || (ensayo && c.activo === false)} onClick={() => (pide ? setConf(e) : go(e))}>{l}</button>)}
        </div>
        {ok && <p className="ok-msg" role="status">{ok}</p>}
        {err && <p className="error left" role="alert">{err}</p>}
      </div>

      {!ensayo && !c.falta_sql && c.definiciones && <Revision c={c} faltan={faltan} busy={busy} guardar={lista => act({ accion: 'distinciones_guardar', lista }, 'Distinciones guardadas.')} />}
    </div>
  );
}

/** Revisión previa: títulos, orden, cuáles se entregan y a quién se reconoce si hay empate. */
function Revision({ c, faltan, busy, guardar }: { c: CerAdmin; faltan: Lista[]; busy: boolean; guardar: (l: Def[]) => Promise<boolean> }) {
  const [abierta, setAbierta] = useState(false), [ed, setEd] = useState<Def[]>();
  const defs = ed || c.definiciones!, res = (id: string) => c.distinciones?.find(x => x.id === id);
  const upd = (i: number, x: Partial<Def>) => setEd(defs.map((d, j) => (j === i ? { ...d, ...x } : d)));
  const mover = (i: number, d: number) => { const l = [...defs], [x] = l.splice(i, 1); l.splice(i + d, 0, x); setEd(l); };
  const alternar = (l: string[] | undefined, id: string) => (l?.includes(id) ? l.filter(x => x !== id) : [...(l || []), id]);
  return (
    <div className="a-card">
      <button className="a-sum" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}><span className="grow"><strong>Revisar y configurar las distinciones</strong><small>{faltan.length ? `Sin resultados todavía: ${faltan.map(x => x.titulo).join(', ')}` : 'Todas tienen ganador'}</small></span><span>{abierta ? '▾' : '›'}</span></button>
      {abierta && <div className="a-form">
        <p className="a-hint">Son honoríficas: no suman puntos a ninguna casa. Los ganadores salen de los resultados oficiales confirmados; los magos visitantes y la anfitriona no compiten. Las que no tienen resultado se saltean solas. Esta información la ves solo vos.</p>
        {defs.map((d, i) => { const r = res(d.id), esp = d.id === 'especial'; return (
          <div key={d.id} className={'cer-def' + (d.activa ? '' : ' off')}>
            <div className="cer-def-top"><label className="chk"><input type="checkbox" checked={d.activa} onChange={e => upd(i, { activa: e.target.checked })} /> {d.titulo}</label><span className="grow" />
              <button className="abtn small" disabled={i === 0} aria-label={`Subir ${d.titulo}`} onClick={() => mover(i, -1)}>↑</button><button className="abtn small" disabled={i === defs.length - 1} aria-label={`Bajar ${d.titulo}`} onClick={() => mover(i, 1)}>↓</button></div>
            {!esp && r && <p>{r.ganadores.length ? <><b>{nombres(r.ganadores)}</b> · {r.dato}{r.detalle ? <><br /><small>{r.detalle}</small></> : null}</> : <i>{r.falta}</i>}</p>}
            {!esp && r && r.empatados.length > 1 && <div className="cer-emp"><small>Hay empate. Podés reconocer a todos o elegir:</small>{r.empatados.map(g => <label key={g.id} className="chk"><input type="checkbox" checked={!d.sin?.includes(g.id)} onChange={() => upd(i, { sin: alternar(d.sin, g.id) })} /> {g.nombre}</label>)}</div>}
            {esp && d.activa && <div className="cer-emp"><small>La decidís vos: sirve para reemplazar una distinción sin resultados.</small>{c.profes?.map(g => <label key={g.id} className="chk"><input type="checkbox" checked={!!d.ids?.includes(g.id)} onChange={() => upd(i, { ids: alternar(d.ids, g.id) })} /> {g.nombre}</label>)}<label>Motivo que se muestra<input value={d.motivo || ''} maxLength={120} onChange={e => upd(i, { motivo: e.target.value })} /></label></div>}
            {d.activa && <><label>Título<input value={d.titulo} maxLength={60} onChange={e => upd(i, { titulo: e.target.value })} /></label><label>Descripción<textarea rows={2} maxLength={200} value={d.descripcion} onChange={e => upd(i, { descripcion: e.target.value })} /></label></>}
          </div>); })}
        <div className="a-btns"><button className="abtn primary" disabled={!ed || busy} onClick={async () => { if (await guardar(defs)) setEd(undefined); }}>Guardar distinciones</button>{ed && <button className="abtn" onClick={() => setEd(undefined)}>Descartar cambios</button>}</div>
      </div>}
    </div>
  );
}
