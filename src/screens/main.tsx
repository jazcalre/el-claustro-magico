import { ColeccionCromos } from '../cromos/Mision';
import type { MisCromos } from '../cromos/api';
import { REMOTE } from '../remote';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EVENT_TIME, ADDRESS, HOUSE, MAPS_URL, MOTTO, Post, Prof, WHATSAPP } from '../data';
import { shrinkImage, Tab } from '../store';
import { Crest, Flourish, Icon, Seal } from '../ui/art';
import { Logo } from '../ui/logo';
import { compressVideo } from '../video';
import { Avatar, ProfFrame, avatarOf } from '../ui/avatar';
import ConfluenciaMap from '../ui/ConfluenciaMap';
import { InstallGuide } from './intro';
import { CopaIcon, MinistrySeal } from '../copa/art';
import { Comentarios } from '../correo/Comentarios';
import { useFoco } from '../correo/api';

const pad = (n: number) => String(n).padStart(2, '0');

function Countdown({ started }: { started: boolean }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = EVENT_TIME - now;
  if (started || left <= 0)
    return (
      <section className="count begun">
        <Seal size={64} />
        <h2>La ceremonia ha comenzado</h2>
        <p>Las puertas de Hogwarts están abiertas. Que la magia los acompañe esta noche.</p>
      </section>
    );
  const d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24, m = Math.floor(left / 6e4) % 60, s = Math.floor(left / 1e3) % 60;
  return (
    <section className="count" aria-label={`Faltan ${d} días, ${h} horas y ${m} minutos para la ceremonia`}>
      <p className="c-k">Faltan para la ceremonia de apertura</p>
      <div className="c-row" aria-hidden="true">
        {[[d, 'días'], [h, 'horas'], [m, 'min'], [s, 'seg']].map(([v, l]) => (
          <div key={l as string} className="c-cell"><b>{pad(v as number)}</b><span>{l}</span></div>
        ))}
      </div>
      <p className="c-date">Viernes 25 de diciembre · 21:30 h · <a className="addr-link" href={MAPS_URL} target="_blank" rel="noopener noreferrer">{ADDRESS}</a></p>
    </section>
  );
}

export function Home({ me, profs, started, arrived, onBig, onStaff, intro = false }: { me: Prof; profs: Prof[]; started: boolean; arrived?: string; onBig: () => void; onStaff: () => void; intro?: boolean }) {
  const [picked, setPicked] = useState<Prof | undefined>();
  const n = profs.filter(p => p.status === 'confirmado').length;
  return (
    <main className={'page home' + (intro ? ' after-intro' : '')}>
      <header className="h-head">
        <p className="h-k">El Claustro Mágico</p>
        <h1>Te damos la bienvenida, {me.name}</h1>
        <p className="h-motto">{MOTTO}</p>
      </header>
      <Countdown started={started} />
      <section className="map-card">
        <div className="mc-head">
          <div>
            <h2>Mapa del Merodeador</h2>
            <p className="mc-sub">Confluencia, Neuquén</p>
          </div>
          <button className="btn small ghost" onClick={onBig}><Icon name="map" /> Ampliar</button>
        </div>
        <div className="mc-count">
          <div className="dots" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <svg key={i} viewBox="0 0 10 24" className={i < n ? 'on' : ''}><use href="#fp" /></svg>)}</div>
          <p><strong>{n} de 9</strong> profesores confirmados</p>
          <button className="btn small ghost mc-staff" onClick={onStaff}>Ver retratos</button>
        </div>
        <div className="map-box">
          <ConfluenciaMap profs={profs} me={me.id} animate={arrived} onPick={setPicked} picked={picked?.id} delay={intro ? 1.9 : 0} />
          {picked && (
            <div className="map-pop" role="dialog" aria-label={picked.name}>
              <ProfFrame p={picked} size="56px" />
              <div>
                <strong>{picked.name}{picked.id === me.id ? ' (vos)' : ''}</strong>
                <span>{picked.label}</span>
                <span className="mp-house" style={picked.houseRevealed ? { color: HOUSE[picked.house].primary === '#e2ae2e' ? '#8a6410' : HOUSE[picked.house].primary } : undefined}>
                  {picked.houseRevealed ? HOUSE[picked.house].name : 'Casa aún sin revelar'}
                </span>
              </div>
              <button className="icon-btn" aria-label="Cerrar" onClick={() => setPicked(undefined)}><Icon name="close" /></button>
            </div>
          )}
        </div>
        <p className="mc-hint">Tocá unas huellas para ver quién anda por ahí. Las posiciones son simbólicas.</p>
      </section>
      <section className="council">
        <Seal size={54} />
        <div>
          <h2>Consejo de Profesores</h2>
          <p>El grupo privado del profesorado, solo para quienes completaron su nombramiento.</p>
        </div>
        <a className="btn primary wa-btn" href={WHATSAPP} target="_blank" rel="noopener noreferrer"><WaIcon />Unirme al Consejo de Profesores</a>
      </section>
      <InstallGuide compact />
      <footer className="h-foot"><Flourish /><p>Hogwarts · Convocatoria extraordinaria 2026</p></footer>
    </main>
  );
}

