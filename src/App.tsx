import React, { useEffect, useState } from 'react';
import { Accepted, Confirm, Declined, Gallery, Welcome } from './screens/onboarding';
import { Done, PortraitStep, Sorting } from './screens/ceremony';
import { BigMap, Diary, Home, Nav, Profile } from './screens/main';
import { Admin } from './screens/admin';
import { HomeIntro } from './screens/intro';
import { ProtoPanel } from './screens/proto';
import { updProf, useStore } from './store';
import { SvgDefs } from './ui/art';

const sysReduce = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

export default function App() {
  const [s, set] = useStore();
  const [accepted, setAccepted] = useState(false);
  const [big, setBig] = useState(false);
  const [admin, setAdmin] = useState(() => location.hash === '#admin');
  const reduce = s.reduce || sysReduce();
  const [intro, setIntro] = useState(() => s.stage === 'app' && s.tab === 'inicio' && location.hash !== '#admin');
  const [introShown, setIntroShown] = useState(intro);

  useEffect(() => {
    const f = () => setAdmin(location.hash === '#admin');
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  useEffect(() => { document.documentElement.classList.toggle('rm', reduce); }, [reduce]);
  useEffect(() => { window.scrollTo(0, 0); }, [s.stage, s.tab, admin]);
  useEffect(() => {
    if (!s.justArrived) return;
    const t = setTimeout(() => set(st => ({ ...st, justArrived: undefined })), 6000);
    return () => clearTimeout(t);
  }, [s.justArrived]);

  const me = s.profs.find(p => p.id === s.me);
  const go = (stage: typeof s.stage) => set(st => ({ ...st, stage }));
  const openAdmin = () => { try { location.hash = 'admin'; } catch { } setAdmin(true); };
  const exitAdmin = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch { } setAdmin(false); };

  let view: React.ReactNode;
  if (admin) view = <Admin s={s} set={set} onExit={exitAdmin} />;
  else if (s.stage === 'welcome') view = <Welcome reduce={reduce} onNext={() => go('gallery')} />;
  else if (s.stage === 'gallery' || !me) view = <Gallery profs={s.profs} me={s.me} onBack={() => go('welcome')} onOpen={id => set(st => ({ ...st, me: id, stage: 'confirm' }))} />;
  else if (s.stage === 'confirm')
    view = accepted
      ? <Accepted p={me} reduce={reduce} onDone={() => { setAccepted(false); go('sorting'); }} />
      : <Confirm p={me} onBack={() => go('gallery')}
          onDecline={() => set(st => ({ ...updProf(st, me.id, { status: 'rechazado' }), stage: 'declined' }))}
          onAccept={() => { set(st => updProf(st, me.id, { status: 'confirmado', confirmedAt: Date.now() })); setAccepted(true); }} />;
  else if (s.stage === 'declined') view = <Declined p={me} onUndo={() => set(st => ({ ...updProf(st, me.id, { status: 'pendiente' }), stage: 'confirm' }))} />;
  else if (s.stage === 'sorting')
    view = <Sorting p={me} reduce={reduce} onAnswer={i => set(st => updProf(st, me.id, { hatAnswer: i }))}
      onContinue={() => set(st => ({ ...updProf(st, me.id, { houseRevealed: true }), stage: 'portrait' }))} />;
  else if (s.stage === 'portrait')
    view = <PortraitStep p={me} onSkip={() => go('done')} onSave={photo => set(st => ({ ...updProf(st, me.id, { photo, houseRevealed: true }), stage: 'done' }))} />;
  else if (s.stage === 'done') view = <Done reduce={reduce} onDone={() => { set(st => ({ ...updProf(st, me.id, { houseRevealed: true }), stage: 'app', tab: 'inicio', justArrived: me.id })); if (!reduce) { setIntro(true); setIntroShown(true); } }} />;
  else {
    const tabView = s.tab === 'diario'
      ? <Diary me={me} profs={s.profs} posts={s.posts} setPosts={f => set(st => ({ ...st, posts: f(st.posts) }))} />
      : s.tab === 'perfil'
        ? <Profile me={me} reduce={s.reduce} onReduce={b => set(st => ({ ...st, reduce: b }))} onPhoto={photo => set(st => updProf(st, me.id, { photo }))} onAvatar={avatar => set(st => updProf(st, me.id, { avatar }))} />
        : <Home me={me} profs={s.profs} started={s.eventStarted} arrived={s.justArrived} onBig={() => setBig(true)} intro={introShown && !reduce} />;
    view = (
      <div className="shell">
        <div key={s.tab} className="tab-fade">{tabView}</div>
        <Nav tab={s.tab} onTab={tab => { if (tab === 'inicio' && s.tab !== 'inicio' && !reduce) { setIntro(true); setIntroShown(true); } else if (tab !== 'inicio') setIntroShown(false); set(st => ({ ...st, tab })); }} />
        {intro && !reduce && <HomeIntro onDone={() => setIntro(false)} />}
        {big && <BigMap me={me} profs={s.profs} onClose={() => setBig(false)} />}
      </div>
    );
  }

  return (
    <>
      <SvgDefs />
      <div key={admin ? 'admin' : s.stage} className="stage-fade">{view}</div>
      {!admin && __APP_ENV__ !== 'production' && <ProtoPanel s={s} set={set} onAdmin={openAdmin} />}
      {__APP_ENV__ === 'preview' && <div className="env-badge" aria-hidden="true">Versión de prueba</div>}
    </>
  );
}
