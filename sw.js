/* 틀린그림 돋보기 — 서비스워커
 * - BUILD 값은 GitHub Actions 배포 때 커밋 해시로 자동 교체됩니다 (.github/workflows/pages.yml).
 * - 전략: 네트워크 우선(항상 최신) → 실패하거나 느리면 캐시(오프라인).
 * - BUILD가 바뀌면 새 서비스워커가 즉시 활성화되고 앱이 "새 버전" 안내를 띄웁니다.
 */
const BUILD = '__BUILD__';
const CACHE = 'spot-' + BUILD;
const CORE = [
  './', './index.html', './style.css', './app.js', './core.js', './job.js', './worker.js',
  './manifest.webmanifest', './privacy.html',
  './icons/icon-192.png', './icons/icon-512.png', './icons/favicon-32.png', './icons/apple-touch-icon.png'
];
const NETWORK_TIMEOUT = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(CORE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // 같은 github.io 주소의 다른 앱 캐시는 건드리지 않도록 'spot-' 만 정리
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('spot-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function networkFirst(request) {
  return new Promise((resolve) => {
    let settled = false;
    const fromCache = () =>
      caches.open(CACHE).then((c) => c.match(request, { ignoreSearch: true })
        .then((hit) => hit || (request.mode === 'navigate' ? c.match('./index.html') : undefined)));

    const timer = setTimeout(() => {
      fromCache().then((hit) => { if (hit && !settled) { settled = true; resolve(hit); } });
    }, NETWORK_TIMEOUT);

    fetch(request, { cache: 'no-cache' })
      .then((res) => {
        clearTimeout(timer);
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => {});
        }
        if (!settled) { settled = true; resolve(res); }
      })
      .catch(() => {
        clearTimeout(timer);
        if (settled) return;
        fromCache().then((hit) => { settled = true; resolve(hit || Response.error()); });
      });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(networkFirst(req));
});
