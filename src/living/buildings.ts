/** Roundhouses, stores, fences, crafts and fields of the imagined community. All of it is interpretation. */
import * as THREE from 'three';
import type { Terrain } from '../world/Terrain';
import { box, Builder, cyl, EV, fbm, flat, LAYER, lathe, rng, stoneShape, Surf, surface, V3, xf } from '../world/util';
import { BASKETS, FIELDS, GRANARIES, HEARTHS, House, HOUSES, LOOM, PENS, PITS, POTTERY, QUERN, WOODPILES, WORKBENCH } from './layout';

const E = EV.hypothesis;
const S = (layer: number, tint: V3, tri = 1.2, gloss = 0.04): Surf => ({ layer, tint, tri, gloss, ev: E });
export const DAUB = S(LAYER.soil, [2.1, 1.75, 1.25], 1.1), THATCH = S(LAYER.litter, [2.0, 1.6, 0.85], 2.2), THATCH_OLD = S(LAYER.litter, [1.35, 1.2, 0.85], 2.4);
export const POST = S(LAYER.bark, [0.85, 0.78, 0.68], 1.6), PLANK = S(LAYER.timber, [1, 0.85, 0.65], 1.4, 0.1), WATTLE = S(LAYER.bark, [1.3, 1.05, 0.75], 2.5);
export const POT = S(LAYER.plain, [0.11, 0.065, 0.045], 0, 0.22), CLAY = S(LAYER.plain, [0.3, 0.17, 0.1], 0, 0.08), STONE = S(LAYER.stone, [1, 0.98, 0.92], 1.4);
const IRON = S(LAYER.plain, [0.08, 0.075, 0.07], 0, 0.55), WOOL = S(LAYER.plain, [0.62, 0.55, 0.43], 0, 0.02), FUR = S(LAYER.plain, [0.16, 0.1, 0.07], 0, 0.02);

export type Blocker = [number, number, number];
type G = (x: number, z: number) => number;

const rod = (B: Builder, a: V3, b: V3, r: number, s: Surf, seg = 5) => {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = d.length();
  B.add(cyl(r, r * 0.85, h, seg, false), new THREE.Matrix4().compose(new THREE.Vector3(...a), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)), s);
};
export const potShape = (h: number, r: number) => lathe([[0, 0], [r * 0.6, 0.005], [r * 0.95, h * 0.3], [r, h * 0.62], [r * 0.72, h * 0.86], [r * 0.8, h], [r * 0.7, h], [r * 0.62, h * 0.86], [r * 0.85, h * 0.55], [0, h * 0.14]], 0, 6.2832, 18);
export const basket = (B: Builder, x: number, y: number, z: number, r: number, h: number) => {
  for (let k = 0; k <= 7; k++) B.add(lathe([[r * (0.72 + 0.04 * k) - 0.016, k * h / 8], [r * (0.72 + 0.04 * k) + 0.012, k * h / 8 + h / 16], [r * (0.72 + 0.04 * k) - 0.016, k * h / 8 + h / 8]], 0, 6.2832, 16), xf([x, y, z], [0, k * 0.4, 0]), k % 2 ? S(LAYER.plain, [0.36, 0.23, 0.1], 0) : S(LAYER.plain, [0.25, 0.15, 0.07], 0));
  for (let k = 0; k < 14; k++) { const a = k * 0.4488; rod(B, [x + Math.cos(a) * r * 0.7, y, z + Math.sin(a) * r * 0.7], [x + Math.cos(a) * r * 1.02, y + h * 1.06, z + Math.sin(a) * r * 1.02], 0.008, WATTLE, 4); }
};

/** cone of overlapping thatch courses, ragged at each eave */
function roof(B: Builder, x: number, y: number, z: number, R: number, H: number, seed: number) {
  const courses = 7;
  for (let k = 0; k < courses; k++) {
    const t0 = k / courses, t1 = (k + 1.35) / courses, r0 = R * (1 - t0), r1 = Math.max(0.12, R * (1 - t1));
    B.add(surface(44, 2, (u, v) => {
      const a = -u * 6.2832, rag = (fbm(Math.cos(a) * 9 + seed + k, Math.sin(a) * 9, 3)) * 0.16, r = r0 + (r1 - r0) * v + (v < 0.01 ? rag : fbm(a * 7 + k, v * 3, 2) * 0.05) + (1 - v) * 0.07;
      return [x + Math.cos(a) * r, y + H * (t0 + (Math.min(1, t1) - t0) * v) - (v < 0.01 ? Math.abs(rag) * 0.6 : 0), z + Math.sin(a) * r];
    }, R * 6, 1), null, (k + seed) % 3 ? THATCH : THATCH_OLD);
  }
  B.add(cyl(0.16, 0.05, 0.35, 8), xf([x, y + H - 0.1, z]), THATCH_OLD);
}

