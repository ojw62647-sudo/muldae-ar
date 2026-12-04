#!/usr/bin/env python3
"""End-to-end test of the update path on a phone that already has the old version cached.

1. serve the pre-fix build (sw v1.2.0) and load it -> old cache is created
2. replace the served files with the fixed build (sw v1.2.x)
3. open/reload once -> the new service worker must take over and the page must come
   back with the fixed calendar by itself (no second manual reload)
"""
import os
import shutil
import subprocess
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = "/workspace/tmp/swtest"
SITE = os.path.join(WORK, "site")
PORT = 8794
OLD_REV = "c5c1bf5"  # last commit before the calendar fix

CAL_STATE = r"""
() => {
  const c = document.querySelector('.cal-cell');
  const cs = c ? getComputedStyle(c) : null;
  return {
    barSlot: !!document.querySelector('.cal-cell .bar-slot'),
    minHeight: cs ? cs.minHeight : null,
    rngPosition: (() => { const r = document.querySelector('.cal-cell .rng');
                          return r ? getComputedStyle(r).position : null; })(),
  };
}
"""


def serve(site, port):
    """Static server with the same cache headers Vercel sends (max-age=0, must-revalidate)."""
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=site, **kw)

        def end_headers(self):
            self.send_header("Cache-Control", "public, max-age=0, must-revalidate")
            super().end_headers()

        def log_message(self, *a):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main():
    shutil.rmtree(WORK, ignore_errors=True)
    os.makedirs(SITE)
    subprocess.run(f"git archive {OLD_REV} | tar -x -C {SITE}", shell=True, cwd=ROOT, check=True)
    srv = serve(SITE, PORT)
    time.sleep(0.8)
    ok = True
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            ctx = b.new_context(viewport={"width": 360, "height": 740}, is_mobile=True, has_touch=True)
            p = ctx.new_page()
            docs = []
            p.on("request", lambda r: docs.append(r.url) if r.resource_type == "document" else None)
            p.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load", timeout=20000)
            p.wait_for_timeout(2500)
            print("old build caches:", p.evaluate("caches.keys()"), flush=True)

            for f in ("index.html", "styles.css", "app.js", "sw.js", "stations.js", "manifest.json"):
                shutil.copyfile(os.path.join(ROOT, f), os.path.join(SITE, f))

            # the user opens the app again, once
            p.reload(wait_until="commit", timeout=20000)
            print("reloaded once, waiting for the new version to take over...", flush=True)
            time.sleep(8)
            p.click('button[data-tab="cal"]')
            p.wait_for_timeout(1500)
            state = p.evaluate(CAL_STATE)
            keys = p.evaluate("caches.keys()")
            print("after one reload:", state, flush=True)
            print("caches now:", keys, "| document requests:", len(docs), flush=True)
            if not (state["barSlot"] and state["minHeight"] == "48px" and state["rngPosition"] == "static"):
                ok = False
                print("FAIL: the page did not come back with the fixed calendar", flush=True)
            if not any(k.endswith("v1.2.2") for k in keys):
                ok = False
                print("FAIL: new cache not created", flush=True)
            if any(k.endswith("v1.2.0") for k in keys):
                ok = False
                print("FAIL: old cache still around", flush=True)

            # a later open must be a plain load (no reload loop)
            before = len(docs)
            p.reload(wait_until="load", timeout=20000)
            p.wait_for_timeout(2500)
            print("next open: document requests added =", len(docs) - before, flush=True)
            if len(docs) - before > 1:
                ok = False
                print("FAIL: extra reload on a plain open (loop?)", flush=True)
            b.close()
    finally:
        srv.shutdown()
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
