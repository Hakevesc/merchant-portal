"""Music and effects for the Genna promo, made from scratch (no samples).
   python sound.py out.wav   Times match T in film.js."""
import sys, wave, numpy as np
SR, DUR = 48000, 19.0
rng = np.random.default_rng(7); N = int(SR * DUR); mix = np.zeros((N, 2)); wet = np.zeros((N, 2))
T = dict(hitL=2.75, hitR=3.92, trap=4.85, hitC=6.34, burst=7.26, count=7.75, zoom=9.7, tap=11.75, claim=11.95, end=14.75)
def tt(d): return np.arange(int(SR * d)) / SR
def add(x, t, g=1., pan=0., rev=0.):
    i = int(t * SR); x = x[:max(0, N - i)]; s = np.stack([x * np.sqrt((1 - pan) / 2), x * np.sqrt((1 + pan) / 2)], 1) * g * 1.414
    mix[i:i + len(x)] += s; wet[i:i + len(x)] += s * rev
def filt(x, lo=0, hi=24000):
    f = np.fft.rfftfreq(len(x), 1 / SR); X = np.fft.rfft(x); return np.fft.irfft(X / (1 + (f / hi) ** 4) * (1 - 1 / (1 + (f / max(lo, 1e-3)) ** 4)), len(x))
