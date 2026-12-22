// /cromo?q=TOKEN → lo que ve quien escanea el QR de un cromo físico.
import React, { useEffect, useState } from 'react';
import { HOUSE, HouseId } from '../data';
import { REMOTE } from '../remote';
import { Crest, SvgDefs } from '../ui/art';
import { conSigno, CromoV, puntosTxt, Reclamo, reclamar } from './api';
import './cromos.css';

const conPunto = (t: string) => (/[.!?]$/.test(t) ? t : t + '.');

/** La cara del cromo: la imagen cargada por la Dirección o, si falta, un emblema con la inicial. */
export function CaraCromo({ c }: { c: Pick<CromoV, 'nombre' | 'src' | 'maldicion'> }) {
  const [falla, setFalla] = useState(false);
  useEffect(() => setFalla(false), [c.src]);
  return (
    <span className={'cp-cara' + (c.maldicion ? ' mal' : '')}>
      {c.src && !falla ? <img src={c.src} alt={`Retrato de ${c.nombre}`} onError={() => setFalla(true)} />
        : <span className="cp-emblema" role="img" aria-label={c.nombre}><i aria-hidden="true">✦</i><b aria-hidden="true">{c.nombre[0]}</b><i aria-hidden="true">✦</i></span>}
    </span>
  );
}
const Dorso = () => <span className="cp-dorso" aria-hidden="true"><i>✦</i></span>;

function Pantalla({ children, tono = '' }: { children: React.ReactNode; tono?: string }) {
  return <main className={'cp-pag ' + tono}><div className="cp-in">{children}</div></main>;
}
function Mensaje({ titulo, texto, boton, onClick }: { titulo?: string; texto: string; boton?: string; onClick: () => void }) {
  return (
    <Pantalla>
      <span className="cp-carta quieta"><Dorso /></span>
      {titulo && <h1>{titulo}</h1>}
      <p className="cp-msg" role="status">{texto}</p>
      <button className="cp-cta" onClick={onClick}>{boton || 'Continuar al Claustro'}</button>
    </Pantalla>
  );
}
export const YaRevelado = ({ onSeguir }: { onSeguir: () => void }) => <Mensaje texto="Este cromo ya ha revelado su magia. Otro profesor llegó antes que vos." onClick={onSeguir} />;

/** Pantalla de descubrimiento. La usa también el modo prueba del panel (sin tocar la base). */
export function Descubrimiento({ cromo: c, casa, estado, onSeguir }: { cromo: CromoV; casa: HouseId; estado: 'descubierto' | 'mio' | 'prueba'; onSeguir: () => void }) {
  const h = HOUSE[casa].name, x = puntosTxt(c.puntos);
  return (
    <Pantalla tono={c.maldicion ? 'mal' : 'bien'}>
      {estado === 'prueba' && <p className="cp-prueba">Modo prueba: no se guarda nada ni cambia ningún puntaje.</p>}
      {estado === 'mio' && <p className="cp-prueba">Este cromo ya está en tu colección.</p>}
      <span className="cp-carta gira"><Dorso /><CaraCromo c={c} /></span>
      <div className="cp-txt">
        <p className="cp-nombre">{c.nombre}</p>
        <h1>{c.maldicion ? '¡Has despertado una maldición!' : '¡Has encontrado un aliado!'}</h1>
        <p className="cp-frase">«{conPunto(c.frase)}»</p>
        <p className="cp-msg">{c.maldicion
          ? <>{c.nombre} ha lanzado una maldición sobre tu casa. ¡{h} pierde {x}!</>
          : <>{c.nombre} ha recompensado tu curiosidad. ¡{h} recibe {x}!</>}</p>
        <p className="cp-res"><Crest house={casa} size={34} /><b>{conSigno(c)} {c.puntos === 1 ? 'punto' : 'puntos'} para tu casa</b></p>
        <div className="cp-social">
          <h2>¿Compartirás tu descubrimiento o guardarás silencio?</h2>
          <p>Podés contarles a los demás qué encontraste… o conservar el secreto y dejar que descubran por sí mismos qué magia ocultan los cromos restantes.</p>
        </div>
        <button className="cp-cta" onClick={onSeguir}>Continuar al Claustro</button>
      </div>
    </Pantalla>
  );
}

const ERR: Record<string, [string, string]> = {
  credencial: ['El cromo no te reconoce', 'Para saber quién sos, abrí una vez tu enlace personal del Claustro (o escaneá tu credencial) en este mismo navegador y volvé a escanear el cromo. Nadie lo reclamó con este intento.'],
  dormido: ['Este cromo todavía duerme', 'Su magia aún no despertó. Dejalo donde estaba y volvé a intentarlo más tarde.'],
  terminada: ['La magia de este cromo se apagó', 'La Copa de las Casas ya fue proclamada.'],
  sin_casa: ['Todavía no tenés casa', 'Avisale a la Dirección para que el Sombrero complete tu nombramiento y volvé a escanear el cromo.'],
  desconocido: ['Este código no despierta nada', 'No corresponde a ningún cromo del Claustro. Probá escanearlo de nuevo.'],
};

export function CromoEscaneado() {
  const [r, setR] = useState<Reclamo>();
  const [err, setErr] = useState('');
  const pedir = async () => {
    setErr('');
    let code: string | undefined;
    try { code = localStorage.getItem('claustro-codigo') || undefined; } catch { /* sin almacenamiento */ }
    // Repetir el pedido es seguro: si ya lo ganaste, el servidor te lo vuelve a mostrar sin sumar otra vez.
    try { setR(await reclamar(code, new URLSearchParams(location.search).get('q') || '')); }
    catch (e: any) { setErr(e.code || 'error'); }
  };
  useEffect(() => { document.title = 'El Claustro Mágico'; if (REMOTE) pedir(); else setErr('desconocido'); }, []);
  const seguir = () => location.assign('/');
  let v: React.ReactNode;
  if (err) v = ERR[err] ? <Mensaje titulo={ERR[err][0]} texto={ERR[err][1]} onClick={seguir} />
    : <Mensaje titulo="La magia se interrumpió" texto="No pudimos comunicarnos con el Claustro. Revisá internet y probá de nuevo: si el cromo ya es tuyo, no lo perdés." boton="Probar de nuevo" onClick={pedir} />;
  else if (!r) v = <Pantalla><span className="cp-carta late"><Dorso /></span><p className="cp-msg" role="status">El cromo está despertando…</p></Pantalla>;
  else if (r.estado === 'revelado') v = <YaRevelado onSeguir={seguir} />;
  else v = <Descubrimiento cromo={r.cromo} casa={r.casa} estado={r.estado} onSeguir={seguir} />;
  return <><SvgDefs />{v}</>;
}