function house(B: Builder, q: House, ground: G, blockers: Blocker[], seed: number) {
  const r = rng(seed), y = ground(q.x, q.z), R = q.r, wallH = 1.75, half = 0.75 / R;
  const at = (a: number, rr = R): [number, number] => [q.x + Math.sin(a) * rr, q.z + Math.cos(a) * rr];
  // wall: daub between posts, leaving the doorway open
  const arc = 6.2832 - half * 2;
  for (const [off, flip] of [[0, false], [-0.16, true]] as [number, boolean][]) B.add(surface(60, 6, (u, v) => { const a = q.door + half + u * arc, rr = R + off + fbm(a * 5 + seed, v * 4, 3) * 0.05, [px, pz] = at(a, rr); return [px, ground(px, pz) - 0.1 + v * (y + wallH - ground(px, pz) + 0.1), pz]; }, R * 6, wallH, flip), null, DAUB);
  for (let k = 0; k <= Math.round(arc * R / 0.9); k++) { const a = q.door + half + (k / Math.round(arc * R / 0.9)) * arc, [px, pz] = at(a, R + 0.04); rod(B, [px, ground(px, pz) - 0.2, pz], [px, y + wallH + 0.08, pz], 0.075, POST); }
  // porch and lintel
  const [a0x, a0z] = at(q.door - half), [a1x, a1z] = at(q.door + half), [b0x, b0z] = at(q.door - half, R + 1.0), [b1x, b1z] = at(q.door + half, R + 1.0);
  for (const [px, pz] of [[a0x, a0z], [a1x, a1z], [b0x, b0z], [b1x, b1z]]) rod(B, [px, ground(px, pz) - 0.2, pz], [px, y + 2.05, pz], 0.11, POST, 7);
  rod(B, [a0x, y + 1.95, a0z], [a1x, y + 1.95, a1z], 0.09, POST); rod(B, [b0x, y + 2.0, b0z], [b1x, y + 2.0, b1z], 0.09, POST);
  const ridge: V3 = [at(q.door, R * 0.55)[0], y + 2.9, at(q.door, R * 0.55)[1]];
  for (const [px, pz, sx, sz] of [[b0x, b0z, a0x, a0z], [b1x, b1z, a1x, a1z]]) B.add(surface(6, 6, (u, v) => { const ex = sx + (px - sx) * u * 1.1, ez = sz + (pz - sz) * u * 1.1, mx = ridge[0] + (at(q.door, R + 1.15)[0] - ridge[0]) * u, mz = ridge[2] + (at(q.door, R + 1.15)[1] - ridge[2]) * u; return [ex + (mx - ex) * v, y + 1.95 + (ridge[1] - y - 1.95 - u * 0.55) * v + fbm(u * 9, v * 9, 2) * 0.05, ez + (mz - ez) * v]; }, 3, 2), null, THATCH);
  roof(B, q.x, y + wallH - 0.12, q.z, R + 0.55, R * 0.82 + 0.45, seed);
  // rafters seen from inside
  for (let k = 0; k < 18; k++) { const a = (k / 18) * 6.2832, [px, pz] = at(a, R); rod(B, [px, y + wallH - 0.14, pz], [q.x, y + wallH + R * 0.82 + 0.15, q.z], 0.04, POST, 4); }
  // walls block the walker; the doorway does not
  const n = Math.ceil((6.2832 * R) / 0.4);
  for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832, d = Math.atan2(Math.sin(a - q.door), Math.cos(a - q.door)); if (Math.abs(d) > 0.85 / R) { const [px, pz] = at(a, R - 0.05); blockers.push([px, pz, 0.3]); } }
  if (!q.enter) { const [dx, dz] = at(q.door, R); blockers.push([dx, dz, 0.8]); B.add(box(1.4, 1.6, 0.08), xf([dx, y + 0.8, dz], [0, q.door, 0]), WATTLE); return; }
  // inside: floor, hearth, sleeping platform, pots, baskets
  B.add(surface(30, 6, (u, v) => { const a = -u * 6.2832, rr = v * (R - 0.15), px = q.x + Math.cos(a) * rr, pz = q.z + Math.sin(a) * rr; return [px, ground(px, pz) + 0.035, pz]; }, 8, 4), null, S(LAYER.soil, [1.0, 0.82, 0.62], 0.9));
  hearth(B, q.x, ground(q.x, q.z) + 0.03, q.z, 0.55, seed);
  const bed = q.door + 3.1416;
  for (let k = -2; k <= 2; k++) { const a = bed + k * 0.19, [px, pz] = at(a, R - 0.65); B.add(box(0.62, 0.22, 0.95), xf([px, ground(px, pz) + 0.16, pz], [0, a, 0]), PLANK); B.add(box(0.56, 0.08, 0.86), xf([px, ground(px, pz) + 0.31, pz], [0, a + r() * 0.1, 0]), k % 2 ? FUR : WOOL); blockers.push([px, pz, 0.45]); }
  for (let k = 0; k < 4; k++) { const a = q.door + 1.3 + k * 0.22, [px, pz] = at(a, R - 0.45); B.add(potShape(0.22 + r() * 0.22, 0.12 + r() * 0.07), xf([px, ground(px, pz) + 0.03, pz]), POT); }
  for (let k = 0; k < 2; k++) { const a = q.door - 1.3 - k * 0.3, [px, pz] = at(a, R - 0.5); basket(B, px, ground(px, pz) + 0.03, pz, 0.22, 0.3); }
  for (let k = 0; k < 9; k++) { const a = q.door - 2.0 - (k % 3) * 0.05, [px, pz] = at(a, R - 0.3); rod(B, [px, y + 1.1 + (k % 3) * 0.1, pz], [px, y + 0.75, pz], 0.022, S(LAYER.plain, [0.42, 0.34, 0.12], 0), 4); }
}

