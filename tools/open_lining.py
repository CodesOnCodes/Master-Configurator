#!/usr/bin/env python3
"""The lining inside the fronts of the jacket worn open (src/assets/open/): writes `<key>.lining.png` beside each
picture (greyscale, 255 = the satin lining, a soft edge of a pixel or so; new files: the pictures, masks and parts
are unchanged) and `lining_report.json`.

The satin inside each open front is a dark strip between the front's edge (or the facing, the medium-grey band of
cloth turned in along the edge) and the trousers or shirt in the opening. Found automatically it was not reliable
(the satin's lit folds, the crevice beside it and the parts seam all look alike), so each strip is traced by eye
(OPEN_LINING: per front, rows (y, x_left, x_right) on the aligned 1024x1536 picture), then each edge is snapped to
the picture: the outer edge to the light line of the front's edge (or the step from facing to satin) within 3 px
in and 9 px out, the inner edge to the step from dark satin to the lighter trousers / shirt within 3 px, each a
path moving at most a pixel a row, then smoothed (the inner one over about 15 rows). Only cloth pixels can be
lining. Fronts that show no satin (only shadow) are left out.

Run:  python3 -I tools/open_lining.py            (all)    --only key1,key2    --sheet <dir> (overlays to check by eye)
Needs numpy, scipy, Pillow.
"""
import argparse, json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OPEN = os.path.join(ROOT, 'src', 'assets', 'open')
TOP_FADE = 24.0  # rows over which each strip's top end fades into the front's cloth

