"""python -m pytest scripts/test_vo_mix.py -q   (from film/)"""
import json
import os
import sys

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vo_mix  # noqa: E402

SR = 48000


def raw(path):
    return sf.read(path, dtype="float32")[0]


def tone(secs, at, length, amp=0.5):
    """a 1 kHz burst `length` s long starting `at` s into a clip `secs` long"""
    x = np.zeros(int(secs * SR), np.float32)
    i = int(at * SR)
    n = min(int(length * SR), len(x) - i)
    x[i:i + n] = amp * np.sin(2 * np.pi * 1000 * np.arange(n) / SR)
    return x


def take(root, seg_id, n, audio, meta):
    d = root / "takes" / seg_id
    d.mkdir(parents=True, exist_ok=True)
    sf.write(d / f"{n}.wav", audio, SR, subtype="PCM_16")
    (d / f"{n}.json").write_text(json.dumps(meta))


def onset(track, threshold=0.1):
    return int(np.argmax(np.abs(track) > threshold)) / SR


SEGS = [{"id": "a", "start": 1.0, "secs": 2.0}, {"id": "b", "start": 4.0, "secs": 2.0}, {"id": "c", "start": 7.0, "secs": 1.0}]


def build(root, kept, segs=SEGS):
    return vo_mix.build_track(segs, kept, root / "takes", process=raw)


def test_takes_land_at_their_segment_start(tmp_path):
    take(tmp_path, "a", 1, tone(2.6, 0.3 + 0.2, 0.5), {"start": 1.0, "secs": 2.0, "offset": 0.3, "peak": -6})
    take(tmp_path, "b", 2, tone(2.6, 0.25 + 0.2, 0.5), {"start": 4.0, "secs": 2.0, "offset": 0.25, "peak": -6})
    track, report = build(tmp_path, {"a": 1, "b": 2})
    assert abs(onset(track) - 1.2) < 0.01
    assert abs(onset(track[int(3.5 * SR):]) + 3.5 - 4.2) < 0.01
    assert report["missing"] == ["c"]


def test_take_is_cut_at_its_segment_end(tmp_path):
    take(tmp_path, "a", 1, tone(2.6, 0.0, 2.6), {"start": 1.0, "secs": 2.0, "offset": 0.3, "peak": -6})
    track, _ = build(tmp_path, {"a": 1})
    assert np.abs(track[int(3.0 * SR) + 1:]).max() == 0
    assert np.abs(track[int(2.5 * SR):int(2.9 * SR)]).max() > 0.4


def test_silent_and_clipped_takes_are_reported(tmp_path):
    take(tmp_path, "a", 1, np.zeros(int(2.6 * SR), np.float32), {"start": 1.0, "secs": 2.0, "offset": 0.3, "peak": -120})
    take(tmp_path, "b", 1, np.sign(tone(2.6, 0.3, 1.0, 1.0)).astype(np.float32), {"start": 4.0, "secs": 2.0, "offset": 0.3, "peak": 0})
    _, report = build(tmp_path, {"a": 1, "b": 1})
    assert report["silent"] == ["a"]
    assert report["clipped"] == ["b"]


def test_a_take_recorded_on_other_timings_is_reported(tmp_path):
    take(tmp_path, "a", 1, tone(2.6, 0.5, 0.5), {"start": 1.5, "secs": 2.0, "offset": 0.3, "peak": -6})
    _, report = build(tmp_path, {"a": 1})
    assert report["moved"] == ["a"]


def test_clean_keeps_the_length(tmp_path):
    p = tmp_path / "t.wav"
    sf.write(p, tone(1.0, 0.1, 0.5), SR, subtype="PCM_16")
    out = vo_mix.clean(p)
    assert out.dtype == np.float32
    assert abs(len(out) - SR) < 100
