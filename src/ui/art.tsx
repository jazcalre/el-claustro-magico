import React from 'react';
import { HOUSE, HouseId } from '../data';
import { FRAMES, HAT_IMG, SILS } from '../assets/art2';
import { LOGO_BOX, LOGO_D } from './logo';

/* Definiciones SVG compartidas: degradados, texturas y la huella. Se montan una sola vez. */
export function SvgDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3dc96" />
          <stop offset=".3" stopColor="#b3832f" />
          <stop offset=".55" stopColor="#e8c773" />
          <stop offset=".8" stopColor="#8a5f22" />
          <stop offset="1" stopColor="#d9b45e" />
        </linearGradient>
        <linearGradient id="darkwood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6b4426" />
          <stop offset=".5" stopColor="#3d2414" />
          <stop offset="1" stopColor="#7a4f2b" />
        </linearGradient>
        <radialGradient id="sepiaBg" cx=".45" cy=".38" r=".7">
          <stop offset="0" stopColor="#e9cf9c" />
          <stop offset=".7" stopColor="#c99e62" />
          <stop offset="1" stopColor="#9b6c39" />
        </radialGradient>
        <radialGradient id="wax" cx=".38" cy=".32" r=".75">
          <stop offset="0" stopColor="#b2343a" />
          <stop offset=".55" stopColor="#7c1820" />
          <stop offset="1" stopColor="#4e0c12" />
        </radialGradient>
        <linearGradient id="hatFill" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3b2414" />
          <stop offset=".45" stopColor="#7d5532" />
          <stop offset=".7" stopColor="#5e3d22" />
          <stop offset="1" stopColor="#2e1b0e" />
        </linearGradient>
        <filter id="rough" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="7" />
          <feDisplacementMap in="SourceGraphic" scale="4" />
        </filter>
        <pattern id="hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <line x1="0" y1="0" x2="0" y2="9" stroke="#7a4b24" strokeWidth="1" opacity=".35" />
        </pattern>
        <pattern id="water" width="26" height="12" patternUnits="userSpaceOnUse">
          <path d="M2 7 q5 -4 10 0 t10 0" fill="none" stroke="#5e3519" strokeWidth="1.3" opacity=".55" />
        </pattern>
        <symbol id="fp" viewBox="0 0 10 24">
          <path d="M5 0C8 0 9.5 4 9 8c-.4 3-2 4.5-2.4 6H3.6C3 12.5 1.2 11 1 8 .6 4 2 0 5 0z" />
          <path d="M2.4 16.2c0-1.2 5.2-1.2 5.2 0 .2 3-.6 6.8-2.6 6.8s-2.8-3.8-2.6-6.8z" />
        </symbol>
      </defs>
    </svg>
  );
}

/* Siluetas de retrato: nueve magos y magas adultos, en marrón oscuro sobre sepia. */
export function Silhouette({ v }: { v: number }) {
  return (
    <span className="sil" aria-hidden="true">
      <img src={SILS[((v % 9) + 9) % 9]} alt="" draggable={false} />
    </span>
  );
}

/* Marco dorado barroco (tres modelos). El hijo se recorta en el óvalo interior. */
export function Frame({ children, size = '100%', selected = false, variant = 0 }: { children: React.ReactNode; size?: string; selected?: boolean; variant?: number }) {
  const f = FRAMES[((variant % FRAMES.length) + FRAMES.length) % FRAMES.length];
  return (
    <div className={'frame' + (selected ? ' sel' : '')} style={{ width: size }}>
      <div className="frame-in" style={{ left: f.o.l + '%', top: f.o.t + '%', width: f.o.w + '%', height: f.o.h + '%' }}>{children}</div>
      <img className="frame-img" src={f.src} alt="" aria-hidden="true" draggable={false} />
      {selected && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="quill-ring" aria-hidden="true">
          <path d="M50 1C78 0 99 22 98 50S77 99 49 99 1 78 2 49 24 2 54 2" fill="none" stroke="#7a1d0e" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength={1} />
        </svg>
      )}
    </div>
  );
}

