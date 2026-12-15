#!/usr/bin/env python3
"""Batch-generate the jacket variants with the Gemini API and check every result.

How it works
  * Starts from the base image and the variants you already have.
  * Makes each new variant by editing a neighbouring image that differs in ONE thing
    (jacket front, lapel type, or lapel width). One change per edit keeps the result consistent.
  * Every result goes through automatic checks. Failures are retried, then reported.
  * Accepted images are written to <out>/accepted/ and listed in <out>/manifest.json.

Commands
  plan   show what would be generated, with the prompts (no API calls, no cost)
  run    generate (needs GEMINI_API_KEY)
  check  run the checks on any image you made by hand, e.g. in the Gemini app

Examples
  python3 tools/generate_variants.py plan  --base raw/base.jpg
  python3 tools/generate_variants.py run   --base raw/base.jpg --limit 2      # try 2 first
  python3 tools/generate_variants.py run   --base raw/base.jpg                # then the rest
  python3 tools/generate_variants.py check mine.png --base raw/base.jpg --target single_3_notch_standard

Then:  python3 -I tools/process_images.py --manifest generated/manifest.json

Requires: pip install google-genai pillow numpy   (google-genai is only needed for real runs)
"""
import argparse
import base64
import hashlib
import io
import json
import os
import sys
import threading
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

# ------------------------------------------------------------------ the matrix
LAYOUTS = {  # id: (description used in prompts, expected front button count, breasted)
    "single_1": ("single-breasted with exactly ONE front button and no other front buttons", 1, "single"),
    "single_2": ("single-breasted with exactly TWO front buttons in a vertical line", 2, "single"),
    "single_3": ("single-breasted with exactly THREE front buttons in a vertical line", 3, "single"),
    "double_4": ("double-breasted with exactly FOUR front buttons (two rows of two) and a wide overlapping front", 4, "double"),
    "double_6": ("double-breasted with exactly SIX front buttons (three rows of two) and a wide overlapping front", 6, "double"),
}
LAPELS = {
    "notch": "NOTCH lapels (the classic stepped notch where the lapel meets the collar)",
    "peak": "clearly visible PEAK lapels, where the lapel tips point sharply upward and outward past the collar",
}
WIDTHS = {
    "slim": "visibly much narrower, about half the width they have in the reference",
    "standard": "standard medium width (between slim and wide)",
    "wide": "visibly much wider, about 40% wider than in the reference",
}
EXPECTED_WIDTH_VS_STANDARD = {"slim": "narrower", "standard": "same", "wide": "wider"}

BASE_KEY = "single_2_notch_standard"
TARGETS = [f"{lay}_{lap}_{w}" for lay in LAYOUTS for lap in LAPELS for w in WIDTHS]  # 30 keys

HEADER = (
    "Use the attached image as the exact reference. Keep EVERYTHING identical: the mannequin, the pose, "
    "the camera angle, the framing, the scale, the lighting, the fabric colour and texture, the shirt, the tie, "
    "the trousers and the plain white background. Do not move or resize the suit. Change ONLY this one thing:"
)
FOOTER = "Return the full image at the same size and framing. No text, no watermark, no extra objects."

# Where edits are expected (the jacket). Fractions of width/height: x0, y0, x1, y1.
ZONE = (0.22, 0.07, 0.78, 0.58)


def parse(key):
    style, buttons, lapel, width = key.split("_")
    return {"layout": f"{style}_{buttons}", "lapel": lapel, "width": width}


def distance(a, b):
    pa, pb = parse(a), parse(b)
    return sum(pa[k] != pb[k] for k in pa)


