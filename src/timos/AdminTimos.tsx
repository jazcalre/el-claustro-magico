// Panel de la Dirección: todo el Examen de los TIMOS se dirige desde acá, pensado para el celular.
import React, { useEffect, useRef, useState } from 'react';
import { HOUSE } from '../data';
import { ahora, Banco, dirigir, LETRAS, miles, PregA, segundos, subirImagen, useAhora, useVivo, verAdmin, VistaA } from './api';
import { Lienzo, PreguntaTV } from './Escena';
import './timos.css';

type Tab = 'dirigir' | 'ensayo' | 'preguntas' | 'pantalla';
type Act = (body: any, msg?: string) => Promise<boolean>;
const FASE: Record<string, string> = { sala: 'Sala de espera', fin: 'Examen concluido', honores: 'Reconocimientos', ranking: 'Ranking final', puntos: 'Resultado confirmado' };

export function AdminTimos() {
  const [tab, setTab] = useState<Tab>('dirigir');
  const conBanco = useRef(false); conBanco.current = tab === 'preguntas';
  const { v: a, err: caida, poner, refrescar } = useVivo<VistaA>(() => verAdmin(conBanco.current), {
    cada: x => (tab === 'preguntas' ? 60000 : x?.partida?.estado === 'en_curso' ? 1200 : 2500), avisos: ['estado', 'respuesta'], clave: tab,
    corte: x => { const q = x.partida?.pregunta; return q && !q.cerrada ? q.cierra + q.gracia : undefined; },
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  useEffect(() => { if (ok) { const t = setTimeout(() => setOk(''), 5000); return () => clearTimeout(t); } }, [ok]);
  useEffect(() => { setErr(''); setOk(''); }, [tab]);
  const act: Act = async (body, msg = '') => {
    setBusy(true); setErr('');
    try { poner(await dirigir(body)); setOk(msg); return true; }
    catch (e: any) { setErr(e.message); refrescar(); return false; }
    finally { setBusy(false); }
  };
  if (!a) return <div className="a-form"><div className="a-card"><h2>Examen extraordinario de los TIMOS</h2><p className="info">{caida?.message || 'Consultando al Tribunal…'}</p>{caida && <button className="abtn" onClick={refrescar}>Reintentar</button>}</div></div>;
  const P = { a, act, busy };
  return (
    <div className="a-form copa-admin">
      <nav className="a-tabs sub">{([['dirigir', 'Dirigir'], ['ensayo', 'Ensayo'], ['preguntas', 'Preguntas'], ['pantalla', 'Pantalla']] as [Tab, string][]).map(([t, l]) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{l}</button>)}</nav>
      {(ok || err || caida?.code === 'conexion') && <div className="ta-aviso">{ok && <p className="ok-msg" role="status">{ok}</p>}{err && <p className="error left" role="alert">{err}</p>}{caida?.code === 'conexion' && <p className="error left" role="alert">Sin conexión. El examen no se pierde: al volver, seguís donde estaba.</p>}</div>}
      {tab === 'dirigir' && <Dirigir {...P} />}
      {tab === 'ensayo' && <Ensayo {...P} irDirigir={() => setTab('dirigir')} />}
      {tab === 'preguntas' && <Preguntas {...P} />}
      {tab === 'pantalla' && <Pantalla {...P} />}
    </div>
  );
}
type Props = { a: VistaA; act: Act; busy: boolean };

/* ── Dirigir ── */
function Dirigir({ a, act, busy }: Props) {
  const p = a.partida;
  const ofi = a.oficial;
  const [anular, setAnular] = useState<string>();
  return <>
    {!p?.ensayo && p?.estado !== 'en_curso' && <div className="a-card">
      <h2>Examen extraordinario de los TIMOS</h2>
      <p>Misión presencial 3: <b>{a.habilitada ? 'habilitada, los profesores la ven' : 'oculta'}</b></p>
      {!a.habilitada && <p className="a-hint">Al habilitarla se abre la sala de espera y a cada profesor le llega un aviso. El examen no empieza hasta que lo inicies.</p>}
      <div className="a-btns">{a.habilitada ? <button className="abtn" disabled={busy} onClick={() => act({ accion: 'habilitar', valor: false }, 'Misión oculta.')}>Ocultar la misión</button>
        : <button className="abtn primary" disabled={busy} onClick={() => act({ accion: 'habilitar', valor: true }, 'Misión habilitada.')}>Habilitar la misión</button>}</div>
    </div>}
    {p && <Control a={a} act={act} busy={busy} />}
    {!p?.ensayo && p?.fase === 'sala' && <Ausentes a={a} act={act} busy={busy} />}
    {p?.ranking && <div className="a-card"><h3>Resultados {p.ensayo ? 'del ensayo' : 'del examen'}</h3>
      <table className="a-table"><thead><tr><th></th><th>Profesor</th><th>Aciertos</th><th>Puntos</th></tr></thead><tbody>{p.ranking.map(f => <tr key={f.id}><td>{f.puesto}</td><td>{f.nombre}<br /><small>{f.nota}{f.promedio !== null ? ` · ${segundos(f.promedio)}` : ''}</small></td><td style={{ whiteSpace: 'nowrap' }}>{f.aciertos} ✓ {f.errores} ✕ {f.sin} –</td><td>{miles(f.puntos)}</td></tr>)}</tbody></table>
      {!p.ensayo && ofi?.casa && (a.credito && a.credito.casa === ofi.casa ? <p>✓ <b>+{a.credito.puntos} puntos acreditados a {HOUSE[a.credito.casa].name}</b> en la Copa, una sola vez.</p> : <p className="a-hint warn">Los puntos todavía no figuran en la Copa. Si sigue así en unos segundos, avisá antes de la ceremonia.</p>)}
      {!p.ensayo && (anular === undefined ? <button className="abtn small danger" onClick={() => setAnular('')}>Anular el examen oficial…</button>
        : <div className="cer-conf"><p>Se borra el resultado, se retiran los puntos y se abre una sala nueva. Escribí ANULAR para confirmar.</p><input aria-label="Escribí ANULAR" value={anular} onChange={e => setAnular(e.target.value)} /><button className="abtn danger" disabled={busy || anular !== 'ANULAR'} onClick={async () => { if (await act({ accion: 'anular', confirmar: anular }, 'Examen anulado.')) setAnular(undefined); }}>Anular</button><button className="abtn" onClick={() => setAnular(undefined)}>Volver</button></div>)}
    </div>}
  </>;
}

function Control({ a, act, busy }: Props) {
  const p = a.partida!, q = p.pregunta;
  const [conf, setConf] = useState<'iniciar' | 'cancelar' | 'confirmar'>();
  useEffect(() => { setConf(undefined); }, [p.version]);
  // Con la partida en marcha, el botón principal queda a mano sin tener que desplazarse.
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => { if (p.estado === 'en_curso') caja.current?.scrollIntoView({ block: 'start' }); }, [p.estado]);
  const mandar = (accion: string, msg = '') => act({ accion, partida: p.id, version: p.version }, msg);
  const px = p.proximo;
  const pide = px.accion === 'iniciar' || (px.accion === 'confirmar' && !p.ensayo) ? px.accion : undefined;
  const faltan = p.sala.filter(j => !j.conectado);
  const tv = a.pantallas.some(t => t.conectada);
  const donde = p.fase === 'portada' ? `Portada: ${p.materia!.nombre}` : q ? `${q.desempate ? 'Desempate' : `Pregunta ${q.n} de ${q.total}`} · ${q.materia.nombre}` : p.fase === 'honores' ? p.titulo! : FASE[p.fase];
  return <div ref={caja} className={'a-card ta-now' + (p.ensayo ? ' ens' : '')}>
    <span className="ta-tag">{p.ensayo ? 'ENSAYO, sin puntos' : 'EXAMEN OFICIAL'}</span>
    <h2>{donde}</h2>
    {q && <>
      <p>{q.enunciado}</p>
      {q.cerrada ? <p>Correcta: <b>{LETRAS[q.correcta!]}. {q.opciones[q.correcta!]}</b> · {p.pregunta!.acertaron!.length} de {q.juegan.length} acertaron</p> : <Reloj q={q} n={q.contestaron.length} />}
    </>}
    {p.empatados && <p><b>Empate en el primer puesto:</b> {p.empatados.join(' y ')}.</p>}
    {conf && conf !== 'cancelar' ? <div className="cer-conf">
      {conf === 'iniciar' ? <><p>{p.ensayo ? 'Empieza el ensayo con' : 'Empieza el examen oficial con'} <b>{p.sala.length} participantes</b>. Después ya no se puede cambiar la lista.</p>
        {faltan.length > 0 && <p className="a-hint warn">Sin conexión: {faltan.map(j => j.nombre).join(', ')}. Si no vinieron, excluilos antes: las preguntas van a esperar siempre todo el tiempo.</p>}
        {!tv && <p className="a-hint warn">No hay ninguna pantalla de proyección conectada.</p>}</>
        : <p>Se cierra el examen y, si hay ganador, se acreditan {a.puntos} puntos a su casa, una sola vez. En la pantalla aparece la animación.</p>}
      <button className="abtn primary ta-sig" disabled={busy} onClick={() => mandar(conf, conf === 'iniciar' ? 'Examen iniciado.' : 'Resultado confirmado.')}>{px.texto}</button><button className="abtn" onClick={() => setConf(undefined)}>Volver</button></div>
      : px.accion ? <button className="abtn primary ta-sig" disabled={busy} onClick={() => (pide ? setConf(pide as any) : mandar(px.accion!))}>{px.texto}</button>
        : q && !q.cerrada ? <button className="abtn ta-sig" disabled={busy || ahora() < q.abre} onClick={() => mandar('cerrar')}>Cerrar la pregunta ahora</button> : null}
    <ul className="ta-gente">{p.sala.filter(j => !q || q.juegan.includes(j.id)).map(j => {
      const hizo = q?.contestaron.includes(j.id), bien = q?.acertaron?.includes(j.id);
      const [c, t] = q ? (q.cerrada ? (bien ? ['ok', 'Acertó'] : ['mal', hizo ? 'Falló' : 'Sin respuesta']) : hizo ? ['ok', 'Respondió'] : [j.conectado ? 'con' : '', j.conectado ? 'Pensando' : 'Sin conexión']) : !j.conectado ? ['', 'Sin conexión'] : j.listo ? ['ok', 'Preparado'] : ['con', 'Conectado'];
      return <li key={j.id} className={c}><span>{j.nombre}{j.ficticio && <small> · ficticio</small>}{j.casa && <small> · {HOUSE[j.casa].name}</small>}</span><small>{t}</small></li>;
    })}</ul>
    {p.ensayo ? <button className="abtn small danger" disabled={busy} onClick={() => act({ accion: 'ensayo_cerrar' }, 'Ensayo cerrado. No quedó ningún dato.')}>Cerrar el ensayo</button>
      : p.estado === 'en_curso' && (conf === 'cancelar' ? <div className="cer-conf"><p>Se descarta todo lo jugado y vuelve la sala de espera. No se suman puntos. Si solo se cortó internet no hace falta: el examen sigue donde estaba.</p><button className="abtn danger" disabled={busy} onClick={() => act({ accion: 'cancelar', partida: p.id }, 'Partida cancelada.')}>Cancelar la partida</button><button className="abtn" onClick={() => setConf(undefined)}>Volver</button></div>
        : <button className="abtn small danger" disabled={busy} onClick={() => setConf('cancelar')}>Cancelar por un problema técnico…</button>)}
  </div>;
}
function Reloj({ q, n }: { q: NonNullable<NonNullable<VistaA['partida']>['pregunta']>; n: number }) {
  const now = useAhora(200), s = Math.max(0, Math.ceil(((now < q.abre ? q.abre : q.cierra) - now) / 1000));
  return <p><span className="ta-seg">{s}</span> <span className="a-hint">{now < q.abre ? 'para que se abra' : 'segundos'} · {n} de {q.juegan.length} respondieron</span></p>;
}
function Ausentes({ a, act, busy }: Props) {
  return <div className="a-card"><h3>Participantes</h3><p className="a-hint">Destildá a quien no vino. Podés volver a incluirlo hasta que empiece el examen.</p>
    {a.profs.map(p => <label key={p.id} className="ta-chk"><input type="checkbox" checked={p.compite && !p.excluido} disabled={busy || !p.compite} onChange={e => act({ accion: 'excluir', prof: p.id, valor: !e.target.checked })} />{p.nombre}{!p.compite && <small className="a-hint"> no compite (Dirección)</small>}</label>)}
  </div>;
}

/* ── Ensayo ── */
function Ensayo({ a, act, busy, irDirigir }: Props & { irDirigir: () => void }) {
  const [reales, setReales] = useState<string[]>([]);
  const [sim, setSim] = useState(8);
  const e = a.partida?.ensayo ? a.partida : null;
  const crear = async () => { if (await act({ accion: 'ensayo', reales, simulados: sim }, 'Ensayo listo: dirigilo desde acá con los mismos botones.')) irDirigir(); };
  return <>
    <div className="a-card"><h2>Modo de prueba</h2><p className="a-hint">Usa cinco preguntas propias, nunca las oficiales. No suma puntos y podés repetirlo las veces que quieras. Mientras haya un ensayo abierto, la pantalla y el panel muestran el ensayo.</p>
      <label>Participantes ficticios (contestan solos)<select value={sim} onChange={x => setSim(Number(x.target.value))}>{[...Array(10)].map((_, i) => <option key={i} value={i}>{i}</option>)}</select></label>
      <p><b>Profesores reales</b></p><p className="a-hint warn">A quienes tildes se les abre el ensayo en el celular, aunque la misión esté oculta.</p>
      {a.profs.map(p => <label key={p.id} className="ta-chk"><input type="checkbox" checked={reales.includes(p.id)} onChange={x => setReales(x.target.checked ? [...reales, p.id] : reales.filter(i => i !== p.id))} />{p.nombre}</label>)}
      <button className="abtn primary ta-sig" disabled={busy || !(reales.length + sim)} onClick={crear}>{e ? 'Reiniciar el ensayo' : 'Crear un ensayo'}</button>
      {e && <button className="abtn danger" disabled={busy} onClick={() => act({ accion: 'ensayo_cerrar' }, 'Ensayo cerrado. No quedó ningún dato.')}>Cerrar el ensayo</button>}
    </div>
    {e && e.sala.some(j => j.ficticio) && <div className="a-card"><h3>Jugar como un ficticio</h3><p className="a-hint">Abrí uno de estos enlaces en este u otro celular donde hayas entrado al panel: ese ficticio deja de contestar solo y respondés vos. Sirve para probar varios celulares sin avisarles a los profesores.</p>
      <div className="a-btns">{e.sala.filter(j => j.ficticio).map(j => <a key={j.id} className="abtn small" href={`/timos?como=${j.id}`} target="_blank" rel="noreferrer">{j.nombre}</a>)}</div></div>}
  </>;
}

/* ── Pantalla de proyección y ajustes ── */
function Pantalla({ a, act, busy }: Props) {
  const [cod, setCod] = useState('');
  const [seg, setSeg] = useState<string>();
  const [copiado, setCopiado] = useState(false);
  const url = location.origin + '/tv';
  return <>
    <div className="a-card"><h2>Vincular la pantalla</h2>
      <p>1. En el navegador del televisor o de la computadora, abrí <b className="a-link">{url.replace('https://', '')}</b></p>
      <p>2. Escribí acá el código que muestra:</p>
      <form className="a-btns" onSubmit={async e => { e.preventDefault(); if (await act({ accion: 'vincular', codigo: cod }, 'Pantalla vinculada.')) setCod(''); }}><input aria-label="Código de la pantalla" inputMode="numeric" autoComplete="off" maxLength={5} placeholder="12345" value={cod} onChange={e => setCod(e.target.value.replace(/\D/g, ''))} style={{ width: 130 }} /><button className="abtn primary" disabled={busy || cod.length !== 5}>Vincular</button></form>
      <div className="a-btns"><a className="abtn small" href="/tv" target="_blank" rel="noreferrer">Abrir la proyección en este dispositivo</a><button className="abtn small" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopiado(true); } catch { /* sin permiso */ } }}>{copiado ? 'Copiado' : 'Copiar la dirección'}</button></div>
      <p className="a-hint">En la pantalla, tocá «Activar sonido y pantalla completa».</p>
    </div>
    <div className="a-card"><h3>Pantallas vinculadas</h3>
      {!a.pantallas.length && <p className="a-hint">Todavía ninguna.</p>}
      <ul className="ta-gente">{a.pantallas.map(t => <li key={t.id} className={t.conectada ? 'ok' : ''}><span>Código {t.codigo}<small> · {t.conectada ? 'conectada' : 'sin conexión'}{t.precarga ? ` · imágenes ${t.precarga}` : ''}</small></span><button className="abtn small" disabled={busy} onClick={() => act({ accion: 'desvincular', id: t.id }, 'Pantalla desvinculada.')}>Quitar</button></li>)}</ul>
    </div>
    <div className="a-card"><h3>Tiempo por pregunta</h3><label>Segundos<input type="number" inputMode="numeric" min={5} max={120} value={seg ?? a.duracion_seg} onChange={e => setSeg(e.target.value)} /></label><p className="a-hint">Vale desde la próxima pregunta que lances.</p>
      <button className="abtn small" disabled={busy || seg === undefined || Number(seg) === a.duracion_seg} onClick={async () => { if (await act({ accion: 'config', duracion_seg: Number(seg) }, 'Tiempo guardado.')) setSeg(undefined); }}>Guardar</button></div>
  </>;
}

