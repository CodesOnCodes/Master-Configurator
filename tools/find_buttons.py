"""Find the buttons in the pictures, so the page can paint them in their own finish (horn, gold, ...).

The pictures and masks are not changed: the buttons stay part of the cloth mask (so "Matching" buttons are
painted with the cloth, as before). This tool only writes where each button is, as circles, into a new file
beside the pictures:
  src/assets/suits/buttons.json        on the model, front: the jacket's front buttons
  src/assets/open/buttons.json         on the model, the jacket worn open: its front buttons
  src/assets/ghost/buttons.json        the garment, front: the jacket's front buttons
  src/assets/ghost/open/buttons.json   the garment worn open: the double-breasted fronts' buttons
  src/assets/ghost/back/buttons.json   the garment from behind: the 4 buttons on each sleeve, the back pockets'
Each file: { "<picture key>": [[x, y, r], ...] } in the picture's own pixels.

How: every picture of a set is lined up with its master, so each layout's buttons sit in nearly the same place.
For each expected button the tool searches a small window around that place for the spot that is most like a
button: a filled disc darker than the ring of cloth around it (lines and edges score low, as they do not fill
the disc evenly). The radius is where the disc's darkness falls to half. On the model the front sleeve buttons
cannot be seen; in the garment's front view they are edge-on, a pixel or two wide, and are left alone.

Usage:  npm run buttons            (all sets)      --sheet <dir>   also write contact sheets to check by eye
Needs Python 3, numpy, scipy, Pillow.
"""
import sys, json, argparse, pathlib, itertools
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

ROOT = pathlib.Path(__file__).resolve().parent.parent
ASSETS = ROOT / "src" / "assets"

# where each layout's front buttons sit in the master's frame (x, y)
SUITS_LAYOUT = {
    ("single", 1): [(515, 556)],
    ("single", 2): [(513, 555), (502, 648)],
    ("single", 3): [(515, 489), (517, 570), (517, 650)],
    ("double", 4): [(460, 532), (563, 532), (460, 618), (563, 618)],
    ("double", 6): [(437, 451), (588, 451), (460, 532), (563, 532), (460, 618), (563, 618)],
}


# the same in the garment view's frame (1600x900, lined up with its master)
GHOST_LAYOUT = {
    ("single", 1): [(478, 500)],
    ("single", 2): [(480, 497), (467, 614)],
    ("single", 3): [(481, 416), (481, 512), (481, 611)],
    ("double", 4): [(417, 468), (543, 468), (414, 580), (542, 580)],
    ("double", 6): [(396, 374), (564, 376), (420, 474), (544, 475), (417, 581), (542, 581)],
}


def disk(r):
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return (x * x + y * y <= r * r).astype(np.float32)


def ring(r0, r1):
    y, x = np.ogrid[-r1:r1 + 1, -r1:r1 + 1]
    d = x * x + y * y
    return ((d <= r1 * r1) & (d > r0 * r0)).astype(np.float32)


def score_map(lum, r):
    """How button-like each pixel's neighbourhood is: the ring's brightness minus the disc's, less the disc's
    unevenness (the ring's darkest pixels, a lapel's edge line, are raised to the local cloth level first)."""
    ki, ko = disk(r), ring(r + 2, r + 6)
    ki /= ki.sum()
    ko /= ko.sum()
    inner = ndi.convolve(lum, ki, mode="nearest")
    outer = ndi.convolve(np.minimum(lum, ndi.median_filter(lum, 25) + 5), ko, mode="nearest")
    sq = ndi.convolve(lum * lum, ki, mode="nearest")
    sd = np.sqrt(np.maximum(sq - inner * inner, 0))
    return (outer - inner) - 0.5 * sd


