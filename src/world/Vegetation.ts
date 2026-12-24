import * as THREE from 'three';
import { bank, ditch, EraId, GROUND, inField, pathX, Terrain, TRENCH_1938, TRENCH_1984, EXT_1984 } from './Terrain';
import { Builder, clamp, EV, fbm, LAYER, lerp, rng, Shape, smoothNormals, V3 } from './util';
import type { Materials } from './Materials';

export interface Quality { name: 'low' | 'medium' | 'high'; trees: number; grass: number; fine: number; shadow: number; tex: number; dpr: number; leafLod: number }
export const QUALITY: Record<Quality['name'], Quality> = {
  low: { name: 'low', trees: 0.5, grass: 7000, fine: 0.5, shadow: 1024, tex: 512, dpr: 1, leafLod: 0.4 },
  medium: { name: 'medium', trees: 0.75, grass: 22000, fine: 0.36, shadow: 2048, tex: 512, dpr: 1.5, leafLod: 0.7 },
  high: { name: 'high', trees: 1, grass: 46000, fine: 0.28, shadow: 2048, tex: 1024, dpr: 2, leafLod: 1 },
};

/** tube along a polyline */
export function tube(pts: V3[], rad: number[], seg: number, seed = 0, wob = 0.12): Shape {
  const s: Shape = { p: [], n: [], uv: [], i: [] }; let len = 0;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
    let d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...d) || 1; d = [d[0] / l, d[1] / l, d[2] / l];
    const up: V3 = Math.abs(d[1]) > 0.93 ? [1, 0, 0] : [0, 1, 0];
    let u: V3 = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]]; const m = Math.hypot(...u) || 1; u = [u[0] / m, u[1] / m, u[2] / m];
    const v: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    if (k) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]);
    for (let q = 0; q <= seg; q++) {
      const t = (q / seg) * Math.PI * 2, r = rad[k] * (1 + fbm(Math.cos(t) * 1.4 + seed, Math.sin(t) * 1.4 + len * 0.5, 2) * wob), c = Math.cos(t) * r, e = Math.sin(t) * r;
      s.p.push(pts[k][0] + u[0] * c + v[0] * e, pts[k][1] + u[1] * c + v[1] * e, pts[k][2] + u[2] * c + v[2] * e);
      s.uv.push((q / seg) * Math.max(1, Math.round(rad[0] * 5)), len * 0.75);
    }
  }
  const w = seg + 1;
  for (let k = 0; k < pts.length - 1; k++) for (let q = 0; q < seg; q++) { const a = k * w + q; s.i.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  smoothNormals(s);
  for (let k = 0; k < pts.length; k++) for (let c = 0; c < 3; c++) { const a = k * w * 3 + c, b = a + seg * 3, m = s.n[a] + s.n[b]; s.n[a] = s.n[b] = m; }
  return s;
}

/** Collects alpha-tested leaf quads. quad: which quarter of the atlas (0 leaf, 1 fern, 2 scrub, 3 dry). */
class Cards {
  p: number[] = []; n: number[] = []; uv: number[] = []; l: number[] = []; i: number[] = [];
  add(c: V3, u: V3, v: V3, nrm: V3, quad: number, ao: number, sway: number, root = false) {
    const b = this.p.length / 3, U = quad === 1 || quad === 3 ? 0.5 : 0, V = quad > 1 ? 0.5 : 0, e = 0.004;
    for (const [a, d] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      const y = root ? (1 - d) : -d;
      this.p.push(c[0] + u[0] * a + v[0] * y, c[1] + u[1] * a + v[1] * y, c[2] + u[2] * a + v[2] * y); this.n.push(...nrm);
      this.uv.push(U + (a > 0 ? 0.5 - e : e), V + (d > 0 ? 0.5 - e : e)); this.l.push(ao, root ? (d > 0 ? 0 : sway) : sway);
    }
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('leaf', new THREE.Float32BufferAttribute(this.l, 2)); g.setIndex(new THREE.Uint32BufferAttribute(this.i, 1));
    return g;
  }
}
const rdir = (r: () => number): V3 => { const z = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - z * z); return [q * Math.cos(a), z, q * Math.sin(a)]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