def build_prompt(parent_key, target_key):
    p, t = parse(parent_key), parse(target_key)
    changed = [k for k in p if p[k] != t[k]]
    assert len(changed) == 1, f"{parent_key} -> {target_key} changes {len(changed)} things"
    what = changed[0]
    if what == "layout":
        body = (
            f"The jacket front: make it {LAYOUTS[t['layout']][0]}. "
            f"Keep the lapels as they are in the reference ({t['lapel']} lapels, {t['width']} width)."
        )
    elif what == "lapel":
        body = (
            f"The lapels: replace them with {LAPELS[t['lapel']]}. "
            f"Keep the jacket {LAYOUTS[t['layout']][0]} unchanged, and keep the lapel width the same."
        )
    else:
        body = (
            f"The lapel WIDTH only: make both lapels {WIDTHS[t['width']]}. "
            f"Keep the lapel style ({t['lapel']}) and the jacket ({LAYOUTS[t['layout']][0]}) unchanged."
        )
    return f"{HEADER}\n\n{body}\n\n{FOOTER}", what


# ------------------------------------------------------------------ image helpers
def png_bytes(img):
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def bg_color(img):
    a = np.asarray(img).astype(np.int16)
    return np.median(np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]), axis=0)


def flatten(path, bg):
    """Existing processed variants are transparent WebP; put them back on the background colour."""
    im = Image.open(path).convert("RGBA")
    canvas = Image.new("RGBA", im.size, tuple(int(x) for x in bg) + (255,))
    canvas.alpha_composite(im)
    return canvas.convert("RGB")


# ------------------------------------------------------------------ automatic checks
def qa(base, cand, parent, args):
    """Compare a candidate with the base (alignment) and its parent (did it actually change?)."""
    W, H = base.size
    b, c, p = (np.asarray(x).astype(np.int16) for x in (base, cand, parent))
    bg = bg_color(base)
    x0, y0, x1, y1 = ZONE
    zone = np.zeros((H, W), bool)
    zone[int(y0 * H):int(y1 * H), int(x0 * W):int(x1 * W)] = True

    d_base = np.abs(c - b).sum(2) > 60
    outside = d_base[~zone].sum() / d_base.size * 100  # % of the whole image
    d_par = np.abs(c - p).sum(2) > 60
    changed = d_par[zone].sum() / d_par.size * 100
    sil_b, sil_c = (np.abs(x - bg).max(2) > 14 for x in (b, c))
    iou = (sil_b & sil_c).sum() / max((sil_b | sil_c).sum(), 1)
    border = np.concatenate([c[0], c[-1], c[:, 0], c[:, -1]])
    checks = {
        "outside_unchanged": (outside <= args.max_outside, f"{outside:.2f}% of image changed outside the jacket (max {args.max_outside})"),
        "same_silhouette": (iou >= args.min_iou, f"outline overlap {iou:.3f} (min {args.min_iou})"),
        "changed_enough": (changed >= args.min_change, f"{changed:.2f}% of image changed vs its parent (min {args.min_change})"),
        "white_background": (border.mean() >= 240, f"border brightness {border.mean():.0f} (min 240)"),
    }
    return checks


def judge_expected(target_key):
    t = parse(target_key)
    _, count, breasted = LAYOUTS[t["layout"]]
    return {"front_buttons": count, "breasted": breasted, "lapel": t["lapel"],
            "lapel_width_vs_reference": EXPECTED_WIDTH_VS_STANDARD[t["width"]]}


def judge_with_gemini(client, model, cand, ref):
    """Ask a vision model to read the jacket. Returns a dict, or raises."""
    from google.genai import types
    prompt = (
        "You are checking product images of a men's suit jacket on a mannequin. Image 1 is the reference, "
        "image 2 is the candidate. Look only at the front of the jacket. Reply with ONLY a JSON object: "
        '{"front_buttons": <integer: buttons visible on the jacket front, not counting sleeve cuff buttons>, '
        '"breasted": "single" or "double", "lapel": "notch" or "peak" or "shawl", '
        '"lapel_width_vs_reference": "narrower" or "same" or "wider"}'
    )
    resp = client.models.generate_content(
        model=model,
        contents=[prompt,
                  types.Part.from_bytes(data=png_bytes(ref), mime_type="image/png"),
                  types.Part.from_bytes(data=png_bytes(cand), mime_type="image/png")],
    )
    text = resp.text or ""
    return json.loads(text[text.index("{"): text.rindex("}") + 1])


