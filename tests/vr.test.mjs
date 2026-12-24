/* node tests/vr.test.mjs [build dir] [picture dir] : headset mode against a simulated headset. Needs a build with the real Three.js. */
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { launch, open, serve } from './harness.mjs';
const dir = path.resolve(process.argv[2] ?? 'dist'), pics = process.argv[3], mock = path.join(path.dirname(fileURLToPath(import.meta.url)), 'xr-mock.js'), s = await serve(dir), b = await launch(); let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log(`ok    ${n}`); } catch (e) { fail++; console.log(`FAIL  ${n}\n      ${String(e.message ?? e).split('\n').slice(0, 6).join('\n      ')}`); } };
const wrapped = { newContext: async (o) => { const c = await b.newContext(o); await c.addInitScript({ path: mock }); return c; } };
const { page: p, errors } = await open(wrapped, s.url, {});
const shot = async (name) => { if (pics) fs.writeFileSync(path.join(pics, `${name}.png`), Buffer.from((await p.evaluate(() => __xr.shot())).split(',')[1], 'base64')); };
/** aim at a menu button by its label and pull the trigger */
const press = (label, panel = 'menu') => p.evaluate(([label, panel]) => { const m = __vr[panel], it = m.items.find((i) => i.label === label); if (!it) throw new Error('no button ' + label); const v = m.mesh.position.clone(), local = v.clone().set(((it.x + it.w / 2) / m.px - 0.5) * m.width, (0.5 - (it.y + it.h / 2) / m.py) * m.height, 0).applyQuaternion(m.mesh.quaternion).add(m.mesh.position); __xr.click([local.x, local.y, local.z]); }, [label, panel]);
/** how much of each eye is something other than black, and how different the eyes are */
const eyes = () => p.evaluate(async () => { const im = new Image(); im.src = __xr.shot(); await im.decode(); const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 128, 64); const d = g.getImageData(0, 0, 128, 64).data; let lit = [0, 0], diff = 0; for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const a = (y * 128 + x) * 4, z = a + 256; if (d[a] + d[a + 1] + d[a + 2] > 30) lit[0]++; if (d[z] + d[z + 1] + d[z + 2] > 30) lit[1]++; diff += Math.abs(d[a] - d[z]) + Math.abs(d[a + 1] - d[z + 1]); } return { left: lit[0] / 4096, right: lit[1] / 4096, diff: diff / 4096 }; });

