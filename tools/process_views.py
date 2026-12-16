"""Turn the owner's back-view and no-jacket pictures into web assets (the Front / Back and Jacket on / off views).

Input : a folder with the owner's images, named as made from docs/prompts/model_back_prompts.md and
        model_trousers_prompts.md:
          model_back__master, model_back__vent_centre, model_back__vent_side            (back, jacket on)
          model_back__no_jacket, model_back_nojacket__{slim_nocuff,regular_cuff,slim_cuff,pocket_flap}
          model_front__no_jacket, model_front_nojacket__trousers_{regular_flat_cuff,regular_pleated_nocuff,
                                  slim_flat_nocuff,slim_flat_cuff,slim_pleated_nocuff}
Output: into src/assets/views/, named by the order options (src/config.js):
          back_jacket__<vent>                        vent   = none | centre | side
          front_trousers__<fit>_<pleats>_<cuffs>     fit    = slim | regular, pleats = none | single, cuffs = no | yes
          back_trousers__<fit>_<cuffs>_<backPockets> backPockets = jetted | flap
        each as .webp (1024x1536, transparent background) + .mask.png (R cloth, G tie, B outline flag, as the
        jackets) + .parts.png (255 = trousers, 0 = jacket), and report.json (alignment, belt and hem rows) and
        fit.json (head and hands shift against the master, for the other models).

Combinations the owner did not generate are joined from two of the owner's images (same man, same place):
  pleats + cuffs      : the pleated picture above the knee, the cuffed one below (same fit)
  flap pockets + other: the flap picture's seat (pockets) laid onto the slim / cuffed picture

Every picture is lined up with the front jacket master (src/assets/suits/single_2_notch_standard.webp), so the
views match the jackets and a picture can lend its trouser legs to a jacket picture in the browser.

Usage:  npm run views -- "<folder>"
"""
import sys, json, argparse, pathlib
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import process_model as pm  # noqa: E402
import process_people as pp  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "assets" / "views"
W, H = pm.W, pm.H

# owner's file -> (asset key, parent master's asset key or None for a master)
SOURCES = {
    "model_back__master": ("back_jacket__none", None),
    "model_back__vent_centre": ("back_jacket__centre", "back_jacket__none"),
    "model_back__vent_side": ("back_jacket__side", "back_jacket__none"),
    "model_back__no_jacket": ("back_trousers__regular_no_jetted", "back_jacket__none"),
    "model_back_nojacket__slim_nocuff": ("back_trousers__slim_no_jetted", "back_trousers__regular_no_jetted"),
    "model_back_nojacket__regular_cuff": ("back_trousers__regular_yes_jetted", "back_trousers__regular_no_jetted"),
    "model_back_nojacket__slim_cuff": ("back_trousers__slim_yes_jetted", "back_trousers__regular_no_jetted"),
    "model_back_nojacket__pocket_flap": ("back_trousers__regular_no_flap", "back_trousers__regular_no_jetted"),
    "model_front__no_jacket": ("front_trousers__regular_none_no", None),
    "model_front_nojacket__trousers_regular_flat_cuff": ("front_trousers__regular_none_yes", "front_trousers__regular_none_no"),
    "model_front_nojacket__trousers_regular_pleated_nocuff": ("front_trousers__regular_single_no", "front_trousers__regular_none_no"),
    "model_front_nojacket__trousers_slim_flat_nocuff": ("front_trousers__slim_none_no", "front_trousers__regular_none_no"),
    "model_front_nojacket__trousers_slim_flat_cuff": ("front_trousers__slim_none_yes", "front_trousers__regular_none_no"),
    "model_front_nojacket__trousers_slim_pleated_nocuff": ("front_trousers__slim_single_no", "front_trousers__regular_none_no"),
}
# joined pictures: key -> (top/base picture, picture lending the legs or the pockets, how)
JOINS = {
    "front_trousers__regular_single_yes": ("front_trousers__regular_single_no", "front_trousers__regular_none_yes", "legs"),
    "front_trousers__slim_single_yes": ("front_trousers__slim_single_no", "front_trousers__slim_none_yes", "legs"),
    "back_trousers__slim_no_flap": ("back_trousers__slim_no_jetted", "back_trousers__regular_no_flap", "pockets"),
    "back_trousers__regular_yes_flap": ("back_trousers__regular_yes_jetted", "back_trousers__regular_no_flap", "pockets"),
    "back_trousers__slim_yes_flap": ("back_trousers__slim_yes_jetted", "back_trousers__regular_no_flap", "pockets"),
}
KNEE = 0.80        # row (fraction of the height) where pleated top and cuffed legs are joined
JOIN_BAND = 24     # px over which they blend


