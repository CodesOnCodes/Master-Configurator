"""Turn the owner's side-adjuster pictures into web assets (the trousers' Waistband option: side adjusters).

Input : a folder with the owner's 4 images:
          model_front_nojacket__waist_adjusters   on the model, jacket off, from the front (regular, flat, plain hem)
          model_back_nojacket__waist_adjusters    the same from behind (jetted pockets)
          trousers__waist_adjusters               ghost mannequin, front (the jacket on the left is not used)
          trousers_back__waist_adjusters          ghost mannequin, back
Output (new files only; no existing picture is changed):
          src/assets/views/front_adjusters__<fit>, back_adjusters__<fit>   fit = regular | slim
              the model with side adjusters, lined up with the view pictures (1024x1536, webp + mask + parts like
              them), the waist eased to the width of that fit's trousers below the waistband
          src/assets/ghost/adjusters/front                 the trousers half, lined up with the front ghost master
          src/assets/ghost/adjusters/back__<fit>           the trousers half, lined up with the back trousers
          src/assets/views/adjusters.json, src/assets/ghost/adjusters/report.json
              alignment and the band (rows y0..y1, columns x0..x1) the page takes from these pictures

The page never shows these pictures whole: it lays their waistband band (where the others have the belt and its
loops) onto the picture it would show anyway (any fit, pleats, hem, back pockets, jacket or waistcoat on, other
models), blended into it over a few rows below (`loadDressed`'s `band` in src/recolor.js). The garment view's
front takes the whole trousers half (its trousers do not change with the options).

Usage:  npm run adjusters -- "<folder>"     Needs Python 3, numpy, scipy, Pillow.
"""
import sys, json, argparse, pathlib
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import process_model as pm  # noqa: E402
import process_people as pp  # noqa: E402
import process_views as pv  # noqa: E402
import process_ghost as G  # noqa: E402
import process_ghost_back as GB  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
VIEWS = ROOT / "src" / "assets" / "views"
GOUT = ROOT / "src" / "assets" / "ghost" / "adjusters"
W, H = pm.W, pm.H

SOURCES = {
    "front": ("model_front_nojacket__waist_adjusters", "front_trousers__regular_none_no", "front_trousers__{fit}_none_no"),
    "back": ("model_back_nojacket__waist_adjusters", "back_trousers__regular_no_jetted", "back_trousers__{fit}_no_jetted"),
}
GHOST = {"front": "trousers__waist_adjusters", "back": "trousers_back__waist_adjusters"}
FITS = ("regular", "slim")
EASE = 18  # rows over which the waist is eased to the fit's width, above the band's lower edge


def flat(path):
    return pp.flatten(np.asarray(Image.open(path).convert("RGBA")))


def span(fabric, y):
    xs = np.where(fabric[y])[0]
    return int(xs.min()), int(xs.max())


def waistband(a, fabric, fg):
    """Cut the cloth at the waistband's top edge (the shirt's shading above joins it in the jacket tool's mask, and
    the sleeves' shading beside it). Returns the cloth, the per-column top and the first full row."""
    v = a.max(2) / 255.0
    lab, n = ndi.label(fabric)
    fabric = lab == (int(np.argmax(ndi.sum(fabric, lab, range(1, n + 1)))) + 1)
    L, R = span(fabric, int(H * 0.5))
    yb = next(y for y in range(int(H * 0.36), int(H * 0.5)) if fabric[y, L + 10:R - 10].mean() > 0.85)
    lum = ndi.uniform_filter(pv.lum(a), size=(1, 5))
    top = np.full(W, -1)
    y0, y1 = yb - 30, yb + 15
    cols = np.arange(L - 12, R + 13)
    cloth = float(np.median(lum[yb + 20, L + 10:R - 10]))
    # the first row, going down, that is nearer the cloth than the shirt above it (the strongest edge found the
    # tabs' top edges, inside the waistband)
    # (the tie is skipped: its dark red read as the waistband's top, and the shirt beside its tip became cloth)
    rgb = a[..., :3].astype(int)
    tie = ndi.binary_dilation(rgb[..., 0] - np.maximum(rgb[..., 1], rgb[..., 2]) > 30, iterations=2)
    free = ~tie[y0:y0 + 8, cols]
    shirt_all = float(np.percentile(lum[y0:y0 + 8, cols][free], 80))
    shirts = {}
    for x in cols:
        t8 = ~tie[y0:y0 + 8, x]
        shirt = shirts[x] = float(np.percentile(lum[y0:y0 + 8, x][t8], 80)) if t8.sum() >= 3 else shirt_all
        below = np.where((lum[y0:y1, x] < (shirt + cloth) / 2) & ~tie[y0:y1, x])[0]
        top[x] = y0 + (below[0] if len(below) else y1 - y0)
    top[cols] = np.round(ndi.median_filter(top[cols].astype(float), size=31, mode="nearest")).astype(int)
    yy = np.arange(H)[:, None]
    above = (yy < top[None, :]) & (top[None, :] >= 0)
    fabric = fabric & ~above
    # the dark rows the smoothed cut passed over, just above this column's cloth, are cloth too (not the lit top
    # edge above them: it cannot be told from the shirt's shadow where the shirt blouses over the waistband)
    for x in cols:
        y = top[x]
        while y < top[x] + 6 and y < H and not fabric[y, x] and fg[y, x] and not tie[y, x]:
            y += 1  # (down to this column's cloth)
        if y >= H or not fabric[y, x]:
            continue
        fabric[top[x]:y, x] = fg[top[x]:y, x] & ~tie[top[x]:y, x] & (lum[top[x]:y, x] < (shirts[x] + cloth) / 2)
    side = np.ones(W, bool)
    side[cols] = False
    fabric[: yb + 60, side] = False  # (the sleeves' shading beside the waist)
    lab, n = ndi.label(fabric)
    fabric = lab == (int(np.argmax(ndi.sum(fabric, lab, range(1, n + 1)))) + 1)
    fabric &= fg
    return fabric, top, yb