export function hearth(B: Builder, x: number, y: number, z: number, R: number, seed: number) {
  const r = rng(seed + 7);
  for (let k = 0; k < 13; k++) { const a = k * 0.483; B.add(stoneShape(seed * 3 + k, 0.9, 6, 0.12), xf([x + Math.cos(a) * R, y + 0.05, z + Math.sin(a) * R], [0, a, 0], [0.22, 0.14, 0.17]), STONE); }
  B.add(cyl(R * 0.85, R * 0.6, 0.04, 16), xf([x, y, z]), S(LAYER.plain, [0.05, 0.045, 0.04], 0));
  for (let k = 0; k < 5; k++) { const a = k * 1.26 + r(); rod(B, [x + Math.cos(a) * R * 0.7, y + 0.06, z + Math.sin(a) * R * 0.7], [x, y + 0.16, z], 0.035, S(LAYER.plain, [0.07, 0.045, 0.03], 0), 5); }
  for (let k = 0; k < 12; k++) B.add(stoneShape(900 + k, 1, 5, 0.1), xf([x + (r() - 0.5) * R, y + 0.07, z + (r() - 0.5) * R], [0, r() * 6, 0], 0.07), S(LAYER.plain, k % 2 ? [1.6, 0.35, 0.03] : [0.5, 0.07, 0.01], 0));
}

