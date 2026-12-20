// Panel de la Dirección: «Defensa contra las Artes Oscuras».
import React, { useEffect, useState } from 'react';
import { HOUSE, HouseId } from '../data';
import { fmtCorta, fromLocalInput, toLocalInput } from '../copa/api';
import { adminGet, adminPost, Resultado } from './api';
import { Ranking } from './Resultados';
import './defensa.css';

const ESTADO: Record<string, string> = { espera: 'Sala de espera', en_curso: 'En combate', cancelada: 'Cancelada', finalizada: 'Finalizada', anulada: 'Anulada' };
const TIPO: Record<string, string> = { oficial: 'Oficial', prueba: 'Prueba (sin puntos)', desempate: 'Desempate' };
const casa = (h: string | null) => (h && (HOUSE as any)[h] ? HOUSE[h as HouseId].name : '—');

export function AdminDefensa() {
  const [a, setA] = useState<any>();
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [conf, setConf] = useState<string>();
  const [anular, setAnular] = useState('');
  const [etq, setEtq] = useState(''); const [pruebaInv, setPruebaInv] = useState(false);
  const [ver, setVer] = useState<string>();
  const [fecha, setFecha] = useState(''); const [dur, setDur] = useState('');
  const load = async () => { try { const r = await adminGet(); setA(r); setErr(''); } catch (e: any) { setErr(e.message); } };
  useEffect(() => { load(); const i = setInterval(() => document.visibilityState === 'visible' && load(), 2500); return () => clearInterval(i); }, []);
  useEffect(() => { if (a && !fecha) { setFecha(toLocalInput(a.config.disponible_at)); setDur(String(a.config.duracion_seg)); } }, [a]);
  useEffect(() => { if (ok) { const t = setTimeout(() => setOk(''), 4000); return () => clearTimeout(t); } }, [ok]);
  const act = async (body: any, msg: string) => {
    setBusy(true); setConf(undefined);
    try { setA(await adminPost(body)); setOk(msg); setErr(''); return true; } catch (e: any) { setErr(e.message); return false; } finally { setBusy(false); }
  };
  const copiar = (t: string) => { navigator.clipboard?.writeText(t).then(() => setOk('Enlace copiado.'), () => setOk(t)); };
  if (!a) return <div className="a-form"><div className="a-card"><h2>Defensa contra las Artes Oscuras</h2><p className="info">{err || 'Consultando al Ministerio…'}</p></div></div>;
  const c = a.config, act0 = a.actual;
  const abierta = act0 && (act0.estado === 'espera' || act0.estado === 'en_curso');
  const origin = location.origin;
  const tvLink = (p?: string) => a.proyector_clave ? `${origin}/defensa/tv?k=${a.proyector_clave}${p ? '&p=' + p : ''}` : '';
  const empate = a.oficial?.resultado?.empate && !a.ganador;

  return (
    <div className="a-form">
      {err && <p className="a-hint warn">{err}</p>}{ok && <p className="a-hint">{ok}</p>}
      <div className="a-card">
        <h2>Defensa contra las Artes Oscuras</h2>
        <p>Misión: <b>{c.habilitada ? (a.visible ? 'Visible para los participantes' : 'Habilitada, se muestra desde la fecha') : 'Oculta'}</b></p>
        <p className="a-hint">Disponible desde {fmtCorta(c.disponible_at)} (hora de Argentina). La fecha no inicia el juego: abrís la sala y lo iniciás vos.</p>
        <div className="a-btns">
          {c.habilitada ? <button className="abtn" disabled={busy} onClick={() => act({ accion: 'config', habilitada: false }, 'Misión oculta.')}>Ocultar la misión</button>
            : <button className="abtn primary" disabled={busy} onClick={() => act({ accion: 'config', habilitada: true }, 'Misión habilitada.')}>Habilitar la misión</button>}
        </div>
        <label className="a-hint">Fecha y hora de disponibilidad<input type="datetime-local" value={fecha} onChange={e => setFecha(e.target.value)} /></label>
        <label className="a-hint">Duración de la partida (segundos; 180 = 3 minutos)<input type="number" min={30} max={900} step={10} value={dur} onChange={e => setDur(e.target.value)} /></label>
        <div className="a-btns"><button className="abtn small" disabled={busy} onClick={() => act({ accion: 'config', disponible_at: fromLocalInput(fecha), duracion_seg: Number(dur) }, 'Configuración guardada.')}>Guardar fecha y duración</button></div>
      </div>

      <div className="a-card">
        <h3>Sala y partida</h3>
        {act0 ? <>
          <p><b>{TIPO[act0.tipo]}</b> · {ESTADO[act0.estado]}{act0.reemplaza ? ' · reinicio' : ''}</p>
          {act0.estado === 'espera' && <p className="a-hint"><b>{a.listos}</b> listos · {a.conectados} conectados · {a.sala.length} habilitados</p>}
          {act0.estado === 'en_curso' && a.vivo && <p className="a-hint">{a.vivo.ms < 0 ? `Cuenta regresiva: ${Math.ceil(-a.vivo.ms / 1000)} s` : `Tiempo: ${Math.floor(a.vivo.ms / 1000)} s de ${act0.duracion_seg} s · etapa ${['Duendecillos', 'Acromántulas', 'Dementores'][a.vivo.etapa] || ''}`}</p>}
        </> : <p className="a-hint">No hay ninguna sala abierta.</p>}
        <div className="a-btns">
          {!abierta && <>
            {!c.oficial_id && <button className="abtn primary" disabled={busy} onClick={() => act({ accion: 'crear', tipo: 'oficial' }, 'Sala oficial abierta.')}>Abrir sala oficial</button>}
            <button className="abtn" disabled={busy} onClick={() => act({ accion: 'crear', tipo: 'prueba' }, 'Sala de prueba abierta.')}>Abrir partida de prueba</button>
            {empate && <button className="abtn primary" disabled={busy} onClick={() => act({ accion: 'crear', tipo: 'desempate' }, 'Ronda de desempate abierta.')}>Abrir ronda de desempate</button>}
          </>}
          {act0?.estado === 'espera' && (conf === 'iniciar'
            ? <div className="cer-conf"><p>{a.listos} jugadores listos verán la cuenta regresiva de 5 segundos ahora. Los que no estén listos quedan afuera. ¿Iniciar?</p><button className="abtn primary" disabled={busy} onClick={() => act({ accion: 'iniciar' }, 'Combate iniciado.')}>Iniciar ahora</button><button className="abtn" onClick={() => setConf(undefined)}>Volver</button></div>
            : <button className="abtn primary" disabled={busy || !a.listos} onClick={() => setConf('iniciar')}>Iniciar la partida ({a.listos} listos)</button>)}
          {abierta && (conf === 'cancelar'
            ? <div className="cer-conf"><p>Se detiene el combate para todos y no se acreditan puntos. Después podés reiniciarlo. ¿Cancelar?</p><button className="abtn danger" disabled={busy} onClick={() => act({ accion: 'cancelar' }, 'Partida cancelada.')}>Cancelar partida</button><button className="abtn" onClick={() => setConf(undefined)}>Volver</button></div>
            : <button className="abtn danger" disabled={busy} onClick={() => setConf('cancelar')}>Cancelar por problemas técnicos</button>)}
          {act0?.estado === 'cancelada' && <button className="abtn primary" disabled={busy} onClick={() => act({ accion: 'reiniciar' }, 'Partida reiniciada: sala nueva.')}>Reiniciar la partida cancelada</button>}
          {act0 && act0.estado !== 'en_curso' && <button className="abtn small" disabled={busy} onClick={() => act({ accion: 'cerrar_sala' }, 'Sala cerrada.')}>Cerrar sala</button>}
          {act0?.tipo === 'prueba' && abierta && <a className="abtn small" href="/defensa?como=admin" target="_blank" rel="noopener">Jugar la prueba en este dispositivo</a>}
          {tvLink() && <a className="abtn small" href={tvLink(act0?.estado === 'finalizada' ? act0.id : undefined)} target="_blank" rel="noopener">Abrir pantalla de TV</a>}
        </div>
        {a.sala.length > 0 && act0?.estado !== 'finalizada' && <table className="a-table"><thead><tr><th>Jugador</th><th>Conexión</th><th>Permisos</th><th>Estado</th></tr></thead><tbody>
          {a.sala.map((j: any) => <tr key={j.id}><td>{j.nombre}<br /><small>{j.tipo === 'prof' ? casa(j.casa) : j.tipo === 'admin' ? 'Dirección' : 'Visitante'}</small></td><td>{j.conectado ? '🟢 conectado' : '⚪ sin conexión'}</td><td>{j.permisos ? `${j.permisos.camara ? 'cámara' : 'sin cámara'} · ${j.permisos.orientacion ? 'giroscopio' : 'táctil'}` : '—'}</td><td>{j.listo ? '✓ listo' : '…'}</td></tr>)}
        </tbody></table>}
        {a.vivo && <table className="a-table"><thead><tr><th>En combate</th><th>Vit.</th><th>PM</th><th>Criat.</th><th>Resc.</th></tr></thead><tbody>
          {a.vivo.jugadores.map((j: any) => <tr key={j.id}><td>{j.nombre}{j.caido != null ? ' · incapacitado' : ''}</td><td>{j.vit}</td><td>{j.pm}</td><td>{j.kills}</td><td>{j.rescates}</td></tr>)}
        </tbody></table>}
      </div>

      <div className="a-card">
        <h3>Profesores participantes</h3>
        <p className="a-hint">Excluir a un profesor solo lo saca de esta misión: no toca su perfil, sus puntos ni otras actividades.</p>
        {a.profesores.map((p: any) => <label key={p.id} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 36 }}>
          <input type="checkbox" checked={!p.excluido} disabled={busy || act0?.estado === 'en_curso'} onChange={e => act({ accion: 'excluir', prof: p.id, excluido: !e.target.checked }, e.target.checked ? `${p.name} vuelve a participar.` : `${p.name} excluido de la misión.`)} />
          <span>{p.name} <small className="a-hint">· {p.label} · {p.honorario ? 'honoraria' : casa(p.house)}</small></span></label>)}
      </div>

      <div className="a-card">
        <h3>Magos visitantes</h3>
        <p className="a-hint">Cada invitado recibe su propio enlace y escribe su nombre al entrar. No tiene casa ni acceso al resto del Claustro. Los de prueba solo entran a partidas de práctica.</p>
        <div className="a-btns"><input placeholder="Para quién es (opcional)" value={etq} onChange={e => setEtq(e.target.value)} maxLength={60} />
          <label className="a-hint"><input type="checkbox" checked={pruebaInv} onChange={e => setPruebaInv(e.target.checked)} /> de prueba</label>
          <button className="abtn small primary" disabled={busy} onClick={async () => { if (await act({ accion: 'invitado', etiqueta: etq, prueba: pruebaInv }, 'Acceso creado.')) setEtq(''); }}>Crear acceso</button></div>
        {a.invitados.length > 0 && <table className="a-table"><tbody>
          {a.invitados.map((i: any) => <tr key={i.id} style={{ opacity: i.revocado ? 0.5 : 1 }}><td><b>{i.nombre || 'Sin nombre todavía'}</b><br /><small>{i.etiqueta}{i.prueba ? ' · prueba' : ''}{i.revocado ? ' · revocado' : ''}</small></td>
            <td><button className="abtn small" onClick={() => copiar(`${origin}/defensa?i=${i.token}`)}>Copiar enlace</button> {i.revocado
              ? <button className="abtn small" disabled={busy} onClick={() => act({ accion: 'revocar', id: i.id, revocado: false }, 'Acceso restituido.')}>Restituir</button>
              : <button className="abtn small danger" disabled={busy} onClick={() => act({ accion: 'revocar', id: i.id }, 'Acceso revocado.')}>Revocar</button>}</td></tr>)}
        </tbody></table>}
      </div>

      <div className="a-card">
        <h3>Resultado oficial y acreditación</h3>
        {!a.oficial && <p className="a-hint">La partida oficial todavía no se jugó.</p>}
        {a.oficial && !a.ganador && empate && <p className="a-hint warn">La partida oficial terminó empatada entre {a.oficial.resultado.ranking.filter((f: any) => a.oficial.resultado.empate.includes(f.id)).map((f: any) => f.nombre).join(' y ')}. Abrí una ronda de desempate.</p>}
        {a.ganador && <>
          <p>Maestro de Defensa contra las Artes Oscuras: <b>{a.ganador.nombre}</b> ({a.ganador.pm} PM) · {fmtCorta(a.ganador.at)}</p>
          {a.credito?.casa ? <p>✓ <b>+{a.credito.puntos} puntos para {casa(a.credito.casa)}</b>, acreditados una sola vez en la Copa de las Casas (se calculan desde el resultado: no se duplican al recargar).</p>
            : <p className="a-hint">{a.credito?.motivo === 'visitante' ? 'Ganó un mago visitante: no se acreditan puntos a ninguna casa (tampoco al segundo).' : 'El ganador no compite por ninguna casa: no se acreditan puntos.'}</p>}
        </>}
        {a.oficial && (conf === 'anular'
          ? <div className="cer-conf"><p>Solo si la partida oficial se arruinó: deja de contar (y con ella los puntos). Escribí ANULAR.</p><input value={anular} onChange={e => setAnular(e.target.value)} /><button className="abtn danger" disabled={busy || anular !== 'ANULAR'} onClick={() => act({ accion: 'anular_oficial', confirmar: anular }, 'Partida oficial anulada.')}>Anular</button><button className="abtn" onClick={() => setConf(undefined)}>Volver</button></div>
          : <button className="abtn small danger" onClick={() => setConf('anular')}>Anular la partida oficial…</button>)}
      </div>

      <div className="a-card">
        <h3>Partidas y estadísticas</h3>
        {a.partidas.length === 0 && <p className="a-hint">Todavía no hubo partidas.</p>}
        {a.partidas.map((p: any) => <div key={p.id} style={{ borderTop: '1px solid #eee2cc', padding: '6px 0' }}>
          <p><b>{TIPO[p.tipo]}</b> · {ESTADO[p.estado]} · {fmtCorta(p.created_at)} · {p.n} jugadores{p.id === c.oficial_id ? ' · cuenta para la Copa' : ''}</p>
          {p.resultado && <div className="a-btns"><button className="abtn small" onClick={() => setVer(ver === p.id ? undefined : p.id)}>{ver === p.id ? 'Ocultar resultados' : 'Ver resultados'}</button>{tvLink() && <a className="abtn small" href={tvLink(p.id)} target="_blank" rel="noopener">TV</a>}</div>}
          {ver === p.id && p.resultado && <div className="dd-admin-res"><Ranking r={p.resultado as Resultado} credito={p.id === a.ganador?.partida ? a.credito : null} compacto /></div>}
        </div>)}
      </div>
    </div>
  );
}
