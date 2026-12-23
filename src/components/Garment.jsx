import { useEffect, useRef, useState } from 'react';
import { FABRICS, LININGS, OPTIONS, SHOW_OPEN, findValue, formatPrice, priceBreakdown, trouserCloth, twoCloths, vestCloth } from '../config.js';
import { paint, loadDressed, loadVariant } from '../recolor.js';
import { GHOST_VARIANTS, resolveVariant } from '../variants.js';
import layout from '../assets/ghost_report.json';
import { swatchBackground } from '../swatch.js';

// "The Garment": the suit on its own (ghost mannequin), jacket and trousers floating apart in a lit salon,
// with a jeweller's loupe, detail points, and live cloth + lining choices.
const GW = layout.width;
const GH = layout.height;
const SPLIT = layout.split; // where the jacket's half of the picture ends and the trousers' begins
const PIECES = ['jacket', 'waistcoat', 'trousers']; // (the waistcoat only when one is ordered)
const GAP = 0.03; // space between the two garments, as a fraction of the picture width

/** The part of the picture each garment is drawn from: its outline plus a margin (more below, for the shadow). */
function crops(geo) {
  const rect = (b) => {
    const l = Math.max(0, b.l - 0.025) * GW;
    const r = Math.min(1, b.r + 0.025) * GW;
    const t = Math.max(0, b.t - 0.03) * GH;
    const bt = Math.min(1, b.b + 0.07) * GH;
    return { x: Math.round(l), y: Math.round(t), w: Math.round(r - l), h: Math.round(bt - t) };
  };
  const out = { jacket: rect(geo.jacket), trousers: rect(geo.trousers) };
  if (geo.waistcoat) out.waistcoat = rect(geo.waistcoat);
  return out;
}
// the garment from behind: jacket by vent, trousers by fit, hem and back pockets (tools/process_ghost_back.py)
const BACKS = new Set(Object.keys(import.meta.glob('../assets/ghost/back/*.webp')).map((p) => p.split('/').pop().replace('.webp', '')));
const backKeys = (c) => ({ jacket: `jacket__${c.vent}`, trousers: `trousers__${c.fit}_${c.cuffs}_${c.backPockets}` });
const HAS_BACK = (c) => { const k = backKeys(c); return BACKS.has(k.jacket) && BACKS.has(k.trousers); };
// the jacket worn open (tools/process_ghost_open.py): a viewing choice, from the front; no shawl lapel
const OPENS = new Set(Object.keys(import.meta.glob('../assets/ghost/open/*.webp')).map((p) => p.split('/').pop().replace('.webp', '')));
// side adjusters (tools/process_adjusters.py): from the front the whole trousers half, from behind the waistband band
const ADJ = Object.values(import.meta.glob('../assets/ghost/adjusters/report.json', { eager: true, import: 'default' }))[0] ?? null;
const adjBand = (c, back) => {
  if (c.waistband !== 'adjusters' || !ADJ) return null;
  const key = back ? `back__${c.fit}` : 'front';
  const r = ADJ.pictures[key];
  if (!r) return null;
  return back
    ? { set: 'ghost/adjusters', key, y0: r.band[0], y1: r.band[1], x: r.x }
    : { set: 'ghost/adjusters', key, y0: 0, y1: ADJ.height - 1, x: [ADJ.split, ADJ.width - 1] };
};
// the waistcoat on its own (tools/process_vests.py): sized against the jacket, so all three share one scale
const VESTS = new Set(Object.keys(import.meta.glob('../assets/ghost/vest/*.webp')).map((p) => p.split('/').pop().replace('.webp', '')));
const vestKey = (c, back) => (back ? 'back' : `front__${c.vestStyle}_${c.vestButtons}_${c.vestLapel}_${c.vestBottom}`);
const HAS_VEST = (c, back) => c.vest === 'yes' && VESTS.has(vestKey(c, back));
const LOUPE = 190; // css px
const TABS = [
  { id: 'cloth', label: 'Cloth' },
  { id: 'trousers', label: 'Trousers' },
  { id: 'waistcoat', label: 'Waistcoat' }, // (only when a waistcoat is ordered)
  { id: 'lining', label: 'Lining' },
  { id: 'back', label: 'Back' },
];
const BACK_CHOICES = ['vent', 'backPockets']; // the Back tab's choices (order options, free)
// the cloths in their collections, in the order of FABRICS
const groups = FABRICS.reduce((out, f) => {
  const name = f.group || 'Cloths';
  let g = out.find((x) => x.name === name);
  if (!g) out.push((g = { name, items: [] }));
  g.items.push(f);
  return out;
}, []);

