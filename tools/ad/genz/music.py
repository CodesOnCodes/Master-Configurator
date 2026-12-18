# Original drift-phonk / trap beat for the Gen Z ad, synthesised (no samples): cowbell melody, distorted 808,
# half-time claps, hat rolls, risers and impacts, on plan.py's grid.  python3 -I music.py out.wav
import sys, numpy as np
from scipy.signal import butter, sosfilt
from scipy.io import wavfile
sys.path.insert(0, __file__.rsplit('/', 1)[0]); from plan import BPM, BEAT, SECTIONS, TOTAL
SR = 44100; rng = np.random.default_rng(7)
N = int((TOTAL * BEAT + 3.0) * SR); L = np.zeros(N); R = np.zeros(N)
def at(b): return int(b * BEAT * SR)
def env(n, a=0.002, d=0.2):
    t = np.arange(n) / SR; return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / d)
def put(x, b, g=1.0, pan=0.0):
    i = at(b)
    if i >= N: return
    x = x[:N - i]; L[i:i + len(x)] += x * g * (1 - max(pan, 0)); R[i:i + len(x)] += x * g * (1 + min(pan, 0))
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hz(m): return 440 * 2 ** ((m - 69) / 12)

def kick(n=0.35):
    t = np.arange(int(n * SR)) / SR; f = 45 + 120 * np.exp(-t / 0.03)
    return np.tanh(2.2 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.18)) * 0.9
def bass808(m, dur, slide_from=None):
    n = int(dur * SR); t = np.arange(n) / SR; f = np.full(n, hz(m))
    if slide_from is not None: f = hz(m) + (hz(slide_from) - hz(m)) * np.exp(-t / 0.06)
    ph = 2 * np.pi * np.cumsum(f) / SR; x = np.sin(ph) + 0.25 * np.sin(2 * ph)
    e = np.minimum(1, t / 0.004) * np.exp(-t / max(dur * 0.9, 0.2)); e[-200:] *= np.linspace(1, 0, 200)
    return np.tanh(3.5 * x * e) * 0.55
def clap():
    n = int(0.3 * SR); x = rng.standard_normal(n); e = np.zeros(n)
    for k, o in enumerate([0, 0.011, 0.022]): i = int(o * SR); e[i:] += np.exp(-np.arange(n - i) / SR / (0.008 if k < 2 else 0.12))
    return np.tanh(1.6 * bp(x, 900, 5200) * e) * 0.55
def snare():
    n = int(0.25 * SR); t = np.arange(n) / SR
    body = np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.05) * 0.5
    return (body + bp(rng.standard_normal(n), 1500, 9000) * np.exp(-t / 0.09) * 0.6) * 0.7
def hat(open_=False):
    n = int((0.25 if open_ else 0.05) * SR); t = np.arange(n) / SR
    return hp(rng.standard_normal(n), 7500, 4) * np.exp(-t / (0.09 if open_ else 0.014)) * 0.33
def cowbell(m, dur=0.22, bright=1.0):
    n = int(dur * SR); t = np.arange(n) / SR; f = hz(m)
    sq = lambda fr: np.sign(np.sin(2 * np.pi * fr * t))
    x = sq(f) + sq(f * 1.48); x = bp(x, f * 0.9, min(f * 6 * bright, 16000))
    return np.tanh(2 * x * np.exp(-t / 0.09) * np.minimum(1, t / 0.001)) * 0.32
def noise_riser(beats):
    n = at(beats); t = np.linspace(0, 1, n); x = rng.standard_normal(n); out = np.zeros(n); blk = 2048
    for i in range(0, n, blk):
        f = 400 + 9000 * t[i] ** 2; out[i:i + blk] = bp(x[i:i + blk], f, min(f * 1.8, 20000))
    return out * t ** 2 * 0.5
def impact():
    n = int(2.2 * SR); t = np.arange(n) / SR; f = 30 + 70 * np.exp(-t / 0.08)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.7)
    crash = hp(rng.standard_normal(n), 3000) * np.exp(-t / 0.6) * 0.25
    return np.tanh(1.8 * boom) * 0.8 + crash
def reverse_crash(beats=2):
    n = at(beats); t = np.arange(n) / SR; x = hp(rng.standard_normal(n), 4000) * np.exp(-t / 0.5) * 0.3
    return x[::-1]

# The cowbell hook: E minor (phrygian flavour), 2 bars, 16ths: (step, midi note)
HOOK = [(0, 76), (3, 76), (6, 74), (8, 71), (10, 72), (12, 71), (14, 67),
        (16, 76), (19, 76), (22, 79), (24, 78), (26, 76), (28, 74), (30, 71)]
