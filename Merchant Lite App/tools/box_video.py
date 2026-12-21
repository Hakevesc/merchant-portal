"""Turn one gift-box video into the files the gift game plays.

Input: an MP4 (or any video ffmpeg reads) of the box on a flat, solid
background colour (blue or green), fixed camera:
    closed box waiting -> shake, lid comes off -> open box with light inside.

Output, in --out (default ../assets/gift/box):
    box-idle.webp   loops   closed box, waiting for the tap
    box-open.webp   once    shake, lid off, light comes on
    box-glow.webp   loops   open box glowing (the prize rises from here)
    box-poster.webp         first frame, shown while the animations load
    box-share.gif           closed -> open in one GIF, on a solid colour,
                            for SMS, email and social posts
    box.json                durations, size and the opening ("mouth") the
                            game uses to raise the prize out of the box

Usage:
    python box_video.py gift.mp4 --cuts 1.2,3.0 --mouth 0.5,0.33,0.43,0.16

    --cuts A,B     seconds: idle is 0..A, opening is A..B, glow is B..end.
                   Leave out to use the first and the last second.
    --mouth        opening of the OPEN box, as fractions of the video frame:
                   centre x, centre y, half width, half height.
    --loop         pingpong (default) or plain. Pingpong plays the idle and
                   glow parts forward then backward, so a clip that was not
                   made to loop still loops without a jump.
    --key          background colour as r,g,b. Found from the frame
                   border when left out.
    --width        output width in pixels (default 360).
    --fps          output frame rate (default 15).
    --quality      WebP quality 0-100 (default 60).

Needs: Python 3, Pillow, numpy, scipy, opencv-python.
"""
import argparse, json, os, sys

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage


