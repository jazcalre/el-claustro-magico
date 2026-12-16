// Campana del encabezado y centro de notificaciones «Correspondencia mágica».
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Prof } from '../data';
import { agoText } from '../remote';
import { Avatar } from '../ui/avatar';
import { Icon } from '../ui/art';
import { MinistrySeal } from '../copa/art';
import { activarAvisos, Carta, Correo, desactivarAvisos, esApple, estadoAvisos, EstadoAvisos } from './api';
import './correo.css';

export function Campana({ n, onOpen }: { n: number; onOpen: () => void }) {
  const label = n ? `Correspondencia mágica: ${n} ${n === 1 ? 'carta sin leer' : 'cartas sin leer'}` : 'Correspondencia mágica';
  return (
    // En la versión de prueba el botón «Prototipo» ocupa la esquina: la campana baja un poco.
    <button className={'cm-bell' + (n ? ' has' : '') + (__APP_ENV__ !== 'production' ? ' below-proto' : '')} aria-label={label} onClick={onOpen}>
      <Icon name="bell" />
      {n > 0 && <b className="cm-count" aria-hidden="true">{n > 99 ? '99+' : n}</b>}
    </button>
  );
}

const ICONO: Record<Carta['tipo'], string> = {
  comentario: '✒', respuesta: '↩', reaccion: '♥', publicacion: '❦', mision: '✶', votacion: '⚖', comunicado: '⚜', presencial: '⚑',
};

function Aviso({ code, vapid }: { code: string; vapid: string | null }) {
  const [st, setSt] = useState<EstadoAvisos>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { estadoAvisos(vapid).then(setSt, () => setSt('no-disponible')); }, [vapid]);
  if (!st || st === 'sin-configurar') return null;
  const run = async (f: () => Promise<EstadoAvisos>) => { setBusy(true); setErr(''); try { setSt(await f()); } catch (e: any) { setErr(e?.message || 'No se pudo. Probá de nuevo.'); } setBusy(false); };
  return (
    <section className="cm-owl" aria-label="Avisos en este celular">
      <p className="cm-owl-t">Lechuza mensajera</p>
      {st === 'activos' && <>
        <p>Activa en este dispositivo: el ícono de El Claustro muestra cuántas cartas te esperan, sin sonidos.</p>
        <button className="link muted" disabled={busy} onClick={() => run(() => desactivarAvisos(code))}>Desactivar en este dispositivo</button>
      </>}
      {st === 'inactivos' && <>
        <p>Activala para ver en el ícono de la app el número de cartas sin leer. {esApple() ? 'El iPhone puede mostrar además un aviso discreto.' : 'Llega en silencio, sin sonidos.'}</p>
        <button className="btn small ghost" disabled={busy || !vapid} onClick={() => run(() => activarAvisos(code, vapid!))}>{busy ? 'Llamando a la lechuza…' : 'Activar en este celular'}</button>
      </>}
      {st === 'instalar' && <p>En iPhone, la lechuza solo llega a la app instalada: tocá <b>Compartir</b> → <b>Agregar a inicio</b> y abrí El Claustro desde ese ícono.</p>}
      {st === 'bloqueados' && <p>Este dispositivo tiene bloqueados los avisos de El Claustro. Podés habilitarlos desde la configuración de notificaciones del celular.</p>}
      {st === 'no-disponible' && <p>Este navegador no admite avisos. Igual vas a ver todas tus cartas acá, al abrir El Claustro.</p>}
      {err && <p className="error" role="alert">{err}</p>}
    </section>
  );
}

export function Correspondencia({ correo, profs, me, code, onClose, onGo, onReadAll }: {
  correo: Correo; profs: Prof[]; me: Prof; code: string; onClose: () => void; onGo: (c: Carta) => void; onReadAll: () => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, []);
  const { items, noLeidas } = correo;
  return createPortal(
    <div className="cm-modal" role="dialog" aria-modal="true" aria-labelledby="cm-title" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="cm-in">
        <header className="cm-head">
          <button className="icon-btn cm-x" aria-label="Cerrar" onClick={onClose}><Icon name="close" /></button>
          <svg className="cm-env" viewBox="0 0 64 44" aria-hidden="true">
            <rect x="2" y="2" width="60" height="40" rx="3" fill="#f3e4c2" stroke="#8a5a2b" strokeWidth="2" />
            <path d="M3 4l29 22L61 4" fill="none" stroke="#8a5a2b" strokeWidth="2" />
            <circle cx="32" cy="25" r="7.5" fill="#7a1d0e" /><path d="M29 25h6M32 22v6" stroke="#e8c56e" strokeWidth="1.4" />
          </svg>
          <h2 id="cm-title">Correspondencia mágica</h2>
          <p className="cm-sub">{noLeidas ? `${noLeidas} ${noLeidas === 1 ? 'carta sin abrir' : 'cartas sin abrir'}` : 'Todas tus cartas están leídas'}</p>
          {noLeidas > 0 && <button className="link cm-all" onClick={onReadAll}>Marcar todas como leídas</button>}
        </header>
        {correo.sinInstalar && <p className="info">La Correspondencia mágica todavía no está activada en la base del Claustro.</p>}
        {items.length === 0 && !correo.sinInstalar && <p className="cm-empty">Todavía no llegó ninguna lechuza. Cuando alguien comente, reaccione o el Ministerio anuncie novedades, vas a encontrarlo acá.</p>}
        <ul className="cm-list">
          {items.map(c => {
            const de = c.de ? profs.find(p => p.id === c.de) : undefined;
            return (
              <li key={c.id}>
                <button className={'cm-item ' + (c.leida ? 'read' : 'unread') + ' t-' + c.tipo} onClick={() => onGo(c)}>
                  <span className="cm-av">{c.de ? <Avatar p={de} size={42} /> : <MinistrySeal size={42} />}<i aria-hidden="true">{ICONO[c.tipo]}</i></span>
                  <span className="cm-body">
                    <span className="cm-txt"><b>{c.de ? (de?.id === me.id ? 'Vos' : de?.name || 'Un profesor') : 'Ministerio de Magia'}</b> {c.texto}</span>
                    {c.extracto && <span className="cm-ex">«{c.extracto}»</span>}
                    <span className="cm-ago">{agoText(c.t)}{!c.leida && <span className="sr-only"> · sin leer</span>}</span>
                  </span>
                  {!c.leida && <span className="cm-dot" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
        <Aviso code={code} vapid={correo.vapid} />
      </div>
    </div>,
    document.body
  );
}