function granary(B: Builder, x: number, z: number, ground: G, blockers: Blocker[], seed: number) {
  const y = ground(x, z);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) rod(B, [x + a * 0.9, ground(x + a * 0.9, z + b * 0.9) - 0.2, z + b * 0.9], [x + a * 0.9, y + 1.0, z + b * 0.9], 0.14, POST, 8);
  B.add(box(2.3, 0.14, 2.3), xf([x, y + 1.05, z]), PLANK);
  for (const [w, d, ox, oz] of [[2.2, 0.09, 0, 1.05], [2.2, 0.09, 0, -1.05], [0.09, 2.1, 1.05, 0], [0.09, 2.1, -1.05, 0]]) B.add(box(w, 1.1, d), xf([x + ox, y + 1.68, z + oz]), WATTLE);
  B.add(flat(cyl(1.75, 0.03, 1.3, 4, true, 0.05, seed, 3)), xf([x, y + 2.15, z], [0, 0.785, 0]), THATCH);
  blockers.push([x, z, 1.3]);
}
function fence(B: Builder, pts: [number, number][], ground: G, blockers: Blocker[]) {
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 0.55));
    for (let i = 0; i < n; i++) { const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; rod(B, [x, ground(x, z) - 0.15, z], [x, ground(x, z) + 1.12, z], 0.035, POST, 5); blockers.push([x, z, 0.36]); }
    for (let row = 0; row < 7; row++) for (let i = 0; i < n; i++) {
      const p = (t: number, side: number): V3 => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; return [x - ((bz - az) / L) * side, ground(x, z) + 0.16 + row * 0.135, z + ((bx - ax) / L) * side]; };
      const s = (i + row) % 2 ? 0.05 : -0.05; rod(B, p(i / n, s), p((i + 1) / n, -s), 0.022, WATTLE, 4);
    }
  }
}
function woodpile(B: Builder, x: number, z: number, a: number, ground: G, blockers: Blocker[]) {
  const c = Math.cos(a), s = Math.sin(a), y = ground(x, z);
  for (let row = 0; row < 4; row++) for (let i = 0; i < 8 - row; i++) { const off = (i - (7 - row) / 2) * 0.17; rod(B, [x + c * off - s * 0.45, y + 0.08 + row * 0.14, z - s * off - c * 0.45], [x + c * off + s * 0.45, y + 0.08 + row * 0.14, z - s * off + c * 0.45], 0.075, POST, 7); }
  blockers.push([x, z, 0.9]);
}
/** upright warp-weighted loom */
export function loom(B: Builder, x: number, y: number, z: number, yaw: number) {
  const M = xf([x, y, z], [0, yaw, 0]), P = (p: V3): V3 => { const v = new THREE.Vector3(...p).applyMatrix4(M); return [v.x, v.y, v.z]; };
  for (const s of [-0.75, 0.75]) { rod(B, P([s, -0.1, 0]), P([s, 1.85, -0.3]), 0.055, PLANK, 8); rod(B, P([s, -0.1, -0.75]), P([s, 1.25, -0.22]), 0.035, PLANK); }
  rod(B, P([-0.85, 1.72, -0.28]), P([0.85, 1.72, -0.28]), 0.05, PLANK, 8); rod(B, P([-0.78, 0.8, -0.04]), P([0.78, 0.8, -0.04]), 0.028, PLANK);
  B.add(surface(8, 8, (u, v) => [(u - 0.5) * 1.25, 1.72 - v * 0.55, -0.28 + v * 0.08]), M, S(LAYER.plain, [0.4, 0.22, 0.09], 0));
  for (let k = 0; k < 27; k++) { const px = -0.61 + k * 0.047; rod(B, P([px, 1.18, -0.2]), P([px, 0.36, k % 2 ? 0.06 : -0.16]), 0.0045, WOOL, 3); if (k % 2) B.add(cyl(0.035, 0.02, 0.09, 8), M.clone().multiply(xf([px, 0.28, k % 4 === 1 ? 0.06 : -0.16])), CLAY); }
}
export function quern(B: Builder, x: number, y: number, z: number) {
  B.add(cyl(0.24, 0.21, 0.13, 18, true, 0.05, 3), xf([x, y, z]), STONE); B.add(cyl(0.2, 0.15, 0.1, 18, true, 0.05, 5), xf([x, y + 0.135, z]), STONE);
  B.add(cyl(0.018, 0.018, 0.16, 6), xf([x + 0.13, y + 0.21, z]), PLANK); B.add(cyl(0.3, 0.3, 0.006, 20), xf([x, y + 0.002, z]), S(LAYER.plain, [0.55, 0.4, 0.16], 0));
}

