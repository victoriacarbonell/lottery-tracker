/**
 * Service worker: lets the installed app open without a connection.
 * Strategy: network first (so updates arrive), cached copy when offline.
 * Bump CACHE_NAME whenever the list of files changes.
 */
const CACHE_NAME = 'decimos-v9';
const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'manifest-xmas.webmanifest',
  'css/styles.css',
  'js/app.js',
  'js/assistant.js',
  'js/backup.js',
  'js/calculations.js',
  'js/cloud.js',
  'js/config.js',
  'js/countdown.js',
  'js/describe.js',
  'js/dialogs.js',
  'js/games.js',
  'js/model.js',
  'js/people-tools.js',
  'js/photos.js',
  'js/storage.js',
  'js/text-size.js',
  'js/ticket-form.js',
  'js/tour.js',
  'js/utils.js',
  'js/views.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/xmas/icon-192.png',
  'icons/xmas/icon-512.png',
  'icons/xmas/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok && new URL(event.request.url).origin === location.origin) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(event.request, { ignoreSearch: true }).then((cached) => cached ?? caches.match('index.html')),
      ),
  );
});