# traced by eye (see the docstring); left out as showing no lining: double_4_notch_slim, double_4_peak_slim,
# double_4_peak_wide, single_1_notch_slim, single_3_notch_slim, the left fronts of double_4_notch_standard and
# single_1_notch_wide
OPEN_LINING = {
    'double_4_notch_standard': {'R': [(685, 564, 572), (720, 568, 580), (760, 574, 587), (800, 582, 594), (812, 585, 596)]},
    'double_4_notch_wide': {'L': [(590, 441, 455), (640, 433, 452), (700, 422, 440), (760, 413, 437), (800, 405, 430), (822, 402, 425)],
                            'R': [(545, 560, 567), (600, 562, 573), (700, 568, 588), (760, 575, 597), (820, 590, 607)]},
    'double_4_peak_standard': {'L': [(570, 430, 443), (640, 422, 440), (700, 415, 435), (760, 407, 430), (820, 402, 417)],
                               'R': [(570, 576, 588), (640, 582, 597), (700, 587, 607), (760, 600, 617), (820, 613, 620)]},
    'double_6_notch_slim': {'L': [(570, 440, 452), (640, 430, 446), (700, 425, 440), (760, 415, 433), (820, 410, 425)],
                            'R': [(570, 568, 575), (640, 572, 584), (700, 577, 590), (760, 588, 603), (820, 603, 617)]},
    'double_6_notch_standard': {'L': [(590, 443, 452), (640, 435, 450), (700, 428, 447), (760, 418, 440), (820, 408, 427)],
                                'R': [(590, 566, 574), (640, 571, 582), (700, 578, 590), (760, 585, 598), (820, 595, 608)]},
    'double_6_notch_wide': {'L': [(565, 452, 457), (640, 438, 457), (700, 427, 453), (760, 417, 445), (800, 410, 440), (820, 408, 433)],
                            'R': [(550, 560, 568), (640, 568, 578), (700, 575, 592), (760, 585, 607), (800, 595, 617), (820, 602, 620)]},
    'double_6_peak_slim': {'L': [(540, 440, 450), (640, 427, 440), (700, 420, 435), (760, 412, 427), (820, 403, 417)],
                           'R': [(540, 562, 570), (640, 573, 583), (700, 581, 593), (760, 590, 603), (820, 603, 615)]},
    'double_6_peak_standard': {'L': [(545, 446, 456), (640, 433, 450), (700, 423, 443), (760, 415, 432), (812, 407, 423)],
                               'R': [(545, 566, 575), (640, 573, 588), (700, 578, 597), (760, 588, 607), (812, 600, 615)]},
    'double_6_peak_wide': {'L': [(545, 443, 452), (640, 427, 443), (700, 418, 440), (760, 408, 435), (820, 398, 427)],
                           'R': [(545, 566, 574), (640, 573, 587), (700, 582, 598), (760, 595, 612), (820, 605, 623)]},
    'single_1_notch_standard': {'L': [(590, 438, 452), (640, 428, 450), (700, 410, 438), (760, 398, 425), (810, 390, 412)],
                                'R': [(590, 570, 583), (640, 578, 592), (700, 588, 601), (760, 598, 612), (820, 609, 623)]},
    'single_1_notch_wide': {'R': [(570, 570, 580), (600, 572, 583), (700, 586, 598), (800, 600, 613), (818, 604, 616)]},
    'single_1_peak_slim': {'L': [(550, 420, 434), (640, 407, 422), (700, 400, 416), (760, 396, 412), (810, 393, 408)],
                           'R': [(550, 581, 594), (600, 588, 600), (700, 597, 610), (800, 612, 625), (818, 616, 628)]},
    'single_1_peak_standard': {'L': [(650, 425, 440), (720, 412, 427), (780, 402, 418), (815, 398, 410)],
                               'R': [(620, 578, 590), (700, 590, 602), (760, 598, 612), (810, 607, 620)]},
    'single_1_peak_wide': {'L': [(640, 410, 440), (700, 393, 425), (760, 382, 412), (800, 378, 400), (822, 385, 395)],
                           'R': [(600, 570, 586), (640, 574, 594), (700, 580, 606), (760, 590, 618), (800, 600, 630), (825, 608, 638)]},
    'single_2_notch_slim': {'L': [(640, 418, 432), (680, 408, 427), (700, 404, 422), (760, 392, 411), (800, 386, 402), (812, 386, 397)],
                            'R': [(640, 580, 593), (700, 588, 609), (760, 598, 620), (800, 610, 630), (812, 616, 630)]},
    'single_2_notch_standard': {'L': [(640, 405, 425), (700, 390, 410), (760, 375, 395), (800, 368, 385)],
                                'R': [(640, 580, 595), (700, 590, 610), (760, 600, 625), (800, 615, 635)]},
    'single_2_notch_wide': {'L': [(640, 410, 430), (700, 395, 420), (760, 385, 405), (800, 375, 395)],
                            'R': [(640, 570, 585), (700, 578, 590), (760, 588, 598), (800, 598, 606), (815, 603, 610)]},
    'single_2_peak_slim': {'L': [(640, 415, 435), (700, 405, 425), (760, 395, 415), (800, 390, 405)],
                           'R': [(640, 575, 585), (700, 585, 600), (760, 595, 610), (800, 605, 625)]},
    'single_2_peak_standard': {'L': [(640, 415, 435), (700, 400, 420), (760, 390, 410), (800, 385, 400)],
                               'R': [(640, 575, 590), (700, 585, 600), (760, 595, 610), (800, 605, 620)]},
    'single_2_peak_wide': {'L': [(640, 405, 425), (700, 390, 415), (760, 375, 400), (800, 370, 390)],
                           'R': [(640, 580, 595), (700, 590, 610), (760, 600, 625), (800, 615, 635)]},
    'single_3_notch_standard': {'L': [(600, 435, 445), (700, 420, 435), (760, 410, 425), (800, 405, 415)],
                                'R': [(600, 570, 580), (700, 575, 590), (760, 585, 600), (800, 595, 610)]},
    'single_3_notch_wide': {'L': [(620, 420, 440), (700, 410, 430), (760, 395, 420), (800, 390, 410)],
                            'R': [(640, 580, 590), (700, 585, 600), (760, 595, 615), (800, 610, 630)]},
    'single_3_peak_slim': {'L': [(600, 425, 445), (700, 410, 430), (760, 400, 420), (800, 395, 415)],
                           'R': [(600, 575, 590), (700, 585, 600), (760, 595, 615), (800, 605, 625)]},
    'single_3_peak_standard': {'L': [(640, 410, 435), (700, 395, 420), (760, 390, 410), (800, 390, 405)],
                               'R': [(640, 575, 590), (700, 585, 600), (760, 595, 610), (800, 600, 615)]},
    'single_3_peak_wide': {'L': [(600, 420, 440), (700, 405, 430), (760, 395, 420), (800, 390, 410)],
                           'R': [(600, 570, 585), (700, 580, 600), (760, 595, 615), (800, 605, 625)]},
}


