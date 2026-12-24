/**
 * Service worker: lets the installed app open without a connection.
 * Strategy: network first (so updates arrive), cached copy when offline.
 * Bump CACHE_NAME whenever the list of files changes.
 */
const CACHE_NAME = 'decimos-v28';
const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/account-dialog.js',
  'js/account-views.js',
  'js/account.js',
  'js/analytics.js',
  'js/app.js',
  'js/assistant.js',
  'js/backup-actions.js',
  'js/backup.js',
  'js/bets-editor.js',
  'js/boot.js',
  'js/calculations.js',
  'js/calendar.js',
  'js/captcha.js',
  'js/card-drag.js',
  'js/cloud.js',
  'js/config.js',
  'js/countdown.js',
  'js/credentials.js',
  'js/describe.js',
  'js/dialogs.js',
  'js/games.js',
  'js/haptics.js',
  'js/install.js',
  'js/merge.js',
  'js/migrate.js',
  'js/model.js',
  'js/money-views.js',
  'js/move-dialogs.js',
  'js/move.js',
  'js/news.js',
  'js/people-actions.js',
  'js/people-tools.js',
  'js/photo-picker.js',
  'js/photos.js',
  'js/secrets.js',
  'js/shares-editor.js',
  'js/shares-text.js',
  'js/storage.js',
  'js/store.js',
  'js/swipe.js',
  'js/text-size.js',
  'js/theme.js',
  'js/ticket-actions.js',
  'js/ticket-detail.js',
  'js/ticket-fields.js',
  'js/ticket-form.js',
  'js/ticket-views.js',
  'js/tour.js',
  'js/uploader.js',
  'js/utils.js',
  'js/views.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  // Only the app's own files: fonts, the cloud and anything else from another site go
  // straight to the network, under the page's own security policy.
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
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
