// Panel de la Dirección: «Llegada del Búho Ministerial» (control real + modo prueba simulado).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HOUSE, Prof } from '../data';
import { Avatar } from '../ui/avatar';
import { fmtCorta, fromLocalInput, toLocalInput } from '../copa/api';
import { AdminV, buhoAdmin, buhoAdminPost, Fase, Ganador } from './api';
import { BuhoOverlay, BuhoPill, Etapa } from './Buho';

const FASE_T: Record<Fase, string> = { programada: 'Programada', activa: 'Activa', completada: 'Completada', cerrada: 'Cerrada' };
const EST_T = { pendiente: 'Pendiente', reclamado: 'Reclamó', excluido: 'Excluido' } as const;

export function AdminBuho({ profs }: { profs: Prof[] }) {
  const [a, setA] = useState<AdminV>();
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [conf, setConf] = useState<string>();
  const [prueba, setPrueba] = useState(false);
  const load = async () => {
    try { setA(await buhoAdmin()); setErr(''); }
    catch (e: any) { setErr(e.message); }
  };
  useEffect(() => { load(); const i = setInterval(() => document.visibilityState === 'visible' && load(), 4000); return () => clearInterval(i); }, []);
  useEffect(() => { if (ok) { const t = setTimeout(() => setOk(''), 4000); return () => clearTimeout(t); } }, [ok]);
  const act = async (body: any, msg: string) => {
    setBusy(true); setConf(undefined);
    try { setA(await buhoAdminPost(body)); setOk(msg); setErr(''); return true; }
    catch (e: any) { setErr(e.message); return false; }
    finally { setBusy(false); }
  };

  // En un portal: así el overlay ocupa toda la ventana aunque el panel esté dentro de un contenedor animado.
  if (prueba) return createPortal(<BuhoPrueba profs={profs} a={a} onExit={() => setPrueba(false)} />, document.body);
  if (!a) return <div className="a-form"><div className="a-card"><h2>Llegada del Búho Ministerial</h2><p className="info">{err || 'Llamando a la lechucería…'}</p>
    <button className="abtn" onClick={() => setPrueba(true)}>Abrir el modo prueba</button></div></div>;
  const c = a.config;
  const faltan = a.profesores.filter(p => p.estado === 'pendiente');

  return (
    <div className="a-form bh-admin">
      <div className="a-card">
        <h2>Llegada del Búho Ministerial</h2>
        <p>Estado: <b className={'bh-a-fase ' + a.fase}>{FASE_T[a.fase]}</b>{c.ronda > 1 ? ` · ronda ${c.ronda}` : ''}</p>
        <p className="bh-a-big"><b>{a.reclamados}/{a.total}</b> profesores reclamaron su correspondencia</p>
        <p className="a-hint">Se activa: {fmtCorta(c.activa_at)} (hora de Argentina, según el reloj del servidor).</p>
        {faltan.length > 0 && a.fase !== 'programada' && <p className="a-hint">Faltan: {faltan.map(p => p.name).join(', ')}.</p>}
        <div className="bh-a-secret">
          <b>Solo para la Dirección</b>
          <p>{a.primero ? <>Primero en reclamar: <b>{a.primero.name}</b>{a.primero.house ? ` (${HOUSE[a.primero.house].name})` : ''} · {fmtCorta(a.primero.at)}</> : 'Todavía nadie que compita en la Copa reclamó.'}</p>
          <p>Bonificación secreta: <b>{c.bono} puntos</b> · {a.acreditado ? 'ya acreditada en la Copa' : c.completada_at ? 'sin acreditar' : 'se acredita cuando reclamen todos'}</p>
        </div>
        <div className="a-btns">
          {a.fase === 'programada' && (conf === 'activar'
            ? <div className="cer-conf"><p>La lechuza aparece YA en los celulares de los profesores incluidos y los reclamos cuentan de verdad. ¿Activar?</p><button className="abtn primary" disabled={busy} onClick={() => act({ accion: 'activar' }, 'Experiencia activada.')}>Activar ahora</button><button className="abtn" onClick={() => setConf(undefined)}>Cancelar</button></div>
            : <button className="abtn" disabled={busy} onClick={() => setConf('activar')}>Activar ahora (prueba real)</button>)}
          {c.cerrada
            ? <button className="abtn primary" disabled={busy} onClick={() => act({ accion: 'cerrar', valor: false }, 'Overlay reabierto.')}>Reabrir el overlay</button>
            : conf === 'cerrar'
              ? <div className="cer-conf"><p>El overlay desaparece para todos (los reclamos quedan guardados). ¿Cerrar?</p><button className="abtn danger" disabled={busy} onClick={() => act({ accion: 'cerrar', valor: true }, 'Overlay cerrado para todos.')}>Cerrar</button><button className="abtn" onClick={() => setConf(undefined)}>Cancelar</button></div>
              : <button className="abtn" disabled={busy} onClick={() => setConf('cerrar')}>Cerrar el overlay para todos</button>}
          <button className="abtn primary" onClick={() => setPrueba(true)}>Modo prueba</button>
        </div>
        {ok && <p className="ok-msg">{ok}</p>}
        {err && <p className="error left">{err}</p>}
      </div>

      <div className="a-card">
        <h3>Participantes</h3>
        <p className="a-hint">El total esperado se calcula solo: son los profesores incluidos. Excluir a alguien no borra su reclamo; si lo volvés a incluir, conserva lo que ya hizo.</p>
        <ul className="bh-a-list">
          {a.profesores.map(p => {
            const pf = profs.find(x => x.id === p.id);
            const k = 'ex:' + p.id;
            return (
              <li key={p.id} className={p.estado}>
                <Avatar p={pf} size={42} />
                <div className="bh-a-who">
                  <b>{p.name}</b>
                  <span>{p.house ? HOUSE[p.house].name : 'Sin casa'}{p.honorario ? ' · anfitriona (no compite por el bono)' : ''}{p.invitacion === 'rechazado' ? ' · rechazó la invitación' : ''}</span>
                  <span className={'bh-a-st ' + p.estado}>{EST_T[p.estado]}{p.reclamo_at ? ` · ${fmtCorta(p.reclamo_at)}` : ''}{p.excluido && p.reclamo_at ? ' (reclamo guardado)' : ''}</span>
                </div>
                {conf === k
                  ? <div className="cer-conf"><p>{p.name} ya reclamó. Si lo excluís deja de contar en el progreso (su registro se conserva). ¿Excluir?</p>
                    <button className="abtn danger small" disabled={busy} onClick={() => act({ accion: 'excluir', prof: p.id, excluido: true, confirmar: true }, `${p.name} quedó fuera de la dinámica.`)}>Excluir</button>
                    <button className="abtn small" onClick={() => setConf(undefined)}>Cancelar</button></div>
                  : <button className={'abtn small' + (p.excluido ? ' primary' : '')} disabled={busy}
                    onClick={() => p.excluido ? act({ accion: 'excluir', prof: p.id, excluido: false }, `${p.name} vuelve a participar.`)
                      : p.reclamo_at ? setConf(k) : act({ accion: 'excluir', prof: p.id, excluido: true }, `${p.name} quedó fuera de la dinámica.`)}>
                    {p.excluido ? 'Incluir' : 'Excluir'}</button>}
              </li>
            );
          })}
        </ul>
        {a.fase === 'activa' && a.total > 0 && <p className="a-hint">Si los incluidos llegan a ser todos los que ya reclamaron, la experiencia se completa sola y aparece la revelación final.</p>}
      </div>

      <Config a={a} act={act} busy={busy} />
      <Reinicio acreditado={a.acreditado} bono={c.bono} act={act} busy={busy} />
    </div>
  );
}

