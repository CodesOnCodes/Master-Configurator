// The jacket images we have, found automatically from the files in src/assets/suits.
// File names are  style_buttons_lapel_width.webp  (for example double_4_peak_wide.webp).
// To add a variant: put its image in a folder and run tools/process_model.py. Nothing to edit here.
const files = import.meta.glob('./assets/suits/*.webp');
export const VARIANTS = Object.keys(files)
  .map((path) => path.split('/').pop().replace('.webp', ''))
  .map((key) => {
    const [style, buttons, lapel, width] = key.split('_');
    return { key, style, buttons, lapel, width };
  });

// Jacket style matters most, then buttons, then lapel type, then width.
const WEIGHTS = { style: 100, buttons: 30, lapel: 10, width: 3 };

/** Pick the best image for a config. `exact` is false when we only have a near match. */
export function resolveVariant(c) {
  const want = { style: c.style, buttons: c.buttons, lapel: c.lapel, width: c.lapelWidth };
  let best = null;
  let bestScore = -1;
  for (const v of VARIANTS) {
    const score = Object.keys(WEIGHTS).reduce((s, k) => s + (v[k] === want[k] ? WEIGHTS[k] : 0), 0);
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  const exact = Object.keys(WEIGHTS).every((k) => best[k] === want[k]);
  return { variant: best, exact };
}