def reference():
    a = np.asarray(Image.open(ROOT / "src" / "assets" / "suits" / f"{pm.MASTER}.webp").convert("RGBA"))
    return pp.flatten(a)


def lum(a):
    return a.astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)


def belt_rows(a):
    """The belt: the rows around the waist where most of the body's width is near-black. Returns (top, bottom)."""
    v = a.max(2)
    box = slice(int(H * 0.38), int(H * 0.58))
    fg = a.min(2) < 235
    rows = []
    for y in range(box.start, box.stop):
        xs = np.where(fg[y])[0]
        if len(xs) < 50:
            continue
        mid = v[y, xs.min() + len(xs) // 5: xs.max() - len(xs) // 5]
        if (mid < 60).mean() > 0.6:
            rows.append(y)
    if not rows:
        return None
    return int(min(rows)), int(max(rows))


def collar_top(a):
    """The top of the white shirt collar at the back of the neck (the jacket collar starts just below)."""
    xc = W // 2
    band = a[:int(H * 0.25), xc - 30:xc + 30]
    white = (band.min(2) > 200) & (band.max(2) - band.min(2) < 25)
    rows = np.where(white.mean(1) > 0.5)[0]
    rows = rows[rows > int(H * 0.06)]
    return int(rows[0]) if len(rows) else int(H * 0.12)


def silhouette(a):
    """The man against the background. The jacket tool's rule lets a white shirt that touches the white
    background leak into it (see-through patches on the shoulders); here the background must be within 8 of
    pure white, and only the man's own shape (the biggest) is kept, with its holes filled."""
    dist = np.abs(a.astype(np.int16) - 255).max(2)
    lab, _ = ndi.label(dist < 8)
    edge_labels = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    fg = ~np.isin(lab, list(edge_labels))
    fg = ndi.binary_opening(fg, iterations=2)
    lab, n = ndi.label(fg)
    if n:
        sizes = ndi.sum(fg, lab, range(1, n + 1))
        fg = lab == (int(np.argmax(sizes)) + 1)
    fg = ndi.binary_fill_holes(fg)
    # background enclosed by the figure (between the legs, closed off by the shoes' shadow; between the arms and the
    # body; between a hand and the leg) stays background. A highlight on the white shirt is near-white too, but the
    # shirt surrounds it on every side, so it stays
    cand = fg & (dist < 8)
    lab, n = ndi.label(cand)
    bright = a.min(2) > 200
    for i, sl in enumerate(ndi.find_objects(lab)):
        comp = lab[sl] == i + 1
        if comp.sum() < 15 or sl[0].start < 0.2 * H:  # (above: the collar, white between neck and jacket)
            continue
        y0, y1 = max(0, sl[0].start - 3), min(H, sl[0].stop + 3)
        x0, x1 = max(0, sl[1].start - 3), min(W, sl[1].stop + 3)
        big = np.zeros((y1 - y0, x1 - x0), bool)
        big[sl[0].start - y0:sl[0].stop - y0, sl[1].start - x0:sl[1].stop - x0] = comp
        ring = ndi.binary_dilation(big, iterations=2) & ~big
        if bright[y0:y1, x0:x1][ring].mean() < 0.9:
            fg[y0:y1, x0:x1] &= ~ndi.binary_dilation(big, iterations=1)
    ring = fg & ndi.binary_dilation(~fg, iterations=2)
    alpha = np.where(fg, 255, 0).astype(np.float32)
    alpha[ring] = np.clip(np.abs(a.astype(np.int16) - 250).max(2)[ring] / 40.0, 0.35, 1.0) * 255
    alpha = np.asarray(Image.fromarray(alpha.astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)))
    return fg, alpha


