// Everything the customer can choose, plus the rules, pricing and order spec.
// Options with `preview: false` change the order but are not drawn yet.

const v = (id, label, extra = {}) => ({ id, label, price: 0, ...extra });

export const CURRENCY = '$';
export const BASE_PRICE = 349;

// color: null means "keep the original grey of the photo".
// color = the main yarn, yarn = the second yarn woven with it (melange), as real suitings are.
// Patterns: stripe = chalk colour; optional period (px), lineWidth (px), alpha. See src/recolor.js.
// group: the collection a cloth is listed under. Prices confirmed by the owner.
const PLAIN = { group: 'The plains' };
const FANCY = { group: 'Stripes & checks' };
export const FABRICS = [
  v('grey', 'Light Grey', { ...PLAIN, color: null }),
  v('mid-grey', 'Mid Grey', { ...PLAIN, color: '#53565c', yarn: '#666970' }),
  v('charcoal', 'Charcoal', { ...PLAIN, color: '#383b41', yarn: '#4d5057' }),
  v('navy', 'Navy Wool', { ...PLAIN, color: '#1d2740', yarn: '#2a3858' }),
  v('midnight', 'Midnight Blue', { ...PLAIN, color: '#141a28', yarn: '#1d2538', price: 30 }),
  v('black', 'Black', { ...PLAIN, color: '#17171a', yarn: '#232327', price: 30 }),
  v('brown', 'Chocolate Brown', { ...PLAIN, color: '#3b2b22', yarn: '#4a382c', price: 35 }),
  v('tan', 'Tan', { ...PLAIN, color: '#a88a66', yarn: '#917453', price: 20 }),
  v('olive', 'Olive', { ...PLAIN, color: '#4a4934', yarn: '#5a5840', price: 35 }),
  v('forest', 'Forest Green', { ...PLAIN, color: '#2a3d31', yarn: '#384c3e', price: 35 }),
  v('burgundy', 'Burgundy', { ...PLAIN, color: '#4d1f28', yarn: '#5e2a33', price: 35 }),
  v('ivory', 'Ivory', { ...PLAIN, color: '#d6cdb9', yarn: '#c4b9a2', price: 35 }),
  v('grey-pin', 'Grey Pinstripe', { ...FANCY, color: '#4c525b', yarn: '#5b616a', pattern: 'pinstripe', stripe: '#d4d7dc', price: 40 }),
  v('navy-pin', 'Navy Pinstripe', { ...FANCY, color: '#1c2540', yarn: '#283456', pattern: 'pinstripe', stripe: '#c9d0dd', price: 40 }),
  v('navy-chalk', 'Navy Chalk Stripe', {
    ...FANCY, color: '#1e2638', yarn: '#2a3449', pattern: 'pinstripe', stripe: '#b9bfca',
    period: 22, lineWidth: 1.4, soft: 1.2, alpha: 0.26, price: 45,
  }),
  v('navy-check', 'Navy Windowpane', { ...FANCY, color: '#202a42', yarn: '#2b3756', pattern: 'check', stripe: '#8a9ab8', price: 40 }),
  v('glen', 'Prince of Wales', { ...FANCY, color: '#4a4d52', yarn: '#5a5d62', pattern: 'glen', stripe: '#c9cacc', over: '#5d7bb0', price: 55 }),
  v('herringbone', 'Brown Herringbone', { ...FANCY, color: '#4a3d33', yarn: '#5a4b3f', pattern: 'herringbone', stripe: '#9c8b78', price: 50 }),
];

/* Trousers in their own cloth. DEMO PRICING, to be replaced once the owner sets the real prices: the dearer of
 * the two cloths' surcharges, plus a flat fee for cutting the suit from two cloths. */
