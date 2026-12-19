#!/usr/bin/env python3
"""🧪 battle selftest — 손 제스처·자동 초점·손 거리 사거리·조준 마커 확인 (개발용)

    python3 tools/battle-selftest.py            # 세 화면 폭 모두
    python3 tools/battle-selftest.py --one 412x892

로컬 서버를 띄우고 배틀을 열어 __MB_DEBUG 로 손동작을 흉내 내며 상태를 확인해요.
카메라 없이 '판정·조준·사거리' 경로만 봅니다(실제 손 인식은 실기기에서).
"""
import os
import sys
import math
import threading
import functools
import http.server
import socketserver

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = "/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome"
LIBS = "/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu:/workspace/tools/chromelibs/lib/x86_64-linux-gnu"
SIZES = [(412, 892), (884, 730), (1280, 800)]
PORT = int(os.environ.get("BATTLE_TEST_PORT", "8944"))
LIVE = "https://aa7230-max.github.io/farm-village" if "--live" in sys.argv else ""


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    handler.log_message = lambda *a, **k: None
    httpd = Server(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def dist2(a, b):
    return math.hypot(a["x"] - b["x"], a["z"] - b["z"])


def run(size, pw, failures):
    w, h = size

    def log(*a):
        print(" ".join(str(x) for x in a), flush=True)

    def waitjs(expr, ms=6000):
        """헤드리스는 게임 루프가 느려서(초당 몇 프레임) 고정 대기 대신 조건을 기다립니다."""
        try:
            page.wait_for_function(expr, timeout=ms)
            return True
        except Exception:
            return False

    def chk(cond, label):
        log(f"    {'OK ' if cond else 'FAIL'} {label}")
        if not cond:
            failures.append(f"{w}x{h}: {label}")

    log(f"\n=== {w}x{h} ===")
    browser = pw.chromium.launch(executable_path=CHROME, args=[
        "--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    ])
    page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
    base = LIVE or f"http://127.0.0.1:{PORT}"
    page.goto(f"{base}/index.html?battle=1&cls=mage", wait_until="load")
    page.wait_for_function("() => window.__MB_DEBUG && window.MagBattle && window.MagBattle.state().ready", timeout=45000)
    page.wait_for_timeout(700)
    D = "window.__MB_DEBUG"
    # 카메라 없는 환경의 자동 손 조작 시도를 멈춰 판정을 결정적으로 만듭니다(테스트 전용)
    page.evaluate("window.__MB_DEBUG.handOff()")
    ST = "window.__MB_DEBUG.state()"
    ev = page.evaluate
    st = ev(f"{D}.state()")
    log("  ready:", st.get("ready"), "| enemy:", st.get("enemyCls"), "| skills:", st.get("skills"))

    # ── 1. 카메라 미리보기 창(잘림 없는 비율) ──
    ev(f"{D}.panel(true); document.getElementById('mb-video-wrap').classList.add('on')")
    page.wait_for_timeout(200)
    prev = ev("(() => { const r = document.getElementById('mb-video-wrap').getBoundingClientRect(); const cs = getComputedStyle(document.getElementById('mb-video')); return {w: Math.round(r.width), h: Math.round(r.height), fit: cs.objectFit} })()")
    for _ in range(8):                       # 느린 헤드리스에선 펼침 애니메이션을 기다려요
        if prev["w"] / max(1, prev["h"]) > 1.4:
            break
        page.wait_for_timeout(120)
        prev = ev("(() => { const r = document.getElementById('mb-video-wrap').getBoundingClientRect(); const cs = getComputedStyle(document.getElementById('mb-video')); return {w: Math.round(r.width), h: Math.round(r.height), fit: cs.objectFit} })()")
    log(f"  [1] preview box {prev['w']}x{prev['h']} ratio {prev['w']/max(1,prev['h']):.2f} fit={prev['fit']}")
    chk(prev["w"] / max(1, prev["h"]) > 1.4, "preview is wide (16:9-ish), no crop")
    chk(prev["fit"] == "contain", "preview uses object-fit contain")
    ev(f"{D}.panel(false); document.getElementById('mb-video-wrap').classList.remove('on')")

    # ── 2. 손가락 개수 → 1·3·4·5번 기술 (2개=✌️ 비행이라 장전 없음) ──
    for n in (1, 3, 4, 5):
        ev(f"{D}.simulateHand('release'); {D}.simulateHand('fingers', {n})")
        page.wait_for_timeout(70)
        s = ev(f"{D}.state()")
        got = s["hands"]["right"]["loaded"]
        chk(got == n - 1, f"{n} fingers → slot {got} (기대 {n-1})")

    # ── 3. ✌️ 브이 = 하늘날기 (2번 장전 아님) ──
    ev(f"{D}.simulateHand('release'); {D}.simulateHand('peace')")
    page.wait_for_timeout(90)
    s = ev(f"{D}.state()")
    chk(s["hands"]["right"]["shape"] == "two", f"peace shape {s['hands']['right']['shape']} == two")
    chk(s["hands"]["fly"], "peace flies")
    chk(s["hands"]["right"]["loaded"] == 4, f"peace keeps loaded slot {s['hands']['right']['loaded']} == 4 (no 2번 장전)")

    # ── 4. ✌️ 브이 유지 = 실제로 떠오름 ──
    ev(f"{D}.leaveHouse(); {D}.place(0, 10, 0, -6)")   # 집 안(지붕)에 있으면 못 뜨니 밖으로
    page.wait_for_timeout(200)
    ev(f"{D}.simulateHand('release'); {D}.simulateHand('peace')")
    page.wait_for_timeout(320)
    waitjs("() => window.__MB_DEBUG.state().air.me > 0.15", 4000)
    s = ev(f"{D}.state()")
    log("  [4] peace → shape", s["hands"]["right"]["shape"], "fly:", s["hands"]["fly"], "air:", s["air"]["me"])
    chk(s["hands"]["fly"], "peace → fly on")
    chk(s["air"]["me"] > 0.15, f"airborne after peace ({s['air']['me']}m)")
    ev(f"{D}.simulateHand('release'); {D}.quickLand()")
    page.wait_for_timeout(400)

    # ── 5. 손 거리 → 조준 마커 거리(가까이<보통<멀리) ──
    ev(f"{D}.place(0, 10, 0, -6); {D}.setKi(100)")
    for attempt in range(3):
        ev(f"{D}.simulateHand('release')")
        page.wait_for_timeout(300)
        ev(f"{D}.simulateHand('fingers', 1)")
        page.wait_for_timeout(150)
        ev(f"{D}.simulateHand('fist')")
        waitjs("() => window.__MB_DEBUG.state().hands.right.charging === true", 4000)
        cs = ev(f"{D}.state()")
        log(f"  [5] charge try {attempt}: charging", cs["hands"]["right"]["charging"], "basic:", cs["hands"]["right"]["basic"])
        if cs["hands"]["right"]["charging"]:
            break
    chk(cs["hands"]["right"]["charging"], "hand fist starts a skill charge")
    marks = {}
    base = min(20.0, max(5.0, 60 * 0.45))          # 화염구 range 60 → 기본 20m
    for label, d, want in (("near", -0.9, 20 * 0.35), ("mid", 0.0, 20.0), ("far", 1.0, 20 * 1.95)):
        ev(f"{D}.simulateHand('depth', {d})")
        got = waitjs("""() => { const s = window.__MB_DEBUG.state(); const a = s.aim;
            if (!a || !a.pos) return false;
            const m = Math.hypot(a.pos.x - s.pos.x, a.pos.z - s.pos.z);
            return Math.abs(m - %s) < 4; }""" % round(want, 1), 8000)
        page.wait_for_timeout(120)
        a = ev(f"{D}.aim()")
        s = ev(f"{D}.state()")
        m = dist2(s["pos"], a["pos"]) if a.get("pos") else None
        marks[label] = m
        log(f"  [5] depth {d:+.1f} → marker {m if m is None else round(m,1)}m (기대 ~{want:.0f})"
            f" | charging R{s['hands']['right']['charging']} depthH {s['hands']['right']['depth']} settled {got}")
    ok = all(marks[k] is not None for k in marks) and marks["near"] < marks["mid"] < marks["far"]
    chk(ok, f"marker moves near<mid<far ({marks})")
    if ok:
        chk(marks["far"] - marks["near"] > 6, f"near↔far span {(marks['far'] - marks['near']):.1f}m (입체감)")
    ev(f"{D}.simulateHand('release')")
    page.wait_for_timeout(120)

    # ── 5b. 🎯 당겨서 사거리 조준 — 버튼은 제자리, 당기면 사거리 측정, 떼면 그 자리로 발사 ──
    ev(f"{D}.pullCancel(); {D}.simulateHand('release'); {D}.simulateHand('release')")
    page.wait_for_timeout(900)          # 손 차징 발동 큐가 끝날 때까지 (테스트 결정성)
    ev(f"{D}.clearCd(); {D}.setKi(100); {D}.skillSlot(0)")
    page.wait_for_timeout(250)
    RECT = "(() => { const r=document.getElementById('mb-skill').getBoundingClientRect(); return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)] })()"
    box0 = ev(RECT)
    near = ev(f"{D}.pullAim(24, 0)")
    page.wait_for_timeout(100)
    far = ev(f"{D}.pullAim(96, 0)")
    page.wait_for_timeout(150)
    st_pull = ev(ST)
    box1 = ev(RECT)
    log("  [5b] near", near, "far", far, "| aim", st_pull.get("aim"), "| pull", st_pull.get("pull"))
    chk(bool(near and far) and far["dist"] > near["dist"] + 8, f"longer pull → farther range ({near and near['dist']} → {far and far['dist']}m)")
    chk(st_pull["aim"]["markVisible"] and st_pull["aim"].get("rangeRing"), "착탄 마커 + 사거리 링 render while pulling")
    chk(bool(st_pull.get("pull") and st_pull["pull"].get("hud")), "range chip (42m · 오른쪽 …) shown")
    chk(box0 == box1, "skill button stays fixed while pulling")
    # 한 번의 evaluate 안에서 발사 + 그 순간의 lastCast 를 같이 읽어요(손 의도 큐에 덮이지 않게)
    fired = ev(f"(() => {{ const r = {D}.pullFire(); return {{ fire: r, cast: window.MagBattle.state().lastCast }}; }})()")
    fire, lc = fired.get("fire"), fired.get("cast") or {}
    page.wait_for_timeout(150)
    d = dist2(lc.get("aim") or {"x": 0, "z": 0}, (fire or {}).get("aim") or {"x": 9, "z": 9})
    reach = dist2(lc.get("aim") or {"x": 0, "z": 0}, (ev(ST) or {}).get("pos") or {"x": 9, "z": 9}) if lc.get("aim") else 0
    log("  [5b] fired", fire, "lastCast", lc, f"Δ{d:.2f}m reach {reach:.1f}m (잰 {far and far['dist']}m)")
    chk(lc.get("precise") is True and d < 0.6, f"pulled shot lands exactly where released (Δ{d:.2f}m)")
    chk(bool(far) and abs(reach - far["dist"]) < 3, f"pulled shot keeps the measured range ({reach:.1f}m vs {far and far['dist']}m)")
    # 실제 포인터 드래그 경로(버튼 고정 + 당겨서 발사)
    page.wait_for_timeout(1200)
    ev(f"{D}.clearCd(); {D}.setKi(100); {D}.pullCancel()")
    page.wait_for_timeout(200)
    rc = ev("(() => { const r=document.getElementById('mb-skill').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2} })()")
    page.mouse.move(rc["x"], rc["y"])
    page.mouse.down()
    page.wait_for_timeout(60)
    page.mouse.move(rc["x"] - 40, rc["y"] + 4, steps=6)
    page.wait_for_timeout(220)
    st_drag = ev(ST)
    page.mouse.up()
    page.wait_for_timeout(250)
    lc2 = (ev(ST) or {}).get("lastCast") or {}
    log("  [5c] real drag pull:", st_drag.get("pull"), "| aim", st_drag.get("aim"), "| cast", lc2)
    chk(bool(st_drag.get("pull") and st_drag["pull"].get("on")), "real pointer drag starts pull-to-aim")
    drag_d = dist2(lc2.get("aim") or {"x": 0, "z": 0}, st_drag.get("pos") or {"x": 9, "z": 9}) if lc2.get("aim") else 0
    chk(lc2.get("precise") is True and 10 < drag_d < 70, f"real drag release fires at the pulled spot ({drag_d:.0f}m away)")
    # 톡 = 예전처럼 바로 발사 (초보자가 막히지 않게)
    page.wait_for_timeout(1200)
    ev(f"{D}.clearCd(); {D}.setKi(100)")
    page.wait_for_timeout(150)
    page.mouse.move(rc["x"], rc["y"])
    page.mouse.down()
    page.wait_for_timeout(80)
    page.mouse.up()
    page.wait_for_timeout(250)
    lc3 = (ev(ST) or {}).get("lastCast") or {}
    log("  [5d] tap cast:", lc3)
    chk(lc3.get("src") == "button" and lc3.get("precise") is False, "tap still fires right away (default range)")

    # ── 6. 🤙 자동 초점 → 락온 + 자동 조준 ──
    ev(f"{D}.simulateHand('release')")
    page.wait_for_timeout(1200)          # 방금 쏜 기술 쿨타임이 풀릴 때까지
    ev(f"{D}.place(0, 10, 0, -6); {D}.setKi(100)")
    page.wait_for_timeout(200)
    pre = ev(f"{D}.state()")
    log("  [6-pre] hands.focus", pre["hands"].get("focus"), "shape", pre["hands"]["right"]["shape"],
        "focusCalls", pre["lock"].get("calls"), "intents?", ev("window.MagBattle.state().lock"))
    ev(f"{D}.simulateHand('pinky')")
    waitjs("() => window.__MB_DEBUG.state().lock.id === 'bot'", 8000)
    page.wait_for_timeout(150)
    s = ev(f"{D}.state()")
    log("  [6] pinky → focus", s["hands"].get("focus"), "lock:", s["lock"], "aimOn:", s["aim"]["on"],
        "| pos", s["pos"], "foe", s["enemyPos"], "camYaw", s.get("camYaw"))
    chk(s["lock"]["id"] == "bot", "pinky locks the foe")
    ep0 = ev(ST + "['enemyPos']")
    ev(f"{D}.cast(1, 0.9, 'hand')")       # 2번 칸(서리 창) — 아직 안 쓴 기술
    waitjs("() => (window.__MB_DEBUG.state().lastCast||{}).slot === 1", 6000)
    page.wait_for_timeout(120)
    s = ev(f"{D}.state()")
    lc, ep = s["lastCast"], s["enemyPos"]
    log("  [6b] cast with lock →", lc, "| enemy", ep, "| impact", s.get("lastImpact"))
    if lc and lc.get("aim") and lc["slot"] == 1:
        d = dist2(lc["aim"], ep0)
        chk(d < 2.0, f"locked cast aims at foe at cast time (Δ{d:.2f}m) (lock={s['lock']['id']})")
    else:
        chk(False, f"locked cast fired slot 1 (lastCast={lc})")
    ev(f"{D}.simulateHand('release')")
    page.wait_for_timeout(150)

    # ── 7. 상대가 등 뒤(못 찾음)면 초점 안 잡히고 앞으로 발사 ──
    ev(f"{D}.breakLock()")
    page.wait_for_timeout(120)
    ev(f"{D}.setLook(Math.PI, 0)")
    # 카메라가 반대쪽을 다 볼 때까지(최대 2.5초) 기다려요 — 조준은 '그 순간의 camYaw'를 써요
    for _ in range(25):
        page.wait_for_timeout(100)
        cy = ev(ST + "['cam']['yaw']")
        if abs(((cy - 6.2832 + math.pi) % (2 * math.pi)) - math.pi) < 0.08:
            break            # 카메라가 반대쪽을 보게
    s = ev(f"{D}.state()")
    log("  [7] camera turned: camYaw", s.get("camYaw"))
    ev(f"{D}.simulateHand('pinky')")
    waitjs("() => window.__MB_DEBUG.state().lock.hand === true", 8000)
    page.wait_for_timeout(200)
    s = ev(f"{D}.state()")
    log("  [7a] pinky with foe behind → lock", s["lock"]["id"])
    chk(s["lock"]["id"] is None, "no lock when the foe is behind the camera")
    ev(f"{D}.simulateHand('release')")
    page.wait_for_timeout(120)
    ev(f"{D}.setKi(100)")
    yaw_cast = ev(ST + "['cam']['yaw']")
    ev(f"{D}.cast(2, 0.9, 'hand')")
    waitjs("() => (window.__MB_DEBUG.state().lastCast||{}).slot === 2", 6000)
    page.wait_for_timeout(150)
    s = ev(f"{D}.state()")
    lc = s["lastCast"]
    log("  [7b] no-lock cast →", lc, "| camYaw(cast)", yaw_cast, "impact:", s.get("lastImpact"))
    if lc and lc.get("aim"):
        # 카메라가 보는 방향 그대로 나가는지(수동 조준 = 내 앞)
        yaw = yaw_cast
        ax, az = lc["aim"]["x"] - s["pos"]["x"], lc["aim"]["z"] - s["pos"]["z"]
        d = math.hypot(ax, az) or 1
        dot = (ax / d) * math.sin(yaw) + (az / d) * math.cos(yaw)
        chk(dot > 0.95, f"no-lock cast follows camera forward (cos={dot:.2f}, {d:.0f}m)")

    # ── 8. 손날(|) → 공중에서 하강 ──
    ev(f"{D}.place(0, 10, 0, -6); {D}.setAir(7)")
    page.wait_for_timeout(120)
    ev(f"{D}.simulateHand('release')")
    page.wait_for_timeout(120)
    ev(f"{D}.simulateHand('blade')")
    waitjs("() => window.__MB_DEBUG.state().air.me < 1.5", 8000)
    page.wait_for_timeout(200)
    s = ev(f"{D}.state()")
    log("  [8] blade → air", s["air"]["me"], "shape", s["hands"]["right"]["shape"])
    chk(s["air"]["me"] < 1.5, f"blade brings player down ({s['air']['me']}m)")
    ev(f"{D}.simulateHand('release')")

    # ── 9. 가이드·사용법 문구 동기화 ──
    rows = ev("(() => [...document.querySelectorAll('#mb-gg-list li')].map(li => li.textContent.trim()))()")
    log("  [9] guide rows:", len(rows), "→", " / ".join(rows))
    joined = " | ".join(rows)
    for must in ("1~4", "날개", "시선", "초점", "하강"):
        chk(must in joined, f"guide has '{must}'")
    chk("✌️" not in joined, "guide has no ✌️ (removed)")
    doc = ev("(() => document.getElementById('guideModal').textContent)()")
    chk("✌️ 날개" not in doc, "사용법 doc has no '✌️ 날개'")
    chk("자동 초점" in doc, "사용법 doc mentions 자동 초점")
    chk("시선 이동" in doc, "사용법 doc mentions 시선 이동")

    # ── 12. 🤙 새끼손가락 시선 — 손을 옮기면 시선이 따라 돌고, 되돌리면 돌아와요 ──
    ev(f"{D}.leaveHouse(); {D}.place(0, 10, 0, -14); {D}.breakLock(); {D}.setLook(0, 0)")
    page.wait_for_timeout(500)
    ev(f"{D}.simulateHand('release')")
    page.wait_for_timeout(150)
    # 약지가 살짝 따라 들려 '손가락 2개'로 세어져도 새끼로 읽는지(실기기에서 흔한 오인식)
    ev(f"{D}.simulateHand('fingers', 2)")
    page.wait_for_timeout(90)
    ev(f"{D}.simulateHand('pinky', 'ring')")
    page.wait_for_timeout(140)
    s = ev(ST)
    log("  [12] pinky(ring lifted) → shape", s["hands"]["right"]["shape"], "look", s["hands"].get("look"))
    chk(s["hands"]["right"]["shape"] == "pinky", f"pinky reads even with the ring finger slightly up ({s['hands']['right']['shape']})")
    chk(bool(s["hands"].get("look", {}).get("on")), "pinky turns the hand look on")
    look0 = ev(ST + "['cam']['look']")
    yaw0 = ev(ST + "['camYaw']")
    ev(f"{D}.simulateHand('move', {{'x': 0.85, 'y': 0}})")          # 오른쪽으로 85%
    waitjs("() => Math.abs(window.__MB_DEBUG.state().cam.look) > 0.9", 6000)
    page.wait_for_timeout(200)
    s = ev(ST)
    log("  [12] hand right → look", s["cam"]["look"], "camYaw", s["camYaw"], "(was", yaw0, ")")
    chk(s["cam"]["look"] < -0.9, f"hand to the right turns the view right (look {s['cam']['look']}rad)")
    chk(abs(((s["camYaw"] - yaw0 + math.pi) % (2 * math.pi)) - math.pi) > 0.25, f"camera actually turned (camYaw {yaw0}→{s['camYaw']})")
    ev(f"{D}.simulateHand('move', {{'x': 0, 'y': 0.9}})")           # 위로 90%
    waitjs("() => window.__MB_DEBUG.pitch() < -0.4", 6000)
    page.wait_for_timeout(150)
    pit = ev(f"{D}.pitch()")
    log("  [12] hand up → pitch", pit)
    chk(pit < -0.4, f"hand up looks to the sky (pitch {pit}rad)")
    ev(f"{D}.simulateHand('move', {{'x': 0, 'y': 0}})")              # 가운데로
    waitjs("() => Math.abs(window.__MB_DEBUG.state().cam.look) < 0.05", 6000)
    s = ev(ST)
    log("  [12] hand back to centre → look", s["cam"]["look"])
    chk(abs(s["cam"]["look"]) < 0.05, f"hand back to the middle returns the view ({s['cam']['look']})")
    ev(f"{D}.simulateHand('move', {{'x': 0.7, 'y': 0}})")
    page.wait_for_timeout(150)
    held = ev(ST + "['cam']['look']")
    ev(f"{D}.simulateHand('release')")                                # 손을 내리면 그 자리에 멈춰요
    page.wait_for_timeout(400)
    s = ev(ST)
    log("  [12] lowered hand → look", s["cam"]["look"], "(held", held, ")")
    chk(abs(s["cam"]["look"] - held) < 0.08, f"lowering the hand keeps the view where it was ({held}→{s['cam']['look']})")

    # ── 12b. 🤙 손 시선 + 상대 자동 초점 — 넓힌 범위(70m·넓은 시야)에서 50m 앞도 잡혀요 ──
    ev(f"{D}.setLook(0, 0); {D}.breakLock(); {D}.place(0, 10, 0, -40)")
    page.wait_for_timeout(700)
    ev(f"{D}.simulateHand('pinky')")
    ok_lock = waitjs("() => window.__MB_DEBUG.state().lock.id === 'bot'", 8000)
    s = ev(ST)
    log("  [12b] 50m away + pinky → lock", s["lock"]["id"], "why", s["lock"]["why"])
    chk(ok_lock, "pinky locks a foe 50m away (was 46m limit)")
    ev(f"{D}.simulateHand('release')")
    page.wait_for_timeout(200)

    # ── 13. 🎥 인칭 전환 — HUD 한 번 누르기 · 줌(🔍+/🔍−) · 핀치 연동 ──
    ev(f"{D}.leaveHouse(); {D}.place(0, 6, 0, -8); {D}.breakLock()")
    page.wait_for_timeout(400)
    ev(f"{D}.setZoom(1.0)")
    page.wait_for_timeout(200)
    s = ev(ST)
    chk(s["hide"]["inside"] is None, "player is outdoors for the view test")
    vb = ev("(() => { const b = document.getElementById('mb-view'); const r = b.getBoundingClientRect(); return {x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), text: b.textContent, on: b.classList.contains('on')} })()")
    log("  [13] HUD view button", vb)
    chk(vb["w"] >= 40 and vb["h"] >= 26, f"one-touch view button is visible on the HUD ({vb['w']}x{vb['h']})")
    chk("1인칭" in vb["text"], f"button says 1인칭 in 3rd person ({vb['text']})")
    page.click("#mb-view")
    waitjs("() => window.__MB_DEBUG.state().fpK > 0.95", 8000)
    page.wait_for_timeout(200)
    s = ev(ST)
    log("  [13] after tapping the HUD button → fp", s["fp"], "fpK", s["fpK"], "fov", s["fov"], "camPos", s["camPos"], "label", s["viewLabel"])
    chk(s["fp"] is True and s["fpK"] > 0.95, f"HUD button → 1인칭 (fpK {s['fpK']})")
    chk(abs(s["camPos"]["y"] - (1.5 + 0)) < 0.2, f"camera sits at eye height in 1인칭 (y {s['camPos']['y']})")
    chk(s["fov"] > 70, f"1인칭 field of view widens (fov {s['fov']})")
    chk("3인칭" in s["viewLabel"], f"button flips to 3인칭 ({s['viewLabel']})")
    page.click("#mb-zoomout")                                    # 1인칭에서 🔍− → 3인칭
    waitjs("() => window.__MB_DEBUG.state().fpK < 0.05", 8000)
    page.wait_for_timeout(200)
    s = ev(ST)
    log("  [13] 🔍− in 1인칭 → fp", s["fp"], "fpK", s["fpK"], "zoom", s["zoom"], "camPos", s["camPos"])
    chk(s["fp"] is False and s["fpK"] < 0.05, f"🔍− steps back out to 3인칭 (fpK {s['fpK']})")
    chk(abs(s["camPos"]["y"] - 1.5) > 2.5, f"camera pulls back behind the hero (y {s['camPos']['y']})")
    # 3인칭에서 🔍+ 두 번 — 끝까지 당긴 뒤 한 번 더 누르면 1인칭으로
    ev(f"{D}.setZoom(0.7)")
    page.wait_for_timeout(150)
    page.click("#mb-zoomin")
    page.wait_for_timeout(250)
    s = ev(ST)
    chk(s["fp"] is False and s["zoom"] <= 0.63, f"🔍+ first press only closes the distance (zoom {s['zoom']})")
    hint = ev("(() => document.getElementById('mb-zoomin').classList.contains('fpnext'))()")
    chk(bool(hint), "🔍+ shows it is now the '1인칭' step (fpnext)")
    page.click("#mb-zoomin")
    waitjs("() => window.__MB_DEBUG.state().fpK > 0.95", 8000)
    s = ev(ST)
    log("  [13] 🔍+ at the end → fp", s["fp"], "fpK", s["fpK"])
    chk(s["fp"] is True, "one more 🔍+ at the closest distance → 1인칭")
    ev(f"{D}.pinch(1.0)")                                         # 1인칭에서 오므리면(축소) 3인칭
    waitjs("() => window.__MB_DEBUG.state().fpK < 0.05", 8000)
    page.wait_for_timeout(150)
    s = ev(ST)
    log("  [13] pinch out in 1인칭 → fp", s["fp"], "zoom", s["zoom"])
    chk(s["fp"] is False, "pinching out leaves 1인칭")
    ev(f"{D}.pinch(0.45)")                                        # 3인칭에서 더 벌리면(확대) 1인칭
    waitjs("() => window.__MB_DEBUG.state().fpK > 0.95", 8000)
    s = ev(ST)
    log("  [13] pinch in past the end → fp", s["fp"], "fpK", s["fpK"])
    chk(s["fp"] is True, "pinching past the closest distance enters 1인칭")
    ev(f"{D}.setFp(false)")
    page.wait_for_timeout(500)

    # ── 14. HUD 겹침 0 — 새 인칭 버튼이 다른 조작부를 가리지 않는지 ──
    overlap = ev("""() => {
      const ids = ['mb-view','mb-zoomin','mb-zoomout','mb-zoomlv','mb-exit','mb-hub','mb-dock','mb-lact','mb-gestguide','mb-radar','mb-arrow','mb-top','mb-pullhud','mb-hide'];
      const rs = {};
      for (const id of ids) { const e = document.getElementById(id); if (!e) continue; const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
        const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue; rs[id] = r; }
      const hits = [];
      const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const a = rs[ids[i]], b = rs[ids[j]]; if (!a || !b) continue;
        if (ids[i].startsWith('mb-zoom') && ids[j].startsWith('mb-zoom')) continue;   // 같은 줌 열은 한 덩어리
        const ov = area(a, b);
        if (ov > 12) hits.push(`${ids[i]}×${ids[j]} ${Math.round(ov)}px²`);
      }
      return { checked: Object.keys(rs).length, hits };
    }""")
    log("  [14] HUD overlap:", overlap)
    chk(overlap["checked"] >= 10, f"HUD elements measured ({overlap['checked']})")
    # 새 인칭 버튼·줌 열은 무엇과도 겹치지 않아야 해요. 그 밖의 쌍은 예전부터 있던 자잘한 접점(✕×상단 바)이라 기록만 해요
    mine = [h for h in overlap["hits"] if h.startswith("mb-view") or "mb-zoom" in h]
    chk(not mine, f"view button / zoom column overlap nothing ({mine})")
    others = [h for h in overlap["hits"] if h not in mine]
    if others:
        log("  [14] (기존) 다른 HUD 접점:", others)

    # ── 11. 전투 스모크: 자동 초점 상태에서 4개 기술 + 기본 전격이 실제로 맞는지 ──
    ev(f"{D}.setLook(0, 0)")                     # 시선 정면으로
    waitjs("() => Math.abs(((window.__MB_DEBUG.state().cam.yaw % (2*Math.PI)) + 2*Math.PI) % (2*Math.PI) - Math.PI) < 0.12", 9000)

    def focus_now():
        for _ in range(3):
            ev(f"{D}.place(0, 10, 0, 4); {D}.setKi(100); {D}.clearCd()")
            page.wait_for_timeout(150)
            ev(f"{D}.simulateHand('pinky')")
            if waitjs("() => window.__MB_DEBUG.state().lock.id === 'bot'", 6000):
                return True
        return False

    ok_lock = focus_now()
    chk(ok_lock, "auto focus works for the combat smoke test")
    hp0 = ev(ST + "['hp']['enemy']")
    hits = 0
    log(f"  [11] enemy hp {hp0}")
    for slot in (0, 1, 2, 3):
        ev(f"{D}.clearCd(); {D}.setKi(100)")
        ev(f"{D}.place(0, 10, 0, 4)")            # 상대를 6m 앞으로 (짧은 비행 = 확실한 명중 확인)
        page.wait_for_timeout(150)
        before = ev(ST + "['hp']['enemy']")
        ev(f"{D}.cast({slot}, 0.9, 'hand')")
        hit = waitjs(f"() => window.__MB_DEBUG.state().hp.enemy < {before}", 12000)
        after = ev(ST + "['hp']['enemy']")
        hits += 1 if hit else 0
        ss = ev(ST)
        log(f"   skill {slot}: hp {before} → {after}" + ("  OK" if hit else f"  (안 맞음: pos {ss['pos']} foe {ss['enemyPos']} air {ss['air']} over {ss['over']} aim {ss['aim']})")
            + f" lastCast {ev(ST + '[' + chr(39) + 'lastCast' + chr(39) + ']')} impact {ev(ST + '[' + chr(39) + 'lastImpact' + chr(39) + ']')}")
    log(f"   → {hits}/4 기술 명중")
    # 느린 헤드리스(초당 몇 프레임)에선 AI가 프레임 사이에 많이 움직여 명중률이 들쭉날쭉해요 —
    # 여기선 '기술이 나가고 피해가 들어가는가'(스모크)만 봐요. 정확한 조준은 [6b]에서 확인.
    chk(hits >= 1, f"skills deal damage in combat ({hits}/4 hits, 느린 헤드리스)")
    ev(f"{D}.clearCd(); {D}.setKi(100)")
    ev(f"{D}.place(0, 10, 0, 4)")
    page.wait_for_timeout(150)
    b4 = ev(ST + "['hp']['enemy']")
    ev(f"{D}.basic(0.9, 0.4)")
    hb = waitjs(f"() => window.__MB_DEBUG.state().hp.enemy < {b4}", 12000)
    b5 = ev(ST + "['hp']['enemy']")
    log(f"   basic zap: hp {b4} → {b5}" + ("  OK" if hb else "  (안 맞음)"))
    chk(hb, "basic zap hits the foe")
    ev(f"{D}.simulateHand('release')")

    # ── 10. 화면 캡처 ──
    shot = os.path.join(ROOT, "tools", f"battle-{w}x{h}.png")
    page.screenshot(path=shot)
    log("  [10] screenshot:", shot)

    real = [e for e in errors if "favicon" not in e]
    if real:
        for e in real[:8]:
            log("  ⚠ error:", e[:200])
        failures.append(f"{w}x{h}: {len(real)} page errors ({real[0][:60]})")
    browser.close()


def main():
    os.environ["LD_LIBRARY_PATH"] = LIBS
    httpd = None if LIVE else serve()
    failures = []
    from playwright.sync_api import sync_playwright
    sizes = SIZES
    if "--one" in sys.argv:
        a = sys.argv[sys.argv.index("--one") + 1]
        sizes = [tuple(int(x) for x in a.split("x"))]
    with sync_playwright() as pw:
        for s in sizes:
            try:
                run(s, pw, failures)
            except Exception as e:
                failures.append(f"{s}: EXC {e}")
                print(f"  !! EXC {type(e).__name__}: {e}", flush=True)
    if httpd:
        httpd.shutdown()
    print("\n=== 결과 ===")
    if failures:
        for f in failures:
            print(" ✗", f)
        sys.exit(1)
    print(" ✓ 모두 통과")


if __name__ == "__main__":
    main()
