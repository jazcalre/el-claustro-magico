import React, { useEffect, useState } from 'react';
import { adminFetch, adminSignIn, adminSignOut, applyPhotos, deletePhoto, deletePost, fetchDiary, googleCall, downloadFrom, fetchPhotos, isAdmin, mergeProfs, queueAdminUpdate, REMOTE, uploadPhoto } from '../remote';
import { DEFAULT_FOCUS, FRAME_NAMES, HAT_ANSWERS, HOUSE, HouseId, LABELS, Post, Prof, SIL_NAMES, Status } from '../data';
import { shrinkImage, State } from '../store';
import { Avatar, ProfFrame } from '../ui/avatar';
import { saveBlob, tvCopy, tvSource } from '../tv';
import { AdminCopa } from '../copa/AdminCopa';
import { AdminBuho } from '../buho/AdminBuho';
import { AdminLegado } from '../legado/AdminLegado';
import { AdminCromos } from '../cromos/AdminCromos';
import { AdminRunas } from '../runas/AdminRunas';
import { AdminTimos } from '../timos/AdminTimos';
import { AdminQuidditch } from '../quidditch/AdminQuidditch';
import { AdminDefensa } from '../defensa/AdminDefensa';

type T = 'perfiles' | 'fotos' | 'carga' | 'diario' | 'exportar' | 'copa' | 'buho' | 'legado' | 'defensa' | 'cromos' | 'runas' | 'timos' | 'quidditch';
const ST: Record<Status, string> = { pendiente: 'Pendiente', confirmado: 'Confirmado', rechazado: 'No asistirá' };
const HOUSE_BY_NAME: Record<string, HouseId> = { gryffindor: 'gryffindor', slytherin: 'slytherin', ravenclaw: 'ravenclaw', hufflepuff: 'hufflepuff' };
const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

