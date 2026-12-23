// Recolours the grey suit in the browser. Each variant ships with a mask
// (R = jacket/trousers, G = tie). Inside the mask we keep only the photo's
// LIGHT AND SHADOW (a "shade" value per pixel) and multiply it onto the new
// colour in linear light. Nothing is added on top, so shadows keep the hue of the
// fabric and highlights don't wash out to white.
//
// On top of that the cloth is painted the way woven wool looks, not as one flat colour:
//  - melange: each fabric is two close yarn colours (`color`, `yarn`) mixed at fibre scale, with faint cloudiness;
//  - sheen: highlights turn slightly silvery (less saturated), deep folds lose a little colour;
//  - stripes / windowpane are fine, soft, slightly broken chalk lines, and Prince of Wales / herringbone are
//    drawn as their weaves; all of them shift with the folds
//    (they follow a blurred copy of the photo's shading), so they drape instead of sitting on top.

//
// Jacket and trousers can be cut from two different cloths. Which pixels are trousers: on the model, the
// variant's `<key>.parts.png` (made by tools/split_parts.py; 255 = trousers, soft one-pixel seam); in the
// garment view, everything right of the report's `split` x (the jacket and trousers lie apart there).

import ghostLayout from './assets/ghost_report.json';
import adjusters from './assets/views/adjusters.json';

// Two picture sets with the same keys: 'suits' (on the model) and 'ghost' (the garment on its own); 'ghost/back' is
// the garment from behind (jacket__<vent>, trousers__<fit>_<cuffs>_<backPockets>); 'views' the model's other sides;
// 'open' the jackets worn open (same keys as 'suits', tools/process_open.py).
const urls = import.meta.glob(['./assets/suits/*', './assets/open/*.webp', './assets/open/*.png', './assets/ghost/*', './assets/ghost/back/*.webp', './assets/ghost/back/*.png', './assets/ghost/open/*.webp', './assets/ghost/open/*.png', './assets/views/*.webp', './assets/views/*.png', './assets/ghost/vest/*.webp', './assets/ghost/vest/*.png', './assets/ghost/adjusters/*.webp', './assets/ghost/adjusters/*.png', './assets/pockets/*.webp', './assets/pockets/*.plain.png'], { eager: true, query: '?url', import: 'default' });
const urlFor = (set, key, ext) => urls[`./assets/${set}/${key}.${ext}`];
// where the buttons are in each picture: [[x, y, r], ...] per key (tools/find_buttons.py)
const buttonFiles = import.meta.glob(['./assets/suits/buttons.json', './assets/open/buttons.json', './assets/ghost/buttons.json', './assets/ghost/back/buttons.json', './assets/ghost/open/buttons.json', './assets/views/buttons.json', './assets/ghost/vest/buttons.json'], { eager: true, import: 'default' });
// pocket styles (tools/process_pockets.py): soft-edged patches, and where each picture's own pockets are
const pocketFiles = import.meta.glob('./assets/pockets/pockets.json', { eager: true, import: 'default' });
const POCKETS = Object.values(pocketFiles)[0] ?? null;
const buttonsFor = (set, key) => buttonFiles[`./assets/${set}/buttons.json`]?.[key] ?? null;

// --- tuning knobs ---------------------------------------------------------
const SHEEN = 0.7;        // 0 = fully matte, 1 = keep the photo's highlights as they are
const SHADOW_FLOOR = 0.14; // darkest shade allowed (stops pure black patches)
const MAX_SHADE = 1.6;     // brightest shade allowed
const EDGE_SHADE = 0.8;    // outline pixels are never lighter than this
const DEPTH = 1.0;         // >1 exaggerates folds, <1 flattens them
const MELANGE = 0.55;      // how much the second yarn colour shows (0 = flat colour)
const CLOUD = 0.035;       // faint, large-scale unevenness of the cloth (fraction of brightness)
const SILVER = 0.4;        // how far the brightest highlights lose their colour (wool sheen)
const SHADOW_GREY = 0.25;  // how far the deepest folds lose their colour
const MATCH = 1.0;         // 1 = every cloth shows the photo's steps of lightness in its folds (depthCurve), 0 = off
const DEPTH_MIN = 0.9;     // ... but a pale cloth's shading is never flattened below this power
const DEPTH_MAX = 1.9;     // ... nor a near-black cloth's deepened beyond it
const CURVE_N = 1024, CURVE_K = (CURVE_N - 1) / (MAX_SHADE - SHADOW_FLOOR); // (depthCurve's table of shades)
const curveIndex = (s) => (s <= SHADOW_FLOOR ? 0 : s >= MAX_SHADE ? CURVE_N - 1 : ((s - SHADOW_FLOOR) * CURVE_K + 0.5) | 0);
const BAND_FADE = 8;      // rows over which another waistband (side adjusters) blends into the trousers below it
const DRAPE = 6;          // how many pixels stripes and checks shift across a fold (a gentle bend, not a wobble)

// sRGB <-> linear lookup tables (fast, and accurate enough)
const TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
const LUT_N = 4096;
const TO_SRGB = new Uint8ClampedArray(LUT_N + 1);
for (let i = 0; i <= LUT_N; i++) {
  const l = i / LUT_N;
  TO_SRGB[i] = Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055));
}
const toSrgb = (lin) => TO_SRGB[lin <= 0 ? 0 : lin >= 1 ? LUT_N : (lin * LUT_N + 0.5) | 0];

const cache = new Map();
// Prepared pictures kept in memory, the most recently used first out of reach of trimming: each is about 20 MB,
// and a phone that kept every picture it had shown slowed down. A picture let go is prepared again if needed.
const CACHE_MAX = 8;
function remember(id, make) {
  let v = cache.get(id);
  if (v) cache.delete(id); // (moved to the newest end)
  else v = make();
  cache.set(id, v);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return v;
}
const loadImg = (src) =>
  new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
function pixels(img) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  return x.getImageData(0, 0, c.width, c.height);
}

/** Turn the photo's brightness into a per-pixel shade (1 = average, <1 shadow, >1 highlight). */
function shadeMap(img, mask) {
  const n = img.width * img.height;
  const lum = new Float32Array(n);
  let fs = 0, fn = 0, ts = 0, tn = 0;
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const l = 0.2126 * TO_LIN[img.data[i]] + 0.7152 * TO_LIN[img.data[i + 1]] + 0.0722 * TO_LIN[img.data[i + 2]];
    lum[p] = l;
    if (mask.data[i] > 200) { fs += l; fn++; }
    if (mask.data[i + 1] > 200) { ts += l; tn++; }
  }
  const fabricRef = fs / (fn || 1);
  const tieRef = ts / (tn || 1);
  const shade = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    if (mask.data[i] === 0 && mask.data[i + 1] === 0) continue;
    const ref = mask.data[i + 1] > mask.data[i] ? tieRef : fabricRef;
    let s = Math.pow(lum[p] / ref, DEPTH);
    if (s > 1) s = 1 + (s - 1) * SHEEN; // soften shine
    shade[p] = s < SHADOW_FLOOR ? SHADOW_FLOOR : s > MAX_SHADE ? MAX_SHADE : s;
    if (mask.data[i + 2] > 0 && shade[p] > EDGE_SHADE) shade[p] = EDGE_SHADE; // no light fringe on the outline
  }
  // (how often each shade occurs on the cloth, in depthCurve's steps: to keep each cloth's average its colour)
  const hist = new Float32Array(CURVE_N);
  for (let p = 0, i = 0; p < n; p++, i += 4) if (mask.data[i] > 200) hist[curveIndex(shade[p])]++;
  shade.hist = hist;
  shade.ref = fabricRef; // (the photo's own cloth brightness: `depthCurve` matches each cloth's contrast to it)
  return shade;
}

/** True when `set/key` has a picture (for the views, which may not all exist). */
export const hasPicture = (set, key) => Boolean(urlFor(set, key, 'webp'));

/**
 * The jacket pictures' masking took parts of the white shirt for the white backdrop (they touch it): the left
 * half of the collar and the left cuff under the sleeve came out see-through, and showed the page behind them
 * instead of the shirt (and its colour). The browser keeps no colour under a see-through pixel, so these are
 * made opaque and painted from the shirt around them (a smooth blend inward from the patch's edges): the
 * see-through runs that have the man on both sides (across the collar; down from the sleeve to the hand at the
 * cuffs), and the small see-through specks left inside such a patch. Returns the pixels made so (1), for shirtMap.
 */
function closeSeeThrough(img) {
  const { width: w, height: h, data: d } = img;
  const opaque = (p) => d[p * 4 + 3] >= 200;
  const restored = new Uint8Array(w * h);
  const runs = (from, to, len, at) => {
    // one line of pixels at(k), k in [from, to): see-through runs with opaque pixels at both ends
    let k = from;
    while (k < to) {
      if (opaque(at(k))) { k++; continue; }
      const s = k;
      while (k < to && !opaque(at(k))) k++;
      if (s > from && k < to && k - s <= len) for (let j = s; j < k; j++) restored[at(j)] = 1;
    }
  };
  const ny0 = Math.round(h * 0.11), ny1 = Math.round(h * 0.24), nx0 = Math.round(w * 0.3), nx1 = Math.round(w * 0.7);
  for (let y = ny0; y < ny1; y++) runs(nx0, nx1, Math.round(w * 0.1), (x) => y * w + x);
  const cy0 = Math.round(h * 0.47), cy1 = Math.round(h * 0.58);
  for (let x = 0; x < w; x++) runs(cy0, cy1, 40, (y) => y * w + x);
  // (thin slivers, a pixel or two wide, along the jacket's outline are backdrop, not shirt)
  const lab = new Uint8Array(w * h);
  for (let p0 = 0; p0 < w * h; p0++) {
    if (!restored[p0] || lab[p0]) continue;
    const piece = [p0], stack = [p0];
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    lab[p0] = 1;
    while (stack.length) {
      const p = stack.pop(), px = p % w, py = (p / w) | 0;
      if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
      for (const q of [p - w, p + w, px > 0 ? p - 1 : -1, px < w - 1 ? p + 1 : -1]) {
        if (q >= 0 && q < w * h && restored[q] && !lab[q]) { lab[q] = 1; piece.push(q); stack.push(q); }
      }
    }
    if (x1 - x0 < 3 || y1 - y0 < 3) for (const p of piece) restored[p] = 0;
  }
  // small see-through specks left inside, within the boxes
  const boxes = [[nx0, ny0, nx1, ny1], [0, cy0, w, cy1]];
  const seen = new Uint8Array(w * h);
  for (const [x0, y0, x1, y1] of boxes) {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const p0 = y * w + x;
        if (seen[p0] || restored[p0] || opaque(p0)) continue;
        // (each see-through piece is flooded whole: a piece cut short would leave the rest of the backdrop
        // looking like closed specks to the next flood)
        const piece = [p0], stack = [p0];
        let open = false;
        seen[p0] = 1;
        while (stack.length) {
          const p = stack.pop();
          const px = p % w, py = (p / w) | 0;
          if (px <= x0 || px >= x1 - 1 || py <= y0 || py >= y1 - 1) { open = true; continue; }
          for (const q of [p - w, p + w, p - 1, p + 1]) {
            if (!seen[q] && !restored[q] && !opaque(q)) { seen[q] = 1; piece.push(q); stack.push(q); }
          }
        }
        if (!open && piece.length < 80) for (const p of piece) restored[p] = 1;
      }
    }
  }
  // paint them: start light grey, then let each take the average of its neighbours that are shirt (light,
  // neutral, opaque) or already painted, a few dozen times
  const list = [];
  for (let p = 0; p < w * h; p++) if (restored[p]) list.push(p);
  const shirtish = (p) => {
    const i = p * 4, mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    return opaque(p) && !restored[p] && mx >= 170 && mx - mn <= 0.1 * mx + 4;
  };
  const val = new Float32Array(w * h);
  for (const p of list) val[p] = 240;
  const fixed = (p) => (shirtish(p) ? (val[p] = d[p * 4 + 1], 1) : restored[p] ? 1 : 0);
  for (let it = 0; it < 40; it++) {
    for (const p of list) {
      let sum = 0, n = 0;
      for (const q of [p - w, p + w, p - 1, p + 1]) if (q >= 0 && q < w * h && fixed(q)) { sum += val[q]; n++; }
      if (n) val[p] = sum / n;
    }
  }
  for (const p of list) {
    const v = Math.round(val[p]);
    d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = v;
    d[p * 4 + 3] = 255;
  }
  return restored;
}

/**
 * The backdrop that the pictures keep opaque: the floor under the shoes (white with a soft grey shadow) and the
 * white seen between an arm and the body or a hand and the leg. On the page's own background these showed as
 * white patches; they become see-through, keeping only their shadow (black at the shadow's strength).
 * The shoes are kept whole: their bright reflections lie inside the dark leather.
 */
function backdropToShadow(img, mask) {
  const { width: w, height: h, data: d } = img;
  const m = mask.data;
  const n = w * h;
  const lum = (p) => 0.2126 * d[p * 4] + 0.7152 * d[p * 4 + 1] + 0.0722 * d[p * 4 + 2];
  const neutralLight = (p) => {
    const i = p * 4, mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    return d[i + 3] >= 200 && m[i] <= 100 && m[i + 1] <= 100 && mx >= 150 && mx - mn <= 0.1 * mx + 6;
  };
  const toShadow = (p) => {
    const a = Math.min(255, Math.max(0, (255 - lum(p)) * 1.1));
    d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = 0;
    d[p * 4 + 3] = Math.round(a);
  };
  // the floor: below the knees, light and neutral, outside the shoes (dark leather, closed over its shine)
  const y0 = Math.round(h * 0.86);
  const dark = new Uint8Array(n);
  for (let p = y0 * w; p < n; p++) {
    const i = p * 4;
    if (d[i + 3] >= 128 && Math.max(d[i], d[i + 1], d[i + 2]) < 100) dark[p] = 1;
  }
  const grown = grow(dark, w, h, 6);
  // (the shine is closed in: what the grown leather encloses, seen from the band's edges, is shoe)
  const out = new Uint8Array(n), stack = [];
  for (let y = y0; y < h; y++) for (const x of [0, w - 1]) { const p = y * w + x; if (!grown[p] && !out[p]) { out[p] = 1; stack.push(p); } }
  for (let x = 0; x < w; x++) for (const y of [y0, h - 1]) { const p = y * w + x; if (!grown[p] && !out[p]) { out[p] = 1; stack.push(p); } }
  while (stack.length) {
    const p = stack.pop(), x = p % w;
    for (const q of [p - w, p + w, x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1]) {
      if (q >= y0 * w && q < n && !grown[q] && !out[q]) { out[q] = 1; stack.push(q); }
    }
  }
  // (the shoe: its leather and what it encloses; the grown rim around it is floor again)
  const inShoe = new Uint8Array(n);
  for (let p = y0 * w; p < n; p++) if (dark[p] || (!out[p] && !grown[p])) inShoe[p] = 1;
  const shoe = grow(inShoe, w, h, 1);
  for (let p = y0 * w; p < n; p++) if (!shoe[p] && neutralLight(p)) toShadow(p);
  // the backdrop between arm and body, hand and leg: pieces of light neutral that are nearly all pure white
  // (the shirt never is), below the collar
  // (the pieces stay below 25% of the height; one that touches the tie is shirt, beside the tie)
  const lab = new Uint8Array(n);
  const g0 = Math.round(h * 0.25) * w;
  for (let p = g0; p < y0 * w; p++) {
    if (lab[p] || !neutralLight(p)) continue;
    const piece = [p];
    let pure = 0, byTie = false;
    lab[p] = 1;
    stack.push(p);
    while (stack.length) {
      const q0 = stack.pop(), x = q0 % w;
      if (Math.min(d[q0 * 4], d[q0 * 4 + 1], d[q0 * 4 + 2]) >= 247) pure++;
      for (const q of [q0 - w, q0 + w, x > 0 ? q0 - 1 : -1, x < w - 1 ? q0 + 1 : -1]) {
        if (q < g0 || q >= y0 * w) continue;
        if (m[q * 4 + 1] > 100) byTie = true;
        if (!lab[q] && neutralLight(q)) { lab[q] = 1; piece.push(q); stack.push(q); }
      }
    }
    if (!byTie && piece.length >= 15 && pure >= 0.45 * piece.length) for (const q of piece) toShadow(q);
  }
}

