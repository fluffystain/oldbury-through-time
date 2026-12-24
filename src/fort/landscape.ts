/** The hill beyond the gate: terrain in tiles with two levels of detail, and woods in two levels of detail. */
import * as THREE from 'three';
import type { Materials } from '../world/Materials';
import { GROUND, inField, Terrain, trackDistance } from '../world/Terrain';
import { clamp, EV, fbm, LAYER, rng, stoneShape, vnoise } from '../world/util';
import type { Vegetation } from '../world/Vegetation';
import { BOUNDS, EDGE, OUTLINE, POND, segDist, toSite, toWorld, XZ } from './geo';
import { bankAt, ditchAt, inFort, signedDistance } from './heights';

export const TILE = 95;
const key = (i: number, j: number) => `${i},${j}`;
const centre = (i: number, j: number): XZ => [-95 + (i + 0.5) * TILE, -95 + (j + 0.5) * TILE];
const isCore = (i: number, j: number) => (i === 0 || i === 1) && (j === 0 || j === 1);

let TILES: [number, number][] | null = null;
/** tiles within a short distance of the fort */
export function tiles(): [number, number][] {
  if (TILES) return TILES; TILES = [];
  for (let i = -10; i <= 16; i++) for (let j = -7; j <= 19; j++) {
    if (isCore(i, j)) continue; const [x, z] = centre(i, j), [X, Z] = toWorld(x, z);
    const near = X > BOUNDS.x0 - 80 && X < BOUNDS.x1 + 80 && Z > BOUNDS.z0 - 80 && Z < BOUNDS.z1 + 80 && (inFort(X, Z) || OUTLINE.some((a, k) => segDist(X, Z, a, OUTLINE[(k + 1) % OUTLINE.length])[0] < 260));
    if (near) TILES.push([i, j]);
  }
  return TILES;
}
const lin = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

interface Tree { x: number; z: number; y: number; s: number; r: number; k: number }
interface Tile { x: number; z: number; coarse: THREE.Mesh; fine: THREE.Mesh | null; trees: Tree[]; tiny: THREE.Group; near: THREE.Group | null }

export interface Landscape { group: THREE.Group; blocked(x: number, z: number): boolean; update(x: number, z: number, budget: number): boolean; trees: number }