/** One flat cloth swatch: a radio button, the name shown on hover and in the tab above. */
function Swatch({ item, on, onPick, label, same }) {
  const name = label ?? item.label;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={name}
      title={name}
      className={`swatch ${on ? 'on' : ''} ${same ? 'same' : ''}`}
      style={{ background: swatchBackground(item) }}
      onClick={onPick}
    />
  );
}
const MAG = 2.6;


/** Where things are in this variant, measured from its own picture and mask (all fractions of the full picture). */
function measure({ img, mask, w, h }, only = null) {
  const box = () => ({ l: w, r: -1, t: h, b: -1 });
  const jacket = box();
  const trousers = box();
  const lining = box();
  const grow = (bx, x, y) => {
    if (x < bx.l) bx.l = x;
    if (x > bx.r) bx.r = x;
    if (y < bx.t) bx.t = y;
    if (y > bx.b) bx.b = y;
  };
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const i = (y * w + x) * 4;
      if (img.data[i + 3] > 128) grow(only || x < SPLIT ? jacket : trousers, x, y);
      if (mask.data[i + 1] > 128) grow(lining, x, y);
    }
  }
  const f = (bx) => ({ l: bx.l / w, r: bx.r / w, t: bx.t / h, b: bx.b / h, cx: (bx.l + bx.r) / 2 / w });
  if (only) return { [only]: f(jacket) }; // a picture of one garment (the waistcoat)
  return { jacket: f(jacket), trousers: f(trousers), lining: lining.r > 0 ? f(lining) : null };
}

