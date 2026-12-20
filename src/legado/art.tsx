// Ilustraciones propias de El Legado Mágico (SVG, sin archivos externos): verde esmeralda, dorado envejecido y pergamino.
import React from 'react';
import { Logo } from '../ui/logo';

const G = '#c9a24e', G2 = '#8a6a2a', EM = '#1f5c3f', EM2 = '#0f3a27', P = '#ead3a4', INK = '#2a1408';

/** Degradados compartidos. Se monta una sola vez por página. */
export function LgDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <linearGradient id="lgGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f3dc96" /><stop offset=".45" stopColor="#c9a24e" /><stop offset="1" stopColor="#7d5a20" /></linearGradient>
        <linearGradient id="lgEm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2f7a55" /><stop offset="1" stopColor="#0c3221" /></linearGradient>
        <linearGradient id="lgParch" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f5e6c4" /><stop offset="1" stopColor="#d9b97f" /></linearGradient>
        <radialGradient id="lgGlow"><stop offset="0" stopColor="#ffe9a8" stopOpacity=".95" /><stop offset="1" stopColor="#ffe9a8" stopOpacity="0" /></radialGradient>
        <linearGradient id="lgCloak" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1d1d22" /><stop offset=".55" stopColor="#0b0b0e" /><stop offset="1" stopColor="#24242a" /></linearGradient>
        <linearGradient id="lgLining" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#14503a" /><stop offset=".5" stopColor="#2b8a5f" /><stop offset="1" stopColor="#14503a" /></linearGradient>
      </defs>
    </svg>
  );
}

/** Logo: el castillo del Claustro dentro de un sello esmeralda, con el nombre en dorado. */
export function LegadoLogo({ size = 120, nombre = true }: { size?: number; nombre?: boolean }) {
  return (
    <div className="lg-logo" style={{ ['--s' as any]: size + 'px' }}>
      <div className="lg-logo-seal" aria-hidden="true">
        <svg viewBox="0 0 100 100" className="lg-logo-ring">
          <circle cx="50" cy="50" r="48" fill="url(#lgEm)" stroke="url(#lgGold)" strokeWidth="3" />
          <circle cx="50" cy="50" r="42" fill="none" stroke="url(#lgGold)" strokeWidth=".8" strokeDasharray="1.5 2.5" />
          {Array.from({ length: 8 }, (_, i) => <path key={i} transform={`rotate(${i * 45} 50 50)`} d="M50 4l1.6 3.2h-3.2z" fill="url(#lgGold)" />)}
        </svg>
        <span className="lg-logo-castle"><Logo size={Math.round(size * 0.62)} /></span>
      </div>
      {nombre && <p className="lg-logo-name" aria-label="El Legado Mágico"><small>El</small> Legado Mágico</p>}
    </div>
  );
}

/** Escudo de Slytherin: campo esmeralda, bordura dorada y serpiente en plata. */
export function SlytherinCrest({ size = 120 }: { size?: number }) {
  return (
    <svg viewBox="0 0 120 150" width={size} height={size * 1.25} className="lg-crest" role="img" aria-label="Escudo de Slytherin">
      <path d="M60 2l7 9h-14z" fill="url(#lgGold)" />
      <path d="M8 14h104v50c0 42-26 66-52 80C34 130 8 106 8 64z" fill="url(#lgGold)" />
      <path d="M14 20h92v44c0 38-23 59-46 72C37 123 14 102 14 64z" fill="url(#lgEm)" />
      <path d="M14 20l92 0-92 92z" fill="#000" opacity=".12" />
      {/* serpiente */}
      <path d="M78 42c-8-8-30-8-34 4-4 13 30 12 32 28 2 15-22 22-36 12" fill="none" stroke="#dfe4e1" strokeWidth="7" strokeLinecap="round" />
      <path d="M78 42c-8-8-30-8-34 4-4 13 30 12 32 28 2 15-22 22-36 12" fill="none" stroke="#7d8a84" strokeWidth="1.2" strokeDasharray="2 3" strokeLinecap="round" />
      <ellipse cx="80" cy="44" rx="7" ry="5" fill="#dfe4e1" transform="rotate(30 80 44)" />
      <circle cx="82" cy="43" r="1.3" fill={EM2} />
      <path d="M86 48l5 3-4 0 3 3" fill="none" stroke="#b33" strokeWidth="1.1" />
      <text x="60" y="112" textAnchor="middle" fontFamily="'IM Fell English SC', serif" fontSize="10" fill={G} letterSpacing=".5">SLYTHERIN</text>
    </svg>
  );
}

