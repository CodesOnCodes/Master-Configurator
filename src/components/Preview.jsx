import { useCallback, useEffect, useRef, useState } from 'react';
import { findValue, trouserCloth, twoCloths, vestCloth } from '../config.js';
import { paint, warmShirt } from '../recolor.js';
import { HAS_BACK, HAS_NO_JACKET, HAS_OPEN, hasOpen, pictureFor, vestShown } from '../views.js';
import { resolveVariant } from '../variants.js';
import { PEOPLE, loadPerson, fitFor, hasBack } from '../people.js';

/* ------------------------------------------------------------------ zoom
 * A view is { s, x, y }: zoom factor and the point of the picture (0..1) shown at the centre.
 * The framings below are measured on the master image; every variant is aligned to it. */
const MAX_ZOOM = 3;
export const VIEWS = {
  full: { label: 'Full look', s: 1, x: 0.5, y: 0.5 },
  jacket: { label: 'Jacket', s: 1.7, x: 0.5, y: 0.35 },
  detail: { label: 'Lapel', s: 2.6, x: 0.5, y: 0.25 },
  trousers: { label: 'Trousers', s: 1.7, x: 0.5, y: 0.71 },
};
const clampView = ({ s, x, y }) => {
  const z = Math.min(MAX_ZOOM, Math.max(1, s));
  const m = 0.5 / z;
  return { s: z, x: Math.min(1 - m, Math.max(m, x)), y: Math.min(1 - m, Math.max(m, y)) };
};
/** Zoom to `s` keeping the picture point under (cx, cy) (viewport fractions) where it is. */
const zoomAt = (v, s, cx, cy) => {
  const px = v.x + (cx - 0.5) / v.s;
  const py = v.y + (cy - 0.5) / v.s;
  const z = Math.min(MAX_ZOOM, Math.max(1, s));
  return clampView({ s: z, x: px - (cx - 0.5) / z, y: py - (cy - 0.5) / z });
};
const sameView = (a, b) => Math.abs(a.s - b.s) < 0.01 && Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// The tailoring moment lasts at least this long, so it reads as a transition and not a flicker.
const TAILOR_MS = 600;
const UNVEIL_MS = 800;
// Front <-> back: 'turn' (the man narrows as if turning side-on, a shadow passes, the other side opens out; the
// owner's choice) or 'fade' (a soft cross-fade).
const TURN_STYLE = 'turn';
const TURN_MS = 900;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function Emblem() {
  return (
    <svg className="tailor-emblem" viewBox="0 0 120 120" aria-hidden="true">
      <circle className="ring-track" cx="60" cy="60" r="52" />
      <circle className="ring-draw" cx="60" cy="60" r="52" />
      <g className="orbit">
        <circle cx="60" cy="8" r="2.6" />
      </g>
      <circle className="ring-inner" cx="60" cy="60" r="44" />
      <text x="60" y="73" textAnchor="middle">
        MH
      </text>
    </svg>
  );
}

