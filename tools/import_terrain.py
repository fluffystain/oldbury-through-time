"""Turn an Environment Agency DTM tile (GeoTIFF or ESRI ASCII, EPSG:27700, heights in mODN) into the app's heightmap.

  python3 tools/import_terrain.py TILE [TILE ...] --gate E N [--bearing 45] [--step 0.5] [--licence "..."]

--gate is the surveyed British National Grid position of the gate centre. There is no default on purpose:
the published TQ 58165 56303 is the centre of the whole monument. Writes public/assets/common/terrain.f32
and switches src/data/terrain.json to "dem". Refuses NoData gaps instead of inventing ground."""
import argparse, json, math, os, sys
import numpy as np
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); HALF = 96.0

def read(path):
    """-> array (north row first), west edge, north edge, cell size"""
    if path.lower().endswith(('.asc', '.txt')):
        h = {}
        with open(path) as f:
            for _ in range(6):
                k, v = f.readline().split(); h[k.lower()] = float(v)
            a = np.loadtxt(f, dtype=np.float64, ndmin=2)
        c = h['cellsize']; w = h.get('xllcorner', h.get('xllcenter', 0) - c / 2); s = h.get('yllcorner', h.get('yllcenter', 0) - c / 2)
        a[a == h.get('nodata_value', -9999)] = np.nan; return a, w, s + a.shape[0] * c, c
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None; im = Image.open(path); t = im.tag_v2
    if 33550 not in t or 33922 not in t: sys.exit(f'{path}: no georeferencing tags')
    sx, sy = t[33550][:2]; i, j, _, x, y, _ = t[33922][:6]
    if abs(sx - sy) > 1e-9: sys.exit(f'{path}: cells are not square')
    a = np.array(im, dtype=np.float64); nd = float(str(t.get(42113, '-9999')).strip('\x00 ') or -9999); a[a == nd] = np.nan; a[a < -500] = np.nan
    return a, x - i * sx, y + j * sy, sx

def sample(tiles, E, N):
    out = np.full(E.shape, np.nan)
    for a, w, n, c in tiles:
        u = (E - w) / c - .5; v = (n - N) / c - .5; ok = np.isnan(out) & (u > -.5) & (v > -.5) & (u < a.shape[1] - .5) & (v < a.shape[0] - .5)
        u0 = np.clip(np.floor(u).astype(int), 0, a.shape[1] - 2); v0 = np.clip(np.floor(v).astype(int), 0, a.shape[0] - 2); fu = np.clip(u - u0, 0, 1); fv = np.clip(v - v0, 0, 1)
        z = (a[v0, u0] * (1 - fu) + a[v0, u0 + 1] * fu) * (1 - fv) + (a[v0 + 1, u0] * (1 - fu) + a[v0 + 1, u0 + 1] * fu) * fv
        out[ok] = z[ok]
    return out

def main():
    p = argparse.ArgumentParser(); p.add_argument('tiles', nargs='+'); p.add_argument('--gate', nargs=2, type=float, required=True, metavar=('E', 'N')); p.add_argument('--bearing', type=float, default=45); p.add_argument('--step', type=float, default=.5)
    p.add_argument('--licence', default='Open Government Licence v3.0 (check the dataset page)'); p.add_argument('--root', default=ROOT); a = p.parse_args()
    if not (0 < a.gate[0] < 700000 and 0 < a.gate[1] < 1300000): sys.exit('--gate is not a British National Grid coordinate')
    if tuple(a.gate) == (558165.0, 156303.0): sys.exit('That is the whole-monument centre, not the gate. Use a surveyed gate position.')
    tiles = [read(t) for t in a.tiles]; n = int(round(2 * HALF / a.step)) + 1; ax = -HALF + np.arange(n) * a.step; x, z = np.meshgrid(ax, ax); b = math.radians(a.bearing)
    # site -z is outward along `bearing`; site +x is 90 degrees clockwise from it
    E = a.gate[0] - z * math.sin(b) + x * math.cos(b); N = a.gate[1] - z * math.cos(b) - x * math.sin(b); h = sample(tiles, E, N)
    if np.isnan(h).any(): sys.exit(f'{int(np.isnan(h).sum())} of {h.size} points have no data: add neighbouring tiles')
    base = float(h[n // 2, n // 2]); os.makedirs(os.path.join(a.root, 'public/assets/common'), exist_ok=True); (h - base).astype('<f4').tofile(os.path.join(a.root, 'public/assets/common/terrain.f32'))
    f = os.path.join(a.root, 'src/data/terrain.json'); m = json.load(open(f)); m.update(source='dem', label=f'Surveyed ground from {", ".join(os.path.basename(t) for t in a.tiles)}', heightmap=dict(file='assets/common/terrain.f32', nx=n, nz=n, x0=-HALF, z0=-HALF, step=a.step), outwardBearingDeg=a.bearing, gateOriginBNG=dict(easting=a.gate[0], northing=a.gate[1], heightODN=round(base, 3)), licence=a.licence, sourceResolution=[t[3] for t in tiles])
    json.dump(m, open(f, 'w'), indent=2, ensure_ascii=False); print(f'wrote {n} x {n} heights, gate at {base:.2f} mODN, range {np.min(h) - base:.2f} to {np.max(h) - base:.2f} m')
if __name__ == '__main__': main()