export function BigMap({ me, profs, onClose }: { me: Prof; profs: Prof[]; onClose: () => void }) {
  const [picked, setPicked] = useState<Prof | undefined>();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', k); document.body.style.overflow = o; };
  }, []);
  return createPortal(
    <div className="bigmap" role="dialog" aria-label="Mapa ampliado">
      <div className="bm-bar">
        <h2>Mapa del Merodeador</h2>
        <button className="icon-btn" aria-label="Cerrar mapa" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="bm-scroll"><ConfluenciaMap profs={profs} me={me.id} onPick={setPicked} picked={picked?.id} big /></div>
      <div className="bm-foot">
        <p>Deslizá para recorrer el mapa.</p>
        <button className="btn small primary" onClick={onClose}>Volver al Inicio</button>
      </div>
      {picked && (
        <div className="map-pop fixed">
          <div>
            <strong>{picked.name}</strong><span>{picked.label}</span>
            <span className="mp-house">{picked.houseRevealed ? HOUSE[picked.house].name : 'Casa aún sin revelar'}</span>
          </div>
          <button className="icon-btn" aria-label="Cerrar" onClick={() => setPicked(undefined)}><Icon name="close" /></button>
        </div>
      )}
    </div>,
    document.body
  );
}

export function Nav({ tab, onTab, nueva }: { tab: Tab; onTab: (t: Tab) => void; nueva?: boolean }) {
  const items: [Tab, string, 'castle' | 'quill' | 'cameo' | 'copa'][] = [['inicio', 'Inicio', 'castle'], ['diario', 'Diario', 'quill'], ['copa', 'Copa', 'copa'], ['perfil', 'Mi perfil', 'cameo']];
  return (
    <nav className="nav" aria-label="Navegación principal">
      {items.map(([k, l, i]) => (
        <button key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => onTab(k)}>
          {i === 'copa' ? <CopaIcon /> : <Icon name={i} />}<span>{l}</span>
          {k === 'copa' && nueva && <i className="cp-dot" role="img" aria-label="Hay una nueva misión" />}
        </button>
      ))}
    </nav>
  );
}

/* Ícono de WhatsApp (dibujo simple, en blanco) */
function WaIcon() {
  return (
    <svg viewBox="0 0 24 24" className="wa-ico" aria-hidden="true" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 20.5l1.3-4.2A8.6 8.6 0 1 1 8 19.4z" />
      <path d="M9.1 8.3c.3-.6.6-.7 1-.7h.4c.2 0 .4.1.5.4l.7 1.6c.1.2 0 .5-.1.7l-.5.6c-.1.2-.1.4 0 .6.6 1.1 1.4 1.9 2.5 2.5.2.1.4.1.6 0l.6-.5c.2-.2.5-.2.7-.1l1.6.7c.3.1.4.3.4.5v.4c0 .4-.2.8-.7 1-.6.3-1.4.4-2.2.1-2.3-.8-4.2-2.7-5-5-.3-.8-.2-1.6.1-2.2z" fill="#fff" stroke="none" />
    </svg>
  );
}

