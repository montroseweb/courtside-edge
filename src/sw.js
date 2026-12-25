/* Courtside Edge service worker. After one successful open the app launches from the phone itself, and new builds come
   straight from the GitHub repo, so a slow or frozen static host can no longer blank the app or pin it to an old build.
   Live data (ESPN / NBA / Kalshi / GitHub feed) always goes to the network. */
const V = 'ce-__VERSION__', LIVE = 'ce-live';
const SHELL = ['./manifest.json', './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png'];
const at = (p) => new URL(p, self.registration.scope).href;
// raw.githack.com/<user>/<repo>/<branch>/dist/ mirrors raw.githubusercontent.com/<same path>; any other host updates from itself
const SRC = () => { const s = new URL(self.registration.scope); return s.hostname === 'raw.githack.com' ? 'https://raw.githubusercontent.com' + s.pathname : s.href; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const whole = (h) => /__CEV='[0-9a-f]{10}'/.test(h) && /<\/html>\s*$/.test(h); // a complete build of this app, nothing else

async function pull() {
  const r = await fetch(SRC() + 'app.html', { cache: 'no-cache' }); if (!r.ok) throw new Error('status ' + r.status);
  const h = await r.text(); if (!whole(h)) throw new Error('incomplete');
  const c = await caches.open(LIVE), res = new Response(h, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  await c.put(at('./index.html'), res.clone()); return res;
}
self.addEventListener('install', (e) => {
  self.skipWaiting();
  // only the app itself is worth waiting for, and not for long; icons land when they land
  const icons = caches.open(V).then((c) => Promise.allSettled(SHELL.map((p) => c.add(at(p))))); icons.catch(() => { });
  e.waitUntil(Promise.race([pull().catch(() => { }), wait(8000)]));
});
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('ce-') && ![V, LIVE, 'ce-fonts'].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// phone alerts from the cloud watcher (tools/watch.js). Tapping one opens the app on that pick or game.
self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data.json(); } catch { }
  e.waitUntil(self.registration.showNotification(String(m.title || 'Courtside Edge'), { body: String(m.body || ''), icon: at('./icons/icon-192.png'), tag: String(m.title || 'ce'), data: { go: /^#(fast|game-\d+)$/.test(m.url) ? m.url : '' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const go = e.notification.data?.go || '';
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async (L) => { const c = L.find((x) => x.url.startsWith(self.registration.scope)); if (c) { await c.focus().catch(() => { }); return c.postMessage({ go }); } return self.clients.openWindow(at('./index.html') + go); }));
});
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url), scope = new URL(self.registration.scope);
  if (url.origin === scope.origin && (req.mode === 'navigate' || url.pathname === new URL('./index.html', scope).pathname) && (url.pathname === scope.pathname || url.pathname === new URL('./index.html', scope).pathname)) {
    e.respondWith((async () => {
      const saved = await (await caches.open(LIVE)).match(at('./index.html')), fresh = pull();
      fresh.catch(() => { }); e.waitUntil(fresh.catch(() => { }));
      // saved copy: give the newest build 1.2 s, then launch what is on the phone (the update lands for next time)
      if (saved) return Promise.race([fresh, wait(1200).then(() => saved)]).catch(() => saved);
      return fresh.catch(() => fetch(req));
    })());
    return;
  }
  if (url.origin === scope.origin && SHELL.map(at).includes(url.href)) { e.respondWith(caches.match(req).then((m) => m || fetch(req))); return; }
  if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open('ce-fonts').then(async (c) => { const m = await c.match(req); const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => m); return m || net; }));
  }
});
