// Administración de la Copa de las Casas (pensada para usar desde el celular).
import React, { useEffect, useMemo, useState } from 'react';
import { HOUSE, HouseId, Prof } from '../data';
import { Campo, Datos, TipoCampo, call, copaPost, fmtCorta, fromLocalInput, subirArchivo, toLocalInput } from './api';
import { CopaDefs, Gem, ORDEN } from './art';
import { Copa, Ficha, FormularioMision } from './Copa';
import { CeremoniaControl } from './ControlCeremonia';
import { UmbralControl } from '../umbral/AdminUmbral';

type Sub = 'resumen' | 'misiones' | 'secretas' | 'presenciales' | 'puntos' | 'umbral' | 'ceremonia' | 'vista';
const SUBS: [Sub, string][] = [['resumen', 'Resumen'], ['misiones', 'Misiones'], ['secretas', 'Secretas'], ['presenciales', 'Presenciales'], ['puntos', 'Puntos'], ['umbral', 'Umbral'], ['ceremonia', 'Ceremonia'], ['vista', 'Vista previa']];
const ESTADOS: Record<string, string> = { bloqueada: 'Bloqueada', abierta: 'Participación abierta', cerrada: 'Entregas cerradas', votacion: 'Votación abierta', finalizada: 'Finalizada' };
const TIPOS: [TipoCampo, string][] = [['texto', 'Texto corto'], ['largo', 'Texto largo'], ['numero', 'Número'], ['imagen', 'Imagen'], ['video', 'Video (hasta 15 s)'], ['opciones', 'Selector de opciones'], ['profesor', 'Selector de profesores']];
const SEC_EST: Record<string, string> = { pendiente: 'Sin entregar', enviada: 'Enviada · por revisar', aprobada: 'Aprobada (+20)', rechazada: 'Rechazada' };

