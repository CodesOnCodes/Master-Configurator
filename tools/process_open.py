"""Turn the owner's open-jacket pictures (the same jackets worn unbuttoned) into web assets.

Input : a folder with model_front_open__<key>.png, key = <style>_<buttons>_<lapel>_<width> as the jackets'
        (30 pictures: single 1/2/3 and double 4/6 x notch / peak x slim / standard / wide; no shawl).
Output: into src/assets/open/, the same files as a jacket picture in src/assets/suits/:
          <key>.webp       the man on a transparent background (1024x1536), lined up with the jacket master
          <key>.mask.png   R = suit cloth (jacket + trousers), G = tie, B = outline flag, A = 255
          <key>.parts.png  255 = trousers, 0 = jacket (split_open: seeded from the buttoned picture's parts)
          report.json      alignment per picture (scale, shift, overlap with the master), belt rows, cloth size

The jacket open shows what the buttoned pictures hide: the belt, the shirt down to it and the trousers' top.
  - The belt (its near-black leather, buckle and the gaps in it closed) is not cloth; its loops are.
  - Above the belt, the shirt's shading beside the tie is not cloth (the jacket tool's rule takes the shirt's
    grey shadow for cloth): per row, from the tie outward, up to the lapel's dark edge line.
  - The inside of each front (its satin lining) stays cloth: it is painted in the cloth's colour with the
    photo's own shading, as a tonal lining (a lining mask was tried: its edges against the trousers' shadow
    cannot be found reliably, and a strip of the wrong colour shows far more than a tonal inside).
Every picture is lined up with the jacket master (src/assets/suits/single_2_notch_standard.webp), so the
other models' heads and hands, the trousers' legs and the waistcoat fit it as they fit the jackets.

Usage:  npm run open -- "<folder>"   (--only key1,key2)
Then:   npm run people -- --fit-only ; npm run buttons -- --only open ; npm run pockets -- "<pockets folder>"
Needs Python 3, numpy, scipy, Pillow.
"""
import sys, json, argparse, pathlib
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import process_model as pm  # noqa: E402
import process_views as pv  # noqa: E402
import split_parts as sp  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
SUITS = ROOT / "src" / "assets" / "suits"
OUT = ROOT / "src" / "assets" / "open"
H, W = pm.H, pm.W
PREFIX = "model_front_open__"
OPENING = 0.11  # the opening between the fronts reaches this far from the centre (of the width)


def belt_of(v, fg, cx):
    """The belt seen in the opening: the longest run of near-black rows at the waist round the centre, then the
    whole belt across the opening (closed over its stitching, loops and buckle)."""
    y0, y1 = int(H * 0.34), int(H * 0.50)
    col = (v[y0:y1, cx - 60:cx + 60] < 55 / 255).mean(1)
    lab, n = ndi.label(col > 0.5)
    if not n:
        return None, None
    best = max(range(1, n + 1), key=lambda k: (lab == k).sum())
    rr = np.where(lab == best)[0] + y0
    belt = (int(rr.min()), int(rr.max()))
    # its width: the columns dark through most of its rows (its lighter leather at the ends is still under 62 of
    # 255; the buckle and loops are gaps, closed)
    dark = (v[belt[0]:belt[1] + 1] < 62 / 255) & fg[belt[0]:belt[1] + 1]
    run = ndi.binary_closing(dark.mean(0) > 0.5, structure=np.ones(41, bool))
    # ... only as far as the lit trousers just under it (the fronts' dark lining beside it is as dark as its ends)
    # (a column of the belt has the light shirt above it or the lit trousers below it; the lining runs down
    # past the belt, dark above and below)
    under = (np.median(v[belt[1] + 6:belt[1] + 16], axis=0) > 0.30) | (np.median(v[belt[0] - 14:belt[0] - 6], axis=0) > 0.5)
    under = ndi.binary_closing(under, structure=np.ones(9, bool))
    lab_u, _ = ndi.label(under)
    if lab_u[cx]:
        us = np.where(lab_u == lab_u[cx])[0]
        run &= (np.arange(W) >= us.min() - 4) & (np.arange(W) <= us.max() + 4)
    lab, _ = ndi.label(run)
    k = lab[cx]
    xs = np.where(lab == k)[0] if k else np.arange(cx - 40, cx + 40)
    x0, x1 = xs.min(), xs.max()
    # (its upper edge catches the light: up to 70 of 255, still far darker than the cloth, and a few rows above
    # the rows that are near-black across)
    lo, hi = max(0, belt[0] - 14), min(H, belt[1] + 10)
    m = np.zeros((H, W), bool)
    m[lo:hi, x0:x1 + 1] = (v[lo:hi, x0:x1 + 1] < 70 / 255) & fg[lo:hi, x0:x1 + 1]
    m[belt[1] + 1:hi] &= v[belt[1] + 1:hi] < 48 / 255  # (below it, the trousers' shadow is dark grey, not black)
    raw = m.copy()
    m = ndi.binary_closing(m, structure=np.ones((7, 15), bool))
    m = ndi.binary_fill_holes(m) & fg
    # what the closing adds is the buckle and the loops lying over the belt: between its dark leather in the same
    # row, never beyond its ends (the fronts' grey edge beside it)
    has = raw.any(1)
    first = np.where(has, np.argmax(raw, axis=1), W)
    last = np.where(has, W - 1 - np.argmax(raw[:, ::-1], axis=1), -1)
    cols = np.arange(W)[None, :]
    m &= raw | ((cols >= first[:, None]) & (cols <= last[:, None]))
    m[:, :x0] = m[:, x1 + 1:] = False
    # (below its last rows only the buckle hangs: the dark corners where the fronts meet the trousers are shadow)
    m[belt[1] + 3:, :max(0, cx - 45)] = False
    m[belt[1] + 3:, cx + 46:] = False
    lab, _ = ndi.label(m)
    keep = np.unique(lab[belt[0]:belt[1] + 1, cx - 5:cx + 5])
    return belt, np.isin(lab, keep[keep > 0])


