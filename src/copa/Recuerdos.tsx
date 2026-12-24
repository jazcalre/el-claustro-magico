// Recuerdos del Claustro: las fotografías del álbum «El Claustro Mágico», en marcos dorados y sobre las velas del Gran Comedor.
import React, { useEffect, useRef, useState } from 'react';
import { Logo } from '../ui/logo';
import { Foto, fotoDe, fotoEn, Recuerdos } from './proyeccion';

interface Cargada { id: string; src: string; ar: number }
const cargar = (src: string) => new Promise<HTMLImageElement>((ok, mal) => {
  const i = new Image();
  i.onload = () => (i.decode ? i.decode().then(() => ok(i), () => ok(i)) : ok(i));
  i.onerror = mal; i.src = src;
});

export function RecuerdosEscena({ fotos, r, t, listo }: { fotos: Foto[]; r: Recuerdos; t: number; listo: boolean }) {
  const i = fotoEn(r, t), f = fotoDe(fotos, i);
  const [capas, setCapas] = useState<Cargada[]>([]);        // la última es la que se ve; la anterior se va desvaneciendo
  const cerca = useRef(new Map<string, Promise<HTMLImageElement>>()), quiero = useRef('');
  const traer = (x: Foto) => {
    let p = cerca.current.get(x.id);
    if (!p) {
      p = cargar(x.src); p.catch(() => cerca.current.delete(x.id));
      cerca.current.set(x.id, p);
      if (cerca.current.size > 6) cerca.current.delete(cerca.current.keys().next().value!);   // televisores con poca memoria
    }
    return p;
  };
  useEffect(() => {
    if (!f) { quiero.current = ''; setCapas([]); return; }
    quiero.current = f.id;
    // Recién cambia cuando la nueva está lista: nunca se ve una carga. Si una falla, queda la anterior.
    traer(f).then(img => {
      if (quiero.current !== f.id) return;
      setCapas(c => (c[c.length - 1]?.id === f.id ? c : [...c.slice(-1), { id: f.id, src: f.src, ar: (img.naturalWidth || 4) / (img.naturalHeight || 3) }]));
      [1, 2].forEach(d => { const x = fotoDe(fotos, i + d); if (x && x.id !== f.id) traer(x).catch(() => { }); });
    }).catch(() => { });
  }, [f?.id, i, fotos.length]);
  useEffect(() => { if (capas.length > 1) { const x = setTimeout(() => setCapas(c => c.slice(-1)), 1700); return () => clearTimeout(x); } }, [capas]);
  if (!capas.length) return <div className={'gc-center rec-vacio' + (listo && !fotos.length ? ' ya' : '')}><Logo className="rec-logo" title="El Claustro Mágico" /><p className="gc-foot">El Claustro Mágico</p></div>;
  return (
    <div className="rec">
      {capas.map((c, n) => (
        <figure key={c.id} className={'rec-foto' + (n < capas.length - 1 ? ' sale' : '')} style={{ width: `min(76cqw, ${(74 * c.ar).toFixed(2)}cqh)`, aspectRatio: String(c.ar) }}>
          <Marco /><img src={c.src} alt="" />
        </figure>
      ))}
      <p className="rec-placa">Recuerdos del Claustro</p>
    </div>
  );
}

const ESQUINA = 'M4 96C2 60 4 30 14 14 30 4 60 2 96 4c-16 2-26 8-30 18 10-6 22-4 24 6 1 8-8 13-14 8 2 12-10 18-20 14-8-4-8-14-2-18-10 0-20 6-22 16-1 4-1 8 0 8 4-6 14-6 18 2 4 10-2 22-14 20 5 6 0 15-8 14C18 90 16 78 22 68 12 72 6 82 4 96z';
/** Marco dorado: listones y cuatro esquinas talladas. Rodea la foto sin taparla. */
export function Marco() {
  return (
    <span className="marco" aria-hidden="true">
      {['si', 'sd', 'id', 'ii'].map(e => (
        <svg key={e} className={'marco-e ' + e} viewBox="0 0 100 100"><path d={ESQUINA} fill="url(#hg-gold-v)" stroke="#4a2c08" strokeWidth="1.6" /><circle cx="17" cy="17" r="5.5" fill="#fff0b8" stroke="#7a4d10" strokeWidth="1.4" /></svg>
      ))}
      {['arriba', 'abajo'].map(e => (
        <svg key={e} className={'marco-c ' + e} viewBox="0 0 200 50"><path d="M100 4c10 0 16 8 14 16 14-10 30-10 36 0 14-4 30 2 46 14-34-4-60 4-96 4S38 30 4 34c16-12 32-18 46-14 6-10 22-10 36 0-2-8 4-16 14-16z" fill="url(#hg-gold-v)" stroke="#4a2c08" strokeWidth="1.6" /><path d="M100 11l8 10-8 11-8-11z" fill="#8c1020" stroke="#ffe9a8" strokeWidth="1.6" /></svg>
      ))}
    </span>
  );
}