/** La capa mágica: bloqueada es una silueta en sombra con candado; obtenida brilla con forro esmeralda. */
export function Capa({ abierta }: { abierta: boolean }) {
  return (
    <svg viewBox="0 0 200 220" className={'lg-capa' + (abierta ? ' on' : '')} role="img" aria-label={abierta ? 'Tu capa mágica' : 'Capa mágica bloqueada'}>
      {abierta && <circle cx="100" cy="110" r="100" fill="url(#lgGlow)" opacity=".55" />}
      <g opacity={abierta ? 1 : 0.9}>
        {/* capucha y hombros */}
        <path d="M100 18c-22 0-36 16-38 34l-6 10c-20 8-30 20-34 34l-8 104c40 12 132 12 172 0l-8-104c-4-14-14-26-34-34l-6-10c-2-18-16-34-38-34z" fill={abierta ? 'url(#lgCloak)' : '#0b1a13'} />
        <path d="M100 30c-14 0-24 10-26 26 6 8 16 12 26 12s20-4 26-12c-2-16-12-26-26-26z" fill={abierta ? '#050507' : '#06100b'} />
        {abierta && <path d="M70 66c-10 40-16 90-18 140M130 66c10 40 16 90 18 140" stroke="url(#lgLining)" strokeWidth="9" fill="none" />}
        <path d="M74 66c8 6 18 9 26 9s18-3 26-9" fill="none" stroke={abierta ? G : '#20402f'} strokeWidth="3" />
        {/* broche */}
        <circle cx="100" cy="80" r="7" fill={abierta ? 'url(#lgGold)' : '#1d3a2b'} />
        <path d="M96 80c2-3 6-3 8 0" stroke={abierta ? EM2 : '#0b1a13'} strokeWidth="1.5" fill="none" />
        {abierta && <g fill="url(#lgLining)"><path d="M88 90l12 10 12-10-2 14-10 6-10-6z" opacity=".85" /></g>}
        {/* pliegues */}
        <g stroke={abierta ? '#2c2c33' : '#122a1e'} strokeWidth="2" fill="none" opacity=".8">
          <path d="M82 110c-4 30-6 60-6 96M118 110c4 30 6 60 6 96M100 112v96" />
        </g>
      </g>
      {!abierta && (
        <g transform="translate(100 140)">
          <circle r="30" fill="rgba(10,30,20,.75)" stroke={G2} strokeWidth="1.5" />
          <Candado />
        </g>
      )}
    </svg>
  );
}

export function Candado({ s = 1 }: { s?: number }) {
  return (
    <g transform={`scale(${s})`}>
      <path d="M-9-4v-7a9 9 0 0 1 18 0v7" fill="none" stroke="url(#lgGold)" strokeWidth="4" />
      <rect x="-14" y="-5" width="28" height="22" rx="3" fill="url(#lgGold)" />
      <circle cy="4" r="3" fill={EM2} /><path d="M0 5v6" stroke={EM2} strokeWidth="2.4" />
    </g>
  );
}
export function CandadoIcon({ size = 34 }: { size?: number }) {
  return <svg viewBox="-20 -24 40 46" width={size} height={size} aria-hidden="true"><Candado /></svg>;
}

