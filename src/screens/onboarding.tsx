import React, { useEffect, useMemo, useState } from 'react';
import { ADDRESS, HOUSE, MAPS_URL, Prof } from '../data';
import { REMOTE, saveCodeFrom } from '../remote';
import { Flourish, Seal, Trail } from '../ui/art';
import { ProfFrame } from '../ui/avatar';

/* Borde rasgado: polígono con un ruido fijo para que el papel parezca arrancado a mano */
export function torn(seed: number, top: boolean, bottom: boolean) {
  let s = seed;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const pts: string[] = [];
  const n = 22;
  for (let i = 0; i <= n; i++) pts.push(`${(i / n) * 100}% ${top ? r() * 1.6 : 0}%`);
  for (let i = 1; i < 10; i++) pts.push(`${100 - r() * 1.4}% ${(i / 10) * 100}%`);
  for (let i = n; i >= 0; i--) pts.push(`${(i / n) * 100}% ${bottom ? 100 - r() * 1.6 : 100}%`);
  for (let i = 9; i > 0; i--) pts.push(`${r() * 1.4}% ${(i / 10) * 100}%`);
  return `polygon(${pts.join(',')})`;
}

export function Portrait({ p, size }: { p: Prof; size?: string }) {
  return <ProfFrame p={p} size={size} />;
}

export function Welcome({ onNext, reduce }: { onNext: () => void; reduce: boolean }) {
  const [skip, setSkip] = useState(reduce);
  const clips = useMemo(() => [torn(3, true, false), torn(11, false, false), torn(29, false, true)], []);
  return (
    <main className={'welcome' + (skip ? ' skip' : '')} onClick={() => setSkip(true)}>
      <div className="desk-glow" aria-hidden="true" />
      <div className="sheet-wrap">
        <div className="sheet">
          <div className="sheet-shadow" />
          <div className="panel p-top" style={{ clipPath: clips[0] }} />
          <div className="panel p-mid" style={{ clipPath: clips[1] }} />
          <div className="panel p-bot" style={{ clipPath: clips[2] }} />
          <div className="sheet-content">
            <div className="w-seal"><Seal size={58} /></div>
            <p className="w-kicker">Colegio Hogwarts de Magia y Hechicería</p>
            <h1 className="w-title"><span>El Claustro</span><span>Mágico</span></h1>
            <div className="w-flourish"><Flourish w={200} /></div>
            <p className="w-text w-t1">El Colegio Hogwarts de Magia y Hechicería ha iniciado la convocatoria extraordinaria de su nuevo cuerpo docente.</p>
            <p className="w-text w-t2">Nueve profesores han sido seleccionados para formar parte de esta nueva etapa.</p>
            <p className="w-motto">Nueve profesores. Cuatro casas. Una noche mágica.</p>
            <button className="btn primary w-cta" onClick={e => { e.stopPropagation(); onNext(); }}>Descubrir mi nombramiento</button>
          </div>
          <svg className="w-steps" viewBox="0 0 400 80" aria-hidden="true">
            <Trail x={370} y={40} a={95} steps={10} gap={36} size={0.7} delay={2.1} />
          </svg>
        </div>
      </div>
      {!skip && <button className="skip-btn" onClick={e => { e.stopPropagation(); setSkip(true); }}>Saltar animación</button>}
    </main>
  );
}

