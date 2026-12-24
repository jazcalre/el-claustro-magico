// El misterio de las runas: lo que ven los profesores. Los acertijos, las runas y el alfabeto están SOLO en los pergaminos físicos.
import React, { useEffect, useRef, useState } from 'react';
import { HOUSE, HouseId } from '../data';
import { MinistrySeal } from '../copa/art';
import { Crest } from '../ui/art';
import { reloj, responder, Ronda, RunasError, RunasV, useAhora, useRunas } from './api';
import './runas.css';

function Reloj({ r }: { r: Ronda }) {
  const now = useAhora();
  const antes = now < r.inicio;
  const [m, s] = reloj(antes ? r.inicio - now : r.fin - now);
  const ultimo = !antes && r.fin - now <= 60000;
  return (
    <div className={'cd ru-reloj' + (ultimo ? ' ultimo' : '')} role="timer" aria-label={antes ? 'La misión está por comenzar' : `Quedan ${m} minutos y ${s} segundos`}>
      <p className="cd-label">{antes ? 'Comienza en' : 'Tiempo restante'}</p>
      <div className="cd-boxes" aria-hidden="true"><span><b>{m}</b><i>min</i></span><span><b>{s}</b><i>seg</i></span></div>
    </div>
  );
}

export function RunasPantalla({ v, code, casa, setCasa, onV, refrescar, onClose }: {
  v: RunasV; code?: string; casa: HouseId; setCasa: (c: HouseId) => void; onV: (v: RunasV) => void; refrescar: () => void; onClose: () => void;
}) {
  const r = v.ronda;
  const now = useAhora();
  const [txt, setTxt] = useState('');
  const [msg, setMsg] = useState<{ tipo: 'no' | 'error'; t: string }>();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const fin = !!r && (r.estado === 'finalizada' || now >= r.fin);
  const jugando = !!r && !fin && now >= r.inicio;
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o; }; }, []);
  useEffect(() => { setTxt(''); setMsg(undefined); }, [r?.id, r?.casa]);
  useEffect(() => { if (fin) refrescar(); }, [fin]);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!r || busy) return;
    if (!txt.trim()) { setMsg({ tipo: 'error', t: 'Escribí la palabra secreta.' }); return; }
    setBusy(true); setMsg(undefined);
    try {
      const x = await responder(code, r.id, txt, r.ensayo ? casa : undefined);
      if (x.correcta) { input.current?.blur(); onV(x); }
      else { setMsg({ tipo: 'no', t: 'Las runas aún guardan su secreto. Volvé a intentarlo.' }); input.current?.select(); }
    } catch (e: any) {
      setMsg({ tipo: 'error', t: e.message });
      if (e instanceof RunasError && e.code !== 'conexion') refrescar();
    }
    setBusy(false);
  };
  return (
    <div className="ru-pag" role="dialog" aria-modal="true" aria-labelledby="ru-t">
      <div className="ru-in mision">
        <button className="link back" onClick={onClose}>Volver al Claustro</button>
        {r?.ensayo && <div className="ru-ensayo">
          <p><b>Ensayo.</b> Solo lo ve la Dirección y no cambia ningún puntaje.</p>
          <label>Responder como<select value={casa} onChange={e => setCasa(e.target.value as HouseId)}>{Object.values(HOUSE).map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
        </div>}
        <header className="mi-head">
          <MinistrySeal size={58} />
          <p className="mi-dep">El Torneo de las Cuatro Casas</p>
          <h1 id="ru-t">El misterio de las runas</h1>
        </header>
        {!r ? <div className="ru-caja"><p>Reúnanse con su casa. La misión comenzará para todos al mismo tiempo, cuando la Dirección dé la señal.</p></div> : <>
          {!fin && <Reloj r={r} />}
          {!fin && !r.resuelto && <div className="ru-caja consigna"><p>Las antiguas runas esconden un mensaje secreto. Descifren el pergamino que les ha sido entregado, resuelvan el acertijo e ingresen la palabra correcta antes de que se agote el tiempo.</p></div>}
          {r.resuelto ? (
            <div className="ru-caja ru-ok" role="status">
              {r.casa && <Crest house={r.casa} size={72} />}
              <h2>¡Misterio resuelto!</h2>
              <p>{r.resuelto === 'primera' ? 'Han demostrado su dominio de las runas antiguas.' : 'Han descifrado correctamente las runas antiguas.'}</p>
            </div>
          ) : fin ? (
            <div className="ru-caja" role="status"><h2>El tiempo se agotó</h2><p>Las runas vuelven a guardar silencio. Ya no se aceptan respuestas.</p></div>
          ) : r.casa ? (
            <form className="ru-form" onSubmit={enviar}>
              <label htmlFor="ru-palabra">Palabra secreta</label>
              <input id="ru-palabra" ref={input} value={txt} onChange={e => { setTxt(e.target.value); setMsg(undefined); }} maxLength={60} disabled={!jugando}
                autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="send" aria-describedby="ru-msg" />
              <button className="btn primary wide" disabled={!jugando || busy}>{busy ? 'Validando…' : 'Validar respuesta'}</button>
              <p id="ru-msg" className={'ru-msg ' + (msg?.tipo || '')} role="status">{msg?.t}</p>
            </form>
          ) : <p className="info">La Dirección acompaña la misión, pero no ingresa respuestas.</p>}
        </>}
      </div>
    </div>
  );
}

/** Vive en toda la app: se abre sola cuando empieza la ronda y deja un acceso a mano mientras está en juego. */
export function RunasMision({ code, abrir }: { code: string; abrir: number }) {
  const [casa, setCasa] = useState<HouseId>('gryffindor');
  const { v, poner, refrescar } = useRunas(code, casa);
  const [abierta, setAbierta] = useState(false);
  const visto = useRef(abrir);
  useEffect(() => { if (abrir !== visto.current) { visto.current = abrir; refrescar(); setAbierta(true); } }, [abrir]);
  const r = v?.ronda;
  const viva = !!r && r.estado !== 'finalizada';
  useEffect(() => {
    if (!r || !viva) return;
    const k = 'runas-abierta';
    try { if (sessionStorage.getItem(k) === r.id) return; sessionStorage.setItem(k, r.id); } catch { /* sin almacenamiento */ }
    setAbierta(true);
  }, [r?.id, viva]);
  if (!v?.visible) return null;
  if (abierta) return <RunasPantalla v={v} code={code} casa={casa} setCasa={setCasa} onV={poner} refrescar={refrescar} onClose={() => setAbierta(false)} />;
  if (r && !viva) return null;
  return <button className="ru-pill" onClick={() => setAbierta(true)}>✦ El misterio de las runas{r?.ensayo ? ' · ensayo' : ''}</button>;
}
