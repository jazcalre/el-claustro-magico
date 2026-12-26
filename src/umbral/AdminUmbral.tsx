// Panel de la Dirección para la Ceremonia del Umbral (dentro de Copa de las Casas).
import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { HOUSE, HouseId, Prof } from '../data';
import { Avatar } from '../ui/avatar';
import { fmtCorta, fromLocalInput, toLocalInput } from '../copa/api';
import { AdminV, Decision, umbralAdmin, umbralPost } from './api';
import { FASE_T } from './Umbral';

export function UmbralControl({ profs }: { profs: Prof[] }) {
  const [a, setA] = useState<AdminV>();
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [conf, setConf] = useState<string>();
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try { setA(await umbralAdmin()); setErr(''); }
    catch (e: any) { setErr(e.message); }
  };
  useEffect(() => {
    // Una consulta a la vez, y solo con la pestaña a la vista.
    let vivo = true, t = 0;
    const ciclo = async () => { if (document.visibilityState === 'visible') await load(); if (vivo) t = window.setTimeout(ciclo, 2000); };
    ciclo();
    return () => { vivo = false; clearTimeout(t); };
  }, []);
  useEffect(() => { if (ok) { const t = setTimeout(() => setOk(''), 4000); return () => clearTimeout(t); } }, [ok]);
  const act = async (body: any, msg: string) => {
    setBusy(true); setConf(undefined);
    try { await umbralPost(undefined, body); setOk(msg); setErr(''); await load(); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };
  if (!a) return <p className="info">{err || 'Conectando con el Umbral…'}</p>;
  const ad = a.admin;
  const name = (id: string) => profs.find(p => p.id === id)?.name || id;
  const tv = `${location.origin}/umbral?k=${ad.proyector_clave}`;

  // Botón principal según el momento de la ceremonia
  const paso: [string, string, any, string, string?][] = [];   // [clave, texto, body, mensaje ok, confirmación]
  if (a.fase === 'abierta') paso.push(['iniciar', 'Iniciar selección', { accion: 'iniciar' }, 'Casas seleccionadas.', 'Se calculan las dos casas con menos puntos reales y quedan congeladas. ¿Iniciar?']);
  if (a.fase === 'casas') paso.push(['girar', 'Invocar al Sombrero (girar la ruleta)', { accion: 'girar' }, 'El Sombrero eligió. La ruleta se está mostrando.', 'El sorteo se hace una sola vez y no se puede repetir sin reiniciar. ¿Invocar al Sombrero?']);
  if (a.fase === 'elegidos') paso.push(['desafio', 'Presentar el desafío', { accion: 'desafio' }, 'Desafío presentado.']);
  if (a.fase === 'validacion') paso.push(['asignar', 'Asignar puntos', { accion: 'asignar' }, 'Puntos asignados a la Copa.', `Se suman ${ad.bonos.reduce((s, b) => s + b.n, 0)} puntos a la Copa (una sola vez). ¿Confirmar?`]);
  if (a.fase === 'puntos') paso.push(['cerrar', 'Cerrar ceremonia', { accion: 'cerrar' }, 'Ceremonia finalizada.']);

  return (
    <div className="a-form um-admin">
      <div className="a-card">
        <h2>Ceremonia del Umbral</h2>
        <p>Estado: <b>{FASE_T[a.fase]}</b>{ad.ronda > 1 ? ` · ronda ${ad.ronda}` : ''}</p>
        <p className="a-hint">Se abre: {fmtCorta(ad.abre_at)} · {ad.habilitada ? 'habilitada por la Dirección' : 'todavía no habilitada'}</p>
        <div className="a-btns">
          <button className={'abtn' + (!ad.habilitada ? ' primary' : '')} disabled={busy} onClick={() => act({ accion: ad.habilitada ? 'bloquear' : 'habilitar' }, ad.habilitada ? 'Ceremonia bloqueada.' : 'Ceremonia habilitada.')}>
            {ad.habilitada ? 'Bloquear ceremonia' : 'Habilitar ceremonia'}
          </button>
          {paso.map(([k, t, body, m, c]) => conf === k
            ? <div key={k} className="cer-conf"><p>{c}</p><button className="abtn primary" disabled={busy} onClick={() => act(body, m)}>Confirmar</button><button className="abtn" onClick={() => setConf(undefined)}>Cancelar</button></div>
            : <button key={k} className="abtn primary" disabled={busy} onClick={() => (c ? setConf(k) : act(body, m))}>{t}</button>)}
        </div>
        {a.fase === 'bloqueada' && <p className="a-hint">Antes de la hora la ceremonia no puede empezar, aunque esté habilitada.</p>}
        {a.fase === 'decisiones' && <p className="a-hint">Esperando que los dos profesores elijan en su celular (o marcalo vos abajo).</p>}
        {ok && <p className="ok-msg">{ok}</p>}
        {err && <p className="error left">{err}</p>}
      </div>

      <div className="a-card">
        <h3>Pantalla para todos</h3>
        <p className="a-hint">Los profesores ven la ceremonia en su celular al escanear su credencial. Para la TV, abrí este enlace (no lo compartas):</p>
        <div className="a-btns">
          <a className="abtn" href={tv} target="_blank" rel="noopener">Abrir pantalla del Umbral</a>
          <button className="abtn" onClick={() => navigator.clipboard?.writeText(tv).then(() => setOk('Enlace copiado.'))}>Copiar enlace</button>
          <a className="abtn" href="/umbral?demo=1" target="_blank" rel="noopener">Abrir la demo</a>
        </div>
      </div>

      <div className="a-card">
        <h3>Casas</h3>
        <p className="a-hint">Totales reales de la Copa (solo vos los ves; en la ceremonia no se muestran).</p>
        <ul className="um-a-casas">
          {[...(Object.keys(ad.totales) as HouseId[])].sort((x, y) => ad.totales[x] - ad.totales[y]).map(c => (
            <li key={c} className={ad.casas?.includes(c) ? 'sel' : ''}>
              <b>{HOUSE[c].name}</b> {ad.totales[c]} pts · {ad.disponibles[c].length} disponibles
              {ad.casas?.includes(c) && <em> · elegida</em>}
              {ad.disponibles[c].length === 0 && <em className="warn"> · sin profesores disponibles</em>}
            </li>
          ))}
        </ul>
        {ad.salteadas?.length ? <p className="error left">{ad.salteadas.map(c => HOUSE[c].name).join(' y ')} no tenía profesores disponibles: se pasó a la casa siguiente.</p> : null}
        {ad.candidatos && <p className="a-hint">Candidatos congelados: {Object.entries(ad.candidatos).map(([c, ids]) => `${HOUSE[c as HouseId].name}: ${ids.map(name).join(', ')}`).join(' · ')}</p>}
      </div>

      {ad.elegidos && <div className="a-card">
        <h3>Profesores convocados</h3>
        {ad.elegidos.map((id, i) => {
          const d = ad.decisiones?.[id];
          const p = profs.find(x => x.id === id);
          const cerrado = !!ad.puntos_at;
          const marcar = (v: Decision | null) => act({ accion: 'decidir', prof: id, decision: v }, 'Decisión registrada.');
          return (
            <div key={id} className="um-a-prof">
              <Avatar p={p} size={44} />
              <div>
                <b>{name(id)}</b> · {HOUSE[ad.casas![i]].name}
                <p className="a-hint">{d === 'acepta' ? 'Aceptó el desafío' : d === 'rechaza' ? 'Rechazó el desafío' : 'Sin decidir'}</p>
                {!cerrado && ['decisiones', 'validacion', 'elegidos'].includes(a.fase) && <div className="a-btns">
                  <button className={'abtn small' + (d === 'acepta' ? ' primary' : '')} disabled={busy} onClick={() => marcar('acepta')}>Aceptó</button>
                  <button className={'abtn small' + (d === 'rechaza' ? ' primary' : '')} disabled={busy} onClick={() => marcar('rechaza')}>Rechazó</button>
                  {d && <button className="abtn small" disabled={busy} onClick={() => marcar(null)}>Borrar</button>}
                </div>}
                {d === 'acepta' && <label className="chk"><input type="checkbox" disabled={cerrado || busy} checked={!!ad.cumplido?.[id]} onChange={e => act({ accion: 'cumplido', prof: id, valor: e.target.checked }, e.target.checked ? 'Desafío cumplido.' : 'Desmarcado.')} /> Cumplió el desafío</label>}
              </div>
            </div>
          );
        })}
        <p className="a-hint">{ad.puntos_at ? 'Puntos ya sumados a la Copa:' : 'Puntos que se sumarán al asignar:'} {ad.bonos.length ? ad.bonos.map(b => `+${b.n} ${HOUSE[b.casa].name} (${name(b.pid)}, ${b.motivo.replace(/^Umbral: /, '')})`).join(' · ') : 'ninguno'}</p>
      </div>}

      <Config a={a} act={act} busy={busy} />

      <div className="a-card">
        <h3>Credenciales escaneadas</h3>
        <ul className="um-a-esc">
          {profs.map(p => {
            const e = ad.escaneos.find(x => x.prof === p.id);
            return <li key={p.id}><Avatar p={p} size={28} /> <b>{p.name}</b> {e ? <span>✓ {fmtCorta(e.ultimo_at)}{e.veces > 1 ? ` · ${e.veces} veces` : ''}</span> : <span className="no">sin escanear</span>}</li>;
          })}
        </ul>
      </div>

      <Credenciales profs={profs} />

      <Reinicio hayPuntos={!!ad.puntos_at && ad.bonos.length > 0} act={act} busy={busy} />
    </div>
  );
}