function Config({ a, act, busy }: { a: AdminV; act: (b: any, m: string) => Promise<boolean>; busy: boolean }) {
  const c = a.config;
  const [f, setF] = useState({ bono: c.bono, activa_at: toLocalInput(c.activa_at) });
  useEffect(() => { setF({ bono: c.bono, activa_at: toLocalInput(c.activa_at) }); }, [c.bono, c.activa_at]);
  const cambiado = f.bono !== c.bono || f.activa_at !== toLocalInput(c.activa_at);
  return (
    <div className="a-card">
      <h3>Configuración</h3>
      <label>Fecha y hora de activación (hora de Argentina)<input type="datetime-local" value={f.activa_at} onChange={e => setF({ ...f, activa_at: e.target.value })} /></label>
      <label>Bonificación secreta para el primero (puntos)<input type="number" min={0} max={1000} value={f.bono} disabled={!!c.completada_at} onChange={e => setF({ ...f, bono: Number(e.target.value) })} /></label>
      {c.completada_at && <p className="a-hint">La bonificación ya se acreditó y no se puede cambiar.</p>}
      <p className="a-hint">Participantes esperados: <b>{a.total}</b> (se ajusta desde la lista de arriba).</p>
      <button className="abtn primary" disabled={!cambiado || busy} onClick={() => act({ accion: 'config', activa_at: fromLocalInput(f.activa_at), ...(c.completada_at ? {} : { bono: f.bono }) }, 'Configuración guardada.')}>Guardar</button>
    </div>
  );
}