/** Destellos dorados de fondo para las ilustraciones. */
function Chispas({ pts }: { pts: [number, number, number][] }) {
  return <g className="lg-sparks">{pts.map(([x, y, r], i) => <path key={i} d={`M${x} ${y - r}l${r * .3} ${r * .7} ${r * .7} ${r * .3}-${r * .7} ${r * .3}-${r * .3} ${r * .7}-${r * .3}-${r * .7}-${r * .7}-${r * .3} ${r * .7}-${r * .3}z`} fill="#f6dc8c" style={{ animationDelay: `${i * .37}s` }} />)}</g>;
}

/** Imagen temática de cada misión. */
export function MisionArt({ n }: { n: number }) {
  const bg = <rect width="320" height="200" fill="url(#lgEm)" />;
  const glow = <ellipse cx="160" cy="120" rx="150" ry="90" fill="url(#lgGlow)" opacity=".35" />;
  let body: React.ReactNode = null;
  if (n === 1) body = (
    <>
      {/* carta de admisión */}
      <g transform="translate(40 70) rotate(-8)">
        <rect width="130" height="88" rx="3" fill="url(#lgParch)" stroke={G2} />
        <path d="M0 0l65 48L130 0" fill="none" stroke={G2} strokeWidth="1.5" />
        <circle cx="65" cy="50" r="13" fill="#7a1d0e" /><text x="65" y="55" textAnchor="middle" fontSize="14" fill="#f1c9a0" fontFamily="'IM Fell English SC',serif">L</text>
        <path d="M14 70h40M14 78h30" stroke={INK} strokeWidth="1.2" opacity=".5" />
      </g>
      {/* sombrero */}
      <g transform="translate(180 30)">
        <path d="M6 112c18-10 92-10 110 0-20 10-90 10-110 0z" fill="#4a2e1a" stroke="#1f1208" strokeWidth="1.5" />
        <path d="M24 108c8-30 18-58 34-80 6-8 16-16 24-14-6 4-10 10-8 18 4 18 10 48 18 76-22 6-50 6-68 0z" fill="#6b4426" stroke="#1f1208" strokeWidth="1.5" />
        <path d="M40 84c10 5 26 5 36 0" stroke="#1f1208" strokeWidth="2" fill="none" />
        <path d="M44 66c4-3 10-3 12 0M64 64c4-2 8-1 10 2" stroke="#1f1208" strokeWidth="1.8" fill="none" />
      </g>
      {/* llave */}
      <g transform="translate(110 150) rotate(-18)">
        <circle r="13" fill="none" stroke="url(#lgGold)" strokeWidth="5" />
        <circle r="4" fill="url(#lgGold)" />
        <path d="M13 0h70M70 0v12M80 0v9M58 0v8" stroke="url(#lgGold)" strokeWidth="5" strokeLinecap="round" />
      </g>
    </>
  );
  if (n === 2) body = (
    <g transform="translate(50 30)">
      <path d="M10 10h200c-8 6-8 14 0 20v110c-8 6-8 14 0 20H10c8-6 8-14 0-20V30c8-6 8-14 0-20z" fill="url(#lgParch)" stroke={G2} strokeWidth="1.5" />
      <rect x="0" y="4" width="16" height="32" rx="8" fill="#b48a52" /><rect x="0" y="134" width="16" height="32" rx="8" fill="#b48a52" />
      <rect x="204" y="4" width="16" height="32" rx="8" fill="#b48a52" /><rect x="204" y="134" width="16" height="32" rx="8" fill="#b48a52" />
      <g stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity=".85">
        <path d="M40 50v26M40 50l10 8M40 62l10 8" /><path d="M70 50l10 26 10-26" /><path d="M110 50v26M104 56h12M104 70h12" />
        <path d="M140 76V50l12 13 12-13v26" /><path d="M182 50l-10 13 10 13" />
        <path d="M40 100h14v22M60 100l12 22M80 100v22l10-11 10 11V100" /><path d="M120 100c10 0 10 12 0 12s-10 10 0 10" /><path d="M150 100v22h14M174 100l8 22 8-22" />
      </g>
      <g fill="#1f5c3f" opacity=".8"><circle cx="196" cy="140" r="3" /><circle cx="30" cy="140" r="2" /></g>
    </g>
  );
  if (n === 3) body = (
    <g transform="translate(60 40)">
      {/* tapa abierta */}
      <path d="M10 50L30 0h140l20 50z" fill="#5a3518" stroke="#2a1408" strokeWidth="2" />
      <path d="M30 0h140" stroke="url(#lgGold)" strokeWidth="5" />
      <ellipse cx="100" cy="56" rx="86" ry="14" fill="url(#lgGlow)" />
      {/* útiles: varita, pluma, libro, frasco */}
      <path d="M40 62L76 18" stroke="#3a2414" strokeWidth="5" strokeLinecap="round" /><circle cx="77" cy="16" r="3" fill="#f6dc8c" />
      <path d="M150 64c-6-20 0-44 18-58-4 20-8 38-18 58z" fill="#f2ead8" stroke="#8a7a60" />
      <rect x="92" y="30" width="34" height="40" rx="2" fill="#1f5c3f" stroke="url(#lgGold)" strokeWidth="2" transform="rotate(8 109 50)" />
      <path d="M128 40h12v26h-12z" fill="#7cc6a2" opacity=".85" /><rect x="130" y="34" width="8" height="6" fill="#8a6a2a" />
      {/* cofre */}
      <rect x="10" y="60" width="180" height="86" rx="4" fill="#6b4022" stroke="#2a1408" strokeWidth="2" />
      <path d="M10 84h180M10 124h180" stroke="url(#lgGold)" strokeWidth="5" />
      <path d="M40 60v86M160 60v86" stroke="url(#lgGold)" strokeWidth="4" />
      <rect x="88" y="76" width="24" height="30" rx="3" fill="url(#lgGold)" /><circle cx="100" cy="88" r="4" fill="#2a1408" /><path d="M100 90v8" stroke="#2a1408" strokeWidth="3" />
    </g>
  );
  if (n === 4) body = (
    <g transform="translate(110 14)">
      <rect x="40" y="0" width="20" height="18" rx="3" fill="#8a5a2b" />
      <path d="M44 18h12v22c26 10 40 34 40 62 0 38-30 66-46 66S4 140 4 102c0-28 14-52 40-62z" fill="rgba(220,240,230,.25)" stroke="#d9e8e0" strokeWidth="2.5" />
      <path d="M8 104c0 32 24 60 42 60s42-28 42-60c-14 8-28-6-42 0s-28 8-42 0z" fill="#5f6a1d" />
      <path d="M8 104c14 8 28 6 42 0s28 8 42 0" stroke="#a0b23a" strokeWidth="2" fill="none" />
      <g fill="#c9d86a" opacity=".85"><circle cx="34" cy="130" r="4" /><circle cx="58" cy="142" r="3" /><circle cx="66" cy="120" r="2.5" /><circle cx="40" cy="150" r="2" /></g>
      <path d="M24 70c-4 12-4 24 0 34" stroke="#fff" strokeWidth="4" opacity=".35" fill="none" strokeLinecap="round" />
      <rect x="30" y="80" width="40" height="22" rx="2" fill="url(#lgParch)" stroke={G2} />
      <text x="50" y="95" textAnchor="middle" fontSize="9" fill={INK} fontFamily="'IM Fell English SC',serif">Multijugos</text>
    </g>
  );
  if (n === 5) body = (
    <>
      {/* caja pentagonal */}
      <g transform="translate(40 60)">
        <path d="M50 0l50 34-18 60H18L0 34z" fill="#6b1d4a" stroke="url(#lgGold)" strokeWidth="3" />
        <path d="M50 14l36 24-12 44H26L14 38z" fill="none" stroke="url(#lgGold)" strokeWidth="1.2" />
        <text x="50" y="58" textAnchor="middle" fontSize="11" fill="#f3dc96" fontFamily="'IM Fell English SC',serif">Rana de</text>
        <text x="50" y="72" textAnchor="middle" fontSize="11" fill="#f3dc96" fontFamily="'IM Fell English SC',serif">chocolate</text>
      </g>
      {/* rana */}
      <g transform="translate(150 120)">
        <ellipse cx="0" cy="20" rx="30" ry="18" fill="#5a3216" />
        <circle cx="-14" cy="0" r="9" fill="#5a3216" /><circle cx="14" cy="0" r="9" fill="#5a3216" />
        <circle cx="-14" cy="-1" r="3" fill="#2a1408" /><circle cx="14" cy="-1" r="3" fill="#2a1408" />
        <path d="M-12 20c6 6 18 6 24 0" stroke="#3a1e0a" strokeWidth="2" fill="none" />
        <path d="M-30 34l-12 6M30 34l12 6" stroke="#5a3216" strokeWidth="6" strokeLinecap="round" />
      </g>
      {/* cromo */}
      <g transform="translate(200 26) rotate(10)">
        <rect width="76" height="104" rx="5" fill="url(#lgGold)" />
        <rect x="6" y="6" width="64" height="74" rx="3" fill="#2b2b38" />
        <circle cx="38" cy="34" r="12" fill="#c9b8a0" /><path d="M18 80c2-18 12-26 20-26s18 8 20 26z" fill="#4a3a6a" />
        <path d="M24 26l14-16 14 16z" fill="#3a2a5a" />
        <rect x="10" y="86" width="56" height="10" rx="2" fill="#f5e6c4" />
      </g>
    </>
  );
  if (n === 6) body = (
    <g transform="translate(60 18)">
      {/* criatura: perro alado con cuernitos y cola de dragón */}
      <path d="M70 70C30 40 0 50 4 78c20-10 40-4 56 10z" fill="#2f7a55" stroke="url(#lgGold)" strokeWidth="2" />
      <path d="M130 70c40-30 70-20 66 8-20-10-40-4-56 10z" fill="#2f7a55" stroke="url(#lgGold)" strokeWidth="2" />
      <ellipse cx="100" cy="118" rx="46" ry="36" fill="#c89a5c" />
      <path d="M140 130c30 8 44 30 34 44-6-12-18-20-36-24z" fill="#2f7a55" />
      <circle cx="100" cy="72" r="32" fill="#d6aa6c" />
      <path d="M72 52c-14-6-18 12-12 26 6-6 10-14 12-26zM128 52c14-6 18 12 12 26-6-6-10-14-12-26z" fill="#8a5a2b" />
      <path d="M86 44l-6-18 12 12zM114 44l6-18-12 12z" fill="url(#lgGold)" />
      <circle cx="88" cy="70" r="6" fill="#fff" /><circle cx="112" cy="70" r="6" fill="#fff" />
      <circle cx="89" cy="71" r="3.5" fill={EM2} /><circle cx="113" cy="71" r="3.5" fill={EM2} />
      <ellipse cx="100" cy="86" rx="7" ry="5" fill="#3a2414" />
      <path d="M92 94c4 4 12 4 16 0" stroke="#3a2414" strokeWidth="2" fill="none" />
      <path d="M78 150v16M122 150v16" stroke="#c89a5c" strokeWidth="10" strokeLinecap="round" />
    </g>
  );
  const sparks: [number, number, number][] = [[30, 30, 7], [286, 40, 9], [260, 170, 6], [24, 170, 8], [160, 18, 5], [300, 110, 5]];
  return (
    <svg viewBox="0 0 320 200" className="lg-mart" role="img" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      {bg}{glow}<Chispas pts={sparks} />{body}
    </svg>
  );
}
