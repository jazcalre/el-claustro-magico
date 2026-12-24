// Sección «Copa de las Casas» para los profesores.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HOUSE, HouseId, Prof } from '../data';
import { shrinkImage } from '../store';
import { compressVideo } from '../video';
import { Crest, Icon } from '../ui/art';
import { Avatar } from '../ui/avatar';
import { Campo, CopaV, Datos, EntregaV, MisionV, SecretaV, copaPost, fetchCopa, fmtCorta, fmtDia, fmtFecha, subirArchivo } from './api';
import { CromosCard, CromosMision } from '../cromos/Mision';
import { Comentarios } from '../correo/Comentarios';
import { useFoco } from '../correo/api';
import { CopaDefs, Gem, HourglassRow, Lock, MinistrySeal, ORDEN, PruebaIcon, Skull } from './art';

const N2 = (n: number) => String(n).padStart(2, '0');
const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
export const PELIGRO = ['Inofensiva', 'Levemente traviesa', 'Impredecible', 'Altamente peligrosa', 'Amenaza ministerial'];
const ESTADO_TXT: Record<string, string> = { abierta: 'Participación abierta', cerrada: 'Entregas cerradas', votacion: 'Votación abierta', finalizada: 'Finalizada', bloqueada: 'Clasificada' };
/* Pill de estado personal: dice qué tiene que hacer cada profe (entregar, votar) o que ya lo hizo. */
function estadoMio(m: MisionV, compite: boolean): [string, string] {
  if (compite && m.estado === 'abierta') return m.mia ? ['hecho', '✓ Entregado'] : ['entregar', 'Entregar'];
  if (compite && m.estado === 'cerrada' && m.mia) return ['hecho', '✓ Entregado'];
  if (m.estado === 'votacion' && m.puedoVotar) return m.miVoto ? ['hecho', '✓ Votado'] : ['votar', '✦ Votar'];
  return [m.estado, ESTADO_TXT[m.estado]];
}
function PillMia({ m, compite }: { m: MisionV; compite: boolean }) {
  const [c, t] = estadoMio(m, compite);
  return <i className={'cpill ' + c}>{t}</i>;
}

/* ── Reloj del servidor: las cuentas regresivas no dependen de la hora del celular ── */
let OFFSET = 0;
export const serverNow = () => Date.now() + OFFSET;
export function useNow(every = 1000) {
  const [t, setT] = useState(serverNow());
  useEffect(() => { const i = setInterval(() => setT(serverNow()), every); return () => clearInterval(i); }, [every]);
  return t;
}

/** Cuenta regresiva: días, horas y minutos hasta una fecha real configurada, más la fecha exacta. */
export function Countdown({ to, label, post, sub, onEnd }: { to: string; label: string; post?: string; sub?: React.ReactNode; onEnd?: () => void }) {
  const now = useNow(1000);
  const ms = Math.max(0, Date.parse(to) - now);
  const ended = ms <= 0;
  const fired = useRef(false);
  useEffect(() => { if (ended && !fired.current) { fired.current = true; onEnd?.(); } }, [ended]);
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
  return (
    <div className={'cd' + (post ? ' big' : '')} role="timer" aria-label={`${label} ${d} días, ${h} horas y ${m} minutos ${post || ''}`}>
      <p className="cd-label">{label}</p>
      <div className="cd-boxes" aria-hidden="true">
        {d > 0 && <span><b>{d}</b><i>{d === 1 ? 'día' : 'días'}</i></span>}
        <span><b>{N2(h)}</b><i>horas</i></span>
        <span><b>{N2(m)}</b><i>min</i></span>
        {d === 0 && <span className="sec"><b>{N2(s)}</b><i>seg</i></span>}
      </div>
      {post && <p className="cd-post">{post}</p>}
      <p className="cd-date">{fmtFecha(to)}</p>
      {sub && <p className="cd-sub">{sub}</p>}
    </div>
  );
}

function Contador({ c }: { c: { hechas: number; total: number } }) {
  return (
    <div className="cnt">
      <p><b>{c.hechas} de {c.total}</b> profesores han completado la misión</p>
      <div className="cnt-bar" aria-hidden="true"><span style={{ width: `${(c.hechas / Math.max(1, c.total)) * 100}%` }} /></div>
      <div className="cnt-dots" aria-hidden="true">{Array.from({ length: c.total }, (_, i) => <i key={i} className={i < c.hechas ? 'on' : ''} />)}</div>
    </div>
  );
}

