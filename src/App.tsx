import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Accepted, Confirm, Declined, Gallery, Welcome } from './screens/onboarding';
import { Done, PortraitStep, Sorting } from './screens/ceremony';
import { BigMap, Diary, Home, Nav, Profile } from './screens/main';
import { Admin } from './screens/admin';
import { HomeIntro } from './screens/intro';
import { ProtoPanel } from './screens/proto';
import { Stage, State, updProf, useStore } from './store';
import { Prof, Status } from './data';
import { answerHat, applyPhotos, chooseAvatar, commentPost, fetchDiary, likePost, mergeDiary, publishPost, fetchMine, fetchPhotos, fetchPublic, forgetCode, mergeProfs, REMOTE, setAttendance, takeCodeFromUrl, uploadPhoto } from './remote';
import { SvgDefs } from './ui/art';
import { Copa } from './copa/Copa';
import { GranComedor } from './copa/Ceremonia';
import { Umbral } from './umbral/Umbral';
import { BuhoMinisterial } from './buho/Buho';
import { Campana, Correspondencia } from './correo/Correspondencia';
import { Carta, Correo, enfocar, fetchCorreo, leer, leerTodas, ponerBadge, renovarAvisos } from './correo/api';
import { CromoEscaneado } from './cromos/Cromo';
import { cromosGet, MisCromos } from './cromos/api';
import { RunasMision } from './runas/Runas';
import { TimosMision } from './timos/Timos';
import { DefensaAviso } from './defensa/Aviso';
import { QuidditchAviso } from './quidditch/Aviso';
// Defensa contra las Artes Oscuras: se descarga aparte solo al entrar (Three.js no pesa en el resto del Claustro).
const Defensa = lazy(() => import('./defensa/Defensa'));
const DefensaTV = lazy(() => import('./defensa/TV'));
// Examen de los TIMOS: la proyección y el ensayo como ficticio también van aparte.
const TimosTV = lazy(() => import('./timos/TV'));
const TimosFicticio = lazy(() => import('./timos/Timos'));
// Torneo de Quidditch: usa el motor de Defensa y también va aparte.
const Quidditch = lazy(() => import('./quidditch/Quidditch'));
const QuidditchTV = lazy(() => import('./quidditch/TV'));
const Cargando = () => <p style={{ font: '18px Georgia,serif', color: '#d9c79f', textAlign: 'center', marginTop: '40vh' }}>Preparando la defensa…</p>;

const PATH = location.pathname.replace(/\/+$/, '');
export default function Root() {
  if (PATH === '/tv' || PATH === '/timos') return <Suspense fallback={null}>{PATH === '/tv' ? <TimosTV /> : <><SvgDefs /><TimosFicticio /></>}</Suspense>;
  if (PATH === '/defensa' || PATH === '/defensa/tv') return <Suspense fallback={<Cargando />}>{PATH === '/defensa' ? <Defensa /> : <DefensaTV />}</Suspense>;
  if (PATH === '/quidditch' || PATH === '/quidditch/tv') return <Suspense fallback={null}>{PATH === '/quidditch' ? <Quidditch /> : <QuidditchTV />}</Suspense>;
  return PATH === '/gran-comedor' ? <GranComedor /> : PATH === '/ensayo' ? <GranComedor ensayo /> : PATH === '/umbral' ? <Umbral /> : PATH === '/cromo' ? <CromoEscaneado /> : <App />;
}

// En qué pantalla debería estar un invitado según lo que dice la base.
function stageFor(p: Prof, cur: Stage): Stage {
  if (p.status === 'pendiente') return ['welcome', 'gallery', 'confirm'].includes(cur) ? cur : 'welcome';
  if (p.status === 'rechazado') return 'declined';
  if (!p.houseRevealed) return cur === 'confirm' ? cur : 'sorting';
  return ['sorting', 'portrait', 'done', 'app'].includes(cur) ? cur : 'app';
}

const sysReduce = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

