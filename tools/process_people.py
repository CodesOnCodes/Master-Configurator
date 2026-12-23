"""Turn AI images of other models (people) into head-and-hands layers for the on-model preview.

Each raw image is the master picture (single_2_notch_standard) with ONLY the man changed: face, head, hair, neck
and hands (prompts in docs/prompts/model_people_prompts.md). The suit, pose and framing stay the same. Only the
head, neck, collar and hands are kept from it, and the page draws them under the cloth of whichever jacket is
chosen, so one image per model serves all 30 jackets.

Input : a folder of images named <id>.(png|jpg|jpeg|webp), e.g. model_b.png. Lower-case letters, digits, _ only.
Output: into src/assets/people/
          <id>.webp       the model's head, neck, collar and hands on transparent (1024x1536, aligned to the master)
          zone.png        where the layer applies: R = head, G = hand on the left of the picture, B = right hand,
                          soft at the edges, 0 on the master's cloth and tie (the jacket stays in front)
          fit.json        per jacket variant, how far (dx, dy) its head and each hand sit from the master's
          report.json     per model: alignment, overlaps, whether the suit was kept, chip colour (skin)

Usage:  python3 -I tools/process_people.py "<folder>" [--only id1,id2] [--clean]
Needs Python 3, numpy, scipy, Pillow, and src/assets/suits/ (the master and the 30 variants).
"""
import argparse, json, pathlib, re, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import process_model as pm  # noqa: E402  (alignment and masks are shared with the jacket tool)

ROOT = pathlib.Path(__file__).resolve().parent.parent
SUITS = ROOT / "src" / "assets" / "suits"
OPEN = ROOT / "src" / "assets" / "open"
OUT = ROOT / "src" / "assets" / "people"
W, H = pm.W, pm.H
FEATHER = 14       # px over which the layer fades out at its box edges
SEARCH = 14        # px searched when fitting each variant's head and hands to the master's
REGIONS = ("head", "left", "right")


def load_suit(key, folder=SUITS):
    a = np.asarray(Image.open(folder / f"{key}.webp").convert("RGBA"))
    m = np.asarray(Image.open(folder / f"{key}.mask.png"))
    person = (a[..., 3] > 128) & (m[..., 0] < 128) & (m[..., 1] < 128)  # skin, hair, shirt, shoes
    return a, m, person


def flatten(rgba):
    a = rgba[..., 3:4].astype(np.float32) / 255
    return (rgba[..., :3] * a + 255 * (1 - a)).round().astype(np.uint8)


def boxes(rgba, mask, person):
    """The head (with neck and collar) and the two hands of the master, as boxes (y0, y1, x0, x1)."""
    rgb = rgba[..., :3].astype(int)
    skin = person & (rgb.min(2) < 200)
    skin[int(H * 0.92):] = False  # not the shoes
    lab, n = ndi.label(skin)
    sizes = ndi.sum(skin, lab, range(1, n + 1))
    big = [ndi.find_objects(lab)[i] for i in np.argsort(sizes)[::-1][:3]]
    head = min(big, key=lambda s: s[0].start)
    hands = sorted([s for s in big if s is not head], key=lambda s: s[1].start)
    tie_top = int(np.where((mask[..., 1] > 128).any(1))[0][0])
    out = {
        # the head box runs to the top of the canvas (fuller hair) and down past the collar
        "head": (0, tie_top + 40, head[1].start - 90, head[1].stop + 90),
        "left": (hands[0][0].start - 40, hands[0][0].stop + 50, hands[0][1].start - 50, hands[0][1].stop + 40),
        "right": (hands[1][0].start - 40, hands[1][0].stop + 50, hands[1][1].start - 40, hands[1][1].stop + 50),
    }
    return {k: tuple(int(np.clip(v, 0, H if i < 2 else W)) for i, v in enumerate(b)) for k, b in out.items()}


def box_weight(b):
    y0, y1, x0, x1 = b
    yy, xx = np.mgrid[0:H, 0:W]
    d = np.minimum.reduce([yy - y0, y1 - 1 - yy, xx - x0, x1 - 1 - xx]).astype(np.float32)
    if y0 == 0:  # the canvas top is not an edge to fade at
        d = np.minimum.reduce([y1 - 1 - yy, xx - x0, x1 - 1 - xx]).astype(np.float32)
    return np.clip(d / FEATHER, 0, 1)