function Reinicio({ acreditado, bono, act, busy }: { acreditado: boolean; bono: number; act: (b: any, m: string) => Promise<boolean>; busy: boolean }) {
  const [paso, setPaso] = useState(0);
  const [puntos, setPuntos] = useState<'conservar' | 'quitar'>('quitar');
  const [txt, setTxt] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (paso === 1) ref.current?.focus(); }, [paso]);
  return (
    <div className="a-card">
      <h3>Restablecer la dinámica</h3>
      <p className="a-hint">Empieza una ronda nueva: todos vuelven a «Pendiente», se olvida quién fue el primero y la lechuza vuelve a aparecer (las exclusiones se mantienen). Los reclamos anteriores quedan guardados en el historial. Úsalo después de una prueba real.</p>
      {paso === 0 ? <button className="abtn danger" onClick={() => setPaso(1)}>Restablecer…</button> : <>
        {acreditado && <>
          <p><b>La bonificación de {bono} puntos ya está en la Copa.</b> ¿Qué hacemos con ella?</p>
          <label className="chk"><input type="radio" checked={puntos === 'quitar'} onChange={() => setPuntos('quitar')} /> Quitarla (fue una prueba: la Copa queda como antes)</label>
          <label className="chk"><input type="radio" checked={puntos === 'conservar'} onChange={() => setPuntos('conservar')} /> Conservarla (queda como ajuste en la Copa)</label>
        </>}
        <label>Escribí REINICIAR para confirmar<input ref={ref} value={txt} onChange={e => setTxt(e.target.value.toUpperCase())} /></label>
        <div className="a-btns">
          <button className="abtn danger" disabled={txt !== 'REINICIAR' || busy} onClick={async () => { if (await act({ accion: 'reiniciar', confirmar: 'REINICIAR', puntos: acreditado ? puntos : undefined }, 'Dinámica restablecida.')) { setPaso(0); setTxt(''); } }}>Restablecer ahora</button>
          <button className="abtn" onClick={() => { setPaso(0); setTxt(''); }}>Cancelar</button>
        </div>
      </>}
    </div>
  );
}

/* ───────────── Modo prueba: todo ocurre en este navegador, nunca toca la base ───────────── */

interface Sim { reclamos: string[]; excluidos: string[]; yo: string; completa: boolean; min: boolean; cerrados: string[] }

