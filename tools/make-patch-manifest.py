#!/usr/bin/env python3
"""🧾 핫패치 목록(patch-manifest.json) 만들기.

앱(PatchManager.java)은 이 목록을 보고 **바뀐 웹 코드 파일만** 내려받아 적용해요.
그래서 이 파일은 웹 코드를 고친 뒤에 다시 만들어 두어야 해요.

    python3 tools/make-patch-manifest.py            # patch-manifest.json 새로 쓰기
    python3 tools/make-patch-manifest.py --check    # 지금 파일이 최신인지만 확인(다르면 종료코드 1)

목록에 넣는 것: 화면·코드 파일만 (index.html, game.js, pwa.js, sw.js, manifest.webmanifest,
version.json, battle/**, titan/**, smash/**, vendor/*.js, assets 안의 *.js)
목록에서 빼는 것: 손 인식 모델·큰 그림·3D 모델 같은 무거운 파일(약 40MB)과 문서(*.md, *.txt)
→ 무거운 파일은 APK 안(assets/www)에 그대로 두고, 바뀐 코드만 받으므로 패치가 가벼워요.

`version` 은 version.json 의 버전을 그대로 적어요. 앱은 이 값이 서버의 최신 버전과
다를 때 패치를 적용하지 않고(반쯤 섞인 코드를 만들지 않으려고) 새 APK 를 안내해요.
"""
import hashlib
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "patch-manifest.json")

ROOT_FILES = [
    "index.html",
    "game.js",
    "pwa.js",
    "sw.js",
    "manifest.webmanifest",
    "version.json",
    "integrations.js",
]
CODE_EXT = {".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".svg"}
SCAN_DIRS = ["battle", "titan", "smash", "vendor", "assets"]
SKIP_DIR_NAMES = {"node_modules", ".git", "__pycache__"}
# 큰 파일이 들어 있는 폴더 — 코드가 아니라 모델·그림·음원이라 패치에 넣지 않아요
SKIP_PREFIXES = ("vendor/mediapipe/",)


def wanted(rel: str) -> bool:
    if rel in SKIP_PREFIXES or any(rel.startswith(p) for p in SKIP_PREFIXES):
        return False
    if rel.startswith("android/") or rel.startswith("tools/"):
        return False
    ext = os.path.splitext(rel)[1].lower()
    if ext not in CODE_EXT:
        return False
    # vendor 는 *.js 만 (나머지 없는 편이지만 확실히)
    if rel.startswith("vendor/") and ext not in {".js", ".mjs"}:
        return False
    # assets 는 *.js 만 (그림·모델은 APK 에 그대로). 단 POT GAME 표지 SVG는 핫패치로 교체해요
    if rel.startswith("assets/") and ext != ".js" and rel not in ("assets/cover/pot-game-cover.svg","assets/icons/icon.svg","assets/icons/maskable.svg","assets/icons/pot-icon-v38.svg","assets/icons/pot-maskable-v38.svg","assets/icons/pot-apple-v38.svg"):
        return False
    return True


def collect() -> list:
    files = []
    for name in ROOT_FILES:
        path = os.path.join(ROOT, name)
        if os.path.isfile(path):
            files.append(name)
        else:
            print("⚠ 없음: " + name, file=sys.stderr)
    for d in SCAN_DIRS:
        base = os.path.join(ROOT, d)
        if not os.path.isdir(base):
            continue
        for cur, dirs, names in os.walk(base):
            dirs[:] = [x for x in dirs if x not in SKIP_DIR_NAMES]
            for n in names:
                full = os.path.join(cur, n)
                rel = os.path.relpath(full, ROOT).replace(os.sep, "/")
                if wanted(rel):
                    files.append(rel)
    return sorted(set(files))


def build() -> dict:
    version = ""
    try:
        with open(os.path.join(ROOT, "version.json"), encoding="utf-8") as f:
            version = str(json.load(f).get("version", ""))
    except Exception as e:  # noqa: BLE001
        print("⚠ version.json 을 읽지 못했어요: %s" % e, file=sys.stderr)

    out = []
    for rel in collect():
        full = os.path.join(ROOT, rel)
        data = open(full, "rb").read()
        out.append({
            "path": rel,
            "size": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
        })
    return {
        "version": version,
        "count": len(out),
        "total": sum(x["size"] for x in out),
        "files": out,
    }


def render(data: dict) -> str:
    # 사람이 읽기 좋게 한 파일에 한 줄
    lines = ["{",
             '  "version": %s,' % json.dumps(data["version"], ensure_ascii=False),
             '  "count": %d,' % data["count"],
             '  "total": %d,' % data["total"],
             '  "note": "핫패치 대상 웹 코드 파일 목록 — tools/make-patch-manifest.py 로 다시 만들어요",',
             '  "files": [']
    for i, f in enumerate(data["files"]):
        comma = "," if i < len(data["files"]) - 1 else ""
        lines.append('    {"path": %s, "size": %d, "sha256": "%s"}%s'
                     % (json.dumps(f["path"], ensure_ascii=False), f["size"], f["sha256"], comma))
    lines.append("  ]")
    lines.append("}")
    return "\n".join(lines) + "\n"


def main() -> int:
    check = "--check" in sys.argv
    text = render(build())
    if check:
        old = ""
        if os.path.isfile(OUT):
            old = open(OUT, encoding="utf-8").read()
        if old != text:
            print("❌ patch-manifest.json 이 최신이 아니에요 — tools/make-patch-manifest.py 를 실행해 주세요.")
            return 1
        print("✅ patch-manifest.json 최신")
        return 0
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(text)
    data = json.loads(text)
    print("✅ patch-manifest.json — 파일 %d개, %.1f KB (version %s)"
          % (data["count"], data["total"] / 1024.0, data["version"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
