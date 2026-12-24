import * as THREE from 'three';
import { clamp, EV, fbm, lerp, smin, smooth, vnoise } from './util';
import { lineDist, OLD_ROAD, toWorld, TRACKS } from '../fort/geo';
import { bankAt, ditchAt, inFort, ramparts } from '../fort/heights';

export type BaseEra = 'iron-age' | 'roman' | '1938' | '1984' | 'present';
export type EraId = BaseEra | 'living';
export const ERA_IDS: EraId[] = ['iron-age', 'roman', '1938', '1984', 'present', 'living'];
/** how much taller the banks and deeper the ditches of the whole circuit are than today */
export const SCALE: Record<BaseEra, [number, number]> = { 'iron-age': [1.5, 1.5], roman: [1.25, 1.2], '1938': [1, 1], '1984': [1, 1], present: [1, 1] };
/** 0 inside the detailed gate model, 1 where the whole-fort ground takes over (site metres) */
export const outerness = (x: number, z: number) => smooth(62, 92, Math.max(Math.abs(x), Math.abs(z)));
/** paths worn across the interior (world metres): distance to the nearest */
export const trackDistance = (X: number, Z: number) => Math.min(lineDist(X, Z, OLD_ROAD), ...TRACKS.map((t) => lineDist(X, Z, t)));
/** places where the living interpretation has trodden earth or fields: filled in by the settlement layout */
export const GROUND = { yards: [] as [number, number, number][], fields: [] as [number, number, number, number, number][] };
export function inField(x: number, z: number): boolean { return GROUND.fields.some(([a, b, w, d, t]) => { const c = Math.cos(t), s = Math.sin(t), u = (x - a) * c - (z - b) * s, v = (x - a) * s + (z - b) * c; return Math.abs(u) < w / 2 && Math.abs(v) < d / 2; }); }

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
  readonly era: BaseEra; readonly living: boolean;
  /** the living interpretation stands on exactly the same earthworks as the conservative Iron Age */
  constructor(id: EraId) { this.living = id === 'living'; this.era = id === 'living' ? 'iron-age' : id; }

  private outer(x: number, z: number): number {
    const [X, Z] = toWorld(x, z), [kb, kd] = SCALE[this.era];
    return ramparts(X, Z, kb, kd) - 0.18 * (1 - smooth(0.5, 2.6, trackDistance(X, Z))) * (inFort(X, Z) ? 1 : 0) + fbm(x * 0.35, z * 0.35, 3) * 0.08;
  }

  /** ground before any trench was dug */
  surface(x: number, z: number): number {
    const k = outerness(x, z); if (k >= 1) return this.outer(x, z);
    const h = this.local(x, z); return k > 0 ? lerp(h, this.outer(x, z), k) : h;
  }
  private local(x: number, z: number): number {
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
    const k = outerness(x, z), [g, l, s, r] = k < 1 ? this.localSplat(x, z, slope) : [0, 0, 0, 0];
    let out: [number, number, number, number] = [g, l, s, r];
    if (k > 0) { const o = this.outerSplat(x, z, slope); out = [lerp(g, o[0], k), lerp(l, o[1], k), lerp(s, o[2], k), lerp(r, o[3], k)]; }
    if (this.living) out = this.trodden(x, z, out);
    return out;
  }
  private trodden(x: number, z: number, [g, l, s, r]: [number, number, number, number]): [number, number, number, number] {
    let y = 0; for (const [a, b, R] of GROUND.yards) y = Math.max(y, 1 - smooth(R * 0.6, R, Math.hypot(x - a, z - b) + fbm(x * 0.6, z * 0.6, 2) * 1.6));
    if (inField(x, z)) return [0.05, 0, 1.2, 0];
    return [g * (1 - y * 0.9), l * (1 - y), s + y * 1.3, r];
  }
  private outerSplat(x: number, z: number, slope: number): [number, number, number, number] {
    const [X, Z] = toWorld(x, z), E = this.era, inside = inFort(X, Z), n = fbm(X * 0.05 + 5, Z * 0.05, 3), steep = smooth(0.5, 1.0, slope);
    const work = bankAt(X, Z) - ditchAt(X, Z), path = inside ? 1 - smooth(0.7, 2.4, trackDistance(X, Z) + fbm(x * 0.9, z * 0.9, 2) * 0.6) : 0;
    let g = 1, l = 0, s = path * 1.7, r = steep * 0.5;
    if (E === 'present') { l = 0.9 + n * 0.5; g = 0.45 - n * 0.4; }
    else if (E === '1938' || E === '1984') { l = 0.4 + n * 0.5; g = 0.75 - n * 0.3; }
    else if (E === 'roman') { s += smooth(0.2, 0.6, n) * 0.6; l = 0.15; }
    else { s += smooth(0.15, 0.55, n) * 0.5 + smooth(0.6, 2.2, work) * 1.3; g -= smooth(0.6, 2.2, work) * 0.6; r += smooth(0.8, 2.4, ditchAt(X, Z) * -1) * 0.25; }
    s += steep * 0.9; g -= steep * 0.5;
    return [clamp(g), clamp(l), clamp(s), clamp(r)];
  }
  private localSplat(x: number, z: number, slope: number): [number, number, number, number] {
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

  build(fine: number): { geometry: THREE.BufferGeometry } {
    const xs: number[] = [], zs: number[] = [];
    if (this.era === '1938') { const c = CLEAR_1938, t = TRENCH_1938; xs.push(c.x0, c.x1, t.x0, t.x1); zs.push(c.z0, c.z1, t.z0, t.z1); }
    if (this.era === '1984') { const t = TRENCH_1984, u = EXT_1984; xs.push(t.x0, t.x1, u.x0, u.x1); zs.push(t.z0, t.z1, u.z0); }
    if (this.era === 'iron-age' || this.era === 'roman') { xs.push(-GATE.half, GATE.half); zs.push(GATE.revetZ); }
    return { geometry: this.mesh(this.axis(95, xs, fine, -24, 24), this.axis(95, zs, fine, -30, 24)) };
  }

  /** ground mesh on any grid of site coordinates; skirt>0 hangs an edge that hides joins between levels of detail */
  mesh(X: number[], Z: number[], skirt = 0): THREE.BufferGeometry {
    const nx = X.length, nz = Z.length;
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
    let P = pos, N = nor, S = sp, A = ax, I = idx;
    if (skirt > 0) {
      const edge: number[] = [];
      for (let i = 0; i < nx - 1; i++) edge.push(i); for (let j = 0; j < nz - 1; j++) edge.push(j * nx + nx - 1);
      for (let i = nx - 1; i > 0; i--) edge.push((nz - 1) * nx + i); for (let j = nz - 1; j > 0; j--) edge.push(j * nx);
      const n = nx * nz, grow = (a: Float32Array, s: number) => { const b = new Float32Array((n + edge.length) * s); b.set(a); edge.forEach((v, e) => b.set(a.subarray(v * s, v * s + s), (n + e) * s)); return b; };
      P = grow(pos, 3); N = grow(nor, 3); S = grow(sp, 4); A = grow(ax, 2); I = new Uint32Array(idx.length + edge.length * 6); I.set(idx);
      edge.forEach((v, e) => { P[(n + e) * 3 + 1] -= skirt; const f = (e + 1) % edge.length, w = edge[f]; I.set([v, w, n + e, w, n + f, n + e], idx.length + e * 6); });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('splat', new THREE.BufferAttribute(S, 4)); g.setAttribute('aux', new THREE.BufferAttribute(A, 2));
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere();
    return g;
  }

  evidenceAt(x: number, z: number): number {
    if (this.isDug(x, z)) return EV.modern;
    const [X, Z] = toWorld(x, z), k = outerness(x, z);
    const on = (k < 0.5 ? Math.abs(bank(x, z, this.era)) + Math.abs(ditch(x, z, this.era)) : Math.abs(bankAt(X, Z)) + Math.abs(ditchAt(X, Z))) > 0.28;
    if (this.living && inField(x, z)) return EV.hypothesis;
    if (!on) return EV.none;
    return this.era === 'iron-age' ? EV.reconstruction : this.era === 'roman' ? EV.hypothesis : EV.recorded;
  }

  /** height + grass field read by the grass vertex shader: height, density, blade length, dryness.
   *  A generator, so that a new patch round the visitor can be worked out over several frames. */
  *fieldRows(box: [number, number, number, number], n: number): Generator<void, THREE.DataTexture> {
    const d = new Float32Array(n * n * 4), [x0, z0, w, h] = box, E = this.era;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = x0 + (i / (n - 1)) * w, z = z0 + (j / (n - 1)) * h, H = this.height(x, z);
        const sl = Math.hypot(this.height(x + 0.2, z) - H, this.height(x, z + 0.2) - H) / 0.2;
        const s = this.splat(x, z, Math.min(2, sl)), patch = fbm(x * 0.13, z * 0.13 + 30, 3), k = (j * n + i) * 4;
        let dens = clamp(s[0] * 1.15 - s[1] * 0.75 - s[2] * 0.75 - s[3]) * (sl > 1.7 ? 0 : 1), len = 0.2 + patch * 0.1, dry = 0.42 + patch * 0.5;
        const bk = outerness(x, z) < 1 ? bank(x, z, E) : 0;
        if (E === 'iron-age') { if (z < -12) len = 0.17 + patch * 0.2; if (z > 7) len = 0.11 + patch * 0.06; if (bk > 0.4) { len = 0.24; dry = 0.62; } }
        if (E === 'roman') { len = 0.22 + patch * 0.2; dry = 0.5 + patch * 0.4; }
        if (E === 'present') { len = 0.13 + patch * 0.07; dry = 0.22; dens *= z > 9 ? 1 : 0.75; }
        if (E === '1938') { len = 0.17 + patch * 0.14; dry = 0.6; }
        if (E === '1984') { len = 0.21 + patch * 0.16; dry = 0.46; }
        if (this.isDug(x, z) || this.nearDig(x, z) || this.covered(x, z) || (this.living && inField(x, z))) dens = 0;
        d.set([H, dens, Math.max(0.05, len), clamp(dry, 0.05, 0.95)], k);
      }
      if (j % 6 === 5) yield;
    }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    return t;
  }
  field(box: [number, number, number, number], n: number): THREE.DataTexture { const g = this.fieldRows(box, n); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
}
export const FIELD_SIZE = 60, FIELD_N = 210;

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