export const SPLIT_CLOTH_FEE = 20;
export const TROUSER_FABRICS = [
  // its chip shows whatever the jacket's cloth is (`sameAs`)
  v('match', 'Same as the jacket', { color: null, sameAs: 'fabric' }),
  ...FABRICS.map((f) => ({ ...f, price: 0 })), // priced in priceBreakdown, with the jacket's cloth
];
/* The waistcoat in its own cloth: the same list, priced the same way (DEMO PRICING, as above: the dearest of the
 * suit's cloths, plus SPLIT_CLOTH_FEE for each cloth beyond the first). */
export const VEST_FABRICS = TROUSER_FABRICS;

/* Names for the models (people) the customer can see the suit on, by the id their image was saved under
 * (tools/process_people.py). A model without a name here is called "Model 2", "Model 3", ... in turn. */
export const PEOPLE_LABELS = { original: 'Model 1' };

// Tie colours: woven silk in the muted shades real ties come in (painted matte, with a fine twill, in
// src/recolor.js; the photo's own satin red is no longer used). Free, like the shirt. Ids of the first six are
// kept, so saved designs still open.
export const TIES = [
  v('red', 'Claret', { color: '#8c2232' }),
  v('burgundy', 'Burgundy', { color: '#5a1a26' }),
  v('navy', 'Navy', { color: '#1d2946' }),
  v('royal', 'Royal blue', { color: '#2c4679' }),
  v('steel', 'Steel blue', { color: '#5f7893' }),
  v('teal', 'Teal', { color: '#24504f' }),
  v('green', 'Bottle green', { color: '#24443a' }),
  v('olive', 'Olive', { color: '#55573a' }),
  v('gold', 'Mustard', { color: '#a1803c' }),
  v('rust', 'Rust', { color: '#8a4630' }),
  v('brown', 'Chocolate', { color: '#45302a' }),
  v('rose', 'Dusty rose', { color: '#a87c80' }),
  v('plum', 'Plum', { color: '#4e2e4a' }),
  v('silver', 'Silver', { color: '#a6aab2' }),
  v('charcoal', 'Charcoal', { color: '#393b40' }),
  v('black', 'Black', { color: '#17171a' }),
];

// Shirt colours: muted, as real shirtings are. color: null keeps the photo's white shirt. Free (confirmed by the owner), like the tie.
// Painted in the browser on the shirt the pictures show (src/recolor.js, shirtMap); the garment view has no shirt.
export const SHIRTS = [
  v('white', 'White', { color: null, chip: '#f6f5f1' }),
  v('ecru', 'Ecru', { color: '#efe7d6' }),
  v('sky', 'Sky blue', { color: '#cddcec' }),
  v('blue', 'Oxford blue', { color: '#a8bed8' }),
  v('chambray', 'Chambray', { color: '#8ea4bf' }),
  v('pink', 'Pale pink', { color: '#efd6d6' }),
  v('lavender', 'Lavender', { color: '#d9d3e6' }),
  v('mint', 'Mint', { color: '#d4e3d8' }),
  v('butter', 'Butter', { color: '#efe5c6' }),
  v('grey', 'Pearl grey', { color: '#d3d4d6' }),
  v('navy', 'Navy', { color: '#2d3a52' }),
  v('charcoal', 'Charcoal', { color: '#45474c' }),
  v('black', 'Black', { color: '#262629' }),
];

// Inside lining of the jacket. Drawn in the garment (ghost mannequin) view, where the lining shows.
// color: null keeps the lining as photographed (near-black). Prices are 0 until the owner sets them.
// The jacket worn open (on the model and in the garment view): hidden until the owner sends green copies of
// the open pictures' linings (owner's request). Set to true to show the Open buttons again.
export const SHOW_OPEN = false;

export const LININGS = [
  v('black', 'Midnight', { color: null, chip: '#17171a' }),
  v('burgundy', 'Burgundy', { color: '#6e1f2f' }),
  v('royal', 'Royal Blue', { color: '#24408e' }),
  v('emerald', 'Emerald', { color: '#1d5c46' }),
  v('gold', 'Champagne', { color: '#c2a066' }),
  v('plum', 'Plum', { color: '#4b2346' }),
  v('silver', 'Silver', { color: '#a3a8b0' }),
];

