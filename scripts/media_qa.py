"""Hearth media QA: checks loop seams, loudness and sizes of processed scenes.

    python -I scripts/media_qa.py [scene-id …]

For each scene in src/scenes.json:
  * Video: plays the loop exactly as the app does (frames [0, L) then back to 0) three times,
    measures the picture change at each seam against normal frame-to-frame change, and writes
    a seam contact sheet + a 3× seam preview clip to assets-raw/review/qa/.
  * Video: looks for damaged frames (scrambled blocks that differ from both neighbours) and
    repeated ones. The first ocean loop had both: its source file is corrupt in places.
  * Audio: decodes both encodes, loops [h, h+L) three times as the Web Audio player does
    (also with a simulated 2112-sample AAC priming offset), and looks for clicks (sample jumps)
    and level dips at the seams. Measures integrated loudness and true peak.
  * Sizes against the budgets in docs/PLAN.md.
Writes assets-raw/review/qa/report.json and prints a summary; exits 1 on any failure.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
QA = ROOT / "assets-raw" / "review" / "qa"
SR = 48000
MB = 1024 * 1024


def run(*args: str) -> bytes:
    return subprocess.run(args, check=True, capture_output=True).stdout


def probe(path: Path) -> dict:
    out = run("ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path))
    return json.loads(out)


# ---------------------------------------------------------------------------------- video
def gray_frames(path: Path, w: int = 320, h: int = 180) -> np.ndarray:
    raw = run("ffmpeg", "-v", "error", "-i", str(path), "-vf", f"scale={w}:{h},format=gray",
              "-f", "rawvideo", "-")
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w).astype(np.float32)


def damaged_frames(path: Path, w: int = 960, h: int = 540) -> tuple[list[int], list[int]]:
    """Frames whose blocks stand out from both neighbours in brightness and in colour, and frames
    that repeat the one before in a moving picture. Thresholds were set on the corrupt ocean source
    (found) and on the five clean scenes (nothing found)."""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(path), "-vf", f"scale={w}:{h}:flags=area",
                          "-pix_fmt", "yuv444p", "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    assert p.stdout
    a = b = None
    rows = []
    while len(raw := p.stdout.read(w * h * 3)) == w * h * 3:
        c = np.frombuffer(raw, np.uint8).reshape(3, h, w).astype(np.int16)
        if a is not None:
            blocks = np.abs(2 * b - a - c).reshape(3, h // 20, 20, w // 20, 20).mean(axis=(2, 4)) / 2
            # Damage covers many blocks. The worst 20 are skipped: one snowflake near the lens can
            # fill those by itself.
            worst = [np.sort(x, axis=None)[-60:-20].mean() for x in (blocks[0], blocks[1:].max(axis=0))]
            rows.append((*worst, np.abs(c[0] - b[0]).mean()))
        a, b = b, c
    r = np.array(rows)
    local = np.array([np.median(r[max(0, i - 20):i + 21], axis=0) for i in range(len(r))])
    ratio = r / np.maximum(local, 0.5)
    # The absolute floors leave out near-static scenes, where a keyframe's fresh grain stands out.
    broken = (ratio[:, 0] > 1.52) & (ratio[:, 1] > 1.52) & (r[:, 0] > 3) & (r[:, 1] > 0.8)
    repeated = (r[:, 2] < 0.1 * local[:, 2]) & (local[:, 2] > 0.5)
    # A slow clip padded out to 30 fps: so many frames are repeats that the typical step is one too.
    # Measured against the larger steps nearby. A near-still scene has a few such frames; not a tenth.
    steps = np.array([np.percentile(r[max(0, i - 20):i + 21, 2], 85) for i in range(len(r))])
    padded = (r[:, 2] < 0.2 * steps) & (steps > 0.5)
    if padded.mean() > 0.1:
        repeated |= padded
    return [int(i) + 1 for i in np.where(broken)[0]], [int(i) + 2 for i in np.where(repeated)[0]]


def video_qa(scene: dict, out: dict) -> list[str]:
    fails: list[str] = []
    path = PUB / scene["video"]["sources"]["1080"]
    info = probe(path)
    vs = next(s for s in info["streams"] if s["codec_type"] == "video")
    num, den = (int(x) for x in vs["avg_frame_rate"].split("/"))
    fps = num / den
    frames = gray_frames(path)
    L = round(scene["video"]["loopSeconds"] * fps)
    H = round(scene["video"]["handleSeconds"] * fps)
    out["video"] = {"fps": fps, "frames": len(frames), "loopFrames": L, "handleFrames": H,
                    "profile": vs.get("profile"), "codec": vs.get("codec_name"),
                    "width": vs.get("width"), "height": vs.get("height")}
    if len(frames) < L + H - 1:
        fails.append(f"video has {len(frames)} frames, expected ≥ {L + H}")
        return fails

    loop = frames[:L]
    played = np.concatenate([loop, loop, loop, loop[:12]])  # three seams
    diffs = np.abs(np.diff(played, axis=0)).mean(axis=(1, 2))
    normal = np.median(diffs)
    p95 = np.percentile(diffs, 95)
    seams = [L * k - 1 for k in (1, 2, 3)]  # diff index between frame L-1 and the next frame 0
    seam_vals = [float(diffs[i]) for i in seams]
    # Compare each seam with the frames right around it (a jump is a local outlier).
    local = []
    for i in seams:
        around = np.concatenate([diffs[max(0, i - 8):i], diffs[i + 1:i + 9]])
        local.append(float(diffs[i]) / max(float(np.median(around)), 1e-6))
    ratio = max(local)
    # Keyframes refresh grain on static scenes and cause a small step every GOP throughout the
    # video; a seam that is no worse than a typical keyframe step is invisible in practice.
    pict = run("ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "frame=pict_type",
               "-of", "csv=p=0", str(path)).decode().split()
    kf = [i - 1 for i, t in enumerate(pict[:L]) if t.startswith("I") and 0 < i < L]
    kf_step = float(np.median(diffs[kf])) if kf else 0.0
    kf_ratio = max(seam_vals) / max(kf_step, 1e-6) if kf else 99.0
    # The handle must match the head of the loop (it is what B shows while A fades out).
    handle_err = float(np.abs(frames[L:L + H] - frames[:H]).mean()) if H else 0.0
    out["video"].update({
        "medianFrameDiff": round(float(normal), 3), "p95FrameDiff": round(float(p95), 3),
        "seamFrameDiff": [round(v, 3) for v in seam_vals], "seamRatio": round(ratio, 2),
        "seamLocalRatios": [round(x, 2) for x in local],
        "keyframeStep": round(kf_step, 3), "seamVsKeyframe": round(kf_ratio, 2),
        "handleMismatch": round(handle_err, 3),
    })
    if ratio > 1.8 and kf_ratio > 1.6:
        fails.append(f"video seam jump: {ratio:.2f}× the surrounding frame change and "
                     f"{kf_ratio:.2f}× a normal keyframe step")
    # The handle and the head are the same source frames, encoded at different points of the
    # file, so they differ by encoder noise. On fine detail (foliage, white water) that noise is
    # larger; it is only a problem if it is also large next to the scene's own frame-to-frame
    # motion, or if the content is misaligned (which shows as a much larger error).
    if handle_err > 2.0 and handle_err > 0.8 * normal:
        fails.append(f"video handle differs from loop head (mean abs {handle_err:.2f}, "
                     f"{handle_err / max(normal, 1e-6):.2f}× the normal frame change)")

    broken, repeated = damaged_frames(path)
    out["video"].update({"brokenFrames": broken, "repeatedFrames": repeated})
    if broken:
        fails.append(f"frames that look damaged: {broken[:12]}")
    if repeated:
        fails.append(f"{len(repeated)} repeated frames: {repeated[:12]}")

    # Human review material: frames around the seam, and the seam rendered 3× as a clip.
    QA.mkdir(parents=True, exist_ok=True)
    sid = scene["id"]
    t0 = (L - 6) / fps
    run("ffmpeg", "-v", "error", "-y", "-i", str(path), "-filter_complex",
        f"[0:v]trim=end_frame={L},setpts=PTS-STARTPTS,split=2[a][b];"
        f"[a]trim=start={t0},setpts=PTS-STARTPTS[x];[b]trim=end_frame=6,setpts=PTS-STARTPTS[y];"
        "[x][y]concat=n=2:v=1,scale=480:-2,tile=6x2:padding=4:color=0x111111",
        "-frames:v", "1", str(QA / f"{sid}-video-seam.jpg"))
    # Build the 3× loop exactly as played (loop portion only), keep ±3 s around each seam.
    concat = QA / f"{sid}-loop3.txt"
    loop_only = QA / f"{sid}-loop-only.mp4"
    run("ffmpeg", "-v", "error", "-y", "-i", str(path), "-vf", f"trim=end_frame={L},setpts=PTS-STARTPTS",
        "-c:v", "libx264", "-crf", "16", "-preset", "fast", str(loop_only))
    concat.write_text("".join(f"file '{loop_only.name}'\n" for _ in range(3)), encoding="utf8")
    clip = QA / f"{sid}-video-seam-x3.mp4"
    Ls = L / fps
    sel = "+".join(f"between(t,{k * Ls - 3:.3f},{k * Ls + 3:.3f})" for k in (1, 2))
    run("ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(concat), "-vf",
        f"select='{sel}',setpts=N/FRAME_RATE/TB,scale=960:-2", "-an", "-c:v", "libx264", "-crf", "20",
        str(clip))
    return fails


# ---------------------------------------------------------------------------------- audio
def pcm(path: Path) -> np.ndarray:
    raw = run("ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-")
    return np.frombuffer(raw, np.float32).reshape(-1, 2)


def loudness(path: Path) -> tuple[float, float]:
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af",
                        "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True)
    txt = p.stderr[p.stderr.rfind("Summary:"):]
    i = float(txt.split("I:")[1].split("LUFS")[0])
    tp = float(txt.split("Peak:")[1].split("dBFS")[0])
    return i, tp


def seam_analysis(buf: np.ndarray, start: int, length: int) -> dict:
    loop = buf[start:start + length]
    played = np.concatenate([loop, loop, loop, loop[: SR // 2]])
    mono = played.mean(axis=1)
    # Clicks: a seam discontinuity shows up as a sample-to-sample jump far above the local norm.
    d = np.abs(np.diff(mono))
    global_p999 = float(np.percentile(d, 99.9))
    seam_jumps = []
    dips = []
    win = SR // 20  # 50 ms RMS windows
    rms_all = np.sqrt(np.convolve(mono ** 2, np.ones(win) / win, mode="valid"))
    med_rms = float(np.median(rms_all))
    def dip_at(s: int) -> float:
        around = rms_all[max(0, s - SR):s + SR]
        return float(20 * np.log10(max(around.min(), 1e-9) / max(med_rms, 1e-9)))
    for k in (1, 2, 3):
        s = k * length
        seam_jumps.append(float(d[s - 48:s + 48].max()))
        dips.append(dip_at(s))
    # The sound's own natural dips (fire is bursty, waves breathe): the seam must not be worse.
    natural = [dip_at(s) for s in range(SR, length - SR, SR // 2)]
    return {"globalJumpP999": round(global_p999, 5), "seamJumpMax": round(max(seam_jumps), 5),
            "clickRatio": round(max(seam_jumps) / max(global_p999, 1e-9), 2),
            "worstDipDb": round(min(dips), 2),
            "naturalDipP5Db": round(float(np.percentile(natural, 5)), 2)}


def audio_qa(scene: dict, out: dict) -> list[str]:
    fails: list[str] = []
    a = scene["audio"]
    L = round(a["loopSeconds"] * SR)
    h = round(a["handleSeconds"] * SR)
    out["audio"] = {}
    for key in ("m4a", "webm"):
        path = PUB / a[key]
        buf = pcm(path)
        res: dict = {"seconds": round(len(buf) / SR, 3)}
        for label, offset in (("exact", 0), ("priming2112", 2112)):
            st = h + offset
            if st + L > len(buf):
                st = max(0, len(buf) - L)
            res[label] = seam_analysis(buf, st, L)
            # A click is a jump clearly above anything in the normal signal.
            if res[label]["clickRatio"] > 1.5:
                fails.append(f"{key} ({label}): possible click at loop seam ({res[label]['clickRatio']}×)")
            if res[label]["worstDipDb"] < res[label]["naturalDipP5Db"] - 1.5:
                fails.append(f"{key} ({label}): level dip {res[label]['worstDipDb']} dB near seam "
                             f"(natural 5th pct {res[label]['naturalDipP5Db']} dB)")
        i, tp = loudness(path)
        res["integratedLufs"] = i
        res["truePeakDbtp"] = tp
        if abs(i - (-24)) > 1.0:
            fails.append(f"{key}: loudness {i} LUFS (target −24 ±1)")
        if tp > -2.0 + 0.3:  # small allowance for codec overshoot
            fails.append(f"{key}: true peak {tp} dBTP above −2")
        out["audio"][key] = res

    # Listening material: the loop seam rendered three times in a row (±4 s around each).
    QA.mkdir(parents=True, exist_ok=True)
    buf = pcm(PUB / a["m4a"])
    loop = buf[h:h + L]
    seams = np.concatenate([np.concatenate([loop[-4 * SR:], loop[:4 * SR]]) for _ in range(3)])
    wav = QA / f"{scene['id']}-audio-seam-x3.wav"
    import wave
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(seams, -1, 1) * 32767).astype("<i2").tobytes())
    return fails


def sizes(scene: dict, out: dict) -> list[str]:
    fails = []
    def sz(p: str) -> int:
        return (PUB / p).stat().st_size
    v1080 = sz(scene["video"]["sources"]["1080"])
    v720 = sz(scene["video"]["sources"]["720"])
    aud = sz(scene["audio"]["m4a"]) + sz(scene["audio"]["webm"])
    poster = sz(scene["poster"])
    out["sizesMB"] = {"video1080": round(v1080 / MB, 2), "video720": round(v720 / MB, 2),
                      "audio": round(aud / MB, 2), "posterKB": round(poster / 1024, 1)}
    if v1080 > 30 * MB: fails.append("1080p over 30 MB")
    if v720 > 12 * MB: fails.append("720p over 12 MB")
    if aud > 3 * MB: fails.append("audio over 3 MB")
    if poster > 150_000: fails.append("poster over 150 KB")
    return fails


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    scenes = json.loads((ROOT / "src" / "scenes.json").read_text(encoding="utf8"))["scenes"]
    wanted = set(sys.argv[1:])
    report = {}
    failed = False
    for s in scenes:
        if wanted and s["id"] not in wanted:
            continue
        r: dict = {}
        fails = sizes(s, r) + video_qa(s, r) + audio_qa(s, r)
        r["failures"] = fails
        report[s["id"]] = r
        status = "PASS" if not fails else "FAIL"
        failed |= bool(fails)
        v = r.get("video", {})
        print(f"[{status}] {s['id']}: sizes {r['sizesMB']} | video seam {v.get('seamRatio')}× local, "
              f"{v.get('seamVsKeyframe')}× keyframe step "
              f"(handle Δ {v.get('handleMismatch')}) | audio "
              + ", ".join(f"{k} {x['integratedLufs']} LUFS/{x['truePeakDbtp']} dBTP click "
                          f"{x['exact']['clickRatio']}×/{x['priming2112']['clickRatio']}× dip "
                          f"{x['exact']['worstDipDb']} dB (natural {x['exact']['naturalDipP5Db']})" for k, x in r["audio"].items()))
        for f in fails:
            print(f"    ✗ {f}")
    loud = [r["audio"]["m4a"]["integratedLufs"] for r in report.values()]
    if loud:
        spread = max(loud) - min(loud)
        print(f"loudness spread across scenes: {spread:.2f} LU")
        if spread > 1.0:
            failed = True
            print("    ✗ scenes differ in loudness by more than 1 LU")
    QA.mkdir(parents=True, exist_ok=True)
    (QA / "report.json").write_text(json.dumps(report, indent=2, default=float), encoding="utf8")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