export function Admin({ s, set, onExit, initialTab }: { s: State; set: (f: (s: State) => State) => void; onExit: () => void; initialTab?: 'ceremonia' }) {
  const [ok, setOk] = useState(false);
  const [pw, setPw] = useState('');
  const [bad, setBad] = useState(false);
  const [tab, setTab] = useState<T>(initialTab ? 'copa' : 'perfiles');
  const [del, setDel] = useState<string>();
  const [open, setOpen] = useState<string>();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(REMOTE);
  const [save, setSave] = useState<{ ok: boolean; t: string }>();
  const upd = (id: string, p: Partial<Prof>) => {
    set(st => ({ ...st, profs: st.profs.map(x => (x.id === id ? { ...x, ...p } : x)) }));
    if (REMOTE) { setSave({ ok: true, t: 'Guardando…' }); queueAdminUpdate(id, p, err => setSave(err ? { ok: false, t: err } : { ok: true, t: 'Cambios guardados en el Claustro.' })); }
  };
  const load = async () => {
    try { const rows = await adminFetch(); set(st => ({ ...st, profs: mergeProfs(st.profs, rows) })); setOk(true); await loadPhotos(); await loadDiary(); }
    catch (e: any) { setBad(true); setSave({ ok: false, t: e.message }); }
  };
  useEffect(() => { if (REMOTE) isAdmin().then(a => (a ? load() : undefined)).finally(() => setBusy(false)); }, []);
  const login = async () => {
    setBusy(true); setBad(false);
    try { await adminSignIn(email.trim(), pw); await load(); }
    catch (e: any) { setBad(true); setSave({ ok: false, t: e.message }); }
    finally { setBusy(false); }
  };
  const loadDiary = async () => {
    try { const { posts } = await fetchDiary(); set(st => ({ ...st, posts })); }
    catch (e: any) { setSave({ ok: false, t: e.message }); }
  };
  const removePost = async (id: string) => {
    if (!REMOTE) return set(st => ({ ...st, posts: st.posts.filter(x => x.id !== id) }));
    try { await deletePost(id); set(st => ({ ...st, posts: st.posts.filter(x => x.id !== id) })); setSave({ ok: true, t: 'Publicación eliminada (también del álbum de Google Fotos, si estaba).' }); }
    catch (e: any) { setSave({ ok: false, t: e.message }); }
  };
  const loadPhotos = async () => {
    try { const { fotos } = await fetchPhotos(); set(st => ({ ...st, profs: applyPhotos(st.profs, fotos) })); }
    catch (e: any) { setSave({ ok: false, t: e.message }); }
  };
  const putCromo = async (p: Prof, file: File) => {
    let img: string;
    if (file.type === 'image/gif') {
      // Cromo animado: se sube tal cual para conservar la animación (hasta 3 MB por el límite del servidor).
      if (file.size > 3e6) return setSave({ ok: false, t: 'El GIF pesa más de 3 MB. Probá achicarlo (por ejemplo en ezgif.com) y volvé a cargarlo.' });
      img = await new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(new Error('No se pudo leer el GIF.')); r.readAsDataURL(file); });
    } else img = await shrinkImage(file, 900);
    if (!REMOTE) return upd(p.id, { portrait: img, cromoFocus: p.cromoFocus || DEFAULT_FOCUS });
    setSave({ ok: true, t: 'Subiendo cromo…' });
    try {
      await uploadPhoto('cromo', p.id, img);
      if (!p.cromoFocus) upd(p.id, { cromoFocus: DEFAULT_FOCUS });
      await loadPhotos(); setSave({ ok: true, t: `Cromo de ${p.name} guardado en el archivo privado.` });
    } catch (e: any) { setSave({ ok: false, t: e.message }); }
  };
  const dropCromo = async (p: Prof) => {
    if (!REMOTE) return upd(p.id, { portrait: undefined, avatar: 'selfie' });
    try { await deletePhoto('cromo', p.id); set(st => ({ ...st, profs: st.profs.map(x => x.id === p.id ? { ...x, portrait: undefined, avatar: 'selfie' } : x) })); setSave({ ok: true, t: 'Cromo eliminado.' }); }
    catch (e: any) { setSave({ ok: false, t: e.message }); }
  };
  const fileName = (p: Prof, kind: string) => `${p.label.replace('Prof. ', '')} - ${p.name} - ${kind}.jpg`.replace(/[\\/:*?"<>|]/g, '');
  const download = async (url: string, name: string) => { try { await downloadFrom(url, name); } catch { setSave({ ok: false, t: 'No se pudo descargar. Recargá el panel y probá de nuevo.' }); } };
  const tvName = (p: Prof) => `Claustro TV - ${p.label.replace('Prof. ', '')} - ${p.name}.jpg`.replace(/[\\/:*?"<>|]/g, '');
  const tvOne = async (p: Prof) => { try { saveBlob(await tvCopy(p), tvName(p)); } catch (e: any) { setSave({ ok: false, t: e.message }); } };
  const tvAll = async () => {
    const list = s.profs.filter(p => tvSource(p));
    if (!list.length) return setSave({ ok: false, t: 'Todavía no hay selfies ni cromos para armar copias.' });
    setSave({ ok: true, t: `Generando ${list.length} copias para TV…` });
    for (const p of list) { await tvOne(p); await new Promise(r => setTimeout(r, 500)); }
    setSave({ ok: true, t: `Listo: ${list.length} copias descargadas. Subilas al álbum «Retratos de El Claustro Mágico» en Google Fotos.` });
  };
  const link = (code: string) => `${location.origin}/?c=${code}`;
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); setSave({ ok: true, t: 'Enlace copiado.' }); } catch { setSave({ ok: false, t: 'El navegador no permitió copiar.' }); } };

  if (!ok)
    return (
      <main className="admin login">
        <h1>Administración</h1>
        <p>Acceso restringido a la administradora del Claustro.</p>
        {REMOTE ? (
          <form onSubmit={e => { e.preventDefault(); login(); }}>
            <label>Email<input type="email" value={email} onChange={e => { setEmail(e.target.value); setBad(false); }} autoComplete="username" required /></label>
            <label>Contraseña<input type="password" value={pw} onChange={e => { setPw(e.target.value); setBad(false); }} autoComplete="current-password" required /></label>
            {bad && <p className="error" role="alert">{save?.t || 'No se pudo entrar.'}</p>}
            <button className="abtn primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
          </form>
        ) : (
          <>
            <form onSubmit={e => { e.preventDefault(); if (pw.trim().toLowerCase() === 'claustro') setOk(true); else setBad(true); }}>
              <label>Contraseña<input type="password" value={pw} onChange={e => { setPw(e.target.value); setBad(false); }} autoComplete="current-password" /></label>
              {bad && <p className="error" role="alert">Contraseña incorrecta.</p>}
              <button className="abtn primary">Entrar</button>
            </form>
            <p className="proto-note">Prototipo: la contraseña de prueba es <strong>claustro</strong>. En la versión real se usará el inicio de sesión de Supabase.</p>
          </>
        )}
        <button className="abtn" onClick={onExit}>Volver a la experiencia</button>
      </main>
    );

  const c = (st: Status) => s.profs.filter(p => p.status === st).length;
  const dupLabels = LABELS.filter(l => s.profs.filter(p => p.label === l).length > 1);
  return (
    <main className="admin">
      <header className="a-head">
        <h1>Administración del Claustro</h1>
        <span className="a-head-btns">
          {REMOTE && <button className="abtn" onClick={async () => { await adminSignOut(); setOk(false); setPw(''); }}>Cerrar sesión</button>}
          <button className="abtn" onClick={onExit}>Salir</button>
        </span>
      </header>
      {save && <p className={save.ok ? 'ok-msg' : 'error left'} role="status">{save.t}</p>}
      <div className="a-stats">
        <div><b>{c('confirmado')}</b><span>confirmados</span></div>
        <div><b>{c('pendiente')}</b><span>pendientes</span></div>
        <div><b>{c('rechazado')}</b><span>no asistirán</span></div>
        <div><b>{s.profs.filter(p => p.photo).length}/{s.profs.filter(p => p.portrait).length}</b><span>selfies / cromos</span></div>
      </div>
      <nav className="a-tabs">
        {([['perfiles', 'Profesores'], ['copa', 'Copa de las Casas'], ['buho', 'Llegada del Búho Ministerial'], ['fotos', 'Selfies y cromos'], ['carga', 'Carga rápida'], ['diario', 'Diario'], ['exportar', 'Exportar'], ['legado', 'El Legado Mágico'], ['defensa', 'Defensa contra las Artes Oscuras'], ['cromos', 'Cromos Perdidos'], ['runas', 'El misterio de las runas'], ['timos', 'Examen de los TIMOS'], ['quidditch', 'Torneo de Quidditch']] as [T, string][]).map(([t, l]) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{l}</button>)}
      </nav>
      {dupLabels.length > 0 && <p className="error left" role="alert">Hay etiquetas repetidas: {dupLabels.join(', ')}. Cada profesor debería tener una cátedra distinta.</p>}

      {tab === 'perfiles' && (
        <section className="a-list">
          {s.profs.map(p => (
            <div key={p.id} className="a-card">
              <button className="a-sum" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? undefined : p.id)}>
                <Avatar p={p} size={48} />
                <span className="grow"><strong>{p.name}</strong><small>{p.label} · {p.houseUnset ? 'Casa sin asignar' : HOUSE[p.house].name}</small></span>
                <span className={'st ' + p.status}>{ST[p.status]}</span>
              </button>
              {open === p.id && (
                <div className="a-edit">
                  <label>Nombre real<input value={p.name} onChange={e => upd(p.id, { name: e.target.value })} /></label>
                  <div className="a-2">
                    <label>Etiqueta mágica<select value={p.label} onChange={e => upd(p.id, { label: e.target.value })}>{LABELS.map(l => <option key={l}>{l}</option>)}</select></label>
                    <label>Casa (asignación manual)<select value={p.houseUnset ? '' : p.house} onChange={e => upd(p.id, { house: e.target.value as HouseId, houseUnset: false })}>{p.houseUnset && <option value="" disabled>Sin asignar</option>}{Object.values(HOUSE).map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
                    <label>Estado de asistencia<select value={p.status} onChange={e => upd(p.id, { status: e.target.value as Status })}>{(Object.keys(ST) as Status[]).map(k => <option key={k} value={k}>{ST[k]}</option>)}</select></label>
                    <label>Imagen de perfil<select value={p.avatar === 'cromo' && p.portrait ? 'cromo' : 'selfie'} onChange={e => upd(p.id, { avatar: e.target.value as 'selfie' | 'cromo' })}>
                      <option value="selfie">Selfie original</option>
                      <option value="cromo" disabled={!p.portrait}>Cromo mágico{p.portrait ? '' : ' (sin cargar)'}</option>
                    </select></label>
                    <label>Silueta<select value={p.silhouette} onChange={e => upd(p.id, { silhouette: +e.target.value })}>{SIL_NAMES.map((n, i) => <option key={i} value={i}>{n}</option>)}</select></label>
                    <label>Marco<select value={p.frame} onChange={e => upd(p.id, { frame: +e.target.value })}>{FRAME_NAMES.map((n, i) => <option key={i} value={i}>{n}</option>)}</select></label>
                  </div>
                  <dl className="a-dl">
                    <div><dt>Respuesta al Sombrero</dt><dd>{p.hatAnswer !== undefined ? HAT_ANSWERS[p.hatAnswer] : 'Sin respuesta'}</dd></div>
                    <div><dt>Casa revelada al invitado</dt><dd>{p.houseRevealed ? 'Sí' : 'No'}</dd></div>
                    <div><dt>Enlace NFC personal</dt><dd>{REMOTE ? <><code className="a-link">{link(p.code)}</code> <button className="abtn small" onClick={() => copy(link(p.code))}>Copiar</button></> : <code>claustromagico.vercel.app/?c={p.code}</code>}</dd></div>
                  </dl>
                  <button className="abtn small" onClick={() => upd(p.id, { status: 'pendiente', houseRevealed: false, hatAnswer: undefined, confirmedAt: undefined })}>Reiniciar registro</button>
                </div>
              )}
            </div>
          ))}
          {REMOTE && <p className="proto-note">Cada enlace personal es secreto: quien lo tenga puede responder por esa persona. Compartilo solo con su dueño (o grabalo en su tarjeta NFC).</p>}
          <p className="proto-note">La casa la asignás vos: la respuesta del Sombrero se guarda como dato, pero nunca cambia la casa.</p>
        </section>
      )}

      {tab === 'fotos' && (
        <section className="a-list">
          <div className="a-card">
            <h2>Copias para la TV</h2>
            <p>Imagen de 1920×1080 con el retrato en su marco dorado, el nombre, la cátedra y la casa (solo si ya fue revelada). Usa el cromo si existe y, si no, la selfie.</p>
            <p>Para verlas en la TV: descargalas y subilas a mano a un álbum de Google Fotos llamado <strong>Retratos de El Claustro Mágico</strong>. Esto no conecta nada con tu cuenta de Google.</p>
            <button className="abtn primary" onClick={tvAll}>Descargar todas las copias para TV</button>
          </div>
          {s.profs.map(p => {
            const f = p.cromoFocus || DEFAULT_FOCUS;
            return (
              <div key={p.id} className="a-card">
                <div className="a-sum static"><Avatar p={p} size={44} /><span className="grow"><strong>{p.name}</strong><small>Usa: {p.avatar === 'cromo' && p.portrait ? 'cromo mágico' : p.photo ? 'selfie' : 'silueta'}</small></span></div>
                <div className="a-media">
                  <figure>
                    <span className="a-ph">{p.photo ? <img src={p.photo} alt={`Selfie original de ${p.name}`} /> : <span className="none">Sin selfie</span>}</span>
                    <figcaption>Selfie original</figcaption>
                    {REMOTE && p.photo ? <button className="abtn small" onClick={() => download(p.photo!, fileName(p, 'selfie'))}>Descargar</button> : <button className="abtn small" disabled title="Disponible al conectar Supabase">Descargar</button>}
                  </figure>
                  <figure>
                    <span className="a-ph card">{p.portrait ? <img src={p.portrait} alt={`Cromo de ${p.name}`} /> : <span className="none">Sin cromo</span>}</span>
                    <figcaption>Cromo mágico</figcaption>
                    <label className="abtn small file">{p.portrait ? 'Reemplazar' : 'Cargar cromo'}
                      <input type="file" accept="image/*" hidden onChange={async e => { const fl = e.target.files?.[0]; e.target.value = ''; if (fl) putCromo(p, fl); }} />
                    </label>
                    {p.portrait && REMOTE && <button className="abtn small" onClick={() => download(p.portrait!, fileName(p, 'cromo'))}>Descargar</button>}
                    {p.portrait && <button className="abtn small danger" onClick={() => dropCromo(p)}>Quitar cromo</button>}
                  </figure>
                </div>
                {tvSource(p) && <button className="abtn small" onClick={() => tvOne(p)}>Copia para TV</button>}
                {p.portrait && (
                  <div className="a-focus">
                    <p><strong>Encuadre del cromo como avatar</strong> (para que el rostro quede centrado en los círculos y marcos)</p>
                    <div className="a-focus-row">
                      <Avatar p={{ ...p, avatar: 'cromo' }} size={72} />
                      <ProfFrame p={{ ...p, avatar: 'cromo' }} size="72px" />
                      <div className="grow">
                        <label>Horizontal<input type="range" min="0" max="100" value={f.x} onChange={e => upd(p.id, { cromoFocus: { ...f, x: +e.target.value } })} /></label>
                        <label>Vertical<input type="range" min="0" max="100" value={f.y} onChange={e => upd(p.id, { cromoFocus: { ...f, y: +e.target.value } })} /></label>
                        <label>Zoom<input type="range" min="1" max="3.5" step="0.1" value={f.z} onChange={e => upd(p.id, { cromoFocus: { ...f, z: +e.target.value } })} /></label>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          <p className="proto-note">{REMOTE ? 'Las imágenes están en el archivo privado de Supabase. No tienen enlace público: el panel usa enlaces temporales que vencen en una hora.' : 'Prototipo: las imágenes quedan solo en este navegador. La descarga se habilita cuando las fotos estén en el almacenamiento privado de Supabase.'}</p>
        </section>
      )}

      {tab === 'buho' && (REMOTE ? <AdminBuho profs={s.profs} /> : <p className="info">La Llegada del Búho necesita la base real.</p>)}
      {tab === 'legado' && (REMOTE ? <AdminLegado /> : <p className="info">El Legado Mágico necesita la base real.</p>)}
      {tab === 'defensa' && (REMOTE ? <AdminDefensa /> : <p className="info">Defensa contra las Artes Oscuras necesita la base real.</p>)}
      {tab === 'cromos' && (REMOTE ? <AdminCromos profs={s.profs} /> : <p className="info">Los Cromos Perdidos necesitan la base real.</p>)}
      {tab === 'runas' && (REMOTE ? <AdminRunas /> : <p className="info">El misterio de las runas necesita la base real.</p>)}
      {tab === 'timos' && (REMOTE ? <AdminTimos /> : <p className="info">El examen necesita la base real.</p>)}
      {tab === 'quidditch' && (REMOTE ? <AdminQuidditch /> : <p className="info">El Torneo de Quidditch necesita la base real.</p>)}
      {tab === 'carga' && <BulkLoad s={s} upd={upd} />}
      {tab === 'copa' && (REMOTE ? <AdminCopa profs={s.profs} initial={initialTab} /> : <p className="info">La Copa de las Casas necesita la base real.</p>)}

      {tab === 'diario' && (
        <section className="a-list">
          {REMOTE && <GooglePanel />}
          {REMOTE && s.posts.length === 0 && <p className="info">Todavía no hay publicaciones en el Diario.</p>}
          {[...s.posts].sort((a, b) => b.t - a.t).map((post: Post) => (
            <div key={post.id} className="a-card a-post">
              {post.media[0] && post.media[0].type === 'image' && <img src={post.media[0].src} alt="" />}
              <div className="grow">
                <strong>{s.profs.find(p => p.id === post.by)?.name}</strong> <span className="muted">· {post.ago}</span>
                <p>{post.text}</p>
                <span className="muted">{post.likes.length} me gusta · {post.comments.length} comentarios</span>
              </div>
              {del === post.id ? (
                <div className="a-confirm">
                  <span>¿Eliminar?</span>
                  <button className="abtn small danger" onClick={() => { removePost(post.id); setDel(undefined); }}>Sí, eliminar</button>
                  <button className="abtn small" onClick={() => setDel(undefined)}>No</button>
                </div>
              ) : <button className="abtn small" onClick={() => setDel(post.id)}>Eliminar</button>}
            </div>
          ))}
          <p className="proto-note">Solo la administradora puede eliminar publicaciones.</p>
        </section>
      )}

      {tab === 'exportar' && (
        <section className="a-list">
          <div className="a-card">
            <h2>Exportar recuerdos</h2>
            <p>Descargar todas las selfies, los cromos y las fotos del Diario en un archivo comprimido.</p>
            <button className="abtn primary" disabled>Exportar fotografías</button>
            <button className="abtn" disabled>Exportar confirmaciones (CSV)</button>
            <p className="proto-note">Se habilita cuando conectemos Supabase. En este prototipo no hay archivos en un servidor.</p>
          </div>
        </section>
      )}
    </main>
  );
}

/* Carga rápida: pegar los nombres y casas reales sin tocar el código. Una línea por cátedra. */
function BulkLoad({ s, upd }: { s: State; upd: (id: string, p: Partial<Prof>) => void }) {
  const current = LABELS.map(l => { const p = s.profs.find(x => x.label === l); return `${l} | ${p?.name ?? ''} | ${p && !p.houseUnset ? HOUSE[p.house].name : ''}`; }).join('\n');
  const [txt, setTxt] = useState(current);
  const [msg, setMsg] = useState<{ ok: boolean; t: string }>();
  const apply = () => {
    const lines = txt.split('\n').map(l => l.trim()).filter(Boolean);
    const errs: string[] = [];
    const rows: { label: string; name: string; house?: HouseId }[] = [];
    lines.forEach((ln, i) => {
      const [lab, name, house] = ln.split('|').map(x => (x || '').trim());
      const label = LABELS.find(l => norm(l) === norm(lab));
      const h = HOUSE_BY_NAME[norm(house || '')];
      if (!label) errs.push(`Línea ${i + 1}: etiqueta desconocida «${lab}».`);
      else if (!name) errs.push(`Línea ${i + 1}: falta el nombre.`);
      else if (house && !h) errs.push(`Línea ${i + 1}: la casa debe ser Gryffindor, Slytherin, Ravenclaw o Hufflepuff (o quedar vacía).`);
      else rows.push({ label, name, house: h });
    });
    if (new Set(rows.map(r => r.label)).size !== rows.length) errs.push('Hay etiquetas repetidas.');
    if (errs.length) return setMsg({ ok: false, t: errs.join(' ') });
    s.profs.forEach(p => { const r = rows.find(x => x.label === p.label); if (r) upd(p.id, r.house ? { name: r.name, house: r.house, houseUnset: false } : { name: r.name }); });
    setMsg({ ok: true, t: REMOTE ? `Listo: ${rows.length} profesores enviados al Claustro.` : `Listo: ${rows.length} profesores actualizados en este navegador.` });
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(s.profs.map(({ id, name, label, house, code, status }) => ({ id, name, label, house, code, status })), null, 2)); setMsg({ ok: true, t: 'Datos copiados al portapapeles.' }); }
    catch { setMsg({ ok: false, t: 'El navegador no permitió copiar.' }); }
  };
  return (
    <section className="a-list">
      <div className="a-card">
        <h2>Cargar nombres y casas reales</h2>
        <p>Una línea por cátedra, con el formato <code>Etiqueta | Nombre | Casa</code>. Las etiquetas son las nueve oficiales y no cambian. Si todavía no decidiste la casa, dejala vacía.</p>
        <textarea className="a-bulk" value={txt} onChange={e => { setTxt(e.target.value); setMsg(undefined); }} rows={10} spellCheck={false} aria-label="Datos de los profesores" />
        {msg && <p className={msg.ok ? 'ok-msg' : 'error left'} role="status">{msg.t}</p>}
        <div className="a-confirm">
          <button className="abtn primary" onClick={apply}>Aplicar</button>
          <button className="abtn" onClick={() => { setTxt(current); setMsg(undefined); }}>Restablecer</button>
          <button className="abtn" onClick={copy}>Copiar datos (JSON)</button>
        </div>
        {!REMOTE && <p className="proto-note">Con Supabase, esta misma carga se guardará en la tabla de profesores para todos los invitados.</p>}
      </div>
    </section>
  );
}

/* Conexión con Google Fotos: las fotos y videos del Diario se suman solos al álbum. */
function GooglePanel() {
  const [st, setSt] = useState<{ configurado: boolean; conectado: boolean; album: string; redirect: string }>();
  const [msg, setMsg] = useState<{ ok: boolean; t: string }>();
  const [busy, setBusy] = useState(false);
  const refresh = () => googleCall('estado').then(setSt, (e: Error) => setMsg({ ok: false, t: e.message }));
  useEffect(() => {
    refresh();
    const m = /^#admin-google-(\w[\w-]*)/.exec(location.hash);
    if (m) {
      const t: Record<string, { ok: boolean; t: string }> = {
        ok: { ok: true, t: 'Google Fotos conectado. Se creó el álbum «El Claustro Mágico».' },
        cancelado: { ok: false, t: 'Se canceló la autorización en Google.' },
        vencido: { ok: false, t: 'La autorización tardó demasiado. Probá de nuevo.' },
        'sin-permiso': { ok: false, t: 'Google no entregó el permiso permanente. Probá de nuevo desde «Conectar».' },
        error: { ok: false, t: 'Algo falló al conectar con Google. Revisá las claves en Vercel y la dirección autorizada.' },
        'error-clave': { ok: false, t: 'Google rechazó las claves: revisá que GOOGLE_CLIENT_SECRET en Vercel sea el del mismo cliente que GOOGLE_CLIENT_ID (y hacé Redeploy).' },
        'error-api': { ok: false, t: 'Google no dejó crear el álbum: activá «Photos Library API» en Google Cloud (APIs y servicios → Biblioteca) y volvé a conectar.' },
        'error-google': { ok: false, t: 'Google Fotos respondió con un error al crear el álbum. Esperá unos minutos y volvé a conectar.' },
        'error-config': { ok: false, t: 'Faltan claves en Vercel (Supabase o Google) para la versión de prueba.' },
        'error-base': { ok: false, t: 'No se pudo guardar la conexión en Supabase. Puede faltar el permiso de la tabla google_conexion.' },
      };
      setMsg(t[m[1]] || t.error);
      try { history.replaceState(null, '', location.pathname + location.search + '#admin'); } catch { }
    }
  }, []);
  const run = async (accion: 'url' | 'sincronizar' | 'desconectar') => {
    setBusy(true); setMsg(undefined);
    try {
      const r = await googleCall(accion);
      if (accion === 'url') { location.href = r.url; return; }
      setMsg({ ok: true, t: accion === 'sincronizar' ? `Listo: ${r.subidas} archivo(s) sumados al álbum.` : 'Conexión con Google Fotos eliminada.' });
      refresh();
    } catch (e: any) { setMsg({ ok: false, t: e.message }); }
    setBusy(false);
  };
  return (
    <div className="a-card">
      <h2>Google Fotos</h2>
      {!st ? <p className="info">Consultando…</p> : !st.configurado ? (
        <p>Falta configurar Google en Vercel (<code>GOOGLE_CLIENT_ID</code> y <code>GOOGLE_CLIENT_SECRET</code>). En Google Cloud, la dirección autorizada tiene que ser exactamente: <code className="a-link">{st.redirect}</code></p>
      ) : st.conectado ? (
        <>
          <p>Conectado. Cada foto o video nuevo del Diario se suma solo al álbum <strong>{st.album}</strong>, y sale del álbum si borrás la publicación.</p>
          <div className="a-confirm">
            <button className="abtn" disabled={busy} onClick={() => run('sincronizar')}>Subir lo que falte</button>
            <button className="abtn danger" disabled={busy} onClick={() => run('desconectar')}>Desconectar</button>
          </div>
        </>
      ) : (
        <>
          <p>Conectá tu cuenta para que las fotos y videos del Diario se sumen solos al álbum <strong>{st.album}</strong>. El permiso solo deja <em>agregar</em> y ordenar lo que sube esta app: no puede ver ni borrar el resto de tus fotos.</p>
          <p className="proto-note">Dirección autorizada para Google Cloud: <code className="a-link">{st.redirect}</code></p>
          <button className="abtn primary" disabled={busy} onClick={() => run('url')}>Conectar Google Fotos</button>
        </>
      )}
      {msg && <p className={msg.ok ? 'ok-msg' : 'error left'} role="status">{msg.t}</p>}
    </div>
  );
}
