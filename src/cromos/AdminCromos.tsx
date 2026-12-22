// Panel de la Dirección: «Cromos Perdidos».
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { HOUSE, HouseId, Prof } from '../data';
import { fmtCorta } from '../copa/api';
import { AdminCromo, AdminV, conSigno, cromosAdmin, cromosPost, subirImagen } from './api';
import { CaraCromo, Descubrimiento, YaRevelado } from './Cromo';
import './cromos.css';

// Los QR se imprimen: siempre llevan a la web de los invitados, aunque se descarguen desde la versión de prueba.
const BASE = __APP_ENV__ === 'preview' ? 'https://el-claustro-magico.vercel.app' : location.origin;
const enlace = (c: AdminCromo) => `${BASE}/cromo?q=${c.token}`;
const archivo = (c: AdminCromo) => `cromo-${String(c.num).padStart(2, '0')}-${c.nombre.toLowerCase().replace(/\s+/g, '-')}.png`;
const qr = (c: AdminCromo) => QRCode.toDataURL(enlace(c), { width: 1000, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#2a1408', light: '#ffffff' } });
const bajar = (href: string, name: string) => { const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };

/** Achica la imagen conservando el fondo transparente (WebP, o PNG si el navegador no sabe hacer WebP). */
async function achicar(file: File, max = 1100): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error('No pudimos leer esa imagen.')); img.src = url; });
    const r = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, bad) => c.toBlob(b => (b ? ok(b) : bad(new Error('No pudimos leer esa imagen.'))), 'image/webp', 0.9));
  } finally { URL.revokeObjectURL(url); }
}

type Act = (f: () => Promise<AdminV>, msg: string) => Promise<boolean>;

export function AdminCromos({ profs }: { profs: Prof[] }) {
  const [a, setA] = useState<AdminV>();
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [conf, setConf] = useState(false);
  const [prueba, setPrueba] = useState<string>();
  const load = async () => { try { setA(await cromosAdmin()); setErr(''); } catch (e: any) { setErr(e.message); } };
  useEffect(() => { load(); const i = setInterval(() => document.visibilityState === 'visible' && load(), 10000); return () => clearInterval(i); }, []);
  useEffect(() => { if (ok) { const t = setTimeout(() => setOk(''), 5000); return () => clearTimeout(t); } }, [ok]);
  const act: Act = async (f, msg) => {
    setBusy(true); setErr('');
    try { setA(await f()); setOk(msg); return true; }
    catch (e: any) { setErr(e.message); return false; }
    finally { setBusy(false); }
  };
  if (!a) return <div className="a-form"><div className="a-card"><h2>Cromos Perdidos</h2><p className="info">{err || 'Buscando los cromos…'}</p>{err && <button className="abtn" onClick={load}>Reintentar</button>}</div></div>;
  const hechos = a.cromos.filter(c => c.prof).length;
  const sinImagen = a.cromos.filter(c => !c.src).length;
  const nombre = (id: string | null) => a.profesores.find(p => p.id === id)?.name || profs.find(p => p.id === id)?.name || 'Un profesor';
  const probado = prueba && a.cromos.find(c => c.id === prueba);

  return (
    <div className="a-form cp-admin">
      {probado && createPortal(<Prueba cromos={a.cromos} inicial={probado.id} onExit={() => setPrueba(undefined)} />, document.body)}
      <div className="a-card">
        <h2>Cromos Perdidos</h2>
        <p>Búsqueda: <b>{a.proclamada ? 'terminada (la Copa ya fue proclamada)' : a.activa ? 'activa' : 'desactivada'}</b> · <b>{hechos} de {a.cromos.length}</b> descubiertos, {a.cromos.length - hechos} pendientes</p>
        <p className="a-hint">{a.desbloqueada_at ? `La misión está a la vista de todos desde ${fmtCorta(a.desbloqueada_at)}.` : 'La misión sigue oculta: aparece para todos cuando un profesor reclame el primer cromo.'}</p>
        {!a.activa && !a.proclamada && <p className="a-hint">Mientras esté desactivada, quien escanee un QR ve «Este cromo todavía duerme» y no pasa nada más.</p>}
        {sinImagen > 0 && <p className="a-hint warn">{sinImagen === 1 ? 'Falta cargar 1 imagen' : `Faltan cargar ${sinImagen} imágenes`} (cuadradas, idealmente PNG con fondo transparente). Mientras tanto se muestra un emblema con la inicial.</p>}
        <div className="a-btns">
          <button className={'abtn' + (a.activa ? '' : ' primary')} disabled={busy} onClick={() => act(() => cromosPost({ accion: 'activar', valor: !a.activa }), a.activa ? 'Búsqueda desactivada.' : 'Búsqueda activada.')}>{a.activa ? 'Desactivar la búsqueda' : 'Activar la búsqueda'}</button>
          <button className="abtn" onClick={() => setPrueba(a.cromos[0].id)}>Probar la experiencia</button>
          <button className="abtn" disabled={busy} onClick={() => act(async () => { for (const c of a.cromos) { bajar(await qr(c), archivo(c)); await new Promise(r => setTimeout(r, 400)); } return a; }, `Se descargaron los ${a.cromos.length} QR. El nombre de cada archivo dice de qué personaje es.`)}>Descargar los {a.cromos.length} QR</button>
          {a.desbloqueada_at && hechos === 0 && (conf
            ? <div className="cer-conf"><p>La misión desaparece de la Copa para todos hasta el próximo descubrimiento. ¿Ocultarla?</p><button className="abtn danger" disabled={busy} onClick={() => { setConf(false); act(() => cromosPost({ accion: 'ocultar' }), 'La misión volvió a ser secreta.'); }}>Ocultar</button><button className="abtn" onClick={() => setConf(false)}>Cancelar</button></div>
            : <button className="abtn" onClick={() => setConf(true)}>Volver a ocultar la misión</button>)}
        </div>
        <p className="a-hint">Si escaneás un QR con tu enlace de anfitriona o con la sesión de administradora abierta, ves la experiencia en modo prueba: el cromo sigue disponible.</p>
        {ok && <p className="ok-msg" role="status">{ok}</p>}
        {err && <p className="error left" role="alert">{err}</p>}
      </div>
      {a.cromos.map(c => <Ficha key={c.id} c={c} a={a} act={act} busy={busy} nombre={nombre} onProbar={() => setPrueba(c.id)} />)}
    </div>
  );
}