BASS = [(0, 40, 3.0), (3, 40, 0.9), (4, 43, 1.9), (6, 38, 1.9)]  # (beat in 8-beat cycle, midi, beats)
def sixteenth(b, s): return b + s / 4

for name, b0, b1, mode in SECTIONS:
    for bar in range(b0, b1, 4):
        last = bar + 4 >= b1
        for s in range(16):
            beat = sixteenth(bar, s)
            if mode in ('drop', 'phone'):
                if s in (0, 10) or (s == 7 and bar % 8 == 4): put(kick(), beat, 0.9)
                if s == 8: put(clap(), beat, 0.8); put(snare(), beat, 0.35)
                if s % 2 == 0: put(hat(), beat, 0.9 if s % 4 == 0 else 0.6, 0.25)
                if last and s >= 12: put(hat(), beat + 0.125, 0.5, -0.2)  # 32nd roll into the next section
                elif bar % 8 == 4 and s in (13, 14, 15): put(hat(), beat + 1 / 6, 0.5, -0.2)
            elif mode == 'half':
                if s == 0: put(kick(), beat, 0.8)
                if s == 8: put(clap(), beat, 0.6)
                if s % 4 == 2: put(hat(), beat, 0.5, 0.25)
            elif mode == 'break':
                if s in (0, 8): put(hat(True), beat, 0.4, 0.3)
            elif mode == 'intro':
                if s % 4 == 2 and bar >= b0 + 4: put(hat(), beat, 0.45, 0.25)
        # 808 bass
        if mode in ('drop', 'half'):
            for (bb, m, d) in BASS:
                beat = bar - (bar % 8) + bb
                if bar <= beat < bar + 4 and beat < b1: put(bass808(m, d * BEAT, slide_from=m + 7 if bb == 4 else None), beat, 0.62)
    # cowbell hook
    hook_g = {'intro': 0.6, 'drop': 1.0, 'break': 0.75, 'half': 0.7, 'outro': 0.9}[mode]
    for bar in range(b0, b1, 8):
        for (s, m) in HOOK:
            beat = sixteenth(bar, s)
            if beat < b1 and not (mode == 'outro' and beat >= b0 + 8):
                cb = cowbell(m, bright=0.4 if mode in ('intro', 'break') else 1.0)
                put(cb, beat, hook_g * 1.7, -0.15); put(cb * 0.35, beat + 0.75, hook_g * 1.7, 0.4)  # dotted echo
    # transitions: a riser and reverse crash into every drop, an impact on it
    if mode in ('drop', 'phone', 'outro') and b0 > 0 and SECTIONS[[s[0] for s in SECTIONS].index(name) - 1][3] != mode:
        put(impact(), b0, 0.9); put(reverse_crash(2), b0 - 2, 0.8)
    if mode == 'intro':
        put(noise_riser(4), b1 - 4, 0.7)
    if mode == 'break':
        put(noise_riser(4), b1 - 4, 0.8)
        for k in range(8): put(snare(), b1 - 2 + k * 0.25, 0.25 + k * 0.08)  # snare build
# outro: the beat stops on a hit, then the hook alone fades
ob = [s for s in SECTIONS if s[3] == 'outro'][0][1]
for k, beat in enumerate([ob, ob + 1.5, ob + 3]): put(bass808(40 - 12 * (k == 2), 1.4 * BEAT), beat, 0.8); put(kick(), beat, 0.9)
put(impact(), ob + 8, 1.0)
# intro mute before the first drop: silence the half beat before it (the "drop" gap)
g0 = at(8 - 0.5); g1 = at(8); L[g0:g1] *= np.linspace(1, 0, g1 - g0) ** 3; R[g0:g1] *= np.linspace(1, 0, g1 - g0) ** 3
# intro low-pass (muffled, opens into the drop), and the break's too
for name, b0, b1, mode in SECTIONS:
    if mode in ('intro', 'break'):
        i0, i1 = at(b0), at(b1)
        for ch in (L, R): ch[i0:i1] = lp(ch[i0:i1], 1400 if mode == 'intro' else 2200, 2)
# glue: sum, light sidechain pump on the kick grid, soft clip, master fade
x = np.stack([L, R], 1)
t = np.arange(N) / SR; ph = (t / BEAT) % 1; pump = 1 - 0.25 * np.exp(-ph / 0.18)
x *= pump[:, None]
end = at(TOTAL) + int(1.5 * SR); x = x[:end]; fade = int(2.0 * SR); x[-fade:] *= np.linspace(1, 0, fade)[:, None]
x = np.tanh(1.3 * x / (np.abs(x).max() + 1e-9) * 1.6) ; x /= np.abs(x).max() * 1.06
wavfile.write(sys.argv[1] if len(sys.argv) > 1 else 'music.wav', SR, (x * 32767).astype(np.int16))
print('music', round(len(x) / SR, 2), 's')
