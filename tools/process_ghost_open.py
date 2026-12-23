"""The jacket worn open, as a ghost-mannequin product photo (the garment view's "Open").

Input : a folder with the owner's `jacket_open__<key>.png` (30 keys: single 1/2/3, double 4/6 x notch / peak x
        slim / standard / wide; no shawl), jacket on the left, trousers on the right, white background, the same
        layout as the buttoned ghost pictures.
Output: into src/assets/ghost/open/
          <key>.webp, <key>.mask.png  as the ghost set's (1600x900; R cloth, G the inside lining, B outline flag;
                                     R + G = 255 where they meet), lined up with the buttoned ghost picture
          report.json                 alignment (scale, shift, silhouette match) and lining size per picture

Alignment: process_ghost's (garments' height, top and centre against the ghost master), then a small search of
scale and shift for the best match of the TROUSERS' silhouette with the buttoned picture of the same key (the
trousers are the same garment; the jacket's outline changes when it is worn open).

Usage:  npm run ghost-open -- "<folder>"   [--only key1,key2]
Then:   npm run buttons -- --only ghost_open
"""
import sys, json, argparse, pathlib
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import process_ghost as pg  # noqa: E402

ROOT = pg.ROOT
GHOST = ROOT / "src" / "assets" / "ghost"
OUT = GHOST / "open"
PREFIX = "jacket_open__"


def flat(path):
    """A transparent picture on white (the buttoned ghost pictures are stored cut out)."""
    im = Image.open(path).convert("RGBA")
    bg = Image.new("RGB", im.size, (255, 255, 255))
    bg.paste(im, mask=im.split()[3])
    return np.asarray(bg)


def refine(raw, info, ref, split):
    """Scale and shift round process_ghost's alignment, for the trousers' best silhouette match with `ref`."""
    want = pg.nonwhite(ref)[:, split:]
    base = info["scale"]
    best = (-1.0, 0.0, info["dx"], info["dy"])
    for k in np.arange(-0.012, 0.0121, 0.004):
        s = base * (1 + k)
        # (the garments' middle stays put as the scale changes)
        cx = pg.W / 2 - (1 + k) * (pg.W / 2 - info["dx"])
        cy = pg.H / 2 - (1 + k) * (pg.H / 2 - info["dy"])
        x0, y0 = int(round(cx)), int(round(cy))
        sil = pg.nonwhite(np.asarray(pg.place(raw, s, x0, y0)))
        for dy in range(-6, 7, 1):
            for dx in range(-6, 7, 1):
                moved = np.roll(sil, (dy, dx), (0, 1))[:, split:]
                score = float((moved & want).sum() / max(1, (moved | want).sum()))
                if score > best[0]:
                    best = (score, k, x0 + dx, y0 + dy)
    score, k, dx, dy = best
    info = dict(scale=round(base * (1 + k), 4), dx=int(dx), dy=int(dy))
    return pg.place(raw, info["scale"], info["dx"], info["dy"]), info, round(score, 3)