/** The pocket patch a picture takes for the chosen pockets (`pk`: { jacket, vest } styles), or null. */
function pocketFor(set, key, pk) {
  if (!pk || !POCKETS) return null;
  const family = set === 'suits' || set === 'open' ? 'jacket'
    : set === 'ghost' || set === 'ghost/open' ? 'ghost_jacket'
    : set === 'views' && key.startsWith('front_vest__') ? 'vest'
    : set === 'ghost/vest' && key.startsWith('front__') ? 'ghost_vest' : null;
  const style = family === 'jacket' || family === 'ghost_jacket' ? pk.jacket : family ? pk.vest : null;
  const name = `${family}__${style}`;
  const box = style && POCKETS.patches[name];
  const at = POCKETS.targets[`${set}/${key}`];
  const url = urls[`./assets/pockets/${name}.webp`];
  const plain = urls[`./assets/pockets/${name}.plain.png`];
  return box && at && url ? { box, at, url, plain, old: POCKETS.old[family] } : null;
}

// a weighted gaussian blur (sum and weight blurred alike) on a small grid, separable
function blurGrid(v, w, h, sigma) {
  const r = Math.ceil(sigma * 3), k = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) { const xx = x + i; if (xx >= 0 && xx < w) s += v[y * w + xx] * k[i + r]; }
    t[y * w + x] = s;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) { const yy = y + i; if (yy >= 0 && yy < h) s += t[yy * w + x] * k[i + r]; }
    o[y * w + x] = s;
  }
  return o;
}

/**
 * Other pockets (tools/process_pockets.py): the style's patch, taken from the owner's picture of ONE jacket or
 * waistcoat, laid on this picture at its own pockets (a shift per side, found by the tool). The patch holds the
 * pockets' detail as a ratio to its own broad shading; here it is multiplied by this picture's broad shading (the
 * cloth's light round the pockets, the old pockets left out), so it takes this picture's light. Only on the top
 * garment's cloth; the old pockets' few pixels the cloth mask left out (their deepest shadow) become cloth.
 */
const POCKET_GRID = 4;
// The patch (and its plain map) on one side, scaled by (kx, ky) about (cx, cy), in the patch's own box: the jacket
// worn open, whose fronts swing out and show their flaps foreshortened (src/assets/open/).
function scalePatch(src, box, side, kx, ky, cx, cy) {
  const out = new Uint8ClampedArray(src.length);
  for (let py = 0; py < box.h; py++) for (let px = 0; px < box.w; px++) {
    const x = box.x + px;
    if ((x < box.split) !== (side === 0)) continue;
    const sx = cx + (x + 0.5 - cx) / kx - 0.5 - box.x, sy = cy + (box.y + py + 0.5 - cy) / ky - 0.5 - box.y;
    const x0 = Math.floor(sx), y0 = Math.floor(sy), tx = sx - x0, ty = sy - y0;
    if (x0 < 0 || y0 < 0 || x0 + 1 >= box.w || y0 + 1 >= box.h) continue;
    // (only from this side's own half of the patch)
    if ((box.x + x0 < box.split) !== (side === 0) || (box.x + x0 + 1 < box.split) !== (side === 0)) continue;
    const a = (y0 * box.w + x0) * 4, b = a + 4, c = a + box.w * 4, d = c + 4, o = (py * box.w + px) * 4;
    for (let k = 0; k < 4; k++) {
      out[o + k] = (src[a + k] * (1 - tx) + src[b + k] * tx) * (1 - ty) + (src[c + k] * (1 - tx) + src[d + k] * tx) * ty;
    }
  }
  return out;
}

/** The pieces of a 0/1 map (4-connected) of at least `min` pixels. */
function bigPieces(m, w, h, min) {
  const n = w * h, out = new Uint8Array(n), seen = new Uint8Array(n), stack = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (!m[s] || seen[s]) continue;
    let top = 0, k = 0;
    const piece = [];
    stack[top++] = s; seen[s] = 1;
    while (top) {
      const p = stack[--top];
      piece.push(p); k++;
      const x = p % w;
      if (x > 0 && m[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[top++] = p - 1; }
      if (x < w - 1 && m[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[top++] = p + 1; }
      if (p >= w && m[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[top++] = p - w; }
      if (p < n - w && m[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[top++] = p + w; }
    }
    if (k >= min) for (const p of piece) out[p] = 1;
  }
  return out;
}

function applyPockets(img, mask, parts, patchImg, pocket, plainImg = null) {
  const w = img.width, h = img.height;
  const io = img.data, mo = mask.data;
  const P0 = pixels(patchImg).data;
  const plain0 = plainImg ? pixels(plainImg).data : null;
  const lum0 = new Float32Array(w * h); // (this picture's own brightness, before the patch)
  for (let p = 0, i = 0; p < w * h; p++, i += 4) lum0[p] = 0.299 * io[i] + 0.587 * io[i + 1] + 0.114 * io[i + 2];
  const { box, at, old } = pocket;
  const cloth = (p) => mo[p * 4] > 127 && parts[p] < 128 && io[p * 4 + 3] > 200;
  for (let side = 0; side < 2; side++) {
    // [dx, dy, gain, score] or, for a jacket worn open, [dx, dy, gain, score, kx, ky]: the patch scaled about
    // this side's old flap centre, then moved by (dx, dy); null where no flap shows (the garment worn open: the
    // front curls round it), and the side is left as photographed
    if (!at[side]) continue;
    const [dx, dy, , , kx = 1, ky = 1] = at[side];
    const onSide = (x) => (x < box.split) === (side === 0);
    const mine = old.filter(([x0, , x1]) => onSide((x0 + x1) / 2));
    const ocx = mine.length ? (mine[0][0] + mine[0][2]) / 2 : box.split, ocy = mine.length ? (mine[0][1] + mine[0][3]) / 2 : box.y + box.h / 2;
    const scaled = kx !== 1 || ky !== 1;
    const P = scaled ? scalePatch(P0, box, side, kx, ky, ocx, ocy) : P0;
    const plain = plain0 && scaled ? scalePatch(plain0, box, side, kx, ky, ocx, ocy) : plain0;
    const olds = mine.map(([x0, y0, x1, y1]) => [
      Math.round(ocx + (x0 - ocx) * kx) + dx, Math.round(ocy + (y0 - ocy) * ky) + dy,
      Math.round(ocx + (x1 - ocx) * kx) + dx, Math.round(ocy + (y1 - ocy) * ky) + dy]);
    // the old pockets' pixels under the patch are cloth (their darkest shadow is not in the cloth mask)
    for (const [x0, y0, x1, y1] of olds) {
      for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) {
        const px = x - dx - box.x, py = y - dy - box.y;
        if (px < 0 || py < 0 || px >= box.w || py >= box.h || P[(py * box.w + px) * 4 + 3] < 128) continue;
        const p = y * w + x, i = p * 4;
        if (io[i + 3] > 200 && mo[i + 1] < 64 && parts[p] < 128) { mo[i] = 255; mo[i + 2] = 0; }
      }
    }
    // this picture's broad shading round the patch, on a coarse grid: a narrow blur, and a wide one where the
    // narrow one has too little cloth (inside the old pockets)
    const M = 48;
    const X0 = Math.max(0, box.x + dx - M), Y0 = Math.max(0, box.y + dy - M);
    const X1 = Math.min(w, box.x + dx + box.w + M), Y1 = Math.min(h, box.y + dy + box.h + M);
    const gw = Math.ceil((X1 - X0) / POCKET_GRID), gh = Math.ceil((Y1 - Y0) / POCKET_GRID);
    const sum = new Float32Array(gw * gh), wt = new Float32Array(gw * gh);
    const inOld = (x, y) => olds.some(([x0, y0, x1, y1]) => x >= x0 - 6 && x < x1 + 6 && y >= y0 - 6 && y < y1 + 6);
    for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
      const p = y * w + x;
      if (!cloth(p) || inOld(x, y)) continue;
      const i = p * 4, q = (((y - Y0) / POCKET_GRID) | 0) * gw + (((x - X0) / POCKET_GRID) | 0);
      sum[q] += 0.299 * io[i] + 0.587 * io[i + 1] + 0.114 * io[i + 2];
      wt[q]++;
    }
    const n8 = blurGrid(sum, gw, gh, 8 / POCKET_GRID), d8 = blurGrid(wt, gw, gh, 8 / POCKET_GRID);
    const n24 = blurGrid(sum, gw, gh, 24 / POCKET_GRID), d24 = blurGrid(wt, gw, gh, 24 / POCKET_GRID);
    const full = POCKET_GRID * POCKET_GRID;
    const T = new Float32Array(gw * gh);
    for (let q = 0; q < T.length; q++) {
      const k = Math.min(1, d8[q] / (0.3 * full));
      T[q] = (d8[q] > 0 ? n8[q] / d8[q] : 0) * k + (d24[q] > 0 ? n24[q] / d24[q] : 0) * (1 - k);
    }
    const Tat = (x, y) => {
      const fx = Math.min(gw - 1, Math.max(0, (x - X0 + 0.5) / POCKET_GRID - 0.5)), fy = Math.min(gh - 1, Math.max(0, (y - Y0 + 0.5) / POCKET_GRID - 0.5));
      const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      const a = T[y0 * gw + x0] + (T[y0 * gw + x1] - T[y0 * gw + x0]) * tx;
      const b = T[y1 * gw + x0] + (T[y1 * gw + x1] - T[y1 * gw + x0]) * tx;
      return a + (b - a) * ty;
    };
    // the patch in this picture's light (v), and the weave: outside the old pockets its plain cloth takes this
    // picture's own weave at the same pixel (the fine detail, brightness less its 7 x 7 mean) instead of the owner's
    // picture's, so it matches the cloth round it
    const bw = box.w, bh = box.h;
    const v = new Float32Array(bw * bh * 3), vl = new Float32Array(bw * bh), ok = new Uint8Array(bw * bh);
    for (let py = 0; py < bh; py++) for (let px = 0; px < bw; px++) {
      const x = box.x + px + dx, y = box.y + py + dy, q = py * bw + px, j = q * 4;
      if (!onSide(box.x + px) || x < 0 || x >= w || y < 0 || y >= h || !P[j + 3] || !cloth(y * w + x)) continue;
      const t = Tat(x, y) / 128;
      for (let c = 0; c < 3; c++) v[q * 3 + c] = Math.min(255, P[j + c] * t);
      vl[q] = 0.299 * v[q * 3] + 0.587 * v[q * 3 + 1] + 0.114 * v[q * 3 + 2];
      ok[q] = 1;
    }
    const tOk = (x, y) => x >= 0 && y >= 0 && x < w && y < h && cloth(y * w + x) && !inOld(x, y);
    const pOk = (x, y) => x >= 0 && y >= 0 && x < bw && y < bh && ok[y * bw + x];
    // brightness less its 7 x 7 mean over usable pixels, from summed-area tables over the patch's box (+3 px)
    const R3 = 3, ow = bw + 2 * R3, oh = bh + 2 * R3, SW = ow + 1;
    const table = (okAt, get) => {
      const S = new Float64Array(SW * (oh + 1)), K = new Int32Array(SW * (oh + 1));
      for (let yy = 0; yy < oh; yy++) {
        let rs = 0, rk = 0;
        for (let xx = 0; xx < ow; xx++) {
          if (okAt(xx - R3, yy - R3)) { rs += get(xx - R3, yy - R3); rk++; }
          S[(yy + 1) * SW + xx + 1] = S[yy * SW + xx + 1] + rs;
          K[(yy + 1) * SW + xx + 1] = K[yy * SW + xx + 1] + rk;
        }
      }
      return (px, py) => { // (px, py in the patch's box)
        const a = py, b = py + 2 * R3 + 1, c = px, d = px + 2 * R3 + 1;
        const k = K[b * SW + d] - K[a * SW + d] - K[b * SW + c] + K[a * SW + c];
        return k ? get(px, py) - (S[b * SW + d] - S[a * SW + d] - S[b * SW + c] + S[a * SW + c]) / k : 0;
      };
    };
    const tx0 = box.x + dx, ty0 = box.y + dy;
    const fineT = table((px, py) => tOk(tx0 + px, ty0 + py), (px, py) => lum0[(ty0 + py) * w + tx0 + px]);
    const fineP = table(pOk, (px, py) => vl[py * bw + px]);
    // inside an old pocket this picture has no plain cloth to lend (copying it from above brought seams along): there
    // the patch keeps its own weave, its contrast raised to this picture's (measured round the old pockets)
    let sT = 0, sP = 0, nT = 0, nP = 0;
    for (let py = 0; py < bh; py += 2) for (let px = 0; px < bw; px += 2) {
      const q = py * bw + px;
      if (!ok[q] || !plain || plain[q * 4] < 200) continue;
      const x = box.x + px + dx, y = box.y + py + dy;
      if (inOld(x, y)) { const f = fineP(px, py); sP += f * f; nP++; }
      else if (tOk(x, y)) { const f = fineT(px, py); sT += f * f; nT++; }
    }
    const gain = scaled ? 1 : nT > 50 && nP > 50 ? Math.min(3, Math.max(1, Math.sqrt(sT / nT) / Math.max(0.5, Math.sqrt(sP / nP)))) : 1;
    for (let py = 0; py < bh; py++) {
      const y = box.y + py + dy;
      for (let px = 0; px < bw; px++) {
        const q = py * bw + px;
        if (!ok[q]) continue;
        const x = box.x + px + dx, p = y * w + x, i = p * 4, j = q * 4;
        let add = 0;
        const pl = plain ? plain[j] / 255 : 0;
        if (pl > 0.02) {
          if (inOld(x, y)) add = pl * (gain - 1) * fineP(px, py);
          else if (tOk(x, y)) add = pl * (fineT(px, py) - fineP(px, py));
        }
        const a = P[j + 3] / 255;
        for (let c = 0; c < 3; c++) io[i + c] = Math.round(io[i + c] * (1 - a) + Math.max(0, Math.min(255, v[q * 3 + c] + add)) * a);
      }
    }
  }
}

/**
 * The garment view's pictures: opaque pieces the masks left as neither cloth nor lining kept the photo's grey in
 * every colour (a grey band along the top of the jacket's neck, the dark lining hem at the foot of a single-breasted
 * jacket's opening, black specks in the cloth's deepest shadows). Each piece becomes what it is: on the jacket, the
 * back of the collar (mid grey) is cloth, a dark piece takes the side it touches more (lining or cloth); on the
 * waistcoat, the back neck is its satin back. Light pieces (the buckles' metal) stay as photographed.
 */
function ghostGaps(img, mask, vest) {
  const w = img.width, h = img.height, d = img.data, m = mask.data;
  const gap = (p) => d[p * 4 + 3] > 16 && m[p * 4] < 128 && m[p * 4 + 1] < 128;
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !gap(s)) continue;
    const piece = [];
    let cloth = 0, lining = 0, lum = 0, solid = 0;
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const p = stack.pop();
      piece.push(p);
      const i = p * 4;
      if (d[i + 3] > 128) { solid++; lum += Math.max(d[i], d[i + 1], d[i + 2]); }
      const x = p % w, y = (p / w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q < 0 || seen[q]) continue;
        if (gap(q)) { seen[q] = 1; stack.push(q); continue; }
        if (m[q * 4] > 127) cloth++;
        else if (m[q * 4 + 1] > 127) lining++;
      }
    }
    if (solid < 8 || piece.length > 4000 || cloth + lining === 0) continue;
    lum /= solid;
    if (lum > 140) continue; // (metal)
    const toLining = vest ? lining >= cloth : lum < 60 && lining >= cloth;
    for (const p of piece) {
      const i = p * 4;
      m[i] = toLining ? 0 : 255;
      m[i + 1] = toLining ? 255 : 0;
      if (d[i + 3] < 250) m[i + 2] = 255; // (its soft outline, as the masks' own outline pixels)
    }
  }
}

/**
 * The garment view's jackets: the neck lining is symmetric about the jacket's centre line, but in a picture or two its
 * mask has a notch where the cloth bites into the lining (12 px for 20 rows in double_6_notch_standard), and the
 * cloth's colour showed on the satin there. In the lining's first 80 rows, where one side's edge falls more than
 * 6 px short of the mirror of the other side, the cloth between them becomes lining (and, once such a notch is found, where it falls more than 3 px short).
 */
