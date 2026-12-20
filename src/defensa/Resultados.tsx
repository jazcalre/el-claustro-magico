// Avatares y resultados de Defensa contra las Artes Oscuras (celular y televisión).
import React from 'react';
import { HOUSE, HouseId } from '../data';
import { Silhouette } from '../ui/art';
import type { Fila, Foto, Jug, Resultado } from './api';

export const casaDe = (c: string | null | undefined) => (c && (HOUSE as any)[c] ? HOUSE[c as HouseId] : null);

export function Retrato({ j, foto, size = 46, className = '' }: { j: Pick<Jug, 'id' | 'nombre' | 'tipo' | 'casa'> & { sil?: number }; foto?: Foto; size?: number; className?: string }) {
  const casa = casaDe(j.casa);
  const style: React.CSSProperties = { width: size, height: size, ['--anillo' as any]: casa ? casa.secondary : j.tipo === 'invitado' ? '#9fb6d6' : '#d9b25f' };
  let dentro: React.ReactNode;
  if (foto) {
    const f = foto.focus || { x: 50, y: 30, z: 1.8 };
    dentro = foto.cromo
      ? <img src={foto.src} alt="" style={{ objectPosition: `${f.x}% ${f.y}%`, transformOrigin: `${f.x}% ${f.y}%`, transform: `scale(${f.z})` }} />
      : <img src={foto.src} alt="" />;
  } else if (j.tipo === 'prof') dentro = <Silhouette v={j.sil ?? 0} />;
  else dentro = <span className="dd-inicial" aria-hidden="true">{j.tipo === 'admin' ? '✦' : (j.nombre || '?').trim().charAt(0).toUpperCase()}</span>;
  return <span className={'dd-ret ' + className} style={style} title={j.nombre}>{dentro}</span>;
}

export function CasaTag({ casa }: { casa: string | null }) {
  const c = casaDe(casa);
  if (!c) return <span className="dd-casa visitante">Mago visitante</span>;
  return <span className="dd-casa" style={{ background: c.primary, color: c.ink, borderColor: c.secondary }}>{c.name}</span>;
}

export const HONORES: { k: keyof Resultado['honores']; titulo: string; texto: string; icono: string }[] = [
  { k: 'maestro', titulo: 'Maestro de Defensa contra las Artes Oscuras', texto: 'Mayor poder mágico', icono: '✦' },
  { k: 'guardian', titulo: 'Guardián del Claustro', texto: 'Más rescates', icono: '✚' },
  { k: 'inquebrantable', titulo: 'Mago inquebrantable', texto: 'Menos daño recibido', icono: '◈' },
  { k: 'cazador', titulo: 'Cazador de sombras', texto: 'Más dementores derrotados', icono: '☾' },
];

export function Ranking({ r, fotos, sil, yo, credito, compacto }: { r: Resultado; fotos?: Record<string, Foto>; sil?: Record<string, number>; yo?: string; credito?: { casa: string | null; puntos: number } | null; compacto?: boolean }) {
  const ganador = r.ranking.find(f => f.id === r.ganador);
  const fila = (f: Fila, i: number) => (
    <li key={f.id} className={'dd-fila' + (f.id === yo ? ' yo' : '') + (f.id === r.ganador ? ' gana' : '')} style={{ animationDelay: `${0.15 + i * 0.08}s` }}>
      <b className="dd-pos">{i + 1}</b>
      <Retrato j={{ ...f, sil: sil?.[f.id] ?? f.sil }} foto={fotos?.[f.id]} size={compacto ? 38 : 44} />
      <span className="dd-quien"><b>{f.nombre}</b><small>{f.tipo === 'prof' ? f.label : f.tipo === 'admin' ? 'Modo prueba' : 'Mago visitante'}</small><CasaTag casa={f.casa} /></span>
      <span className="dd-pm"><b>{f.pm}</b><small>PM</small></span>
      <span className="dd-st">
        <span title="Criaturas derrotadas">⚔ {f.kills}</span><span title="Dementores derrotados">☾ {f.dementores}</span>
        <span title="Rescates realizados">✚ {f.rescates}</span><span title="Daño recibido">♥ −{f.dano}</span>
      </span>
    </li>
  );
  return (
    <div className="dd-res">
      {ganador ? (
        <div className="dd-campeon">
          <span className="dd-kicker">Maestro de Defensa contra las Artes Oscuras</span>
          <Retrato j={{ ...ganador, sil: sil?.[ganador.id] ?? ganador.sil }} foto={fotos?.[ganador.id]} size={compacto ? 86 : 104} className="grande" />
          <h2>{ganador.nombre}</h2>
          <p>{ganador.pm} puntos de poder mágico · {ganador.kills} criaturas</p>
          {credito && credito.casa && <p className="dd-credito" style={{ ['--c' as any]: casaDe(credito.casa)?.secondary }}>+{credito.puntos} puntos para {casaDe(credito.casa)?.name}</p>}
          {credito && !credito.casa && r.tipo !== 'prueba' && <p className="dd-credito neutro">{ganador.tipo === 'invitado' ? 'Un mago visitante no suma puntos para ninguna casa.' : 'Este título no suma puntos para ninguna casa.'}</p>}
        </div>
      ) : r.empate ? (
        <div className="dd-campeon empate"><span className="dd-kicker">Empate en la cima</span><h2>{r.ranking.filter(f => r.empate!.includes(f.id)).map(f => f.nombre).join(' y ')}</h2><p>La Dirección puede convocar una ronda de desempate.</p></div>
      ) : null}
      <ol className="dd-ranking">{r.ranking.map(fila)}</ol>
      <div className="dd-honores">
        {HONORES.map(h => {
          const ids = r.honores[h.k]; if (!ids?.length) return null;
          return <div key={h.k} className="dd-honor"><span className="dd-hico">{h.icono}</span><b>{h.titulo}</b><small>{h.texto}</small><span>{ids.map(id => r.ranking.find(f => f.id === id)?.nombre).join(', ')}</span></div>;
        })}
      </div>
      <p className="dd-nota">Los reconocimientos son honoríficos. El poder mágico no se suma a la Copa de las Casas.</p>
    </div>
  );
}
