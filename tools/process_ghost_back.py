"""Turn the owner's back ghost-mannequin pictures into web assets (the Back side of "The garment" view).

Input : a folder with the owner's images (jacket on the left, trousers on the right, white background, like the
        front ghost set), named:
          jacket_back__master                  no vent, regular trousers, plain hem, jetted pockets
          jacket_back__vent_centre, jacket_back__vent_side
          trousers_back__pocket_flap           regular, plain hem, flap pockets
          trousers_back__regular_cuff, trousers_back__slim_cuff, trousers_back__slim_nocuff
Output: into src/assets/ghost/back/, named by the order options (src/config.js):
          jacket__<vent>                         vent = none | centre | side        (only the jacket half is kept)
          trousers__<fit>_<cuffs>_<backPockets>  fit = slim | regular, cuffs = no | yes, backPockets = jetted | flap
                                                 (only the trousers half is kept)
        each as .webp (1600x900, transparent background) + .mask.png (R cloth, G 0: no lining shows from behind,
        B outline flag), and report.json (alignment).
Flap pockets with slim or cuffed trousers were not generated: the flap picture's two pockets are laid onto the
jetted picture of the same fit and hem (each pocket placed by its distance from the trousers' top and side).

Every picture is lined up with the front ghost master (src/assets/ghost/single_2_notch_standard.webp): the back
master as a whole, then each jacket half to the back master's jacket and each trouser half to its trousers,
so the front and back of a garment are drawn at the same size and place. The page splits jacket and trousers at
the front set's `split` (src/assets/ghost_report.json).

Usage:  npm run ghost-back -- "<folder>"     Needs Python 3, numpy, scipy, Pillow.
"""
import sys, json, argparse, pathlib
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import process_ghost as G  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "assets" / "ghost" / "back"
W, H = G.W, G.H
MASTER = "jacket_back__master"

# owner's file -> the keys it gives (jacket half, trousers half)
SOURCES = {
    "jacket_back__master": ("jacket__none", "trousers__regular_no_jetted"),
    "jacket_back__vent_centre": ("jacket__centre", None),
    "jacket_back__vent_side": ("jacket__side", None),
    "trousers_back__pocket_flap": (None, "trousers__regular_no_flap"),
    "trousers_back__regular_cuff": (None, "trousers__regular_yes_jetted"),
    "trousers_back__slim_cuff": (None, "trousers__slim_yes_jetted"),
    "trousers_back__slim_nocuff": (None, "trousers__slim_no_jetted"),
}
# joined: key -> (jetted picture of the same fit and hem)
JOINS = {
    "trousers__regular_yes_flap": "trousers__regular_yes_jetted",
    "trousers__slim_no_flap": "trousers__slim_no_jetted",
    "trousers__slim_yes_flap": "trousers__slim_yes_jetted",
}


def front_master():
    m = Image.open(ROOT / "src" / "assets" / "ghost" / "single_2_notch_standard.webp").convert("RGBA")
    ref = Image.new("RGB", m.size, "white")
    ref.paste(m, mask=m.split()[3])
    return np.asarray(ref)


def half(a, side, split):
    """The picture with only one garment kept (the other half white)."""
    out = a.copy()
    if side == "jacket":
        out[:, split:] = 255
    else:
        out[:, :split] = 255
    return out


def align_half(ref, im, side, split):
    """Scale one garment by its height and line up its top and centre with the same garment in `ref`."""
    rl, rr, rt, rb = G.box(half(ref, side, split))
    a = np.asarray(im)
    # find the garment in the raw picture: its half, by the raw picture's own empty band
    raw_split = G.split_column(np.asarray(im.resize((W, round(im.size[1] * W / im.size[0])))))
    raw_split = round(raw_split * im.size[0] / W) if raw_split else im.size[0] // 2
    l, r, t, b = G.box(half(a, side, raw_split))
    scale = (rb - rt) / float(b - t)
    dx = int(round((rl + rr) / 2 - (l + r) / 2 * scale))
    dy = int(round(rt - t * scale))
    return np.asarray(G.place(im, scale, dx, dy)), dict(scale=round(scale, 4), dx=dx, dy=dy)


def trouser_box(a, split):
    fg = G.nonwhite(a) & (np.arange(W) >= split)[None, :]
    ys, xs = np.where(fg)
    return xs.min(), xs.max(), ys.min(), ys.max()


