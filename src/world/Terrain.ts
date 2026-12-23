import * as THREE from 'three';
import { clamp, EV, fbm, lerp, smin, smooth, vnoise } from './util';

export type EraId = 'iron-age' | 'roman' | '1938' | '1984' | 'present';
export const ERA_IDS: EraId[] = ['iron-age', 'roman', '1938', '1984', 'present'];

/**
 * SITE AXES (inside the rotated site group), in metres:
 *   x  along the rampart, + to the south-east     z  - is outward (downhill), + is the interior
 * Published figures used: gate sockets 14 ft (4.27 m) apart; ditch inner face 3 m in front of the
 * revetment and cut 2.4 m to a flat bed; 1984 trench 3 x 24 m, 11.5 m south of the 1938 section;
 * bank surviving 1.2 m (1938 section) and 2.7 m (1984 section). Everything else is illustrative.
 */
export const GATE = { half: 2.45, post: 4.27 / 2, revetZ: -4, ditchZ: -7 };
export interface Trench { x0: number; x1: number; z0: number; z1: number; floor: number }
export const TRENCH_1938: Trench = { x0: 5.1, x1: 6.9, z0: -13.5, z1: 6.5, floor: 0 };
export const TRENCH_1984: Trench = { x0: 16, x1: 19, z0: -16.5, z1: 7.5, floor: 0 };
/** 1938 clearance over the gate passage: shallow, with the two sockets at its ends */
export const CLEAR_1938 = { x0: -3.1, x1: 3.1, z0: -2.6, z1: 1.2, depth: 0.42 };
export const EXT_1984: Trench = { x0: 16.9, x1: 18.1, z0: -36.5, z1: -16.5, floor: 0 };

export interface Heightmap { nx: number; nz: number; x0: number; z0: number; step: number; h: Float32Array }

export const pathX = (z: number) => (z < -9 ? Math.sin((z + 9) * 0.075) * 3.4 + (z + 9) * 0.04 : z > 6 ? Math.sin((z - 6) * 0.06) * 2.6 : 0);

let DEM: Heightmap | null = null;
/** Supply surveyed ground (see docs/terrain-import.md). It already contains today's earthwork. */
export function setDem(d: Heightmap | null) { DEM = d; }

/** The hill without any earthwork. With surveyed data: that surface minus our model of today's bank and ditch. */
export function natural(x: number, z: number): number {
  if (DEM) return sampleDem(DEM, x, z) - bank(x, z, 'present') - ditch(x, z, 'present');
  const d = Math.max(0, -z - 1.5);
  const far = Math.max(0, d - 42), out = -(0.142 * d - 0.00085 * d * d) - 0.0036 * far * far;
  const inn = z > 0 ? 0.012 * z : 0;
  return (d > 0 ? out : inn) + fbm(x * 0.045, z * 0.045, 3) * 0.75 * smooth(4, 26, Math.abs(z)) + fbm(x * 0.35, z * 0.35, 3) * 0.07 - x * 0.006;
}

function crest(x: number, era: EraId): number {
  const wob = fbm(x * 0.09, era === 'iron-age' ? 3 : 8, 2);
  if (era === 'iron-age') return 3.2 + wob * 0.18;
  if (era === 'roman') return 2.65 + wob * 0.35;
  // modern bank: lower by the 1938 section, higher by the 1984 one, as the two sections record
  const near = x < 0 ? 1.9 : lerp(1.75, 2.7, smooth(6, 16.5, x));
  return near + wob * 0.28;
}
/** height of the face wall of the bank; 0 where there is none */
export function wallTop(x: number, era: EraId): number {
  if (era === 'iron-age') return 1.62 + fbm(x * 0.3, 1, 2) * 0.12;
  if (era === 'roman') return clamp(0.85 + fbm(x * 0.28, 5, 3) * 1.5, 0, 1.45);
  return 0;
}

