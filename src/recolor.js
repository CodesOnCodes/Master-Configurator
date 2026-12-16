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

// Two picture sets with the same keys: 'suits' (on the model) and 'ghost' (the garment on its own).
const urls = import.meta.glob(['./assets/suits/*', './assets/ghost/*', './assets/views/*.webp', './assets/views/*.png'], { eager: true, query: '?url', import: 'default' });
const urlFor = (set, key, ext) => urls[`./assets/${set}/${key}.${ext}`];

// --- tuning knobs ---------------------------------------------------------
const SHEEN = 0.4;        // 0 = fully matte, 1 = keep the photo's highlights as they are
const SHADOW_FLOOR = 0.14; // darkest shade allowed (stops pure black patches)
const MAX_SHADE = 1.35;    // brightest shade allowed
const EDGE_SHADE = 0.8;    // outline pixels are never lighter than this
const DEPTH = 1.0;         // >1 exaggerates folds, <1 flattens them
const MELANGE = 0.55;      // how much the second yarn colour shows (0 = flat colour)
const CLOUD = 0.035;       // faint, large-scale unevenness of the cloth (fraction of brightness)
const SILVER = 0.4;        // how far the brightest highlights lose their colour (wool sheen)
const SHADOW_GREY = 0.25;  // how far the deepest folds lose their colour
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
  return shade;
}

/** True when `set/key` has a picture (for the views, which may not all exist). */
export const hasPicture = (set, key) => Boolean(urlFor(set, key, 'webp'));

function raw(set, key) {
  return Promise.all([
    loadImg(urlFor(set, key, 'webp')),
    loadImg(urlFor(set, key, 'mask.png')),
    urlFor(set, key, 'parts.png') ? loadImg(urlFor(set, key, 'parts.png')) : null,
  ]).then(([a, b, c]) => {
    const img = pixels(a);
    const mask = pixels(b);
    const w = img.width, h = img.height;
    // trousers share per pixel, 0..255
    const parts = new Uint8Array(w * h);
    if (c) {
      const d = pixels(c).data;
      for (let p = 0; p < w * h; p++) parts[p] = d[p * 4];
    } else if (set === 'ghost') {
      const x0 = Math.round((ghostLayout.split * w) / ghostLayout.width);
      for (let y = 0; y < h; y++) parts.fill(255, y * w + x0, y * w + w);
    }
    return { w, h, img, mask, parts };
  });
}
const finish = ({ w, h, img, mask, parts }) => {
  const shade = shadeMap(img, mask);
  return { w, h, img, mask, shade, parts, soft: blur(shade, w, h, 16) };
};

/** Load a variant's picture and mask. In the 'ghost' set the mask's G channel is the lining, painted like the tie. */
export function loadVariant(key, set = 'suits') {
  const id = `${set}/${key}`;
  if (!cache.has(id)) cache.set(id, raw(set, key).then(finish));
  return cache.get(id);
}

// max over a (2r+1) square, for a 0/1 map
function grow(src, w, h, r) {
  const a = new Uint8Array(w * h), b = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) {
      if (!src[o + x]) continue;
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) a[o + k] = 1;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (!a[y * w + x]) continue;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) b[k * w + x] = 1;
    }
  }
  return b;
}

/**
 * A jacket picture wearing other trousers: below the jacket, the legs come from a no-jacket picture of the same
 * man in the same place (other fit, pleats or hem). The jacket, its soft edge (4 px) and everything above the belt
 * stay the jacket picture's own; so do the hands, unless they touch the legs.
 */
export function loadDressed(base, legsKey, beltBottom) {
  const id = `${base.set}/${base.key}+${legsKey}`;
  if (!cache.has(id)) {
    cache.set(
      id,
      Promise.all([raw(base.set, base.key), raw('views', legsKey)]).then(([J, T]) => {
        const { w, h } = J;
        const n = w * h;
        const jm = J.mask.data, tm = T.mask.data;
        const jacket = new Uint8Array(n), legs = new Uint8Array(n);
        for (let p = 0; p < n; p++) {
          const cloth = jm[p * 4] > 127;
          if (cloth && J.parts[p] < 128) jacket[p] = 1;
          else if (cloth || tm[p * 4] > 127) legs[p] = 1;
        }
        // the jacket's lowest row in each column: the legs start below it
        const lowest = new Int32Array(w).fill(-1);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (jacket[y * w + x]) lowest[x] = y;
        const nearJacket = grow(jacket, w, h, 4);
        const zone = grow(legs, w, h, 3);
        const img = new ImageData(new Uint8ClampedArray(J.img.data), w, h);
        const mask = new ImageData(new Uint8ClampedArray(jm), w, h);
        const parts = J.parts.slice();
        const io = img.data, mo = mask.data, ti = T.img.data;
        for (let y = beltBottom + 1; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const p = y * w + x;
            if (!zone[p] || nearJacket[p] || y <= lowest[x]) continue;
            const i = p * 4;
            for (let c = 0; c < 4; c++) { io[i + c] = ti[i + c]; mo[i + c] = tm[i + c]; }
            parts[p] = 255;
          }
        }
        return finish({ w, h, img, mask, parts });
      }),
    );
  }
  return cache.get(id);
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

