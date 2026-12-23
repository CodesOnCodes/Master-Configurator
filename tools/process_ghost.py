"""Turn the generated ghost-mannequin (invisible mannequin) product images into web assets.

Input : a folder of images named <style>_<buttons>_<lapel>_<width>.(png|jpg|jpeg|webp), same keys as the
        on-model set, e.g. double_6_peak_wide.png. Jacket on the left, trousers on the right, white background.
        The master (single_2_notch_standard) is the alignment reference.
Output: into src/assets/ghost/
          <key>.webp       jacket + trousers on a transparent background (1600x900)
          <key>.mask.png   R = suit cloth (jacket + trousers), G = inside lining, B = edge-ring flag, A = 255
                           (where lining meets cloth the two are soft and share the pixel: R + G = 255)
        and src/assets/ghost_report.json: alignment per image, plus the layout the page uses
        (`split`: the x where the jacket ends and the trousers begin).

Usage:  python3 -I tools/process_ghost.py "<folder>" [--only key1,key2] [--clean]
Needs Python 3, numpy, scipy, Pillow.

Buttons are part of the cloth mask, as in the on-model view, so they come out tonal with the fabric.
"""
import sys, json, argparse, pathlib
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

W, H = 1600, 900
MASTER = "single_2_notch_standard"
EXTS = (".png", ".jpg", ".jpeg", ".webp")
ROOT = pathlib.Path(__file__).resolve().parent.parent


def load(path):
    return Image.open(path).convert("RGB")


def nonwhite(a):
    return a.min(axis=2) < 235


def box(a):
    ys, xs = np.where(nonwhite(a))
    return xs.min(), xs.max(), ys.min(), ys.max()


def place(im, scale, dx, dy):
    """Scale the whole picture, then paste it onto the white WxH canvas at (dx, dy)."""
    im2 = im.resize((round(im.size[0] * scale), round(im.size[1] * scale)), Image.LANCZOS)
    canvas = Image.new("RGB", (W, H), (255, 255, 255))
    canvas.paste(im2, (dx, dy))
    return canvas


def fit_master(im):
    """The master fills the canvas the same way it fills its own frame (same margins, scaled up)."""
    return place(im, W / im.size[0], 0, 0)


def align_to(ref, im):
    """Scale by the height of the garments (collar top to trouser hem), then line up their top and centre."""
    rl, rr, rt, rb = box(ref)
    a = np.asarray(im)
    l, r, t, b = box(a)
    scale = (rb - rt) / float(b - t)
    dx = int(round((rl + rr) / 2 - (l + r) / 2 * scale))
    dy = int(round(rt - t * scale))
    return place(im, scale, dx, dy), dict(scale=round(scale, 4), dx=dx, dy=dy)


def iou(a, b, x0, x1):
    sa, sb = nonwhite(a)[:, x0:x1], nonwhite(b)[:, x0:x1]
    return round(float((sa & sb).sum() / max(1, (sa | sb).sum())), 3)