export function bank(x: number, z: number, era: EraId): number {
  const H = crest(x, era), ax = Math.abs(x);
  if (era === 'iron-age' || era === 'roman') {
    const face = Math.min(ax - GATE.half, z - GATE.revetZ);
    if (face <= 0 || z > 8.5) return 0;
    const W = wallTop(x, era) * (era === 'roman' ? 0.92 : 1);
    const front = W * smooth(0, era === 'roman' ? 0.5 : 0.05, face) + face * (era === 'roman' ? 0.62 : 0.66);
    const back = H * (1 - smooth(0.4, era === 'roman' ? 8 : 7, z));
    return Math.max(0, smin(smin(front, H, 0.5), back, 0.4));
  }
  const e = smooth(1.5, 6.4, ax + fbm(z * 0.3, x > 0 ? 4 : 9, 2) * 0.5);
  const f = z < -0.4 ? smooth(-6.6, -0.4, z) : 1 - smooth(-0.4, 7.4, z);
  return H * f * e;
}

export function ditch(x: number, z: number, era: EraId): number {
  const ax = Math.abs(x + 0.4), ends = smooth(3.2, era === 'iron-age' ? 4.6 : 7, ax);
  if (ends <= 0) return 0;
  const c = GATE.ditchZ - 2.6, w = z - c + fbm(x * 0.15, 2, 2) * 0.35, a = Math.abs(w);
  if (era === 'iron-age') return -2.4 * (1 - smooth(1.7, 2.75, a)) * ends;
  if (era === 'roman') return -1.75 * (1 - smooth(0.7, 3.3, a)) * ends;
  return -1.15 * (1 - smooth(0, 3.7, a)) * ends;
}

const inT = (t: Trench, x: number, z: number) => x > t.x0 && x < t.x1 && z > t.z0 && z < t.z1;

/** depth below natural to which the trenches were taken, following the ditch bed */
export function trenchFloor(x: number, z: number, t: Trench): number {
  const c = GATE.ditchZ - 2.6, d = 1 - smooth(1.7, 2.7, Math.abs(z - c));
  return natural(x, z) - 0.28 - 2.25 * d + fbm(x * 1.7 + t.x0, z * 1.7, 2) * 0.035;
}

export class Terrain {
  constructor(public era: EraId) {}

  /** ground before any trench was dug */
  surface(x: number, z: number): number {
    const E = this.era; if (DEM && E === 'present') return sampleDem(DEM, x, z); // exactly the survey, no invented detail
    let h = natural(x, z) + bank(x, z, E) + ditch(x, z, E);
    const p = Math.abs(x - pathX(z)), worn = E === 'iron-age' ? 0.24 : E === 'roman' ? 0.16 : E === 'present' ? 0.2 : 0.1;
    h -= worn * (1 - smooth(0.3, 1.7, p));
    if (E === 'iron-age' || E === 'roman') h += fbm(x * 0.8, z * 0.8, 3) * 0.05; else h += fbm(x * 0.5, z * 0.5, 3) * 0.1 * smooth(1, 4, p);
    if (E === 'roman') h += rubbleFan(x, z);
    return h;
  }
  height(x: number, z: number): number {
    if (this.era === '1938') {
      if (inT(TRENCH_1938, x, z)) return Math.min(this.surface(x, z) - 0.12, trenchFloor(x, z, TRENCH_1938));
      const c = CLEAR_1938;
      if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return this.clearFloor(x, z);
    }
    if (this.era === '1984') {
      if (inT(TRENCH_1984, x, z)) return Math.min(this.surface(x, z) - 0.12, trenchFloor(x, z, TRENCH_1984));
      if (inT(EXT_1984, x, z)) return this.surface(x, z) - 0.75 - 0.5 * smooth(-22.5, -24, z) + fbm(x * 2, z * 1.1, 2) * 0.08;
    }
    return this.surface(x, z);
  }
  private clearFloor(x: number, z: number): number {
    const c = CLEAR_1938; let h = Math.min(this.surface(x, z) - 0.05, natural(0, z) - c.depth + fbm(x * 1.3, z * 1.3, 2) * 0.05);
    for (const [sx, r, d] of [[-GATE.post, 0.42, 0.75], [GATE.post, 0.31, 0.6]]) { // north-west socket "more massive"
      const q = Math.hypot(x - sx, z + 0.7); h -= d * (1 - smooth(r * 0.78, r, q));
    }
    return h;
  }

