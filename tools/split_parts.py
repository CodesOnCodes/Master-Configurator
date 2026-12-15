"""Tell the jacket from the trousers in the on-model pictures, so each can be painted in its own cloth.

Input : src/assets/suits/<key>.webp and <key>.mask.png (made by tools/process_model.py; not changed here).
Output: src/assets/suits/<key>.parts.png   greyscale, same size: 255 = trousers, 0 = jacket (or not cloth),
        with a one-pixel soft edge where they meet. Only pixels in the mask's cloth (R) matter.

Usage:  python3 -I tools/split_parts.py [--only key1,key2]
Needs Python 3, numpy, scipy, Pillow. Run it again after tools/process_model.py changes a picture.

How: the cloth is split by a watershed. "Jacket" is seeded high on the body, "trousers" low on the legs,
and the two grow until they meet on the strongest edges: the hem, and the fronts' edges where the trousers
show between them below the button. Edges are the brightness step plus thin shadow lines (a jacket's edge
always casts one, even where the step is faint). Two shape rules clean up what the photo leaves unclear:
 - between the fronts the trousers show as an arch that only widens going down;
 - in a front view the jacket is above the trousers in every column, never below them;
 - a suit front is mirror-symmetric, so the side whose seam lies on the clearer brightness step (the light
   comes from the left in these pictures) is mirrored onto the other as a guess, then snapped to its edges;
 - a thin 'jacket' line inside the trousers is the fly's shadow.
Check the result by eye (the page's "two cloths" view) after running it.
"""
import argparse, pathlib, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = pathlib.Path(__file__).resolve().parent.parent
SUITS = ROOT / "src" / "assets" / "suits"
TOP, BOTTOM = 640, 960  # rows above TOP are surely jacket, below BOTTOM surely trousers (1024x1536 canvas)


def edges(v, cloth):
    g = np.hypot(ndi.sobel(v, 0), ndi.sobel(v, 1))
    g = np.clip(g / np.percentile(g[cloth], 99.5), 0, 1)
    dark = np.clip(ndi.gaussian_filter(v, 3.0) - v, 0, None)  # thin shadow lines
    dark = np.clip(dark / np.percentile(dark[cloth], 99.5), 0, 1)
    return g, np.maximum(g, dark)


