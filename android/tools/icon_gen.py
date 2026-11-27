# -*- coding: utf-8 -*-
"""生成安卓各密度启动图标（从 512 原图缩放）。

用法：py tools\\icon_gen.py
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))   # android/tools -> android -> 项目根
SRC = os.path.join(ROOT, "icons", "icon-512.png")
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")

# 传统 launcher 图标尺寸（48dp）
DENSITIES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}


def main():
    if not os.path.exists(SRC):
        print("找不到源图：", SRC)
        return 1
    img = Image.open(SRC).convert("RGBA")
    for folder, size in DENSITIES.items():
        out_dir = os.path.join(RES, folder)
        os.makedirs(out_dir, exist_ok=True)
        out = os.path.join(out_dir, "ic_launcher.png")
        img.resize((size, size), Image.LANCZOS).save(out, "PNG")
        print("%-24s %dx%d  %d bytes" % (folder, size, size, os.path.getsize(out)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
