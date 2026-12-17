/* 팟 게임 서비스 워커 — 휴대폰 홈 화면에 '앱'처럼 설치할 수 있게 해요.
   · 게임 코드(html/js/json)는 항상 인터넷에서 새로 받아요(네트워크 우선) → 업데이트가 바로 반영돼요.
     인터넷이 끊겼을 때만 저장해 둔 것을 써요.
   · 손 인식 모델(vendor/mediapipe, 약 30MB)은 한 번 받으면 따로 저장해 두고 계속 다시 써요
     → 코드 캐시를 새로 올려도 30MB를 또 받지 않아요. 두 번째부터는 손 조작이 훨씬 빨리 켜져요. */
const APP_VER = '2026.12.18.59';
const CACHE = 'farm-static-v2-' + APP_VER;   // 코드·화면 캐시 (버전이 바뀌면 예전 것을 지워요)
const BIG = 'farm-media-v1';                 // 손 인식 모델 — 버전과 무관하게 저장 유지
const BIG_RE = /\/vendor\/mediapipe\//;      // 버전이 고정된 큰 파일만 여기 저장

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k !== BIG) await caches.delete(k);   // 무겁게 쌓인 옛 캐시 전부 정리(손 모델 BIG만 유지)
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // 온라인(Supabase)·외부 주소는 건드리지 않아요
  if (BIG_RE.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(BIG);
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
      // 코드·화면은 브라우저 HTTP 캐시를 건너뛰고 항상 새로 받아요 (옛 화면이 남는 문제 방지)
      const isCode = /\.(html|js|json|webmanifest|css)$|\/$/.test(url.pathname);
      const res = await fetch(req, isCode ? { cache: 'no-store' } : undefined);
      if (res.ok && res.status === 200 && /\.(html|js|json|webmanifest|css)$|\/$/.test(url.pathname)) {   // 그림은 캐시에 쌓지 않아요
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
