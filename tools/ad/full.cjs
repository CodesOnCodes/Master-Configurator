// Records the long Maison Hardman film (full.cjs): every step of the configurator, driven live, with chapter cards,
// captions in the site's own type (Cormorant Garamond, Jost), a gold cursor and a phone. Same machinery as ad.cjs.
const { chromium } = require('playwright'); const fs = require('fs');
const W = 1920, H = 1080, OUT = __dirname + '/frames';
const URL = process.argv[2] || 'http://localhost:4173/';
const K = +(process.env.K || 5); // the page runs K times slower while recording; the film is sped back up
const WARP = () => {
  const oN = performance.now.bind(performance), oD = Date.now, oST = window.setTimeout.bind(window), oSI = window.setInterval.bind(window), oRAF = window.requestAnimationFrame.bind(window);
  let k = 1, br = oN(), bv = br; const vnow = () => bv + (oN() - br) / k; const d0 = oD() - oN();
  window.__warp = (n) => { bv = vnow(); br = oN(); k = n; };
  Object.defineProperty(performance, 'now', { value: vnow, configurable: true });
  Date.now = () => Math.round(d0 + vnow());
  window.setTimeout = (f, d = 0, ...a) => oST(f, d * k, ...a);
  window.setInterval = (f, d = 0, ...a) => oSI(f, d * k, ...a);
  window.requestAnimationFrame = (cb) => oRAF(() => cb(vnow()));
};
const OVERLAY = String.raw`
#ad-card{position:fixed;inset:0;z-index:99990;display:grid;place-content:center;justify-items:center;gap:0;
  background:radial-gradient(70% 60% at 50% 45%,#1d1810 0%,#0b0907 60%,#040303 100%);opacity:0;transition:opacity 1.1s ease;pointer-events:none}
#ad-card.on{opacity:1}
#ad-card img{height:190px;opacity:0;transform:scale(.92);filter:drop-shadow(0 10px 30px rgba(0,0,0,.6));transition:opacity 1.6s ease .3s,transform 2.4s cubic-bezier(.2,.7,.2,1) .3s}
#ad-card.on img{opacity:1;transform:none}
#ad-card .nm{margin-top:34px;font:400 64px/1 'Cormorant Garamond',Georgia,serif;letter-spacing:.32em;padding-left:.32em;text-transform:uppercase;
  background:linear-gradient(100deg,#8a6a35 0%,#e9d39b 30%,#fff3cf 45%,#c9a96e 60%,#8a6a35 100%);background-size:250% 100%;-webkit-background-clip:text;color:transparent;
  opacity:0;transform:translateY(14px);transition:opacity 1.4s ease .9s,transform 1.8s cubic-bezier(.2,.7,.2,1) .9s;animation:sh 6s linear infinite}
#ad-card.on .nm{opacity:1;transform:none}
@keyframes sh{to{background-position:-250% 0}}
#ad-card .rule{width:0;height:1px;margin:30px 0 26px;background:linear-gradient(90deg,transparent,#c9a96e,transparent);transition:width 1.8s cubic-bezier(.2,.7,.2,1) 1.4s}
#ad-card.on .rule{width:420px}
#ad-card .tg{font:300 15px/1 Jost,system-ui,sans-serif;letter-spacing:.6em;padding-left:.6em;text-transform:uppercase;color:#cbbd9f;opacity:0;transition:opacity 1.4s ease 1.9s}
#ad-card.on .tg{opacity:1}
#ad-card .big{font:italic 400 76px/1.1 'Cormorant Garamond',Georgia,serif;color:#f3ead6;opacity:0;transform:translateY(12px);transition:opacity 1.3s ease .2s,transform 1.8s cubic-bezier(.2,.7,.2,1) .2s;text-align:center}
#ad-card.on .big{opacity:1;transform:none}
#ad-card .sub{margin-top:22px;font:300 14px/1 Jost,system-ui,sans-serif;letter-spacing:.55em;padding-left:.55em;text-transform:uppercase;color:#c9a96e;opacity:0;transition:opacity 1.3s ease 1s}
#ad-card.on .sub{opacity:1}
#ad-card .price{margin-top:40px;font:400 22px/1 'Cormorant Garamond',Georgia,serif;letter-spacing:.2em;color:#e9d39b;opacity:0;transition:opacity 1.3s ease 2.4s}
#ad-card.on .price{opacity:1}
#ad-cap{position:fixed;z-index:99980;left:var(--cx,6.5vw);top:var(--cy,38vh);max-width:560px;pointer-events:none}
#ad-cap .k{display:flex;align-items:center;gap:16px;font:400 13px/1 Jost,system-ui,sans-serif;letter-spacing:.5em;text-transform:uppercase;color:#9a7a44;opacity:0;transform:translateX(-14px);transition:opacity .9s ease,transform 1.2s cubic-bezier(.2,.7,.2,1)}
#ad-cap .k::before{content:'';width:0;height:1px;background:#b08d52;transition:width 1.2s cubic-bezier(.2,.7,.2,1) .2s}
#ad-cap .l{margin-top:18px;font:400 66px/1.04 'Cormorant Garamond',Georgia,serif;color:#1c1813;opacity:0;transform:translateY(16px);transition:opacity 1.1s ease .25s,transform 1.5s cubic-bezier(.2,.7,.2,1) .25s}
#ad-cap .l em{font-style:italic;color:#8a6a35}
#ad-cap .s{margin-top:20px;font:300 18px/1.5 Jost,system-ui,sans-serif;color:#5d5243;opacity:0;transition:opacity 1.1s ease .7s}
#ad-cap.on .k,#ad-cap.on .l{opacity:1;transform:none}#ad-cap.on .s{opacity:1}#ad-cap.on .k::before{width:46px}
#ad-cap.light .l{color:#f3ead6}#ad-cap.light .l em{color:#e2c78c}#ad-cap.light .s{color:#c9bda3}
#ad-cur{position:fixed;z-index:99985;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;
  border:1.5px solid #e9d39b;background:rgba(255,248,230,.25);box-shadow:0 4px 14px rgba(0,0,0,.35);opacity:0;
  transition:left .8s cubic-bezier(.45,0,.2,1),top .8s cubic-bezier(.45,0,.2,1),opacity .5s,transform .25s;pointer-events:none}
#ad-cur.on{opacity:1}#ad-cur.tap{transform:scale(.7);background:rgba(233,211,155,.6)}
#ad-vig{position:fixed;inset:0;z-index:99970;pointer-events:none;background:radial-gradient(120% 90% at 50% 50%,transparent 60%,rgba(0,0,0,.28) 100%)}
#ad-card .ch{font:italic 400 30px/1 'Cormorant Garamond',Georgia,serif;color:#c9a96e;letter-spacing:.12em;opacity:0;transition:opacity 1.2s ease .2s}
#ad-card.on .ch{opacity:1}
#ad-card .ct{margin-top:18px;font:400 92px/1 'Cormorant Garamond',Georgia,serif;color:#f3ead6;opacity:0;transform:translateY(12px);transition:opacity 1.2s ease .5s,transform 1.8s cubic-bezier(.2,.7,.2,1) .5s}
#ad-card.on .ct{opacity:1;transform:none}
#ad-phone{position:fixed;inset:0;z-index:99960;background:radial-gradient(70% 70% at 68% 50%,#231d14 0%,#0b0907 65%,#050404 100%);opacity:0;transition:opacity 1.1s ease;pointer-events:none}
#ad-phone.on{opacity:1;pointer-events:auto}
#ad-phone .ph{position:absolute;left:58%;top:50%;width:390px;height:844px;transform:translate(-50%,-50%);border-radius:58px;padding:14px;background:#0d0d0d;
  box-shadow:0 0 0 2px #3a3328,0 40px 90px rgba(0,0,0,.65),0 0 120px rgba(201,169,110,.12)}
#ad-phone iframe{width:390px;height:844px;border:0;border-radius:46px;background:#0d0c0a;display:block;margin:-14px 0 0 -14px;transform:translate(14px,14px)}
#ad-phone .isl{position:absolute;left:50%;top:24px;width:118px;height:32px;margin-left:-59px;border-radius:20px;background:#000;z-index:2}
body.clean .topbar,body.clean .side-ctrl,body.clean .zoom-ctrl,body.clean .people,body.clean .views,body.clean .garment-open,
body.clean .panel-tab,body.clean .stage-caption,body.clean .corner,body.clean .zoom-hint{opacity:0!important}
.topbar,.side-ctrl,.zoom-ctrl,.people,.views,.garment-open,.panel-tab,.stage-caption,.corner{transition:opacity 1.2s ease!important}
`;
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT);
  const b = await chromium.launch({ args: ['--force-color-profile=srgb'] });
  const p = await b.newPage({ viewport: { width: W, height: H } }); p.on('console', () => {}); p.setDefaultTimeout(180000);
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(() => { localStorage.setItem('mh-panel', 'hidden'); }); await p.addInitScript(WARP);
  await p.goto(URL); await p.waitForSelector('canvas.is-front'); await p.waitForTimeout(4500); // past the app's own curtain
  await p.evaluate(({ css }) => {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const crest = document.querySelector('.brand-mark')?.src || '';
    document.body.insertAdjacentHTML('beforeend', `<div id="ad-vig"></div><div id="ad-cap"><div class="k"></div><div class="l"></div><div class="s"></div></div><div id="ad-cur"></div><div id="ad-card"></div>`);
    window.__crest = crest; document.body.classList.add('clean');
    document.getElementById('ad-card').style.transition = 'none'; document.getElementById('ad-card').classList.add('on');
  }, { css: OVERLAY });
  const ev = (f, a) => p.evaluate(f, a);
  const wait = (ms) => p.waitForTimeout(ms * K);
  const card = (html) => ev((h) => { const c = document.getElementById('ad-card'); c.style.transition = ''; c.classList.remove('on'); c.innerHTML = h.replace('CREST', window.__crest); void c.offsetWidth; requestAnimationFrame(() => c.classList.add('on')); }, html);
  const cardOff = () => ev(() => document.getElementById('ad-card').classList.remove('on'));
  const cap = (k, l, s = '', o = {}) => ev(([k, l, s, o]) => { const c = document.getElementById('ad-cap'); c.className = o.light ? 'light' : ''; c.style.setProperty('--cx', o.x || '6.5vw'); c.style.setProperty('--cy', o.y || '36vh');
    c.querySelector('.k').textContent = k; c.querySelector('.l').innerHTML = l; c.querySelector('.s').textContent = s; void c.offsetWidth; requestAnimationFrame(() => c.classList.add('on')); }, [k, l, s, o]);
  const capOff = () => ev(() => document.getElementById('ad-cap').classList.remove('on'));
  const clean = (on) => ev((on) => document.body.classList.toggle('clean', on), on);
  // pick an option in the (possibly hidden) drawer
  const pick = (group, name) => ev(([g, n]) => {
    const grp = [...document.querySelectorAll('.group')].find((x) => x.querySelector('.group-label')?.textContent.trim() === g);
    const r = [...grp.querySelectorAll('[role=radio]')].find((x) => (x.getAttribute('aria-label') || (x.querySelector('.swatch-name') || x.querySelector('span'))?.textContent || '').trim().startsWith(n));
    r.click();
  }, [group, name]);
  const jsClick = (sel, text) => ev(([s, t]) => [...document.querySelectorAll(s)].find((x) => !t || x.textContent.trim().startsWith(t) || x.getAttribute('aria-label') === t).click(), [sel, text]);
  // the cursor glides to an element and taps it
  const cursorOn = (on) => ev((on) => document.getElementById('ad-cur').classList.toggle('on', on), on);
  const tap = async (loc, pause = 750) => {
    const bb = await loc.boundingBox();
    await ev(([x, y]) => { const c = document.getElementById('ad-cur'); c.style.left = x + 'px'; c.style.top = y + 'px'; }, [bb.x + bb.width / 2, bb.y + bb.height / 2]);
    await wait(850); await ev(() => document.getElementById('ad-cur').classList.add('tap')); await loc.click(); await wait(180);
    await ev(() => document.getElementById('ad-cur').classList.remove('tap')); await wait(pause);
  };
  const settle = () => p.waitForFunction(() => !document.querySelector('.stage-loading'), null, { timeout: 120000 }).then(() => wait(150));

  // warm the pictures we will show so nothing stalls on camera
  // ---------------------------------------------------------------- recording
  const cdp = await p.context().newCDPSession(p); let n = 0; const times = [];
  cdp.on('Page.screencastFrame', async (f) => { const i = n++; times.push(f.metadata.timestamp); fs.writeFileSync(`${OUT}/f${String(i).padStart(6, '0')}.jpg`, Buffer.from(f.data, 'base64')); try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch {} });
  const mark = []; const t0 = Date.now(); const at = (name) => mark.push([name, (Date.now() - t0) / 1000 / K]);
  await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / K }); await ev((k) => window.__warp(k), K);
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 93, maxWidth: W, maxHeight: H, everyNthFrame: 1 });


  const grp = (l) => p.locator('.panel .group').filter({ has: p.locator('.group-label', { hasText: new RegExp('^' + l.replace(/[()]/g, '\\$&') + '$') }) });
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const opt = (g, n, pause = 1100, exact = false) => tap(grp(g).getByRole('radio', exact ? { name: n, exact: true } : { name: new RegExp('^' + esc(n)) }), 250).then(settle).then(() => wait(pause));
  const step = (n, pause = 800) => tap(p.getByRole('button', { name: n, exact: true }), pause);
  const hide = async () => { if (await p.locator('.panel-hide').isVisible()) await tap(p.locator('.panel-hide'), 700); };
  const chapter = async (num, title, hold = 2600) => { await capOff(); await card(`<div class="ch">${num}</div><div class="ct">${title}</div>`); await wait(hold); await cardOff(); await wait(900); };
  const scrollPanel = (y) => ev((y) => document.querySelector('.panel-body, .panel')?.scrollTo?.({ top: y, behavior: 'smooth' }), y);

  // 1. Opening
  at('open'); await wait(600);
  await card(`<img src="CREST"><div class="nm">Maison Hardman</div><div class="rule"></div><div class="tg">The Suit Atelier</div>`);
  await wait(5200); await cardOff(); await wait(1400);
  await cap('Made to measure', 'A suit designed<br><em>by you.</em>', 'Every choice appears the moment you make it, on the man wearing it.');
  await wait(4200); await capOff(); await wait(800);

  // 2. The cloth
  await chapter('I', 'The cloth');
  at('cloth');
  await cap('Eighteen cloths', 'Woven,<br><em>never flat.</em>', 'Worsteds and flannels in muted, wearable shades.');
  await wait(1600);
  for (const f of ['Navy Wool', 'Charcoal', 'Chocolate Brown', 'Olive', 'Tan', 'Burgundy']) { await pick('Fabric', f); await wait(1500); }
  await capOff(); await wait(500);
  await cap('Stripes & checks', 'Pinstripe to<br><em>Prince of Wales.</em>', 'Chalk stripes, windowpanes and herringbone, drawn into the weave.');
  await jsClick('.view-chip', 'Lapel'); await wait(2200);
  for (const f of ['Navy Chalk Stripe', 'Navy Windowpane', 'Prince of Wales', 'Brown Herringbone', 'Grey Pinstripe']) { await pick('Fabric', f); await wait(1900); }
  await capOff(); await jsClick('.view-chip', 'Full look'); await wait(1300);
  await pick('Fabric', 'Midnight Blue'); await wait(1200);

  // 3. The jacket
  await chapter('II', 'The jacket');
  at('jacket'); await clean(false); await cursorOn(true); await wait(600);
  await step('II Jacket', 900);
  await cap('The cut', 'Thirty jackets,<br><em>one tailor.</em>', 'Single or double-breasted, one to six buttons.', { y: '30vh' });
  await opt('Buttons', '1 button', 1500); await opt('Buttons', '3 buttons', 1500);
  await opt('Jacket style', 'Double-breasted', 1900);
  await capOff(); await wait(300);
  await cap('The lapel', 'Notch or peak,<br><em>slim to wide.</em>', 'The lapel is the line of the whole suit.', { y: '30vh' });
  await opt('Lapel', 'Peak', 1700); await opt('Lapel width', 'Wide', 1700); await opt('Lapel width', 'Standard', 1300);
  await capOff(); await wait(300);
  await cap('The buttons', 'Horn, pearl,<br><em>gilt or silver.</em>', 'Seven finishes, each lit like the cloth around it.', { y: '30vh' });
  await jsClick('.view-chip', 'Jacket'); await wait(1300);
  for (const f of ['Dark horn', 'Mother of pearl', 'Silver', 'Gold']) await opt('Button finish', f, 1700);
  await capOff(); await wait(300);
  await jsClick('.view-chip', 'Full look'); await wait(900);
  await cap('From behind', 'Vents, seen<br><em>from every side.</em>', 'Choose the vent and the model turns to show it.', { y: '30vh' });
  await opt('Vents', 'Centre vent', 2400); await opt('Vents', 'No vent', 2000); await opt('Vents', 'Side vents', 2200);
  await tap(p.locator('.side-ctrl button', { hasText: 'Front' }), 1600);
  await opt('Jacket style', 'Single-breasted', 1500); await opt('Buttons', '2 buttons', 1400);
  await capOff();

  // 4. Shirt and tie
  await chapter('III', 'Shirt & tie');
  at('styling');
  await step('III Shirt & tie', 1000);
  await cap('The details', 'Shirt and<br><em>silk tie.</em>', 'Thirteen shirtings, sixteen woven silks.', { y: '30vh' });
  const dot = (g, n) => tap(grp(g).getByRole('radio', { name: n, exact: true }), 500);
  await dot('Shirt', 'Sky blue'); await dot('Tie', 'Navy'); await wait(700);
  await dot('Shirt', 'Pale pink'); await dot('Tie', 'Burgundy'); await wait(700);
  await dot('Shirt', 'Lavender'); await dot('Tie', 'Plum'); await wait(700);
  await dot('Shirt', 'White'); await dot('Tie', 'Mustard'); await wait(900);
  await capOff();

  // 5. Trousers
  await chapter('IV', 'The trousers');
  at('trousers');
  await step('IV Trousers', 1500); await settle(); await wait(600);
  await cap('The trousers', 'Cut for<br><em>the way you stand.</em>', 'Slim or regular, flat front or pleated, plain or cuffed.', { y: '30vh' });
  await opt('Trouser fit', 'Slim', 1700); await opt('Pleats', 'Single pleat', 1800); await opt('Hems', 'Cuffed', 1800);
  await capOff(); await wait(300);
  await cap('The waistband', 'Belt loops or<br><em>side adjusters.</em>', 'A buckled tab at each side, and no belt at all.', { y: '30vh' });
  await jsClick('.view-chip', 'Trousers'); await wait(1300);
  await opt('Waistband', 'Side adjusters', 2400);
  await opt('Back pockets', 'Flap', 2600);
  await tap(p.locator('.side-ctrl button', { hasText: 'Front' }), 1300);
  await jsClick('.view-chip', 'Full look'); await wait(1000);
  await capOff(); await wait(300);
  await cap('Two cloths', 'Odd trousers,<br><em>one commission.</em>', 'The jacket and trousers may be cut from different cloths.', { y: '30vh' });
  await opt('Trouser cloth', 'Light Grey', 1800);
  await tap(p.locator('.jacket-toggle'), 2200);
  await opt('Trouser cloth', 'Same as the jacket', 1500);
  await capOff();

  // 6. Waistcoat
  await chapter('V', 'The waistcoat');
  at('waistcoat');
  await step('V Waistcoat', 1200);
  await cap('The third piece', 'A waistcoat,<br><em>cut to match.</em>', 'Single or double-breasted, with or without a lapel.', { y: '30vh' });
  await opt('Waistcoat', 'Add waistcoat', 2000);
  await opt('Waistcoat lapel', 'Notch', 1800); await opt('Waistcoat style', 'Double-breasted', 1900);
  await capOff(); await wait(300);
  await cap('Its own cloth', 'Or in a cloth<br><em>of its own.</em>', 'With a satin back in the colour of the lining.', { y: '30vh' });
  await opt('Waistcoat cloth', 'Burgundy', 2000);
  await tap(p.locator('.side-ctrl button', { hasText: 'Back' }), 2400);
  await tap(p.locator('.side-ctrl button', { hasText: 'Front' }), 1400);
  await tap(p.locator('.jacket-toggle'), 2600);
  await capOff();

  // 7. Models
  await chapter('VI', 'On every man');
  at('models'); await hide(); await wait(400);
  await cap('Six models', 'See it on<br><em>someone like you.</em>', 'The same suit, the same fit, on the model closest to you.');
  const chips = p.locator('.person-chip');
  for (const i of [1, 2, 3, 4, 5]) await tap(chips.nth(i), 1500);
  await tap(p.locator('.side-ctrl button', { hasText: 'Back' }), 2400);
  await tap(p.locator('.side-ctrl button', { hasText: 'Front' }), 1200);
  await tap(chips.nth(0), 1300);
  await capOff(); await wait(400);

  // 8. The garment
  await chapter('VII', 'The garment');
  at('garment');
  await tap(p.locator('.garment-open'), 2600);
  await cap('The garment', 'Inspect<br><em>every thread.</em>', '', { y: '20vh', x: '4.5vw' });
  const jb = await p.locator('.piece-jacket').boundingBox();
  await ev(([x, y]) => { const c = document.getElementById('ad-cur'); c.style.left = x + 'px'; c.style.top = y + 'px'; }, [jb.x + jb.width * 0.6, jb.y + jb.height * 0.36]);
  await wait(800); await cursorOn(false);
  for (let k = 0; k <= 40; k++) { await p.mouse.move(jb.x + jb.width * (0.62 - k * 0.006), jb.y + jb.height * (0.3 + k * 0.009)); await wait(70); }
  await p.mouse.move(5, H - 5); await cursorOn(true); await capOff();
  await tap(p.getByRole('tab', { name: /^Lining/ }), 500);
  await cap('Inside', 'A lining<br><em>of your own.</em>', 'Seven colours, from midnight to champagne.', { y: '20vh', x: '4.5vw' });
  for (const l of ['Burgundy', 'Emerald', 'Royal Blue', 'Champagne']) await tap(p.locator(`.gbar-panel .swatch[aria-label="${l}"]`), 1400);
  await capOff(); await wait(300);
  await cap('Behind', 'The back,<br><em>as it is made.</em>', 'Vents, back seam and pockets.', { y: '20vh', x: '4.5vw' });
  await tap(p.getByRole('tab', { name: /^Back/ }), 2600);
  await capOff(); await wait(300);
  await tap(p.locator('.garment-close'), 1800);

  // 9. Size and review
  await chapter('VIII', 'Your commission');
  at('review');
  await step('VI Size', 1000);
  await cap('Your measure', 'Sized to<br><em>you alone.</em>', 'Chest, waist and lengths, taken into the order.', { y: '30vh' });
  for (const [g, v] of [['Jacket size (chest)', '42'], ['Trouser waist (in)', '32']]) { const s = grp(g).locator('select'); await tap(s, 300); await s.selectOption(v); await wait(1000); }
  await capOff(); await wait(300);
  await step('VII Review', 1200);
  await cap('The commission', 'Every choice,<br><em>itemised.</em>', 'The price follows each choice, and the order goes to the tailor.', { y: '30vh' });
  await wait(1800); await scrollPanel(450); await wait(2600); await scrollPanel(1100); await wait(2600); await scrollPanel(0); await wait(1200);
  await capOff(); await cursorOn(false);

  // 10. On a phone
  await chapter('IX', 'In your hand');
  at('phone');
  await ev((url) => { document.body.insertAdjacentHTML('beforeend', `<div id="ad-phone"><div class="ph"><div class="isl"></div><iframe src="${url}"></iframe></div></div>`); }, URL);
  const fr = p.frameLocator('#ad-phone iframe');
  const frame = () => p.frames().find((f) => f.url().startsWith(URL) && f !== p.mainFrame());
  await wait(200); for (let k = 0; k < 100 && !frame(); k++) await wait(50);
  await frame().waitForSelector('canvas.is-front'); await frame().evaluate((k) => window.__warp && window.__warp(k), K).catch(() => {});
  await wait(4600);
  await ev(() => document.getElementById('ad-phone').classList.add('on')); await wait(1200);
  await cap('Anywhere', 'The whole atelier,<br><em>in your hand.</em>', 'Every cloth, cut and detail, on your phone.', { light: true, x: '7vw', y: '34vh' }); await cursorOn(true);
  const pr = (n) => fr.getByRole('radio', { name: new RegExp('^' + esc(n)) }).first();
  const ptap = async (loc, pause) => { // inside the phone: its sticky picture and price bar cover what Playwright scrolls to, so click in the page
    await loc.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'smooth' })); await wait(500); const bb = await loc.boundingBox();
    await ev(([x, y]) => { const c = document.getElementById('ad-cur'); c.style.left = x + 'px'; c.style.top = y + 'px'; }, [bb.x + bb.width / 2, bb.y + bb.height / 2]);
    await wait(850); await ev(() => document.getElementById('ad-cur').classList.add('tap')); await loc.evaluate((e) => e.click()); await wait(180);
    await ev(() => document.getElementById('ad-cur').classList.remove('tap')); await wait(pause); };
  for (const f of ['Navy Wool', 'Prince of Wales', 'Charcoal']) await ptap(pr(f), 900);
  await ptap(fr.locator('.btn.primary').first(), 1200);
  await ptap(pr('Double-breasted'), 1500); await ptap(pr('Gold'), 1500);
  await capOff(); await cursorOn(false); await wait(800);
  await ev(() => document.getElementById('ad-phone').classList.remove('on')); await wait(1000);

  // 11. Closing
  at('close');
  await card(`<div class="big">Designed by you.<br>Tailored for you.</div><div class="sub">Maison Hardman</div>`);
  await wait(4600); await cardOff(); await wait(900);
  await card(`<img src="CREST"><div class="nm">Maison Hardman</div><div class="rule"></div><div class="tg">Design your suit</div><div class="price">From $349</div>`);
  await wait(6200);
  at('end');
  await cdp.send('Page.stopScreencast'); await wait(300);
  fs.writeFileSync(__dirname + '/times.json', JSON.stringify({ times, mark, K }));
  console.log('frames', n, 'secs', (times[times.length - 1] - times[0]).toFixed(1), 'marks', mark, 'errors', errs);
  await b.close();
})();
