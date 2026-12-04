"""Pull pictures of the app's windows off the iPhone (over USB) for a design review.

The app answers on port 8099 (see DebugStream / BotStage.design): /panel?name=...&tab=... draws
one window in a given state and returns a PNG; /theme?main=...&border=... changes the look live.

    python tools/design_review.py OUTDIR              all windows, in their main states, plus a sheet
    python tools/design_review.py OUTDIR --theme "border=4&shadow=6"   apply a theme first
    python tools/design_review.py --theme "main=ff6b6b"                just change the theme
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import phone_stream as ps  # noqa: E402

SHOTS = [
    ("main-agents", "name=main&tab=agents"),
    ("main-market", "name=main&tab=market"),
    ("main-activity", "name=main&tab=activity"),
    ("main-settings", "name=main&tab=settings"),
    ("main-hover", "name=main&tab=agents&hover=main-open-watcher"),
    ("card-task", "name=card&cardTab=task&agent=watcher"),
    ("card-talk", "name=card&cardTab=talk&agent=watcher"),
    ("card-moves", "name=card&cardTab=moves&agent=watcher"),
    ("widget-watcher", "name=widget-watcher"),
    ("widget-newsreader", "name=widget-newsreader"),
    ("home", "name=home"),
    ("control", "name=control"),
    ("alert", "name=alert&alert=yieldscout"),
    ("youtube", "name=youtube"),
]


def get(path):
    device = ps.usb_device()
    if device is None:
        raise SystemExit("no iPhone on USB")
    s = ps.open_port(device, ps.PORT)
    s.settimeout(20)
    s.sendall(f"GET {path} HTTP/1.1\r\nHost: phone\r\n\r\n".encode())
    data = b""
    while True:
        chunk = s.recv(65536)
        if not chunk:
            break
        data += chunk
    s.close()
    head, _, body = data.partition(b"\r\n\r\n")
    return head.decode(errors="replace"), body


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out", nargs="?")
    ap.add_argument("--theme", default="")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    if a.theme:
        print(get("/theme?" + a.theme)[1].decode().strip())
    if not a.out:
        return
    os.makedirs(a.out, exist_ok=True)
    files = []
    for name, query in SHOTS:
        if a.only and not any(o in name for o in a.only.split(",")):
            continue
        head, body = get("/panel?" + query)
        if not body.startswith(b"\x89PNG"):
            print(f"{name}: {body[:80]!r}")
            continue
        path = os.path.join(a.out, f"{name}.png")
        open(path, "wb").write(body)
        files.append((name, path))
        print(f"{name}: {len(body) // 1024} KB")
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        return
    # one sheet: every picture on a mid-grey ground (as a room would be), labelled
    ims = [(n, Image.open(p).convert("RGBA")) for n, p in files]
    if not ims:
        return
    cell_w = 760
    rows = []
    row, row_w, row_h = [], 0, 0
    for n, im in ims:
        scale = min(1, cell_w / im.width)
        im = im.resize((int(im.width * scale), int(im.height * scale)))
        if row and row_w + im.width > 2300:
            rows.append((row, row_h))
            row, row_w, row_h = [], 0, 0
        row.append((n, im))
        row_w += im.width + 30
        row_h = max(row_h, im.height + 40)
    rows.append((row, row_h))
    sheet = Image.new("RGBA", (2330, sum(h for _, h in rows) + 20), (128, 132, 138, 255))
    d = ImageDraw.Draw(sheet)
    y = 10
    for row, h in rows:
        x = 15
        for n, im in row:
            sheet.alpha_composite(im, (x, y + 26))
            d.text((x, y + 6), n, fill=(255, 255, 255, 255))
            x += im.width + 30
        y += h
    sheet.convert("RGB").save(os.path.join(a.out, "sheet.jpg"), quality=88)
    print("sheet:", os.path.join(a.out, "sheet.jpg"))


if __name__ == "__main__":
    main()