def join_pockets(base, flap, plain, split):
    """Lay the flap picture's two pockets onto `base`: each pocket is cut where the flap picture differs from
    `plain` (the same trousers with jetted pockets) in the seat, dilated and feathered, and placed at the same
    distance from the trousers' top and from its own side."""
    _, _, ft, fb = trouser_box(flap, split)
    bl, br, bt, bb = trouser_box(base, split)
    seat = np.zeros((H, W), bool)
    seat[ft + 25:ft + int(0.3 * (fb - ft)), split:] = True  # below the waistband, above the thighs
    diff = (np.abs(flap.astype(np.int16) - plain.astype(np.int16)).max(axis=2) > 28) & seat & G.nonwhite(flap)
    diff = ndi.binary_opening(diff, iterations=1)
    lab, n = ndi.label(ndi.binary_closing(diff, iterations=6))
    sizes = ndi.sum(np.ones_like(lab), lab, range(1, n + 1))
    pockets = [i + 1 for i in np.argsort(sizes)[::-1][:2]]
    out = base.astype(np.float32)
    fl, fr, _, _ = trouser_box(flap, split)
    for k in pockets:
        sl = ndi.find_objects((lab == k).astype(int))[0]
        y0, y1, x0, x1 = sl[0].start - 26, sl[0].stop + 18, sl[1].start - 20, sl[1].stop + 20
        cx = (x0 + x1) / 2
        # the pocket keeps its distance from the nearer side of the trousers
        if cx - fl < fr - cx:
            sx = bl - fl
        else:
            sx = br - fr
        sy = bt - ft
        patch = flap[y0:y1, x0:x1].astype(np.float32)
        wgt = np.zeros((y1 - y0, x1 - x0), np.float32)
        wgt[10:-10, 10:-10] = 1
        wgt = ndi.gaussian_filter(wgt, 4)[..., None]
        ty0, tx0 = y0 + sy, x0 + sx
        region = out[ty0:ty0 + (y1 - y0), tx0:tx0 + (x1 - x0)]
        out[ty0:ty0 + (y1 - y0), tx0:tx0 + (x1 - x0)] = region * (1 - wgt) + patch * wgt
    return out.round().astype(np.uint8), len(pockets)


def save(key, a, side, split, out, report, info):
    cloth, lining, edge, alpha = G.masks(a, split, find_lining=False)
    keep = (np.arange(W) < split) if side == "jacket" else (np.arange(W) >= split)
    keep = np.broadcast_to(keep[None, :], (H, W))
    alpha = np.where(keep, alpha, 0).astype(np.uint8)
    cloth, edge = cloth & keep, edge & keep
    rgb = G.unblend_white(a, alpha)
    Image.fromarray(np.dstack([rgb, alpha]), "RGBA").save(out / f"{key}.webp", quality=90, method=6)
    z = np.zeros((H, W), np.uint8)
    m = np.dstack([cloth * 255, z, edge * 255, np.full((H, W), 255)]).astype(np.uint8)
    Image.fromarray(m, "RGBA").save(out / f"{key}.mask.png", optimize=True)
    info["cloth_px"] = int(cloth.sum())
    report[key] = info
    print(f"{key:30s} {info}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--out", default=str(OUT))
    args = ap.parse_args()
    src, out = pathlib.Path(args.folder), pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    files = {p.stem: p for p in sorted(src.rglob("*")) if p.suffix.lower() in G.EXTS and not p.name.startswith(".")}
    missing = [k for k in SOURCES if k not in files]
    if missing:
        sys.exit(f"Missing from {src}: {', '.join(missing)}")
    split = json.loads((ROOT / "src" / "assets" / "ghost_report.json").read_text())["split"]
    front = front_master()
    master, minfo = G.align_to(front, G.load(files[MASTER]))
    master = np.asarray(master)
    report, aligned = {}, {}
    for name, (jkey, tkey) in SOURCES.items():
        im = G.load(files[name])
        for key, side in ((jkey, "jacket"), (tkey, "trousers")):
            if not key:
                continue
            if name == MASTER:
                a, info = master, dict(minfo, source=name)
            else:
                a, info = align_half(master, im, side, split)
                info["source"] = name
            info["clear_of_split"] = bool(G.nonwhite(a)[:, split - 6:split + 6].sum() == 0)
            aligned[key] = a
            save(key, a, side, split, out, report, info)
    for key, base in JOINS.items():
        a, n = join_pockets(aligned[base], aligned["trousers__regular_no_flap"], aligned["trousers__regular_no_jetted"], split)
        save(key, a, "trousers", split, out, report, dict(joined=f"{base} + flap pockets", pockets=n))
    (out / "report.json").write_text(json.dumps(dict(width=W, height=H, split=split, pictures=dict(sorted(report.items()))), indent=1, default=float))
    print(f"\n{len(report)} pictures in {out}")


if __name__ == "__main__":
    main()