/* ── Pantalla principal ── */
export interface CopaProps { code?: string; me: Prof; profs: Prof[]; open?: string; setOpen: (v?: string) => void; notice: (t: string) => void; query?: string; preview?: boolean; onCromosVisto?: () => void; onRunas?: () => void; onTimos?: () => void }
export function Copa(props: CopaProps) {
  const { code, open, setOpen, query = '' } = props;
  const [v, setV] = useState<CopaV>();
  const [err, setErr] = useState('');
  const [rules, setRules] = useState(false);
  const load = async () => {
    try {
      const j = await fetchCopa(code, query);
      if (!query) OFFSET = Date.parse(j.now) - Date.now();
      else OFFSET = Date.parse(j.now) - Date.now();
      setV(j); setErr('');
    } catch (e: any) { setErr(e.message); }
  };
  useEffect(() => { load(); const i = setInterval(load, 60000); const vis = () => document.visibilityState === 'visible' && load(); document.addEventListener('visibilitychange', vis); return () => { clearInterval(i); document.removeEventListener('visibilitychange', vis); }; }, [query]);
  useEffect(() => { window.scrollTo(0, 0); }, [open]);

  if (!v) return <main className="copa"><CopaDefs /><div className="copa-head"><MinistrySeal /><h1>Copa de las Casas</h1></div>{err ? <p className="error" role="alert">{err}</p> : <p className="info">Consultando al Ministerio…</p>}{err && <button className="btn small ghost" onClick={load}>Reintentar</button>}</main>;
  const m = open && v.misiones.find(x => x.id === open);
  return (
    <main className="copa">
      <CopaDefs />
      {v.simulado && <p className="sim-badge">Vista previa simulada: {fmtCorta(v.now)}</p>}
      {open === 'secreta' && v.secreta ? <Secreta {...props} s={v.secreta} reload={load} />
        : open === 'cromos' && v.cromos ? <CromosMision c={v.cromos} code={code} preview={props.preview} onBack={() => setOpen(undefined)} onVisto={() => { setV(x => x?.cromos ? { ...x, cromos: { ...x.cromos, nueva: false } } : x); props.onCromosVisto?.(); }} />
        : m && m.estado !== 'bloqueada' ? <Mision {...props} v={v} m={m} reload={load} />
          : <CopaHome {...props} v={v} onRules={() => setRules(true)} />}
      {rules && <Reglamento onClose={() => setRules(false)} />}
    </main>
  );
}

function CopaHome({ v, me, profs, setOpen, onRules, onRunas, onTimos }: CopaProps & { v: CopaV; onRules: () => void }) {
  const yo = v.yo;
  const camp = v.campeon;
  return (
    <>
      <header className="copa-head">
        <MinistrySeal />
        <p className="copa-kicker">Ministerio de Magia · Dirección de Hogwarts</p>
        <h1>Copa de las Casas</h1>
        <p className="copa-season">Temporada 2026</p>
        <p className="copa-motto">Que prevalezca la excelencia mágica</p>
      </header>

      {v.granFinal && (
        <div className="decree" role="note">
          <p>Por orden del Ministerio, las puntuaciones de las cuatro casas han quedado bajo custodia de la Dirección. El destino de la Copa aún no está decidido. Los resultados serán revelados durante la ceremonia de premiación.</p>
        </div>
      )}
      {camp && (
        <div className="champ" style={{ ['--hc' as any]: HOUSE[camp.casas[0]].primary }}>
          <div className="champ-crests">{camp.casas.map(c => <Crest key={c} house={c} size={64} />)}</div>
          <p className="champ-k">{camp.empate ? 'Empate en la cima' : 'Campeones de la Copa de las Casas'}</p>
          <h2>{camp.casas.map(c => HOUSE[c].name).join(' y ')}</h2>
          <p>{camp.puntos} puntos · {camp.profes.map(id => profs.find(p => p.id === id)?.name).filter(Boolean).join(', ')}</p>
          <p className="champ-cup">Dignos del Cáliz de los Campeones</p>
        </div>
      )}

      <section className="hg-stage" aria-label="Relojes de arena de las casas">
        <HourglassRow casas={v.casas} covered={v.granFinal} mis={yo?.casa} />
        {!v.granFinal && v.casas && <p className="hg-note">Cada gema es un punto ganado por el profesorado de la casa.</p>}
      </section>

      <div className="copa-cards">
        <div className="reward">
          <Lock size={20} />
          <div><b>{v.proclamado ? 'El Cáliz de los Campeones' : 'Recompensa secreta'}</b><p>{v.proclamado ? 'La recompensa fue entregada a la casa campeona durante la ceremonia.' : 'El Ministerio custodia un premio para la casa vencedora. Se revelará en la ceremonia de premiación.'}</p></div>
        </div>
        <button className="btn small ghost rules-btn" onClick={onRules}>Reglamento oficial</button>
      </div>

      {yo && (
        <section className="mine-prog">
          {yo.compite ? <>
            <div className="mp-top">
              <span>Tu progreso en las misiones públicas</span>
              <b>{yo.progreso.hechas} de {yo.progreso.total}</b>
            </div>
            <div className="cnt-bar" aria-hidden="true"><span style={{ width: `${(yo.progreso.hechas / Math.max(1, yo.progreso.total)) * 100}%` }} /></div>
            {yo.puntos !== null && yo.casa && <p className="mp-pts"><Gem house={yo.casa} /> Aportaste <b>{yo.puntos}</b> {yo.puntos === 1 ? 'punto' : 'puntos'} a {HOUSE[yo.casa].name}</p>}
          </> : <p className="mp-hon">La Dirección participa de forma honorífica: prepara los ejemplos, comenta y acompaña, pero no suma puntos ni vota.</p>}
        </section>
      )}

      <section className="ms-list">
        <h2 className="sec-t">Misiones del Ministerio</h2>
        {v.cromos && <CromosCard c={v.cromos} onOpen={() => setOpen('cromos')} />}
        {v.misiones.map(m => m.estado === 'bloqueada'
          ? (
            <div key={m.id} className="ms-card locked" aria-label={`Misión ${N2(m.num)} clasificada`}>
              <span className="ms-num">{N2(m.num)}</span>
              <div><b>Misión clasificada</b><p>Se desclasifica el {fmtFecha(m.unlock_at)}</p></div>
              <Lock />
            </div>
          ) : (
            <button key={m.id} className={'ms-card ' + m.estado} onClick={() => setOpen(m.id)}>
              <span className="ms-num">{N2(m.num)}</span>
              <div>
                <b>{m.titulo}</b>
                <p>{m.departamento}</p>
                <p className="ms-state"><PillMia m={m} compite={!!v.yo?.compite} /></p>
              </div>
              <span className="chev" aria-hidden="true">›</span>
            </button>
          ))}
      </section>

      {v.secreta && (
        <section className="ms-list">
          <h2 className="sec-t">Operaciones confidenciales del Ministerio</h2>
          {v.secreta.estado === 'bloqueada'
            ? <div className="ms-card locked secret"><span className="ms-num">✶</span><div><b>Expediente sellado</b><p>Tu misión secreta se entrega el {fmtFecha(v.secreta.unlock_at)}</p></div><Lock /></div>
            : <button className="ms-card secret" onClick={() => setOpen('secreta')}><span className="ms-num">✶</span><div><b>{v.secreta.operacion}</b><p>Expediente confidencial a tu nombre · {v.secreta.puntos} puntos</p><p className="ms-state"><i className={'cpill ' + v.secreta.estado}>{SEC_TXT[v.secreta.estado]}</i></p></div><span className="chev">›</span></button>}
        </section>
      )}

      <section className="ms-list">
        <h2 className="sec-t">El Torneo de las Cuatro Casas</h2>
        <p className="sec-sub">Pruebas presenciales · 25 de diciembre</p>
        {v.presenciales.map(p => (
          <div key={p.id} className={'ms-card pres ' + p.estado}>
            <span className="ms-ico"><PruebaIcon name={p.icono} /></span>
            <div>
              <b>Prueba {ROMAN[p.num - 1]} · {p.titulo}</b>
              {p.clasificada ? <p>La Dirección la habilitará durante la fiesta</p> : p.estado === 'bloqueada' ? <p>Se desbloquea el 25 de diciembre</p> : <><p>{p.descripcion}</p><p className="ms-state">{p.runas || p.timos || p.quidditch ? `${p.maximo} puntos para la casa ganadora` : `Hasta ${p.maximo} puntos por casa`}</p></>}
              {p.runas && onRunas && <button className="btn small primary" onClick={onRunas}>Abrir la misión</button>}
              {p.quidditch && !v.simulado && <a className="btn small primary" href="/quidditch">Entrar al torneo</a>}
              {p.timos && onTimos && <button className="btn small primary" onClick={onTimos}>Abrir el examen</button>}
              {p.puntos && <p className="pres-pts">{ORDEN.map(h => <span key={h}><Gem house={h} size={12} /> {p.puntos![h] ?? '–'}</span>)}</p>}
            </div>
            {p.estado === 'bloqueada' && <Lock />}
          </div>
        ))}
      </section>

      {yo?.historial && yo.historial.length > 0 && (
        <details className="hist">
          <summary>Tus puntos, movimiento por movimiento</summary>
          <ul>{yo.historial.slice().reverse().map((h, i) => <li key={i}><span>{h.detalle}<small>{fmtCorta(h.t)}</small></span><b>{h.puntos > 0 ? '+' : ''}{h.puntos}</b></li>)}</ul>
        </details>
      )}
      <p className="proto-note center">Horarios de Argentina · Inauguración {fmtDia(v.inicio_at)}</p>
    </>
  );
}
const SEC_TXT: Record<string, string> = { pendiente: 'Pendiente', enviada: 'Enviada · en revisión', aprobada: 'Aprobada', rechazada: 'Con observaciones' };

