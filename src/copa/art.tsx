// Dibujos propios de la Copa: relojes de arena con gemas, telas del Gran Final, candados e íconos.
import React, { useEffect, useRef, useState } from 'react';
import { HOUSE, HouseId } from '../data';
import { Crest } from '../ui/art';

export const ORDEN: HouseId[] = ['gryffindor', 'hufflepuff', 'slytherin', 'ravenclaw'];
export const GEMA: Record<HouseId, { base: string; luz: string; sombra: string; nombre: string }> = {
  gryffindor: { base: '#b3122b', luz: '#ff6b7d', sombra: '#5e0512', nombre: 'rubíes' },
  hufflepuff: { base: '#e0a91c', luz: '#ffe58a', sombra: '#7d560a', nombre: 'gemas doradas' },
  slytherin: { base: '#138a4a', luz: '#62e59c', sombra: '#053d1e', nombre: 'esmeraldas' },
  ravenclaw: { base: '#1d47b0', luz: '#79a6ff', sombra: '#0a1d57', nombre: 'zafiros' },
};

/** Definiciones compartidas (gradientes del oro y el vidrio, patrones de gemas). Va una vez por pantalla. */
export function CopaDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <linearGradient id="hg-gold" x1="0" x2="1">
          <stop offset="0" stopColor="#6e4a14" /><stop offset=".25" stopColor="#e9c76a" /><stop offset=".5" stopColor="#fff1b8" />
          <stop offset=".72" stopColor="#c9962f" /><stop offset="1" stopColor="#5a3a0c" />
        </linearGradient>
        <linearGradient id="hg-gold-v" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbe6a0" /><stop offset=".5" stopColor="#c08a2a" /><stop offset="1" stopColor="#5a3a0c" />
        </linearGradient>
        <linearGradient id="hg-glass" x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".05" /><stop offset=".18" stopColor="#fff" stopOpacity=".45" />
          <stop offset=".3" stopColor="#fff" stopOpacity=".08" /><stop offset=".85" stopColor="#fff" stopOpacity=".04" /><stop offset="1" stopColor="#fff" stopOpacity=".25" />
        </linearGradient>
        {ORDEN.map(h => {
          const g = GEMA[h];
          return (
            <pattern key={h} id={`gems-${h}`} width="9" height="8" patternUnits="userSpaceOnUse">
              <rect width="9" height="8" fill={g.sombra} />
              <path d="M0 4l2.2-3h4.6L9 4 4.5 8z" fill={g.base} />
              <path d="M2.2 1h4.6L4.5 4z" fill={g.luz} opacity=".9" />
              <path d="M0 4h9L4.5 8z" fill={g.sombra} opacity=".45" />
              <path d="M-4.5 0l2.2-3h4.6L4.5 0 0 4z" fill={g.base} opacity=".8" transform="translate(0 8)" />
              <circle cx="3" cy="2" r=".7" fill="#fff" opacity=".8" />
            </pattern>
          );
        })}
      </defs>
    </svg>
  );
}

const TOP = 'M22 22 C22 58 44 72 47.5 90 L52.5 90 C56 72 78 58 78 22 Z';
const BOTTOM = 'M47.5 90 C44 108 22 122 22 158 L78 158 C78 122 56 108 52.5 90 Z';

