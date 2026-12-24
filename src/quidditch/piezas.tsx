// Piezas compartidas por el celular, la televisión y el panel del Torneo de Quidditch.
import React from 'react';
import { CasaTag, Retrato } from '../defensa/Resultados';
import type { Fila, Foto, Fotos, Jug } from './api';
import { segundos } from './api';

/** Los simulados de un ensayo se muestran con el retrato del profesor que toman prestado. */
export const Cara = ({ j, foto, size = 46 }: { j: Jug; foto?: Foto; size?: number }) => <Retrato j={{ ...j, tipo: j.tipo === 'simulado' ? 'prof' : j.tipo }} foto={foto} size={size} />;
export const cargo = (j: Jug) => (j.tipo === 'invitado' ? 'Mago visitante' : j.tipo === 'simulado' ? `${j.label} · simulado` : j.label);

/** Snitch dibujada para marcadores y botones (la del juego es un modelo 3D). */
export function SnitchIcono({ size = 26 }: { size?: number }) {
  const ala = <path d="M0 0C5-9 15-14 27-13c-3 2-5 3-8 4 3 0 5 0 8 1-4 2-7 2-10 3 2 0 4 1 6 2C16 0 8 2 0 0Z" fill="#fbe6b0" stroke="#a8741e" strokeWidth=".8" />;
  return <svg viewBox="0 0 72 32" width={size * 2.25} height={size} aria-hidden="true"><defs><radialGradient id="qd-oro" cx=".36" cy=".3" r=".8"><stop offset="0" stopColor="#fff6d0" /><stop offset=".4" stopColor="#f0bd45" /><stop offset="1" stopColor="#7d4a0c" /></radialGradient></defs>
    <g transform="translate(43 17)">{ala}</g><g transform="translate(29 17) scale(-1 1)">{ala}</g><circle cx="36" cy="18" r="9" fill="url(#qd-oro)" stroke="#6b400c" strokeWidth=".7" /><path d="M36 9.2v17.6M31 13c3 1 3 4 .5 4.6M41 23c-3-1-3-4-.5-4.6" fill="none" stroke="#7d4a0c" strokeWidth=".9" /></svg>;
}

export function Ranking({ filas, fotos, yo, ganador }: { filas: Fila[]; fotos?: Fotos; yo?: string; ganador?: string | null }) {
  return <ol className="dd-ranking">{filas.map((f, i) => (
    <li key={f.id} className={'dd-fila qd-fila' + (f.id === yo ? ' yo' : '') + (f.id === ganador ? ' gana' : '')}>
      <b className="dd-pos">{i + 1}</b><Cara j={f} foto={fotos?.[f.id]} size={44} />
      <span className="dd-quien"><b>{f.nombre}</b><small>{cargo(f)}</small>{f.tipo !== 'admin' && <CasaTag casa={f.casa} />}</span>
      <span className="dd-pm"><b>{f.capturas}</b><small>{f.capturas === 1 ? 'Snitch' : 'Snitches'}</small></span>
      <span className="dd-st"><span>{f.capturas > 1 ? `Una cada ${segundos(f.promedio)}` : f.capturas ? `A los ${segundos(f.promedio)}` : 'Sin capturas'}</span>{f.des && <span>Desempate: {f.des.capturas}{f.des.promedio != null ? ` · ${segundos(f.des.promedio)}` : ''}</span>}</span>
    </li>))}</ol>;
}