def radius(lum, y, x, rmin, rmax, span=16):
    yy, xx = np.mgrid[-span:span + 1, -span:span + 1]
    d = np.sqrt(yy * yy + xx * xx)
    p = lum[y - span:y + span + 1, x - span:x + span + 1]
    bgv = np.median(p[d > span - 3])
    c = p[d <= 1.5].mean()
    half = (bgv + c) / 2
    for k in range(1, span - 1):
        if p[(d > k - 0.5) & (d <= k + 0.5)].mean() > half:
            return float(np.clip(k + 0.5, rmin, rmax)), float(bgv - c)
    return float(rmax), float(bgv - c)


def refine(lum, x, y, r, fixed=False):
    """Centre and size the circle on the button's own outline: the circle whose outside (a pixel and a half
    out) is lightest against its inside (just within the rim, where a button is darkest), taken as the median
    round the circle so a lapel edge or a highlight on one side does not pull it, and whose outside is as light
    as the cloth around (not a darker rim of the same button). Half-pixel steps."""
    ang = np.linspace(0, 2 * np.pi, 64, endpoint=False)
    ca, sa = np.cos(ang), np.sin(ang)
    reach = max(2.0, (0.5 if fixed else 0.35) * r)
    best = (-1e9, x, y, r)
    m = int(1.6 * r + reach + 8)
    ox, oy = int(x) - m, int(y) - m
    patch = np.ascontiguousarray(lum[max(0, oy):oy + 2 * m + 1, max(0, ox):ox + 2 * m + 1], dtype=np.float64)
    ox, oy = max(0, ox), max(0, oy)
    rs = np.arange(r - 1.5, r + 0.51, 0.5) if fixed else np.arange(max(3.0, r - 0.3 * r), r + 0.45 * r + 0.01, 0.5)
    ds = np.arange(-reach, reach + 0.01, 0.5)
    R, DY, DX = [g.ravel()[:, None] for g in np.meshgrid(rs, ds, ds, indexing="ij")]
    cx, cy = x + DX - ox, y + DY - oy
    def ring_at(k):
        return ndi.map_coordinates(patch, [(cy + (R + k) * sa).ravel(), (cx + (R + k) * ca).ravel()],
                                   order=1, mode="nearest").reshape(R.shape[0], -1)
    # (outside the circle must be cloth: a circle inside a button's dark rim sees rim, not cloth, beyond it)
    yy, xx = np.mgrid[-m:m + 1, -m:m + 1]
    dd = np.hypot(yy - (y - oy - m), xx - (x - ox - m))
    far = patch[(dd > r + 4) & (dd < r + 7)] if patch.shape == yy.shape else patch
    cloth = np.median(far)
    out = ring_at(1.5)
    v = np.median(out - ring_at(-1.0), axis=1) - 0.5 * np.abs(np.median(out, axis=1) - cloth)
    j = int(np.argmax(v))
    best = (v[j], x + DX[j, 0], y + DY[j, 0], R[j, 0])
    return [round(float(best[1]), 1), round(float(best[2]), 1), round(float(best[3]), 1)]


def picture(path):
    a = np.asarray(Image.open(path).convert("RGBA")).astype(np.float32)
    lum = a[..., :3].mean(2)
    lum[a[..., 3] < 128] = 255  # background counts as light
    return a, lum


def best_near(s, x0, y0, dx, up, down):
    win = s[y0 - up:y0 + down + 1, x0 - dx:x0 + dx + 1]
    j = np.unravel_index(np.argmax(win), win.shape)
    return int(x0 - dx + j[1]), int(y0 - up + j[0]), float(win[j])


def peaks(s, region, n, mind):
    s = np.where(region, s, -99)
    mx = ndi.maximum_filter(s, size=2 * mind + 1)
    ys, xs = np.where((s == mx) & (s > 6))
    out = []
    for v, y, x in sorted(zip(s[ys, xs], ys, xs), reverse=True):
        if all((y - q[1]) ** 2 + (x - q[0]) ** 2 > mind * mind for q in out):
            out.append((int(x), int(y), float(v)))
        if len(out) >= n:
            break
    return out


