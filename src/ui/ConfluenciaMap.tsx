import React, { useMemo } from 'react';
import { CONF } from '../assets/confluencia';
import { HOUSE, Prof, SLOTS } from '../data';
import { Compass, Trail } from './art';

const P = CONF.pts as number[][];
const proj = (lon: number, lat: number) => [(lon - CONF.minx) * CONF.k * CONF.sc, (CONF.maxy - lat) * CONF.sc];
const line = (pts: number[][]) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
// Curva suave (Catmull-Rom) para que los ríos parezcan dibujados a pulso
const smooth = (pts: number[][]) => {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0]} ${p2[1]}`;
  }
  return d;
};

const TOWNS: [string, number, number, number, number][] = [
  // nombre, lon, lat, dx, dy de la etiqueta
  ['Neuquén', -68.06, -38.95, -60, 56],
  ['Plottier', -68.23, -38.95, -40, 50],
  ['Senillosa', -68.43, -39.01, -60, -26],
  ['Cutral Có', -69.23, -38.94, -20, 46],
  ['Villa El Chocón', -68.77, -39.26, 22, 40],
];

const MESAS = [[180, 300], [330, 420], [400, 560], [260, 560], [560, 520], [600, 380], [360, 230], [700, 420], [150, 420], [470, 360]];
const POPLARS = [[810, 520], [840, 512], [900, 380], [910, 300], [760, 560], [620, 610]];

function Town({ x, y, name, dx, dy }: { x: number; y: number; name: string; dx: number; dy: number }) {
  return (
    <g>
      <g transform={`translate(${x} ${y})`} fill="#e7cf9f" stroke="#3c210f" strokeWidth="1.6">
        <path d="M-16 6v-10l6-6 6 6v10zM-2 6v-14l7-7 7 7v14zM12 6v-8l5-5 5 5v8z" />
        <path d="M-12 0h4M2 -2h5M15 1h4" />
      </g>
      <text x={x + dx} y={y + dy} className="map-town">{name}</text>
    </g>
  );
}

interface Props { profs: Prof[]; me?: string; animate?: string; onPick: (p: Prof) => void; picked?: string; big?: boolean; delay?: number }

export default function ConfluenciaMap({ profs, me, animate, onPick, picked, big, delay = 0 }: Props) {
  const geo = useMemo(() => {
    const outline = line(P) + 'Z';
    const neuq = [...P.slice(0, 37).reverse(), ...P.slice(133).reverse()];
    const neuquen = smooth([[540, -60], [528, -20], ...neuq.map(p => [p[0] + 4, p[1] - 3])]);
    const limay = smooth([[400, 870], ...P.slice(86, 134).map(p => [p[0] + 3, p[1] + 5])]);
    const negro = smooth([[P[133][0], P[133][1]], [1030, 520], [1070, 512], [1110, 528]]);
    const land = line(P.slice(36, 87));
    const mm = proj(-68.56, -38.57), lb = proj(-68.82, -38.47), er = proj(-68.98, -39.34);
    const towns = TOWNS.map(([n, lo, la, dx, dy]) => { const [x, y] = proj(lo, la); return { n, x, y, dx, dy }; });
    return { outline, neuquen, limay, negro, land, mm, lb, er, towns };
  }, []);

  const confirmed = profs.filter(p => p.status === 'confirmado');
  return (
    <svg viewBox="-60 -70 1130 990" className={'map' + (big ? ' big' : '')} role="img" aria-label={`Mapa ilustrado del departamento Confluencia con ${confirmed.length} de 9 profesores confirmados`}>
      <rect x="-60" y="-70" width="1130" height="990" fill="url(#hatch)" opacity=".7" />
      {/* lagos y embalses */}
      <g filter="url(#rough)">
        <path d={geo.outline} fill="#ecd6a8" />
        <path d={geo.outline} fill="none" stroke="#8a5a2b" strokeWidth="16" opacity=".16" />
        <ellipse cx={geo.er[0]} cy={geo.er[1]} rx="80" ry="34" transform={`rotate(-38 ${geo.er[0]} ${geo.er[1]})`} fill="#e4cd9c" stroke="#3c210f" strokeWidth="2.2" />
        <ellipse cx={geo.er[0]} cy={geo.er[1]} rx="80" ry="34" transform={`rotate(-38 ${geo.er[0]} ${geo.er[1]})`} fill="url(#water)" />
        <path d={`M${geo.mm[0] - 70} ${geo.mm[1] - 10}c20-26 70-30 110-14 26 10 40 30 30 40-24 10-70 4-100-4-26-6-46-10-40-22z`} fill="#e4cd9c" stroke="#3c210f" strokeWidth="2.2" />
        <path d={`M${geo.mm[0] - 70} ${geo.mm[1] - 10}c20-26 70-30 110-14 26 10 40 30 30 40-24 10-70 4-100-4-26-6-46-10-40-22z`} fill="url(#water)" />
        <path d={`M${geo.lb[0] - 50} ${geo.lb[1] + 10}c10-30 60-46 100-30 20 8 18 30 0 40-30 14-70 18-90 6-10-4-12-10-10-16z`} fill="#e4cd9c" stroke="#3c210f" strokeWidth="2.2" />
        <path d={`M${geo.lb[0] - 50} ${geo.lb[1] + 10}c10-30 60-46 100-30 20 8 18 30 0 40-30 14-70 18-90 6-10-4-12-10-10-16z`} fill="url(#water)" />
        <path d={geo.land} fill="none" stroke="#3c210f" strokeWidth="2.4" strokeDasharray="14 6 3 6" />
        {[geo.neuquen, geo.limay, geo.negro].map((d, i) => (
          <g key={i}>
            <path d={d} fill="none" stroke="#3c210f" strokeWidth="17" strokeLinecap="round" />
            <path d={d} fill="none" stroke="#dcc493" strokeWidth="12" strokeLinecap="round" />
            <path d={d} fill="none" stroke="#5e3519" strokeWidth="1.2" strokeDasharray="10 8" opacity=".6" />
          </g>
        ))}
      </g>

      {/* mesetas y bardas */}
      <g stroke="#5e3519" strokeWidth="1.6" fill="none" opacity=".75">
        {MESAS.map(([x, y], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(${i % 3 ? 0.9 : 1.15})`}>
            <path d="M-34 10c6-4 10-14 14-16h34c6 2 10 12 20 16" />
            {[-16, -10, -4, 2, 8, 14].map(t => <path key={t} d={`M${t} -4l${t > 0 ? 3 : -3} 12`} opacity=".7" />)}
          </g>
        ))}
        {POPLARS.map(([x, y], i) => (
          <g key={'p' + i} transform={`translate(${x} ${y})`}>
            <path d="M0 10V-8M0-22c-5 6-5 16 0 22 5-6 5-16 0-22z" fill="#cdb07a" />
            <path d="M12 12V-4M12-16c-4 5-4 13 0 18 4-5 4-13 0-18z" fill="#cdb07a" />
          </g>
        ))}
        {/* pequeño saurio cerca de El Chocón */}
        <path transform="translate(430 640) scale(.9)" d="M-50 10c10-14 30-18 44-14 10-8 22-10 30-4 6 4 4 10-2 10-6 0-10 2-12 6l-6 12M-10 8v12M8 6l2 14M-50 10c-16 4-30 2-40-6" />
      </g>

      {/* rotulación */}
      <text className="map-river"><textPath href="#rio-neuquen-tp" startOffset="18%">Río Neuquén</textPath></text>
      <text className="map-river"><textPath href="#rio-limay-tp" startOffset="34%">Río Limay</textPath></text>
      <text className="map-lake" x={geo.mm[0] - 60} y={geo.mm[1] + 62}>L. Mari Menuco</text>
      <text className="map-lake" x={geo.lb[0] - 60} y={geo.lb[1] - 30}>L. Los Barreales</text>
      <text className="map-lake" x={geo.er[0] - 200} y={geo.er[1] + 40}>Embalse E. Ramos Mexía</text>
      <text className="map-note" x="300" y="690">Aquí hubo dragones</text>
      <text className="map-note small" x="300" y="718">(con perdón de los paleontólogos)</text>
      <defs>
        <path id="rio-neuquen-tp" d={geo.neuquen} transform="translate(-30 -18)" />
        <path id="rio-limay-tp" d={geo.limay} transform="translate(-14 -22)" />
      </defs>
      {geo.towns.map(t => <Town key={t.n} x={t.x} y={t.y} name={t.n} dx={t.dx} dy={t.dy} />)}

      {/* el castillo en la confluencia */}
      <g transform="translate(955 410)" stroke="#2a1408" strokeWidth="1.8" fill="#e7cf9f">
        <path d="M-40 40V0h12v-10h-6l12-24 12 24h-6v10h20v-28h-6l14-30 14 30h-6v28h10V12l10-20 10 20v28z" />
        <path d="M-12 40v-12a6 6 0 0 1 12 0v12M20 6v6M-26 14v6M28 20v6" fill="none" />
        <path d="M7 -58v-14l10 4-10 4" fill="#7a1d0e" />
      </g>
      <text className="map-town strong" x="958" y="330" textAnchor="middle">El Claustro</text>

      <Compass x={110} y={110} r={78} />
      {/* cartela */}
      <g transform="translate(700 690)">
        <rect x="0" y="0" width="350" height="150" fill="#ecd6a8" stroke="#3c210f" strokeWidth="2" />
        <rect x="8" y="8" width="334" height="134" fill="none" stroke="#3c210f" strokeWidth="1" />
        <text x="175" y="52" textAnchor="middle" className="map-cart-t">Confluencia</text>
        <text x="175" y="86" textAnchor="middle" className="map-cart-s">Neuquén · Patagonia</text>
        <path d="M60 112h230" stroke="#3c210f" strokeWidth="2" />
        {[60, 117, 175, 232, 290].map(x => <path key={x} d={`M${x} 104v16`} stroke="#3c210f" strokeWidth="2" />)}
        <path d="M60 108h57v8H60zM175 108h57v8h-57z" fill="#3c210f" />
        <text x="175" y="140" textAnchor="middle" className="map-cart-x">20 leguas de escoba</text>
      </g>

      {/* huellas de los profesores confirmados */}
      {confirmed.map(p => {
        const s = SLOTS[p.slot % SLOTS.length];
        const mine = p.id === me;
        const showHouse = p.houseRevealed;
        return (
          <g key={p.id + (animate === p.id ? '-anim' : '')} className={'presence' + (picked === p.id ? ' picked' : '')}
            onClick={() => onPick(p)} role="button" tabIndex={0} aria-label={`${p.name}, ${p.label}`}
            onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onPick(p)}>
            <Trail x={s.x} y={s.y} a={s.a} mine={mine} delay={(animate === p.id ? 0.4 : 0) + delay} steps={animate === p.id ? 7 : 6} />
            <g className="banner" style={{ animationDelay: `${(animate === p.id ? 2 : 0.3) + delay}s` }}>
              <path d={`M${s.x - 70} ${s.y + 30}h140l-10 18 10 18h-140l10-18z`} fill={showHouse ? HOUSE[p.house].primary : '#f1dfb6'} stroke="#3c210f" strokeWidth="1.6" />
              <text x={s.x} y={s.y + 58} textAnchor="middle" className="map-name" fill={showHouse ? HOUSE[p.house].ink : '#2a1408'}>{p.name}</text>
            </g>
            <rect x={s.x - 80} y={s.y - 70} width="160" height="140" fill="transparent" pointerEvents="all" />
          </g>
        );
      })}
    </svg>
  );
}