const sizes = (list) => list.map((s) => v(String(s), String(s)));

// Order matters: an option may depend on any option above it.
export const OPTIONS = {
  fabric: { label: 'Fabric', type: 'swatch', default: 'grey', preview: true, values: FABRICS },
  trouserFabric: { label: 'Trouser cloth', type: 'swatch', default: 'match', preview: true, values: TROUSER_FABRICS },
  style: {
    label: 'Jacket style',
    type: 'choice',
    default: 'single',
    preview: true,
    values: [v('single', 'Single-breasted'), v('double', 'Double-breasted', { price: 40 })],
  },
  buttons: {
    label: 'Buttons',
    type: 'choice',
    default: '2',
    preview: true,
    values: [
      v('1', '1 button', { style: 'single' }),
      v('2', '2 buttons', { style: 'single' }),
      v('3', '3 buttons', { style: 'single' }),
      v('4', '4 buttons', { style: 'double' }),
      v('6', '6 buttons', { style: 'double' }),
    ],
  },
  // The buttons' finish (horn, metal, ...): painted over the buttons found by tools/find_buttons.py. Free for
  // now (owner to set prices). 'match' is the cloth's own colour, as before. `kind` picks how it is painted.
  buttonFinish: {
    label: 'Button finish',
    type: 'color',
    default: 'match',
    preview: true,
    values: [
      v('match', 'Matching the cloth', { color: null, chip: '#6f7177' }),
      v('horn', 'Dark horn', { color: '#3a2a21', kind: 'horn' }),
      v('lighthorn', 'Light horn', { color: '#9b7a57', kind: 'horn' }),
      v('black', 'Black', { color: '#1b1b1e', kind: 'plain' }),
      v('pearl', 'Mother of pearl', { color: '#d9d3c8', kind: 'pearl' }),
      v('gold', 'Gold', { color: '#a98a52', kind: 'metal' }),
      v('silver', 'Silver', { color: '#9ea2a8', kind: 'metal' }),
    ],
  },
  lapel: {
    label: 'Lapel',
    type: 'choice',
    default: 'notch',
    preview: true,
    values: [v('notch', 'Notch'), v('peak', 'Peak', { price: 25 }), v('shawl', 'Shawl', { price: 25 })],
  },
  lapelWidth: {
    label: 'Lapel width',
    type: 'choice',
    default: 'standard',
    preview: true,
    values: [v('slim', 'Slim'), v('standard', 'Standard'), v('wide', 'Wide')],
  },  // The jacket's hip pockets (tools/process_pockets.py lays the style's pockets onto every jacket picture).
  pockets: {
    label: 'Pockets',
    type: 'choice',
    default: 'flap',
    preview: true,
    values: [
      v('flap', 'Flap'), v('jetted', 'Jetted'), v('slanted', 'Slanted flap'),
      v('ticket', 'Flap with ticket pocket'), v('patch', 'Patch'),
    ],
  },

  shirt: { label: 'Shirt', type: 'color', default: 'white', preview: true, values: SHIRTS },
  tie: { label: 'Tie', type: 'color', default: 'red', preview: true, values: TIES },
  lining: { label: 'Lining', type: 'color', default: 'black', preview: true, values: LININGS },
  // Back-view options. Free (confirmed by the owner); drawn in the Back view (src/views.js).
  vent: {
    label: 'Vents',
    type: 'choice',
    preview: true,
    default: 'side',
    values: [v('none', 'No vent'), v('centre', 'Centre vent'), v('side', 'Side vents')],
  },

  fit: { label: 'Trouser fit', type: 'choice', default: 'regular', preview: true, values: [v('slim', 'Slim'), v('regular', 'Regular')] },
  pleats: { label: 'Pleats', type: 'choice', default: 'none', preview: true, values: [v('none', 'Flat front'), v('single', 'Single pleat')] },
  backPockets: {
    label: 'Back pockets',
    type: 'choice',
    preview: true,
    default: 'jetted',
    values: [v('jetted', 'Jetted'), v('flap', 'Flap')],
  },
  cuffs: { label: 'Hems', type: 'choice', default: 'no', preview: true, values: [v('no', 'Plain hem'), v('yes', 'Cuffed')] },
  // side adjusters: a buckled tab on each side of the waistband, worn without a belt (tools/process_adjusters.py); free, confirmed by the owner
  waistband: { label: 'Waistband', type: 'choice', default: 'loops', preview: true, values: [v('loops', 'Belt loops'), v('adjusters', 'Side adjusters')] },
  vest: {
    label: 'Waistcoat',
    type: 'choice',
    default: 'no',
    values: [v('no', 'No waistcoat'), v('yes', 'Add waistcoat', { price: 69 })],
  },
  // The waistcoat's cloth: the jacket's (default) or its own (painted on the same pictures). Shown once a
  // waistcoat is added.
  vestFabric: {
    label: 'Waistcoat cloth',
    type: 'swatch',
    default: 'match',
    preview: true,
    values: VEST_FABRICS,
    when: (c) => c.vest === 'yes',
  },
  // The waistcoat's cut (pictures by tools/process_vests.py). Shown once a waistcoat is added (`when`); free
  // (confirmed by the owner). Its back is satin in the lining's colour.
  vestStyle: {
    label: 'Waistcoat style',
    type: 'choice',
    default: 'single',
    preview: true,
    when: (c) => c.vest === 'yes',
    values: [v('single', 'Single-breasted'), v('double', 'Double-breasted')],
  },
  vestButtons: {
    label: 'Waistcoat buttons',
    type: 'choice',
    default: '5',
    preview: true,
    when: (c) => c.vest === 'yes',
    values: [
      v('4', '4 buttons', { styles: ['single'] }),
      v('5', '5 buttons', { styles: ['single'] }),
      v('6', '6 buttons', { styles: ['single', 'double'] }),
    ],
  },
  vestLapel: {
    label: 'Waistcoat lapel',
    type: 'choice',
    default: 'none',
    preview: true,
    when: (c) => c.vest === 'yes',
    values: [v('none', 'No lapel'), v('notch', 'Notch'), v('peak', 'Peak')],
  },
  vestBottom: {
    label: 'Waistcoat bottom',
    type: 'choice',
    default: 'pointed',
    preview: true,
    when: (c) => c.vest === 'yes',
    values: [v('pointed', 'Pointed'), v('straight', 'Straight')],
  },  vestPockets: {
    label: 'Waistcoat pockets',
    type: 'choice',
    default: 'jetted',
    preview: true,
    when: (c) => c.vest === 'yes',
    values: [
      v('jetted', 'Jetted'), v('watch', 'Jetted with a watch pocket'), v('flap', 'Flap'), v('patch', 'Patch'),
      v('none', 'No pockets'),
    ],
  },


  jacketSize: { label: 'Jacket size (chest)', type: 'select', default: '40', values: sizes([36, 38, 40, 42, 44, 46, 48, 50]) },
  jacketLength: {
    label: 'Jacket length',
    type: 'select',
    default: 'regular',
    values: [v('short', 'Short'), v('regular', 'Regular'), v('long', 'Long')],
  },
  waist: { label: 'Trouser waist (in)', type: 'select', default: '34', values: sizes([28, 30, 32, 34, 36, 38, 40, 42, 44]) },
  trouserLength: {
    label: 'Trouser length',
    type: 'select',
    default: 'regular',
    values: [v('short', 'Short'), v('regular', 'Regular'), v('long', 'Long')],
  },
};

