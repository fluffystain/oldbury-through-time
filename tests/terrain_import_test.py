"""python3 tests/terrain_import_test.py : checks grid placement, rotation, NoData and guards using an invented plane."""
import json, os, shutil, subprocess, sys, tempfile
import numpy as np
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); d = tempfile.mkdtemp(); os.makedirs(d + '/src/data'); shutil.copy(root + '/src/data/terrain.json', d + '/src/data')
W, S, n = 500000, 200000, 400
def tile(name, hole=False):
    e = W + .5 + np.arange(n); no = S + n - .5 - np.arange(n); a = 100 + (e[None] - 500200) * .1 + (no[:, None] - 200200) * .02
    if hole: a[180:190, 180:190] = -9999
    with open(f'{d}/{name}', 'w') as f: f.write(f'ncols {n}\nnrows {n}\nxllcorner {W}\nyllcorner {S}\ncellsize 1\nNODATA_value -9999\n'); np.savetxt(f, a, fmt='%.4f')
    return f'{d}/{name}'
run = lambda *a: subprocess.run([sys.executable, root + '/tools/import_terrain.py', *a, '--root', d], capture_output=True, text=True)
r = run(tile('a.asc'), '--gate', '500200', '200200'); assert r.returncode == 0, r.stderr
m = json.load(open(d + '/src/data/terrain.json')); h = np.fromfile(d + '/public/assets/common/terrain.f32', '<f4').reshape(m['heightmap']['nz'], -1); c = h.shape[0] // 2; q = 2 ** -.5
at = lambda x, z: h[c + int(z / .5), c + int(x / .5)]
assert abs(m['gateOriginBNG']['heightODN'] - 100) < 1e-3
assert abs(at(0, -10) - (10 * q * .1 + 10 * q * .02)) < 1e-3   # outward is north-east
assert abs(at(10, 0) - (10 * q * .1 - 10 * q * .02)) < 1e-3    # +x is south-east
assert run(tile('b.asc', True), '--gate', '500200', '200200').returncode != 0  # gap refused
assert run(d + '/a.asc', '--gate', '558165', '156303').returncode != 0         # monument centre refused
assert run(d + '/a.asc', '--gate', '500050', '200200').returncode != 0         # off the tile
shutil.rmtree(d); print('terrain import: ok')