export function Reglamento({ onClose }: { onClose: () => void }) {
  return (
    <div className="sheet-modal" role="dialog" aria-label="Reglamento oficial">
      <div className="sm-in rules">
        <div className="sm-bar"><span /><strong>Reglamento oficial</strong><button className="link" onClick={onClose}>Cerrar</button></div>
        <div className="rules-body">
          <MinistrySeal size={46} />
          <h3>Sistema de puntuación</h3>
          <table><tbody>
            <tr><td>Completar una misión pública</td><td>10</td></tr>
            <tr><td>Participar en una votación</td><td>5</td></tr>
            <tr><td>Cada voto recibido</td><td>2</td></tr>
            <tr><td>Ganar una votación</td><td>5</td></tr>
            <tr><td>Completar la misión secreta individual</td><td>20</td></tr>
          </tbody></table>
          <p>Los puntos de cada profesor se suman a su casa.</p>
          <h3>Normas del Ministerio</h3>
          <ul>
            <li>Una entrega por profesor en cada misión. Se puede editar hasta el cierre, sin sumar puntos de nuevo.</li>
            <li>Un voto por profesor en cada misión, anónimo, y se puede cambiar hasta el cierre de la votación.</li>
            <li>No se puede votar la propia entrega, a la propia casa ni las publicaciones de la Dirección.</li>
            <li>Se puede votar aunque no se haya entregado.</li>
            <li>Si hay empate con al menos un voto, todas las entregas ganadoras suman 5 puntos. Sin votos válidos, no hay ganador.</li>
            <li>Los me gusta, los comentarios y las publicaciones del Diario no suman puntos.</li>
            <li>Las entregas quedan bajo custodia hasta que abre la votación: nadie las ve antes.</li>
            <li>La Dirección participa de forma honorífica: sus ejemplos no compiten.</li>
            <li>El 25 de diciembre las puntuaciones quedan bajo custodia hasta la ceremonia de premiación, y se suman las tres pruebas presenciales (hasta 30 puntos por casa).</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ── Detalle de una misión ── */
type Tab = 'consigna' | 'entrega' | 'galeria';
function Mision({ v, m, me, profs, code, setOpen, notice, reload, preview }: CopaProps & { v: CopaV; m: MisionV; reload: () => void }) {
  const [tab, setTab] = useState<Tab>(m.estado === 'votacion' || m.estado === 'finalizada' ? 'galeria' : 'consigna');
  const [gems, setGems] = useState<number>();
  const compite = !!v.yo?.compite;
  return (
    <div className="mision">
      <button className="link back" onClick={() => setOpen(undefined)}>Copa de las Casas</button>
      <header className="mi-head">
        <p className="mi-dep">{m.departamento}</p>
        <p className="mi-num">Misión {N2(m.num)}</p>
        <h1>{m.titulo}</h1>
        <PillMia m={m} compite={compite} />
      </header>
      <Tiempos m={m} reload={reload} />
      {m.contador && m.estado !== 'finalizada' && <Contador c={m.contador} />}
      <nav className="mi-tabs" role="tablist">
        {([['consigna', 'Consigna'], ['entrega', 'Mi entrega'], ['galeria', m.galeria || 'Galería']] as [Tab, string][]).map(([k, l]) =>
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </nav>
      {tab === 'consigna' && (
        <section className="mi-body">
          {m.comunicado && <div className="comunicado"><MinistrySeal size={40} /><p className="cm-from">Comunicado oficial · {m.departamento}</p><p>{m.comunicado}</p></div>}
          <div className="consigna">{(m.consigna || '').split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}{m.nota && <p className="nota">{m.nota}</p>}</div>
          <ul className="fechas">
            <li><span>Participación</span><b>{fmtCorta(m.unlock_at)} – {fmtCorta(m.close_at!)}</b></li>
            <li><span>Votación</span><b>{fmtCorta(m.vote_open_at!)} – {fmtCorta(m.vote_close_at!)}</b></li>
            <li><span>Resultados</span><b>Al cerrar la votación</b></li>
          </ul>
          <div className="recompensa">
            <p><b>+{m.puntos?.entrega}</b> por completar la misión</p>
            <p><b>+{m.puntos?.voto}</b> por votar · <b>+{m.puntos?.recibido}</b> por voto recibido · <b>+{m.puntos?.gana}</b> a la ganadora</p>
          </div>
          {m.estado === 'abierta' && compite && <button className="btn cta-gold wide" onClick={() => setTab('entrega')}>{m.mia ? 'Ver o editar mi entrega' : 'Comenzar misión'}</button>}
          {m.ejemplo && <><h3 className="sec-t sm">Ejemplo de la Dirección</h3><Ficha m={m} e={{ ...m.ejemplo, autor: m.ejemplo.autor || '' }} profs={profs} ejemplo /></>}
        </section>
      )}
      {tab === 'entrega' && (
        <section className="mi-body">
          {!compite ? <p className="info">La Dirección participa de forma honorífica. Los ejemplos se preparan desde el administrador.</p>
            : m.estado === 'abierta' ? <MiEntrega m={m} me={me} profs={profs} code={code} preview={preview} onDone={async (nueva, pts) => { if (nueva) setGems(pts); else notice('Entrega actualizada. Podés editarla hasta el cierre.'); await reload(); }} />
              : m.mia ? <><p className="info">{m.estado === 'cerrada' ? 'Las entregas ya cerraron. Así quedó la tuya:' : 'Tu entrega:'}</p><Ficha m={m} e={{ ...m.mia, autor: me.id }} profs={profs} /></>
                : <p className="info">No entregaste esta misión.</p>}
        </section>
      )}
      {tab === 'galeria' && <Galeria v={v} m={m} me={me} profs={profs} code={code} notice={notice} reload={reload} preview={preview} />}
      {gems !== undefined && v.yo?.casa && <GemBurst house={v.yo.casa} pts={gems} onDone={() => { setGems(undefined); setTab('consigna'); }} />}
    </div>
  );
}

function Tiempos({ m, reload }: { m: MisionV; reload: () => void }) {
  const end = () => setTimeout(reload, 1500);
  if (m.estado === 'abierta') return <Countdown to={m.close_at!} label="Tenés" post="para participar" onEnd={end} sub={<>La votación comenzará el {fmtFecha(m.vote_open_at!)}</>} />;
  if (m.estado === 'cerrada') return <Countdown to={m.vote_open_at!} label="Faltan" post="para que se revelen las entregas" onEnd={end} sub="Cuando abra la votación se revelan todas a la vez." />;
  if (m.estado === 'votacion') return <Countdown to={m.vote_close_at!} label="Tenés" post="para votar o cambiar tu voto" onEnd={end} sub="Después se calculan los resultados." />;
  return <div className="cd done"><p className="cd-label">Votación finalizada</p><p className="cd-date">{fmtFecha(m.vote_close_at!)}</p></div>;
}

function GemBurst({ house, pts, onDone }: { house: HouseId; pts: number; onDone: () => void }) {
  useEffect(() => { const t = setTimeout(onDone, 3200); return () => clearTimeout(t); }, []);
  return (
    <div className="gem-burst" role="status" onClick={onDone}>
      <div className="gb-gems" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <span key={i} style={{ ['--i' as any]: i }}><Gem house={house} size={22} /></span>)}</div>
      <div className="gb-card"><b>+{pts}</b><p>¡Misión completada! Obtuviste {pts} puntos para {HOUSE[house].name}.</p></div>
    </div>
  );
}

/* ── Ficha temática de una entrega ── */
type FichaE = { id?: string; autor: string; datos: Datos; votos?: number; gana?: boolean };
export function Ficha({ m, e, profs, ejemplo = false, foot }: { m: { estilo?: string; campos?: Campo[]; num?: number }; e: FichaE; profs: Prof[]; ejemplo?: boolean; foot?: React.ReactNode }) {
  const campos = m.campos || [];
  const autor = profs.find(p => p.id === e.autor);
  const d = e.datos || {};
  const img = campos.find(c => (c.tipo === 'imagen' || c.tipo === 'video') && d[c.id]?.src);
  const tit = campos.find(c => c.tipo === 'texto' && d[c.id]);
  const used = new Set([img?.id, tit?.id]);
  const estilo = m.estilo || 'generico';
  const val = (c: Campo) => c.tipo === 'profesor' ? profs.find(p => p.id === d[c.id])?.name || '—' : c.tipo === 'numero' ? Number(d[c.id]).toLocaleString('es-AR') : String(d[c.id]);
  const special = (c: Campo) => {
    if (estilo === 'mercado' && c.tipo === 'numero') return <p key={c.id} className="price"><span className="coin" aria-hidden="true">G</span><b>{val(c)}</b> galeones</p>;
    if (c.tipo === 'opciones' && /peligro/i.test(c.id + c.etiqueta)) {
      const lvl = (c.opciones || PELIGRO).indexOf(d[c.id]) + 1;
      return <div key={c.id} className="f-danger"><span className="fl">{c.etiqueta}</span><span className="skulls" aria-label={`${d[c.id]} (${lvl} de 5)`}>{[1, 2, 3, 4, 5].map(i => <Skull key={i} on={i <= lvl} />)}</span><b>{d[c.id]}</b></div>;
    }
    if (estilo === 'profeta' && c.tipo === 'profesor') return <p key={c.id} className="byline">Protagonista: <b>{val(c)}</b></p>;
    if (c.tipo === 'opciones') return <p key={c.id} className="tag-line"><i className="tag">{val(c)}</i></p>;
    return null;
  };
  const rest = campos.filter(c => !used.has(c.id) && d[c.id] !== undefined && d[c.id] !== '' && c.tipo !== 'imagen' && c.tipo !== 'video');
  const media = img && d[img.id];
  return (
    <article id={e.id ? 'obj-' + e.id : undefined} className={`ficha f-${estilo}` + (e.gana ? ' winner' : '') + (ejemplo ? ' ejemplo' : '')}>
      {estilo === 'profeta' && <div className="masthead"><span>EL PROFETA</span><small>Edición extraordinaria · Diciembre de 2026</small></div>}
      {ejemplo && <p className="ej-badge"><b>Ejemplo de la Dirección</b><span>Publicación honorífica · Fuera de competencia</span></p>}
      {e.gana && <p className="win-badge">Entrega ganadora</p>}
      {estilo === 'profeta' && tit && <h3 className="headline">{d[tit.id]}</h3>}
      {media && (media.type === 'video' ? <video className="f-media" src={media.src} controls playsInline /> : <img className="f-media" src={media.src} alt={tit ? String(d[tit.id]) : 'Imagen de la entrega'} loading="lazy" />)}
      <div className="f-body">
        {estilo !== 'profeta' && tit && <h3 className="f-title">{d[tit.id]}</h3>}
        {rest.map(c => special(c) || (
          <div key={c.id} className={'f-field' + (c.tipo === 'largo' ? ' long' : '')}><span className="fl">{c.etiqueta}</span><p>{val(c)}</p></div>
        ))}
      </div>
      <footer className="f-author">
        <AvatarSafe p={autor} />
        <span className="fa-name"><b>{autor?.name || 'Profesor'}</b><small>{autor?.label}{autor?.houseRevealed && autor.house ? ` · ${HOUSE[autor.house].name}` : ''}</small></span>
        {e.votos !== undefined && <span className="votes"><b>{e.votos}</b> {e.votos === 1 ? 'voto' : 'votos'}</span>}
      </footer>
      {foot}
    </article>
  );
}
const AvatarSafe = ({ p }: { p?: Prof }) => <Avatar p={p} size={34} />;

/* ── Galería ── */
function Galeria({ v, m, me, profs, code, notice, reload, preview }: { v: CopaV; m: MisionV; me: Prof; profs: Prof[]; code?: string; notice: (t: string) => void; reload: () => void; preview?: boolean }) {
  const [busy, setBusy] = useState<string>();
  const reveladas = m.estado === 'votacion' || m.estado === 'finalizada';
  const lista = useMemo(() => {
    const l = [...(m.entregas || [])];
    if (m.estado === 'finalizada' && l.some(e => e.votos !== undefined)) return l.sort((a, b) => (b.votos! - a.votos!) || (Number(!!b.gana) - Number(!!a.gana)));
    // orden aleatorio estable para cada profesor (nadie queda siempre primero)
    const h = (s: string) => [...(s + me.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    return l.sort((a, b) => h(a.id) - h(b.id));
  }, [m.entregas, m.estado, me.id]);
  const act = async (body: any, ok?: string) => {
    if (preview) return notice('Vista previa: no se guarda nada.');
    setBusy(body.entrega || body.objetivo);
    try { await copaPost(code, { mision: m.id, ...body }); if (ok) notice(ok); await reload(); } catch (e: any) { notice(e.message); }
    setBusy(undefined);
  };
  const votada = lista.find(e => e.id === m.miVoto);
  const social = (obj: { id: string; likes: string[]; comentarios: any[] }) => reveladas ? <Social obj={obj} me={me} profs={profs} busy={busy === obj.id} onLike={() => act({ accion: 'like', objetivo: obj.id })} onComment={(t, re) => act({ accion: 'comentar', objetivo: obj.id, texto: t, ...(re ? { responde_a: re } : {}) })} /> : null;
  return (
    <section className="mi-body gal">
      <h2 className="gal-t">{m.galeria}</h2>
      {m.estado === 'votacion' && (
        <div className="vote-q">
          <p className="vq">{m.pregunta}</p>
          {m.puedoVotar
            ? <p className="vq-st">{votada ? <>Ya otorgaste tu voto mágico a «{tituloDe(m, votada)}». Podés cambiarlo hasta el {fmtFecha(m.vote_close_at!)}.</> : <>Todavía no usaste tu voto mágico. Tenés tiempo hasta el {fmtFecha(m.vote_close_at!)}.</>}</p>
            : <p className="vq-st">La Dirección no vota: puede dar me gusta y comentar.</p>}
        </div>
      )}
      {m.estado === 'finalizada' && v.granFinal && <p className="info">Archivo de la misión. Los resultados están bajo custodia de la Dirección hasta la ceremonia.</p>}
      {m.estado === 'finalizada' && !v.granFinal && m.misPuntos !== undefined && v.yo?.compite && <p className="my-pts">Sumaste <b>{m.misPuntos}</b> puntos en esta misión.</p>}
      {m.ejemplo && <Ficha m={m} e={{ ...m.ejemplo, autor: m.ejemplo.autor || '' }} profs={profs} ejemplo foot={social(m.ejemplo)} />}
      {!reveladas && (
        <div className="custody">
          <Lock size={30} />
          <p><b>Entregas bajo custodia.</b> El Ministerio mantiene las creaciones del profesorado en secreto hasta la apertura de la votación.</p>
          <p className="cd-sub">Se revelarán el {fmtFecha(m.vote_open_at!)}</p>
        </div>
      )}
      {reveladas && lista.length === 0 && <p className="info">Nadie entregó esta misión.</p>}
      {lista.map(e => (
        <Ficha key={e.id} m={m} e={e} profs={profs} foot={<>
          {m.estado === 'votacion' && (e.puedoVotar
            ? <button className={'btn vote-btn' + (m.miVoto === e.id ? ' chosen' : ' primary')} disabled={!!busy || m.miVoto === e.id} onClick={() => act({ accion: 'votar', entrega: e.id }, m.miVoto ? 'Cambiaste tu voto mágico.' : '¡Voto mágico otorgado! +5 puntos por participar.')}>
              {m.miVoto === e.id ? 'Tu voto mágico' : busy === e.id ? 'Otorgando…' : 'Otorgar voto mágico'}</button>
            : v.yo?.compite && <p className="no-vote">{e.autor === me.id ? 'Tu entrega' : 'Tu casa · no se puede votar'}</p>)}
          {social(e)}
        </>} />
      ))}
    </section>
  );
}
const tituloDe = (m: MisionV, e: EntregaV) => { const c = m.campos?.find(x => x.tipo === 'texto'); return c ? e.datos[c.id] : 'la entrega elegida'; };

function Social({ obj, me, profs, busy, onLike, onComment }: { obj: { id: string; likes: string[]; comentarios: { id?: string; by: string; text: string; re?: string }[] }; me: Prof; profs: Prof[]; busy: boolean; onLike: () => void; onComment: (t: string, re?: string) => void }) {
  const liked = obj.likes.includes(me.id);
  const [open, setOpen] = useState(false);
  const foco = useFoco();
  useEffect(() => { if (foco?.obj === obj.id && foco.cmt) setOpen(true); }, [foco?.n]);
  return (
    <div className="f-social">
      <div className="post-act">
        <button className={'icon-btn' + (liked ? ' liked' : '')} aria-pressed={liked} aria-label="Me gusta" disabled={busy} onClick={onLike}><Icon name="heart" /></button>
        <span className="lk">{obj.likes.length || ''}</span>
        <button className="icon-btn" aria-label="Comentar" onClick={() => setOpen(o => !o)}><Icon name="comment" /></button>
        <span className="lk">{obj.comentarios.length || ''}</span>
      </div>
      {open && <Comentarios items={obj.comentarios} profs={profs} me={me} size={26} onSend={onComment} />}
    </div>
  );
}

/* ── Formulario dinámico (entregas, ejemplos y misiones secretas) ── */
type Local = { blob: Blob; url: string; type: 'image' | 'video'; original?: Blob };
export function FormularioMision({ campos, inicial, profs, upload, send, submitLabel, disabled }: { campos: Campo[]; inicial?: Datos | null; profs: Prof[]; upload: (b: Blob, original?: Blob) => Promise<any>; send: (datos: Datos) => Promise<void>; submitLabel: string; disabled?: boolean }) {
  const [vals, setVals] = useState<Datos>(() => {
    const o: Datos = {};
    campos.forEach(c => { const v = inicial?.[c.id]; if (v !== undefined) o[c.id] = (c.tipo === 'imagen' || c.tipo === 'video') ? { existing: v } : v; });
    return o;
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const set = (k: string, v: any) => setVals(x => ({ ...x, [k]: v }));
  const pick = async (c: Campo, f?: File) => {
    if (!f) return;
    setErr('');
    if (c.tipo === 'video') {
      const url = URL.createObjectURL(f);
      const dur = await new Promise<number>(r => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => r(v.duration); v.onerror = () => r(NaN); setTimeout(() => r(NaN), 8000); v.src = url; });
      if (dur > 15.5) { URL.revokeObjectURL(url); return setErr(`El video dura ${Math.round(dur)} s. El máximo es de 15 segundos.`); }
      let blob: Blob = f;
      if (f.size > 48e6) { setBusy('Achicando el video… (tarda lo que dura el video)'); blob = await compressVideo(f); setBusy(''); if (blob.size > 48e6) return setErr('El video es demasiado pesado. Probá grabarlo más corto.'); }
      return set(c.id, { local: { blob, url: URL.createObjectURL(blob), type: 'video' } as Local });
    }
    if (f.type === 'image/gif' || /\.gif$/i.test(f.name)) {
      // Los GIF se suben tal cual para conservar la animación.
      if (f.size > 15e6) return setErr('El GIF es demasiado pesado (máximo 15 MB).');
      const blob = f.type === 'image/gif' ? f : new Blob([f], { type: 'image/gif' });
      return set(c.id, { local: { blob, url: URL.createObjectURL(blob), type: 'image' } as Local });
    }
    try {
      setBusy('Preparando la imagen…');
      const dataUrl = await shrinkImage(f, 1280);
      const blob = await (await fetch(dataUrl)).blob();
      set(c.id, { local: { blob, url: dataUrl, type: 'image', original: f } as Local });
    } catch (e: any) { setErr(e.message || 'No se pudo leer la imagen.'); }
    setBusy('');
  };
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault(); setErr('');
    for (const c of campos) {
      const v = vals[c.id];
      const vacio = v === undefined || v === null || (typeof v === 'string' && !v.trim());
      if (c.requerido && vacio) return setErr(`Falta completar: ${c.etiqueta}.`);
      if (c.tipo === 'numero' && !vacio && !(Number(String(v).replace(',', '.')) > 0)) return setErr(`${c.etiqueta}: tiene que ser un número mayor que cero.`);
    }
    setBusy('Enviando al Ministerio…');
    try {
      const out: Datos = {};
      for (const c of campos) {
        const v = vals[c.id];
        if (v === undefined || v === null || v === '') continue;
        if (c.tipo === 'imagen' || c.tipo === 'video') {
          if (v.local) { setBusy(c.tipo === 'video' ? 'Subiendo el video…' : 'Subiendo la imagen…'); out[c.id] = await upload(v.local.blob, v.local.original); }
          else if (v.existing) out[c.id] = { conservar: true };
        } else if (c.tipo === 'numero') out[c.id] = Number(String(v).replace(',', '.'));
        else out[c.id] = typeof v === 'string' ? v.trim() : v;
      }
      setBusy('Enviando al Ministerio…');
      await send(out);
    } catch (e: any) { setErr(e.message); }
    setBusy('');
  };
  return (
    <form className="mform" onSubmit={submit} noValidate>
      {campos.map(c => {
        const v = vals[c.id];
        const id = 'f-' + c.id;
        const lab = <label htmlFor={id} className="mf-l">{c.etiqueta}{c.requerido ? <i aria-hidden="true"> *</i> : <small> (opcional)</small>}</label>;
        if (c.tipo === 'texto') return <div key={c.id} className="mf">{lab}<input id={id} value={v || ''} maxLength={160} onChange={e => set(c.id, e.target.value)} disabled={disabled} /></div>;
        if (c.tipo === 'largo') return <div key={c.id} className="mf">{lab}<textarea id={id} value={v || ''} maxLength={2000} rows={4} onChange={e => set(c.id, e.target.value)} disabled={disabled} /></div>;
        if (c.tipo === 'numero') return <div key={c.id} className="mf">{lab}<input id={id} type="number" inputMode="decimal" min="0" step="any" value={v ?? ''} onChange={e => set(c.id, e.target.value)} disabled={disabled} /></div>;
        if (c.tipo === 'profesor') return <div key={c.id} className="mf">{lab}<select id={id} value={v || ''} onChange={e => set(c.id, e.target.value)} disabled={disabled}><option value="">Elegí un integrante del Claustro…</option>{profs.map(p => <option key={p.id} value={p.id}>{p.name || p.label}</option>)}</select></div>;
        if (c.tipo === 'opciones') {
          const peligro = /peligro/i.test(c.id + c.etiqueta);
          return (
            <fieldset key={c.id} className={'mf chips' + (peligro ? ' peligro' : '')}><legend className="mf-l">{c.etiqueta}{c.requerido ? <i aria-hidden="true"> *</i> : <small> (opcional)</small>}</legend>
              {(c.opciones || []).map((o, i) => (
                <label key={o} className={'chip' + (v === o ? ' on' : '')}><input type="radio" name={id} checked={v === o} onChange={() => set(c.id, o)} disabled={disabled} />
                  {peligro && <span className="skulls" aria-hidden="true">{[1, 2, 3, 4, 5].map(k => <Skull key={k} on={k <= i + 1} />)}</span>}<span>{o}</span></label>
              ))}
            </fieldset>
          );
        }
        const prev: string | undefined = v?.local?.url || v?.existing?.src;
        return (
          <div key={c.id} className="mf">{lab}
            {prev && (c.tipo === 'video' ? <video className="mf-prev" src={prev} controls playsInline /> : <img className="mf-prev" src={prev} alt="" />)}
            <div className="mf-files">
              <label className="btn small ghost">{c.tipo === 'video' ? 'Grabar video' : 'Sacar foto'}<input type="file" accept={c.tipo === 'video' ? 'video/*' : 'image/*'} capture="environment" hidden onChange={e => { pick(c, e.target.files?.[0]); e.target.value = ''; }} disabled={disabled} /></label>
              <label className="btn small ghost">{c.tipo === 'video' ? 'Elegir video' : 'Elegir de la galería'}<input type="file" accept={c.tipo === 'video' ? 'video/*' : 'image/*'} hidden onChange={e => { pick(c, e.target.files?.[0]); e.target.value = ''; }} disabled={disabled} /></label>
              {prev && !c.requerido && <button type="button" className="link muted" onClick={() => set(c.id, null)}>Quitar</button>}
            </div>
            <p className="mf-help">{c.tipo === 'video' ? 'Hasta 15 segundos.' : 'Foto o GIF animado.'}</p>
          </div>
        );
      })}
      {busy && <p className="info" role="status">{busy}</p>}
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn primary wide" disabled={!!busy || disabled}>{submitLabel}</button>
    </form>
  );
}


function MiEntrega({ m, me, profs, code, preview, onDone }: { m: MisionV; me: Prof; profs: Prof[]; code?: string; preview?: boolean; onDone: (nueva: boolean, pts: number) => void }) {
  const [edit, setEdit] = useState(!m.mia);
  const upload = async (b: Blob, o?: Blob) => { if (preview) throw new Error('Vista previa: no se guarda nada.'); return subirArchivo(code, b, { mision: m.id }, o); };
  const send = async (datos: Datos) => {
    if (preview) throw new Error('Vista previa: no se guarda nada.');
    const r = await copaPost(code, { accion: 'entregar', mision: m.id, datos });
    setEdit(false); onDone(!!r.nueva, r.puntos || 0);
  };
  if (m.mia && !edit) return (
    <>
      <p className="ok-line">Tu entrega quedó registrada. Podés editarla hasta el {fmtFecha(m.close_at!)}.</p>
      <Ficha m={m} e={{ ...m.mia, autor: me.id }} profs={profs} />
      <button className="btn ghost wide" onClick={() => setEdit(true)}>Editar mi entrega</button>
    </>
  );
  return (
    <>
      {m.mia && <button className="link back" onClick={() => setEdit(false)}>Volver a mi entrega</button>}
      <p className="mf-intro">Completá la ficha de tu misión. Nadie la verá hasta que abra la votación.</p>
      <FormularioMision campos={m.campos || []} inicial={m.mia?.datos} profs={profs} upload={upload} send={send} submitLabel={m.mia ? 'Guardar cambios' : 'Entregar misión'} />
    </>
  );
}

/* ── Expediente de la misión secreta ── */
function Secreta({ s, me, profs, code, setOpen, notice, reload, preview }: CopaProps & { s: SecretaV; reload: () => void }) {
  const [edit, setEdit] = useState(!s.datos || s.estado === 'rechazada');
  const upload = async (b: Blob, o?: Blob) => { if (preview) throw new Error('Vista previa: no se guarda nada.'); return subirArchivo(code, b, { destino: 'secreta' }, o); };
  const send = async (datos: Datos) => {
    if (preview) throw new Error('Vista previa: no se guarda nada.');
    await copaPost(code, { accion: 'secreta_entregar', datos });
    notice('Expediente enviado a la Dirección para su revisión.'); setEdit(false); await reload();
  };
  return (
    <div className="mision">
      <button className="link back" onClick={() => setOpen(undefined)}>Copa de las Casas</button>
      <article className="expediente">
        <span className="stamp-conf" aria-hidden="true">Confidencial</span>
        <p className="ex-k">Ministerio de Magia · Operaciones confidenciales</p>
        <h1>{s.operacion}</h1>
        <dl>
          <div><dt>Destinatario</dt><dd>{me.name}</dd></div>
          <div><dt>Cátedra</dt><dd>{me.label}</dd></div>
          <div><dt>Recompensa</dt><dd>{s.puntos} puntos para {me.house ? HOUSE[me.house].name : 'tu casa'}</dd></div>
          <div><dt>Estado</dt><dd><i className={'cpill ' + s.estado}>{SEC_TXT[s.estado]}</i></dd></div>
        </dl>
        <div className="ex-consigna"><p className="fl">Consigna</p><p>{s.consigna}</p></div>
        {s.abierta && s.close_at && <Countdown to={s.close_at} label="Tenés" post="para completar tu operación" onEnd={() => setTimeout(reload, 1500)} />}
        {!s.abierta && s.close_at && <p className="info">El plazo cerró el {fmtFecha(s.close_at)}.</p>}
        {s.estado === 'rechazada' && s.nota && <p className="ex-nota"><b>Observación de la Dirección:</b> {s.nota}</p>}
        {s.estado === 'aprobada' && <p className="ok-line">La Dirección aprobó tu operación. Los {s.puntos} puntos ya están en el reloj de tu casa.</p>}
        {s.datos && !edit && (
          <div className="ex-entrega">
            <p className="fl">Tu informe</p>
            <Ficha m={{ campos: s.campos, estilo: 'generico' }} e={{ autor: me.id, datos: s.datos }} profs={profs} />
            {s.abierta && s.estado !== 'aprobada' && <button className="btn ghost wide" onClick={() => setEdit(true)}>Editar informe</button>}
          </div>
        )}
        {edit && s.abierta && s.estado !== 'aprobada' && <FormularioMision campos={s.campos || []} inicial={s.datos} profs={profs} upload={upload} send={send} submitLabel="Enviar a la Dirección" />}
        <p className="proto-note">Solo vos y la Dirección pueden ver este expediente. No se publica en el Diario ni en ninguna galería.</p>
      </article>
    </div>
  );
}
