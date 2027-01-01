// Last year's player shares this site's cache storage, so only ever touch our own caches.
const CACHE_PREFIX = 'uha-2027-';
const CACHE_NAME = CACHE_PREFIX + 'v1';
const APP_FILES = ['./', 'songs.js', 'sounds/gunshots.wav', 'sounds/needle-scratch.wav', 'sounds/shootout-2.wav'];
const NETWORK_TIMEOUT_MS = 3000;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(APP_FILES.map((f) => new Request(f, { cache: 'reload' })))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(url.pathname.includes('/songs/') ? song(event.request) : appFile(event));
});

// Songs: cache first. They are only cached by the page's download button.
async function song(request) {
  if (request.cache === 'reload') return fetch(request); // the download button wants a fresh copy
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request.url);
  if (!cached) return fetch(request);

  // Safari will not play a cached song unless range requests get a proper 206 reply.
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!range || (!range[1] && !range[2])) return cached;
  const blob = await cached.blob();
  const start = range[1] ? Number(range[1]) : Math.max(0, blob.size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), blob.size - 1) : blob.size - 1;
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${blob.size}` } });
  }
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${blob.size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

// Everything else: network first so updates arrive, but don't hang on poor hall signal.
async function appFile(event) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(event.request, { ignoreSearch: true });
  // no-cache: check with the server, or the browser can hand back an old copy for a while.
  const network = fetch(event.request, { cache: 'no-cache' }).then(async (response) => {
    if (response.status === 200) await cache.put(event.request, response.clone());
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  if (!cached) return network;
  const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_TIMEOUT_MS));
  return Promise.race([network.then((r) => (r.ok ? r : cached), () => cached), timeout]);
}