function Config({ a, act, busy }: { a: AdminV; act: (b: any, m: string) => Promise<void>; busy: boolean }) {
  const ad = a.admin;
  const [f, setF] = useState({ bono_acepta: ad.bono_acepta, bono_cumple: ad.bono_cumple, abre_at: toLocalInput(ad.abre_at) });
  const cambiado = f.bono_acepta !== ad.bono_acepta || f.bono_cumple !== ad.bono_cumple || f.abre_at !== toLocalInput(ad.abre_at);
  return (
    <div className="a-card">
      <h3>Configuración</h3>
      <label>Puntos por aceptar<input type="number" min={0} max={1000} value={f.bono_acepta} disabled={!!ad.puntos_at} onChange={e => setF({ ...f, bono_acepta: Number(e.target.value) })} /></label>
      <label>Puntos extra por cumplir el desafío<input type="number" min={0} max={1000} value={f.bono_cumple} disabled={!!ad.puntos_at} onChange={e => setF({ ...f, bono_cumple: Number(e.target.value) })} /></label>
      <label>Las puertas se abren (hora de Argentina)<input type="datetime-local" value={f.abre_at} onChange={e => setF({ ...f, abre_at: e.target.value })} /></label>
      <button className="abtn primary" disabled={!cambiado || busy} onClick={() => act({ accion: 'config', bono_acepta: f.bono_acepta, bono_cumple: f.bono_cumple, abre_at: fromLocalInput(f.abre_at) }, 'Configuración guardada.')}>Guardar</button>
    </div>
  );
}