export const STEPS = [
  { id: 'fabric', label: 'Fabric', options: ['fabric'], note: 'The trousers can be cut from a different cloth in the Trousers step.' },
  { id: 'jacket', label: 'Jacket', options: ['style', 'buttons', 'buttonFinish', 'lapel', 'lapelWidth', 'pockets', 'lining', 'vent'], note: 'Vents are at the back of the jacket: choosing one turns the model round (Front / Back above the picture).' },
  { id: 'styling', label: 'Shirt & tie', options: ['shirt', 'tie'] },
  { id: 'trousers', label: 'Trousers', options: ['trouserFabric', 'fit', 'pleats', 'waistband', 'backPockets', 'cuffs'], note: `A second cloth adds a ${CURRENCY}${SPLIT_CLOTH_FEE} cutting fee, and the dearer cloth's surcharge applies (demo prices). The model shows the trousers with the jacket off; the Jacket and Back buttons above the picture show them under the jacket and from behind.` },
  { id: 'waistcoat', label: 'Waistcoat', options: ['vest', 'vestFabric', 'vestStyle', 'vestButtons', 'vestLapel', 'vestBottom', 'vestPockets'], note: `Cut from the jacket's cloth unless you choose another (a further ${CURRENCY}${SPLIT_CLOTH_FEE} cutting fee, demo price), with a satin back in the lining's colour. The model shows it with the jacket off; the Jacket button above the picture puts the jacket on over it.` },
  { id: 'size', label: 'Size', options: ['jacketSize', 'jacketLength', 'waist', 'trouserLength'] },
  { id: 'review', label: 'Review', options: [] },
];