export default function Preview({ config, focus = 'full', onShowGarment, person = 'original', onPerson = () => {} }) {
  const canvases = [useRef(null), useRef(null)];
  const frontRef = useRef(0);
  const painted = useRef(false);
  const prevKey = useRef(null);
  const tailorRef = useRef(false);
  const tailorStart = useRef(0);
  const paintedSide = useRef(null);
  const [front, setFront] = useState(0);
  const [under, setUnder] = useState(null); // old picture kept visible while the new one is unveiled over it
  const [mode, setMode] = useState('fade');
  const [tailoring, setTailoring] = useState(true);
  // Front or back, jacket on or off. Some choices turn the model to show what they change (see below).
  const [side, setSide] = useState('front');
  const [jacket, setJacket] = useState(true);
  // the jacket buttoned or worn open (a viewing choice, from the front with the jacket on; not the shawl lapel)
  const [open, setOpen] = useState(false);
  const backOk = HAS_BACK && hasBack(person); // a model without a back layer is shown from the front only
  const shownSide = backOk ? side : 'front';
  const { variant, exact } = resolveVariant(config);
  const openOk = HAS_OPEN && hasOpen(variant.key);
  const pic = pictureFor(config, variant.key, shownSide, jacket || !HAS_NO_JACKET, open);
  const fabric = findValue('fabric', config.fabric);
  const tie = findValue('tie', config.tie);
  const shirt = findValue('shirt', config.shirt);
  const button = findValue('buttonFinish', config.buttonFinish);
  // (the waistcoat's satin back is grey in its picture: a lining that keeps the photo's own colour, Midnight,
  // is painted in its chip colour there)
  const liningOpt = findValue('lining', config.lining);
  const lining = liningOpt.color ? liningOpt : { ...liningOpt, color: liningOpt.chip };
  const trousers = trouserCloth(config);
  const vestC = vestCloth(config); // (the jacket's cloth unless the waistcoat has its own)
  const ownVest = vestShown(config) && vestC.id !== fabric.id;
  const cloth = !twoCloths(config) && !ownVest
    ? fabric.label
    : [twoCloths(config) ? `${fabric.label} jacket, ${trousers.label} trousers` : `${fabric.label} jacket and trousers`, ownVest && `${vestC.label} waistcoat`]
        .filter(Boolean)
        .join(', ');

  const label = (k) => findValue(k, config[k])?.label ?? '';
  const jacketCaption = [
    label('style'),
    label('buttons'),
    `${label('lapel')} lapel, ${label('lapelWidth').toLowerCase()}`,
    config.pockets !== 'flap' ? `${label('pockets').toLowerCase()} pockets` : null,
  ].filter(Boolean).join(' · ');
  const jacketOn = jacket || !HAS_NO_JACKET;
  const vest = vestShown(config);
  const vestCaption =
    shownSide === 'back'
      ? `Waistcoat back · ${lining.label.toLowerCase()} satin`
      : [`${label('vestStyle')} waistcoat`, label('vestButtons'), config.vestLapel === 'none' ? 'no lapel' : `${label('vestLapel').toLowerCase()} lapel`, `${label('vestBottom').toLowerCase()} bottom`, config.vestPockets !== 'jetted' ? (config.vestPockets === 'none' ? 'no pockets' : `${label('vestPockets').toLowerCase()} pockets`) : null].filter(Boolean).join(' · ');
  const caption = !jacketOn && vest && (focus === 'waistcoat' || shownSide === 'back')
    ? vestCaption
    : !jacketOn
    ? [`${label('fit')} trousers`, label('pleats').toLowerCase(), config.waistband === 'adjusters' ? 'side adjusters' : null, label('cuffs').toLowerCase(), shownSide === 'back' ? `${label('backPockets').toLowerCase()} back pockets` : null]
        .filter(Boolean)
        .join(' · ')
    : shownSide === 'back'
      ? `Back · ${label('vent').toLowerCase()}`
      : open && openOk ? `${jacketCaption} · worn open` : jacketCaption;

  // Each step frames its part of the suit: the trousers and waistcoat steps take the jacket off.
  useEffect(() => {
    setJacket(focus !== 'trousers' && focus !== 'waistcoat');
    if (focus === 'waistcoat') setSide('front');
  }, [focus]);
  // A choice that only shows from behind, or without the jacket, turns the model to show it.
  const prevConfig = useRef(config);
  useEffect(() => {
    const was = prevConfig.current;
    prevConfig.current = config;
    if (was === config) return;
    if (config.vent !== was.vent) { setSide('back'); setJacket(true); }
    else if (config.pockets !== was.pockets) { setSide('front'); setJacket(true); }
    else if (config.backPockets !== was.backPockets) { setSide('back'); setJacket(false); }
    else if (config.pleats !== was.pleats) { setSide('front'); setJacket(false); }
    else if (config.fit !== was.fit || config.cuffs !== was.cuffs || config.waistband !== was.waistband) setJacket(false);
    else if (['vest', 'vestFabric', 'vestStyle', 'vestButtons', 'vestLapel', 'vestBottom', 'vestPockets'].some((k) => config[k] !== was[k])) { setSide('front'); setJacket(false); }
  }, [config]);

  useEffect(() => {
    let alive = true;
    // the tailoring moment is for a new jacket seen from the front
    const jacketChanged = painted.current && prevKey.current !== variant.key && shownSide === 'front' && jacketOn;
    prevKey.current = variant.key;
    if (jacketChanged && !tailorRef.current && !reducedMotion()) {
      tailorRef.current = true;
      tailorStart.current = performance.now();
      setTailoring(true);
    }
    const unveil = tailorRef.current && painted.current;
    const wait = unveil ? Math.max(0, TAILOR_MS - (performance.now() - tailorStart.current)) : 0;
    Promise.all([pic.load(), loadPerson(person, shownSide), sleep(wait)]).then(([data, who]) => {
      if (!alive) return;
      const prev = frontRef.current;
      const next = painted.current ? 1 - prev : prev;
      const el = canvases[next].current;
      if (!el) return;
      // (from behind, the waistcoat's G is its satin back, in the lining's colour; the jacket worn open shows its
      // lining inside the fronts)
      paint(el, data, fabric, pic.lining ? lining : tie, trousers, who, who && fitFor(pic.fitKey), shirt, button, vestC, lining);
      painted.current = true;
      frontRef.current = next;
      tailorRef.current = false;
      // turning between front and back (not on the first picture, nor with less motion asked for)
      const turn = !unveil && TURN_STYLE === 'turn' && paintedSide.current && paintedSide.current !== shownSide && !reducedMotion();
      paintedSide.current = shownSide;
      setMode(unveil ? 'unveil' : turn ? 'turn' : 'fade');
      setUnder(unveil || turn ? prev : null);
      if (turn) setTimeout(() => setUnder((u) => (u === prev ? null : u)), TURN_MS + 50);
      // then, while the visitor looks, prepare what the next click most likely shows
      prepareNext();
      setFront(next);
      setTailoring((t) => (t ? 'out' : false)); // the veil fades away while the new jacket is unveiled
      setTimeout(() => setTailoring((t) => (t === 'out' ? false : t)), 550);
      // Not cancelled on re-render: the old picture must always be released once the unveil is over.
      if (unveil) setTimeout(() => setUnder((u) => (u === prev ? null : u)), UNVEIL_MS + 50);
    });
    return () => {
      alive = false;
    };
  }, [pic.key, fabric, trousers, vestC, tie, shirt, button, person, pic.lining || pic.fitKey?.startsWith('open/') ? lining.id : null]); // eslint-disable-line react-hooks/exhaustive-deps

  /*
   * Background preparation: a picture takes a few tenths of a second to prepare the first time (longer on a
   * phone), so the other side, the jacket on / off, and (from behind) the other vents are prepared while the
   * visitor looks, one at a time, after the turn has played. A newer choice drops the older list.
   */
  const nextRun = useRef(0);
  const prepareNext = () => {
    const run = ++nextRun.current;
    const other = shownSide === 'front' ? 'back' : 'front';
    const list = [];
    if (backOk) list.push([pictureFor(config, variant.key, other, jacketOn), other]);
    if (HAS_NO_JACKET) list.push([pictureFor(config, variant.key, shownSide, !jacketOn), shownSide]);
    if (openOk && jacketOn && shownSide === 'front') list.push([pictureFor(config, variant.key, 'front', true, !open), 'front']);
    if (jacketOn && (shownSide === 'back' || focus === 'jacket')) { // (the vents are chosen on the Jacket step)
      for (const v of ['none', 'centre', 'side']) {
        if (v !== config.vent) list.push([pictureFor({ ...config, vent: v }, variant.key, 'back', true), 'back']);
      }
    }
    const idle = (f) => (window.requestIdleCallback ? window.requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 200));
    const step = (k) => {
      if (k >= list.length || run !== nextRun.current) return;
      idle(() => {
        if (run !== nextRun.current) return;
        const [p, side] = list[k];
        Promise.all([p.load(), loadPerson(person, side)])
          .then(([d]) => { if (shirt && shirt.color && run === nextRun.current) warmShirt(d); })
          .catch(() => {})
          .then(() => setTimeout(() => step(k + 1), 60));
      });
    };
    setTimeout(() => step(0), TURN_MS + 100);
  };

  // a step that brings its own likely clicks (the vents on the Jacket step) prepares them too
  useEffect(() => {
    if (painted.current) prepareNext();
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  /* -------------------------------------------------------------- zoom state */
  const viewport = useRef(null);
  const [view, setViewState] = useState(VIEWS[focus] ?? VIEWS.full);
  const viewRef = useRef(view);
  const [live, setLive] = useState(false); // follow the finger/wheel directly, no easing
  const liveTimer = useRef(0);
  const [hinted, setHinted] = useState(false);
  const setView = useCallback((v) => {
    const c = clampView(v);
    viewRef.current = c;
    setViewState(c);
  }, []);
  const goLive = () => {
    setLive(true);
    clearTimeout(liveTimer.current);
    liveTimer.current = setTimeout(() => setLive(false), 160);
  };

  // The zoom hint is shown once, then retired.
  useEffect(() => {
    const t = setTimeout(() => setHinted(true), 7000);
    return () => clearTimeout(t);
  }, []);

  // Each step frames the part of the suit it is about.
  useEffect(() => {
    setView(VIEWS[focus] ?? (focus === 'waistcoat' ? VIEWS.jacket : VIEWS.full));
  }, [focus, setView]);

  // Pointer position in the picture's own box (2:3, centred in the viewport, which can be wider: a zoomed
  // picture then shows across the whole frame instead of stopping at its box).
  const local = (e) => {
    const r = viewport.current.getBoundingClientRect();
    const w = Math.min(r.width, (r.height * 2) / 3), h = (w * 3) / 2;
    const left = r.left + (r.width - w) / 2, top = r.top + (r.height - h) / 2;
    return { cx: (e.clientX - left) / w, cy: (e.clientY - top) / h, w, h };
  };

  // Wheel zoom needs a non-passive listener so the page does not scroll at the same time.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const { cx, cy } = local(e);
      const v = viewRef.current;
      goLive();
      setView(zoomAt(v, v.s * Math.exp(-e.deltaY * 0.0018), cx, cy));
      setHinted(true);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setView]); // eslint-disable-line react-hooks/exhaustive-deps

  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    viewport.current.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      gesture.current = { type: 'pinch', d0: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), v0: viewRef.current, moved: true };
    } else {
      gesture.current = { type: 'pan', x0: e.clientX, y0: e.clientY, v0: viewRef.current, moved: false };
    }
  };
  const onPointerMove = (e) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    if (g.type === 'pinch' && pts.length === 2) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = local({ clientX: (pts[0].x + pts[1].x) / 2, clientY: (pts[0].y + pts[1].y) / 2 });
      goLive();
      setView(zoomAt(g.v0, (g.v0.s * d) / (g.d0 || 1), mid.cx, mid.cy));
    } else if (g.type === 'pan') {
      const dx = e.clientX - g.x0;
      const dy = e.clientY - g.y0;
      if (Math.hypot(dx, dy) > 4) g.moved = true;
      if (g.moved && g.v0.s > 1) {
        const { w, h } = local(e);
        goLive();
        setView({ s: g.v0.s, x: g.v0.x - dx / (w * g.v0.s), y: g.v0.y - dy / (h * g.v0.s) });
      }
    }
  };
  const onPointerUp = (e) => {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
    else if (g?.type === 'pinch') gesture.current = { ...g, type: 'done' };
    // A tap or click without dragging: zoom in there, or back out to the full look.
    if (g?.type === 'pan' && !g.moved && e.type === 'pointerup') {
      const { cx, cy } = local(e);
      setHinted(true);
      setView(viewRef.current.s > 1.05 ? VIEWS.full : zoomAt(viewRef.current, 2.4, cx, cy));
    }
  };

  const step = (factor) => setView(zoomAt(viewRef.current, viewRef.current.s * factor, 0.5, 0.5));
  const zoomed = view.s > 1.02;
  // The unveil sweeps exactly the part of the picture that is in view, top to bottom.
  const visTop = Math.max(0, view.y - 0.5 / view.s);
  const visBottom = Math.min(1, view.y + 0.5 / view.s);
  const wipe = { '--c0': `${(1 - visTop) * 100}%`, '--c1': `${(1 - visBottom) * 100}%` };
  const transform = `translate(${(0.5 - view.s * view.x) * 100}%, ${(0.5 - view.s * view.y) * 100}%) scale(${view.s})`;

  return (
    <div className={`stage-frame ${PEOPLE.length > 1 ? 'has-people' : ''}`}>
      <span className="corner tl" />
      <span className="corner tr" />
      <span className="corner bl" />
      <span className="corner br" />
      <div className="stage-tools">
        {onShowGarment && (
          <button
            type="button"
            className="garment-open"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={onShowGarment}
          >
            <span className="spark" aria-hidden="true">
              ✦
            </span>
            The garment
          </button>
        )}
        {/* (no room for the hint once the Front / Back controls share the toolbar; the zoom buttons stay) */}
        {!hinted && !tailoring && !(HAS_BACK || HAS_NO_JACKET) && (
          <div className="zoom-hint" aria-hidden="true">
            Scroll or click to zoom
          </div>
        )}
        {(HAS_BACK || HAS_NO_JACKET) && (
          <div className="side-ctrl" role="group" aria-label="Turn the model" onPointerDown={(e) => e.stopPropagation()}>
            {HAS_BACK && (
              <span className="seg">
                {['front', 'back'].map((sd) => (
                  <button
                    key={sd}
                    type="button"
                    aria-pressed={shownSide === sd}
                    className={shownSide === sd ? 'on' : ''}
                    disabled={sd === 'back' && !backOk}
                    title={sd === 'back' && !backOk ? 'No back view for this model yet' : undefined}
                    onClick={() => setSide(sd)}
                  >
                    {sd === 'front' ? 'Front' : 'Back'}
                  </button>
                ))}
              </span>
            )}
            {HAS_NO_JACKET && (
              <button
                type="button"
                className={`jacket-toggle ${jacketOn ? 'on' : ''}`}
                aria-pressed={jacketOn}
                title={jacketOn ? 'Take the jacket off' : 'Put the jacket on'}
                onClick={() => setJacket(!jacketOn)}
              >
                Jacket
              </button>
            )}
            {HAS_OPEN && (
              <button
                type="button"
                className={`jacket-toggle open-toggle ${open && openOk && jacketOn && shownSide === 'front' ? 'on' : ''}`}
                aria-pressed={open && openOk && jacketOn && shownSide === 'front'}
                disabled={!openOk || !jacketOn || shownSide !== 'front'}
                title={!openOk ? 'No open view of the shawl lapel yet' : !jacketOn || shownSide !== 'front' ? 'From the front, with the jacket on' : open ? 'Button the jacket' : 'Wear the jacket open'}
                onClick={() => setOpen(!open)}
              >
                Open
              </button>
            )}
          </div>
        )}
        <div className="zoom-ctrl" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" aria-label="Zoom out" disabled={!zoomed} onClick={() => step(1 / 1.5)}>
            −
          </button>
          <span className="zoom-level" aria-live="polite">
            {Math.round(view.s * 100)}%
          </span>
          <button type="button" aria-label="Zoom in" disabled={view.s >= MAX_ZOOM - 0.01} onClick={() => step(1.5)}>
            +
          </button>
        </div>
      </div>
      <div
        ref={viewport}
        className={`stage-photo ${zoomed ? 'zoomed' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div className={`zoomer ${live ? 'live' : ''} ${tailoring === true ? 'veiled' : ''}`} style={{ transform }}>
          {canvases.map((r, i) => (
            <canvas
              key={i}
              ref={r}
              style={i === front && mode === 'unveil' ? wipe : undefined}
              className={`stage-canvas ${i === front ? `is-front ${mode}` : ''} ${i === under ? `is-under ${mode === 'turn' ? 'turn-out' : ''}` : ''}`}
              role={i === front ? 'img' : undefined}
              aria-label={i === front ? `Suit preview: ${cloth}, ${caption}` : undefined}
              aria-hidden={i === front ? undefined : true}
            />
          ))}
        </div>
        {under !== null && mode === 'unveil' && (
          // A gold seam travels down with the unveil; placed outside the zoom so it stays a hairline.
          <span
            key={`seam-${front}`}
            className="unveil-seam"
            aria-hidden="true"
          />
        )}

        {tailoring && (
          <div className={`tailor ${tailoring === 'out' ? 'out' : 'stage-loading'}`} role="status">
            <Emblem />
            <p className="tailor-title">{painted.current ? 'Tailoring your jacket' : 'Preparing the fitting room'}</p>
            <p className="tailor-sub">{jacketCaption}</p>
            <span className="tailor-stitch" aria-hidden="true">
              <span />
            </span>
          </div>
        )}

        {!exact && shownSide === 'front' && jacketOn && <div className="badge">Preview approximate for this combination</div>}
      </div>

      <div className="stage-caption">
        <div className="cap-text">
          <em key={`${fabric.id}-${trousers.id}-${ownVest ? vestC.id : ''}`}>{cloth}</em>
          <span>{caption}</span>
        </div>
        <div className="stage-picks">
          {PEOPLE.length > 1 && (
            <div className="people" role="radiogroup" aria-label="Model">
              <span className="people-label">Model</span>
              {PEOPLE.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={person === m.id}
                  aria-label={m.label}
                  title={m.label}
                  className={`person-chip ${person === m.id ? 'on' : ''}`}
                  style={{ background: `radial-gradient(circle at 34% 30%, rgba(255, 255, 255, 0.35), transparent 55%), ${m.chip}` }}
                  onClick={() => onPerson(m.id)}
                />
              ))}
            </div>
          )}
          <div className="views" role="group" aria-label="View">
            {Object.entries(VIEWS).map(([id, v]) => (
              <button
                key={id}
                type="button"
                className={`view-chip ${sameView(view, clampView(v)) ? 'on' : ''}`}
                aria-pressed={sameView(view, clampView(v))}
                onClick={() => setView(v)}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