def snap(score, guide, ys, win):
    """a path x(y) within guide(y) +- win, moving at most 1 px a row, of greatest total score"""
    n, K = len(ys), 2 * win + 1
    g = np.round(guide).astype(int)
    S = np.array([[score(y, gg + d - win) for d in range(K)] for y, gg in zip(ys, g)])
    best = S[0].copy(); back = np.zeros((n, K), int)
    for r in range(1, n):
        sh = g[r] - g[r - 1]  # (the window moves with the guide)
        nb = np.full(K, -1e9); bk = np.zeros(K, int)
        for j in range(K):
            for dj in (-1, 0, 1):
                pj = j + sh + dj
                if 0 <= pj < K and best[pj] > nb[j]: nb[j] = best[pj]; bk[j] = pj
        best = nb + S[r]; back[r] = bk
    j = int(np.argmax(best)); out = np.zeros(n)
    for r in range(n - 1, -1, -1):
        out[r] = g[r] + j - win; j = back[r, j]
    return out


def extend(rows, side, v, cloth, jacket):
    """The traces were drawn over the middle of each strip: carry them on up and down along their own slope (the
    last 40 rows') while the strip stays satin: cloth, about as dark as the traced satin (and below, while the front
    is still beside it: its hem ends the lining)."""
    h, w = v.shape
    sgn = -1 if side == 'L' else 1
    rows = sorted(rows)
    def at(y, x): return v[y, int(np.clip(x, 0, w - 1))]
    strip = lambda y, a, b: [int(x) for x in range(int(round(min(a, b))), int(round(max(a, b))) + 1)]
    ref = np.median([at(y, x) for (y, a, b) in rows for x in strip(y, a, b)])
    # (the front's own cloth beside the strip: going up, the satin runs on while darker than it)
    front = np.median([at(y, (a - 8) if side == 'L' else (b + 8)) for (y, a, b) in rows])
    top_lim = max(ref + 0.1, front - 0.04)
    out = list(rows)
    for end, step in ((0, -1), (-1, 1)):
        (y1, a1, b1) = rows[end]
        (y0, a0, b0) = min((r for r in rows if r[0] != y1), key=lambda r: abs(r[0] - (y1 - 40 * step)))
        if y1 == y0: continue
        da, db = (a1 - a0) / (y1 - y0), (b1 - b0) / (y1 - y0)
        y, a, b, add = y1, a1, b1, []
        for k in range(1, 120):
            y += step; a += da * step; b += db * step
            if not (0 <= y < h) or b - a < 3: break
            # (going up, the outer half only: the inner one crosses the belt in the opening)
            xs = strip(y, a, b) if step > 0 else strip(y, a, (a + b) / 2) if side == 'L' else strip(y, (a + b) / 2, b)
            xs = [x for x in xs if 0 <= x < w]
            on = [x for x in xs if cloth[y, x]]
            if len(on) < 0.6 * len(xs) or np.median([at(y, x) for x in on]) > (ref + 0.1 if step > 0 else top_lim):
                if os.environ.get('LINING_DEBUG'): print(side, step, y, len(on), len(xs), np.median([at(y, x) for x in on]) if on else None, ref, top_lim)
                break
            xo = a - 4 if side == 'L' else b + 4  # (the front beside the strip)
            if step > 0 and not jacket[y, int(np.clip(xo, 0, w - 1))]: break
            if k % 5 == 0: add.append((y, a, b))
        # (the last few rows before the stop are the satin's end: drop the last 5)
        out += add[:-1] if len(add) > 1 else []
    return sorted(set(out))


