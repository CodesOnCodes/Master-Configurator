import { OPTIONS, findValue, formatPrice, visibleValues } from '../config.js';
import { swatchBackground } from '../swatch.js';

const tag = (p) => (p ? <span className="price-tag">+{formatPrice(p)}</span> : null);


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
    const card = (x) => (
      <button
        key={x.id}
        type="button"
        role="radio"
        aria-checked={current === x.id}
        className={`swatch-card ${current === x.id ? 'on' : ''}`}
        onClick={() => onChange(optKey, x.id)}
      >
        <span className={`swatch-chip ${x.sameAs ? 'same' : ''}`} style={{ background: swatchBackground(x.sameAs ? findValue(x.sameAs, config[x.sameAs]) : x) }}>
          <span className="swatch-check" aria-hidden="true">✓</span>
        </span>
        <span className="swatch-name">{x.label}</span>
        {tag(x.price)}
      </button>
    );
    // cloths with a `group` are listed under their collection's name, in the order the groups first appear
    const groups = [...new Set(values.map((x) => x.group || ''))];
    control = (
      <div className="swatch-groups" role="radiogroup" aria-labelledby={`${id}-l`}>
        {groups.map((g) => (
          <div className="swatch-group" key={g || 'all'}>
            {g && <div className="swatch-group-name">{g}</div>}
            <div className="swatches">{values.filter((x) => (x.group || '') === g).map(card)}</div>
          </div>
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
            style={{ background: swatchBackground(x) }}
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
