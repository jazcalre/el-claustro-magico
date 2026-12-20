// Panel de la directora para El Legado Mágico (pestaña propia dentro del admin del Claustro).
import React, { useEffect, useState } from 'react';
import { shrinkImage } from '../store';
import { AdminAlumno, AdminMision, AdminV, diaLargo, fromLocalInput, hora, toLocalInput } from './api';
import { adminGet, adminPost } from './adminApi';
import { LgDefs, MisionArt } from './art';
import './admin-legado.css';

const fechaCorta = (iso: string | null) => (iso ? `${diaLargo(Date.parse(iso))}, ${hora(Date.parse(iso))} h` : '');

export function AdminLegado() {
  const [d, setD] = useState<AdminV>();
  const [msg, setMsg] = useState<{ ok: boolean; t: string }>();
  const [busy, setBusy] = useState('');
  const [abierta, setAbierta] = useState<number>();
  const cargar = async () => { try { setD(await adminGet()); } catch (e: any) { setMsg({ ok: false, t: e.message }); } };
  useEffect(() => { cargar(); const iv = setInterval(() => document.visibilityState === 'visible' && cargar(), 30000); return () => clearInterval(iv); }, []);
  const run = async (k: string, body: Record<string, unknown>, ok: string) => {
    setBusy(k);
    try { setD(await adminPost(body)); setMsg({ ok: true, t: ok }); return true; }
    catch (e: any) { setMsg({ ok: false, t: e.message }); return false; }
    finally { setBusy(''); }
  };
  if (!d) return <section className="lgA">{msg ? <p className="error left">{msg.t}</p> : <p className="info">Cargando El Legado Mágico…</p>}</section>;
  const now = d.server_now;
  const hecha = (a: AdminAlumno, n: number) => a.progreso.find(p => p.mision === n);

  return (
    <section className="lgA">
      <LgDefs />
      {msg && <p className={msg.ok ? 'ok-msg' : 'error left'} role="status">{msg.t}</p>}

      <div className="lgA-alumnos">
        {d.alumnos.map(a => <TarjetaAlumno key={a.id} a={a} onMsg={setMsg} busy={busy === 'r' + a.id}
          onReset={() => run('r' + a.id, { accion: 'reiniciar', alumno: a.id, confirmar: 'REINICIAR' }, `${a.nombre} volvió al principio (bienvenida, puntos y capa).`)} />)}
      </div>

      <div className="a-card">
        <h2>Misiones</h2>
        <p className="a-hint">Tocá la casilla para aprobar o quitar una misión. Los puntos se recalculan solos. La misión 1 se aprueba sola al terminar la bienvenida.</p>
        <table className="lgA-tabla">
          <thead><tr><th>Misión</th>{d.alumnos.map(a => <th key={a.id}>{a.nombre}</th>)}</tr></thead>
          <tbody>
            {d.misiones.map(m => {
              const rev = now >= Date.parse(m.revela_at);
              return (
                <tr key={m.n}>
                  <td>
                    <button className="lgA-mt" onClick={() => setAbierta(abierta === m.n ? undefined : m.n)}>
                      <b>{m.n}. {m.titulo}</b>
                      <span className={'lgA-pill' + (rev ? ' ok' : '')}>{rev ? 'Revelada' : 'Bloqueada'}</span>
                      <small>{fechaCorta(m.revela_at)} · {m.puntos} pts</small>
                    </button>
                  </td>
                  {d.alumnos.map(a => {
                    const h = hecha(a, m.n);
                    const k = `m${a.id}${m.n}`;
                    return (
                      <td key={a.id} className="lgA-chk">
                        <label title={h ? (h.por === 'auto' ? 'Aprobada automáticamente' : 'Aprobada por la directora') : 'Sin aprobar'}>
                          <input type="checkbox" checked={!!h} disabled={!!busy}
                            onChange={e => run(k, { accion: 'marcar', alumno: a.id, mision: m.n, hecho: e.target.checked }, `${a.nombre}: misión ${m.n} ${e.target.checked ? 'aprobada' : 'quitada'}.`)} />
                          {busy === k ? '…' : h?.por === 'auto' ? <small>auto</small> : null}
                        </label>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            <tr className="lgA-tot"><td>Total</td>{d.alumnos.map(a => <td key={a.id}><b>{a.puntos}</b>/100</td>)}</tr>
          </tbody>
        </table>
      </div>

      {d.misiones.map(m => abierta === m.n && <EditarMision key={m.n} m={m} now={now} busy={busy} onClose={() => setAbierta(undefined)} run={run} />)}
      {abierta === undefined && <p className="a-hint">Tocá el nombre de una misión para editar su título, instrucciones, imagen o fecha.</p>}

      <Ceremonia d={d} busy={busy === 'cfg'} run={run} />
    </section>
  );
}

function TarjetaAlumno({ a, onMsg, onReset, busy }: { a: AdminAlumno; onMsg: (m: { ok: boolean; t: string }) => void; onReset: () => void; busy: boolean }) {
  const [conf, setConf] = useState('');
  const [reset, setReset] = useState(false);
  const link = `${location.origin}/legado/${a.id}?k=${a.clave}`;
  const copiar = async () => { try { await navigator.clipboard.writeText(link); onMsg({ ok: true, t: `Enlace de ${a.nombre} copiado.` }); } catch { onMsg({ ok: false, t: 'El navegador no permitió copiar. Mantené apretado el enlace para copiarlo.' }); } };
  return (
    <div className="a-card lgA-al">
      <div className="lgA-alHead"><h2>{a.nombre}</h2><span>{a.profesor} · {a.materia}</span></div>
      <div className="lgA-bar"><i style={{ width: Math.min(100, a.puntos) + '%' }} /></div>
      <p><b>{a.puntos}</b> / 100 puntos</p>
      <dl className="a-dl">
        <dt>Asistencia a la ceremonia</dt><dd>{a.asistencia_at ? `Confirmada (${fechaCorta(a.asistencia_at)})` : 'Sin confirmar'}</dd>
        <dt>Bienvenida y Sombrero</dt><dd>{a.bienvenida_at ? `Hecho (${fechaCorta(a.bienvenida_at)})` : 'Todavía no entró'}</dd>
        <dt>Capa</dt><dd>{a.capa_reclamada_at ? `Reclamada (${fechaCorta(a.capa_reclamada_at)})` : a.capa ? 'Desbloqueada, falta reclamar' : 'Bloqueada'}</dd>
        <dt>Enlace personal</dt><dd><code>{link}</code></dd>
      </dl>
      <div className="a-btns">
        <button className="abtn small primary" onClick={copiar}>Copiar enlace</button>
        <a className="abtn small" href={link} target="_blank" rel="noreferrer">Abrir</a>
        <button className="abtn small danger" onClick={() => setReset(!reset)}>Reiniciar (pruebas)</button>
      </div>
      {reset && (
        <div className="lgA-reset">
          <p className="a-hint">Borra la bienvenida, el Sombrero, las misiones aprobadas y la capa de {a.nombre}. No toca nada del Claustro. Escribí REINICIAR para confirmar.</p>
          <input value={conf} onChange={e => setConf(e.target.value)} placeholder="REINICIAR" autoCapitalize="characters" />
          <button className="abtn small danger" disabled={conf.trim() !== 'REINICIAR' || busy} onClick={() => { onReset(); setReset(false); setConf(''); }}>{busy ? 'Reiniciando…' : `Reiniciar a ${a.nombre}`}</button>
        </div>
      )}
    </div>
  );
}

function EditarMision({ m, now, busy, run, onClose }: { m: AdminMision; now: number; busy: string; run: (k: string, b: Record<string, unknown>, ok: string) => Promise<boolean>; onClose: () => void }) {
  const [titulo, setTitulo] = useState(m.titulo);
  const [texto, setTexto] = useState(m.texto);
  const [fecha, setFecha] = useState(toLocalInput(m.revela_at));
  const [img, setImg] = useState<string | null>(m.imagen);
  const [err, setErr] = useState('');
  const k = 'e' + m.n;
  const cambio = titulo !== m.titulo || texto !== m.texto || fromLocalInput(fecha) !== fromLocalInput(toLocalInput(m.revela_at)) || img !== m.imagen;
  const rev = now >= Date.parse(m.revela_at);
  const elegir = async (f?: File) => { if (!f) return; setErr(''); try { setImg(await shrinkImage(f, 1000)); } catch (e: any) { setErr(e.message); } };
  const guardar = () => {
    const b: Record<string, unknown> = { accion: 'mision', n: m.n };
    if (titulo !== m.titulo) b.titulo = titulo;
    if (texto !== m.texto) b.texto = texto;
    if (fecha && fromLocalInput(fecha) !== fromLocalInput(toLocalInput(m.revela_at))) b.revela_at = fromLocalInput(fecha);
    if (img !== m.imagen) b.imagen = img;
    run(k, b, `Misión ${m.n} guardada.`);
  };
  return (
    <div className="a-card lgA-ed">
      <div className="lgA-alHead"><h2>Misión {m.n} · {m.puntos} puntos</h2><button className="abtn small" onClick={onClose}>Cerrar</button></div>
      <p className="a-hint">{rev ? 'Ya está revelada para los alumnos.' : `Se revela el ${fechaCorta(m.revela_at)} (hora de Argentina). Hasta entonces los alumnos solo ven «Misión secreta ${m.n}».`}</p>
      <label>Título<input value={titulo} onChange={e => setTitulo(e.target.value)} maxLength={120} /></label>
      <label>Instrucciones<textarea rows={7} value={texto} onChange={e => setTexto(e.target.value)} /></label>
      <p className="a-hint">Cada renglón es un párrafo. Los renglones que empiezan con • se muestran como lista.</p>
      <label>Se revela (hora de Argentina)<input type="datetime-local" value={fecha} onChange={e => setFecha(e.target.value)} /></label>
      <div className="lgA-img">{img ? <img src={img} alt="" /> : <MisionArt n={m.n} />}</div>
      <div className="a-btns">
        <label className="abtn small file">Cambiar imagen<input type="file" accept="image/*" hidden onChange={e => { elegir(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {img && <button className="abtn small" onClick={() => setImg(null)}>Volver a la ilustración original</button>}
      </div>
      {err && <p className="error left">{err}</p>}
      <div className="a-btns">
        <button className="abtn primary" disabled={!cambio || busy === k} onClick={guardar}>{busy === k ? 'Guardando…' : 'Guardar cambios'}</button>
        {!rev && <button className="abtn" disabled={busy === 'u' + m.n} onClick={() => run('u' + m.n, { accion: 'desbloquear', n: m.n }, `Misión ${m.n} desbloqueada ahora para los dos.`)}>Desbloquear ahora</button>}
      </div>
    </div>
  );
}

function Ceremonia({ d, busy, run }: { d: AdminV; busy: boolean; run: (k: string, b: Record<string, unknown>, ok: string) => Promise<boolean> }) {
  const [at, setAt] = useState(toLocalInput(d.config.ceremonia_at));
  const [lugar, setLugar] = useState(d.config.ceremonia_lugar);
  const [info, setInfo] = useState(d.config.ceremonia_info);
  return (
    <div className="a-card">
      <h2>Ceremonia de admisión</h2>
      <p className="a-hint">La cuenta regresiva de los chicos llega hasta esta hora. Después muestra «¡El gran día ha llegado!».</p>
      <label>Fecha y hora (Argentina)<input type="datetime-local" value={at} onChange={e => setAt(e.target.value)} /></label>
      <label>Lugar (opcional)<input value={lugar} onChange={e => setLugar(e.target.value)} maxLength={300} /></label>
      <label>Información para los alumnos<textarea rows={3} value={info} onChange={e => setInfo(e.target.value)} maxLength={1000} /></label>
      <div className="a-btns"><button className="abtn primary" disabled={busy || !at} onClick={() => run('cfg', { accion: 'config', ceremonia_at: fromLocalInput(at), ceremonia_lugar: lugar, ceremonia_info: info }, 'Ceremonia guardada.')}>{busy ? 'Guardando…' : 'Guardar ceremonia'}</button></div>
    </div>
  );
}
