"""Turn the owner's waistcoat pictures into web assets: on the model (front and back) and in "The garment" view.

Input : a folder with the owner's images (docs: AGENTS.md, Waistcoat), named
          model_front_vest__<style>_<buttons>_<lapel>_<bottom>   the model in waistcoat and trousers, no jacket
          model_back_vest__master                                the same from behind
          vest_front__<style>_<buttons>_<lapel>_<bottom>         the waistcoat alone (ghost mannequin)
          vest_back__master                                      the same from behind
        style = single | double, buttons = 4 | 5 | 6 (double: 6), lapel = none | notch | peak,
        bottom = pointed | straight (straight only without a lapel): the order options' ids in src/config.js.
Output:
  src/assets/views/front_vest__<key>, back_vest    (.webp 1024x1536, .mask.png, .parts.png; lined up with the front
        jacket master, as every view picture). Front mask: R cloth (waistcoat + trousers), G tie, B outline;
        parts 0 = waistcoat (cut from the jacket's cloth), 255 = trousers. Back mask: R trousers, G the
        waistcoat's satin back (painted in the lining's colour), B outline; the buckle keeps its metal.
        Their alignment goes into views/report.json, their head and hands fit into views/fit.json and
        people/back/fit.json (for the other models).
  src/assets/ghost/vest/front__<key>, back          (.webp 1600x900 + .mask.png: R cloth, G lining (inside the
        neck; the whole back), B outline; report.json). Sized against the ghost jacket as the waistcoat is against
        the jacket on the model, so the three garments hang together at one scale in the garment view.

Usage:  npm run vests -- "<folder>"        then  npm run buttons
Needs the view pictures (npm run views) and the ghost set (npm run ghost) first. Python 3, numpy, scipy, Pillow.
"""
import sys, json, argparse, pathlib, re
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import process_model as pm  # noqa: E402
import process_people as pp  # noqa: E402
import process_views as pv  # noqa: E402
import split_parts as sp  # noqa: E402
import process_ghost as G  # noqa: E402
import process_back_people as pbp  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
VIEWS = ROOT / "src" / "assets" / "views"
GOUT = ROOT / "src" / "assets" / "ghost" / "vest"
W, H = pm.W, pm.H
GHOST_MASTER = "vest_front__single_4_none_pointed"  # the others are lined up with it
LEAK_V = 150  # shirt shading is lighter than any waistcoat cloth or satin (about 170 against 60-130)


def view(key):
    a = np.asarray(Image.open(VIEWS / f"{key}.webp").convert("RGBA"))
    m = np.asarray(Image.open(VIEWS / f"{key}.mask.png"))
    return a, m


def leaks(a, fabric, fg):
    """The shirt's grey shading beside the waistcoat (under the arms) that the cloth mask took: light pieces
    of 'cloth' that touch the white shirt."""
    v = ndi.gaussian_filter(a.max(2).astype(np.float32), 1.5)
    light = fabric & (v > LEAK_V)
    shirt = fg & ~fabric & (a.min(2) > 150)
    lab, n = ndi.label(light)
    if not n:
        return light
    touch = np.unique(lab[ndi.binary_dilation(shirt, iterations=2) & light])
    sizes = ndi.sum(light, lab, range(1, n + 1))
    return np.isin(lab, [t for t in touch if t and sizes[t - 1] >= 40])


def keep_big(m, min_px=2000):
    lab, n = ndi.label(m)
    if not n:
        return m
    sizes = ndi.sum(m, lab, range(1, n + 1))
    return np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= min_px])


def clip_to(tr, ref_cloth, pad=4):
    """Trousers no wider, row by row, than the same trousers in the no-jacket picture (same man, same pose):
    the shirt's shading beside the hips is not cloth. Rows above that picture's trousers use its top row."""
    rows = np.where(ref_cloth.sum(1) > 100)[0]  # (above them only the belt loops)
    lo = np.full(H, -1)
    hi = np.full(H, -1)
    for y in range(rows[0], H):
        xs = np.where(ref_cloth[y])[0]
        if not len(xs):
            continue
        lo[y], hi[y] = xs.min() - pad, xs.max() + pad
    lo[:rows[0]], hi[:rows[0]] = lo[rows[0]], hi[rows[0]]
    xx = np.arange(W)[None, :]
    inside = (xx >= lo[:, None]) & (xx <= hi[:, None]) & (lo[:, None] >= 0)
    return tr & inside


