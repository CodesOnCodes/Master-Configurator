// The little cloth chips in the option lists and the garment view. Kept in step with how src/recolor.js paints
// the cloth: two yarns, and fine, soft chalk lines at a realistic spacing (not a bold grid).
// Options that keep the photo's own colour (color: null) give the chip colour in `chip`.

const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');

export function swatchBackground(x) {
  const base = x.color ?? x.chip ?? '#8d9096';
  const layers = [];
  if (x.pattern === 'pinstripe') {
    // a chalk stripe (wider period) is a softer, fuzzier line than a pinstripe
    const chalky = (x.period || 12) > 16;
    const c = alpha(x.stripe, chalky ? 0.42 : 0.5);
    layers.push(chalky
      ? `repeating-linear-gradient(90deg, transparent 0 17px, ${c} 18.5px, transparent 20px 22px)`
      : `repeating-linear-gradient(90deg, transparent 0 11px, ${c} 11px 12px)`);
  } else if (x.pattern === 'check') {
    const line = alpha(x.stripe, 0.38);
    layers.push(
      `repeating-linear-gradient(90deg, transparent 0 27px, ${line} 27px 28px)`,
      `repeating-linear-gradient(0deg, transparent 0 27px, ${line} 27px 28px)`,
    );
  } else if (x.pattern === 'glen') {
    // Prince of Wales: lighter hairline blocks and darker small-check blocks, with a thin coloured overcheck
    if (x.over) {
      const o = alpha(x.over, 0.45);
      layers.push(
        `repeating-linear-gradient(90deg, transparent 0 6px, ${o} 6px 7px, transparent 7px 24px)`,
        `repeating-linear-gradient(0deg, transparent 0 6px, ${o} 6px 7px, transparent 7px 24px)`,
      );
    }
    layers.push(
      `repeating-linear-gradient(90deg, ${alpha(x.stripe, 0.16)} 0 1px, transparent 1px 2px)`,
      `repeating-linear-gradient(0deg, ${alpha(x.stripe, 0.1)} 0 1px, transparent 1px 3px)`,
      `repeating-conic-gradient(${alpha(x.stripe, 0.07)} 0 25%, transparent 0 50%) 0 0 / 24px 24px`,
    );
  } else if (x.pattern === 'herringbone') {
    const c = alpha(x.stripe, 0.3);
    layers.push(
      `repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.14) 0 1px, transparent 1px 8px)`,
      `repeating-linear-gradient(45deg, transparent 0 2px, ${c} 2px 3px)`,
    );
  }
  // the second yarn shows as a soft, uneven mix across the chip
  if (x.yarn) layers.push(`radial-gradient(120% 90% at 30% 25%, ${alpha(x.yarn, 0.85)}, ${alpha(x.yarn, 0)} 70%)`);
  layers.push(base);
  return layers.join(', ');
}
