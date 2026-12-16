"""The other models from behind: one AI image per model (made from model_back__master, only the back of the head,
neck and hands changed; docs/prompts/model_back_prompts.md, sections 9-13) becomes a head-and-hands layer for the
Back view, as tools/process_people.py does for the front.

Input : a folder with model_back_people__<id>.(png|jpg|jpeg|webp), <id> = the front model's id (model_b ...)
Output: src/assets/people/back/
          <id>.webp   the layer (head with neck and collar, both hands; transparent elsewhere)
          zone.png    where the layer applies: R head, G left hand, B right hand (0 on the master's cloth)
          fit.json    each back picture's head and hands shift against the back master (src/assets/views/*)
          report.json alignment and warnings per model
Needs the back pictures first (npm run views).

Usage:  npm run back-people -- "<folder>"
"""
import sys, json, argparse, pathlib, re
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import process_model as pm  # noqa: E402
import process_people as pp  # noqa: E402
import process_views as pv  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
VIEWS = ROOT / "src" / "assets" / "views"
OUT = ROOT / "src" / "assets" / "people" / "back"
W, H = pm.W, pm.H
MASTER = "back_jacket__none"
REGIONS = pp.REGIONS


def load_view(key):
    a = np.asarray(Image.open(VIEWS / f"{key}.webp").convert("RGBA"))
    m = np.asarray(Image.open(VIEWS / f"{key}.mask.png"))
    return a, m


def skin_hair(a, m):
    """The person's skin and hair: opaque, not cloth, not the white shirt."""
    rgb = a[..., :3].astype(int)
    return (a[..., 3] > 128) & (m[..., 0] < 128) & (rgb.min(2) < 200)


def boxes(a, m):
    """The head (hair, ears, neck, into the shirt collar) and the two hands of the back master: (y0, y1, x0, x1)."""
    sk = skin_hair(a, m)
    sk[int(H * 0.92):] = False  # not the shoes
    lab, n = ndi.label(sk)
    sizes = ndi.sum(sk, lab, range(1, n + 1))
    big = [ndi.find_objects(lab)[i] for i in np.argsort(sizes)[::-1][:3]]
    head = min(big, key=lambda s: s[0].start)
    hands = sorted([s for s in big if s is not head], key=lambda s: s[1].start)
    ct = pv.collar_top(pp.flatten(a))
    out = {
        "head": (0, ct + 30, head[1].start - 90, head[1].stop + 90),
        "left": (hands[0][0].start - 40, hands[0][0].stop + 50, hands[0][1].start - 50, hands[0][1].stop + 40),
        "right": (hands[1][0].start - 40, hands[1][0].stop + 50, hands[1][1].start - 40, hands[1][1].stop + 50),
    }
    return {k: tuple(int(np.clip(v, 0, H if i < 2 else W)) for i, v in enumerate(b)) for k, b in out.items()}


def shoes_shift(ref, a, search=24):
    """Fine shift on the shoes only (the head is the part that changed)."""
    def outline(x):
        o = x.min(2) < 235
        o[:int(H * 0.93)] = False
        return o
    R, A = outline(ref), outline(a)
    best = (-1.0, 0, 0)
    for dy in range(-search, search + 1):
        for dx in range(-search, search + 1):
            sh = np.roll(A, (dy, dx), (0, 1))
            sc = (sh & R).sum() / max(1, (sh | R).sum())
            if sc > best[0]:
                best = (sc, dx, dy)
    _, dx, dy = best
    return np.roll(a, (dy, dx), (0, 1)), dx, dy, round(float(best[0]), 3)


def fits(master_sk, bxs):
    pad = pp.SEARCH + 2
    M = np.pad(master_sk, pad)
    out = {}
    for p in sorted(VIEWS.glob("back_*.webp")):
        key = p.name[:-5]
        P = np.pad(skin_hair(*load_view(key)), pad)
        out[key] = {}
        for name in REGIONS:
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
    OUT.mkdir(parents=True, exist_ok=True)
    ma, mm = load_view(MASTER)
    master_rgb = pp.flatten(ma)
    master_cloth = mm[..., 0] > 128
    master_sk = skin_hair(ma, mm)
    bxs = boxes(ma, mm)
    zone = np.stack([pp.box_weight(bxs[n]) for n in REGIONS], -1)
    zone[master_cloth] = 0
    Image.fromarray((zone * 255).round().astype(np.uint8), "RGB").save(OUT / "zone.png", optimize=True)
    inzone = zone.max(-1) > 0

    report = {"boxes": bxs, "models": {}}
    src = pathlib.Path(args.folder)
    for path in sorted(src.rglob("*")):
        mt = re.fullmatch(r"model_back_people__([a-z0-9_]+)", path.stem)
        if path.suffix.lower() not in pm.EXTS or not mt:
            continue
        mid = mt.group(1)
        im, info = pm.align_to(master_rgb, pm.load(path))
        a, dx, dy, sc = shoes_shift(master_rgb, np.asarray(im))
        info.update(dx=info["dx"] + dx, dy=info["dy"] + dy, shoes_match=sc)
        _, fabric, _, _, _, _ = pv.cloth_masks(a, "back_jacket")
        fg, alpha = pv.silhouette(a)
        info["suit_kept"] = round(float((fabric & master_cloth).sum() / max(1, (fabric | master_cloth).sum())), 3)
        # the layer carries no cloth: cloth pixels (its own or the master's) take the nearest other pixel's colour
        bad = fabric | master_cloth
        _, (iy, ix) = ndi.distance_transform_edt(bad, return_indices=True)
        rgba = np.dstack([a, alpha])[iy, ix]
        dist = ndi.distance_transform_edt(~bad)
        rgba[(dist <= 4) & (alpha < 250)] = 0
        r, g, b = [rgba[..., i].astype(np.float32) for i in range(3)]
        mx, mn = np.maximum.reduce([r, g, b]), np.minimum.reduce([r, g, b])
        rgba[(dist <= 6) & (mx - mn < 0.10 * np.maximum(mx, 1)) & (mx < 185)] = 0  # the jacket's grey outline
        rgba[~inzone] = 0
        Image.fromarray(rgba.astype(np.uint8), "RGBA").save(OUT / f"{mid}.webp", quality=90, method=6)
        warn = []
        if info["suit_kept"] < 0.9:
            warn.append("the suit changed: make it again from model_back__master")
        if sc < 0.85:
            warn.append("the shoes moved: make it again")
        info["warnings"] = warn
        report["models"][mid] = info
        print(f"{mid:10s} scale {info['scale']:.3f} d=({info['dx']},{info['dy']}) shoes {sc} suit {info['suit_kept']}"
              + ("  WARNING: " + "; ".join(warn) if warn else ""))
    print("fitting the back pictures' heads and hands to the master ...")
    (OUT / "fit.json").write_text(json.dumps(fits(master_sk, bxs)))
    (OUT / "report.json").write_text(json.dumps(report, indent=1))
    print(f"\n{len(report['models'])} back layer(s) in {OUT}")


if __name__ == "__main__":
    main()
