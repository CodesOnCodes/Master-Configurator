"""Turn the generated on-model jacket images into web assets.

Input : a folder of images named <style>_<buttons>_<lapel>_<width>.(png|jpg|jpeg|webp)
        e.g. single_2_notch_standard.png.  The master (single_2_notch_standard) is the alignment reference.
Output: into src/assets/suits/
          <key>.webp       the man + suit on a transparent background (1024x1536)
          <key>.mask.png   R = suit cloth (jacket + trousers), G = red tie, B = edge-ring flag, A = 255
          report.json      alignment results per image

Usage:  python3 -I tools/process_model.py "<folder>" [--out src/assets/suits]

Why a mask?  The browser recolours only the cloth. Hair, skin, shirt, shoes and buttons stay untouched.
"""
import sys, json, argparse, pathlib
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

W, H = 1024, 1536
MASTER = "single_2_notch_standard"
EXTS = (".png", ".jpg", ".jpeg", ".webp")


def load(path):
    return Image.open(path).convert("RGB")


def figure_box(rgb):
    """bounding box of everything that is not near-white"""
    nonwhite = rgb.min(axis=2) < 235
    ys, xs = np.where(nonwhite)
    return xs.min(), xs.max(), ys.min(), ys.max()


def foot_center(rgb):
    """x-centre of the shoes (bottom 7% of the figure) - stable whatever the jacket looks like"""
    h = rgb.shape[0]
    nonwhite = rgb[int(h * 0.93):].min(axis=2) < 235
    xs = np.where(nonwhite.any(axis=0))[0]
    return (xs.min() + xs.max()) / 2.0


def align_to(ref_rgb, im):
    """scale by head-top -> shoe-bottom height, then shift so the shoes line up with the reference"""
    a = np.asarray(im)
    _, _, rt, rb = figure_box(ref_rgb)
    _, _, t, b = figure_box(a)
    scale = (rb - rt) / float(b - t)
    nw, nh = round(im.size[0] * scale), round(im.size[1] * scale)
    im2 = im.resize((nw, nh), Image.LANCZOS)
    a2 = np.asarray(im2)
    _, _, t2, _ = figure_box(a2)
    dy = int(round(rt - t2))
    dx = int(round(foot_center(ref_rgb) - foot_center(a2)))
    canvas = Image.new("RGB", (W, H), (255, 255, 255))
    # paste with offset (negative offsets are cropped by PIL)
    canvas.paste(im2, (dx, dy))
    return canvas, dict(scale=round(scale, 4), dx=dx, dy=dy)


def overlap(a, b, y0, y1):
    ra, rb = a[int(y0 * H):int(y1 * H)], b[int(y0 * H):int(y1 * H)]
    sa, sb = ra.min(axis=2) < 235, rb.min(axis=2) < 235
    return float((sa & sb).sum() / max(1, (sa | sb).sum()))


