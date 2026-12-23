"""Pocket styles for the jacket and the waistcoat, from the owner's pocket pictures.

The owner's pictures show each pocket style on ONE jacket (single_2_notch_standard) and ONE waistcoat
(single_5_none_pointed, on the model and alone). Only the POCKETS are taken from them: for each style, the
pocket areas (where the picture differs from the plain one: its own pockets and the old pockets it replaces)
are cut out as a soft-edged patch, and the page lays the patch onto whichever jacket or waistcoat it shows,
moved to that picture's own pocket position and matched to its shading.

Input : a folder with the owner's pictures, names as sent:
          model_front__single_2_notch_standard__pocket_<jetted|patch|slanted_flap|ticket>.png
          model_front_vest__single_5_none_pointed__pocket_<none|flap|patch|watch>.png
          vest_front__single_5_none_pointed__pocket_<none|flap|patch|watch>.png
Output: src/assets/pockets/
          <family>__<style>.webp   the patch (cut to its box; alpha = where it applies)
          <family>__<style>.plain.png   where the patch is plain cloth (255), not a pocket's seam or edge (0)
          pockets.json             per patch its box and centre line; per target picture its left and right
                                   pocket shift [dx, dy] and brightness gain against the source picture
        families: 'jacket' (targets: every src/assets/suits picture), 'vest' (src/assets/views/front_vest__*),
                  'ghost_vest' (src/assets/ghost/vest/front__*).
Usage:  python3 -I tools/process_pockets.py "<folder>"     (npm run pockets -- "<folder>")
        npm run pockets -- --open-only   only the open jackets' pockets (after npm run open)
Needs the jacket set, the views (process_views.py, process_vests.py) and the ghost waistcoats first.
"""
import argparse, json, pathlib, re, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import process_model as pm  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
A = ROOT / "src" / "assets"
OUT = A / "pockets"
SEARCH = 18          # px searched for each target's pocket position
MARGIN = 6           # px the patch reaches past the pocket's own outline
FEATHER = 2.2        # soft edge (gaussian sigma, px)

JACKET = {"jetted": "jetted", "patch": "patch", "slanted_flap": "slanted", "ticket": "ticket"}
VEST = {"none": "none", "flap": "flap", "patch": "patch", "watch": "watch"}


def rgba(path):
    return np.asarray(Image.open(path).convert("RGBA")).astype(np.float32)


def flat(a):
    al = a[..., 3:] / 255
    return a[..., :3] * al + 255 * (1 - al)


def lum(rgb):
    return rgb @ np.array([0.299, 0.587, 0.114], np.float32)


def edges(g):
    g = ndi.gaussian_filter(g, 1.0)
    return np.hypot(ndi.sobel(g, 0), ndi.sobel(g, 1))


# Pocket boxes [x0, y0, x1, y1], measured by eye on the owner's pictures once aligned (see main): for each family
# the pockets every target picture already has ('old', which a new style must cover) and each style's own.
JACKET_OLD = [(350, 625, 425, 688), (600, 625, 675, 688)]          # the flap pockets of every jacket picture
JACKET_NEW = {
    "jetted": [(355, 632, 435, 660), (588, 630, 670, 660)],
    "patch": [(355, 615, 447, 775), (578, 615, 670, 775)],
    "slanted": [(348, 628, 440, 698), (585, 628, 680, 696)],
    "ticket": [(368, 560, 438, 614)],                                 # the ticket pocket only: the flaps stay
}
VEST_OLD = [(386, 573, 460, 597), (562, 573, 634, 595)]            # the jetted pockets of every waistcoat picture
VEST_NEW = {
    "none": [],
    "flap": [(385, 566, 467, 604), (560, 566, 638, 604)],
    "patch": [(380, 556, 467, 654), (555, 556, 642, 654)],
    "watch": [(555, 355, 617, 375)],                                  # the watch pocket only: the jets stay
}
GVEST_OLD = [(640, 515, 730, 550), (870, 515, 962, 552)]
GVEST_NEW = {
    "none": [],
    "flap": [(632, 497, 731, 545), (872, 497, 963, 549)],
    "patch": [(650, 496, 742, 617), (861, 496, 952, 617)],
    "watch": [(845, 260, 941, 283)],
}
COVERS_OLD = {"jetted", "patch", "slanted", "none", "flap"}         # styles that take the old pockets away