def close_lining(a, cloth, lining, split):
    """The satin's lit folds near the hem are lighter than the dark the lining is found by, and cut bands out of it:
    gaps up to 160 rows tall between lining above and below are lining too (the lit satin round an inside pocket), where the picture is darker than the
    cloth (the fronts' facings and lapels are lighter, about 0.4 and up). Sets process_ghost's soft outline again."""
    v = ndi.gaussian_filter(a.max(2) / 255.0, 1.0)
    jacket = np.zeros(lining.shape, bool)
    jacket[:, :split] = True
    bridge = ndi.binary_closing(lining, structure=np.ones((161, 1), bool)) & ~lining
    # (an inside pocket's welt, a light line a few rows tall, is evened out first: a vertical grey opening)
    add = bridge & jacket & (cloth | lining) & (ndi.grey_opening(v, size=(9, 1)) < 0.36)
    # (only pieces that touch the lining on both sides of the gap: never a strip of a front's facing)
    lab, n = ndi.label(add)
    keep = np.zeros_like(add)
    for i, sl in enumerate(ndi.find_objects(lab)):
        comp = lab == i + 1
        ys = np.where(comp.any(axis=1))[0]
        above = lining[max(0, ys[0] - 2):ys[0], :][:, comp[ys[0]]].any() if ys[0] >= 2 else False
        below = lining[ys[-1] + 1:ys[-1] + 3, :][:, comp[ys[-1]]].any()
        if above and below:
            keep |= comp
    lining = lining | keep
    # the inside of a front beside its inside pocket can lie past the band the lining is looked for in: each row's
    # lining runs on sideways from its own edge through the dark satin (darker than 0.26), at most 40 px (further, or
    # lighter, and it ran into the fronts' shadowed facings in streaks; trimming the facing's shadowed turn back to
    # the crease, peeling light facing off the edges and smoothing the edges over rows were tried and dropped: each
    # left steps or blocks along the opening)
    dark = (v < 0.26) & (cloth | lining) & jacket
    for y in np.where(lining.any(axis=1))[0]:
        xs = np.where(lining[y])[0]
        for start, step in ((xs[-1], 1), (xs[0], -1)):
            x = start + step
            while 0 <= x < split and dark[y, x] and abs(x - start) <= 40:
                x += step
            if 0 <= x < split and not dark[y, x] and abs(x - start) <= 40:
                lo, hi = sorted((start, x - step))
                lining[y, lo:hi + 1] = True
    # beside the inside pocket (on the right front in every picture, 25-48% of the height) the satin is a little
    # lighter (up to 0.31) between the welt and the facing: there each row's right end runs on through it, at most
    # 30 px (finding the pocket by its label failed: some labels are as grey as the satin). The facing's shadowed
    # turn may take the lining there, a thin strip that reads as piping, rather than bars of cloth beside the welt.
    H = v.shape[0]
    sat = (v < 0.31) & (cloth | lining) & jacket
    for y in range(int(0.25 * H), int(0.48 * H)):
        xs = np.where(lining[y, :split])[0]
        if not len(xs):
            continue
        start = xs[-1]
        x = start + 1
        while x < split and sat[y, x] and x - start <= 30:
            x += 1
        if x < split and not sat[y, x] and x - start <= 30:
            lining[y, start:x] = True
    lining = ndi.binary_opening(lining, structure=np.ones((5, 1), bool)) | (lining & ~ndi.binary_dilation(~lining, iterations=1))
    lining = ndi.binary_fill_holes(lining) & (cloth | lining)
    # lining as light as the facing (0.40 and up) and joined to the cloth is the facing (blocks at the neck); the
    # inside pocket's light label is ringed by dark lining and stays
    light = lining & (v >= 0.40)
    lab, n = ndi.label(light)
    if n:
        near = np.unique(lab[ndi.binary_dilation(cloth & ~lining, iterations=1) & light])
        # (at the neck only: lower down, an inside pocket's lit welt touches the facing too)
        tops = [sl[0].stop for sl in ndi.find_objects(lab)]
        near = [i for i in near if i > 0 and tops[i - 1] < 0.28 * v.shape[0]]
        face = np.isin(lab, near)
        lining &= ~face
        cloth |= face
    cloth = cloth & ~lining
    pg.masks.lining_soft = np.clip(ndi.gaussian_filter(lining.astype(np.float32), 0.9), 0, 1)
    return cloth, lining


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--only", default="", help="comma-separated keys to (re)process")
    args = ap.parse_args()
    src = pathlib.Path(args.folder)
    files = {p.stem[len(PREFIX):]: p for p in sorted(src.rglob(f"{PREFIX}*")) if p.suffix.lower() in pg.EXTS}
    if not files:
        sys.exit(f"No {PREFIX}<key> pictures in {src}")
    OUT.mkdir(parents=True, exist_ok=True)
    greport = json.loads((GHOST.parent / "ghost_report.json").read_text())
    split = greport["split"]
    master = flat(GHOST / f"{pg.MASTER}.webp")
    rp = OUT / "report.json"
    report = json.loads(rp.read_text()) if rp.exists() else {}
    only = set(k for k in args.only.split(",") if k)
    for key, path in files.items():
        if only and key not in only:
            continue
        ref = flat(GHOST / f"{key}.webp") if (GHOST / f"{key}.webp").exists() else master
        raw = pg.load(path)
        aligned, info = pg.align_to(master, raw)
        aligned, info, tmatch = refine(raw, info, ref, split)
        a = np.asarray(aligned)
        info["trousers_match"] = tmatch
        info["jacket_overlap"] = pg.iou(ref, a, 0, split)
        info["split_clear"] = bool(pg.nonwhite(a)[:, split - 6:split + 6].sum() == 0)
        cloth, lining, edge, alpha = pg.masks(a, split, centre_frac=0.3)
        cloth, lining = close_lining(a, cloth, lining, split)
        rgb = pg.unblend_white(a, alpha)
        Image.fromarray(np.dstack([rgb, alpha]), "RGBA").save(OUT / f"{key}.webp", quality=90, method=6)
        soft = pg.masks.lining_soft * (cloth | lining)
        g = np.where(lining, 255, np.round(soft * 255))
        rch = np.where(cloth, 255 - g, 0)
        g = np.where(cloth | lining, g, 0)
        m = np.dstack([rch, g, edge * 255, np.full(cloth.shape, 255)]).astype(np.uint8)
        Image.fromarray(m, "RGBA").save(OUT / f"{key}.mask.png", optimize=True)
        info["cloth_px"], info["lining_px"] = int(cloth.sum()), int(lining.sum())
        report[key] = info
        warn = "" if info["split_clear"] else "   <-- garments cross the split line"
        print(f"{key:26s} scale {info['scale']:.4f} d=({info['dx']},{info['dy']}) trousers {tmatch} "
              f"jacket {info['jacket_overlap']} lining {info['lining_px']}{warn}", flush=True)
    rp.write_text(json.dumps(dict(sorted(report.items())), indent=1))
    print(f"\n{len(report)} open ghost pictures in {OUT}")


if __name__ == "__main__":
    main()
