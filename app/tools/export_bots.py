import base64, json, os, time, zipfile, io
from playwright.sync_api import sync_playwright
# where to write the exported characters (the browser prototype's assets/bots folder)
DEST = os.environ.get("BOTS_DIR") or exit("set BOTS_DIR to the folder for the exported characters")
os.makedirs(DEST, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True, args=["--force_high_performance_gpu"])
    pg = b.new_page(viewport={"width": 1280, "height": 720})
    logs = []
    pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}"))
    pg.on("pageerror", lambda e: logs.append("pageerror: " + str(e)))
    pg.goto("http://127.0.0.1:5173/bots.html", wait_until="networkidle")
    time.sleep(2)
    spec = pg.evaluate("botsDebug.rigSpec()")
    with open(os.path.join(DEST, "rig.json"), "w") as f:
        json.dump(spec, f, indent=1)
    for i, bot in enumerate(spec["bots"]):
        b64 = pg.evaluate(f"botsDebug.exportUSDZ({i})")
        data = base64.b64decode(b64)
        path = os.path.join(DEST, f"{bot['id']}.usdz")
        open(path, "wb").write(data)
        z = zipfile.ZipFile(io.BytesIO(data))
        names = z.namelist()
        model = z.read(names[0]).decode()
        joints = next(c["joints"] for c in spec["characters"] if c["id"] == bot["id"])
        print(bot["id"], len(data) // 1024, "KB,", len(names), "files; joints in usda:",
              sum(1 for j in joints if f'"{j["name"]}"' in model), "/", len(joints))
    warns = [l for l in logs if "warn" in l.lower() or "error" in l.lower()]
    print("console warnings/errors:", sorted(set(warns))[:8])
    b.close()