def edges(a, sides, cloth=None, jacket=None):
    """per front: rows, outer edge, inner edge (float x)"""
    h, w = a.shape[:2]
    v = ndi.gaussian_filter(a[..., :3].max(2) / 255.0, 1.0)
    V = lambda y, x: v[y, min(max(x, 0), w - 1)]
    out = {}
    for side, rows in sides.items():
        rows = sorted(rows)
        if cloth is not None: rows = extend(rows, side, v, cloth, jacket)
        ys = np.arange(rows[0][0], rows[-1][0] + 1)
        sgn = -1 if side == 'L' else 1  # (outward, toward the front's edge)
        ry = [r[0] for r in rows]
        go = np.interp(ys, ry, [r[1] if side == 'L' else r[2] for r in rows])
        gi = np.interp(ys, ry, [r[2] if side == 'L' else r[1] for r in rows])
        # outer: a light line (the front's edge) or the step up from the satin, 3 px in to 9 px out of the trace
        xo = snap(lambda y, x: 2 * (V(y, x) - 0.5 * (V(y, x - 2) + V(y, x + 2))) + (V(y, x + sgn) - V(y, x - 2 * sgn)),
                  go + sgn * 3, ys, 6)
        # inner: the step from the dark satin up to the trousers / shirt beside it
        xi = snap(lambda y, x: V(y, x - 2 * sgn) - V(y, x + sgn), gi, ys, 3)
        xo = ndi.uniform_filter1d(xo, 5)
        xi = ndi.uniform_filter1d(ndi.median_filter(xi, 15, mode='nearest'), 11, mode='nearest')
        out[side] = (ys, xo, xi)
    return out


def lining(key):
    a = np.asarray(Image.open(os.path.join(OPEN, key + '.webp')).convert('RGBA'))
    cloth = np.asarray(Image.open(os.path.join(OPEN, key + '.mask.png')).convert('RGB'))[..., 0] > 127
    jacket = cloth & (np.asarray(Image.open(os.path.join(OPEN, key + '.parts.png')).convert('L')) < 128)
    h, w = a.shape[:2]
    L = np.zeros((h, w), np.float32)
    E = edges(a, OPEN_LINING[key], cloth, jacket)
    for side, (ys, xo, xi) in E.items():
        for y, o, i in zip(ys, xo, xi):
            # (the front's edge line itself is cloth: the lining stops a pixel short of it)
            x0, x1 = (o + 1.0, i) if side == 'L' else (i, o - 1.0)
            if x1 - x0 < 1: continue
            xs = np.arange(int(np.floor(x0)), int(np.ceil(x1)) + 1)
            cov = np.clip(np.minimum(xs + 0.5 - x0, x1 - (xs - 0.5)), 0, 1)
            # (its top end fades in over TOP_FADE rows: above, the satin narrows into the shadow under the lapel)
            cov = cov * min(1.0, (y - ys[0] + 1) / TOP_FADE)
            L[y, xs] = np.maximum(L[y, xs], cov)
    # the satin's shadowed side along the front's edge: the outer edge can stop on the line between the lit and the
    # shadowed satin (the shadow showed in the jacket's cloth, as a jagged strip), so the lining grows outward
    # through cloth darker than halfway to the front's own cloth, joined to it, at most 18 px past the outer edge;
    # then small gaps are closed and holes filled
    v = ndi.gaussian_filter(a[..., :3].max(2) / 255.0, 1.0)
    core = L > 0.5
    grow = np.zeros((h, w), bool)
    for side, (ys, xo, xi) in E.items():
        sgn = -1 if side == 'L' else 1
        sat = [v[y, x] for y, o, i in zip(ys, xo, xi) for x in range(int(min(o, i)) + 1, int(max(o, i)))]
        fr = [v[y, int(np.clip(o + sgn * 12, 0, w - 1))] for y, o in zip(ys, xo)]
        thr = (np.median(sat) + np.median(fr)) / 2
        for y, o in zip(ys, xo):
            x0, x1 = sorted((int(round(o)), int(round(o)) + sgn * 18))
            x0, x1 = max(0, x0), min(w - 1, x1)
            grow[y, x0:x1 + 1] = cloth[y, x0:x1 + 1] & (v[y, x0:x1 + 1] < thr)
    grow |= core
    lab, _ = ndi.label(grow)
    keep = np.isin(lab, np.unique(lab[core]))
    keep &= grow
    keep = ndi.binary_closing(keep, np.ones((5, 3), bool)) | keep
    keep = ndi.binary_fill_holes(keep)
    keep = ndi.binary_opening(keep, np.ones((3, 3), bool)) | core
    # (each row's outer extent evened out over the rows, and the row filled up to it: the satin's lit flecks
    # beside the front's edge are as light as the cloth and left holes and a ragged edge)
    for side, (ys, xo, xi) in E.items():
        sgn = -1 if side == 'L' else 1
        ext = np.zeros(len(ys))
        for r, (y, o, i) in enumerate(zip(ys, xo, xi)):
            x = int(round(o)) + sgn * 18
            while x != int(round(i)) and not (0 <= x < w and keep[y, x]): x -= sgn
            ext[r] = (x - o) * sgn
        ext = ndi.uniform_filter1d(ndi.median_filter(ext, 15, mode='nearest'), 9, mode='nearest')
        # (toward the hem the satin narrows into the front's corner, whose shadow is not lining: no widening there)
        if len(ext) > 40: ext[-30:] = np.minimum(ext[-30:], ext[-31])
        for r, (y, o, i) in enumerate(zip(ys, xo, xi)):
            e = o + sgn * max(0.0, ext[r])
            x0, x1 = sorted((int(round(i)), int(round(e))))
            keep[y, max(0, x0):min(w, x1 + 1)] = True
            far = (np.arange(w) - e) * sgn > 0.5  # (beyond the evened edge: not lining)
            keep[y, far & ((np.arange(w) - o) * sgn > 0)] = False
    ramp = np.zeros((h, w), np.float32)
    mid = w // 2  # (the left front's strip lies left of the centre, the right one's right of it)
    for side, (ys, xo, xi) in E.items():
        cols = slice(0, mid) if side == 'L' else slice(mid, w)
        ramp[ys[0]:ys[-1] + 1, cols] = np.minimum(1.0, (np.arange(ys[0], ys[-1] + 1) - ys[0] + 1) / TOP_FADE)[:, None]
    L = np.maximum(L, (keep & cloth) * ramp)
    # the crevice between the satin and the trousers (or shirt) that the parts file gives the jacket: the satin's
    # shadowed turn, so lining too (painted in the jacket's cloth it showed as a jagged dark line), within 10 px
    for side, (ys, xo, xi) in E.items():
        sgn = -1 if side == 'L' else 1
        for y, i in zip(ys, xi):
            if L[y].max() < 0.5: continue
            for k in range(0, 11):
                x = int(round(i)) - sgn * k
                if 0 <= x < w and jacket[y, x]: L[y, x] = max(L[y, x], min(1.0, (y - ys[0] + 1) / TOP_FADE))
    L = ndi.gaussian_filter(L, (0.6, 0.3)) * cloth
    return a, np.clip(np.round(L * 255), 0, 255).astype(np.uint8), E