def cloth_masks(a, kind):
    """The jacket tool's masks, adjusted per view: kind = back_jacket | front_trousers | back_trousers."""
    _, fabric, tie, edge, _ = pm.masks(a)
    fg, alpha = silhouette(a)
    fabric &= fg
    tie &= fg
    r, g, b = [a[..., i].astype(np.float32) for i in range(3)]
    mx, mn = np.maximum.reduce([r, g, b]), np.minimum.reduce([r, g, b])
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)
    v = mx / 255
    info = {}
    if kind == "back_jacket":
        # the back of the jacket collar reaches above the jacket tool's head line: add the neutral grey there,
        # below the shirt collar (hair is above it), where it joins the cloth
        ct = collar_top(a)
        info["collar_top"] = ct
        band = np.zeros_like(fabric)
        band[ct:int(H * 0.16)] = True
        cand = band & fg & (s < 0.2) & (v > 0.12) & (v < 0.8)
        cand &= ~ndi.binary_dilation(a.min(2) > 200, iterations=2)  # not the white collar's shaded edge
        fabric &= ~(band & ndi.binary_dilation(a.min(2) > 200, iterations=1))
        lab, n = ndi.label(cand | fabric)
        keep = np.unique(lab[fabric])
        fabric = fabric | (cand & np.isin(lab, keep[keep > 0]))
        tie[:] = False
    else:
        belt = belt_rows(a)
        info["belt"] = belt
        if belt:
            fabric = trousers_top(a, fabric, fg, belt, s, v)
            # grey shading on the shirt sleeves hanging beside the hips is not cloth: keep the trousers' own piece
            # (the biggest), and nothing far outside the belt
            lab, n = ndi.label(fabric)
            if n:
                sizes = ndi.sum(fabric, lab, range(1, n + 1))
                fabric = lab == (int(np.argmax(sizes)) + 1)
            xs = np.where(v[(belt[0] + belt[1]) // 2] < 0.25)[0]
            xs = xs[(xs > W * 0.2) & (xs < W * 0.8)]
            if len(xs):
                fabric[:, :max(0, xs.min() - 45)] = False
                fabric[:, xs.max() + 46:] = False
        if kind == "back_trousers":
            # the hairline of the tie at the back of the collar is so dark it reads as the collar's shadow: left as is
            tie[:] = False
    # small dark holes inside the cloth (where the legs meet, a deep crease) are the cloth's own shadow
    holes = ndi.binary_fill_holes(fabric) & ~fabric & fg
    lab, n = ndi.label(holes)
    if n:
        sizes = ndi.sum(holes, lab, range(1, n + 1))
        fabric |= np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz < 400]) & (v < 0.3)
    ring = fg & ndi.binary_dilation(~fg, iterations=2)
    edge = ring & ndi.binary_dilation(fabric, iterations=1)
    return fg, fabric, tie, edge, alpha, info


def belt_mask(v, fg, belt):
    """The whole belt: its near-black leather with the gaps in it closed (its lighter middle stripe, the
    stitching, the loops and the buckle lying over it), the piece that runs through the belt rows."""
    lo, hi = max(0, belt[0] - 25), min(H, belt[1] + 25)
    dark = np.zeros((H, W), bool)
    dark[lo:hi] = (v[lo:hi] < 55 / 255) & fg[lo:hi]
    m = ndi.binary_closing(dark, structure=np.ones((11, 31), bool))
    m = ndi.binary_fill_holes(m) & fg
    m[:lo] = m[hi:] = False
    lab, _ = ndi.label(m)
    keep = np.unique(lab[belt[0]:belt[1] + 1])
    return np.isin(lab, keep[keep > 0])


