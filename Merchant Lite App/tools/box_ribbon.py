"""Swap the gift box's gold ribbon for a green satin ribbon with a bow,
lower on the body.

Reads the original frames (--src, default: the current assets/gift/box),
and for every frame of box-idle / box-open / box-glow:
  1. removes the gold ribbon where the lid is still on, filling it with the
     basket weave copied from one pattern-repeat to the side;
  2. draws a green satin ribbon around the middle of the lower body, with a
     bow at the front, following the box when it shakes.
Then rewrites box-poster.webp and box-share.gif to match.

Usage:  python box_ribbon.py --src ORIGINAL_DIR [--out ../assets/gift/box]
Needs:  Pillow, numpy, scipy, opencv-python.
"""
import argparse, json, os

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

GREEN = {'hi': (120, 230, 160), 'mid': (28, 155, 82), 'lo': (10, 92, 46), 'deep': (6, 60, 30)}
SS = 4  # supersampling for the ribbon drawing


def gold_mask(f, lid_on):
    r, g, b, a = [f[..., i].astype(int) for i in range(4)]
    m = (a > 60) & (r > 140) & (g > 100) & (b < 95) & (r - b > 105) & (g - b > 60) & (np.abs(r - g) < 95)
    if not lid_on:
        return np.zeros_like(m)
    H = m.shape[0]
    m[: int(H * 0.6)] = False                     # never touch the lid top
    m = ndimage.binary_opening(m, iterations=1)
    lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=3))
    if n:                                          # keep only the big ribbon blob(s)
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        keep = [i + 1 for i, s in enumerate(sizes) if s > 150]
        m = np.isin(lab, keep) & ndimage.binary_dilation(m, iterations=2)
    # grow the core to take the ribbon's darker shaded edges, but only onto
    # pixels that are at least a little golden / dark (not the beige weave)
    loose = (a > 60) & (r - b > 45) & (g > 50) & (b < 130) & ~((r > 170) & (g < 110) & (b < 110) & (r - g > 90))
    grown = ndimage.binary_dilation(m, iterations=7)
    gold_mask.core = m
    return ndimage.binary_dilation(m, iterations=3) | (grown & loose)


def fill_weave(f, m):
    """Fill masked pixels from the same row, one weave-repeat to the side."""
    if not m.any():
        return f
    out = f.copy()
    ys, xs = np.where(m)
    y0, y1 = ys.min(), ys.max()
    cx = int(xs.mean())

    def period(rows):
        band = f[rows, :, :3].astype(float)
        ok = ~m[rows] & (f[rows, :, 3] > 200)
        best, P = 1e18, 48
        for p in range(24, 90):
            sl, sr = slice(cx - 70, cx + 70), slice(cx - 70 + p, cx + 70 + p)
            a_, b_ = band[:, sl], band[:, sr]
            if a_.shape != b_.shape or a_.shape[1] < 100:
                continue
            w = ok[:, sl] & ok[:, sr]
            if w.sum() < 300:
                continue
            d = (((a_ - b_) ** 2).sum(-1) * w).sum() / w.sum()
            if d < best:
                best, P = d, p
        return P
    cols = np.where(m.any(0))[0]
    mid = np.median([np.where(m[:, x])[0].mean() for x in cols[::5]])
    cx = min(max(cx, 80), f.shape[1] - 80)
    yc = int(np.where(m[:, cx])[0].mean()) if m[:, cx].any() else int(mid)
    P_up = period(slice(max(0, yc - 34), yc - 8))
    P_dn = period(slice(yc + 10, min(f.shape[0], yc + 40)))
    mid = yc
    fill_weave.periods = (P_up, P_dn)
    W = f.shape[1]
    todo = m.copy()
    for k in (1, -1, 2, -2, 3, -3):
        ys, xs = np.where(todo)
        xx = xs + k * np.where(ys < mid, P_up, P_dn)
        ok = (xx >= 0) & (xx < W)
        ys, xs, xx = ys[ok], xs[ok], xx[ok]
        src_ok = ~m[ys, xx] & (f[ys, xx, 3] > 200)
        ys, xs, xx = ys[src_ok], xs[src_ok], xx[src_ok]
        out[ys, xs, :3] = f[ys, xx, :3]
        todo[ys, xs] = False
        if not todo.any():
            break
    if todo.any():                                 # thin band: copy weave rows from just above / below it
        for x in np.where(todo.any(0))[0]:
            col = np.where(m[:, x])[0]
            if not len(col):
                continue
            a_, b_ = col.min(), col.max()
            T = b_ - a_ + 2
            mid = (a_ + b_) / 2
            for y in np.where(todo[:, x])[0]:
                sy = y - T if y < mid else y + T
                if 0 <= sy < f.shape[0] and not m[sy, x] and f[sy, x, 3] > 200:
                    out[y, x, :3] = f[sy, x, :3]
                    todo[y, x] = False
    if todo.any():                                 # anything left: smooth inpaint
        rgb = np.ascontiguousarray(out[..., :3])
        out[..., :3] = cv2.inpaint(rgb, todo.astype(np.uint8) * 255, 4, cv2.INPAINT_TELEA)
    # soften the seam of the patch
    edge = ndimage.binary_dilation(m, iterations=2) & ~ndimage.binary_erosion(m, iterations=2)
    blur = cv2.GaussianBlur(out[..., :3], (3, 3), 0)
    out[edge, :3] = blur[edge]
    return out


