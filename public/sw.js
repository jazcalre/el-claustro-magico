// Service worker: permite instalar El Claustro como app y recibe la Correspondencia mágica (Web Push).
// No guarda datos de los invitados.
const CACHE = 'claustro-v4';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/', '/manifest.webmanifest', '/icon-192.png']))); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const r = e.request;
  const u = new URL(r.url);
  // Nunca guardar datos privados (fotos, API) ni recursos de otros sitios.
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  // Red primero; si no hay conexión, lo último guardado.
  e.respondWith(fetch(r).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); return res; }).catch(() => caches.match(r).then(m => m || caches.match('/'))));
});

// ── Correspondencia mágica ──
// Prioridad: el número rojo del ícono. El aviso es uno solo (se reemplaza), silencioso y sin vibrar.
const apple = /iPhone|iPad|iPod|Macintosh/.test(self.navigator.userAgent);
async function badge(n) {
  try { if (n > 0) await self.navigator.setAppBadge?.(n); else await self.navigator.clearAppBadge?.(); } catch { /* el sistema no lo permite */ }
}
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  e.waitUntil((async () => {
    await badge(d.n || 0);
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    wins.forEach(c => c.postMessage({ tipo: 'correspondencia', n: d.n || 0 }));
    // Con la app abierta y a la vista no hace falta aviso (la campana se actualiza sola).
    // En iPhone el sistema exige mostrar algo en cada push, así que ahí se muestra igual.
    if (!apple && wins.some(c => c.focused && c.visibilityState === 'visible')) return;
    const n = d.n || 0;
    await self.registration.showNotification(d.titulo || 'Correspondencia mágica', {
      body: (d.cuerpo || 'Llegó una lechuza al Claustro.') + (n > 1 ? ` · ${n} cartas sin leer` : ''),
      tag: 'correspondencia', renotify: false, silent: true, icon: '/icon-192.png',
      data: { destino: d.destino || '' },
    });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const destino = e.notification.data?.destino || '';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find(c => new URL(c.url).origin === location.origin);
    if (w) { await w.focus().catch(() => { }); w.postMessage({ tipo: 'ir', destino }); return; }
    await self.clients.openWindow('/' + (destino ? '?ir=' + encodeURIComponent(destino) : ''));
  })());
});
