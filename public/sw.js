const CACHE_NAME = 'modio-static-v2';
const STATIC_ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './assets/favicon.svg',
    './css/styles.css',
    './css/base.css',
    './css/controls.css',
    './css/mcu.css',
    './css/sequencer.css',
    './css/modal.css',
    './vendor/jszip.min.js',
    './js/app.js',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        )
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

    // Network-first so local updates take effect immediately, falling back to cache offline
    event.respondWith(
        fetch(req)
            .then((res) => {
                if (res.ok) {
                    const clone = res.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
                }
                return res;
            })
            .catch(() => caches.match(req))
    );
});