def lip_params(f, core):
    """Measure the lid seam once, from a closed-box frame with the full ribbon."""
    cols = np.where(core.any(0))[0]
    ext = np.array([np.ptp(np.where(core[:, x])[0]) for x in cols])
    thin = ext < np.percentile(ext, 60) * 1.3
    xs = cols[thin]
    top = np.array([np.where(core[:, x])[0].min() for x in xs]).astype(float)
    x0, x1 = cols.min() - 6, cols.max() + 6
    cx, hw = (x0 + x1) / 2.0, (x1 - x0) / 2.0
    q = np.sqrt(np.clip(1 - ((xs - cx) / hw) ** 2, 0, 1))
    yE, sag = np.linalg.lstsq(np.vstack([np.ones_like(q), q]).T, top, rcond=None)[0]
    a_ = f[..., 3] > 200
    rr, gg, bb = [f[..., k].astype(int) for k in range(3)]
    redpx = a_ & (rr > 150) & (gg < 80) & (bb < 90)
    band = np.zeros_like(redpx); band[int(yE) - 30:int(yE)] = True
    base = np.median(f[redpx & band][:, :3], axis=0) if (redpx & band).sum() > 50 else np.array([210, 35, 40])
    return {'cx': cx, 'hw': hw, 'yE': yE, 'sag': sag, 'base': base, 'body_cx': body_geometry(f)[0]}


LIP = {}
T = 19


def lip_top(P, x, dx):
    t = (x - P['cx'] - dx) / P['hw']
    return P['yE'] + P['sag'] * np.sqrt(max(0.0, 1 - t * t)) - 6, t


def seam_band(f, P, dx, pad, pad_dn=None):
    m = np.zeros(f.shape[:2], bool)
    for x in range(max(0, int(P['cx'] + dx - P['hw'])), min(f.shape[1], int(P['cx'] + dx + P['hw']) + 1)):
        yt, _ = lip_top(P, x, dx)
        m[max(0, int(yt) - pad):int(yt + T) + (pad if pad_dn is None else pad_dn), x] = True
    return m


def paint_lip(f, P, dx):
    out = f.astype(float)
    rng = np.random.RandomState(7)
    base = P['base']
    for x in range(max(0, int(P['cx'] + dx - P['hw'])), min(f.shape[1], int(P['cx'] + dx + P['hw']) + 1)):
        yt, t = lip_top(P, x, dx)
        side = 1 - 0.38 * abs(t) ** 2.5
        for y in range(int(yt) - 1, int(yt + T) + 2):
            if y < 0 or y >= f.shape[0] or f[y, x, 3] < 120:
                continue
            v = (y - yt) / T
            if v < -0.08 or v > 1.08:
                continue
            coil = 0.9 + 0.1 * np.cos((y - yt) * 2 * np.pi / 3.2) + rng.uniform(-0.04, 0.04)
            col = base * coil
            if v < 0.2:
                col = col + (np.array([255, 150, 140]) - col) * (0.2 - v) / 0.2 * 0.45
            if v > 0.75:
                col = col * (1 - (v - 0.75) / 0.25 * 0.45)
            col = col * side
            w = 1.0 if 0 <= v <= 1 else 0.6
            out[y, x, :3] = out[y, x, :3] * (1 - w) + col * w
        for k in range(1, 6):
            y = int(yt + T + k)
            if 0 <= y < f.shape[0] and f[y, x, 3] > 120:
                out[y, x, :3] *= 1 - 0.22 * (1 - k / 6)
    return out.clip(0, 255).astype(np.uint8)


