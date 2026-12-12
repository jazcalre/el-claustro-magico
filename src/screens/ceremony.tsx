import { REMOTE } from '../remote';
import React, { useEffect, useRef, useState } from 'react';
import { HAT_ANSWERS, HAT_LINES, HAT_QUESTION, HAT_WARMUP, HOUSE, Prof } from '../data';
import { shrinkImage } from '../store';
import { Crest, Flourish, Frame, HatArt, Seal, Silhouette } from '../ui/art';

type Phase = 'ask' | 'think' | 'reveal';

export function Sorting({ p, reduce, onAnswer, onContinue }: { p: Prof; reduce: boolean; onAnswer: (i: number) => Promise<boolean> | void; onContinue: () => void }) {
  const [phase, setPhase] = useState<Phase>(p.houseRevealed ? 'reveal' : 'ask');
  const [line, setLine] = useState(0);
  const [pick, setPick] = useState<number | undefined>(p.hatAnswer);
  const [ready, setReady] = useState(true);   // la casa ya llegó de la base
  const [q, setQ] = useState(0);              // 0..n-1 preguntas previas; n = pregunta final
  const [hmm, setHmm] = useState<string>();   // reacción del Sombrero entre preguntas
  const [warm, setWarm] = useState<number>();
  const total = HAT_WARMUP.length + 1;
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const warmup = (i: number) => {
    setWarm(i);
    const step = reduce ? 400 : 1400;
    timers.current.push(window.setTimeout(() => setHmm(HAT_WARMUP[q].react), 250));
    timers.current.push(window.setTimeout(() => { setHmm(undefined); setWarm(undefined); setQ(q + 1); }, 250 + step));
  };
  const choose = (i: number) => {
    setPick(i);
    setReady(false);
    Promise.resolve(onAnswer(i)).then(ok => {
      if (ok === false) { timers.current.forEach(clearTimeout); timers.current = []; setPick(undefined); setPhase('ask'); }
      setReady(true);
    });
    setPhase('think');
    const step = reduce ? 500 : 1300;
    HAT_LINES.forEach((_, k) => timers.current.push(window.setTimeout(() => setLine(k), step * k)));
    timers.current.push(window.setTimeout(() => setPhase('reveal'), step * HAT_LINES.length + 300));
  };
  const h = HOUSE[p.house];

  if (phase === 'reveal' && ready) {
    return (
      <main className="reveal" style={{ ['--hp' as any]: h.primary, ['--hs' as any]: h.secondary, ['--hi' as any]: h.ink }}>
        <div className="rv-wash" aria-hidden="true" />
        <div className="rv-in">
          <p className="rv-k">El Sombrero ha decidido</p>
          <div className="rv-crest"><Crest house={p.house} size={150} /></div>
          <h1 className="rv-name">{h.name}</h1>
          <p className="rv-trait">{h.trait}</p>
          <p className="rv-text">{h.text}</p>
          <button className="btn rv-btn" onClick={onContinue}>Continuar a mi retrato</button>
        </div>
      </main>
    );
  }

  return (
    <main className={'sorting' + (phase !== 'ask' ? ' thinking' : '')}>
      <div className="candles" aria-hidden="true"><i /><i /><i /></div>
      <div className="hat-wrap"><HatArt talking={phase !== 'ask' || !!hmm} /></div>
      {phase === 'ask' && hmm ? (
        <section className="hat-think" aria-live="polite"><p key={hmm} className="hat-line">{hmm}</p></section>
      ) : phase === 'ask' ? (
        <section className="hat-ask" key={q}>
          <p className="hat-k">El Sombrero Seleccionador · Pregunta {q + 1} de {total}</p>
          <h1 className="hat-q">{q < HAT_WARMUP.length ? HAT_WARMUP[q].q : HAT_QUESTION}</h1>
          <div className="hat-opts">
            {q < HAT_WARMUP.length
              ? HAT_WARMUP[q].a.map((a, i) => (
                <button key={i} className={'slip' + (warm === i ? ' on' : '')} disabled={warm !== undefined} onClick={() => warmup(i)}>{a}</button>
              ))
              : HAT_ANSWERS.map((a, i) => (
                <button key={i} className={'slip' + (pick === i ? ' on' : '')} onClick={() => choose(i)}>{a}</button>
              ))}
          </div>
        </section>
      ) : (
        <section className="hat-think" aria-live="polite">
          <p key={line} className="hat-line">{HAT_LINES[line]}</p>
          <button className="link light" onClick={() => { timers.current.forEach(clearTimeout); setPhase('reveal'); }}>Saltar</button>
        </section>
      )}
    </main>
  );
}