def split_column(a):
    """Middle of the empty band between the jacket (left) and the trousers (right)."""
    cols = nonwhite(a).sum(axis=0)
    empty = [x for x in range(W // 4, 3 * W // 4) if cols[x] == 0]
    if not empty:
        return None
    # the widest run of empty columns
    runs, start = [], empty[0]
    for p, q in zip(empty, empty[1:] + [None]):
        if q != p + 1:
            runs.append((start, p))
            start = q
    s, e = max(runs, key=lambda r: r[1] - r[0])
    return (s + e) // 2


def disk(r):
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r


def trouser_outline(fg, v, side):
    """Clean the trousers' outline (the `side` part of fg) and return the new fg.

    1. The pale-backdrop flood bites into the trousers' lit outer edge, leaving a ragged, chopped outline.
       A closing fills those small bites back in, but only with pixels that are cloth-dark (the white
       backdrop never comes back); an opening then trims small spikes.
    2. High up between the legs the backdrop is shaded as dark as the cloth, so a wedge of it is kept and
       gets painted. Below it the gap is found; its two sides are the legs' straight inner edges. They are
       extended upward as straight lines to where they meet (the crotch) and the triangle between them is
       cleared.
    """
    t = fg & side
    closed = ndi.binary_closing(t, structure=disk(5)) & side
    t |= closed & ~t & (v < 0.62)
    t = ndi.binary_opening(t, structure=disk(2))
    t = ndi.binary_fill_holes(t)  # no pinholes; the leg gap is open at the hem, so it stays

    # the gap: background columns between the legs, i.e. rows where the trousers come in two runs
    h, w = t.shape
    rows = np.where(t.any(axis=1))[0]
    gl, gr, gy = [], [], []
    for y in rows:
        xs = np.where(t[y])[0]
        jumps = np.where(np.diff(xs) > 1)[0]
        if len(jumps) == 1:  # exactly two legs
            gl.append(xs[jumps[0]] + 1)
            gr.append(xs[jumps[0] + 1] - 1)
            gy.append(y)
    trouser_tri = 0
    if len(gy) > 60:
        gy, gl, gr = np.array(gy), np.array(gl), np.array(gr)
        # the leg gap is the longest unbroken stretch of two-leg rows (the waistband's top row can also split
        # in two, between the belt loops, and the legs can touch near the hem)
        cuts = np.concatenate([[0], np.where(np.diff(gy) > 1)[0] + 1, [len(gy)]])
        k = int(np.argmax(np.diff(cuts)))
        gy, gl, gr = gy[cuts[k]:cuts[k + 1]], gl[cuts[k]:cuts[k + 1]], gr[cuts[k]:cuts[k + 1]]
        top = gy.min()
        # fit each inner edge on the clean part of the gap: from a little below its top, 160 rows down
        sel = (gy > top + 12) & (gy < top + 170)
        if sel.sum() > 30:
            al = np.polyfit(gy[sel], gl[sel], 1)
            ar = np.polyfit(gy[sel], gr[sel], 1)
            if abs(al[0] - ar[0]) > 1e-3:
                apex = (ar[1] - al[1]) / (al[0] - ar[0])  # where the two edges meet
                apex = max(apex, top - 140)  # never more than a short way above the visible gap
                # down to a little below the gap's top too: backdrop blobs can cling to an inner edge there
                for y in range(int(np.ceil(apex)), top + 41):
                    a = np.polyval(al, y) + 1  # stay a pixel inside the backdrop on each side
                    b = np.polyval(ar, y) - 1
                    if b >= a:
                        lo, hi = int(np.ceil(a)), int(np.floor(b))
                        trouser_tri += int(t[y, lo:hi + 1].sum())
                        t[y, lo:hi + 1] = False
    trouser_outline.crotch_px = trouser_tri
    return (fg & ~side) | t


def masks(rgb, split, find_lining=True, centre_frac=0.2):
    """returns cloth, lining, edge (bool) and alpha (uint8). find_lining=False for the backs (no lining shows).
    centre_frac: how far from the jacket's centre the lining may run (a share of its width; the jacket worn open
    shows more of it)."""
    rgb = rgb.astype(np.int16)
    h, w, _ = rgb.shape
    xx = np.ones((h, 1)) * np.arange(w)[None, :]

    # ---- background: near-white connected to the border
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    bg = np.median(border, axis=0)
    dist = np.abs(rgb - bg).max(axis=2)
    lab, _ = ndi.label(dist < 14)
    edge_labels = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgmask = np.isin(lab, list(edge_labels))
    bgmask = ndi.binary_opening(bgmask, iterations=1) | (bgmask & ~ndi.binary_dilation(~bgmask, iterations=2))
    fg = ndi.binary_fill_holes(~bgmask)
    # the product photo's soft drop shadow: a pale, neutral band on the outside of the garments.
    # Cloth is never this light, so it is taken away (the page draws its own shadow).
    r0, g0, b0 = [rgb[..., i].astype(np.float32) for i in range(3)]
    mx0, mn0 = np.maximum.reduce([r0, g0, b0]), np.minimum.reduce([r0, g0, b0])
    pale = fg & (mx0 / 255.0 > 0.58) & ((mx0 - mn0) / np.maximum(mx0, 1) < 0.12)
    pl, pn = ndi.label(pale)
    outside = ndi.binary_dilation(~fg, iterations=2)
    touching = set(np.unique(pl[outside & pale])) - {0}
    # between the trouser legs the backdrop can be closed in at the top; nothing that light is trouser cloth
    trouser_side = set(np.unique(pl[:, split:])) - {0}
    fg &= ~np.isin(pl, list(touching | trouser_side))
    # the narrow gap between the trouser legs keeps some mid-grey shaded backdrop: flood in from the
    # background through anything lighter than trouser cloth (which stays below about 0.48)
    lighter = fg & (mx0 / 255.0 > 0.48) & ((mx0 - mn0) / np.maximum(mx0, 1) < 0.12) & (xx >= split)
    seed = lighter & ndi.binary_dilation(~fg, iterations=1)
    gap = ndi.binary_propagation(seed, mask=lighter)
    fg &= ~gap
    fg = trouser_outline(fg, mx0 / 255.0, xx >= split)
    fg = ndi.binary_opening(fg, iterations=1)
    ring = fg & ndi.binary_dilation(~fg, iterations=2)
    alpha = np.where(fg, 255, 0).astype(np.float32)
    alpha[ring] = np.clip(dist[ring] / 40.0, 0.35, 1.0) * 255
    alpha = np.asarray(Image.fromarray(alpha.astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)))
    # an anti-aliased outline: the page shows these pictures enlarged, where a hard cut-out edge steps
    soft = np.clip((ndi.gaussian_filter(fg.astype(np.float32), 1.1) - 0.5) * 2.2 + 0.5, 0, 1) * 255
    alpha = np.minimum(alpha.astype(np.float32), soft).astype(np.uint8)

    r, g, b = [rgb[..., i].astype(np.float32) for i in range(3)]
    mx, mn = np.maximum.reduce([r, g, b]), np.minimum.reduce([r, g, b])
    v = mx / 255.0
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)
    inner = fg & ~ring

    # ---- lining: the large dark areas in the jacket's centre opening (neck, and below the buttons on
    # single-breasted jackets). Other dark marks (creases, pocket edges, buttons, the shadow under the arms)
    # belong to the cloth and are recoloured with it, as in the on-model view (buttons come out tonal).
    jl, jr, _, _ = box(rgb[:, :split].astype(np.uint8))
    jcx, jw = (jl + jr) / 2, jr - jl
    centre = np.abs(xx - jcx) < centre_frac * jw
    dark = inner & (v < 0.24)
    dl, _ = ndi.label(dark)
    lining = np.zeros_like(dark)
    for i, sl in enumerate(ndi.find_objects(dl)):
        comp = dl[sl] == i + 1
        x = (sl[1].start + sl[1].stop) / 2
        if find_lining and x < split and comp.sum() > 1800 and abs(x - jcx) < centre_frac * jw:
            lining[sl] |= comp
    # Thin dark stalks (the shadow along a lapel edge, the line where the fronts overlap) are not lining:
    # take them off before anything is filled, or the lining colour runs down the lapels.
    lining = ndi.binary_opening(lining, structure=disk(4))
    ll, ln = ndi.label(lining)
    if ln:
        sizes = ndi.sum(lining, ll, range(1, ln + 1))
        lining = np.isin(ll, [i + 1 for i, sz in enumerate(sizes) if sz > 1800])
    # The satin's sheen and the back-neck tape are lighter than the dark core: bridge them across each row
    # only (sideways), so the lining never grows past the outermost dark pixel of a row, i.e. past the
    # lapel edge. Then smooth the outline so it runs as a clean line, as a real lapel edge does.
    lining = ndi.binary_closing(lining, structure=np.ones((1, 71), bool)) & inner & centre
    lining = ndi.binary_fill_holes(lining)
    # the back of the neck is lining too, a shade lighter than the satin's dark core: grow up into it
    # through anything darker than the cloth, but only above the lining's widest row (the neck zone)
    if lining.any():
        rows = np.where(lining.any(axis=1))[0]
        widths = lining.sum(axis=1)
        neck_end = rows[0] + int(np.argmax(widths[rows[0]:rows[0] + 160]))
        vs = ndi.gaussian_filter(v, 2.0)
        yy = np.arange(h)[:, None] * np.ones((1, w))
        # no wider than the opening itself at its widest row, or it runs out onto the collar
        cols = np.where(lining[neck_end])[0]
        span = (xx >= cols.min() - 3) & (xx <= cols.max() + 3)
        room = inner & centre & span & (vs < 0.385) & (yy <= neck_end)
        grown = ndi.binary_propagation(lining & room, mask=room)
        lining |= ndi.binary_fill_holes(ndi.binary_closing(grown, structure=np.ones((1, 71), bool)) & inner & centre & span)
        lining = ndi.binary_fill_holes(lining)
    # The lining runs right up to the lapel edge, where brightness jumps (dark satin, about 0.25 or less,
    # to cloth, 0.4 and up), but the mask can stop a few pixels short of it, leaving a sliver of cloth colour.
    # Extend each row sideways to that jump, at most 12 px. Only sideways, along rows that already have
    # lining, so it cannot run down the lapels.
    vs1 = ndi.gaussian_filter(v, 0.8)
    # (stopping a pixel short, so the soft blend between lining and cloth stays on the dark side)
    room = inner & centre & ndi.binary_erosion(vs1 < 0.30, iterations=1)
    for y in np.where(lining.any(axis=1))[0]:
        xs = np.where(lining[y])[0]
        a, b = xs[0], xs[-1]
        lo = a
        while lo > 0 and a - lo < 12 and room[y, lo - 1]:
            lo -= 1
        hi = b
        while hi < w - 1 and hi - b < 12 and room[y, hi + 1]:
            hi += 1
        lining[y, lo:a] = True
        lining[y, b + 1:hi + 1] = True
    # A sheen stripe lying against the lapel edge leaves a dent of cloth colour in the lining. The lapel edge
    # is a straight line, so per piece of lining, take each side's outline row by row and remove dents
    # narrower than about 100 rows (1-D opening of the left edge, closing of the right edge: straight
    # and V-shaped outlines come through unchanged).
    pl_, pn_ = ndi.label(lining)
    for i, sl in enumerate(ndi.find_objects(pl_)):
        comp = pl_[sl] == i + 1
        rows = np.where(comp.any(axis=1))[0]
        left = np.array([np.argmax(comp[r]) for r in rows])
        right = np.array([comp.shape[1] - 1 - np.argmax(comp[r][::-1]) for r in rows])
        # (the ends, the V's tip and the top of the neck, are left as they are: there the filter would
        # run off the end of the outline and square it off)
        mid = slice(50, max(50, len(rows) - 50))
        left[mid] = ndi.grey_opening(left, size=101, mode="nearest")[mid]
        right[mid] = ndi.grey_closing(right, size=101, mode="nearest")[mid]
        for r, a, b in zip(rows, left, right):
            lining[sl[0].start + r, sl[1].start + a:sl[1].start + b + 1] = True
    lining &= inner & centre
    lining = (ndi.gaussian_filter(lining.astype(np.float32), 2.5) > 0.5) & inner & centre
    # keep a hair inside the dark: a thin dark seam at the lapel edge reads as its shadow, a coloured one
    # on the lapel reads as a mistake
    lining = ndi.binary_erosion(lining, iterations=1)
    # a soft (0..1) version of the outline, so lining and cloth blend over about two pixels
    masks.lining_soft = np.clip(ndi.gaussian_filter(lining.astype(np.float32), 0.9), 0, 1)

    # ---- cloth: everything neutral that is not lining, including its folds, buttons and highlights
    cloth = inner & (s < 0.22) & (v < 0.88) & ~lining
    cloth = ndi.binary_closing(cloth, iterations=2) & inner & ~lining
    cloth = ndi.binary_opening(cloth, iterations=1)
    cl, cn = ndi.label(cloth)
    if cn:
        sizes = ndi.sum(cloth, cl, range(1, cn + 1))
        cloth = np.isin(cl, [i + 1 for i, sz in enumerate(sizes) if sz > 1500])
    # the outer soft edge belongs to the cloth as well (flagged, so the browser does not brighten it)
    cloth |= ring & ndi.binary_dilation(cloth, iterations=3) & ~lining
    # the trousers have nothing on them that keeps its own colour (no lining shows): every visible pixel is
    # cloth, so no pale edge pixel is left unpainted
    trouser_side = xx >= split
    cloth |= fg & trouser_side & ~lining
    edge = ring & cloth
    masks.gap_px = int(gap.sum())
    return cloth, lining, edge, alpha