function Ficha({ c, a, act, busy, nombre, onProbar }: { c: AdminCromo; a: AdminV; act: Act; busy: boolean; nombre: (id: string | null) => string; onProbar: () => void }) {
  const [src, setSrc] = useState('');
  const [pts, setPts] = useState(String(c.puntos));
  const [edit, setEdit] = useState(false);
  const [anular, setAnular] = useState(false);
  const [f, setF] = useState({ prof: '', puntos: '' });
  useEffect(() => { qr(c).then(setSrc); }, [c.token]);
  useEffect(() => { setPts(String(c.puntos)); }, [c.puntos]);
  const abrir = () => { setF({ prof: c.prof || '', puntos: String(c.puntos) }); setAnular(false); setEdit(true); };
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const imagen = (file: File) => act(async () => subirImagen(c.id, await achicar(file)), `Imagen de ${c.nombre} guardada.`);
  return (
    <div className={'a-card cp-ficha' + (c.prof ? ' hecho' : '')}>
      <div className="cp-f-top">
        <CaraCromo c={c} />
        <div className="cp-f-info">
          <h3>{c.num}. {c.nombre}</h3>
          <p><span className={'cp-pts' + (c.maldicion ? ' mal' : '')}>{conSigno(c)}</span> {c.maldicion ? 'Maldición' : 'Aliado'}</p>
          {c.prof
            ? <p>Lo encontró <b>{nombre(c.prof)}</b>{c.casa ? ` (${HOUSE[c.casa].name})` : ''}<br /><small>{fmtCorta(c.reclamado_at!)}</small></p>
            : <p className="a-hint">Pendiente</p>}
        </div>
        {src && <a className="cp-f-qr" href={src} download={archivo(c)} title={`Descargar el QR de ${c.nombre}`}><img src={src} alt={`QR de ${c.nombre}`} /></a>}
      </div>
      {!c.prof && <div className="cp-f-pts"><label>{c.maldicion ? 'Puntos que resta' : 'Puntos que suma'}<input type="number" min={0} max={500} value={pts} onChange={e => setPts(e.target.value)} /></label>
        <button className="abtn small" disabled={busy || pts === String(c.puntos)} onClick={() => act(() => cromosPost({ accion: 'puntos', id: c.id, puntos: num(pts) }), `Puntos de ${c.nombre} guardados.`)}>Guardar puntos</button></div>}
      <div className="a-btns">
        {src && <a className="abtn small primary" href={src} download={archivo(c)}>Descargar QR</a>}
        <label className="abtn small file">{c.src ? 'Cambiar imagen' : 'Cargar imagen'}<input type="file" accept="image/*" hidden disabled={busy} onChange={e => { const x = e.target.files?.[0]; e.target.value = ''; if (x) imagen(x); }} /></label>
        {c.src && <button className="abtn small" disabled={busy} onClick={() => act(() => cromosPost({ accion: 'imagen', id: c.id, path: null }), 'Imagen quitada.')}>Quitar imagen</button>}
        <button className="abtn small" onClick={onProbar}>Probar</button>
        {!edit && <button className="abtn small" onClick={abrir}>{c.prof ? 'Corregir' : 'Anotar a mano'}</button>}
      </div>
      {edit && <div className="cer-conf">
        <label>Quién lo encontró<select value={f.prof} onChange={e => setF({ ...f, prof: e.target.value })}><option value="" disabled>Elegí un profesor</option>{a.profesores.map(p => <option key={p.id} value={p.id}>{p.name} · {HOUSE[p.casa].name}</option>)}</select></label>
        <label>{c.maldicion ? 'Puntos que resta' : 'Puntos que suma'}<input type="number" min={0} max={500} value={f.puntos} onChange={e => setF({ ...f, puntos: e.target.value })} /></label>
        <p className="a-hint">La Copa se actualiza sola: los puntos pasan a la casa de quien elijas.{!c.prof && !a.desbloqueada_at ? ' Como es el primero, la misión aparecerá para todos.' : ''}</p>
        <div className="a-btns">
          <button className="abtn small primary" disabled={busy || !f.prof} onClick={async () => { if (await act(() => cromosPost({ accion: 'corregir', id: c.id, prof: f.prof, puntos: num(f.puntos) }), 'Descubrimiento guardado.')) setEdit(false); }}>Guardar</button>
          <button className="abtn small" onClick={() => setEdit(false)}>Cancelar</button>
          {c.prof && !anular && <button className="abtn small danger" onClick={() => setAnular(true)}>Anular el descubrimiento…</button>}
        </div>
        {anular && c.prof && <>
          <p>Se revierten los {conSigno(c)} puntos de {nombre(c.prof)}, sale de su colección y el QR vuelve a estar disponible. ¿Anular?</p>
          <div className="a-btns"><button className="abtn small danger" disabled={busy} onClick={async () => { if (await act(() => cromosPost({ accion: 'anular', id: c.id }), 'Descubrimiento anulado y puntos revertidos.')) setEdit(false); }}>Sí, anular</button><button className="abtn small" onClick={() => setAnular(false)}>No</button></div>
        </>}
      </div>}
    </div>
  );
}

/** Todo ocurre en este navegador: no llama al servidor. */
function Prueba({ cromos, inicial, onExit }: { cromos: AdminCromo[]; inicial: string; onExit: () => void }) {
  const [id, setId] = useState(inicial);
  const [casa, setCasa] = useState<HouseId>('gryffindor');
  const c = cromos.find(x => x.id === id);
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o; }; }, []);
  return (
    <div className="cp-sim" role="dialog" aria-modal="true" aria-label="Modo prueba">
      <div className="cp-sim-bar">
        <select aria-label="Cromo" value={id} onChange={e => setId(e.target.value)}>{cromos.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}<option value="ya">QR ya reclamado</option></select>
        <select aria-label="Casa" value={casa} onChange={e => setCasa(e.target.value as HouseId)}>{Object.values(HOUSE).map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
        <button onClick={onExit}>Salir</button>
      </div>
      <div key={id + casa}>{c ? <Descubrimiento cromo={c} casa={casa} estado="prueba" onSeguir={onExit} /> : <YaRevelado onSeguir={onExit} />}</div>
    </div>
  );
}
