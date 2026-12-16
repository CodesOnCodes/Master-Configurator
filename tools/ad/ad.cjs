// Records the Maison Hardman ad: the real configurator, driven by script, with title cards, captions and a cursor.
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
body.clean .topbar,body.clean .side-ctrl,body.clean .zoom-ctrl,body.clean .people,body.clean .views,body.clean .garment-open,
body.clean .panel-tab,body.clean .stage-caption,body.clean .corner,body.clean .zoom-hint{opacity:0!important}
.topbar,.side-ctrl,.zoom-ctrl,.people,.views,.garment-open,.panel-tab,.stage-caption,.corner{transition:opacity 1.2s ease!important}
`;
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT);
  const b = await chromium.launch({ args: ['--force-color-profile=srgb'] });
  const p = await b.newPage({ viewport: { width: W, height: H } }); p.setDefaultTimeout(180000);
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

  // 1. Opening card
  at('open'); await wait(600);
  await card(`<img src="CREST"><div class="nm">Maison Hardman</div><div class="rule"></div><div class="tg">The Suit Atelier</div>`);
  await wait(4600); await cardOff(); await wait(1200);

  // 2. Cloth: the suit changes cloth, clean frame
  at('cloth');
  await cap('Made to measure', 'Your suit.<br><em>Your design.</em>', 'Every choice, seen the moment you make it.');
  await wait(2200);
  for (const f of ['Navy Wool', 'Charcoal', 'Chocolate Brown', 'Tan', 'Navy Chalk Stripe']) { await pick('Fabric', f); await wait(1300); }
  await capOff(); await wait(700);
  await cap('Eighteen cloths', 'Woven,<br><em>never flat.</em>', 'Plains, pinstripes, chalk stripes and checks.');
  await jsClick('.view-chip', 'Lapel'); await wait(2300);
  await pick('Fabric', 'Prince of Wales'); await wait(1900);
  await pick('Fabric', 'Navy Pinstripe'); await wait(1900);
  await capOff(); await jsClick('.view-chip', 'Full look'); await wait(1300);
  await pick('Fabric', 'Midnight Blue'); await wait(900);

  // 3. The cut: the interface appears, the cursor works
  at('cut'); await clean(false); await cursorOn(true); await wait(700);
  await tap(p.locator('.panel-tab'), 900);
  await tap(p.getByRole('button', { name: 'II Jacket', exact: true }), 600);
  await cap('The cut', 'Thirty jackets,<br><em>one tailor.</em>', 'Single or double-breasted. Notch or peak.', { y: '30vh' });
  const grp = (l) => p.locator('.panel .group').filter({ has: p.locator('.group-label', { hasText: new RegExp('^' + l + '$') }) });
  await tap(grp('Jacket style').getByRole('radio', { name: /^Double-breasted/ }), 300); await settle(); await wait(1500);
  await tap(grp('Lapel').getByRole('radio', { name: /^Peak/ }), 300); await settle(); await wait(1500);
  await capOff();

  // 4. Shirt and tie: the camera moves in
  at('styling');
  await tap(p.getByRole('button', { name: 'III Shirt & tie', exact: true }), 900);
  await cap('The details', 'Shirt and<br><em>silk tie.</em>', 'Thirteen shirtings, sixteen woven silks.', { y: '30vh' });
  const dot = (g, n) => grp(g).getByRole('radio', { name: n, exact: true });
  await tap(dot('Shirt', 'Sky blue'), 500); await tap(dot('Tie', 'Navy'), 900);
  await tap(dot('Shirt', 'White'), 500); await tap(dot('Tie', 'Mustard'), 900);
  await tap(dot('Shirt', 'Pale pink'), 500); await tap(dot('Tie', 'Burgundy'), 1100);
  await capOff();

  // 5. All the way round
  at('turn');
  await tap(p.locator('.panel-hide'), 900);
  await cap('From every side', 'Turn him<br><em>around.</em>', 'Choose the vent and see it from behind.');
  await tap(p.locator('.side-ctrl button', { hasText: 'Back' }), 2600);
  await tap(p.locator('.side-ctrl button', { hasText: 'Front' }), 1800);
  await capOff();

  // 6. Models
  at('models');
  await cap('On every man', 'Six models.<br><em>One fit.</em>', 'See the suit on the model closest to you.');
  const chips = p.locator('.person-chip');
  for (const i of [1, 3, 4, 0]) await tap(chips.nth(i), 1100);
  await capOff(); await wait(400);

  // 7. The garment
  at('garment');
  await tap(p.locator('.garment-open'), 2600);
  await cap('The garment', 'Inspect<br><em>every thread.</em>', '', { y: '20vh', x: '4.5vw' });
  const jb = await p.locator('.piece-jacket').boundingBox();
  await ev(([x, y]) => { const c = document.getElementById('ad-cur'); c.style.left = x + 'px'; c.style.top = y + 'px'; }, [jb.x + jb.width * 0.6, jb.y + jb.height * 0.36]);
  await wait(800); await cursorOn(false);
  for (let k = 0; k <= 30; k++) { await p.mouse.move(jb.x + jb.width * (0.6 - k * 0.006), jb.y + jb.height * (0.36 + k * 0.008)); await wait(70); }
  await p.mouse.move(5, H - 5); await cursorOn(true); await capOff();
  await tap(p.getByRole('tab', { name: /^Lining/ }), 500);
  await cap('Inside', 'A lining<br><em>of your own.</em>', '', { y: '20vh', x: '4.5vw' });
  for (const l of ['Burgundy', 'Emerald', 'Champagne']) await tap(p.locator(`.gbar-panel .swatch[aria-label="${l}"]`), 1200);
  await capOff(); await cursorOn(false); await wait(600);

  // 8. Closing card
  at('close');
  await card(`<div class="big">Designed by you.<br>Tailored for you.</div><div class="sub">Maison Hardman</div>`);
  await wait(4200); await cardOff(); await wait(900);
  await card(`<img src="CREST"><div class="nm">Maison Hardman</div><div class="rule"></div><div class="tg">Design your suit</div><div class="price">From $349</div>`);
  await wait(5200);
  at('end');
  await cdp.send('Page.stopScreencast'); await wait(300);
  fs.writeFileSync(__dirname + '/times.json', JSON.stringify({ times, mark, K }));
  console.log('frames', n, 'secs', (times[times.length - 1] - times[0]).toFixed(1), 'marks', mark, 'errors', errs);
  await b.close();
})();
