// Correspondencia mágica (notificaciones): datos, badge del ícono y Web Push.
import { useEffect, useState } from 'react';
import { api } from '../remote';

export type TipoNotif = 'comentario' | 'respuesta' | 'reaccion' | 'publicacion' | 'mision' | 'votacion' | 'comunicado' | 'presencial';
export interface Carta { id: string; de: string | null; tipo: TipoNotif; texto: string; extracto: string | null; destino: string; t: number; leida: boolean }
export interface Correo { items: Carta[]; noLeidas: number; vapid: string | null; sinInstalar?: boolean }

const EP = '/api/notificaciones';
export const fetchCorreo = (code: string) => api('GET', code, undefined, EP) as Promise<Correo>;
export const leer = (code: string, ids: string[]) => api('POST', code, { accion: 'leer', ids }, EP);
export const leerTodas = (code: string) => api('POST', code, { accion: 'leer_todas' }, EP);

/* ── Número rojo del ícono de la app instalada (Badging API) ── */
export function ponerBadge(n: number) {
  const nav = navigator as any;
  try {
    if (n > 0) nav.setAppBadge?.(n)?.catch?.(() => { });
    else nav.clearAppBadge?.()?.catch?.(() => { });
  } catch { /* el sistema no lo permite */ }
}

/* ── Avisos al celular (Web Push) ── */
export type EstadoAvisos = 'activos' | 'inactivos' | 'bloqueados' | 'instalar' | 'no-disponible' | 'sin-configurar';
const ua = () => navigator.userAgent || '';
export const esApple = () => /iPhone|iPad|iPod/.test(ua()) || (/Macintosh/.test(ua()) && navigator.maxTouchPoints > 1);
export const instalada = () => { try { return matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true; } catch { return false; } };
const hayPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function clave(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function registro() {
  // El service worker se registra al cargar la web publicada; si todavía no terminó, lo esperamos un poco.
  const r = await navigator.serviceWorker.getRegistration();
  if (r) return r;
  return Promise.race([navigator.serviceWorker.ready, new Promise<undefined>(res => setTimeout(() => res(undefined), 4000))]);
}

export async function estadoAvisos(vapid: string | null): Promise<EstadoAvisos> {
  if (!hayPush()) return esApple() && !instalada() ? 'instalar' : 'no-disponible';
  if (!vapid) return 'sin-configurar';
  if (Notification.permission === 'denied') return 'bloqueados';
  if (Notification.permission !== 'granted') return 'inactivos';
  const r = await registro();
  const sub = await r?.pushManager.getSubscription();
  return sub ? 'activos' : 'inactivos';
}

const dispositivo = () => {
  const u = ua();
  return (/iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Otro') + (instalada() ? ' · app' : ' · navegador');
};

/** Pide permiso (tiene que ser con un toque del usuario) y guarda este celular en el servidor. */
export async function activarAvisos(code: string, vapid: string): Promise<EstadoAvisos> {
  if (!hayPush()) return esApple() && !instalada() ? 'instalar' : 'no-disponible';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'bloqueados' : 'inactivos';
  const r = await registro();
  if (!r) return 'no-disponible';
  let sub = await r.pushManager.getSubscription();
  if (!sub) sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave(vapid) });
  await api('POST', code, { accion: 'suscribir', sub: sub.toJSON(), dispositivo: dispositivo() }, EP);
  return 'activos';
}
export async function desactivarAvisos(code: string): Promise<EstadoAvisos> {
  const r = await registro();
  const sub = await r?.pushManager.getSubscription();
  if (sub) { await api('POST', code, { accion: 'desuscribir', endpoint: sub.endpoint }, EP).catch(() => { }); await sub.unsubscribe().catch(() => false); }
  return 'inactivos';
}
/** Si ya tenía los avisos activos, vuelve a confirmar el celular en el servidor (por si cambió la suscripción). */
export async function renovarAvisos(code: string) {
  try {
    if (!hayPush() || Notification.permission !== 'granted') return;
    const sub = await (await registro())?.pushManager.getSubscription();
    if (sub) await api('POST', code, { accion: 'suscribir', sub: sub.toJSON(), dispositivo: dispositivo() }, EP);
  } catch { /* se intenta en la próxima apertura */ }
}

/* ── Foco: a qué publicación, comentario o entrega lleva una carta ── */
export interface Foco { obj: string; cmt?: string; n: number }
let foco: Foco | undefined;
const subs = new Set<(f?: Foco) => void>();
export function enfocar(obj: string, cmt?: string) {
  foco = { obj, cmt, n: Date.now() };
  subs.forEach(f => f(foco));
  // Espera a que la sección cargue y desplaza la pantalla hasta el elemento, con un destello dorado.
  let tries = 0;
  const go = () => {
    const el = (cmt && document.getElementById('cmt-' + cmt)) || document.getElementById('obj-' + obj);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('cm-foco'); void (el as HTMLElement).offsetWidth; el.classList.add('cm-foco');
      setTimeout(() => el.classList.remove('cm-foco'), 2600);
    } else if (++tries < 30) setTimeout(go, 250);
  };
  setTimeout(go, 350);
}
export function useFoco() {
  const [f, setF] = useState<Foco | undefined>(foco);
  useEffect(() => { subs.add(setF); return () => { subs.delete(setF); }; }, []);
  return f;
}