def buckles(a, fabric, yb, fg, top):
    """The adjusters' buckles: the light metal frame is not cloth (it keeps the photo's metal), the strap seen
    inside the frame is (it was left grey, and at the side the frame is open to the background)."""
    v = a.max(2).astype(np.float32)
    sat = v - a.min(2)
    band = np.zeros_like(fabric)
    band[yb - 10:yb + 45] = True
    near = band & ndi.binary_dilation(fabric, iterations=4)
    cloth = float(np.median(v[yb + 20:yb + 40][fabric[yb + 20:yb + 40]]))
    metal = near & (v > cloth + 40) & (sat < 30) & ndi.binary_erosion(fg, iterations=1) & (v < 248)
    lab, n = ndi.label(ndi.binary_closing(metal, iterations=2))
    frames = np.zeros_like(fabric)
    for i, sl in enumerate(ndi.find_objects(lab)):
        hgt, wid = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if not (8 <= hgt <= 45 and 6 <= wid <= 45):
            continue
        frame = (lab[sl] == i + 1) & metal[sl]
        frames[sl] |= frame
        inside = ~ndi.binary_dilation(frame, iterations=1) & (v[sl] < cloth * 1.25) & (sat[sl] < 25)
        fabric[sl] |= inside
    fabric &= ~frames
    # the frames' boxes, for the page (whose outline fix must leave the metal alone): here a frame on the
    # outline counts too (the back's left buckle)
    edge_metal = near & (v > cloth + 40) & (sat < 30) & fg & (v < 248)
    boxes = []
    for m in (ndi.binary_dilation(frames, iterations=1), ndi.binary_closing(edge_metal, iterations=1)):
        lab, _ = ndi.label(m)
        for sl in ndi.find_objects(lab):
            hgt, wid = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
            box = [sl[1].start - 2, sl[0].start - 2, sl[1].stop + 1, sl[0].stop + 1]
            inside = any(b[0] <= box[0] + 3 and b[2] >= box[2] - 3 and b[1] <= box[1] + 3 and b[3] >= box[3] - 3 for b in boxes)
            if 8 <= hgt <= 45 and 3 <= wid <= 45 and not inside and sl[0].start < yb + 20:
                boxes.append(box)
    # below the waistband's top edge, grey cloth-toned pixels joined to the cloth are cloth (the strap in a buckle
    # whose frame lies on the outline)
    yy = np.arange(fabric.shape[0])[:, None]
    cand = band & (fg & (a.max(2) > 0)) & (yy >= np.where(top >= 0, top, 10 ** 6)[None, :])
    cand &= (v < cloth * 1.25) & (sat < 25) & ~frames
    lab, _ = ndi.label(cand & ~fabric)
    keep = np.unique(lab[ndi.binary_dilation(fabric, iterations=3)])  # (across the frame's bar, 1-3 px)
    fabric |= np.isin(lab, keep[keep > 0])
    return fabric, boxes


