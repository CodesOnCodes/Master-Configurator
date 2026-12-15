import { OPTIONS, formatPrice, visibleValues } from '../config.js';

const tag = (p) => (p ? <span className="price-tag">+{formatPrice(p)}</span> : null);

const chipBackground = (x) =>
  x.pattern === 'pinstripe'
    ? `repeating-linear-gradient(90deg, ${x.color} 0 6px, ${x.stripe} 6px 7px)`
    : x.pattern === 'check'
      ? `repeating-linear-gradient(90deg, transparent 0 9px, ${x.stripe}99 9px 10px), repeating-linear-gradient(0deg, transparent 0 9px, ${x.stripe}99 9px 10px), ${x.color}`
      : (x.color ?? '#8d9096');

export default function OptionGroup({ optKey, config, onChange }) {
  const opt = OPTIONS[optKey];
  const values = visibleValues(optKey, config);
  const id = `opt-${optKey}`;
  const blocked = values.filter((x) => x.disabledReason);
  const current = config[optKey];

  let control;
  if (opt.type === 'select') {
    control = (
      <select id={id} className="select" value={current} onChange={(e) => onChange(optKey, e.target.value)}>
        {values.map((x) => (
          <option key={x.id} value={x.id}>
            {x.label}
          </option>
        ))}
      </select>
    );
  } else if (opt.type === 'swatch') {
    control = (
      <div className="swatches" role="radiogroup" aria-labelledby={`${id}-l`}>
        {values.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={current === x.id}
            className={`swatch-card ${current === x.id ? 'on' : ''}`}
            onClick={() => onChange(optKey, x.id)}
          >
            <span className="swatch-chip" style={{ background: chipBackground(x) }}>
              <span className="swatch-check" aria-hidden="true">✓</span>
            </span>
            <span className="swatch-name">{x.label}</span>
            {tag(x.price)}
          </button>
        ))}
      </div>
    );
  } else if (opt.type === 'color') {
    control = (
      <div className="dots" role="radiogroup" aria-labelledby={`${id}-l`}>
        {values.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={current === x.id}
            aria-label={x.label}
            title={x.label}
            className={`dot ${current === x.id ? 'on' : ''}`}
            style={{ background: chipBackground(x) }}
            onClick={() => onChange(optKey, x.id)}
          />
        ))}
        <span className="dot-name">{values.find((x) => x.id === current)?.label}</span>
      </div>
    );
  } else {
    control = (
      <div className="choices" role="radiogroup" aria-labelledby={`${id}-l`}>
        {values.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={current === x.id}
            disabled={!!x.disabledReason}
            title={x.disabledReason ?? undefined}
            className={`choice ${current === x.id ? 'on' : ''}`}
            onClick={() => onChange(optKey, x.id)}
          >
            <span>{x.label}</span>
            {tag(x.price)}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="group">
      <label className="group-label" id={`${id}-l`} htmlFor={id}>
        {opt.label}
      </label>
      {control}
      {blocked.length > 0 && <p className="hint">{blocked[0].disabledReason}</p>}
    </div>
  );
}
