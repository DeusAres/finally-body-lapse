// The app without a connection. Our files: from the network when there is one, so an update is never late; the copy otherwise.
// vendor/ is large and changes only with its version: from the copy first. Change VENDOR when something in vendor/ changes.
const APP = 'body-lapse-app', VENDOR = 'body-lapse-vendor-1';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['align', 'dial', 'draw', 'figure', 'film', 'filmview', 'home', 'level', 'mp4', 'pose', 'project', 'store', 'voice'].map((n) => `lib/${n}.js`)];

self.addEventListener('install', (e) => e.waitUntil(caches.open(APP).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
// Only our own copies: other apps live at the same address.
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith('body-lapse-') && k !== APP && k !== VENDOR).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));

async function keep(name, req, res) {
  if (res.ok) await (await caches.open(name)).put(req, res.clone()).catch(() => {}); // a full disk: it still works online
  return res;
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const copy = (name) => caches.open(name).then((c) => c.match(e.request, { ignoreSearch: true }));
  if (url.pathname.includes('/vendor/')) e.respondWith(copy(VENDOR).then((hit) => hit ?? fetch(e.request).then((res) => keep(VENDOR, e.request, res))));
  else e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => keep(APP, e.request, res)).catch(async () => await copy(APP) ?? Response.error()));
});
