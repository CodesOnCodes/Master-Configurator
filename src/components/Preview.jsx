import { useEffect, useRef, useState } from 'react';
import { findValue } from '../config.js';
import { paint, loadVariant } from '../recolor.js';
import { resolveVariant } from '../variants.js';

export default function Preview({ config }) {
  const ref = useRef(null);
  const [loading, setLoading] = useState(true);
  const { variant, exact } = resolveVariant(config);
  const fabric = findValue('fabric', config.fabric);
  const tie = findValue('tie', config.tie);

  useEffect(() => {
    let alive = true;
    loadVariant(variant.key).then((data) => {
      if (!alive || !ref.current) return;
      paint(ref.current, data, fabric, tie);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [variant.key, fabric, tie]);

  return (
    <div className="stage-frame">
      <canvas ref={ref} className="stage-canvas" role="img" aria-label="Suit preview" />
      {loading && <div className="stage-loading">Loading…</div>}
      {!exact && <div className="badge">Preview approximate for this combination</div>}
    </div>
  );
}