function Credenciales({ profs }: { profs: Prof[] }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <div className="a-card">
      <h3>Credenciales QR</h3>
      <p className="a-hint">Cada QR lleva el código personal del profesor. Imprimilos para las credenciales: quien lo escanea entra al Umbral con su identidad.</p>
      {!abierto ? <button className="abtn" onClick={() => setAbierto(true)}>Ver los QR</button> :
        <div className="um-a-qrs">{profs.filter(p => p.code).map(p => <QR key={p.id} p={p} />)}</div>}
    </div>
  );
}
function QR({ p }: { p: Prof }) {
  const link = `${location.origin}/umbral?codigo=${encodeURIComponent(p.code)}`;
  const [src, setSrc] = useState('');
  useEffect(() => { QRCode.toDataURL(link, { width: 600, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#2a1408', light: '#ffffff' } }).then(setSrc); }, [link]);
  const nombre = (p.name || p.id).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').toLowerCase();
  return (
    <figure className="um-a-qr">
      {src ? <img src={src} alt={`QR de ${p.name}`} /> : <div className="um-a-qr-ph" />}
      <figcaption><b>{p.name}</b><span>{HOUSE[p.house]?.name}</span></figcaption>
      <div className="a-btns">
        {src && <a className="abtn small" href={src} download={`umbral-${nombre}.png`}>Descargar</a>}
        <button className="abtn small" onClick={() => navigator.clipboard?.writeText(link)}>Copiar enlace</button>
      </div>
    </figure>
  );
}

function Reinicio({ hayPuntos, act, busy }: { hayPuntos: boolean; act: (b: any, m: string) => Promise<void>; busy: boolean }) {
  const [paso, setPaso] = useState(0);
  const [puntos, setPuntos] = useState<'conservar' | 'quitar'>('conservar');
  const [txt, setTxt] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (paso === 1) ref.current?.focus(); }, [paso]);
  return (
    <div className="a-card">
      <h3>Reiniciar ceremonia</h3>
      <p className="a-hint">Vuelve al estado «Abierta» para hacer la selección de nuevo. Solo usalo si algo salió mal.</p>
      {paso === 0 ? <button className="abtn danger" onClick={() => setPaso(1)}>Reiniciar…</button> : <>
        {hayPuntos && <>
          <p><b>Ya se sumaron puntos a la Copa.</b> ¿Qué hacemos con ellos?</p>
          <label className="chk"><input type="radio" checked={puntos === 'conservar'} onChange={() => setPuntos('conservar')} /> Conservarlos (quedan como ajuste en la Copa)</label>
          <label className="chk"><input type="radio" checked={puntos === 'quitar'} onChange={() => setPuntos('quitar')} /> Quitarlos de la Copa</label>
        </>}
        <label>Escribí REINICIAR para confirmar<input ref={ref} value={txt} onChange={e => setTxt(e.target.value.toUpperCase())} /></label>
        <div className="a-btns">
          <button className="abtn danger" disabled={txt !== 'REINICIAR' || busy} onClick={async () => { await act({ accion: 'reiniciar', confirmar: 'REINICIAR', puntos: hayPuntos ? puntos : undefined }, 'Ceremonia reiniciada.'); setPaso(0); setTxt(''); }}>Reiniciar ahora</button>
          <button className="abtn" onClick={() => { setPaso(0); setTxt(''); }}>Cancelar</button>
        </div>
      </>}
    </div>
  );
}