export function Seal({ size = 64 }: { size?: number }) {
  const pts = Array.from({ length: 22 }, (_, i) => {
    const a = (i / 22) * Math.PI * 2;
    const r = 46 + (i % 3 === 0 ? 4 : i % 2 ? -1 : 2);
    return `${50 + Math.cos(a) * r},${50 + Math.sin(a) * r}`;
  }).join(' ');
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className="seal" aria-hidden="true">
      <polygon points={pts} fill="url(#wax)" />
      <circle cx="50" cy="50" r="33" fill="none" stroke="#3f070c" strokeWidth="2" opacity=".6" />
      <circle cx="50" cy="50" r="29" fill="none" stroke="#c55a5f" strokeWidth="1" opacity=".4" />
      {/* Logo hundido en el lacre: una luz debajo y la forma oscura encima, como un sello estampado. */}
      <svg x="27" y="27.7" width="46" height="46" viewBox={LOGO_BOX}><path d={LOGO_D} fill="#d76a6f" fillRule="evenodd" opacity=".35" /></svg>
      <svg x="27" y="27" width="46" height="46" viewBox={LOGO_BOX}><path d={LOGO_D} fill="#3f070c" fillRule="evenodd" opacity=".88" /></svg>
      <ellipse cx="38" cy="30" rx="12" ry="5" fill="#fff" opacity=".12" transform="rotate(-30 38 30)" />
    </svg>
  );
}

/* Separador de filigrana en tinta */
export function Flourish({ w = 220 }: { w?: number }) {
  return (
    <svg viewBox="0 0 220 24" width={w} className="flourish" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
        <path d="M110 12c-10-10-24-10-30 0 6 7 16 6 18 0" />
        <path d="M110 12c10-10 24-10 30 0-6 7-16 6-18 0" />
        <path d="M80 12H8M140 12h72" />
        <path d="M8 12c4-4 9-4 12 0M212 12c-4-4-9-4-12 0" />
      </g>
      <path d="M110 6l3 6-3 6-3-6z" fill="currentColor" />
    </svg>
  );
}

/* Escudo propio de cada casa: campo, bordura metálica e inicial. */
export function Crest({ house, size = 150 }: { house: HouseId; size?: number }) {
  const h = HOUSE[house];
  return (
    <svg viewBox="0 0 120 150" width={size} height={size * 1.25} className="crest" role="img" aria-label={`Escudo de ${h.name}`}>
      <path d="M60 2l7 9h-14z" fill={h.secondary} />
      <path d="M8 14h104v50c0 42-26 66-52 80C34 130 8 106 8 64z" fill={h.secondary} />
      <path d="M14 20h92v44c0 38-23 59-46 72C37 123 14 102 14 64z" fill={h.primary} />
      <path d="M14 20l92 0-92 92z" fill="#000" opacity=".1" />
      <path d="M20 26h80v38c0 33-20 52-40 64-20-12-40-31-40-64z" fill="none" stroke={h.secondary} strokeWidth="1.2" opacity=".8" />
      <text x="60" y="88" textAnchor="middle" fontFamily="'IM Fell English SC', serif" fontSize="58" fill={h.secondary}>{h.name[0]}</text>
      <g fill={h.secondary} opacity=".9">
        <circle cx="60" cy="38" r="2.4" /><circle cx="44" cy="40" r="1.6" /><circle cx="76" cy="40" r="1.6" />
        <path d="M44 106h32l-16 9z" opacity=".6" />
      </g>
    </svg>
  );
}