def suits():
    found = {}
    for p in sorted((ASSETS / "suits").glob("*_*_*_*.webp")):
        key = p.stem
        style, n = key.split("_")[0], int(key.split("_")[1])
        _, lum = picture(p)
        s = score_map(lum, 7)
        out = []
        for x0, y0 in SUITS_LAYOUT[(style, n)]:
            # the double-breasted jacket's upper inner button sits just under the lapel's point: never above it
            up = 4 if (style == "double" and y0 == 532 and x0 < 500) else 14
            x, y, v = best_near(s, x0, y0, 14, up, 14)
            r, depth = radius(lum, y, x, 7.5, 12)
            out.append([x, y, round(r, 1)])
        found[key] = out
    return found


def ghost_front():
    """The garment's front: as on the model, each layout's buttons searched for near their place."""
    found = {}
    for p in sorted((ASSETS / "ghost").glob("*_*_*_*.webp")):
        key = p.stem
        style, n = key.split("_")[0], int(key.split("_")[1])
        _, lum = picture(p)
        s = score_map(lum, 7)
        out = []
        for x0, y0 in GHOST_LAYOUT[(style, n)]:
            x, y, v = best_near(s, x0, y0, 16, 16, 16)
            r, _ = radius(lum, y, x, 7.5, 11)
            out.append([x, y, round(r, 1)])
        found[key] = out
    return found


def ghost_back():
    """From behind: 4 buttons on each sleeve (a stack, low on the cuff near its outer edge), one on each back pocket.
    Searched only well inside the garment (its outline against the backdrop would look like a dark spot)."""
    found = {}
    for p in sorted((ASSETS / "ghost" / "back").glob("*.webp")):
        key = p.stem
        a, lum = picture(p)
        h, w = lum.shape
        inside = ndi.binary_erosion(a[..., 3] > 128, iterations=7)
        ys, xs = np.where(a[..., 3] > 128)
        l, r_, t, b = xs.min(), xs.max(), ys.min(), ys.max()
        gw, gh = r_ - l, b - t
        yy, xx = np.mgrid[0:h, 0:w]
        out = []
        if key.startswith("jacket__"):
            # the 4 sleeve buttons touch one another, so they are found as a stack: the place where four discs,
            # one above the other, are all darker than the cloth around them (the weakest of the four counts)
            dark = ndi.convolve(ndi.median_filter(lum, 31) - lum, disk(4) / disk(4).sum(), mode="nearest")
            for near in (xx < l + 0.12 * gw, xx > r_ - 0.12 * gw):
                region = inside & near & (yy > t + 0.72 * gh) & (yy < t + 0.95 * gh)
                best = None
                for step in range(12, 17):
                    stack = np.min([np.roll(dark, -k * step, axis=0) for k in range(4)], axis=0)
                    stack = np.where(region, stack, -99)
                    j = np.unravel_index(np.argmax(stack), stack.shape)
                    if best is None or stack[j] > best[0]:
                        best = (float(stack[j]), int(j[0]), int(j[1]), step)
                v, y, x, step = best
                for k in range(4):
                    out.append([x, y + k * step, round(step / 2 - 1.5, 1)])
        else:
            s = score_map(lum, 5)
            region = inside & (xx > l + 0.12 * gw) & (xx < r_ - 0.12 * gw) & (yy > t + 0.05 * gh) & (yy < t + 0.2 * gh)
            for half in (xx < (l + r_) / 2, xx >= (l + r_) / 2):
                for x, y, v in peaks(s, region & half, 1, 40):
                    rr, _ = radius(lum, y, x, 4.5, 8, span=12)
                    out.append([x, y, round(rr, 1)])
        found[key] = sorted(out, key=lambda q: (q[0], q[1]))
    return found


