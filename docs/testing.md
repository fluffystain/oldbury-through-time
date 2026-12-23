# Testing

## What was run, 23 December 2026

Packages could not be downloaded where this was built. The app was therefore run in Chromium with `tests/standin/three.ts`, a small substitute for the parts of Three.js it uses. All lighting and surface code is the project's own GLSL, so pictures should match closely, but **this is not a test of Three.js itself**, nor of `vite build`.

| Check | Result |
|---|---|
| `npm test` content checks | 8 passed |
| `tests/browser.test.mjs` acceptance tests, 1366 × 768 and 390 × 844, under a project sub-path | 19 passed |
| `tests/terrain_import_test.py` | passed, invented data |
| TypeScript, against the stand-in's types | no errors |
| Real Three.js, `vite build`, GitHub workflow | **not run** |
| Frame rate on a real graphics card or phone; Safari and Firefox; screen readers | **not measured** |

## Run it against the real library

```bash
npm install && npm run typecheck && npm run build
npx playwright install chromium && npm run test:browser
```

## Offline tools

`npm run build:offline` bundles with the stand-in into `dist-offline/`. `--three=cdn` makes the preview page, which loads Three.js 0.170.0 from jsDelivr and falls back to the stand-in. Settings shows which renderer is in use. `tests/shots.mjs`, `tests/ui-shots.mjs` and `tests/models-shot.mjs` save stills for review.