def unblend_white(rgb, alpha):
    """Edge pixels are part cloth, part white backdrop. Take the white out, so no light halo shows
    when the garment is placed on another background."""
    a = alpha.astype(np.float32)[..., None] / 255.0
    soft = (a > 0.05) & (a < 0.999)
    fixed = (rgb.astype(np.float32) - (1.0 - a) * 255.0) / np.maximum(a, 0.05)
    out = np.where(soft, np.clip(fixed, 0, 255), rgb)
    return out.astype(np.uint8)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--out", default=str(ROOT / "src" / "assets" / "ghost"))
    ap.add_argument("--only", default="", help="comma-separated keys to (re)process")
    ap.add_argument("--clean", action="store_true", help="delete old assets in the output folder first")
    args = ap.parse_args()
    src, out = pathlib.Path(args.folder), pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    if args.clean:
        for p in list(out.glob("*.webp")) + list(out.glob("*.mask.png")):
            p.unlink()

    files = {p.stem: p for p in sorted(src.rglob("*")) if p.suffix.lower() in EXTS and not p.name.startswith(".")}
    if MASTER not in files:
        sys.exit(f"The master '{MASTER}' is missing from {src}")

    master_im = fit_master(load(files[MASTER]))
    master = np.asarray(master_im)
    split = split_column(master)
    if split is None:
        sys.exit("No empty band between the jacket and the trousers in the master.")
    report_path = out.parent / "ghost_report.json"
    report = json.loads(report_path.read_text()) if report_path.exists() else {}
    variants = report.get("variants", {})
    only = set(k for k in args.only.split(",") if k)
    for key, path in files.items():
        if only and key not in only:
            continue
        if key == MASTER:
            aligned, info = master_im, dict(scale=round(W / load(path).size[0], 4), dx=0, dy=0)
        else:
            aligned, info = align_to(master, load(path))
        a = np.asarray(aligned)
        info["overlap"] = dict(jacket=iou(master, a, 0, split), trousers=iou(master, a, split, W))
        info["split_clear"] = bool(nonwhite(a)[:, split - 6:split + 6].sum() == 0)
        cloth, lining, edge, alpha = masks(a, split)
        rgb = unblend_white(a, alpha)
        Image.fromarray(np.dstack([rgb, alpha]), "RGBA").save(out / f"{key}.webp", quality=90, method=6)
        # at the lining's outline the two share each pixel (R + G = 255), so the colours meet softly
        soft = masks.lining_soft * (cloth | lining)
        g = np.where(lining, 255, np.round(soft * 255))
        rch = np.where(cloth, 255 - g, 0)
        g = np.where(cloth | lining, g, 0)
        m = np.dstack([rch, g, edge * 255, np.full(cloth.shape, 255)]).astype(np.uint8)
        Image.fromarray(m, "RGBA").save(out / f"{key}.mask.png", optimize=True)
        info["cloth_px"], info["lining_px"] = int(cloth.sum()), int(lining.sum())
        info["leg_gap_px"] = masks.gap_px
        info["crotch_px"] = trouser_outline.crotch_px
        variants[key] = info
        warn = "" if info["split_clear"] else "   <-- garments cross the split line"
        print(f"{key:28s} scale {info['scale']:.3f} d=({info['dx']},{info['dy']}) overlap {info['overlap']} "
              f"cloth {info['cloth_px']} lining {info['lining_px']} leg-gap {info['leg_gap_px']} crotch {info['crotch_px']}{warn}")
    report = dict(width=W, height=H, split=int(split), variants=dict(sorted(variants.items())))
    report_path.write_text(json.dumps(report, indent=1))
    print(f"\n{len(variants)} variants in {out}  (split at x={split})")


if __name__ == "__main__":
    main()
