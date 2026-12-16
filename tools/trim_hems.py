"""Apply the hem rule (process_model.trim_hems) to the cloth masks of the on-model jacket pictures that are
already made, without their raw images: the trousers' cloth runs down to the hem or the cuff's lower edge, and
nothing below it (the shoe's grey shoulder, the backdrop behind the ankle) takes the cloth colour.
Only the R channel (cloth) of src/assets/suits/<key>.mask.png changes, and <key>.parts.png is set to trousers
(255) below the knee, where the jacket never reaches (the cloth added at the hem had no trousers share);
pictures, names and channels stay.
process_model.py applies the same rule itself, so pictures made again from raw images need no second pass.

Run:  python3 -I tools/trim_hems.py   (--only key1,key2)
"""
import sys, argparse, pathlib
import numpy as np
from PIL import Image

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import process_model as pm  # noqa: E402

SUITS = pathlib.Path(__file__).resolve().parent.parent / "src" / "assets" / "suits"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    args = ap.parse_args()
    only = {k for k in args.only.split(",") if k}
    for mpath in sorted(SUITS.glob("*.mask.png")):
        key = mpath.name[:-len(".mask.png")]
        if only and key not in only:
            continue
        rgba = np.asarray(Image.open(SUITS / f"{key}.webp").convert("RGBA"))
        m = np.array(Image.open(mpath).convert("RGBA"))
        cloth = m[..., 0] > 127
        new = pm.trim_hems(rgba[..., :3], cloth, rgba[..., 3] > 127)
        new &= m[..., 1] < 128  # never over the tie
        m[..., 0] = np.where(new, 255, 0)
        Image.fromarray(m, "RGBA").save(mpath, optimize=True)
        ppath = SUITS / f"{key}.parts.png"
        if ppath.exists():
            parts = np.array(Image.open(ppath).convert("L"))
            parts[int(parts.shape[0] * 0.80):] = 255
            Image.fromarray(parts, "L").save(ppath, optimize=True)
        print(f"{key:28s} cloth {int(cloth.sum())} -> {int(new.sum())} (+{int((new & ~cloth).sum())} -{int((cloth & ~new).sum())})")


if __name__ == "__main__":
    main()