def vests(folder, prefix, r_score, rmin, rmax):
    """The waistcoats' front buttons (on the model: views/front_vest__*, alone: ghost/vest/front__*): the most
    button-like spots inside the waistcoat, down its centre line (double-breasted: two rows of three)."""
    found = {}
    for p in sorted(folder.glob(f"{prefix}*.webp")):
        key = p.stem
        style, n = key.split("__")[1].split("_")[:2]
        n = int(n)
        _, lum = picture(p)
        m = np.asarray(Image.open(folder / f"{key}.mask.png"))
        cloth = m[..., 0] > 127
        parts = folder / f"{key}.parts.png"
        if parts.exists():
            cloth &= np.asarray(Image.open(parts)) < 128  # the waistcoat, not the trousers
        ys, xs = np.where(cloth)
        top = ys.min()
        if style == "double" and prefix == "front_vest__":
            n = 8  # the owner's double-breasted waistcoats on the model show four rows of two
        cx = np.median(xs[ys < top + 40 * r_score])  # the centre between the shoulders
        xx = np.arange(cloth.shape[1])[None, :]
        band = np.abs(xx - cx) < (12 * r_score if style == "double" else 4 * r_score)
        # well inside the waistcoat: not its edges, the gap between its points or the tie in its V
        region = ndi.binary_erosion(cloth, structure=disk(int(2.5 * r_score)) > 0) & band
        sc = score_map(lum, r_score)
        out = []
        cand = peaks(sc, region, n + 2 if style == "single" else n, 4 * r_score)
        if style == "single" and len(cand) > n:
            # the buttons are evenly spaced: of the best few spots, keep the most even row of n
            def unevenness(sub):
                ys = sorted(q[1] for q in sub)
                gaps = np.diff(ys)
                return float(np.std(gaps) / max(1.0, np.mean(gaps)))
            cand = min(itertools.combinations(cand, n), key=unevenness)
        for x, y, v in sorted(cand, key=lambda q: (q[1], q[0])):
            r, _ = radius(lum, y, x, rmin, rmax)
            out.append([x, y, round(r, 1)])
        found[key] = out
    return found


def open_set():
    """The jackets worn open (src/assets/open/, tools/process_open.py): the fronts have swung out, so the buttons
    are not where the buttoned layout has them. Double-breasted: the most button-like spots well inside the
    jacket (not the trousers, not the lapels' edges) between the lapels' points and the waist, both fronts.
    Single-breasted: none listed (their buttons sit on the left front's edge, seen edge-on, 3-5 px wide; they
    stay as photographed)."""
    folder = ASSETS / "open"
    found = {}
    for p in sorted(folder.glob("*_*_*_*.webp")):
        key = p.stem
        style, n = key.split("_")[0], int(key.split("_")[1])
        _, lum = picture(p)
        m = np.asarray(Image.open(folder / f"{key}.mask.png"))
        if style == "single":
            found[key] = []
            continue
        # (the buttons themselves are not cloth: small holes in it; not the backdrop between arm and body)
        cloth = (m[..., 0] > 127) & (np.asarray(Image.open(folder / f"{key}.parts.png")) < 128)
        holes = ndi.binary_fill_holes(cloth) & ~cloth
        lab, k = ndi.label(holes)
        if k:
            sizes = ndi.sum(holes, lab, range(1, k + 1))
            cloth |= np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz <= 600])
        h, w = cloth.shape
        tie = m[..., 1] > 127
        cx = float(np.median(np.nonzero(tie)[1]))
        yy, xx = np.mgrid[0:h, 0:w]
        r_score = 7 if style == "double" else 4
        region = ndi.binary_erosion(cloth, structure=disk(r_score + 7) > 0) & (yy > 0.27 * h) & (yy < 0.46 * h)
        region &= np.abs(xx - cx) < 170
        if style == "single":
            region &= xx < cx
        sc = score_map(lum, r_score)
        cand = peaks(sc, region, n + 2, 4 * r_score)
        if len(cand) > n:
            def unevenness(sub):
                ys = sorted(q[1] for q in sub)
                if len(ys) < 3:
                    return -sum(q[2] for q in sub)  # (one or two: the strongest)
                gaps = np.diff(ys)
                return float(np.std(gaps) / max(1.0, np.mean(gaps)))
            cand = list(min(itertools.combinations(cand, n), key=unevenness)) if style == "single" else cand[:n]
        out = []
        for x, y, v in sorted(cand, key=lambda q: (q[1], q[0])):
            r, _ = radius(lum, y, x, 3.5 if style == "single" else 6, 12)
            out.append([x, y, round(r, 1)])
        found[key] = out
    return found


