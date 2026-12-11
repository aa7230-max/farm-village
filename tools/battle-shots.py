#!/usr/bin/env python3
"""📸 배틀 화면 캡처(개발용) — 새 판을 열어 HUD·손 기술 가이드를 찍어 둡니다."""
import os
import sys
import functools
import http.server
import socketserver
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = "/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome"
LIBS = "/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu:/workspace/tools/chromelibs/lib/x86_64-linux-gnu"
PORT = 8971


class S(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
h.log_message = lambda *a, **k: None
srv = S(("127.0.0.1", PORT), h)
threading.Thread(target=srv.serve_forever, daemon=True).start()

from playwright.sync_api import sync_playwright

os.environ["LD_LIBRARY_PATH"] = LIBS
sizes = [(412, 892), (884, 730), (1280, 800)]
if "--one" in sys.argv:
    sizes = [tuple(int(x) for x in sys.argv[sys.argv.index("--one") + 1].split("x"))]

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME, args=[
        "--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    for w, hh in sizes:
        p = b.new_page(viewport={"width": w, "height": hh}, device_scale_factor=1)
        p.goto(f"http://127.0.0.1:{PORT}/index.html?battle=1&cls=mage")
        p.wait_for_function("() => window.__MB_DEBUG && window.MagBattle.state().ready", timeout=45000)
        p.evaluate("window.__MB_DEBUG.handOff()")
        p.evaluate("window.__MB_DEBUG.leaveHouse(); window.__MB_DEBUG.place(0, 10, 0, -8)")
        p.wait_for_timeout(1200)
        out = os.path.join(ROOT, "tools", f"shot-battle-{w}x{hh}.png")
        p.screenshot(path=out)
        g = p.query_selector("#mb-gestguide")
        if g:
            g.screenshot(path=os.path.join(ROOT, "tools", f"shot-guide-{w}x{hh}.png"))
        print("saved", out)
        p.close()
    b.close()
srv.shutdown()