def judge_verdict(got, target_key):
    """Buttons, breasted and lapel type are hard checks; width is only a warning (it is subtle)."""
    want = judge_expected(target_key)
    checks = {}
    for k in ("front_buttons", "breasted", "lapel"):
        checks[f"judge_{k}"] = (got.get(k) == want[k], f"model sees {got.get(k)!r}, wanted {want[k]!r}")
    warn = got.get("lapel_width_vs_reference") != want["lapel_width_vs_reference"]
    return checks, (f"lapel width: model sees {got.get('lapel_width_vs_reference')!r}, wanted {want['lapel_width_vs_reference']!r}" if warn else None)


# ------------------------------------------------------------------ generation backends
def gen_interactions(client, model, img, prompt):
    inter = client.interactions.create(
        model=model,
        input=[{"type": "text", "text": prompt},
               {"type": "image", "data": base64.b64encode(png_bytes(img)).decode(), "mime_type": "image/png"}],
    )
    return base64.b64decode(inter.output_image.data)


def gen_generate_content(client, model, img, prompt):
    from google.genai import types
    resp = client.models.generate_content(
        model=model,
        contents=[prompt, types.Part.from_bytes(data=png_bytes(img), mime_type="image/png")],
        config=types.GenerateContentConfig(response_modalities=["TEXT", "IMAGE"]),
    )
    for part in resp.candidates[0].content.parts:
        if getattr(part, "inline_data", None) and part.inline_data.data:
            return part.inline_data.data
    raise RuntimeError("the model returned no image")