def body_geometry(f):
    a = f[..., 3] > 128
    ys = np.where(a.any(1))[0]
    bot = ys.max()
    y = bot - 60
    xs = np.where(a[y])[0]
    return (xs.min() + xs.max()) / 2.0, (xs.max() - xs.min()) / 2.0, bot


def ribbon_layer(size, cx, hw, bot):
    """RGBA ribbon + bow, drawn at SS x and downsampled."""
    W, H = size
    S = SS
    im = Image.new('RGBA', (W * S, H * S), (0, 0, 0, 0))
    sh = Image.new('L', (W * S, H * S), 0)
    d, ds = ImageDraw.Draw(im), ImageDraw.Draw(sh)
    yc_edge = bot - 92          # band height at the sides
    sag = 34                    # how far the band curves down at the front
    th = 17                     # band thickness
    hw = hw + 3

    def ycurve(x):
        t = np.clip((x - cx) / hw, -1, 1)
        return yc_edge + sag * np.sqrt(1 - t * t)

    # band: vertical satin gradient, columns drawn as short lines
    xs = np.arange(int((cx - hw) * S), int((cx + hw) * S) + 1)
    for X in xs:
        x = X / S
        y = ycurve(x)
        t = (x - cx) / hw
        shade = 1 - 0.35 * abs(t) ** 2.2   # darker as it turns away
        for j in range(th * S):
            v = j / (th * S)
            # satin: dark edges, bright line a third of the way down
            k = 0.55 + 0.45 * np.exp(-((v - 0.32) / 0.16) ** 2) - 0.35 * (v > 0.85) - 0.25 * (v < 0.08)
            k *= shade
            c = tuple(int(np.clip(GREEN['mid'][i] * k + GREEN['hi'][i] * max(0, k - 0.9) * 2, 0, 255)) for i in range(3))
            im.putpixel((X, int((y - th / 2) * S) + j), c + (255,))
        ds.line([(X, (y + th / 2 + 1) * S), (X, (y + th / 2 + 6) * S)], fill=90)

    # bow at the front
    by = ycurve(cx)
    bx = cx

    def loop(side):
        pts = []
        for a in np.linspace(0, 2 * np.pi, 80):
            r = 1 - 0.55 * np.cos(a) ** 2
            px = bx + side * (8 + 38 * (0.5 - 0.5 * np.cos(a)))
            py = by - 5 + 17 * np.sin(a) * r - 9 * (0.5 - 0.5 * np.cos(a))
            pts.append((px * S, py * S))
        return pts

    def tail(side):
        return [((bx + side * 4) * S, (by + 4) * S), ((bx + side * 14) * S, (by + 4) * S),
                ((bx + side * 28) * S, (by + 46) * S), ((bx + side * 20) * S, (by + 41) * S),
                ((bx + side * 15) * S, (by + 48) * S)]

    for side in (-1, 1):
        ds.polygon([(x + 3 * S, y + 5 * S) for x, y in tail(side)], fill=110)
        ds.polygon([(x + 3 * S, y + 5 * S) for x, y in loop(side)], fill=110)
    for side in (-1, 1):
        d.polygon(tail(side), fill=GREEN['lo'] + (255,))
        d.polygon([((bx + side * 7) * S, (by + 6) * S), ((bx + side * 12) * S, (by + 6) * S),
                   ((bx + side * 20) * S, (by + 36) * S), ((bx + side * 16) * S, (by + 34) * S)], fill=GREEN['mid'] + (255,))
        d.polygon(loop(side), fill=GREEN['mid'] + (255,))
        inner = [((x / S - bx) * 0.55 + bx + side * 6) * S for x, _ in loop(side)]
        d.polygon(list(zip(inner, [((y / S - by) * 0.45 + by - 2) * S for _, y in loop(side)])), fill=GREEN['lo'] + (255,))
        # highlight along the top of each loop
        hl = [((bx + side * (11 + 30 * u)) * S, (by - 13 - 11 * np.sin(np.pi * u)) * S) for u in np.linspace(0.05, 0.85, 20)]
        d.line(hl, fill=GREEN['hi'] + (200,), width=int(2.2 * S))
    d.ellipse([(bx - 10) * S, (by - 12) * S, (bx + 10) * S, (by + 9) * S], fill=GREEN['lo'] + (255,))
    d.ellipse([(bx - 9) * S, (by - 12) * S, (bx + 9) * S, (by + 6) * S], fill=GREEN['mid'] + (255,))
    d.ellipse([(bx - 6) * S, (by - 10) * S, (bx + 3) * S, (by - 3) * S], fill=GREEN['hi'] + (170,))

    sh = sh.filter(ImageFilter.GaussianBlur(4 * S))
    im = im.resize((W, H), Image.LANCZOS)
    sh = sh.resize((W, H), Image.LANCZOS)
    return im, sh


