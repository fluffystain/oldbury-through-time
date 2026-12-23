# Replacing the ground with surveyed terrain

1. Download the 1 m DTM tile or tiles covering the gate from the [Environment Agency composite DTM](https://environment.data.gov.uk/dataset/13787b9a-26a4-4775-8523-806d13af58fc). Use GeoTIFF or ASCII, British National Grid, heights above Ordnance Datum Newlyn. Keep the originals in `downloads/`, which git ignores.
2. Get a surveyed position for the centre of the north-east gate. TQ 58165 56303 is the centre of the whole monument, and the tool refuses it.
3. Run:

   ```bash
   python3 tools/import_terrain.py downloads/TILE.tif --gate EASTING NORTHING --bearing 45 --licence "OGL v3.0, Environment Agency 2026"
   ```

   Needs numpy and Pillow. `--bearing` is the direction looking out through the gate, in degrees from grid north.
4. Change the "not lidar" wording in `index.html`, `src/data/eras.json` and `README.md`, then rebuild and walk through all fifteen views.

The present-day scene then shows the survey exactly. Older periods use the survey with our model of today's bank and ditch taken out and that period's put in, so check the join. The 192 × 192 m square is centred on the gate.

**Axes.** Y up, metres. Inside the model, +x runs south-east along the bank and -z runs outward. For a bearing b: E = E0 - z sin b + x cos b, N = N0 - z cos b - x sin b.

`python3 tests/terrain_import_test.py` checks placement, rotation, gaps and the guards on an invented surface. No real tile has been run through it.