export function Gallery({ profs, me, onOpen, onBack, askCode = false, view = false }: { profs: Prof[]; me?: string; onOpen: (id: string) => void; onBack: () => void; askCode?: boolean; view?: boolean }) {
  const [sel, setSel] = useState<string | undefined>(view ? undefined : me);
  const nConf = profs.filter(x => x.status === 'confirmado').length;
  const [toast, setToast] = useState('');
  const p = profs.find(x => x.id === sel);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2600); return () => clearTimeout(t); }, [toast]);
  return (
    <main className={"page gallery" + (view ? " view" : "")}>
      <header className="pg-head">
        <button className="link back" onClick={onBack}>{view ? 'Volver al inicio' : 'Volver al pergamino'}</button>
        <Flourish />
        <h1>El cuerpo docente</h1>
        <p>{view ? `${nConf} de ${profs.length} profesores confirmados. Tocá un retrato para ver su expediente.` : 'Nueve retratos esperan a su dueño. Tocá el tuyo para abrir tu expediente.'}</p>
      </header>
      {askCode && <CodeAccess />}
      <div className="grid" role="list">
        {profs.map((x, i) => {
          const taken = !view && x.status !== 'pendiente' && x.id !== me;
          return (
            <button key={x.id} role="listitem" className={'prof' + (sel === x.id ? ' on' : '') + (sel && sel !== x.id ? ' dim' : '') + (taken ? ' taken' : '')}
              style={{ animationDelay: `${0.08 * i}s` }} aria-pressed={sel === x.id}
              onClick={() => taken ? setToast(`El retrato de ${x.name} ya fue reclamado.`) : setSel(x.id)}>
              <ProfFrame p={x} selected={sel === x.id} />
              <span className="pname">{x.name}</span>
              <span className="plabel">{x.label}</span>
              {x.status === 'confirmado' && <span className="stamp">Confirmado</span>}
              {x.status === 'rechazado' && <span className="stamp grey">Ausente</span>}
            </button>
          );
        })}
      </div>
      {!REMOTE && <p className="proto-note center">Nombres de ejemplo. Se editan desde el panel de administración.</p>}
      {toast && <div className="toast" role="status">{toast}</div>}
      {p && (
        <div className="dossier" role="dialog" aria-label={`Expediente de ${p.name}`} key={p.id}>
          <div className="dossier-in">
            <div className="d-row">
              <Portrait p={p} size="86px" />
              <div>
                <p className="d-kicker">Expediente nº {p.id.slice(1).padStart(3, '0')}</p>
                <h2 className="d-name">{p.name}</h2>
                <p className="d-label">{p.label}</p>
              </div>
            </div>
            <dl className="d-meta">
              <div><dt>Cátedra</dt><dd>{p.label.replace('Prof. ', '')}</dd></div>
              <div><dt>Estado</dt><dd>{p.status === 'confirmado' ? 'Nombramiento aceptado' : p.status === 'rechazado' ? 'No podrá asistir' : 'Pendiente de aceptación'}</dd></div>
              {view && <div><dt>Casa</dt><dd>{p.houseRevealed ? HOUSE[p.house].name : 'Aún sin revelar'}</dd></div>}
            </dl>
            {view ? <button className="btn ghost" onClick={() => setSel(undefined)}>Cerrar</button> : <>
            <button className="btn primary" onClick={() => onOpen(p.id)}>Abrir mi nombramiento</button>
            <button className="btn ghost" onClick={() => setSel(undefined)}>No soy yo</button>
            </>}
            {!view && <p className="proto-note">{REMOTE ? 'Solo tu enlace personal (el de tu tarjeta) puede abrir tu nombramiento: nadie más puede responder por vos.' : 'En la versión real, tu enlace NFC personal confirma que este retrato es tuyo y nadie más puede responder por vos.'}</p>}
          </div>
        </div>
      )}
    </main>
  );
}