def trousers_top(a, fabric, fg, belt, s, v):
    """The trousers start under the belt; above it is shirt. Cloth is taken right up to the belt's own lower edge
    (per column, as the belt curves and the buckle hangs lower: no colour line across the trousers and no colour
    on the belt or the buckle), and the belt loops are cloth too: the light, neutral pieces inside the belt that
    run down into the trousers (the buckle's frame is light as well, but the belt closes it off below)."""
    bm = belt_mask(v, fg, belt)
    rows = np.arange(H)[:, None]
    has = bm.any(0)
    bot = np.where(has, H - 1 - np.argmax(bm[::-1], axis=0), belt[1] + 2)
    below = rows > bot[None, :]
    fabric &= below
    near = below & (rows <= belt[1] + 40) & has[None, :]
    cand = near & fg & (s < 0.15) & (v > 0.18) & (v < 0.75)
    lab, _ = ndi.label(cand | fabric)
    keep = np.unique(lab[fabric])
    fabric |= cand & np.isin(lab, keep[keep > 0])
    inside = bm & (v >= 80 / 255) & (v < 0.85) & (s < 0.15)
    # (a loop covers the belt from edge to edge; the belt's own sheen and light stripes do not, and would join them)
    cols = inside.sum(0) >= 0.85 * np.maximum(bm.sum(0), 1)
    inside &= ndi.binary_dilation(cols, iterations=2)[None, :]
    lab, n = ndi.label(inside)
    under = np.zeros_like(fabric)  # a pixel with trousers outside the belt just below it (within 4 px)
    for k in range(1, 5):
        under[:-k] |= fabric[k:] & ~bm[k:]
    for i, sl in enumerate(ndi.find_objects(lab)):
        comp = lab[sl] == i + 1
        ys, xs = np.nonzero(comp)
        ys, xs = ys + sl[0].start, xs + sl[1].start
        height = sl[0].stop - sl[0].start
        belt_h = bm[:, xs].sum(0).mean()
        vv = v[ys, xs]  # cloth is evenly lit; the buckle's metal and the shirt beside the belt's ends are not
        if (sl[1].stop - sl[1].start <= 22 and comp.sum() >= 30 and height >= 0.6 * belt_h
                and under[ys, xs].sum() >= 3 and vv.std() < 0.09 and np.percentile(vv, 90) < 0.68):
            fabric[ys, xs] = True
    return fabric


def hem_parts(a, fabric, legs_x):
    """Back jacket: the jacket ends at its hem, a nearly level line; trousers below. Per column of the body,
    the hem is the strongest darkening going down in the hem band. Returns the parts map (255 = trousers)."""
    L = ndi.uniform_filter(lum(a), size=(1, 9))
    y0, y1 = int(H * 0.50), int(H * 0.62)
    d = L[y0 + 3:y1 + 3] - L[y0:y1]  # bright jacket above, shadowed trousers below: negative
    x0, x1 = legs_x
    hem = np.full(W, -1)
    cols = np.arange(x0, x1)
    hem[cols] = y0 + np.argmin(d[:, cols], axis=0) + 2
    # a hem is smooth across the body: take the median and drop columns that stray
    hm = ndi.median_filter(hem[cols].astype(float), size=61, mode="nearest")
    hem[cols] = np.round(hm).astype(int)
    # beside the legs (the jacket is wider) the hem runs on level: the legs' soft edges below it are trousers
    hem[hem < 0] = int(np.median(hem[cols]))
    parts = np.zeros((H, W), np.uint8)
    yy = np.arange(H)[:, None]
    under = (yy > hem[None, :]) & (hem[None, :] > 0)
    parts[under & fabric] = 255
    return parts, int(np.median(hem[cols]))


def legs_span(a, fabric, row):
    xs = np.where(fabric[row])[0]
    return int(xs.min()), int(xs.max()) + 1


