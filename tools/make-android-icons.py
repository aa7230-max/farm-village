#!/usr/bin/env python3
"""🎨 팜 월드 아이콘(assets/icons/*.png) → 안드로이드 앱 아이콘(mipmap) 만들기.

한 번 돌려 두면 결과물(res/mipmap-*)을 저장소에 함께 올려서,
CI 에서 굳이 Pillow 를 쓰지 않아도 빌드가 되게 해요.
"""
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS = os.path.join(ROOT, "assets", "icons")
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")
BG = (44, 74, 51, 255)  # #2c4a33

DENSITIES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}


def square(img, size):
    img = img.convert("RGBA").resize((size, size), Image.LANCZOS)
    return img


def round_icon(img, size):
    src = img.convert("RGBA").resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size * 4, size * 4), 0)
    from PIL import ImageDraw

    ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(src, (0, 0), mask)
    return out


def foreground(maskable_path, size=432):
    """적응형 아이콘 앞면 — 안전 영역(가운데 66%) 안에 그림이 오게 여백을 더 줘요."""
    src = Image.open(maskable_path).convert("RGBA")
    inner = int(size * 0.62)
    small = src.resize((inner, inner), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    off = (size - inner) // 2
    out.paste(small, (off, off), small)
    return out


def main():
    icon = Image.open(os.path.join(ICONS, "icon-512.png"))
    maskable = os.path.join(ICONS, "maskable-512.png")

    for name, px in DENSITIES.items():
        d = os.path.join(RES, "mipmap-" + name)
        os.makedirs(d, exist_ok=True)
        square(icon, px).save(os.path.join(d, "ic_launcher.png"), "PNG")
        round_icon(icon, px).save(os.path.join(d, "ic_launcher_round.png"), "PNG")

    fg_dir = os.path.join(RES, "mipmap-xxxhdpi")
    os.makedirs(fg_dir, exist_ok=True)
    foreground(maskable).save(os.path.join(fg_dir, "ic_launcher_foreground.png"), "PNG")

    anydpi = os.path.join(RES, "mipmap-anydpi-v26")
    os.makedirs(anydpi, exist_ok=True)
    for fname in ("ic_launcher.xml", "ic_launcher_round.xml"):
        with open(os.path.join(anydpi, fname), "w", encoding="utf-8") as f:
            f.write(
                '<?xml version="1.0" encoding="utf-8"?>\n'
                '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
                '    <background android:drawable="@color/ic_launcher_background" />\n'
                '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n'
                '</adaptive-icon>\n'
            )

    print("✅ 아이콘 만들었어요 → res/mipmap-*")


if __name__ == "__main__":
    main()
