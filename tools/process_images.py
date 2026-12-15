"""Turn the raw generated jacket images into web assets.

For every variant it writes, into src/assets/suits/:
  <key>.webp   the suit on a transparent background
  <key>.mask.png   R = fabric (jacket + trousers), G = tie. Used by the browser to recolour.

Usage: python3 -I tools/process_images.py <folder with the raw images>
Edit SOURCES below if you add more variants.
"""
import sys, pathlib
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

# variant key -> raw filename suffix. Key format: style_buttons_lapel_width
SOURCES = {
    "single_2_notch_standard": "0300872d-image.jpg",
    "single_2_notch_wide":     "3b346a5d-image.jpg",
    "single_2_notch_slim":     "0aa4962a-image.jpg",
    "single_2_peak_standard":  "25cbc7c3-image.jpg",
    "single_3_notch_standard": "7c4c8511-image.jpg",
    "double_6_peak_standard":  "29e1924c-image.jpg",
}

def process(src, out_dir, key):
    rgb = np.asarray(Image.open(src).convert("RGB")).astype(np.int16)
    h, w, _ = rgb.shape

    # --- background: near-white colour connected to the image border
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    bg = np.median(border, axis=0)
    dist = np.abs(rgb - bg).max(axis=2)
    near = dist < 14
    lab, _ = ndi.label(near)
    edge_labels = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgmask = np.isin(lab, list(edge_labels))
    bgmask = ndi.binary_opening(bgmask, iterations=1) | (bgmask & ~ndi.binary_dilation(~bgmask, iterations=2))
    fg = ~bgmask
    fg = ndi.binary_fill_holes(fg)  # holes inside the suit stay opaque

    # soft edge: partial alpha on the outer 2px ring based on contrast with the background
    ring = fg & ndi.binary_dilation(~fg, iterations=2)
    alpha = np.where(fg, 255, 0).astype(np.float32)
    alpha[ring] = np.clip(dist[ring] / 40.0, 0.35, 1.0) * 255
    alpha = np.asarray(Image.fromarray(alpha.astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)))

    out = np.dstack([rgb.astype(np.uint8), alpha])
    Image.fromarray(out, "RGBA").save(out_dir / f"{key}.webp", quality=88, method=6)

    # --- masks (HSV-ish, computed from the raw pixels)
    r, g, b = [rgb[..., i].astype(np.float32) for i in range(3)]
    mx, mn = np.maximum.reduce([r, g, b]), np.minimum.reduce([r, g, b])
    v = mx / 255.0
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)

    fabric = fg & (s < 0.2) & (v > 0.05) & (v < 0.80)
    # drop the shirt: bright, low-saturation area, grown a little to catch its shaded edges
    shirt = fg & (v >= 0.80) & (s < 0.14)
    shirt = ndi.binary_closing(shirt, iterations=3)
    # Near the collar the shirt's shaded edge is grey like the jacket. Here the jacket is never
    # brighter than ~55%, so a stricter rule is safe and stops the colour spilling onto the shirt.
    neck = np.zeros_like(fg)
    neck[int(0.06 * h):int(0.24 * h), int(0.38 * w):int(0.66 * w)] = True
    cand = neck & fg & (v >= 0.60) & (s < 0.16)
    lab2, _ = ndi.label(cand | shirt)
    touching = np.unique(lab2[shirt & neck])
    touching = touching[touching > 0]
    shirt |= ndi.binary_dilation(np.isin(lab2, touching) & cand, iterations=1)
    fabric &= ~shirt
    fabric = ndi.binary_closing(fabric, iterations=3)  # fill dark shadow gaps
    fabric &= ~shirt
    # keep only big components (no stray specks)
    fl, n = ndi.label(fabric)
    sizes = ndi.sum(fabric, fl, range(1, n + 1))
    keep = [i + 1 for i, sz in enumerate(sizes) if sz > 1500]
    fabric = np.isin(fl, keep)
    fabric = ndi.binary_opening(fabric, iterations=1)
    near_cloth = ndi.binary_dilation(fabric, iterations=3)
    fabric |= ring & near_cloth & ~shirt            # the light fringe against the background
    edge = ring & ndi.binary_dilation(fabric, iterations=1)  # flagged so the browser can darken it

    redness = r - np.maximum(g, b)
    tie = fg & (redness > 30) & (r > 90)
    tie_soft = np.clip((redness - 20) / 50.0, 0, 1) * tie

    def soft(m, sigma):
        return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(sigma)))

    mask = np.dstack([soft(fabric.astype(np.float32), 0.8),
                      (tie_soft * 255).astype(np.uint8),
                      (edge * 255).astype(np.uint8),
                      np.full((h, w), 255, np.uint8)])
    Image.fromarray(mask, "RGBA").save(out_dir / f"{key}.mask.png", optimize=True)
    return fabric.mean() * 100, tie.mean() * 100

if __name__ == "__main__":
    import argparse, json
    ap = argparse.ArgumentParser()
    ap.add_argument("raw", nargs="?", help="folder holding the raw images named in SOURCES")
    ap.add_argument("--manifest", help="manifest.json written by generate_variants.py (key -> image path)")
    ap.add_argument("--out", help="output folder (default: src/assets/suits)")
    a = ap.parse_args()
    out = pathlib.Path(a.out) if a.out else pathlib.Path(__file__).resolve().parent.parent / "src" / "assets" / "suits"
    out.mkdir(parents=True, exist_ok=True)
    jobs = {}
    if a.raw:
        jobs.update({k: pathlib.Path(a.raw) / n for k, n in SOURCES.items()})
    if a.manifest:
        m = pathlib.Path(a.manifest)
        jobs.update({k: (m.parent / v) for k, v in json.loads(m.read_text()).items()})
    if not jobs:
        ap.error("give a raw folder and/or --manifest")
    for key, src in jobs.items():
        f, t = process(src, out, key)
        print(f"{key:28s} fabric {f:5.1f}%  tie {t:4.2f}%")
