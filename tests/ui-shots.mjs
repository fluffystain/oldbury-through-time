/* node tests/ui-shots.mjs <build> <out> : full-page stills of the interface, for visual review */
import fs from 'node:fs'; import path from 'node:path'; import { launch, open, serve } from './harness.mjs';
const [dir, out, only = ''] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true }); const s = await serve(path.resolve(dir)), b = await launch();
const jobs = {
  desk: { hash: '#iron-age-gate', q: 'medium', steps: [['a', (o) => { o.frame(0.05); }], ['evidence', (o) => { document.getElementById('bEvidence').click(); o.frame(1); o.frame(1); }], ['inspect', (o) => { o.open('iron-age-pottery'); o.frame(0.01); }]] },
  phone: { hash: '#present-exterior', q: 'low', width: 390, height: 844, touch: true, steps: [['a', (o) => { o.frame(0.05); }], ['list', (o) => { document.getElementById('bList').click(); o.frame(0.01); }], ['inspect', (o) => { o.open('present-rampart'); o.frame(0.01); }], ['map', (o) => { o.close(); document.getElementById('bMap').click(); o.frame(0.01); }]] },
};
for (const [n, j] of Object.entries(jobs)) { if (only && only !== n) continue; const { page, errors } = await open(b, s.url, { ...j, quality: j.q }); await page.evaluate(() => { __oldbury.stop(); __oldbury.state.calm = true; document.getElementById('load').hidden = true; });
  for (const [k, f] of j.steps) { await page.evaluate(`(${f})(__oldbury)`); await page.evaluate((f) => { requestAnimationFrame(() => __oldbury.frame(0.001)); }); await page.screenshot({ path: path.join(out, `${n}-${k}.png`), timeout: 120000 }); } if (errors.length) console.log(n, errors.slice(0, 5)); }
await b.close(); s.close();