export default function Garment({ config, onChange, onClose }) {
  const { variant } = resolveVariant(config, GHOST_VARIANTS);
  const fabric = findValue('fabric', config.fabric);
  const trousers = trouserCloth(config);
  const split = twoCloths(config);
  const vestC = vestCloth(config);
  const ownVest = config.vest === 'yes' && vestC.id !== fabric.id; // the waistcoat in its own cloth
  const lining = findValue('lining', config.lining);
  const button = findValue('buttonFinish', config.buttonFinish);
  const label = (k) => findValue(k, config[k])?.label ?? '';
  const { total } = priceBreakdown(config);

  const source = useRef(null);
  const layers = { jacket: [useRef(null), useRef(null)], waistcoat: [useRef(null), useRef(null)], trousers: [useRef(null), useRef(null)] };
  const [front, setFront] = useState(0);
  const frontRef = useRef(0);
  const [ready, setReady] = useState(false);
  const [geo, setGeo] = useState(null);
  const [crop, setCrop] = useState(null);
  const rack = useRef(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [open, setOpen] = useState(null); // which detail card is open
  const [tab, setTab] = useState('cloth'); // which choice the bar shows
  const [side, setSide] = useState('front'); // the garment seen from the front or from behind
  const back = side === 'back' && HAS_BACK(config);
  const [worn, setWorn] = useState(false); // the jacket worn open (from the front)
  const openOk = SHOW_OPEN && OPENS.has(variant.key);
  const isOpen = worn && openOk && !back;
  const vest = HAS_VEST(config, back);
  const pieces = PIECES.filter((id) => id !== 'waistcoat' || vest);
  const sources = useRef({});
  const [closing, setClosing] = useState(false);
  const closeBtn = useRef(null);

  // Paint the picture(s) once, then hand each garment its half (two layers each, so changes crossfade).
  // From the front one picture holds both garments; from behind the jacket and the trousers come from their own
  // pictures (the vent, and the fit / hem / back pockets, are drawn separately).
  const bk = backKeys(config);
  useEffect(() => {
    let alive = true;
    const want = back
      ? [['jacket', bk.jacket, 'ghost/back'], ['trousers', bk.trousers, 'ghost/back']]
      : [['both', variant.key, isOpen ? 'ghost/open' : 'ghost']];
    if (vest) want.push(['waistcoat', vestKey(config, back), 'ghost/vest']);
    const band = adjBand(config, back);
    // other pockets (tools/process_pockets.py): the jacket's and the waistcoat's, from the front
    const pk = (id) => (back ? null
      : id === 'both' && config.pockets !== 'flap' ? { jacket: config.pockets }
      : id === 'waistcoat' && config.vestPockets !== 'jetted' ? { vest: config.vestPockets } : null);
    const load = ([id, key, set]) =>
      band && id === (back ? 'trousers' : 'both') ? loadDressed({ set, key }, null, null, null, band, pk(id))
        : loadVariant(key, set, pk(id));
    Promise.all(want.map(load)).then((all) => {
      if (!alive) return;
      const g = {};
      const canvasOf = {};
      want.forEach(([id], i) => {
        if (!sources.current[id]) sources.current[id] = document.createElement('canvas');
        // (the waistcoat's satin is grey in its pictures: Midnight, the photo's own lining, is painted there)
        const lin = id === 'waistcoat' && !lining.color ? { ...lining, color: lining.chip } : lining;
        paint(sources.current[id], all[i], id === 'waistcoat' ? vestC : fabric, lin, trousers, null, null, null, button);
        const m = measure(all[i], id === 'waistcoat' ? 'waistcoat' : null);
        for (const piece of pieces) {
          if (id === 'both' || id === piece) {
            g[piece] = m[piece];
            canvasOf[piece] = sources.current[id];
          }
        }
        if (id === 'both') g.lining = m.lining;
      });
      if (!g.lining) g.lining = null;
      const cr = crops(g);
      const next = ready ? 1 - frontRef.current : frontRef.current;
      for (const id of pieces) {
        const c = layers[id][next].current;
        const k = cr[id];
        if (!c) continue;
        c.width = k.w;
        c.height = k.h;
        const x = c.getContext('2d');
        x.clearRect(0, 0, k.w, k.h);
        x.drawImage(canvasOf[id], k.x, k.y, k.w, k.h, 0, 0, k.w, k.h);
      }
      frontRef.current = next;
      setFront(next);
      setGeo(g);
      setCrop(cr);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [back, isOpen, back ? bk.jacket : variant.key, back ? bk.trousers : '', vest ? vestKey(config, back) : '', vest ? config.vestPockets : '', config.pockets, config.waistband, config.fit, fabric, trousers, vestC, lining, button]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dialog behaviour: Escape closes, page behind does not scroll, focus starts on the close button.
  const close = () => {
    setClosing(true);
    setTimeout(onClose, 480);
  };
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtn.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Both garments share one scale, the largest that fits the salon.
  useEffect(() => {
    const el = rack.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setRoom({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  let scale = 0;
  let top0 = 0;
  const shown = crop ? pieces.filter((id) => crop[id]) : [];
  if (crop && room.w) {
    top0 = Math.min(...shown.map((id) => crop[id].y));
    const tall = Math.max(...shown.map((id) => crop[id].y + crop[id].h - top0));
    const wide = shown.reduce((sum, id) => sum + crop[id].w, 0) + GAP * GW * (shown.length - 1);
    scale = Math.min(room.h / tall, room.w / wide);
  }

  /* ---------------------------------------------------------------- loupe */
  const loupe = useRef(null);
  const [lens, setLens] = useState(null); // { x, y, touch }
  const drawLens = (e, id, el) => {
    const r = el.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width;
    const fy = (e.clientY - r.top) / r.height;
    if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return setLens(null);
    const src = layers[id][frontRef.current].current;
    const c = loupe.current;
    if (!src || !c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = Math.round(LOUPE * dpr);
    if (c.width !== size) c.width = c.height = size;
    const span = (LOUPE / MAG) * (src.width / r.width); // source pixels shown across the lens
    const x = c.getContext('2d');
    x.fillStyle = '#f3ecdd';
    x.fillRect(0, 0, size, size);
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, fx * src.width - span / 2, fy * src.height - span / 2, span, span, 0, 0, size, size);
    setLens({ x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' });
  };
  const pieceHandlers = (id) => ({
    onPointerDown: (e) => {
      if (e.pointerType === 'touch') {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drawLens(e, id, e.currentTarget);
      }
    },
    onPointerMove: (e) => {
      if (e.pointerType !== 'touch' || lens) drawLens(e, id, e.currentTarget);
    },
    onPointerUp: (e) => e.pointerType === 'touch' && setLens(null),
    onPointerCancel: () => setLens(null),
    onPointerLeave: (e) => e.pointerType !== 'touch' && setLens(null),
  });

  /* ---------------------------------------------------------------- detail points */
  const span = (g, f) => g.t + f * (g.b - g.t);
  const spots = !geo
    ? []
    : back
      ? [
          config.vent !== 'none' && {
            id: 'vent',
            piece: 'jacket',
            x: config.vent === 'centre' ? geo.jacket.cx : geo.jacket.cx - 0.24 * (geo.jacket.r - geo.jacket.l),
            y: span(geo.jacket, 0.9),
            title: label('vent'),
            body: config.vent === 'centre' ? 'One opening at the centre seam' : 'An opening at each side seam',
          },
          {
            id: 'back',
            piece: 'jacket',
            x: geo.jacket.cx,
            y: span(geo.jacket, 0.35),
            title: 'The back',
            body: config.vent === 'none' ? 'Cut without a vent' : 'A centre seam, shaped to the waist',
          },
          geo.waistcoat && {
            id: 'vestback',
            piece: 'waistcoat',
            x: geo.waistcoat.cx,
            y: span(geo.waistcoat, 0.4),
            title: 'Satin back',
            body: `${lining.label}, as the lining · a strap and buckle at the waist`,
          },
          {
            id: 'pockets',
            piece: 'trousers',
            x: geo.trousers.cx, // on the centre seam, between the two pockets
            y: span(geo.trousers, 0.14),
            title: `${label('backPockets')} back pockets`,
            body: `${label('fit')} fit · ${label('cuffs').toLowerCase()}`,
          },
        ].filter(Boolean)
      : [
        {
          id: 'lapel',
          piece: 'jacket',
          x: geo.jacket.cx - 0.16 * (geo.jacket.r - geo.jacket.l),
          y: geo.jacket.t + 0.22 * (geo.jacket.b - geo.jacket.t),
          title: `${label('lapel')} lapel`,
          body: `${label('lapelWidth')} width`,
        },
        {
          id: 'buttons',
          piece: 'jacket',
          // (worn open, the middle is the lining: the point moves out onto the right front)
          x: geo.jacket.cx + (isOpen ? 0.33 : 0.1) * (geo.jacket.r - geo.jacket.l),
          y: geo.jacket.t + 0.56 * (geo.jacket.b - geo.jacket.t),
          title: label('style'),
          body: `${label('buttons')} · ${config.buttonFinish === 'match' ? 'matching buttons' : `${label('buttonFinish').toLowerCase()} buttons`}`,
        },
        geo.lining && {
          id: 'lining',
          piece: 'jacket',
          x: geo.lining.cx,
          y: geo.lining.t + 0.26 * (geo.lining.b - geo.lining.t),
          title: `${lining.label} lining`,
          body: 'Choose its colour below',
        },
        geo.waistcoat && {
          id: 'waistcoat',
          piece: 'waistcoat',
          x: geo.waistcoat.cx + 0.2 * (geo.waistcoat.r - geo.waistcoat.l),
          y: span(geo.waistcoat, 0.3),
          title: `${label('vestStyle')} waistcoat`,
          body: `${label('vestButtons')} · ${config.vestLapel === 'none' ? 'no lapel' : `${label('vestLapel').toLowerCase()} lapel`} · ${label('vestBottom').toLowerCase()} bottom · in the jacket's cloth`,
        },
        {
          id: 'trousers',
          piece: 'trousers',
          x: geo.trousers.cx + 0.12 * (geo.trousers.r - geo.trousers.l),
          y: geo.trousers.t + 0.3 * (geo.trousers.b - geo.trousers.t),
          title: split ? `Trousers in ${trousers.label}` : 'Matching trousers',
          body: `${label('fit')} fit · ${label('pleats').toLowerCase()} · ${label('waistband').toLowerCase()} · ${label('backPockets').toLowerCase()} back pockets · ${label('cuffs').toLowerCase()}`,
        },
      ].filter(Boolean);
  // the lining shows only from the front, the vent and back pockets only from behind
  const choose = (t) => {
    setTab(t);
    if (t === 'lining' || t === 'waistcoat') setSide('front');
    if (t === 'back' && HAS_BACK(config)) setSide('back');
  };

  return (
    <div className={`garment ${closing ? 'closing' : ''}`} role="dialog" aria-modal="true" aria-label="The garment">
      <header className="garment-head">
        <div>
          <p className="garment-kicker">The garment{back ? ' · from behind' : ''}</p>
          <h2 className="garment-title">
            {label('style')} <em>·</em> {label('buttons')} <em>·</em> {label('lapel')} lapel
          </h2>
        </div>
        <button ref={closeBtn} type="button" className="garment-close" onClick={close}>
          <span>Return to the fitting</span>
          <span className="x" aria-hidden="true">
            ✕
          </span>
        </button>
      </header>

      <div className="salon">
        <span className="corner tl" />
        <span className="corner tr" />
        <span className="corner bl" />
        <span className="corner br" />
        <div className="salon-side" role="group" aria-label="Side">
          {['front', 'back'].map((sd) => (
            <button
              key={sd}
              type="button"
              aria-pressed={side === sd}
              className={side === sd ? 'on' : ''}
              disabled={sd === 'back' && !HAS_BACK(config)}
              onClick={() => {
                setSide(sd);
                setOpen(null);
                if (sd === 'back' && tab === 'lining') setTab('back');
                if (sd === 'front' && tab === 'back') setTab('cloth');
              }}
            >
              {sd === 'front' ? 'Front' : 'Back'}
            </button>
          ))}
          {SHOW_OPEN && (<button
            type="button"
            className={`salon-open ${isOpen ? 'on' : ''}`}
            aria-pressed={isOpen}
            disabled={!openOk || back}
            title={!openOk ? 'No open view of the shawl lapel yet' : back ? 'From the front' : isOpen ? 'Button the jacket' : 'Wear the jacket open'}
            onClick={() => { setWorn(!isOpen); setOpen(null); }}
          >
            Open
          </button>)}
        </div>
        <div ref={rack} className={`rack ${ready && scale ? 'ready' : ''}`}>
          {pieces.map((id, n) => {
            const k = crop?.[id];
            const pos = (x, y) => ({
              left: `${(((x * GW - k.x) / k.w) * 100).toFixed(2)}%`,
              top: `${(((y * GH - k.y) / k.h) * 100).toFixed(2)}%`,
            });
            return (
              <div
                key={id}
                className={`piece piece-${id}`}
                style={
                  k && scale
                    ? { width: k.w * scale, height: k.h * scale, marginTop: (k.y - top0) * scale, marginLeft: n ? GAP * GW * scale : 0, '--n': n }
                    : { '--n': n }
                }
                {...pieceHandlers(id)}
              >
                <div className="piece-float">
                  {layers[id].map((r, i) => (
                    <canvas key={i} ref={r} className={`layer ${i === front ? 'on' : ''}`} aria-hidden="true" />
                  ))}
                  {k && geo && <span className="floor" style={pos(geo[id].cx, geo[id].b)} />}
                  {k &&
                    spots
                      .filter((s) => s.piece === id)
                      .map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={`spot ${open === s.id ? 'open' : ''}`}
                          style={pos(s.x, s.y)}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => setOpen(open === s.id ? null : s.id)}
                          aria-expanded={open === s.id}
                          aria-label={`${s.title}: ${s.body}`}
                        >
                          <span className="spot-dot" />
                          <span className="spot-card" role="note">
                            <strong>{s.title}</strong>
                            <span>{s.body}</span>
                          </span>
                        </button>
                      ))}
                </div>
              </div>
            );
          })}
          {!ready && (
            <div className="salon-loading">
              <span className="spinner-ring" aria-hidden="true" />
              Bringing out the garment…
            </div>
          )}
        </div>
        <p className="salon-hint">
          <span className="only-mouse">Hover over the cloth to inspect it</span>
          <span className="only-touch">Touch and hold the cloth to inspect it</span> · tap the gold points for details
        </p>
      </div>

      <footer className="garment-bar">
        <div className="gbar-tabs" role="tablist" aria-label="Choose">
          {TABS.map((t) => {
            if (t.id === 'back' && !BACKS.size) return null;
            if (t.id === 'waistcoat' && config.vest !== 'yes') return null;
            const pick = t.id === 'cloth' ? fabric : t.id === 'trousers' ? (split ? trousers : null)
              : t.id === 'waistcoat' ? (ownVest ? vestC : null) : t.id === 'lining' ? lining : null;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`gtab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls="gbar-panel"
                className={`gbar-tab ${tab === t.id ? 'on' : ''}`}
                onClick={() => choose(t.id)}
              >
                <span className="gbar-tab-name">{t.id === 'cloth' && (split || ownVest) ? 'Jacket' : t.label}</span>
                <span className="gbar-tab-pick">
                  {t.id === 'back' ? (
                    label('vent')
                  ) : (
                    <>
                      <i style={{ background: swatchBackground(pick ?? fabric) }} aria-hidden="true" />
                      {pick ? pick.label : 'Same cloth'}
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="gbar-panel" id="gbar-panel" role="tabpanel" aria-labelledby={`gtab-${tab}`} key={tab}>
          {tab === 'cloth' && (
            <div className="gbar-swatches" role="radiogroup" aria-label="Cloth">
              {groups.map((g) => (
                <div className="gbar-group" key={g.name}>
                  <span className="gbar-group-name">{g.name}</span>
                  <div className="gbar-row">
                    {g.items.map((f) => (
                      <Swatch key={f.id} item={f} on={config.fabric === f.id} onPick={() => onChange('fabric', f.id)} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {tab === 'trousers' && (
            <div className="gbar-swatches" role="radiogroup" aria-label="Trouser cloth">
              <div className="gbar-group">
                <span className="gbar-group-name">Matching</span>
                <div className="gbar-row">
                  <Swatch item={fabric} label="Same as the jacket" same on={!split} onPick={() => onChange('trouserFabric', 'match')} />
                </div>
              </div>
              {groups.map((g) => (
                <div className="gbar-group" key={g.name}>
                  <span className="gbar-group-name">{g.name}</span>
                  <div className="gbar-row">
                    {g.items
                      .filter((f) => f.id !== config.fabric)
                      .map((f) => (
                        <Swatch
                          key={f.id}
                          item={f}
                          on={split && trousers.id === f.id}
                          onPick={() => onChange('trouserFabric', f.id)}
                        />
                      ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {tab === 'waistcoat' && config.vest === 'yes' && (
            <div className="gbar-swatches" role="radiogroup" aria-label="Waistcoat cloth">
              <div className="gbar-group">
                <span className="gbar-group-name">Matching</span>
                <div className="gbar-row">
                  <Swatch item={fabric} label="Same as the jacket" same on={!ownVest} onPick={() => onChange('vestFabric', 'match')} />
                </div>
              </div>
              {groups.map((g) => (
                <div className="gbar-group" key={g.name}>
                  <span className="gbar-group-name">{g.name}</span>
                  <div className="gbar-row">
                    {g.items
                      .filter((f) => f.id !== config.fabric)
                      .map((f) => (
                        <Swatch key={f.id} item={f} on={ownVest && vestC.id === f.id} onPick={() => onChange('vestFabric', f.id)} />
                      ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {tab === 'back' && (
            <div className="gbar-swatches">
              {BACK_CHOICES.map((k) => (
                <div className="gbar-group" key={k} role="radiogroup" aria-label={OPTIONS[k].label}>
                  <span className="gbar-group-name">{OPTIONS[k].label}</span>
                  <div className="gbar-row">
                    {OPTIONS[k].values.map((x) => (
                      <button
                        key={x.id}
                        type="button"
                        role="radio"
                        aria-checked={config[k] === x.id}
                        className={`gbar-choice ${config[k] === x.id ? 'on' : ''}`}
                        onClick={() => {
                          onChange(k, x.id);
                          setSide('back');
                        }}
                      >
                        {x.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {tab === 'lining' && (
            <div className="gbar-swatches" role="radiogroup" aria-label="Lining">
              <div className="gbar-group">
                <span className="gbar-group-name">Silk linings</span>
                <div className="gbar-row">
                  {LININGS.map((l) => (
                    <Swatch key={l.id} item={l} on={config.lining === l.id} onPick={() => onChange('lining', l.id)} />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="gbar-total">
          <span>Your commission</span>
          <strong>{formatPrice(total)}</strong>
        </div>
      </footer>

      <canvas
        ref={loupe}
        className={`loupe ${lens ? 'on' : ''} ${lens?.touch ? 'touch' : ''}`}
        style={lens ? { left: lens.x, top: lens.y } : undefined}
        aria-hidden="true"
      />
    </div>
  );
}