function liningNotch(mask) {
  const w = mask.width, h = mask.height, m = mask.data;
  const G = (x, y) => m[(y * w + x) * 4 + 1] > 127;
  const C = (x, y) => m[(y * w + x) * 4] > 127;
  const x0 = Math.round(w * 0.19), x1 = Math.round(w * 0.44); // (the jacket's half, round its neck)
  const rows = [];
  for (let y = 0; y < Math.min(h, 450) && rows.length < 80; y++) {
    let l = -1, r = -1;
    for (let x = x0; x < x1; x++) if (G(x, y)) { if (l < 0) l = x; r = x; }
    if (l < 0) { if (rows.length) break; continue; }
    rows.push([y, l, r]);
  }
  if (rows.length < 20) return;
  const mids = rows.slice(0, 60).map(([, l, r]) => (l + r) / 2).sort((a, b) => a - b);
  const c = mids[mids.length >> 1];
  const deficit = ([, l, r]) => Math.max(Math.round(2 * c - l) - r, l - Math.round(2 * c - r));
  if (!rows.some((row) => deficit(row) > 6)) return;
  for (const [y, l, r] of rows) {
    const eR = Math.round(2 * c - l), eL = Math.round(2 * c - r);
    const fill = (a, b) => {
      for (let x = a; x <= b; x++) if (!C(x, y) && !(m[(y * w + x) * 4] > 0 || m[(y * w + x) * 4 + 1] > 0)) return; // (backdrop)
      for (let x = a; x <= b; x++) { const i = (y * w + x) * 4; m[i] = 0; m[i + 1] = 255; }
    };
    if (eR - r > 3) fill(r + 1, eR - 1);
    if (l - eL > 3) fill(eL + 1, l - 1);
  }
}

function raw(set, key, pk = null) {
  const pocket = pocketFor(set, key, pk);
  return Promise.all([
    loadImg(urlFor(set, key, 'webp')),
    loadImg(urlFor(set, key, 'mask.png')),
    urlFor(set, key, 'parts.png') ? loadImg(urlFor(set, key, 'parts.png')) : null,
    pocket ? loadImg(pocket.url) : null,
    pocket?.plain ? loadImg(pocket.plain) : null,
    set === 'open' && urlFor(set, key, 'lining.png') ? loadImg(urlFor(set, key, 'lining.png')) : null,
  ]).then(([a, b, c, pkImg, pkPlain, ln]) => {
    const ghost = set.startsWith('ghost');
    const img = pixels(a);
    const restored = set === 'suits' ? closeSeeThrough(img) : null;
    const mask = pixels(b);
    if (!ghost) backdropToShadow(img, mask);
    if (set === 'views') { closeSlivers(img, mask); closeCuffHoles(img, mask); }
    const w = img.width, h = img.height;
    // trousers share per pixel, 0..255
    const parts = new Uint8Array(w * h);
    if (c) {
      const d = pixels(c).data;
      for (let p = 0; p < w * h; p++) parts[p] = d[p * 4];
    } else if (ghost && set !== 'ghost/vest') { // (the waistcoat's picture is all waistcoat)
      const x0 = Math.round((ghostLayout.split * w) / ghostLayout.width);
      for (let y = 0; y < h; y++) parts.fill(255, y * w + x0, y * w + w);
    }
    if (key.startsWith('front_vest__') && c) fitVestHem(img, mask, parts);
    // the jacket worn open: the satin inside its fronts (`<key>.lining.png`, traced by hand; tools/open_lining.py)
    // is the jacket's, whatever the parts file says (its seam cut into the right fronts' lining in steps, and the
    // trousers' cloth showed there), and is painted in the lining's colour
    let lining = null;
    if (ln) {
      const d = pixels(ln).data, md = mask.data;
      lining = new Uint8Array(w * h);
      for (let p = 0; p < w * h; p++) if (d[p * 4] > 0 && md[p * 4] > 0) { lining[p] = d[p * 4]; parts[p] = 0; }
    }
    if (key.startsWith('back_jacket__')) collarMarks(img, mask);
    if (!ghost) outlineToCloth(img, mask, parts, adjusters[key]?.buckles);
    if (ghost) ghostGaps(img, mask, set === 'ghost/vest');
    if (set === 'ghost') liningNotch(mask);
    if (pkImg) applyPockets(img, mask, parts, pkImg, pocket, pkPlain);
    // (the shadow under each arm the waistcoat's mask let go of: shirt, painted as its shading by shirtMap)
    const armpits = key.startsWith('front_vest__') || key === 'back_vest' ? new Uint8Array(img.width * img.height) : null;
    if (key.startsWith('front_vest__')) trimArmholes(mask, armpits);
    if (key === 'back_vest') trimArmholes(mask, armpits, 1, true); // its satin back (G)
    // in the waistcoat's pictures from behind (and in the garment view) G is the satin back: painted as a lining
    const gLining = ghost || key === 'back_vest';
    // (in the waistcoat's own pictures (front, jacket off) the top garment, parts 0, is the waistcoat)
    const vestTop = key.startsWith('front_vest__');
    return { w, h, img, mask, parts, restored, set, buttons: buttonsFor(set, key), gLining, armpits, vestTop, lining };
  });
}

/**
 * The waistcoat's pictures (front): the seam between waistcoat and trousers in `parts.png` misses the hem by a few
 * px (5-14 px low along the sides, cutting the pointed tips flat), which shows when the two are cut from different
 * cloths. Near the file's seam (18 px above to 12 px below) the hem is the brightness drop from the waistcoat's edge
 * to the shadow under it; per run of columns, the path of strongest drops (moving at most 3 px a column, each px
 * of move costing a little) is the new seam: waistcoat above, trousers from it down.
 */
function fitVestHem(img, mask, parts) {
  const { width: w, height: h, data: d } = img, m = mask.data;
  const UP = 18, DN = 12, R = UP + DN + 1, STEP = 3, ytop = Math.ceil(h * 0.3);
  const L = (x, y) => { const i = (y * w + x) * 4; return Math.max(d[i], d[i + 1], d[i + 2]); };
  const cloth = (x, y) => m[(y * w + x) * 4] > 127;
  const B = new Int32Array(w).fill(-1);
  for (let x = 0; x < w; x++) {
    let y = ytop;
    while (y < h && !(parts[y * w + x] > 127 && cloth(x, y))) y++;
    if (y >= h - DN - 1 || y - UP < 4) continue;
    let vest = 0; // (only where the waistcoat lies right above: not the trousers' sides below its own)
    for (let k = 1; k <= 8; k++) if (cloth(x, y - k) && parts[(y - k) * w + x] < 128) vest++;
    if (vest === 8) B[x] = y;
  }
  const edge = (x, y) => (L(x, y - 1) + L(x, y - 2) + L(x, y - 3)) / 3 - (L(x, y) + L(x, y + 1)) / 2;
  for (let x = 0; x < w; ) {
    if (B[x] < 0) { x++; continue; }
    let x1 = x;
    while (x1 < w && B[x1] >= 0) x1++;
    const n = x1 - x, cost = new Float64Array(n * R), back = new Int8Array(n * R);
    for (let i = 0; i < n; i++) {
      const xx = x + i, off = i ? B[xx] - B[xx - 1] : 0;
      for (let r = 0; r < R; r++) {
        const y = B[xx] - UP + r;
        const e = cloth(xx, y) && cloth(xx, y - 1) ? edge(xx, y) : -50;
        if (!i) { cost[r] = e; continue; }
        let best = -Infinity, bj = 0;
        for (let dd = -STEP; dd <= STEP; dd++) {
          const j = r + off + dd;
          if (j < 0 || j >= R) continue;
          const v = cost[(i - 1) * R + j] - 1.5 * Math.abs(dd);
          if (v > best) { best = v; bj = j; }
        }
        if (best === -Infinity) { // (the file's seam jumps more than the band: the path starts afresh)
          for (let j = 0; j < R; j++) if (cost[(i - 1) * R + j] > best) { best = cost[(i - 1) * R + j]; bj = j; }
        }
        cost[i * R + r] = best + e; back[i * R + r] = bj;
      }
    }
    let r = 0;
    for (let k = 1; k < R; k++) if (cost[(n - 1) * R + k] > cost[(n - 1) * R + r]) r = k;
    const H = new Int32Array(n);
    for (let i = n - 1; i >= 0; i--) { H[i] = B[x + i] - UP + r; r = back[i * R + r]; }
    // at the side corners the hem rises gently to the side: the outer 10 columns go no lower than the one inside
    // them (the path was dragged down the trousers' outer edge there) and at most 2 px higher (or up the side edge)
    const near = (v, inner) => Math.max(inner - 2, Math.min(inner + 1, v));
    for (let i = Math.min(n - 2, 9); i >= 0; i--) H[i] = near(H[i], H[i + 1]);
    for (let i = Math.max(1, n - 10); i < n; i++) H[i] = near(H[i], H[i - 1]);
    for (let i = 0; i < n; i++) {
      const xx = x + i;
      for (let y = B[xx] - UP; y <= B[xx] + DN; y++) if (cloth(xx, y)) parts[y * w + xx] = y < H[i] ? 0 : 255;
    }
    // the outline columns beyond each end (no waistcoat run above them) kept the file's low seam: trousers from
    // the end's seam down
    for (const [xe, hy, dir] of [[x, H[0], -1], [x1 - 1, H[n - 1], 1]]) {
      for (let k = 1; k <= 6; k++) {
        const xx = xe + dir * k;
        if (xx < 0 || xx >= w || B[xx] >= 0) break;
        for (let y = hy; y <= hy + 40 && y < h; y++) if (parts[y * w + xx] < 128) parts[y * w + xx] = 255;
      }
    }
    x = x1;
  }
}

/**
 * The waistcoat's pictures (front): below each armpit the cloth mask runs 4-13 px past the waistcoat's side edge,
 * over the shirt's shadow under the arm (a bulge and loose pieces beside it), for 50-110 rows. In the grey photo
 * it passed for shadow; in any other cloth it showed as colour spreading into the shirt. Per side, the edge (the
 * outer end of the run through the body's centre) is followed down. The armpit runs from the first row with cloth
 * outside the edge's own line (3+ px past it, or a piece within 25 px) to the first of 10 clean rows after it
 * (back within about 3 px of where it left); there the cloth ends on the straight line between the rows before
 * and after it (the edge pixel keeps its share). The shadow outside is the shirt's again, painted as its shading.
 * From behind (`back_vest`, channel G: the satin back) the same, but the line starts at the armpit's outermost
 * row (the satin's edge, a dark seam, turns inward below it).
 */
function trimArmholes(mask, freed, c = 0, apex = false) {
  const { width: w, height: h, data: m } = mask;
  const y0 = Math.round(h * 0.22), y1 = Math.round(h * 0.4), cx = w >> 1, REACH = 25;
  const cloth = (p) => m[p * 4 + c] > 128;
  for (const side of [-1, 1]) { // -1 left edge (outward = smaller x), 1 right edge
    const E = new Int32Array(h).fill(-1), O = new Int32Array(h).fill(-1);
    for (let y = y0; y < y1 + 160 && y < h; y++) {
      const r = y * w;
      if (!cloth(r + cx)) continue;
      let e = cx;
      while (e + side > 0 && e + side < w - 1 && cloth(r + e + side)) e += side;
      let o = e;
      for (let x = e + side, k = 1; k <= REACH && x > 0 && x < w - 1; x += side, k++) if (cloth(r + x)) o = x;
      E[y] = e; O[y] = o;
    }
    const out = (a, b) => (b - a) * side; // how far b lies outside a
    const bad = (y) => E[y] < 0 || O[y] !== E[y] || (E[y - 2] >= 0 && Math.abs(E[y] - E[y - 2]) >= 3);
    // the edge's own course: a line through the last 12 steady rows (the search starts after 3 of them, once
    // the edge runs down the body's side, not beside the tie); the armpit starts where the edge or a piece of
    // cloth strays 3 px outside it, the bulge coming in suddenly or a pixel a row
    const rows = [];
    const fit = () => {
      const n = rows.length, my = rows.reduce((t, y) => t + y, 0) / n, me = rows.reduce((t, y) => t + E[y], 0) / n;
      let sxy = 0, sxx = 0;
      for (const y of rows) { sxy += (y - my) * (E[y] - me); sxx += (y - my) ** 2; }
      const k = sxx ? sxy / sxx : 0;
      return (y) => me + k * (y - my);
    };
    let a = -1, t = -1; // t: the row that showed the fault
    for (let y = y0 + 1; y < y1; y++) {
      const steady = E[y] >= 0 && E[y - 1] >= 0 && Math.abs(E[y] - cx) > 60 && Math.abs(E[y] - E[y - 1]) <= 2 && O[y] === E[y];
      if (rows.length < 3) { if (steady) rows.push(y); else rows.length = 0; continue; }
      const P = fit();
      if (E[y] < 0 || O[y] !== E[y] || (rows.length >= 6 && out(P(y), E[y]) >= 3)) {
        a = y - 1; t = y;
        if (apex) { // from behind the satin's edge turns inward below the armpit: start at its outermost row
          for (let yy = y - 1; yy >= Math.max(y0, y - 100); yy--) if (E[yy] >= 0 && out(E[a], E[yy]) >= 0) a = yy; // (its first row)
        } else while (a > rows[0] && out(P(a), E[a]) >= 1) a--; // back to where it left the line
        break;
      }
      if (rows.length < 6 || out(P(y), E[y]) < 1.5) { rows.push(y); if (rows.length > 12) rows.shift(); } // (a drift does not bend it)
    }
    if (a < 0 || bad(a)) continue;
    let b = -1;
    if (apex) for (let y = Math.min(a + 130, h - 1); y > t; y--) if (E[y] >= 0 && bad(y)) { t = y; break; } // its last fault
    for (let y = t + 1, clean = 0; y < a + 160 && y < h; y++) {
      if (E[y] < 0) break;
      // clean: no piece outside, no jump, and back within 3 px of where it left (the true edge may drift out
      // a little over the armpit's length)
      clean = bad(y) || out(E[a], E[y]) >= 3 + 0.03 * (y - a) ? 0 : clean + 1;
      if (clean === 10) { b = y - 9; break; }
    }
    if (b < 0) continue;
    for (let y = a + 1; y < b; y++) {
      const base = E[a] + ((E[b] - E[a]) * (y - a)) / (b - a), r = y * w, f = Math.floor(base);
      for (let x = Math.max(0, f - REACH); x <= Math.min(w - 1, f + REACH); x++) {
        const k = Math.min(1, Math.max(0, side < 0 ? x + 1 - base : base + 1 - x)); // share inside the edge
        if (k >= 1) continue;
        if (m[(r + x) * 4 + c] > 0) freed[r + x] = 1;
        for (const ch of c ? [0, c] : [0]) m[(r + x) * 4 + ch] = Math.round(m[(r + x) * 4 + ch] * k); // (and any cloth)
      }
    }
    // a line of cloth one row thin left along the top of the gap under the arm: a true edge always has cloth
    // above or below it
    for (let y = a + 1; y < Math.min(b + 20, h - 1); y++) {
      if (E[y] < 0) continue;
      for (let x = E[y] - 8 * side, k = 0; k <= 8 + REACH && x > 0 && x < w - 1; x += side, k++) {
        const p = y * w + x;
        if (cloth(p) && !cloth(p - w) && !cloth(p + w)) { m[p * 4 + c] = 0; freed[p] = 1; }
      }
    }
  }
}

/**
 * A few view pictures have a see-through sliver inside the shirt (beside the sleeve's placket, in the waistcoat's
 * picture from behind): a run of at most 6 see-through pixels across, with light shirt on both sides. It showed
 * as a white line through the coloured shirt. Such a run is made opaque, its colour blended from the two sides,
 * so it is shirt again. Only small see-through pieces (up to 250 pixels; the gaps between the arms and the body
 * are thousands), in the shirt's rows.
 */
function closeSlivers(img, mask) {
  const { width: w, height: h, data: d } = img;
  const m = mask.data;
  // the see-through pieces that are small (a gap between an arm and the body is far larger)
  const small = new Uint8Array(w * h), seen = new Uint8Array(w * h);
  const ya = Math.round(h * SHIRT_TOP), yb = Math.round(h * SHIRT_BOTTOM);
  for (let p0 = ya * w; p0 < yb * w; p0++) {
    if (seen[p0] || d[p0 * 4 + 3] >= 128) continue;
    const piece = [p0], stack = [p0];
    seen[p0] = 1;
    while (stack.length) {
      const p = stack.pop(), x = p % w;
      for (const q of [p - w, p + w, x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1]) {
        if (q < 0 || q >= w * h || seen[q] || d[q * 4 + 3] >= 128) continue;
        seen[q] = 1; stack.push(q);
        if (piece.length <= 250) piece.push(q);
      }
    }
    if (piece.length <= 250) for (const p of piece) small[p] = 1;
  }
  const shirtish = (p) => {
    const i = p * 4;
    if (d[i + 3] < 200 || m[i] > 100 || m[i + 1] > 100) return false;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    return mx >= 150 && mx - mn <= 0.1 * mx + 6;
  };
  for (let y = ya; y < yb; y++) {
    for (let x = 1; x < w - 8; x++) {
      const p = y * w + x;
      if (!small[p] || !shirtish(p - 1)) continue;
      let k = 0;
      while (k < 7 && small[p + k]) k++;
      if (k > 6 || !shirtish(p + k)) { x += k; continue; }
      const a = (p - 1) * 4, b = (p + k) * 4;
      for (let j = 0; j < k; j++) {
        const t = (j + 1) / (k + 1), i = (p + j) * 4;
        for (let c = 0; c < 3; c++) d[i + c] = Math.round(d[a + c] + (d[b + c] - d[a + c]) * t);
        d[i + 3] = 255;
      }
      x += k;
    }
  }
}