def loops(v, s, bm):
    """The belt loops: light, even, neutral pieces inside the belt, as tall as it, at most 22 px wide."""
    inside = bm & (v >= 80 / 255) & (v < 0.85) & (s < 0.15)
    cols = inside.sum(0) >= 0.85 * np.maximum(bm.sum(0), 1)
    inside &= ndi.binary_dilation(cols, iterations=2)[None, :]
    out = np.zeros_like(bm)
    lab, _ = ndi.label(inside)
    for i, sl in enumerate(ndi.find_objects(lab)):
        comp = lab[sl] == i + 1
        vv = v[sl][comp]
        if sl[1].stop - sl[1].start <= 22 and comp.sum() >= 30 and vv.std() < 0.09 and np.percentile(vv, 90) < 0.68:
            out[sl] |= comp
    return out


def open_shirt(fab, tie, v, cx, belt):
    """Above the belt the opening is shirt: per row, from the tie outward, 'cloth' (the shirt's grey shading) is
    shirt up to the first three cloth-dark pixels in a row (the lapel's or the front's edge line)."""
    out = fab.copy()
    y0, y1 = int(H * 0.17), (belt[0] if belt else int(H * 0.42))
    dark = fab & (v < 0.56)
    for y in range(y0, y1):
        for step in (-1, 1):
            x, run = cx, 0
            while 0 < x < W - 1 and abs(x - cx) < 260:
                if dark[y, x] and not tie[y, x]:
                    run += 1
                    if run >= 3:
                        # (the edge line's soft side, two pixels before it, is the jacket's: grey, not shirt)
                        for k in range(run, run + 2):
                            q = x - step * k
                            if fab[y, q] and v[y, q] < 0.62:
                                out[y, q] = True
                        break
                else:
                    run = 0
                    if fab[y, x]:
                        out[y, x] = False
                x += step
    return out


def masks(a):
    _, fab, tie, _, _ = pm.masks(a)
    fg, alpha = pv.silhouette(a)  # (the stricter backdrop rule: a white shirt never leaks into it)
    fab &= fg
    tie &= fg
    r, g, b = [a[..., i].astype(np.float32) for i in range(3)]
    mx, mn = np.maximum.reduce([r, g, b]), np.minimum.reduce([r, g, b])
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)
    v = mx / 255
    cx = int(np.median(np.nonzero(tie)[1]))
    belt, bm = belt_of(v, fg, cx)
    if bm is not None:
        fab &= ~bm
        fab |= loops(v, s, bm)
    fab = open_shirt(fab, tie, v, cx, belt)
    fab = pm.trim_hems(a, fab, fg)
    # small dark holes inside the cloth (a deep fold inside the front, where the legs meet) are its own shadow
    holes = ndi.binary_fill_holes(fab) & ~fab & fg
    lab, n = ndi.label(holes)
    if n:
        sizes = ndi.sum(holes, lab, range(1, n + 1))
        fab |= np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz < 400]) & (v < 0.3)
    ring = fg & ndi.binary_dilation(~fg, iterations=2)
    edge = ring & ndi.binary_dilation(fab, iterations=1)
    return fg, fab, tie, edge, alpha, dict(belt=list(belt) if belt else None, centre=cx, belt_bottom=belt_bottom(bm, cx)), bm


def belt_bottom(bm, cx):
    """The belt's lower edge round the centre (median over 81 columns), as the page lines other pictures up by."""
    lows = [int(np.where(bm[:, x])[0].max()) for x in range(cx - 40, cx + 41) if bm[:, x].any()]
    return int(np.median(lows)) if lows else None