await t('the Enter VR button appears and starts a session with both eyes drawn', async () => {
  await p.waitForSelector('#bVr:not([hidden])'); await p.click('#bVr'); await p.waitForFunction(() => window.__xr.session?.cbs.length > 0, null, { timeout: 30000 }); await p.evaluate(() => __xr.step(4));
  const e = await eyes(); assert.ok(e.left > 0.95 && e.right > 0.95, JSON.stringify(e)); assert.ok(e.diff > 0.5, 'the eyes are identical'); assert.ok(await p.evaluate(() => __vr.active && __vr.menu.mesh.visible)); await shot('1-menu');
});
await t('pulling the trigger on a period button changes period and keeps the position', async () => {
  const before = await p.evaluate(() => __oldbury.pose()); await press('Iron Age'); await p.waitForFunction(() => __oldbury.state.era === 'iron-age' && !__oldbury.state.busy, null, { timeout: 90000 }); await p.waitForTimeout(100); await p.evaluate(() => __xr.step(3));
  const after = await p.evaluate(() => __oldbury.pose()); assert.ok(Math.hypot(after.x - before.x, after.z - before.z) < 4); const e = await eyes(); assert.ok(e.left > 0.95 && e.right > 0.95, JSON.stringify(e)); await shot('2-iron-age-menu');
});
await t('a viewpoint button moves there and closes the menu', async () => { await press('Gate'); const r = await p.evaluate(() => { __xr.step(14); return [__oldbury.state.view, __vr.menu.mesh.visible, __vr.dots.filter((d) => d.mesh.visible).length]; }); assert.deepEqual(r.slice(0, 2), ['gate', false]); assert.ok(r[2] >= 1, 'no markers'); await shot('3-gate'); });
await t('the left stick walks and the right stick turns in steps', async () => {
  const r = await p.evaluate(() => { const [l, rt] = __xr.session.inputSources, a = __oldbury.pose(); l.gamepad.axes[3] = -1; __xr.step(40); l.gamepad.axes[3] = 0; __xr.step(30); const c = __oldbury.pose(); rt.gamepad.axes[2] = 1; __xr.step(10); rt.gamepad.axes[2] = 0; __xr.step(2); return [a, c, __oldbury.pose()]; });
  assert.ok(Math.hypot(r[1].x - r[0].x, r[1].z - r[0].z) > 0.5, 'did not walk'); assert.ok(Math.abs(Math.abs(r[2].yaw - r[1].yaw) - Math.PI / 6) < 1e-6, 'turn was ' + (r[2].yaw - r[1].yaw));
});
await t('real steps in the room move the visitor', async () => { const r = await p.evaluate(() => { const a = __oldbury.pose(); __xr.head.p = [0.5, 1.6, 0]; __xr.step(1); const c = __oldbury.pose(); __xr.head.p = [0, 1.6, 0]; __xr.step(1); return [a, c]; }); assert.ok(Math.abs(Math.hypot(r[1].x - r[0].x, r[1].z - r[0].z) - 0.5) < 0.05); });
await t('pointing at a marker opens its information and a 3D model', async () => {
  await p.evaluate(() => { __oldbury.setView('gate'); __vr.align(); __xr.step(14); });
  const id = await p.evaluate(() => { const k = __vr.dots.findIndex((d) => d.mesh.visible), s = __oldbury.hot.spots[k], w = __oldbury.world; __vr.rig.updateMatrixWorld(true); const v = s.p.clone().applyQuaternion(w.site.quaternion).sub(__vr.rig.position), q = __vr.rig.quaternion.clone().invert(); v.applyQuaternion(q); __xr.click([v.x, v.y, v.z]); return s.a.id; });
  const r = await p.evaluate(() => { __xr.step(3); return [__vr.info.mesh.visible, !!__vr.object]; }); assert.deepEqual(r, [true, true], id); await shot('4-object'); await press('Close', 'info'); assert.equal(await p.evaluate(() => __vr.info.mesh.visible || !!__vr.object), false);
});
await t('the A button opens the menu; Leave VR returns to the flat page', async () => {
  await p.evaluate(() => { const g = __xr.session.inputSources[1].gamepad; g.buttons[4].pressed = true; __xr.step(2); g.buttons[4].pressed = false; __xr.step(2); }); assert.ok(await p.evaluate(() => __vr.menu.mesh.visible));
  await press('Leave VR').catch((e) => { if (!/cbs|null/.test(String(e))) throw e; }); await p.waitForTimeout(400);
  const r = await p.evaluate(() => ({ on: __vr.active, ended: __xr.ended, xr: __oldbury.world.renderer.xr.enabled, w: document.getElementById('view').width, x: __oldbury.world.m.shared.uXR.value })); assert.deepEqual(r, { on: false, ended: true, xr: false, w: 1366, x: 0 });
  await p.waitForTimeout(500); await shot('5-after');
});
await t('a trigger at the sky opens the menu without any face button', async () => {
  await p.click('#bVr'); await p.waitForFunction(() => __vr.active && __xr.session.cbs.length > 0, null, { timeout: 30000 }); await p.evaluate(() => __xr.step(3)); await press('Close menu');
  assert.equal(await p.evaluate(() => { __xr.click([0.2, 40, -8]); return __vr.menu.mesh.visible; }), true); await p.evaluate(() => __xr.session.end()); await p.waitForTimeout(300);
});
await t('no errors were logged', async () => assert.deepEqual(errors, []));
console.log(`${pass} passed, ${fail} failed`); await b.close(); s.close(); process.exit(fail ? 1 : 0);