def gen_mock(img, key, attempt):
    """Offline stand-in used to test the pipeline: draws a small patch on the jacket."""
    h = int(hashlib.md5(key.encode()).hexdigest(), 16)
    im = img.copy()
    if attempt == 1 and h % 2 == 0:  # simulate an edit that did nothing
        return png_bytes(im)
    W, H = im.size
    x = int((0.35 + (h % 7) * 0.03) * W)
    y = int((0.25 + ((h // 7) % 5) * 0.04) * H)
    col = tuple(30 + (h >> s) % 60 for s in (3, 9, 15))
    ImageDraw.Draw(im).rectangle([x, y, x + int(0.06 * W), y + int(0.06 * H)], fill=col)
    return png_bytes(im)


# ------------------------------------------------------------------ orchestration
class QuotaStop(Exception):
    """Raised when Google says we are out of quota / sending too fast (HTTP 429)."""


def write_json(path, obj):
    """Write via a temporary file so an interrupt can never leave a half-written file."""
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(obj, indent=2))
    os.replace(tmp, path)


def read_json(path, default):
    try:
        return json.loads(path.read_text())
    except Exception:  # missing, empty or damaged: start that file afresh
        return default


def call_with_timeout(fn, seconds):
    """Run fn(); if Google has not answered after `seconds`, stop waiting (the SDK may be retrying a 429 forever)."""
    box = {}

    def runner():
        try:
            box["value"] = fn()
        except BaseException as e:  # handed back to the caller below
            box["error"] = e

    t = threading.Thread(target=runner, daemon=True)
    t.start()
    t.join(seconds)
    if t.is_alive():
        raise QuotaStop(f"no answer from Google after {seconds:.0f} seconds (429 quota/rate limit, most likely)")
    if "error" in box:
        raise box["error"]
    return box["value"]


def is_quota_error(e):
    m = str(e)
    return any(t in m for t in ("429", "RESOURCE_EXHAUSTED", "Too Many Requests", "quota"))


def choose_parent(key, accepted):
    cands = [k for k in accepted if distance(k, key) == 1]
    return min(cands, key=lambda k: (distance(k, BASE_KEY), k)) if cands else None


def load_state(args):
    base = Image.open(args.base).convert("RGB")
    out = Path(args.out)
    (out / "accepted").mkdir(parents=True, exist_ok=True)
    (out / "attempts").mkdir(parents=True, exist_ok=True)
    accepted, new = {BASE_KEY: base}, set()
    bg = bg_color(base)
    existing = Path(args.existing)
    if existing.is_dir():  # variants already in the project
        for f in sorted(existing.glob("*.webp")):
            try:
                parse(f.stem)
            except ValueError:
                continue
            accepted[f.stem] = flatten(f, bg).resize(base.size)
    for f in sorted((out / "accepted").glob("*.png")):  # resume earlier runs
        accepted[f.stem] = Image.open(f).convert("RGB")
        new.add(f.stem)
    return base, out, accepted, new


def pending_keys(args, accepted):
    keys = [k for k in TARGETS if k not in accepted]
    if args.only:
        keys = [k for k in keys if k in args.only]
    return keys


def cmd_plan(args):
    base, out, accepted, new = load_state(args)
    have, todo, shown = dict(accepted), pending_keys(args, accepted), 0
    print(f"{len(have)} images in hand, {len(todo)} to generate (of {len(TARGETS)} targets).\n")
    blocked = set(todo)
    while blocked:
        ready = sorted(((k, choose_parent(k, have)) for k in blocked if choose_parent(k, have)),
                       key=lambda kp: (distance(kp[0], BASE_KEY), kp[0]))
        if not ready:
            break
        for k, parent in ready:
            prompt, what = build_prompt(parent, k)
            print(f"{k:28s} <- {parent:28s} [{what}]")
            if shown < 2:
                print("    " + prompt.replace("\n", "\n    ") + "\n")
                shown += 1
            have[k] = None
            blocked.discard(k)
    if blocked:
        print(f"\nNo parent available for: {sorted(blocked)}")
    print(f"\nAPI calls: at least {len(todo)}, up to {len(todo) * args.attempts} with retries.")


def cmd_run(args):
    base, out, accepted, new = load_state(args)
    client = None
    mock = args.api == "mock"
    if not mock:
        if not (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")):
            sys.exit("Set GEMINI_API_KEY first (get a key at https://aistudio.google.com/).")
        from google import genai
        client = genai.Client()
    model = args.model or ("gemini-3.1-flash-image" if args.api == "generate" else "gemini-nano-banana-3")

    manifest_path, report_path = out / "manifest.json", out / "report.json"
    manifest = {k: str((out / "accepted" / f"{k}.png").resolve()) for k in new}
    report = read_json(report_path, {})
    todo = pending_keys(args, accepted)
    done = calls = 0

    def save():
        write_json(manifest_path, manifest)
        write_json(report_path, report)

    try:
        while todo and (not args.limit or done < args.limit):
            ready = sorted(((k, choose_parent(k, accepted)) for k in todo if choose_parent(k, accepted)),
                           key=lambda kp: (distance(kp[0], BASE_KEY), kp[0]))
            if not ready:
                break
            progressed = False
            for key, parent_key in ready:
                if args.limit and done >= args.limit:
                    break
                prompt, what = build_prompt(parent_key, key)
                parent = accepted[parent_key]
                entry = {"parent": parent_key, "changed": what, "attempts": []}
                ok = False
                for n in range(1, args.attempts + 1):
                    if calls >= args.max_calls:
                        print(f"Stopped: reached --max-calls {args.max_calls}.")
                        save()
                        return
                    calls += 1
                    t0 = time.time()
                    print(f"  {key}: asking Gemini (attempt {n} of {args.attempts}); this can take up to a minute...")
                    try:
                        def call():
                            if mock:
                                if args.mock_slow:
                                    time.sleep(args.mock_slow)
                                if args.mock_quota_after and calls > args.mock_quota_after:
                                    raise RuntimeError('429 RESOURCE_EXHAUSTED (simulated)')
                                return gen_mock(parent, key, n)
                            if args.api == "interactions":
                                return gen_interactions(client, model, parent, prompt)
                            return gen_generate_content(client, model, parent, prompt)

                        raw = call_with_timeout(call, args.timeout)
                    except Exception as e:  # network, quota, safety block...
                        if is_quota_error(e):
                            raise QuotaStop(str(e)[:200]) from e
                        entry["attempts"].append({"n": n, "error": str(e)[:300]})
                        print(f"  {key} attempt {n}: API error: {str(e)[:120]}")
                        time.sleep(min(30, args.delay * 2 ** n))
                        continue
                    print(f"  {key}: image received in {time.time() - t0:.0f}s, checking...")
                    cand = Image.open(io.BytesIO(raw)).convert("RGB")
                    (out / "attempts" / f"{key}__{n}.png").write_bytes(png_bytes(cand))
                    aspect_off = abs(cand.width / cand.height - base.width / base.height) / (base.width / base.height)
                    if aspect_off > 0.02:
                        entry["attempts"].append({"n": n, "failed": ["aspect_ratio"], "detail": f"{cand.size} vs {base.size}"})
                        print(f"  {key} attempt {n}: FAIL aspect ratio {cand.size}")
                        continue
                    cand = cand.resize(base.size, Image.LANCZOS)
                    checks = qa(base, cand, parent, args)
                    warn = None
                    if mock:
                        got = judge_expected(key)
                        got = {k: got[k] for k in got}
                        jc, warn = judge_verdict(got, key)
                        checks.update(jc)
                    elif not args.no_judge:
                        try:
                            jc, warn = judge_verdict(judge_with_gemini(client, args.judge_model, cand, base), key)
                            checks.update(jc)
                        except Exception as e:
                            warn = f"judge unavailable ({str(e)[:80]}); review this image by eye"
                    failed = [k for k, (passed, _) in checks.items() if not passed]
                    entry["attempts"].append({"n": n, "failed": failed, "checks": {k: v[1] for k, v in checks.items()}, "warning": warn})
                    if not failed:
                        ok = True
                        cand.save(out / "accepted" / f"{key}.png")
                        accepted[key] = cand
                        manifest[key] = str((out / "accepted" / f"{key}.png").resolve())
                        print(f"  {key}: ACCEPTED on attempt {n}" + (f"  (warning: {warn})" if warn else ""))
                        break
                    print(f"  {key} attempt {n}: FAIL {failed}")
                    time.sleep(args.delay)
                entry["status"] = "accepted" if ok else "failed"
                report[key] = entry
                todo.remove(key)
                done += 1
                progressed = progressed or ok
                save()
                time.sleep(0 if mock else args.delay)
            if not progressed:
                break
    except QuotaStop as e:
        print('\nSTOPPED: Google refused or did not answer (usually a 429 rate or quota limit).')
        print('  Nothing is lost: finished images are saved. Wait a few minutes (or until tomorrow if it is a daily limit)')
        print('  and run the same command again. Check your limits in Google AI Studio. Message: ' + str(e))
    except KeyboardInterrupt:
        print('\nInterrupted. Finished images are saved; run the same command again to continue.')

    save()
    contact_sheet({k: accepted[k] for k in manifest}, out / "review.png")
    ok_n = sum(1 for k in report if report[k].get("status") == "accepted")
    failed = [k for k in report if report[k].get("status") == "failed"]
    print(f"\nAccepted {ok_n}. Failed {len(failed)}: {failed}")
    print(f"Left not attempted: {len(todo)}")
    print(f"Review the sheet by eye: {out / 'review.png'}")
    print(f"Then: python3 -I tools/process_images.py --manifest {manifest_path}")


def contact_sheet(images, path, cols=6):
    if not images:
        return
    cw, ch = 200, 318
    rows = (len(images) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cw, rows * ch), "white")
    d = ImageDraw.Draw(sheet)
    for i, (k, im) in enumerate(sorted(images.items())):
        x, y = (i % cols) * cw, (i // cols) * ch
        sheet.paste(im.resize((cw, 300)), (x, y))
        d.text((x + 4, y + 302), k.replace("_", " "), fill=(0, 0, 0))
    sheet.save(path)


def cmd_check(args):
    base = Image.open(args.base).convert("RGB")
    cand = Image.open(args.image).convert("RGB")
    aspect_off = abs(cand.width / cand.height - base.width / base.height) / (base.width / base.height)
    if aspect_off > 0.02:
        sys.exit(f"FAIL aspect ratio: {cand.size} vs base {base.size}")
    cand = cand.resize(base.size, Image.LANCZOS)
    parent = Image.open(args.parent).convert("RGB").resize(base.size) if args.parent else base
    checks = qa(base, cand, parent, args)
    warn = None
    if args.target and not args.no_judge:
        if not (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")):
            warn = "no API key: skipped the button/lapel reading; count the buttons yourself"
        else:
            from google import genai
            jc, warn = judge_verdict(judge_with_gemini(genai.Client(), args.judge_model, cand, base), args.target)
            checks.update(jc)
    for name, (passed, detail) in checks.items():
        print(f"{'PASS' if passed else 'FAIL'}  {name:20s} {detail}")
    if warn:
        print(f"WARN  {warn}")
    sys.exit(0 if all(p for p, _ in checks.values()) else 1)


def main():
    try:
        sys.stdout.reconfigure(line_buffering=True)
    except Exception:
        pass
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    def common(p):
        p.add_argument("--base", required=True, help="the approved base image (single_2_notch_standard)")
        p.add_argument("--max-outside", type=float, default=0.5, help="max %% of image allowed to change outside the jacket")
        p.add_argument("--min-iou", type=float, default=0.98, help="min outline overlap with the base")
        p.add_argument("--min-change", type=float, default=0.2, help="min %% of image that must change vs the parent")
        p.add_argument("--judge-model", default="gemini-2.5-flash", help="vision model that reads buttons/lapel (change if unavailable)")
        p.add_argument("--no-judge", action="store_true", help="skip the AI button/lapel reading")

    def gen(p):
        common(p)
        p.add_argument("--out", default="generated")
        p.add_argument("--existing", default=str(Path(__file__).resolve().parent.parent / "src" / "assets" / "suits"))
        p.add_argument("--only", nargs="*", help="only these variant keys")
        p.add_argument("--attempts", type=int, default=3)
        p.add_argument("--delay", type=float, default=3.0, help="seconds between calls")

    p = sub.add_parser("plan"); gen(p)
    p = sub.add_parser("run"); gen(p)
    p.add_argument("--api", choices=["interactions", "generate", "mock"], default="interactions")
    p.add_argument("--model", help="image model id (default depends on --api)")
    p.add_argument("--limit", type=int, default=0, help="stop after this many variants (try 2 first)")
    p.add_argument("--max-calls", type=int, default=120, help="hard cap on API calls")
    p.add_argument("--mock-quota-after", type=int, default=0, help=argparse.SUPPRESS)
    p.add_argument("--mock-slow", type=float, default=0, help=argparse.SUPPRESS)
    p.add_argument("--timeout", type=float, default=150, help="give up on one call after this many seconds")
    p = sub.add_parser("check"); common(p)
    p.add_argument("image"); p.add_argument("--parent"); p.add_argument("--target", help="expected variant key, enables the AI reading")

    args = ap.parse_args()
    {"plan": cmd_plan, "run": cmd_run, "check": cmd_check}[args.cmd](args)


if __name__ == "__main__":
    main()