def masks(a):
    _, fabric, tie, _, _ = pm.masks(a)
    fg, alpha = pv.silhouette(a)
    fabric, top, yb = waistband(a, fabric & fg, fg)
    fg, alpha = fg.copy(), alpha.copy()
    # a buckle's bar on the outline that the silhouette took for backdrop (grey metal, not white; the back's
    # left buckle): put back, so the frame is whole and not a floating bottom bar
    v = a.max(2).astype(np.float32)
    sat = v - a.min(2)
    cl = float(np.median(v[yb + 20:yb + 40][fabric[yb + 20:yb + 40]]))
    zone = np.zeros_like(fg)
    zone[yb - 10:yb + 31] = True  # (the buckles sit in the waistband; below it a light line runs down the outline)
    m1, m2 = ndi.uniform_filter(v, 5), ndi.uniform_filter(v * v, 5)
    sharp = np.sqrt(np.maximum(m2 - m1 * m1, 0)) > 20  # (a thin bar beside the dark strap, not a soft shadow)
    bar = zone & ~fg & (v > cl + 40) & (v < 242) & (sat < 30) & sharp & ndi.binary_dilation(fg, iterations=3)
    lab, _ = ndi.label(ndi.binary_closing(bar, iterations=1))
    touch = np.unique(lab[ndi.binary_dilation(fg, iterations=1) & (lab > 0)])
    for i, sl in enumerate(ndi.find_objects(lab)):
        hgt, wid = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if i + 1 in touch and 8 <= hgt <= 45 and wid <= 12:
            piece = (lab[sl] == i + 1) & bar[sl]
            fg[sl] |= piece
            alpha[sl][piece] = 255
    tie &= fg
    holes = ndi.binary_fill_holes(fabric) & ~fabric & fg  # a deep crease, the strap inside a buckle
    lab, n = ndi.label(holes)
    if n:
        sizes = ndi.sum(holes, lab, range(1, n + 1))
        fabric |= np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz < 400]) & (a.max(2) < 90)
    fabric, boxes = buckles(a, fabric, yb, fg, top)
    ring = fg & ndi.binary_dilation(~fg, iterations=2)
    edge = ring & ndi.binary_dilation(fabric, iterations=1)
    return fabric, tie, edge, alpha, top, yb, boxes


def belt_extent(base):
    """The base picture's whole belt (its leather, loops and buckle): top row, bottom row and each column's
    lowest belt row (-1 where there is none)."""
    belt = pv.belt_rows(base)
    fg, _ = pv.silhouette(base)
    bm = pv.belt_mask(base.max(2) / 255.0, fg, belt)
    ys = np.where(bm.any(1))[0]
    low = np.where(bm.any(0), H - 1 - np.argmax(bm[::-1], axis=0), -1)
    return int(ys.min()), int(ys.max()), low


def ease(a, layers, src_span, dst_span, y_from, y_to):
    """Shift the waist's sides, row by row, from the adjusters picture's width (at y_from and above) to the base
    picture's width (at y_to and below): piecewise linear in x, the picture unchanged 30 px beyond the sides."""
    out = [x.copy() for x in [a, *layers]]
    h, w = a.shape[:2]
    xs = np.arange(w, dtype=np.float32)
    for y in range(y_from, min(h, y_to + 40)):  # (the page takes only the band, which ends at y_to)
        t = min(1.0, (y - y_from) / max(1, y_to - y_from))
        (sl, sr), (dl, dr) = src_span(y), dst_span(y)
        if sl is None or dl is None:
            continue
        tl, tr = sl + t * (dl - sl), sr + t * (dr - sr)
        knots_dst = [0, sl - 30, tl, tr, sr + 30, w - 1]
        knots_src = [0, sl - 30, sl, sr, sr + 30, w - 1]
        if not all(np.diff(knots_dst) > 0):
            continue
        src = np.interp(xs, knots_dst, knots_src)
        x0 = np.clip(np.floor(src).astype(int), 0, w - 2)
        f = (src - x0)[:, None]
        out[0][y] = (a[y, x0] * (1 - f) + a[y, x0 + 1] * f).round().astype(a.dtype)
        near = np.clip(np.round(src).astype(int), 0, w - 1)
        for o, l in zip(out[1:], layers):
            o[y] = l[y, near]
    return out