export interface Village { geometry: THREE.BufferGeometry; blockers: Blocker[] }
export function buildVillage(T: Terrain): Village {
  const B = new Builder(), blockers: Blocker[] = [], ground: G = (x, z) => T.height(x, z), at = (x: number, z: number, up = 0): V3 => [x, ground(x, z) + up, z], r = rng(4242);
  HOUSES.forEach((q, k) => house(B, q, ground, blockers, 31 + k * 13));
  GRANARIES.forEach(([x, z], k) => granary(B, x, z, ground, blockers, k));
  for (const [x, z] of PITS) { // storage pit with a wicker lid set aside
    B.add(cyl(0.62, 0.62, 0.015, 20), xf(at(x, z, 0.015)), S(LAYER.plain, [0.02, 0.014, 0.01], 0)); B.add(lathe([[0.62, 0.0], [0.72, 0.09], [0.86, 0.0]], 0, 6.2832, 24), xf(at(x, z)), S(LAYER.soil, [1.2, 0.95, 0.7], 1));
    B.add(cyl(0.55, 0.55, 0.05, 16), xf(at(x + 0.9, z + 0.4, 0.14), [0.22, 0, 0.1]), WATTLE); blockers.push([x, z, 0.75]);
  }
  HEARTHS.forEach(([x, z], k) => { hearth(B, x, ground(x, z), z, 0.6, 70 + k); for (let i = 0; i < 3; i++) { const a = i * 2.09; rod(B, at(x + Math.cos(a) * 0.75, z + Math.sin(a) * 0.75), [x, ground(x, z) + 1.35, z], 0.028, POST); } rod(B, [x, ground(x, z) + 1.35, z], [x, ground(x, z) + 0.7, z], 0.007, IRON, 3); B.add(potShape(0.3, 0.2), xf([x, ground(x, z) + 0.4, z]), POT); blockers.push([x, z, 0.75]); });
  WOODPILES.forEach(([x, z, a]) => woodpile(B, x, z, a, ground, blockers));
  loom(B, LOOM[0], ground(LOOM[0], LOOM[1]), LOOM[1], LOOM[2]); blockers.push([LOOM[0], LOOM[1], 0.8]);
  quern(B, QUERN[0], ground(...QUERN), QUERN[1]); blockers.push([QUERN[0], QUERN[1], 0.35]);
  // pottery: drying pots on a board, clay, and a clamp kiln
  { const [x, z] = POTTERY; B.add(box(1.5, 0.06, 0.5), xf(at(x, z - 1.2, 0.18)), PLANK); for (let k = 0; k < 6; k++) B.add(potShape(0.18 + (k % 3) * 0.05, 0.1 + (k % 2) * 0.03), xf([x - 0.6 + k * 0.24, ground(x, z - 1.2) + 0.21, z - 1.2]), CLAY);
    B.add(stoneShape(555, 0.9, 9, 0.08), xf(at(x + 0.8, z + 0.3, 0.08), [0, 1, 0], [0.45, 0.2, 0.4]), CLAY); B.add(lathe([[0.95, 0], [0.8, 0.3], [0.5, 0.52], [0.16, 0.62], [0, 0.62]], 0, 6.2832, 24), xf(at(x - 2.4, z + 0.6)), S(LAYER.soil, [1.1, 0.85, 0.6], 1.4)); blockers.push([x - 2.4, z + 0.6, 1.0], [x, z - 1.2, 0.6]); }
  // work bench with tools
  { const [x, z] = WORKBENCH, y = ground(x, z); B.add(box(1.7, 0.1, 0.6), xf([x, y + 0.62, z]), PLANK); for (const a of [-0.7, 0.7]) for (const b of [-0.22, 0.22]) rod(B, [x + a, y - 0.1, z + b], [x + a, y + 0.6, z + b], 0.05, POST);
    B.add(box(0.3, 0.05, 0.06), xf([x - 0.5, y + 0.7, z], [0, 0.4, 0]), S(LAYER.stone, [0.5, 0.45, 0.4], 3, 0.15)); // whetstone
    for (let k = 0; k < 9; k++) B.add(stoneShape(700 + k, 0.8, 8, 0.04), xf([x + 0.35 + (k % 3) * 0.09, y + 0.7, z - 0.1 + Math.floor(k / 3) * 0.09], [0, k, 0], [0.075, 0.055, 0.055]), STONE); // sling stones
    const sickle = surface(16, 2, (u, v) => { const a = u * 3.6 - 0.5, rr = 0.16 + (v - 0.5) * 0.028 * (1 - u * 0.8); return [Math.cos(a) * rr, 0, Math.sin(a) * rr]; }); B.add(sickle, xf([x + 0.0, y + 0.68, z + 0.05]), IRON); rod(B, [x + 0.14, y + 0.69, z - 0.02], [x + 0.3, y + 0.69, z - 0.14], 0.022, PLANK);
    blockers.push([x - 0.5, z, 0.45], [x + 0.4, z, 0.45]); }
  // everyday things on a mat
  { const [x, z] = BASKETS, y = ground(x, z); B.add(box(1.8, 0.012, 1.2), xf([x, y + 0.008, z]), S(LAYER.plain, [0.3, 0.22, 0.1], 0)); basket(B, x - 0.55, y + 0.012, z, 0.27, 0.34);
    B.add(lathe([[0, 0], [0.1, 0.004], [0.14, 0.12], [0.13, 0.13], [0.09, 0.03], [0, 0.02]], 0, 6.2832, 18), xf([x + 0.05, y + 0.012, z + 0.2]), PLANK); B.add(potShape(0.3, 0.17), xf([x + 0.5, y + 0.012, z - 0.15]), POT);
    for (let k = 0; k < 14; k++) B.add(box(0.008, 0.008, 0.05), xf([x + 0.05 + k * 0.009, y + 0.025, z - 0.3]), S(LAYER.plain, [0.62, 0.55, 0.38], 0)); B.add(box(0.135, 0.014, 0.02), xf([x + 0.11, y + 0.026, z - 0.33]), S(LAYER.plain, [0.62, 0.55, 0.38], 0)); // bone comb
    for (let k = 0; k < 3; k++) { B.add(lathe([[0.004, -0.012], [0.03, 0], [0.004, 0.012]], 0, 6.2832, 12), xf([x - 0.1 + k * 0.09, y + 0.03, z - 0.05]), CLAY); } // spindle whorls
    blockers.push([x - 0.55, z, 0.35]); }
  // pens
  for (const p of PENS) if (p.fence) { const n = Math.max(10, Math.round(p.r * 1.3)), ring = Array.from({ length: n }, (_, k) => { const a = 0.35 + (k / (n - 1)) * 5.8; return [p.x + Math.cos(a) * p.r, p.z + Math.sin(a) * p.r] as [number, number]; }); fence(B, ring, ground, blockers);
    B.add(box(1.6, 0.25, 0.45), xf(at(p.x + p.r * 0.45, p.z, 0.14), [0, 1.2, 0]), PLANK); }
  fence(B, [[-9, 34], [-6, 33], [-3, 34]], ground, blockers);
  // fields: rows of standing and cut grain
  for (const [fx, fz, w, d, t] of FIELDS) {
    const c = Math.cos(t), s = Math.sin(t), cut = fx < 0;
    for (let u = -w / 2 + 0.5; u < w / 2 - 0.3; u += 0.62) for (let v = -d / 2 + 0.3; v < d / 2 - 0.2; v += 0.3) {
      const uu = u + (r() - 0.5) * 0.2, vv = v + (r() - 0.5) * 0.2, x = fx + uu * c + vv * s, z = fz - uu * s + vv * c, y = ground(x, z), h = cut ? 0.12 + r() * 0.06 : 0.55 + r() * 0.3;
      for (let k = 0; k < 3; k++) { const lx = (r() - 0.5) * (cut ? 0.06 : 0.22), lz = (r() - 0.5) * (cut ? 0.06 : 0.22), o = (r() - 0.5) * 0.14; B.add(surface(1, 1, (a, b) => [x + o + lx * b + (a - 0.5) * 0.014 * (1 - b * 0.5), y + h * b, z + o + lz * b]), null, S(LAYER.plain, cut ? [0.42, 0.3, 0.1] : [0.5, 0.34, 0.09], 0)); if (!cut) B.add(box(0.022, 0.09, 0.022), xf([x + o + lx, y + h + 0.03, z + o + lz], [lz, 0, -lx]), S(LAYER.plain, [0.56, 0.38, 0.1], 0)); }
    }
  }
  return { geometry: B.geometry(), blockers };
}