/* El Sombrero: dibujo propio en tinta, con boca y cejas que se mueven cuando piensa. */
export function Hat({ talking = false }: { talking?: boolean }) {
  return (
    <svg viewBox="0 0 240 230" className={'hat' + (talking ? ' talk' : '')} role="img" aria-label="El Sombrero Seleccionador">
      <ellipse cx="122" cy="200" rx="104" ry="14" fill="#000" opacity=".35" />
      <path d="M18 188c22-20 70-22 102-20 40-2 86 2 104 20-22 16-72 22-104 20-36 2-82-4-102-20z" fill="#4a2e1a" stroke="#1f1208" strokeWidth="2" />
      <path d="M40 186c30 10 130 12 166 0" fill="none" stroke="#1f1208" strokeWidth="1.5" opacity=".6" />
      <g className="hat-cone">
        <path d="M60 182c6-26 14-56 26-84 6-16 12-30 22-46 4-8 10-14 16-16-2-6 2-14 12-16 10-2 22 4 30 14 6 8 8 16 6 22-8-8-18-10-24-6 6 6 6 14 0 22-6 10-4 26 2 46 8 30 20 58 32 88-30 10-92 10-122 0z" fill="url(#hatFill)" stroke="#1f1208" strokeWidth="2" />
        <g fill="none" stroke="#1f1208" strokeLinecap="round">
          <path d="M70 150c18-8 40-10 58-8 14 1 28 5 40 10" strokeWidth="2" opacity=".75" />
          <path d="M76 168c20 4 50 6 90 0" strokeWidth="1.5" opacity=".5" />
          <path className="brow" d="M88 124c8-10 20-12 30-6M130 116c10-4 20-2 26 6" strokeWidth="2.4" />
          <path d="M96 132c6 1 14 0 20-3M136 128c6 2 12 2 18-1" strokeWidth="1.6" opacity=".6" />
          <path d="M98 104c8-6 20-8 32-4M104 84c6-3 14-4 22-1M112 62c4-2 10-2 14 0" strokeWidth="1.6" opacity=".45" />
          <path d="M120 40c4 6 4 12 0 18M138 30c-4 4-6 10-4 16" strokeWidth="1.4" opacity=".5" />
          <path d="M80 120c-4 16-8 34-10 54M170 140c2 12 6 24 12 38" strokeWidth="1.3" opacity=".4" />
        </g>
        <path className="mouth" d="M94 158c8 6 18 7 28 6 10-1 20 2 34-6-6 8-16 13-30 14-14 1-24-6-32-14z" fill="#140a04" stroke="#1f1208" strokeWidth="1.6" />
        <path d="M150 168l10 4-4 8-9-3z" fill="#3a2414" stroke="#1f1208" strokeWidth="1.2" />
        <path d="M152 170l6 6M156 169l-4 9" stroke="#1f1208" strokeWidth=".8" />
        <path d="M86 108c-6 20-10 40-14 62" fill="none" stroke="#a37a4c" strokeWidth="1.5" opacity=".3" />
      </g>
    </svg>
  );
}

export function Compass({ x, y, r }: { x: number; y: number; r: number }) {
  const s = r / 100;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} className="compass">
      <circle r="92" fill="none" stroke="#5e3519" strokeWidth="2" />
      <circle r="84" fill="none" stroke="#5e3519" strokeWidth="1" strokeDasharray="2 5" />
      <circle r="58" fill="none" stroke="#5e3519" strokeWidth="1" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map(a => (
        <path key={a} transform={`rotate(${a})`} d={a % 90 ? 'M0 -58 L8 0 L-8 0z' : 'M0 -96 L12 0 L-12 0z'} fill={a % 90 ? '#b08a5a' : '#3c210f'} stroke="#3c210f" strokeWidth="1.2" opacity={a % 90 ? 0.8 : 1} />
      ))}
      {[0, 90, 180, 270].map(a => <path key={'h' + a} transform={`rotate(${a})`} d="M0 -96 L12 0 L0 0z" fill="#e8d1a3" opacity=".75" />)}
      <circle r="7" fill="#3c210f" />
      <text y="-104" textAnchor="middle" fontFamily="'IM Fell English SC',serif" fontSize="34" fill="#3c210f">N</text>
    </g>
  );
}

