"""Prepares the Moonlit sea footage for scripts/process-media.sh (see scripts/recipes/moon.env).

The original is a 15 s upright phone video, 2160x3840, held by hand. This script
  1. takes the wide strip around the moon and holds the moon and the horizon still,
  2. evens out the phone's automatic exposure, which pumps the sky up and down,
  3. averages the noise out of the sky (nothing moves up there),
  4. darkens the breaking waves, which the phone lit up as if it were day,
  5. joins the strip to its own mirror image. The moon is exactly in the middle, so it stays where it
     is while the waves come in differently: 24 s before anything repeats, not 12.

Usage: python -I scripts/moon_source.py <original.mp4> <output.mkv>
"""

import subprocess
import sys

import numpy as np

W, H = 2160, 1240  # the strip that is read
OW, OH = 2100, 1180  # the strip that is written, 16:9
FIRST, LAST = 60, 447  # frames: the two ends whose waves match best (measured)
JOIN = 30  # frames of crossfade between the strip and its mirror image
SKY_REF = 46.0  # the sky's level in the corners, 0-255
SKY_AVG = 4  # frames averaged on either side


def smooth(v, r):
    pad = np.pad(v, r, mode="edge")
    k = np.hanning(2 * r + 3)[1:-1]
    return np.convolve(pad, k / k.sum(), mode="valid")


def read(path, scale):
    w, h = W // scale, H // scale
    p = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-i", path, "-an", "-vf",
         f"crop={W}:{H}:0:0,scale={w}:{h}:flags=area,format=rgb24", "-fps_mode", "passthrough",
         "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    while len(b := p.stdout.read(w * h * 3)) == w * h * 3:
        yield np.frombuffer(b, np.uint8).reshape(h, w, 3)
    p.wait()


def horizon(g, x0, x1):
    d = -np.diff(g[300:400, x0:x1].mean(1))
    k = int(d.argmax())
    n = np.arange(max(0, k - 3), min(len(d), k + 4))
    c = d[n].clip(0)
    return (300 + (c * n).sum() / c.sum()) * 2


def measure(path):
    rows = []
    yy, xx = np.mgrid[0:300, 0 : W // 2]
    for f in read(path, 2):
        g = f.astype(np.float32).mean(2)
        m = np.clip(g[:300] - 200, 0, None)
        s = m.sum()
        rows.append(((xx * m).sum() / s * 2, (yy * m).sum() / s * 2,
                     horizon(g, 50, 350), horizon(g, 750, 1050), g[:100, :200].mean()))
    return np.array(rows)


def main():
    src, out = sys.argv[1:3]
    t = measure(src)
    mx, my = t[:, 0], t[:, 1]
    tilt = smooth((t[:, 3] - t[:, 2]) / 1400, 6)
    level = smooth(t[:, 4], 5)
    top = my.min() - 1.5  # where the moon ends up: never asks for rows above the picture
    hor = float(np.median(t[:, 2:4].mean(1) - my) + top)
    print(f"moon wandered {np.ptp(mx):.1f} x {np.ptp(my):.1f} px, sky level {level.min():.0f}-{level.max():.0f}")

    x = np.arange(OW)
    y = np.arange(OH)[:, None]
    # Waves nearer than the glitter on the horizon: down to 55 % of their light.
    shade = 1 - 0.45 * np.clip((np.arange(OH) - hor - 110) / 170, 0, 1) ** 0.8
    shade = shade[:, None, None].astype(np.float32)
    still = (np.arange(OH) < hor - 8)

    frames = []
    for i, f in enumerate(read(src, 1)):
        if not FIRST - SKY_AVG <= i < LAST + SKY_AVG:
            continue
        f = f.astype(np.float32)
        # Sideways: a fraction of a pixel, the same for every row.
        sx = mx[i] - OW / 2
        ix = int(np.floor(sx))
        a = f[:, ix : ix + OW] * (1 - (sx - ix)) + f[:, ix + 1 : ix + 1 + OW] * (sx - ix)
        # Up and down: follows the moon, and levels the horizon.
        sy = my[i] - top + tilt[i] * (x - OW / 2)
        iy = np.floor(sy).astype(int)
        fy = (sy - iy)[None, :, None].astype(np.float32)
        r = np.clip(y + iy[None, :], 0, H - 2)
        a = a[r, x[None, :]] * (1 - fy) + a[r + 1, x[None, :]] * fy
        a = 255 * (a / 255) ** (np.log(SKY_REF / 255) / np.log(level[i] / 255))
        frames.append((a * shade).round(1).astype(np.float16))

    lead = min(SKY_AVG, FIRST)
    n = min(LAST, len(t)) - FIRST

    def clean(k):
        j = k + lead
        a = frames[j].astype(np.float32)
        near = frames[max(0, j - SKY_AVG) : j + SKY_AVG + 1]
        a[still] = np.mean([g[still].astype(np.float32) for g in near], axis=0)
        return a

    p = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", f"{OW}x{OH}",
         "-r", "30", "-i", "-", "-vf", "scale=1920:1080:flags=lanczos:out_color_matrix=bt709",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "8", "-pix_fmt", "yuv420p10le",
         "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", out],
        stdin=subprocess.PIPE)
    total = 2 * n - JOIN
    for k in range(total):
        if k < n - JOIN:
            a = clean(k)
        elif k >= n:
            a = clean(k - n + JOIN)[:, ::-1]
        else:
            u = (k - (n - JOIN) + 1) / (JOIN + 1)
            a = clean(k) * (1 - u) + clean(k - n + JOIN)[:, ::-1] * u
        p.stdin.write((np.clip(a, 0, 255) * 257).astype("<u2").tobytes())
    p.stdin.close()
    p.wait()
    print(f"{total} frames; VIDEO_LOOP={(total - JOIN) / 30:.4f} VIDEO_XFADE={JOIN / 30:.4f}")


if __name__ == "__main__":
    main()
