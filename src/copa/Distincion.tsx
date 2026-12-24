// Distinciones del Claustro: presentación con el marco vacío, revelación con el cromo animado y permanencia hasta que la Dirección avance.
import React, { useEffect, useRef } from 'react';
import { Crest } from '../ui/art';
import type { Dist, Ganador } from './proyeccion';
import { sonido } from './sonido';

/** Lo que dura el suspenso entre «Revelar ganador» y la aparición del cromo. El CSS usa el mismo valor. */
export const SUSPENSO_MS = 1500;

const ORO = 'url(#hg-gold-v)', T = { stroke: '#4a2c08', strokeWidth: 1.6, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
export function Emblema({ id }: { id: string }) {
  return (
    <svg className="emblema" viewBox="0 0 120 120" aria-hidden="true">
      {id === 'vuelo' && <g {...T} fill={ORO}>
        <path d="M46 56C30 30 14 26 3 30c6 3 8 6 9 10-4-1-7 0-9 2 6 1 9 4 11 8-3 0-5 1-7 3 12 2 24 10 39 9z" /><path d="M74 56c16-26 32-30 43-26-6 3-8 6-9 10 4-1 7 0 9 2-6 1-9 4-11 8 3 0 5 1 7 3-12 2-24 10-39 9z" />
        <circle cx="60" cy="64" r="21" /><path d="M41 58c12 7 26 7 38 0M46 79c9-6 19-6 28 0M60 43v42" fill="none" /><circle cx="52" cy="55" r="4" fill="#fff6cf" stroke="none" />
      </g>}
      {id === 'academica' && <g {...T} fill={ORO}>
        <path d="M60 40C46 30 26 28 8 32v58c18-4 38-2 52 8 14-10 34-12 52-8V32c-18-4-38-2-52 8z" /><path d="M60 40v58" fill="none" /><path d="M18 46c10-1 22 0 32 5M18 58c10-1 22 0 32 5M18 70c10-1 22 0 32 5M70 51c10-5 22-6 32-5M70 63c10-5 22-6 32-5M70 75c10-5 22-6 32-5" fill="none" />
        <path d="M60 4l4.500 9 10 1.500-7.200 7 1.700 10L60 26.800 51 31.500l1.700-10-7.200-7 10-1.500z" />
      </g>}
      {id === 'protector' && <g {...T} fill={ORO}>
        <path d="M60 6l44 14v34c0 30-18 48-44 60C34 102 16 84 16 54V20z" /><path d="M60 17l34 11v26c0 23-13 37-34 48-21-11-34-25-34-48V28z" fill="#3a1c0a" />
        <path d="M60 28l6.500 21L88 56l-21.500 7L60 88l-6.500-25L32 56l21.500-7z" /><circle cx="60" cy="56" r="5" fill="#fff6cf" />
      </g>}
      {id === 'cronista' && <g {...T} fill={ORO}>
        <path d="M108 6C72 10 44 34 34 76l-8 30 5 2 9-24c36-4 58-32 68-78z" /><path d="M96 20C70 36 50 58 38 86M88 30l-4 16M74 42l-5 18M60 56l-6 18" fill="none" /><path d="M10 112c18-8 32 4 52-3 14-5 26 0 36 3" fill="none" stroke="#e3b968" strokeWidth="3" />
      </g>}
      {id === 'anio' && <g {...T} fill={ORO}>
        <path d="M36 12h48c0 34-8 50-24 54-16-4-24-20-24-54z" /><path d="M36 20H20c0 20 8 30 22 32M84 20h16c0 20-8 30-22 32" fill="none" stroke="#e3b968" strokeWidth="5" /><path d="M56 66h8v14h-8zM42 80h36l5 12H37z" />
        <path d="M60 21l4 8 9 1.300-6.500 6.200 1.500 9-8-4.200-8 4.200 1.500-9L47 30.300l9-1.300z" fill="#8c1020" stroke="#fff0b8" /><path d="M30 112C16 104 8 90 8 72M90 112c14-8 22-22 22-40" fill="none" stroke="#e3b968" strokeWidth="3" /><path d="M8 78l-6-8M12 92l-9-4M20 103l-10 0M112 78l6-8M108 92l9-4M100 103l10 0" stroke="#e3b968" strokeWidth="4" />
      </g>}
      {id === 'especial' && <g {...T} fill={ORO}>
        <path d="M60 6l10 34 34-10-24 26 32 16-36 2 6 36-22-28-22 28 6-36-36-2 32-16L16 30l34 10z" /><circle cx="60" cy="60" r="11" fill="#8c1020" stroke="#ffe9a8" />
      </g>}
    </svg>
  );
}

const cuenta = (n: number) => (n > 1 ? ' varios' + (n > 3 ? ' muchos' : '') : '');
/** Un cromo tal como es: sin marco agregado, sin recorte y con su proporción. Sin cromo no hay selfie: va el escudo de su casa. */
export const CromoVivo = ({ g, src }: { g: Pick<Ganador, 'nombre' | 'casa'>; src?: string }) => (src ? <img className="cromo-vivo" src={src} alt={`Cromo de ${g.nombre}`} /> : <span className="cromo-falta">{g.casa ? <Crest house={g.casa} size={160} /> : null}</span>);

export function DistincionEscena({ d, cromos, ensayo, muda }: { d: Dist; cromos: Record<string, string>; ensayo?: boolean; muda?: boolean }) {
  const r = d.revelada, clave = `${d.id}:${d.pulso}:${!!r}`;
  useEffect(() => {
    if (muda) return;
    if (!r) { sonido.presentacion(); return; }
    sonido.redoble(SUSPENSO_MS / 1000);
    const t = setTimeout(() => sonido.gloria(d.id === 'anio'), SUSPENSO_MS);
    return () => clearTimeout(t);
  }, [clave]);
  return (
    <div key={clave} className={'dis dis-' + d.id + (r ? ' ya' + cuenta(r.ganadores.length) : ' espera')}>
      {r && !muda && <Destellos mayor={d.id === 'anio'} />}
      <div className="dis-marco">
        <div className="dis-hueco"><Emblema id={d.id} /></div>
        {r && <div className="dis-cromos">{r.ganadores.map(g => <figure key={g.id}><CromoVivo g={g} src={cromos[g.id]} />{r.ganadores.length > 1 && <figcaption><b>{g.nombre}</b><span>{g.label}</span></figcaption>}</figure>)}</div>}
      </div>
      <div className="dis-texto">
        <p className="gc-k">Distinciones del Claustro</p>
        {!r ? <><h1 className="gc-h">{d.titulo}</h1><p className="dis-desc">{d.descripcion}</p></> : <>
          {r.ganadores.length === 1 ? <div className="dis-quien"><h1 className="gc-h">{r.ganadores[0].nombre}</h1><p className="dis-cat">{r.ganadores[0].label}</p></div> : null}
          <div className="dis-honor"><h2>{d.titulo}</h2>{r.dato && <p>{r.dato}</p>}{ensayo && <small>Dato ficticio de ensayo</small>}</div>
        </>}
      </div>
    </div>
  );
}

/** Estallido dorado al revelar. Dura unos segundos y se apaga solo, para no cargar al televisor mientras la Dirección habla. */
function Destellos({ mayor }: { mayor: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = cv.current!, x = el.getContext('2d')!;
    // A lo sumo 960 px de ancho: alcanza para chispas y cuesta un cuarto que a pantalla completa.
    const k = Math.min(1, 960 / (el.clientWidth || 960)); el.width = el.clientWidth * k; el.height = el.clientHeight * k;
    const W = el.width, H = el.height, pal = ['#ffe9a8', '#f6c75a', '#fff8dc', '#d9952e'];
    const ps = Array.from({ length: mayor ? 150 : 95 }, (_, i) => {
      const a = Math.random() * Math.PI * 2, v = (0.12 + Math.random() * 0.62) * H, lluvia = i % 3 === 0;
      return lluvia ? { x: Math.random() * W, y: -Math.random() * H * 0.5, vx: 0, vy: (0.12 + Math.random() * 0.16) * H, d: 0.4, l: 5.5, s: 1 + Math.random() * 1.6, c: pal[i % 4], g: 0 }
        : { x: W * 0.32, y: H * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v - H * 0.1, d: 0, l: 1.6 + Math.random() * 1.8, s: 1.2 + Math.random() * 2.4, c: pal[i % 4], g: H * 0.22 };
    });
    let raf = 0; const t0 = performance.now() + SUSPENSO_MS;
    const paso = (now: number) => {
      const t = (now - t0) / 1000; let vivas = t < 0;
      x.clearRect(0, 0, W, H); x.globalCompositeOperation = 'lighter';
      if (t >= 0) for (const p of ps) {
        const e = t - p.d; if (e < 0) { vivas = true; continue; } if (e > p.l) continue; vivas = true;
        const px = p.x + p.vx * e * (1 - e / (p.l * 2.4)), py = p.y + p.vy * e + p.g * e * e / 2, z = p.s * (1 + 0.5 * Math.sin(e * 11 + p.x));
        x.globalAlpha = Math.min(1, (1 - e / p.l) * 1.6); x.fillStyle = p.c;
        x.beginPath(); x.moveTo(px, py - z * 2.4); x.lineTo(px + z * 0.6, py); x.lineTo(px, py + z * 2.4); x.lineTo(px - z * 0.6, py); x.closePath(); x.fill();
        x.fillRect(px - z * 1.7, py - 0.4, z * 3.4, 0.8);
      }
      if (vivas) raf = requestAnimationFrame(paso); else x.clearRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={cv} className="dis-destellos" aria-hidden="true" />;
}