def process(f, lid_on):
    gold_mask.core = None
    m = gold_mask(f, lid_on)
    if lid_on and LIP:
        dx = body_geometry(f)[0] - LIP['body_cx']
        # also take any orange/gold streaks along the seam (ribbon untying, motion blur)
        r, g, b, a = [f[..., i].astype(int) for i in range(4)]
        streak = (a > 60) & (r - b > 110) & (b < 105) & (g > 85) & (g < 190) & (g - b > 35)
        m = m | ndimage.binary_dilation(streak & seam_band(f, LIP, dx, 10, 42), iterations=2)
    f = fill_weave(f, m)
    if lid_on and LIP:
        f = paint_lip(f, LIP, dx)
    cx, hw, bot = body_geometry(f)
    rib, sh = ribbon_layer((f.shape[1], f.shape[0]), cx, hw, bot)
    base = Image.fromarray(f)
    s = np.array(sh).astype(float) / 255 * 0.45 * (f[..., 3] / 255)
    arr = np.array(base).astype(float)
    arr[..., :3] *= (1 - s[..., None])
    base = Image.fromarray(arr.clip(0, 255).astype(np.uint8))
    ra = np.array(rib)
    ra[..., 3] = (ra[..., 3].astype(float) * (np.array(base)[..., 3] > 10)).astype(np.uint8)
    base.alpha_composite(Image.fromarray(ra))
    return base


def frames(path):
    im = Image.open(path)
    out, dur = [], []
    for i in range(im.n_frames):
        im.seek(i)
        out.append(np.array(im.convert('RGBA')))
        dur.append(im.info.get('duration', 67))
    return out, dur


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', required=True)
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'assets', 'gift', 'box'))
    ap.add_argument('--quality', type=int, default=70)
    a = ap.parse_args()
    info = json.load(open(os.path.join(a.src, 'box.json')))
    f0 = frames(os.path.join(a.src, 'box-idle.webp'))[0][0]
    gold_mask(f0, True)
    LIP.update(lip_params(f0, gold_mask.core))
    allf = []
    for name in ('idle', 'open', 'glow'):
        fr, dur = frames(os.path.join(a.src, 'box-%s.webp' % name))
        res = []
        for f in fr:
            ys = np.where((f[..., 3] > 128).any(1))[0]
            lid_on = 118 <= ys.min() < 150 and name != 'glow'   # lid seated on the box
            res.append(process(f, lid_on))
        loop = 1 if name == 'open' else 0
        p = os.path.join(a.out, 'box-%s.webp' % name)
        res[0].save(p, save_all=True, append_images=res[1:], duration=dur, loop=loop, quality=a.quality,
                    method=4, lossless=False, allow_mixed=True, background=(0, 0, 0, 0))
        print(name, len(res), 'frames', os.path.getsize(p) // 1024, 'KB')
        allf.append(res)
    allf[0][0].save(os.path.join(a.out, 'box-poster.webp'), quality=a.quality + 10)
    # share GIF: idle (once) -> open -> hold
    seq = allf[0][: len(allf[0]) // 2] + allf[1] + [allf[1][-1]] * 12
    gw = 280
    gh = int(round(info['h'] * gw / info['w']))
    gif = []
    for im in seq:
        bg = Image.new('RGBA', (gw, gh), (255, 255, 255, 255))
        bg.alpha_composite(im.resize((gw, gh), Image.LANCZOS))
        gif.append(bg.convert('RGB').quantize(colors=160, method=Image.MEDIANCUT, dither=Image.FLOYDSTEINBERG))
    gp = os.path.join(a.out, 'box-share.gif')
    gif[0].save(gp, save_all=True, append_images=gif[1:], duration=83, loop=0, optimize=True)
    print('gif', os.path.getsize(gp) // 1024, 'KB')


if __name__ == '__main__':
    main()
