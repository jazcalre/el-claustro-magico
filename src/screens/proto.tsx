import { REMOTE } from '../remote';
import React, { useState } from 'react';
import { HOUSE } from '../data';
import { initial, Stage, State } from '../store';

const JUMPS: [Stage, string][] = [
  ['welcome', 'Bienvenida'], ['gallery', 'Galería de profesores'], ['confirm', 'Confirmación'], ['declined', 'Despedida (rechazo)'],
  ['sorting', 'Sombrero Seleccionador'], ['portrait', 'Retrato'], ['app', 'Inicio'],
];

export function ProtoPanel({ s, set, onAdmin }: { s: State; set: (f: (s: State) => State) => void; onAdmin: () => void }) {
  const [open, setOpen] = useState(false);
  const go = (stage: Stage) => set(st => {
    const me = st.me || st.profs[0].id;
    let profs = st.profs;
    if (stage === 'sorting' || stage === 'portrait' || stage === 'app') profs = profs.map(p => p.id === me ? { ...p, status: 'confirmado' as const, confirmedAt: p.confirmedAt || Date.now(), houseRevealed: stage !== 'sorting' ? true : p.houseRevealed } : p);
    if (stage === 'sorting') profs = profs.map(p => p.id === me ? { ...p, houseRevealed: false } : p);
    if (stage === 'declined') profs = profs.map(p => p.id === me ? { ...p, status: 'rechazado' as const } : p);
    return { ...st, me, profs, stage, tab: 'inicio' };
  });
  const simulate = () => set(st => {
    const pend = st.profs.filter(p => p.status === 'pendiente' && p.id !== st.me);
    const pick = pend.slice(0, Math.max(1, Math.min(3, pend.length)));
    return { ...st, profs: st.profs.map(p => pick.find(x => x.id === p.id) ? { ...p, status: 'confirmado', houseRevealed: true, hatAnswer: 1, confirmedAt: Date.now() } : p), justArrived: pick[pick.length - 1]?.id };
  });
  return (
    <>
      <button className="proto-btn" onClick={() => setOpen(true)} aria-haspopup="dialog">Prototipo</button>
      {open && (
        <div className="sheet-modal proto" role="dialog" aria-label="Controles del prototipo" onClick={() => setOpen(false)}>
          <div className="sm-in" onClick={e => e.stopPropagation()}>
            <div className="sm-bar"><strong>Controles del prototipo</strong><button className="link" onClick={() => setOpen(false)}>Cerrar</button></div>
            <p className="info">Esto no forma parte de la experiencia final. Sirve para revisar pantallas sin repetir el recorrido.</p>
            <h3>Ir a una pantalla</h3>
            <div className="pp-grid">{JUMPS.map(([k, l]) => <button key={k} className="abtn" onClick={() => { go(k); setOpen(false); }}>{l}</button>)}</div>
            <h3>Simular</h3>
            <div className="pp-grid">
              <button className="abtn" onClick={() => { simulate(); setOpen(false); }}>Llegan más profesores al mapa</button>
              <button className="abtn" onClick={() => set(st => ({ ...st, eventStarted: !st.eventStarted }))}>{s.eventStarted ? 'Volver a la cuenta regresiva' : 'La ceremonia ya empezó'}</button>
              <button className="abtn" onClick={() => set(st => ({ ...st, reduce: !st.reduce }))}>{s.reduce ? 'Activar animaciones' : 'Reducir animaciones'}</button>
              <button className="abtn" onClick={() => { setOpen(false); onAdmin(); }}>Panel de administración</button>
            </div>
            {!REMOTE && <p className="info">Casas precargadas: {s.profs.map(p => `${p.name} → ${HOUSE[p.house].name}`).join(', ')}.</p>}
            <button className="abtn danger" onClick={() => { try { localStorage.clear(); } catch { } set(() => initial()); setOpen(false); }}>Reiniciar todo el prototipo</button>
          </div>
        </div>
      )}
    </>
  );
}
