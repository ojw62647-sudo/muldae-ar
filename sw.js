/* 물때랑 — 서비스 워커
 * 앱 껍데기(index/css/js/아이콘)는 캐시해서 오프라인에서도 열리고,
 * 조석 데이터(/api/tide 중계 서버 · apis.data.go.kr)는 항상 네트워크에서 새로 받아옵니다.
 */
var VERSION = 'tidear-v1.4.2';
var CORE = [
  './',
  './index.html',
  './privacy.html',
  './styles.css',
  './app.js',
  './stations.js',
  './beaches.js',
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
      var stale = keys.filter(function (k) { return k !== VERSION; });
      return Promise.all(stale.map(function (k) { return caches.delete(k); }))
        .then(function () { return stale.length > 0; });
    }).then(function (upgraded) {
      return self.clients.claim().then(function () {
        /* 예전 캐시가 있던 업그레이드라면(버전이 바뀌었다면) 이미 열려 있는
           화면을 한 번 새로 열어 새 CSS/JS를 보여줍니다. 예전 버전의 app.js에는
           새로고침 코드가 없으니 여기서 해 줍니다.
           ※ activate 처리 중에 navigate를 기다리면 서로 막히므로, 활성화가
             끝난 뒤(타이머)에 부릅니다. */
        if (upgraded) setTimeout(reloadClients, 0);
      });
    })
  );
});

function reloadClients() {
  self.clients.matchAll({ type: 'window' }).then(function (list) {
    list.forEach(function (c) {
      try { c.navigate(c.url).catch(function () {}); } catch (e) {}
    });
  });
}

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