def split_open(a, fab, key, belt, cx, bm):
    """Jacket / trousers (boolean trousers mask within the cloth). split_parts' watershed runs down one side of
    an open jacket (the inside of the front touches the trousers with no edge between), so the seeds are set
    here: jacket = the buttoned picture's own jacket (same man, same place) away from the opening, and the
    cloth above the waist; trousers = the lit trousers joined to the trousers under the belt, and the legs.
    The watershed settles the shaded band between them (the inside of each front stays jacket where its
    edge is), then the jacket is kept above the trousers in every column."""
    L = ndi.gaussian_filter(a.mean(2).astype(np.float32), 1.0)
    by0, by1 = belt
    seed = np.zeros_like(fab)
    seed[by1 + 4:by1 + 12, cx - 40:cx + 40] = True
    seed &= fab
    ref = np.median(L[seed]) if seed.any() else np.median(L[fab])
    bk = np.asarray(Image.open(SUITS / f"{key}.mask.png"))[..., 0] > 127
    bp = np.asarray(Image.open(SUITS / f"{key}.parts.png").convert("L")) > 127
    jacket_b = bk & ~bp
    rows, cols = np.arange(H)[:, None], np.arange(W)[None, :]
    # (the trousers never reach into the buttoned jacket's place, but in the opening round the centre: where the
    # jacket's hem lies on the trousers, lit cloth runs from one into the other)
    lit = fab & (L > 0.8 * ref) & (~ndi.binary_erosion(jacket_b, iterations=3) | (np.abs(cols - cx) < OPENING * W))
    lit[:by1 + 2] = False
    lab, _ = ndi.label(lit)
    keep = np.unique(lab[seed])
    tr = np.isin(lab, keep[keep > 0])
    js = fab & ((jacket_b & ~ndi.binary_dilation(tr, iterations=30)) | (rows < by0 - 30))
    js &= ~tr
    # the belt runs across the opening only: the cloth in its span (its loops, the shadow just under it) is
    # trousers
    bx = np.where(bm.any(0))[0]
    span = np.zeros_like(fab)
    span[by0 - 14:by1 + 16, bx.min() + 8:bx.max() - 7] = True
    js &= ~span
    # (and the buttoned picture's trousers, clear of its jacket: the legs' shaded sides below the hem)
    trousers_b = bk & bp & ~ndi.binary_dilation(jacket_b, iterations=6)
    ts = (ndi.binary_erosion(tr, iterations=1) | (fab & (rows > sp.BOTTOM)) | (fab & span) | (fab & trousers_b)) & ~js
    v = ndi.gaussian_filter(a.astype(np.float32).max(2) / 255, 1.0)
    _, e = sp.edges(v, fab)
    img = (e * 254).astype(np.uint8)
    img[~fab] = 255
    markers = np.zeros(fab.shape, np.int16)
    markers[js] = 1
    markers[ts] = 2
    out = (ndi.watershed_ift(img, markers) == 2) & fab
    out = column_order(out, fab)
    out = (ndi.gaussian_filter(out.astype(np.float32), 2.0) > 0.5) & fab
    return column_order(sp.fill_slivers(out, fab), fab)


def column_order(tr, cloth):
    """Jacket above trousers in every column (split_parts' rule, but the open jacket is two pieces, one per
    front: every big piece of jacket is kept, only specks inside the trousers are dropped)."""
    jk = cloth & ~tr
    lab, n = ndi.label(jk)
    if n > 1:
        sizes = ndi.sum(jk, lab, range(1, n + 1))
        jk = np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz >= 3000])
    h = cloth.shape[0]
    last = np.where(jk.any(0), h - 1 - np.argmax(jk[::-1], axis=0), -1)
    return cloth & (np.arange(h)[:, None] > last[None, :])


