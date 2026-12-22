// Misión secreta «Los Cromos Perdidos» (dentro de la Copa) y colección privada (en Mi perfil).
import React, { useEffect } from 'react';
import { fmtCorta } from '../copa/api';
import { MinistrySeal } from '../copa/art';
import { conSigno, cromosVisto, MisCromos } from './api';
import { CaraCromo } from './Cromo';
import './cromos.css';

type C = { descubiertos: number; total: number; activa: boolean; nueva: boolean };
const estado = (c: C): [string, string] => c.descubiertos >= c.total ? ['finalizada', 'Completa'] : c.nueva ? ['votar', '✦ Nueva misión'] : c.activa ? ['abierta', 'Búsqueda abierta'] : ['cerrada', 'Búsqueda en pausa'];

export function CromosCard({ c, onOpen }: { c: C; onOpen: () => void }) {
  const [k, t] = estado(c);
  return (
    <button className="ms-card secret" onClick={onOpen}>
      <span className="ms-num">✦</span>
      <div><b>Los Cromos Perdidos</b><p>{c.descubiertos} de {c.total} cromos descubiertos</p><p className="ms-state"><i className={'cpill ' + k}>{t}</i></p></div>
      <span className="chev" aria-hidden="true">›</span>
    </button>
  );
}

export function CromosMision({ c, code, preview, onBack, onVisto }: { c: C; code?: string; preview?: boolean; onBack: () => void; onVisto: () => void }) {
  useEffect(() => { if (c.nueva && code && !preview) cromosVisto(code).then(onVisto, () => { /* queda como nueva y se reintenta al volver a entrar */ }); }, [c.nueva]);
  const [k, t] = estado({ ...c, nueva: false });
  return (
    <div className="mision">
      <button className="link back" onClick={onBack}>Copa de las Casas</button>
      <header className="mi-head">
        <p className="mi-num">Misión secreta</p>
        <h1>Los Cromos Perdidos</h1>
        <i className={'cpill ' + k}>{t}</i>
      </header>
      <div className="comunicado cp-com">
        <MinistrySeal size={40} />
        <p>Diez antiguos cromos mágicos han sido dispersados por Hogwarts.</p>
        <p>Algunos esconden recompensas para tu casa, mientras que otros contienen maldiciones capaces de hacerla perder puntos.</p>
        <p>Encontralos, escaneá sus códigos y descubrí qué destino te espera.</p>
        <p>Recordá: la información es poder. Podés contarles a los demás lo que encontraste… o guardar el secreto.</p>
      </div>
      <div className="cnt">
        <p><b>{c.descubiertos} de {c.total}</b> cromos descubiertos</p>
        <div className="cnt-dots" aria-hidden="true">{Array.from({ length: c.total }, (_, i) => <i key={i} className={i < c.descubiertos ? 'on' : ''} />)}</div>
      </div>
    </div>
  );
}

/** Mi perfil → «Mis cromos descubiertos». Antes de que se desbloquee la misión no aparece, para no delatarla. */
export function ColeccionCromos({ c }: { c: MisCromos }) {
  if (!c.desbloqueada) return null;
  return (
    <section className="cp-col">
      <h2>Mis cromos descubiertos</h2>
      <p>Solo vos podés ver esta colección.</p>
      {c.mios.length === 0 ? <p className="cp-vacio">Todavía no descubriste ningún cromo.</p> : (
        <ul>{c.mios.map(x => (
          <li key={x.id} className={x.maldicion ? 'mal' : ''}>
            <CaraCromo c={x} />
            <b>{x.nombre}</b>
            <span className="cp-pts">{conSigno(x)} {x.puntos === 1 ? 'punto' : 'puntos'}</span>
            <small>{fmtCorta(x.t)}</small>
          </li>
        ))}</ul>
      )}
    </section>
  );
}
