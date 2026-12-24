// Panel de la Dirección: «Torneo de Quidditch».
import React, { useEffect, useState } from 'react';
import { fmtCorta } from '../copa/api';
import { casaDe } from '../defensa/Resultados';
import { adminGet, adminPost, Dificultad, escuchar, Fila, snitches } from './api';
import { cargo, Ranking } from './piezas';
import '../defensa/defensa.css';
import './quidditch.css';

const ESTADO: Record<string, string> = { espera: 'Sala de espera', en_curso: 'En juego', cancelada: 'Cancelada', finalizada: 'Finalizada', anulada: 'Anulada' };
const PASO: Record<number, string> = { 1: 'Revelar el tercer puesto', 2: 'Revelar el segundo puesto', 3: 'Presentar al ganador', 4: 'Mostrar el ranking final' };
const AJUSTES: { k: keyof Dificultad; t: string; ops: [number, string][] }[] = [
  { k: 'velocidad', t: 'Velocidad de la Snitch', ops: [[0.75, 'Tranquila'], [1, 'Normal'], [1.2, 'Rápida']] },
  { k: 'mira', t: 'Tamaño del aro para capturar', ops: [[1.35, 'Grande'], [1, 'Normal'], [0.85, 'Chico']] },
  { k: 'evasion', t: 'Maniobras evasivas', ops: [[0.6, 'Pocas'], [1, 'Normales'], [1.3, 'Muchas']] },
];
const casa = (h: string | null) => casaDe(h)?.name || 'sin casa';