def arch_shape(tr, cloth):
    """Between the fronts the trousers show as an arch that only widens going down: walk down from its
    top, and in each row (while there is jacket on both sides) let its left end only move left and its
    right end only right, counted from the bottom up."""
    jk = cloth & ~tr
    h, w = cloth.shape
    top = None
    for y in np.where(tr.any(1))[0]:
        for x in np.where(tr[y])[0]:
            if jk[y, :x].any() and jk[y, x + 1:].any():
                top = (y, x)
                break
        if top:
            break
    if not top:
        return tr
    y0, c = top
    spans = []
    for y in range(y0, h):
        if not tr[y, c]:
            near = np.where(tr[y, max(0, c - 6):c + 7])[0]
            if not len(near):
                break
            c = max(0, c - 6) + near[len(near) // 2]
        a = c
        while a > 0 and tr[y, a - 1]:
            a -= 1
        b = c
        while b < w - 1 and tr[y, b + 1]:
            b += 1
        if not (jk[y, max(0, a - 25):a].any() and jk[y, b + 1:b + 26].any()):
            break  # reached the hem on one side: below here the trousers are whole
        spans.append((y, a, b))
        c = (a + b) // 2
    if len(spans) < 5:
        return tr
    ys, A, B = (np.array(t) for t in zip(*spans))
    A2 = np.maximum.accumulate(A[::-1])[::-1]
    B2 = np.minimum.accumulate(B[::-1])[::-1]
    out = tr.copy()
    for y, a, b, a2, b2 in zip(ys, A, B, A2, B2):
        out[y, a:a2] = False
        out[y, b2 + 1:b + 1] = False
        # beside the arch, a short trousers run held between jacket on both sides is a dark fold of the
        # jacket (often by the hand), not trousers showing through
        row = out[y]
        x = 0
        while x < w:
            if row[x] and not (a2 <= x <= b2):
                e = x
                while e + 1 < w and row[e + 1]:
                    e += 1
                if e - x < 40 and jk[y, max(0, x - 3):x].any() and jk[y, e + 1:e + 4].any():
                    row[x:e + 1] = False
                x = e + 1
            else:
                x += 1
    return out


def column_order(tr, cloth):
    """Jacket above trousers in every column: a 'trousers' pixel with jacket below it is jacket."""
    jk = cloth & ~tr
    lab, n = ndi.label(jk)
    if n > 1:  # stray jacket specks inside the trousers would turn whole columns to jacket
        sizes = ndi.sum(jk, lab, range(1, n + 1))
        jk = lab == (int(np.argmax(sizes)) + 1)
    h = cloth.shape[0]
    last = np.where(jk.any(0), h - 1 - np.argmax(jk[::-1], axis=0), -1)
    return cloth & (np.arange(h)[:, None] > last[None, :])


def mirror_fix(tr, cloth, img, step):
    """A suit front is mirror-symmetric about the button line. Where one front's edge and hem barely show in
    the photo, the watershed strays; so mirror the side whose seam lies on the stronger edges onto the other,
    then let the watershed settle the seam within a few pixels of that guess."""
    h, w = cloth.shape
    jk = cloth & ~tr
    rows = np.where([(tr[y] & np.convolve(jk[y], np.ones(51), "same").astype(bool)).any() and jk[y].any() for y in range(h)])[0]
    rows = rows[rows >= TOP]
    if not len(rows):
        return tr
    y0, y1 = rows[0] - 10, BOTTOM
    cols = np.where(cloth[y0:y1].any(0))[0]
    mid = (cols[0] + cols[-1]) // 2
    band = np.zeros_like(cloth)
    band[y0:y1] = True
    best = None
    for x0 in range(mid - 25, mid + 26):  # the button line: where the seam best matches its own mirror
        xs = np.clip(2 * x0 - np.arange(w), 0, w - 1)
        m = tr[y0:y1][:, xs] & cloth[y0:y1]
        score = (m & tr[y0:y1]).sum() / max(1, (m | tr[y0:y1]).sum())
        if best is None or score > best[0]:
            best = (score, x0)
    x0 = best[1]
    seam = tr & ~ndi.binary_erosion(tr) & band & ndi.binary_dilation(jk)
    xx = np.arange(w)[None, :]
    left, right = seam & (xx < x0), seam & (xx > x0)
    # compare the brightness step under each side's seam (not the shadow lines: a fly's shadow is one)
    strength = lambda m: step[m].mean() if m.any() else 0.0
    ref_left = strength(left) >= strength(right)
    xs = np.clip(2 * x0 - np.arange(w), 0, w - 1)
    mir = tr[:, xs]
    other = (xx > x0) if ref_left else (xx < x0)
    guess = np.where(band & other, mir, tr) & cloth
    r = 4
    disk = np.hypot(*np.mgrid[-r:r + 1, -r:r + 1]) <= r
    seeds = np.zeros(cloth.shape, np.int16)
    seeds[ndi.binary_erosion(cloth & ~guess, disk)] = 1
    seeds[ndi.binary_erosion(guess, disk)] = 2
    return (ndi.watershed_ift(img, seeds) == 2) & cloth


def fill_slivers(tr, cloth, width=16):
    """A thin 'jacket' run with trousers on both sides in the same row is a shadow line in the trousers
    (the fly's), not jacket."""
    out = tr.copy()
    jk = cloth & ~tr
    for y in np.where(jk.any(1) & tr.any(1))[0]:
        row = jk[y]
        x, w = 0, len(row)
        while x < w:
            if row[x]:
                e = x
                while e + 1 < w and row[e + 1]:
                    e += 1
                if e - x < width and x > 0 and e + 1 < w and tr[y, x - 1] and tr[y, e + 1]:
                    out[y, x:e + 1] = True
                x = e + 1
            else:
                x += 1
    return out


def split(rgb, cloth):
    """Boolean trousers mask (within the cloth)."""
    v = ndi.gaussian_filter(rgb.astype(np.float32).max(2) / 255, 1.0)
    step, e = edges(v, cloth)
    img = (e * 254).astype(np.uint8)
    img[~cloth] = 255
    yy = np.arange(cloth.shape[0])[:, None]
    seeds = np.zeros(cloth.shape, np.int16)
    seeds[cloth & (yy < TOP)] = 1
    seeds[cloth & (yy > BOTTOM)] = 2
    tr = (ndi.watershed_ift(img, seeds) == 2) & cloth
    tr = column_order(arch_shape(tr, cloth), cloth)
    tr = column_order(fill_slivers(mirror_fix(tr, cloth, img, step), cloth), cloth)
    # a smooth seam: majority over a small neighbourhood, then the shape rules once more
    tr = (ndi.gaussian_filter(tr.astype(np.float32), 2.0) > 0.5) & cloth
    return column_order(fill_slivers(tr, cloth), cloth)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="comma-separated keys")
    args = ap.parse_args()
    keys = sorted(p.name[:-5] for p in SUITS.glob("*.webp"))
    if args.only:
        keys = [k for k in keys if k in args.only.split(",")]
    for key in keys:
        rgb = np.asarray(Image.open(SUITS / f"{key}.webp").convert("RGB"))
        cloth = np.asarray(Image.open(SUITS / f"{key}.mask.png"))[..., 0] > 128
        tr = split(rgb, cloth)
        soft = np.clip(ndi.gaussian_filter(tr.astype(np.float32), 0.7), 0, 1)  # one-pixel soft seam
        Image.fromarray((soft * 255).round().astype(np.uint8), "L").save(SUITS / f"{key}.parts.png", optimize=True)
        share = tr.sum() / max(1, cloth.sum())
        print(f"{key:26s} trousers {share:5.1%} of the cloth")
    print(f"\n{len(keys)} parts files in {SUITS}")


if __name__ == "__main__":
    sys.exit(main())