def masks(rgb):
    """returns fg (bool), fabric (bool), tie (bool), edge (bool), alpha (uint8)"""
    rgb = rgb.astype(np.int16)
    h, w, _ = rgb.shape
    yy = (np.arange(h)[:, None] / h) * np.ones((1, w))
    xx = np.ones((h, 1)) * (np.arange(w)[None, :] / w)

    # ---- background: near-white connected to the border
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    bg = np.median(border, axis=0)
    dist = np.abs(rgb - bg).max(axis=2)
    near = dist < 14
    lab, _ = ndi.label(near)
    edge_labels = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgmask = np.isin(lab, list(edge_labels))
    bgmask = ndi.binary_opening(bgmask, iterations=1) | (bgmask & ~ndi.binary_dilation(~bgmask, iterations=2))
    fg = ndi.binary_fill_holes(~bgmask)

    ring = fg & ndi.binary_dilation(~fg, iterations=2)
    alpha = np.where(fg, 255, 0).astype(np.float32)
    alpha[ring] = np.clip(dist[ring] / 40.0, 0.35, 1.0) * 255
    alpha = np.asarray(Image.fromarray(alpha.astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)))

    # ---- colour features
    r, g, b = [rgb[..., i].astype(np.float32) for i in range(3)]
    mx, mn = np.maximum.reduce([r, g, b]), np.minimum.reduce([r, g, b])
    v = mx / 255.0
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)

    # ---- tie: strongly red
    redness = r - np.maximum(g, b)
    # the tie is far more saturated than skin (s ~0.9 vs ~0.5) and sits in the middle of the chest
    tie_zone = (xx > 0.36) & (xx < 0.66) & (yy > 0.15) & (yy < 0.56)
    tie = fg & tie_zone & (redness > 60) & (r > 100) & (s > 0.62)
    tie = ndi.binary_closing(tie, iterations=2)
    lab, n = ndi.label(tie)
    if n:  # keep the big connected piece(s) only
        sizes = ndi.sum(tie, lab, range(1, n + 1))
        tie = np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz > 400])
    tie = ndi.binary_fill_holes(tie)
    # the tie's antialiased edge is still reddish: take it in, so no dark-red outline is left when it is recoloured
    tie |= ndi.binary_dilation(tie, iterations=3) & fg & tie_zone & (redness > 14) & (s > 0.25)

    # ---- shirt (collar, cuffs): bright and neutral. Grown a bit to catch its shaded edge.
    shirt = fg & (v >= 0.78) & (s < 0.14)
    shirt = ndi.binary_closing(shirt, iterations=2)
    # shaded shirt next to the tie / collar is grey like the jacket: accept it only if it
    # touches the bright shirt core, in the neck box
    # (only within a few pixels of the bright core, so lit jacket cloth next to the collar is not swallowed)
    box = (xx > 0.36) & (xx < 0.68) & (yy > 0.12) & (yy < 0.36)
    cand = fg & box & (v >= 0.60) & (s < 0.16)
    near_core = ndi.binary_dilation(shirt, iterations=3)
    shirt |= cand & near_core
    shirt = ndi.binary_dilation(shirt, iterations=1)

    # ---- cloth: neutral, mid-dark
    fabric = fg & (s < 0.2) & (v > 0.05) & (v < 0.80) & ~shirt & ~tie
    # no cloth in the head zone (hair, face) and no dark pixels in the shoe zone
    dark = fg & (yy > 0.90) & (v < 0.22)
    dl, dn = ndi.label(dark)
    if dn:
        dsz = ndi.sum(dark, dl, range(1, dn + 1))
        dark = np.isin(dl, [i + 1 for i, sz in enumerate(dsz) if sz > 2500])  # shoes are big; hem creases are not
    # glossy shoes have bright reflections: close the gaps and fill holes so the whole shoe is excluded
    dark = ndi.binary_fill_holes(ndi.binary_closing(dark, iterations=8))
    shoes = ndi.binary_dilation(dark, iterations=3)
    # below ~94% of the height there is only shoe, sole and floor shadow, never cloth
    fabric &= (yy < 0.94)
    fabric &= ~(yy < 0.145)
    fabric &= ~shoes
    # fill small dark gaps inside the cloth (deep folds, buttons) but never into shirt/tie/skin
    closed = ndi.binary_closing(fabric, iterations=3)
    fabric = closed & fg & ~shirt & ~tie & ~(yy < 0.145) & ~shoes & (s < 0.30) & (yy < 0.94)
    fabric = ndi.binary_opening(fabric, iterations=1)
    # keep large components only (drops stray specks of hair/skin shadow)
    lab, n = ndi.label(fabric)
    if n:
        sizes = ndi.sum(fabric, lab, range(1, n + 1))
        keep = [i + 1 for i, sz in enumerate(sizes) if sz > 1500]
        fabric = np.isin(lab, keep)

    # soft edge ring of the cloth: flagged so the browser does not brighten it
    near_cloth = ndi.binary_dilation(fabric, iterations=3)
    neck_box = (xx > 0.36) & (xx < 0.68) & (yy < 0.45)
    fabric |= ring & near_cloth & (~shirt | (~neck_box & (yy > 0.12) & (yy < 0.45))) & ~tie & ~(yy < 0.145) & ~shoes & (s < 0.3) & (yy < 0.94)
    fabric = trim_hems(rgb, fabric, fg)
    edge = ring & ndi.binary_dilation(fabric, iterations=1)
    return fg, fabric, tie, edge, alpha