/* ---------- Diario Encantado ---------- */
function PostCard({ post, profs, me, onLike, onComment }: { post: Post; profs: Prof[]; me: Prof; onLike: () => void; onComment: (t: string, re?: string) => void }) {
  const by = profs.find(p => p.id === post.by);
  const liked = post.likes.includes(me.id);
  const [open, setOpen] = useState(false);
  const [burst, setBurst] = useState(false);
  // Al llegar desde la Correspondencia mágica a un comentario, se abren los comentarios.
  const foco = useFoco();
  useEffect(() => { if (foco?.obj === post.id && foco.cmt) setOpen(true); }, [foco?.n]);
  const firstLiker = profs.find(p => p.id === post.likes.find(x => x !== me.id));
  const like = () => { if (!liked) { setBurst(true); setTimeout(() => setBurst(false), 700); } onLike(); };
  return (
    <article className="post" id={'obj-' + post.id}>
      <header className="post-h">
        <Avatar p={by} size={42} />
        <div><strong>{by?.name}</strong><span>{by?.label} · {post.ago}</span></div>
      </header>
      {post.media.length > 0 && (
        <div className="post-media" onDoubleClick={() => !liked && like()}>
          <div className="pm-track">
            {post.media.map((m, i) => m.type === 'video'
              ? <video key={i} src={m.src} controls playsInline />
              : <img key={i} src={m.src} alt={`Foto ${i + 1} de ${by?.name}`} loading="lazy" />)}
          </div>
          {post.media.length > 1 && <span className="pm-count">1/{post.media.length} · deslizá</span>}
          {burst && <svg className="burst" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-9-9.2C1.6 7.4 4 4 7.3 4c2 0 3.6 1.2 4.7 2.8C13.1 5.2 14.7 4 16.7 4 20 4 22.4 7.4 21 10.8 19 15.6 12 20 12 20z" /></svg>}
        </div>
      )}
      {post.media.length === 0 && <p className="post-quote">{post.text}</p>}
      <div className="post-act">
        <button className={'icon-btn' + (liked ? ' liked' : '')} aria-pressed={liked} aria-label="Me gusta" onClick={like}><Icon name="heart" /></button>
        <button className="icon-btn" aria-label="Comentar" onClick={() => setOpen(o => !o)}><Icon name="comment" /></button>
        <span className="sp" />
        <button className="icon-btn" aria-label="Guardar"><Icon name="save" /></button>
      </div>
      <p className="post-likes">
        {post.likes.length === 0 ? 'Sé el primero en darle me gusta' : <>Les gusta a <strong>{liked ? 'vos' : firstLiker?.name}</strong>{post.likes.length > 1 && <> y {post.likes.length - 1} más</>}</>}
      </p>
      {post.media.length > 0 && <p className="post-text"><strong>{by?.name}</strong> {post.text}</p>}
      {post.comments.length > 0 && !open && <button className="link muted" onClick={() => setOpen(true)}>Ver {post.comments.length === 1 ? 'el comentario' : `los ${post.comments.length} comentarios`}</button>}
      {open && <Comentarios items={post.comments} profs={profs} me={me} onSend={onComment} canReply={!post.local} />}
      {post.local && <p className="proto-note">Solo en este dispositivo (prototipo).</p>}
    </article>
  );
}

/** Comunicado institucional del Ministerio de Magia (Copa de las Casas). */
function Oficial({ post, onOpen }: { post: Post; onOpen: () => void }) {
  return (
    <article className="post oficial" id={'obj-' + post.id}>
      <header className="post-h">
        <MinistrySeal size={42} />
        <div><strong>Ministerio de Magia</strong><span>Comunicado oficial · {post.ago}</span></div>
      </header>
      <p className="of-text">{post.text}</p>
      <button className="btn small ghost" onClick={onOpen}>{post.oficial && post.oficial.includes('/') ? 'Ir a la misión' : 'Ir a la Copa de las Casas'}</button>
    </article>
  );
}

function Composer({ me, onPost, onClose }: { me: Prof; onPost: (p: Omit<Post, 'id'>) => Promise<void> | void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [media, setMedia] = useState<Post['media']>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [shrinking, setShrinking] = useState(false);
  const vid = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const publish = async () => {
    setErr(''); setSending(true);
    try { await onPost({ by: me.id, media, text: text.trim(), ago: 'Recién', t: Date.now(), likes: [], comments: [], local: !REMOTE }); }
    catch (x) { setErr((x as Error).message); setSending(false); }
  };
  const add = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    setErr(''); setBusy(true);
    const out: Post['media'] = [];
    for (const f of files) {
      if (f.type.startsWith('video/') || (!f.type && /\.(mov|mp4|m4v|3gp|webm)$/i.test(f.name))) {
        const url = URL.createObjectURL(f);
        const dur = await new Promise<number>(r => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => r(v.duration); v.onerror = () => r(NaN); setTimeout(() => r(NaN), 8000); v.src = url; });
        // Si el navegador no puede leer la duración (algunos formatos de galería), no lo frenamos.
        if (dur > 15.5) { setErr(`El video dura ${Math.round(dur)} s. El máximo es de 15 segundos.`); URL.revokeObjectURL(url); continue; }
        if (f.size > 48e6) {
          // Videos pesados: se achican acá antes de subir (tarda más o menos lo que dura el video).
          setShrinking(true);
          const small = await compressVideo(f);
          setShrinking(false);
          if (small.size > 48e6) { setErr(`Ese video pesa ${Math.round(f.size / 1e6)} MB y este celular no pudo achicarlo (máximo 50 MB). Probá grabarlo con «Grabar video» o con menos calidad.`); URL.revokeObjectURL(url); continue; }
          if (small !== f) { URL.revokeObjectURL(url); out.push({ type: 'video', src: URL.createObjectURL(small) }); continue; }
        }
        out.push({ type: 'video', src: url });
      } else if (f.type === 'image/gif' || /\.gif$/i.test(f.name)) {
        // GIF animado: se sube tal cual para no perder la animación.
        if (f.size > 15e6) { setErr('El GIF es demasiado pesado (máximo 15 MB).'); continue; }
        out.push({ type: 'image', src: URL.createObjectURL(f.type === 'image/gif' ? f : new Blob([f], { type: 'image/gif' })) });
      } else {
        try { out.push({ type: 'image', src: await shrinkImage(f, 1080), original: f }); } catch (x) { setErr((x as Error).message); }
      }
    }
    setMedia(m => [...m, ...out].slice(0, 10));
    setBusy(false);
  };
  return (
    <div className="sheet-modal" role="dialog" aria-label="Nueva publicación">
      <div className="sm-in">
        <div className="sm-bar">
          <button className="link" onClick={onClose}>Cancelar</button>
          <strong>Nueva publicación</strong>
          <button className="link strong" disabled={busy || sending || (!text.trim() && !media.length)} onClick={publish}>{sending ? 'Publicando…' : 'Publicar'}</button>
        </div>
        <div className="sm-row"><Avatar p={me} size={40} /><textarea value={text} onChange={e => setText(e.target.value)} placeholder="¿Qué está pasando en el Claustro?" aria-label="Texto de la publicación" rows={4} /></div>
        {media.length > 0 && <div className="sm-thumbs">{media.map((m, i) => (
          <div key={i} className="thumb">{m.type === 'video' ? <video src={m.src} muted /> : <img src={m.src} alt="" />}
            <button aria-label="Quitar" onClick={() => setMedia(x => x.filter((_, j) => j !== i))}><Icon name="close" /></button></div>
        ))}</div>}
        {busy && <p className="info" role="status">{shrinking ? 'Achicando el video para que suba rápido… (tarda lo que dura el video)' : 'Preparando archivos…'}</p>}
        {sending && <p className="info" role="status">Enviando al Diario del Claustro…</p>}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="sm-tools">
          <button className="btn small ghost" onClick={() => cam.current?.click()}>Sacar foto</button>
          <button className="btn small ghost" onClick={() => vid.current?.click()}>Grabar video</button>
          <button className="btn small ghost" onClick={() => gal.current?.click()}>Subir fotos</button>
        </div>
        <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={add} />
        <input ref={vid} type="file" accept="video/*" capture="environment" hidden onChange={add} />
        <input ref={gal} type="file" accept="image/*" multiple hidden onChange={add} />
        <p className="proto-note">{REMOTE ? 'Lo que publiques lo ve todo el Claustro. Las fotos y videos se guardan en el archivo privado. Videos de hasta 15 segundos.' : 'Prototipo: lo que publiques queda solo en este dispositivo hasta que conectemos la base de datos. Videos de hasta 15 segundos.'}</p>
      </div>
    </div>
  );
}