function App() {
  const [s, set] = useStore();
  const [accepted, setAccepted] = useState(false);
  const [big, setBig] = useState(false);
  const [staff, setStaff] = useState(false);
  const [admin, setAdmin] = useState(() => location.hash.startsWith('#admin') || PATH === '/admin/ceremonia');
  const [copaOpen, setCopaOpen] = useState<string>();
  const reduce = s.reduce || sysReduce();
  const [intro, setIntro] = useState(() => s.stage === 'app' && s.tab === 'inicio' && !location.hash.startsWith('#admin'));
  const [introShown, setIntroShown] = useState(intro);
  const code = useRef(REMOTE ? takeCodeFromUrl() : undefined);
  const [mine, setMine] = useState<string>();
  const [notice, setNotice] = useState('');
  const photosUntil = useRef(0);
  const diaryUntil = useRef(0);
  // Diario compartido: se actualiza al abrirlo, cada minuto y después de cada acción.
  const refreshDiary = async () => {
    if (!REMOTE) return;
    try {
      const { posts, vence } = await fetchDiary(code.current);
      const keep = Date.now() < diaryUntil.current - 10 * 60e3;
      if (!keep) diaryUntil.current = vence;
      set(st => ({ ...st, posts: mergeDiary(st.posts, posts, keep) }));
    } catch { /* sin conexión: queda lo último cargado */ }
  };
  // Fotos privadas: links temporales que se renuevan antes de vencer.
  const refreshPhotos = async (force = false) => {
    if (!REMOTE || (!force && Date.now() < photosUntil.current - 5 * 60e3)) return;
    try { const { fotos, vence } = await fetchPhotos(code.current); photosUntil.current = vence; set(st => ({ ...st, profs: applyPhotos(st.profs, fotos) })); }
    catch { /* sin fotos del servidor: seguimos con siluetas */ }
  };
  // Correspondencia mágica: se consulta cada 20 s con la app a la vista, al volver a ella y cuando llega un aviso.
  const [correo, setCorreo] = useState<Correo>({ items: [], noLeidas: 0, vapid: null });
  const [cartas, setCartas] = useState(false);
  const [copaN, setCopaN] = useState(0);
  const [runasN, setRunasN] = useState(0);   // cada cambio abre la misión de las runas
  const [timosN, setTimosN] = useState(0);   // ídem con el examen de los TIMOS
  const ir = useRef<string | null>(null);
  const refreshCorreo = async () => {
    if (!REMOTE || !code.current) return;
    try { const c = await fetchCorreo(code.current); setCorreo(c); ponerBadge(c.noLeidas); } catch { /* sin conexión */ }
  };
  useEffect(() => {
    if (!REMOTE) return;
    try { const u = new URL(location.href); ir.current = u.searchParams.get('ir'); if (ir.current) { u.searchParams.delete('ir'); history.replaceState(null, '', u.pathname + u.search + u.hash); } } catch { }
    refreshCorreo();
    if (code.current) renovarAvisos(code.current);
    const iv = setInterval(() => document.visibilityState === 'visible' && refreshCorreo(), 20000);
    const vis = () => { if (document.visibilityState === 'visible') refreshCorreo(); };
    document.addEventListener('visibilitychange', vis);
    const sw = (e: MessageEvent) => {
      if (e.data?.tipo === 'correspondencia') refreshCorreo();
      if (e.data?.tipo === 'ir' && e.data.destino) irA(e.data.destino);
    };
    navigator.serviceWorker?.addEventListener('message', sw);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); navigator.serviceWorker?.removeEventListener('message', sw); };
  }, []);
  /** Lleva a la publicación, comentario, misión o sección de una carta. */
  const irA = (destino: string) => {
    const [sec, a, b, c] = destino.split('/');
    setCartas(false); setStaff(false); setBig(false); setIntro(false);
    if (sec === 'umbral') { location.href = '/umbral'; return; }
    if (destino === 'copa/quidditch') { location.href = '/quidditch'; return; }
    if (sec === 'diario') {
      set(st => ({ ...st, tab: 'diario' }));
      diaryUntil.current = 0;
      refreshDiary().then(() => a && enfocar(a, b));
    } else if (sec === 'copa') {
      if (a === 'runas') setRunasN(n => n + 1);
      if (a === 'timos') setTimosN(n => n + 1);
      setCopaOpen(a === 'runas' || a === 'timos' ? undefined : a || undefined);
      setCopaN(n => n + 1);   // vuelve a consultar la Copa para traer lo último
      set(st => ({ ...st, tab: 'copa' }));
      if (b) enfocar(b, c);
    }
  };
  // Los Cromos Perdidos: indicador de nueva misión y colección privada (nada hasta que alguien descubre el primero).
  const [cromos, setCromos] = useState<MisCromos>();
  const refreshCromos = async (fotos = false) => {
    if (!REMOTE || !code.current) return;
    try {
      const n = await cromosGet(code.current);
      const firma = (c?: MisCromos) => JSON.stringify(c, (k, v) => (k === 'src' ? !!v : v));
      setCromos(o => (!fotos && firma(o) === firma(n) ? o : n));   // sin novedades se conservan los links: las imágenes no parpadean
    } catch { /* sin conexión o sin la tabla: no se muestra nada */ }
  };
  useEffect(() => {
    if (s.stage !== 'app') return;
    refreshCromos();
    const f = () => { if (document.visibilityState === 'visible') refreshCromos(); };
    const iv = setInterval(f, 30000);
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', f); };
  }, [s.stage]);
  useEffect(() => { if (s.stage === 'app' && s.tab === 'perfil') refreshCromos(true); }, [s.tab]);
  const abrirCarta = (c: Carta) => {
    if (!c.leida && code.current) {
      setCorreo(x => { const n = Math.max(0, x.noLeidas - 1); ponerBadge(n); return { ...x, noLeidas: n, items: x.items.map(i => i.id === c.id ? { ...i, leida: true } : i) }; });
      leer(code.current, [c.id]).catch(() => { });
    }
    irA(c.destino);
  };
  const leerTodo = () => {
    if (!code.current) return;
    setCorreo(x => ({ ...x, noLeidas: 0, items: x.items.map(i => ({ ...i, leida: true })) }));
    ponerBadge(0);
    leerTodas(code.current).then(refreshCorreo, () => refreshCorreo());
  };
  // Si la app se abrió tocando un aviso, va directo a esa carta cuando el invitado ya está adentro.
  useEffect(() => { if (s.stage === 'app' && ir.current) { const d = ir.current; ir.current = null; irA(d); } }, [s.stage]);

  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 5000); return () => clearTimeout(t); }, [notice]);

  // Etapa 2: los datos compartidos vienen de Supabase.
  useEffect(() => {
    if (!REMOTE) return;
    // Las publicaciones de demostración no se mezclan con el Diario real.
    set(st => ({ ...st, posts: st.posts.filter(p => !/^d\d+$/.test(p.id) && !p.local) }));
    let alive = true, first = true;
    const sync = async () => {
      try {
        const [pub, me] = await Promise.all([fetchPublic(), code.current ? fetchMine(code.current) : Promise.resolve(undefined)]);
        if (!alive) return;
        if (code.current && !me) { forgetCode(); code.current = undefined; setNotice('Tu enlace personal no es válido. Pedile uno nuevo a la organización.'); }
        setMine(me?.id);
        const rows = pub.map(r => (me && r.id === me.id ? { ...r, ...me } : r));
        set(st => {
          const profs = mergeProfs(st.profs, rows);
          const mp = profs.find(p => p.id === me?.id);
          const next: State = { ...st, profs, me: me?.id };
          if (!mp) { if (st.stage !== 'welcome') next.stage = 'gallery'; }
          else next.stage = stageFor(mp, st.me === mp.id ? st.stage : 'welcome');
          return next;
        });
        await refreshPhotos();
        await refreshDiary();
      } catch (e: any) { if (first) setNotice(e.message); }
      first = false;
    };
    sync();
    const iv = setInterval(sync, 60000);
    const vis = () => { if (document.visibilityState === 'visible') sync(); };
    document.addEventListener('visibilitychange', vis);
    return () => { alive = false; clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, []);

  // Guarda la asistencia en la base; si falla, vuelve atrás y avisa.
  const attend = (id: string, status: Status, prev: Partial<Prof>, after?: () => void) => {
    if (!REMOTE) return;
    setAttendance(code.current!, status).then(after, (e: Error) => { set(st => ({ ...updProf(st, id, prev), stage: 'confirm' })); setAccepted(false); setNotice(e.message); });
  };
  const openProf = (id: string) => {
    if (REMOTE && id !== mine) return setNotice(mine ? 'Ese retrato es de otra persona. Solo podés abrir el tuyo.' : 'Para abrir tu nombramiento usá tu enlace personal (el de tu tarjeta).');
    set(st => ({ ...st, me: id, stage: 'confirm' }));
  };

  useEffect(() => {
    const f = () => setAdmin(location.hash.startsWith('#admin'));
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  useEffect(() => { document.documentElement.classList.toggle('rm', reduce); }, [reduce]);
  useEffect(() => { window.scrollTo(0, 0); }, [s.stage, s.tab, admin, staff]);
  useEffect(() => {
    if (!s.justArrived) return;
    const t = setTimeout(() => set(st => ({ ...st, justArrived: undefined })), 6000);
    return () => clearTimeout(t);
  }, [s.justArrived]);

  const me = s.profs.find(p => p.id === s.me);
  const go = (stage: typeof s.stage) => set(st => ({ ...st, stage }));
  const openAdmin = () => { try { location.hash = 'admin'; } catch { } setAdmin(true); };
  const exitAdmin = () => { try { history.replaceState(null, '', (PATH === '/admin/ceremonia' ? '/' : location.pathname) + location.search); } catch { } setAdmin(false); };

  let view: React.ReactNode;
  if (admin) view = <Admin s={s} set={set} onExit={exitAdmin} initialTab={PATH === '/admin/ceremonia' ? 'ceremonia' : undefined} />;
  else if (s.stage === 'welcome') view = <Welcome reduce={reduce} onNext={() => REMOTE && mine ? set(st => ({ ...st, me: mine, stage: 'confirm' })) : go('gallery')} />;
  else if (s.stage === 'gallery' || !me) view = <Gallery profs={s.profs} me={s.me} onBack={() => go('welcome')} onOpen={openProf} />;
  else if (s.stage === 'confirm')
    view = accepted
      ? <Accepted p={me} reduce={reduce} onDone={() => { setAccepted(false); go('sorting'); }} />
      : <Confirm p={me} onBack={() => go('gallery')}
          onDecline={() => { set(st => ({ ...updProf(st, me.id, { status: 'rechazado' }), stage: 'declined' })); attend(me.id, 'rechazado', { status: me.status }); }}
          onAccept={() => { set(st => updProf(st, me.id, { status: 'confirmado', confirmedAt: Date.now() })); setAccepted(true); attend(me.id, 'confirmado', { status: me.status, confirmedAt: me.confirmedAt }); }} />;
  else if (s.stage === 'declined') view = <Declined p={me} onUndo={() => { set(st => ({ ...updProf(st, me.id, { status: 'pendiente' }), stage: 'confirm' })); attend(me.id, 'pendiente', { status: me.status }); }} />;
  else if (s.stage === 'sorting')
    view = <Sorting p={me} reduce={reduce} onAnswer={async i => {
      if (!REMOTE) { set(st => updProf(st, me.id, { hatAnswer: i })); return true; }
      try { const house = await answerHat(code.current!, i); set(st => updProf(st, me.id, { hatAnswer: i, house, houseRevealed: true, houseUnset: false })); return true; }
      catch (e: any) { setNotice(e.message); return false; }
    }}
      onContinue={() => set(st => ({ ...updProf(st, me.id, { houseRevealed: true }), stage: 'portrait' }))} />;
  else if (s.stage === 'portrait')
    view = <PortraitStep p={me} onSkip={() => go('done')} onSave={async photo => {
      if (REMOTE) await uploadPhoto('selfie', me.id, photo, code.current);
      set(st => ({ ...updProf(st, me.id, { photo, houseRevealed: true }), stage: 'done' }));
      if (REMOTE) { setNotice('Tu retrato quedó guardado en el Claustro.'); refreshPhotos(true); }
    }} />;
  else if (s.stage === 'done') view = <Done reduce={reduce} onDone={() => { set(st => ({ ...updProf(st, me.id, { houseRevealed: true }), stage: 'app', tab: 'inicio', justArrived: me.id })); if (!reduce) { setIntro(true); setIntroShown(true); } }} />;
  else {
    const tabView = s.tab === 'diario'
      ? <Diary me={me} profs={s.profs} posts={s.posts} setPosts={f => set(st => ({ ...st, posts: f(st.posts) }))}
          remote={REMOTE ? {
            like: id => { likePost(code.current!, id).then(refreshDiary, (e: Error) => { setNotice(e.message); refreshDiary(); }); },
            comment: (id, t, re) => { commentPost(code.current!, id, t, re).then(refreshDiary, (e: Error) => { setNotice(e.message); refreshDiary(); }); },
            publish: async (text, media) => {
              const r = await publishPost(code.current!, text, media);
              setNotice(r.google ? 'Publicado en el Diario y sumado al álbum de Google Fotos.' : 'Publicado en el Diario del Claustro.');
              diaryUntil.current = 0; await refreshDiary();
            },
          } : undefined}
          onOficial={enlace => { setCopaOpen(enlace.split('/')[1]); set(st => ({ ...st, tab: 'copa' })); }} />
      : s.tab === 'copa'
        ? (REMOTE ? <Copa key={copaN} code={code.current} me={me} profs={s.profs} open={copaOpen} setOpen={setCopaOpen} notice={setNotice} onRunas={() => setRunasN(n => n + 1)} onTimos={() => setTimosN(n => n + 1)} onCromosVisto={() => setCromos(c => c && { ...c, nueva: false })} /> : <main className="copa"><p className="info">La Copa de las Casas funciona con la base real del Claustro.</p></main>)
      : s.tab === 'perfil'
        ? <Profile me={me} cromos={cromos} reduce={s.reduce} onReduce={b => set(st => ({ ...st, reduce: b }))} onPhoto={async photo => {
          if (REMOTE) await uploadPhoto('selfie', me.id, photo, code.current);
          set(st => updProf(st, me.id, { photo }));
          if (REMOTE) refreshPhotos(true);
        }}
        onAvatar={avatar => {
          const prev = me.avatar;
          set(st => updProf(st, me.id, { avatar }));
          if (REMOTE) chooseAvatar(code.current!, avatar).then(() => refreshPhotos(true), (e: Error) => { set(st => updProf(st, me.id, { avatar: prev })); setNotice(e.message); });
        }} />
        : <Home me={me} profs={s.profs} started={s.eventStarted} arrived={s.justArrived} onBig={() => setBig(true)} onStaff={() => setStaff(true)} intro={introShown && !reduce} />;
    view = staff ? <Gallery profs={s.profs} me={s.me} view onBack={() => setStaff(false)} onOpen={() => { }} /> : (
      <div className="shell">
        <div key={s.tab} className="tab-fade">{tabView}</div>
        {REMOTE && code.current && <Campana n={correo.noLeidas} onOpen={() => { setCartas(true); refreshCorreo(); }} />}
        {cartas && code.current && <Correspondencia correo={correo} profs={s.profs} me={me} code={code.current} onClose={() => setCartas(false)} onGo={abrirCarta} onReadAll={leerTodo} />}
        <Nav tab={s.tab} nueva={!!cromos?.nueva} onTab={tab => { if (tab === 'inicio' && s.tab !== 'inicio' && !reduce) { setIntro(true); setIntroShown(true); } else if (tab !== 'inicio') setIntroShown(false); set(st => ({ ...st, tab })); if (tab === 'copa') setCopaOpen(undefined); if (tab === 'diario') refreshDiary(); }} />
        {intro && !reduce && <HomeIntro onDone={() => setIntro(false)} />}
        {big && <BigMap me={me} profs={s.profs} onClose={() => setBig(false)} />}
      </div>
    );
  }

  return (
    <>
      <SvgDefs />
      <div key={admin ? 'admin' : s.stage} className="stage-fade">{view}</div>
      {REMOTE && !admin && mine && code.current && <BuhoMinisterial code={code.current} profs={s.profs} reduce={reduce} />}
      {REMOTE && !admin && mine && code.current && s.stage === 'app' && <DefensaAviso code={code.current} />}
      {REMOTE && !admin && mine && code.current && s.stage === 'app' && <QuidditchAviso code={code.current} />}
      {REMOTE && !admin && mine && code.current && s.stage === 'app' && <RunasMision code={code.current} abrir={runasN} />}
      {REMOTE && !admin && mine && code.current && s.stage === 'app' && <TimosMision code={code.current} abrir={timosN} />}
      {!admin && __APP_ENV__ !== 'production' && <ProtoPanel s={s} set={set} onAdmin={openAdmin} />}
      {notice && !admin && <div className="toast" role="status">{notice}</div>}
      {__APP_ENV__ === 'preview' && <div className="env-badge" aria-hidden="true">Versión de prueba</div>}
    </>
  );
}
