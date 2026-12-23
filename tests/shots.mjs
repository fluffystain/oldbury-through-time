/* node tests/shots.mjs <build dir> <out dir> [quality] [era-view,...] [WxH] : stills of any scene, for visual review */
import fs from 'node:fs'; import path from 'node:path'; import { launch, open, serve } from './harness.mjs';
const [dir, out, quality = 'high', list = '', size = '1366x768', extra = ''] = process.argv.slice(2), [width, height] = size.split('x').map(Number); fs.mkdirSync(out, { recursive: true });
const all = ['iron-age', 'roman', '1938', '1984', 'present'].flatMap((e) => ['exterior', 'gate', 'interior'].map((v) => `${e}-${v}`)), want = list ? list.split(',') : all;
const s = await serve(path.resolve(dir)), b = await launch(), { page, errors } = await open(b, s.url, { width, height, quality, hash: '#' + want[0], touch: width < 500 });
await page.evaluate(() => { const o = __oldbury; o.stop(); o.state.calm = true; document.getElementById('load').hidden = true; });
for (const w of want) {
  const m = w.match(/^(.*)-(exterior|gate|interior)$/), t0 = Date.now();
  const st = await page.evaluate(async ([e, v, x]) => { const o = __oldbury; await o.setEra(e); o.setView(v); if (x) await (0, eval)(`(async()=>{const o=__oldbury;${x}})()`); o.frame(0.016); const r = o.world.renderer; return { tri: r.info.render.triangles, ms: Math.round(o.world.current.buildMs), err: r.gl?.getError(), pose: o.pose() }; }, [m[1], m[2], extra]);
  await page.evaluate(() => { const c = document.getElementById('view'); __oldbury.frame(0.001); const g = document.createElement('canvas'); g.width = c.width; g.height = c.height; g.getContext('2d').drawImage(c, 0, 0); window.__shot = g.toDataURL('image/jpeg', 0.9); });
  fs.writeFileSync(path.join(out, w + '.jpg'), Buffer.from((await page.evaluate(() => window.__shot)).split(',')[1], 'base64')); console.log(w, JSON.stringify(st), Date.now() - t0 + 'ms');
}
if (errors.length) console.log('ERRORS', errors.slice(0, 6)); await b.close(); s.close();