export function PortraitStep({ p, onSave, onSkip }: { p: Prof; onSave: (photo: string) => Promise<void> | void; onSkip: () => void }) {
  const [img, setImg] = useState<string | undefined>(p.photo);
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'sending' | 'upload-error'>('idle');
  const [err, setErr] = useState('');
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setState('loading');
    try { setImg(await shrinkImage(f)); setState('idle'); }
    catch (x) { setErr((x as Error).message); setState('error'); }
  };
  const send = async () => {
    if (!img) return;
    setState('sending');
    try { await new Promise(r => setTimeout(r, 900)); await onSave(img); }
    catch (x) { setErr((x as Error).message); setState('upload-error'); }
  };
  return (
    <main className="page portrait-page">
      <header className="pg-head">
        <Flourish />
        <h1>Tu retrato mágico</h1>
        <p>El Departamento de Retratos Encantados solicita una fotografía reciente para completar tu nombramiento.</p>
      </header>
      <div className={'big-frame' + (state === 'loading' ? ' loading' : '')}>
        <Frame variant={p.frame}>{img ? <img className="pic" src={img} alt="Vista previa de tu fotografía" /> : <Silhouette v={p.silhouette} />}</Frame>
        {state === 'loading' && <p className="developing">Revelando el retrato…</p>}
      </div>
      <input ref={cam} type="file" accept="image/*" capture="user" hidden onChange={onFile} />
      <input ref={gal} type="file" accept="image/*" hidden onChange={onFile} />
      {state === 'error' && <p className="error" role="alert">{err} Probá con otra foto.</p>}
      {state === 'upload-error' && <p className="error" role="alert">{err}</p>}
      {!img ? (
        <div className="stack-btns">
          <button className="btn primary" onClick={() => cam.current?.click()}>Sacar selfie</button>
          <button className="btn ghost" onClick={() => gal.current?.click()}>Subir foto</button>
          <button className="btn ghost skip-photo" onClick={onSkip}>Saltar por ahora</button>
          <p className="skip-note">La podés subir después desde tu perfil.</p>
        </div>
      ) : (
        <div className="stack-btns">
          <button className="btn primary" disabled={state === 'sending'} onClick={send}>{state === 'sending' ? 'Enviando retrato…' : 'Enviar mi retrato'}</button>
          <button className="btn ghost" disabled={state === 'sending'} onClick={() => gal.current?.click()}>Cambiar fotografía</button>
          <button className="link" disabled={state === 'sending'} onClick={() => cam.current?.click()}>Sacar otra selfie</button>
          <button className="link" disabled={state === 'sending'} onClick={onSkip}>Saltar por ahora</button>
        </div>
      )}
      <p className="info">Con esta foto, el Claustro creará tu <strong>cromo mágico personalizado</strong>.</p>
      <p className="proto-note center">{REMOTE ? 'Tu foto se guarda en el archivo privado del Claustro: no tiene enlace público y solo la ven el cuerpo docente y la organización.' : 'Prototipo: la foto se guarda solo en este navegador. Todavía no se envía a ningún servidor.'}</p>
    </main>
  );
}

export function Done({ onDone, reduce }: { onDone: () => void; reduce: boolean }) {
  useEffect(() => { const t = setTimeout(onDone, reduce ? 1200 : 2600); return () => clearTimeout(t); }, []);
  return (
    <main className="done" onClick={onDone} role="status">
      <div className="done-seal"><Seal size={120} /></div>
      <h1>¡Tu nombramiento ha sido confirmado!</h1>
      <p>Abriendo El Claustro…</p>
    </main>
  );
}