export function AdminQuidditch() {
  const [a, setA] = useState<any>(), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const [conf, setConf] = useState<string>(), [anular, setAnular] = useState(''), [etq, setEtq] = useState(''), [deEnsayo, setDeEnsayo] = useState(false), [ver, setVer] = useState<string>();
  const [dur, setDur] = useState(''), [ens, setEns] = useState(''), [sim, setSim] = useState(6), [reales, setReales] = useState<string[]>([]);
  const load = async () => { try { setA(await adminGet()); setErr(''); } catch (e: any) { setErr(e.message); } };
  useEffect(() => { load(); const i = setInterval(() => document.visibilityState === 'visible' && load(), 2000), chau = escuchar(['cambio'], load); return () => { clearInterval(i); chau(); }; }, []);
  useEffect(() => { if (a && !dur) { setDur(String(a.config.duracion_seg)); setEns(String(a.config.ensayo_seg)); } }, [a]);
  useEffect(() => { if (ok) { const t = setTimeout(() => setOk(''), 4000); return () => clearTimeout(t); } }, [ok]);
  const act = async (body: any, msg: string) => {
    setBusy(true); setConf(undefined);
    try { setA(await adminPost(body)); setOk(msg); setErr(''); return true; } catch (e: any) { await load(); setErr(e.message); return false; } finally { setBusy(false); }
  };
  if (!a) return <div className="a-form"><div className="a-card"><h2>Torneo de Quidditch</h2><p className="info">{err || 'Consultando al Departamento de Deportes Mágicos…'}</p></div></div>;
  const p = a.actual, c = a.config, espera = p?.estado === 'espera', juega = p?.estado === 'en_curso', abierta = espera || juega, fin = p?.estado === 'finalizada';
  const listos = a.sala.filter((j: any) => j.listo).length, conectados = a.sala.filter((j: any) => j.conectado).length, r = p?.resultado, g: Fila | undefined = r?.ganador ? r.ranking[0] : undefined;
  const pedir = (k: string, texto: string, boton: string, body: any, msg: string, peligro = false) => <div className="cer-conf"><p>{texto}</p><div className="a-btns"><button className={'abtn ' + (peligro ? 'danger' : 'primary')} disabled={busy} onClick={() => act(body, msg)}>{boton}</button><button className="abtn" onClick={() => setConf(undefined)}>Volver</button></div></div>;
  const premio = p?.tipo === 'ensayo' ? 'Es un ensayo: la pantalla muestra la animación, pero no se suma ningún punto.' : p?.credito?.casa ? `Se acreditan ${p.credito.puntos} puntos a ${casa(p.credito.casa)}, una sola vez.` : g?.tipo === 'invitado' ? 'Ganó un mago visitante: no se acreditan puntos y el premio no pasa al segundo.' : 'Quien ganó no compite por una casa: no se acreditan puntos.';

  return <div className="a-form qa">
    {err && <p className="a-hint warn" role="alert">{err}</p>}{ok && <p className="a-hint" role="status">{ok}</p>}

    <div className={'a-card qa-now' + (p?.tipo === 'ensayo' ? ' ens' : '')}>
      <h2>Torneo de Quidditch</h2>
      {!p ? <p className="a-hint">No hay ninguna sala abierta. Empezá por un ensayo o abrí la sala oficial.</p> : <p><b>{p.tipo === 'ensayo' ? 'Ensayo, sin puntos' : 'Partida oficial'}{p.desempate ? ' · desempate' : ''}</b> · {ESTADO[p.estado]}</p>}
      {espera && <p className="a-hint"><b>{listos}</b> listos · {conectados} conectados · {a.sala.length} habilitados. Los que no estén listos quedan afuera al iniciar.</p>}
      {juega && a.vivo && <p className="qa-reloj">{a.vivo.ms < 0 ? `Empieza en ${Math.ceil(-a.vivo.ms / 1000)} s` : `Quedan ${Math.max(0, Math.ceil(p.duracion_seg - a.vivo.ms / 1000))} s · etapa ${a.vivo.etapa + 1} de 3`}</p>}
      {p?.estado === 'cancelada' && <p className="a-hint">La partida se detuvo y no cuenta. Podés abrir otra sala con los mismos participantes.</p>}

      {fin && r && <>
        {r.empate && p.paso >= 3 && !p.confirmada && <p className="a-hint warn">Empate en el primer puesto, también en el tiempo promedio. Se define con una ronda de desempate.</p>}
        {g && p.paso >= 3 && <p>Buscador de Oro del Claustro: <b>{g.nombre}</b> ({cargo(g)}), {snitches(g.capturas)}. {p.confirmada ? '' : premio}</p>}
        {p.confirmada && <p>✓ Resultado confirmado. {p.tipo === 'oficial' ? (a.oficial?.casa ? `+${a.oficial.puntos} puntos para ${casa(a.oficial.casa)}.` : 'Sin puntos para las casas.') : 'Los puntos oficiales no cambiaron.'}</p>}
        {p.siguiente && <button className="abtn primary qa-sig" disabled={busy} onClick={() => act({ accion: 'revelar', desde: p.paso }, 'La pantalla ya lo está mostrando.')}>{p.siguiente === 3 && r.empate ? 'Mostrar el empate' : PASO[p.siguiente]}</button>}
        {p.puedeDesempatar && p.paso >= 3 && <button className="abtn primary qa-sig" disabled={busy} onClick={() => act({ accion: 'crear', tipo: 'desempate' }, 'Ronda de desempate abierta: juegan solo los empatados.')}>Abrir ronda de desempate</button>}
        {p.puedeConfirmar && !r.empate && (conf === 'confirmar' ? pedir('confirmar', premio, 'Confirmar resultado', { accion: 'confirmar' }, 'Resultado confirmado.') : <button className={'abtn qa-sig' + (p.siguiente ? '' : ' primary')} disabled={busy} onClick={() => setConf('confirmar')}>{p.tipo === 'ensayo' ? 'Ensayar la entrega de puntos' : 'Confirmar resultado y puntos'}</button>)}
        {p.puedeConfirmar && r.empate && (conf === 'sin' ? pedir('sin', 'El torneo termina empatado: ninguna casa suma puntos y no hay desempate.', 'Cerrar sin ganador', { accion: 'confirmar', sin_ganador: true }, 'Torneo cerrado sin ganador.', true) : <button className="abtn small" disabled={busy} onClick={() => setConf('sin')}>Cerrar el torneo sin ganador…</button>)}
      </>}

      {espera && (conf === 'iniciar' ? pedir('iniciar', `${listos === 1 ? 'Un buscador va' : listos + ' buscadores van'} a ver la cuenta regresiva de 5 segundos ahora mismo.`, 'Iniciar ahora', { accion: 'iniciar' }, 'Empezó la cuenta regresiva.')
        : <button className="abtn primary qa-sig" disabled={busy || !listos} onClick={() => setConf('iniciar')}>Iniciar la partida ({listos} listos)</button>)}
      <div className="a-btns">
        {espera && p.tipo === 'ensayo' && <a className="abtn small primary" href="/quidditch?como=admin" target="_blank" rel="noopener">Jugar en este dispositivo</a>}
        {abierta && conf !== 'cancelar' && <button className="abtn small danger" disabled={busy} onClick={() => setConf('cancelar')}>Cancelar por problemas técnicos</button>}
        {p && !juega && <button className="abtn small" disabled={busy} onClick={() => act({ accion: 'cerrar_sala' }, 'Sala cerrada.')}>{espera ? 'Cerrar la sala' : 'Terminar y sacar de la pantalla'}</button>}
        {!abierta && a.oficial && p?.id !== a.oficial.id && <button className="abtn small" disabled={busy} onClick={() => act({ accion: 'reproyectar' }, 'El resultado oficial volvió a la pantalla.')}>Volver a mostrar el resultado oficial</button>}
      </div>
      {conf === 'cancelar' && pedir('cancelar', 'Se detiene el juego para todos y no se acreditan puntos.', 'Cancelar la partida', { accion: 'cancelar' }, 'Partida cancelada.', true)}
      {!abierta && !a.oficial_jugada && (conf === 'oficial' ? pedir('oficial', a.habilitada ? 'Todos los profesores incluidos y los magos visitantes van a poder entrar a la sala.' : 'La misión todavía está oculta. Podés abrir la sala, pero para iniciar vas a tener que habilitarla.', 'Abrir la sala oficial', { accion: 'crear', tipo: 'oficial' }, 'Sala oficial abierta.') : <button className="abtn primary qa-sig" disabled={busy} onClick={() => setConf('oficial')}>Abrir la sala oficial</button>)}

      {abierta && a.sala.length > 0 && <div className="qa-scroll"><table className="a-table"><thead><tr><th>Buscador</th><th>Conexión</th><th>{juega ? 'Snitches' : 'Listo'}</th></tr></thead><tbody>
        {a.sala.map((j: any) => <tr key={j.id}><td><b>{j.nombre}</b><br /><small>{j.tipo === 'prof' ? casa(j.casa) : j.tipo === 'admin' ? 'Dirección' : j.tipo === 'simulado' ? 'Simulado' : 'Mago visitante'}</small></td>
          <td>{j.conectado ? 'Conectado' : 'Sin conexión'}{j.permisos && <><br /><small>{j.permisos.camara ? 'cámara' : 'sin cámara'} · {j.permisos.orientacion ? 'sensores' : 'táctil'}</small></>}</td>
          <td>{juega ? a.vivo?.capturas?.[j.id] ?? '…' : j.listo ? '✓ Listo' : 'Todavía no'}</td></tr>)}</tbody></table></div>}
      {fin && r && <><button className="abtn small" onClick={() => setVer(ver === p.id ? undefined : p.id)}>{ver === p.id ? 'Ocultar el resultado' : 'Ver el resultado (solo vos)'}</button>{ver === p.id && <div className="dd-admin-res"><Ranking filas={r.ranking} ganador={r.ganador} /></div>}</>}
    </div>

    <div className="a-card"><h3>Pantalla</h3>
      <p className="a-hint">{a.pantallas ? `${a.pantallas === 1 ? 'Hay una pantalla vinculada y conectada' : `Hay ${a.pantallas} pantallas vinculadas y conectadas`}.` : 'No hay ninguna pantalla conectada. Se vincula desde «Examen de los TIMOS» → Pantalla, abriendo /tv en la tele.'} Al abrir una sala, el torneo aparece solo en la tele.</p>
      <label className="qa-check"><input type="checkbox" checked={c.proyectar} disabled={busy} onChange={e => act({ accion: 'proyectar', valor: e.target.checked }, e.target.checked ? 'La tele muestra el torneo.' : 'La tele vuelve a los TIMOS.')} /> Mostrar el torneo en las pantallas vinculadas</label>
      {a.proyector_clave && <a className="abtn small" href={`/quidditch/tv?k=${a.proyector_clave}`} target="_blank" rel="noopener">Abrir la pantalla en este dispositivo</a>}
    </div>

    <div className="a-card"><h3>Ensayo</h3>
      <p className="a-hint">Probá todo antes de la fiesta: cámara, Snitch, pantalla, podio y entrega de puntos. Nunca cambia el resultado oficial ni los puntos.</p>
      <label className="a-hint">Participantes simulados<input type="number" min={0} max={9} value={sim} onChange={e => setSim(Math.max(0, Math.min(9, Number(e.target.value) || 0)))} /></label>
      <details><summary>Convocar a profesores reales ({reales.length})</summary><p className="a-hint">Los que tildes ven la invitación al ensayo en su celular aunque la misión esté oculta.</p>
        {a.profesores.map((x: any) => <label key={x.id} className="qa-check"><input type="checkbox" checked={reales.includes(x.id)} onChange={e => setReales(e.target.checked ? [...reales, x.id] : reales.filter(i => i !== x.id))} /> {x.name}</label>)}</details>
      <button className="abtn primary" disabled={busy || abierta} onClick={() => act({ accion: 'crear', tipo: 'ensayo', simulados: sim, reales }, 'Ensayo abierto. Entrá a jugar desde tu celular o este dispositivo.')}>Abrir un ensayo</button>
      {abierta && <p className="a-hint">Primero cerrá o cancelá la sala abierta.</p>}
    </div>

    <div className="a-card"><h3>Misión</h3>
      <p>Para los profesores está <b>{a.habilitada ? 'habilitada' : 'oculta'}</b>.</p>
      {a.habilitada ? <button className="abtn" disabled={busy || juega} onClick={() => act({ accion: 'habilitar', valor: false }, 'Misión oculta.')}>Ocultar la misión</button>
        : conf === 'habilitar' ? pedir('habilitar', 'Los profesores reciben una carta y ven la invitación al torneo en su celular. Usalo recién en la fiesta.', 'Habilitar', { accion: 'habilitar', valor: true }, 'Misión habilitada.') : <button className="abtn" disabled={busy} onClick={() => setConf('habilitar')}>Habilitar la misión…</button>}
    </div>

    <div className="a-card"><h3>Duración y dificultad</h3>
      <label className="a-hint">Partida oficial, en segundos<input type="number" inputMode="numeric" min={30} max={600} value={dur} onChange={e => setDur(e.target.value)} /></label>
      <label className="a-hint">Ensayo, en segundos<input type="number" inputMode="numeric" min={15} max={600} value={ens} onChange={e => setEns(e.target.value)} /></label>
      <button className="abtn small" disabled={busy || juega} onClick={() => act({ accion: 'config', duracion_seg: Number(dur), ensayo_seg: Number(ens) }, 'Duración guardada.')}>Guardar duración</button>
      {AJUSTES.map(x => <fieldset key={x.k} className="qa-aj"><legend>{x.t}</legend><div className="a-btns">{x.ops.map(([v, t]) => <button key={v} className={'abtn small' + (c.dificultad[x.k] === v ? ' primary' : '')} aria-pressed={c.dificultad[x.k] === v} disabled={busy || juega} onClick={() => act({ accion: 'config', dificultad: { ...c.dificultad, [x.k]: v } }, 'Dificultad guardada.')}>{t}</button>)}</div></fieldset>)}
      <p className="a-hint">Vale igual para todos. La Snitch se pone más difícil en cada tercio de la partida.</p>
    </div>

    <div className="a-card"><h3>Profesores participantes</h3>
      <p className="a-hint">Destildá a los ausentes. No cambia su perfil ni sus puntos, y podés volver a incluirlos antes de empezar.</p>
      {a.profesores.map((x: any) => <label key={x.id} className="qa-check"><input type="checkbox" checked={!x.excluido} disabled={busy || juega} onChange={e => act({ accion: 'excluir', prof: x.id, valor: !e.target.checked }, e.target.checked ? `${x.name} vuelve a participar.` : `${x.name} no participa del torneo.`)} /><span>{x.name} <small className="a-hint">{x.honorario ? 'puede jugar, sin puntos para una casa' : casa(x.house)}</small></span></label>)}
    </div>

    <div className="a-card"><h3>Magos visitantes</h3>
      <p className="a-hint">Un enlace por persona. Juegan igual que todos, sin sumar puntos para ninguna casa.</p>
      <label className="a-hint">Para quién es (opcional)<input value={etq} onChange={e => setEtq(e.target.value)} maxLength={60} /></label>
      <label className="qa-check"><input type="checkbox" checked={deEnsayo} onChange={e => setDeEnsayo(e.target.checked)} /> Solo para ensayos</label>
      <button className="abtn small primary" disabled={busy} onClick={async () => { if (await act({ accion: 'invitado', etiqueta: etq, prueba: deEnsayo }, 'Acceso creado.')) setEtq(''); }}>Crear acceso</button>
      {a.invitados.map((i: any) => <div key={i.id} className={'qa-inv' + (i.revocado ? ' no' : '')}><span><b>{i.nombre || i.etiqueta || 'Sin nombre todavía'}</b><small>{[i.nombre && i.etiqueta, i.prueba && 'solo ensayos', i.revocado && 'revocado'].filter(Boolean).join(' · ')}</small></span>
        <div className="a-btns">{!i.revocado && <button className="abtn small" onClick={() => { const t = `${location.origin}/quidditch?i=${i.token}`; navigator.clipboard?.writeText(t).then(() => setOk('Enlace copiado.'), () => setOk(t)); }}>Copiar enlace</button>}
          <button className={'abtn small' + (i.revocado ? '' : ' danger')} disabled={busy} onClick={() => act({ accion: 'revocar', id: i.id, valor: !i.revocado }, i.revocado ? 'Acceso restituido.' : 'Acceso revocado.')}>{i.revocado ? 'Restituir' : 'Revocar'}</button></div></div>)}
    </div>

    <div className="a-card"><h3>Resultados</h3>
      {!a.partidas.length && <p className="a-hint">Todavía no hubo partidas.</p>}
      {a.partidas.map((x: any) => <div key={x.id} className="qa-par"><p><b>{x.tipo === 'ensayo' ? 'Ensayo' : 'Oficial'}{x.desempate ? ' · desempate' : ''}</b> · {ESTADO[x.estado]} · {fmtCorta(x.created_at)}{x.vale ? ' · es la que cuenta' : ''}</p>
        {x.resultado && <button className="abtn small" onClick={() => setVer(ver === 'l' + x.id ? undefined : 'l' + x.id)}>{ver === 'l' + x.id ? 'Ocultar' : 'Ver ranking'}</button>}
        {ver === 'l' + x.id && <div className="dd-admin-res"><Ranking filas={x.resultado.ranking} ganador={x.resultado.ganador} /></div>}</div>)}
      {a.oficial_jugada && (conf === 'anular' ? <div className="cer-conf"><p>La partida oficial deja de contar y se retiran sus puntos. Después podés jugarla de nuevo. Escribí ANULAR.</p><input aria-label="Escribí ANULAR" value={anular} onChange={e => setAnular(e.target.value)} /><div className="a-btns"><button className="abtn danger" disabled={busy || anular !== 'ANULAR'} onClick={() => { act({ accion: 'anular_oficial', confirmar: anular }, 'Partida oficial anulada.'); setAnular(''); }}>Anular</button><button className="abtn" onClick={() => setConf(undefined)}>Volver</button></div></div>
        : <button className="abtn small danger" onClick={() => setConf('anular')}>Anular la partida oficial…</button>)}
    </div>
  </div>;
}
