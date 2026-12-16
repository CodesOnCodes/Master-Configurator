// The Front / Back and Jacket on / off views (pictures made by tools/process_views.py, in src/assets/views/).
// Front with the jacket is the jacket picture itself (src/assets/suits/); when the trousers are not the regular,
// flat, plain-hem pair it wears, its legs below the jacket come from the matching no-jacket picture.
// The back of the jacket is the same for every lapel, button and style: only the vent changes it. The jacket
// covers the back pockets, so they show with the jacket off.
import { hasPicture, loadDressed, loadVariant } from './recolor.js';

const reports = import.meta.glob('./assets/views/report.json', { eager: true, import: 'default' });
const fits = import.meta.glob('./assets/views/fit.json', { eager: true, import: 'default' });
const report = Object.values(reports)[0] ?? {};
const fit = Object.values(fits)[0] ?? {};
const layout = report._layout ?? {};

const frontTrousers = (c) => `front_trousers__${c.fit}_${c.pleats}_${c.cuffs}`;
const backTrousers = (c) => `back_trousers__${c.fit}_${c.cuffs}_${c.backPockets}`;
const backJacket = (c) => `back_jacket__${c.vent}`;

/** Which views have pictures. */
export const HAS_BACK = hasPicture('views', 'back_jacket__none');
export const HAS_NO_JACKET = hasPicture('views', 'front_trousers__regular_none_no');

/**
 * What to show: { key, load() }. `key` names the picture (changes when it does); `fitKey` is the picture whose
 * head and hands the other models' layers are fitted to.
 */
export function pictureFor(config, variantKey, side, jacket) {
  if (side === 'back' && HAS_BACK) {
    if (!jacket && hasPicture('views', backTrousers(config))) {
      const k = backTrousers(config);
      return { key: k, fitKey: k, load: () => loadVariant(k, 'views') };
    }
    const j = hasPicture('views', backJacket(config)) ? backJacket(config) : 'back_jacket__none';
    const legs = backTrousers(config);
    // the jacket picture wears regular legs with a plain hem; the pockets are under the jacket
    if (config.fit === 'regular' && config.cuffs === 'no' || !hasPicture('views', legs) || layout.back_belt_bottom == null) {
      return { key: j, fitKey: j, load: () => loadVariant(j, 'views') };
    }
    return { key: `${j}+${legs}`, fitKey: j, load: () => loadDressed({ set: 'views', key: j }, legs, layout.back_belt_bottom) };
  }
  const legs = frontTrousers(config);
  if (!jacket && HAS_NO_JACKET && hasPicture('views', legs)) {
    return { key: legs, fitKey: legs, load: () => loadVariant(legs, 'views') };
  }
  const plain = config.fit === 'regular' && config.pleats === 'none' && config.cuffs === 'no';
  if (plain || !hasPicture('views', legs) || layout.front_belt_bottom == null) {
    return { key: variantKey, fitKey: variantKey, load: () => loadVariant(variantKey) };
  }
  return {
    key: `${variantKey}+${legs}`,
    fitKey: variantKey,
    load: () => loadDressed({ set: 'suits', key: variantKey }, legs, layout.front_belt_bottom),
  };
}

/** Head and hands shift of a view picture against the master (null if it is not a view picture). */
export const viewFit = (key) => fit[key] ?? null;