/* ── Banco de preguntas ── */
const BANCOS: [Banco, string][] = [['oficial', 'Oficiales'], ['desempate', 'Desempate'], ['ensayo', 'Ensayo']];
function Preguntas({ a, act, busy }: Props) {
  const [banco, setBanco] = useState<Banco>('oficial');
  const [ed, setEd] = useState<Partial<PregA> & { banco: Banco; materia: string }>();
  if (!a.preguntas) return <p className="info">Abriendo el banco de preguntas…</p>;
  const img = (r?: string | null) => (r ? a.imagenes?.[r] || (r.startsWith('/') ? r : undefined) : undefined);
  const qs = a.preguntas.filter(q => q.banco === banco);
  if (ed) return <Editor key={ed.id || 'nueva'} a={a} act={act} busy={busy} q={ed.id ? a.preguntas.find(q => q.id === ed.id) || ed : ed} img={img} onClose={() => setEd(undefined)} />;
  let n = 0;
  return <>
    <div className="a-card"><h2>Banco de preguntas</h2><p className="a-hint">Las respuestas correctas están a la vista: abrí esta pestaña sin invitados cerca. Al iniciar el examen se guarda una copia, así que los cambios valen para el próximo.</p>
      <div className="a-btns">{BANCOS.map(([b, l]) => <button key={b} className={'abtn small' + (b === banco ? ' primary' : '')} onClick={() => setBanco(b)}>{l} ({a.preguntas!.filter(q => q.banco === b).length})</button>)}</div></div>
    {a.materias.map(m => { const l = qs.filter(q => q.materia === m.id); if (!l.length && banco !== 'oficial') return null; return <div key={m.id} className="a-card">
      <h3>{m.nombre}</h3>
      {banco === 'oficial' && <Imagen etiqueta="portada" src={img(m.portada)} propia={m.propia} busy={busy} quitar="Volver a la original" guardar={path => act({ accion: 'portada', materia: m.id, path }, path ? 'Portada cambiada.' : 'Volvió la portada original.')} />}
      {l.map(q => <button key={q.id} className="ta-preg" onClick={() => setEd(q)}><b>{++n}</b><span>{q.enunciado}<br /><small className="a-hint">{LETRAS[q.correcta]}. {q.opciones[q.correcta]}</small></span>{q.imagen && <img src={img(q.imagen)} alt="" />}</button>)}
      <button className="abtn small" onClick={() => setEd({ banco, materia: m.id, enunciado: '', opciones: ['', '', '', ''] })}>Agregar pregunta</button>
    </div>; })}
  </>;
}