export interface DiaryRemote { like: (id: string) => void; comment: (id: string, t: string, re?: string) => void; publish: (text: string, media: Post['media']) => Promise<void> }
export function Diary({ me, profs, posts, setPosts, remote, onOficial }: { me: Prof; profs: Prof[]; posts: Post[]; setPosts: (f: (p: Post[]) => Post[]) => void; remote?: DiaryRemote; onOficial?: (enlace: string) => void }) {
  const [compose, setCompose] = useState(false);
  const sorted = [...posts].sort((a, b) => b.t - a.t);
  const others = profs.filter(p => p.id !== me.id);
  return (
    <main className="diary">
      <header className="dy-top">
        <Logo size={44} className="dy-castle" title="El Claustro Mágico" />
      </header>
      <div className="stories" role="list" aria-label="Historias">
        <button className="story" role="listitem" onClick={() => setCompose(true)}>
          <span className="ring add"><Avatar p={me} size={62} /><b><Icon name="plus" /></b></span><span>Publicar</span>
        </button>
        {others.map(p => (
          <div key={p.id} className="story" role="listitem"><span className="ring"><Avatar p={p} size={62} /></span><span>{p.name}</span></div>
        ))}
      </div>
      <button className="compose-bar" onClick={() => setCompose(true)}><Avatar p={me} size={34} /><span>Compartí algo con el Claustro…</span><Icon name="plus" /></button>
      <div className="feed">
        {sorted.map(post => post.oficial !== undefined ? <Oficial key={post.id} post={post} onOpen={() => onOficial?.(post.oficial!)} /> : (
          <PostCard key={post.id} post={post} profs={profs} me={me}
            onLike={() => { setPosts(ps => ps.map(x => x.id === post.id ? { ...x, likes: x.likes.includes(me.id) ? x.likes.filter(i => i !== me.id) : [...x.likes, me.id] } : x)); remote?.like(post.id); }}
            onComment={(t, re) => { setPosts(ps => ps.map(x => x.id === post.id ? { ...x, comments: [...x.comments, { by: me.id, text: t, ...(re ? { re } : {}) }] } : x)); remote?.comment(post.id, t, re); }} />
        ))}
        {remote && sorted.length === 0 && <p className="info center">Todavía no hay publicaciones. ¡Estrená el Diario del Claustro!</p>}
        {!remote && <p className="proto-note center">Publicaciones ficticias de demostración. Las fotos son recortes de las referencias visuales.</p>}
      </div>
      {compose && <Composer me={me} onClose={() => setCompose(false)} onPost={async p => {
        if (remote) await remote.publish(p.text, p.media);
        else setPosts(ps => [{ ...p, id: 'l' + Date.now() }, ...ps]);
        setCompose(false);
      }} />}
    </main>
  );
}