def model_masks(a, side):
    _, fabric, tie, _, _ = pm.masks(a)
    fg, alpha = pv.silhouette(a)
    fabric &= fg
    tie &= fg
    v = a.max(2)
    # small dark holes inside the cloth (where the legs meet, a deep crease) are its own shadow
    holes = ndi.binary_fill_holes(fabric) & ~fabric & fg
    lab, n = ndi.label(holes)
    if n:
        sizes = ndi.sum(holes, lab, range(1, n + 1))
        fabric |= np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s < 400]) & (v < 80)
    fabric &= ~leaks(a, fabric, fg)
    fabric = keep_big(fabric)
    yy = np.arange(H)[:, None]
    if side == "front":
        sp.TOP, sp.BOTTOM = 600, 860  # the waistcoat's points reach about row 780
        tr = sp.split(a, fabric)
        ref = view("front_trousers__regular_none_no")[1][..., 0] > 127
    else:
        tie[:] = False
        vs = ndi.gaussian_filter(v.astype(np.float32) / 255, 1.0)
        _, e = sp.edges(vs, fabric)
        img = (e * 254).astype(np.uint8)
        img[~fabric] = 255
        seeds = np.zeros(fabric.shape, np.int16)
        seeds[fabric & (yy < 600)] = 1
        seeds[fabric & (yy > 820)] = 2
        tr = (ndi.watershed_ift(img, seeds) == 2) & fabric
        tr = (ndi.gaussian_filter(tr.astype(np.float32), 2.0) > 0.5) & fabric
        tr = sp.column_order(sp.fill_slivers(tr, fabric), fabric)
        ref = view("back_trousers__regular_no_jetted")[1][..., 0] > 127
    # (what the clip takes off the trousers is the shirt's shading: it is not the waistcoat either)
    vest = fabric & ~tr & (yy < int(H * 0.62))
    # below the trousers' waistband the waistcoat (its hem, its points) hangs straight: no wider than it is
    # just above (the shirt's shading beside the hips joined it there)
    top = int(np.where(ref.sum(1) > 100)[0][0])
    xs = np.where(vest[top - 12])[0]
    xx = np.arange(W)[None, :]
    vest = keep_big(vest & ((yy < top) | ((xx >= xs.min() - 3) & (xx <= xs.max() + 3))))
    tr = clip_to(tr, ref)
    tr = keep_big(tr)
    ring = fg & ndi.binary_dilation(~fg, iterations=2)
    if side == "front":
        cloth, g = vest | tr, tie
    else:
        # the satin back is lining; the buckle's metal (lighter than any satin) keeps its own colour
        buckle = vest & (ndi.gaussian_filter(v.astype(np.float32), 1.0) > 140)
        buckle = ndi.binary_dilation(buckle, iterations=1) & vest
        cloth, g = tr, vest & ~buckle
    edge = ring & ndi.binary_dilation(cloth | g, iterations=1)
    parts = np.where(tr, 255, 0).astype(np.uint8)
    return alpha, cloth, g, edge, parts, dict(vest_px=int(vest.sum()), trousers_px=int(tr.sum()))


def save_view(key, a, alpha, cloth, g, edge, parts):
    Image.fromarray(np.dstack([a, alpha]), "RGBA").save(VIEWS / f"{key}.webp", quality=88, method=6)
    m = np.dstack([cloth * 255, g * 255, edge * 255, np.full(cloth.shape, 255)]).astype(np.uint8)
    Image.fromarray(m, "RGBA").save(VIEWS / f"{key}.mask.png", optimize=True)
    Image.fromarray(parts, "L").save(VIEWS / f"{key}.parts.png", optimize=True)


def bbox(m):
    ys, xs = np.where(m)
    return xs.min(), xs.max(), ys.min(), ys.max()


def on_model(files):
    ref = pv.reference()
    report = json.loads((VIEWS / "report.json").read_text())
    done = []
    for stem, path in files.items():
        mt = re.fullmatch(r"model_front_vest__(\w+)", stem)
        if mt:
            key, side, base = f"front_vest__{mt.group(1)}", "front", "front_trousers__regular_none_no"
        elif stem == "model_back_vest__master":
            key, side, base = "back_vest", "back", "back_trousers__regular_no_jetted"
        else:
            continue
        im, info = pm.align_to(ref, pm.load(path))
        a, fx, fy, sc = pv.refine(pp.flatten(view(base)[0]), np.asarray(im))
        info.update(dx=info["dx"] + fx, dy=info["dy"] + fy, shoes_head_match=sc, source=stem)
        alpha, cloth, g, edge, parts, more = model_masks(a, side)
        save_view(key, a, alpha, cloth, g, edge, parts)
        info.update(more)
        report[key] = {k: (float(v) if isinstance(v, np.floating) else v) for k, v in info.items()}
        warn = "  <- head or shoes do not line up: check this image" if sc < 0.85 else ""
        print(f"{key:36s} scale {info['scale']:.3f} d=({info['dx']},{info['dy']}) match {sc} "
              f"waistcoat {more['vest_px']} trousers {more['trousers_px']}{warn}")
        done.append(key)
    (VIEWS / "report.json").write_text(json.dumps(report, indent=1))
    fronts = [k for k in done if k.startswith("front_")]
    if fronts:
        fit = json.loads((VIEWS / "fit.json").read_text())
        fit.update(pv.fits(fronts))
        (VIEWS / "fit.json").write_text(json.dumps(fit))
    back_fit = ROOT / "src" / "assets" / "people" / "back" / "fit.json"
    if "back_vest" in done and back_fit.exists():
        ma, mm = pbp.load_view(pbp.MASTER)
        fit = json.loads(back_fit.read_text())
        fit.update(pbp.fits(pbp.skin_hair(ma, mm), pbp.boxes(ma, mm)))
        back_fit.write_text(json.dumps(fit))
    return done