def read_frames(path):
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        sys.exit('Cannot open ' + path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    frames = []
    while True:
        ok, f = cap.read()
        if not ok:
            break
        frames.append(cv2.cvtColor(f, cv2.COLOR_BGR2RGB))
    if not frames:
        sys.exit('No frames in ' + path)
    return frames, fps


def border_colour(frames):
    f = frames[0].astype(np.float32)
    b = np.concatenate([f[:6].reshape(-1, 3), f[-6:].reshape(-1, 3),
                        f[:, :6].reshape(-1, 3), f[:, -6:].reshape(-1, 3)])
    return np.median(b, axis=0)


def key_out(rgb, key):
    """Soft chroma key: alpha from the distance to the key colour, plus a
    'how much of the key hue' term that catches darker and lighter shades of
    the background (shadows, lighting falloff). Then despill and a 1px
    erosion so no coloured fringe is left around the box."""
    f = rgb.astype(np.float32)
    k = np.asarray(key, np.float32)
    dist = np.sqrt(((f - k) ** 2).sum(-1))
    ch = int(np.argmax(k))                       # 2 = blue screen, 1 = green
    others = [i for i in range(3) if i != ch]
    spill = f[..., ch] - np.maximum(f[..., others[0]], f[..., others[1]])
    kspill = k[ch] - max(k[others[0]], k[others[1]])
    a1 = np.clip((dist - 40) / 90, 0, 1)
    a2 = 1 - np.clip((spill - 0.25 * kspill) / (0.45 * kspill), 0, 1)
    a = np.minimum(a1 + 0.15 * a2, 1) * np.clip(a2 * 1.4, 0, 1)
    a = np.maximum(a, a1 * (spill < 0.2 * kspill))
    a = ndimage.grey_erosion(a, size=(3, 3))
    a = ndimage.gaussian_filter(a, 0.6)
    a[a < 0.04] = 0
    # despill: pull the key channel down to the brightest other channel
    cap = np.maximum(f[..., others[0]], f[..., others[1]])
    f[..., ch] = np.minimum(f[..., ch], cap)
    out = np.dstack([np.clip(f, 0, 255), a * 255]).astype(np.uint8)
    return out


def resample(frames, src_fps, dst_fps):
    n = max(1, int(round(len(frames) * dst_fps / src_fps)))
    idx = np.linspace(0, len(frames) - 1, n).round().astype(int)
    return [frames[i] for i in idx]


def save_webp(frames, path, ms, loop, q):
    frames[0].save(path, save_all=True, append_images=frames[1:],
                   duration=ms, loop=loop, quality=q, method=4, minimize_size=True,
                   lossless=False, allow_mixed=True, background=(0, 0, 0, 0))


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video')
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'assets', 'gift', 'box'))
    ap.add_argument('--cuts')
    ap.add_argument('--mouth', default='0.5,0.35,0.42,0.16')
    ap.add_argument('--loop', default='pingpong', choices=['pingpong', 'plain'])
    ap.add_argument('--key')
    ap.add_argument('--width', type=int, default=360)
    ap.add_argument('--fps', type=float, default=15)
    ap.add_argument('--quality', type=int, default=60)
    ap.add_argument('--share-bg', default='255,255,255')
    a = ap.parse_args()

    raw, fps = read_frames(a.video)
    dur = len(raw) / fps
    if a.cuts:
        c1, c2 = [float(x) for x in a.cuts.split(',')]
    else:
        c1, c2 = min(1.0, dur / 3), max(dur - 1.0, dur * 2 / 3)
    key = [float(x) for x in a.key.split(',')] if a.key else border_colour(raw)
    print('%d frames, %.1f fps, %.2f s, key colour %s' % (len(raw), fps, dur, np.round(key)))

    rgba = [key_out(f, key) for f in raw]

    # one crop for every frame, so the three parts line up exactly
    alpha_any = np.zeros(rgba[0].shape[:2], bool)
    for f in rgba:
        alpha_any |= f[..., 3] > 10
    ys, xs = np.where(alpha_any)
    pad = 8
    H, W = alpha_any.shape
    x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad + 1, W)
    y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, H)
    scale = a.width / (x1 - x0)
    size = (a.width, int(round((y1 - y0) * scale)))

    def prep(f):
        return Image.fromarray(f[y0:y1, x0:x1]).resize(size, Image.LANCZOS)

    i1, i2 = int(round(c1 * fps)), int(round(c2 * fps))
    parts = {
        'idle': rgba[:max(i1, 1)],
        'open': rgba[i1:max(i2, i1 + 1)],
        'glow': rgba[i2:] or rgba[-1:],
    }
    os.makedirs(a.out, exist_ok=True)
    ms = int(round(1000 / a.fps))
    info = {'w': size[0], 'h': size[1], 'fps': a.fps}
    for name, seq in parts.items():
        seq = [prep(f) for f in resample(seq, fps, a.fps)]
        if name != 'open' and a.loop == 'pingpong' and len(seq) > 2:
            seq = seq + seq[-2:0:-1]
        p = os.path.join(a.out, 'box-%s.webp' % name)
        save_webp(seq, p, ms, 0 if name != 'open' else 1, a.quality)
        info[name] = {'src': 'box-%s.webp' % name, 'ms': len(seq) * ms, 'frames': len(seq)}
        print('%-5s %3d frames %5d ms %6.0f KB' % (name, len(seq), len(seq) * ms, os.path.getsize(p) / 1024))

    prep(rgba[0]).save(os.path.join(a.out, 'box-poster.webp'), quality=a.quality + 10)

    # mouth: fractions of the video frame -> fractions of the cropped output
    mx, my, mrx, mry = [float(v) for v in a.mouth.split(',')]
    info['mouth'] = {
        'cx': round((mx * W - x0) / (x1 - x0), 4),
        'cy': round((my * H - y0) / (y1 - y0), 4),
        'rx': round(mrx * W / (x1 - x0), 4),
        'ry': round(mry * H / (y1 - y0), 4),
    }

    # one shareable GIF: closed -> open, then hold the open box
    bg = tuple(int(v) for v in a.share_bg.split(','))
    gif_w = 280
    gsize = (gif_w, int(round(size[1] * gif_w / size[0])))
    seq = resample(rgba, fps, 12)
    seq += [rgba[-1]] * 12
    gif = []
    for f in seq:
        im = Image.new('RGBA', gsize, bg + (255,))
        im.alpha_composite(prep(f).resize(gsize, Image.LANCZOS))
        gif.append(im.convert('RGB').quantize(colors=160, method=Image.MEDIANCUT, dither=Image.FLOYDSTEINBERG))
    gp = os.path.join(a.out, 'box-share.gif')
    gif[0].save(gp, save_all=True, append_images=gif[1:], duration=83, loop=0, optimize=True)
    print('share GIF %d frames %.0f KB' % (len(gif), os.path.getsize(gp) / 1024))

    with open(os.path.join(a.out, 'box.json'), 'w') as fh:
        json.dump(info, fh, indent=2)
    print('wrote', os.path.abspath(a.out))


if __name__ == '__main__':
    main()