export function Profile({ me, reduce, onPhoto, onReduce, onAvatar, cromos }: { cromos?: MisCromos; me: Prof; reduce: boolean; onPhoto: (s: string) => Promise<void> | void; onReduce: (b: boolean) => void; onAvatar: (a: 'selfie' | 'cromo') => void }) {
  const inp = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<'' | 'loading' | 'ok' | 'error'>('');
  const [errMsg, setErrMsg] = useState('');
  const h = HOUSE[me.house];
  const change = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setState('loading');
    try { await onPhoto(await shrinkImage(f)); setState('ok'); } catch (x) { setErrMsg((x as Error).message || 'No pudimos leer esa imagen.'); setState('error'); }
  };
  return (
    <main className="page profile">
      <div className="pf-frame"><ProfFrame p={me} /></div>
      <h1 className="pf-name">{me.name}</h1>
      <p className="pf-label">{me.label}</p>
      <input ref={inp} type="file" accept="image/*" hidden onChange={change} />
      <button className="btn small ghost" onClick={() => inp.current?.click()}>{state === 'loading' ? 'Revelando…' : me.photo ? 'Cambiar mi fotografía' : 'Agregar mi fotografía'}</button>
      {state === 'ok' && <p className="info" role="status">{REMOTE ? 'Fotografía guardada en el Claustro.' : 'Fotografía actualizada en este dispositivo.'}{avatarOf(me)?.kind === 'cromo' ? ' Seguís usando tu cromo como imagen de perfil.' : ''}</p>}
      {state === 'error' && <p className="error" role="alert">{errMsg}</p>}
      <dl className="pf-facts">
        <div><dt>Estado</dt><dd><span className="pill ok">Nombramiento confirmado</span></dd></div>
        <div><dt>Casa</dt><dd>{me.houseRevealed ? <span className="pf-house"><Crest house={me.house} size={30} /> {h.name}</span> : 'Aún sin revelar'}</dd></div>
      </dl>
      <section className="card-slot">
        <h2>Tu cromo mágico</h2>
        {me.portrait ? <img src={me.portrait} alt="Tu cromo mágico personalizado" className="cromo" /> : (
          <div className="cromo-empty">
            <svg viewBox="0 0 60 84" aria-hidden="true"><rect x="2" y="2" width="56" height="80" rx="4" fill="none" stroke="currentColor" strokeDasharray="4 4" /><path d="M30 20l4 10 10 1-8 7 3 10-9-6-9 6 3-10-8-7 10-1z" fill="none" stroke="currentColor" /></svg>
            <p>La administración está pintando tu cromo. Aparecerá aquí cuando esté listo.</p>
          </div>
        )}
      </section>
      {cromos && <ColeccionCromos c={cromos} />}
      {me.portrait && (
        <section className="pick-avatar">
          <h2>Imagen de perfil</h2>
          <p>Elegí cómo te ven en la galería, el mapa y el Diario. La otra imagen queda guardada.</p>
          <div className="pa-opts" role="radiogroup" aria-label="Imagen de perfil">
            {([['selfie', 'Mi fotografía'], ['cromo', 'Mi cromo mágico']] as const).map(([k, l]) => {
              const on = (me.avatar === 'cromo' ? 'cromo' : 'selfie') === k;
              return (
                <button key={k} role="radio" aria-checked={on} className={'pa-opt' + (on ? ' on' : '')} onClick={() => onAvatar(k)}>
                  <Avatar p={{ ...me, avatar: k }} size={64} />
                  <span>{l}</span>
                  {k === 'selfie' && !me.photo && <small>Todavía sin foto</small>}
                </button>
              );
            })}
          </div>
        </section>
      )}
      <InstallGuide />
      <label className="toggle">
        <input type="checkbox" checked={reduce} onChange={e => onReduce(e.target.checked)} />
        <span>Reducir animaciones</span>
      </label>
    </main>
  );
}
