// The little cloth chips in the option lists and the garment view. Kept in step with how src/recolor.js paints
// the cloth: two yarns, and fine, soft chalk lines at a realistic spacing (not a bold grid).
// Options that keep the photo's own colour (color: null) give the chip colour in `chip`.

const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');

export function swatchBackground(x) {
  const base = x.color ?? x.chip ?? '#8d9096';
  const layers = [];
  if (x.pattern === 'pinstripe') {
    layers.push(`repeating-linear-gradient(90deg, transparent 0 11px, ${alpha(x.stripe, 0.5)} 11px 12px)`);
  } else if (x.pattern === 'check') {
    const line = alpha(x.stripe, 0.38);
    layers.push(
      `repeating-linear-gradient(90deg, transparent 0 27px, ${line} 27px 28px)`,
      `repeating-linear-gradient(0deg, transparent 0 27px, ${line} 27px 28px)`,
    );
  }
  // the second yarn shows as a soft, uneven mix across the chip
  if (x.yarn) layers.push(`radial-gradient(120% 90% at 30% 25%, ${alpha(x.yarn, 0.85)}, ${alpha(x.yarn, 0)} 70%)`);
  layers.push(base);
  return layers.join(', ');
}
