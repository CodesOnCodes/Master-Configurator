// The Front / Back and Jacket on / off views (pictures made by tools/process_views.py, in src/assets/views/).
// Front with the jacket is the jacket picture itself (src/assets/suits/); when the trousers are not the regular,
// flat, plain-hem pair it wears, its legs below the jacket come from the matching no-jacket picture.
// The back of the jacket is the same for every lapel, button and style: only the vent changes it. The jacket
// covers the back pockets, so they show with the jacket off. A waistcoat (src/assets/views/front_vest__*,
// back_vest) shows with the jacket off, and from the front in the jacket's opening; from behind the jacket hides it.
// The jacket worn open (src/assets/open/, same keys as the jackets; tools/process_open.py) is a viewing choice,
// from the front with the jacket on; there is no open picture of the shawl lapel.
import { SHOW_OPEN } from './config.js';
import { hasPicture, loadDressed, loadVariant, pocketId } from './recolor.js';

const reports = import.meta.glob('./assets/views/report.json', { eager: true, import: 'default' });
const fits = import.meta.glob('./assets/views/fit.json', { eager: true, import: 'default' });
const adjusterFiles = import.meta.glob('./assets/views/adjusters.json', { eager: true, import: 'default' });
const openReports = import.meta.glob('./assets/open/report.json', { eager: true, import: 'default' });
const openReport = Object.values(openReports)[0] ?? {};
const report = Object.values(reports)[0] ?? {};
const adjusters = Object.values(adjusterFiles)[0] ?? {};
const fit = Object.values(fits)[0] ?? {};
const layout = report._layout ?? {};

const frontTrousers = (c) => `front_trousers__${c.fit}_${c.pleats}_${c.cuffs}`;
const backTrousers = (c) => `back_trousers__${c.fit}_${c.cuffs}_${c.backPockets}`;
const backJacket = (c) => `back_jacket__${c.vent}`;
const vestFront = (c) => `front_vest__${c.vestStyle}_${c.vestButtons}_${c.vestLapel}_${c.vestBottom}`;
const VEST_BACK = 'back_vest';

/**
 * Side adjusters instead of belt loops (tools/process_adjusters.py): the band round the waist that the page lays
 * onto the picture it shows (`loadDressed`'s `band`), per side and fit; null with belt loops or without pictures.
 */
const bandFor = (c, side) => {
  if (c.waistband !== 'adjusters') return null;
  const key = `${side}_adjusters__${c.fit}`;
  const r = adjusters[key];
  if (!r || !hasPicture('views', key)) return null;
  return { set: 'views', key, y0: r.band[0], y1: r.band[1], x: r.x, bottom: r.bottom };
};

/** Which views have pictures. */
export const HAS_BACK = hasPicture('views', 'back_jacket__none');
export const HAS_NO_JACKET = hasPicture('views', 'front_trousers__regular_none_no');
/** Whether the jacket can be shown open (a picture of it worn open exists). */
export const HAS_OPEN = SHOW_OPEN && hasPicture('open', 'single_2_notch_standard');
export const hasOpen = (variantKey) => hasPicture('open', variantKey);

/** The waistcoat is drawn when it is ordered and its picture exists (tools/process_vests.py). */
export const vestShown = (c) => c.vest === 'yes' && hasPicture('views', vestFront(c));

/**
 * What to show: { key, load() }. `key` names the picture (changes when it does); `fitKey` is the picture whose
 * head and hands the other models' layers are fitted to.
 */
export function pictureFor(config, variantKey, side, jacket, open = false) {
  // other pockets (tools/process_pockets.py) show from the front: the jacket's with the jacket on, the
  // waistcoat's with it off (with the jacket on, the jacket covers the waistcoat's pockets)
  const pk = side === 'front' ? {
    jacket: jacket && config.pockets && config.pockets !== 'flap' ? config.pockets : null,
    vest: !jacket && vestShown(config) && config.vestPockets && config.vestPockets !== 'jetted' ? config.vestPockets : null,
  } : null;
  const tag = pocketId(pk);
  if (!tag) return pick(config, variantKey, side, jacket, loadVariant, loadDressed, open);
  const r = pick(config, variantKey, side, jacket, (k, set = 'suits') => loadVariant(k, set, pk),
    (b, l, bb, v = null, band = null) => loadDressed(b, l, bb, v, band, pk), open);
  return { ...r, key: r.key + tag };
}