/** Reloj de arena de una casa. level: 0..1 en la escala común. covered: tela del Gran Final. */
export function Hourglass({ house, level, covered = false, flowing = false, label }: { house: HouseId; level: number; covered?: boolean; flowing?: boolean; label?: string }) {
  const g = GEMA[house];
  const f = Math.max(0, Math.min(1, level));
  const id = useRef('hg' + Math.random().toString(36).slice(2, 8)).current;
  const H = 66;
  return (
    <svg viewBox="0 0 100 180" className={'hourglass' + (covered ? ' covered' : '') + (flowing ? ' flowing' : '')} role="img" aria-label={label || `Reloj de arena de ${HOUSE[house].name}`}>
      <defs>
        <clipPath id={id + 'b'}><path d={BOTTOM} /></clipPath>
        <clipPath id={id + 't'}><path d={TOP} /></clipPath>
        <radialGradient id={id + 'glow'}><stop offset="0" stopColor={g.luz} stopOpacity=".55" /><stop offset="1" stopColor={g.luz} stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="50" cy="128" rx="40" ry="42" fill={`url(#${id}glow)`} className="hg-glow" />
      {/* vidrio */}
      <path d={TOP} fill="rgba(255,250,235,.10)" />
      <path d={BOTTOM} fill="rgba(255,250,235,.10)" />
      {/* reserva en el bulbo de arriba */}
      <g clipPath={`url(#${id}t)`}>
        <g className="hg-top" style={{ transform: `translateY(${22 + f * 60}px)` }}>
          <rect x="0" y="0" width="100" height="80" fill={`url(#gems-${house})`} opacity=".9" />
        </g>
      </g>
      {/* gemas acumuladas */}
      <g clipPath={`url(#${id}b)`}>
        <g className="hg-fill" style={{ transform: `translateY(${(1 - f) * H}px)` }}>
          <path d={`M10 ${158 - H + 3} Q50 ${158 - H - 5} 90 ${158 - H + 3} V170 H10 Z`} fill={`url(#gems-${house})`} />
          <path d={`M10 ${158 - H + 3} Q50 ${158 - H - 5} 90 ${158 - H + 3}`} fill="none" stroke={g.luz} strokeWidth="1.2" opacity=".7" />
        </g>
        {flowing && f > 0 && (
          <g className="hg-stream">
            {[0, 1, 2, 3, 4, 5].map(i => <path key={i} d="M50 0l2 2.5-2 2.5-2-2.5z" fill={g.luz} style={{ animationDelay: `${i * 0.13}s` }} transform="translate(0 90)" />)}
          </g>
        )}
      </g>
      <path d={TOP} fill={`url(#hg-glass)`} stroke="rgba(255,248,225,.55)" strokeWidth="1" />
      <path d={BOTTOM} fill={`url(#hg-glass)`} stroke="rgba(255,248,225,.55)" strokeWidth="1" />
      {/* marco dorado */}
      <rect x="10" y="10" width="80" height="12" rx="3" fill="url(#hg-gold)" stroke="#4a2f08" strokeWidth=".8" />
      <rect x="10" y="158" width="80" height="12" rx="3" fill="url(#hg-gold)" stroke="#4a2f08" strokeWidth=".8" />
      <rect x="16" y="6" width="68" height="5" rx="2" fill="url(#hg-gold-v)" />
      <rect x="16" y="169" width="68" height="5" rx="2" fill="url(#hg-gold-v)" />
      {[13, 87].map(x => (
        <g key={x}>
          <rect x={x - 2.2} y="22" width="4.4" height="136" fill="url(#hg-gold)" />
          {[40, 70, 90, 110, 140].map(y => <ellipse key={y} cx={x} cy={y} rx="3.6" ry="2" fill="url(#hg-gold-v)" />)}
        </g>
      ))}
      <circle cx="50" cy="16" r="3" fill={g.base} stroke="#4a2f08" strokeWidth=".6" /><circle cx="49" cy="15" r=".9" fill="#fff" opacity=".8" />
      <circle cx="50" cy="164" r="3" fill={g.base} stroke="#4a2f08" strokeWidth=".6" /><circle cx="49" cy="163" r=".9" fill="#fff" opacity=".8" />
      {/* tela del Gran Final */}
      <g className="hg-cloth" aria-hidden={!covered}>
        <path d="M4 8 Q50 -2 96 8 L99 176 Q88 168 78 177 Q66 167 54 177 Q42 168 30 177 Q18 168 4 177 Z" fill={HOUSE[house].primary} stroke="#00000055" strokeWidth=".8" />
        <path d="M20 12 Q24 90 18 174 M38 8 Q42 90 36 176 M60 8 Q56 90 62 176 M80 12 Q76 90 82 174" stroke="#000" strokeOpacity=".22" strokeWidth="5" fill="none" />
        <path d="M28 10 Q32 90 26 175 M70 10 Q66 90 72 175" stroke="#fff" strokeOpacity=".12" strokeWidth="3" fill="none" />
        <path d="M4 8 Q50 -2 96 8 L96 16 Q50 6 4 16 Z" fill={HOUSE[house].secondary} opacity=".9" />
        <circle cx="50" cy="62" r="13" fill={HOUSE[house].secondary} opacity=".85" />
        <text x="50" y="68" textAnchor="middle" fontFamily="'IM Fell English SC', serif" fontSize="17" fill={HOUSE[house].primary}>{HOUSE[house].name[0]}</text>
      </g>
    </svg>
  );
}

