import { useEffect, useRef, useState } from 'react';
import OptionGroup from './components/OptionGroup.jsx';
import Garment from './components/Garment.jsx';
import Preview from './components/Preview.jsx';
import Summary from './components/Summary.jsx';
import { SHOW_OPEN, STEPS, defaultConfig, formatPrice, normalize, optionShown, priceBreakdown } from './config.js';
import { hasPerson } from './people.js';
import crestUrl from './assets/brand/crest.webp';

// Which part of the suit the preview frames on each step (see VIEWS in Preview.jsx).
const STEP_FOCUS = { fabric: 'full', jacket: 'jacket', styling: 'detail', trousers: 'trousers', waistcoat: 'waistcoat', size: 'full', review: 'full' };
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Counts smoothly from the last shown number to `value`. */
function useTween(value, ms = 700) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reducedMotion()) {
      from.current = value;
      setShown(value);
      return undefined;
    }
    const start = performance.now();
    const a = from.current;
    let raf;
    const tick = (t) => {
      const k = Math.min(1, (t - start) / ms);
      const cur = Math.round(a + (value - a) * (1 - Math.pow(1 - k, 3)));
      from.current = cur;
      setShown(cur);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

// the house crest (the owner's logo, its crowned shield and laurels), in the header and the opening curtain
function Monogram({ className }) {
  return <img className={className} src={crestUrl} alt="" aria-hidden="true" draggable="false" />;
}

/** Short opening curtain with the house monogram. Skipped when the visitor prefers less motion. */
function Intro() {
  const [phase, setPhase] = useState(() => (reducedMotion() ? 'gone' : 'in'));
  useEffect(() => {
    if (phase === 'gone') return undefined;
    const a = setTimeout(() => setPhase('out'), 1700);
    const b = setTimeout(() => setPhase('gone'), 2600);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (phase === 'gone') return null;
  return (
    <div className={`intro ${phase === 'out' ? 'leaving' : ''}`} aria-hidden="true">
      <Monogram className="intro-mark" />
      <div className="intro-word">Maison Hardman</div>
      <div className="intro-rule" />
      <div className="intro-sub">Bespoke tailoring · Accra</div>
    </div>
  );
}

export default function App({ onAddToCart }) {
  const [config, setConfig] = useState(() => normalize(defaultConfig()).config);
  const [notices, setNotices] = useState([]);
  const [stepIdx, setStepIdx] = useState(0);
  const [showGarment, setShowGarment] = useState(false);
  // the options drawer (large screens): hidden, the picture takes the whole width. It starts hidden (the owner's
  // choice: the suit first); the Options tab or any step opens it; remembered on this device
  const [panelOpen, setPanelOpenState] = useState(() => {
    try {
      return localStorage.getItem('mh-panel') === 'open';
    } catch {
      return false;
    }
  });
  const setPanelOpen = (open) => {
    setPanelOpenState(open);
    try {
      localStorage.setItem('mh-panel', open ? 'open' : 'hidden');
    } catch {
      /* private mode: not remembered */
    }
  };
  // which model (person) the suit is shown on: a viewing choice, not part of the order; remembered on this device
  const [person, setPersonState] = useState(() => {
    try {
      const id = localStorage.getItem('mh-model');
      return id && hasPerson(id) ? id : 'original';
    } catch {
      return 'original';
    }
  });
  const setPerson = (id) => {
    setPersonState(id);
    try {
      localStorage.setItem('mh-model', id);
    } catch {
      /* private mode: not remembered */
    }
  };
  const step = STEPS[stepIdx];
  const { total } = priceBreakdown(config);
  const shownTotal = useTween(total);

  const set = (key, value) => {
    const { config: next, changes } = normalize({ ...config, [key]: value }, key);
    setConfig(next);
    setNotices(changes);
  };
  const goTo = (i) => {
    setStepIdx(i);
    setNotices([]);
    setPanelOpen(true);
  };

  return (
    <div className="app">
      <Intro />

      <header className="topbar">
        <div className="brand">
          <Monogram className="brand-mark" />
          <div className="brand-text">
            <span className="brand-name">Maison Hardman</span>
            <span className="tagline">The Suit Atelier</span>
          </div>
        </div>
        <nav className="steps" aria-label="Steps">
          {STEPS.map((s, i) => (
            <button
              key={s.id}
              className={`step ${i === stepIdx ? 'on' : ''} ${i < stepIdx ? 'done' : ''}`}
              aria-current={i === stepIdx ? 'step' : undefined}
              onClick={() => goTo(i)}
            >
              <span className="step-n">{ROMAN[i]}</span>
              <span>{s.label}</span>
            </button>
          ))}
        </nav>
        <button
          className="link topbar-side right"
          onClick={() => {
            setConfig(normalize(defaultConfig()).config);
            setNotices([]);
            setStepIdx(0);
          }}
        >
          Start over
        </button>
      </header>

      <main className={`layout ${panelOpen ? '' : 'panel-hidden'}`}>
        <section className="stage" aria-label="Preview">
          <Preview config={config} focus={STEP_FOCUS[step.id] ?? 'full'} onShowGarment={() => setShowGarment(true)} person={person} onPerson={setPerson} />
        </section>

        {!panelOpen && (
          <button type="button" className="panel-tab" onClick={() => setPanelOpen(true)} aria-label={`Show the options: ${step.label}`}>
            <span className="panel-tab-step">
              {ROMAN[stepIdx]} · {step.label}
            </span>
            <strong>{formatPrice(shownTotal)}</strong>
            <span className="panel-tab-open">Options</span>
          </button>
        )}
        <section className="panel" aria-label="Options">
          <button type="button" className="panel-hide" onClick={() => setPanelOpen(false)} title="Hide the options: the suit takes the whole screen">
            Hide <span aria-hidden="true">›</span>
          </button>

          {notices.length > 0 && (
            <div className="notice" role="status">
              <div>
                {notices.map((n) => (
                  <p key={n}>{n}</p>
                ))}
              </div>
              <button className="link" onClick={() => setNotices([])} aria-label="Dismiss">
                ✕
              </button>
            </div>
          )}

          <div className="panel-body" key={step.id}>
            <p className="step-kicker">
              Step {ROMAN[stepIdx]} of {ROMAN[STEPS.length - 1]}
            </p>
            <h2 className="step-title">{step.label}</h2>
            {step.note && <p className="hint">{step.note}</p>}
            {step.id === 'review' ? (
              <Summary config={config} onAddToCart={onAddToCart} />
            ) : (
              step.options.filter((k) => optionShown(k, config)).map((k, i) => (
                <div className="reveal" style={{ '--i': i }} key={k}>
                  <OptionGroup optKey={k} config={config} onChange={set} />
                  {k === 'lining' && (
                    <button type="button" className="garment-link" onClick={() => setShowGarment(true)}>
                      {SHOW_OPEN ? 'The lining shows with the jacket worn open, and in the garment view' : 'The lining shows in the garment view'} <span aria-hidden="true">→</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <footer className="panel-foot">
            <div className="foot-total">
              <small>Your commission</small>
              <strong>{formatPrice(shownTotal)}</strong>
            </div>
            <div className="foot-nav">
              <button className="btn" disabled={stepIdx === 0} onClick={() => goTo(stepIdx - 1)}>
                Back
              </button>
              {stepIdx < STEPS.length - 1 && (
                <button className="btn primary" aria-label={`Next: ${STEPS[stepIdx + 1].label}`} onClick={() => goTo(stepIdx + 1)}>
                  Next<span className="next-label">: {STEPS[stepIdx + 1].label}</span>
                </button>
              )}
            </div>
          </footer>
        </section>
      </main>

      {showGarment && <Garment config={config} onChange={set} onClose={() => setShowGarment(false)} />}

      <footer className="site-foot">
        <span>Maison Hardman</span>
        <span className="dotsep">◆</span>
        <span>Cut to your measure, finished by hand</span>
      </footer>
    </div>
  );
}
