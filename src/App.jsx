import { useState } from 'react';
import OptionGroup from './components/OptionGroup.jsx';
import Preview from './components/Preview.jsx';
import Summary from './components/Summary.jsx';
import { STEPS, defaultConfig, formatPrice, normalize, priceBreakdown } from './config.js';

export default function App({ onAddToCart }) {
  const [config, setConfig] = useState(() => normalize(defaultConfig()).config);
  const [notices, setNotices] = useState([]);
  const [stepIdx, setStepIdx] = useState(0);
  const step = STEPS[stepIdx];
  const { total } = priceBreakdown(config);

  const set = (key, value) => {
    const { config: next, changes } = normalize({ ...config, [key]: value }, key);
    setConfig(next);
    setNotices(changes);
  };
  const goTo = (i) => {
    setStepIdx(i);
    setNotices([]);
  };

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Atelier</span>
        <span className="tagline">Design your suit</span>
        <button
          className="link"
          onClick={() => {
            setConfig(normalize(defaultConfig()).config);
            setNotices([]);
            setStepIdx(0);
          }}
        >
          Start over
        </button>
      </header>

      <main className="layout">
        <section className="stage" aria-label="Preview">
          <Preview config={config} />
        </section>

        <section className="panel" aria-label="Options">
          <nav className="steps" aria-label="Steps">
            {STEPS.map((s, i) => (
              <button
                key={s.id}
                className={`step ${i === stepIdx ? 'on' : ''} ${i < stepIdx ? 'done' : ''}`}
                aria-current={i === stepIdx ? 'step' : undefined}
                onClick={() => goTo(i)}
              >
                <span className="step-n">{i + 1}</span>
                <span>{s.label}</span>
              </button>
            ))}
          </nav>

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

          <div className="panel-body">
            <h2 className="step-title">{step.label}</h2>
            {step.note && <p className="hint">{step.note}</p>}
            {step.id === 'review' ? (
              <Summary config={config} onAddToCart={onAddToCart} />
            ) : (
              step.options.map((k) => <OptionGroup key={k} optKey={k} config={config} onChange={set} />)
            )}
          </div>

          <footer className="panel-foot">
            <div className="foot-total">
              <small>Total</small>
              <strong>{formatPrice(total)}</strong>
            </div>
            <div className="foot-nav">
              <button className="btn" disabled={stepIdx === 0} onClick={() => goTo(stepIdx - 1)}>
                Back
              </button>
              {stepIdx < STEPS.length - 1 && (
                <button className="btn primary" onClick={() => goTo(stepIdx + 1)}>
                  Next: {STEPS[stepIdx + 1].label}
                </button>
              )}
            </div>
          </footer>
        </section>
      </main>
    </div>
  );
}