export function buildLandscape(terrain: Terrain, m: Materials, veg: Vegetation, density: number, id: Terrain['era'] | 'living'): Landscape {
  const group = new THREE.Group(); group.name = 'landscape';
  const era = terrain.era, list: Tile[] = [], cells = new Map<string, Tree[]>(), leaf = veg.leafMat(id);
  const solid = (g: THREE.BufferGeometry, mat: THREE.Material) => { const q = new THREE.Mesh(g, mat); q.userData.depth = m.depthObj; q.userData.own = true; return q; };
  const M = (t: Tree) => new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y - 0.1, t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.r, 0)), new THREE.Vector3(t.s, t.s, t.s));
  const woods = (trees: Tree[], kinds: { wood: THREE.BufferGeometry; leaf: THREE.BufferGeometry }[], shadow: boolean) => {
    const g = new THREE.Group();
    kinds.forEach((K, k) => {
      const L = trees.filter((t) => t.k === k).map(M); if (!L.length) return;
      for (const [geo, mat, depth] of [[K.wood, m.inst, m.depthInst], [K.leaf, leaf, m.depthLeaf]] as [THREE.BufferGeometry, THREE.Material, THREE.Material][]) {
        const im = new THREE.InstancedMesh(geo, mat, L.length); L.forEach((q, i) => im.setMatrixAt(i, q)); im.instanceMatrix.needsUpdate = true;
        im.frustumCulled = false; if (shadow) im.userData.depth = depth; else im.userData.noShadow = true; g.add(im);
      }
    });
    return g;
  };
  // how wooded a world point is, by period
  const wood = (X: number, Z: number): number => {
    const inside = inFort(X, Z), sd = signedDistance(X, Z), patch = fbm(X * 0.011 + 3, Z * 0.011, 3), pond = Math.hypot(X - POND[0], Z - POND[1]);
    if (pond < 14 || trackDistance(X, Z) < 4) return 0;
    const bank = Math.abs(sd) < 30 ? 0.4 : 0;
    if (era === 'present') return ditchAt(X, Z) < -0.8 ? 0.15 : 0.92 + patch * 0.3 - bank * 0.3;
    if (era === '1938') return clamp((inside ? 0.3 : 0.75) + patch * 1.4) - bank * 0.4;
    if (era === '1984') return clamp((inside ? 0.6 : 0.88) + patch * 0.9) - bank * 0.3;
    if (era === 'roman') return clamp((inside ? 0.14 : 0.5) + patch * 1.3) - bank * 0.5;
    return clamp((inside ? (patch > 0.28 ? 0.3 : 0) : sd < 45 ? 0.03 : 0.66 + patch * 1.3));
  };
  let count = 0;
  for (const [i, j] of tiles()) {
    const [x, z] = centre(i, j), x0 = x - TILE / 2, z0 = z - TILE / 2;
    const [cX, cZ] = toWorld(x, z), seg = Math.abs(signedDistance(cX, cZ)) < 80 ? 26 : 10; // finer where a rampart crosses, so it reads from the air
    const coarse = solid(terrain.mesh(lin(x0, x0 + TILE, seg), lin(z0, z0 + TILE, seg), 4), m.terrain); group.add(coarse);
    const r = rng(9000 + (i + 20) * 97 + j), trees: Tree[] = [], step = 11.5 / Math.sqrt(density);
    for (let a = 0; a < TILE; a += step) for (let b = 0; b < TILE; b += step) {
      const tx = x0 + a + r() * step * 0.85, tz = z0 + b + r() * step * 0.85, [X, Z] = toWorld(tx, tz);
      if (r() > wood(X, Z)) continue;
      if (id === 'living' && (inField(tx, tz) || GROUND.yards.some(([p, q, R]) => Math.hypot(p - tx, q - tz) < R + 5))) continue;
      const young = era === 'roman' || era === '1938';
      trees.push({ x: tx, z: tz, y: terrain.surface(tx, tz), s: (young ? 0.45 : 0.68) + r() * 0.45, r: r() * 6.283, k: (r() * 4) | 0 });
    }
    count += trees.length;
    for (const t of trees) { const c = key(Math.floor(t.x / 8), Math.floor(t.z / 8)); (cells.get(c) ?? cells.set(c, []).get(c)!).push(t); }
    const tiny = woods(trees, veg.tiny, false); group.add(tiny);
    list.push({ x, z, coarse, fine: null, trees, tiny, near: null });
  }
  group.add(farGround(terrain, m));
  // sandstone on the circuit: a rough facing where the rampart is new, tumbled blocks where it has slumped
  const faced = era === 'iron-age', stone = new THREE.BufferGeometry(), sh = stoneShape(17, 0.75, 8, 0.09);
  { const n = sh.p.length / 3, col: number[] = [], mat: number[] = []; for (let k = 0; k < n; k++) { col.push(0.95, 0.92, 0.86, 0.05); mat.push(LAYER.stone, 0.8, faced ? EV.reconstruction : EV.recorded, 0); }
    stone.setAttribute('position', new THREE.Float32BufferAttribute(sh.p, 3)); stone.setAttribute('normal', new THREE.Float32BufferAttribute(sh.n, 3)); stone.setAttribute('uv', new THREE.Float32BufferAttribute(sh.uv, 2)); stone.setAttribute('tint', new THREE.Float32BufferAttribute(col, 4)); stone.setAttribute('mat', new THREE.Float32BufferAttribute(mat, 4)); stone.setIndex(sh.i); }
  const blocks = new Map<string, THREE.Matrix4[]>(), rs = rng(515);
  OUTLINE.forEach((a, e) => {
    if (EDGE[e] === 'e') return; // the eastern side is a natural slope
    const b = OUTLINE[(e + 1) % OUTLINE.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, out = inFort(a[0] + (b[0] - a[0]) / 2 + nx * 6, a[1] + (b[1] - a[1]) / 2 + nz * 6) ? -1 : 1;
    for (let d = 0; d < L; d += faced ? 0.85 : 3.2) for (let course = 0; course < (faced ? 6 : 1); course++) {
      if (!faced && rs() < 0.45) continue;
      const off = (faced ? 3.2 - course * 0.56 : (rs() - 0.3) * 7) * out, t = (d + (course % 2) * 0.4) / L, X = a[0] + (b[0] - a[0]) * t + nx * off, Z = a[1] + (b[1] - a[1]) * t + nz * off, [x, z] = toSite(X, Z);
      if (Math.max(Math.abs(x), Math.abs(z)) < 93 || Math.abs(bankAt(X, Z)) < 0.4) continue;
      const q = faced ? 1 : 0.4 + rs() * 0.7, c = key(Math.floor((x + 95) / TILE), Math.floor((z + 95) / TILE));
      (blocks.get(c) ?? blocks.set(c, []).get(c)!).push(new THREE.Matrix4().compose(new THREE.Vector3(x, terrain.surface(x, z) + (faced ? 0.12 : 0.05), z), new THREE.Quaternion().setFromEuler(new THREE.Euler((rs() - 0.5) * 0.3, -Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 4 + (rs() - 0.5) * 0.3, (rs() - 0.5) * 0.2)), new THREE.Vector3((0.9 + rs() * 0.3) * q, (0.34 + rs() * 0.1) * q, (0.55 + rs() * 0.2) * q)));
    }
  });
  for (const list_ of blocks.values()) { const im = new THREE.InstancedMesh(stone, m.inst, list_.length); list_.forEach((q, k) => im.setMatrixAt(k, q)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere?.(); im.userData.depth = m.depthInst; group.add(im); }

  return {
    group, trees: count,
    blocked(x, z) {
      const i = Math.floor(x / 8), j = Math.floor(z / 8);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (cells.get(key(i + a, j + b))?.some((t) => Math.hypot(t.x - x, t.z - z) < 0.4 * t.s + 0.15)) return true;
      return false;
    },
    /** choose levels of detail for a viewer at site x,z; builds at most `budget` fine tiles. Returns true if anything changed. */
    update(x, z, budget) {
      let changed = false;
      const order = list.map((t) => ({ t, d: Math.max(Math.abs(t.x - x), Math.abs(t.z - z)) - TILE / 2 })).sort((a, b) => a.d - b.d);
      for (const { t, d } of order) {
        const wantFine = d < 70, wantNear = d < 45;
        if (wantFine && !t.fine && budget > 0) { budget--; const x0 = t.x - TILE / 2, z0 = t.z - TILE / 2; t.fine = solid(terrain.mesh(lin(x0, x0 + TILE, 36), lin(z0, z0 + TILE, 36), 1.5), m.terrain); group.add(t.fine); changed = true; }
        if (wantNear && !t.near && budget > 0) { budget--; t.near = woods(t.trees, veg.treesFar, true); group.add(t.near); changed = true; }
        const f = wantFine && !!t.fine, n = wantNear && !!t.near;
        if (t.fine && t.fine.visible !== f) { t.fine.visible = f; changed = true; }
        if (t.coarse.visible !== !f) { t.coarse.visible = !f; changed = true; }
        if (t.near && t.near.visible !== n) { t.near.visible = n; changed = true; }
        if (t.tiny.visible !== !n) { t.tiny.visible = !n; changed = true; }
      }
      return changed;
    },
  };
}

/** everything beyond the tiles, out to the horizon, as one coarse sheet that shares the tile edges */
function farGround(terrain: Terrain, m: Materials): THREE.Mesh {
  const used = new Set(tiles().map(([i, j]) => key(i, j)));
  const axis = (lo: number, hi: number) => {
    const a: number[] = []; for (let k = lo; k <= hi; k++) a.push(-95 + k * TILE);
    for (let v = a[0], s = TILE; v > -3900;) { s *= 1.22; v -= s; a.unshift(v); }
    for (let v = a[a.length - 1], s = TILE; v < 3900;) { s *= 1.22; v += s; a.push(v); }
    return a;
  };
  const X = axis(-12, 18), Z = axis(-9, 21), pos: number[] = [], nor: number[] = [], sp: number[] = [], aux: number[] = [], idx: number[] = [];
  const h = (x: number, z: number) => terrain.surface(x, z) - 0.3;
  for (let a = 0; a < X.length - 1; a++) for (let b = 0; b < Z.length - 1; b++) {
    const i = Math.floor((X[a] + 96) / TILE), j = Math.floor((Z[b] + 96) / TILE), w = X[a + 1] - X[a], d = Z[b + 1] - Z[b];
    if (w < TILE + 1 && d < TILE + 1 && (used.has(key(i, j)) || isCore(i, j))) continue;
    const n = Math.max(w, d) < 130 ? 3 : 2, o = pos.length / 3;
    for (let q = 0; q <= n; q++) for (let p = 0; p <= n; p++) {
      const x = X[a] + (w * p) / n, z = Z[b] + (d * q) / n, y = h(x, z), e = 8, gx = (h(x + e, z) - h(x - e, z)) / (2 * e), gz = (h(x, z + e) - h(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz);
      pos.push(x, y, z); nor.push(-gx / l, 1 / l, -gz / l); sp.push(0.8, 0.45 * vnoise(x * 0.01, z * 0.01) + 0.2, 0.1, 0); aux.push(1, 0);
    }
    for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) { const k = o + q * (n + 1) + p; idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('splat', new THREE.Float32BufferAttribute(sp, 4)); g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 2)); g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  const q = new THREE.Mesh(g, m.far); q.frustumCulled = false; q.userData.own = true; return q;
}