def ghost_open():
    """The garment's front worn open (src/assets/ghost/open/, tools/process_ghost_open.py): as open_set, the most
    button-like spots on the jacket's cloth (not the lining, not near the outline), both fronts, between the
    lapels' points and the pockets. Single-breasted: none listed (seen edge-on at the front's edge)."""
    folder = ASSETS / "ghost" / "open"
    split = json.loads((ASSETS / "ghost_report.json").read_text())["split"]
    found = {}
    for p in sorted(folder.glob("*_*_*_*.webp")):
        key = p.stem
        style, n = key.split("_")[0], int(key.split("_")[1])
        if style == "single":
            found[key] = []
            continue
        _, lum = picture(p)
        m = np.asarray(Image.open(folder / f"{key}.mask.png"))
        h, w = lum.shape
        yy, xx = np.mgrid[0:h, 0:w]
        cloth = (m[..., 0] > 127) & (xx < split)
        holes = ndi.binary_fill_holes(cloth) & ~cloth & (m[..., 1] < 64)
        lab, k = ndi.label(holes)
        if k:
            sizes = ndi.sum(holes, lab, range(1, k + 1))
            cloth |= np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz <= 600])
        lining = m[..., 1] > 64
        cx = float(np.median(np.nonzero(lining)[1])) if lining.any() else split / 2
        region = ndi.binary_erosion(cloth, structure=disk(20) > 0) & (yy > 0.33 * h) & (yy < 0.66 * h)
        region &= (np.abs(xx - cx) < 175) & ~ndi.binary_dilation(lining, iterations=10)  # (beyond: the sleeve seam's shadow)
        # the buttons come in rows, one each side of the opening at one height: the strongest pairs
        # (and mirror each other about the opening's centre, within 15 px)
        sc = score_map(lum, 7)
        cand = peaks(sc, region, n + 6, 28)
        left = [q for q in cand if q[0] < cx]
        right = [q for q in cand if q[0] >= cx]
        pool = [(a[2] + b[2], a, b) for a in left for b in right
                if abs(a[1] - b[1]) < 14 and abs((a[0] + b[0]) / 2 - cx) < 15]
        # a button seen on one side only: its other one searched for at the mirror place
        for q in cand:
            mx, my, v = best_near(sc, int(round(2 * cx - q[0])), q[1], 12, 12, 12)
            if v > 10:
                pool.append((q[2] + v, q, (mx, my, v)) if q[0] < cx else (q[2] + v, (mx, my, v), q))
        # the rows: the best score, less a penalty for uneven spacing (a flap's corners made a false middle row)
        best, chosen = -1e9, []
        for combo in itertools.combinations(pool, n // 2):
            ys = sorted((p_[1][1] + p_[2][1]) / 2 for p_ in combo)
            if any(g < 40 for g in np.diff(ys)):
                continue
            # (every row the same width: the fronts' edges and the flaps' corners lie further out)
            half = [(p_[2][0] - p_[1][0]) / 2 for p_ in combo]
            if max(half) - min(half) > 26:  # (the fronts lean a little; uneven rows are left to the spacing penalty)
                continue
            pen = 4 * float(np.std(np.diff(ys))) if len(ys) > 2 else 0.0
            sc_ = sum(p_[0] for p_ in combo) - pen
            if sc_ > best:
                best, chosen = sc_, [(p_[1], p_[2]) for p_ in combo]
        out = []
        for x, y, v in sorted([q for pr in chosen for q in pr], key=lambda q: (q[1], q[0])):
            r, _ = radius(lum, y, x, 6, 12)
            out.append([x, y, round(r, 1)])
        found[key] = out
    return found


def sheet(folder, found, out, box):
    tiles = []
    for key, bs in found.items():
        im = Image.open(folder / f"{key}.webp").convert("RGBA")
        bg = Image.new("RGB", im.size, "white")
        bg.paste(im, mask=im.split()[3])
        d = ImageDraw.Draw(bg)
        for x, y, r in bs:
            d.ellipse((x - r, y - r, x + r, y + r), outline=(0, 220, 0), width=1)
        t = bg.crop(box(key, bs))
        ImageDraw.Draw(t).text((3, 3), key, fill=(255, 0, 0))
        tiles.append(t)
    tw, th = tiles[0].size
    cols = 6
    s = Image.new("RGB", (cols * tw, -(-len(tiles) // cols) * th), "white")
    for i, t in enumerate(tiles):
        s.paste(t.resize((tw, th)), ((i % cols) * tw, (i // cols) * th))
    s.save(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sheet", default="", help="folder for contact sheets to check by eye")
    ap.add_argument("--only", default="", help="comma-separated sets: suits,open,ghost,ghost_open,ghost_back,views,ghost_vest")
    args = ap.parse_args()
    sets = {
        "suits": (ASSETS / "suits", suits, lambda k, b: (410, 420, 620, 680)),
        "ghost": (ASSETS / "ghost", ghost_front, lambda k, b: (380, 200, 680, 700)),
        "ghost_back": (ASSETS / "ghost" / "back", ghost_back,
                       lambda k, b: (150, 560, 800, 840) if k.startswith("jacket") else (880, 60, 1300, 330)),
    }
    if (ASSETS / "views" / "front_vest__single_4_none_pointed.webp").exists():
        sets["views"] = (ASSETS / "views", lambda: vests(ASSETS / "views", "front_vest__", 5, 4.5, 9),
                         lambda k, b: (330, 380, 700, 820))
    if (ASSETS / "open").exists():
        sets["open"] = (ASSETS / "open", open_set, lambda k, b: (360, 380, 680, 760))
    if (ASSETS / "ghost" / "open").exists():
        sets["ghost_open"] = (ASSETS / "ghost" / "open", ghost_open, lambda k, b: (300, 250, 800, 650))
    if (ASSETS / "ghost" / "vest").exists():
        sets["ghost_vest"] = (ASSETS / "ghost" / "vest", lambda: vests(ASSETS / "ghost" / "vest", "front__", 6, 5, 11),
                              lambda k, b: (500, 150, 1100, 750))
    for name, (folder, fn, box) in sets.items():
        if args.only and name not in args.only.split(","):
            continue
        found = fn()
        for k, bs in found.items():  # every circle re-centred on its button's own outline
            _, lum = picture(folder / f"{k}.webp")
            found[k] = [refine(lum, x, y, r) for x, y, r in bs]
        if name in ("suits", "ghost", "ghost_open"):
            # every jacket's front buttons are about one size, and the pictures are lined up: the set's median
            # size (within -1.5 / +0.5 px), then each centre searched again with it (a fit alone can settle inside
            # a button's lit rim)
            rr = float(np.median([b[2] for bs in found.values() for b in bs]))
            for k, bs in found.items():
                _, lum = picture(folder / f"{k}.webp")
                found[k] = [refine(lum, x, y, rr, fixed=True) for x, y, _ in bs]
        for k, bs in found.items():
            # a stack of sleeve buttons is one size (they overlap, which fools the fit of each alone)
            for b in found[k]:
                stack = [c for c in found[k] if abs(c[0] - b[0]) < 25 and abs(c[1] - b[1]) < 70]
                if len(stack) >= 3:
                    b.append(float(np.median([c[2] for c in stack])))
            found[k] = [[b[0], b[1], round(b[3], 1)] if len(b) > 3 else b for b in found[k]]
        (folder / "buttons.json").write_text(json.dumps(found, separators=(",", ":")).replace("],\"", "],\n\""))
        counts = {k: len(v) for k, v in found.items()}
        print(f"{name}: {len(found)} pictures, buttons per picture: {sorted(set(counts.values()))}")
        if args.sheet:
            sheet(folder, found, pathlib.Path(args.sheet) / f"buttons_{name}.png", box)


if __name__ == "__main__":
    main()
