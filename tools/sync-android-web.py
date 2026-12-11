#!/usr/bin/env python3
"""🌾 팜 월드 웹 파일 → 안드로이드 앱 assets/www 로 복사.

APK 안에서 index.html·game.js·battle/·assets/·vendor/mediapipe/ 등이
하나도 빠지지 않고 그대로 열리도록 저장소 뿌리의 웹 파일을 통째로 담아요.
(웹 GitHub Pages 는 이 스크립트와 무관하게 지금처럼 동작합니다.)
"""
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.path.join(ROOT, "android", "app", "src", "main", "assets", "www")

FILES = ["index.html", "game.js", "pwa.js", "sw.js", "manifest.webmanifest", "version.json", "patch-manifest.json"]
DIRS = ["battle", "assets", "vendor", "hideseek"]
SKIP = {".git", ".github", "node_modules", ".DS_Store"}


def main() -> int:
    if os.path.isdir(DEST):
        shutil.rmtree(DEST)
    os.makedirs(DEST, exist_ok=True)

    missing = []
    for name in FILES:
        src = os.path.join(ROOT, name)
        if not os.path.isfile(src):
            missing.append(name)
            continue
        shutil.copy2(src, os.path.join(DEST, name))

    for name in DIRS:
        src = os.path.join(ROOT, name)
        if not os.path.isdir(src):
            missing.append(name + "/")
            continue
        dst = os.path.join(DEST, name)

        def ignore(_dir, names):
            return [n for n in names if n in SKIP]

        shutil.copytree(src, dst, ignore=ignore)

    if missing:
        print("❌ 웹 파일이 없어요: " + ", ".join(missing), file=sys.stderr)
        return 1

    total = 0
    count = 0
    for base, _dirs, files in os.walk(DEST):
        for f in files:
            total += os.path.getsize(os.path.join(base, f))
            count += 1

    # 꼭 있어야 하는 손 인식 파일 확인
    must = [
        "index.html",
        "game.js",
        "vendor/mediapipe/vision_bundle.mjs",
        "vendor/mediapipe/wasm/vision_wasm_internal.wasm",
        "vendor/mediapipe/hand_landmarker.task",
        "battle/handworker.js",
        "battle/gesture.js",
    ]
    for rel in must:
        if not os.path.isfile(os.path.join(DEST, rel)):
            print("❌ 앱에 들어가야 할 파일이 없어요: " + rel, file=sys.stderr)
            return 1

    print(f"✅ 앱에 담았어요: {count}개 파일 · {total / 1024 / 1024:.1f} MB → android/app/src/main/assets/www")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
