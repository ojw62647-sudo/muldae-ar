/* 물때 AR — 서비스 워커
 * 앱 껍데기(index/css/js/아이콘)는 캐시해서 오프라인에서도 열리고,
 * 조석 데이터(/api/tide 중계 서버 · apis.data.go.kr)는 항상 네트워크에서 새로 받아옵니다.
 */
var VERSION = 'tidear-v1.1.0';
var CORE = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './stations.js',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      return cache.addAll(CORE).catch(function () { return null; });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === VERSION ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url = new URL(req.url);

  /* 조석 API — 캐시하지 않고 네트워크로만 */
  if (url.hostname.indexOf('data.go.kr') >= 0) return;

  /* 중계 서버(/api/tide 등) — 같은 주소든 다른 주소든 캐시를 거치지 않음 */
  if (/(^|\/)api\//.test(url.pathname)) return;

  /* 다른 도메인 리소스는 건드리지 않음 */
  if (url.origin !== self.location.origin) return;

  /* 페이지 이동 — 네트워크 우선, 실패 시 캐시된 index */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(function () {
        return caches.match('./index.html').then(function (r) {
          return r || caches.match('./');
        });
      })
    );
    return;
  }

  /* 정적 파일 — 캐시 먼저 보여주고 뒤에서 갱신 */
  event.respondWith(
    caches.match(req).then(function (cached) {
      var fetched = fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(VERSION).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return cached; });
      return cached || fetched;
    })
  );
});
