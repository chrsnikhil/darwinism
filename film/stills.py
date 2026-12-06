"""Render contact sheets of the film: python stills.py name seg:secs seg:secs ... (four per sheet)
   seg is a segment id from src/script.ts, secs the time into it. Writes out/<name>-<n>.png"""
import json, re, subprocess, sys

src = open("src/script.ts", encoding="utf-8").read()
segs = re.findall(r'id: "(\w+)", secs: ([\d.]+)', src)
start, at = {}, 0
for sid, secs in segs:
    start[sid] = at
    at += round(float(secs) * 24)
name, picks = sys.argv[1], sys.argv[2:]
frames = []
for p in picks:
    sid, _, sec = p.partition(":")
    frames.append(start[sid] + round(float(sec or 0) * 24))
for i in range(0, len(frames), 4):
    out = f"out/{name}-{i // 4}.png"
    for attempt in range(3):
        if subprocess.run(["npx", "remotion", "still", "src/index.ts", "Contact", out, "--props", json.dumps({"at": frames[i:i + 4]}), "--log", "error"], shell=True).returncode == 0:
            break
    print(out, frames[i:i + 4])
print("total frames", at, "=", round(at / 24, 1), "s")
