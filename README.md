# Suit configurator (React + Vite)

Picture-on-picture configurator: real jacket images (generated with Gemini), recoloured in the browser.

## Run
    npm install
    npm run dev            # development
    npm run build:single   # one self-contained HTML file in dist-single/

## How it works
- `src/variants.js`  the jacket images we have, and the picker that chooses the nearest one
  (shows "Preview approximate" when the exact combination has no image yet).
- `src/recolor.js`   recolours fabric and tie using a mask per image, keeping the photo's folds and shading.
- `src/config.js`    options, rules, pricing, order spec. Options with no `preview: true` are saved with the
  order but not drawn yet (trousers, waistcoat).
- `tools/process_model.py`  turns the generated on-model jacket images into transparent WebP + mask PNG (aligns them to the master first).

## Adding a jacket image
1. Generate it in Gemini by editing the base image (one change at a time).
2. Put it in the folder of raw images (named `style_buttons_lapel_width.png`) and run `npm run images -- "<folder>"`. Use `--only key1,key2` to redo just a few.
3. Add a row to VARIANTS in `src/variants.js`.

## Next
Back and inside views, more lapel/button combinations, trousers/waistcoat images, a real cart (`onAddToCart` prop on App).

## Generating the rest of the jacket images (tools/generate_variants.py)
    pip install google-genai pillow numpy
    export GEMINI_API_KEY=...            # from https://aistudio.google.com/
    python3 tools/generate_variants.py plan --base path/to/base.jpg          # no cost: shows the plan + prompts
    python3 tools/generate_variants.py run  --base path/to/base.jpg --limit 2 # try two first
    python3 tools/generate_variants.py run  --base path/to/base.jpg           # then the rest (resumable)
    python3 -I tools/process_model.py "<folder of images>"    # make web assets; the app picks them up
- Each new image is an edit of a neighbour that differs in ONE thing; every result is checked against the base
  (nothing may change outside the jacket, same outline, white background, must actually change) and read by a vision
  model (button count, single/double, lapel type). Failures retry, then appear in `generated/report.json`.
- Always look at `generated/review.png` before processing: the checks catch most failures, not all.
- `check` runs the same tests on an image you made by hand in the Gemini app.
- Subtle lapel-width edits change ~0.25% of the image; `--min-change` (default 0.2) can be tuned if good ones are rejected.
- The real Gemini calls (`--api interactions` or `--api generate`, and the vision `--judge-model`) could not be run
  in the build environment. Model IDs change: if a call errors, check the current names in AI Studio and pass `--model`.

## Recolouring quality (src/recolor.js, top of the file)
The grey photo gives only light and shadow; the colour is multiplied on in linear light (nothing is added).
- `SHEEN` (0 matte … 1 as shiny as the photo), `SHADOW_FLOOR`, `MAX_SHADE`, `DEPTH` (fold strength), `EDGE_SHADE`.
- The masks come from `tools/process_model.py` (jacket+trousers in R, tie in G, outline flag in B; hair, skin, shirt and shoes are left alone). If you change the
  masks or add images, rerun it; the neck area has its own stricter shirt rule.