/**
 * The view pictures (jacket off): the tool that cut the backdrop out took the brightest part of some white cuffs
 * for backdrop, so the cuff has a see-through hole (up to 46 x 60 px in the waistcoat pictures; bites 5-12 px
 * tall out of the cuff's lower edge in the trouser pictures; a slit beside the sleeve's placket from behind).
 * The page's background showed through, white in any shirt colour. A see-through piece in the cuffs' rows that
 * is small and short (the gaps between arm and body are 300 px tall), touches no cloth, and has the shirt round
 * at least a third of its edge is made opaque and filled from the shirt round it, inwards (shirtMap then paints
 * it as shirt).
 */
function closeCuffHoles(img, mask) {
  const { width: w, height: h, data: d } = img;
  const m = mask.data, n = w * h;
  const ya = Math.round(h * 0.44), yb = Math.round(h * 0.58);
  const shirtish = (q) => {
    const i = q * 4;
    if (d[i + 3] < 200 || m[i] > 100 || m[i + 1] > 100) return false;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    return mx >= 150 && mx - mn <= 0.1 * mx + 6;
  };
  const seen = new Uint8Array(n), hole = new Uint8Array(n);
  for (let p0 = ya * w; p0 < yb * w; p0++) {
    if (seen[p0] || d[p0 * 4 + 3] >= 128) continue;
    const piece = [p0], stack = [p0];
    seen[p0] = 1;
    let top = h, bot = 0, ringN = 0, ringShirt = 0, ringCloth = 0, big = false;
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p / w) | 0;
      if (y < top) top = y;
      if (y > bot) bot = y;
      for (const q of [p - w, p + w, x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1]) {
        if (q < 0 || q >= n) continue;
        if (d[q * 4 + 3] >= 128) {
          ringN++;
          if (m[q * 4] > 100) ringCloth++;
          else if (shirtish(q)) ringShirt++;
          continue;
        }
        if (seen[q]) continue;
        seen[q] = 1; stack.push(q);
        if (piece.length < 2500) piece.push(q); else big = true;
      }
    }
    if (big || bot - top > 80 || !ringN || ringCloth > 0.05 * ringN || ringShirt < 0.34 * ringN) continue;
    for (const p of piece) hole[p] = 1;
  }
  // a bite out of the cuff's lower edge that opens onto the backdrop beside the wrist: see-through pixels with
  // shirt on both sides in their row (within 24 px) and something opaque within 12 px above and below
  const opaque = (q) => q >= 0 && q < n && d[q * 4 + 3] >= 200;
  const bite = new Uint8Array(n);
  for (let y = ya; y < yb; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (hole[p] || d[p * 4 + 3] >= 128) continue;
      let l = false, r = false, u = false, dn = false;
      for (let k = 1; k <= 24 && !l && x - k >= 0; k++) { if (opaque(p - k)) { l = shirtish(p - k); break; } }
      for (let k = 1; k <= 24 && !r && x + k < w; k++) { if (opaque(p + k)) { r = shirtish(p + k); break; } }
      if (!l || !r) continue;
      for (let k = 1; k <= 12 && !u; k++) u = opaque(p - k * w);
      for (let k = 1; k <= 12 && !dn; k++) dn = opaque(p + k * w);
      if (u && dn) bite[p] = 1;
    }
  }
  for (let p = ya * w; p < yb * w; p++) if (bite[p]) hole[p] = 1;
  // and each hole's soft rim (part see-through) with it, or a faint ring of the page showed round the repair
  for (let pass = 0; pass < 2; pass++) {
    const rim = [];
    for (let p = ya * w; p < yb * w; p++) {
      if (hole[p] || d[p * 4 + 3] >= 250 || m[p * 4] > 100) continue;
      const x = p % w;
      if (hole[p - w] || hole[p + w] || (x > 0 && hole[p - 1]) || (x < w - 1 && hole[p + 1])) rim.push(p);
    }
    for (const p of rim) hole[p] = 1;
  }
  // fill inwards: each step, the hole's pixels beside the shirt (or beside pixels already filled) take the mean
  // of those neighbours
  const done = new Uint8Array(n);
  for (let step = 0; step < 40; step++) {
    const add = [];
    for (let p = ya * w; p < yb * w; p++) {
      if (!hole[p] || done[p]) continue;
      const x = p % w;
      let r = 0, g = 0, b = 0, k = 0;
      for (const q of [p - w, p + w, x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w - 1, p - w + 1, p + w - 1, p + w + 1]) {
        if (q < 0 || q >= n || !(done[q] || (!hole[q] && shirtish(q)))) continue;
        r += d[q * 4]; g += d[q * 4 + 1]; b += d[q * 4 + 2]; k++;
      }
      if (k) add.push(p, r / k, g / k, b / k);
    }
    if (!add.length) break;
    for (let j = 0; j < add.length; j += 4) {
      const p = add[j], i = p * 4;
      d[i] = Math.round(add[j + 1]); d[i + 1] = Math.round(add[j + 2]); d[i + 2] = Math.round(add[j + 3]); d[i + 3] = 255;
      done[p] = 1;
    }
  }
}

/**
 * The cloth masks stop a pixel or three inside the jacket's and trousers' outline, which kept the photo's grey:
 * on a dark cloth it showed as a light grey rim (stepped at the shoulders). Those outline pixels (grey, between
 * the cloth and the backdrop, above the shoes) are added to the mask as cloth's edge (R, and B: never lighter
 * than EDGE_SHADE), taking the jacket / trousers share of the cloth beside them.
 */
/**
 * The back jacket pictures: at the shirt collar's right end the photo has a small grey mark, and the cloth mask took
 * a few of its light pixels (a dark chevron in the collar in any cloth but grey). In the collar's rows, light
 * neutral pixels in the cloth mask are not cloth (the jacket's collar there is mid-grey, far darker): shirt.
 */
function collarMarks(img, mask) {
  const { width: w, height: h, data: d } = img;
  const m = mask.data, y1 = Math.round(h * 0.16);
  for (let p = 0; p < y1 * w; p++) {
    const i = p * 4;
    if (m[i] < 128) continue;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    if (mx >= 175 && mx - mn <= 0.1 * mx + 6) { m[i] = 0; m[i + 2] = 0; }
  }
  // what is left of the mark (and of the neck beside it) in the cloth mask no longer joins the jacket: cloth only
  // where it is reached from the jacket below the collar's rows
  const reach = new Uint8Array(w * (y1 + 1)), stack = [];
  for (let x = 0; x < w; x++) if (m[(y1 * w + x) * 4] > 127) { reach[y1 * w + x] = 1; stack.push(y1 * w + x); }
  while (stack.length) {
    const p = stack.pop(), x = p % w;
    for (const q of [p - w, p - 1, p + 1, p + w]) {
      if (q < 0 || q >= y1 * w || reach[q] || (q === p - 1 && x === 0) || (q === p + 1 && x === w - 1)) continue;
      if (m[q * 4] > 127) { reach[q] = 1; stack.push(q); }
    }
  }
  for (let p = 0; p < y1 * w; p++) if (m[p * 4] > 127 && !reach[p]) { m[p * 4] = 0; m[p * 4 + 2] = 0; }
  // the mark's grey pixels themselves (in the cloth mask or not), with light collar on both sides and below,
  // close to the jacket's collar: painted as the collar around them (skin, warmer, never counts)
  const light = (q) => {
    const k = q * 4, a = Math.max(d[k], d[k + 1], d[k + 2]);
    return d[k + 3] > 200 && m[k] < 128 && a >= 170 && a - Math.min(d[k], d[k + 1], d[k + 2]) <= 0.1 * a + 6;
  };
  const cloth = new Uint8Array(w * h);
  for (let p = 0; p < y1 * w; p++) cloth[p] = m[p * 4] > 127 ? 1 : 0;
  const nearCloth = grow(cloth, w, h, 6);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = Math.round(h * 0.1); y < y1; y++) {
      for (let x = 4; x < w - 4; x++) {
        const p = y * w + x, i = p * 4;
        if (!nearCloth[p] || d[i + 3] < 200) continue;
        const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
        if (mx >= 185 || mx - mn > 0.15 * mx + 6) continue;
        let l = -1, r = -1, b = false;
        for (let k = 1; k <= 4; k++) {
          if (l < 0 && light(p - k)) l = p - k;
          if (r < 0 && light(p + k)) r = p + k;
          if (y + k < h && light(p + k * w)) b = true;
        }
        if (l < 0 || r < 0 || !b) continue;
        for (let c = 0; c < 3; c++) d[i + c] = (d[l * 4 + c] + d[r * 4 + c]) >> 1;
        m[i] = 0; m[i + 2] = 0;
      }
    }
  }
}

function outlineToCloth(img, mask, parts, keepOut = null) {
  const { width: w, height: h, data: d } = img;
  const m = mask.data, n = w * h;
  const bg = new Uint8Array(n), cloth = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    if (d[p * 4 + 3] < 128) bg[p] = 1;
    if (m[p * 4] > 127) cloth[p] = 1;
  }
  const nearBg = grow(bg, w, h, 2), nearCloth = grow(cloth, w, h, 3);
  const light = countNear(lightMap(d, m, n), w, h, 3);
  const y1 = Math.round(h * 0.86); // the shoes below: their grey leather is no cloth
  const add = [];
  const nearCloth2 = grow(cloth, w, h, 2);
  const h0 = Math.round(h * 0.45), h1 = Math.round(h * 0.62); // the hands' band
  const s0 = Math.round(h * SHIRT_TOP), s1 = Math.round(h * 0.4); // the shirt's front, between the lapels
  const nearCloth1 = grow(cloth, w, h, 1);
  // (the side adjusters' buckles: a frame's bar on the outline is metal, not the cloth's outline)
  const metal = new Uint8Array(n);
  for (const [bx0, by0, bx1, by1] of keepOut ?? []) {
    for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) metal[y * w + x] = 1;
  }
  for (let p = 0; p < y1 * w; p++) {
    const i = p * 4;
    if (!nearCloth[p] || metal[p] || m[i] > 127 || m[i + 1] > 0 || d[i + 3] === 0) continue;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    const x = p % w, y = (p / w) | 0;
    if (nearBg[p]) {
      if (mx < 40 || mx - mn > 0.12 * mx + 4) continue; // skin, hair's colour
      // light: a speck or thin line of it is the outline's sheen; a solid patch is shirt (a cuff, the collar)
      if (mx >= 170 && light(x, y) > 16) continue;
    } else if (y >= h0 && y < h1 && nearCloth2[p] && mx < 75 && mx - mn <= 0.3 * mx + 4) {
      // the deep shadow between a hand and the jacket (warmed a little by the skin) is the jacket's
    } else if (y >= s0 && y < s1 && nearCloth1[p] && mx >= 30 && mx < 175 && mx - mn <= 0.1 * mx + 4) {
      // the lapels' and the collar's grey edge line, between the cloth and the shirt
    } else continue;
    // the cloth pixel nearest to it gives its jacket / trousers share
    let src = -1;
    for (let r = 1; r <= 3 && src < 0; r++) {
      for (let dy = -r; dy <= r && src < 0; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          if (cloth[yy * w + xx]) { src = yy * w + xx; break; }
        }
      }
    }
    if (src >= 0) add.push(p, src);
  }
  for (let k = 0; k < add.length; k += 2) {
    const p = add[k], i = p * 4;
    m[i] = 255;
    m[i + 2] = 255;
    parts[p] = parts[add[k + 1]];
  }
  // the tie's own claret the tie mask left out (the knot's shadowed side under the collar's point, a few px
  // wide): dark red pixels joined to the tie are the tie (they kept the photo's red, beside a navy tie)
  const tie = new Uint8Array(n);
  for (let p = 0; p < n; p++) if (m[p * 4 + 1] > 127) tie[p] = 1;
  for (let step = 0; step < 10; step++) {
    const more = [];
    for (let p = w; p < n - w; p++) {
      const i = p * 4;
      if (tie[p] || m[i] > 127 || d[i + 3] < 200) continue;
      if (!(tie[p - 1] || tie[p + 1] || tie[p - w] || tie[p + w])) continue;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      // (claret: red well above green, blue about green; deep in the shadow only a little red is left)
      if (r < 120 && b >= 0.7 * g && ((r >= 30 && r >= 1.5 * g + 8) || (r < 30 && r >= g + 10))) more.push(p);
    }
    if (!more.length) break;
    for (const p of more) { tie[p] = 1; m[p * 4 + 1] = 255; m[p * 4 + 2] = 255; }
  }
  const nearTie = grow(tie, w, h, 5);
  // (a fringe pixel is part tie red, part shirt: its share of red, a, goes to the tie, and the rest is made the
  // shirt's neutral, which the shirt colour then takes)
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (!nearTie[p] || m[i + 1] > 127 || m[i] > 127 || d[i + 3] < 100) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (r < 40 || r - g < 10 || r < b) continue;
    const a = Math.min(1, (r - g) / 140);
    if (a > 0.7) { m[i + 1] = 255 - m[i]; m[i + 2] = 255; continue; }
    m[i + 1] = Math.min(255 - m[i], Math.round(a * 255));
    const v = Math.min(255, Math.round(Math.max(g, b) / (1 - 0.85 * a)));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  // specks and pinholes the cloth mask left inside the cloth (mostly cloth all round) are cloth
  const clothAround = countNear(cloth, w, h, 2);
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (m[i] > 127 || m[i + 1] > 0 || d[i + 3] < 128) continue;
    if (clothAround(p % w, (p / w) | 0) >= 17) { m[i] = 255; parts[p] = parts[p - 1] || parts[p + 1] || parts[p - w]; }
  }
}
const finish = ({ w, h, img, mask, parts, restored, set, buttons = null, gLining = false, armpits = null, vestTop = false, vestMap = null, lining = null }) => {
  const shade = shadeMap(img, mask);
  const lshade = lining ? liningShade(img, lining) : null;
  return { w, h, img, mask, shade, parts, restored, set, buttons, gLining, armpits, vestTop, vestMap, lining, lshade, soft: null };
};

/**
 * The open jacket's satin lining: its shading against its own average brightness (as the garment view's lining,
 * whose shade is against the lining's own), so a lining colour shows as itself on average, with the satin's folds.
 */
function liningShade(img, lining) {
  const n = lining.length, d = img.data;
  const lum = new Float32Array(n);
  let s = 0, c = 0;
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    if (!lining[p]) continue;
    lum[p] = 0.2126 * TO_LIN[d[i]] + 0.7152 * TO_LIN[d[i + 1]] + 0.0722 * TO_LIN[d[i + 2]];
    if (lining[p] > 200) { s += lum[p]; c++; }
  }
  const ref = s / (c || 1);
  const out = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    if (!lining[p]) continue;
    let v = Math.pow(lum[p] / ref, DEPTH);
    if (v > 1) v = 1 + (v - 1) * SHEEN;
    out[p] = v < SHADOW_FLOOR ? SHADOW_FLOOR : v > MAX_SHADE ? MAX_SHADE : v;
  }
  return out;
}

/**
 * A heavily blurred copy of the shading (how the cloth folds, broadly), which shifts stripes and checks across
 * folds (DRAPE). Only patterned cloths need it, so it is made on first use, and on a grid four times coarser
 * (the blur is wide: nothing is lost), then spread back smoothly to every pixel.
 */
const SOFT_STEP = 4;
function softOf(data) {
  if (data.soft) return data.soft;
  const { w, h, shade } = data;
  const sw = Math.ceil(w / SOFT_STEP), sh = Math.ceil(h / SOFT_STEP);
  const small = new Float32Array(sw * sh), cnt = new Float32Array(sw * sh);
  for (let y = 0; y < h; y++) {
    const r = ((y / SOFT_STEP) | 0) * sw;
    for (let x = 0; x < w; x++) {
      const q = r + ((x / SOFT_STEP) | 0);
      small[q] += shade[y * w + x] || 1;
      cnt[q]++;
    }
  }
  for (let q = 0; q < small.length; q++) small[q] /= cnt[q];
  const b = blur(small, sw, sh, 16 / SOFT_STEP);
  const soft = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) / SOFT_STEP - 0.5)), y0 = fy | 0, y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) / SOFT_STEP - 0.5)), x0 = fx | 0, x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const top = b[y0 * sw + x0] + (b[y0 * sw + x1] - b[y0 * sw + x0]) * tx;
      const bot = b[y1 * sw + x0] + (b[y1 * sw + x1] - b[y1 * sw + x0]) * tx;
      soft[y * w + x] = top + (bot - top) * ty;
    }
  }
  data.soft = soft;
  return soft;
}

