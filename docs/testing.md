# Testing

## Whole hillfort, living Iron Age and 1984 team, 24 December 2026

Run locally in Chromium (software rendering) against Three.js r170 taken from its GitHub repository, built with `tools/build-offline.mjs --three=file`, with the private files present.

| Check | Result |
|---|---|
| `npm test` content checks | 11 passed |
| `tests/browser.test.mjs`, 1366 × 768 and 390 × 844 | 24 passed |
| `tests/vr.test.mjs`, simulated headset | 9 passed |
| TypeScript against the stand-in's types | no errors |
| `npm run build` (Vite) and `npm run typecheck` with `@types/three` | **not run**: packages could not be installed |
| Frame rate on a real graphics card, phone or headset; Safari and Firefox | **not measured** |

The sections below describe the earlier five-period version.

## What was run, 23 December 2026

Packages could not be downloaded where this was built. The app was therefore run in Chromium with `tests/standin/three.ts`, a small substitute for the parts of Three.js it uses. All lighting and surface code is the project's own GLSL, so pictures should match closely, but **those local runs are not a test of Three.js itself**. The GitHub Actions run is.

| Check | Result |
|---|---|
| `npm test` content checks | 8 passed |
| `tests/browser.test.mjs` acceptance tests, 1366 × 768 and 390 × 844, under a project sub-path | 19 passed |
| `tests/terrain_import_test.py` | passed, invented data |
| TypeScript, against the stand-in's types | no errors |
| `vite build` and the acceptance tests with real Three.js 0.170.0, on GitHub Actions (Chromium, software rendering) | build passed; 18 of 19 on the first run. The resize test did not wait long enough and was corrected. See the Actions tab for the latest run |
| Frame rate on a real graphics card or phone; Safari and Firefox; screen readers | **not measured** |

## Headset mode, 24 December 2026

`tests/vr.test.mjs` drives the VR mode with a simulated headset (`tests/xr-mock.js`): two eye views, two controllers, trigger presses. Run here against Three.js r170 taken from its GitHub repository: 9 passed, and `tests/browser.test.mjs` passed against the same build. **It has not been run on a real headset**, so comfort, frame rate, text legibility and hand tracking are unmeasured.

## Run it against the real library

```bash
npm install && npm run typecheck && npm run build
npx playwright install chromium && npm run test:browser
```

## Offline tools

`npm run build:offline` bundles with the stand-in into `dist-offline/`. `--three=cdn` makes the preview page, which loads Three.js 0.170.0 from jsDelivr and falls back to the stand-in. Settings shows which renderer is in use. `tests/shots.mjs`, `tests/ui-shots.mjs` and `tests/models-shot.mjs` save stills for review.
