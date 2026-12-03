'use strict';
const PREFIX = 'flexocalc-pro-', CACHE = PREFIX + '2.5.1';
const FILES = ['./', './index.html', './styles.css?v=2.5.1', './core.js?v=2.5.1', './app.js?v=2.5.1', './account.js?v=2.5.1', './billing.js?v=2.5.1', './manifest.json', './icon.svg', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
self.addEventListener('message', e => { if (e.data?.type === 'ACTIVATE') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.pathname.startsWith('/api/')) return;
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    if (e.request.mode === 'navigate') {
      try { const response = await fetch(e.request, {cache:'no-store'}); if(response.ok) return response; } catch (_) {}
      return cache.match('./index.html');
    }
    const exact = await cache.match(e.request);
    if (exact) return exact;
    try { return await fetch(e.request); }
    catch (error) { if (e.request.mode === 'navigate') return cache.match('./index.html'); throw error; }
  }));
});