/** The pockets' part of a picture's cache id ('' for the pictures' own pockets). */
export const pocketId = (pk) => (pk && (pk.jacket || pk.vest) ? `#${pk.jacket ?? ''}.${pk.vest ?? ''}` : '');

/** Load a variant's picture and mask. In the 'ghost' set the mask's G channel is the lining, painted like the tie. */
export function loadVariant(key, set = 'suits', pk = null) {
  const id = `${set}/${key}${pocketId(pk)}`;
  return remember(id, () => raw(set, key, pk).then(finish));
}

// how many of the (2r+1) square's pixels are set, per pixel, for a 0/1 map (summed-area table)
function countNear(src, w, h, r) {
  const S = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x];
      S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row;
    }
  }
  return (x, y) => {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
    return S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0];
  };
}

// a light neutral opaque pixel that is not cloth or tie (shirt, or the photo's light outline)
function lightMap(d, m, n) {
  const L = new Uint8Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    if (d[i + 3] < 200 || m[i] > 127 || m[i + 1] > 100) continue;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    if (mx >= 170 && mx - mn <= 0.1 * mx + 4) L[p] = 1;
  }
  return L;
}

// max over a (2r+1) square, for a 0/1 map (rows, then columns, each in one pass: the distance to the last set
// pixel behind and the next one ahead)
function grow(src, w, h, r) {
  const a = new Uint8Array(w * h), b = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let last = -1e9;
    for (let x = 0; x < w; x++) { if (src[o + x]) last = x; if (x - last <= r) a[o + x] = 1; }
    last = 1e9;
    for (let x = w - 1; x >= 0; x--) { if (src[o + x]) last = x; if (last - x <= r) a[o + x] = 1; }
  }
  // (columns walked row by row, with the last set row per column, so memory is read in order)
  const last = new Int32Array(w).fill(-1e9);
  for (let y = 0, o = 0; y < h; y++, o += w) {
    for (let x = 0; x < w; x++) { if (a[o + x]) last[x] = y; if (y - last[x] <= r) b[o + x] = 1; }
  }
  last.fill(1e9);
  for (let y = h - 1, o = (h - 1) * w; y >= 0; y--, o -= w) {
    for (let x = 0; x < w; x++) { if (a[o + x]) last[x] = y; if (last[x] - y <= r) b[o + x] = 1; }
  }
  return b;
}

/**
 * A jacket picture wearing other trousers: below the jacket, the legs come from a no-jacket picture of the same
 * man in the same place (other fit, pleats or hem). The jacket, its soft edge (4 px) and everything above the belt
 * stay the jacket picture's own; so do the hands, unless they touch the legs.
 */
export function loadDressed(base, legsKey, beltBottom, vestKey = null, band = null, pk = null) {
  const id = `${base.set}/${base.key}+${legsKey ?? ''}+${vestKey ?? ''}+${band ? `${band.set}/${band.key}` : ''}${pocketId(pk)}`;
  return remember(
    id,
    () =>
      Promise.all([
        raw(base.set, base.key, pk), legsKey ? raw('views', legsKey) : null, vestKey ? raw('views', vestKey) : null,
        band ? raw(band.set, band.key) : null,
      ]).then(([J, T, V, D]) => {
        const { w, h } = J;
        const n = w * h;
        const jm = J.mask.data;
        const img = new ImageData(new Uint8ClampedArray(J.img.data), w, h);
        const mask = new ImageData(new Uint8ClampedArray(jm), w, h);
        const parts = J.parts.slice();
        const io = img.data, mo = mask.data;
        // the top garment: the jacket (or the waistcoat, with the jacket off; its satin back is G)
        const jacket = new Uint8Array(n);
        for (let p = 0; p < n; p++) if ((jm[p * 4] > 127 && J.parts[p] < 128) || (J.gLining && jm[p * 4 + 1] > 127)) jacket[p] = 1;
        if (T) {
          const tm = T.mask.data;
          const legs = new Uint8Array(n);
          for (let p = 0; p < n; p++) if (!jacket[p] && (jm[p * 4] > 127 || tm[p * 4] > 127)) legs[p] = 1;
          // the jacket's lowest row in each column: the legs start below it
          const lowest = new Int32Array(w).fill(-1);
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (jacket[y * w + x]) lowest[x] = y;
          const nearJacket = grow(jacket, w, h, 4);
          const zone = grow(legs, w, h, 3);
          const ti = T.img.data;
          for (let y = beltBottom + 1; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const p = y * w + x;
              if (!zone[p] || nearJacket[p] || y <= lowest[x]) continue;
              const i = p * 4;
              for (let c = 0; c < 4; c++) { io[i + c] = ti[i + c]; mo[i + c] = tm[i + c]; }
              parts[p] = 255;
            }
          }
        }
        if (D) {
          // Another waistband (side adjusters, tools/process_adjusters.py): the band where this picture has the
          // belt and its loops comes from the band picture (same man, same place), down to each column's own
          // lower edge and blended into this picture over BAND_FADE rows below it; never on the top garment
          // (jacket or waistcoat) or within 2 px of it.
          const di = D.img.data, dm = D.mask.data;
          const nearTop = grow(base.set === 'open' ? bigPieces(jacket, w, h, 3000) : jacket, w, h, 2); // (open: the fronts, not specks)
          const [x0, x1] = band.x;
          // With the jacket on, the band shows only in the deep shadow of the opening below the buttons, which the
          // band picture (lit, no jacket) does not have: there the dark belt becomes trousers cloth in that shadow.
          const shade = base.set === 'suits';
          for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1) && shade; x++) {
            for (let y = band.y0; y <= Math.min(h - 1, band.bottom ? band.bottom[x - x0] : band.y1); y++) {
              const p = y * w + x, i = p * 4;
              if (jacket[p] || mo[i] > 127 || mo[i + 1] > 127 || io[i + 3] < 128) continue;
              if (Math.max(io[i], io[i + 1], io[i + 2]) < 90) { mo[i] = 255; parts[p] = 255; }
            }
          }
          // (`band.dy`: the band picture moved down by this many rows, onto a belt that sits elsewhere: the jacket
          // worn open)
          const dy = band.dy ?? 0;
          for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1) && !shade; x++) {
            const yb = (band.bottom ? band.bottom[x - x0] : band.y1) + dy;
            let reached = false; // (moved: this picture keeps its own shirt down to the band's cloth, its hem elsewhere)
            for (let y = Math.max(0, band.y0 + dy); y <= Math.min(h - 1, yb + BAND_FADE); y++) {
              const p = y * w + x;
              if (nearTop[p] || y - dy < 0 || y - dy >= h) continue;
              const t = y <= yb ? 1 : 1 - (y - yb) / (BAND_FADE + 1);
              const i = p * 4, j = ((y - dy) * w + x) * 4;
              if (dm[j] > 127) reached = true;
              if (dy && !reached) continue;
              if (t < 1 && di[j + 3] < io[i + 3]) continue; // (the fade never thins this picture's own edge: a light rim)
              for (let c = 0; c < 4; c++) io[i + c] = Math.round(io[i + c] * (1 - t) + di[j + c] * t);
              if (t >= 0.5) {
                for (let c = 0; c < 4; c++) mo[i + c] = dm[j + c];
                parts[p] = dm[j] > 127 ? 255 : parts[p];
              }
            }
          }
          // (the jacket worn open: its own belt, left within 2 px of the fronts, becomes the trousers in shadow)
          for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1) && dy; x++) {
            const yb = (band.bottom ? band.bottom[x - x0] : band.y1) + dy;
            for (let y = Math.max(0, band.y0 + dy); y <= Math.min(h - 1, yb); y++) {
              const p = y * w + x, i = p * 4;
              if (jacket[p] || mo[i] > 127 || mo[i + 1] > 127 || io[i + 3] < 128) continue;
              if (Math.max(io[i], io[i + 1], io[i + 2]) < 90) { mo[i] = 255; parts[p] = 255; }
            }
          }
        }
        let buttons = J.buttons;
        let vestMap = null; // the waistcoat's pixels in the jacket's opening (painted in the waistcoat's cloth)
        if (V) {
          // The waistcoat under the jacket: where the jacket's front opening (row by row, the run of non-jacket
          // pixels around the tie, closed by the jacket on both sides) shows what the waistcoat picture has as
          // waistcoat (same man, same place), that picture's pixel is taken, with its dark outline. Where the
          // fronts overlap (the buttoned point) there is no opening and nothing is taken.
          const vm = V.mask.data, vi = V.img.data;
          const vest = new Uint8Array(n);
          for (let p = 0; p < n; p++) if (vm[p * 4] > 127 && V.parts[p] < 128) vest[p] = 1;
          const vestNear = grow(vest, w, h, 1);
          const took = new Uint8Array(n);
          const cx = w >> 1;
          // (the jacket worn open: the opening runs between its two fronts; small jacket pieces inside it, specks
          // the parts file left about the belt, would end a row's run short and let the belt show as a dark streak)
          const fronts = base.set === 'open' ? bigPieces(jacket, w, h, 3000) : jacket;
          const runA = new Int32Array(h).fill(-1), runB = new Int32Array(h).fill(-1);
          let smoothA = null, smoothB = null;
          for (let y = 0; y < h; y++) {
            const r = y * w;
            if (fronts[r + cx]) continue;
            let a = cx, b = cx;
            while (a > 0 && !fronts[r + a - 1] && cx - a < 320) a--;
            while (b < w - 1 && !fronts[r + b + 1] && b - cx < 320) b++;
            if (a === 0 || b === w - 1 || !fronts[r + a - 1] || !fronts[r + b + 1]) continue; // not closed: below the jacket
            runA[y] = a; runB[y] = b;
          }
          if (base.set === 'open') {
            // (the open fronts' mask edge against the shirt is ragged by a pixel or two, row to row, and the waistcoat
            // filled every tooth: each side of the opening is smoothed over 7 rows, only ever inward, and the dark
            // pixels outside it, the photo's own lining edge, stay beside the waistcoat; light ones, shirt, do not)
            const med = (arr, y) => {
              const v = [];
              for (let k = -3; k <= 3; k++) if (y + k >= 0 && y + k < h && arr[y + k] >= 0) v.push(arr[y + k]);
              v.sort((p, q) => p - q);
              return v[v.length >> 1];
            };
            const A2 = runA.slice(), B2 = runB.slice();
            for (let y = 0; y < h; y++) {
              if (runA[y] < 0) continue;
              A2[y] = Math.max(runA[y], med(runA, y));
              B2[y] = Math.min(runB[y], med(runB, y));
            }
            smoothA = A2; smoothB = B2;
          }
          for (let y = 0; y < h; y++) {
            const r = y * w;
            if (runA[y] < 0) continue;
            let a = runA[y], b = runB[y];
            // the lapel's own edge: the jacket's mask stops 1-3 px short of it, unevenly; those grey lapel pixels
            // (and its dark edge line) are the jacket's, not the waistcoat's (they took its colour, a ragged edge)
            const lapel = (x) => {
              const i = (r + x) * 4, R = J.img.data[i], G = J.img.data[i + 1], B = J.img.data[i + 2];
              return J.img.data[i + 3] > 200 && jm[i + 1] < 64 && Math.max(R, G, B) < 165 && Math.max(R, G, B) - Math.min(R, G, B) < 22;
            };
            for (let k = 0; k < 4 && a <= b && lapel(a); k++, a++) { const i = (r + a) * 4; mo[i] = 255; mo[i + 1] = 0; parts[r + a] = 0; jacket[r + a] = 1; }
            for (let k = 0; k < 4 && b >= a && lapel(b); k++, b--) { const i = (r + b) * 4; mo[i] = 255; mo[i + 1] = 0; parts[r + b] = 0; jacket[r + b] = 1; }
            for (let x = a; x <= b; x++) {
              const p = r + x;
              if (smoothA && (x < smoothA[y] || x > smoothB[y])) {
                const i = p * 4;
                if (Math.max(J.img.data[i], J.img.data[i + 1], J.img.data[i + 2]) < 110) continue;
              }
              // (the jacket worn open shows its belt, which the waistcoat covers: down to the belt's lower edge, the
              // waistcoat picture's trousers are taken too, as trousers)
              if (V.parts[p] > 127 && base.belt != null && y <= base.belt + 3 && vm[p * 4] > 127) {
                const i = p * 4;
                for (let c = 0; c < 4; c++) { io[i + c] = vi[i + c]; mo[i + c] = vm[i + c]; }
                parts[p] = 255;
                continue;
              }
              if (!vestNear[p] || V.parts[p] > 127) continue;
              const i = p * 4;
              // its outline pixels only where darker than what is there (the shirt), never lighter
              if (!vest[p] && Math.max(vi[i], vi[i + 1], vi[i + 2]) >= Math.max(io[i], io[i + 1], io[i + 2])) continue;
              for (let c = 0; c < 4; c++) { io[i + c] = vi[i + c]; mo[i + c] = vm[i + c]; }
              parts[p] = 0;
              took[p] = 1;
            }
          }
          vestMap = took;
          const shown = (V.buttons ?? []).filter(([x, y]) => took[Math.round(y) * w + Math.round(x)]);
          if (shown.length) buttons = [...(buttons ?? []), ...shown];
        }
        return finish({ w, h, img, mask, parts, restored: J.restored, set: J.set, buttons, gLining: J.gLining, armpits: J.armpits, vestTop: J.vestTop, vestMap, lining: J.lining });
      }),
  );
}

/**
 * The shirt in a picture: the white and pale-grey neutral pixels that are not cloth or tie, between the eyes and
 * the hands (front and back, jacket on or off), grown out from the bright shirt into its own folds and shading
 * (but never into the belt, which is near-black, or the hair and skin, which are coloured). Pieces with too little
 * bright shirt in them (the buckle's polish) are left out, and so is the backdrop where it shows through. Returns
 * { w8: weight 0..255 per pixel (soft at the shirt's outline), lum: the shirt's own shading (1 = its white) }.
 */
const SHIRT_TOP = 0.11, SHIRT_BOTTOM = 0.64; // eyes above, hands and trousers below (fractions of the height)
const CUFF_TOP = 0.48, CUFF_BOTTOM = 0.56; // the cuffs' band: below the buckle, above the hands (and the backdrop
// seen between a hand and the leg, which is lit as white as a cuff)
/** Prepare the shirt's map of a picture ahead of time (it is kept with the picture). */
export function warmShirt(data) {
  shirtMap(data);
}

