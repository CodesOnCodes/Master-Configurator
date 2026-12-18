// Films the Gen Z ad's motion clips from the built app (vite preview): each clip's frames and times go to genz/clips/<name>/.
// The page clock runs K times slower while filming (as in ../ad.cjs), so the clips are smooth.
const { chromium } = require('playwright'); const fs = require('fs');
const URL = process.argv[2] || 'http://localhost:4173/'; const K = +(process.env.K || 4); const ONLY = process.env.ONLY;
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
const CLEAN = `body.clean .topbar,body.clean .side-ctrl,body.clean .zoom-ctrl,body.clean .people,body.clean .views,body.clean .garment-open,
body.clean .panel-tab,body.clean .stage-caption,body.clean .corner,body.clean .zoom-hint,body.clean .stage-tools{opacity:0!important}
#ad-cur{position:fixed;z-index:99985;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #fff;
 background:rgba(255,255,255,.28);box-shadow:0 4px 18px rgba(0,0,0,.4);opacity:0;transition:left .5s cubic-bezier(.45,0,.2,1),top .5s cubic-bezier(.45,0,.2,1),opacity .3s,transform .2s;pointer-events:none}
#ad-cur.on{opacity:1}#ad-cur.tap{transform:scale(.6);background:rgba(215,255,58,.7)}`;

