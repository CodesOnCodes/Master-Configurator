import { useState } from 'react';
import { buildOrderSpec, formatPrice, priceBreakdown } from '../config.js';

export default function Summary({ config, onAddToCart }) {
  const { items, total } = priceBreakdown(config);
  const [note, setNote] = useState('');
  const spec = buildOrderSpec(config);

  const flash = (msg) => {
    setNote(msg);
    setTimeout(() => setNote(''), 3000);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(spec, null, 2));
      flash('Order spec copied.');
    } catch {
      flash('Copy is blocked in this browser.');
    }
  };

  return (
    <div className="commission">
      <p className="commission-head">The commission</p>
      <ul className="lines">
        {items.map((i) => (
          <li key={i.label}>
            <span>{i.label}</span>
            <span>{formatPrice(i.amount)}</span>
          </li>
        ))}
        <li className="total">
          <span>Total</span>
          <span>{formatPrice(total)}</span>
        </li>
      </ul>

      <dl className="spec">
        <dt>Jacket</dt>
        <dd>
          {(spec.trousers.cloth !== spec.fabric || (spec.waistcoat && spec.waistcoat.cloth !== spec.fabric)) && <>{spec.fabric}, </>}
          {spec.jacket.style}, {spec.jacket.buttons}{config.buttonFinish !== 'match' && ` (${spec.jacket.buttonFinish.toLowerCase()})`}, {spec.jacket.lapel.toLowerCase()} lapel ({spec.jacket.lapelWidth.toLowerCase()}), {spec.jacket.pockets.toLowerCase()} pockets, {spec.jacket.lining.toLowerCase()} lining, {spec.jacket.vent.toLowerCase()}
        </dd>
        <dt>Trousers</dt>
        <dd>
          {spec.trousers.cloth !== spec.fabric && <>{spec.trousers.cloth}, </>}
          {spec.trousers.fit}, {spec.trousers.pleats.toLowerCase()}, {spec.trousers.waistband.toLowerCase()}, {spec.trousers.backPockets.toLowerCase()} back pockets, {spec.trousers.hem.toLowerCase()}
        </dd>
        {spec.waistcoat && (
          <>
            <dt>Waistcoat</dt>
            <dd>
              {spec.waistcoat.cloth !== spec.fabric && <>{spec.waistcoat.cloth}, </>}
              {spec.waistcoat.style}, {spec.waistcoat.buttons}, {spec.waistcoat.lapel === 'No lapel' ? 'no lapel' : `${spec.waistcoat.lapel.toLowerCase()} lapel`}, {spec.waistcoat.bottom.toLowerCase()} bottom, {spec.waistcoat.pockets === 'No pockets' ? 'no pockets' : `${spec.waistcoat.pockets.toLowerCase()} pockets`}, {spec.waistcoat.back.toLowerCase()} back
            </dd>
          </>
        )}
        <dt>Shirt &amp; tie</dt>
        <dd>
          {spec.shirt} shirt, {spec.tie.toLowerCase()} tie
        </dd>
        <dt>Size</dt>
        <dd>
          Chest {spec.size.jacketChest} {spec.size.jacketLength}, waist {spec.size.trouserWaist} {spec.size.trouserLength}
        </dd>
      </dl>

      <div className="actions">
        <button
          className="btn primary"
          onClick={() => {
            if (onAddToCart) onAddToCart(spec);
            else {
              console.log('Order spec', spec);
              flash('Order spec logged to the console. Connect onAddToCart to your cart.');
            }
          }}
        >
          Add to cart · {formatPrice(total)}
        </button>
        <button className="btn" onClick={copy}>
          Copy order spec
        </button>
      </div>
      <p className="note" role="status">
        {note}
      </p>
      <details>
        <summary>View order spec (JSON)</summary>
        <pre>{JSON.stringify(spec, null, 2)}</pre>
      </details>
    </div>
  );
}