function shirtMap(data) {
  if (data.shirtMap) return data.shirtMap;
  const { w, h, img, mask, restored, armpits } = data;
  const d = img.data, m = mask.data, n = w * h;
  const y0 = Math.round(h * SHIRT_TOP), y1 = Math.round(h * SHIRT_BOTTOM);
  // the jacket's outline (its light grey edge, between the cloth and the backdrop) is no shirt: the shirt
  // colour would creep along it from the collar over the shoulders (a thin line of light there; a cuff or the
  // collar is a solid patch)
  const bg = new Uint8Array(n), cl = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    if (d[p * 4 + 3] < 128) bg[p] = 1;
    if (m[p * 4] > 100) cl[p] = 1;
  }
  const nearBg = grow(bg, w, h, 3), nearCloth = grow(cl, w, h, 3);
  const light = countNear(lightMap(d, m, n), w, h, 3);
  const ok = new Uint8Array(n); // 1 = could be shirt, 2 = bright shirt
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x, i = p * 4;
      if (d[i + 3] < 200 || m[i] > 100 || m[i + 1] > 200) continue;
      if (nearBg[p] && nearCloth[p] && light(x, y) <= 16) continue;
      const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      if (mx < 95 || mx - mn > 0.1 * mx + 4) continue;
      ok[p] = mx >= 170 ? 2 : 1;
    }
  }
  // grow each piece from its pixels and keep those with enough bright shirt in them
  const lab = new Int32Array(n).fill(-1);
  const keep = new Uint8Array(n);
  const stack = [];
  for (let p0 = 0; p0 < n; p0++) {
    if (!ok[p0] || lab[p0] >= 0) continue;
    const piece = [];
    let bright = 0, pure = 0, sum = 0, ys = 0, byCloth = 0;
    lab[p0] = p0;
    stack.push(p0);
    while (stack.length) {
      const p = stack.pop();
      piece.push(p);
      if (ok[p] === 2) bright++;
      if (Math.min(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]) >= 247 && !(restored && restored[p])) pure++;
      sum += Math.max(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]);
      for (const q of [p - 2 * w, p + 2 * w, p - 2, p + 2]) if (q >= 0 && q < n && m[q * 4] > 100) { byCloth++; break; }
      ys += (p / w) | 0;
      const x = p % w;
      for (const q of [p - w, p + w, x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1]) {
        if (q >= 0 && q < n && ok[q] && lab[q] < 0) { lab[q] = p0; stack.push(q); }
      }
    }
    // (the backdrop seen between an arm and the body, or a hand and the leg, is nearly all pure white; a lit
    // shirt is not: at most about a quarter of it in these pictures)
    // (a cuff under a jacket sleeve is a small piece, but it sits in the cuffs' band, is light all over (unlike
    // the soft grey edge of the jacket) and runs along the sleeve (unlike a fleck of backdrop))
    const cy = ys / piece.length / h;
    const enough = bright >= 300 ||
      (cy > CUFF_TOP && cy < CUFF_BOTTOM && bright >= 25 && sum / piece.length >= 175 && byCloth >= 10);
    // (no backdrop shows through as high as the collar, which can be lit pure white)
    if (enough && (pure < 0.45 * piece.length || cy < 0.25)) for (const p of piece) keep[p] = 1;
  }
  // (the shirt's own drawn seams and deep creases, darker than shirt shading, lying inside the shirt)
  for (let pass = 0; pass < 3; pass++) { // (again: a line a few pixels thick is mostly shirt round it only then)
    const around = countNear(keep, w, h, 2);
    const add = [];
    for (let p = y0 * w; p < y1 * w; p++) {
      const i = p * 4;
      if (keep[p] || d[i + 3] < 200 || m[i] > 100 || m[i + 1] > 100) continue;
      const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      // (and the collar's fold line from behind, tinted dark red by the tie in the photo: shirt inside the shirt)
      const reddish = mx === d[i] && mx < 200 && mx - mn <= 0.45 * mx && m[i + 1] === 0;
      if (mx >= 40 && (mx - mn <= 0.12 * mx + 6 || reddish) && around(p % w, (p / w) | 0) >= (reddish ? 14 : 13)) add.push(p);
    }
    for (const p of add) keep[p] = 1;
  }
  // (the waistcoat's pictures: the shirt's deep shadow under each arm, beside the waistcoat, which its mask had
  // taken for cloth (trimArmholes): the shirt runs into the dark neutral pixels there and round them, so the
  // shadow is the shirt colour's shading, not a grey strip)
  if (armpits) {
    const zone = grow(armpits, w, h, 6);
    for (let step = 0; step < 14; step++) {
      const add = [];
      for (let p = y0 * w; p < y1 * w; p++) {
        const i = p * 4;
        if (keep[p] || !zone[p] || d[i + 3] < 200 || m[i] > 100 || m[i + 1] > 100) continue;
        if (!(keep[p - 1] || keep[p + 1] || keep[p - w] || keep[p + w])) continue;
        const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
        if (mx - mn <= 0.15 * mx + 6) add.push(p);
      }
      if (!add.length) break;
      for (const p of add) keep[p] = 1;
    }
  }
  // (in some pictures the cloth mask runs over a little of the shirt: the cuff showing under each sleeve from
  // behind, a few pixels at the collar's end. Light, neutral "cloth" joined to the shirt within a few pixels, in
  // the cuffs' band or at the collar, is shirt: far lighter than the mid-grey cloth, whose brightest folds stay
  // below it. The shirt is painted after the cloth, so it covers them. The same for the collar's lit corner
  // beside the backdrop, which the outline rule above left out.)
  {
    const c0 = Math.round(h * CUFF_TOP), c1 = Math.round(h * CUFF_BOTTOM), top = Math.round(h * 0.16);
    for (let step = 0; step < 12; step++) {
      const add = [];
      for (let y = y0; y < y1; y++) {
        const cuff = y >= c0 && y < c1;
        if (cuff ? step >= 4 : y >= top) continue; // (a cuff is only a few pixels tall)
        for (let x = 1; x < w - 1; x++) {
          const p = y * w + x, i = p * 4;
          if (keep[p] || m[i + 1] > 0 || d[i + 3] < 100) continue; // (the soft edge too)
          if (!(keep[p - 1] || keep[p + 1] || keep[p - w] || keep[p + w])) continue;
          const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
          if (mx < (cuff ? 118 : 170) || mx - mn > 0.12 * mx + 6) continue;
          if (cuff) {
            // (the sleeve's hem is just above the man's wrist: something not cloth a few pixels below)
            let below = false;
            for (let r = 1; r <= 5 && !below && y + r < h; r++) {
              const j = (p + r * w) * 4;
              below = m[j] <= 100 && d[j + 3] >= 200;
            }
            if (!below) continue;
            // (and the cuff runs across the sleeve: most of its row nearby is as light; a light fleck of the
            // sleeve's hem is not)
            let run = 0;
            for (let dx = -6; dx <= 6; dx++) {
              const j = (p + dx) * 4, jx = Math.max(d[j], d[j + 1], d[j + 2]);
              if (d[j + 3] >= 200 && jx >= 118 && jx - Math.min(d[j], d[j + 1], d[j + 2]) <= 0.12 * jx + 6) run++;
            }
            if (run < 9) continue;
          }
          add.push(p);
        }
      }
      if (!add.length) break;
      for (const p of add) keep[p] = 1;
    }
  }
  // (a cuff under the sleeve is only a few pixels tall: the grey of the sleeve's hem fringe and the cuff's own
  // shadow touching it are taken in, or the cuff shows speckled)
  {
    const near = grow(keep, w, h, 2);
    const c0 = Math.round(h * CUFF_TOP), c1 = Math.round(h * CUFF_BOTTOM);
    for (let p = c0 * w; p < c1 * w; p++) {
      const i = p * 4;
      if (keep[p] || !near[p] || d[i + 3] < 200 || m[i] > 127 || m[i + 1] > 100) continue;
      const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      if (mx >= 70 && mx - mn <= 0.12 * mx + 6) keep[p] = 1;
    }
  }
  // the shirt's white: a bright share of its pixels (so the shirt colour shows as chosen, folds darker)
  const lums = [];
  for (let p = 0; p < n; p += 3) if (keep[p]) lums.push(0.2126 * TO_LIN[d[p * 4]] + 0.7152 * TO_LIN[d[p * 4 + 1]] + 0.0722 * TO_LIN[d[p * 4 + 2]]);
  lums.sort((a, b) => a - b);
  const white = lums.length ? lums[Math.floor(lums.length * 0.85)] : 1;
  const w8 = new Uint8Array(n), lum = new Float32Array(n);
  const keep2 = grow(keep, w, h, 2);
  for (let p = 0; p < n; p++) {
    let k = keep[p] ? 255 : 0;
    if (!k && keep2[p]) {
      // half weight on the pixel just outside (the shirt's soft outline), if it is not cloth, tie or backdrop
      const i = p * 4;
      if (d[i + 3] < 60 || m[i] > 100) continue;
      const x = p % w;
      // (on the tie's soft edge the shirt takes all of the share the tie leaves, two pixels out; a neutral
      // edge pixel, the shirt's own shading, is all shirt; anything else, skin, gets half)
      const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      const touching = (p >= w && keep[p - w]) || (p + w < n && keep[p + w]) || (x > 0 && keep[p - 1]) || (x < w - 1 && keep[p + 1]);
      // (the shirt's soft outline against the backdrop, part see-through, is shirt: no light rim round it)
      if (d[i + 3] < 200) { if (mx >= 95 && mx - mn <= 0.12 * mx + 6) k = 255; else continue; }
      else if (m[i + 1] > 0) k = 255;
      else if (touching) k = mx >= 95 && mx - mn <= 0.12 * mx + 6 ? 255 : 110;
      else continue;
    } else if (!k) continue;
    const i = p * 4;
    w8[p] = k;
    const l = 0.2126 * TO_LIN[d[i]] + 0.7152 * TO_LIN[d[i + 1]] + 0.0722 * TO_LIN[d[i + 2]];
    lum[p] = Math.min(1.06, l / white);
  }
  // (another model's layer may draw a sliver of its own shirt, a cuff, beside this one: it takes the colour too)
  const has = new Uint8Array(n);
  for (let p = 0; p < n; p++) if (w8[p]) has[p] = 1;
  data.shirtMap = { w8, lum, white, near: grow(has, w, h, 4), near2: grow(has, w, h, 2) };
  return data.shirtMap;
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin3 = (h) => hex(h).map((v) => TO_LIN[v]);

/** Box blur (3 passes ~ gaussian) of a float map. Used to let patterns follow the folds. */
function blur(src, w, h, r) {
  let a = Float32Array.from(src, (v) => v || 1);
  let b = new Float32Array(a.length);
  const k = 1 / (2 * r + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) { // rows
      const o = y * w;
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += a[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        b[o + x] = acc * k;
        acc += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) { // columns
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += b[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = acc * k;
        acc += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
      }
    }
  }
  return a;
}

// Tileable noise, made once. FINE: per-fibre speckle, stretched a little along a 45-degree twill.
// CLOUDS: smooth, large-scale unevenness. Both 256x256, values about -1..1.
const N = 256;
let FINE, CLOUDS;
function noise() {
  if (FINE) return;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const white = Float32Array.from({ length: N * N }, rnd);
  FINE = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const at = (dx, dy) => white[((y + dy + N) % N) * N + ((x + dx + N) % N)];
      FINE[y * N + x] = 0.5 * at(0, 0) + 0.3 * at(1, -1) + 0.2 * at(-1, 1); // twill: along the diagonal
    }
  // clouds: value noise from a coarse 16x16 grid, smoothly interpolated, two octaves
  CLOUDS = new Float32Array(N * N);
  for (const [cell, amp] of [[32, 0.7], [11, 0.3]]) {
    const g = Math.ceil(N / cell);
    const grid = Float32Array.from({ length: g * g }, rnd);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const fx = x / cell, fy = y / cell, ix = Math.floor(fx), iy = Math.floor(fy);
        const tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const v = (i, j) => grid[((iy + j) % g) * g + ((ix + i) % g)];
        const top = v(0, 0) + (v(1, 0) - v(0, 0)) * sx, bot = v(0, 1) + (v(1, 1) - v(0, 1)) * sx;
        CLOUDS[y * N + x] += amp * (top + (bot - top) * sy);
      }
  }
}

/** The cloth as a small model: two yarn colours, an optional chalk pattern, all in linear light. */
function fabricModel(f) {
  const a = lin3(f.color);
  // without a given second yarn, use a slightly lighter, greyer one (as most worsteds are woven)
  const b = f.yarn ? lin3(f.yarn) : a.map((v, i) => v * 1.25 + (a[0] * 0.21 + a[1] * 0.72 + a[2] * 0.07 - v) * 0.3);
  const pat = f.pattern || null;
  const PERIOD = { pinstripe: 12, check: 62, glen: 56, herringbone: 8 };
  const WIDTH = { pinstripe: 0.6, check: 0.8 };
  const ALPHA = { pinstripe: 0.3, check: 0.24, glen: 0.3, herringbone: 0.26 };
  return {
    a, b,
    pattern: pat,
    chalk: f.stripe ? lin3(f.stripe) : null,
    over: f.over ? lin3(f.over) : null, // a Prince of Wales check's coloured overcheck
    period: f.period || PERIOD[pat] || 12, // pixels on the 1024x1536 model (12 px ~ 1.5 cm)
    width: f.lineWidth || WIDTH[pat] || 0.6, // line width in pixels (sub-pixel = fine yarn)
    soft: f.soft ?? 0.5, // half-width of a line's soft edge in pixels (a chalk stripe is fuzzy, a pinstripe crisp)
    alpha: f.alpha ?? ALPHA[pat] ?? 0.3, // how strongly the pattern shows where fully covered
  };
}

// coverage (0..1) of a line `width` px wide with a soft edge of `soft` px, repeating every `period` px, at t
function line(t, period, width, soft = 0.5) {
  let d = t % period;
  if (d < 0) d += period;
  d = Math.min(d, period - d);
  const c = (width / 2 + soft - d) / (2 * soft);
  return c <= 0 ? 0 : c >= 1 ? 1 : c;
}
const mod = (a, n) => ((a % n) + n) % n;

/**
 * How much of the light yarn shows at (x, y), already shifted for the drape, 0..1; and (in OVER[0]) how much
 * of the overcheck colour. Stripes and checks are lines; Prince of Wales and herringbone are weaves:
 *  - glen: each repeat is four blocks, two of fine hairlines (lighter) and two of small "crow's foot" checks
 *    (darker), the classic Prince of Wales layout, with a thin coloured overcheck along the block edges;
 *  - herringbone: columns of short diagonal twill lines that change direction from column to column.
 * At normal size the fine work blends into the tone pattern you see on the real cloth; zoomed in, it shows.
 */
const OVER = [0];
function weave(fab, x, y) {
  OVER[0] = 0;
  const P = fab.period;
  switch (fab.pattern) {
    case 'pinstripe':
      return line(x, P, fab.width, fab.soft);
    case 'check':
      return Math.max(line(x, P, fab.width, fab.soft), line(y, P, fab.width, fab.soft));
    case 'glen': {
      const q = P / 2;
      const bx = mod(x, P) < q ? 0 : 1, by = mod(y, P) < q ? 0 : 1;
      // the blocks differ by the direction of their fine work, hardly by tone (about 0.48 vs 0.47 on average):
      // that is what keeps a real Prince of Wales quiet from a distance
      let c;
      if (bx === 0 && by === 0) c = 0.2 + 0.6 * line(x, 2, 0.9);
      else if (bx === 1 && by === 1) c = 0.2 + 0.6 * line(y, 2, 0.9);
      else c = 0.26 + 0.6 * Math.max(line(x, 4, 1.1), line(y, 4, 1.1)) * (line(x + y, 4, 1.6) * 0.5 + 0.5);
      if (fab.over) OVER[0] = Math.max(line(x - q / 2, P, 1.1, 0.7), line(y - q / 2, P, 1.1, 0.7));
      return c;
    }
    case 'herringbone': {
      const col = Math.floor(x / P);
      const t = y + (col & 1 ? 1 : -1) * mod(x, P);
      return line(t, 4, 1.4, 0.6);
    }
    default:
      return 0;
  }
}

// the cloth colour (linear light, before shading) of fabric model `fab` at pixel p into `col`
function clothColor(fab, p, x, y, soft, col) {
  const ni = (y & (N - 1)) * N + (x & (N - 1));
  // melange: mix the two yarns per fibre, plus faint cloudiness
  const t = 0.5 + 0.5 * FINE[ni] * 1.6;
  const mix = MELANGE * (t < 0 ? 0 : t > 1 ? 1 : t);
  const cloud = 1 + CLOUD * CLOUDS[((y >> 1) & (N - 1)) * N + ((x >> 1) & (N - 1))];
  for (let c = 0; c < 3; c++) col[c] = (fab.a[c] + (fab.b[c] - fab.a[c]) * mix) * cloud;
  // chalk lines, shifted across folds so they drape with the cloth
  if (fab.pattern) {
    const shift = (soft[p] - 1) * DRAPE;
    const cov = weave(fab, x + shift, y - shift * 0.6);
    if (cov > 0) {
      // a chalk line is a yarn, not paint: it breaks up a little along its length
      const broken = fab.pattern === 'pinstripe' || fab.pattern === 'check'
        ? 0.72 + 0.28 * CLOUDS[((y * 3) & (N - 1)) * N + ((((x / fab.period) | 0) * 37) & (N - 1))]
        : 1;
      const a = fab.alpha * cov * broken;
      for (let c = 0; c < 3; c++) col[c] += (fab.chalk[c] - col[c]) * a;
    }
    if (OVER[0] > 0) {
      const a = 0.45 * OVER[0];
      for (let c = 0; c < 3; c++) col[c] += (fab.over[c] - col[c]) * a;
    }
  }
}