export const findValue = (key, id) => OPTIONS[key].values.find((x) => x.id === id);

/** The cloth the trousers are cut from: the jacket's, unless another one was chosen. */
export const trouserCloth = (config) =>
  config.trouserFabric && config.trouserFabric !== 'match' && config.trouserFabric !== config.fabric
    ? findValue('fabric', config.trouserFabric) ?? findValue('fabric', config.fabric)
    : findValue('fabric', config.fabric);
/** True when jacket and trousers are cut from two different cloths. */
export const twoCloths = (config) => trouserCloth(config).id !== config.fabric;
/** The cloth the waistcoat is cut from: the jacket's, unless another one was chosen. */
export const vestCloth = (config) =>
  config.vestFabric && config.vestFabric !== 'match' && config.vestFabric !== config.fabric
    ? findValue('fabric', config.vestFabric) ?? findValue('fabric', config.fabric)
    : findValue('fabric', config.fabric);
/** The suit's distinct cloths (jacket, trousers, and the waistcoat when there is one), in that order. */
const suitCloths = (config) => {
  const all = [findValue('fabric', config.fabric), trouserCloth(config)];
  if (config.vest === 'yes') all.push(vestCloth(config));
  return all.filter((c, k) => all.findIndex((d) => d.id === c.id) === k);
};

/* ------------------------------------------------------------------ rules
 * A rule returns null (available), { hidden: true } (not shown) or
 * { disabled: 'reason' } (shown greyed out). Replace the examples with your
 * tailor's real constraints. */
const HIDDEN = { hidden: true };
const RULES = {
  buttons: (val, c) => (val.style !== c.style ? HIDDEN : null),
  vest: (val, c) =>
    val.id === 'yes' && c.style === 'double' ? { disabled: 'Waistcoats are only offered with single-breasted jackets.' } : null,
  vestButtons: (val, c) => (!val.styles.includes(c.vestStyle) ? HIDDEN : null),
  vestBottom: (val, c) =>
    val.id === 'straight' && c.vestLapel !== 'none' ? { disabled: 'A straight bottom is cut without lapels.' } : null,
  vestPockets: (val, c) =>
    (val.id === 'flap' || val.id === 'patch') && c.vestStyle === 'double'
      ? { disabled: 'A double-breasted waistcoat has jetted pockets (its fronts overlap where these would sit).' } : null,
};
const evaluate = (key, val, c) => RULES[key]?.(val, c) ?? null;

export const defaultConfig = () => Object.fromEntries(Object.entries(OPTIONS).map(([k, o]) => [k, o.default]));

/** Whether an option is asked at all (a waistcoat's cut only once a waistcoat is added). */
export const optionShown = (key, config) => !OPTIONS[key].when || OPTIONS[key].when(config);

