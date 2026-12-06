"""Lay the kept narration takes (from the prompter, vo/) onto the film, with no re-render.

    python scripts/vo_mix.py [--film out/film.mp4] [--out out/film-vo.mp4]      (from film/)

Each kept take is cleaned (high-pass, light denoise, gentle compression), trimmed of the audio recorded
before the picture started, cut at its segment's end with a short fade, and written at the segment's
start. The whole voice track is brought to -16 LUFS (-1.5 dBTP) and muxed with the film's video, copied.
Takes are never time-stretched. It reports lines with no kept take, silent or clipped takes, takes
recorded on other timings, and fails if the film is not under 4:00.
"""
import json
import math
import os
import subprocess
import sys
import tempfile

import numpy as np
import soundfile as sf

SR = 48000
FILM_DIR = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
# a light denoise (afftdn at nf=-45, nr=8 keeps quiet harmonics and word tails), gentle compression
FILTERS = "highpass=f=80,afftdn=nr=8:nf=-45,acompressor=threshold=-18dB:ratio=2.5:attack=5:release=80"
FADE = 0.05
LIMIT = 240.0


def load_segments():
    """the narrated segments on the film's clock, from src/script.ts via the prompter's server"""
    out = subprocess.run("npx tsx prompter/server.ts --dump", cwd=FILM_DIR, shell=True, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def _filter(src):
    out = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(src), "-af", FILTERS, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True)
    return np.frombuffer(out.stdout, np.float32).copy()


_delay = None


def chain_delay():
    """the cleaning chain's latency in samples (afftdn's FFT window), measured once with a burst"""
    global _delay
    if _delay is None:
        x = np.zeros(SR, np.float32)
        x[int(0.3 * SR):int(0.6 * SR)] = 0.5 * np.sin(2 * np.pi * 1000 * np.arange(int(0.3 * SR)) / SR)
        with tempfile.TemporaryDirectory() as d:
            src = os.path.join(d, "burst.wav")
            sf.write(src, x, SR, subtype="PCM_16")
            y = _filter(src)
        _delay = max(0, int(np.argmax(np.abs(y) > 0.1)) - int(np.argmax(np.abs(x) > 0.1)))
    return _delay


def clean(path):
    """the take through the cleaning chain, as float32 mono at 48 kHz, with the chain's latency taken out"""
    y = _filter(path)
    d = chain_delay()
    return np.concatenate([y[d:], np.zeros(d, np.float32)]) if d else y


def build_track(segments, kept, takes_dir, sr=SR, process=clean):
    """(the voice track for the whole film, report) — report lists ids under missing, silent, clipped, moved"""
    end = max(s["start"] + s["secs"] for s in segments)
    track = np.zeros(math.ceil(end * sr) + sr, np.float32)
    report = {"missing": [], "silent": [], "clipped": [], "moved": []}
    for s in segments:
        n = kept.get(s["id"])
        wav = os.path.join(takes_dir, s["id"], f"{n}.wav")
        if n is None or not os.path.exists(wav):
            report["missing"].append(s["id"])
            continue
        with open(os.path.join(takes_dir, s["id"], f"{n}.json")) as f:
            meta = json.load(f)
        if abs(meta["start"] - s["start"]) > 1e-3 or abs(meta["secs"] - s["secs"]) > 1e-3:
            report["moved"].append(s["id"])
        peak = float(np.abs(sf.read(wav, dtype="float32")[0]).max(initial=0))
        if peak < 10 ** (-40 / 20):
            report["silent"].append(s["id"])
        elif peak >= 10 ** (-0.5 / 20):
            report["clipped"].append(s["id"])
        x = process(wav)[round(meta["offset"] * sr):][:round(s["secs"] * sr)].copy()
        k = min(len(x), round(FADE * sr))
        if k:
            x[-k:] *= np.linspace(1, 0, k, dtype=np.float32)
        at = round(s["start"] * sr)
        track[at:at + len(x)] += x
    return track, report


def loudnorm(src, dst):
    """two-pass loudnorm to -16 LUFS integrated, -1.5 dBTP"""
    target = "I=-16:TP=-1.5:LRA=11"
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-i", src, "-af", f"loudnorm={target}:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True, check=True)
    m = json.loads(r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1])
    af = (f"loudnorm={target}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
          f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", src, "-af", af, "-ar", str(SR), dst], check=True)


def main():
    arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
    film = os.path.join(FILM_DIR, arg("--film", "out/film.mp4"))
    out = os.path.join(FILM_DIR, arg("--out", "out/film-vo.mp4"))
    vo = os.path.join(FILM_DIR, "vo")
    kept_file = os.path.join(vo, "kept.json")
    kept = json.load(open(kept_file)) if os.path.exists(kept_file) else {}
    segments = load_segments()
    track, report = build_track(segments, kept, os.path.join(vo, "takes"))
    if len(report["missing"]) == len(segments):
        sys.exit("no kept takes yet: record and keep lines in the prompter first")
    raw, norm = os.path.join(FILM_DIR, "out", "vo-track.wav"), os.path.join(FILM_DIR, "out", "vo-track-16lufs.wav")
    sf.write(raw, track, SR, subtype="FLOAT")
    loudnorm(raw, norm)
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", film], capture_output=True, text=True, check=True).stdout)
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", film, "-i", norm, "-map", "0:v", "-map", "1:a", "-c:v", "copy",
                    "-c:a", "aac", "-b:a", "192k", "-t", f"{dur:.3f}", "-movflags", "+faststart", out], check=True)
    final = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out], capture_output=True, text=True, check=True).stdout)
    for k, label in (("missing", "no kept take"), ("silent", "silent"), ("clipped", "clipped"), ("moved", "recorded on other timings (re-record)")):
        if report[k]:
            print(f"{label}: {', '.join(report[k])}")
    print(f"{os.path.relpath(out, FILM_DIR)}: {int(final // 60)}:{final % 60:04.1f}, {len(segments) - len(report['missing'])} of {len(segments)} lines")
    if final >= LIMIT:
        sys.exit(f"the film is {final:.1f} s, over the 4:00 limit")


if __name__ == "__main__":
    main()