function pick(config, variantKey, side, jacket, loadVariant, loadDressed, open) {
  const vest = vestShown(config);
  if (side === 'back' && HAS_BACK) {
    if (!jacket && vest && hasPicture('views', VEST_BACK)) {
      // the waistcoat from behind (its satin back in the lining's colour: `lining`), legs as ordered
      const legs = backTrousers(config);
      const plain = config.fit === 'regular' && config.cuffs === 'no' && config.backPockets === 'jetted';
      const band = bandFor(config, 'back');
      const own = !plain && hasPicture('views', legs) && layout.back_belt_bottom != null;
      if (!own && !band) {
        return { key: VEST_BACK, fitKey: VEST_BACK, lining: true, load: () => loadVariant(VEST_BACK, 'views') };
      }
      return {
        key: `${VEST_BACK}+${own ? legs : ''}+${band?.key ?? ''}`, fitKey: VEST_BACK, lining: true,
        load: () => loadDressed({ set: 'views', key: VEST_BACK }, own ? legs : null, layout.back_belt_bottom, null, band),
      };
    }
    if (!jacket && hasPicture('views', backTrousers(config))) {
      const k = backTrousers(config);
      const band = bandFor(config, 'back');
      if (band) return { key: `${k}+${band.key}`, fitKey: k, load: () => loadDressed({ set: 'views', key: k }, null, null, null, band) };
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
  const plain = config.fit === 'regular' && config.pleats === 'none' && config.cuffs === 'no';
  const ownLegs = !plain && hasPicture('views', legs) && layout.front_belt_bottom != null;
  const band = bandFor(config, 'front');
  const bandId = band ? `+${band.key}` : '';
  if (!jacket && vest) {
    // the waistcoat with the jacket off: its own picture, legs as ordered
    const k = vestFront(config);
    if (!ownLegs && !band) return { key: k, fitKey: k, load: () => loadVariant(k, 'views') };
    return { key: `${k}+${ownLegs ? legs : ''}${bandId}`, fitKey: k, load: () => loadDressed({ set: 'views', key: k }, ownLegs ? legs : null, layout.front_belt_bottom, null, band) };
  }
  if (!jacket && HAS_NO_JACKET && hasPicture('views', legs)) {
    if (band) return { key: `${legs}${bandId}`, fitKey: legs, load: () => loadDressed({ set: 'views', key: legs }, null, null, null, band) };
    return { key: legs, fitKey: legs, load: () => loadVariant(legs, 'views') };
  }
  const vk = vest ? vestFront(config) : null;
  // the jacket buttoned (src/assets/suits/) or worn open (src/assets/open/: its head and hands fit as "open/<key>")
  const set = open && hasOpen(variantKey) ? 'open' : 'suits';
  const id = set === 'open' ? `open/${variantKey}` : variantKey;
  if (!ownLegs && !vk && !band) {
    return { key: id, fitKey: id, load: () => loadVariant(variantKey, set) };
  }
  if (set === 'open') {
    // The open jacket shows its belt, some 30 px higher than the no-jacket pictures' (its trousers were drawn
    // with a higher rise): other legs start below that picture's own belt (and buckle), the waistband of side
    // adjusters is moved up onto this belt, and under a waistcoat the belt's rows take the waistcoat picture's
    // trousers (the waistcoat covers the waistband).
    const own = openReport[variantKey]?.belt_bottom ?? openReport[variantKey]?.belt?.[1] ?? layout.front_belt_bottom;
    const legsFrom = ownLegs ? Math.max(own + 2, (report[legs]?.belt?.[1] ?? layout.front_belt_bottom) + 24) : null;
    const shifted = band ? { ...band, dy: own - (openReport._views_belt_bottom ?? own) } : null;
    return {
      key: `${id}+${ownLegs ? legs : ''}+${vk ?? ''}${bandId}`,
      fitKey: id,
      load: () => loadDressed({ set, key: variantKey, belt: own }, ownLegs ? legs : null, legsFrom, vk, shifted),
    };
  }
  // the jacket picture with the ordered legs, the waistcoat in its opening and / or the side adjusters
  return {
    key: `${id}+${ownLegs ? legs : ''}+${vk ?? ''}${bandId}`,
    fitKey: id,
    load: () => loadDressed({ set, key: variantKey }, ownLegs ? legs : null, layout.front_belt_bottom, vk, band),
  };
}

/** Head and hands shift of a view picture against the master (null if it is not a view picture). */
export const viewFit = (key) => fit[key] ?? null;