def views(files, report):
    ref = pv.reference()
    for side, (name, parent, fitname) in SOURCES.items():
        target = flat(VIEWS / f"{parent}.webp")
        im, info = pm.align_to(ref, pm.load(files[name]))
        a, fx, fy, sc = pv.refine(target, np.asarray(im))
        info.update(dx=info["dx"] + fx, dy=info["dy"] + fy, shoes_head_match=sc, source=name)
        fabric, tie, edge, alpha, top, yb, _ = masks(a)
        for fit in FITS:
            base_key = fitname.format(fit=fit)
            base = flat(VIEWS / f"{base_key}.webp")
            bm = np.asarray(Image.open(VIEWS / f"{base_key}.mask.png"))[..., 0] > 127
            btop, bbot, low = belt_extent(base)
            y0 = min(btop, int(top[top >= 0].min())) - 5
            y1 = bbot + 8
            # each column's lower edge: below its own belt (the buckle hangs lower than the leather), so the
            # pleats and the fly below the belt stay the base picture's
            level = int(np.median(low[low >= 0]))
            bottom = np.where(low >= 0, np.maximum(low, level) + 6, level + 6)
            bottom = ndi.maximum_filter1d(bottom, 9)
            sp = lambda m: (lambda y: span(m, y) if m[y].any() else (None, None))
            A, AL = ease(a, [alpha], sp(fabric), sp(bm), y1 - EASE, y1)
            F, T, E, _, _, _, boxes = masks(A)  # (the masks of the eased picture itself)
            # below the buckles the picture's outline has a light line (the backdrop's light on the hip): see-through,
            # so the page shows no light streak down the trousers' side
            rim = np.zeros_like(F)
            rim[yb + 31:y1 + 12] = True
            rim &= ~F & ~T & (A.max(2) > 150) & ndi.binary_dilation(F, iterations=3) & (AL > 0)
            AL = np.where(rim, 0, AL).astype(AL.dtype)
            key = f"{side}_adjusters__{fit}"
            parts = np.where(F, 255, 0).astype(np.uint8)
            Image.fromarray(np.dstack([A, AL]), "RGBA").save(VIEWS / f"{key}.webp", quality=88, method=6)
            m = np.dstack([F * 255, T * 255, E * 255, np.full(F.shape, 255)]).astype(np.uint8)
            Image.fromarray(m, "RGBA").save(VIEWS / f"{key}.mask.png", optimize=True)
            Image.fromarray(parts, "L").save(VIEWS / f"{key}.parts.png", optimize=True)
            rows = F[y0:y1 + 1] | bm[y0:y1 + 1]
            xs = np.where(rows.any(0))[0]
            x0, x1 = int(xs.min()) - 6, int(xs.max()) + 6
            report[key] = dict(info, base=base_key, belt=[btop, bbot], waistband_top=int(yb),
                               band=[int(y0), int(y1)], x=[x0, x1], bottom=[int(b) for b in bottom[x0:x1 + 1]],
                               buckles=[[int(c) for c in b] for b in boxes])
            print(f"{key:28s} band {report[key]['band']} x {report[key]['x']} belt {btop}-{bbot} level {level} match {sc}")


