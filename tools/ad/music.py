# A slow, warm piano-and-strings cue, synthesised (no samples, no licence questions).  usage: music.py seconds out.wav
import sys, numpy as np
from scipy.signal import fftconvolve, butter, sosfilt
from scipy.io import wavfile
SR = 44100; DUR = float(sys.argv[1]); OUT = sys.argv[2]
N = int(SR * (DUR + 1)); L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def piano(m, t0, vel=0.5, length=5.0, pan=0.0):
    n = int(length * SR); t = np.arange(n) / SR; f = hz(m); s = np.zeros(n)
    for k, a in enumerate([1, .55, .28, .16, .09, .05, .03], 1):
        fk = f * k * np.sqrt(1 + 0.0004 * k * k)
        if fk > 12000: break
        s += a * np.sin(2 * np.pi * fk * t + rng.random()) * np.exp(-t * (0.9 + 0.55 * k) * (f / 440) ** 0.35)
    s *= np.minimum(1, t / 0.004) * vel
    s[:400] += rng.normal(0, 0.02, 400) * np.linspace(1, 0, 400) * vel
    i = int(t0 * SR); j = min(N, i + n)
    L[i:j] += s[: j - i] * (1 - pan) / 2 * 1.4; R[i:j] += s[: j - i] * (1 + pan) / 2 * 1.4
def pad(notes, t0, length, vel=0.06):
    n = int(length * SR); t = np.arange(n) / SR; env = np.minimum(1, t / 1.6) * np.minimum(1, (length - t) / 1.8).clip(0)
    for m in notes:
        for det, side in ((-0.12, -0.6), (0.12, 0.6)):
            f = hz(m) * 2 ** (det / 12 / 4); s = np.zeros(n)
            for k in range(1, 7): s += np.sin(2 * np.pi * f * k * t + rng.random() * 6) / k ** 1.6
            s *= env * vel * (1 + 0.15 * np.sin(2 * np.pi * 0.2 * t))
            i = int(t0 * SR); j = min(N, i + n)
            L[i:j] += s[: j - i] * (1 - side) / 2; R[i:j] += s[: j - i] * (1 + side) / 2
# B minor 9 - G maj7 - D/F# - A sus . 4.4 s per chord
BAR = 4.4
prog = [([47, 54], [62, 66, 69, 73]),   # Bm9: B F# | D F# A C#
        ([43, 50], [62, 66, 71, 74]),   # Gmaj7
        ([42, 50], [62, 66, 69, 74]),   # D/F#
        ([45, 52], [61, 64, 69, 71])]   # Asus/add9
# a second section for long films (every other 8 bars): G maj7 - A6 - F#m7 - Bm(add9)
prog2 = [([43, 50], [62, 66, 69, 71]),
         ([45, 52], [61, 64, 66, 69]),
         ([42, 49], [61, 64, 69, 73]),
         ([47, 54], [61, 62, 66, 69])]
t = 0.6; bar = 0
# opening: a single low swell and a high bell
pad([35, 47, 54], 0.0, 6.0, 0.05); piano(78, 0.9, 0.18, 7, 0.3)
t = 4.4
while t < DUR - 7:
    bass, top = (prog2 if DUR > 120 and (bar // 8) % 2 == 1 else prog)[bar % 4]
    pad(bass + top[:2], t, BAR + 1.2, 0.035)
    piano(bass[0], t, 0.42, 6, -0.2); piano(bass[1], t + 0.02, 0.25, 6, -0.1)
    arp = top + [top[2] + 12] if bar % 2 == 0 else [top[3], top[1] + 12, top[2], top[0] + 12]
    for q, m in enumerate(arp[:4]):
        piano(m, t + 0.55 + q * BAR / 4.6, 0.26 + 0.06 * (q == 0), 5, 0.25 * (q - 1.5))
    if bar >= 4 and bar % 2 == 1: piano(top[3] + 12, t + BAR * 0.8, 0.16, 5, 0.4)
    if DUR > 120 and (bar // 8) % 2 == 1:  # a slow high line over the second section
        pad([top[3] + 12], t + 0.3, BAR * 0.95, 0.018)
    t += BAR; bar += 1
# ending: D major 9, let ring
end = t
pad([38, 50, 57, 62, 66], end, DUR - end + 0.5, 0.04)
for q, m in enumerate([38, 50, 57, 64, 66, 69, 73, 76]): piano(m, end + q * 0.12, 0.38 if q < 2 else 0.24, 8, 0.1 * (q - 4))
# reverb
n = int(2.8 * SR); tt = np.arange(n) / SR
for ch in (0, 1):
    ir = rng.normal(0, 1, n) * np.exp(-tt * 2.3); ir[: int(0.012 * SR)] = 0
    ir = sosfilt(butter(2, 5000, 'low', fs=SR, output='sos'), ir); ir /= np.sqrt((ir ** 2).sum())
    x = L if ch == 0 else R
    wet = fftconvolve(x, ir)[:N]
    if ch == 0: L = 0.72 * x + 0.5 * wet
    else: R = 0.72 * x + 0.5 * wet
st = np.stack([L, R], 1)[: int(DUR * SR)]
fade = int(3.5 * SR); st[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.5
st *= 0.89 / np.abs(st).max()
wavfile.write(OUT, SR, (st * 32767).astype(np.int16))
print('ok', st.shape[0] / SR)
