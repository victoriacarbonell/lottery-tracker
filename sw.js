/**
 * Service worker: lets the installed app open without a connection.
 * Strategy: network first (so updates arrive), cached copy when offline.
 * Bump CACHE_NAME whenever the list of files changes.
 */
const CACHE_NAME = 'decimos-v29';
const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/analytics.js',
  'js/app.js',
  'js/backup/backup-actions.js',
  'js/backup/backup.js',
  'js/backup/move-dialogs.js',
  'js/backup/move.js',
  'js/boot.js',
  'js/cloud/account-dialog.js',
  'js/cloud/account-views.js',
  'js/cloud/account.js',
  'js/cloud/captcha.js',
  'js/cloud/cloud.js',
  'js/cloud/credentials.js',
  'js/cloud/secrets.js',
  'js/cloud/uploader.js',
  'js/config.js',
  'js/core/calculations.js',
  'js/core/games.js',
  'js/core/merge.js',
  'js/core/migrate.js',
  'js/core/model.js',
  'js/core/storage.js',
  'js/core/store.js',
  'js/home/card-drag.js',
  'js/home/countdown.js',
  'js/home/install.js',
  'js/home/news.js',
  'js/home/settings.js',
  'js/home/text-size.js',
  'js/home/theme.js',
  'js/home/tour.js',
  'js/people/money-views.js',
  'js/people/people-actions.js',
  'js/people/people-tools.js',
  'js/shared/dialogs.js',
  'js/shared/haptics.js',
  'js/shared/photos.js',
  'js/shared/swipe.js',
  'js/shared/utils.js',
  'js/shared/views.js',
  'js/tickets/assistant.js',
  'js/tickets/bets-editor.js',
  'js/tickets/calendar.js',
  'js/tickets/describe.js',
  'js/tickets/photo-picker.js',
  'js/tickets/shares-editor.js',
  'js/tickets/shares-text.js',
  'js/tickets/ticket-actions.js',
  'js/tickets/ticket-detail.js',
  'js/tickets/ticket-fields.js',
  'js/tickets/ticket-form.js',
  'js/tickets/ticket-views.js',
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