export function AdminCopa({ profs, initial = 'resumen' }: { profs: Prof[]; initial?: Sub }) {
  const [sub, setSub] = useState<Sub>(initial);
  const [a, setA] = useState<any>();
  const [msg, setMsg] = useState<{ ok: boolean; t: string }>();
  const load = async () => { try { setA(await call('/api/copa', 'GET', undefined, undefined, '?admin=1')); } catch (e: any) { setMsg({ ok: false, t: e.message }); } };
  useEffect(() => { load(); const i = setInterval(load, 30000); return () => clearInterval(i); }, []);
  useEffect(() => { if (msg?.ok) { const t = setTimeout(() => setMsg(undefined), 4000); return () => clearTimeout(t); } }, [msg]);
  const act = async (body: any, ok: string) => {
    try { await copaPost(undefined, body); setMsg({ ok: true, t: ok }); await load(); return true; }
    catch (e: any) { setMsg({ ok: false, t: e.message }); return false; }
  };
  const name = (id?: string | null) => profs.find(p => p.id === id)?.name || a?.profs?.find((p: any) => p.id === id)?.name || id || '';
  return (
    <section className="a-list copa-admin">
      <CopaDefs />
      <nav className="a-tabs sub">{SUBS.map(([k, l]) => <button key={k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{l}</button>)}</nav>
      {msg && <p className={msg.ok ? 'ok-msg' : 'error left'} role="status">{msg.t}</p>}
      {!a ? <p className="info">Cargando la Copa…</p> : <>
        {sub === 'resumen' && <Resumen a={a} />}
        {sub === 'misiones' && <Misiones a={a} profs={profs} act={act} name={name} reload={load} setMsg={setMsg} />}
        {sub === 'secretas' && <Secretas a={a} profs={profs} act={act} name={name} />}
        {sub === 'presenciales' && <Presenciales a={a} act={act} />}
        {sub === 'puntos' && <Puntos a={a} act={act} name={name} />}
        {sub === 'umbral' && <UmbralControl profs={profs} />}
        {sub === 'ceremonia' && <CeremoniaControl />}
        {sub === 'vista' && <Vista a={a} profs={profs} />}
      </>}
    </section>
  );
}

function Resumen({ a }: { a: any }) {
  const t = a.totales;
  const listas = a.presenciales.filter((p: any) => p.finalizada).length;
  return (
    <>
      <div className="a-card">
        <h2>Puntos por casa (privado)</h2>
        <table className="a-table"><thead><tr><th>Casa</th><th>Digital</th><th>Secretas</th><th>Presencial</th><th>Ajustes</th><th>Total</th></tr></thead>
          <tbody>{ORDEN.map(h => <tr key={h}><td><Gem house={h} size={12} /> {HOUSE[h].name}</td><td>{t.porTipo[h].digital}</td><td>{t.porTipo[h].secreta}</td><td>{t.porTipo[h].presencial}</td><td>{t.porTipo[h].ajuste}</td><td><b>{t.casas[h]}</b></td></tr>)}</tbody></table>
        <p className="a-hint">{a.campeon.empate ? `Hoy hay empate entre ${a.campeon.casas.map((c: HouseId) => HOUSE[c].name).join(' y ')}.` : `Hoy va primera ${HOUSE[a.campeon.casas[0] as HouseId].name}.`} Pruebas presenciales finalizadas: {listas}/3.</p>
      </div>
      <div className="a-card">
        <h2>Calendario</h2>
        <ul className="a-cal">
          {a.misiones.map((m: any) => <li key={m.id}><b>M{String(m.num).padStart(2, '0')} · {m.titulo}</b> <i className={'cpill ' + m.estado}>{ESTADOS[m.estado]}</i><small>Entregas {fmtCorta(m.unlock_at)} → {fmtCorta(m.close_at)} · Votación {fmtCorta(m.vote_open_at)} → {fmtCorta(m.vote_close_at)} · {m.entregas.filter((e: any) => !e.invalida).length} entregas · {m.votantes} votos</small></li>)}
          <li><b>Misiones secretas</b><small>{fmtCorta(a.cfg.secretas_unlock_at)} → {fmtCorta(a.cfg.secretas_close_at)}</small></li>
          <li><b>Gran Final (puntos bajo custodia)</b><small>{fmtCorta(a.cfg.final_at)}{a.cfg.proclamado_at ? ` · Proclamado ${fmtCorta(a.cfg.proclamado_at)}` : ''}</small></li>
        </ul>
      </div>
    </>
  );
}

/* ── Constructor de formularios ── */
export function CamposEditor({ campos, onChange }: { campos: Campo[]; onChange: (c: Campo[]) => void }) {
  const upd = (i: number, p: Partial<Campo>) => onChange(campos.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const move = (i: number, d: number) => { const c = [...campos]; const [x] = c.splice(i, 1); c.splice(i + d, 0, x); onChange(c); };
  return (
    <div className="campos-ed">
      {campos.map((c, i) => (
        <div key={i} className="ce-row">
          <div className="ce-top">
            <input aria-label="Nombre del campo" value={c.etiqueta} onChange={e => upd(i, { etiqueta: e.target.value })} />
            <select aria-label="Tipo" value={c.tipo} onChange={e => upd(i, { tipo: e.target.value as TipoCampo, opciones: e.target.value === 'opciones' ? c.opciones || ['Opción 1', 'Opción 2'] : undefined })}>{TIPOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
          {c.tipo === 'opciones' && <label>Opciones (una por línea)<textarea rows={3} value={(c.opciones || []).join('\n')} onChange={e => upd(i, { opciones: e.target.value.split('\n') })} /></label>}
          <div className="ce-bot">
            <label className="chk"><input type="checkbox" checked={c.requerido} onChange={e => upd(i, { requerido: e.target.checked })} /> Obligatorio</label>
            <span className="grow" />
            <button type="button" className="abtn small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir">↑</button>
            <button type="button" className="abtn small" disabled={i === campos.length - 1} onClick={() => move(i, 1)} aria-label="Bajar">↓</button>
            <button type="button" className="abtn small danger" onClick={() => onChange(campos.filter((_, j) => j !== i))}>Quitar</button>
          </div>
        </div>
      ))}
      <button type="button" className="abtn small" onClick={() => onChange([...campos, { id: 'campo' + (campos.length + 1) + Math.random().toString(36).slice(2, 5), tipo: 'texto', etiqueta: 'Nuevo campo', requerido: false }])}>+ Agregar campo</button>
    </div>
  );
}
const limpiar = (campos: Campo[]) => campos.map(c => ({ ...c, opciones: c.opciones?.map(o => o.trim()).filter(Boolean) }));

/* ── Misiones ── */
function Misiones({ a, profs, act, name, reload, setMsg }: { a: any; profs: Prof[]; act: (b: any, ok: string) => Promise<boolean>; name: (id?: string) => string; reload: () => void; setMsg: (m: any) => void }) {
  const [open, setOpen] = useState<string>();
  const m = a.misiones.find((x: any) => x.id === open);
  if (open === 'nueva' || m) return <MisionEditor key={open} m={m} profs={profs} act={act} name={name} reload={reload} setMsg={setMsg} onBack={() => setOpen(undefined)} />;
  return (
    <>
      {a.misiones.map((m: any) => (
        <button key={m.id} className="a-card a-mis" onClick={() => setOpen(m.id)}>
          <span className="grow"><strong>Misión {String(m.num).padStart(2, '0')} · {m.titulo}</strong>
            <small><i className={'cpill ' + m.estado}>{ESTADOS[m.estado]}</i>{!m.activa && <i className="cpill">Desactivada</i>} {m.entregas.filter((e: any) => !e.invalida).length} entregas · {m.votantes} votos · {m.ejemplo ? 'Con ejemplo' : 'Sin ejemplo de la Dirección'}</small></span>
          <span aria-hidden="true">›</span>
        </button>
      ))}
      <button className="abtn" onClick={() => setOpen('nueva')}>+ Crear misión</button>
    </>
  );
}

function MisionEditor({ m, profs, act, name, reload, setMsg, onBack }: { m?: any; profs: Prof[]; act: (b: any, ok: string) => Promise<boolean>; name: (id?: string) => string; reload: () => void; setMsg: (m: any) => void; onBack: () => void }) {
  const base = m || { titulo: '', departamento: '', comunicado: '', consigna: '', nota: '', galeria: '', estilo: 'generico', pregunta: '', campos: [{ id: 'foto', tipo: 'imagen', etiqueta: 'Fotografía', requerido: true }, { id: 'nombre', tipo: 'texto', etiqueta: 'Nombre', requerido: true }], unlock_at: new Date(Date.now() + 864e5).toISOString(), close_at: new Date(Date.now() + 2 * 864e5).toISOString(), vote_open_at: new Date(Date.now() + 2.2 * 864e5).toISOString(), vote_close_at: new Date(Date.now() + 2.8 * 864e5).toISOString(), puntos: { entrega: 10, voto: 5, recibido: 2, gana: 5 }, activa: true };
  const [f, setF] = useState<any>(() => ({ ...base }));
  const [tab, setTab] = useState<'datos' | 'ejemplo' | 'entregas'>(m ? 'ejemplo' : 'datos');
  const [inval, setInval] = useState<{ id: string; motivo: string }>();
  const s = (k: string) => ({ value: f[k] ?? '', onChange: (e: any) => setF((x: any) => ({ ...x, [k]: e.target.value })) });
  const d = (k: string) => ({ value: toLocalInput(f[k]), onChange: (e: any) => e.target.value && setF((x: any) => ({ ...x, [k]: fromLocalInput(e.target.value) })) });
  const save = async () => { if (await act({ accion: 'mision_guardar', datos: { ...f, id: m?.id, campos: limpiar(f.campos) } }, 'Misión guardada.')) { if (!m) onBack(); } };
  return (
    <>
      <button className="abtn small" onClick={onBack}>‹ Todas las misiones</button>
      <div className="a-card">
        <h2>{m ? `Misión ${String(m.num).padStart(2, '0')} · ${m.titulo}` : 'Nueva misión'}</h2>
        {m && <p className="a-hint"><i className={'cpill ' + m.estado}>{ESTADOS[m.estado]}</i> {m.entregas.filter((e: any) => !e.invalida).length} entregas · {m.votantes} votos emitidos</p>}
        <nav className="a-tabs sub">{(m ? [['ejemplo', 'Ejemplo de la Dirección'], ['entregas', 'Entregas y resultados'], ['datos', 'Datos y formulario']] : [['datos', 'Datos y formulario']]).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k as any)}>{l}</button>)}</nav>

        {tab === 'datos' && (
          <div className="a-form">
            <label>Título<input {...s('titulo')} /></label>
            <label>Departamento<input {...s('departamento')} /></label>
            <label>Comunicado oficial<textarea rows={3} {...s('comunicado')} /></label>
            <label>Consigna<textarea rows={6} {...s('consigna')} /></label>
            <label>Nota (opcional)<input {...s('nota')} /></label>
            <div className="a-2"><label>Nombre de la galería<input {...s('galeria')} /></label>
              <label>Estética de la galería<select {...s('estilo')}><option value="mercado">Catálogo de artefactos</option><option value="caldero">Carta de taberna</option><option value="bestiario">Bestiario antiguo</option><option value="profeta">Periódico El Profeta</option><option value="generico">Pergamino simple</option></select></label></div>
            <label>Pregunta de votación<input {...s('pregunta')} /></label>
            <p className="a-hint">Horarios de Argentina (UTC−3).</p>
            <div className="a-2"><label>Desbloqueo<input type="datetime-local" {...d('unlock_at')} /></label><label>Cierre de entregas<input type="datetime-local" {...d('close_at')} /></label></div>
            <div className="a-2"><label>Apertura de votación<input type="datetime-local" {...d('vote_open_at')} /></label><label>Cierre de votación<input type="datetime-local" {...d('vote_close_at')} /></label></div>
            <div className="a-4">{[['entrega', 'Completar'], ['voto', 'Votar'], ['recibido', 'Por voto recibido'], ['gana', 'Ganar']].map(([k, l]) => <label key={k}>{l}<input type="number" min="0" max="100" value={f.puntos?.[k] ?? ''} onChange={e => setF((x: any) => ({ ...x, puntos: { ...x.puntos, [k]: e.target.value } }))} /></label>)}</div>
            <label className="chk"><input type="checkbox" checked={f.activa} onChange={e => setF((x: any) => ({ ...x, activa: e.target.checked }))} /> Misión activa (desactivada no aparece ni suma)</label>
            <h3>Formulario de la misión</h3>
            {m && m.entregas.length > 0 && <p className="a-hint warn">Ya hay entregas: cambiar o quitar campos puede dejar datos sin mostrar. Agregar campos opcionales es seguro.</p>}
            <CamposEditor campos={f.campos} onChange={c => setF((x: any) => ({ ...x, campos: c }))} />
            <button className="abtn primary" onClick={save}>Guardar misión</button>
          </div>
        )}

        {tab === 'ejemplo' && m && (
          <div className="a-form">
            <p className="a-hint">Se publica fijado en primer lugar cuando la misión se desbloquea ({fmtCorta(m.unlock_at)}). Antes de esa hora nadie lo ve. No suma puntos ni recibe votos.</p>
            {m.ejemplo && <Ficha m={m} e={{ autor: profs.find(p => (p as any).honorario)?.id || a_hon(profs), datos: m.ejemplo }} profs={profs} ejemplo />}
            <h3>{m.ejemplo ? 'Editar el ejemplo' : 'Preparar el ejemplo'}</h3>
            <FormularioMision key={JSON.stringify(m.ejemplo || {}).length} campos={m.campos} inicial={m.ejemplo} profs={profs}
              upload={(b, o) => subirArchivo(undefined, b, { destino: 'ejemplo', mision: m.id }, o)}
              send={async datos => { if (!(await act({ accion: 'ejemplo_guardar', mision: m.id, datos }, 'Ejemplo de la Dirección guardado.'))) throw new Error('No se pudo guardar.'); }}
              submitLabel="Guardar ejemplo" />
            {m.ejemplo && <button className="abtn danger small" onClick={() => act({ accion: 'ejemplo_guardar', mision: m.id, datos: null }, 'Ejemplo quitado.')}>Quitar el ejemplo</button>}
          </div>
        )}

        {tab === 'entregas' && m && (
          <div className="a-form">
            {m.entregas.length === 0 && <p className="info">Todavía no hay entregas.</p>}
            {[...m.entregas].sort((x: any, y: any) => y.votos - x.votos).map((e: any) => (
              <div key={e.id} className={'a-ent' + (e.invalida ? ' invalid' : '')}>
                <p className="a-hint"><b>{name(e.prof)}</b> · {e.votos} votos{e.gana ? ' · Ganadora' : ''} · {e.likes} me gusta · entregó {fmtCorta(e.created_at)}{e.updated_at !== e.created_at ? ` · editó ${fmtCorta(e.updated_at)}` : ''}</p>
                {e.invalida && <p className="error left">Invalidada: {e.motivo}</p>}
                <Ficha m={m} e={{ autor: e.prof, datos: e.datos, votos: e.votos, gana: e.gana }} profs={profs} />
                {inval?.id === e.id
                  ? <div className="a-2"><input placeholder="Motivo (obligatorio)" value={inval!.motivo} onChange={x => setInval({ id: e.id, motivo: x.target.value })} /><button className="abtn danger small" onClick={async () => { if (await act({ accion: 'entrega_invalidar', id: e.id, invalida: true, motivo: inval!.motivo }, 'Entrega invalidada: los puntos se ajustaron.')) setInval(undefined); }}>Confirmar</button></div>
                  : e.invalida ? <button className="abtn small" onClick={() => act({ accion: 'entrega_invalidar', id: e.id, invalida: false }, 'Entrega restaurada.')}>Restaurar entrega</button>
                    : <button className="abtn small danger" onClick={() => setInval({ id: e.id, motivo: '' })}>Invalidar entrega</button>}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
const a_hon = (profs: Prof[]) => profs.find(p => /^jazm/i.test(p.name))?.id || '';

/* ── Misiones secretas ── */
function Secretas({ a, profs, act, name }: { a: any; profs: Prof[]; act: (b: any, ok: string) => Promise<boolean>; name: (id?: string) => string }) {
  const [open, setOpen] = useState<string>();
  const [edit, setEdit] = useState<any>();
  const [nota, setNota] = useState('');
  const sin = a.compiten.filter((id: string) => !a.secretas.some((s: any) => s.prof === id));
  return (
    <>
      <p className="a-hint">Se desbloquean el {fmtCorta(a.cfg.secretas_unlock_at)} y cierran el {fmtCorta(a.cfg.secretas_close_at)}. Solo cada profesor ve la suya. Aprobar acredita {a.cfg.puntos_secreta} puntos una sola vez.</p>
      {a.secretas.map((s: any) => (
        <div key={s.prof} className="a-card">
          <button className="a-sum" onClick={() => { setOpen(open === s.prof ? undefined : s.prof); setEdit({ ...s }); setNota(s.nota || ''); }}>
            <span className="grow"><strong>{name(s.prof)} · {s.operacion}</strong><small><i className={'cpill ' + s.estado}>{SEC_EST[s.estado]}</i></small></span><span>{open === s.prof ? '▾' : '›'}</span>
          </button>
          {open === s.prof && edit && (
            <div className="a-form">
              <label>Nombre de la operación<input value={edit.operacion} onChange={e => setEdit({ ...edit, operacion: e.target.value })} /></label>
              <label>Consigna<textarea rows={3} value={edit.consigna} onChange={e => setEdit({ ...edit, consigna: e.target.value })} /></label>
              <h3>Formulario</h3>
              <CamposEditor campos={edit.campos} onChange={c => setEdit({ ...edit, campos: c })} />
              <button className="abtn primary small" onClick={() => act({ accion: 'secreta_guardar', prof: s.prof, operacion: edit.operacion, consigna: edit.consigna, campos: limpiar(edit.campos) }, 'Misión secreta guardada.')}>Guardar consigna</button>
              <h3>Entrega</h3>
              {s.datos ? <Ficha m={{ campos: s.campos, estilo: 'generico' }} e={{ autor: s.prof, datos: s.datos }} profs={profs} /> : <p className="info">Todavía no entregó.</p>}
              {s.enviada_at && <p className="a-hint">Enviada {fmtCorta(s.enviada_at)}{s.revisada_at ? ` · revisada ${fmtCorta(s.revisada_at)}` : ''}</p>}
              <label>Nota para el profesor (si se rechaza)<input value={nota} onChange={e => setNota(e.target.value)} /></label>
              <div className="a-btns">
                <button className="abtn primary small" disabled={!s.datos || s.estado === 'aprobada'} onClick={() => act({ accion: 'secreta_revisar', prof: s.prof, estado: 'aprobada' }, `Aprobada: +${a.cfg.puntos_secreta} para ${name(s.prof)}.`)}>Aprobar</button>
                <button className="abtn danger small" disabled={!s.datos} onClick={() => act({ accion: 'secreta_revisar', prof: s.prof, estado: 'rechazada', nota }, 'Marcada con observaciones. Puede volver a enviarla.')}>Rechazar</button>
                {s.estado === 'aprobada' && <button className="abtn small" onClick={() => act({ accion: 'secreta_revisar', prof: s.prof, estado: 'enviada' }, 'Aprobación anulada: se restaron los puntos.')}>Anular aprobación</button>}
              </div>
            </div>
          )}
        </div>
      ))}
      {sin.map((id: string) => <div key={id} className="a-card"><p><b>{name(id)}</b> no tiene misión secreta asignada.</p><button className="abtn small" onClick={() => act({ accion: 'secreta_guardar', prof: id, operacion: 'Operación confidencial', consigna: 'Consigna a definir' }, 'Misión creada: editala.')}>Asignar misión</button></div>)}
    </>
  );
}

/* ── Pruebas presenciales ── */
function Presenciales({ a, act }: { a: any; act: (b: any, ok: string) => Promise<boolean> }) {
  const listas = a.presenciales.filter((p: any) => p.finalizada).length;
  return (
    <>
      <div className="a-card"><h2>Pruebas finalizadas: {listas}/3</h2><p className="a-hint">Un casillero vacío significa «sin cargar» (no es cero). La ceremonia no puede empezar hasta que las tres estén guardadas y finalizadas.</p></div>
      {a.presenciales.map((p: any) => a.pruebasAutomaticas?.includes(p.id) ? <PresAuto key={p.id} p={p} /> : <PresCard key={p.id + p.updated_at} p={p} act={act} />)}
      <div className="a-card">
        <h2>Resumen privado</h2>
        <table className="a-table"><thead><tr><th>Casa</th><th>Digital</th><th>Secretas</th><th>Presencial</th><th>Total</th></tr></thead>
          <tbody>{ORDEN.map(h => <tr key={h}><td>{HOUSE[h].name}</td><td>{a.totales.porTipo[h].digital + a.totales.porTipo[h].ajuste}</td><td>{a.totales.porTipo[h].secreta}</td><td>{a.totales.porTipo[h].presencial}</td><td><b>{a.totales.casas[h]}</b></td></tr>)}</tbody></table>
        <p className="a-hint">«Digital» incluye los ajustes manuales.</p>
      </div>
    </>
  );
}
/** Pruebas con misión propia: los puntos salen solos de su resultado oficial. */
const AUTO: Record<string, { sin: string; curso: string; desde: string; tab: string }> = {
  p1: { sin: 'Ninguna casa resolvió el acertijo: no hay puntos.', curso: 'La ronda está en juego.', desde: 'la ronda oficial', tab: 'El misterio de las runas' },
  p3: { sin: 'El examen terminó sin ganador: no hay puntos.', curso: 'El examen está en curso.', desde: 'el examen oficial', tab: 'Examen de los TIMOS' },
  p2: { sin: 'El torneo terminó sin puntos para ninguna casa.', curso: 'El torneo está en juego o falta confirmar los puntos.', desde: 'la partida oficial', tab: 'Torneo de Quidditch' },
};
function PresAuto({ p }: { p: any }) {
  const g = ORDEN.find(h => p.puntos[h] > 0), t = AUTO[p.id];
  return (
    <div className={'a-card pres-card' + (p.finalizada ? ' fin' : '')}>
      <h2>Prueba {['I', 'II', 'III'][p.num - 1]} · {p.titulo}</h2>
      <p>{g ? <><Gem house={g} size={12} /> <b>{HOUSE[g].name}</b> ganó {p.puntos[g]} puntos.</> : p.finalizada ? t.sin : t.curso} {p.finalizada ? 'Prueba finalizada.' : ''}</p>
      <p className="a-hint">Se carga sola desde {t.desde}. Para administrarla, entrá a la pestaña «{t.tab}».</p>
    </div>
  );
}
function PresCard({ p, act }: { p: any; act: (b: any, ok: string) => Promise<boolean> }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(ORDEN.map(h => [h, p.puntos[h] === null || p.puntos[h] === undefined ? '' : String(p.puntos[h])])));
  const [max, setMax] = useState(String(p.maximo));
  const [fin, setFin] = useState(!!p.finalizada);
  const dirty = ORDEN.some(h => v[h] !== (p.puntos[h] === null || p.puntos[h] === undefined ? '' : String(p.puntos[h]))) || max !== String(p.maximo) || fin !== p.finalizada;
  return (
    <div className={'a-card pres-card' + (p.finalizada ? ' fin' : '')}>
      <h2>Prueba {['I', 'II', 'III'][p.num - 1]} · {p.titulo}</h2>
      <div className="pres-grid">
        {ORDEN.map(h => (
          <label key={h} className={v[h] === '' ? 'empty' : ''}><span><Gem house={h} size={12} /> {HOUSE[h].name}</span>
            <input type="number" inputMode="numeric" min="0" max={max} placeholder="sin cargar" value={v[h]} onChange={e => setV({ ...v, [h]: e.target.value })} /></label>
        ))}
      </div>
      <div className="a-2"><label>Máximo por casa<input type="number" min="0" value={max} onChange={e => setMax(e.target.value)} /></label>
        <label className="chk"><input type="checkbox" checked={fin} onChange={e => setFin(e.target.checked)} /> Prueba finalizada</label></div>
      <button className="abtn primary" disabled={!dirty} onClick={() => act({ accion: 'presencial_guardar', id: p.id, maximo: Number(max), finalizada: fin, puntos: Object.fromEntries(ORDEN.map(h => [h, v[h] === '' ? null : Number(v[h])])) }, `Prueba ${['I', 'II', 'III'][p.num - 1]} guardada.`)}>{dirty ? 'Guardar puntuaciones' : p.finalizada ? 'Guardada y finalizada' : 'Guardada'}</button>
    </div>
  );
}

/* ── Puntos e historial ── */
function Puntos({ a, act, name }: { a: any; act: (b: any, ok: string) => Promise<boolean>; name: (id?: string) => string }) {
  const [aj, setAj] = useState({ destino: '', puntos: '', motivo: '' });
  const [filtro, setFiltro] = useState('');
  const porMision = useMemo(() => {
    const o: Record<string, number> = {};
    a.movimientos.forEach((m: any) => { if (m.mision) o[m.mision] = (o[m.mision] || 0) + m.puntos; });
    return o;
  }, [a]);
  const movs = a.movimientos.filter((m: any) => !filtro || m.casa === filtro || m.prof === filtro).slice().reverse();
  const enviar = async () => {
    const [tipo, id] = aj.destino.split(':');
    if (await act({ accion: 'ajuste', id: crypto.randomUUID?.(), [tipo]: id, puntos: Number(aj.puntos), motivo: aj.motivo }, 'Ajuste registrado.')) setAj({ destino: '', puntos: '', motivo: '' });
  };
  return (
    <>
      <div className="a-card">
        <h2>Por profesor</h2>
        <table className="a-table"><tbody>{a.compiten.map((id: string) => { const p = a.profs.find((x: any) => x.id === id); return <tr key={id}><td>{p.name}</td><td>{HOUSE[p.house as HouseId].name}</td><td><b>{a.totales.profs[id] || 0}</b></td></tr>; })}</tbody></table>
      </div>
      <div className="a-card">
        <h2>Por misión</h2>
        <table className="a-table"><tbody>{a.misiones.map((m: any) => <tr key={m.id}><td>M{String(m.num).padStart(2, '0')} · {m.titulo}</td><td>{m.entregas.reduce((s: number, e: any) => s + e.votos, 0)} votos recibidos</td><td><b>{porMision[m.id] || 0}</b></td></tr>)}</tbody></table>
      </div>
      <div className="a-card a-form">
        <h2>Ajuste manual</h2>
        <label>Destino<select value={aj.destino} onChange={e => setAj({ ...aj, destino: e.target.value })}><option value="">Elegí…</option>
          <optgroup label="Casa">{ORDEN.map(h => <option key={h} value={'casa:' + h}>{HOUSE[h].name}</option>)}</optgroup>
          <optgroup label="Profesor">{a.compiten.map((id: string) => <option key={id} value={'prof:' + id}>{name(id)}</option>)}</optgroup></select></label>
        <div className="a-2"><label>Puntos (negativo para restar)<input type="number" value={aj.puntos} onChange={e => setAj({ ...aj, puntos: e.target.value })} /></label>
          <label>Motivo (obligatorio)<input value={aj.motivo} onChange={e => setAj({ ...aj, motivo: e.target.value })} /></label></div>
        <button className="abtn primary" disabled={!aj.destino || !Number(aj.puntos) || aj.motivo.trim().length < 3} onClick={enviar}>Registrar ajuste</button>
        {a.ajustes.length > 0 && <ul className="a-movs">{a.ajustes.map((x: any) => <li key={x.id} className={x.anulado ? 'off' : ''}><span>{x.prof ? name(x.prof) : HOUSE[x.casa as HouseId]?.name} · {x.motivo}<small>{fmtCorta(x.created_at)}{x.anulado ? ' · anulado' : ''}</small></span><b>{x.puntos > 0 ? '+' : ''}{x.puntos}</b>{!x.anulado && <button className="abtn small" onClick={() => act({ accion: 'ajuste_anular', id: x.id }, 'Ajuste anulado.')}>Anular</button>}</li>)}</ul>}
      </div>
      <div className="a-card">
        <h2>Historial de movimientos</h2>
        <select value={filtro} onChange={e => setFiltro(e.target.value)} aria-label="Filtrar"><option value="">Todos</option>{ORDEN.map(h => <option key={h} value={h}>{HOUSE[h].name}</option>)}{a.compiten.map((id: string) => <option key={id} value={id}>{name(id)}</option>)}</select>
        <ul className="a-movs">{movs.map((m: any) => <li key={m.clave}><span>{m.prof ? name(m.prof) + ' · ' : ''}{m.detalle}<small>{HOUSE[m.casa as HouseId].name} · {fmtCorta(m.t)}</small></span><b>{m.puntos > 0 ? '+' : ''}{m.puntos}</b></li>)}</ul>
        {movs.length === 0 && <p className="info">Sin movimientos todavía.</p>}
      </div>
    </>
  );
}

/* ── Vista previa con fechas simuladas (no guarda nada) ── */
function Vista({ a, profs }: { a: any; profs: Prof[] }) {
  const [como, setComo] = useState<string>(a.compiten[0] || '');
  const [t, setT] = useState<string>(a.now);
  const [open, setOpen] = useState<string>();
  const presets: [string, string][] = [];
  a.misiones.forEach((m: any) => {
    const n = String(m.num).padStart(2, '0');
    presets.push([`M${n} bloqueada`, new Date(Date.parse(m.unlock_at) - 36e5).toISOString()], [`M${n} abierta`, new Date(Date.parse(m.unlock_at) + 6e5).toISOString()], [`M${n} votación`, new Date(Date.parse(m.vote_open_at) + 6e5).toISOString()], [`M${n} finalizada`, new Date(Date.parse(m.vote_close_at) + 6e5).toISOString()]);
  });
  presets.push(['Secretas abiertas', new Date(Date.parse(a.cfg.secretas_unlock_at) + 6e5).toISOString()], ['Gran Final (25/12)', new Date(Date.parse(a.cfg.final_at) + 6e5).toISOString()]);
  const me = profs.find(p => p.id === como) || profs[0];
  return (
    <>
      <div className="a-card a-form">
        <h2>Vista previa</h2>
        <p className="a-hint">Mirá la Copa como la vería un profesor en otra fecha. Usa los datos reales pero no guarda nada, no publica comunicados ni cambia puntos.</p>
        <div className="a-2"><label>Profesor<select value={como} onChange={e => setComo(e.target.value)}>{profs.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label>Fecha y hora<input type="datetime-local" value={toLocalInput(t)} onChange={e => e.target.value && setT(fromLocalInput(e.target.value))} /></label></div>
        <div className="a-presets">{presets.map(([l, v]) => <button key={l} className={'abtn small' + (v === t ? ' primary' : '')} onClick={() => setT(v)}>{l}</button>)}</div>
      </div>
      <div className="phone-prev">
        {me && <Copa key={como + t} me={me} profs={profs} open={open} setOpen={setOpen} notice={x => alertish(x)} query={`?simular=${encodeURIComponent(t)}&como=${como}`} preview />}
      </div>
    </>
  );
}
const alertish = (t: string) => { const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el); setTimeout(() => el.remove(), 3500); };
export type { Sub as CopaSub };
export type { Datos };
