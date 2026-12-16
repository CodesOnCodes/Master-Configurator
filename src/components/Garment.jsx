import { useEffect, useRef, useState } from 'react';
import { FABRICS, LININGS, findValue, formatPrice, priceBreakdown, trouserCloth, twoCloths } from '../config.js';
import { paint, loadVariant } from '../recolor.js';
import { GHOST_VARIANTS, resolveVariant } from '../variants.js';
import layout from '../assets/ghost_report.json';
import { swatchBackground } from '../swatch.js';

// "The Garment": the suit on its own (ghost mannequin), jacket and trousers floating apart in a lit salon,
// with a jeweller's loupe, detail points, and live cloth + lining choices.
const GW = layout.width;
const GH = layout.height;
const SPLIT = layout.split; // where the jacket's half of the picture ends and the trousers' begins
const PIECES = ['jacket', 'trousers'];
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
  return { jacket: rect(geo.jacket), trousers: rect(geo.trousers) };
}
const LOUPE = 190; // css px
const TABS = [
  { id: 'cloth', label: 'Cloth' },
  { id: 'trousers', label: 'Trousers' },
  { id: 'lining', label: 'Lining' },
];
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
function measure({ img, mask, w, h }) {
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
      if (img.data[i + 3] > 128) grow(x < SPLIT ? jacket : trousers, x, y);
      if (mask.data[i + 1] > 128) grow(lining, x, y);
    }
  }
  const f = (bx) => ({ l: bx.l / w, r: bx.r / w, t: bx.t / h, b: bx.b / h, cx: (bx.l + bx.r) / 2 / w });
  return { jacket: f(jacket), trousers: f(trousers), lining: lining.r > 0 ? f(lining) : null };
}

export default function Garment({ config, onChange, onClose }) {
  const { variant } = resolveVariant(config, GHOST_VARIANTS);
  const fabric = findValue('fabric', config.fabric);
  const trousers = trouserCloth(config);
  const split = twoCloths(config);
  const lining = findValue('lining', config.lining);
  const label = (k) => findValue(k, config[k])?.label ?? '';
  const { total } = priceBreakdown(config);

  const source = useRef(null);
  const layers = { jacket: [useRef(null), useRef(null)], trousers: [useRef(null), useRef(null)] };
  const [front, setFront] = useState(0);
  const frontRef = useRef(0);
  const [ready, setReady] = useState(false);
  const [geo, setGeo] = useState(null);
  const [crop, setCrop] = useState(null);
  const rack = useRef(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [open, setOpen] = useState(null); // which detail card is open
  const [tab, setTab] = useState('cloth'); // which choice the bar shows
  const [closing, setClosing] = useState(false);
  const closeBtn = useRef(null);

  // Paint the full picture once, then hand each garment its half (two layers each, so changes crossfade).
  useEffect(() => {
    let alive = true;
    loadVariant(variant.key, 'ghost').then((data) => {
      if (!alive) return;
      if (!source.current) source.current = document.createElement('canvas');
      paint(source.current, data, fabric, lining, trousers);
      const g = measure(data);
      const cr = crops(g);
      const next = ready ? 1 - frontRef.current : frontRef.current;
      for (const id of PIECES) {
        const c = layers[id][next].current;
        const k = cr[id];
        if (!c) continue;
        c.width = k.w;
        c.height = k.h;
        const x = c.getContext('2d');
        x.clearRect(0, 0, k.w, k.h);
        x.drawImage(source.current, k.x, k.y, k.w, k.h, 0, 0, k.w, k.h);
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
  }, [variant.key, fabric, trousers, lining]); // eslint-disable-line react-hooks/exhaustive-deps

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
  if (crop && room.w) {
    top0 = Math.min(crop.jacket.y, crop.trousers.y);
    const span = (k) => k.y + k.h - top0;
    const tall = Math.max(span(crop.jacket), span(crop.trousers));
    scale = Math.min(room.h / tall, room.w / (crop.jacket.w + crop.trousers.w + GAP * GW));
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
  const spots = geo
    ? [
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
          x: geo.jacket.cx + 0.1 * (geo.jacket.r - geo.jacket.l),
          y: geo.jacket.t + 0.56 * (geo.jacket.b - geo.jacket.t),
          title: label('style'),
          body: label('buttons'),
        },
        geo.lining && {
          id: 'lining',
          piece: 'jacket',
          x: geo.lining.cx,
          y: geo.lining.t + 0.26 * (geo.lining.b - geo.lining.t),
          title: `${lining.label} lining`,
          body: 'Choose its colour below',
        },
        {
          id: 'trousers',
          piece: 'trousers',
          x: geo.trousers.cx + 0.12 * (geo.trousers.r - geo.trousers.l),
          y: geo.trousers.t + 0.3 * (geo.trousers.b - geo.trousers.t),
          title: split ? `Trousers in ${trousers.label}` : 'Matching trousers',
          body: `${label('fit')} fit · ${label('pleats').toLowerCase()} · ${label('backPockets').toLowerCase()} back pockets · ${label('cuffs').toLowerCase()}`,
        },
      ].filter(Boolean)
    : [];

  return (
    <div className={`garment ${closing ? 'closing' : ''}`} role="dialog" aria-modal="true" aria-label="The garment">
      <header className="garment-head">
        <div>
          <p className="garment-kicker">The garment</p>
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
        <div ref={rack} className={`rack ${ready && scale ? 'ready' : ''}`}>
          {PIECES.map((id, n) => {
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
            const pick = t.id === 'cloth' ? fabric : t.id === 'trousers' ? (split ? trousers : null) : lining;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`gtab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls="gbar-panel"
                className={`gbar-tab ${tab === t.id ? 'on' : ''}`}
                onClick={() => setTab(t.id)}
              >
                <span className="gbar-tab-name">{t.id === 'cloth' && split ? 'Jacket' : t.label}</span>
                <span className="gbar-tab-pick">
                  <i style={{ background: swatchBackground(pick ?? fabric) }} aria-hidden="true" />
                  {pick ? pick.label : 'Same cloth'}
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
