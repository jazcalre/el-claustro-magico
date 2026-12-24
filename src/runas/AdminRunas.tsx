// Panel de la Dirección: «El misterio de las runas».
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { HOUSE, HouseId } from '../data';
import { fmtCorta } from '../copa/api';
import { AdminRonda, AdminV, reloj, runasAdmin, runasPost, useAhora, useRunas } from './api';
import { RunasPantalla } from './Runas';
import './runas.css';

const mmss = (ms: number) => reloj(ms).join(':');
const tardo = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)} min ${s % 60} s`; };

export function AdminRunas() {
  const [a, setA] = useState<AdminV>();
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [conf, setConf] = useState<'oficial' | 'finalizar' | 'anular'>();
  const [anular, setAnular] = useState('');
  const [min, setMin] = useState<string>();
  const [pal, setPal] = useState<string[]>();
  const [ensayo, setEnsayo] = useState(false);
  const load = async () => { try { setA(await runasAdmin()); setErr(''); } catch (e: any) { setErr(e.message); } };
  useEffect(() => { load(); const i = setInterval(() => document.visibilityState === 'visible' && load(), 3000); return () => clearInterval(i); }, []);
  useEffect(() => { if (ok) { const t = setTimeout(() => setOk(''), 5000); return () => clearTimeout(t); } }, [ok]);
  const act = async (body: any, msg: string) => {
    setBusy(true); setErr('');
    try { setA(await runasPost(body)); setOk(msg); setConf(undefined); return true; }
    catch (e: any) { setErr(e.message); return false; }
    finally { setBusy(false); }
  };
  if (!a) return <div className="a-form"><div className="a-card"><h2>El misterio de las runas</h2><p className="info">{err || 'Consultando al Ministerio…'}</p>{err && <button className="abtn" onClick={load}>Reintentar</button>}</div></div>;
  const viva = a.actual && a.actual.estado !== 'finalizada' ? a.actual : null;
  const minutos = min ?? String(a.duracion_seg / 60);
  const palabras = pal ?? a.palabras;
  return (
    <div className="a-form">
      {ensayo && createPortal(<Ensayo onClose={() => { setEnsayo(false); load(); }} />, document.body)}
      <div className="a-card">
        <h2>El misterio de las runas</h2>
        <p>Misión presencial: <b>{a.habilitada ? 'habilitada, los profesores la ven' : 'oculta'}</b></p>
        <p className="a-hint">{a.habilitada ? 'El reloj no arranca solo: lo iniciás vos.' : 'Al habilitarla, a cada profesor le llega un aviso a la campana y ve la misión en espera. El reloj no arranca hasta que lo inicies.'}</p>
        <div className="a-btns">
          {a.habilitada ? <button className="abtn" disabled={busy || viva?.tipo === 'oficial'} onClick={() => act({ accion: 'habilitar', valor: false }, 'Misión oculta.')}>Ocultar la misión</button>
            : <button className="abtn primary" disabled={busy} onClick={() => act({ accion: 'habilitar', valor: true }, 'Misión habilitada.')}>Habilitar la misión</button>}
        </div>
        {ok && <p className="ok-msg" role="status">{ok}</p>}
        {err && <p className="error left" role="alert">{err}</p>}
      </div>

      <div className="a-card">
        <h3>Ronda oficial</h3>
        {!a.oficial && <>
          <p className="a-hint">La primera casa que acierte recibe {a.puntos} puntos, una sola vez. Todos ven arrancar el reloj a la vez, unos segundos después de que toques iniciar.</p>
          <div className="a-btns">{conf === 'oficial'
            ? <div className="cer-conf"><p>Empieza la ronda que cuenta para la Copa: {a.duracion_seg / 60} minutos para todos. ¿Ya tienen los pergaminos?</p><button className="abtn primary" disabled={busy} onClick={() => act({ accion: 'iniciar', tipo: 'oficial' }, 'Ronda oficial iniciada.')}>Iniciar ahora</button><button className="abtn" onClick={() => setConf(undefined)}>Volver</button></div>
            : <button className="abtn primary" disabled={busy || !a.habilitada || !!viva} onClick={() => setConf('oficial')}>Iniciar el contador para todos</button>}</div>
          {!a.habilitada && <p className="a-hint">Para iniciarla, primero habilitá la misión.</p>}
        </>}
        {a.oficial && <Resultado r={a.oficial} />}
        {a.oficial?.ganadora && (a.credito && a.credito.casa === a.oficial.ganadora
          ? <p>✓ <b>+{a.credito.puntos} puntos acreditados a {HOUSE[a.credito.casa].name}</b> en la Copa, una sola vez.</p>
          : <p className="a-hint warn">Los puntos todavía no figuran en la Copa. Si sigue así en unos segundos, avisá antes de la ceremonia.</p>)}
        {a.oficial && <div className="a-btns">{conf === 'anular'
          ? <div className="cer-conf"><p>Se borra el resultado oficial, se retiran los puntos y podés jugarla de nuevo. Escribí ANULAR para confirmar.</p><input aria-label="Escribí ANULAR" value={anular} onChange={e => setAnular(e.target.value)} /><button className="abtn danger" disabled={busy || anular !== 'ANULAR'} onClick={() => act({ accion: 'anular', confirmar: anular }, 'Ronda oficial anulada.')}>Anular</button><button className="abtn" onClick={() => setConf(undefined)}>Volver</button></div>
          : <button className="abtn small danger" onClick={() => { setAnular(''); setConf('anular'); }}>Anular la ronda oficial…</button>}</div>}
      </div>

      {viva && <div className="a-card">
        <h3>{viva.tipo === 'oficial' ? 'Ronda oficial' : 'Ensayo'} en juego</h3>
        <Restante r={viva} />
        <div className="a-btns">{conf === 'finalizar'
          ? <div className="cer-conf"><p>Se cierra el ingreso de respuestas para todos y no se puede reanudar. ¿Finalizar?</p><button className="abtn danger" disabled={busy} onClick={() => act({ accion: 'finalizar' }, 'Ronda finalizada.')}>Finalizar ahora</button><button className="abtn" onClick={() => setConf(undefined)}>Volver</button></div>
          : <button className="abtn danger" disabled={busy} onClick={() => setConf('finalizar')}>Finalizar la {viva.tipo === 'oficial' ? 'misión' : 'ronda de ensayo'}</button>}</div>
      </div>}

      <div className="a-card">
        <h3>Ensayos</h3>
        <p className="a-hint">Solo los ve la Dirección: los profesores no se enteran y no se mueve ningún punto. En la pantalla de ensayo elegís con qué casa responder.</p>
        {a.actual?.tipo === 'ensayo' && <Resultado r={a.actual} />}
        <div className="a-btns">
          {!viva && <button className="abtn" disabled={busy} onClick={async () => { if (await act({ accion: 'iniciar', tipo: 'ensayo' }, 'Ensayo iniciado.')) setEnsayo(true); }}>Iniciar un ensayo</button>}
          {viva?.tipo === 'ensayo' && <button className="abtn primary" onClick={() => setEnsayo(true)}>Abrir la pantalla de ensayo</button>}
        </div>
      </div>

      <div className="a-card">
        <h3>Configuración</h3>
        <label>Duración (minutos)<input type="number" inputMode="numeric" min={1} max={120} step={1} value={minutos} onChange={e => setMin(e.target.value)} /></label>
        {viva && <p className="a-hint">Hay una ronda en juego: al guardar, el reloj de todos cambia en el momento.</p>}
        <div className="a-btns"><button className="abtn small" disabled={busy || Number(minutos) * 60 === a.duracion_seg} onClick={async () => { if (await act({ accion: 'config', duracion_seg: Number(minutos) * 60 }, 'Duración guardada.')) setMin(undefined); }}>Guardar duración</button></div>
        <p><b>Palabras válidas</b></p>
        <div className="ru-pal">{palabras.map((w, i) => <input key={i} aria-label={`Palabra válida ${i + 1}`} value={w} maxLength={40} autoCapitalize="characters" onChange={e => setPal(palabras.map((x, j) => (j === i ? e.target.value : x)))} />)}</div>
        <p className="a-hint">Cualquier casa puede responder cualquiera de las cuatro. No importan mayúsculas, tildes ni espacios.</p>
        <div className="a-btns"><button className="abtn small" disabled={busy || !pal} onClick={async () => { if (await act({ accion: 'config', palabras }, 'Palabras guardadas.')) setPal(undefined); }}>Guardar palabras</button></div>
      </div>
    </div>
  );
}

function Restante({ r }: { r: AdminRonda }) {
  const now = useAhora();
  return <p><span className="ru-tiempo">{mmss(now < r.inicio ? r.inicio - now : r.fin - now)}</span> <span className="a-hint">{now < r.inicio ? 'para que empiece' : 'restantes'}</span></p>;
}

function Resultado({ r }: { r: AdminRonda }) {
  const g = r.casas.find(c => c.gano);
  const fin = r.estado === 'finalizada';
  return <>
    <p className="a-hint">Iniciada {fmtCorta(r.inicio)}{fin ? ` · ${r.manual ? 'finalizada a mano' : 'tiempo agotado'}` : ' · en juego'}</p>
    {g ? <p>{r.tipo === 'ensayo' ? 'Ganaría' : 'Casa ganadora:'} <b>{HOUSE[g.casa].name}</b>{g.tardo !== null ? `, en ${tardo(g.tardo)}` : ''}</p> : <p>{fin ? 'Ninguna casa lo resolvió: no hay puntos.' : 'Todavía no lo resolvió ninguna casa.'}</p>}
    <table className="a-table"><thead><tr><th>Casa</th><th>Desafío</th><th>Tiempo</th><th>Quién y qué palabra</th></tr></thead><tbody>
      {r.casas.map(c => <tr key={c.casa}><td>{HOUSE[c.casa].name}</td><td>{c.resuelto ? (c.gano ? '✓ Primera' : '✓ Resuelto') : '—'}</td><td>{c.tardo !== null ? tardo(c.tardo) : '—'}</td><td>{c.resuelto ? [c.prof || (r.tipo === 'ensayo' ? 'Dirección' : ''), c.palabra].filter(Boolean).join(' · ') : '—'}</td></tr>)}
    </tbody></table>
  </>;
}

function Ensayo({ onClose }: { onClose: () => void }) {
  const [casa, setCasa] = useState<HouseId>('gryffindor');
  const { v, poner, refrescar } = useRunas(undefined, casa);
  if (!v) return null;
  return <RunasPantalla v={v} casa={casa} setCasa={setCasa} onV={poner} refrescar={refrescar} onClose={onClose} />;
}
