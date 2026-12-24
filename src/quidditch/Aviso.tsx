// Invitación al torneo dentro de la web del Claustro: aparece cuando la Dirección habilita la misión o convoca a un ensayo.
import React, { useEffect, useState } from 'react';
import { aviso } from './api';
import '../defensa/defensa.css';
import './quidditch.css';

const LLAVE = 'quidditch-aviso';
export function QuidditchAviso({ code }: { code: string }) {
  const [a, setA] = useState<Awaited<ReturnType<typeof aviso>>>();
  const [visto, setVisto] = useState(() => { try { return sessionStorage.getItem(LLAVE) || ''; } catch { return ''; } });
  useEffect(() => {
    let vivo = true;
    const f = async () => { if (document.visibilityState !== 'visible') return; try { const r = await aviso(code); if (vivo) setA(r); } catch { /* sin conexión: queda como estaba */ } };
    f(); const i = setInterval(f, 25000); document.addEventListener('visibilitychange', f);
    return () => { vivo = false; clearInterval(i); document.removeEventListener('visibilitychange', f); };
  }, [code]);
  if (!a?.visible) return null;
  const marcar = () => { const k = a.clave || '1'; try { sessionStorage.setItem(LLAVE, k); } catch { /* nada */ } setVisto(k); };
  const ir = () => { marcar(); location.href = '/quidditch'; };
  if (visto !== a.clave && !a.terminada) return (
    <div className="dd-aviso qd-aviso" role="dialog" aria-modal="true" aria-labelledby="qd-aviso-t"><div className="dd-card">
      <span className="dd-kicker">{a.ensayo ? 'Ensayo · sin puntos' : 'Prueba III'}</span><img src="/quidditch/snitch.webp" alt="" width={1200} height={760} />
      <h1 id="qd-aviso-t">Torneo de Quidditch</h1><p>Hay Snitches doradas sueltas en el Claustro. Prepará tu escoba: quien atrape más gana la prueba para su casa.</p>
      <button className="dd-cta" onClick={ir}>Entrar al estadio</button><button className="dd-sec" onClick={marcar}>Más tarde</button>
    </div></div>);
  return <button className="dd-pill qd-pill" onClick={ir}>{a.terminada ? 'Torneo de Quidditch: resultados' : 'Torneo de Quidditch: entrar'}</button>;
}
