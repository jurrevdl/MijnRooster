// Zorgt dat de app snel en ook zonder internet opent. Bewaart alleen de app zelf, nooit roosters.
// Let op: verhoog het nummer bij elke wijziging aan de app, anders krijgt niemand de nieuwe versie.
'use strict';
const VOOR = 'mijnrooster-', CACHE = VOOR + 'v12';
const SCHIL = ['./', 'index.html', 'stijl.css', 'ruilen.css', 'thema.js', 'lezer.js', 'slim.js', 'voorbeeld.js', 'verbinding.js', 'app.js', 'ruilen.js', 'manifest.webmanifest',
  'icoon-192.png', 'icoon-512.png', 'icoon-maskable-512.png', 'apple-touch-icon.png'];
const url = (p) => new URL(p, self.registration.scope).href;

// Haalt alle bestanden in een keer op. Lukt er een niet, dan blijft de oude versie gewoon werken.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SCHIL.map((p) => new Request(url(p), { cache: 'reload' })))));
});
// De app vraagt hierom als alles op het scherm al geladen is. Zo komen er nooit twee versies door elkaar.
self.addEventListener('message', (e) => { if (e.data === 'neem over') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((k) => Promise.all(k.filter((n) => n.startsWith(VOOR) && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

// Altijd uit de bewaarde set van deze versie. Alleen als daar iets mist: het internet.
// Het ophalen van roosters bij het hulpje gaat hier helemaal langs.
const BEKEND = new Set(SCHIL.map(url));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin + '/')) return;
  const u = new URL(e.request.url), kaal = u.origin + u.pathname;
  if (BEKEND.has(kaal)) e.respondWith(caches.open(CACHE).then((c) => c.match(kaal)).then((r) => r || fetch(kaal, { cache: 'no-cache' })));
});