  /** splat weights: grass, litter, soil, rock */
  splat(x: number, z: number, slope: number): [number, number, number, number] {
    const E = this.era, p = Math.abs(x - pathX(z)) + fbm(x * 0.9, z * 0.9, 3) * 0.55, n = fbm(x * 0.21 + 5, z * 0.21, 3);
    let path = 1 - smooth(0.45, E === 'present' ? 1.35 : E === 'iron-age' ? 2.1 : 1.6, p);
    if (Math.abs(z) < 5 && (E === 'iron-age')) path = Math.max(path, 1 - smooth(1.7, 2.6, Math.abs(x)));
    let g = 1, l = 0, s = path * 1.6, r = 0;
    const steep = smooth(0.55, 1.1, slope);
    if (E === 'present') { const open = smooth(9, 14, z) * (1 - smooth(27, 34, z)) * (1 - smooth(17, 25, Math.abs(x))); l = 1.15 - open * 0.95 + n * 0.45; g = 0.34 + open * 0.9 - n * 0.4; s = path * 0.9; l -= path * 0.45; }
    if (E === '1938') { l = 0.12 + smooth(0, 0.5, n) * 0.3; if (z < -17) s += 0.18; }
    if (E === '1984') l = 0.25 + smooth(-0.2, 0.5, n) * 0.5;
    if (E === 'iron-age') s += smooth(0.1, 0.55, fbm(x * 0.16, z * 0.16 + 4, 3)) * (z > 6 ? 1.1 : 0.35);
    if (E === 'roman') s += smooth(0.25, 0.6, n) * 0.6;
    s += steep * 0.9; g -= steep * 0.5;
    if ((E === 'iron-age' || E === 'roman') && ditch(x, z, E) < -0.35) { const k = E === 'iron-age' ? 1 : 0.4; r = k * smooth(-0.4, -1.4, ditch(x, z, E)) * 0.8; s += k; g -= k * 0.8; }
    if (this.isDug(x, z)) return [0, 0, 1, x > 6 && z < GATE.ditchZ && z > -13 ? 0.5 : 0.12];
    if (this.nearDig(x, z)) { s += 1; g *= 0.5; }
    return [clamp(g), clamp(l), clamp(s), clamp(r)];
  }
  isDug(x: number, z: number): boolean {
    if (this.era === '1938') { const c = CLEAR_1938; return inT(TRENCH_1938, x, z) || (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1); }
    return this.era === '1984' && (inT(TRENCH_1984, x, z) || inT(EXT_1984, x, z));
  }
  /** spoil heaps and tarpaulins: no grass pokes through */
  covered(x: number, z: number): boolean {
    const c = this.era === '1984' ? [[12.4, 6.6, 2.7], [12.2, -9.6, 2.1], [22, 2.5, 2.3]] : this.era === '1938' ? [[10.4, 5.4, 2.2], [-4.9, 6.8, 1.6], [9.7, -9.8, 1.6]] : [];
    return c.some(([a, b, r]) => Math.hypot(a - x, b - z) < r) || (this.era === '1984' && x > 2 && x < 5.6 && z > 9 && z < 11.5);
  }
  nearDig(x: number, z: number): boolean {
    const m = 0.55 + vnoise(x * 2, z * 2) * 0.5;
    return this.isDug(x + m, z) || this.isDug(x - m, z) || this.isDug(x, z + m) || this.isDug(x, z - m);
  }