function BuhoPrueba({ profs, a, onExit }: { profs: Prof[]; a?: AdminV; onExit: () => void }) {
  const bono = a?.config.bono ?? 10;
  const honor = (id: string) => !!a?.profesores.find(p => p.id === id)?.honorario;
  const inicial = (): Sim => ({ reclamos: [], excluidos: [], yo: profs[0]?.id || '', completa: false, min: false, cerrados: [] });
  const [s, setS] = useState<Sim>(inicial);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState(false);
  const [etapaKey, setEtapaKey] = useState(0);

  const incluidos = profs.filter(p => !s.excluidos.includes(p.id));
  const reclamaron = incluidos.filter(p => s.reclamos.includes(p.id)).map(p => p.id);
  const total = incluidos.length;
  const primero = s.reclamos.map(id => profs.find(p => p.id === id)).find(p => p && !honor(p.id) && p.house);
  const ganador: Ganador | null = primero && bono > 0 ? { id: primero.id, name: primero.name, label: primero.label, house: primero.house, puntos: bono } : null;

  // Igual que en el servidor: se completa cuando reclamaron todos los incluidos (al menos uno).
  useEffect(() => { if (!s.completa && total > 0 && reclamaron.length >= total) setS(x => ({ ...x, completa: true })); }, [total, reclamaron.length, s.completa]);

  const yoP = profs.find(p => p.id === s.yo);
  const yoIncluido = !s.excluidos.includes(s.yo);
  const etapa: Etapa = s.completa ? 'final' : s.reclamos.includes(s.yo) ? 'espera' : 'llegada';
  const reclamar = (id: string) => setS(x => x.reclamos.includes(id) || x.excluidos.includes(id) || x.completa ? x : { ...x, reclamos: [...x.reclamos, id] });
  const tap = () => { setBusy(true); setTimeout(() => { reclamar(s.yo); setBusy(false); }, 700); };
  const estado = (id: string) => s.excluidos.includes(id) ? 'excluido' : s.reclamos.includes(id) ? 'reclamado' : 'pendiente';

  const vista = useMemo(() => {
    if (s.cerrados.includes(s.yo)) {
      const sig = profs.find(p => !s.cerrados.includes(p.id) && !s.excluidos.includes(p.id));
      return <div className="bh-sim-msg"><div><p>{yoP?.name} tocó «Reclamar al Ministerio»: el overlay se le cierra y no vuelve a aparecer en sus visitas. Cada profesor lo cierra desde su celular con el mismo botón.</p>
        <div className="a-btns" style={{ justifyContent: 'center' }}>
          {sig && <button className="abtn primary" onClick={() => { setS(x => ({ ...x, yo: sig.id, min: false })); setEtapaKey(k => k + 1); }}>Ver como {sig.name}</button>}
          <button className="abtn" onClick={() => { setS(x => ({ ...x, cerrados: x.cerrados.filter(i => i !== x.yo) })); setEtapaKey(k => k + 1); }}>Volver a verlo</button>
        </div></div></div>;
    }
    if (!yoIncluido) return <div className="bh-sim-msg"><p>{yoP?.name} está excluido: no ve la lechuza.</p></div>;
    if (etapa === 'espera' && s.min) return <><div className="bh-sim-msg"><p>{yoP?.name} minimizó la espera y sigue navegando. El indicador queda abajo a la derecha.</p></div><BuhoPill n={reclamaron.length} total={total} onOpen={() => setS(x => ({ ...x, min: false }))} /></>;
    return <BuhoOverlay key={etapaKey + ':' + s.yo} etapa={etapa} total={total} reclamaron={reclamaron} participantes={incluidos.map(p => p.id)} profs={profs}
      ganador={etapa === 'final' ? ganador : undefined} busy={busy} prueba yoId={s.yo}
      onTap={tap} onMinimize={() => setS(x => ({ ...x, min: true }))} onClose={() => setS(x => ({ ...x, cerrados: [...x.cerrados, x.yo] }))} />;
  }, [s, etapa, busy, total, reclamaron.join(), etapaKey, ganador?.id]);

  return (
    <div className="bh-sim">
      {vista}
      <div className={'bh-sim-panel' + (panel ? ' open' : '')} role="region" aria-label="Panel del modo prueba">
        <button type="button" className="bh-sim-bar" onClick={() => setPanel(x => !x)} aria-expanded={panel}>
          <b>Panel de prueba</b><span>{reclamaron.length}/{total} · viendo como {yoP?.name || '—'}</span><i aria-hidden="true">{panel ? '▾' : '▴'}</i>
        </button>
        {panel && <div className="bh-sim-body">
          <p className="a-hint">Simulación local: no guarda nada en la base ni suma puntos reales.</p>
          <label>Ver como<select value={s.yo} onChange={e => { setS(x => ({ ...x, yo: e.target.value, min: false })); setEtapaKey(k => k + 1); }}>{profs.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <ul className="bh-sim-list">
            {profs.map(p => {
              const e = estado(p.id);
              return (
                <li key={p.id}>
                  <Avatar p={p} size={28} /><span><b>{p.name}</b><small className={'bh-a-st ' + e}>{EST_T[e]}{ganador?.id === p.id ? ' · primero' : ''}{honor(p.id) ? ' · anfitriona' : ''}{s.cerrados.includes(p.id) ? ' · cerró' : ''}</small></span>
                  <button className="abtn small" disabled={e !== 'pendiente' || s.completa} onClick={() => reclamar(p.id)}>Reclamar</button>
                  <button className="abtn small" onClick={() => setS(x => ({ ...x, excluidos: x.excluidos.includes(p.id) ? x.excluidos.filter(i => i !== p.id) : [...x.excluidos, p.id] }))}>{e === 'excluido' ? 'Incluir' : 'Excluir'}</button>
                </li>
              );
            })}
          </ul>
          <p className="a-hint">Ganador simulado: {ganador ? `${ganador.name} (+${bono} para ${HOUSE[ganador.house].name})` : 'todavía nadie que compita'}{s.completa ? ' · revelado' : ' · secreto hasta el final'}</p>
          <div className="a-btns">
            <button className="abtn small" disabled={s.completa} onClick={() => setS(x => ({ ...x, reclamos: [...x.reclamos, ...profs.filter(p => p.id !== x.yo && !x.reclamos.includes(p.id) && !x.excluidos.includes(p.id)).map(p => p.id)] }))}>Reclamar todos menos yo</button>
            <button className="abtn small danger" onClick={() => { setS({ ...inicial(), yo: s.yo }); setEtapaKey(k => k + 1); }}>Reiniciar simulación</button>
            <button className="abtn small primary" onClick={onExit}>Salir del modo prueba</button>
          </div>
        </div>}
      </div>
    </div>
  );
}