// The eye reads a shadow by how much darker it LOOKS (lightness), not by the ratio of light: the same ratio that
// shows a clear fold in the mid-grey photo leaves a navy or burgundy cloth nearly flat (a lit sleeve and the
// shadow beside the body some 14 sRGB levels apart, against 38 in the photo), so its shadows read as the
// cloth's colour painted on. Each cloth's shade is raised to a power that gives it the photo's own steps of
// lightness (L* ~ Y^(1/3): power = (photo's cloth brightness / this cloth's)^(1/3)), within DEPTH_MIN..MAX:
// a dark cloth's folds go deep and its lit side lifts, a pale cloth is shaded a little more gently.
// The curve is then scaled so the cloth's average brightness is unchanged (its folds darker, its lit side lighter,
// the cloth as a whole still the colour chosen).
function depthCurve(fab, ref, hist) {
  const y = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const yc = y(fab.a) + (y(fab.b) - y(fab.a)) * MELANGE * 0.5;
  const d = Math.min(DEPTH_MAX, Math.max(DEPTH_MIN, Math.pow((ref || 0.13) / Math.max(yc, 1e-4), MATCH / 3)));
  const curve = new Float32Array(CURVE_N);
  let sum = 0, raw = 0, cnt = 0;
  for (let j = 0; j < CURVE_N; j++) {
    const s = SHADOW_FLOOR + j / CURVE_K;
    curve[j] = Math.pow(s, d);
    if (hist) { sum += hist[j] * curve[j]; raw += hist[j] * s; cnt += hist[j]; }
  }
  const norm = cnt && sum > 0 ? raw / sum : 1;
  for (let j = 0; j < CURVE_N; j++) curve[j] *= norm;
  return curve;
}

// light: multiply the cloth colour by the shade, let highlights go silvery and the deepest folds lose
// some colour; result in sRGB 0..255 into `col`
function lightUp(col, s, curve) {
  const k = curve ? curve[curveIndex(s)] : s;
  let r = col[0] * k, g = col[1] * k, b = col[2] * k;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const grey = s > 1 ? Math.min(1, (s - 1) / 0.6) * SILVER : s < 0.7 ? ((0.7 - s) / 0.7) * SHADOW_GREY : 0;
  if (grey > 0) { r += (lum - r) * grey; g += (lum - g) * grey; b += (lum - b) * grey; }
  col[0] = toSrgb(r); col[1] = toSrgb(g); col[2] = toSrgb(b);
}

/**
 * A tie as woven silk, not satin: the photo's highlights much softened (TIE_SHEEN), its folds a little gentler,
 * and a fine diagonal twill and grain in the silk, so a plain colour reads as a matte woven tie. sRGB into `out`.
 */
const TIE_SHEEN = 0.45; // share of the (already softened) highlight a tie keeps
const TIE_GRAIN = 0.07; // the silk's weave, as a fraction of its brightness
const TIE = [0, 0, 0];
function tieColor(tl, s, p, silk, out) {
  if (!silk) { for (let c = 0; c < 3; c++) out[c] = toSrgb(tl[c] * s); return; }
  let t = s > 1 ? 1 + (s - 1) * TIE_SHEEN : Math.pow(s, 0.9);
  const w = TIE_W, x = p % w, y = (p / w) | 0;
  const ni = (y & (N - 1)) * N + (x & (N - 1));
  t *= 1 + TIE_GRAIN * (0.6 * FINE[ni] + 0.8 * (line(x + y, 3, 1.1, 0.6) - 0.45));
  const lum = 0.2126 * tl[0] + 0.7152 * tl[1] + 0.0722 * tl[2];
  // silk's highlight stays coloured, but the brightest folds pale a little toward its own light
  const pale = t > 1.05 ? Math.min(0.25, (t - 1.05) * 0.8) : 0;
  for (let c = 0; c < 3; c++) out[c] = toSrgb((tl[c] + (lum - tl[c]) * pale) * t);
}
let TIE_W = 1024;

/**
 * Paint `fabric` on the cloth and `tie` on the mask's G channel (the lining in the garment view).
 * `trousers` (optional) is the trousers' own cloth; without it they match the jacket.
 * A fabric with `color: null` leaves the photo's own grey.
 * `person` (optional, from loadPerson in src/people.js) swaps the model: his head and hands are laid over the
 * picture first, shifted by `fit` ([[dx, dy] x 3] for head, left hand, right hand: where this jacket's sit
 * against the master's), everywhere except on the jacket's own cloth and tie, which stay in front.
 * `shirt` (optional, an option value from SHIRTS) colours the shirt; `color: null` keeps the photo's white.
 */
/**
 * Another model's hands come with a sliver of their own cuff, and his wrist is not as wide as Model 1's: in the
 * cuffs' band a few pixels can be left as holes (backdrop) or dark specks inside the cuff. A hole or speck with
 * shirt just above it and on both sides in its row, or a pixel of the layer's with shirt just above and below it
 * (its own cuff's shadow), takes the shirt around it (a little darker: the cuff's edge). At the collar, a notch
 * of the layer's skin cut into this picture's collar (collar below it and on both sides) is collar.
 * "Shirt" is this picture's shirt and the pixels of the layer's cuff painted as shirt (`touched` 2), or, for the
 * photo's own white, the layer's light neutral pixels beside this picture's shirt.
 */
function mendCuffs(o, data, touched, coloured) {
  const { w, h } = data;
  const { w8, near } = shirtMap(data);
  const y0 = Math.round(h * CUFF_TOP), y1 = Math.round(h * CUFF_BOTTOM);
  const c0 = Math.round(h * SHIRT_TOP), c1 = Math.round(h * 0.16); // the collar's rows
  const isShirt = new Uint8Array(w * h);
  for (let p = c0 * w; p < y1 * w; p++) {
    if (p === c1 * w) p = y0 * w;
    if (w8[p] || touched[p] === 2) { isShirt[p] = 1; continue; }
    if (coloured || !touched[p] || !near[p]) continue;
    const i = p * 4, mx = Math.max(o[i], o[i + 1], o[i + 2]), mn = Math.min(o[i], o[i + 1], o[i + 2]);
    if (o[i + 3] >= 200 && mx >= 140 && mx - mn <= 0.1 * mx + 6) isShirt[p] = 1;
  }
  for (let pass = 0; pass < 3; pass++) {
    const fill = [];
    for (let y = y0 + 3; y < y1; y++) {
      for (let x = 6; x < w - 6; x++) {
        const p = y * w + x, i = p * 4;
        if (isShirt[p]) continue;
        let up = false, dn = false, lf = false, rt = false;
        for (let r = 1; r <= 3 && !up; r++) up = isShirt[p - r * w] === 1;
        if (!up) continue;
        const hole = o[i + 3] < 200 || Math.max(o[i], o[i + 1], o[i + 2]) < 70;
        if (hole) {
          for (let r = 1; r <= 6 && !lf; r++) lf = isShirt[p - r] === 1;
          for (let r = 1; r <= 6 && !rt; r++) rt = isShirt[p + r] === 1;
          if (!(lf && rt)) continue;
        } else {
          // (a streak of the layer's own cuff shadow, with shirt above and below it; skin, cloth: left alone)
          if (touched[p] !== 1) continue;
          for (let r = 1; r <= 3 && !dn; r++) dn = isShirt[p + r * w] === 1;
          if (!dn) continue;
        }
        let r0 = 0, r1 = 0, r2 = 0, k = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const q = p + dy * w + dx;
          if (isShirt[q]) { r0 += o[q * 4]; r1 += o[q * 4 + 1]; r2 += o[q * 4 + 2]; k++; }
        }
        if (k) fill.push(p, r0 / k, r1 / k, r2 / k);
      }
    }
    if (!fill.length) break;
    for (let f = 0; f < fill.length; f += 4) {
      const p = fill[f], i = p * 4;
      o[i] = fill[f + 1] * 0.9; o[i + 1] = fill[f + 2] * 0.9; o[i + 2] = fill[f + 3] * 0.9; o[i + 3] = 255;
      isShirt[p] = 1;
    }
  }
  // the collar from behind: where the layer's neck meets this picture's collar, a notch of his skin (or a dark
  // speck) cut into the collar, with collar below it and on both sides, is collar
  for (let pass = 0; pass < 6; pass++) {
    const fill = [];
    for (let y = c0; y < c1 - 3; y++) {
      for (let x = 4; x < w - 4; x++) {
        const p = y * w + x;
        if (isShirt[p] || touched[p] !== 1) continue;
        let dn = false, lf = false, rt = false;
        for (let r = 1; r <= 3 && !dn; r++) dn = isShirt[p + r * w] === 1;
        for (let r = 1; r <= 6 && !lf; r++) lf = isShirt[p - r] === 1;
        for (let r = 1; r <= 6 && !rt; r++) rt = isShirt[p + r] === 1;
        if (!(dn && lf && rt)) continue;
        let r0 = 0, r1 = 0, r2 = 0, k = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const q = p + dy * w + dx;
          if (isShirt[q]) { r0 += o[q * 4]; r1 += o[q * 4 + 1]; r2 += o[q * 4 + 2]; k++; }
        }
        if (k) fill.push(p, r0 / k, r1 / k, r2 / k);
      }
    }
    if (!fill.length) break;
    for (let f = 0; f < fill.length; f += 4) {
      const p = fill[f], i = p * 4;
      o[i] = fill[f + 1]; o[i + 1] = fill[f + 2]; o[i + 2] = fill[f + 3]; o[i + 3] = 255;
      isShirt[p] = 1;
    }
  }
}

/**
 * The buttons in their own finish. The photo's buttons are small grey discs with a glassy streak or two; copying
 * their light onto a colour made flat "stickers" with a bright crescent. So each button is drawn as a real one,
 * lit as the cloth round it is lit (the median shade of a ring of cloth just outside it) from the upper left:
 * a rounded rim, a slightly dished face, four thread holes with the cloth's thread crossing them (on buttons big
 * enough to show them) and a soft contact shadow on the cloth below and to the right. Per finish:
 *   horn:  irregular grain (darker streaks and warmer, lighter patches, each button its own), a soft gloss;
 *   plain: a deeper gloss (black);
 *   pearl: pale, soft shading, faint growth rings and a gentle play of colour, a darker edge;
 *   metal: the light reflected (bright rim above, dark below), a fine turned texture, darker in the holes.
 * The circle comes from buttons.json (centred on the photo's own outline by tools/find_buttons.py); its edge is
 * soft over a pixel. 'Matching' buttons (no colour) are left as the cloth painted them.
 */
const BTN_LIGHT = (() => { const l = [-0.42, -0.58, 0.7]; const n = Math.hypot(...l); return l.map((v) => v / n); })();
const BTN_HALF = (() => { const hh = [BTN_LIGHT[0], BTN_LIGHT[1], BTN_LIGHT[2] + 1]; const n = Math.hypot(...hh); return hh.map((v) => v / n); })();
function hash2(x, y, seed) {
  let n = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed), c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** The button's surface tilt at distance t (0 centre, 1 edge) from its centre: + faces outward, - inward. */
function btnTilt(t) {
  if (t < 0.68) return -0.18 * (t / 0.68);           // the dished face, deepest at the centre
  if (t < 0.84) return -0.18 - 0.5 * ((t - 0.68) / 0.16); // up the inside of the rim
  return 1.6 * ((t - 0.84) / 0.16) ** 1.3;             // over the rounded rim and down to the cloth
}
function paintButtons(o, data, finish, cloth, vestCloth = cloth) {
  const { w, h, img, buttons, shade, mask, vestMap } = data;
  if (!buttons || !finish || !finish.color) return;
  const kind = finish.kind || 'plain';
  const base = lin3(finish.color);
  const threadOf = (c) => lin3(c && c.color ? c.color : '#6f7177');
  const clothThread = threadOf(cloth), vestThread = threadOf(vestCloth);
  const m = mask.data;
  const out = [0, 0, 0];
  for (const [bx, by, r] of buttons) {
    // (the waistcoat's buttons in the jacket's opening are sewn with the waistcoat's thread)
    const thread = vestMap && vestMap[Math.round(by) * w + Math.round(bx)] ? vestThread : clothThread;
    const seed = (Math.round(bx) * 31 + Math.round(by) * 17) | 0;
    // the light falling on this button: the cloth's own shade just around it
    const ringS = [];
    for (let k = 0; k < 48; k++) {
      const an = (k / 48) * Math.PI * 2;
      for (const rr of [r + 2.5, r + 4]) {
        const x = Math.round(bx + rr * Math.cos(an)), y = Math.round(by + rr * Math.sin(an));
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const p = y * w + x;
        if (m[p * 4] > 127) ringS.push(shade[p]);
      }
    }
    ringS.sort((p, q) => p - q);
    const L = ringS.length ? Math.min(1.25, Math.max(0.45, ringS[ringS.length >> 1])) : 1;
    const holes = r >= 6.5;
    const hOff = 0.18 * r, hR = Math.max(0.6, 0.085 * r);
    const grainAng = hash2(seed, 7, 3) * Math.PI;
    const gc = Math.cos(grainAng), gs = Math.sin(grainAng);
    const R = r + 3;
    const x0 = Math.max(0, Math.floor(bx - R)), x1 = Math.min(w - 1, Math.ceil(bx + R));
    const y0 = Math.max(0, Math.floor(by - R)), y1 = Math.min(h - 1, Math.ceil(by + R));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - bx, dy = y - by;
        const d = Math.hypot(dx, dy);
        const i = (y * w + x) * 4;
        const a = Math.min(1, Math.max(0, r + 0.5 - d));
        if (a < 1) {
          // contact shadow on the cloth: a soft crescent below and to the right
          const sd = Math.hypot(dx - 0.14 * r, dy - 0.2 * r) - r;
          if (sd > -1 && sd < 2.6 && m[i] > 60) {
            const k = (1 - a) * 0.38 * Math.max(0, 1 - Math.max(0, sd) / 2.6);
            o[i] *= 1 - k; o[i + 1] *= 1 - k; o[i + 2] *= 1 - k;
          }
        }
        if (a <= 0) continue;
        const t = Math.min(1, d / r);
        const ux = d > 1e-3 ? dx / d : 0, uy = d > 1e-3 ? dy / d : 0;
        const tl = btnTilt(t);
        let nx = tl * ux, ny = tl * uy, nz = 1;
        const nn = Math.hypot(nx, ny, nz); nx /= nn; ny /= nn; nz /= nn;
        const dif = Math.max(0, nx * BTN_LIGHT[0] + ny * BTN_LIGHT[1] + nz * BTN_LIGHT[2]) / BTN_LIGHT[2];
        const nh = Math.max(0, nx * BTN_HALF[0] + ny * BTN_HALF[1] + nz * BTN_HALF[2]);
        let c0 = base[0], c1 = base[1], c2 = base[2];
        let v0, v1, v2;
        if (kind === 'metal') {
          // reflected light: bright where the surface faces the light, dark where it turns away
          const f = nx * BTN_LIGHT[0] + ny * BTN_LIGHT[1];
          let e = 0.62 + 1.1 * f + 0.06 * Math.sin(d * 2.6); // fine turned rings on the face
          e = Math.max(0.16, e);
          const sp = Math.pow(nh, 60) * 1.4;
          v0 = (c0 * e + sp * (0.55 * c0 / base[1] + 0.45) * 0.9) * L;
          v1 = (c1 * e + sp * 0.9) * L;
          v2 = (c2 * e + sp * (0.55 * c2 / base[1] + 0.45) * 0.9) * L;
        } else {
          if (kind === 'horn') {
            // grain: long irregular streaks along the button's own direction, and broad mottling
            const gx = (dx * gc + dy * gs), gy = (-dx * gs + dy * gc);
            const n1 = vnoise(gx * 0.35, gy * 1.6, seed), n2 = vnoise(gx * 0.18 + 5, gy * 0.5, seed + 1);
            const k = 0.62 + 0.55 * n1 * n1 + 0.45 * n2;
            const warm = Math.max(0, n2 - 0.55) * 0.9; // amber where the horn is thin
            c0 *= k * (1 + 0.5 * warm); c1 *= k * (1 + 0.15 * warm); c2 *= k * (1 - 0.2 * warm);
          } else if (kind === 'pearl') {
            const ring = 0.5 + 0.5 * Math.sin(d * 3.1 + vnoise(dx * 0.5, dy * 0.5, seed) * 4);
            const ang = Math.atan2(dy, dx) * 2 + d * 0.7;
            c0 *= 0.95 + 0.04 * ring + 0.035 * Math.sin(ang);
            c1 *= 0.95 + 0.04 * ring + 0.03 * Math.sin(ang + 2.1);
            c2 *= 0.96 + 0.04 * ring + 0.045 * Math.sin(ang + 4.2);
            const edge = t > 0.86 ? 1 - 0.18 * (t - 0.86) / 0.14 : 1; // a darker, greyer edge
            c0 *= edge; c1 *= edge; c2 *= edge;
          }
          const soft = kind === 'pearl' ? 0.55 : 0.35;
          const lit = (soft + (1 - soft) * dif) * L;
          const gloss = (kind === 'pearl' ? 0.05 : kind === 'horn' ? 0.07 : 0.1) * Math.pow(nh, kind === 'pearl' ? 12 : 40) * L;
          v0 = c0 * lit + gloss; v1 = c1 * lit + gloss; v2 = c2 * lit + gloss;
        }
        if (holes) {
          // four thread holes, the thread crossing them in the cloth's colour
          const hx = Math.abs(dx), hy = Math.abs(dy);
          const dh = Math.hypot(hx - hOff, hy - hOff);
          const onX = Math.min(Math.abs(dx - dy), Math.abs(dx + dy)) / Math.SQRT2;
          const thr = Math.max(0, Math.min(1, 0.65 - onX)) * (Math.max(hx, hy) < hOff + 0.1 ? 1 : 0);
          const hole = Math.max(0, Math.min(1, hR + 0.5 - dh));
          const dark = kind === 'metal' ? 0.25 : 0.35;
          if (hole > 0) { const k = 1 - hole * (1 - dark); v0 *= k; v1 *= k; v2 *= k; }
          if (thr > 0) {
            const tlit = 0.7 * L, q = thr * 0.7;
            v0 += (thread[0] * tlit - v0) * q; v1 += (thread[1] * tlit - v1) * q; v2 += (thread[2] * tlit - v2) * q;
          }
        }
        out[0] = toSrgb(v0); out[1] = toSrgb(v1); out[2] = toSrgb(v2);
        o[i] += (out[0] - o[i]) * a;
        o[i + 1] += (out[1] - o[i + 1]) * a;
        o[i + 2] += (out[2] - o[i + 2]) * a;
      }
    }
  }
}

