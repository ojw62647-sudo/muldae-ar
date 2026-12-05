/* ══════════════════════════════════════════════════════════════
 * 물때랑 — app.js
 * 국립해양조사원 「조석예보(고·저조)」 공공데이터 + 기기 센서 AR
 * 의존성 없는 순수 바닐라 JS (빌드 도구 불필요)
 * ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ─────────────────────────── 상수 ─────────────────────────── */
  /* 데이터는 중계 서버(기본 `./api/tide`, Vercel Serverless Function)에서 받아옵니다.
   * API 키는 서버에만 있어 이용자 기기에는 남지 않습니다. */
  var DEFAULT_PROXY = './api/tide';
  var API_BASE = 'https://apis.data.go.kr/1192136/tideFcstHghLw/GetTideFcstHghLwApiService';
  var K_PROXY = 'tidear.proxy.v1';
  var K_APIKEY = 'tidear.apikey.v1';
  var DAY_MS = 86400000;
  var VFOV = 58;            /* 후면 카메라 세로 화각 가정값(도) */
  var M_PER_DEG = Math.PI / 180;

  var K_STATION = 'tidear.station.v1';
  var K_PLACE = 'tidear.place.v1';
  var K_TB = 'tidear.tb.v1';            /* TideBED 예측 캐시(고·저조 + 기준항) */
  var K_TBPOINT = 'tidear.tbpoint.v1';  /* 좌표 보정 기억 — 해변→가까운 해상 좌표 */
  var K_FAVS = 'tidear.favs.v1';
  var K_SETTINGS = 'tidear.settings.v1';
  var K_CACHE = 'tidear.cache.v1';
  var K_CAL = 'tidear.cal.v1';

  var STATION_MAP = {};
  (window.STATIONS || []).forEach(function (s) { STATION_MAP[s.code] = s; });
  var REGIONS = window.STATION_REGIONS || [];

  /* ── 전국 해수욕장 (beaches.js) ─────────────────────────────── */
  var BEACHES = window.BEACHES || [];
  var BEACH_MAP = {};
  BEACHES.forEach(function (b) { BEACH_MAP[b.id] = b; });

  /* ─────────────────────────── 도우미 ─────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function round1(v) { return Math.round(v * 10) / 10; }

  function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function keyToDate(k) {
    var p = k.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2], 0, 0, 0, 0);
  }
  function parseDT(s) {
    /* 'YYYY-MM-DD HH:MM' — Safari 호환을 위해 직접 파싱 */
    if (!s) return null;
    var m = String(s).trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0, 0);
  }
  function fmtHM(ms) {
    var d = new Date(ms);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtDur(ms) {
    var min = Math.max(0, Math.round(ms / 60000));
    var h = Math.floor(min / 60), m = min % 60;
    if (h <= 0) return m + '분';
    return h + '시간' + (m ? ' ' + m + '분' : '');
  }
  function dayName(d) { return ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]; }
  function fmtMD(d) { return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }

  /* 검색용 한글 정규화 — 공백·기호를 지우고, 자음만 입력해도 찾아지게(초성) */
  var CHOSUNG = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ',
    'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  function normKo(s) {
    return String(s || '').toLowerCase().replace(/[\s·._\-()]/g, '');
  }
  function chosungOf(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xAC00 && c <= 0xD7A3) out += CHOSUNG[Math.floor((c - 0xAC00) / 588)];
      else out += s.charAt(i);
    }
    return out;
  }
  var JAMO_RE = /^[ㄱ-ㅎ]+$/;
  function koMatch(hay, q) {
    if (!q) return true;
    var h = normKo(hay);
    if (h.indexOf(q) >= 0) return true;
    if (JAMO_RE.test(q)) return chosungOf(h).indexOf(q) >= 0;
    return false;
  }

  /* ══════════════════════════ 용어 설명(글로서리) ══════════════════════════
   * 낚시·갯벌을 처음 찾는 사람이 모르는 말(초날물, 사리, 물참 등)을
   * 화면 어디서든 눌러서 바로 읽을 수 있게 합니다. 여기 문구만 고치면 전체에 반영됩니다. */
  var GLOSSARY = {
    '만조': {
      cat: '물때',
      desc: '바닷물이 하루 중 가장 높이 차오른 때예요. 하루에 두 번, 보통 12시간 간격으로 찾아와요.',
      tip: '만조 1시간 전부터는 물가에 서 있기 위험해요. 촬영은 물가에서 충분히 물러선 자리에서 하세요.'
    },
    '간조': {
      cat: '물때',
      desc: '바닷물이 하루 중 가장 많이 빠진 때예요. 갯벌과 모래사장이 가장 넓게 드러나요.',
      tip: '갯벌 촬영이나 아이 모래놀이는 간조 무렵이 가장 좋아요. 대신 물이 다시 들어오는 시각을 꼭 확인하세요.'
    },
    '밀물': {
      cat: '물때',
      desc: '물이 점점 들어오는 흐름이에요. 간조에서 만조까지 약 6시간 동안 이어져요.',
      tip: '밀물 때는 발밑 물길이 금방 깊어져요. 갯벌에 들어가 있을 땐 30분마다 물가를 확인하세요.'
    },
    '썰물': {
      cat: '물때',
      desc: '물이 점점 빠지는 흐름이에요. 드러나는 모래사장이 점점 넓어져요.',
      tip: '썰물 초반엔 아직 물이 높아요. 넓은 백사장을 보고 싶다면 간조 1~2시간 전에 가는 게 좋아요.'
    },
    '초들물': {
      cat: '낚시',
      desc: '간조 직후 물이 막 들어오기 시작하는 약 2시간이에요. 물이 돌기 시작하는 이때가 낚시 황금 타이밍이에요.',
      tip: '물이 차오르기 시작하면 물고기가 먹이를 따라 들어와요. 루어·생미끼 모두 노려볼 만해요.'
    },
    '초날물': {
      cat: '낚시',
      desc: '만조 직후 물이 막 빠지기 시작하는 약 2시간이에요. 이때도 낚시 적기로 꼽혀요.',
      tip: '물이 빠지며 먹이가 쓸려 나가요. 갯벌 쪽으로 흐르는 물길 끝자락을 노려보세요.'
    },
    '사리': {
      cat: '안전',
      desc: '보름(음력 15일)과 그믐(음력 말일) 무렵, 물이 가장 많이 들고 가장 많이 빠지는 시기예요. 조차가 한 달 중 가장 커요.',
      tip: '물이 빨리 들어와요. 갯벌·물가 촬영은 물때 시각을 10분 단위로 보고, 아이 손은 꼭 잡아 주세요.'
    },
    '조금': {
      cat: '물때',
      desc: '상현·하현(음력 7~8일·22~23일) 무렵, 물이 가장 적게 들고 빠지는 시기예요.',
      tip: '물살이 잔잔해 배·수중 촬영에 편해요. 대신 백사장이 넓게 드러나지 않아요.'
    },
    '보통': {
      cat: '물때',
      desc: '사리와 조금 사이의 평범한 물때예요. 조차가 중간 정도예요.',
      tip: '무난한 날이에요. 촬영 계획은 조차보다 만조·간조 시각을 기준으로 잡으세요.'
    },
    '조차': {
      cat: '물때',
      desc: '그날 만조와 간조의 높이 차이예요. 클수록 백사장이 넓게 드러났다가 크게 잠겨요.',
      tip: '조차 300cm 이상이면 사리급이에요. 갯벌이 넓게 드러나지만 물이 들어오는 속도도 빨라요.'
    },
    '물참': {
      cat: '물때',
      desc: '그날 최저~최고 수위 중 지금 물이 몇 % 차 있는지를 나타내요. 0%가 간조, 100%가 만조예요.',
      tip: '물참 70%만 넘어도 물가가 꽤 가까워요. 촬영 장비는 물참 50% 이하일 때 세팅하세요.'
    }
  };
  var GLOSSARY_ORDER = ['만조', '간조', '밀물', '썰물', '초들물', '초날물', '사리', '조금', '보통', '조차', '물참'];

  /* 용어를 누를 수 있는 버튼 HTML로 — 선택 표시(점선 밑줄 + 작은 ?)는 CSS(.term)가 담당 */
  function term(key, label, cls) {
    if (!GLOSSARY[key]) return label || key;
    var txt = label || key;
    return '<button class="term' + (cls ? ' ' + cls : '') + '" type="button" data-term="' + key +
      '" aria-label="' + txt + ' 뜻 보기">' + txt + '</button>';
  }

  function storeGet(key, def) {
    try {
      var raw = localStorage.getItem(key);
      if (raw === null) return def;
      return JSON.parse(raw);
    } catch (e) { return def; }
  }
  function storeSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* 용량 초과 등 무시 */ }
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    /* 강제 리플로우 후 클래스 적용 */
    void t.offsetWidth;
    t.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove('is-show');
      setTimeout(function () { t.hidden = true; }, 220);
    }, 2200);
  }

  function svgEl(tag, attrs) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) for (var k in attrs) if (attrs.hasOwnProperty(k)) n.setAttribute(k, attrs[k]);
    return n;
  }

  /* ─────────────────────────── API + 캐시 ─────────────────────────── */
  var memCache = {};
  var cacheStore = null;
  var cacheDirty = false;

  function getCacheStore() {
    if (cacheStore) return cacheStore;
    cacheStore = storeGet(K_CACHE, {});
    if (!cacheStore || typeof cacheStore !== 'object') cacheStore = {};
    return cacheStore;
  }
  function saveCache() {
    if (!cacheDirty) return;
    var store = getCacheStore();
    var keys = Object.keys(store);
    if (keys.length > 420) {
      /* 오래된 것부터 정리 */
      keys.sort(function (a, b) { return (store[a].t || 0) - (store[b].t || 0); });
      for (var i = 0; i < keys.length - 380; i++) delete store[keys[i]];
    }
    storeSet(K_CACHE, store);
    cacheDirty = false;
  }

  function httpJSON(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var ctrl = null;
      try { ctrl = new AbortController(); } catch (e) { ctrl = null; }
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        if (ctrl) { try { ctrl.abort(); } catch (e2) {} }
        reject(new Error('timeout'));
      }, timeoutMs || 12000);
      var opts = { cache: 'no-store' };
      if (ctrl) opts.signal = ctrl.signal;
      fetch(url, opts).then(function (r) {
        if (!r.ok) {
          var e = new Error('HTTP ' + r.status);
          e.status = r.status;
          throw e;
        }
        return r.json();
      }).then(function (j) {
        if (done) return;
        done = true; clearTimeout(timer); resolve(j);
      }).catch(function (err) {
        if (done) return;
        done = true; clearTimeout(timer); reject(err);
      });
    });
  }

  function normalizeItems(items) {
    if (!items) return [];
    if (!Array.isArray(items)) items = [items];
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it) continue;
      var dt = parseDT(it.predcDt);
      var h = parseFloat(it.predcTdlvVl);
      if (!dt || isNaN(h)) continue;
      var se = String(it.extrSe || '');
      var kind = (se === '1' || se === '3') ? 'high' : ((se === '2' || se === '4') ? 'low' : null);
      out.push({ t: dt.getTime(), h: h, se: se, kind: kind, name: it.obsvtrNm || '' });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    /* extrSe 가 비었거나 예상 밖일 때 이웃 값 비교로 보정 */
    for (var j = 0; j < out.length; j++) {
      if (out[j].kind) continue;
      var prev = out[j - 1], next = out[j + 1];
      if (prev && next) out[j].kind = (out[j].h > prev.h && out[j].h > next.h) ? 'high' : 'low';
      else if (prev) out[j].kind = out[j].h > prev.h ? 'high' : 'low';
      else if (next) out[j].kind = out[j].h < next.h ? 'high' : 'low';
      else out[j].kind = 'high';
    }
    return out;
  }

  function proxyUrl() {
    var v = storeGet(K_PROXY, '');
    if (typeof v === 'string' && v.trim()) return v.trim();
    return DEFAULT_PROXY;
  }
  function userApiKey() {
    var v = storeGet(K_APIKEY, '');
    return typeof v === 'string' ? v.trim() : '';
  }
  function withQuery(base, qs) {
    return base + (base.indexOf('?') >= 0 ? '&' : '?') + qs;
  }
  function apiError(msg, kind, cause) {
    var e = new Error(msg);
    e.kind = kind;               /* proxy | api | format | direct */
    if (cause) e.cause = cause;
    return e;
  }
  function tideParams(code, dkNum) {
    return 'obsCode=' + encodeURIComponent(code) +
      '&reqDate=' + encodeURIComponent(dkNum) +
      '&numOfRows=20&pageNo=1';
  }
  function parseTidePayload(j) {
    if (!j || !j.header) throw apiError('응답 형식 오류', 'format');
    if (String(j.header.resultCode) !== '00') {
      throw apiError(j.header.resultMsg || 'API 오류', 'api');
    }
    var body = j.body || {};
    var wrap = body.items;
    var items = wrap ? wrap.item : null;
    return normalizeItems(items);
  }
  /* 중계 서버 오류를 종류별로 나누어 화면에 맞는 안내를 띄운다 */
  function proxyFailure(err) {
    var st = err && err.status;
    if (st === 502 || st === 504) return apiError('조석 예보 서버 응답 오류', 'api', err);
    if (st === 400) return apiError('잘못된 요청', 'api', err);
    if (st === 403) return apiError('조석 예보 서버가 요청을 거부했어요', 'api', err);
    return apiError('중계 서버 연결 실패', 'proxy', err);
  }
  /* 중계 서버 호출 — 중계 서버가 없거나(404/500) 네트워크가 막힌 경우는 kind 'proxy' */
  function fetchViaProxy(code, dkNum) {
    return httpJSON(withQuery(proxyUrl(), tideParams(code, dkNum)), 13000)
      .then(parseTidePayload)
      .catch(function (err) {
        if (err && err.kind) throw err;
        throw proxyFailure(err);
      });
  }
  /* 비상용: 브라우저에서 data.go.kr 직접 호출(이 기기에 키를 저장한 경우에만) */
  function fetchDirect(code, dkNum) {
    var key = userApiKey();
    if (!key) return Promise.reject(apiError('API 키 없음', 'proxy'));
    var url = withQuery(API_BASE,
      'serviceKey=' + encodeURIComponent(key) + '&type=json&' + tideParams(code, dkNum));
    return httpJSON(url, 13000).then(parseTidePayload);
  }
  function fetchExtremesRaw(code, dk) {
    var dkNum = dk.replace(/-/g, '');
    return fetchViaProxy(code, dkNum).then(function (arr) {
      return arr;
    }).catch(function (err) {
      /* 중계 서버가 아예 없을 때만 저장된 키로 직접 시도 */
      if (!err || err.kind !== 'proxy' || !userApiKey()) throw err;
      return fetchDirect(code, dkNum).then(function (arr) {
        return arr;
      });
    });
  }

  function extremesFor(code, dk) {
    var key = code + '|' + dk;
    if (memCache[key]) return Promise.resolve(memCache[key]);
    var store = getCacheStore();
    var hit = store[key];
    var todayK = dateKey(new Date());
    /* 지난 날짜는 사실상 고정, 오늘은 12분, 다른 날짜는 7일 캐시 */
    var ttl = dk < todayK ? 1000 * 60 * 60 * 24 * 20
      : (dk === todayK ? 1000 * 60 * 12 : 1000 * 60 * 60 * 24 * 7);
    if (hit && hit.x && (Date.now() - (hit.t || 0) < ttl)) {
      memCache[key] = hit.x;
      return Promise.resolve(hit.x);
    }
    function attempt() { return fetchExtremesRaw(code, dk); }
    return attempt().catch(function () {
      /* 한 번은 잠깐 쉬었다가 재시도 */
      return new Promise(function (res) { setTimeout(res, 700); }).then(attempt);
    }).then(function (arr) {
      memCache[key] = arr;
      store[key] = { t: Date.now(), x: arr };
      cacheDirty = true;
      saveCache();
      return arr;
    }).catch(function (err) {
      /* 실패하면 예전에 받아둔 값이라도 보여준다 */
      if (hit && hit.x) { memCache[key] = hit.x; return hit.x; }
      throw err;
    });
  }

  function bustTodayCache(code) {
    var dk = dateKey(new Date());
    delete memCache[code + '|' + dk];
    var store = getCacheStore();
    delete store[code + '|' + dk];
    cacheDirty = true; saveCache();
  }

  /* ─────────────────────────── 조석 모델 ─────────────────────────── */
  /* 고·저조 지점 사이를 코사인 보간하여 연속 조위 곡선을 만든다.
   * (국립해양조사원 예보의 극값은 그대로 지나가고, 사이는 매끄러운 조석 곡선) */
  function heightBetween(t, a, b) {
    if (b.t === a.t) return a.h;
    var u = (t - a.t) / (b.t - a.t);
    u = clamp(u, 0, 1);
    var s = (1 - Math.cos(Math.PI * u)) / 2;
    return a.h + (b.h - a.h) * s;
  }

  function makeModel(extremes) {
    var e = extremes.slice().sort(function (a, b) { return a.t - b.t; });
    /* 같은 시각 중복 제거 */
    var clean = [];
    for (var i = 0; i < e.length; i++) {
      if (clean.length && Math.abs(clean[clean.length - 1].t - e[i].t) < 60000) {
        if (e[i].h > clean[clean.length - 1].h) clean[clean.length - 1] = e[i];
        continue;
      }
      clean.push(e[i]);
    }
    return {
      extremes: clean,
      heightAt: function (ms) {
        var n = clean.length;
        if (!n) return null;
        if (n === 1) return clean[0].h;
        if (ms <= clean[0].t) return clean[0].h;
        if (ms >= clean[n - 1].t) return clean[n - 1].h;
        for (var k = 1; k < n; k++) {
          if (ms <= clean[k].t) return heightBetween(ms, clean[k - 1], clean[k]);
        }
        return clean[n - 1].h;
      },
      nextAfter: function (ms, kind) {
        for (var k = 0; k < clean.length; k++) {
          if (clean[k].t > ms && (!kind || clean[k].kind === kind)) return clean[k];
        }
        return null;
      },
      prevBefore: function (ms) {
        var out = null;
        for (var k = 0; k < clean.length; k++) if (clean[k].t <= ms) out = clean[k];
        return out;
      }
    };
  }

  /* 하루치(앞뒤 날 포함) 모델 로드 */
  function loadDay(code, dk, force) {
    var base = keyToDate(dk);
    var prev = new Date(base.getTime() - DAY_MS);
    var next = new Date(base.getTime() + DAY_MS);
    if (force) bustTodayCache(code);
    return Promise.all([
      extremesFor(code, dateKey(prev)).catch(function () { return []; }),
      extremesFor(code, dk).catch(function (err) { return err; }),
      extremesFor(code, dateKey(next)).catch(function () { return []; })
    ]).then(function (res) {
      var todayRes = res[1];
      if (todayRes instanceof Error) {
        /* 오늘치 실패 → 앞뒤만으로도 모델 구성 */
        var fallback = ([]).concat(res[0] || [], res[2] || []);
        return { dateKey: dk, extremes: [], model: makeModel(fallback), error: todayRes };
      }
      var all = ([]).concat(res[0] || [], todayRes || [], res[2] || []);
      var dayStart = base.getTime(), dayEnd = dayStart + DAY_MS;
      var dayEx = (todayRes || []).filter(function (x) { return x.t >= dayStart && x.t < dayEnd; });
      return { dateKey: dk, extremes: dayEx, model: makeModel(all), error: null };
    });
  }

  /* ══════════════════════════ TideBED 정밀 조위 ══════════════════════════
   * 국립해양조사원 TideBED(임의 좌표 1분 예측 조위)를 중계 서버로 불러
   * 10분 간격 곡선에서 만조·간조를 뽑아 그대로 기존 조석 모델로 씁니다.
   * · 해변 좌표가 육지라 응답을 거부(resultCode 10)하면 2~4km 바다쪽
   *   좌표를 한 번 탐색해 가장 가까운 성공 지점을 기억합니다.
   * · 그래도 안 되는 지역(동해 일부)은 가까운 관측소 예보로 자동 대체합니다. */

  var tbStoreCache = null, tbStoreDirty = false;
  function tbStore() {
    if (tbStoreCache) return tbStoreCache;
    tbStoreCache = storeGet(K_TB, {});
    if (!tbStoreCache || typeof tbStoreCache !== 'object') tbStoreCache = {};
    return tbStoreCache;
  }
  function tbSave() {
    if (!tbStoreDirty) return;
    var s = tbStore();
    var keys = Object.keys(s);
    if (keys.length > 120) {
      keys.sort(function (a, b) { return (s[a].t || 0) - (s[b].t || 0); });
      for (var i = 0; i < keys.length - 100; i++) delete s[keys[i]];
    }
    storeSet(K_TB, s);
    tbStoreDirty = false;
  }

  /* 좌표(약 1km 격자)별로 ‘어느 방향으로 살짝 옮기면 되는지’ 기억 */
  var tbPointMem = null;
  function tbPointStore() {
    if (tbPointMem) return tbPointMem;
    tbPointMem = storeGet(K_TBPOINT, {});
    if (!tbPointMem || typeof tbPointMem !== 'object') tbPointMem = {};
    return tbPointMem;
  }
  function tbCell(lat, lon) { return lat.toFixed(2) + ',' + lon.toFixed(2); }
  function tbPointSave(lat, lon, rec) {
    var s = tbPointStore();
    s[tbCell(lat, lon)] = rec;
    storeSet(K_TBPOINT, s);
  }
  function tbPointGet(lat, lon) {
    var r = tbPointStore()[tbCell(lat, lon)];
    if (!r) return null;
    if (r.day && r.day !== dateKey(new Date())) return null;   /* 하루 지나면 다시 확인 */
    return r;
  }

  /* 중계 서버 → TideBED 한 지점·하루 */
  function fetchTidebed(lat, lon, dk, min, numRows) {
    var qs = 'service=tidebed' +
      '&lat=' + lat.toFixed(5) + '&lot=' + lon.toFixed(5) +
      '&reqDate=' + dk.replace(/-/g, '') +
      '&min=' + (min || 10) +
      '&numOfRows=' + (numRows || 300) + '&pageNo=1';
    return httpJSON(withQuery(proxyUrl(), qs), 14000).then(function (j) {
      var code = (j && j.header) ? String(j.header.resultCode) : '';
      if (code !== '00') {
        var e = apiError(j && j.header ? (j.header.resultMsg || '위치 맞춤 조위 오류') : '위치 맞춤 조위 응답 오류', 'tidebed');
        e.code = code;
        throw e;
      }
      var items = (j.body && j.body.items) ? j.body.items.item : null;
      if (!items) { var e1 = apiError('위치 맞춤 조위 자료 없음', 'tidebed'); e1.code = 'EMPTY'; throw e1; }
      if (!Array.isArray(items)) items = [items];
      var samples = [], meta = null;
      for (var i = 0; i < items.length; i++) {
        var it = items[i] || {};
        var t = parseDT(it.slctdDt);
        var h = parseFloat(it.slctdHgt);
        if (!t || isNaN(h)) continue;
        samples.push({ t: t.getTime(), h: h });
        if (!meta) {
          meta = {
            ref: it.obsvtrNm || '',
            josi: it.josi || '',
            jogo: parseFloat(it.jogo),
            msl: parseFloat(it.msl),
            refLat: it.lat, refLon: it.lot
          };
        }
      }
      if (!samples.length) { var e2 = apiError('위치 맞춤 조위 자료 없음', 'tidebed'); e2.code = 'EMPTY'; throw e2; }
      samples.sort(function (a, b) { return a.t - b.t; });
      return { samples: samples, meta: meta };
    }).catch(function (err) {
      if (err && err.kind) throw err;
      /* 중계 서버 502 → upstreamStatus 를 담아 전달(구독/권한 문제 구분용) */
      var e3 = apiError('위치 맞춤 조위 응답 오류', 'tidebed', err);
      e3.status = err && err.status;
      throw e3;
    });
  }

  /* 10분 샘플 → 만조·간조
   * 1cm 단위로 반올림된 값에서 생기는 잔물결(26→27→26)을 걸러내려고
   * 3점 평균으로 부드럽게 한 뒤, 뚜렷한(prominence) 극값만 남깁니다. */
  function extremaFromSamples(samples) {
    var n = samples.length;
    if (n < 3) return [];
    var sm = [];
    for (var i = 0; i < n; i++) {
      var a = samples[Math.max(0, i - 1)], b = samples[i], c = samples[Math.min(n - 1, i + 1)];
      sm.push((a.h + 2 * b.h + c.h) / 4);
    }
    var lo = Math.min.apply(null, sm), hi = Math.max.apply(null, sm);
    var minProm = Math.max(2.5, (hi - lo) * 0.06);
    var cand = [];
    for (var j = 1; j < n - 1; j++) {
      var h = sm[j];
      var isMax = h > sm[j - 1] && h >= sm[j + 1];
      var isMin = h < sm[j - 1] && h <= sm[j + 1];
      if (!isMax && !isMin) continue;
      /* prominence: 더 높은(낮은) 지형을 만날 때까지의 안부(saddle) 중 얕은 쪽 */
      var colL = h, colR = h, l, r;
      for (l = j - 1; l >= 0; l--) {
        if (isMax ? sm[l] > h : sm[l] < h) break;
        colL = isMax ? Math.min(colL, sm[l]) : Math.max(colL, sm[l]);
      }
      for (r = j + 1; r < n; r++) {
        if (isMax ? sm[r] > h : sm[r] < h) break;
        colR = isMax ? Math.min(colR, sm[r]) : Math.max(colR, sm[r]);
      }
      var prom = isMax ? (h - Math.max(colL, colR)) : (Math.min(colL, colR) - h);
      if (!isFinite(prom) || prom < minProm) continue;
      cand.push({ i: j, kind: isMax ? 'high' : 'low', h: h, prom: prom });
    }
    /* 같은 종류가 2시간 안에 겹치면 더 뚜렷한 쪽만 남김 */
    var keep = [];
    for (var k = 0; k < cand.length; k++) {
      var e = cand[k];
      var last = keep[keep.length - 1];
      if (last && last.kind === e.kind && samples[e.i].t - samples[last.i].t < 2 * 3600000) {
        if (e.prom > last.prom) keep[keep.length - 1] = e;
        continue;
      }
      keep.push(e);
    }
    /* 포물선으로 시각·높이 미세 보정 */
    return keep.map(function (e) {
      var i2 = e.i;
      var denom = sm[i2 - 1] - 2 * sm[i2] + sm[i2 + 1];
      var t = samples[i2].t, hh = e.h;
      if (Math.abs(denom) > 1e-6) {
        var off = clamp(0.5 * (sm[i2 - 1] - sm[i2 + 1]) / denom, -0.5, 0.5);
        var dt = (samples[i2].t - samples[i2 - 1].t) || (samples[i2 + 1].t - samples[i2].t);
        t = samples[i2].t + off * dt;
        hh = e.h - 0.25 * (sm[i2 - 1] - sm[i2 + 1]) * off;
      }
      return { t: Math.round(t), h: hh, kind: e.kind, se: e.kind === 'high' ? '1' : '2', src: 'tidebed' };
    });
  }

  /* 여러 날 샘플을 이어 붙여 한 모델로 — 3일치(전날·당일·다음날) */
  function tidebedSeries(lat, lon, dk, force) {
    var cacheKey = 'p' + lat.toFixed(3) + ',' + lon.toFixed(3) + '|' + dk;
    var store = tbStore();
    var hit = store[cacheKey];
    var todayK = dateKey(new Date());
    var ttl = dk < todayK ? 1000 * 60 * 60 * 24 * 20
      : (dk === todayK ? 1000 * 60 * 20 : 1000 * 60 * 60 * 24 * 7);
    if (!force && hit && hit.x && (Date.now() - (hit.t || 0) < ttl)) {
      return Promise.resolve({ extremes: hit.x, meta: hit.m });
    }

    var base = keyToDate(dk);
    var days = [dateKey(new Date(base.getTime() - DAY_MS)), dk, dateKey(new Date(base.getTime() + DAY_MS))];
    return Promise.all(days.map(function (d, i) {
      return fetchTidebed(lat, lon, d, 10, 300).then(function (r) { return r; })
        .catch(function (err) { return (i === 1) ? err : []; });
    })).then(function (res) {
      if (res[1] instanceof Error) throw res[1];
      var samples = [];
      var meta = null;
      for (var i = 0; i < res.length; i++) {
        if (!res[i] || !res[i].samples) continue;
        samples = samples.concat(res[i].samples);
        if (!meta && res[i].meta) meta = res[i].meta;
      }
      samples.sort(function (a, b) { return a.t - b.t; });
      var ex = extremaFromSamples(samples);
      if (!ex.length) {
        var e = apiError('위치 맞춤 조위 곡선을 읽지 못했어요', 'tidebed');
        e.code = 'NOEXT'; throw e;
      }
      store[cacheKey] = { t: Date.now(), x: ex, m: meta };
      tbStoreDirty = true; tbSave();
      return { extremes: ex, meta: meta };
    });
  }

  /* 이 좌표에서 TideBED가 되는지 (60분 간격 두 시간분만 확인) */
  function tbTry(lat, lon, dk) {
    return fetchTidebed(lat, lon, dk, 60, 24).then(function () { return true; })
      .catch(function () { return false; });
  }

  var TB_OFFSETS = [[1, 0], [-1, 0], [0, 1], [0, -1],
    [0.707, 0.707], [0.707, -0.707], [-0.707, 0.707], [-0.707, -0.707]];

  /* 해변 좌표 → TideBED가 응답하는 가장 가까운 좌표 찾기 */
  function resolveTbPoint(p, dk) {
    var memo = tbPointGet(p.lat, p.lon);
    if (memo) {
      if (memo.none) return Promise.resolve(null);
      return Promise.resolve({ lat: p.lat + memo.dx, lon: p.lon + memo.dy, dx: memo.dx, dy: memo.dy });
    }
    return tbTry(p.lat, p.lon, dk).then(function (ok) {
      if (ok) {
        tbPointSave(p.lat, p.lon, { dx: 0, dy: 0, day: dateKey(new Date()) });
        return { lat: p.lat, lon: p.lon, dx: 0, dy: 0 };
      }
      return probeRing(p, dk, 0.02).then(function (found) {
        if (found) return found;
        return probeRing(p, dk, 0.04);
      }).then(function (found) {
        if (found) {
          tbPointSave(p.lat, p.lon, { dx: found.dx, dy: found.dy, day: dateKey(new Date()) });
          return found;
        }
        tbPointSave(p.lat, p.lon, { none: 1, day: dateKey(new Date()) });
        return null;
      });
    });
  }

  function probeRing(p, dk, r) {
    return Promise.all(TB_OFFSETS.map(function (d) {
      var la = p.lat + r * d[0], lo = p.lon + r * d[1];
      return tbTry(la, lo, dk).then(function (ok) { return ok ? { lat: la, lon: lo, dx: r * d[0], dy: r * d[1] } : null; });
    })).then(function (list) {
      var found = list.filter(function (x) { return !!x; });
      if (!found.length) return null;
      /* 제일 가까운(이동이 작은) 후보 */
      found.sort(function (a, b) { return (a.dx * a.dx + a.dy * a.dy) - (b.dx * b.dx + b.dy * b.dy); });
      return found[0];
    });
  }

  /* 장소(place) 한 날의 TideBED 모델 — 미지원이면 null */
  function tidebedDay(p, dk, force) {
    return resolveTbPoint(p, dk).then(function (pt) {
      if (!pt) return null;
      return tidebedSeries(pt.lat, pt.lon, dk, force).then(function (res) {
        var base = keyToDate(dk);
        var dayStart = base.getTime(), dayEnd = dayStart + DAY_MS;
        var dayEx = res.extremes.filter(function (x) { return x.t >= dayStart && x.t < dayEnd; });
        return {
          dateKey: dk,
          extremes: dayEx,
          model: makeModel(res.extremes),
          error: null,
          source: 'tidebed',
          meta: res.meta || {},
          point: pt
        };
      });
    }).catch(function (err) {
      if (err && err.kind === 'tidebed') return null;   /* 관측소 예보로 대체 */
      throw err;
    });
  }

  /* 지금 장소의 하루치 — TideBED → 실패하면 가장 가까운 관측소 */
  function loadDayForPlace(dk, force) {
    var p = state.place;
    if (!p) return loadDay(state.code, dk, force);
    if (p.type === 'station') {
      return loadDay(p.code, dk, force).then(function (d) { d.source = 'station'; d.place = p; return d; });
    }
    return tidebedDay(p, dk, force).then(function (day) {
      if (day) return day;
      return loadDay(p.code, dk, force).then(function (d) { d.source = 'fallback'; d.place = p; return d; });
    }).catch(function () {
      return loadDay(p.code, dk, force).then(function (d) { d.source = 'fallback'; d.place = p; return d; });
    });
  }

  /* ─────────────────────────── 달 위상 (사리·조금) ─────────────────────────── */
  function moonAge(d) {
    var SYN = 29.530588853;
    var ref = Date.UTC(2000, 0, 6, 18, 14, 0);
    var days = (d.getTime() - ref) / DAY_MS;
    var age = days % SYN;
    if (age < 0) age += SYN;
    return age;
  }
  function tideKindOf(d) {
    var a = moonAge(d);
    var springDist = Math.min(Math.abs(a - 0), Math.abs(a - 14.77), Math.abs(a - 29.53));
    var neapDist = Math.min(Math.abs(a - 7.38), Math.abs(a - 22.15));
    if (springDist <= 2.2) return { key: 'sari', label: '사리 물때' };
    if (neapDist <= 1.9) return { key: 'jogeum', label: '조금 물때' };
    return { key: 'mul', label: '보통 물때' };
  }
  function moonName(d) {
    var a = moonAge(d);
    if (a < 1.8 || a > 27.7) return '삭(그믐)';
    if (a < 5.5) return '초승달';
    if (a < 9.2) return '상현달';
    if (a < 13.0) return '차오르는 달';
    if (a < 16.6) return '보름달';
    if (a < 20.3) return '기우는 달';
    if (a < 23.9) return '하현달';
    return '그믐달';
  }

  /* ─────────────────────────── 앱 상태 ─────────────────────────── */
  /* place: 지금 보고 있는 곳 — 관측소(station) / 해수욕장(beach) / 내 위치(gps) */
  function stationPlace(code) {
    var s = STATION_MAP[code];
    if (!s) return null;
    return { type: 'station', name: s.name, code: s.code, lat: s.lat, lon: s.lon, region: s.region, alias: s.alias || '' };
  }
  function beachPlace(b) {
    return { type: 'beach', id: b.id, name: b.name, code: b.obs, lat: b.lat, lon: b.lon,
      region: b.region, sido: b.sido };
  }
  function initPlace() {
    var saved = storeGet(K_PLACE, null);
    if (saved && saved.type === 'beach' && BEACH_MAP[saved.id]) return beachPlace(BEACH_MAP[saved.id]);
    if (saved && saved.type === 'station' && STATION_MAP[saved.code]) return stationPlace(saved.code);
    var code = storeGet(K_STATION, 'DT_0001');
    if (STATION_MAP[code]) return stationPlace(code);
    return STATION_MAP['DT_0001'] ? stationPlace('DT_0001') : stationPlace((window.STATIONS || [])[0].code);
  }

  var state = {
    code: storeGet(K_STATION, 'DT_0001'),
    place: null,
    tab: 'tide',
    day: null,             /* {dateKey, extremes, model, error} */
    nowMs: Date.now(),
    favs: storeGet(K_FAVS, []),
    settings: storeGet(K_SETTINGS, { eye: 1.6, dist: 30 }),
    cal: {
      cursor: null,        /* 월 시작 Date */
      selected: dateKey(new Date()),
      ranges: {}           /* dk -> {min,max,range,verts} */
    },
    beach: { minutes: null, touched: false },
    ar: {
      dateKey: dateKey(new Date()),
      day: null,           /* AR 에서 볼 날의 조석 모델 */
      minutes: 0,
      calOffset: 0,        /* 수면 보정 각도(도) */
      calLevelCm: null,    /* 보정 기준 조위 */
      pitch: 0,
      offsetPitch: 0,
      roll: 0,
      gyro: false,
      camOn: false,
      camStream: null,
      camStarting: false,   /* getUserMedia 진행 중 */
      camPref: 'auto',      /* 'auto': AR 탭에 들어오면 자동 켬(기본) · 'off': 사용자가 직접 시뮬레이션 선택 */
      camAutoBlocked: false,/* 자동 시도가 실패해 이번 세션에서는 자동 재시도를 멈춤 */
      align: false,
      dragY: 0,
      dragStartOffset: 0,
      dragStartCal: 0
    }
  };
  if (!STATION_MAP[state.code]) state.code = (window.STATIONS && window.STATIONS[0]) ? window.STATIONS[0].code : 'DT_0001';
  state.place = initPlace();
  if (state.place.code) state.code = state.place.code;
  if (!Array.isArray(state.favs)) state.favs = [];
  if (!state.settings || typeof state.settings.eye !== 'number') state.settings = { eye: 1.6, dist: 30 };
  if (!state.settings.dist) state.settings.dist = 30;
  if (typeof state.settings.hours !== 'boolean') state.settings.hours = true;

  var station = function () { return STATION_MAP[state.code]; };

  function placeKey(p) {
    p = p || state.place;
    if (!p) return '';
    if (p.type === 'beach') return 'B:' + p.id;
    if (p.type === 'station') return p.code;
    return '';   /* 내 위치(GPS)는 즐겨찾기 대상이 아님 */
  }
  function isFav(p) {
    var k = placeKey(p);
    return !!k && state.favs.indexOf(k) >= 0;
  }

  /* ─────────────────────────── 화면 전환 ─────────────────────────── */
  function setTab(tab) {
    state.tab = tab;
    var views = { tide: 'view-tide', ar: 'view-ar', cal: 'view-cal' };
    Object.keys(views).forEach(function (k) {
      var v = $(views[k]);
      if (v) v.classList.toggle('is-active', k === tab);
    });
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('is-active', tabs[i].getAttribute('data-tab') === tab);
    }
    if (tab === 'ar') {
      if (!state.ar.scrubTouched && state.ar.dateKey === dateKey(new Date())) {
        var nn = new Date();
        state.ar.minutes = Math.floor((nn.getHours() * 60 + nn.getMinutes()) / 5) * 5;
        syncScrubUI();
      }
      ensureAR();
      requestAnimationFrame(function () { resizeAR(); });
      /* 기본은 카메라 켜짐 — 사용자가 직접 '시뮬레이션'으로 꺼 두었을 때만 건너뛴다 */
      maybeAutoStartCamera();
    } else {
      /* 지역 물때·달력으로 나가면 카메라 스트림을 정리해 배터리를 아낀다 */
      pauseCamera();
    }
    if (tab === 'cal') renderCalendar();
  }

  /* ══════════════════════════ 1. 지역 물때 ══════════════════════════ */

  function renderStationHeader() {
    var p = state.place || stationPlace(state.code);
    $('stationName').textContent = p ? p.name : '관측소';
    $('arStationName').textContent = p ? p.name : '관측소';
    var meta;
    if (p && p.type === 'beach') meta = (p.sido ? p.sido + ' · ' : '') + '해수욕장 · 위치 맞춤 예측';
    else if (p && p.type === 'gps') meta = '내 위치 · 위치 맞춤 예측';
    else {
      var s = STATION_MAP[p ? p.code : ''];
      meta = (s ? s.region + ' · ' : '') + '국립해양조사원 조석예보';
    }
    $('stationMeta').textContent = meta;
    $('calStationMeta').textContent = (p ? p.name : '') + ' 기준 · ' +
      (p && p.type === 'station' ? '국립해양조사원 조석예보' : '위치 맞춤 예측');
    var on = isFav(p);
    $('btnFav').classList.toggle('is-on', on);
    $('btnFavCal').classList.toggle('is-on', on);
  }

  /* 현재 조위 카드의 출처 배지 — 위치 맞춤 보정 / 가까운 관측소 대체 */
  function renderSource(day) {
    var box = $('heroSrc'), badge = $('srcBadge'), text = $('srcText');
    if (!box || !badge || !text) return;
    var src = day && day.source;
    if (!src || src === 'station') {
      if (src === 'station') {
        box.hidden = false;
        badge.textContent = '📡 관측소 예보';
        badge.className = 'src-badge st';
        text.textContent = '국립해양조사원 조석예보(고·저조)';
      } else {
        box.hidden = true;
      }
      return;
    }
    box.hidden = false;
    if (src === 'tidebed') {
      var m = day.meta || {};
      var parts = [];
      if (m.ref) parts.push(m.ref + ' 기준');
      if (m.josi) parts.push('시간 ' + (/^[+-]?$/.test(String(m.josi).trim()) ? '0분' : String(m.josi).trim()) + ' 보정');
      if (isFinite(m.jogo) && Math.abs(Number(m.jogo) - 1) >= 0.05) parts.push('높이 ' + Number(m.jogo).toFixed(2) + '배');
      if (day.point && (Math.abs(day.point.dx) + Math.abs(day.point.dy) > 0)) parts.push('가까운 해상 지점');
      badge.textContent = '위치 맞춤 보정';
      badge.className = 'src-badge tb';
      text.textContent = parts.length > 1 ? parts.join(' · ') : '이 자리 사정에 맞춰 보정했어요';
      var p = day.place || state.place;
      if (p) {
        $('stationMeta').textContent = (p.sido ? p.sido + ' · ' : '') +
          (p.type === 'beach' ? '해수욕장 · ' : '') + '위치 맞춤 예측';
      }
    } else {
      badge.textContent = '📡 가까운 관측소 기준';
      badge.className = 'src-badge fb';
      var pp = day.place || state.place;
      var st = STATION_MAP[pp && pp.code];
      text.textContent = (st ? st.name + ' 관측소 예보' : '관측소 예보') +
        ' · 가장 가까운 관측소 기준';
      if (pp) {
        $('stationMeta').textContent = (pp.sido ? pp.sido + ' · ' : '') +
          (pp.type === 'beach' ? '해수욕장 · ' : '') + (st ? st.name + ' 관측소 기준' : '관측소 기준');
      }
    }
  }

  function renderTide() {
    var day = state.day;
    if (!day) return;
    var model = day.model;
    var nowMs = state.nowMs;
    var d = keyToDate(day.dateKey);
    renderSource(day);
    var isToday = day.dateKey === dateKey(new Date(nowMs));

    $('curveDate').textContent = fmtMD(d) + ' (' + dayName(d) + ')';

    var kind = tideKindOf(d);
    var badge = $('tideKind');
    badge.textContent = kind.label;
    badge.className = 'badge ' + (kind.key === 'sari' ? 'sari' : (kind.key === 'jogeum' ? 'jogeum' : ''));

    $('lunarVal').textContent = moonName(d);
    $('lunarKind').textContent = '';

    if (!day.extremes.length) {
      var noDataMsg = '이 날의 조석 자료를 받지 못했어요. 잠시 뒤 새로고침해 주세요.';
      var noDataShort = '자료 없음 · 새로고침을 눌러보세요';
      if (day.error && day.error.kind === 'proxy') {
        noDataMsg = '조석 예보를 받아오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.';
        noDataShort = '조석 정보를 받아오지 못했어요 · 새로고침을 눌러보세요';
      } else if (day.error && day.error.kind === 'api') {
        noDataMsg = '조석 예보 서버가 응답하지 않았어요. 잠시 뒤 다시 시도해 주세요.';
      }
      $('curLevel').textContent = '—';
      $('nextEvent').textContent = noDataMsg;
      $('eventList').innerHTML = '<div class="loading-row">' + noDataShort + '</div>';
      $('rangeVal').textContent = '—';
      setTrendPill('flat', '자료 없음');
      setTideExtras(false);
      return;
    }

    /* 오늘의 최고/최저 — 고·저조 목록뿐 아니라 그날 곡선 전체에서 계산
       (하루에 만조가 한 번뿐인 동해처럼 자정 무렵 수위가 목록 밖으로 이어지는 경우 보정) */
    var maxH = Math.max.apply(null, day.extremes.map(function (e) { return e.h; }));
    var minH = Math.min.apply(null, day.extremes.map(function (e) { return e.h; }));
    var d0 = d.getTime();
    for (var sm = 0; sm < DAY_MS; sm += 5 * 60000) {
      var hv = model.heightAt(d0 + sm);
      if (hv === null || hv === undefined) continue;
      if (hv > maxH) maxH = hv;
      if (hv < minH) minH = hv;
    }
    var range = maxH - minH;
    $('rangeVal').textContent = Math.round(range);
    $('rangeLow').innerHTML = term('간조') + ' ' + Math.round(minH) + 'cm';
    $('rangeHigh').innerHTML = term('만조') + ' ' + Math.round(maxH) + 'cm';

    var level = model.heightAt(nowMs);
    $('curLevel').textContent = level === null ? '—' : Math.round(level);

    var trend = trendAt(model, nowMs);
    if (trend === 'up') setTrendPill('up', '밀물 중 ▲');
    else if (trend === 'down') setTrendPill('down', '썰물 중 ▼');
    else setTrendPill('flat', '만조·간조 무렵');

    /* 다음 고·저조 */
    var next = model.nextAfter(nowMs);
    if (next) {
      var label = next.kind === 'high' ? '만조' : '간조';
      var arrow = next.kind === 'high' ? '▲' : '▼';
      $('nextEvent').innerHTML = '다음 ' + term(label) + '까지 <em>' + fmtDur(next.t - nowMs) + '</em>' +
        '<span class="sep">·</span>' + fmtHM(next.t) + ' ' + Math.round(next.h) + 'cm ' + arrow;
    } else {
      $('nextEvent').textContent = '이 날 남은 고·저조가 없어요 (다음 날 자료를 확인하세요)';
    }

    /* 진행 바: 오늘 최저~최고 사이에서의 현재 위치 */
    var ratio = clamp((level - minH) / Math.max(1, range), 0, 1);
    $('rangeFill').style.width = (ratio * 100).toFixed(1) + '%';
    $('rangeKnob').style.left = (ratio * 100).toFixed(1) + '%';

    renderEvents($('eventList'), day.extremes, nowMs, false);
    drawChart($('tideChart'), {
      model: model,
      extremes: day.extremes,
      dayStart: d.getTime(),
      nowMs: nowMs,
      uid: 'main',
      mini: false
    });

    /* 탑뷰·아이들 안전·낚시 카드 */
    setTideExtras(true);
    renderKids();
    renderBeach();
    renderFishing();
  }

  function setTideExtras(on) {
    var b = document.querySelector('.card.beach');
    var f = document.querySelector('.card.fish');
    if (b) b.hidden = !on;
    if (f) f.hidden = !on;
    if (!on) renderKids();
    syncSecHidden();
  }

  function setTrendPill(kind, text) {
    var p = $('trendPill');
    p.className = 'pill ' + kind;
    p.innerHTML = '<span class="pill-dot"></span>' + text;
  }

  function trendAt(model, ms) {
    var a = model.heightAt(ms - 4 * 60000);
    var b = model.heightAt(ms + 4 * 60000);
    if (a === null || b === null) return 'flat';
    var d = b - a;
    if (d > 1.2) return 'up';
    if (d < -1.2) return 'down';
    return 'flat';
  }

  function renderEvents(box, extremes, nowMs, compact) {
    if (!box) return;
    if (!extremes.length) {
      box.innerHTML = '<div class="loading-row">표시할 고·저조가 없어요</div>';
      return;
    }
    var next = null;
    for (var i = 0; i < extremes.length; i++) {
      if (extremes[i].t > nowMs) { next = extremes[i]; break; }
    }
    var html = '';
    for (var j = 0; j < extremes.length; j++) {
      var e = extremes[j];
      var isHigh = e.kind === 'high';
      var eta = '';
      if (next && next.t === e.t) eta = '<div class="e-eta">' + fmtDur(e.t - nowMs) + ' 뒤</div>';
      else if (e.t <= nowMs && (j === extremes.length - 1 || extremes[j + 1].t > nowMs)) {
        eta = '<div class="e-eta" style="color:var(--muted-2)">지난 ' + (e.kind === 'high' ? '만조' : '간조') + '</div>';
      }
      html += '<div class="event' + (isHigh ? '' : ' low') + (eta && next && next.t === e.t ? ' is-now' : '') + '">' +
        '<div class="e-ico">' + (isHigh ? '▲' : '▼') + '</div>' +
        '<div><div class="e-type">' + (isHigh ? '만조' : '간조') + '</div>' +
        '<div class="e-time">' + fmtHM(e.t) + '</div></div>' +
        '<div class="e-h"><b>' + Math.round(e.h) + '</b><span> cm</span>' + eta + '</div>' +
        '</div>';
    }
    box.innerHTML = html;
  }

  /* ══════════════════════════ 1-b. 탑뷰 백사장 · 아이들 안전 · 낚시 ══════════════════════════ */

  var BEACH_W = 340, BEACH_H = 250;
  var BEACH_Y_TOP = 46;      /* 만조(100%)일 때 물가 */
  var BEACH_Y_BOT = 224;     /* 간조(0%)일 때 물가 */
  var BEACH_PHASE = 0.9;
  var beachEls = null;

  var WX_TTL = 9 * 60 * 1000;
  var wxCache = { code: null, t: 0, data: null, loading: false, failed: false };

  var WMO_SKY = {
    0: '맑음', 1: '대체로 맑음', 2: '구름 조금', 3: '흐림',
    45: '안개', 48: '안개',
    51: '약한 이슬비', 53: '이슬비', 55: '강한 이슬비', 56: '어는 이슬비', 57: '어는 이슬비',
    61: '약한 비', 63: '비', 65: '강한 비', 66: '어는 비', 67: '어는 비',
    71: '약한 눈', 73: '눈', 75: '강한 눈', 77: '싸락눈',
    80: '소나기', 81: '소나기', 82: '강한 소나기', 85: '눈 소나기', 86: '눈 소나기',
    95: '뇌우', 96: '뇌우·우박', 99: '뇌우·우박'
  };
  var WIND_NAMES = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];

  function dayStats(day) {
    var ex = (day && day.extremes) || [];
    var hs = ex.map(function (e) { return e.h; });
    var maxH = hs.length ? Math.max.apply(null, hs) : 0;
    var minH = hs.length ? Math.min.apply(null, hs) : 0;
    return {
      extremes: ex,
      maxH: maxH,
      minH: minH,
      range: Math.max(1, maxH - minH),
      kind: tideKindOf(keyToDate(day.dateKey))
    };
  }

  /* 고·저조 시각 — 오늘이 아니면 '내일 01:20' 처럼 날짜를 붙인다 */
  function eventClock(t, nowMs) {
    var d = new Date(t);
    var pre = dateKey(d) === dateKey(new Date(nowMs)) ? '' : (t > nowMs ? '내일 ' : '어제 ');
    return pre + fmtHM(t);
  }

  function seededRandom(seed) {
    var s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  /* ── 탑뷰 장면(SVG): 위에서 내려다본 백사장 ── */
  function beachWavePts(y, amp, phase) {
    var pts = [];
    for (var x = -8; x <= BEACH_W + 8; x += 6) {
      pts.push([x, y + Math.sin(phase + x * 0.034) * amp + Math.sin(phase * 1.6 + x * 0.069) * amp * 0.4]);
    }
    return pts;
  }
  function beachPath(pts) {
    var d = 'M' + pts[0][0] + ',' + pts[0][1].toFixed(1);
    for (var i = 1; i < pts.length; i++) d += 'L' + pts[i][0] + ',' + pts[i][1].toFixed(1);
    return d;
  }
  function beachTail(pts) {
    var d = '';
    for (var i = 0; i < pts.length; i++) d += 'L' + pts[i][0] + ',' + pts[i][1].toFixed(1);
    return d;
  }

  function buildBeach() {
    var svg = $('beachSvg');
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var W = BEACH_W, H = BEACH_H, YT = BEACH_Y_TOP;
    var rnd = seededRandom(48271);

    function add(tag, attrs, parent) {
      var n = svgEl(tag, attrs || {});
      (parent || svg).appendChild(n);
      return n;
    }
    var defs = add('defs');
    function grad(id, stops, attrs) {
      var a = { id: id };
      if (attrs) for (var k in attrs) if (attrs.hasOwnProperty(k)) a[k] = attrs[k];
      var g = svgEl('linearGradient', a);
      for (var i = 0; i < stops.length; i++) {
        var so = svgEl('stop', { offset: stops[i][0], 'stop-color': stops[i][1] });
        if (stops[i].length > 2) so.setAttribute('stop-opacity', stops[i][2]);
        g.appendChild(so);
      }
      defs.appendChild(g);
      return g;
    }

    var bl = svgEl('filter', { id: 'bwBlur', x: '-10%', y: '-60%', width: '120%', height: '220%' });
    bl.appendChild(svgEl('feGaussianBlur', { stdDeviation: '2.4' }));
    defs.appendChild(bl);

    grad('bwPave', [['0%', '#3c5069'], ['55%', '#31445c'], ['100%', '#26364a']], { x1: 0, y1: 0, x2: 0, y2: 1 });
    grad('bwSand', [['0%', '#ddcaa6'], ['30%', '#d3ba90'], ['100%', '#bda073']], { x1: 0, y1: 0, x2: 0, y2: 1 });
    grad('bwSea', [['0%', 'rgba(152,241,236,0.55)'], ['12%', 'rgba(60,186,214,0.72)'], ['46%', 'rgba(22,104,150,0.88)'], ['100%', 'rgba(4,30,58,0.96)']], { x1: 0, y1: 0, x2: 0, y2: 1 });
    grad('bwWet', [['0%', 'rgba(120,96,64,0)'], ['100%', 'rgba(78,58,36,0.55)']], { x1: 0, y1: 0, x2: 0, y2: 1 });

    /* 1) 산책로 · 방파제 */
    add('rect', { x: -2, y: -2, width: W + 4, height: YT + 2, fill: 'url(#bwPave)' });
    for (var ty = 11; ty < YT - 8; ty += 12) {
      add('line', { x1: 0, y1: ty, x2: W, y2: ty, stroke: 'rgba(255,255,255,.045)', 'stroke-width': 1 });
    }
    for (var tx = 16; tx < W; tx += 28) {
      add('line', { x1: tx, y1: 0, x2: tx, y2: YT - 9, stroke: 'rgba(255,255,255,.028)', 'stroke-width': 1 });
    }
    add('rect', { x: 0, y: YT - 9, width: W, height: 2.4, fill: 'rgba(226,240,255,.18)' });
    add('line', { x1: 0, y1: YT - 4.6, x2: W, y2: YT - 4.6, stroke: 'rgba(226,240,255,.42)', 'stroke-width': 1.1, 'stroke-dasharray': '1.2 6' });
    [44, 156, 288].forEach(function (lx) {
      add('circle', { cx: lx, cy: YT - 15, r: 6, fill: 'rgba(255,214,140,.13)' });
      add('circle', { cx: lx, cy: YT - 15, r: 1.9, fill: '#ffd68c' });
    });
    [104, 216].forEach(function (bx) {
      add('rect', { x: bx, y: YT - 17, width: 20, height: 4, rx: 1.6, fill: 'rgba(226,240,255,.22)' });
      add('rect', { x: bx, y: YT - 20.5, width: 20, height: 1.6, rx: 0.8, fill: 'rgba(226,240,255,.14)' });
    });
    add('rect', { x: 258, y: YT - 13, width: 42, height: 12, rx: 2, fill: 'rgba(190,158,112,.3)' });
    for (var dx = 264; dx < 300; dx += 6) {
      add('line', { x1: dx, y1: YT - 13, x2: dx, y2: YT - 1, stroke: 'rgba(30,24,16,.22)', 'stroke-width': 1 });
    }
    add('rect', { x: 0, y: YT - 2.6, width: W, height: 3.2, fill: 'rgba(196,186,168,.55)' });
    add('rect', { x: 0, y: YT + 0.4, width: W, height: 4, fill: 'rgba(62,46,30,.3)' });

    /* 2) 모래 */
    add('rect', { x: 0, y: YT, width: W, height: H - YT, fill: 'url(#bwSand)' });
    var sandG = add('g');
    for (var i = 0; i < 130; i++) {
      var sx = rnd() * W, sy = YT + 8 + rnd() * (H - YT - 16);
      add('circle', {
        cx: sx.toFixed(1), cy: sy.toFixed(1), r: (0.35 + rnd() * 0.75).toFixed(2),
        fill: rnd() > 0.42 ? 'rgba(112,86,54,.22)' : 'rgba(255,247,226,.5)'
      }, sandG);
    }
    for (var wn = 0; wn < 6; wn++) {
      var wy = YT + 26 + wn * 26 + rnd() * 8;
      var dw = 'M-6,' + wy.toFixed(1);
      for (var xx = 0; xx <= W + 12; xx += 24) {
        dw += 'q12,' + (2.2 + rnd() * 2.6).toFixed(1) + ' 24,0';
      }
      add('path', { d: dw, fill: 'none', stroke: 'rgba(255,250,235,.26)', 'stroke-width': 1 }, sandG);
    }
    add('ellipse', { cx: 58, cy: 190, rx: 40, ry: 15, fill: 'rgba(64,152,178,.46)' }, sandG);
    add('ellipse', { cx: 52, cy: 186, rx: 24, ry: 8, fill: 'rgba(126,204,214,.4)' }, sandG);
    add('ellipse', { cx: 96, cy: 201, rx: 22, ry: 8, fill: 'rgba(64,152,178,.4)' }, sandG);
    add('ellipse', { cx: 58, cy: 190, rx: 40, ry: 15, fill: 'none', stroke: 'rgba(226,246,248,.42)', 'stroke-width': 0.9 }, sandG);
    [[40, 205, 3.2, 2.2], [148, 96, 2.6, 1.8], [318, 132, 3, 2], [206, 214, 3.4, 2.4], [26, 120, 2.4, 1.7]].forEach(function (r) {
      add('ellipse', { cx: r[0], cy: r[1], rx: r[2], ry: r[3], fill: 'rgba(120,112,100,.55)' }, sandG);
    });
    for (var f = 0; f < 5; f++) {
      var fx = 176 + f * 11, fy = 168 + f * 9;
      add('ellipse', { cx: fx, cy: fy, rx: 2.1, ry: 1.2, fill: 'rgba(150,122,84,.35)', transform: 'rotate(-20 ' + fx + ' ' + fy + ')' }, sandG);
      add('ellipse', { cx: fx + 5.5, cy: fy + 5, rx: 2.1, ry: 1.2, fill: 'rgba(150,122,84,.35)', transform: 'rotate(-20 ' + (fx + 5.5) + ' ' + (fy + 5) + ')' }, sandG);
    }

    /* 3) 파라솔 · 돗자리 · 모래성 */
    function wedge(cx, cy, r, a0, a1) {
      var x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
      var x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
      return 'M' + cx.toFixed(2) + ',' + cy.toFixed(2) +
        'L' + x0.toFixed(2) + ',' + y0.toFixed(2) +
        'A' + r + ',' + r + ' 0 0 1 ' + x1.toFixed(2) + ',' + y1.toFixed(2) + 'Z';
    }
    function parasol(cx, cy, r, c1, c2) {
      add('ellipse', { cx: cx, cy: cy + r * 1.05, rx: r * 0.95, ry: r * 0.42, fill: 'rgba(74,54,32,.26)' });
      add('circle', { cx: cx, cy: cy, r: r, fill: c1 });
      [0, 90, 180, 270].forEach(function (q) {
        add('path', { d: wedge(cx, cy, r, (q + 18) * M_PER_DEG, (q + 72) * M_PER_DEG), fill: c2 });
      });
      add('circle', { cx: cx, cy: cy, r: r * 0.16, fill: '#f6ecd8' });
      add('circle', { cx: cx, cy: cy, r: r, fill: 'none', stroke: 'rgba(255,255,255,.35)', 'stroke-width': 0.6 });
    }
    parasol(96, 82, 15, '#f2ede0', '#e2603f');
    parasol(214, 66, 12.5, '#f2ede0', '#2fa9a2');
    parasol(292, 150, 10.5, '#f7f0dd', '#f0a93c');
    add('rect', { x: 112, y: 90, width: 26, height: 15, rx: 2, fill: 'rgba(240,120,90,.55)', transform: 'rotate(-8 125 97)' });
    add('rect', { x: 226, y: 74, width: 22, height: 13, rx: 2, fill: 'rgba(90,190,220,.5)', transform: 'rotate(6 237 80)' });
    add('rect', { x: 152, y: 120, width: 13, height: 9, rx: 1.6, fill: 'rgba(198,166,116,.95)' });
    add('rect', { x: 153.5, y: 114, width: 4, height: 7, rx: 1, fill: 'rgba(186,154,106,.95)' });
    add('rect', { x: 159.5, y: 115, width: 4, height: 6, rx: 1, fill: 'rgba(186,154,106,.95)' });
    add('line', { x1: 155.5, y1: 114, x2: 155.5, y2: 109, stroke: 'rgba(120,96,64,.8)', 'stroke-width': 0.8 });
    add('path', { d: 'M155.5,109 l5,1.6 -5,1.6 z', fill: 'rgba(226,96,63,.9)' });

    /* 4) 만조선 */
    add('line', { x1: 0, y1: YT + 6, x2: W, y2: YT + 6, stroke: 'rgba(96,74,48,.45)', 'stroke-width': 1.2, 'stroke-dasharray': '5 5' });
    var hl = add('text', {
      x: W - 6, y: YT + 16, 'text-anchor': 'end',
      fill: 'rgba(88,66,42,.62)', 'font-size': '8.5', 'font-weight': '800',
      'font-family': 'Pretendard, sans-serif'
    });
    hl.textContent = '만조선';

    /* 물이 만조선을 덮으면 라벨은 잠긴다 */
    hl.style.transition = 'opacity .35s ease';

    /* 5) 바다 몸통 (시간에 따라 위아래로) */
    var water = add('path', { id: 'bwWater', d: '', fill: 'url(#bwSea)' });
    var shallow = add('path', { id: 'bwShallow', d: '', fill: 'rgba(150,240,238,.32)' });

    /* 6) 물가 · 거품 · 잔물결 */
    var foamMove = add('g');
    var wet = add('path', { d: '', fill: 'url(#bwWet)' }, foamMove);
    var drift = add('g', { class: 'bw-drift' }, foamMove);
    var foamGlow = add('path', { d: '', fill: 'none', stroke: 'rgba(180,255,248,.45)', 'stroke-width': 6, 'stroke-linecap': 'round', filter: 'url(#bwBlur)' }, drift);
    var foam = add('path', { d: '', fill: 'none', stroke: 'rgba(255,255,255,.92)', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, drift);
    var foam2 = add('path', { d: '', fill: 'none', stroke: 'rgba(226,255,250,.42)', 'stroke-width': 1.1, 'stroke-dasharray': '4 6', 'stroke-linecap': 'round' }, drift);
    var rippleG = add('g', { class: 'bw-drift-slow' }, foamMove);
    var ripples = [];
    var RIP_OFF = [18, 33, 50, 72, 99, 132, 172];
    for (var rp = 0; rp < RIP_OFF.length; rp++) {
      ripples.push(add('path', {
        d: '', fill: 'none',
        stroke: 'rgba(214,255,250,' + (0.3 - rp * 0.033).toFixed(2) + ')',
        'stroke-width': (1.5 - rp * 0.12).toFixed(2), 'stroke-linecap': 'round'
      }, rippleG));
    }
    var bubG = add('g', { class: 'bw-drift' }, foamMove);
    for (var b = 0; b < 26; b++) {
      add('circle', {
        cx: (rnd() * (W + 10) - 5).toFixed(1), cy: (6 + rnd() * 44).toFixed(1),
        r: (0.7 + rnd() * 1.5).toFixed(2),
        fill: 'rgba(255,255,255,' + (0.16 + rnd() * 0.3).toFixed(2) + ')'
      }, bubG);
    }

    /* 물가 기준(0) 모양 — 실제 위치는 updateBeach 에서 translate 로 옮긴다 */
    var mainPts = beachWavePts(0, 2.0, BEACH_PHASE);
    foam.setAttribute('d', beachPath(mainPts));
    foamGlow.setAttribute('d', beachPath(mainPts));
    foam2.setAttribute('d', beachPath(beachWavePts(9, 2.2, BEACH_PHASE + 0.7)));
    for (var rr = 0; rr < ripples.length; rr++) {
      ripples[rr].setAttribute('d', beachPath(beachWavePts(RIP_OFF[rr], 2.6 + rr * 0.3, BEACH_PHASE + 1.1 + rr * 0.35)));
    }
    /* 젖은 모래 띠 (물가 바로 위) */
    var wetTop = beachWavePts(-22, 1.4, BEACH_PHASE + 0.3);
    wet.setAttribute('d', beachPath(mainPts) + beachTail(wetTop.slice().reverse()) + 'Z');

    beachEls = { water: water, shallow: shallow, foamMove: foamMove, wet: wet, hiLabel: hl };
  }

  function updateBeach(ms) {
    var day = state.day;
    if (!beachEls || !day || !day.extremes.length) return null;
    var st = dayStats(day);
    var level = day.model.heightAt(ms);
    if (level === null) return null;
    var pct = clamp((level - st.minH) / st.range, 0, 1);
    var waterY = BEACH_Y_BOT - pct * (BEACH_Y_BOT - BEACH_Y_TOP);
    var pts = beachWavePts(waterY, 2.0, BEACH_PHASE);
    beachEls.water.setAttribute('d',
      beachPath(pts) + 'L' + (BEACH_W + 8) + ',' + (BEACH_H + 8) + 'L-8,' + (BEACH_H + 8) + 'Z');
    var edge = beachWavePts(waterY + 16, 2.4, BEACH_PHASE + 0.8);
    beachEls.shallow.setAttribute('d', beachPath(pts) + beachTail(edge.slice().reverse()) + 'Z');
    beachEls.foamMove.setAttribute('transform', 'translate(0,' + waterY.toFixed(1) + ')');
    if (beachEls.hiLabel) beachEls.hiLabel.style.opacity = pct > 0.82 ? '0' : '1';
    return { pct: pct, level: level, waterY: waterY };
  }

  function beachSummary(pct, trend) {
    var s;
    if (pct < 0.12) s = '백사장이 거의 다 드러났어요';
    else if (pct < 0.32) s = '모래사장이 넓게 드러남';
    else if (pct < 0.52) s = '모래사장 절반쯤이 잠겼어요';
    else if (pct < 0.72) s = '물이 꽤 들어왔어요';
    else if (pct < 0.9) s = '물이 많이 참 · 물가가 가까워요';
    else s = '만조 무렵 · 물이 가장 높아요';
    return s + ' · ' + (trend === 'up' ? '물이 차오르는 중' : (trend === 'down' ? '물이 빠지는 중' : '물이 멈춘 때'));
  }

  function renderBeachJumps(st) {
    var box = $('beachJumps');
    if (!box) return;
    var sig = st.extremes.map(function (e) { return e.t + e.kind; }).join('|');
    if (box.getAttribute('data-sig') !== sig) {
      var dayStart = keyToDate(state.day.dateKey).getTime();
      var html = '';
      for (var i = 0; i < st.extremes.length; i++) {
        var e = st.extremes[i];
        var m = clamp(Math.round((e.t - dayStart) / 600000) * 10, 0, 1430);
        html += '<button class="beach-jump ' + (e.kind === 'high' ? 'up' : 'down') + '" type="button" data-min="' + m + '">' +
          (e.kind === 'high' ? '만조' : '간조') + ' ' + fmtHM(e.t) + '</button>';
      }
      box.innerHTML = html;
      box.setAttribute('data-sig', sig);
      if (!box._bound) {
        box._bound = true;
        box.addEventListener('click', function (ev) {
          var b = ev.target.closest ? ev.target.closest('.beach-jump') : null;
          if (!b) return;
          state.beach.touched = true;
          state.beach.minutes = parseInt(b.getAttribute('data-min'), 10) || 0;
          renderBeach();
        });
      }
    }
    var btns = box.querySelectorAll('.beach-jump');
    for (var k = 0; k < btns.length; k++) {
      var mm = parseInt(btns[k].getAttribute('data-min'), 10);
      btns[k].classList.toggle('is-on', Math.abs(mm - state.beach.minutes) < 6);
    }
  }

  function renderBeach() {
    var day = state.day;
    if (!day || !day.extremes.length) return;
    if (!state.beach) state.beach = { minutes: null, touched: false };
    if (!state.beach.touched || state.beach.minutes === null) {
      var n = new Date();
      state.beach.minutes = clamp(Math.floor((n.getHours() * 60 + n.getMinutes()) / 10) * 10, 0, 1430);
    }
    var ms = keyToDate(day.dateKey).getTime() + state.beach.minutes * 60000;
    var res = updateBeach(ms);
    if (!res) return;
    var trend = trendAt(day.model, ms);
    var isNow = Math.abs(ms - Date.now()) < 11 * 60000;

    $('beachSlider').value = String(state.beach.minutes);
    $('beachTime').textContent = pad(Math.floor(state.beach.minutes / 60) % 24) + ':' + pad(state.beach.minutes % 60);
    $('beachCm').textContent = Math.round(res.level);
    $('beachPct').textContent = Math.round(res.pct * 100);
    $('beachSum').textContent = beachSummary(res.pct, trend);
    var badge = $('beachTrend');
    badge.textContent = trend === 'up' ? '밀물 중 ▲' : (trend === 'down' ? '썰물 중 ▼' : '만조·간조 무렵');
    badge.className = 'badge' + (trend === 'down' ? ' jogeum' : '');
    $('beachNow').classList.toggle('is-off', isNow);
    renderBeachJumps(dayStats(day));
  }

  /* ── 아이들·가족 갯벌 안전 배너 ── */
  function renderKids() {
    var card = $('kidsCard');
    if (!card) return;
    var emojiEl = $('kidsEmoji'), titleEl = $('kidsTitle'), subEl = $('kidsSub'), tagEl = $('kidsTag'), noteEl = $('kidsNote');
    var day = state.day;
    if (!day || !day.extremes.length) {
      card.className = 'card kids';
      emojiEl.textContent = '🦀';
      titleEl.textContent = '갯벌·모래놀이 정보 없음';
      subEl.textContent = '조석 자료를 받지 못했어요';
      tagEl.textContent = '—';
      noteEl.textContent = '';
      return;
    }
    var st = dayStats(day);
    var nowMs = Date.now();
    var level = day.model.heightAt(nowMs);
    var pct = clamp((level - st.minH) / st.range, 0, 1);
    var trend = trendAt(day.model, nowMs);
    var nextHigh = day.model.nextAfter(nowMs, 'high');
    var nextLow = day.model.nextAfter(nowMs, 'low');
    var prevEx = day.model.prevBefore(nowMs);
    var sari = st.kind.key === 'sari';
    var cls = 'good', emoji = '🦀', tag = '놀기 좋아요', title = '', sub = '', note = '';
    var highTxt = nextHigh ? eventClock(nextHigh.t, nowMs) : '';
    var toHigh = nextHigh ? nextHigh.t - nowMs : null;
    var lowTxt = nextLow ? eventClock(nextLow.t, nowMs) : '';
    /* 간조가 90분 안쪽(지났거나 남았거나)인지 — 갯벌이 가장 넓은 때 */
    var nearLow = null;
    if (nextLow && nextLow.t - nowMs <= 90 * 60000) nearLow = nextLow.t - nowMs;
    if (prevEx && prevEx.kind === 'low' && nowMs - prevEx.t <= 90 * 60000) {
      var past = nowMs - prevEx.t;
      if (nearLow === null || past < nearLow) nearLow = past;
    }

    if (trend === 'up' && nextHigh && toHigh <= 90 * 60000) {
      /* 만조 90분 전 — 가장 위험한 구간 */
      cls = 'warn'; emoji = '⚠️'; tag = '안전 주의';
      title = '물이 차오르고 있어요';
      sub = '만조(' + highTxt + ') ' + Math.max(1, Math.round(toHigh / 60000)) + '분 전 · 갯벌 안전 주의';
      note = sari
        ? '사리 물때라 물이 빨리 들어와요. 물가에서 한참 떨어진 곳으로, 아이 손은 꼭 잡아 주세요.'
        : '물이 빠르게 들어오기 시작해요. 물가에서 한 발 물러나 주세요.';
    } else if (trend === 'up' && pct > 0.75 && nextHigh) {
      cls = 'warn'; emoji = '⚠️'; tag = '안전 주의';
      title = '물이 많이 들어왔어요';
      sub = '만조(' + highTxt + ')까지 ' + fmtDur(toHigh);
      note = '모래사장이 거의 잠겼어요. 갯벌 체험은 다음 간조 때 다시 해 주세요.';
    } else if (trend === 'up' && nextHigh) {
      cls = 'mid'; emoji = '🌊'; tag = '슬슬 나올 때';
      title = '물이 들어오기 시작했어요';
      sub = '만조(' + highTxt + ')까지 ' + fmtDur(toHigh);
      note = '모래놀이는 만조 1시간 전까지가 좋아요. 그 뒤엔 물가에서 나와 주세요.' + (sari ? ' 오늘은 사리 물때예요.' : '');
    } else if (trend === 'down' && pct > 0.62) {
      /* 만조 직후 — 물은 빠지지만 아직 물가가 높다 */
      cls = 'mid'; emoji = '🌊'; tag = '물 높음';
      title = '물이 빠지기 시작했어요';
      sub = nextLow ? '다음 간조(' + lowTxt + ')까지 ' + fmtDur(nextLow.t - nowMs) : '물이 빠지는 중';
      note = '지금은 아직 물이 높아요. 조금 더 빠지면 모래사장이 넓게 드러나요.';
    } else if (nextHigh && toHigh < 30 * 60000) {
      cls = 'warn'; emoji = '⚠️'; tag = '안전 주의';
      title = '곧 만조예요';
      sub = '만조(' + highTxt + ') ' + Math.max(1, Math.round(toHigh / 60000)) + '분 전';
      note = '물이 가장 높아지는 때예요. 갯벌·물가에는 들어가지 마세요.';
    } else if (nearLow !== null) {
      cls = 'good';
      title = '간조 무렵 · 갯벌이 가장 넓어요';
      sub = nextHigh ? '다음 만조(' + highTxt + ')까지 ' + fmtDur(toHigh) : '조석 자료 없음';
      note = '물이 가장 낮은 때예요. 갯벌·모래밭이 제일 넓어요.';
    } else {
      cls = 'good';
      title = '모래놀이·갯벌 가능';
      sub = nextHigh ? '다음 만조(' + highTxt + ')까지 ' + fmtDur(toHigh) : '조석 자료 없음';
      note = '물이 빠지고 있어 모래사장이 넓어져요. 만조 1시간 전엔 물가에서 나와 주세요.';
    }

    card.className = 'card kids ' + cls;
    emojiEl.textContent = emoji;
    titleEl.textContent = title;
    subEl.textContent = sub;
    tagEl.textContent = tag;
    noteEl.textContent = note;
  }

  /* ── 낚시 타이밍 · 바다 날씨 ── */
  function fishingWindows(day) {
    var out = [];
    var ex = (day && day.extremes) || [];
    for (var i = 0; i < ex.length; i++) {
      out.push({
        kind: ex[i].kind === 'low' ? 'up' : 'down',
        start: ex[i].t,
        end: ex[i].t + 2 * 3600000,
        h: ex[i].h
      });
    }
    out.sort(function (a, b) { return a.start - b.start; });
    return out;
  }

  function drawFishTimeline(wins, dayStart, nowMs) {
    var svg = $('fishTl');
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var W = 300, H = 26, y0 = 8, th = 9;

    var defs = svgEl('defs');
    var gUp = svgEl('linearGradient', { id: 'ftUp', x1: 0, y1: 0, x2: 1, y2: 0 });
    gUp.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#3ba9ff' }));
    gUp.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#35e0d6' }));
    defs.appendChild(gUp);
    var gDn = svgEl('linearGradient', { id: 'ftDown', x1: 0, y1: 0, x2: 1, y2: 0 });
    gDn.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#ffd479' }));
    gDn.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#ff9a3d' }));
    defs.appendChild(gDn);
    svg.appendChild(defs);

    svg.appendChild(svgEl('rect', { x: 0, y: y0, width: W, height: th, rx: 4.5, fill: 'rgba(255,255,255,.07)' }));
    for (var i = 0; i < wins.length; i++) {
      var x1 = clamp((wins[i].start - dayStart) / DAY_MS * W, 0, W);
      var x2 = clamp((wins[i].end - dayStart) / DAY_MS * W, 0, W);
      if (x2 - x1 < 2) continue;
      svg.appendChild(svgEl('rect', {
        x: x1.toFixed(1), y: y0, width: (x2 - x1).toFixed(1), height: th, rx: 2.5,
        fill: wins[i].kind === 'up' ? 'url(#ftUp)' : 'url(#ftDown)'
      }));
    }
    var nx = clamp((nowMs - dayStart) / DAY_MS * W, 0, W);
    svg.appendChild(svgEl('rect', { x: 0, y: y0, width: nx.toFixed(1), height: th, rx: 4.5, fill: 'rgba(4,10,20,.46)' }));
    svg.appendChild(svgEl('line', {
      x1: nx.toFixed(1), y1: 2, x2: nx.toFixed(1), y2: y0 + th + 3,
      stroke: 'rgba(255,255,255,.85)', 'stroke-width': 1.1, 'stroke-dasharray': '2 2'
    }));
    svg.appendChild(svgEl('circle', { cx: nx.toFixed(1), cy: y0 + th / 2, r: 2.4, fill: '#fff' }));
    [0, 6, 12, 18, 24].forEach(function (hh) {
      var tx = hh / 24 * W;
      var t = svgEl('text', {
        x: clamp(tx, 4, W - 4).toFixed(1), y: H - 1,
        'text-anchor': hh === 0 ? 'start' : (hh === 24 ? 'end' : 'middle'),
        fill: '#63799a', 'font-size': '8', 'font-weight': '700',
        'font-family': 'Pretendard, sans-serif'
      });
      t.textContent = String(hh);
      svg.appendChild(t);
    });
  }

  function renderFishing() {
    var day = state.day;
    if (!day || !day.extremes.length) return;
    var wins = fishingWindows(day);
    var nowMs = Date.now();
    var dayStart = keyToDate(day.dateKey).getTime();
    var cur = null;
    for (var i = 0; i < wins.length; i++) {
      if (nowMs >= wins[i].start && nowMs < wins[i].end) { cur = wins[i]; break; }
    }
    var peak = $('fishPeak');
    if (peak) {
      if (cur) {
        peak.hidden = false;
        peak.textContent = cur.kind === 'up' ? '지금 초들물 피크!' : '지금 초날물 피크!';
        peak.className = 'badge fish-peak' + (cur.kind === 'down' ? ' down' : '');
      } else {
        peak.hidden = true;
      }
    }

    var html = '';
    for (var k = 0; k < wins.length; k++) {
      var w = wins[k];
      var eta, rowCls = '';
      if (nowMs >= w.start && nowMs < w.end) { eta = '지금 피크!'; rowCls = ' is-now'; }
      else if (w.start > nowMs) { eta = fmtDur(w.start - nowMs) + ' 뒤'; }
      else { eta = '지남'; rowCls = ' is-past'; }
      html += '<div class="fish-row' + rowCls + '">' +
        '<span class="fw-dot ' + w.kind + '"></span>' +
        term(w.kind === 'up' ? '초들물' : '초날물', null, 'fw-name') +
        '<span class="fw-time">' + fmtHM(w.start) + '–' + fmtHM(w.end) + '</span>' +
        '<span class="fw-eta">' + eta + '</span>' +
        '</div>';
    }
    var list = $('fishList');
    if (list) list.innerHTML = html || '<div class="loading-row">오늘은 낚시 시간대가 없어요</div>';

    drawFishTimeline(wins, dayStart, nowMs);
    loadMarine(false);
  }

  function loadMarine(force) {
    var p = state.place;
    if (!p) return;
    var key = p.lat.toFixed(3) + ',' + p.lon.toFixed(3);
    var now = Date.now();
    if (!force && wxCache.code === key && wxCache.data && (now - wxCache.t) < WX_TTL) return;
    if (!force && wxCache.code === key && wxCache.loading) return;
    wxCache.data = wxCache.code === key ? wxCache.data : null;
    wxCache.code = key;
    wxCache.name = p.name;
    wxCache.loading = true;
    wxCache.failed = false;
    renderWeather();
    var base = '?latitude=' + p.lat + '&longitude=' + p.lon + '&timezone=Asia%2FSeoul';
    var p1 = httpJSON('https://api.open-meteo.com/v1/forecast' + base +
      '&current=temperature_2m,wind_speed_10m,wind_direction_10m,weather_code&wind_speed_unit=ms', 9000);
    var p2 = httpJSON('https://marine-api.open-meteo.com/v1/marine' + base + '&current=wave_height', 9000);
    Promise.all([
      p1.catch(function () { return null; }),
      p2.catch(function () { return null; })
    ]).then(function (res) {
      if (wxCache.code !== key) return;
      var f = res[0], m = res[1];
      var c = (f && f.current) ? f.current : null;
      var wave = (m && m.current && typeof m.current.wave_height === 'number') ? m.current.wave_height : null;
      var temp = (c && typeof c.temperature_2m === 'number') ? c.temperature_2m : null;
      var wind = (c && typeof c.wind_speed_10m === 'number') ? c.wind_speed_10m : null;
      var dir = (c && typeof c.wind_direction_10m === 'number') ? c.wind_direction_10m : null;
      var sky = (c && typeof c.weather_code === 'number') ? c.weather_code : null;
      wxCache.loading = false;
      wxCache.t = Date.now();
      wxCache.data = { temp: temp, wind: wind, dir: dir, sky: sky, wave: wave };
      wxCache.failed = (temp === null && wind === null && wave === null);
      renderWeather();
    });
  }

  function waveWord(m) {
    if (m < 0.3) return '잔잔해요';
    if (m < 0.8) return '보통';
    if (m < 1.5) return '조금 높음';
    return '높음 · 주의';
  }

  function renderWeather() {
    var d = wxCache.data;
    var meta = $('wxMeta');
    if (meta) meta.textContent = (wxCache.name ? wxCache.name + ' · ' : '') + (wxCache.loading ? '불러오는 중' : '실시간');
    var tEl = $('wxTemp'), skyEl = $('wxSky'), wEl = $('wxWind'), dEl = $('wxWindDir');
    var vEl = $('wxWave'), nEl = $('wxWaveNote'), arrow = $('wxArrow');
    var busy = wxCache.loading ? '불러오는 중' : '정보 없음';
    if (!d) {
      if (tEl) tEl.textContent = '—';
      if (skyEl) skyEl.textContent = busy;
      if (wEl) wEl.textContent = '—';
      if (dEl) dEl.textContent = busy;
      if (vEl) vEl.textContent = '—';
      if (nEl) nEl.textContent = busy;
      if (arrow) arrow.style.opacity = '0.25';
      return;
    }
    if (tEl) tEl.textContent = d.temp === null ? '—' : round1(d.temp) + '°C';
    if (skyEl) skyEl.textContent = d.sky === null ? (d.temp === null ? '정보 없음' : '') : (WMO_SKY[d.sky] || '—');
    if (wEl) wEl.textContent = d.wind === null ? '—' : round1(d.wind) + ' m/s';
    if (dEl) dEl.textContent = d.dir === null ? '—' : WIND_NAMES[Math.round(d.dir / 45) % 8] + '풍';
    if (arrow) {
      if (d.dir === null) { arrow.style.opacity = '0.25'; arrow.style.transform = ''; }
      else {
        arrow.style.opacity = '1';
        arrow.style.transform = 'rotate(' + Math.round((d.dir + 180) % 360) + 'deg)';
      }
    }
    if (vEl) vEl.textContent = d.wave === null ? '—' : d.wave.toFixed(1) + ' m';
    if (nEl) nEl.textContent = d.wave === null ? '바다 예보 없음' : waveWord(d.wave);
  }

  /* ─────────────────────────── 조석 곡선 차트 ─────────────────────────── */
  function drawChart(svg, cfg) {
    if (!svg) return;
    var wrap = svg.parentNode;
    var w = Math.max(230, Math.round(wrap.clientWidth || 320));
    var h = cfg.mini ? 148 : 176;
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    var model = cfg.model;
    var ex = cfg.extremes || [];
    var start = cfg.dayStart;
    var end = start + DAY_MS;

    if (!ex.length) {
      var t0 = svgEl('text', { x: w / 2, y: h / 2, 'text-anchor': 'middle', class: 'axis-txt' });
      t0.textContent = '자료 없음';
      svg.appendChild(t0);
      return;
    }

    var hs = ex.map(function (e) { return e.h; });
    var lo = Math.min.apply(null, hs);
    var hi = Math.max.apply(null, hs);
    var span = Math.max(40, hi - lo);
    var yMin = Math.max(0, lo - span * 0.22);
    var yMax = hi + span * 0.20;

    var L = 30, R = 8, T = 18, B = 20;
    var innerW = w - L - R, innerH = h - T - B;

    function X(t) { return L + ((t - start) / DAY_MS) * innerW; }
    function Y(v) { return T + (1 - (v - yMin) / (yMax - yMin)) * innerH; }

    var uid = cfg.uid || 'c';
    var defs = svgEl('defs');

    var gArea = svgEl('linearGradient', { id: 'area-' + uid, x1: '0', y1: '0', x2: '0', y2: '1' });
    var s1 = svgEl('stop', { offset: '0%', 'stop-color': '#3ddbd9', 'stop-opacity': '0.42' });
    var s2 = svgEl('stop', { offset: '55%', 'stop-color': '#2f6bff', 'stop-opacity': '0.14' });
    var s3 = svgEl('stop', { offset: '100%', 'stop-color': '#2f6bff', 'stop-opacity': '0' });
    gArea.appendChild(s1); gArea.appendChild(s2); gArea.appendChild(s3);
    defs.appendChild(gArea);

    var gLine = svgEl('linearGradient', { id: 'line-' + uid, x1: '0', y1: '0', x2: '1', y2: '0' });
    var l1 = svgEl('stop', { offset: '0%', 'stop-color': '#3ba9ff' });
    var l2 = svgEl('stop', { offset: '55%', 'stop-color': '#35e0d6' });
    var l3 = svgEl('stop', { offset: '100%', 'stop-color': '#8ef7d9' });
    gLine.appendChild(l1); gLine.appendChild(l2); gLine.appendChild(l3);
    defs.appendChild(gLine);
    svg.appendChild(defs);

    /* 가로 그리드 + 오른쪽 높이 눈금 */
    var gridVals = [hi, (hi + lo) / 2, lo];
    for (var gi = 0; gi < gridVals.length; gi++) {
      var gy = Y(gridVals[gi]);
      svg.appendChild(svgEl('line', { x1: L, y1: gy, x2: w - R, y2: gy, class: 'grid-line' }));
      var lab = svgEl('text', { x: 0, y: gy + 3.5, 'text-anchor': 'start', class: 'axis-txt' });
      lab.textContent = Math.round(gridVals[gi]);
      svg.appendChild(lab);
    }

    /* 시간 눈금 */
    for (var hh = 0; hh <= 24; hh += 6) {
      var tx = X(start + hh * 3600000);
      var tl = svgEl('text', { x: tx, y: h - 6, 'text-anchor': hh === 0 ? 'start' : (hh === 24 ? 'end' : 'middle'), class: 'axis-txt' });
      tl.textContent = hh + '시';
      svg.appendChild(tl);
    }

    /* 곡선: 5분 간격 샘플 */
    var pts = [];
    var step = 5 * 60000;
    for (var t = start; t <= end; t += step) {
      var v = model.heightAt(t);
      if (v === null) continue;
      pts.push([X(t), Y(v)]);
    }
    if (pts.length < 2) return;

    var dLine = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
    for (var pi = 1; pi < pts.length; pi++) dLine += 'L' + pts[pi][0].toFixed(1) + ',' + pts[pi][1].toFixed(1);

    var dArea = dLine + 'L' + pts[pts.length - 1][0].toFixed(1) + ',' + (T + innerH) +
      'L' + pts[0][0].toFixed(1) + ',' + (T + innerH) + 'Z';

    svg.appendChild(svgEl('path', { d: dArea, fill: 'url(#area-' + uid + ')', class: 'area' }));
    svg.appendChild(svgEl('path', { d: dLine, class: 'curve', stroke: 'url(#line-' + uid + ')' }));

    /* 고·저조 점 + 라벨 */
    for (var ei = 0; ei < ex.length; ei++) {
      var e = ex[ei];
      var cx = X(e.t), cy = Y(e.h);
      var isHigh = e.kind === 'high';
      svg.appendChild(svgEl('circle', {
        cx: cx, cy: cy, r: 3.4,
        fill: isHigh ? '#ffc247' : '#8fc6e6',
        stroke: 'rgba(4,12,24,.75)', 'stroke-width': '1.4'
      }));
      var ly = isHigh ? cy - 9 : cy + 15;
      var lbl = svgEl('text', {
        x: clamp(cx, L + 16, w - R - 16), y: clamp(ly, 11, h - 24),
        'text-anchor': 'middle', class: 'pt-label'
      });
      lbl.textContent = fmtHM(e.t);
      svg.appendChild(lbl);
    }

    /* 현재 시각 마커 */
    if (cfg.nowMs >= start && cfg.nowMs < end) {
      var nx = X(cfg.nowMs);
      svg.appendChild(svgEl('line', { x1: nx, y1: T - 6, x2: nx, y2: T + innerH, class: 'now-line' }));
      var nv = model.heightAt(cfg.nowMs);
      if (nv !== null) {
        svg.appendChild(svgEl('circle', { cx: nx, cy: Y(nv), r: 4.6, fill: '#ffffff', stroke: '#24d3c9', 'stroke-width': '2.4' }));
      }
    }
  }

  function bindChartTip() {
    var wrap = $('tideChart').parentNode;
    var tip = $('chartTip');
    var svg = $('tideChart');
    function move(ev) {
      var day = state.day;
      if (!day || !day.extremes.length) return;
      var rect = svg.getBoundingClientRect();
      var px = (ev.touches ? ev.touches[0].clientX : ev.clientX) - rect.left;
      var py = (ev.touches ? ev.touches[0].clientY : ev.clientY) - rect.top;
      var w = rect.width || 1;
      var L = 30, R = 8;
      var ratio = clamp((px - L) / (w - L - R), 0, 1);
      var d = keyToDate(day.dateKey);
      var t = d.getTime() + ratio * DAY_MS;
      var v = day.model.heightAt(t);
      if (v === null) return;
      tip.hidden = false;
      tip.textContent = fmtHM(t) + ' · ' + Math.round(v) + 'cm';
      tip.style.left = clamp(px, 44, w - 44) + 'px';
      tip.style.top = clamp(py, 24, 160) + 'px';
    }
    function hide() { tip.hidden = true; }
    wrap.addEventListener('pointermove', move);
    wrap.addEventListener('pointerdown', move);
    wrap.addEventListener('pointerleave', hide);
    wrap.addEventListener('pointerup', function () { setTimeout(hide, 900); });
  }

  /* ══════════════════════════ 2. AR 수위 ══════════════════════════ */
  var arEls = null;
  var arRaf = 0;

  function buildAROverlay() {
    var svg = $('arOverlay');
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    var ns = 'http://www.w3.org/2000/svg';
    var defs = document.createElementNS(ns, 'defs');

    var sky = document.createElementNS(ns, 'linearGradient');
    sky.setAttribute('id', 'arSky'); sky.setAttribute('x1', '0'); sky.setAttribute('y1', '0');
    sky.setAttribute('x2', '0'); sky.setAttribute('y2', '1');
    [['0%', '#071a30'], ['38%', '#0f375e'], ['70%', '#1f5f8c'], ['100%', '#2f7ea6']].forEach(function (p) {
      var s = document.createElementNS(ns, 'stop');
      s.setAttribute('offset', p[0]); s.setAttribute('stop-color', p[1]);
      sky.appendChild(s);
    });
    defs.appendChild(sky);

    var sea = document.createElementNS(ns, 'linearGradient');
    sea.setAttribute('id', 'arSea'); sea.setAttribute('x1', '0'); sea.setAttribute('y1', '0');
    sea.setAttribute('x2', '0'); sea.setAttribute('y2', '1');
    [['0%', '#0a3450'], ['55%', '#062338'], ['100%', '#03101c']].forEach(function (p) {
      var s = document.createElementNS(ns, 'stop');
      s.setAttribute('offset', p[0]); s.setAttribute('stop-color', p[1]);
      sea.appendChild(s);
    });
    defs.appendChild(sea);

    var water = document.createElementNS(ns, 'linearGradient');
    water.setAttribute('id', 'arWater'); water.setAttribute('x1', '0'); water.setAttribute('y1', '0');
    water.setAttribute('x2', '0'); water.setAttribute('y2', '1');
    [['0%', 'rgb(74,240,228)', '0.62'], ['9%', 'rgb(44,190,220)', '0.38'], ['32%', 'rgb(16,92,140)', '0.34'], ['100%', 'rgb(3,18,38)', '0.88']].forEach(function (p) {
      var s = document.createElementNS(ns, 'stop');
      s.setAttribute('offset', p[0]);
      s.setAttribute('stop-color', p[1]);
      s.setAttribute('stop-opacity', p[2]);
      water.appendChild(s);
    });
    defs.appendChild(water);

    var glow = document.createElementNS(ns, 'filter');
    glow.setAttribute('id', 'arGlow');
    glow.setAttribute('x', '-20%'); glow.setAttribute('y', '-200%');
    glow.setAttribute('width', '140%'); glow.setAttribute('height', '500%');
    var gb = document.createElementNS(ns, 'feGaussianBlur');
    gb.setAttribute('stdDeviation', '3');
    glow.appendChild(gb);
    defs.appendChild(glow);

    svg.appendChild(defs);

    var skyRect = svgEl('rect', { id: 'arSkyRect', x: 0, y: 0, width: 10, height: 10, fill: 'url(#arSky)' });
    var seaRect = svgEl('rect', { id: 'arSeaRect', x: 0, y: 0, width: 10, height: 10, fill: 'url(#arSea)' });
    var haze = svgEl('rect', { id: 'arHaze', x: 0, y: 0, width: 10, height: 10, fill: 'url(#arSea)', opacity: '0.35' });
    var horizon = svgEl('line', { id: 'arHorizon', x1: 0, y1: 0, x2: 10, y2: 0, stroke: 'rgba(220,240,255,0.35)', 'stroke-width': 1 });
    /* 시간별 예상 수위 점선 — 매 프레임 새로 만들지 않고 풀(pool)을 돌려 쓴다 */
    var hourG = svgEl('g', { id: 'arHours' });
    var hourPool = [];
    for (var hp = 0; hp < 14; hp++) {
      var hg = svgEl('g', { display: 'none' });
      var hl = svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 0, stroke: 'rgba(53,224,214,0.7)', 'stroke-width': 1.3, 'stroke-dasharray': '6 6' });
      var hb = svgEl('rect', { x: 0, y: 0, width: 60, height: 18, rx: 9, fill: 'rgba(3,12,24,0.8)', stroke: 'rgba(53,224,214,0.5)' });
      var ht = svgEl('text', { x: 0, y: 0, fill: '#effcff', 'font-size': '10.5', 'font-family': 'Pretendard, sans-serif', 'font-weight': '800', 'letter-spacing': '0.01em' });
      hg.appendChild(hl); hg.appendChild(hb); hg.appendChild(ht);
      hourG.appendChild(hg);
      hourPool.push({ g: hg, l: hl, b: hb, t: ht });
    }
    var contourG = svgEl('g', { id: 'arContours' });
    var sandRect = svgEl('rect', { id: 'arSand', x: 0, y: 0, width: 10, height: 0, fill: 'rgba(56,44,34,0.55)' });
    var waterPath = svgEl('path', { id: 'arWaterPath', d: '', fill: 'url(#arWater)' });
    var rippleG = svgEl('g', { id: 'arRipples' });
    var ripples = [];
    for (var ri = 0; ri < 5; ri++) {
      ripples.push(svgEl('path', {
        d: '', fill: 'none', stroke: 'rgba(180,255,247,' + (0.14 - ri * 0.022) + ')',
        'stroke-width': (1.8 - ri * 0.26), 'stroke-linecap': 'round'
      }));
      rippleG.appendChild(ripples[ri]);
    }
    var waveEdge = svgEl('path', { id: 'arWaveEdge', d: '', fill: 'none', stroke: 'rgba(150,255,246,0.95)', 'stroke-width': 2.2, 'stroke-linecap': 'round' });
    var glowEdge = svgEl('path', { id: 'arGlowEdge', d: '', fill: 'none', stroke: 'rgba(80,240,225,0.55)', 'stroke-width': 7, filter: 'url(#arGlow)' });
    var nowLine = svgEl('line', { id: 'arNowLine', x1: 0, y1: 0, x2: 10, y2: 0, stroke: 'rgba(255,255,255,0.75)', 'stroke-width': 1.3, 'stroke-dasharray': '5 5' });
    var nowLabel = svgEl('text', { id: 'arNowLabel', x: 10, y: 0, fill: 'rgba(255,255,255,0.8)', 'font-size': '10.5', 'font-family': 'Pretendard, sans-serif', 'font-weight': '700' });
    nowLabel.textContent = '지금';
    var deltaLine = svgEl('line', { id: 'arDeltaLine', x1: 0, y1: 0, x2: 0, y2: 0, stroke: 'rgba(255,255,255,0.5)', 'stroke-width': 1 });
    var deltaText = svgEl('text', { id: 'arDeltaText', x: 0, y: 0, fill: '#eafcff', 'font-size': '11.5', 'font-family': 'Pretendard, sans-serif', 'font-weight': '800', 'text-anchor': 'middle' });
    var deltaBg = svgEl('rect', { id: 'arDeltaBg', x: 0, y: 0, width: 70, height: 20, rx: 10, fill: 'rgba(4,14,26,0.8)', stroke: 'rgba(53,224,214,0.45)' });
    var selTag = svgEl('text', { id: 'arSelTag', x: 0, y: 0, fill: '#9ff7ef', 'font-size': '10.5', 'font-family': 'Pretendard, sans-serif', 'font-weight': '800' });
    var selTagBg = svgEl('rect', { id: 'arSelTagBg', x: 0, y: 0, width: 80, height: 18, rx: 9, fill: 'rgba(3,14,26,0.86)', stroke: 'rgba(120,250,235,0.55)' });

    svg.appendChild(skyRect);
    svg.appendChild(seaRect);
    svg.appendChild(haze);
    svg.appendChild(sandRect);
    svg.appendChild(waterPath);
    svg.appendChild(rippleG);
    svg.appendChild(contourG);
    svg.appendChild(glowEdge);
    svg.appendChild(waveEdge);
    svg.appendChild(hourG);
    svg.appendChild(horizon);
    svg.appendChild(nowLine);
    svg.appendChild(nowLabel);
    svg.appendChild(deltaLine);
    svg.appendChild(deltaBg);
    svg.appendChild(deltaText);
    svg.appendChild(selTagBg);
    svg.appendChild(selTag);

    arEls = {
      svg: svg, skyRect: skyRect, seaRect: seaRect, haze: haze, horizon: horizon,
      sandRect: sandRect, ripples: ripples,
      contourG: contourG, waterPath: waterPath, waveEdge: waveEdge, glowEdge: glowEdge,
      nowLine: nowLine, nowLabel: nowLabel, deltaLine: deltaLine,
      deltaText: deltaText, deltaBg: deltaBg, selTag: selTag, selTagBg: selTagBg,
      hourG: hourG, hourPool: hourPool,
      W: 0, H: 0
    };
  }

  function ensureAR() {
    if (!arEls) buildAROverlay();
    if (!state.ar.minutes) {
      var n = new Date();
      state.ar.minutes = Math.floor((n.getHours() * 60 + n.getMinutes()) / 5) * 5;
    }
    var s = state.settings;
    $('setEye').value = s.eye;
    $('setEyeVal').textContent = round1(s.eye).toFixed(1) + ' m';
    $('setDist').value = s.dist;
    $('setDistVal').textContent = Math.round(s.dist) + ' m';
    var cal = storeGet(K_CAL + state.code, 0);
    if (typeof cal === 'number') state.ar.calOffset = cal;
    syncHoursBtn();
    updateARDateLabel();
    if (!arRaf) arLoop();
    startGyroIfPossible();
  }

  function resizeAR() {
    var stage = $('arStage');
    if (!stage || !arEls) return;
    var w = stage.clientWidth, h = stage.clientHeight;
    if (w === arEls.W && h === arEls.H) return;
    arEls.W = w; arEls.H = h;
    arEls.svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    arEls.svg.setAttribute('width', w);
    arEls.svg.setAttribute('height', h);
    drawAR();
  }

  function cameraPitch() {
    return state.ar.pitch + state.ar.offsetPitch;
  }

  function angleToY(deg) {
    if (!arEls || !arEls.H) return 0;
    var H = arEls.H;
    var cy = arEls.centerY || H / 2;
    return cy + ((cameraPitch() - deg) / VFOV) * H;
  }

  /* 조위(cm) → 실제 수면이 보이는 고도각(도) */
  function waterAngleDeg(levelCm) {
    var s = state.settings;
    var ref = state.ar.calLevelCm;
    if (ref === null || typeof ref !== 'number') ref = levelCm;
    var rise = (levelCm - ref) / 100;          /* 기준 시점 대비 수면 상승(m) */
    var eyeAbove = s.eye - rise;               /* 지금 눈에서 수면까지 높이(m) */
    var ang = -Math.atan2(eyeAbove, Math.max(1, s.dist)) / M_PER_DEG;
    return ang + state.ar.calOffset;
  }

  function syncHoursBtn() {
    var b = $('btnArHours');
    if (!b) return;
    var on = state.settings.hours !== false;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function updateARDateLabel() {
    var d = keyToDate(state.ar.dateKey);
    var isToday = state.ar.dateKey === dateKey(new Date());
    var txt = isToday ? '오늘' : fmtMD(d) + ' (' + dayName(d) + ')';
    $('arDateLabel').textContent = txt;
  }

  function setArDate(dk) {
    state.ar.dateKey = dk;
    updateARDateLabel();
    if (dk === dateKey(new Date())) {
      state.ar.day = state.day;
      return;
    }
    state.ar.day = null;
    loadDayForPlace(dk).then(function (d) {
      if (state.ar.dateKey !== dk) return;
      state.ar.day = d;
      drawAR();
    }).catch(function () {
      toast('그 날의 조석 자료를 받지 못했어요');
      state.ar.day = state.day;
      state.ar.dateKey = dateKey(new Date());
      updateARDateLabel();
    });
  }

  function selectedTimeMs() {
    var base = keyToDate(state.ar.dateKey).getTime();
    return base + state.ar.minutes * 60000;
  }

  function syncScrubUI() {
    var min = state.ar.minutes;
    $('scrub').value = String(Math.round(min / 5) * 5);
    $('scrubTime').textContent = pad(Math.floor(min / 60) % 24) + ':' + pad(min % 60);
  }

  /* ── 시간별 예상 수위 점선 (써치패턴: 몇 시에 물이 어디쯤인지) ── */
  var HOUR_LABEL_SIZE = 10.5;

  function tideDirAt(model, ms) {
    var a = model.heightAt(ms - 10 * 60000);
    var b = model.heightAt(ms + 10 * 60000);
    if (a === null || b === null) return 'flat';
    var d = b - a;
    if (d > 1.5) return 'up';
    if (d < -1.5) return 'down';
    return 'flat';
  }

  /* 글자 폭 어림값 — 매 프레임 getBBox 로 레이아웃을 강제하지 않으려고 직접 계산 */
  function approxTextWidth(s, size) {
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      var code = s.charCodeAt(i);
      if (code >= 0xAC00 && code <= 0xD7A3) w += size * 1.02;
      else if (ch === ' ') w += size * 0.32;
      else if (ch === ':' || ch === '\u00b7' || ch === '.') w += size * 0.4;
      else if (ch >= '0' && ch <= '9') w += size * 0.58;
      else w += size * 0.56;
    }
    return w;
  }

  function hourLabelText(c) {
    var h = Math.round(c.h) + 'cm';
    if (c.kind === 'high') return fmtHM(c.t) + ' \uB9CC\uC870 \u00b7 ' + h;
    if (c.kind === 'low') return fmtHM(c.t) + ' \uAC04\uC870 \u00b7 ' + h;
    return fmtHM(c.t) + ' \u00b7 ' + h;
  }

  /* 어느 시간대를 그릴지 고른다.
   * 조위는 실제 투영(눈높이/거리)에서 화면상 세로 폭이 좁아(하루 100px 안팎)
   * 정시 24개를 모두 쓰면 선이 빽빽해진다. 그래서
   *   · 만조·간조는 항상 표시
   *   · 정시는 지금/선택 시각에 가까운 순서로 21px 이상 떨어진 것만 추가
   *   · 라벨은 좌·우로 나눠 배치하고, 둘 다 자리가 없으면 라벨만 생략 */
  function computeHourLayout(day, nowMs, selMs, W, H, obs) {
    var out = [];
    if (!arEls || !arEls.hourPool) return out;
    if (!state.settings.hours || !day || !day.model) return out;

    var model = day.model;
    var start = keyToDate(state.ar.dateKey).getTime();
    var end = start + DAY_MS;
    var isToday = state.ar.dateKey === dateKey(new Date());

    var cands = [];
    for (var hh = 0; hh < 24; hh++) {
      var t = start + hh * 3600000;
      if (Math.abs(t - selMs) < 10 * 60000) continue;   /* 선택 시각 태그와 중복 방지 */
      var v = model.heightAt(t);
      if (v === null) continue;
      var y = angleToY(waterAngleDeg(v));
      if (y < 14 || y > H - 14) continue;
      cands.push({ t: t, h: v, kind: 'hour', y: y });
    }
    var ex = (day.extremes || []).filter(function (e) { return e.t >= start && e.t < end; });
    for (var ei = 0; ei < ex.length; ei++) {
      var ey = angleToY(waterAngleDeg(ex[ei].h));
      if (ey < 14 || ey > H - 14) continue;
      cands.push({ t: ex[ei].t, h: ex[ei].h, kind: ex[ei].kind === 'high' ? 'high' : 'low', y: ey });
    }
    if (!cands.length) return out;

    var kept = cands.filter(function (c) { return c.kind !== 'hour'; });
    var hours = cands.filter(function (c) { return c.kind === 'hour'; })
      .sort(function (a, b) { return Math.abs(a.t - selMs) - Math.abs(b.t - selMs); });
    var MIN_GAP = 21;
    for (var ci = 0; ci < hours.length; ci++) {
      if (kept.length >= arEls.hourPool.length) break;
      var close = false;
      for (var ki = 0; ki < kept.length; ki++) {
        if (Math.abs(kept[ki].y - hours[ci].y) < MIN_GAP) { close = true; break; }
      }
      if (!close) kept.push(hours[ci]);
    }
    kept.sort(function (a, b) { return a.t - b.t; });
    if (kept.length > arEls.hourPool.length) kept.length = arEls.hourPool.length;

    /* 라벨 좌·우 배치: 같은 쪽에 이미 놓인 라벨과 세로로 겹치거나 HUD 카드에 가려지면 반대쪽으로 */
    var usedL = [], usedR = [];
    function clash(list, y) {
      for (var q = 0; q < list.length; q++) if (Math.abs(list[q] - y) < 18) return true;
      return false;
    }
    function covered(side, c) {
      if (!obs || !obs.length) return false;
      var x = side === 'l' ? 8 : W - 8 - c.pw;
      var y = c.y - 9;
      for (var oi = 0; oi < obs.length; oi++) {
        var r = obs[oi];
        if (x < r.x2 + 3 && x + c.pw > r.x1 - 3 && y < r.y2 + 3 && y + 18 > r.y1 - 3) return true;
      }
      return false;
    }
    for (var pi = 0; pi < kept.length; pi++) {
      var c = kept[pi];
      c.text = hourLabelText(c);
      c.pw = approxTextWidth(c.text, HOUR_LABEL_SIZE) + 15;
      c.past = isToday && c.t < nowMs - 20 * 60000;
    }
    /* 자리 배정은 '선택 시각에 가까운 것'부터 — 하루 두 번의 만조처럼 높이가 비슷한 라벨이
     * 부딪힐 때 지금 보고 있는 쪽이 살아남도록. 만조·간조를 먼저 배치한다. */
    var order = kept.slice().sort(function (a, b) {
      var ka = a.kind === 'hour' ? 1 : 0, kb = b.kind === 'hour' ? 1 : 0;
      if (ka !== kb) return ka - kb;
      return Math.abs(a.t - selMs) - Math.abs(b.t - selMs);
    });
    for (var qi = 0; qi < order.length; qi++) {
      var c = order[qi];
      var hardR = covered('r', c), hardL = covered('l', c);
      var badR = clash(usedR, c.y) || hardR;
      var badL = clash(usedL, c.y) || hardL;
      var side = 'r';                     /* 기본은 오른쪽 */
      if (badR && !badL) side = 'l';
      else if (badR && badL) c.hideLabel = true;   /* 양쪽 다 자리가 없으면 라벨만 생략하고 선은 남긴다 */
      c.side = side;
      if (!c.hideLabel) (side === 'l' ? usedL : usedR).push(c.y);
    }
    return kept;
  }

  function paintHourLines(rows, model, W, H) {
    if (!arEls || !arEls.hourPool) return;
    var pool = arEls.hourPool;
    for (var i = 0; i < pool.length; i++) pool[i].g.setAttribute('display', 'none');
    var legend = $('hourLegend');
    if (legend) legend.hidden = !state.settings.hours || !rows || !rows.length;
    if (!rows || !rows.length || !model) return;

    for (var k = 0; k < rows.length && k < pool.length; k++) {
      var c = rows[k];
      var o = pool[k];
      var rgb;
      if (c.kind !== 'hour') rgb = '232,242,255';
      else {
        var dir = tideDirAt(model, c.t);
        rgb = dir === 'up' ? '53,224,214' : (dir === 'down' ? '255,194,71' : '150,210,235');
      }
      var lineA = c.past ? 0.26 : (c.kind === 'hour' ? 0.72 : 0.85);

      o.g.setAttribute('display', 'inline');
      o.l.setAttribute('x1', 0); o.l.setAttribute('x2', W);
      o.l.setAttribute('y1', c.y); o.l.setAttribute('y2', c.y);
      o.l.setAttribute('stroke', 'rgba(' + rgb + ',' + lineA + ')');
      o.l.setAttribute('stroke-width', c.past ? '1' : (c.kind === 'hour' ? '1.3' : '1.6'));
      o.l.setAttribute('stroke-dasharray', c.past ? '2 7' : '6 6');

      var pw = c.pw || (approxTextWidth(c.text, HOUR_LABEL_SIZE) + 15);
      var px = c.side === 'l' ? 8 : W - 8 - pw;
      var py = c.y - 9;
      if (py < 1) py = 1;
      if (py + 18 > H - 1) py = H - 19;
      var labelOn = !c.hideLabel;

      o.b.setAttribute('display', labelOn ? 'inline' : 'none');
      o.t.setAttribute('display', labelOn ? 'inline' : 'none');
      o.b.setAttribute('x', px); o.b.setAttribute('y', py);
      o.b.setAttribute('width', pw); o.b.setAttribute('height', 18);
      o.b.setAttribute('fill', c.past ? 'rgba(3,10,20,0.55)' : 'rgba(3,12,24,0.82)');
      o.b.setAttribute('stroke', 'rgba(' + rgb + ',' + (c.past ? 0.22 : 0.6) + ')');

      o.t.setAttribute('x', px + 7.5);
      o.t.setAttribute('y', py + 12.4);
      o.t.setAttribute('fill', c.past ? 'rgba(205,225,245,0.6)' : '#effcff');
      o.t.textContent = c.text;
    }
  }

  function drawAR() {
    if (!arEls || !arEls.W) return;
    var day = state.ar.day || state.day;
    var W = arEls.W, H = arEls.H;
    var sim = !state.ar.camOn;

    /* 아래쪽 조작 패널과 탭바에 가리지 않는 영역의 중앙을 기준선으로 */
    var panel = document.querySelector('.ar-bottom');
    var stageRect = arEls.svg.getBoundingClientRect();
    var blocked = panel ? Math.max(0, stageRect.bottom - panel.getBoundingClientRect().top) : H * 0.42;
    arEls.centerY = Math.max(H * 0.26, (H - blocked) * 0.56);

    arEls.skyRect.setAttribute('display', sim ? 'inline' : 'none');
    arEls.seaRect.setAttribute('display', sim ? 'inline' : 'none');
    arEls.haze.setAttribute('display', sim ? 'inline' : 'none');
    arEls.skyRect.setAttribute('width', W); arEls.skyRect.setAttribute('height', H);

    var horizonY = angleToY(0);
    arEls.horizon.setAttribute('x1', 0); arEls.horizon.setAttribute('x2', W);
    arEls.horizon.setAttribute('y1', horizonY); arEls.horizon.setAttribute('y2', horizonY);
    arEls.horizon.setAttribute('display', (horizonY > -4 && horizonY < H + 4) ? 'inline' : 'none');

    arEls.seaRect.setAttribute('x', 0);
    arEls.seaRect.setAttribute('y', Math.max(0, horizonY));
    arEls.seaRect.setAttribute('width', W);
    arEls.seaRect.setAttribute('height', Math.max(0, H - Math.max(0, horizonY)));
    arEls.haze.setAttribute('x', 0);
    arEls.haze.setAttribute('y', Math.max(0, horizonY - 26));
    arEls.haze.setAttribute('width', W);
    arEls.haze.setAttribute('height', 52);

    if (!day || !day.model || !day.extremes.length) {
      while (arEls.contourG.firstChild) arEls.contourG.removeChild(arEls.contourG.firstChild);
      arEls.waterPath.setAttribute('d', '');
      arEls.waveEdge.setAttribute('d', '');
      arEls.glowEdge.setAttribute('d', '');
      paintHourLines([], null, W, H);
      return;
    }

    var nowMs = Date.now();
    var nowLevel = day.model.heightAt(nowMs);
    var selMs = selectedTimeMs();
    var selLevel = day.model.heightAt(selMs);
    if (nowLevel === null || selLevel === null) return;
    /* 수면 보정을 하지 않았으면 '지금 수면'이 항상 기준(0점) */
    if (state.ar.calLevelCm === null || !state.ar.calOffset) state.ar.calLevelCm = nowLevel;

    var yNow = angleToY(waterAngleDeg(nowLevel));
    var ySel = angleToY(waterAngleDeg(selLevel));

    /* 선택 시각 태그 위치·시간별 점선 배치를 먼저 계산한다
     * (등고선·라벨이 서로 겹치지 않게 하려고) */
    var showNow = Math.abs(yNow - ySel) > 8;
    var showNowLabel = Math.abs(yNow - ySel) > 26;
    var selTxt = pad(Math.floor(state.ar.minutes / 60)) + ':' + pad(state.ar.minutes % 60) + '  ' + Math.round(selLevel) + 'cm';
    var selW = approxTextWidth(selTxt, HOUR_LABEL_SIZE) + 17;
    var selTagY = ySel - 8;
    if (selTagY < 14 || selTagY > H - 4) selTagY = clamp(ySel + 18, 12, H - 6);
    /* HUD 가 가리는 영역 — 라벨을 그 뒤에 두지 않도록 */
    var obs = [];
    var topRow = document.querySelector('.ar-top');
    if (topRow) {
      var tr = topRow.getBoundingClientRect();
      obs.push({ x1: tr.left - stageRect.left, y1: tr.top - stageRect.top, x2: tr.right - stageRect.left, y2: tr.bottom - stageRect.top });
    }
    var roEl = $('arReadout');
    if (roEl) {
      var ro = roEl.getBoundingClientRect();
      obs.push({ x1: ro.left - stageRect.left, y1: ro.top - stageRect.top, x2: ro.right - stageRect.left, y2: ro.bottom - stageRect.top });
    }
    /* 선택 시각 태그·'지금' 표시도 라벨이 비키도록 장애물로 둔다 */
    obs.push({ x1: 10, y1: selTagY - 9, x2: 10 + selW, y2: selTagY + 9 });
    if (showNowLabel) {
      obs.push({ x1: 8, y1: yNow + 2, x2: 16 + approxTextWidth('지금', HOUR_LABEL_SIZE), y2: yNow + 22 });
    }
    var hourRows = computeHourLayout(day, nowMs, selMs, W, H, obs);

    /* 물과 수평선 사이의 모래톱(시뮬레이션에서만) */
    if (arEls.sandRect) {
      var sandTop = Math.max(0, horizonY);
      var sandH = ySel - sandTop;
      if (sim && sandH > 2 && sandH < H) {
        arEls.sandRect.setAttribute('display', 'inline');
        arEls.sandRect.setAttribute('y', sandTop);
        arEls.sandRect.setAttribute('height', sandH);
      } else {
        arEls.sandRect.setAttribute('display', 'none');
      }
    }

    /* 물 수면: 살짝 물결치는 윗선 + 아래는 물 채움 */
    var phase = nowMs / 700;
    var amp = 2.2;
    var top = clamp(ySel, -40, H + 60);
    var d = 'M-10,' + (top + Math.sin(phase) * amp).toFixed(1);
    var segs = 14;
    for (var i = 0; i <= segs; i++) {
      var x = (W + 20) * (i / segs) - 10;
      var yy = top + Math.sin(phase + i * 0.55) * amp + Math.sin(phase * 0.7 + i * 0.9) * 0.8;
      d += 'L' + x.toFixed(1) + ',' + yy.toFixed(1);
    }
    d += 'L' + (W + 10) + ',' + (H + 10) + 'L-10,' + (H + 10) + 'Z';
    arEls.waterPath.setAttribute('d', d);

    var edge = 'M-10,' + (top + Math.sin(phase) * amp).toFixed(1);
    for (var j = 0; j <= segs; j++) {
      var ex = (W + 20) * (j / segs) - 10;
      var ey = top + Math.sin(phase + j * 0.55) * amp + Math.sin(phase * 0.7 + j * 0.9) * 0.8;
      edge += 'L' + ex.toFixed(1) + ',' + ey.toFixed(1);
    }
    arEls.waveEdge.setAttribute('d', edge);
    arEls.glowEdge.setAttribute('d', edge);

    /* 물 위 잔물결 */
    if (arEls.ripples) {
      for (var r = 0; r < arEls.ripples.length; r++) {
        var ry = top + 22 + Math.pow(r, 1.7) * 26;
        var rp = arEls.ripples[r];
        if (ry > H + 10) { rp.setAttribute('d', ''); continue; }
        var rd = 'M-10,' + ry.toFixed(1);
        for (var q = 0; q <= 10; q++) {
          var qx = (W + 20) * (q / 10) - 10;
          var qy = ry + Math.sin(phase * 0.8 + q * 0.7 + r) * (2.5 - r * 0.4);
          rd += 'L' + qx.toFixed(1) + ',' + qy.toFixed(1);
        }
        rp.setAttribute('d', rd);
      }
    }

    /* 지금 수면(점선) */
    arEls.nowLine.setAttribute('display', showNow ? 'inline' : 'none');
    arEls.nowLabel.setAttribute('display', showNowLabel ? 'inline' : 'none');
    if (showNow) {
      arEls.nowLine.setAttribute('x1', 0);
      arEls.nowLine.setAttribute('x2', W);
      arEls.nowLine.setAttribute('y1', yNow);
      arEls.nowLine.setAttribute('y2', yNow);
    }
    if (showNowLabel) {
      arEls.nowLabel.setAttribute('x', 10);
      arEls.nowLabel.setAttribute('y', clamp(yNow + 14, 14, H - 6));
      arEls.nowLabel.setAttribute('text-anchor', 'start');
    }

    /* 수위 등고선: 지금 수면 +0.5 / +1 / +2 / +3 / +5 m */
    while (arEls.contourG.firstChild) arEls.contourG.removeChild(arEls.contourG.firstChild);
    var offsets = [50, 100, 200, 300, 500];
    for (var oi = 0; oi < offsets.length; oi++) {
      var deltaM = offsets[oi] / 100;
      var ang = waterAngleDeg(nowLevel + offsets[oi]);
      var yy2 = angleToY(ang);
      if (yy2 < -10 || yy2 > H - 40) continue;
      var ln = svgEl('line', {
        x1: 0, y1: yy2, x2: W, y2: yy2,
        stroke: 'rgba(160,200,240,0.20)', 'stroke-width': 1, 'stroke-dasharray': '2 6'
      });
      arEls.contourG.appendChild(ln);
      /* 시간별 점선·태그와 겹치는 라벨은 생략 (선은 그대로) */
      var crowded = Math.abs(yy2 - selTagY) < 13 || Math.abs(yy2 - yNow) < 13;
      for (var hc = 0; hc < hourRows.length && !crowded; hc++) {
        if (hourRows[hc].side === 'l' && !hourRows[hc].hideLabel && Math.abs(hourRows[hc].y - yy2) < 16) crowded = true;
      }
      if (crowded) continue;
      var tg = svgEl('text', {
        x: 8, y: yy2 + 3.4, 'text-anchor': 'start',
        fill: 'rgba(190,215,240,0.6)', 'font-size': '9.5',
        'font-family': 'Pretendard, sans-serif', 'font-weight': '700'
      });
      tg.textContent = '+' + deltaM + 'm';
      arEls.contourG.appendChild(tg);
    }

    /* 시간별 예상 수위 점선 */
    paintHourLines(hourRows, day.model, W, H);

    /* 선택 시각 태그 */
    arEls.selTag.setAttribute('display', 'inline');
    var selPy = selTagY - 9;
    if (selPy < 1) selPy = 1;
    if (selPy + 18 > H - 1) selPy = H - 19;
    arEls.selTagBg.setAttribute('display', 'inline');
    arEls.selTagBg.setAttribute('x', 10);
    arEls.selTagBg.setAttribute('y', selPy);
    arEls.selTagBg.setAttribute('width', selW);
    arEls.selTag.setAttribute('x', 17);
    arEls.selTag.setAttribute('y', selPy + 12.4);
    arEls.selTag.textContent = selTxt;

    /* 지금 대비 변화량은 HUD 에 숫자로 표시 */
    var diffM = (selLevel - nowLevel) / 100;
    arEls.deltaLine.setAttribute('display', 'none');
    arEls.deltaText.setAttribute('display', 'none');
    arEls.deltaBg.setAttribute('display', 'none');

    /* HUD */
    $('arTime').textContent = pad(Math.floor(state.ar.minutes / 60)) + ':' + pad(state.ar.minutes % 60);
    $('arLevel').textContent = Math.round(selLevel);
    var dEl = $('arDelta');
    var nearNow = Math.abs(selMs - nowMs) < 6 * 60000;
    if (nearNow || Math.abs(diffM) < 0.02) {
      dEl.textContent = '지금 수면과 같아요';
      dEl.className = 'ar-ro-sub';
    } else {
      dEl.textContent = (diffM > 0 ? '지금보다 ' : '지금보다 ') + (diffM > 0 ? '+' : '−') + Math.abs(diffM).toFixed(2) + 'm ' + (diffM > 0 ? '높음' : '낮음');
      dEl.className = 'ar-ro-sub ' + (diffM > 0 ? 'up' : 'down');
    }
  }

  function arLoop() {
    arRaf = requestAnimationFrame(function (ts) {
      if (state.tab === 'ar') {
        var last = arLoop._last || 0;
        if (ts - last > 45) {          /* 약 20fps 로 제한 */
          arLoop._last = ts;
          try { drawAR(); } catch (e) { /* 프레임 오류는 무시 */ }
        }
      }
      arLoop._last = arLoop._last || 0;
      arRaf = requestAnimationFrame(arLoop);
    });
  }

  /* ── 카메라 ──
   * 기본값은 'AR 수위 탭에 들어오면 카메라 켜짐'.
   *   · 탭을 나가면 스트림만 잠시 끄고, 다시 들어오면 자동으로 켠다
   *   · 사용자가 직접 '카메라 끄기'를 누르면 그 세션에서는 시뮬레이션 유지(camPref='off')
   *   · 카메라가 없거나 권한이 거부되면 조용히 시뮬레이션으로 넘어가고,
   *     버튼을 눌러 다시 시도할 수 있다 */
  function releaseCameraStream() {
    if (state.ar.camStream) {
      try { state.ar.camStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    }
    state.ar.camStream = null;
    state.ar.camOn = false;
    state.ar.camStarting = false;
    var v = $('arVideo');
    if (v) { v.srcObject = null; v.classList.remove('is-live'); }
    var sim = $('arSim');
    if (sim) sim.classList.remove('is-hidden');
    syncCamButton();
  }

  function syncCamButton() {
    var b = $('btnCamToggle');
    if (b) b.textContent = state.ar.camOn ? '카메라 끄기' : '카메라 켜기';
    updateARModeChip();
  }

  function maybeAutoStartCamera() {
    var ar = state.ar;
    if (ar.camPref === 'off' || ar.camOn || ar.camStarting || ar.camAutoBlocked) {
      syncCamButton();
      return;
    }
    startCamera(true);
  }

  function startCamera(auto) {
    if (state.ar.camOn || state.ar.camStarting) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('이 브라우저에서는 카메라를 쓸 수 없어요. 시뮬레이션으로 보여드릴게요.');
      state.ar.camAutoBlocked = true;
      releaseCameraStream();
      return;
    }
    var constraints = { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false };
    state.ar.camStarting = true;
    var req;
    try { req = navigator.mediaDevices.getUserMedia(constraints); }
    catch (e) { req = Promise.reject(e); }
    req.then(function (stream) {
      state.ar.camStarting = false;
      /* 기다리는 사이 다른 탭으로 나갔다면 바로 정리 */
      if (state.tab !== 'ar') {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        releaseCameraStream();
        return;
      }
      state.ar.camStream = stream;
      state.ar.camOn = true;
      state.ar.camAutoBlocked = false;
      var v = $('arVideo');
      v.srcObject = stream;
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
      v.classList.add('is-live');
      $('arSim').classList.add('is-hidden');
      syncCamButton();
      /* 카메라가 도중에 끊기면(다른 앱이 점유 등) 시뮬레이션으로 돌아간다 */
      try {
        var vt = stream.getVideoTracks ? stream.getVideoTracks()[0] : null;
        if (vt) vt.addEventListener('ended', function () {
          if (state.ar.camStream === stream) releaseCameraStream();
        });
      } catch (e) {}
    }).catch(function (err) {
      state.ar.camStarting = false;
      var msg = err && err.name === 'NotAllowedError' ? '카메라 권한이 거부되어 시뮬레이션으로 보여드려요'
        : (err && err.name === 'NotReadableError' ? '카메라를 다른 앱이 쓰고 있어요 · 시뮬레이션으로 보여드려요'
          : '카메라를 열 수 없어 시뮬레이션으로 보여드려요');
      if (auto) state.ar.camAutoBlocked = true;   /* 같은 실패를 탭마다 반복하지 않는다 */
      releaseCameraStream();
      toast(msg);
    });
  }

  /* 탭 이탈·백그라운드: 스트림만 정리하고 '사용자가 껐다'는 선택은 건드리지 않는다 */
  function pauseCamera() {
    if (!state.ar.camOn && !state.ar.camStarting) return;
    releaseCameraStream();
  }

  /* 사용자가 직접 끄기 */
  function stopCamera(silent) {
    state.ar.camPref = 'off';
    releaseCameraStream();
    if (!silent) toast('카메라를 껐어요 · 시뮬레이션 모드');
  }
  function updateARModeChip() {
    var chip = $('arModeChip');
    if (state.ar.gyro && state.ar.camOn) { chip.textContent = '카메라 AR'; chip.style.color = '#7df7c4'; }
    else if (state.ar.camOn) { chip.textContent = '카메라'; chip.style.color = '#7df7c4'; }
    else { chip.textContent = '시뮬레이션'; chip.style.color = ''; }
  }

  /* ── 자이로/방향 ── */
  var gyroBound = false;
  function attachGyro() {
    if (gyroBound) return;
    gyroBound = true;
    window.addEventListener('deviceorientation', function (ev) {
      if (ev.beta === null && ev.gamma === null) return;
      var sa = screenAngle();
      var raw;
      if (sa === 0 || sa === 180) raw = (ev.beta || 0) - 90;
      else raw = (sa === 90 ? -(ev.gamma || 0) : (ev.gamma || 0)) - 90;
      if (Math.abs(raw) > 100) raw = clamp(raw, -100, 100);
      state.ar.pitch = state.ar.pitch * 0.82 + raw * 0.18;
      state.ar.gyro = true;
    }, true);
    updateARModeChip();
  }
  function screenAngle() {
    if (screen && screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
    if (typeof window.orientation === 'number') return window.orientation;
    return 0;
  }
  function startGyroIfPossible() {
    if (typeof DeviceOrientationEvent === 'undefined') return;
    if (typeof DeviceOrientationEvent.requestPermission === 'function') return; /* iOS: 버튼에서 요청 */
    attachGyro();
  }
  function requestGyro() {
    if (typeof DeviceOrientationEvent === 'undefined') {
      toast('이 기기에서는 자이로 센서를 쓸 수 없어요. 드래그로 조절해 주세요.');
      return;
    }
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(function (res) {
        if (res === 'granted') { attachGyro(); toast('자이로 연결됨 · 폰을 움직여 보세요'); }
        else toast('센서 권한이 없어 드래그로 조절할 수 있어요');
      }).catch(function () {
        toast('센서 권한을 요청하지 못했어요. 드래그로 조절해 주세요.');
      });
    } else {
      attachGyro();
      toast('자이로 연결됨 · 폰을 움직여 보세요');
    }
  }

  /* ── AR 드래그: 시점 이동 / 수면 맞춤 ── */
  function bindARDrag() {
    var stage = $('arStage');
    var dragging = false;
    var startY = 0, startPitch = 0, startCal = 0;

    stage.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest && ev.target.closest('.ar-hud')) return;
      dragging = true;
      startY = ev.clientY;
      startPitch = state.ar.offsetPitch;
      startCal = state.ar.calOffset;
      try { stage.setPointerCapture(ev.pointerId); } catch (e) {}
      stage.classList.add('dragging');
    });
    stage.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      var dy = ev.clientY - startY;
      var dDeg = (dy / Math.max(1, arEls ? arEls.H : 600)) * VFOV;
      if (state.ar.align) {
        state.ar.calOffset = clamp(startCal - dDeg, -40, 40);
      } else {
        state.ar.offsetPitch = clamp(startPitch + dDeg, -70, 70);
      }
    });
    function end() {
      if (!dragging) return;
      dragging = false;
      stage.classList.remove('dragging');
    }
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('pointerleave', end);
  }

  /* ── AR 컨트롤 바인딩 ── */
  function bindARControls() {
    $('scrub').addEventListener('input', function (ev) {
      state.ar.scrubTouched = true;
      state.ar.minutes = parseInt(ev.target.value, 10) || 0;
      syncScrubUI();
    });

    var quicks = document.querySelectorAll('.quick');
    for (var i = 0; i < quicks.length; i++) {
      quicks[i].addEventListener('click', function (ev) {
        var jump = ev.currentTarget.getAttribute('data-jump');
        var day = state.ar.day || state.day;
        if (!day || !day.extremes.length) { toast('조석 자료가 아직 없어요'); return; }
        var base = keyToDate(state.ar.dateKey).getTime();
        var target = null;
        if (jump === 'now') {
          var n = new Date();
          target = Math.floor(((n.getHours() * 60 + n.getMinutes()) / 5)) * 5;
        } else if (jump === 'nextHigh') {
          var ref = state.ar.dateKey === dateKey(new Date()) ? Date.now() : base;
          var nx = day.model.nextAfter(ref, 'high');
          if (!nx) nx = day.model.nextAfter(base, 'high');
          if (nx) target = Math.floor((nx.t - base) / 60000);
        } else if (jump === 'dayHigh' || jump === 'dayLow') {
          var want = jump === 'dayHigh' ? 'high' : 'low';
          var list = day.extremes.filter(function (e) { return e.kind === want; });
          if (list.length) {
            var best = list.reduce(function (a, b) { return (want === 'high' ? (b.h > a.h) : (b.h < a.h)) ? b : a; }, list[0]);
            target = Math.floor((best.t - base) / 60000);
          }
        }
        if (target === null) { toast('해당하는 때가 없어 하루 안에서 보여드려요'); return; }
        state.ar.minutes = clamp(Math.round(target / 5) * 5, 0, 1435);
        state.ar.scrubTouched = true;
        syncScrubUI();
        var all = document.querySelectorAll('.quick');
        for (var k = 0; k < all.length; k++) all[k].classList.remove('is-on');
        ev.currentTarget.classList.add('is-on');
      });
    }

    $('btnCamToggle').addEventListener('click', function () {
      if (state.ar.camOn) {
        stopCamera();                 /* 이 세션에서는 시뮬레이션 유지 */
      } else {
        state.ar.camPref = 'auto';    /* 직접 다시 켜면 다음 탭 진입도 자동 켜짐 */
        state.ar.camAutoBlocked = false;
        startCamera(false);
      }
    });

    $('btnArHours').addEventListener('click', function () {
      state.settings.hours = !state.settings.hours;
      storeSet(K_SETTINGS, state.settings);
      syncHoursBtn();
      drawAR();
      toast(state.settings.hours ? '시간별 예상 수위를 켰어요' : '시간별 점선을 껐어요');
    });

    $('btnArSettings').addEventListener('click', function () {
      var box = $('arSettings');
      box.hidden = !box.hidden;
      this.classList.toggle('is-on', !box.hidden);
    });

    $('setEye').addEventListener('input', function (ev) {
      var v = parseFloat(ev.target.value);
      state.settings.eye = v;
      $('setEyeVal').textContent = v.toFixed(1) + ' m';
      storeSet(K_SETTINGS, state.settings);
    });
    $('setDist').addEventListener('input', function (ev) {
      var v = parseFloat(ev.target.value);
      state.settings.dist = v;
      $('setDistVal').textContent = Math.round(v) + ' m';
      storeSet(K_SETTINGS, state.settings);
    });

    $('btnArLevel').addEventListener('click', function () {
      requestGyro();
      state.ar.offsetPitch = -state.ar.pitch;
      toast('수평선을 화면 중앙에 맞췄어요');
    });

    $('btnArAlign').addEventListener('click', function () {
      state.ar.align = true;
      state.ar.dragStartCal = state.ar.calOffset;
      $('alignBanner').hidden = false;
      this.classList.add('is-on');
      if (!state.ar.gyro) requestGyro();
    });
    $('alignCancel').addEventListener('click', function () {
      state.ar.align = false;
      state.ar.calOffset = state.ar.dragStartCal;
      $('alignBanner').hidden = true;
      $('btnArAlign').classList.remove('is-on');
    });
    $('alignSave').addEventListener('click', function () {
      state.ar.align = false;
      $('alignBanner').hidden = true;
      $('btnArAlign').classList.remove('is-on');
      var day = state.day;
      if (day && day.model) {
        var lv = day.model.heightAt(Date.now());
        if (lv !== null) state.ar.calLevelCm = lv;
      }
      storeSet(K_CAL + state.code, state.ar.calOffset);
      toast('현재 수면 기준으로 보정했어요');
    });

    $('arStationBtn').addEventListener('click', openSheet);
    $('arStage').addEventListener('dblclick', function () { state.ar.offsetPitch = 0; });
  }

  /* ══════════════════════════ 3. 달력 ══════════════════════════ */

  function monthRangeLoad(dkList, code) {
    /* 순차 + 동시 3개 제한으로 부드럽게 채우기 */
    var idx = 0;
    var active = 0;
    var MAXP = 3;
    return new Promise(function (resolve) {
      function one(dk) {
        active++;
        extremesFor(code, dk).then(function (arr) {
          var key = code + '|' + dk;
          memCache[key] = arr;
          var d = keyToDate(dk);
          var hs = arr.map(function (e) { return e.h; });
          if (hs.length) {
            var mx = Math.max.apply(null, hs), mn = Math.min.apply(null, hs);
            state.cal.ranges[dk] = { min: mn, max: mx, range: mx - mn, kind: tideKindOf(d) };
          } else {
            state.cal.ranges[dk] = null;
          }
        }).catch(function () {
          state.cal.ranges[dk] = undefined;
        }).then(function () {
          paintCalCell(dk);
          active--;
          pump();
        });
      }
      function pump() {
        while (active < MAXP && idx < dkList.length) {
          one(dkList[idx++]);
        }
        if (active === 0 && idx >= dkList.length) resolve();
      }
      pump();
    });
  }

  function renderCalendar() {
    if (!state.cal.cursor) {
      var now = new Date();
      state.cal.cursor = new Date(now.getFullYear(), now.getMonth(), 1);
    }
    var cur = state.cal.cursor;
    $('calTitle').textContent = cur.getFullYear() + '년 ' + (cur.getMonth() + 1) + '월';
    var grid = $('calGrid');
    grid.innerHTML = '';

    var first = new Date(cur.getFullYear(), cur.getMonth(), 1);
    var startPad = first.getDay();
    var daysInMonth = new Date(cur.getFullYear(), cur.getMonth() + 1, 0).getDate();
    var todayK = dateKey(new Date());

    for (var i = 0; i < startPad; i++) {
      var emp = document.createElement('div');
      emp.className = 'cal-cell is-empty';
      grid.appendChild(emp);
    }
    var dks = [];
    for (var d = 1; d <= daysInMonth; d++) {
      var date = new Date(cur.getFullYear(), cur.getMonth(), d);
      var dk = dateKey(date);
      dks.push(dk);
      var cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cal-cell';
      cell.setAttribute('data-dk', dk);
      if (date.getDay() === 0) cell.classList.add('is-sun');
      if (date.getDay() === 6) cell.classList.add('is-sat');
      if (dk === todayK) cell.classList.add('is-today');
      if (dk === state.cal.selected) cell.classList.add('is-sel');
      cell.innerHTML = '<span class="d">' + d + '</span><span class="rng"></span><span class="bar-slot"><span class="bar"></span></span>';
      cell.addEventListener('click', function (ev) {
        var target = ev.currentTarget;
        state.cal.selected = target.getAttribute('data-dk');
        var cells = grid.querySelectorAll('.cal-cell');
        for (var c = 0; c < cells.length; c++) cells[c].classList.remove('is-sel');
        target.classList.add('is-sel');
        loadCalendarDay(state.cal.selected);
      });
      grid.appendChild(cell);
      paintCalCell(dk);
    }

    loadCalendarDay(state.cal.selected);
    monthRangeLoad(dks, state.code).then(function () {
      paintAllCalCells();
    });
  }

  function paintCalCell(dk) {
    var cell = document.querySelector('.cal-cell[data-dk="' + dk + '"]');
    if (!cell) return;
    var info = state.cal.ranges[dk];
    var bar = cell.querySelector('.bar');
    var rng = cell.querySelector('.rng');
    if (!bar) return;
    if (info === undefined) { bar.style.width = '0'; rng.textContent = ''; return; }
    if (info === null) { bar.style.width = '0'; rng.textContent = '—'; return; }
    var maxRange = 900;
    var pct = clamp(Math.round((info.range / maxRange) * 100), 30, 100);
    bar.style.width = pct + '%';
    bar.className = 'bar ' + (info.kind.key === 'sari' ? 'sari' : (info.kind.key === 'jogeum' ? 'jogeum' : ''));
    rng.textContent = Math.round(info.range);
  }

  function paintAllCalCells() {
    var cells = document.querySelectorAll('.cal-cell[data-dk]');
    for (var i = 0; i < cells.length; i++) paintCalCell(cells[i].getAttribute('data-dk'));
  }

  var dayLoadSeq = 0;
  function loadCalendarDay(dk) {
    var seq = ++dayLoadSeq;
    var d = keyToDate(dk);
    $('dayTitle').textContent = fmtMD(d) + ' (' + dayName(d) + ')';
    $('dayRange').textContent = '불러오는 중…';
    $('dayRange').className = 'badge';
    $('dayEvents').innerHTML = '<div class="loading-row">불러오는 중…</div>';
    var miniSvg = $('dayChart');
    while (miniSvg.firstChild) miniSvg.removeChild(miniSvg.firstChild);

    loadDayForPlace(dk).then(function (day) {
      if (seq !== dayLoadSeq) return;
      if (!day.extremes.length) {
        $('dayRange').textContent = '자료 없음';
        $('dayEvents').innerHTML = '<div class="loading-row">이 날은 예보 자료가 없어요</div>';
        return;
      }
      var hs = day.extremes.map(function (e) { return e.h; });
      var rng = Math.max.apply(null, hs) - Math.min.apply(null, hs);
      var kind = tideKindOf(d);
      $('dayRange').textContent = '조차 ' + Math.round(rng) + 'cm · ' + kind.label;
      $('dayRange').className = 'badge ' + (kind.key === 'sari' ? 'sari' : (kind.key === 'jogeum' ? 'jogeum' : ''));
      renderEvents($('dayEvents'), day.extremes, Date.now(), true);
      drawChart($('dayChart'), {
        model: day.model, extremes: day.extremes,
        dayStart: d.getTime(), nowMs: Date.now(), uid: 'day', mini: true
      });
    });
  }

  /* ══════════════════════════ 관측소 · 즐겨찾기 ══════════════════════════ */

  function haversine(a, b) {
    var R = 6371;
    var dLat = (b.lat - a.lat) * M_PER_DEG;
    var dLon = (b.lon - a.lon) * M_PER_DEG;
    var la1 = a.lat * M_PER_DEG, la2 = b.lat * M_PER_DEG;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  var geoPos = null;

  /* ── 검색: 해수욕장 + 관측소 ───────────────────────────────── */
  function beachMatches(b, q) {
    if (!q) return true;
    return koMatch(b.name, q) || koMatch(b.region, q) || koMatch(b.sido, q) ||
      koMatch(b.name.replace(/(해수욕장|해변)$/, ''), q);
  }
  function stationMatches(s, q) {
    if (!q) return true;
    return koMatch(s.name + (s.alias || ''), q) || koMatch(s.region, q) || koMatch(s.alias, q);
  }
  function fmtDist(d) { return (d < 10 ? d.toFixed(1) : Math.round(d)) + ' km'; }

  function renderPlaceList(filter) {
    var box = $('placeList');
    if (!box) return;
    var q = normKo(filter);
    var geo = geoPos;
    var beachList = BEACHES.filter(function (b) { return beachMatches(b, q); });
    var stList = (window.STATIONS || []).filter(function (s) { return stationMatches(s, q); });
    function distOf(o) { return geo ? haversine(geo, o) : null; }
    if (geo) {
      beachList = beachList.slice().sort(function (a, b) { return distOf(a) - distOf(b); });
      stList = stList.slice().sort(function (a, b) { return distOf(a) - distOf(b); });
    }
    var bShow = beachList.slice(0, q ? 60 : (geo ? 12 : 30));
    var sShow = stList.slice(0, q ? 20 : 40);

    /* ⭐ 즐겨찾기 — 담아 둔 해수욕장·관측소를 검색어에 맞춰 맨 위 섹션으로 모읍니다.
       즐겨찾기가 없으면 섹션 자체를 그리지 않아 목록이 바로 🏖️ 해수욕장부터 시작합니다. */
    var favRows = [];
    state.favs.forEach(function (key) {
      if (key.indexOf('B:') === 0) {
        var fb = BEACH_MAP[key.slice(2)];
        if (fb && beachMatches(fb, q)) favRows.push({ kind: 'beach', o: fb });
      } else {
        var fs = STATION_MAP[key];
        if (fs && stationMatches(fs, q)) favRows.push({ kind: 'station', o: fs });
      }
    });

    if (!bShow.length && !sShow.length && !favRows.length) {
      box.innerHTML = '<div class="no-result">' + (filter ? '"' + filter + '" ' : '') + '검색 결과가 없어요</div>';
      return;
    }
    var html = '';
    if (favRows.length) {
      html += '<div class="region-head is-fav">⭐ 즐겨찾기 <span>' + favRows.length + '</span></div>';
      favRows.forEach(function (r) {
        html += r.kind === 'beach' ? beachRow(r.o, distOf(r.o)) : stationRow(r.o, distOf(r.o));
      });
    }
    if (bShow.length) {
      html += '<div class="region-head">🏖️ 해수욕장 <span>' + beachList.length + '</span></div>';
      bShow.forEach(function (b) { html += beachRow(b, distOf(b)); });
      if (beachList.length > bShow.length) {
        html += '<div class="more-note">해수욕장 ' + beachList.length + '곳 · 검색어를 넣으면 더 좁혀져요</div>';
      }
    }
    if (sShow.length) {
      html += '<div class="region-head">📡 관측소 <span>' + stList.length + '</span></div>';
      sShow.forEach(function (s) { html += stationRow(s, distOf(s)); });
    }
    box.innerHTML = html;

    var rows = box.querySelectorAll('.place-row');
    for (var i = 0; i < rows.length; i++) {
      rows[i].addEventListener('click', function (ev) {
        var el = ev.currentTarget;
        if (el.getAttribute('data-kind') === 'beach') selectBeach(el.getAttribute('data-id'));
        else selectStation(el.getAttribute('data-code'));
      });
    }
    var stars = box.querySelectorAll('[data-fav]');
    for (var k = 0; k < stars.length; k++) {
      stars[k].addEventListener('click', function (ev) {
        ev.stopPropagation();
        toggleFav(ev.currentTarget.getAttribute('data-fav'));
      });
    }
  }

  function beachRow(b, dist) {
    var key = 'B:' + b.id;
    var on = state.place && state.place.type === 'beach' && state.place.id === b.id;
    var fav = state.favs.indexOf(key) >= 0;
    return '<div class="place-row' + (on ? ' is-active' : '') + '" data-kind="beach" data-id="' + b.id + '">' +
      '<span class="pr-ico" aria-hidden="true">🏖️</span>' +
      '<span class="pr-main"><span class="pr-name">' + b.name + '</span>' +
      '<span class="pr-sub">' + (b.sido ? b.sido + ' · ' : '') + b.region + '</span></span>' +
      (dist !== null && dist !== undefined ? '<span class="pr-dist">' + fmtDist(dist) + '</span>' : '') +
      '<button class="pr-star' + (fav ? ' is-on' : '') + '" type="button" data-fav="' + key + '" aria-label="' + b.name + ' 즐겨찾기">★</button>' +
      '</div>';
  }

  function stationRow(s, dist) {
    var fav = state.favs.indexOf(s.code) >= 0;
    var on = state.place && state.place.type === 'station' && state.place.code === s.code;
    return '<div class="place-row' + (on ? ' is-active' : '') + '" data-kind="station" data-code="' + s.code + '">' +
      '<span class="pr-ico" aria-hidden="true">📡</span>' +
      '<span class="pr-main"><span class="pr-name">' + s.name + '</span>' +
      '<span class="pr-sub">' + (s.alias || s.region) + ' · ' + s.region + '</span></span>' +
      (dist !== null && dist !== undefined ? '<span class="pr-dist">' + fmtDist(dist) + '</span>' : '') +
      '<button class="pr-star' + (fav ? ' is-on' : '') + '" type="button" data-fav="' + s.code + '" aria-label="' + s.name + ' 즐겨찾기">★</button>' +
      '</div>';
  }

  /* 검색 시트 높이 맞춤 — 휴대폰 키보드가 올라와도 검색창 바로 아래에 결과가 보이게.
     키보드가 차지한 높이를 뺀 진짜 보이는 영역(visualViewport)을 시트 높이로 쓴다. */
  function syncSheetViewport() {
    var vv = window.visualViewport;
    var root = document.documentElement;
    if (!vv) { root.style.removeProperty('--vvh'); root.style.removeProperty('--vvt'); return; }
    root.style.setProperty('--vvh', Math.round(vv.height) + 'px');
    root.style.setProperty('--vvt', Math.round(vv.offsetTop) + 'px');
  }

  function openSheet() {
    var sheet = $('sheetPlace');
    if (!sheet) return;
    syncSheetViewport();
    sheet.hidden = false;
    if ($('placeSearch')) $('placeSearch').value = '';
    renderPlaceList('');
    setTimeout(function () {
      syncSheetViewport();
      if ($('placeSearch')) $('placeSearch').focus();
    }, 150);
  }
  function closeSheet() {
    var sheet = $('sheetPlace');
    if (!sheet) return;
    sheet.hidden = true;
    document.documentElement.style.removeProperty('--vvh');
    document.documentElement.style.removeProperty('--vvt');
  }

  function nearestBeachTo(lat, lon) {
    var best = null, bd = 9e9;
    for (var i = 0; i < BEACHES.length; i++) {
      var d = haversine({ lat: lat, lon: lon }, BEACHES[i]);
      if (d < bd) { bd = d; best = BEACHES[i]; }
    }
    return best ? { beach: best, dist: bd } : null;
  }
  function nearestStationTo(lat, lon) {
    var best = null, bd = 9e9;
    var list = window.STATIONS || [];
    for (var i = 0; i < list.length; i++) {
      var d = haversine({ lat: lat, lon: lon }, list[i]);
      if (d < bd) { bd = d; best = list[i]; }
    }
    return { station: best, dist: bd };
  }

  function selectStation(code) {
    if (!STATION_MAP[code]) return;
    applyPlace(stationPlace(code), STATION_MAP[code].name + ' 관측소로 바꿨어요');
  }

  function selectBeach(id) {
    var b = BEACH_MAP[id];
    if (!b) return;
    applyPlace(beachPlace(b), b.name + ' 물때를 불러올게요');
  }

  function renderPlaceLoading() {
    if ($('curLevel')) $('curLevel').textContent = '…';
    if ($('nextEvent')) $('nextEvent').textContent = '조석 정보를 불러오는 중…';
    if ($('heroSrc')) $('heroSrc').hidden = true;
    if ($('eventList')) $('eventList').innerHTML = '<div class="loading-row">불러오는 중…</div>';
  }

  function applyPlace(p, msg) {
    if (!p) return;
    state.place = p;
    state.code = p.code || state.code;
    storeSet(K_STATION, state.code);
    /* 내 위치(GPS) 좌표는 기기에 저장하지 않는다 — 다음에 열면 마지막 해수욕장·관측소로 */
    if (p.type !== 'gps') {
      storeSet(K_PLACE, {
        type: p.type, id: p.id || '', code: p.code || '', name: p.name,
        lat: p.lat, lon: p.lon, sido: p.sido || '', region: p.region || ''
      });
    }
    closeSheet();
    renderStationHeader();
    renderPlaceLoading();
    state.ar.calLevelCm = null;
    state.ar.calOffset = storeGet(K_CAL + state.code, 0) || 0;
    state.cal.ranges = {};
    state.ar.day = null;
    reloadDay();
    if (state.ar.dateKey !== dateKey(new Date())) setArDate(state.ar.dateKey);
    if (state.tab === 'cal') renderCalendar();
    if (msg) toast(msg);
  }

  function useMyLocation() {
    if (!navigator.geolocation) { toast('이 기기에서는 위치를 쓸 수 없어요'); return; }
    var btn = $('btnMyTide');
    if (btn) btn.classList.add('is-loading');
    navigator.geolocation.getCurrentPosition(function (pos) {
      if (btn) btn.classList.remove('is-loading');
      var lat = pos.coords.latitude, lon = pos.coords.longitude;
      geoPos = { lat: lat, lon: lon };
      var nb = nearestBeachTo(lat, lon);
      var ns = nearestStationTo(lat, lon);
      var name = '내 위치';
      if (nb && nb.dist <= 3) name = nb.beach.name + ' 인근';
      else if (ns && ns.dist <= 15) name = ns.station.name + ' 인근';
      applyPlace({
        type: 'gps', name: name, code: ns.station.code,
        lat: lat, lon: lon
      }, '내 위치의 정밀 물때를 확인하고 있어요');
    }, function () {
      if (btn) btn.classList.remove('is-loading');
      toast('위치를 가져오지 못했어요. 권한을 확인해 주세요.');
    }, { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 });
  }

  function toggleFav(key) {
    if (!key) { toast('내 위치는 즐겨찾기에 담을 수 없어요'); return; }
    var i = state.favs.indexOf(key);
    if (i >= 0) { state.favs.splice(i, 1); toast('즐겨찾기에서 뺐어요'); }
    else { state.favs.push(key); toast('즐겨찾기에 추가했어요 ★'); }
    storeSet(K_FAVS, state.favs);
    renderStationHeader();
    renderFavs();
    if ($('placeSearch')) renderPlaceList($('placeSearch').value);
  }

  function favItem(key) {
    if (key.indexOf('B:') === 0) {
      var b = BEACH_MAP[key.slice(2)];
      if (!b) return null;
      return { key: key, name: b.name, sub: (b.sido ? b.sido + ' · ' : '') + '해수욕장', ico: '🏖️',
        on: state.place && state.place.type === 'beach' && state.place.id === b.id };
    }
    var s = STATION_MAP[key];
    if (!s) return null;
    return { key: key, name: s.name, sub: s.region + ' · 관측소', ico: '📡',
      on: state.place && state.place.type === 'station' && state.place.code === s.code };
  }

  function renderFavs() {
    var box = $('favList');
    if (!box) return;
    var list = state.favs.map(favItem).filter(function (x) { return !!x; });
    if (!list.length) {
      box.innerHTML = '';
      $('favEmpty').hidden = false;
      return;
    }
    $('favEmpty').hidden = true;
    var html = '';
    list.forEach(function (f) {
      html += '<div class="fav-item' + (f.on ? ' is-active' : '') + '" data-fav-key="' + f.key + '">' +
        '<span class="fv-star">' + f.ico + '</span>' +
        '<span><span class="fv-name">' + f.name + '</span><br><span class="fv-region">' + f.sub + '</span></span>' +
        '<button class="fv-del" data-del="' + f.key + '" aria-label="삭제">✕</button>' +
        '</div>';
    });
    box.innerHTML = html;
    var items = box.querySelectorAll('.fav-item');
    for (var i = 0; i < items.length; i++) {
      items[i].addEventListener('click', function (ev) {
        var delBtn = ev.target.closest ? ev.target.closest('[data-del]') : null;
        if (delBtn) {
          ev.stopPropagation();
          toggleFav(delBtn.getAttribute('data-del'));
          return;
        }
        var key = ev.currentTarget.getAttribute('data-fav-key');
        if (key.indexOf('B:') === 0) selectBeach(key.slice(2));
        else selectStation(key);
      });
    }
  }

  /* ══════════════════════════ 데이터 로드 ══════════════════════════ */

  var loadSeq = 0;
  function reloadDay(force) {
    var seq = ++loadSeq;
    if (force) loadMarine(true);
    var dk = dateKey(new Date());
    state.ar.dateKey = state.ar.dateKey && state.ar.dateKey !== dk ? state.ar.dateKey : dk;
    if (!state.day) {
      $('curLevel').textContent = '…';
    }
    var prevDay = state.day;
    loadDayForPlace(dk, force).then(function (day) {
      if (seq !== loadSeq) return;
      state.day = day;
      if (state.ar.dateKey === dk) state.ar.day = day;
      if (day.error && !day.extremes.length) {
        if (prevDay && prevDay.extremes && prevDay.extremes.length && prevDay.dateKey === day.dateKey) {
          state.day = prevDay;
          if (state.ar.dateKey === dk) state.ar.day = prevDay;
          toast('예보를 새로 받지 못해 이전 값을 보여드려요');
          return;
        }
        toast(day.error && day.error.kind === 'proxy'
          ? '조석 정보를 받아오지 못했어요 · 인터넷 연결을 확인해 주세요'
          : '조석 정보를 받지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      }
      renderTide();
      syncScrubUI();
      updateARDateLabel();
      if (state.tab === 'ar') drawAR();
    }).catch(function () {
      toast('네트워크 오류 · 인터넷 연결을 확인해 주세요');
    });
  }

  /* ══════════════════════════ 섹션 순서 편집 ══════════════════════════
   * 지역 물때 탭의 카드 순서를 사용자가 바꿀 수 있게 합니다.
   *   · 순서 편집 버튼(또는 카드 길게 누르기) → 카드마다 ≡(끌기)·▲·▼
   *   · 바뀐 순서는 localStorage(tidear.sectionOrder.v1)에 저장, 다음에 열어도 유지
   *   · 기본 순서와 같아지면 저장값을 지워 원래 화면으로 돌아갑니다. */

  var K_SECORDER = 'tidear.sectionOrder.v1';
  var HOLD_MS = 450;
  var secBox = null;
  var secDefault = [];
  var secEditing = false;
  var secHold = null;
  var secDrag = null;
  var secScrollDir = 0;
  var secLoopOn = false;

  function secList() {
    if (!secBox) return [];
    var out = [];
    for (var i = 0; i < secBox.children.length; i++) {
      var c = secBox.children[i];
      if (c.classList && c.classList.contains('tide-sec')) out.push(c);
    }
    return out;
  }

  function secId(el) { return el.getAttribute('data-section-id'); }
  function secName(el) { return el.getAttribute('data-section-name') || '섹션'; }

  function secOrder() { return secList().map(secId); }

  function buildSecTools() {
    var list = secList();
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var first = el.firstElementChild;
      if (first && first.classList && first.classList.contains('sec-tools')) continue;
      var name = secName(el);
      var icon = el.getAttribute('data-section-icon') || '';
      var tools = document.createElement('div');
      tools.className = 'sec-tools';
      tools.innerHTML =
        '<button class="sec-grip" type="button" aria-label="' + name + ' 끌어서 옮기기">' +
          '<span aria-hidden="true">≡</span></button>' +
        '<span class="sec-name">' + (icon ? '<i aria-hidden="true">' + icon + '</i>' : '') + name + '</span>' +
        '<button class="sec-move" type="button" data-dir="-1" aria-label="' + name + ' 위로 이동">▲</button>' +
        '<button class="sec-move" type="button" data-dir="1" aria-label="' + name + ' 아래로 이동">▼</button>';
      el.insertBefore(tools, el.firstChild);
    }
  }

  function applySecOrder(order) {
    if (!secBox) return;
    var map = {};
    secList().forEach(function (el) { map[secId(el)] = el; });
    var used = {};
    (order || []).forEach(function (id) {
      var el = map[id];
      if (!el || used[id]) return;
      used[id] = 1;
      secBox.appendChild(el);
    });
    secDefault.forEach(function (id) {
      if (used[id] || !map[id]) return;
      used[id] = 1;
      secBox.appendChild(map[id]);
    });
  }

  function saveSecOrder() {
    var order = secOrder();
    if (order.join('|') === secDefault.join('|')) {
      try { localStorage.removeItem(K_SECORDER); } catch (e) { /* 무시 */ }
    } else {
      storeSet(K_SECORDER, order);
    }
  }

  function syncSecMoves() {
    var list = secList();
    for (var i = 0; i < list.length; i++) {
      var up = list[i].querySelector('.sec-move[data-dir="-1"]');
      var dn = list[i].querySelector('.sec-move[data-dir="1"]');
      if (up) up.disabled = i === 0;
      if (dn) dn.disabled = i === list.length - 1;
    }
  }

  /* 조석 자료가 없을 때 숨긴 카드는 편집 목록에서도 빼 줍니다 */
  function syncSecHidden() {
    secList().forEach(function (el) {
      var card = el.querySelector('.card');
      el.hidden = !!(card && card.hidden);
    });
  }

  function announceSec(el) {
    var st = $('orderStatus');
    if (!st) return;
    var i = secList().indexOf(el);
    st.textContent = secName(el) + ' ' + (i + 1) + '번째로 옮겼어요';
  }

  function pulseSec(el) {
    el.classList.add('is-moved');
    setTimeout(function () { el.classList.remove('is-moved'); }, 520);
  }

  function setSecEditing(on, quiet) {
    if (!secBox || secEditing === !!on) return;
    secEditing = !!on;
    secBox.classList.toggle('is-editing', secEditing);
    var btn = $('btnOrderEdit');
    var label = $('btnOrderEditLabel');
    if (btn) {
      btn.classList.toggle('is-on', secEditing);
      btn.setAttribute('aria-pressed', secEditing ? 'true' : 'false');
      var ico = btn.querySelector('.ot-ico');
      if (ico) ico.textContent = secEditing ? '✓' : '↕';
    }
    if (label) label.textContent = secEditing ? '완료' : '순서 편집';
    var reset = $('btnOrderReset');
    if (reset) reset.hidden = !secEditing;
    var hint = $('orderHint');
    if (hint) hint.hidden = !secEditing;

    if (secEditing) {
      syncSecMoves();
      if (!quiet) {
        /* 목록 처음부터 보이게 */
        var sc = $('tideScroll');
        if (sc) {
          var r1 = secBox.getBoundingClientRect(), r2 = sc.getBoundingClientRect();
          sc.scrollTop += (r1.top - r2.top) - 6;
        }
      }
    } else {
      endSecDrag();
      saveSecOrder();
      var hint2 = $('orderHint');
      if (hint2) hint2.hidden = true;
    }
  }

  function moveSec(el, dir) {
    var list = secList();
    var i = list.indexOf(el);
    var j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    if (dir < 0) secBox.insertBefore(el, list[j]);
    else secBox.insertBefore(list[j], el);
    pulseSec(el);
    announceSec(el);
    syncSecMoves();
    saveSecOrder();
    keepSecInView(el);
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (err) { /* 무시 */ } }
  }

  /* ▲▼로 옮긴 카드가 화면 밖으로 나가면 보이는 자리로 따라가기 */
  function keepSecInView(el) {
    var sc = $('tideScroll');
    if (!sc) return;
    var r = el.getBoundingClientRect(), rs = sc.getBoundingClientRect();
    if (r.top < rs.top + 8) sc.scrollTop -= (rs.top + 8 - r.top);
    else if (r.bottom > rs.bottom - 8) sc.scrollTop += Math.min(r.bottom - (rs.bottom - 8), r.height);
  }

  /* ── 끌기 ──
   * 바로 위·아래 이웃과만 자리를 바꿉니다(카드가 커서 여러 칸을 한번에 넘기면
   * 손가락 밑에서 화면이 요동치기 때문에, 이웃의 중간선을 넘을 때만 한 칸씩). */
  function secDragTo(y) {
    if (!secDrag) return;
    var el = secDrag.el;
    for (var guard = 0; guard < 14; guard++) {
      var next = el.nextElementSibling;
      if (next && next.classList && next.classList.contains('tide-sec')) {
        var rn = next.getBoundingClientRect();
        if (y > rn.top + rn.height / 2) { secBox.insertBefore(next, el); continue; }
      }
      var prev = el.previousElementSibling;
      if (prev && prev.classList && prev.classList.contains('tide-sec')) {
        var rp = prev.getBoundingClientRect();
        if (y < rp.top + rp.height / 2) { secBox.insertBefore(el, prev); continue; }
      }
      break;
    }
  }

  function secAutoScroll() {
    var sc = $('tideScroll');
    if (!sc || !secScrollDir) return;
    var before = sc.scrollTop;
    sc.scrollTop = before + secScrollDir * 10;
    if (sc.scrollTop !== before) secDragTo(secDrag ? secDrag.y : 0);
  }

  function secLoop() {
    if (!secDrag && !secScrollDir) { secLoopOn = false; return; }
    secAutoScroll();
    requestAnimationFrame(secLoop);
  }

  function startSecDrag(el, y) {
    if (!el || secDrag) return;
    secDrag = { el: el, y: y };
    el.classList.add('is-dragging');
    syncSecMoves();
    if (!secLoopOn) { secLoopOn = true; requestAnimationFrame(secLoop); }
  }

  function endSecDrag() {
    secHold = null;
    secScrollDir = 0;
    if (!secDrag) return;
    secDrag.el.classList.remove('is-dragging');
    secDrag = null;
    syncSecMoves();
    saveSecOrder();
  }

  function onSecMove(ev) {
    if (!secDrag) return;
    secDrag.y = ev.clientY;
    var sc = $('tideScroll');
    if (sc) {
      var r = sc.getBoundingClientRect();
      var edge = 72;
      secScrollDir = ev.clientY < r.top + edge ? -1 : (ev.clientY > r.bottom - edge ? 1 : 0);
    }
    secDragTo(ev.clientY);
  }

  function bindSecOrder() {
    secBox = $('tideSections');
    if (!secBox) return;

    secDefault = secOrder();
    buildSecTools();
    var saved = storeGet(K_SECORDER, null);
    if (saved && saved.length && saved.forEach) applySecOrder(saved);
    syncSecMoves();
    syncSecHidden();

    var editBtn = $('btnOrderEdit');
    if (editBtn) editBtn.addEventListener('click', function () { setSecEditing(!secEditing); });
    var resetBtn = $('btnOrderReset');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        endSecDrag();
        applySecOrder(secDefault);
        syncSecMoves();
        saveSecOrder();
        toast('기본 순서로 되돌렸어요');
      });
    }

    /* ▲ ▼ */
    secBox.addEventListener('click', function (ev) {
      if (!secEditing) return;
      var t = ev.target;
      var mv = (t && t.closest) ? t.closest('.sec-move') : null;
      if (!mv) return;
      var el = mv.closest('.tide-sec');
      if (el) moveSec(el, parseInt(mv.getAttribute('data-dir'), 10));
    });

    /* ≡ 끌기 + 카드 길게 누르기 */
    secBox.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      var t = ev.target;
      if (!t || !t.closest) return;

      var grip = t.closest('.sec-grip');
      if (grip && secEditing) {
        var gsec = grip.closest('.tide-sec');
        if (gsec) { startSecDrag(gsec, ev.clientY); }
        return;
      }
      if (secEditing) return;

      /* 카드 안의 버튼·슬라이더·용어는 그냥 원래대로 동작하게 둡니다 */
      if (t.closest('button, input, select, textarea, a, label, [data-term]')) return;
      var sec = t.closest('.tide-sec');
      if (!sec) return;

      var hold = { sec: sec, x: ev.clientX, y: ev.clientY, timer: null };
      hold.timer = setTimeout(function () {
        if (secHold !== hold) return;
        secHold = null;
        setSecEditing(true, true);
        sec.classList.add('is-holding');
        setTimeout(function () { sec.classList.remove('is-holding'); }, 620);
        if (navigator.vibrate) { try { navigator.vibrate(20); } catch (err) { /* 무시 */ } }
        toast('순서 편집 · 카드를 끌거나 ▲▼로 옮겨 보세요');
        startSecDrag(sec, hold.y);
      }, HOLD_MS);
      secHold = hold;
    });

    secBox.addEventListener('pointermove', function (ev) {
      if (!secHold) return;
      if (Math.abs(ev.clientX - secHold.x) > 8 || Math.abs(ev.clientY - secHold.y) > 8) {
        clearTimeout(secHold.timer);
        secHold = null;
      }
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (type) {
      secBox.addEventListener(type, function () {
        if (!secHold) return;
        clearTimeout(secHold.timer);
        secHold = null;
      });
    });

    /* 길게 누르기 메뉴·글자 선택 막기 */
    secBox.addEventListener('contextmenu', function (ev) {
      if (secEditing || secHold) ev.preventDefault();
    });

    document.addEventListener('pointermove', onSecMove, { passive: true });
    document.addEventListener('pointerup', endSecDrag);
    document.addEventListener('pointercancel', endSecDrag);
    /* 끌고 있는 동안에는 화면 스크롤 대신 카드를 옮깁니다 */
    document.addEventListener('touchmove', function (ev) {
      if (secDrag && ev.cancelable) ev.preventDefault();
    }, { passive: false });
  }

  /* ══════════════════════════ 탑뷰·낚시 조작 ══════════════════════════ */
  function bindTideExtras() {
    var slider = $('beachSlider');
    if (slider) {
      slider.addEventListener('input', function (ev) {
        state.beach.touched = true;
        state.beach.minutes = parseInt(ev.target.value, 10) || 0;
        renderBeach();
      });
    }
    var nowBtn = $('beachNow');
    if (nowBtn) {
      nowBtn.addEventListener('click', function () {
        state.beach.touched = false;
        state.beach.minutes = null;
        renderBeach();
      });
    }
  }

  /* ══════════════════════════ 용어 설명 시트 ══════════════════════════ */

  var glossLastFocus = null;

  function renderGlossPills(active) {
    var box = $('glossPills');
    if (!box) return;
    var html = '';
    for (var i = 0; i < GLOSSARY_ORDER.length; i++) {
      var k = GLOSSARY_ORDER[i];
      html += '<button class="gloss-pill' + (k === active ? ' is-on' : '') + '" type="button" data-term="' + k + '"' +
        (k === active ? ' aria-current="true"' : '') + '>' + k + '</button>';
    }
    box.innerHTML = html;
  }

  /* key 없이 열면 "용어 목록" 모드 — 한 용어를 고르면 바로 같은 시트 안에서 바뀝니다. */
  function openGlossary(key) {
    var sheet = $('sheetGloss');
    if (!sheet) return;
    var g = (key && GLOSSARY[key]) ? GLOSSARY[key] : null;
    var wasOpen = !sheet.hidden;
    var inSheet = wasOpen && sheet.contains(document.activeElement);
    if (!wasOpen) glossLastFocus = document.activeElement;

    if (g) {
      $('glossTitle').textContent = key;
      $('glossMoreK').textContent = '다른 용어 보기';
      var cat = $('glossCat');
      cat.hidden = false;
      cat.textContent = g.cat;
      cat.setAttribute('data-cat', g.cat);
      $('glossDesc').textContent = g.desc;
      $('glossTip').hidden = false;
      $('glossTip').innerHTML = '<b>현장 팁</b>' + g.tip;
    } else {
      $('glossTitle').textContent = '물때·낚시 용어';
      var cat2 = $('glossCat');
      cat2.hidden = true;
      cat2.removeAttribute('data-cat');
      $('glossDesc').textContent = '모르는 용어를 눌러 보세요. 뜻과 함께 현장에서 써먹을 팁도 알려드려요.';
      $('glossMoreK').textContent = '용어를 눌러 보세요';
      $('glossTip').hidden = true;
    }

    var body = sheet.querySelector('.gloss-body');
    if (body) body.scrollTop = 0;
    renderGlossPills(g ? key : '');
    sheet.hidden = false;

    if (inSheet) {
      var on = sheet.querySelector('.gloss-pill.is-on');
      if (on) { try { on.focus(); } catch (e) {} }
    } else {
      var closeBtn = sheet.querySelector('.sheet-close');
      if (closeBtn) setTimeout(function () { try { closeBtn.focus(); } catch (e) {} }, 80);
    }
  }

  function closeGlossary() {
    var sheet = $('sheetGloss');
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true;
    var back = glossLastFocus;
    glossLastFocus = null;
    if (back && back.focus && document.contains(back)) { try { back.focus(); } catch (e) {} }
  }

  function bindGlossary() {
    /* 용어 버튼은 카드·뱃지·문장 어디에 생겨도 눌릴 수 있게 문서 단계에서 받습니다.
       캡처 단계에서 막아 두어 안쪽 버튼(예: 날짜 칸·만조 점프)이 같이 동작하지 않게 했습니다. */
    document.addEventListener('click', function (ev) {
      var el = ev.target;
      var t = (el && el.closest) ? el.closest('[data-term]') : null;
      if (!t) return;
      ev.preventDefault();
      ev.stopPropagation();
      openGlossary(t.getAttribute('data-term'));
    }, true);

    var closers = document.querySelectorAll('[data-gloss-close]');
    for (var i = 0; i < closers.length; i++) closers[i].addEventListener('click', closeGlossary);

    document.addEventListener('keydown', function (ev) {
      var sheet = $('sheetGloss');
      if (!sheet || sheet.hidden) return;
      if (ev.key === 'Escape') { closeGlossary(); return; }
      if (ev.key !== 'Tab') return;
      /* 시트 안에서만 초점이 돌도록(스크린리더·키보드 사용 배려) */
      var items = sheet.querySelectorAll('button');
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    });

    if ($('btnGloss')) $('btnGloss').addEventListener('click', function () { openGlossary(null); });
    if ($('btnGlossCal')) $('btnGlossCal').addEventListener('click', function () { openGlossary(null); });
  }

  /* ══════════════════════════ 초기화 ══════════════════════════ */
  function bindGlobal() {
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function (ev) {
        setTab(ev.currentTarget.getAttribute('data-tab'));
      });
    }

    $('btnStation').addEventListener('click', openSheet);
    if ($('btnMyTide')) $('btnMyTide').addEventListener('click', useMyLocation);
    if ($('btnPlaceSearch')) $('btnPlaceSearch').addEventListener('click', openSheet);
    $('btnFav').addEventListener('click', function () { toggleFav(placeKey()); });
    $('btnFavCal').addEventListener('click', function () { toggleFav(placeKey()); });
    $('btnFavAdd').addEventListener('click', openSheet);
    $('btnRefresh').addEventListener('click', function () {
      toast('최신 예보로 새로고침 중…');
      reloadDay(true);
    });

    if ($('placeSearch')) {
      $('placeSearch').addEventListener('input', function (ev) {
        renderPlaceList(ev.target.value);
      });
    }

    $('btnNearest').addEventListener('click', function () {
      if (!navigator.geolocation) { toast('이 기기에서는 위치를 쓸 수 없어요'); return; }
      var btnLabel = $('nearestLabel');
      btnLabel.textContent = '찾는 중…';
      navigator.geolocation.getCurrentPosition(function (pos) {
        geoPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        var nb = nearestBeachTo(geoPos.lat, geoPos.lon);
        var nsList = (window.STATIONS || []).slice().sort(function (a, b) {
          return haversine(geoPos, a) - haversine(geoPos, b);
        }).slice(0, 3);
        var html = '';
        if (nb) {
          html += '<div class="nearest-row">가장 가까운 해수욕장</div>' +
            '<div class="place-row" data-kind="beach" data-id="' + nb.beach.id + '">' +
            '<span class="pr-ico">🏖️</span><span class="pr-main"><span class="pr-name">' + nb.beach.name + '</span>' +
            '<span class="pr-sub">' + (nb.beach.sido ? nb.beach.sido + ' · ' : '') + nb.beach.region + '</span></span>' +
            '<span class="pr-dist">' + fmtDist(nb.dist) + '</span></div>';
        }
        html += '<div class="nearest-row">가까운 관측소</div>' + nsList.map(function (s) {
          var dist = haversine(geoPos, s);
          return '<div class="place-row" data-kind="station" data-code="' + s.code + '">' +
            '<span class="pr-ico">📡</span><span class="pr-main"><span class="pr-name">' + s.name + '</span>' +
            '<span class="pr-sub">' + (s.alias || s.region) + '</span></span>' +
            '<span class="pr-dist">' + fmtDist(dist) + '</span></div>';
        }).join('');
        $('nearestBox').hidden = false;
        $('nearestBox').innerHTML = html;
        var rows = $('nearestBox').querySelectorAll('.place-row');
        for (var k = 0; k < rows.length; k++) {
          rows[k].addEventListener('click', function (ev) {
            var el = ev.currentTarget;
            if (el.getAttribute('data-kind') === 'beach') selectBeach(el.getAttribute('data-id'));
            else selectStation(el.getAttribute('data-code'));
          });
        }
        renderPlaceList($('placeSearch') ? $('placeSearch').value : '');
        btnLabel.textContent = '가까운 곳';
      }, function () {
        toast('위치를 가져오지 못했어요. 권한을 확인해 주세요.');
        btnLabel.textContent = '가까운 곳';
      }, { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 });
    });

    var closers = document.querySelectorAll('[data-close]');
    for (var c = 0; c < closers.length; c++) closers[c].addEventListener('click', closeSheet);

    $('calPrev').addEventListener('click', function () {
      var cur = state.cal.cursor || new Date();
      state.cal.cursor = new Date(cur.getFullYear(), cur.getMonth() - 1, 1);
      state.cal.ranges = {};
      renderCalendar();
    });
    $('calNext').addEventListener('click', function () {
      var cur = state.cal.cursor || new Date();
      state.cal.cursor = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
      state.cal.ranges = {};
      renderCalendar();
    });

    $('btnArFromCal').addEventListener('click', function () {
      var dk = state.cal.selected;
      state.ar.minutes = 720;
      syncScrubUI();
      setArDate(dk);
      setTab('ar');
      toast(fmtMD(keyToDate(dk)) + ' 물때를 AR로 보여드려요');
    });

    bindChartTip();
    bindARDrag();
    bindARControls();
    bindTideExtras();
    bindGlossary();

    window.addEventListener('resize', function () {
      if (state.day) renderTide();
      if (state.tab === 'ar') { arEls = null; buildAROverlay(); resizeAR(); }
      if (state.tab === 'cal') {
        loadCalendarDay(state.cal.selected);
      }
    });

    /* 키보드가 올라오거나 사라질 때 검색 시트 높이를 다시 맞춘다 */
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncSheetViewport);
      window.visualViewport.addEventListener('scroll', syncSheetViewport);
    }
    window.addEventListener('orientationchange', syncSheetViewport);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        /* 화면이 가려지면 카메라를 놓아 준다(배터리·개인정보) */
        pauseCamera();
      } else {
        state.nowMs = Date.now();
        if (state.day) renderTide();
        if (state.tab === 'ar') maybeAutoStartCamera();
      }
    });

    /* 1분마다 현재 조위/카운트다운 갱신 */
    setInterval(function () {
      state.nowMs = Date.now();
      if (state.tab === 'tide' && state.day) renderTide();
    }, 60000);

    /* 설치 배너 */
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      window.__installPrompt = e;
      $('btnInstall').hidden = false;
    });
    $('btnInstall').addEventListener('click', function () {
      var p = window.__installPrompt;
      if (p) {
        p.prompt();
        p.userChoice.then(function () { $('btnInstall').hidden = true; });
        window.__installPrompt = null;
      } else {
        toast('브라우저 메뉴에서 "홈 화면에 추가"를 눌러주세요');
      }
    });

    /* 서비스 워커 */
    if ('serviceWorker' in navigator) {
      var isSecure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
      if (isSecure) {
        window.addEventListener('load', function () {
          navigator.serviceWorker.register('./sw.js').catch(function () {});
        });
        /* 새 버전(sw.js의 VERSION)이 설치되면 한 번만 새로고침해서
           바뀌 CSS/JS를 바로 보여줍니다(예전 캐시가 화면에 남지 않도록).
           서비스 워커가 먼저 c.navigate()로 새로 열어 주면 이 타이머는 사라집니다. */
        var hadController = !!navigator.serviceWorker.controller;
        navigator.serviceWorker.addEventListener('controllerchange', function () {
          if (!hadController) { hadController = true; return; }
          setTimeout(function () {
            try {
              if (sessionStorage.getItem('tidear.reloaded') === '1') return;
              sessionStorage.setItem('tidear.reloaded', '1');
            } catch (e) {}
            location.reload();
          }, 700);
        });
      }
    }
  }

  function init() {
    bindSecOrder();
    renderStationHeader();
    renderFavs();
    buildBeach();
    syncScrubUI();
    bindGlobal();
    reloadDay(false);
    /* 첫 화면이 그려진 뒤 자이로 가능 여부 확인 */
    setTimeout(function () { startGyroIfPossible(); }, 1200);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})();