def ghost_save(key, a, split, report, info):
    """process_ghost_back's save, with the buckles kept: the ghost tool smooths the trousers' outline and cut
    them off as bumps. Near the top, what is not white and joins the trousers is put back: the metal as it is,
    the tab's end beyond it as cloth."""
    cloth, _, edge, alpha = G.masks(a, split, find_lining=False)
    keep = np.broadcast_to((np.arange(G.W) >= split)[None, :], (G.H, G.W))
    _, _, t, _ = GB.trouser_box(a, split)
    band = np.zeros((G.H, G.W), bool)
    band[max(0, t - 4):t + 46] = True
    lost = band & keep & G.nonwhite(a) & (alpha < 128)
    lab, _ = ndi.label(lost | (alpha >= 128))
    body = np.unique(lab[(alpha >= 128) & keep])
    lost &= np.isin(lab, body[body > 0])
    v = a.max(2).astype(np.float32)
    sat = v - a.min(2)
    med = float(np.median(v[t + 60:t + 90][cloth[t + 60:t + 90]]))
    # the frames: light metal pieces of a buckle's size next to the cloth (not the backdrop's soft shadow, which
    # is lighter, nor the top edge's light line, which is long and thin)
    metal = band & keep & (v > med + 35) & (v < 215) & (sat < 30)
    metal[: t + 3] = False  # (the top edge's light line)
    metal &= lost | (alpha >= 128)  # (joined to the trousers)
    m1, m2 = ndi.uniform_filter(v, 5), ndi.uniform_filter(v * v, 5)
    metal &= np.sqrt(np.maximum(m2 - m1 * m1, 0)) > 20  # (thin bars beside dark: the backdrop's shadow is smooth)
    lab, _ = ndi.label(ndi.binary_closing(metal, iterations=1))
    frames = np.zeros_like(metal)
    boxes = np.zeros_like(metal)
    for i, sl in enumerate(ndi.find_objects(lab)):
        hgt, wid = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if wid < 10 and hgt > 24:
            continue  # (a light line down the outline below a buckle, not a bar: the bars are 15-18 px tall)
        if 8 <= hgt <= 40 and wid <= 40 and ((lab[sl] == i + 1) & metal[sl]).sum() >= 15:  # (a frame, or one bar)
            frames[sl] |= (lab[sl] == i + 1) & metal[sl]
            boxes[max(0, sl[0].start - 3):sl[0].stop + 3, max(0, sl[1].start - 9):sl[1].stop + 9] = True  # (+ the tab's end)
    # (not the backdrop's shadow beside a buckle: a frame's light pixel has dark strap or cloth on both sides)
    dark = v < med * 1.25
    def within(m, dy, dx):
        out = np.zeros_like(m)
        for k in range(1, 4):
            out |= np.roll(m, (dy * k, dx * k), (0, 1))
        return out
    between = (within(dark, 0, 1) & within(dark, 0, -1)) | (within(dark, 1, 0) & within(dark, -1, 0))
    lost &= boxes & ((ndi.binary_dilation(frames, iterations=1) & ((v < 200) | between)) | dark)
    alpha = np.where(lost, 255, alpha).astype(np.uint8)
    cloth = (cloth | (lost & (v < med * 1.25) & (sat < 25))) & ~frames
    alpha = np.where(keep, alpha, 0).astype(np.uint8)
    cloth, edge = cloth & keep, edge & keep
    rgb = G.unblend_white(a, alpha)
    Image.fromarray(np.dstack([rgb, alpha]), "RGBA").save(GOUT / f"{key}.webp", quality=90, method=6)
    z = np.zeros((G.H, G.W), np.uint8)
    m = np.dstack([cloth * 255, z, edge * 255, np.full((G.H, G.W), 255)]).astype(np.uint8)
    Image.fromarray(m, "RGBA").save(GOUT / f"{key}.mask.png", optimize=True)
    info.update(cloth_px=int(cloth.sum()), buckle_px=int(lost.sum()), buckles=int(ndi.label(boxes)[1]))
    report[key] = info
    print(f"{key:28s} {info}")


def ghost(files, report):
    GOUT.mkdir(parents=True, exist_ok=True)
    split = json.loads((ROOT / "src" / "assets" / "ghost_report.json").read_text())["split"]
    a, info = GB.align_half(GB.front_master(), G.load(files[GHOST["front"]]), "trousers", split)
    ghost_save("front", a, split, report, dict(info, source=GHOST["front"]))
    raw = G.load(files[GHOST["back"]])
    for fit in FITS:
        base_path = ROOT / "src" / "assets" / "ghost" / "back" / f"trousers__{fit}_no_jetted.webp"
        base = flat(base_path)
        b, info = GB.align_half(base, raw, "trousers", split)
        l, r, t, _ = GB.trouser_box(b, split)
        # the waistband and the belt loops of the base picture below it
        cloth = G.nonwhite(b) & (np.arange(G.W) >= split)[None, :]
        bl = G.nonwhite(base) & (np.arange(G.W) >= split)[None, :]
        y1 = t + 46  # (the old belt loops end about 40 px below the top)
        sp = lambda m: (lambda y: span(m, y) if m[y].any() else (None, None))
        (b,) = ease(b, [], sp(cloth), sp(bl), y1 - 12, y1)
        key = f"back__{fit}"
        info.update(source=GHOST["back"], base=base_path.stem, band=[int(t - 6), int(y1)], x=[int(split), G.W - 1])
        ghost_save(key, b, split, report, info)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    args = ap.parse_args()
    src = pathlib.Path(args.folder)
    files = {p.stem: p for p in sorted(src.rglob("*")) if p.suffix.lower() in pm.EXTS and not p.name.startswith(".")}
    need = [s[0] for s in SOURCES.values()] + list(GHOST.values())
    missing = [k for k in need if k not in files]
    if missing:
        sys.exit(f"Missing from {src}: {', '.join(missing)}")
    report = {}
    views(files, report)
    (VIEWS / "adjusters.json").write_text(json.dumps(report, indent=1, default=float))
    greport = {}
    ghost(files, greport)
    split = json.loads((ROOT / "src" / "assets" / "ghost_report.json").read_text())["split"]
    (GOUT / "report.json").write_text(json.dumps(dict(width=G.W, height=G.H, split=split, pictures=greport), indent=1, default=float))
    print(f"\nwritten: {len(report)} view pictures, {len(greport)} garment pictures")


if __name__ == "__main__":
    main()
