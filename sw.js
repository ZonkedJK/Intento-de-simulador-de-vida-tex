/* Mil Vidas — sin conexión: primero la red y, si falla, la copia (así no se mezclan archivos viejos y nuevos). */
'use strict';
const CACHE = 'milvidas-v1';
// Todo lo que carga index.html, más la privacidad. tests/app.test.js exige que la lista esté completa.
const FILES = [
  './',
  'index.html',
  'privacidad.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/core/util.js',
  'js/core/state.js',
  'js/core/fx.js',
  'js/core/events.js',
  'js/data/countries.js',
  'js/data/education.js',
  'js/data/careers.js',
  'js/data/work.js',
  'js/data/sports.js',
  'js/data/world.js',
  'js/data/realty.js',
  'js/data/talkcat.js',
  'js/data/memory.js',
  'js/data/goals.js',
  'js/data/gifts.js',
  'js/data/news.js',
  'js/data/works.js',
  'js/data/challenges.js',
  'js/data/licenses.js',
  'js/data/islands.js',
  'js/data/cars.js',
  'js/data/companies.js',
  'js/data/personality.js',
  'js/data/school.js',
  'js/systems/world.js',
  'js/systems/people.js',
  'js/systems/personality.js',
  'js/systems/health.js',
  'js/systems/edu.js',
  'js/systems/school.js',
  'js/systems/career.js',
  'js/systems/workplace.js',
  'js/systems/sports.js',
  'js/systems/tattoo.js',
  'js/systems/works.js',
  'js/systems/challenge.js',
  'js/systems/license.js',
  'js/systems/vehicles.js',
  'js/systems/island.js',
  'js/systems/music.js',
  'js/systems/mythic.js',
  'js/systems/talkcat.js',
  'js/systems/memory.js',
  'js/systems/cars.js',
  'js/systems/wellbeing.js',
  'js/systems/history.js',
  'js/systems/company.js',
  'js/systems/studio.js',
  'js/systems/agency.js',
  'js/systems/market.js',
  'js/systems/realty.js',
  'js/systems/money.js',
  'js/systems/insurance.js',
  'js/systems/retirement.js',
  'js/systems/dirty.js',
  'js/systems/crime.js',
  'js/systems/rels.js',
  'js/systems/save.js',
  'js/systems/legacy.js',
  'js/systems/year.js',
  'js/data/activities.js',
  'js/data/events/infancia.js',
  'js/data/events/adolescencia.js',
  'js/data/events/adultez.js',
  'js/data/events/vejez.js',
  'js/data/events/general.js',
  'js/data/events/deportes.js',
  'js/data/events/trabajo.js',
  'js/data/events/dinero.js',
  'js/data/events/gato.js',
  'js/data/events/memoria.js',
  'js/data/events/escuela.js',
  'js/ui/dom.js',
  'js/ui/avatar.js',
  'js/ui/scenes.js',
  'js/ui/anim.js',
  'js/ui/main.js',
  'js/ui/sheets.js',
  'js/ui/tattoo.js',
  'js/ui/works.js',
  'js/ui/signs.js',
  'js/ui/quiz.js',
  'js/ui/island.js',
  'js/ui/cars.js',
  'js/ui/charts.js',
  'js/ui/companies.js',
  'js/ui/studio.js',
  'js/ui/agency.js',
  'js/ui/market.js',
  'js/ui/screens.js',
  'js/ui/app.js',
  'fonts/atkinson-hyperlegible-latin-400-normal.woff2',
  'fonts/atkinson-hyperlegible-latin-ext-400-normal.woff2',
  'fonts/atkinson-hyperlegible-latin-700-normal.woff2',
  'fonts/atkinson-hyperlegible-latin-ext-700-normal.woff2',
  'fonts/shantell-sans-latin-400-normal.woff2',
  'fonts/shantell-sans-latin-ext-400-normal.woff2',
  'fonts/shantell-sans-latin-500-normal.woff2',
  'fonts/shantell-sans-latin-ext-500-normal.woff2',
  'fonts/shantell-sans-latin-700-normal.woff2',
  'fonts/shantell-sans-latin-ext-700-normal.woff2',
  'fonts/shantell-sans-latin-800-normal.woff2',
  'fonts/shantell-sans-latin-ext-800-normal.woff2',
  'icons/icono.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // En el mismo dominio puede haber otras apps (GitHub Pages): solo se borran las cachés propias.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('milvidas-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req).then((res) => {
    // La copia se refresca con lo último que llegó bien, solo para los archivos de la lista.
    if (res.ok && FILES.some((f) => new URL(f, self.location.href).href === req.url)) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
    }
    return res;
  }).catch(() => caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true })
    .then((hit) => hit || (req.mode === 'navigate' ? c.match('./') : Response.error())))));
});
