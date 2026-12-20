// Alerta especial en la web del Claustro: aparece recién cuando la Dirección habilita la misión (y llegó su hora).
import React, { useEffect, useState } from 'react';
import { aviso } from './api';
import { S, iniciarAudio } from './sonido';
import './defensa.css';

export function DefensaAviso({ code }: { code: string }) {
  const [a, setA] = useState<Awaited<ReturnType<typeof aviso>>>();
  const [cerrado, setCerrado] = useState(() => { try { return sessionStorage.getItem('defensa-aviso') === '1'; } catch { return false; } });
  useEffect(() => {
    let alive = true;
    const f = async () => { try { const r = await aviso(code); if (alive) setA(r); } catch { /* sin conexión o sin la tabla: no se muestra nada */ } };
    f();
    const i = setInterval(() => document.visibilityState === 'visible' && f(), 45000);
    const vis = () => { if (document.visibilityState === 'visible') f(); };
    document.addEventListener('visibilitychange', vis);
    return () => { alive = false; clearInterval(i); document.removeEventListener('visibilitychange', vis); };
  }, [code]);
  if (!a?.visible || a.excluido) return null;
  const fin = a.partida?.estado === 'finalizada';
  const ir = () => { try { sessionStorage.setItem('defensa-aviso', '1'); } catch { } location.href = '/defensa'; };
  if (!cerrado && !fin) return (
    <div className="dd-aviso" role="dialog" aria-modal="true" aria-labelledby="dd-aviso-t">
      <div className="dd-card">
        <span className="dd-kicker">Misión extraordinaria</span>
        <h1 id="dd-aviso-t">Defensa contra las Artes Oscuras</h1>
        <p>El Ministerio de Magia ha detectado una presencia de criaturas oscuras. Se requiere la intervención inmediata de los profesores del Claustro.</p>
        <p>Preparen sus varitas, protejan a sus compañeros y demuestren su dominio de las artes mágicas.</p>
        <button className="dd-cta" onClick={() => { iniciarAudio(); S.boton(); ir(); }}>Preparar mi varita</button>
        <button className="dd-sec" onClick={() => { setCerrado(true); try { sessionStorage.setItem('defensa-aviso', '1'); } catch { } }}>Más tarde</button>
      </div>
    </div>
  );
  return <button className="dd-pill" onClick={ir}>{fin ? '✦ Defensa contra las Artes Oscuras: resultados' : '✦ Defensa contra las Artes Oscuras · Preparar mi varita'}</button>;
}