def ghost_frame():
    """Where the waistcoat goes in the 1600x900 garment picture: as tall, and as far below the collar, against
    the ghost jacket as the waistcoat is against the jacket on the model."""
    sm = np.asarray(Image.open(ROOT / "src" / "assets" / "suits" / f"{pm.MASTER}.mask.png"))
    sparts = np.asarray(Image.open(ROOT / "src" / "assets" / "suits" / f"{pm.MASTER}.parts.png"))
    _, _, jt, jb = bbox((sm[..., 0] > 127) & (sparts < 128))
    vm = np.asarray(Image.open(VIEWS / "front_vest__single_4_none_pointed.mask.png"))
    vparts = np.asarray(Image.open(VIEWS / "front_vest__single_4_none_pointed.parts.png"))
    vl, vr, vt, vb = bbox((vm[..., 0] > 127) & (vparts < 128))
    ga = np.asarray(Image.open(ROOT / "src" / "assets" / "ghost" / f"{pm.MASTER}.webp").convert("RGBA"))
    split = json.loads((ROOT / "src" / "assets" / "ghost_report.json").read_text())["split"]
    _, _, gt, gb = bbox(ga[:, :split, 3] > 128)
    k = (gb - gt) / float(jb - jt)  # ghost px per model px
    return dict(top=round(gt + (vt - jt) * k), width=round((vr - vl) * k), cx=G.W // 2)


def ghost_place(im, frame):
    """Scale by the waistcoat's width (its height differs: pointed or straight), top and centre to the frame."""
    a = np.asarray(im)
    l, r, t, b = G.box(a)
    scale = frame["width"] / float(r - l)
    dx = int(round(frame["cx"] - (l + r) / 2 * scale))
    dy = int(round(frame["top"] - t * scale))
    return np.asarray(G.place(im, scale, dx, dy)), dict(scale=round(scale, 4), dx=dx, dy=dy)


def ghost(files):
    GOUT.mkdir(parents=True, exist_ok=True)
    frame = ghost_frame()
    report = {"width": G.W, "height": G.H, "frame": frame, "pictures": {}}
    for stem, path in files.items():
        mt = re.fullmatch(r"vest_front__(\w+)", stem)
        if mt:
            key, front = f"front__{mt.group(1)}", True
        elif stem == "vest_back__master":
            key, front = "back", False
        else:
            continue
        a, info = ghost_place(G.load(path), frame)
        cloth, lining, edge, alpha = G.masks(a, G.W, find_lining=front)
        rgb = G.unblend_white(a, alpha)
        if front:
            soft = G.masks.lining_soft * (cloth | lining)
            g = np.where(lining, 255, np.round(soft * 255))
            r = np.where(cloth, 255 - g, 0)
            g = np.where(cloth | lining, g, 0)
        else:
            # from behind it is all satin (lining); the buckle keeps its metal
            v = ndi.gaussian_filter(a.max(2).astype(np.float32), 1.0)
            buckle = ndi.binary_dilation(cloth & (v > 150), iterations=1)
            g = np.where(cloth & ~buckle, 255, 0)
            r = np.zeros_like(g)
            edge = edge & ~buckle
        Image.fromarray(np.dstack([rgb, alpha]), "RGBA").save(GOUT / f"{key}.webp", quality=90, method=6)
        m = np.dstack([r, g, edge * 255, np.full(cloth.shape, 255)]).astype(np.uint8)
        Image.fromarray(m, "RGBA").save(GOUT / f"{key}.mask.png", optimize=True)
        info.update(source=stem, cloth_px=int((r > 127).sum()), lining_px=int((g > 127).sum()))
        report["pictures"][key] = info
        print(f"ghost/vest/{key:28s} {info}")
    (GOUT / "report.json").write_text(json.dumps(report, indent=1, default=float))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    args = ap.parse_args()
    src = pathlib.Path(args.folder)
    files = {p.stem: p for p in sorted(src.rglob("*")) if p.suffix.lower() in pm.EXTS and not p.name.startswith(".")}
    if not any(k.startswith(("model_front_vest__", "vest_front__")) for k in files):
        sys.exit(f"No waistcoat pictures in {src}")
    done = on_model(files)
    print(f"{len(done)} on-model pictures in {VIEWS}")
    ghost(files)
    print(f"garment pictures in {GOUT}\nNow run:  npm run buttons")


if __name__ == "__main__":
    main()