def pluck(f, d=1.2, bright=.5):                       # krar, a plucked lyre
    n = int(SR / f); b = rng.uniform(-1, 1, n); b = np.convolve(np.r_[b, b[:4]], np.ones(3) / 3, 'same')[:n]; out = np.zeros(int(SR * d)); k = 0
    while k < len(out): m = min(n, len(out) - k); out[k:k + m] = b[:m]; b = .996 * (bright * b + (1 - bright) * np.roll(b, 1)); k += n
    out = filt(out, 80, 6500) * np.minimum(1, tt(d)[::-1] * 20); return out / np.sqrt(np.mean(out[:SR // 5] ** 2)) * .32
def drum(f0=72, d=.4, click=.3): t = tt(d); return np.sin(2 * np.pi * (f0 * t + 38 * (1 - np.exp(-t * 28)) / 28 * 2)) * np.exp(-t * 9) + click * filt(rng.normal(size=len(t)), 300, 2500) * np.exp(-t * 70)
def slap(): t = tt(.16); return (np.sin(2 * np.pi * 235 * t) * .5 + filt(rng.normal(size=len(t)), 500, 5000) * .7) * np.exp(-t * 34)
def clap():
    t = tt(.22); x = np.zeros(len(t))
    for o in (0, .011, .021, .03): i = int(o * SR); x[i:] += (rng.normal(size=len(t)) * np.exp(-t * 60))[:len(t) - i]
    return filt(x, 800, 7000) * .5
def shaker(): t = tt(.07); return filt(rng.normal(size=len(t)), 5000, 14000) * np.sin(np.pi * t / .07) ** 2
def flute(f, d):                                      # washint, a bamboo flute
    t = tt(d); v = 1 + .006 * np.sin(2 * np.pi * 5.4 * t) * np.minimum(1, t * 4); p = 2 * np.pi * np.cumsum(f * v) / SR; e = np.minimum(1, t * 18) * np.minimum(1, (d - t) * 14)
    return (np.sin(p) + .28 * np.sin(2 * p) + .1 * np.sin(3 * p) + .05 * filt(rng.normal(size=len(t)), 1500, 6000)) * e
def bass(f, d=.42): t = tt(d); return (np.sin(2 * np.pi * f * t) + .3 * np.sin(4 * np.pi * f * t)) * np.exp(-t * 5) * np.minimum(1, t * 200)
def bell(f, d=1.4): t = tt(d); return sum(a * np.sin(2 * np.pi * f * m * t) * np.exp(-t * k) for m, a, k in ((1, 1, 4), (2.76, .5, 7), (5.4, .25, 12)))
def whoosh(d, a, b, up=True):
    n = int(SR * d); x = rng.normal(size=n); o = np.zeros(n); B = 2048; w = np.hanning(B); f = np.fft.rfftfreq(B, 1 / SR)
    for i in range(0, n - B, B // 4): c = a * (b / a) ** (i / n); o[i:i + B] += w * np.fft.irfft(np.fft.rfft(x[i:i + B] * w) * np.exp(-(np.log((f + 1) / c) / .45) ** 2), B)
    t = np.arange(n) / n; return o * (t ** 2.2 if up else np.sin(np.pi * t) ** 1.5) * 1.4
def whack(big=1.):
    t = tt(.35); x = np.sin(2 * np.pi * 820 * t) * np.exp(-t * 75) + .7 * np.sin(2 * np.pi * 1330 * t) * np.exp(-t * 95) + filt(rng.normal(size=len(t)), 900, 8000) * np.exp(-t * 130) * 1.2
    return x + big * np.sin(2 * np.pi * (60 * t + 4 * (1 - np.exp(-t * 30)))) * np.exp(-t * 11)
nt = lambda s: 220 * 2 ** (s / 12)
# five-note Tizita scale (major), on A
S = [0, 2, 4, 7, 9]; deg = lambda i: nt(S[i % 5] + 12 * (i // 5))
# ---- the match: krar and kebero, light and quick
B = .5; riff = [5, 7, 8, 7, 9, 8, 7, 5, 4, 5, 7, 5, 8, 7, 5, 4]
for i in range(int(5.4 / .25)):
    t = i * .25; add(pluck(deg(riff[i % 16]), 1.0), t, .62 if i % 2 == 0 else .44, -.3 + .1 * (i % 3), .3)
    if i % 4 == 0: add(drum(), t, .42); add(bass(deg([0, 0, 3, 4][(i // 8) % 4]) / 2), t, .34)
    if i % 4 in (2, 3) : add(slap(), t, .26 if i % 4 == 2 else .15, .2, .15)
    add(shaker(), t + .125, .09, .4)
# the small touches before the start
for q, g, p in ((.5, .1, -.4), (1., .1, -.4), (1., .16, 0)): add(whack(0), q, g, p, .2)
# ---- the held breath: rolling drum, then nothing
t = 5.4
while t < 6.18: k = (t - 5.4) / .8; add(drum(58 + 30 * k, .25, .4), t, .22 + .4 * k); t += .13 - .06 * k
add(whoosh(.75, 250, 2600), 5.5, .16)
# ---- the hits
for n, g in (('hitL', .75), ('hitR', .75)):
    add(whoosh(.24, 500, 2600, False), T[n] - .2, .3, -.4 if n == 'hitL' else .4); add(whack(.6), T[n], g, -.35 if n == 'hitL' else .35, .25)
    add(whoosh(.9, 1500, 500, False), T[n] + .05, .1)
add(drum(120, .15, .8), T['trap'], .35); add(whoosh(.2, 500, 3600, False), T['hitC'] - .17, .5); add(whack(1.5), T['hitC'], 1.1, 0, .5)
add(whoosh(T['burst'] - T['hitC'], 260, 5200), T['hitC'] + .03, .75)
# ---- the reward
b = T['burst']; t = tt(.9); add(filt(rng.normal(size=len(t)), 200, 9000) * np.exp(-t * 11) + 1.3 * np.sin(2 * np.pi * (48 * t + 5 * (1 - np.exp(-t * 20)))) * np.exp(-t * 6), b, .62, 0, .5)
for i, d in enumerate((5, 7, 8, 10, 12)): add(bell(deg(d + 5)), b + .1 + i * .07, .15, (i - 2) * .25, .6)
for i in range(11): add(bell(deg(8 + i // 2) * 2, .25), T['count'] + .75 * (1 - (1 - i / 11) ** (1 / 3)), .05, .2, .3)
for i, d in enumerate((10, 12, 14)): add(bell(deg(d + 1)), T['count'] + .78 + i * .06, .13, 0, .6)
mel = [(0, 10, 1), (1, 9, .5), (1.5, 8, .5), (2, 9, 1), (3, 7, 1), (4, 8, .5), (4.5, 9, .5), (5, 10, 1), (6, 12, 1), (7, 10, 1)]
beats = int((18.0 - b) / B)
for i in range(beats * 2):
    t = b + i * B / 2; soft = .72 if T['zoom'] < t < T['end'] - .1 else 1.
    add(pluck(deg(riff[(i * 3) % 16] + (0 if i % 4 else 5)), .9), t, .4 * soft, -.35 + .14 * (i % 5), .3); add(shaker(), t, .09, .4); add(shaker(), t + B / 4, .05, .4)
    if i % 2 == 0: add(drum(), t, .46 * soft); add(bass(deg([0, 0, 3, 3, 4, 4, 2, 3][(i // 2) % 8]) / 2), t, .4)
    if i % 4 == 2: add(clap(), t, .34 * soft, 0, .3)
    if i % 4 == 3: add(slap(), t, .3, .2, .15)
for bar in range(3):
    for (o, d, l) in mel:
        t = b + (bar * 8 + o) * B
        if t + l * B < 18.2 and not (T['tap'] - .3 < t < T['claim'] + .5): add(flute(deg(d), l * B * .96), t, .13 if t < T['end'] - .2 else .19, .15, .5)
# ---- phone: pull back, tap, paid
add(whoosh(1.1, 1800, 400, False), T['zoom'], .16); add(whoosh(.75, 400, 1700), T['tap'] - .85, .13); add(whoosh(.8, 1700, 420, False), T['claim'] + .08, .13)
t = tt(.09); add(np.sin(2 * np.pi * 1250 * t) * np.exp(-t * 70) + filt(rng.normal(size=len(t)), 1500, 7000) * np.exp(-t * 200), T['tap'], .5, 0, .1)
for i, d in enumerate((10, 13)): add(bell(deg(d) * 1.0, 1.2), T['claim'] + .46 + i * .1, .2, 0, .5)
add(whoosh(.6, 400, 3000, False), T['end'] - .45, .3)
for i, d in enumerate((5, 8, 10, 12)): add(bell(deg(d)), T['end'] + .3 + i * .22, .11, (i - 1.5) * .3, .6)
# last chord
for i, d in enumerate((0, 5, 7, 8, 10, 12)): add(pluck(deg(d), 1.4, .55), 17.76 + i * .018, .32, (i - 2.5) * .25, .6)
add(drum(60, .8), 17.76, .8, 0, .3); add(clap(), 17.76, .4, 0, .4)
# room
L = int(SR * 1.3); ir = rng.normal(size=(L, 2)) * np.exp(-np.arange(L) / SR * 5.2)[:, None]; ir[:480] = 0; F = N + L
for c in range(2): r = np.fft.irfft(np.fft.rfft(wet[:, c], F) * np.fft.rfft(filt(ir[:, c], 250, 6000), F), F)[:N]; mix[:, c] += r * .045
mix *= np.minimum(1, (DUR - np.arange(N) / SR) / .5)[:, None]; mix = np.tanh(mix / np.percentile(np.abs(mix), 99.9) * 1.0) * .9
with wave.open(sys.argv[1], 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype('<i2').tobytes())
print('peak', np.abs(mix).max(), 'NaN', np.isnan(mix).any())
