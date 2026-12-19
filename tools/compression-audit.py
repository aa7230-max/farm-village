#!/usr/bin/env python3
"""압축 감사 — 파일군(segment/group)별로 원본·gzip 크기와 중복을 재요.

닌텐도 US 2026/0406103 A1(공개된 출원, 등록 특허 아님)의 원리는
파일/구간마다 전용 신경망(압축 후 1~40KB)으로 다음 바이트를 예측하고
오차만 저장하는 거예요. 팟게임 핫패치는 51개 파일·약 7MB라 파일마다
모델을 붙이면 최소 수십 KB가 늘고, 배경음악(opus)은 이미 엔트로피
부호화가 끝나 있어 신경망이 더 줄이기 어려워요. 그래서 여기서는
그 원리 중 쓸 수 있는 것만 적용해요: 파일군으로 나누고, 필요한
구간만 받고(배경음악 곡 분리), 중복 파일을 없애고, 전송은
GitHub Pages의 gzip에 맡겨요.

    python3 tools/compression-audit.py           # 표 출력
    python3 tools/compression-audit.py --check   # 중복 파일이 있으면 종료코드 1
"""
import collections
import gzip
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def group(rel: str) -> str:
    if rel.startswith("battle/bgm-"):
        return "배경음악(곡별 분리)"
    if rel.startswith("vendor/"):
        return "라이브러리"
    if rel.startswith("assets/models/"):
        return "모델 코드"
    if rel.endswith(".svg"):
        return "아이콘·표지"
    if rel.startswith(("battle/", "titan/", "smash/")):
        return "모드 코드"
    return "본체 코드"


def main() -> int:
    with open(os.path.join(ROOT, "patch-manifest.json"), encoding="utf-8") as f:
        manifest = json.load(f)
    groups = collections.defaultdict(lambda: [0, 0, 0])  # 개수, 원본, gzip
    by_hash = collections.defaultdict(list)
    for entry in manifest["files"]:
        data = open(os.path.join(ROOT, entry["path"]), "rb").read()
        g = groups[group(entry["path"])]
        g[0] += 1
        g[1] += len(data)
        g[2] += len(gzip.compress(data, 9))
        by_hash[entry["sha256"]].append(entry["path"])
    print(f"핫패치 {manifest['version']} · {manifest['count']}개 파일")
    total_raw = total_gz = 0
    for name, (count, raw, gz) in sorted(groups.items(), key=lambda kv: -kv[1][1]):
        total_raw += raw
        total_gz += gz
        print(f"  {name:18s} {count:3d}개  원본 {raw:>9,}B  gzip {gz:>9,}B")
    print(f"  {'합계':18s} {manifest['count']:3d}개  원본 {total_raw:>9,}B  gzip {total_gz:>9,}B")
    # 파일마다 전용 신경망을 붙일 때의 최소 오버헤드(특허: 모델 1~40KB)
    n = manifest["count"]
    print(f"  참고: 파일별 신경망 모델 오버헤드만 {n}개 × 1~40KB = {n}~{n * 40}KB (오차 데이터 별도)")
    dupes = [paths for paths in by_hash.values() if len(paths) > 1]
    if dupes:
        print("  ⚠ 중복 파일:", dupes)
        return 1 if "--check" in sys.argv else 0
    print("  중복 파일 없음")
    return 0


if __name__ == "__main__":
    sys.exit(main())
