import React, { useEffect, useMemo, useState } from 'react';
import { CONF } from '../assets/confluencia';
import { Compass, Icon, Trail } from '../ui/art';
import { torn } from './onboarding';

/* Apertura del Inicio: un mapa plegado que se despliega y se desvanece. Se puede tocar para saltar. */
export function HomeIntro({ onDone }: { onDone: () => void }) {
  const [out, setOut] = useState(false);
  const clips = useMemo(() => [torn(5, true, false), torn(17, false, false), torn(23, false, true)], []);
  const outline = useMemo(() => (CONF.pts as number[][]).map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join('') + 'Z', []);
  useEffect(() => {
    const a = setTimeout(() => setOut(true), 2100);
    const b = setTimeout(onDone, 2600);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  const skip = () => { setOut(true); setTimeout(onDone, 350); };
  return (
    <div className={'home-intro' + (out ? ' out' : '')} onClick={skip} role="presentation">
      <div className="sheet-wrap">
        <div className="sheet quick">
          <div className="sheet-shadow" />
          <div className="panel p-top" style={{ clipPath: clips[0] }} />
          <div className="panel p-mid" style={{ clipPath: clips[1] }} />
          <div className="panel p-bot" style={{ clipPath: clips[2] }} />
          <div className="intro-content">
            <svg viewBox="-60 -40 1120 920" className="intro-map" aria-hidden="true">
              <path d={outline} pathLength={1} className="intro-outline" />
              <Compass x={110} y={110} r={80} />
              <g className="intro-steps"><Trail x={880} y={470} a={100} steps={9} gap={60} size={1.6} delay={1.1} /></g>
            </svg>
            <p className="intro-k">Mapa del profesorado</p>
            <h1 className="intro-t">El Claustro Mágico</h1>
            <p className="intro-s">Confluencia · Neuquén</p>
          </div>
        </div>
      </div>
      <span className="sr-only">Abriendo el mapa del Claustro</span>
    </div>
  );
}

type Plat = 'ios' | 'android';
const guess = (): Plat => (/android/i.test(navigator.userAgent) ? 'android' : 'ios');
const standalone = () => { try { return matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true; } catch { return false; } };

/* Instrucciones para guardar El Claustro en la pantalla de inicio del celular */
export function InstallGuide({ compact = false }: { compact?: boolean }) {
  const [plat, setPlat] = useState<Plat>(guess);
  const [open, setOpen] = useState(!compact);
  const [prompt, setPrompt] = useState<any>(null);
  useEffect(() => {
    const f = (e: Event) => { e.preventDefault(); setPrompt(e); };
    addEventListener('beforeinstallprompt', f);
    return () => removeEventListener('beforeinstallprompt', f);
  }, []);
  if (standalone()) return null;
  const steps: Record<Plat, React.ReactNode[]> = {
    ios: [
      <>Abrí el enlace de tu carta en <strong>Safari</strong>.</>,
      <>Tocá el botón <strong>Compartir</strong> <span className="ig-ico" aria-label="ícono de compartir"><svg viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></span> en la barra de abajo.</>,
      <>Deslizá y elegí <strong>«Agregar a inicio»</strong>.</>,
      <>Tocá <strong>«Agregar»</strong>. El Claustro aparece como una app más.</>,
    ],
    android: [
      <>Abrí el enlace de tu carta en <strong>Chrome</strong>.</>,
      <>Tocá el menú <strong>⋮</strong> arriba a la derecha.</>,
      <>Elegí <strong>«Instalar app»</strong> o <strong>«Agregar a la pantalla principal»</strong>.</>,
      <>Confirmá con <strong>«Instalar»</strong>. El Claustro aparece entre tus apps.</>,
    ],
  };
  return (
    <section className={'install' + (compact ? ' compact' : '')}>
      <div className="ig-head">
        <span className="ig-badge" aria-hidden="true"><Icon name="castle" /></span>
        <div>
          <h2>Llevá el Claustro en tu celular</h2>
          <p>Guardalo en la pantalla de inicio para volver al mapa y compartir en el Diario con un toque.</p>
        </div>
      </div>
      {prompt && <button className="btn primary" onClick={() => { prompt.prompt(); setPrompt(null); }}>Instalar El Claustro</button>}
      {compact && !open ? (
        <button className="link" onClick={() => setOpen(true)} aria-expanded={false}>Ver cómo instalarlo</button>
      ) : (
        <>
          <div className="ig-tabs" role="tablist">
            {(['ios', 'android'] as Plat[]).map(k => (
              <button key={k} role="tab" aria-selected={plat === k} className={plat === k ? 'on' : ''} onClick={() => setPlat(k)}>{k === 'ios' ? 'iPhone' : 'Android'}</button>
            ))}
          </div>
          <ol className="ig-steps">{steps[plat].map((s, i) => <li key={plat + i}><span>{s}</span></li>)}</ol>
          {__APP_ENV__ === 'artifact' && <p className="proto-note">Prototipo: funcionará con la dirección definitiva del Claustro. En esta vista previa se guardaría el enlace de Claude.</p>}
        </>
      )}
    </section>
  );
}