// light: multiply the cloth colour by the shade, let highlights go silvery and the deepest folds lose
// some colour; result in sRGB 0..255 into `col`
function lightUp(col, s) {
  let r = col[0] * s, g = col[1] * s, b = col[2] * s;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const grey = s > 1 ? Math.min(1, (s - 1) / 0.35) * SILVER : s < 0.5 ? ((0.5 - s) / 0.5) * SHADOW_GREY : 0;
  if (grey > 0) { r += (lum - r) * grey; g += (lum - g) * grey; b += (lum - b) * grey; }
  col[0] = toSrgb(r); col[1] = toSrgb(g); col[2] = toSrgb(b);
}

/**
 * Paint `fabric` on the cloth and `tie` on the mask's G channel (the lining in the garment view).
 * `trousers` (optional) is the trousers' own cloth; without it they match the jacket.
 * A fabric with `color: null` leaves the photo's own grey.
 * `person` (optional, from loadPerson in src/people.js) swaps the model: his head and hands are laid over the
 * picture first, shifted by `fit` ([[dx, dy] x 3] for head, left hand, right hand: where this jacket's sit
 * against the master's), everywhere except on the jacket's own cloth and tie, which stay in front.
 */
export function paint(canvas, data, fabric, tie, trousers = fabric, person = null, fit = null) {
  const { w, h, img, mask, shade, soft, parts } = data;
  canvas.width = w;
  canvas.height = h;
  const out = new ImageData(new Uint8ClampedArray(img.data), w, h);
  const o = out.data;
  const m = mask.data;
  if (person) {
    const { idx, reg, wgt, px } = person;
    for (let k = 0; k < idx.length; k++) {
      const p = idx[k];
      const f = fit[reg[k]];
      const x = (p % w) + f[0], y = ((p / w) | 0) + f[1];
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = (y * w + x) * 4;
      if (m[i] + m[i + 1] >= 254) continue; // all cloth or tie: the jacket is in front
      // Near the jacket's cloth keep the picture's own background, shirt and jacket-grey pixels: the
      // jacket's soft edge and its outermost pixels (which the cloth mask leaves out), and the shirt along the
      // lapels, are this picture's. Skin and dark shadows there come from the new model (the old ones must go).
      const io = img.data;
      const mx = Math.max(io[i], io[i + 1], io[i + 2]), mn = Math.min(io[i], io[i + 1], io[i + 2]);
      const keepable = io[i + 3] < 128 || (mx > 60 && mx - mn < 0.14 * mx);
      if (keepable) {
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
      // (neutral but darker than shirt shading is hair's edge or shadow)
      const oldPerson = !tieEdge && (io[i + 3] < 250 || mx < 110 || mx - mn >= 0.12 * mx);
      const newPerson = px[j + 3] >= 128 && (lx < 70 || lx - ln >= 0.12 * lx);
      if (!oldPerson && !newPerson) continue;
      const z = wgt[k];
      for (let c = 0; c < 4; c++) o[i + c] += (px[j + c] - o[i + c]) * z;
    }
  }
  noise();
  const fabJ = fabric.color ? fabricModel(fabric) : null;
  const fabT = trousers === fabric ? fabJ : trousers.color ? fabricModel(trousers) : null;
  const two = fabT !== fabJ;
  const tl = tie.color ? lin3(tie.color) : null;
  const cj = [0, 0, 0];
  const ct = [0, 0, 0];

  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const fm = m[i] / 255;
    const tm = m[i + 1] / 255;
    // share of this pixel that is trousers (only matters when they have their own cloth)
    const q = two ? parts[p] / 255 : 0;
    const usesJ = q < 1 && fabJ, usesT = q > 0 && fabT;
    // where cloth and tie/lining meet, a pixel can belong partly to each (R + G <= 255): blend both
    const doF = fm > 0 && (usesJ || usesT);
    const doT = tm > 0 && tl;
    if (!doF && !doT) continue;
    const s = shade[p];
    const wf = doF ? fm : 0;
    const wt = doT ? tm : 0;
    const keep = Math.max(0, 1 - wf - wt);
    if (doF) {
      const x = p % w, y = (p / w) | 0;
      // a cloth left as the photo's own grey keeps the photo's pixel
      if (fabJ && q < 1) { clothColor(fabJ, p, x, y, soft, cj); lightUp(cj, s); } else { cj[0] = o[i]; cj[1] = o[i + 1]; cj[2] = o[i + 2]; }
      if (q > 0) {
        if (fabT) { clothColor(fabT, p, x, y, soft, ct); lightUp(ct, s); } else { ct[0] = o[i]; ct[1] = o[i + 1]; ct[2] = o[i + 2]; }
        for (let c = 0; c < 3; c++) cj[c] += (ct[c] - cj[c]) * q;
      }
      for (let c = 0; c < 3; c++) o[i + c] = o[i + c] * keep + cj[c] * wf;
      if (doT) for (let c = 0; c < 3; c++) o[i + c] += toSrgb(tl[c] * s) * wt;
    } else {
      for (let c = 0; c < 3; c++) o[i + c] = o[i + c] * keep + toSrgb(tl[c] * s) * wt;
    }
  }
  canvas.getContext('2d').putImageData(out, 0, 0);
}
