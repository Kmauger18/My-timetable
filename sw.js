// Service worker de My Timetable
// - Fichiers du site : réseau d'abord (toujours la dernière version), cache si hors ligne ou réseau lent
// - SDK Firebase et pdf.js (URL versionnées, immuables) : cache d'abord
// - Firestore / Auth / IA : jamais interceptés
const VERSION = 'v3';
const SHELL = `mt-shell-${VERSION}`;
const LIBS = 'mt-libs-v1';
const ASSETS = [
  './', './index.html', './css/style.css', './js/app.js', './js/store.js', './js/firebase-config.js',
  './manifest.webmanifest', './assets/logo.svg', './assets/icon-192.png',
];
const LIB_HOSTS = ['www.gstatic.com', 'cdn.jsdelivr.net'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = new Set([SHELL, LIBS]);
    for (const k of await caches.keys()) if (!keep.has(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Bibliothèques versionnées : cache d'abord
  if (LIB_HOSTS.includes(url.hostname) && (/\/firebasejs\/\d/.test(url.pathname) || /pdfjs-dist@\d/.test(url.pathname))) {
    e.respondWith(caches.open(LIBS).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;

  // Site (page, CSS, JS, images) : réseau d'abord pour rester à jour,
  // cache si hors ligne ou si le réseau met plus de 3 s à répondre
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    const key = req.mode === 'navigate' ? './index.html' : req;
    const net = fetch(req).then((res) => { if (res.ok) c.put(key, res.clone()); return res; });
    net.catch(() => {});
    const slow = new Promise((r) => setTimeout(r, 3000)).then(() => c.match(key));
    try {
      const first = await Promise.race([net, slow]);
      if (first) return first;
      return await net;
    } catch {
      return (await c.match(key)) || Response.error();
    }
  })());
});