export function Icon({ name }: { name: 'castle' | 'quill' | 'cameo' | 'heart' | 'comment' | 'send' | 'save' | 'bell' | 'plus' | 'close' | 'map' }) {
  const p: Record<string, React.ReactNode> = {
    castle: <><path d="M4 21V10l2-3 2 3v11M16 21V10l2-3 2 3v11M8 21v-8h8v8M10 21v-3a2 2 0 0 1 4 0v3M3 21h18M12 13V5l2 1-2 1" /></>,
    quill: <><path d="M20 3C12 4 7 9 5 17l-1 4M20 3c-1 5-4 9-9 11l-4 1M20 3c-5 1-8 5-9 9" /><path d="M14 8l-6 7" /></>,
    cameo: <><ellipse cx="12" cy="12" rx="8" ry="9.5" /><circle cx="12" cy="10" r="3" /><path d="M7 18c1-3 3-4 5-4s4 1 5 4" /></>,
    heart: <path d="M12 20s-7-4.4-9-9.2C1.6 7.4 4 4 7.3 4c2 0 3.6 1.2 4.7 2.8C13.1 5.2 14.7 4 16.7 4 20 4 22.4 7.4 21 10.8 19 15.6 12 20 12 20z" />,
    comment: <path d="M21 11.5a8.5 8 0 0 1-12.3 7.2L3 20l1.6-4.6A8.5 8 0 1 1 21 11.5z" />,
    send: <path d="M21 3 3 10.5l7 2.5 2.5 7zM10 13l5-5" />,
    save: <path d="M6 3h12v18l-6-4.5L6 21z" />,
    bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    close: <path d="M6 6l12 12M18 6 6 18" />,
    map: <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" />,
  };
  return <svg viewBox="0 0 24 24" className="ico" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p[name]}</svg>;
}

/* Huellas que caminan hasta un punto. a = rumbo en grados (0 = norte). */
export function Trail({ x, y, a, steps = 6, gap = 34, size = 1, mine = false, delay = 0 }: { x: number; y: number; a: number; steps?: number; gap?: number; size?: number; mine?: boolean; delay?: number }) {
  const rad = (a * Math.PI) / 180;
  const dx = Math.sin(rad), dy = -Math.cos(rad);
  const px = -dy, py = dx;
  const w = 20 * size, h = 48 * size;
  const prints = Array.from({ length: steps }, (_, i) => {
    const back = (steps - 1 - i) * gap * size;
    const side = (i % 2 ? 1 : -1) * 7 * size;
    const cx = x - dx * back + px * side, cy = y - dy * back + py * side;
    const last = i >= steps - 2;
    return (
      <use key={i} href="#fp" x={-w / 2} y={-h / 2} width={w} height={h}
        transform={`translate(${cx} ${cy}) rotate(${a}) ${i % 2 ? '' : 'scale(-1 1)'}`}
        className={'fp' + (last ? ' fp-last' : '')} style={{ animationDelay: `${delay + i * 0.22}s` }} />
    );
  });
  return <g className={'trail' + (mine ? ' mine' : '')}>{prints}</g>;
}

/* Sombrero realista en capas: imagen base + cavidad oscura + mandíbula que se estira para hablar. */
export function HatArt({ talking = false }: { talking?: boolean }) {
  return (
    <div className={'hat2' + (talking ? ' talk' : '')} role="img" aria-label="El Sombrero Seleccionador">
      <div className="hat2-body">
        <img className="hat2-base" src={HAT_IMG} alt="" draggable={false} />
        <span className="hat2-cavity" />
        <img className="hat2-jaw" src={HAT_IMG} alt="" draggable={false} />
      </div>
    </div>
  );
}
