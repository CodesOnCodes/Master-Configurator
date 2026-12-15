// Recolours the grey suit in the browser. Each variant ships with a mask
// (R = jacket/trousers, G = tie). Inside the mask we keep only the photo's
// LIGHT AND SHADOW (a "shade" value per pixel) and multiply it onto the new
// colour in linear light. Nothing is added on top, so shadows keep the hue of the
// fabric and highlights don't wash out to white.

// Two picture sets with the same keys: 'suits' (on the model) and 'ghost' (the garment on its own).
const urls = import.meta.glob(['./assets/suits/*', './assets/ghost/*'], { eager: true, query: '?url', import: 'default' });
const urlFor = (set, key, ext) => urls[`./assets/${set}/${key}.${ext}`];

// --- tuning knobs ---------------------------------------------------------
const SHEEN = 0.4;        // 0 = fully matte, 1 = keep the photo's highlights as they are
const SHADOW_FLOOR = 0.14; // darkest shade allowed (stops pure black patches)
const MAX_SHADE = 1.35;    // brightest shade allowed
const EDGE_SHADE = 0.8;    // outline pixels are never lighter than this
const DEPTH = 1.0;         // >1 exaggerates folds, <1 flattens them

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

/** Load a variant's picture and mask. In the 'ghost' set the mask's G channel is the lining, painted like the tie. */
export function loadVariant(key, set = 'suits') {
  const id = `${set}/${key}`;
  if (!cache.has(id)) {
    cache.set(
      id,
      Promise.all([loadImg(urlFor(set, key, 'webp')), loadImg(urlFor(set, key, 'mask.png'))]).then(([a, b]) => {
        const img = pixels(a);
        const mask = pixels(b);
        return { w: img.width, h: img.height, img, mask, shade: shadeMap(img, mask) };
      }),
    );
  }
  return cache.get(id);
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const patterns = new Map();

/** Fabric colour/pattern as linear-light RGB, one triplet per pixel. */
function patternLinear(w, h, f) {
  const id = `${f.id}-${w}x${h}`;
  if (!patterns.has(id)) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = f.color;
    x.fillRect(0, 0, w, h);
    x.fillStyle = f.stripe;
    x.globalAlpha = 0.5;
    if (f.pattern === 'pinstripe') for (let px = 6; px < w; px += 11) x.fillRect(px, 0, 1.1, h);
    if (f.pattern === 'check') {
      for (let px = 20; px < w; px += 58) x.fillRect(px, 0, 1.4, h);
      for (let py = 20; py < h; py += 58) x.fillRect(0, py, w, 1.4);
    }
    const d = x.getImageData(0, 0, w, h).data;
    const lin = new Float32Array(w * h * 3);
    for (let p = 0, i = 0, j = 0; p < w * h; p++, i += 4, j += 3) {
      lin[j] = TO_LIN[d[i]];
      lin[j + 1] = TO_LIN[d[i + 1]];
      lin[j + 2] = TO_LIN[d[i + 2]];
    }
    patterns.set(id, lin);
  }
  return patterns.get(id);
}

export function paint(canvas, data, fabric, tie) {
  const { w, h, img, mask, shade } = data;
  canvas.width = w;
  canvas.height = h;
  const out = new ImageData(new Uint8ClampedArray(img.data), w, h);
  const o = out.data;
  const m = mask.data;
  const pat = fabric.color ? patternLinear(w, h, fabric) : null;
  const tl = tie.color ? hex(tie.color).map((v) => TO_LIN[v]) : null;

  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const fm = m[i] / 255;
    const tm = m[i + 1] / 255;
    // where cloth and tie/lining meet, a pixel can belong partly to each (R + G <= 255): blend both
    const doF = fm > 0 && pat;
    const doT = tm > 0 && tl;
    if (!doF && !doT) continue;
    const s = shade[p];
    const j = p * 3;
    const wf = doF ? fm : 0;
    const wt = doT ? tm : 0;
    const keep = Math.max(0, 1 - wf - wt);
    for (let c = 0; c < 3; c++) {
      let v = o[i + c] * keep;
      if (doF) v += toSrgb(pat[j + c] * s) * wf;
      if (doT) v += toSrgb(tl[c] * s) * wt;
      o[i + c] = v;
    }
  }
  canvas.getContext('2d').putImageData(out, 0, 0);
}