interface Tree { wood: THREE.BufferGeometry; leaf: THREE.BufferGeometry }
/** Broadleaf tree grown by recursive branching. Woodland form: long clean trunk, high crown. */
function growTree(seed: number, H: number, spread: number, forkAt: number, lod: number, cards: number, leafSize = 0): Tree {
  const r = rng(seed), B = new Builder(), tips: V3[] = [], bark = { layer: LAYER.bark, gloss: 0.02, ev: EV.none, tint: [0.78, 0.76, 0.73] as V3 };
  const grow = (p: V3, d: V3, len: number, rad: number, depth: number) => {
    const n = depth === 0 ? 9 : 5, pts: V3[] = [p], rr = [depth === 0 ? rad * 1.65 : rad]; let c = p, dir = d;
    for (let k = 1; k <= n; k++) {
      const t = k / n, j = depth === 0 ? 0.07 : 0.24, w = rdir(r); dir = norm([dir[0] + w[0] * j, dir[1] + w[1] * j * 0.6 + (depth ? 0.07 : 0.03), dir[2] + w[2] * j]);
      c = [c[0] + (dir[0] * len) / n, c[1] + (dir[1] * len) / n, c[2] + (dir[2] * len) / n]; pts.push(c); rr.push(rad * lerp(1, depth === 0 ? 0.42 : 0.3, t) * (depth === 0 && k === 1 ? 1.12 : 1));
      if (depth > 0 && k >= 2) tips.push(c);
      const f = depth === 0 ? forkAt : 0.3;
      if (t > f && depth < 3 && (lod || depth < 2)) for (let q = 0; q < (depth === 0 ? 2 : 1); q++) {
        const a = r() * 6.283, o = norm(cross(dir, [Math.cos(a), 0.2, Math.sin(a)])), tilt = depth === 0 ? lerp(1.15, 0.5, (t - f) / (1 - f)) : 0.85;
        const b = norm([dir[0] * Math.cos(tilt) + o[0] * Math.sin(tilt), dir[1] * Math.cos(tilt) + o[1] * Math.sin(tilt) + 0.16, dir[2] * Math.cos(tilt) + o[2] * Math.sin(tilt)]);
        grow(c, b, (depth === 0 ? spread * lerp(1, 0.55, t) : len * 0.58) * lerp(0.8, 1.2, r()), rr[k] * 0.55, depth + 1);
      }
    }
    if (rad > 0.012) B.add(tube(pts, rr, depth === 0 ? (lod ? 11 : 6) : depth === 1 ? 6 : 3, seed + depth, depth === 0 ? 0.2 : 0.1), null, bark);
  };
  grow([0, -0.35, 0], [0.03, 1, 0.02], H * 0.88, H * 0.0165 + 0.03, 0);
  const cc: V3 = [0, H * 0.72, 0], C = new Cards();
  for (let k = 0; k < cards; k++) {
    const t = tips[(r() * tips.length) | 0], o = rdir(r), q = r() * 0.55, p: V3 = [t[0] + o[0] * q, t[1] + o[1] * q, t[2] + o[2] * q];
    const out = norm([p[0] - cc[0], (p[1] - cc[1]) * 1.3, p[2] - cc[2]]), dist = Math.hypot((p[0] - cc[0]) / spread, (p[1] - cc[1]) / (H * 0.33), (p[2] - cc[2]) / spread);
    const f = norm([o[0] * 0.8 + out[0] * 0.5, o[1] * 0.8 + 0.45, o[2] * 0.8 + out[2] * 0.5]), u = norm(cross(f, rdir(r))), v = cross(f, u), s = (leafSize || (lod ? 0.52 : 1.0)) * lerp(0.7, 1.25, r());
    C.add(p, mul(u, s), mul(v, s), norm([out[0] + f[0] * 0.35, out[1] + 0.35 + f[1] * 0.3, out[2] + f[2] * 0.35]), 0, clamp(0.35 + dist * 0.55, 0.35, 1), clamp(p[1] / H));
  }
  return { wood: B.geometry(), leaf: C.geometry() };
}
function bushGeo(seed: number): THREE.BufferGeometry { // leafy scrub: hazel, bramble
  const r = rng(seed), C = new Cards();
  for (let k = 0; k < 110; k++) {
    const d = rdir(r), q = Math.pow(r(), 0.4), p: V3 = [d[0] * q * 0.95, 0.62 + d[1] * q * 0.72, d[2] * q * 0.95], f = norm([d[0] + r() - 0.5, d[1] + 0.4, d[2] + r() - 0.5]), u = norm(cross(f, rdir(r))), s = lerp(0.2, 0.36, r());
    C.add(p, mul(u, s), mul(cross(f, u), s), norm([d[0], d[1] + 0.5, d[2]]), 0, clamp(0.3 + q * 0.7 * (0.6 + p[1] * 0.4)), clamp(p[1]));
  }
  return C.geometry();
}
function sprigGeo(seed: number): THREE.BufferGeometry { // gorse or broom: many small upright sprigs in a mound
  const r = rng(seed), C = new Cards();
  for (let k = 0; k < 74; k++) {
    const a = r() * 6.283, q = Math.sqrt(r()) * 0.72, y = (1 - q * q * 1.5) * 0.5 * r(), lean = q * 0.9 + (r() - 0.5) * 0.5, d: V3 = [Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean)], s = lerp(0.2, 0.36, r()), b = r() * 6.283, u = norm(cross(d, [Math.cos(b), 0, Math.sin(b)]));
    C.add([Math.cos(a) * q, Math.max(-0.05, y), Math.sin(a) * q], mul(u, s * 0.85), mul(d, s), norm([d[0] * 1.3, 0.8, d[2] * 1.3]), 2, clamp(0.35 + y * 1.1 + r() * 0.3, 0.3, 1), 0.5, true);
  }
  return C.geometry();
}
function fernGeo(seed: number): THREE.BufferGeometry {
  const r = rng(seed), C = new Cards(), n = 9;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.283 + r() * 0.5, L = lerp(0.65, 1, r()), dx = Math.cos(a), dz = Math.sin(a), sd: V3 = [-dz, 0, dx], w = 0.2 * L;
    // three bent quads per frond, sharing the fern quarter of the atlas (base at v=.5, tip at v=0)
    let p: V3 = [dx * 0.03, 0, dz * 0.03], el = lerp(1.15, 0.8, r());
    for (let q = 0; q < 4; q++) {
      const st = L / 4, n0: V3 = [p[0] + dx * Math.cos(el) * st, p[1] + Math.sin(el) * st, p[2] + dz * Math.cos(el) * st], b = C.p.length / 3, nn = norm([-dx * Math.sin(el) * 0.6, Math.max(0.35, Math.cos(el)), -dz * Math.sin(el) * 0.6]);
      for (const [c, t] of [[p, q / 4], [n0, (q + 1) / 4]] as [V3, number][]) for (const s of [-1, 1]) {
        C.p.push(c[0] + sd[0] * w * s, c[1] - Math.abs(s) * 0.02, c[2] + sd[2] * w * s); C.n.push(...nn); C.uv.push(0.75 + s * 0.215, 0.5 - t * 0.495); C.l.push(lerp(0.5, 1, t), t * 0.4);
      }
      C.i.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); p = n0; el -= 0.42;
    }
  }
  return C.geometry();
}
function leafLitterGeo(): THREE.BufferGeometry { // a few raised dry leaves
  const r = rng(5), C = new Cards();
  for (let k = 0; k < 5; k++) { const a = r() * 6.283, s = 0.11 + r() * 0.06, u: V3 = [Math.cos(a) * s, (r() - 0.5) * 0.05, Math.sin(a) * s], v: V3 = [-Math.sin(a) * s, (r() - 0.5) * 0.05, Math.cos(a) * s]; C.add([(r() - 0.5) * 0.6, 0.03 + r() * 0.02, (r() - 0.5) * 0.6], u, v, [0, 1, 0], 3, 0.9, 0); }
  return C.geometry();
}