/** Número que sube desde cero (o desde el valor anterior) hasta el real. */
export function useCountUp(target: number | null, ms = 1200, from?: number) {
  const [v, setV] = useState(from ?? target ?? 0);
  const cur = useRef(v);
  useEffect(() => {
    if (target === null) return;
    const start = from ?? cur.current, t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      const n = Math.round(start + (target - start) * e);
      cur.current = n; setV(n);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** Los cuatro relojes con escala común. */
export function HourglassRow({ casas, covered = false, mini = false, mis }: { casas: Record<HouseId, number> | null; covered?: boolean; mini?: boolean; mis?: HouseId | null }) {
  const vals = ORDEN.map(h => casas?.[h] ?? 0);
  const max = Math.max(40, ...vals) * 1.15;
  const [flow, setFlow] = useState(false);
  const prev = useRef<string>('');
  useEffect(() => {
    const k = vals.join(',');
    if (prev.current && prev.current !== k) { setFlow(true); const t = setTimeout(() => setFlow(false), 2600); prev.current = k; return () => clearTimeout(t); }
    prev.current = k;
  }, [vals.join(',')]);
  return (
    <div className={'hg-row' + (mini ? ' mini' : '')}>
      {ORDEN.map(h => <HouseGlass key={h} house={h} value={covered || !casas ? null : casas[h]} level={covered || !casas ? 0 : casas[h] / max} covered={covered || !casas} flowing={flow} mine={mis === h} />)}
    </div>
  );
}
function HouseGlass({ house, value, level, covered, flowing, mine }: { house: HouseId; value: number | null; level: number; covered: boolean; flowing: boolean; mine: boolean }) {
  const n = useCountUp(value, 1400);
  return (
    <figure className={'hg-cell' + (mine ? ' mine' : '')}>
      <Hourglass house={house} level={level} covered={covered} flowing={flowing} label={covered ? `${HOUSE[house].name}: puntaje bajo custodia` : `${HOUSE[house].name}: ${value} puntos`} />
      <figcaption>
        <Crest house={house} size={26} />
        <span className="hg-name">{HOUSE[house].name}</span>
        <b className="hg-pts">{covered ? '· · ·' : n}</b>
      </figcaption>
    </figure>
  );
}

export function Lock({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className="ico lock" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /><circle cx="12" cy="15" r="1.4" fill="currentColor" /><path d="M12 16.3v2" />
    </svg>
  );
}
export function Skull({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" className={'skull' + (on ? ' on' : '')} aria-hidden="true">
      <path d="M12 3C7.6 3 4.5 6 4.5 10.2c0 2.6 1.2 4.3 2.8 5.3V19c0 .8.6 1.3 1.3 1.3h6.8c.7 0 1.3-.5 1.3-1.3v-3.5c1.6-1 2.8-2.7 2.8-5.3C19.5 6 16.4 3 12 3z" fill="currentColor" />
      <circle cx="9" cy="11" r="2" fill="var(--sk-eye,#f3e4c2)" /><circle cx="15" cy="11" r="2" fill="var(--sk-eye,#f3e4c2)" />
      <path d="M12 13.5l-1.2 2h2.4z" fill="var(--sk-eye,#f3e4c2)" /><path d="M10 18.5v1.6M12 18.5v1.6M14 18.5v1.6" stroke="var(--sk-eye,#f3e4c2)" strokeWidth=".9" />
    </svg>
  );
}
export function Gem({ house, size = 16 }: { house: HouseId; size?: number }) {
  const g = GEMA[house];
  return (
    <svg viewBox="0 0 20 18" width={size} height={size * 0.9} className="gem-ico" aria-hidden="true">
      <path d="M0 6l4-5h12l4 5-10 12z" fill={g.base} /><path d="M4 1h12l-6 5z" fill={g.luz} /><path d="M0 6h20L10 18z" fill={g.sombra} opacity=".5" />
    </svg>
  );
}
export function CopaIcon() {
  return (
    <svg viewBox="0 0 24 24" className="ico" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 3h10v2H7zM8 5v3h8V5M8 8c0 2 1.5 3 4 4 2.5-1 4-2 4-4M12 12c-2.5 1-4 2-4 4h8c0-2-1.5-3-4-4M7 16h10v2H7zM6 21h12M8 18v3M16 18v3" />
    </svg>
  );
}
export function PruebaIcon({ name }: { name: string }) {
  const p: Record<string, React.ReactNode> = {
    runas: <><path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6" /><path d="M6 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2" /><path d="M9 7l2 3-2 3M14 7v6l2-2M9 16h6" /></>,
    quidditch: <><circle cx="12" cy="8" r="5" /><circle cx="12" cy="8" r="2.5" /><path d="M12 13v8M8 21h8" /><circle cx="18.5" cy="17.5" r="2" /></>,
    timos: <><path d="M4 5h11l5 5v9a1 1 0 0 1-1 1H4z" /><path d="M15 5v5h5M8 12h6M8 15h8M8 18h4" /></>,
  };
  return <svg viewBox="0 0 24 24" className="ico" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p[name] || p.runas}</svg>;
}
/** Sello ministerial. */
export function MinistrySeal({ size = 54 }: { size?: number }) {
  return (
    <svg viewBox="0 0 60 60" width={size} height={size} className="min-seal" aria-hidden="true">
      <circle cx="30" cy="30" r="28" fill="#6b170b" /><circle cx="30" cy="30" r="24" fill="none" stroke="#e3b968" strokeWidth="1" strokeDasharray="2 2.5" />
      <path id="msl" d="M30 30m-19 0a19 19 0 1 1 38 0a19 19 0 1 1-38 0" fill="none" />
      <text fontFamily="'IM Fell English SC',serif" fontSize="6.3" fill="#f3d99a" letterSpacing=".6"><textPath href="#msl">MINISTERIO DE MAGIA · M · DE · M ·</textPath></text>
      <path d="M30 20l3 7h7l-5.5 4.5 2 7L30 34l-6.5 4.5 2-7L20 27h7z" fill="#e3b968" />
    </svg>
  );
}