  private axis(max: number, extra: number[], fine: number, core0: number, core1: number): number[] {
    const a: number[] = [];
    for (let v = core0; v <= core1 + 1e-6; v += fine) a.push(v);
    let st = fine;
    for (let v = core1; v < max; ) { st = Math.min(st * 1.12, 4); v += st; a.push(v); }
    st = fine;
    for (let v = core0; v > -max; ) { st = Math.min(st * 1.12, 4); v -= st; a.push(v); }
    const e = 0.012;
    const cut = a.filter((v) => !extra.some((q) => Math.abs(v - q) < fine * 0.4));
    for (const q of extra) cut.push(q - e, q + e);
    return cut.sort((p, q) => p - q);
  }

  build(fine: number): { geometry: THREE.BufferGeometry; field: THREE.DataTexture; box: [number, number, number, number] } {
    const xs: number[] = [], zs: number[] = [];
    if (this.era === '1938') { const c = CLEAR_1938, t = TRENCH_1938; xs.push(c.x0, c.x1, t.x0, t.x1); zs.push(c.z0, c.z1, t.z0, t.z1); }
    if (this.era === '1984') { const t = TRENCH_1984, u = EXT_1984; xs.push(t.x0, t.x1, u.x0, u.x1); zs.push(t.z0, t.z1, u.z0); }
    if (this.era === 'iron-age' || this.era === 'roman') { xs.push(-GATE.half, GATE.half); zs.push(GATE.revetZ); }
    const X = this.axis(95, xs, fine, -24, 24), Z = this.axis(95, zs, fine, -30, 24), nx = X.length, nz = Z.length;
    const pos = new Float32Array(nx * nz * 3), nor = new Float32Array(nx * nz * 3), sp = new Float32Array(nx * nz * 4), ax = new Float32Array(nx * nz * 2);
    const H = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = this.height(X[i], Z[j]);
    const at = (i: number, j: number) => H[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
      const dx = (at(i1, j) - at(i0, j)) / (X[i1] - X[i0]), dz = (at(i, j1) - at(i, j0)) / (Z[j1] - Z[j0]), l = Math.hypot(dx, 1, dz);
      pos.set([X[i], H[k], Z[j]], k * 3); nor.set([-dx / l, 1 / l, -dz / l], k * 3);
      sp.set(this.splat(X[i], Z[j], Math.min(2, Math.hypot(dx, dz))), k * 4);
      // cheap sky-visibility: how much higher the ground is around this point
      let occ = 0;
      for (const R of [3, 7]) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) occ += clamp((at(i + a * R, j + b * R) - H[k]) / Math.max(0.4, Math.abs(X[clamp(i + a * R, 0, nx - 1)] - X[i]) + Math.abs(Z[clamp(j + b * R, 0, nz - 1)] - Z[j])), 0, 1.6);
      ax[k * 2] = clamp(1 - occ * 0.13, 0.35, 1);
      ax[k * 2 + 1] = this.evidenceAt(X[i], Z[j]);
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let q = 0;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; idx.set([a, c, b, b, c, d], q); q += 6; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('splat', new THREE.BufferAttribute(sp, 4)); g.setAttribute('aux', new THREE.BufferAttribute(ax, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
    const field = this.field();
    return { geometry: g, field, box: FIELD };
  }

  evidenceAt(x: number, z: number): number {
    if (this.isDug(x, z)) return EV.modern;
    const on = Math.abs(bank(x, z, this.era)) + Math.abs(ditch(x, z, this.era)) > 0.28;
    if (!on) return EV.none;
    return this.era === 'iron-age' ? EV.reconstruction : this.era === 'roman' ? EV.hypothesis : EV.recorded;
  }

  /** height + grass field read by the grass vertex shader: height, density, blade length, dryness */
  private field(): THREE.DataTexture {
    const n = 448, d = new Float32Array(n * n * 4), [x0, z0, w, h] = FIELD, E = this.era;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + (i / (n - 1)) * w, z = z0 + (j / (n - 1)) * h, H = this.height(x, z);
      const sl = Math.hypot(this.height(x + 0.2, z) - H, this.height(x, z + 0.2) - H) / 0.2;
      const s = this.splat(x, z, Math.min(2, sl)), patch = fbm(x * 0.13, z * 0.13 + 30, 3), k = (j * n + i) * 4;
      let dens = clamp(s[0] * 1.15 - s[1] * 0.75 - s[2] * 0.75 - s[3]) * (sl > 1.7 ? 0 : 1), len = 0.2 + patch * 0.1, dry = 0.42 + patch * 0.5;
      const bk = bank(x, z, E);
      if (E === 'iron-age') { if (z < -12) len = 0.17 + patch * 0.2; if (z > 7) len = 0.11 + patch * 0.06; if (bk > 0.4) { len = 0.24; dry = 0.62; } }
      if (E === 'roman') { len = 0.22 + patch * 0.2; dry = 0.5 + patch * 0.4; }
      if (E === 'present') { len = 0.13 + patch * 0.07; dry = 0.22; dens *= z > 9 ? 1 : 0.75; }
      if (E === '1938') { len = 0.17 + patch * 0.14; dry = 0.6; }
      if (E === '1984') { len = 0.21 + patch * 0.16; dry = 0.46; }
      if (this.isDug(x, z) || this.nearDig(x, z) || this.covered(x, z)) dens = 0;
      d.set([H, dens, Math.max(0.05, len), clamp(dry, 0.05, 0.95)], k);
    }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    return t;
  }
}
export const FIELD: [number, number, number, number] = [-48, -52, 96, 96];

function rubbleFan(x: number, z: number): number {
  const ax = Math.abs(x);
  if (z < -8 || z > 7 || ax > 30) return 0;
  const end = Math.exp(-(((ax - GATE.half + 0.25) / 0.7) ** 2)) * (1 - smooth(3, 6, Math.abs(z + 0.5))), front = Math.exp(-(((z - GATE.revetZ + 0.45) / 0.75) ** 2)) * smooth(GATE.half - 0.4, GATE.half + 0.6, ax);
  return Math.max(end, front) * (0.34 + fbm(x * 0.7, z * 0.7, 2) * 0.25);
}
function sampleDem(d: Heightmap, x: number, z: number): number {
  const u = clamp((x - d.x0) / d.step, 0, d.nx - 1.001), v = clamp((z - d.z0) / d.step, 0, d.nz - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const q = (p: number, r: number) => d.h[r * d.nx + p];
  return lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b);
}

/** Large, coarse landscape beyond the model edge. Purely scenic. */
export function farGeometry(): THREE.BufferGeometry {
  const A = 128, R = 46, pos: number[] = [], nor: number[] = [], sp: number[] = [], ax: number[] = [], idx: number[] = [];
  const f = (x: number, z: number) => {
    const r = Math.hypot(x, z), near = natural(clamp(x, -95, 95), clamp(z, -95, 95)), k = smooth(80, 260, r), dir = z / r; // +1 interior
    const low = dir < 0.35 ? lerp(-46, -4, smooth(-0.35, 0.35, dir)) : -4;
    const hills = fbm(x * 0.0017 + 2, z * 0.0017, 4) * 46 + smooth(800, 2600, r) * 105 * (0.6 + 0.8 * vnoise(x * 0.0011, z * 0.0011 + 7));
    return lerp(near - 0.35, low + hills, k);
  };
  for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
    const r = 78 * Math.pow(3400 / 78, j / R), a = (i / A) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, e = r * 0.02;
    pos.push(x, f(x, z), z);
    const dx = (f(x + e, z) - f(x - e, z)) / (2 * e), dz = (f(x, z + e) - f(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz);
    nor.push(-dx / l, 1 / l, -dz / l); sp.push(1, 0, 0, 0); ax.push(1, 0);
    if (j < R && i < A) { const q = j * (A + 1) + i; idx.push(q, q + 1, q + A + 1, q + 1, q + A + 2, q + A + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('splat', new THREE.Float32BufferAttribute(sp, 4)); g.setAttribute('aux', new THREE.Float32BufferAttribute(ax, 2)); g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  return g;
}
