"""Tile recorded debug-stream frames into contact sheets, to look through a session quickly.

    python tools/stream_sheet.py FRAMEDIR [--first 1] [--last N] [--step 5] [--cols 4] [--rows 4]

Writes FRAMEDIR/sheet_<first>-<last>.jpg, one per page of cols x rows frames, each labelled
with its frame number.
"""
import argparse
import os

from PIL import Image, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument("dir")
ap.add_argument("--first", type=int, default=1)
ap.add_argument("--last", type=int, default=0)
ap.add_argument("--step", type=int, default=5)
ap.add_argument("--cols", type=int, default=4)
ap.add_argument("--rows", type=int, default=4)
ap.add_argument("--width", type=int, default=480)
a = ap.parse_args()

frames = sorted(int(f[2:7]) for f in os.listdir(a.dir) if f.startswith("f_") and f.endswith(".jpg"))
last = a.last or (frames[-1] if frames else 0)
picks = [n for n in frames if a.first <= n <= last][:: a.step]
per = a.cols * a.rows
for i in range(0, len(picks), per):
    page = picks[i:i + per]
    imgs = [Image.open(os.path.join(a.dir, f"f_{n:05d}.jpg")) for n in page]
    w = a.width
    h = int(w * imgs[0].height / imgs[0].width)
    sheet = Image.new("RGB", (w * a.cols, h * ((len(page) + a.cols - 1) // a.cols)), "black")
    for k, (n, im) in enumerate(zip(page, imgs)):
        x, y = (k % a.cols) * w, (k // a.cols) * h
        sheet.paste(im.resize((w, h)), (x, y))
        d = ImageDraw.Draw(sheet)
        d.rectangle([x, y + h - 22, x + 70, y + h], fill="black")
        d.text((x + 6, y + h - 18), f"#{n}", fill="white")
    name = os.path.join(a.dir, f"sheet_{page[0]:05d}-{page[-1]:05d}.jpg")
    sheet.save(name, quality=85)
    print(name)
