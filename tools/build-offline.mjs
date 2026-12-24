/* Bundle without Vite. --three=standin (default) | npm | cdn | file (THREE_PATH). Output: --out=<dir>. Used for offline tests and the preview page. */
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=')[1];
const require = createRequire(import.meta.url); let esbuild; for (const p of ['esbuild', process.env.ESBUILD_PATH].filter(Boolean)) { try { esbuild = require(p); break; } catch { /* next */ } } if (!esbuild) throw new Error('esbuild not found: run npm install or set ESBUILD_PATH');
const mode = arg('three', 'standin'), out = path.resolve(root, arg('out', 'dist-offline')), stand = path.join(root, 'tests/standin/three.ts'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
const names = [...fs.readFileSync(stand, 'utf8').matchAll(/export (?:const|class) ([\s\S]*?)(?:;| \{| extends)/g)].flatMap((m) => m[1].split(',').map((s) => s.trim().split(/[ :=]/)[0])).filter((n) => /^[A-Z]/.test(n));
const hasPrivate = !process.argv.includes('--public') && fs.existsSync(path.join(root, 'public/private/manifest.json'));
const plugin = { name: 'three', setup(b) { if (mode === 'npm') return;
  if (mode === 'file') { b.onResolve({ filter: /^three$/ }, () => ({ path: path.resolve(process.env.THREE_PATH) })); return; }
  b.onResolve({ filter: /^three$/ }, () => (mode === 'standin' ? { path: stand } : { path: 'three', namespace: 'cdn' }));
  // Preview page only: the real library from the CDN, with the small stand-in kept as a fallback if it cannot load.
  b.onLoad({ filter: /.*/, namespace: 'cdn' }, () => ({ loader: 'js', resolveDir: root, contents: `let M, forced = false; try { forced = sessionStorage.getItem('oldbury.renderer') === 'builtin'; } catch {}
globalThis.__oldburyRetry = () => { try { sessionStorage.setItem('oldbury.renderer', 'builtin'); location.reload(); return true; } catch { return false; } };
try { if (forced) throw new Error('built-in renderer requested'); M = await import(${JSON.stringify(CDN)}); } catch (e) { console.warn('Three.js could not load from the CDN; using the built-in fallback renderer.', e); M = await import('./tests/standin/three.ts'); }\n${names.map((n) => `export const ${n} = M.${n};`).join('\n')}` })); } };
const r = await esbuild.build({ absWorkingDir: root, entryPoints: { app: 'src/main.ts' }, bundle: true, format: 'esm', splitting: true, target: 'es2022', outdir: out, minify: arg('minify', '0') === '1', external: ['https://*'], define: { 'import.meta.env.BASE_URL': '"./"', __HAS_PRIVATE__: String(hasPrivate) }, plugins: [plugin], logLevel: 'warning', metafile: true });
fs.cpSync(path.join(root, 'public'), out, { recursive: true, filter: (s) => hasPrivate || !s.startsWith(path.join(root, 'public/private')) });
fs.copyFileSync(path.join(root, 'src/style.css'), path.join(out, 'app.css'));
fs.writeFileSync(path.join(out, 'index.html'), fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('/src/style.css', './app.css').replace('/src/main.ts', './app.js'));
console.log(mode, Object.entries(r.metafile.outputs).map(([k, v]) => `${path.basename(k)} ${(v.bytes / 1024) | 0}K`).join(', '));