export function Confirm({ p, onAccept, onDecline, onBack }: { p: Prof; onAccept: () => void; onDecline: () => void; onBack: () => void }) {
  const [busy, setBusy] = useState<'' | 'a' | 'd'>('');
  return (
    <main className="page letter-page">
      <button className="link back" onClick={onBack}>Volver a los retratos</button>
      <article className="letter">
        <div className="letter-seal"><Seal size={70} /></div>
        <p className="l-kicker">Carta de nombramiento</p>
        <Portrait p={p} size="120px" />
        <h1 className="l-name">{p.name}</h1>
        <p className="l-label">{p.label}</p>
        <Flourish w={180} />
        <p className="l-body">Por la presente, el Consejo Escolar tiene el honor de designarle titular de la cátedra de <em>{p.label.replace('Prof. ', '')}</em> para la reapertura del Colegio.</p>
        <div className="l-event">
          <div><span>Ceremonia de apertura</span><strong>Viernes 25 de diciembre de 2026</strong></div>
          <div><span>Hora</span><strong>21:30 h</strong></div>
          <div><span>Lugar</span><strong><a className="addr-link" href={MAPS_URL} target="_blank" rel="noopener noreferrer">{ADDRESS}</a></strong></div>
        </div>
        <p className="l-q">¿Aceptás tu nombramiento y confirmás tu presencia en la ceremonia de apertura de Hogwarts?</p>
        <div className="l-actions">
          <button className="btn primary" disabled={!!busy} onClick={() => { setBusy('a'); onAccept(); }}>{busy === 'a' ? 'Firmando…' : 'Acepto mi nombramiento'}</button>
          <button className="btn ghost" disabled={!!busy} onClick={() => { setBusy('d'); onDecline(); }}>No podré asistir</button>
        </div>
        <p className="l-sign">La Subdirección del Claustro</p>
      </article>
    </main>
  );
}

export function Accepted({ p, onDone, reduce }: { p: Prof; onDone: () => void; reduce: boolean }) {
  useEffect(() => { const t = setTimeout(onDone, reduce ? 900 : 2900); return () => clearTimeout(t); }, []);
  return (
    <main className="overlay-ink" onClick={onDone}>
      <svg viewBox="0 0 400 700" className="walk" aria-hidden="true">
        <Trail x={250} y={120} a={12} steps={12} gap={44} size={1.3} mine />
      </svg>
      <div className="oi-text">
        <p className="oi-k">Nombramiento aceptado</p>
        <h2>Tus huellas ya aparecen en el Mapa del Merodeador, {p.name}.</h2>
        <p className="oi-s">Ahora, el Sombrero quiere conocerte.</p>
      </div>
    </main>
  );
}

export function Declined({ p, onUndo }: { p: Prof; onUndo: () => void }) {
  return (
    <main className="page letter-page">
      <article className="letter declined">
        <Flourish w={180} />
        <p className="l-kicker">Respuesta registrada</p>
        <h1 className="l-name">Lamentamos tu ausencia, {p.name}</h1>
        <p className="l-body">El Claustro guardará tu silla vacía, tu cátedra en suspenso y, con algo de suerte, una porción de torta.</p>
        <p className="l-body">Si las estrellas se reacomodan, todavía podés cambiar de opinión.</p>
        <button className="btn ghost" onClick={onUndo}>Cambié de opinión</button>
        {!REMOTE && <p className="proto-note">Prototipo: la respuesta queda guardada solo en este navegador. Todavía no se envía a la administración.</p>}
        <p className="l-sign">Que la magia te acompañe</p>
      </article>
    </main>
  );
}

/* Entrar con el enlace personal (por ejemplo, desde la app instalada, que no comparte datos con el navegador). */
function CodeAccess() {
  const [v, setV] = useState('');
  const [err, setErr] = useState(false);
  const go = () => {
    if (!saveCodeFrom(v)) return setErr(true);
    location.replace('/?c=' + encodeURIComponent((/[0-9a-f]{32}/i.exec(v) || [''])[0].toLowerCase()));
  };
  return (
    <section className="code-access">
      <h2>Entrar con mi cuenta</h2>
      <p>Pegá tu enlace personal (el de tu tarjeta o el que te mandaron) y se abre tu pergamino.</p>
      <div className="ca-row">
        <input value={v} onChange={e => { setV(e.target.value); setErr(false); }} placeholder="https://el-claustro-magico.vercel.app/?c=…" aria-label="Tu enlace personal" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        <button className="btn primary small" onClick={go}>Entrar</button>
      </div>
      {err && <p className="error" role="alert">Ese enlace no parece el tuyo. Copialo completo, con la parte que empieza con «?c=».</p>}
    </section>
  );
}
