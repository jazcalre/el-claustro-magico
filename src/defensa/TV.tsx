// Resultados de Defensa contra las Artes Oscuras para proyectar en la televisión (/defensa/tv?k=CLAVE).
import React, { useEffect, useState } from 'react';
import { casaDe, HONORES, Retrato } from './Resultados';
import { DefensaError, Foto, Resultado, tv } from './api';
import './defensa.css';

interface TVData { partida: { id: string; tipo: string; estado: string; inicio_at: number | null; fin_at: number | null } | null; resultado: Resultado | null; credito: { casa: string | null; puntos: number } | null; fotos: Record<string, Foto>; sil: Record<string, number>; server_now: number }

export default function DefensaTV() {
  const u = new URL(location.href);
  const k = u.searchParams.get('k'), pid = u.searchParams.get('p');
  const [d, setD] = useState<TVData>();
  const [err, setErr] = useState('');
  const [escena, setEscena] = useState(0);
  useEffect(() => {
    let alive = true;
    const f = async () => { try { const r = await tv(k, pid); if (alive) { setD(r); setErr(''); } } catch (e: any) { if (alive) setErr(e instanceof DefensaError ? e.message : 'Sin conexión'); } };
    f(); const i = setInterval(f, 5000);
    return () => { alive = false; clearInterval(i); };
  }, []);
  // Presentación: intro → ganador (+ casa) → ranking → reconocimientos, y vuelve a empezar.
  const r = d?.resultado;
  useEffect(() => {
    if (!r) return;
    setEscena(0);
    const dur = [5000, 11000, 14000, 12000];
    let e = 0, t: any;
    const next = () => { t = setTimeout(() => { e = (e + 1) % dur.length; setEscena(e); next(); }, dur[e]); };
    next();
    return () => clearTimeout(t);
  }, [r?.at]);
  const motas = <div className="dd-tv-motas" aria-hidden="true">{[...Array(30)].map((_, i) => <i key={i} style={{ left: `${(i * 53) % 100}%`, animationDelay: `${(i * 0.37) % 7}s` }} />)}</div>;
  if (!d || !d.partida || !r) {
    const enJuego = d?.partida?.estado === 'en_curso';
    return <div className="dd-tv">{motas}<div className="dd-tv-esp"><span className="dd-kicker">Ministerio de Magia</span><h1>Defensa contra las Artes Oscuras</h1><p>{err || (enJuego ? 'Los profesores están combatiendo…' : 'Esperando el informe del combate')}</p></div></div>;
  }
  const g = r.ranking.find(f => f.id === r.ganador);
  const casa = d.credito?.casa ? casaDe(d.credito.casa) : null;
  const ret = (f: any, size: number) => <Retrato j={{ ...f, sil: d.sil[f.id] ?? f.sil }} foto={d.fotos[f.id]} size={size} />;
  return (
    <div className="dd-tv">{motas}
      {escena === 0 && <div className="dd-tv-esc"><span className="dd-kicker">{d.partida.tipo === 'prueba' ? 'Práctica (sin puntos)' : 'Informe del Ministerio de Magia'}</span><div className="dd-tv-esp" style={{ position: 'relative' }}><h1>La amenaza ha sido contenida</h1><p>{r.ranking.length} magos defendieron el Claustro</p></div></div>}
      {escena === 1 && <div className="dd-tv-esc dd-tv-gana">
        {g ? <>
          <span className="dd-kicker">Maestro de Defensa contra las Artes Oscuras</span>
          {ret(g, 200)}
          <h1>{g.nombre}</h1>
          <p>{g.pm} puntos de poder mágico · {g.kills} {g.kills === 1 ? 'criatura derrotada' : 'criaturas derrotadas'} · {g.rescates} {g.rescates === 1 ? 'rescate' : 'rescates'}</p>
          {casa && d.credito && <div className="dd-tv-casa" style={{ ['--c' as any]: casa.secondary, background: casa.primary }}>+{d.credito.puntos} puntos para {casa.name}</div>}
        </> : <><span className="dd-kicker">Empate en la cima</span><h1>{r.ranking.filter(f => r.empate?.includes(f.id)).map(f => f.nombre).join(' y ')}</h1><p>Se definirá en una ronda de desempate</p></>}
      </div>}
      {escena === 2 && <div className="dd-tv-esc"><span className="dd-kicker">Ranking del combate</span>
        <ol className="dd-tv-rank">{r.ranking.map((f, i) => <li key={f.id} style={{ animationDelay: `${0.2 + i * 0.18}s` }}><b className="pos">{i + 1}</b>{ret(f, 60)}<span className="q"><b>{f.nombre}</b><small>{casaDe(f.casa)?.name || (f.tipo === 'invitado' ? 'Mago visitante' : '')} · ⚔ {f.kills} · ☾ {f.dementores} · ✚ {f.rescates} · ♥ −{f.dano}</small></span><span className="pm">{f.pm} PM</span></li>)}</ol>
      </div>}
      {escena === 3 && <div className="dd-tv-esc"><span className="dd-kicker">Reconocimientos honoríficos</span>
        <div className="dd-tv-hon">{HONORES.map((h, i) => { const ids = r.honores[h.k]; return <div key={h.k} style={{ animationDelay: `${0.3 + i * 0.4}s` }}><b>{h.icono} {h.titulo}</b><small>{h.texto}</small><span>{ids?.length ? ids.map(id => r.ranking.find(f => f.id === id)?.nombre).join(', ') : '—'}</span></div>; })}</div>
      </div>}
    </div>
  );
}