def refine(im, info, ref):
    """The head-top to shoe rule can be thrown by a missing floor shadow (one picture came out 1% too tall):
    the scale and shift (around the first fit) whose figure best matches the buttoned picture of the same
    jacket, leaving out the front between the lapels and the hem, where the open jacket differs."""
    rs = ref.min(2) < 235
    keep = np.ones((H, W), bool)
    keep[int(0.2 * H):int(0.62 * H), W // 2 - 150:W // 2 + 150] = False
    keep[::2] = False  # (every other row is plenty)
    best = None
    for k in np.arange(-0.012, 0.0121, 0.002):
        sc = info["scale"] * (1 + k)
        nw, nh = round(im.size[0] * sc), round(im.size[1] * sc)
        a2 = np.asarray(im.resize((nw, nh), Image.BILINEAR)).min(2) < 235
        # (the figure's middle stays put as the scale changes: P = C + (1 + k) * (P0 - C))
        cx0 = W / 2 - (1 + k) * (W / 2 - info["dx"])
        cy0 = H / 2 - (1 + k) * (H / 2 - info["dy"])
        for dy in range(-6, 7):
            for dx in range(-4, 5):
                ox, oy = int(round(cx0)) + dx, int(round(cy0)) + dy
                c = np.zeros((H, W), bool)
                y0, x0 = max(0, oy), max(0, ox)
                y1, x1 = min(H, oy + nh), min(W, ox + nw)
                c[y0:y1, x0:x1] = a2[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
                iou = (c & rs & keep).sum() / max(1, ((c | rs) & keep).sum())
                if best is None or iou > best[0]:
                    best = (iou, sc, ox, oy)
    iou, sc, ox, oy = best
    nw, nh = round(im.size[0] * sc), round(im.size[1] * sc)
    canvas = Image.new("RGB", (W, H), (255, 255, 255))
    canvas.paste(im.resize((nw, nh), Image.LANCZOS), (ox, oy))
    return canvas, dict(scale=round(float(sc), 4), dx=int(ox), dy=int(oy), match=round(float(iou), 4))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--only", default="", help="comma-separated keys to (re)process")
    args = ap.parse_args()
    src = pathlib.Path(args.folder)
    files = {p.stem[len(PREFIX):]: p for p in sorted(src.rglob(f"{PREFIX}*"))
             if p.suffix.lower() in pm.EXTS and not p.name.startswith(".")}
    if not files:
        sys.exit(f"No {PREFIX}<key> pictures in {src}")
    m = Image.open(SUITS / f"{pm.MASTER}.webp").convert("RGBA")
    bg = Image.new("RGB", m.size, "white")
    bg.paste(m, mask=m.split()[3])
    master = np.asarray(bg)
    OUT.mkdir(parents=True, exist_ok=True)
    rp = OUT / "report.json"
    report = json.loads(rp.read_text()) if rp.exists() else {}
    only = set(k for k in args.only.split(",") if k)
    for key, path in files.items():
        if only and key not in only:
            continue
        raw_im = pm.load(path)
        _, info = pm.align_to(master, raw_im)
        b = Image.open(SUITS / f"{key}.webp").convert("RGBA")
        bb = Image.new("RGB", b.size, "white")
        bb.paste(b, mask=b.split()[3])
        aligned, info = refine(raw_im, info, np.asarray(bb))
        a = np.asarray(aligned)
        info["overlap"] = {n: round(pm.overlap(master, a, y0, y1), 3)
                           for n, (y0, y1) in dict(head=(0, .14), hands=(.5, .62), legs=(.62, .9), shoes=(.92, 1.0)).items()}
        fg, fab, tie, edge, alpha, extra, bm = masks(a)
        info.update(extra)
        Image.fromarray(np.dstack([a, alpha]), "RGBA").save(OUT / f"{key}.webp", quality=88, method=6)
        mk = np.dstack([fab * 255, tie * 255, edge * 255, np.full(fab.shape, 255)]).astype(np.uint8)
        Image.fromarray(mk, "RGBA").save(OUT / f"{key}.mask.png", optimize=True)
        tr = split_open(a, fab, key, extra["belt"], extra["centre"], bm)
        soft = np.clip(ndi.gaussian_filter(tr.astype(np.float32), 0.7), 0, 1)
        Image.fromarray((soft * 255).round().astype(np.uint8), "L").save(OUT / f"{key}.parts.png", optimize=True)
        info["cloth_px"] = int(fab.sum())
        info["trousers_share"] = round(float(tr.sum() / max(1, fab.sum())), 3)
        report[key] = info
        print(f"{key:26s} scale {info['scale']:.3f} d=({info['dx']},{info['dy']}) overlap {info['overlap']} "
              f"belt {extra['belt']} trousers {info['trousers_share']:.1%}")
    # the no-jacket pictures' belt, measured the same way (the side adjusters' band is lined up with this one): the
    # open pictures' trousers were drawn with a higher rise, their belt some 30 px higher
    ref = ROOT / "src" / "assets" / "views" / "front_trousers__regular_none_no"
    if ref.with_suffix(".webp").exists():
        r = Image.open(ref.with_suffix(".webp")).convert("RGBA")
        rb = Image.new("RGB", r.size, "white")
        rb.paste(r, mask=r.split()[3])
        ra = np.asarray(rb)
        rt = np.asarray(Image.open(f"{ref}.mask.png"))[..., 1] > 127
        rcx = int(np.median(np.nonzero(rt)[1]))
        rfg, _ = pv.silhouette(ra)
        _, rbm = belt_of(ra.max(2) / 255, rfg, rcx)
        report["_views_belt_bottom"] = belt_bottom(rbm, rcx)
    rp.write_text(json.dumps(dict(sorted(report.items())), indent=1))
    print(f"\n{len(only) if only else len(files)} open pictures written to {OUT}")


if __name__ == "__main__":
    main()