def overlay(a, L, key):
    al = a[..., 3:4] / 255.0
    img = a[..., :3] * al + 255 * (1 - al)
    lum = img.mean(2, keepdims=True) / 128.0
    t = (L / 255.0)[..., None]
    img = img * (1 - t) + np.array([60, 140, 60]) * lum * t
    im = Image.fromarray(img.clip(0, 255).astype(np.uint8)).crop((340, 500, 680, 860))
    im = im.resize((im.width * 2, im.height * 2), Image.LANCZOS)
    ImageDraw.Draw(im).text((4, 4), key, fill='red')
    return im


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--sheet', default='')
    args = ap.parse_args()
    keys = sorted(OPEN_LINING)
    if args.only: keys = [k for k in keys if k in args.only.split(',')]
    rp = os.path.join(OPEN, 'lining_report.json')
    report = json.load(open(rp)) if os.path.exists(rp) else {}
    if args.sheet: os.makedirs(args.sheet, exist_ok=True)
    for k in keys:
        a, L, E = lining(k)
        Image.fromarray(L, 'L').save(os.path.join(OPEN, k + '.lining.png'), optimize=True)
        report[k] = {s: {'rows': [int(ys[0]), int(ys[-1])], 'px': int((L > 127).sum())} for s, (ys, _, _) in E.items()}
        if args.sheet: overlay(a, L, k).save(os.path.join(args.sheet, k + '.png'))
        print(k, ' '.join(f"{s} {r['rows'][0]}-{r['rows'][1]}" for s, r in report[k].items()), (L > 127).sum(), 'px')
    json.dump(dict(sorted(report.items())), open(rp, 'w'), indent=1)


if __name__ == '__main__':
    main()