def trim_hems(rgb, fabric, fg, start=0.86, stop=0.96):
    """The trousers end at the hem (or the cuff's lower edge). Per column of each leg, the cloth runs down from
    `start` (a fraction of the height) and on through even, neutral grey of the same shade (the cuff's lower
    fold, which is darker than the rest and is often missed), and stops at the first break; below it there is
    only shoe, the backdrop showing behind the ankle and the floor. Within each leg the hem is held to a few px
    of the leg's own median hem, so a shoe's grey shoulder or that backdrop gap never takes the cloth colour."""
    h, w = fabric.shape
    v = rgb.max(2).astype(np.float32) / 255
    mn = rgb.min(2).astype(np.float32) / 255
    s = np.where(v > 0, (v - mn) / np.maximum(v, 1e-3), 0)
    y0, y1 = int(h * start), int(h * stop)
    legs = ndi.binary_closing(fabric[y0 - 3:y0 + 4].any(0), structure=np.ones(5, bool))
    end = np.full(w, -1)
    for x in np.where(legs)[0]:
        y = y0
        while y + 1 < y1 and fabric[y + 1, x]:
            y += 1
        while (y + 1 < y1 and fg[y + 1, x] and s[y + 1, x] < 0.12 and 0.2 <= v[y + 1, x] <= 0.6
               and abs(v[y + 1, x] - v[y, x]) < 0.06):
            y += 1
        end[x] = y
    lab, n = ndi.label(legs)
    for i in range(1, n + 1):
        xs = np.where(lab == i)[0]
        hem = int(np.median(end[xs]))
        end[xs] = np.minimum(end[xs], hem + 5)
        # a cuff stands a little proud of the leg: the columns just beside it take the nearest column's hem
        for side, x in ((-1, xs.min()), (1, xs.max())):
            for k in range(1, 7):
                if 0 <= x + side * k < w and end[x + side * k] < 0:
                    end[x + side * k] = end[x]
    out = fabric.copy()
    rows = np.arange(h)[:, None]
    ext = (rows >= y0) & (rows <= end[None, :])
    out[y0:] = (fabric | (ext & fg & (s < 0.12) & (v >= 0.2) & (v <= 0.6)))[y0:] & ext[y0:]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--out", default=str(pathlib.Path(__file__).resolve().parent.parent / "src" / "assets" / "suits"))
    ap.add_argument("--only", default="", help="comma-separated keys to (re)process")
    ap.add_argument("--clean", action="store_true", help="delete old assets in the output folder first")
    args = ap.parse_args()
    src = pathlib.Path(args.folder)
    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    if args.clean:
        for p in list(out.glob("*.webp")) + list(out.glob("*.mask.png")):
            p.unlink()

    files = {}
    for p in sorted(src.rglob("*")):
        if p.suffix.lower() in EXTS and not p.name.startswith("."):
            files[p.stem] = p
    if MASTER not in files:
        sys.exit(f"The master '{MASTER}' is missing from {src}")

    master_im = load(files[MASTER]).resize((W, H), Image.LANCZOS)
    master = np.asarray(master_im)
    rp = out.parent / "suits_report.json"  # keep the other variants' entries when only some are (re)processed
    report = json.loads(rp.read_text()) if rp.exists() and not args.clean else {}
    only = set(k for k in args.only.split(',') if k)
    for key, path in files.items():
        if only and key not in only:
            continue
        im = load(path)
        if key == MASTER:
            aligned, info = master_im, dict(scale=1.0, dx=0, dy=0)
        else:
            aligned, info = align_to(master, im)
        a = np.asarray(aligned)
        info["overlap"] = {n: round(overlap(master, a, y0, y1), 3)
                           for n, (y0, y1) in dict(head=(0, .14), hands=(.5, .62), legs=(.62, .9), shoes=(.92, 1.0)).items()}
        fg, fabric, tie, edge, alpha = masks(a)
        Image.fromarray(np.dstack([a, alpha]), "RGBA").save(out / f"{key}.webp", quality=88, method=6)
        m = np.dstack([fabric * 255, tie * 255, edge * 255, np.full(fabric.shape, 255)]).astype(np.uint8)
        Image.fromarray(m, "RGBA").save(out / f"{key}.mask.png", optimize=True)
        info["cloth_px"] = int(fabric.sum()); info["tie_px"] = int(tie.sum())
        report[key] = info
        print(f"{key:28s} scale {info['scale']:.3f} d=({info['dx']},{info['dy']}) overlap {info['overlap']} cloth {info['cloth_px']} tie {info['tie_px']}")
    rp.write_text(json.dumps(dict(sorted(report.items())), indent=1))
    print(f"\n{len(only) if only else len(files)} variants written to {out}")


if __name__ == "__main__":
    main()