function Editor({ a, act, busy, q, img, onClose }: Props & { q: Partial<PregA> & { banco: Banco; materia: string }; img: (r?: string | null) => string | undefined; onClose: () => void }) {
  const [t, setT] = useState(q.enunciado || '');
  const [o, setO] = useState(q.opciones || ['', '', '', '']);
  const [c, setC] = useState<number | undefined>(q.correcta);
  const [m, setM] = useState(q.materia);
  const [ver, setVer] = useState(false);
  const [borrar, setBorrar] = useState(false);
  const mat = a.materias.find(x => x.id === m)!;
  const nueva = !q.id;
  const jugs = a.profs.filter(p => p.compite);
  const cambio = nueva || t !== q.enunciado || m !== q.materia || c !== q.correcta || o.some((x, i) => x !== q.opciones![i]);
  return <div className="a-card">
    <button className="link back" onClick={onClose}>Volver al banco</button>
    <h2>{nueva ? 'Pregunta nueva' : 'Editar pregunta'}</h2>
    <label>Materia<select value={m} onChange={e => setM(e.target.value)}>{a.materias.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
    <label>Enunciado<textarea rows={3} maxLength={300} value={t} onChange={e => setT(e.target.value)} /></label>
    <p className="a-hint">Marcá la respuesta correcta.</p>
    {o.map((x, i) => <div key={i} className="ta-op"><input type="radio" name="correcta" aria-label={`La correcta es la ${LETRAS[i]}`} checked={c === i} onChange={() => setC(i)} /><b>{LETRAS[i]}</b><input aria-label={`Opción ${LETRAS[i]}`} maxLength={120} value={x} onChange={e => setO(o.map((y, j) => (j === i ? e.target.value : y)))} /></div>)}
    <button className="abtn primary" disabled={busy || !cambio} onClick={async () => { if (await act({ accion: 'pregunta_guardar', id: q.id, banco: q.banco, materia: m, enunciado: t, opciones: o, correcta: c ?? -1 }, 'Pregunta guardada.') && nueva) onClose(); }}>Guardar</button>
    {nueva ? <p className="a-hint">Después de guardarla vas a poder sumarle una imagen.</p> : <>
      <h3>Imagen</h3>
      <Imagen etiqueta="imagen" src={img(q.imagen)} propia={!!q.imagen} busy={busy} quitar="Eliminar imagen" guardar={path => act({ accion: 'imagen', id: q.id, path }, path ? 'Imagen guardada.' : 'Imagen eliminada.')} />
      <div className="a-btns"><button className="abtn small" disabled={busy} onClick={() => act({ accion: 'mover', id: q.id, dir: -1 }, 'Subió un lugar.')}>↑ Subir</button><button className="abtn small" disabled={busy} onClick={() => act({ accion: 'mover', id: q.id, dir: 1 }, 'Bajó un lugar.')}>↓ Bajar</button>
        {borrar ? <><button className="abtn small danger" disabled={busy} onClick={async () => { if (await act({ accion: 'pregunta_borrar', id: q.id }, 'Pregunta eliminada.')) onClose(); }}>Sí, eliminar</button><button className="abtn small" onClick={() => setBorrar(false)}>No</button></> : <button className="abtn small danger" onClick={() => setBorrar(true)}>Eliminar pregunta</button>}</div>
    </>}
    <button className="abtn" onClick={() => setVer(!ver)}>{ver ? 'Ocultar la vista previa' : 'Ver cómo queda en la pantalla'}</button>
    {ver && <div className="ta-prev"><Lienzo><PreguntaTV previa jugs={jugs} fotos={{}} imagen={img(q.imagen)} q={{ n: Math.max(1, a.preguntas!.filter(x => x.banco === q.banco).findIndex(x => x.id === q.id) + 1), total: a.preguntas!.filter(x => x.banco === q.banco).length, desempate: q.banco === 'desempate', materia: { ...mat, num: 1, de: 6 }, enunciado: t || 'Enunciado', opciones: o.map(x => x || '…'), abre: 0, cierra: a.duracion_seg * 1000, gracia: 0, cerrada: false, correcta: null, imagen: null, fondo: '', juegan: jugs.map(j => j.id), contestaron: [], acertaron: null }} /></Lienzo></div>}
  </div>;
}

function Imagen({ etiqueta, src, propia, quitar, guardar, busy }: { etiqueta: string; src?: string; propia: boolean; quitar: string; guardar: (path: string | null) => Promise<boolean>; busy: boolean }) {
  const [sube, setSube] = useState(false);
  const [err, setErr] = useState('');
  const elegir = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setSube(true); setErr('');
    try { await guardar(await subirImagen(await achicar(f))); } catch (x: any) { setErr(x.message || 'No se pudo subir la imagen.'); }
    setSube(false);
  };
  return <>
    {src && <img className="ta-port" src={src} alt="" style={etiqueta === 'imagen' ? { objectFit: 'contain' } : undefined} />}
    <div className="a-btns"><label className="abtn small file" style={{ flexDirection: 'row' }}>{sube ? 'Subiendo…' : src ? `Reemplazar ${etiqueta}` : `Subir ${etiqueta}`}<input type="file" accept="image/*" hidden disabled={busy || sube} onChange={elegir} /></label>
      {propia && <button className="abtn small danger" disabled={busy || sube} onClick={() => guardar(null)}>{quitar}</button>}</div>
    {err && <p className="error left" role="alert">{err}</p>}
  </>;
}
/** Achica en el navegador (máximo 1920 px): acepta también las fotos HEIC que el iPhone convierte al elegirlas. */
async function achicar(f: File): Promise<Blob> {
  const url = URL.createObjectURL(f);
  try {
    const i = new Image(); i.src = url;
    await i.decode().catch(() => { throw new Error('No se pudo leer esa imagen. Probá con un JPG o PNG.'); });
    const k = Math.min(1, 1920 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>(r => c.toBlob(r, f.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.88));
    if (!b) throw new Error('No se pudo preparar la imagen.');
    return b;
  } finally { URL.revokeObjectURL(url); }
}
