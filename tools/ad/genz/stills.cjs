// Renders the Gen Z ad's stills: the app's own painter (src/recolor.js), as Preview.jsx calls it, one suit state each,
// saved as 1024x1536 cut-outs (transparent backdrop) in genz/st/. Needs the dev server (npm run dev, port 5173).
const { chromium } = require('playwright'); const fs = require('fs');
const OUT = __dirname + '/st'; const URL = process.argv[2] || 'http://localhost:5173/';
const FAB = ['grey', 'charcoal', 'navy', 'midnight', 'black', 'brown', 'tan', 'olive', 'forest', 'burgundy', 'ivory',
  'grey-pin', 'navy-pin', 'navy-chalk', 'navy-check', 'glen', 'herringbone'];
const S = []; // [name, overrides, side, jacketOn, person]
const add = (n, o, side = 'front', jk = true, who = 'original') => S.push([n, o, side, jk, who]);
for (const f of FAB) add('f_' + f, { fabric: f });
const J = { fabric: 'charcoal' };
add('j_s1', { ...J, style: 'single', buttons: '1', lapel: 'notch', lapelWidth: 'standard' });
add('j_s2p', { ...J, style: 'single', buttons: '2', lapel: 'peak', lapelWidth: 'wide' });
add('j_s3', { ...J, style: 'single', buttons: '3', lapel: 'notch', lapelWidth: 'slim' });
add('j_d4', { ...J, style: 'double', buttons: '4', lapel: 'peak', lapelWidth: 'standard' });
add('j_d6', { ...J, style: 'double', buttons: '6', lapel: 'peak', lapelWidth: 'wide' });
for (const b of ['match', 'horn', 'lighthorn', 'black', 'pearl', 'gold', 'silver'])
  add('b_' + b, { fabric: 'midnight', style: 'double', buttons: '6', lapel: 'peak', buttonFinish: b, tie: 'silver' });
for (const [sh, t] of [['sky', 'navy'], ['pink', 'burgundy'], ['white', 'gold'], ['lavender', 'plum'], ['mint', 'green'], ['butter', 'brown'], ['ecru', 'rust'], ['blue', 'royal']])
  add(`t_${sh}_${t}`, { fabric: 'charcoal', shirt: sh, tie: t });
for (const v of ['none', 'centre', 'side']) add('v_' + v, { fabric: 'navy', vent: v }, 'back', true);
const T = { fabric: 'charcoal', tie: 'navy', shirt: 'sky' };
add('tr_slim', { ...T, fit: 'slim' }, 'front', false);
add('tr_pleat', { ...T, pleats: 'single' }, 'front', false);
add('tr_cuff', { ...T, cuffs: 'yes' }, 'front', false);
add('tr_adj', { ...T, waistband: 'adjusters' }, 'front', false);
add('tr_flap', { ...T, backPockets: 'flap' }, 'back', false);
add('tr_adjback', { ...T, waistband: 'adjusters' }, 'back', false);
const V = { fabric: 'navy', vest: 'yes', tie: 'gold', shirt: 'white' };
add('w_s5', { ...V, vestStyle: 'single', vestButtons: '5', vestLapel: 'none', vestBottom: 'pointed' }, 'front', false);
add('w_s4n', { ...V, vestStyle: 'single', vestButtons: '4', vestLapel: 'notch', vestBottom: 'pointed' }, 'front', false);
add('w_d6', { ...V, vestStyle: 'double', vestButtons: '6', vestLapel: 'peak', vestBottom: 'pointed' }, 'front', false);
add('w_own', { ...V, vestFabric: 'burgundy', vestStyle: 'single', vestButtons: '5', vestLapel: 'none' }, 'front', false);
add('w_on', { ...V, vestFabric: 'burgundy', vestStyle: 'single', vestButtons: '5', vestLapel: 'none' }, 'front', true);
add('w_back', { ...V, vestFabric: 'burgundy', lining: 'gold' }, 'back', false);
add('x_navygrey', { fabric: 'navy', trouserFabric: 'grey', tie: 'burgundy' });
add('x_brownivory', { fabric: 'brown', trouserFabric: 'ivory', tie: 'olive', shirt: 'ecru' });
add('x_blackpin', { fabric: 'black', trouserFabric: 'grey-pin', tie: 'silver' });
for (const m of ['original', 'model_b', 'model_c', 'model_d', 'model_e', 'model_f'])
  add('m_' + m, { fabric: 'navy', tie: 'gold', shirt: 'white' }, 'front', true, m);
add('m_back_c', { fabric: 'navy', vent: 'side' }, 'back', true, 'model_c');
add('hero', { fabric: 'midnight', style: 'double', buttons: '6', lapel: 'peak', buttonFinish: 'gold', shirt: 'white', tie: 'black' });
add('hero2', { fabric: 'navy-chalk', shirt: 'sky', tie: 'burgundy' });
add('end', { fabric: 'black', shirt: 'white', tie: 'black', buttonFinish: 'black' });

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(URL); await p.waitForTimeout(1500);
  for (const s of S) {
    const url = await p.evaluate(async ([name, over, side, jk, who]) => {
      const R = await import('/src/recolor.js'); const C = await import('/src/config.js'); const Vw = await import('/src/views.js');
      const Va = await import('/src/variants.js'); const P = await import('/src/people.js');
      const config = { ...C.defaultConfig(), ...over };
      const { variant } = Va.resolveVariant(config);
      const pic = Vw.pictureFor(config, variant.key, side, jk);
      const [data, person] = await Promise.all([pic.load(), P.loadPerson(who, side)]);
      const F = (k) => C.findValue(k, config[k]);
      const lo = F('lining'); const lining = lo.color ? lo : { ...lo, color: lo.chip };
      const c = document.createElement('canvas');
      R.paint(c, data, F('fabric'), pic.lining ? lining : F('tie'), C.trouserCloth(config), person, person && P.fitFor(pic.fitKey), F('shirt'), F('buttonFinish'), C.vestCloth(config));
      return [variant.key, pic.key, c.toDataURL()];
    }, s);
    fs.writeFileSync(`${OUT}/${s[0]}.png`, Buffer.from(url[2].split(',')[1], 'base64'));
    console.log(s[0], url[0], url[1]);
  }
  console.log('errors', errs); await b.close();
})();