def region(shape, boxes):
    m = np.zeros(shape, bool)
    for (x0, y0, x1, y1) in boxes:
        m[y0:y1, x0:x1] = True
    return m


def low(g, weight, sigma=8.0, med=15):
    """The cloth's broad shading: thin lines (pocket edges) taken out by a median, then a weighted blur."""
    g = ndi.median_filter(g, med)
    w = weight.astype(np.float32)
    return ndi.gaussian_filter(g * w, sigma) / np.maximum(ndi.gaussian_filter(w, sigma), 1e-3)


def despeck(src_rgb, area):
    """Small dark specks inside the pocket area (a mark the AI left where the old flap's corner was): pieces much
    darker than the cloth round them, under 40 px and at most 13 px long, take the cloth's median."""
    L = lum(src_rgb)
    med = ndi.median_filter(L, 15)
    dark = (L < med - 28) & ndi.binary_dilation(area, iterations=MARGIN)
    lab, n = ndi.label(dark, np.ones((3, 3)))
    out = src_rgb.copy()
    medc = np.dstack([ndi.median_filter(src_rgb[..., c], 7) for c in range(3)])
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        piece = lab[sl] == i
        if piece.sum() < 40 and max(sl[0].stop - sl[0].start, sl[1].stop - sl[1].start) <= 13:
            grown = ndi.binary_dilation(lab == i, iterations=1)
            out[grown] = medc[grown]
    return out


def patch(src_rgb, area, cloth, split, src_cloth=None):
    """The patch: the source's pixels over the pocket area (+ MARGIN, soft edge), cut to its box, as the ratio to the
    source's own broad shading (128 = 1.0), so the page can multiply it by the target's shading."""
    src_rgb = despeck(src_rgb, area)
    cloth = ndi.binary_fill_holes(ndi.binary_closing(cloth, iterations=3)) | cloth  # (the old pockets' shadow is a hole)
    own = ndi.binary_erosion(ndi.binary_opening(lum(src_rgb) < 200, iterations=2), iterations=2)  # the source's cloth
    alpha = ndi.gaussian_filter(ndi.binary_dilation(area, iterations=MARGIN).astype(np.float32), FEATHER) * cloth
    alpha *= ndi.gaussian_filter(own.astype(np.float32), 1.0)
    alpha[alpha < 0.02] = 0
    ys, xs = np.where(alpha > 0)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    big = ndi.binary_dilation(area, iterations=40)
    L = low(lum(src_rgb), cloth & big & (src_cloth if src_cloth is not None else True))
    q = src_rgb / np.maximum(L, 8)[..., None] * 128
    a = np.dstack([q[y0:y1, x0:x1], alpha[y0:y1, x0:x1, None] * 255]).round().clip(0, 255).astype(np.uint8)
    im = Image.fromarray(a, "RGBA")
    im.plain = plain_map(a)
    return im, dict(x=int(x0), y=int(y0), w=int(x1 - x0), h=int(y1 - y0), split=int(split))


def plain_map(a):
    """Where the patch is plain cloth (255) rather than a pocket's seam, edge or shadow line (0): the page gives the
    plain cloth the target picture's own weave (the owner's pocket pictures have a smoother weave than some)."""
    g = ndi.gaussian_filter(lum(a[..., :3].astype(np.float32)), 1.0)
    e = np.hypot(ndi.sobel(g, 0), ndi.sobel(g, 1)) > 45
    e = ndi.binary_dilation(e, iterations=2)
    plain = 1 - ndi.gaussian_filter(e.astype(np.float32), 1.2)
    return Image.fromarray((plain.clip(0, 1) * 255).round().astype(np.uint8), "L")


def warp_side(img, k, sx, sy, tx, ty, shape):
    """Scale `img` by k about the source point (sx, sy) and put that point at (tx, ty), on a canvas of `shape`."""
    H, W = shape
    im = Image.fromarray(img.clip(0, 255).astype(np.uint8))
    out = im.transform((W, H), Image.AFFINE, (1 / k, 0, sx - tx / k, 0, 1 / k, sy - ty / k), resample=Image.BICUBIC,
                       fillcolor=(255, 255, 255))
    return np.asarray(out).astype(np.float32)


def as_locate(boxes, pad=4):
    return [(y0 - pad, y1 + pad, x0 - pad, x1 + pad) for (x0, y0, x1, y1) in boxes]


