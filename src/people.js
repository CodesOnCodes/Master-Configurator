// The models (people) the customer can see the suit on. The original model is in every jacket picture; each
// other model is a head-and-hands layer made by tools/process_people.py from one AI image, drawn over whichever
// jacket is chosen (under its cloth, so collar and sleeves stay in front). See docs/prompts/model_people_prompts.md.
import { PEOPLE_LABELS } from './config.js';
import { viewFit } from './views.js';

const layerUrls = import.meta.glob('./assets/people/*.webp', { eager: true, query: '?url', import: 'default' });
const zoneUrls = import.meta.glob('./assets/people/zone.png', { eager: true, query: '?url', import: 'default' });
const fits = import.meta.glob('./assets/people/fit.json', { eager: true, import: 'default' });
const reports = import.meta.glob('./assets/people/report.json', { eager: true, import: 'default' });

// the same for the back view: one layer per model in people/back/ (tools/process_back_people.py)
const backLayerUrls = import.meta.glob('./assets/people/back/*.webp', { eager: true, query: '?url', import: 'default' });
const backZoneUrls = import.meta.glob('./assets/people/back/zone.png', { eager: true, query: '?url', import: 'default' });
const backFits = import.meta.glob('./assets/people/back/fit.json', { eager: true, import: 'default' });
const backZoneUrl = Object.values(backZoneUrls)[0];
const backFit = Object.values(backFits)[0] ?? {};

const zoneUrl = Object.values(zoneUrls)[0];
const fit = Object.values(fits)[0] ?? {};
const report = Object.values(reports)[0] ?? { models: {} };
const REGIONS = ['head', 'left', 'right'];

const ids = Object.keys(layerUrls)
  .map((p) => p.match(/\/([a-z0-9_]+)\.webp$/)?.[1])
  .filter((id) => id && report.models?.[id]);

/** [{ id, label, chip }]: the original first, then every model that has a layer. */
export const PEOPLE = zoneUrl
  ? [
      { id: 'original', label: PEOPLE_LABELS.original ?? 'Model 1', chip: report.original_chip ?? '#6e4f42' },
      ...ids.map((id, i) => ({ id, label: PEOPLE_LABELS[id] ?? `Model ${i + 2}`, chip: report.models[id].chip })),
    ]
  : [{ id: 'original', label: 'Model 1', chip: '#6e4f42' }];

export const hasPerson = (id) => PEOPLE.some((p) => p.id === id);

function load(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0);
      resolve(x.getImageData(0, 0, img.width, img.height));
    };
    img.onerror = reject;
    img.src = url;
  });
}

// where the layer applies, as a list of pixels: index, region (0 head, 1 left hand, 2 right hand), weight
const zones = new Map();
function loadZone(url) {
  if (!zones.has(url)) {
    zones.set(url, load(url).then((z) => {
      const d = z.data;
      const n = z.width * z.height;
      let count = 0;
      for (let p = 0; p < n; p++) if (d[p * 4] || d[p * 4 + 1] || d[p * 4 + 2]) count++;
      const idx = new Int32Array(count);
      const reg = new Uint8Array(count);
      const wgt = new Float32Array(count);
      for (let p = 0, k = 0; p < n; p++) {
        const r = d[p * 4], g = d[p * 4 + 1], b = d[p * 4 + 2];
        if (!(r || g || b)) continue;
        idx[k] = p;
        reg[k] = r >= g && r >= b ? 0 : g >= b ? 1 : 2;
        wgt[k] = Math.max(r, g, b) / 255;
        k++;
      }
      return { w: z.width, h: z.height, idx, reg, wgt };
    }));
  }
  return zones.get(url);
}

const cache = new Map();
/** True when model `id` can be shown from behind. */
export const hasBack = (id) => id === 'original' || Boolean(backZoneUrl && backLayerUrls[`./assets/people/back/${id}.webp`]);

/** The layer of model `id` for the front or the back (null for the original), ready for paint(). */
export function loadPerson(id, side = 'front') {
  if (!id || id === 'original' || !hasPerson(id)) return Promise.resolve(null);
  const back = side === 'back';
  if (back && !hasBack(id)) return Promise.resolve(null);
  const k = `${side}/${id}`;
  if (!cache.has(k)) {
    const url = back ? backLayerUrls[`./assets/people/back/${id}.webp`] : layerUrls[`./assets/people/${id}.webp`];
    cache.set(k, Promise.all([load(url), loadZone(back ? backZoneUrl : zoneUrl)]).then(([layer, z]) => ({ id, back, px: layer.data, ...z })));
  }
  return cache.get(k);
}

/** How far this jacket's head and hands sit from the master's: [[dx, dy] x 3], in REGIONS order. */
export const fitFor = (variantKey) =>
  REGIONS.map((r) => (fit[variantKey] ?? backFit[variantKey] ?? viewFit(variantKey))?.[r] ?? [0, 0]);
