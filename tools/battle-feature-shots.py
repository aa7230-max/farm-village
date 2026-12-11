#!/usr/bin/env python3
"""📸 이번 판(2026.12.12.1) 확인용 — 당겨서 사거리 조준 · 불 · 블랙홀 3개 폭 캡처"""
import os, sys, threading, functools, http.server, socketserver
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = "/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome"
LIBS = "/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu:/workspace/tools/chromelibs/lib/x86_64-linux-gnu"
PORT = int(os.environ.get("SHOT_PORT", "8999"))
class S(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True
h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT); h.log_message = lambda *a, **k: None
srv = S(("127.0.0.1", PORT), h); threading.Thread(target=srv.serve_forever, daemon=True).start()
from playwright.sync_api import sync_playwright
os.environ["LD_LIBRARY_PATH"] = LIBS
sizes = [(412, 892), (884, 730), (1280, 800)]
if "--one" in sys.argv:
    sizes = [tuple(int(x) for x in sys.argv[sys.argv.index("--one") + 1].split("x"))]
OUT = os.path.join(ROOT, "tools")
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    for w, hh in sizes:
        p = b.new_page(viewport={"width": w, "height": hh}, device_scale_factor=1)
        errs = []
        p.on("pageerror", lambda e: errs.append(str(e)))
        p.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
        p.goto(f"http://127.0.0.1:{PORT}/index.html?battle=1&cls=mage")
        p.wait_for_function("() => window.__MB_DEBUG && window.MagBattle.state().ready", timeout=45000)
        ev = p.evaluate
        D = "window.__MB_DEBUG"
        ev(f"{D}.handOff(); {D}.leaveHouse(); {D}.place(0, 6, 26, 24); {D}.setKi(100); {D}.skillSlot(0); {D}.setLook(0, -0.34)")
        p.wait_for_timeout(2600)
        # 🎯 당겨서 사거리 조준 — 버튼은 그대로, 마커·사거리 링·거리 표시
        r = ev("(() => { const r = document.getElementById('mb-skill').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2} })()")
        p.mouse.move(r["x"], r["y"]); p.mouse.down(); p.wait_for_timeout(60)
        p.mouse.move(r["x"] - 34, r["y"] + 4, steps=6)
        p.wait_for_timeout(420)
        hud = ev("(() => { const e=document.getElementById('mb-pullhud'); const h=e.getBoundingClientRect(); const ids=['mb-dock','mb-acts','mb-skill','mb-cast','mb-lact','mb-gestguide','mb-stick','mb-top','mb-obj','mb-radar']; const ov=[]; for (const id of ids){const q=document.getElementById(id); if(!q)continue; const b=q.getBoundingClientRect(); if(b.width&&b.height&&!(h.x+h.width<=b.x||h.x>=b.x+b.width||h.y+h.height<=b.y||h.y>=b.y+b.height)) ov.push(id);} return {text:e.textContent.trim().replace(/\\s+/g,' '), overlap:ov, rect:[Math.round(h.x),Math.round(h.y),Math.round(h.width),Math.round(h.height)]} })()")
        st = ev("window.MagBattle.state()")
        btn = ev("(() => { const r=document.getElementById('mb-skill').getBoundingClientRect(); return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)] })()")
        print(f"[{w}x{hh}] PULL chip={hud} pull={st.get('pull')} btn={btn} vfx={st.get('vfx')}", flush=True)
        p.screenshot(path=os.path.join(OUT, f"feature-pull-{w}x{hh}.png"))
        p.mouse.up()
        p.wait_for_timeout(400)
        # 🔥 화염구 — 화면 안에 들어오는 가까운 자리(≈13m)로 당겨 쏘고, 불길이 남는지
        ev(f"{D}.clearCd(); {D}.setKi(100); {D}.skillSlot(0); {D}.pullAim(8, 0)")
        ev(f"{D}.pullFire()")
        p.wait_for_timeout(480)
        p.screenshot(path=os.path.join(OUT, f"feature-fire-{w}x{hh}.png"))
        p.wait_for_timeout(600)
        p.screenshot(path=os.path.join(OUT, f"feature-fire2-{w}x{hh}.png"))
        # 🌀 블랙홀
        ev(f"{D}.clearCd(); {D}.setKi(100); {D}.skillSlot(3); {D}.pullAim(10, 0)")
        ev(f"{D}.pullFire()")
        p.wait_for_timeout(900)
        p.screenshot(path=os.path.join(OUT, f"feature-hole-{w}x{hh}.png"))
        st2 = ev("window.MagBattle.state()")
        real = [e for e in errs if "favicon" not in e]
        print(f"[{w}x{hh}] vfx={st2.get('vfx')} perf={st2.get('perf',{}).get('calls')}calls errors={len(real)} {real[:3]}", flush=True)
        p.close()
    b.close()
srv.shutdown()