def bbox(m, pad=0):
    ys, xs = np.where(m)
    return (max(0, ys.min() - pad), ys.max() + 1 + pad, max(0, xs.min() - pad), xs.max() + 1 + pad)


def locate(src_rgb, tgt_rgb, tgt_cloth, boxes, src_cloth=None):
    """Each pocket (box) of the source, found in the target: the shift with the best match of edges, and the
    target's brightness against the source's in a ring round it (cloth only)."""
    es, et = edges(lum(src_rgb)), edges(lum(tgt_rgb))
    ls, lt = ndi.gaussian_filter(lum(src_rgb), 3), ndi.gaussian_filter(lum(tgt_rgb), 3)
    res = []
    for (y0, y1, x0, x1) in boxes:
        t = es[y0:y1, x0:x1]
        t = (t - t.mean()) / (t.std() + 1e-6)
        best = (-9, 0, 0)
        for dy in range(-SEARCH, SEARCH + 1):
            for dx in range(-SEARCH, SEARCH + 1):
                if y0 + dy < 0 or x0 + dx < 0 or y1 + dy > et.shape[0] or x1 + dx > et.shape[1]:
                    continue
                q = et[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
                s = float(((q - q.mean()) / (q.std() + 1e-6) * t).mean())
                if s > best[0]:
                    best = (s, dx, dy)
        _, dx, dy = best
        ring = np.zeros(lt.shape, bool)
        ring[max(0, y0 - 16):y1 + 16, max(0, x0 - 16):x1 + 16] = True
        ring[y0 - 2:y1 + 2, x0 - 2:x1 + 2] = False
        sh = np.roll(ring, (dy, dx), (0, 1))
        okt = sh & tgt_cloth
        oks = ring & (src_cloth if src_cloth is not None else True)
        gain = float(np.median(lt[okt]) / max(1.0, np.median(ls[oks]))) if okt.sum() > 50 and oks.sum() > 50 else 1.0
        res.append([int(dx), int(dy), round(float(np.clip(gain, 0.6, 1.6)), 4), round(best[0], 3)])
    return res


def top_cloth(set_dir, key):
    """The top garment's cloth in a target picture: mask R, and parts 0 where there is a parts file."""
    m = np.asarray(Image.open(set_dir / f"{key}.mask.png"))
    c = m[..., 0] > 127
    p = set_dir / f"{key}.parts.png"
    if p.exists():
        c &= np.asarray(Image.open(p).convert("L")) < 128
    return c


def fit_box(src, ref_alpha):
    """Place a raw product picture (white backdrop) on the target canvas: its garment's box onto the target's."""
    nw = pm.load(src) if isinstance(src, (str, pathlib.Path)) else src
    a = np.asarray(nw).astype(np.float32)
    fg = a.min(2) < 235
    t0, t1, l0, l1 = bbox(fg)
    T0, T1, L0, L1 = bbox(ref_alpha)
    k = (T1 - T0) / float(t1 - t0)
    cx, CX = (l0 + l1) / 2, (L0 + L1) / 2
    H, W = ref_alpha.shape
    out = nw.transform((W, H), Image.AFFINE, (1 / k, 0, cx - CX / k, 0, 1 / k, t0 - T0 / k),
                       resample=Image.BICUBIC, fillcolor=(255, 255, 255))
    return np.asarray(out).astype(np.float32), dict(scale=round(k, 4))


def refine_shift(src_rgb, ref_rgb, area, r=12):
    """A small whole-garment shift that lines the source up with the reference picture (edges)."""
    y0, y1, x0, x1 = area
    es, er = edges(lum(src_rgb)), edges(lum(ref_rgb))
    t = er[y0:y1, x0:x1]
    best = (-9, 0, 0)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            q = es[y0 - dy:y1 - dy, x0 - dx:x1 - dx]
            s = float(((q - q.mean()) * (t - t.mean())).mean())
            if s > best[0]:
                best = (s, dx, dy)
    return best[1], best[2]


def shift(img, dx, dy, fill=255):
    out = np.full_like(img, fill)
    H, W = img.shape[:2]
    out[max(0, dy):H + min(0, dy), max(0, dx):W + min(0, dx)] = img[max(0, -dy):H - max(0, dy), max(0, -dx):W - max(0, dx)]
    return out


# The jackets worn open: their fronts swing out, so the flaps show foreshortened (about 40 x 44 px against the
# master's 65 x 50) and each picture's own sit a little elsewhere. Each flap is found by matching the flaps of one open
# picture, measured by eye (OPEN_REF_FLAPS), on the brightness less its broad light, the backdrop and the dark lining
# filled with cloth (their edges drew the match); scale 0.95 - 1.15 across, 0.85 - 1.15 down.
OPEN_REF = "single_2_notch_standard"
OPEN_REF_FLAPS = [(352, 627, 392, 671), (629, 628, 669, 671)]
MASTER_FLAPS = [(355, 630, 420, 680), (605, 630, 670, 680)]           # 65 x 50 at (387.5, 655) and (637.5, 655)
# flaps partly behind the arm, where the match was ambiguous: measured by eye (x0, y0, x1, y1), per side
OPEN_BY_EYE = {
    "double_4_notch_standard": {1: (638, 626, 679, 670)},
    "double_6_notch_standard": {1: (637, 626, 678, 670)},
    "single_1_notch_standard": {1: (626, 630, 670, 673)},
}


def open_detail(key):
    T = flat(rgba(A / "open" / f"{key}.webp"))
    c = top_cloth(A / "open", key)
    L = lum(T)
    ref = np.median(L[c])
    L = ndi.gaussian_filter(np.where(c & (L > 0.6 * ref), L, ref), 0.7)
    return L - ndi.uniform_filter(L, 25)


def open_flap(det, tpl_det, side, pad=8):
    """The flap's box in an open picture (det), from the reference picture's (tpl_det)."""
    x0, y0, x1, y1 = OPEN_REF_FLAPS[side]
    tpl = tpl_det[y0 - pad:y1 + pad, x0 - pad:x1 + pad]
    th, tw = tpl.shape
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2

    def sc(kx, ky, dx, dy):
        t = np.asarray(Image.fromarray(tpl).resize((int(round(tw * kx)), int(round(th * ky))), Image.BILINEAR))
        t = (t - t.mean()) / (t.std() + 1e-6)
        h, w = t.shape
        X, Y = int(round(cx + dx - w / 2)), int(round(cy + dy - h / 2))
        q = det[Y:Y + h, X:X + w]
        return float(((q - q.mean()) / (q.std() + 1e-6) * t).mean())

    best = (-9, 1, 1, 0, 0)
    for kx in np.arange(0.95, 1.16, 0.05):
        for ky in np.arange(0.85, 1.16, 0.05):
            for dy in range(-20, 21, 2):
                for dx in range(-30, 31, 2):
                    s = sc(kx, ky, dx, dy)
                    if s > best[0]:
                        best = (s, kx, ky, dx, dy)
    _, a, b, c0, d0 = best
    for kx in np.clip(np.arange(a - 0.04, a + 0.041, 0.02), 0.95, 1.15):
        for ky in np.arange(b - 0.04, b + 0.041, 0.02):
            for dy in range(d0 - 1, d0 + 2):
                for dx in range(c0 - 1, c0 + 2):
                    s = sc(kx, ky, dx, dy)
                    if s > best[0]:
                        best = (s, kx, ky, dx, dy)
    s, kx, ky, dx, dy = best
    w, h = (x1 - x0) * kx, (y1 - y0) * ky
    return round(s, 3), (cx + dx - w / 2, cy + dy - h / 2, cx + dx + w / 2, cy + dy + h / 2)


def open_targets(report):
    """The jackets worn open (src/assets/open/, tools/process_open.py): each side's flap found (open_flap), stored
    as [dx, dy, gain, score, kx, ky]: the page scales the patch about the old pockets' box centre by (kx, ky) and
    moves it by (dx, dy), so the master's flap lands on this one."""
    odir = A / "open"
    ref = open_detail(OPEN_REF)
    for p in sorted(odir.glob("*.webp")):
        key = p.stem
        det = open_detail(key)
        sides = []
        for side in (0, 1):
            if side in OPEN_BY_EYE.get(key, {}):
                score, b = 1.0, OPEN_BY_EYE[key][side]
            else:
                score, b = open_flap(det, ref, side)
            mx0, my0, mx1, my1 = MASTER_FLAPS[side]
            ox0, oy0, ox1, oy1 = JACKET_OLD[side]
            O = ((ox0 + ox1) / 2, (oy0 + oy1) / 2)
            F = ((mx0 + mx1) / 2, (my0 + my1) / 2)
            kx, ky = (b[2] - b[0]) / (mx1 - mx0), (b[3] - b[1]) / (my1 - my0)
            T = ((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)
            dx = T[0] - O[0] - kx * (F[0] - O[0])
            dy = T[1] - O[1] - ky * (F[1] - O[1])
            sides.append([int(round(dx)), int(round(dy)), 1.0, score, round(kx, 4), round(ky, 4)])
        report["targets"][f"open/{key}"] = sides
        print(f"open {key:26s} {sides}", flush=True)
    print("open jacket targets", sum(k.startswith("open/") for k in report["targets"]))


# The garment worn open (src/assets/ghost/open/): as on the model, the fronts swing out and the flaps show
# foreshortened at their outer edges (about 40 x 54 px against the buttoned product shot's 70 x 63), or not at all
# (single_1_notch_wide's fronts curl round them). Each flap is found by matching one picture's, measured by eye
# (GHOST_OPEN_REF_FLAPS: welt top to flap foot), on the brightness less its broad light; a side whose best match
# stays below GHOST_OPEN_MIN is stored as null and the page leaves it as photographed.
GHOST_OPEN_REF = "single_1_notch_slim"
GHOST_OPEN_REF_FLAPS = [(301, 558, 342, 612), (632, 556, 671, 610)]
GHOST_FLAPS = [(299, 570, 369, 633), (587, 568, 663, 633)]  # the buttoned ghost master's, measured the same way
GHOST_OPEN_MIN = 0.45
# flaps half round the fronts' edge, where the match failed or fell on plain cloth: measured by eye (x0, y0, x1, y1),
# or None where the side shows no flap
GHOST_OPEN_BY_EYE = {
    "double_4_peak_standard": {1: (655, 562, 681, 612)},
    "single_2_notch_slim": {1: None},
    "single_2_notch_standard": {1: (660, 562, 686, 623)},
    "single_2_notch_wide": {1: None},
    "single_2_peak_slim": {0: (290, 558, 311, 613), 1: None},
    "single_2_peak_standard": {1: (663, 560, 690, 617)},
    "single_3_notch_wide": {0: (300, 562, 324, 618), 1: (659, 562, 686, 618)},
}


def ghost_open_detail(key, split):
    T = flat(rgba(A / "ghost" / "open" / f"{key}.webp"))
    m = np.asarray(Image.open(A / "ghost" / "open" / f"{key}.mask.png"))
    c = (m[..., 0] > 127) & (m[..., 1] < 64)
    c[:, split:] = False
    L = lum(T)
    ref = np.median(L[c])
    L = ndi.gaussian_filter(np.where(c & (L > 0.6 * ref), L, ref), 0.7)
    return L - ndi.uniform_filter(L, 25)


def ghost_open_flap(det, tpl_det, side, pad=8):
    """The flap's box in an open product shot (det), from the reference picture's (tpl_det); scale 0.75 - 1.3
    across (the fronts turn more or less), 0.85 - 1.15 down."""
    x0, y0, x1, y1 = GHOST_OPEN_REF_FLAPS[side]
    tpl = tpl_det[y0 - pad:y1 + pad, x0 - pad:x1 + pad]
    th, tw = tpl.shape
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2

    def scores(kx, ky, dxs, dys):
        t = np.asarray(Image.fromarray(tpl).resize((int(round(tw * kx)), int(round(th * ky))), Image.BILINEAR))
        t = (t - t.mean()) / (t.std() + 1e-6)
        h, w = t.shape
        out = []
        for dy in dys:
            for dx in dxs:
                X, Y = int(round(cx + dx - w / 2)), int(round(cy + dy - h / 2))
                q = det[Y:Y + h, X:X + w]
                if q.shape != t.shape:
                    continue
                out.append((float(((q - q.mean()) / (q.std() + 1e-6) * t).mean()), kx, ky, dx, dy))
        return out

    best = (-9, 1, 1, 0, 0)
    for kx in np.arange(0.75, 1.31, 0.05):
        for ky in np.arange(0.85, 1.16, 0.05):
            best = max([best] + scores(kx, ky, range(-44, 45, 2), range(-30, 31, 2)))
    _, a, b, c0, d0 = best
    for kx in np.clip(np.arange(a - 0.04, a + 0.041, 0.02), 0.75, 1.3):
        for ky in np.arange(b - 0.04, b + 0.041, 0.02):
            best = max([best] + scores(kx, ky, range(c0 - 1, c0 + 2), range(d0 - 1, d0 + 2)))
    s, kx, ky, dx, dy = best
    w, h = (x1 - x0) * kx, (y1 - y0) * ky
    return round(s, 3), (cx + dx - w / 2, cy + dy - h / 2, cx + dx + w / 2, cy + dy + h / 2)


def ghost_open_targets(report):
    """The garment worn open (src/assets/ghost/open/, tools/process_ghost_open.py): each side's flap found
    (ghost_open_flap), stored as open_targets does ([dx, dy, gain, score, kx, ky] about the ghost jacket's old
    pockets' centre), or null where no flap shows."""
    odir = A / "ghost" / "open"
    if not odir.exists():
        return
    split = json.loads((A / "ghost_report.json").read_text()).get("split", 853)
    gold = report["old"]["ghost_jacket"]
    ref = ghost_open_detail(GHOST_OPEN_REF, split)
    for p in sorted(odir.glob("*.webp")):
        key = p.stem
        det = ghost_open_detail(key, split)
        sides = []
        for side in (0, 1):
            if side in GHOST_OPEN_BY_EYE.get(key, {}):
                score, b = 1.0, GHOST_OPEN_BY_EYE[key][side]
            else:
                score, b = ghost_open_flap(det, ref, side)
            if b is None or score < GHOST_OPEN_MIN:
                sides.append(None)
                continue
            mx0, my0, mx1, my1 = GHOST_FLAPS[side]
            ox0, oy0, ox1, oy1 = [q for q in gold if ((q[0] + q[2]) / 2 < split / 2) == (side == 0)][0]
            O = ((ox0 + ox1) / 2, (oy0 + oy1) / 2)
            F = ((mx0 + mx1) / 2, (my0 + my1) / 2)
            kx, ky = (b[2] - b[0]) / (mx1 - mx0), (b[3] - b[1]) / (my1 - my0)
            T = ((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)
            dx = T[0] - O[0] - kx * (F[0] - O[0])
            dy = T[1] - O[1] - ky * (F[1] - O[1])
            sides.append([int(round(dx)), int(round(dy)), 1.0, score, round(kx, 4), round(ky, 4)])
        report["targets"][f"ghost/open/{key}"] = sides
        print(f"ghost open {key:26s} {sides}", flush=True)
    print("ghost open targets", sum(k.startswith("ghost/open/") for k in report["targets"]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder", nargs="?", default="")
    ap.add_argument("--open-only", action="store_true",
                    help="only (re)find the pockets in the open jackets' pictures (after npm run open)")
    args = ap.parse_args()
    if args.open_only:
        report = json.loads((OUT / "pockets.json").read_text())
        open_targets(report)
        ghost_open_targets(report)
        (OUT / "pockets.json").write_text(json.dumps(report, indent=1))
        weak = {k: v for k, v in report["targets"].items() if (k.startswith("open/") or k.startswith("ghost/open/"))
                and min((s[3] for s in v if s), default=0) < 0.45}
        if weak:
            print("WEAK matches (check by eye):", json.dumps(weak))
        return
    if not args.folder:
        sys.exit("usage: process_pockets.py <folder>   or   --open-only")
    src = pathlib.Path(args.folder)
    files = {p.stem: p for p in src.rglob("*") if p.suffix.lower() in pm.EXTS and not p.name.startswith(".")}
    OUT.mkdir(parents=True, exist_ok=True)
    report = {"patches": {}, "targets": {}, "old": {}}

    # --- the jacket ------------------------------------------------------------------------------------------
    suits = A / "suits"
    M = flat(rgba(suits / f"{pm.MASTER}.webp"))
    mcloth = top_cloth(suits, pm.MASTER)
    report["old"] = {"jacket": JACKET_OLD, "vest": VEST_OLD, "ghost_vest": GVEST_OLD}
    for name, style in JACKET.items():
        f = files.get(f"model_front__{pm.MASTER}__pocket_{name}")
        if not f:
            print("missing", name); continue
        al, info = pm.align_to(M.astype(np.uint8), pm.load(f))
        S = np.asarray(al).astype(np.float32)
        boxes = JACKET_NEW[style] + (JACKET_OLD if style in COVERS_OLD else [])
        im, box = patch(S, region(mcloth.shape, boxes), mcloth, 512)
        im.save(OUT / f"jacket__{style}.webp", lossless=True, method=6)
        im.plain.save(OUT / f"jacket__{style}.plain.png", optimize=True)
        report["patches"][f"jacket__{style}"] = {**box, "align": info}
        print(f"jacket {style:8s} box {box}")
    for p in sorted(suits.glob("*.webp")):
        key = p.stem
        report["targets"][f"suits/{key}"] = locate(M, flat(rgba(p)), top_cloth(suits, key), as_locate(JACKET_OLD), mcloth)
    print("jacket targets", sum(k.startswith("suits/") for k in report["targets"]))
    if (A / "open").exists():
        open_targets(report)

    # --- the jacket alone (the garment view): the same patches, each side scaled and moved onto the product
    # shot's own flap pockets (its jacket is a little smaller and wider apart than on the model)
    gdir = A / "ghost"
    GJ = flat(rgba(gdir / f"{pm.MASTER}.webp"))
    gjm = np.asarray(Image.open(gdir / f"{pm.MASTER}.mask.png"))[..., 0] > 127
    split = json.loads((A / "ghost_report.json").read_text()).get("split", 853)
    gjcloth = gjm.copy()
    gjcloth[:, split:] = False
    # each side: scale, the master's flap centre and the product shot's (measured by eye: the master's flaps are
    # 65 x 50 px at (387.5, 655) and (637.5, 655); the product shot's 69 x 56 at (334.5, 602), 78 x 63 at (625, 598))
    fits = [(1.1, 387.5, 655, 334.5, 602), (1.2, 637.5, 655, 625, 598)]
    gsplit = int(round((fits[0][3] + fits[1][3]) / 2))

    def to_ghost(img_or_mask, side):
        k, sx, sy, tx, ty = fits[side]
        if img_or_mask.ndim == 2:
            m = Image.fromarray(img_or_mask.astype(np.uint8) * 255)
            H, W = GJ.shape[:2]
            out = m.transform((W, H), Image.AFFINE, (1 / k, 0, sx - tx / k, 0, 1 / k, sy - ty / k), resample=Image.BILINEAR, fillcolor=0)
            return np.asarray(out) > 127
        return warp_side(img_or_mask, k, sx, sy, tx, ty, GJ.shape[:2])

    def box_to_ghost(b, side):
        k, sx, sy, tx, ty = fits[side]
        return tuple(int(round(v)) for v in (tx + (b[0] - sx) * k, ty + (b[1] - sy) * k, tx + (b[2] - sx) * k, ty + (b[3] - sy) * k))

    gold = [box_to_ghost(b, i) for i, b in enumerate(JACKET_OLD)]
    report["old"]["ghost_jacket"] = gold
    for name, style in JACKET.items():
        f = files.get(f"model_front__{pm.MASTER}__pocket_{name}")
        if not f:
            continue
        al, _ = pm.align_to(M.astype(np.uint8), pm.load(f))
        S = np.asarray(al).astype(np.float32)
        boxes = JACKET_NEW[style] + (JACKET_OLD if style in COVERS_OLD else [])
        S = despeck(S, region(mcloth.shape, boxes))
        sides = [[b for b in boxes if ((b[0] + b[2]) / 2 < 512) == (i == 0)] for i in (0, 1)]
        area = np.zeros(gjcloth.shape, bool)
        for i in (0, 1):
            if sides[i]:
                area |= to_ghost(region(mcloth.shape, sides[i]), i)
        side_img = np.where((np.arange(GJ.shape[1]) < gsplit)[None, :, None], to_ghost(S, 0), to_ghost(S, 1))
        G = np.where(ndi.binary_dilation(area, iterations=MARGIN + 3)[..., None], side_img, GJ)
        own = np.where((np.arange(GJ.shape[1]) < gsplit)[None, :], to_ghost(mcloth, 0), to_ghost(mcloth, 1))
        im, box = patch(G, area, gjcloth, gsplit, own)
        im.save(OUT / f"ghost_jacket__{style}.webp", lossless=True, method=6)
        im.plain.save(OUT / f"ghost_jacket__{style}.plain.png", optimize=True)
        report["patches"][f"ghost_jacket__{style}"] = {**box, "align": {"scale": [round(float(f[0]), 3) for f in fits]}}
        print(f"ghost jacket {style:8s} box {box}")
    for p in sorted(gdir.glob("*.webp")):
        key = p.stem
        cl = np.asarray(Image.open(gdir / f"{key}.mask.png"))[..., 0] > 127
        cl[:, split:] = False
        report["targets"][f"ghost/{key}"] = locate(GJ, flat(rgba(p)), cl, as_locate(gold), gjcloth)
    print("ghost jacket targets", sum(k.startswith("ghost/") and not k.startswith("ghost/vest/") and not k.startswith("ghost/open/") for k in report["targets"]))
    ghost_open_targets(report)

    # --- the waistcoat on the model -------------------------------------------------------------------------
    views = A / "views"
    VREF = "front_vest__single_5_none_pointed"
    VR = flat(rgba(views / f"{VREF}.webp"))
    vcloth_ref = top_cloth(views, VREF)
    vs = {}
    for name in VEST:
        f = files.get(f"model_front_vest__single_5_none_pointed__pocket_{name}")
        al, _ = pm.align_to(M.astype(np.uint8), pm.load(f))
        vs[name] = np.asarray(al).astype(np.float32)
    dx, dy = refine_shift(vs["none"], VR, (330, 760, 300, 730))
    vs = {k: shift(v, dx, dy) for k, v in vs.items()}
    for name, style in VEST.items():
        boxes = VEST_NEW[style] + (VEST_OLD if style in COVERS_OLD else [])
        im, box = patch(vs[name], region(vcloth_ref.shape, boxes), vcloth_ref, 512)
        im.save(OUT / f"vest__{style}.webp", lossless=True, method=6)
        im.plain.save(OUT / f"vest__{style}.plain.png", optimize=True)
        report["patches"][f"vest__{style}"] = {**box, "align": [int(dx), int(dy)]}
        print(f"vest   {style:8s} box {box}")
    for p in sorted(views.glob("front_vest__*.webp")):
        key = p.stem
        report["targets"][f"views/{key}"] = locate(VR, flat(rgba(p)), top_cloth(views, key), as_locate(VEST_OLD), vcloth_ref)
    print("vest targets", sum(k.startswith("views/") for k in report["targets"]))

    # --- the waistcoat alone (the garment view) -------------------------------------------------------------
    gv = A / "ghost" / "vest"
    GREF = "front__single_5_none_pointed"
    ga = rgba(gv / f"{GREF}.webp")
    GR = flat(ga)
    gcloth_ref = np.asarray(Image.open(gv / f"{GREF}.mask.png"))[..., 0] > 127
    gs = {}
    for name in VEST:
        f = files.get(f"vest_front__single_5_none_pointed__pocket_{name}")
        gs[name], info = fit_box(f, ga[..., 3] > 128)
    t0, t1, l0, l1 = bbox(ga[..., 3] > 128)
    dx, dy = refine_shift(gs["none"], GR, (t0 + 20, t1 - 20, l0 + 20, l1 - 20))
    gs = {k: shift(v, dx, dy) for k, v in gs.items()}
    cx = (l0 + l1) // 2
    for name, style in VEST.items():
        boxes = GVEST_NEW[style] + (GVEST_OLD if style in COVERS_OLD else [])
        im, box = patch(gs[name], region(gcloth_ref.shape, boxes), gcloth_ref, cx)
        im.save(OUT / f"ghost_vest__{style}.webp", lossless=True, method=6)
        im.plain.save(OUT / f"ghost_vest__{style}.plain.png", optimize=True)
        report["patches"][f"ghost_vest__{style}"] = {**box, "align": {**info, "shift": [int(dx), int(dy)]}}
        print(f"ghost  {style:8s} box {box}")
    for p in sorted(gv.glob("front__*.webp")):
        key = p.stem
        cl = np.asarray(Image.open(gv / f"{key}.mask.png"))[..., 0] > 127
        report["targets"][f"ghost/vest/{key}"] = locate(GR, flat(rgba(p)), cl, as_locate(GVEST_OLD), gcloth_ref)
    print("ghost vest targets", sum(k.startswith("ghost/vest/") for k in report["targets"]))

    (OUT / "pockets.json").write_text(json.dumps(report, indent=1))
    weak = {k: v for k, v in report["targets"].items() if min((s[3] for s in v if s), default=0) < 0.45}
    if weak:
        print("WEAK matches (check by eye):", json.dumps(weak))


if __name__ == "__main__":
    main()