interface TreeSpot { x: number; z: number; s: number; r: number; k: number }
export interface VegResult { group: THREE.Group; trunks: [number, number, number][] }

export class Vegetation {
  private trees: Tree[]; treesFar: Tree[]; private bushes: THREE.BufferGeometry[]; private scrub: THREE.BufferGeometry[]; private fern: THREE.BufferGeometry[]; private litter = leafLitterGeo();
  grassMesh: THREE.InstancedMesh; tiny: Tree[];
  constructor(private m: Materials, private q: Quality) {
    const n = Math.round(1900 * q.leafLod);
    this.trees = [growTree(11, 17, 5.4, 0.42, 1, n), growTree(23, 14.5, 4.8, 0.34, 1, n), growTree(37, 19, 5.2, 0.5, 1, n), growTree(51, 9.5, 5.0, 0.2, 1, n)];
    this.treesFar = [growTree(11, 17, 5.4, 0.42, 0, 330), growTree(23, 14.5, 4.8, 0.34, 0, 300), growTree(37, 19, 5.2, 0.5, 0, 330), growTree(51, 9.5, 5.0, 0.2, 0, 280)];
    this.bushes = [bushGeo(3), bushGeo(8)]; this.scrub = [sprigGeo(4), sprigGeo(9)]; this.fern = [fernGeo(2), fernGeo(6)];
    this.tiny = [growTree(11, 17, 5.4, 0.42, 0, 16, 3.1), growTree(23, 14.5, 4.8, 0.34, 0, 14, 2.8), growTree(37, 19, 5.2, 0.5, 0, 16, 3.1), growTree(51, 9.5, 5.0, 0.2, 0, 13, 2.9)]
      .map((t) => ({ leaf: t.leaf, wood: tube([[0, -0.3, 0], [0.05, 8, 0]], [0.3, 0.12], 4) })).map((t) => { const B = new Builder(); B.add(t.wood, null, { layer: LAYER.bark, tint: [0.7, 0.68, 0.64] }); return { leaf: t.leaf, wood: B.geometry() }; });
    this.grassMesh = this.makeGrass(q.grass);
  }
  private makeGrass(n: number): THREE.InstancedMesh {
    const g = new THREE.BufferGeometry(), p: number[] = [], uv: number[] = [], i: number[] = [], r = rng(77);
    for (let b = 0; b < 7; b++) { // blades of one tuft: 5 vertices each
      const a = r() * 6.283, R = 0.02 + 0.11 * r(), x = Math.cos(a) * R, z = Math.sin(a) * R, w = 0.0085, h = 0.6 + 0.4 * r(), c = Math.cos(a * 3), s = Math.sin(a * 3), o = p.length / 3, sp = 0.13;
      p.push(x - c * w, 0, z - s * w, x + c * w, 0, z + s * w, x - c * w * 0.8 + x * sp * 3, h * 0.55, z - s * w * 0.8 + z * sp * 3, x + c * w * 0.8 + x * sp * 3, h * 0.55, z + s * w * 0.8 + z * sp * 3, x * (1 + sp * 11), h, z * (1 + sp * 11));
      uv.push(0, 0, 1, 0, 0, 0.5, 1, 0.5, 0.5, 1); i.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
    }
    const side = Math.ceil(Math.sqrt(n)), span = Math.min(44, side * 0.205), cell = span / side, sd = new Float32Array(side * side * 3);
    for (let a = 0; a < side; a++) for (let b = 0; b < side; b++) sd.set([(a - side / 2) * cell, (b - side / 2) * cell, r()], (a * side + b) * 3);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(sd, 3)); g.setIndex(i);
    this.m.grass.uniforms.uSpan.value = span;
    const mesh = new THREE.InstancedMesh(g, this.m.grass, side * side); mesh.frustumCulled = false; mesh.userData.noShadow = true;
    return mesh;
  }
  private put(group: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, depth: THREE.Material | null, ms: THREE.Matrix4[]) {
    if (!ms.length) return;
    const im = new THREE.InstancedMesh(geo, mat, ms.length); ms.forEach((q, k) => im.setMatrixAt(k, q)); im.instanceMatrix.needsUpdate = true; im.frustumCulled = false;
    if (depth) im.userData.depth = depth; else im.userData.noShadow = true;
    group.add(im);
  }

  /** the same leaf colouring for the gateway trees and for the woods beyond */
  leafMat(era: EraId): THREE.Material { const t = TINT[era]; return this.m.leaf(`tree-${era}`, t[0], t[1], era === 'iron-age' || era === 'roman' || era === 'living' ? EV.hypothesis : EV.none); }

  build(id: EraId, ter: Terrain): VegResult {
    const era = ter.era, g = new THREE.Group(), r = rng(ERA_SEED[id === 'living' ? 'iron-age' : id]), m = this.m, spots: TreeSpot[] = [], trunks: [number, number, number][] = [];
    const clear = (x: number, z: number, d: number) => {
      if (ter.living && (inField(x, z) || GROUND.yards.some(([a, b, R]) => Math.hypot(a - x, b - z) < R + d * 0.5))) return false;
      if (Math.abs(x - pathX(z)) < d) return false;
      for (const [vx, vz, R] of [[-1.7, -26, 5], [0.3, -8.6, 4], [1.6, 19.5, 5]]) if (Math.hypot(x - vx, z - vz) < R) return false;
      if (era === '1938' && x > TRENCH_1938.x0 - 2.5 && x < TRENCH_1938.x1 + 3 && z > -17 && z < 10) return false;
      if (era === '1984' && ((x > TRENCH_1984.x0 - 3 && x < TRENCH_1984.x1 + 3 && z > -19 && z < 11) || (x > EXT_1984.x0 - 2 && x < EXT_1984.x1 + 2 && z < -14))) return false;
      return Math.hypot(x + 7.5, z + 15.5) > 3;
    };
    const scatter = (n: number, gap: number, ok: (x: number, z: number, d: number) => number, size: [number, number], kinds: number[]) => {
      let tries = 0, c = 0; const N = Math.round(n * this.q.trees);
      while (c < N && tries++ < n * 60) {
        const a = r() * 6.283, d = 4 + 88 * Math.sqrt(r()), x = Math.cos(a) * d, z = Math.sin(a) * d;
        if (r() > ok(x, z, d) || !clear(x, z, 2.1) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < gap)) continue;
        spots.push({ x, z, s: lerp(size[0], size[1], r()), r: r() * 6.283, k: kinds[(r() * kinds.length) | 0] }); c++;
      }
    };
    const glade = (x: number, z: number) => z > 8 && z < 31 && Math.abs(x) < 19;
    if (era === 'present') {
      for (const [x, z, s, k] of [[-5.2, -21, 1.05, 0], [9.6, -20.5, 1.1, 1], [-4.9, -1.2, 0.95, 1], [5.6, 0.6, 1, 2], [-10.5, -11, 1, 2], [13, -9, 0.9, 0], [6.2, 33, 1.1, 0], [-3.4, 36, 1, 2]]) spots.push({ x, z, s, r: r() * 6, k });
      scatter(215, 3.1, (x, z) => (glade(x, z) ? 0 : Math.abs(ditch(x, z, era)) > 0.5 ? 0.25 : 1), [0.7, 1.15], [0, 1, 2, 2, 0]);
    } else if (era === 'iron-age') scatter(80, 4, (x, z, d) => (z < 0 && z > -50 && Math.abs(x) < 50 ? 0 : d > 62 ? 1 : 0.02), [0.7, 1.1], [3, 1, 3]);
    else if (era === 'roman') scatter(95, 4, (x, z, d) => (d > 60 ? 1 : d > 26 ? 0.12 : 0.015), [0.45, 1.05], [3, 1, 3, 0]);
    else if (era === '1938') {
      for (const [x, z, s, k] of [[-9.5, -23, 1, 3], [-17, 3, 1.05, 3], [-14, 14, 0.95, 1]]) spots.push({ x, z, s, r: r() * 6, k });
      scatter(105, 3.8, (x, z, d) => (z < -14 && x > -14 ? 0 : x < -13 ? 0.8 : d > 46 ? 0.8 : 0.04), [0.6, 1.05], [0, 1, 3, 3]);
    } else {
      for (const [x, z, s, k] of [[-9.5, -23, 1.15, 3], [-17, 3, 1.15, 3], [-14, 14, 1.1, 1], [10.5, 11.5, 0.8, 1]]) spots.push({ x, z, s, r: r() * 6, k });
      scatter(150, 3.6, (x, z, d) => (z < -14 && x > -9 && d < 52 ? 0.05 : x < -9 ? 1 : d > 34 ? 0.9 : 0.18), [0.55, 1.05], [0, 1, 2, 3]);
    }
    const mt = (x: number, z: number, s: number, a: number, dy = 0, sy = s) => new THREE.Matrix4().compose(new THREE.Vector3(x, ter.surface(x, z) + dy, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a, 0)), new THREE.Vector3(s, sy, s));
    const lm = this.leafMat(id);
    for (let k = 0; k < 4; k++) for (const near of [true, false]) {
      const L = spots.filter((s) => s.k === k && (Math.hypot(s.x, s.z + 3) < 44) === near).map((s) => mt(s.x, s.z, s.s, s.r)), T = near ? this.trees[k] : this.treesFar[k];
      this.put(g, T.wood, m.inst, m.depthInst, L); this.put(g, T.leaf, lm, m.depthLeaf, L);
    }
    spots.forEach((s) => trunks.push([s.x, s.z, 0.45 * s.s + 0.2]));

    const place = (n: number, ok: (x: number, z: number) => number, size: [number, number], d = 1.5, R = 42) => {
      const o: THREE.Matrix4[] = []; let t = 0; const N = Math.round(n * (0.4 + 0.6 * this.q.trees));
      while (o.length < N && t++ < n * 40) {
        const x = (r() * 2 - 1) * R, z = (r() * 2 - 1) * R - 3; if (r() > ok(x, z) || !clear(x, z, d) || ter.isDug(x, z) || ter.nearDig(x, z)) continue;
        const s = lerp(size[0], size[1], r()); o.push(mt(x, z, s, r() * 6.283, -0.03, s * lerp(0.8, 1.15, r())));
      }
      return o;
    };
    const two = (geo: THREE.BufferGeometry[], mat: THREE.Material, L: THREE.Matrix4[], depth = true) => geo.forEach((q, k) => this.put(g, q, mat, depth ? m.depthLeaf : null, L.filter((_, i) => i % geo.length === k)));
    const cl = (x: number, z: number, k: number, a: number) => (fbm(x * 0.09 + k, z * 0.09, 2) > a ? 1 : 0.06);
    if (era === 'present') {
      two(this.fern, m.leaf('fern-p', [0.6, 0.56, 0.5], 0.4, EV.none), [...place(330, (x, z) => (glade(x, z) ? 0.02 : cl(x, z, 3, -0.05)), [0.7, 1.25], 1.4), mt(1.2, -21.6, 1.25, 1), mt(2.1, -20.7, 1.05, 3)]);
      two(this.bushes, m.leaf('bush-p', [0.62, 0.62, 0.58], 0.35, EV.none), place(34, (x, z) => (glade(x, z) || Math.hypot(x, z) < 9 ? 0 : 0.8), [0.7, 1.5], 3));
      two([this.litter], m.leaf('dry', [1, 0.92, 0.85], 0, EV.none), place(1500, (x, z) => (Math.abs(ter.surface(x + 0.4, z) - ter.surface(x - 0.4, z)) + Math.abs(ter.surface(x, z + 0.4) - ter.surface(x, z - 0.4)) > 0.14 ? 0 : glade(x, z) ? 0.25 : 1), [0.6, 1], 0.25, 30), false);
    } else if (era === 'iron-age') {
      two(this.scrub, m.leaf('scrub-i', [0.85, 0.8, 0.82], 0.3, EV.hypothesis), [...place(46, (x, z) => (Math.abs(bank(x, z, era)) > 0.2 || Math.abs(x) < 6 ? 0 : z > 6 ? 0.25 : 0.8), [0.8, 1.5], 3), mt(1.9, -20.4, 1.2, 1), mt(2.9, -19.6, 0.9, 2)]);
      two(this.fern, m.leaf('fern-i', [1.15, 0.95, 0.65], 0.5, EV.hypothesis), place(60, (x, z) => (z < -14 ? cl(x, z, 6, 0.1) : 0), [0.6, 1], 2));
    } else if (era === 'roman') {
      two(this.scrub, m.leaf('scrub-r', [0.82, 0.8, 0.8], 0.15, EV.hypothesis), [...place(190, (x, z) => cl(x, z, 11, 0) * (Math.abs(x) < 3 ? 0 : 1), [0.6, 1.65], 2), mt(2.2, -20.6, 1.4, 1), mt(6.5, 9, 1.4, 2), mt(-5.5, 8.4, 1.2, 4), mt(-3.7, -13.2, 1.1, 2)]);
      two(this.bushes, m.leaf('bush-r', [0.62, 0.66, 0.6], 0.2, EV.hypothesis), place(44, (x, z) => cl(x, z, 21, 0.1) * (Math.abs(x) < 5 ? 0 : 1), [0.6, 1.5], 3.5));
      two(this.fern, m.leaf('fern-r', [1.1, 0.95, 0.65], 0.5, EV.hypothesis), place(150, (x, z) => cl(x, z, 31, 0.08), [0.6, 1.1], 1.8));
    } else {
      const e8 = era === '1984';
      two(this.fern, m.leaf(`fern-${era}`, [0.75, 0.64, 0.5], 0.6, EV.none), place(e8 ? 190 : 230, (x, z) => (x < -4 || z > 9 || e8 ? cl(x, z, 41, 0) : 0.03), [0.6, 1.2], 2));
      two(this.bushes, m.leaf(`bush-${era}`, [0.62, 0.68, 0.62], 0.2, EV.none), place(e8 ? 64 : 48, (x, z) => (Math.hypot(x, z) < 8 || (z < -12 && Math.abs(x) < 9) ? 0 : e8 ? 0.7 : x < -7 ? 0.9 : 0.12), [0.8, 1.8], 3.4));
    }
    return { group: g, trunks };
  }
}
const ERA_SEED: Record<EraId, number> = { present: 101, 'iron-age': 202, roman: 303, '1938': 404, '1984': 505, living: 202 };
const TINT: Record<EraId, [V3, number]> = { present: [[0.92, 0.84, 0.72], 0.45], 'iron-age': [[0.72, 0.78, 0.74], 0.14], roman: [[0.74, 0.78, 0.72], 0.2], '1938': [[0.7, 0.76, 0.7], 0.18], '1984': [[0.78, 0.82, 0.74], 0.25], living: [[0.74, 0.8, 0.72], 0.16] };