async function film(b, name, ctx, script) {
  if (ONLY && !ONLY.split(',').includes(name)) return;
  const dir = `${__dirname}/clips/${name}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const p = await b.newPage(ctx); p.setDefaultTimeout(180000);
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(() => localStorage.setItem('mh-panel', 'hidden')); await p.addInitScript(WARP);
  await p.goto(URL); await p.waitForSelector('canvas.is-front'); await p.waitForTimeout(4500);
  await p.evaluate((css) => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    document.body.insertAdjacentHTML('beforeend', '<div id="ad-cur"></div>'); }, CLEAN);
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms) => p.waitForTimeout(ms * K);
  const h = {
    p, ev, wait,
    clean: (on) => ev((on) => document.body.classList.toggle('clean', on), on),
    pick: (g, n) => ev(([g, n]) => { const grp = [...document.querySelectorAll('.group')].find((x) => x.querySelector('.group-label')?.textContent.trim() === g);
      [...grp.querySelectorAll('[role=radio]')].find((x) => (x.getAttribute('aria-label') || (x.querySelector('.swatch-name') || x.querySelector('span'))?.textContent || '').trim().startsWith(n)).click(); }, [g, n]),
    settle: () => p.waitForFunction(() => !document.querySelector('.stage-loading'), null, { timeout: 120000 }),
    cursor: (on) => ev((on) => document.getElementById('ad-cur').classList.toggle('on', on), on),
    tap: async (loc, pause = 500) => { await loc.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'smooth' })); await wait(350); const bb = await loc.boundingBox();
      await ev(([x, y]) => { const c = document.getElementById('ad-cur'); c.style.left = x + 'px'; c.style.top = y + 'px'; }, [bb.x + bb.width / 2, bb.y + bb.height / 2]);
      await wait(520); await ev(() => document.getElementById('ad-cur').classList.add('tap')); await loc.evaluate((e) => e.click()); await wait(140);
      await ev(() => document.getElementById('ad-cur').classList.remove('tap')); await wait(pause); },
  };
  await script.setup?.(h); await p.waitForTimeout(1500);
  const cdp = await p.context().newCDPSession(p); let n = 0; const times = []; const marks = []; const t0 = Date.now();
  h.mark = (m) => marks.push([m, (Date.now() - t0) / 1000 / K]);
  cdp.on('Page.screencastFrame', async (f) => { const i = n++; times.push(f.metadata.timestamp); fs.writeFileSync(`${dir}/f${String(i).padStart(5, '0')}.jpg`, Buffer.from(f.data, 'base64')); try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch {} });
  await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / K }); await ev((k) => window.__warp(k), K);
  const vp = p.viewportSize(); const dpr = ctx.deviceScaleFactor || 1;
  // the screencast gives CSS-pixel frames: with a device scale (the phone) frames are taken as screenshots instead
  let shooting = dpr > 1, loop = null;
  if (shooting) loop = (async () => { while (shooting) { const t = Date.now(); const m = await cdp.send('Page.getLayoutMetrics'); const v = m.cssVisualViewport || m.visualViewport;
    const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: { x: v.pageX, y: v.pageY, width: vp.width, height: vp.height, scale: dpr } });
    const i = n++; times.push(t / 1000); fs.writeFileSync(`${dir}/f${String(i).padStart(5, '0')}.jpg`, Buffer.from(r.data, 'base64')); } })();
  else await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: vp.width, maxHeight: vp.height });
  await wait(200); await script.run(h); h.mark('end');
  if (shooting) { shooting = false; await loop; } else await cdp.send('Page.stopScreencast'); await p.waitForTimeout(300);
  fs.writeFileSync(`${dir}/times.json`, JSON.stringify({ times: times.map((t) => (t - times[0]) / K), marks }));
  console.log(name, 'frames', n, 'secs', ((times.at(-1) - times[0]) / K).toFixed(2), marks, 'errors', errs); await p.close();
}
const TALL = { viewport: { width: 1080, height: 1920 } };
const PHONE = { viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true };
(async () => {
  const b = await chromium.launch({ args: ['--force-color-profile=srgb'] });
  // front -> back turn and back again, clean frame
  await film(b, 'turn', TALL, {
    setup: async (h) => { await h.pick('Fabric', 'Navy Chalk Stripe'); await h.settle(); await h.clean(true); },
    run: async (h) => { await h.wait(300); h.mark('back'); await h.p.locator('.side-ctrl button', { hasText: 'Back' }).click(); await h.wait(1700);
      h.mark('front'); await h.p.locator('.side-ctrl button', { hasText: 'Front' }).click(); await h.wait(1500); },
  });
  // the tailoring moment: single -> double-breasted
  await film(b, 'tailor', TALL, {
    setup: async (h) => { await h.pick('Fabric', 'Midnight Blue'); await h.p.getByRole('button', { name: 'II Jacket', exact: true }).click(); await h.wait(400);
      await h.p.locator('.panel-hide').click().catch(() => {}); await h.wait(400); await h.p.locator('.view-chip', { hasText: 'Full look' }).click(); await h.settle(); await h.wait(1500); await h.clean(true); },
    run: async (h) => { await h.wait(300); h.mark('go'); await h.pick('Jacket style', 'Double-breasted'); await h.wait(2300); },
  });
  // the garment: loupe over the jacket, linings, the back
  await film(b, 'garment', TALL, {
    setup: async (h) => { await h.p.locator('.garment-open').click(); await h.wait(1200); },
    run: async (h) => {
      const jb = await h.p.locator('.piece-jacket').boundingBox(); h.mark('loupe');
      for (let k = 0; k <= 36; k++) { await h.p.mouse.move(jb.x + jb.width * (0.62 - k * 0.007), jb.y + jb.height * (0.3 + k * 0.009)); await h.wait(45); }
      await h.p.mouse.move(5, 1900); await h.cursor(true); h.mark('lining');
      await h.tap(h.p.getByRole('tab', { name: /^Lining/ }), 250);
      for (const l of ['Burgundy', 'Emerald', 'Champagne', 'Royal Blue']) await h.tap(h.p.locator(`.gbar-panel .swatch[aria-label="${l}"]`), 450);
      h.mark('back'); await h.tap(h.p.getByRole('tab', { name: /^Back/ }), 1600);
    },
  });
  // on a phone: the steps, the price ticking up, the order summary
  await film(b, 'phone', PHONE, {
    setup: async (h) => { await h.p.evaluate(() => window.scrollTo(0, 0)); },
    run: async (h) => {
      const r = (n) => h.p.getByRole('radio', { name: n }).first(); const next = () => h.p.locator('.btn.primary').first();
      await h.cursor(true); h.mark('fabric');
      for (const f of [/^Navy Wool/, /^Burgundy/, /^Prince of Wales/]) await h.tap(r(f), 350);
      h.mark('jacket'); await h.tap(next(), 500); await h.tap(r(/^Double-breasted/), 500); await h.tap(r(/^Gold/), 600);
      h.mark('styling'); await h.tap(next(), 400); await h.tap(r(/^Sky blue/), 300); await h.tap(h.p.locator('.group').filter({ has: h.p.locator('.group-label', { hasText: /^Tie$/ }) }).getByRole('radio', { name: 'Navy', exact: true }), 500);
      h.mark('trousers'); await h.tap(next(), 400); await h.tap(r(/^Cuffed/), 600);
      h.mark('review'); await h.tap(h.p.getByRole('button', { name: /VII Review/ }), 700);
      await h.p.mouse.wheel(0, 500); await h.wait(900); await h.p.mouse.wheel(0, 500); await h.wait(900);
    },
  });
  await b.close();
})();
