import { useEffect, useRef, useState } from 'react';
import { findValue } from '../config.js';
import { paint, loadVariant } from '../recolor.js';
import { resolveVariant } from '../variants.js';

// Two stacked canvases: the new look is painted on the hidden one, then the two crossfade.
export default function Preview({ config }) {
  const canvases = [useRef(null), useRef(null)];
  const frontRef = useRef(0);
  const painted = useRef(false);
  const [front, setFront] = useState(0);
  const [loading, setLoading] = useState(true);
  const { variant, exact } = resolveVariant(config);
  const fabric = findValue('fabric', config.fabric);
  const tie = findValue('tie', config.tie);

  useEffect(() => {
    let alive = true;
    const slow = setTimeout(() => alive && setLoading(true), 200); // only show the loader if it takes a while
    loadVariant(variant.key).then((data) => {
      clearTimeout(slow);
      if (!alive) return;
      const next = painted.current ? 1 - frontRef.current : frontRef.current;
      const el = canvases[next].current;
      if (!el) return;
      paint(el, data, fabric, tie);
      painted.current = true;
      frontRef.current = next;
      setFront(next);
      setLoading(false);
    });
    return () => {
      alive = false;
      clearTimeout(slow);
    };
  }, [variant.key, fabric, tie]); // eslint-disable-line react-hooks/exhaustive-deps

  const caption = [
    findValue('style', config.style)?.label,
    findValue('buttons', config.buttons)?.label,
    `${findValue('lapel', config.lapel)?.label} lapel, ${findValue('lapelWidth', config.lapelWidth)?.label.toLowerCase()}`,
  ].join(' · ');

  return (
    <div className="stage-frame">
      <span className="corner tl" />
      <span className="corner tr" />
      <span className="corner bl" />
      <span className="corner br" />
      <div className="stage-photo">
        {canvases.map((r, i) => (
          <canvas
            key={i}
            ref={r}
            className={`stage-canvas ${i === front ? 'is-front' : ''}`}
            role={i === front ? 'img' : undefined}
            aria-label={i === front ? `Suit preview: ${fabric.label}, ${caption}` : undefined}
            aria-hidden={i === front ? undefined : true}
          />
        ))}
        {loading && (
          <div className="stage-loading">
            <span className="spinner" aria-hidden="true" />
            <span>Tailoring your look…</span>
          </div>
        )}
        {!exact && <div className="badge">Preview approximate for this combination</div>}
      </div>
      <div className="stage-caption">
        <em key={fabric.id}>{fabric.label}</em>
        <span>{caption}</span>
      </div>
    </div>
  );
}
