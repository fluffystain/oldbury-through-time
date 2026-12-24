/* node tests/look.mjs <dist> <out> '<js>'... : open once, run each snippet in the page, screenshot after each. */
import { serve, launch, open } from './harness.mjs'; import path from 'node:path';
const [dist, out, ...steps] = process.argv.slice(2), s = await serve(path.resolve(dist)), b = await launch();
const { page, errors } = await open(b, s.url, { width: +(process.env.W ?? 1100), height: +(process.env.H ?? 700), quality: process.env.Q ?? 'low', touch: !!process.env.TOUCH, reduced: true });
await page.evaluate(() => window.__oldbury?.stop()); let n = 0;
for (const js of steps) {
  const t = Date.now();
  try { const r = await page.evaluate(`(async () => { const o = window.__oldbury; ${js}; })()`); if (r !== undefined) console.log(JSON.stringify(r)); } catch (e) { console.log('STEP FAILED', String(e).slice(0, 600)); }
  await page.screenshot({ path: `${out}-${n++}.jpg`, type: 'jpeg', quality: 80, timeout: 120000 }); console.log('step', n - 1, ((Date.now() - t) / 1000).toFixed(1) + 's');
}
console.log('errors:', errors.slice(0, 6).map((e) => e.slice(0, 900))); await b.close(); s.close();
