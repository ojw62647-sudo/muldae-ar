#!/usr/bin/env python3
"""로컬 검증용 서버 — 정적 파일을 서빙하고 /api/tide 는 라이브 중계 서버로 넘긴다.

    python3 tools/serve_mock.py 8766

브라우저 테스트에서 실제 오늘 조석 데이터를 쓰기 위한 도구입니다.
(배포에는 포함되지 않는 개발용 스크립트)
"""
import os
import sys
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPSTREAM = os.environ.get("TIDE_UPSTREAM", "https://muldae-ar-app.vercel.app/api/tide")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):  # 조용히
        pass

    def do_GET(self):
        if self.path.split("?")[0].rstrip("/") == "/api/tide":
            q = urllib.parse.urlparse(self.path).query
            url = UPSTREAM + ("?" + q if q else "")
            try:
                with urllib.request.urlopen(url, timeout=20) as r:
                    body = r.read()
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as e:  # noqa: BLE001
                msg = ('{"error":"upstream %s"}' % str(e).replace('"', "'")).encode()
                self.send_response(502)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(msg)))
                self.end_headers()
                self.wfile.write(msg)
            return
        super().do_GET()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8766
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