def chip_colour(rgb, person, bxs):
    """The face's typical skin colour, for the model's chip in the page."""
    y0, y1, x0, x1 = bxs["head"]
    face = np.zeros((H, W), bool)
    face[int(y0 + 0.35 * (y1 - y0)):int(y0 + 0.6 * (y1 - y0)), x0 + 100:x1 - 100] = True
    skin = face & person & (rgb.min(2) < 225) & (rgb.max(2) > 40)
    c = np.median(rgb[skin], 0) if skin.any() else np.array([128, 100, 80])
    return "#%02x%02x%02x" % tuple(int(v) for v in c)


def fit_variants(master_person, bxs):
    """Each variant's head and hands sit a few pixels off the master's: find the shift that matches best."""
    pad = SEARCH + 2
    M = np.pad(master_person, pad)
    fit = {}
    # the jackets, and the same jackets worn open (src/assets/open/, tools/process_open.py) as "open/<key>"
    pics = [(p.name[:-5], SUITS, p.name[:-5]) for p in sorted(SUITS.glob("*.webp"))]
    pics += [(p.name[:-5], OPEN, f"open/{p.name[:-5]}") for p in sorted(OPEN.glob("*.webp"))]
    for key, folder, name_ in pics:
        _, _, person = load_suit(key, folder)
        key = name_
        P = np.pad(person, pad)
        fit[key] = {}
        for name in REGIONS:
            y0, y1, x0, x1 = (v + pad for v in bxs[name])
            m = M[y0:y1, x0:x1]
            best = (-1.0, 0, 0)
            for dy in range(-SEARCH, SEARCH + 1):
                for dx in range(-SEARCH, SEARCH + 1):
                    q = P[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
                    s = (q & m).sum() / max(1, (q | m).sum())
                    if s > best[0]:
                        best = (s, dx, dy)
            fit[key][name] = [best[1], best[2]]
    return fit


def align_on_suit(master_rgb, master_cloth, im):
    """Line the image up with the master by the SUIT, not the head: a new model's hair may be fuller or his
    head taller, so the jacket tool's head-to-shoe scaling would shrink and shift him. A rough fit first (the
    jacket tool's), then scale so the cloth spans the same rows as the master's (shoulders to trouser hems),
    centred on the shoes; one resample from the original."""
    rough, info = pm.align_to(master_rgb, im)
    r = np.asarray(rough)
    cloth = pm.masks(r)[1]
    rows = np.where(cloth.any(1))[0]
    mrows = np.where(master_cloth.any(1))[0]
    t, b, T, B = rows[0], rows[-1], mrows[0], mrows[-1]
    k = (B - T) / max(1.0, float(b - t))
    xc, XC = pm.foot_center(r), pm.foot_center(master_rgb)
    s1 = info["scale"]
    # canvas point P = k * (s1 * p + d1 - (xc, t)) + (XC, T); PIL wants the inverse: p = (P - c) / (k * s1)
    cx = XC - k * (xc - info["dx"])
    cy = T - k * (t - info["dy"])
    f = k * s1
    out = im.convert("RGB").transform((W, H), Image.AFFINE, (1 / f, 0, -cx / f, 0, 1 / f, -cy / f),
                                      resample=Image.BICUBIC, fillcolor=(255, 255, 255))
    return out, dict(scale=round(f, 4), dx=int(round(cx)), dy=int(round(cy)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder", nargs="?", default="")
    ap.add_argument("--only", default="", help="comma-separated ids to (re)process")
    ap.add_argument("--fit-only", action="store_true", help="only refit the jackets' heads and hands (after new jacket pictures)")
    ap.add_argument("--clean", action="store_true", help="delete the old layers first")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if args.clean:
        for p in OUT.glob("*.webp"):
            p.unlink()

    master_rgba, master_mask, master_person = load_suit(pm.MASTER)
    master_rgb = flatten(master_rgba)
    master_cloth = (master_mask[..., 0] > 128) | (master_mask[..., 1] > 128)
    bxs = boxes(master_rgba, master_mask, master_person)
    if args.fit_only or not args.folder:
        (OUT / "fit.json").write_text(json.dumps(fit_variants(master_person, bxs)))
        print(f"fit.json: {len(list(SUITS.glob('*.webp')))} jackets, {len(list(OPEN.glob('*.webp')))} open")
        return

    # where the layer applies (shared by every model)
    zone = np.stack([box_weight(bxs[n]) for n in REGIONS], -1)
    zone[master_cloth] = 0
    Image.fromarray((zone * 255).round().astype(np.uint8), "RGB").save(OUT / "zone.png", optimize=True)
    inzone = zone.max(-1) > 0

    rep_path = OUT / "report.json"
    report = json.loads(rep_path.read_text()) if rep_path.exists() and not args.clean else {}
    report = {"boxes": bxs, "original_chip": chip_colour(master_rgb, master_person, bxs), "models": report.get("models", {})}
    only = {k for k in args.only.split(",") if k}
    src = pathlib.Path(args.folder)
    files = [p for p in sorted(src.rglob("*")) if p.suffix.lower() in pm.EXTS and not p.name.startswith(".")]
    for path in files:
        mid = path.stem
        if only and mid not in only:
            continue
        if not re.fullmatch(r"[a-z0-9_]+", mid) or mid in ("zone", "report", "fit", "original"):
            print(f"skipped {path.name}: name it with lower-case letters, digits and _ (not zone/report/fit/original)")
            continue
        aligned, info = align_on_suit(master_rgb, master_mask[..., 0] > 128, pm.load(path))
        a = np.asarray(aligned)
        fg, fabric, tie, _, alpha = pm.masks(a)
        info["overlap"] = {n: round(pm.overlap(master_rgb, a, y0, y1), 3)
                           for n, (y0, y1) in dict(head=(0, .2), hands=(.5, .62), legs=(.62, .9), shoes=(.92, 1.0)).items()}
        # did the AI keep the suit? (cloth where the master has cloth)
        info["suit_kept"] = round(float((fabric & master_cloth).sum() / max(1, (fabric | master_cloth).sum())), 3)
        # the layer must carry no suit cloth: in the zone, pixels that are cloth (its own or the master's, which
        # sits there after alignment) take the colour of the nearest pixel that is not
        bad = fabric | ndi.binary_dilation(tie, iterations=3) | master_cloth  # incl. the tie's soft edge
        _, (iy, ix) = ndi.distance_transform_edt(bad, return_indices=True)
        rgba = np.dstack([a, alpha])[iy, ix]
        # the image's own soft outline where the suit meets the background is a few px wider than the jacket
        # pictures' (it was resampled): clear it, the jacket picture keeps its own edge there
        near_suit = ndi.distance_transform_edt(~(fabric | master_cloth)) <= 4
        rgba[near_suit & (alpha < 250)] = 0
        # the jacket's own outline (neutral grey, a few px past the cloth mask) is no part of the person: with the
        # jacket off (the no-jacket pictures) it would show as dark specks by the collar and cuffs
        r, g, b = [rgba[..., i].astype(np.float32) for i in range(3)]
        mx, mn = np.maximum.reduce([r, g, b]), np.minimum.reduce([r, g, b])
        grey = (mx - mn < 0.10 * np.maximum(mx, 1)) & (mx < 185)
        rgba[(ndi.distance_transform_edt(~(fabric | master_cloth)) <= 6) & grey] = 0
        rgba[~inzone] = 0
        Image.fromarray(rgba.astype(np.uint8), "RGBA").save(OUT / f"{mid}.webp", quality=90, method=6)
        info["chip"] = chip_colour(a, fg & ~bad, bxs)
        # the head or hands running out of their box would be cut off. Only the outer sides count: the shirt
        # carries on below the head box and the wrists into the sleeves above the hand boxes.
        person = fg & ~fabric & ~tie & ~master_cloth
        edge = np.zeros((H, W), bool)
        for n in REGIONS:
            b0, b1, c0, c1 = bxs[n]
            edge[b0:b1, c0:c0 + 4] = edge[b0:b1, c1 - 4:c1] = True
            if n == "head":
                edge[0:4, c0:c1] = True
            else:
                edge[b1 - 4:b1, c0:c1] = True
        info["cut_off_px"] = int((person & edge).sum())
        warn = []
        if info["suit_kept"] < 0.9:
            warn.append("the suit changed: regenerate from the master")
        if min(info["overlap"]["legs"], info["overlap"]["shoes"]) < 0.85:
            warn.append("the pose or framing moved: regenerate")
        if info["cut_off_px"] > 150:
            warn.append("head or hands run past the layer's edge")
        info["warnings"] = warn
        report["models"][mid] = info
        print(f"{mid:16s} scale {info['scale']:.3f} d=({info['dx']},{info['dy']}) overlap {info['overlap']} "
              f"suit {info['suit_kept']} chip {info['chip']}" + ("  WARNING: " + "; ".join(warn) if warn else ""))

    print("fitting the jackets' heads and hands to the master ...")
    (OUT / "fit.json").write_text(json.dumps(fit_variants(master_person, bxs)))
    rep_path.write_text(json.dumps(report, indent=1))
    print(f"\n{len(report['models'])} model layer(s) in {OUT}")


if __name__ == "__main__":
    main()