export function paint(canvas, data, fabric, tie, trousers = fabric, person = null, fit = null, shirt = null, button = null, vest = fabric, lining = null) {
  const { w, h, img, mask, shade, parts } = data;
  TIE_W = w;
  canvas.width = w;
  canvas.height = h;
  const out = new ImageData(new Uint8ClampedArray(img.data), w, h);
  const o = out.data;
  const m = mask.data;
  const sh = shirt && shirt.color ? shirtMap(data) : null;
  const touched = person ? new Uint8Array(w * h) : null; // pixels the other model's layer has drawn
  if (person) {
    const { idx, reg, wgt, px } = person;
    const cuff0 = Math.round(h * CUFF_TOP), cuff1 = Math.round(h * CUFF_BOTTOM);
    const collarRows = Math.round(h * 0.16);
    const { near: cuffNear, w8: sw8 } = shirtMap(data); // (cuffNear: within 4 px of this picture's shirt)
    const byKnot = (x, y) => { // within 10 px of the tie
      for (let yy = Math.max(0, y - 10); yy <= Math.min(h - 1, y + 10); yy++) {
        for (let xx = Math.max(0, x - 10); xx <= Math.min(w - 1, x + 10); xx++) if (m[(yy * w + xx) * 4 + 1] > 127) return true;
      }
      return false;
    };
    for (let k = 0; k < idx.length; k++) {
      const p = idx[k];
      const f = fit[reg[k]];
      const x = (p % w) + f[0], y = ((p / w) | 0) + f[1];
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = (y * w + x) * 4;
      if (m[i] + m[i + 1] >= 254) continue; // all cloth or tie: the jacket is in front
      if (m[i + 1] > 0) continue; // the tie's soft edge (part tie, part neutral shadow) is this picture's too
      // Near the jacket's cloth keep the picture's own background, shirt and jacket-grey pixels: the
      // jacket's soft edge and its outermost pixels (which the cloth mask leaves out), and the shirt along the
      // lapels, are this picture's. Skin and dark shadows there come from the new model (the old ones must go).
      const io = img.data;
      const mx = Math.max(io[i], io[i + 1], io[i + 2]), mn = Math.min(io[i], io[i + 1], io[i + 2]);
      const keepable = io[i + 3] < 128 || (mx > 60 && mx - mn < 0.14 * mx);
      // (from behind, in the collar's rows, this picture's light collar end beside the jacket's collar gives way to
      // the new model's skin: his collar sits lower, and Model 1's pointed collar end showed above it)
      const sk = p * 4, slx = Math.max(px[sk], px[sk + 1], px[sk + 2]);
      const collarEnd = person.back && y < collarRows && mx >= 140 && px[sk + 3] >= 250 &&
        slx - Math.min(px[sk], px[sk + 1], px[sk + 2]) >= 0.2 * slx;
      if (keepable && !collarEnd) {
        let near = false;
        for (let r = 1; r <= 4 && !near; r++) {
          const up = y >= r ? i - r * w * 4 : i, dn = y + r < h ? i + r * w * 4 : i;
          const lf = x >= r ? i - r * 4 : i, rt = x + r < w ? i + r * 4 : i;
          near = m[up] > 127 || m[dn] > 127 || m[lf] > 127 || m[rt] > 127;
        }
        if (near) continue;
      }
      // Only the person changes: this picture's skin, hair and dark shadows give way to the layer (its skin, hair
      // or background), and the layer's skin and hair are drawn. Everything else is this picture's own: its
      // shirt (white or its grey shading; each jacket picture has its own collar, drawn to meet its lapels and
      // tie) and its background.
      const j = p * 4;
      const lx = Math.max(px[j], px[j + 1], px[j + 2]), ln = Math.min(px[j], px[j + 1], px[j + 2]);
      // (a not fully opaque pixel is the old outline's soft edge, or background: it gives way too)
      // (the tie's soft red edge, outside the tie mask, is far redder than any skin: it stays)
      const tieEdge = io[i] > 2 * io[i + 1] && io[i] > 1.8 * io[i + 2] && io[i] > 40;
      // (and the neutral shadow right beside the tie, between the knot and the collar's point: it is the
      // knot's, not the old man's; a hole or the layer's red showed there)
      if (mx - mn < 0.14 * mx + 4) {
        let byTie = false;
        for (let r = 1; r <= 3 && !byTie; r++) {
          const up = y >= r ? i - r * w * 4 : i, dn = y + r < h ? i + r * w * 4 : i;
          const lf = x >= r ? i - r * 4 : i, rt = x + r < w ? i + r * 4 : i;
          byTie = m[up + 1] > 127 || m[dn + 1] > 127 || m[lf + 1] > 127 || m[rt + 1] > 127;
        }
        if (byTie) continue;
      }
      // (neutral but darker than shirt shading is hair's edge or shadow)
      const oldPerson = !tieEdge && (io[i + 3] < 250 || mx < 110 || mx - mn >= 0.12 * mx);
      // (the layer's own photo had a red tie: by the knot its claret edge and the red glow it cast on his shirt's
      // shadow, red above green with blue about green, are not drawn; skin there has blue well below green, and
      // a beard's dark red-brown is further from the knot)
      const redGlow = px[j] > px[j + 1] + 8 && px[j + 2] >= px[j + 1] - 6;
      const claret = px[j] < 120 && px[j + 2] >= 0.7 * px[j + 1] && px[j] >= 1.5 * px[j + 1] + 8;
      if ((redGlow || claret) && byKnot(x, y)) continue;
      const newPerson = px[j + 3] >= 128 && (lx < 70 || lx - ln >= 0.12 * lx);
      if (!oldPerson && !newPerson) continue;
      // (where the layer has nothing, this picture's shirt shading stays: a hole opened in the shirt beside
      // the knot)
      if (px[j + 3] < 128 && io[i + 3] >= 250 && mx - mn < 0.14 * mx + 4 && sw8[y * w + x] > 0 && byKnot(x, y)) continue;
      const z = wgt[k];
      if (px[j + 3] < 128 && y >= cuff0 && y < cuff1) {
        // under a cuff, where this picture's wrist is wider than the layer's: the cuff runs on (a light grey,
        // given the shirt's colour below) rather than a hole through the man. The cuff is under the jacket's
        // sleeve, or (jacket off) the shirt's own sleeve ends there.
        let near = false;
        if (cuffNear[y * w + x]) {
          // (jacket off: only a hole inside the cuff, with this picture's shirt just above it and on both sides
          // in its row; beside a narrower wrist the backdrop shows, as it should)
          const at = (xx, yy) => xx >= 0 && xx < w && yy >= 0 && sw8[yy * w + xx] > 0;
          let up = false, lf = false, rt = false;
          for (let r = 1; r <= 3 && !up; r++) up = at(x, y - r);
          for (let r = 1; r <= 6 && !lf; r++) lf = at(x - r, y);
          for (let r = 1; r <= 6 && !rt; r++) rt = at(x + r, y);
          near = up && lf && rt;
        }
        for (let r = 1; r <= 4 && !near; r++) {
          const up = y >= r ? i - r * w * 4 : i, lf = x >= r ? i - r * 4 : i, rt = x + r < w ? i + r * 4 : i;
          near = m[up] > 127 || m[lf] > 127 || m[rt] > 127;
        }
        if (near) {
          for (let c = 0; c < 3; c++) o[i + c] += (205 - o[i + c]) * z;
          o[i + 3] += (255 - o[i + 3]) * z;
          if (touched && z > 0) touched[y * w + x] = 1;
          continue;
        }
      }
      for (let c = 0; c < 4; c++) o[i + c] += (px[j + c] - o[i + c]) * z;
      if (touched && z > 0) touched[y * w + x] = 1;
    }
  }
  noise();
  // the waistcoat in its own cloth: in its own pictures it is the top garment (the jacket's share); with the
  // jacket on, the pixels laid into the jacket's opening (vestMap)
  const { vestTop, vestMap } = data;
  const fabJ0 = fabric.color ? fabricModel(fabric) : null;
  const fabV = vest === fabric ? fabJ0 : vest.color ? fabricModel(vest) : null;
  const fabJ = vestTop ? fabV : fabJ0;
  const fabT = trousers === fabric ? fabJ0 : trousers.color ? fabricModel(trousers) : null;
  const inVest = vestMap && fabV !== fabJ0 ? vestMap : null;
  const soft = (fabJ && fabJ.pattern) || (fabT && fabT.pattern) || (inVest && fabV && fabV.pattern) ? softOf(data) : null; // only stripes and checks drape
  const two = fabT !== fabJ;
  const tl = tie.color ? lin3(tie.color) : null;
  const silk = !data.gLining; // a tie (where G is a lining, the garment view and the waistcoat's back: flat)
  // the open jacket's lining (flat, as the garment view's), over the jacket's cloth there
  const LN = data.lining && lining && lining.color ? data.lining : null;
  const ll = LN ? lin3(lining.color) : null, lsh = data.lshade, LC = [0, 0, 0];
  const cj = [0, 0, 0];
  const ct = [0, 0, 0];
  const curves = new Map();
  const curveOf = (f) => { if (f && !curves.has(f)) curves.set(f, depthCurve(f, shade.ref, shade.hist)); return f ? curves.get(f) : null; };
  const kJ = curveOf(fabJ), kV = curveOf(fabV), kT = curveOf(fabT);

  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const fm = m[i] / 255;
    const tm = m[i + 1] / 255;
    // share of this pixel that is trousers (only matters when they have their own cloth)
    const q = two ? parts[p] / 255 : 0;
    const fJ = inVest && inVest[p] ? fabV : fabJ; // (the top garment here: jacket or waistcoat)
    const usesJ = q < 1 && fJ, usesT = q > 0 && fabT;
    // where cloth and tie/lining meet, a pixel can belong partly to each (R + G <= 255): blend both
    const doF = fm > 0 && (usesJ || usesT || (LN && LN[p] > 0));
    const doT = tm > 0 && tl;
    if (!doF && !doT) continue;
    const s = shade[p];
    const wf = doF ? fm : 0;
    const wt = doT ? tm : 0;
    const keep = Math.max(0, 1 - wf - wt);
    if (doF) {
      const x = p % w, y = (p / w) | 0;
      // a cloth left as the photo's own grey keeps the photo's pixel
      if (fJ && q < 1) { clothColor(fJ, p, x, y, soft, cj); lightUp(cj, s, fJ === fabJ ? kJ : kV); } else { cj[0] = o[i]; cj[1] = o[i + 1]; cj[2] = o[i + 2]; }
      if (q > 0) {
        if (fabT) { clothColor(fabT, p, x, y, soft, ct); lightUp(ct, s, kT); } else { ct[0] = o[i]; ct[1] = o[i + 1]; ct[2] = o[i + 2]; }
        for (let c = 0; c < 3; c++) cj[c] += (ct[c] - cj[c]) * q;
      }
      if (LN && LN[p] && parts[p] < 128) {
        const a = LN[p] / 255;
        tieColor(ll, lsh[p], p, false, LC);
        for (let c = 0; c < 3; c++) cj[c] += (LC[c] - cj[c]) * a;
      }
      for (let c = 0; c < 3; c++) o[i + c] = o[i + c] * keep + cj[c] * wf;
      if (doT) { tieColor(tl, s, p, silk, TIE); for (let c = 0; c < 3; c++) o[i + c] += TIE[c] * wt; }
    } else {
      tieColor(tl, s, p, silk, TIE);
      for (let c = 0; c < 3; c++) o[i + c] = o[i + c] * keep + TIE[c] * wt;
    }
  }
  if (sh) {
    // the shirt: its colour times its own shading (in linear light, as the cloth), soft at its outline
    const sc = lin3(shirt.color);
    const { w8, lum, white, near, near2 } = sh;
    const cuffA = Math.round(h * CUFF_TOP) * w, cuffB = Math.round(h * CUFF_BOTTOM) * w; // the cuffs' band
    const collarEnd = Math.round(h * 0.16) * w; // the collar's rows end here
    for (let p = 0, i = 0; p < w * h; p++, i += 4) {
      if (touched && touched[p]) {
        // the layer's own shirt (light, neutral, opaque), next to this picture's shirt
        // (also the light, slightly warm rim of the layer's cuff, and its shadowed lower edge (neutral, or in the
        // cuffs' band very dark or a warm grey): the shirt's shading, not specks of another shirt; skin is warmer)
        if (!near[p] || o[i + 3] < 200) continue;
        if (p < collarEnd) {
          // (at the neck: only just above the collar, never up the sides of his neck nor on its soft outline)
          if (o[i + 3] < 250) continue;
          let below = false;
          for (let r = 1; r <= 3 && !below; r++) below = p + r * w < w * h && w8[p + r * w] > 0;
          if (!below) continue;
        }
        const mx = Math.max(o[i], o[i + 1], o[i + 2]), mn = Math.min(o[i], o[i + 1], o[i + 2]);
        const shirtLike = (mx >= 140 && mx - mn <= 0.1 * mx + 6) || (mx >= 185 && mx - mn <= 0.17 * mx) ||
          (near2[p] && (mx - mn <= 0.1 * mx + 5 ||
            (p >= cuffA && p < cuffB && (mx < 60 || (mx >= 75 && mx - mn <= 0.26 * mx)))));
        if (!shirtLike) {
          // (where the layer's skin meets this shirt, its light edge pixels are part skin, part its own collar
          // or cuff: half shirt colour, so no pale rim runs along the neckline)
          if (near2[p] && mx >= 190 && mx - mn <= 0.3 * mx) {
            const l = Math.min(1.06, (0.2126 * TO_LIN[o[i]] + 0.7152 * TO_LIN[o[i + 1]] + 0.0722 * TO_LIN[o[i + 2]]) / white);
            for (let c = 0; c < 3; c++) o[i + c] = (o[i + c] + toSrgb(sc[c] * l)) / 2;
          }
          continue;
        }
        const l = Math.min(1.06, (0.2126 * TO_LIN[o[i]] + 0.7152 * TO_LIN[o[i + 1]] + 0.0722 * TO_LIN[o[i + 2]]) / white);
        for (let c = 0; c < 3; c++) o[i + c] = toSrgb(sc[c] * l);
        touched[p] = 2; // (now shirt)
        continue;
      }
      if (!w8[p]) continue;
      const z = w8[p] / 255, l = lum[p];
      if (m[i + 1] > 0 && m[i] === 0 && tl) {
        // a tie-edge pixel: the tie's share stays; the photo's share left beside it becomes the shirt
        const share = 1 - m[i + 1] / 255, io = img.data;
        for (let c = 0; c < 3; c++) o[i + c] += (toSrgb(sc[c] * l) - io[i + c]) * share * z;
        continue;
      }
      for (let c = 0; c < 3; c++) o[i + c] += (toSrgb(sc[c] * l) - o[i + c]) * z;
    }
  }
  if (person) mendCuffs(o, data, touched, !!sh);
  paintButtons(o, data, button, vestTop ? vest : fabric, vest);
  canvas.getContext('2d').putImageData(out, 0, 0);
}
