const CACHE = 'gt-1.0.0';
const CORE = new URL('../study-core/', location.href).href;
const OWN = ['./', 'index.html', 'course.json', 'lang.js', 'strings.json', 'help.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'app-release.json'];

async function precache() {
  const c = await caches.open(CACHE);
  const course = await (await fetch('course.json', { cache: 'no-cache' })).json();
  const own = [...OWN, ...Object.values(course.data || {}), ...Object.values(course.packs || {})];
  const core = await (await fetch(new URL('core/1/files.json', CORE), { cache: 'no-cache' })).json();
  await c.addAll([...own, ...core.map(f => new URL(f, CORE).href)]);
}

self.addEventListener('install', e => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cached = await caches.match(e.request, { ignoreSearch: true });
    const ctrl = new AbortController();
    const net = fetch(e.request.url, { cache: 'no-cache', signal: ctrl.signal }).then(r => {
      if (r.ok) {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return r;
    });
    if (!cached) return net;
    const timer = new Promise(res => setTimeout(() => res(null), 2500));
    const r = await Promise.race([net.catch(() => null), timer]);
    if (r) return r;
    net.catch(() => {});
    return cached;
  })());
});
