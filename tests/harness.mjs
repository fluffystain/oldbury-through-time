/* Shared browser harness: serves a build under a GitHub-Pages-like sub-path and opens it in Chromium. */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); let pw; for (const p of ['playwright', process.env.PLAYWRIGHT_PATH].filter(Boolean)) { try { pw = require(p); break; } catch { /* next */ } }
export const SUB = '/oldbury-through-time/';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.json': 'application/json', '.bin': 'application/octet-stream' };
export function serve(dir) { return new Promise((res) => { const s = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); if (!u.startsWith(SUB)) { r.writeHead(404); return r.end(); } const f = path.join(dir, u.slice(SUB.length) || 'index.html'); if (!f.startsWith(dir) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0, '127.0.0.1', () => res({ url: `http://127.0.0.1:${s.address().port}${SUB}`, close: () => s.close() })); }); }
export async function launch() { if (!pw) throw new Error('playwright not found: run npm install, or set PLAYWRIGHT_PATH'); return pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); }
export async function open(browser, url, { width = 1366, height = 768, quality = 'low', touch = false, hash = '', reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: reduced ? 'reduce' : 'no-preference' }), page = await ctx.newPage(), errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(String(e.stack ?? e))); page.on('requestfailed', (r) => errors.push('failed ' + r.url())); page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
  await page.addInitScript((q) => { try { localStorage.setItem('oldbury.quality', q); localStorage.setItem('oldbury.seen', '1'); } catch { /* about:blank */ } }, quality);
  await page.goto(url + hash); await page.waitForFunction(() => window.__oldbury || !document.getElementById('fallback').hidden, null, { timeout: 180000 }); return { page, errors, ctx };
}
