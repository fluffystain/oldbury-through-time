# Oldbury Through Time

A walkable 3D reconstruction of Oldbury hillfort, near Ightham in Kent, with a detailed north-east gateway. Six periods (Iron Age, Roman, 1938, 1984, Present, and a Living Iron Age interpretation) share one model of the ground. Objects can be picked out, turned in 3D and checked against their sources.

- **Whole hillfort:** open **Map** to travel to seven places, or walk, jog and use **Aerial view**.
- **Living Iron Age:** roundhouses you can enter, villagers at work, cattle, sheep and pigs. It is an interpretation, not a finding.
- **1984:** with the private files in place, two excavators dig beside the gate and 18 pictures are hidden around the site.

**This is an illustration, not a survey.** The ground is hand-built, not lidar. See [Limitations](#limitations).

## Run it

Needs Node 20 or later.

```bash
npm install        # the first time; this also writes package-lock.json, which you should commit
npm run dev        # http://localhost:5173
npm run build      # dist/
npm run preview    # serves dist/
npm test           # content checks
npx playwright install chromium && npm run test:browser   # acceptance tests against dist/
```

Once `package-lock.json` is committed, use `npm ci` in place of `npm install`. The lockfile is missing because this project was built where packages could not be downloaded.

## The private files (likenesses and photographs)

These are kept out of Git on purpose. To build a copy that has them:

```bash
python3 -I tools/prepare_private.py <unzipped character pack> <photo list.json>   # writes public/private/
npm run dev
```

A build made from the repository alone (including the GitHub Pages one) has no likenesses or photographs, and the 1984 view says so. Do not publish `public/private/`, or a `dist/` built with it, without permission from the people shown and the owners of the pictures.

## Put it on GitHub Pages

Open the repository's **Settings > Pages** and set **Source** to **GitHub Actions**, then run the workflow from the **Actions** tab. Until then the deploy step fails, but the build and test steps still run. After that, each push to `main` tests, builds and deploys. The build uses relative paths, so it works at `https://<you>.github.io/<repo>/` without editing.

## Controls

| | Mouse and keyboard | Touch |
|---|---|---|
| Look | Drag | Drag |
| Walk | W A S D or arrow keys; double-click the ground | Thumb pad, or tap the ground |
| Turn | Q and E, or left and right arrows | Drag |
| Period | 1 to 6 | Bottom row |
| Jog, aerial view | Shift; F, then R and C to rise and sink | Jog, Aerial view buttons |
| Viewpoint | 8, 9, 0 | Row above it |
| Inspect | Click a marker or object, or use Objects | Tap |
| Evidence | V | Evidence button |
| Close | Escape | Close button |

## Headset (Meta Quest and other WebXR headsets)

Open the site in the headset's browser and select **Enter VR**. The button only appears where an immersive session can start. Stand or sit; the floor is your floor.

| Do this | With |
|---|---|
| Walk | Left stick, or real steps |
| Turn in 30° steps | Right stick (turns the object while one is open) |
| Press a button, open a marker, jump to a spot | Point and pull the trigger (or pinch with hand tracking) |
| Menu: periods, viewpoints, evidence colours, leave VR | A, B, X or Y, or trigger while pointing at the sky |

Detail is set to Low on headsets unless you choose otherwise in Settings. With hands only there are no sticks, so move by pinching at the ground or with the **Jump to** buttons. The period photo looks and the site map are not in the headset menu.

Add `#1938-gate`, `#iron-age-exterior` and so on to the address to link to one view.

## What is sourced and what is invented

| From published reports | Invented or inferred |
|---|---|
| Gate-post sockets 14 ft apart, north-western one larger (1938) | Everything above ground at the gate |
| Bank of sand and rubble with a stone face; raft and rear kerb (1984) | Original height, neatness and length of the wall |
| Ditch 3 m in front of the revetment, cut 2.4 m to a flat bed (1984) | Ditch width and outer edge |
| 1984 trench 3 × 24 m, 11.5 m south of the 1938 section | Where both trenches sit relative to the gate |
| Bank surviving 1.2 m (1938 section) and 2.7 m (1984) | The slope between them |
| Finds: pottery, quern, 40+ slingstones, Roman sherds | The shape and position of every object shown |
| | All trees, scrub, paths, spoil heaps, kit and distant hills |

[docs/evidence-register.md](docs/evidence-register.md) has the detail. In the app, **Evidence** tints each surface by class, with patterns as well as colours.

## Limitations

- **Terrain:** Environment Agency lidar has not been used. [docs/terrain-import.md](docs/terrain-import.md) explains how to add it.
- **Plans:** the 1939 and 1984 drawings have not been georeferenced, so trench positions are approximate.
- **Sources:** the 1939 report and the 1984 interim were read as extracted web text. The figures, plates and the full 1986 paper were not studied. Check numbers against the originals before citing them.
- **Testing:** see [docs/testing.md](docs/testing.md). Local runs used a stand-in for Three.js; GitHub Actions tests the real library.
- **Speed:** frame rate has not been measured on a real graphics card or phone. Detail drops automatically when frames are slow.

## Layout

`src/fort` whole-hillfort plan, heights and terrain tiles. `src/living` the imagined settlement. `src/people` rig, excavators and pictures. `src/world` terrain, eras, camera, light, materials, vegetation and structures. `src/interaction` input, hotspots, inspector. `src/ui` interface. `src/data` all text, viewpoints and evidence classes. `tools` texture generator, terrain import, offline build. `tests` checks and stand-in.

Oldbury hillfort is a Scheduled Monument (1007458). Do not dig, detect or remove anything there.