def join_legs(top, legs):
    """Pleated top above the knee, cuffed legs below, blended over a few rows."""
    y = int(H * KNEE)
    t = np.clip((np.arange(H) - (y - JOIN_BAND // 2)) / JOIN_BAND, 0, 1)[:, None, None]
    return (top * (1 - t) + legs * t).round().astype(np.uint8)


def join_pockets(base, flap, belt):
    """The flap picture's seat (the two pockets) laid onto another picture, feathered."""
    y0, y1 = belt[1] + 2, belt[1] + int(H * 0.075)
    yy, xx = np.mgrid[0:H, 0:W]
    fab = cloth_masks(flap, "back_trousers")[1]
    xs = np.where(fab[y1])[0]
    x0, x1 = xs.min() + 6, xs.max() - 6
    inside = (yy >= y0) & (yy <= y1) & (xx >= x0) & (xx <= x1)
    w = ndi.gaussian_filter(inside.astype(np.float32), 4)[..., None]
    return (base * (1 - w) + flap * w).round().astype(np.uint8)


def refine(ref, a, search=24):
    """Fine shift: the shoes and the head are the same in every picture (the prompts keep them), so find the
    shift that lines their outline up best with the parent's. Returns the shifted picture and the shift."""
    def outline(x):
        o = x.min(2) < 235
        o[int(H * 0.14):int(H * 0.93)] = False
        return o
    R, A = outline(ref), outline(a)
    best = (-1.0, 0, 0)
    for dy in range(-search, search + 1, 2):
        for dx in range(-search, search + 1, 2):
            sh = np.roll(A, (dy, dx), (0, 1))
            sc = (sh & R).sum() / max(1, (sh | R).sum())
            if sc > best[0]:
                best = (sc, dx, dy)
    _, bx, by = best
    for dy in range(by - 1, by + 2):
        for dx in range(bx - 1, bx + 2):
            sh = np.roll(A, (dy, dx), (0, 1))
            sc = (sh & R).sum() / max(1, (sh | R).sum())
            if sc > best[0]:
                best = (sc, dx, dy)
    _, dx, dy = best
    out = np.full_like(a, 255)
    ys, yd = (slice(0, H - dy), slice(dy, H)) if dy >= 0 else (slice(-dy, H), slice(0, H + dy))
    xs, xd = (slice(0, W - dx), slice(dx, W)) if dx >= 0 else (slice(-dx, W), slice(0, W + dx))
    out[yd, xd] = a[ys, xs]
    return out, dx, dy, round(float(best[0]), 3)


def overlap_legs(a, b):
    sa, sb = a.min(2) < 235, b.min(2) < 235
    y0, y1 = int(H * 0.62), int(H * 0.92)
    return round(float((sa[y0:y1] & sb[y0:y1]).sum() / max(1, (sa[y0:y1] | sb[y0:y1]).sum())), 3)


def save(key, a, kind, report, parts_override=None):
    fg, fabric, tie, edge, alpha, info = cloth_masks(a, kind)
    if kind == "back_jacket":
        span = legs_span(a, fabric, int(H * 0.70))
        parts, hem = hem_parts(a, fabric, span)
        info["hem"] = hem
        # the vents' slits are dark gaps: not cloth, so they stay dark whatever the cloth's colour
        # (a slit is tall and narrow, inside the body: not the hem's shadow, not the shade beside the arms)
        dark = np.zeros_like(fabric)
        dark[hem - int(H * 0.12):hem + 4] = True
        dark &= (a.max(2) < 45) & fabric
        x0, x1 = span
        dark[:, :x0 + 6] = False
        dark[:, x1 - 6:] = False
        lab, n = ndi.label(dark)
        gap = np.zeros_like(fabric)
        for i, sl in enumerate(ndi.find_objects(lab)):
            hgt, wid = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
            if hgt >= 25 and hgt >= 3 * wid:
                gap[sl] |= lab[sl] == i + 1
        info["vent_slits"] = int(ndi.label(gap)[1])
        gap = ndi.binary_dilation(gap, iterations=1) & (a.max(2) < 70)
        fabric = fabric & ~gap
        parts[gap] = 0
        edge &= ~gap
    else:
        parts = np.where(fabric, 255, 0).astype(np.uint8)
    Image.fromarray(np.dstack([a, alpha]), "RGBA").save(OUT / f"{key}.webp", quality=88, method=6)
    m = np.dstack([fabric * 255, tie * 255, edge * 255, np.full(fabric.shape, 255)]).astype(np.uint8)
    Image.fromarray(m, "RGBA").save(OUT / f"{key}.mask.png", optimize=True)
    Image.fromarray(parts, "L").save(OUT / f"{key}.parts.png", optimize=True)
    info["cloth_px"] = int(fabric.sum())
    info["tie_px"] = int(tie.sum())
    report[key] = {**report.get(key, {}), **info}


def fits(keys):
    """Head and hands shift of each picture against the master, for the other models' layers."""
    master_rgba, master_mask, master_person = pp.load_suit(pm.MASTER)
    bxs = pp.boxes(master_rgba, master_mask, master_person)
    pad = pp.SEARCH + 2
    M = np.pad(master_person, pad)
    out = {}
    for key in keys:
        a = np.asarray(Image.open(OUT / f"{key}.webp").convert("RGBA"))
        m = np.asarray(Image.open(OUT / f"{key}.mask.png"))
        P = np.pad((a[..., 3] > 128) & (m[..., 0] < 128) & (m[..., 1] < 128), pad)
        out[key] = {}
        for name in pp.REGIONS:
            y0, y1, x0, x1 = (v + pad for v in bxs[name])
            mm = M[y0:y1, x0:x1]
            best = (-1.0, 0, 0)
            for dy in range(-pp.SEARCH, pp.SEARCH + 1):
                for dx in range(-pp.SEARCH, pp.SEARCH + 1):
                    q = P[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
                    sc = (q & mm).sum() / max(1, (q | mm).sum())
                    if sc > best[0]:
                        best = (sc, dx, dy)
            out[key][name] = [best[1], best[2]]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    args = ap.parse_args()
    src = pathlib.Path(args.folder)
    files = {p.stem: p for p in sorted(src.rglob("*")) if p.suffix.lower() in pm.EXTS and not p.name.startswith(".")}
    missing = [k for k, (_, parent) in SOURCES.items() if parent is None and k not in files]
    if missing:
        sys.exit(f"Missing master image(s) in {src}: {', '.join(missing)}")
    OUT.mkdir(parents=True, exist_ok=True)
    ref = reference()
    aligned, report = {}, {}
    # masters first (to the front jacket master), then each variant to its own master
    order, done = [], set()
    while len(order) < len(SOURCES):
        for name, (key, parent) in SOURCES.items():
            if key not in done and (parent is None or parent in done):
                order.append((name, (key, parent))); done.add(key)
    for name, (key, parent) in order:
        if name not in files:
            print(f"  (not in the folder: {name})")
            continue
        target = ref if parent is None else aligned[parent]
        im, info = pm.align_to(target, pm.load(files[name]))
        a = np.asarray(im)
        if parent is not None:
            a, fx, fy, sc = refine(target, a)
            info.update(dx=info["dx"] + fx, dy=info["dy"] + fy, shoes_head_match=sc)
        aligned[key] = a
        info["source"] = name
        info["legs_overlap"] = overlap_legs(ref if parent is None else aligned[parent], a)
        report[key] = info
    for key, (base, lend, how) in JOINS.items():
        if base not in aligned or lend not in aligned:
            continue
        if how == "legs":
            aligned[key] = join_legs(aligned[base], aligned[lend])
        else:
            aligned[key] = join_pockets(aligned[base], aligned[lend], belt_rows(aligned[base]))
        report[key] = {"joined": [base, lend], "how": how}
    for key, a in aligned.items():
        save(key, a, key.split("__")[0], report)
        r = report[key]
        warn = ""
        if r.get("shoes_head_match", 1) < 0.85:
            warn = "  <- head or shoes do not line up with the parent: check this image"
        print(f"{key:36s} {'joined' if 'joined' in r else 'scale %.3f d=(%d,%d) match %s' % (r['scale'], r['dx'], r['dy'], r.get('shoes_head_match', '-'))}"
              f" cloth {r['cloth_px']} belt {r.get('belt')} hem {r.get('hem')}{warn}")
    front_belt = report.get("front_trousers__regular_none_no", {}).get("belt")
    back_belt = report.get("back_trousers__regular_no_jetted", {}).get("belt")
    report["_layout"] = {"front_belt_bottom": front_belt and front_belt[1], "back_belt_bottom": back_belt and back_belt[1]}
    (OUT / "report.json").write_text(json.dumps(report, indent=1))
    (OUT / "fit.json").write_text(json.dumps(fits(sorted(aligned))))
    print(f"\n{len(aligned)} pictures written to {OUT}")


if __name__ == "__main__":
    main()
