// 나날노트 서비스 워커 (vite.config.js 가 빌드할 때 dist/sw.js 로 만든다)
// - 앱 파일(HTML·JS·CSS·아이콘)만 보관해 빨리 열리고, 새 버전이 올라오면 화면에 알린다
// - 드롭박스·AI·날씨 같은 바깥 요청은 건드리지 않는다 (학생 자료를 여기 보관하지 않음)
const VERSION = '__VERSION__';
const FILES = __FILES__;
const APP = `nanal-app-${VERSION}`;
const FONTS = 'nanal-fonts';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(APP);
    // 하나가 실패해도 나머지는 담는다
    await Promise.all(FILES.map((f) => c.add(new Request(f, { cache: 'reload' })).catch(() => {})));
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('nanal-app-') && k !== APP) await caches.delete(k);
    await self.clients.claim();
  })());
});

// 화면에서 [새로고침] 을 누르면 바로 새 버전으로
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 글꼴(구글 폰트)만 바깥 것 중에 보관
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith((async () => {
      const c = await caches.open(FONTS);
      const hit = await c.match(req);
      const net = fetch(req).then((r) => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;
  // 화면(HTML): 먼저 인터넷, 안 되면 보관본
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const r = await fetch(req);
        if (r.ok) (await caches.open(APP)).put('./', r.clone());
        return r;
      } catch {
        return (await caches.match('./', { cacheName: APP })) || Response.error();
      }
    })());
    return;
  }
  // 앱 파일(이름에 해시가 붙어 바뀌지 않음): 보관본 먼저
  e.respondWith((async () => {
    const hit = await caches.match(req, { cacheName: APP });
    if (hit) return hit;
    const r = await fetch(req);
    if (r.ok && url.pathname.includes('/assets/')) (await caches.open(APP)).put(req, r.clone());
    return r;
  })());
});