export function visibleValues(key, config) {
  return OPTIONS[key].values
    .map((val) => ({ val, verdict: evaluate(key, val, config) }))
    .filter(({ verdict }) => !verdict?.hidden)
    .map(({ val, verdict }) => ({ ...val, disabledReason: verdict?.disabled ?? null }));
}

/** Repair any config. Returns { config, changes } so the UI can say what moved. */
export function normalize(input = {}, changedKey) {
  const config = { ...defaultConfig() };
  for (const k of Object.keys(OPTIONS)) if (k in input) config[k] = input[k];
  const changes = [];
  for (let pass = 0; pass < 2; pass++) {
    for (const [key, opt] of Object.entries(OPTIONS)) {
      const avail = visibleValues(key, config).filter((x) => !x.disabledReason);
      if (avail.some((x) => x.id === config[key])) continue;
      const old = opt.values.find((x) => x.id === config[key]);
      const fallback = avail.find((x) => x.id === opt.default) ?? avail[0];
      config[key] = fallback.id;
      if (pass === 0 && key !== changedKey && old) changes.push(`${opt.label} changed to ${fallback.label}.`);
    }
  }
  return { config, changes };
}

/* ---------------------------------------------------------------- pricing */
export function priceBreakdown(config) {
  const items = [{ label: config.vest === 'yes' ? 'Three-piece suit base' : 'Two-piece suit base', amount: BASE_PRICE }];
  for (const [key, opt] of Object.entries(OPTIONS)) {
    if (key === 'trouserFabric' || key === 'vestFabric') continue; // priced with the jacket's cloth below
    if (!optionShown(key, config)) continue; // (a waistcoat's cut without a waistcoat)
    const val = findValue(key, config[key]);
    const cloths = key === 'fabric' ? suitCloths(config) : null;
    if (cloths && cloths.length > 1) {
      // demo pricing: the dearest cloth's surcharge, plus a fee for each cloth beyond the first
      const dear = cloths.reduce((a, b) => ((b.price ?? 0) > (a.price ?? 0) ? b : a));
      const two = cloths.length === 2;
      if (dear.price) items.push({ label: `Cloth: ${dear.label} (${two ? 'the dearer of the two' : 'the dearest of the three'})`, amount: dear.price });
      const label = !two ? 'Jacket, trousers and waistcoat in three cloths'
        : twoCloths(config) ? 'Jacket and trousers in two cloths' : 'Waistcoat in its own cloth';
      items.push({ label, amount: SPLIT_CLOTH_FEE * (cloths.length - 1) });
      continue;
    }
    if (val?.price) items.push({ label: `${opt.label}: ${val.label}`, amount: val.price });
  }
  return { items, total: items.reduce((s, i) => s + i.amount, 0) };
}
export const formatPrice = (n) => `${CURRENCY}${n.toLocaleString('en-US')}`;

/* ------------------------------------------------------------ order spec */
export function buildOrderSpec(config) {
  const name = (k) => findValue(k, config[k])?.label ?? config[k];
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    fabric: name('fabric'),
    trouserFabric: trouserCloth(config).label,
    jacket: { style: name('style'), buttons: name('buttons'), buttonFinish: name('buttonFinish'), lapel: name('lapel'), lapelWidth: name('lapelWidth'), pockets: name('pockets'), lining: name('lining'), vent: name('vent') },
    trousers: { cloth: trouserCloth(config).label, fit: name('fit'), pleats: name('pleats'), waistband: name('waistband'), backPockets: name('backPockets'), hem: name('cuffs') },
    waistcoat:
      config.vest === 'yes'
        ? { style: name('vestStyle'), buttons: name('vestButtons'), lapel: name('vestLapel'), bottom: name('vestBottom'), pockets: name('vestPockets'), cloth: vestCloth(config).label, back: `${name('lining')} satin` }
        : false,
    shirt: name('shirt'),
    tie: name('tie'),
    size: { jacketChest: config.jacketSize, jacketLength: name('jacketLength'), trouserWaist: config.waist, trouserLength: name('trouserLength') },
    pricing: priceBreakdown(config),
    raw: { ...config },
  };
}
