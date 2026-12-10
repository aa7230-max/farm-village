/* 팜게임 서비스 워커 — 휴대폰 홈 화면에 '앱'처럼 설치할 수 있게 해요.
   · 게임 코드(html/js/json)는 항상 인터넷에서 새로 받아요(네트워크 우선) → 업데이트가 바로 반영돼요.
     인터넷이 끊겼을 때만 저장해 둔 것을 써요.
   · 손 인식 모델(vendor/mediapipe, 약 30MB)은 한 번 받으면 저장해 두고 다시 써요
     → 두 번째부터는 손 조작이 훨씬 빨리 켜져요. */
const CACHE = 'farm-static-v1';
const BIG = /\/vendor\/mediapipe\//;   // 버전이 고정된 큰 파일만 저장해 두고 다시 써요

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k.startsWith('farm-')) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // 온라인(Supabase)·외부 주소는 건드리지 않아요
  if (BIG.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.status === 200) c.put(req, res.clone()).catch(() => { });
      return res;
    })());
    return;
  }
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok && res.status === 200 && /\.(html|js|json|webmanifest|css)$|\/$/.test(url.pathname)) {
        const c = await caches.open(CACHE);
        c.put(req, res.clone()).catch(() => { });
      }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: /\.html$|\/$/.test(url.pathname) });
      if (hit) return hit;
      throw err;
    }
  })());
});
