/* ══════════════════════════════════════════════════════════════
 * 물때 AR — /api/tide
 * 국립해양조사원 「조석예보(고·저조)」 API 중계 서버 (Vercel Serverless Function)
 *
 * · data.go.kr 인증키는 Vercel 환경변수(DATA_GO_KR_API_KEY)에만 있고
 *   브라우저로는 절대 내려가지 않습니다.
 * · 같은 관측소·날짜 요청은 CDN 캐시(s-maxage=300)로 처리해 호출 한도를 아낍니다.
 *
 * 예) /api/tide?obsCode=DT_0001&reqDate=20261203
 * ══════════════════════════════════════════════════════════════ */
'use strict';

const UPSTREAM =
  'https://apis.data.go.kr/1192136/tideFcstHghLw/GetTideFcstHghLwApiService';

/* 허용하는 서비스 이름 → 실제 오퍼레이션 주소 */
const SERVICES = {
  hghlw: UPSTREAM
};

const OBS_CODE_RE = /^[A-Za-z0-9_]{1,40}$/;
const REQ_DATE_RE = /^\d{8}$/;
const NUM_RE = /^\d{1,3}$/;

function apiKey() {
  const raw =
    process.env.DATA_GO_KR_API_KEY ||
    process.env.KHOA_API_KEY ||
    process.env.SERVICE_KEY ||
    '';
  return String(raw).trim();
}

function queryOf(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  const url = new URL(req.url || '/', 'http://localhost');
  const out = {};
  url.searchParams.forEach((v, k) => { out[k] = v; });
  return out;
}

function first(v) {
  if (Array.isArray(v)) return v[0];
  return v === undefined || v === null ? '' : String(v);
}

function send(res, status, payload, extraHeaders) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(body));
  if (extraHeaders) {
    Object.keys(extraHeaders).forEach((k) => res.setHeader(k, extraHeaders[k]));
  }
  res.end(body);
}

async function handler(req, res) {
  /* CORS — 정적 호스팅(예: GitHub Pages)에 앱을 두고 이 중계 서버를 부를 수 있게 */
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, { error: 'Method not allowed' }, { Allow: 'GET, OPTIONS' });
    return;
  }

  const key = apiKey();
  if (!key) {
    send(res, 500, {
      error: 'Server API key not configured',
      hint: 'Vercel 프로젝트 환경변수 DATA_GO_KR_API_KEY 에 공공데이터포털 인증키를 넣어 주세요.'
    }, { 'Cache-Control': 'no-store' });
    return;
  }

  const q = queryOf(req);

  const service = first(q.service) || 'hghlw';
  const endpoint = SERVICES[service];
  if (!endpoint) {
    send(res, 400, { error: 'Unsupported service', service }, { 'Cache-Control': 'no-store' });
    return;
  }

  const obsCode = first(q.obsCode).trim();
  if (!OBS_CODE_RE.test(obsCode)) {
    send(res, 400, { error: 'Invalid obsCode (예: DT_0001)' }, { 'Cache-Control': 'no-store' });
    return;
  }

  const reqDate = first(q.reqDate).trim();
  if (!REQ_DATE_RE.test(reqDate)) {
    send(res, 400, { error: 'Invalid reqDate (YYYYMMDD 8자리)' }, { 'Cache-Control': 'no-store' });
    return;
  }

  const rawRows = first(q.numOfRows).trim() || '20';
  const rawPage = first(q.pageNo).trim() || '1';
  if (!NUM_RE.test(rawRows) || !NUM_RE.test(rawPage)) {
    send(res, 400, { error: 'Invalid numOfRows/pageNo' }, { 'Cache-Control': 'no-store' });
    return;
  }
  const numOfRows = String(Math.min(Math.max(parseInt(rawRows, 10) || 20, 1), 100));
  const pageNo = String(Math.min(Math.max(parseInt(rawPage, 10) || 1, 1), 100));

  const upstream = endpoint +
    '?serviceKey=' + encodeURIComponent(key) +
    '&type=json' +
    '&obsCode=' + encodeURIComponent(obsCode) +
    '&reqDate=' + encodeURIComponent(reqDate) +
    '&numOfRows=' + numOfRows +
    '&pageNo=' + pageNo;

  const ctrl = new AbortController();
  const timer = setTimeout(() => { try { ctrl.abort(); } catch (e) { /* noop */ } }, 12000);

  let upRes, text;
  try {
    upRes = await fetch(upstream, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' }
    });
    text = await upRes.text();
  } catch (err) {
    clearTimeout(timer);
    const aborted = err && err.name === 'AbortError';
    send(res, aborted ? 504 : 502, {
      error: aborted ? 'Upstream timeout' : 'Upstream request failed',
      detail: String((err && err.message) || err)
    }, { 'Cache-Control': 'no-store' });
    return;
  }
  clearTimeout(timer);

  if (!upRes.ok) {
    send(res, 502, {
      error: 'Upstream HTTP ' + upRes.status,
      detail: String(text || '').slice(0, 300)
    }, { 'Cache-Control': 'no-store' });
    return;
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    send(res, 502, {
      error: 'Upstream returned non-JSON',
      detail: String(text || '').slice(0, 300)
    }, { 'Cache-Control': 'no-store' });
    return;
  }

  /* 정상 응답(resultCode 00)만 CDN 에 5분 캐시, 오류 응답은 캐시하지 않음 */
  const ok = data && data.header && String(data.header.resultCode) === '00';
  send(res, 200, data, {
    'Cache-Control': ok
      ? 'public, max-age=0, s-maxage=300, stale-while-revalidate=600'
      : 'no-store'
  });
}

module.exports = handler;
module.exports.default = handler;
