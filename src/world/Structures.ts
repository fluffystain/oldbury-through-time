import * as THREE from 'three';
import { bank, CLEAR_1938, EraId, EXT_1984, GATE, natural, Terrain, Trench, trenchFloor, TRENCH_1938, TRENCH_1984, wallTop } from './Terrain';
import { box, Builder, clamp, cyl, EV, fbm, flat, LAYER, lathe, lerp, rng, Shape, smooth, smoothNormals, stoneShape, surface, V3, vnoise, xf } from './util';
import { tube } from './Vegetation';
import type { Materials } from './Materials';

const STONE = { layer: LAYER.stone, tri: 1.1, gloss: 0.06 };
const blocks = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => stoneShape(k, 0.9, 5, 0.06));
const rubble = [11, 12, 13, 14, 15].map((k) => stoneShape(k, 0.45, 5, 0.1));
export const PAINT = { white: [0.72, 0.7, 0.64] as V3, black: [0.02, 0.02, 0.022] as V3, red: [0.5, 0.035, 0.025] as V3, steel: [0.2, 0.19, 0.18] as V3, rust: [0.17, 0.075, 0.035] as V3, wood: [0.42, 0.25, 0.12] as V3, rope: [0.5, 0.4, 0.24] as V3 };
const P = (tint: V3, gloss = 0.2) => ({ layer: LAYER.plain, tint, gloss, ev: EV.modern });
const WOOD = (tint: V3 = [1, 0.95, 0.85]) => ({ layer: LAYER.timber, tint, gloss: 0.12, ev: EV.modern });

/** Stones gathered by shape and drawn as instances */
class Stones {
  private sets = new Map<Shape, { m: THREE.Matrix4; }[]>();
  constructor(private ev: number, private tint: V3 = [1, 1, 1], private clean = false) {}
  add(list: Shape[], k: number, p: V3, rot: V3, s: V3) { const q = list[((k % list.length) + list.length) % list.length]; (this.sets.get(q) ?? this.sets.set(q, []).get(q)!).push({ m: xf(p, rot, s) }); }
  flush(g: THREE.Group, m: Materials) {
    for (const [sh, l] of this.sets) {
      const im = new THREE.InstancedMesh(new Builder().add(sh, null, { ...STONE, ev: this.ev, tint: this.tint, clean: this.clean }).geometry(), m.inst, l.length);
      l.forEach((q, k) => im.setMatrixAt(k, q.m)); im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; im.userData.depth = m.depthInst; g.add(im);
    }
  }
}

/** dry-laid courses up to wallTop along the face and round into the passage */
function revetment(st: Stones, ter: Terrain, era: EraId, r: () => number) {
  const run = (len: number, at: (t: number) => { x: number; z: number; yaw: number; top: number }) => {
    let base = -0.16, c = 0;
    while (base < 1.75) {
      const ch = lerp(0.15, 0.31, r()); let t = -r() * 0.4;
      while (t < len) {
        const L = lerp(0.24, 0.92, r() * r() + 0.08), q = at(t + L / 2), g = natural(q.x, q.z), rob = era === 'roman' ? 0.22 : 0;
        if (t + L / 2 > 0 && t + L / 2 < len && base < q.top - 0.08 && r() > rob * (base > 0.3 ? 1 : 0.2)) {
          const d = lerp(0.4, 0.6, r()), batter = base * 0.1, nx = Math.sin(q.yaw), nz = Math.cos(q.yaw), out = 0.02 - batter + (r() - 0.5) * 0.09;
          st.add(blocks, (r() * 8) | 0, [q.x + nx * out, g + base + ch / 2, q.z + nz * out], [(r() - 0.5) * 0.06, q.yaw + (r() - 0.5) * 0.1, (r() - 0.5) * (era === 'roman' ? 0.2 : 0.06)], [L * 1.07, ch * lerp(0.96, 1.2, r()), d]);
        }
        t += L;
      }
      base += ch; if (++c > 12) break;
    }
  };
  const h = GATE.half, z0 = GATE.revetZ;
  for (const s of [-1, 1]) {
    run(25, (t) => { const x = s * (h + t); return { x, z: z0 - 0.02, yaw: Math.PI, top: Math.min(wallTop(x, era), 1.8) }; });
    run(era === 'roman' ? 6.2 : 7.2, (t) => { const z = z0 + t; return { x: s * (h - 0.02), z, yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2, top: Math.min(wallTop(s * h, era), bank(s * (h + 0.6), z, era) * 0.95) }; });
  }
}
const loose = (st: Stones, ter: Terrain, r: () => number, n: number, at: () => [number, number], s0: number, s1: number, list = rubble) => {
  for (let k = 0; k < n; k++) { const [x, z] = at(), s = lerp(s0, s1, r() * r()); st.add(list, (r() * 8) | 0, [x, ter.height(x, z) + s * 0.16, z], [r() * 0.5, r() * 6.3, r() * 0.5], [s * lerp(0.9, 1.5, r()), s * lerp(0.45, 0.75, r()), s]); }
};

/** Exposed soil faces: colour bands follow the published descriptions, positions are illustrative. */
function sectionColour(which: '1938' | '1984', x: number, z: number, y: number, top: number): { layer: number; c: V3 } {
  const nat = natural(x, z), d = top - y, w = fbm(z * 0.9, y * 2.2 + x, 3), up = y - nat;
  if (d < 0.13 + w * 0.05) return { layer: LAYER.soil, c: [0.34, 0.31, 0.27] };                                   // topsoil and roots
  if (z < GATE.ditchZ + 1.2 && z > -13.2 && up > -2.15 && up < 0.1) { const k = clamp((-up - 0.2) / 2); return { layer: LAYER.soil, c: vnoise(z * 0.7, y * 7) > 0.55 ? [0.8, 0.7, 0.55] : [0.62 + k * 0.2, 0.54 + k * 0.18, 0.43 + k * 0.1] }; } // ditch silts
  if (up < -0.2 + w * 0.06) return { layer: up < -0.4 ? LAYER.stone : LAYER.soil, c: up < -0.9 ? [0.95, 0.72, 0.42] : [1.25, 0.98, 0.58] };          // hard brown over soft yellow sandstone
  if (up < 0.03 + w * 0.05) { const f = vnoise(z * 22, y * 22) > 0.86 ? 0.25 : 1; return { layer: LAYER.soil, c: [0.6 * f, 0.62 * f, 0.62 * f] }; }     // greyish old surface, charcoal flecks
  if (which === '1984') {
    if (z < -0.6 + up * 0.5) return { layer: LAYER.soil, c: vnoise(z * 0.8, y * 5) > 0.6 ? [1.12, 0.86, 0.5] : [1.38, 1.12, 0.7] };                       // sand at the front
    return { layer: LAYER.soil, c: up < 1 ? [0.8, 0.66, 0.5] : [0.98, 0.76, 0.5] };                                                                    // rubble-rich rear
  }
  if (z < -1 && up > 0.9 + z * 0.12) return { layer: LAYER.soil, c: [1.3, 1.05, 0.66] };                                                                 // sandy tip behind the upper facing
  return { layer: LAYER.soil, c: up > 1.05 ? [0.55, 0.45, 0.34] : [0.86, 0.62, 0.4] };                                                                // solid brown body, darker earth above
}
export function sectionPanel(which: '1938' | '1984', t: Trench, side: 0 | 1, topAt: (x: number, z: number) => number, x = side ? t.x1 : t.x0, dz = 0.11): Shape & { layer: number[]; col: V3[] } {
  const nz = Math.round((t.z1 - t.z0) / dz), ny = 34, s: Shape = { p: [], n: [], uv: [], i: [] }, layer: number[] = [], col: V3[] = [], dir = side ? -1 : 1;
  for (let a = 0; a <= nz; a++) {
    const z = lerp(t.z0 + 0.012, t.z1 - 0.012, a / nz), top = topAt(x + (side ? 0.1 : -0.1), z) + 0.012, bot = trenchFloor(x, z, t) - 0.06;
    for (let b = 0; b <= ny; b++) {
      const v = b / ny, y = lerp(bot, top, v), rel = fbm(z * 1.6 + side * 9, y * 2.4, 4) * 0.055 + fbm(z * 9, y * 9, 2) * 0.012;
      s.p.push(x + dir * (0.055 + rel * (v > 0.97 ? 0.3 : 1) + (1 - v) * 0.05), y, z); s.uv.push(z, y);
      const q = sectionColour(which, x, z, y, top); layer.push(q.layer); col.push(q.c);
    }
  }
  const w = ny + 1;
  for (let a = 0; a < nz; a++) for (let b = 0; b < ny; b++) { const q = a * w + b; side ? s.i.push(q, q + w, q + 1, q + 1, q + w, q + w + 1) : s.i.push(q, q + 1, q + w, q + 1, q + w + 1, q + w); }
  smoothNormals(s);
  return Object.assign(s, { layer, col });
}
export function addPanel(B: Builder, s: Shape & { layer: number[]; col: V3[] }, m: THREE.Matrix4 | null = null) {
  const o = B.p.length / 3; B.add(s, m, { layer: 0, tri: 0.62, ev: EV.modern, gloss: 0.04 });
  s.layer.forEach((l, k) => { B.m[(o + k) * 4] = l; const c = s.col[k], q = (o + k) * 4; B.t[q] = c[0] * 1.35; B.t[q + 1] = c[1] * 1.32; B.t[q + 2] = c[2] * 1.32; });
}

function rod(B: Builder, x: number, y: number, z: number, h: number, colour: V3, rot: V3 = [0, 0, 0], band = 0.5) {
  const n = Math.round(h / band), m = xf([x, y, z], rot);
  for (let k = 0; k < n; k++) B.add(cyl(0.017, 0.017, band, 10, true), m.clone().multiply(xf([0, k * band, 0])), P(k % 2 ? PAINT.white : colour, 0.35));
  B.add(cyl(0.004, 0.016, 0.09, 8), m.clone().multiply(xf([0, -0.09, 0])), P(PAINT.steel, 0.5));
}
function shovel(B: Builder, m: THREE.Matrix4) {
  B.add(cyl(0.017, 0.015, 0.98, 8, true, 0.05), m.clone().multiply(xf([0, 0.34, 0])), P([0.36, 0.22, 0.11], 0.35));
  B.add(cyl(0.013, 0.013, 0.13, 8), m.clone().multiply(xf([0.065, 1.33, 0], [0, 0, Math.PI / 2])), P([0.36, 0.22, 0.11], 0.35));
  B.add(surface(6, 8, (u, v) => { const w = 0.115 * (1 - Math.pow(1 - v, 3) * 0.55); return [(u - 0.5) * 2 * w, v * 0.33, Math.pow(u - 0.5, 2) * 0.16 - 0.03 * v]; }), m, P(PAINT.steel, 0.55));
}
function pick(B: Builder, m: THREE.Matrix4) {
  B.add(cyl(0.019, 0.025, 0.9, 8, true, 0.06), m, P([0.34, 0.2, 0.1], 0.3));
  B.add(tube([[-0.3, 0.8, 0], [-0.15, 0.87, 0], [0, 0.89, 0], [0.15, 0.87, 0], [0.31, 0.79, 0]], [0.006, 0.018, 0.028, 0.018, 0.012], 6, 1, 0.04), m, P(PAINT.rust, 0.35));
}
function bucket(B: Builder, m: THREE.Matrix4, c: V3, gl: number) {
  B.add(lathe([[0.1, 0.01], [0.125, 0.14], [0.147, 0.28], [0.156, 0.285], [0.156, 0.3], [0.142, 0.3], [0.118, 0.13], [0.095, 0.03], [0, 0.03]], 0, Math.PI * 2, 22), m, P(c, gl));
  B.add(tube(Array.from({ length: 11 }, (_, k) => [Math.cos((k / 10) * Math.PI) * 0.15, 0.27 + Math.sin((k / 10) * Math.PI) * 0.07, Math.sin((k / 10) * Math.PI) * 0.1] as V3), Array(11).fill(0.004), 5, 0, 0), m, P(PAINT.steel, 0.5));
  B.add(cyl(0.12, 0.125, 0.01, 16), m.clone().multiply(xf([0, 0.18, 0])), { layer: LAYER.soil, tri: 2, ev: EV.modern });
}
function barrow(B: Builder, m: THREE.Matrix4, old: boolean) {
  const c = old ? WOOD([0.62, 0.55, 0.46]) : P([0.1, 0.2, 0.13], 0.4), at = (q: THREE.Matrix4) => m.clone().multiply(q), f = old ? WOOD([0.7, 0.62, 0.5]) : P(PAINT.steel, 0.5);
  const T = 0.028; // tray: four splayed sides and a floor
  B.add(box(0.5, T, 0.72), at(xf([0, 0.4, 0])), c);
  for (const s of [-1, 1]) { B.add(box(T, 0.3, 0.82), at(xf([s * 0.3, 0.53, 0], [0, 0, -s * 0.34])), c); B.add(box(0.045, 0.045, 1.55), at(xf([s * 0.23, 0.36, 0.18], [0.05, s * 0.06, 0])), f); B.add(box(0.045, 0.38, 0.05), at(xf([s * 0.24, 0.19, 0.42])), f); }
  B.add(box(0.62, 0.28, T), at(xf([0, 0.53, -0.4], [-0.4, 0, 0])), c); B.add(box(0.6, 0.26, T), at(xf([0, 0.53, 0.38], [0.3, 0, 0])), c);
  const W = lathe([[0.15, -0.025], [0.18, -0.035], [0.18, 0.035], [0.15, 0.025], [0.15, -0.025]], 0, Math.PI * 2, 22); B.add(W, at(xf([0, 0.18, -0.62], [0, 0, Math.PI / 2])), P(old ? PAINT.rust : PAINT.black, 0.3));
  for (let k = 0; k < 4; k++) B.add(box(0.03, 0.31, 0.02), at(xf([0, 0.18, -0.62], [(k * Math.PI) / 4, 0, 0])), f);
  B.add(surface(10, 10, (u, v) => { const x = (u - 0.5) * 0.52, z = (v - 0.5) * 0.7; return [x, 0.52 + 0.14 * Math.cos(x * 5) * Math.cos(z * 4) + fbm(x * 9, z * 9, 3) * 0.04, z]; }), m, { layer: LAYER.soil, tri: 1.6, ev: EV.modern, tint: [0.75, 0.68, 0.58] });
}
function spoil(B: Builder, st: Stones, ter: Terrain, x: number, z: number, R: number, H: number, tint: V3, r: () => number, stones: number) {
  B.add(surface(40, 14, (u, v) => { const a = -u * 6.2832, q = v * R * (1 + fbm(Math.cos(a) * 1.5 + x, Math.sin(a) * 1.5, 3) * 0.3), X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q, k = Math.pow(Math.max(0, 1 - v), 0.85); return [X, ter.height(X, Z) + H * k * (1 + fbm(X * 2.2, Z * 2.2, 4) * 0.35) - 0.05 * v, Z]; }), null, { layer: LAYER.soil, tri: 0.7, tint, ev: EV.modern });
  for (let k = 0; k < stones; k++) { const a = r() * 6.28, q = R * lerp(0.25, 1.15, r()), X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q, s = lerp(0.12, 0.36, r()); st.add(rubble, k, [X, ter.height(X, Z) + H * Math.pow(Math.max(0, 1 - q / R), 0.85) + s * 0.12, Z], [r(), r() * 6, r()], [s * 1.3, s * 0.7, s]); }
}
function stringline(B: Builder, ter: Terrain, pts: [number, number][], h = 0.12) {
  const y = (p: [number, number]) => ter.height(p[0], p[1]) + h;
  pts.forEach((p, k) => { B.add(cyl(0.006, 0.006, h + 0.12, 6), xf([p[0], y(p) - h - 0.08, p[1]]), P(PAINT.steel, 0.5)); if (k) { const q = pts[k - 1]; const n = 12; B.add(tube(Array.from({ length: n + 1 }, (_, i) => { const t = i / n, X = lerp(q[0], p[0], t), Z = lerp(q[1], p[1], t); return [X, Math.max(lerp(y(q), y(p), t), ter.surface(X, Z) + 0.06), Z] as V3; }), Array(n + 1).fill(0.0022), 3, 0, 0), null, P(PAINT.white, 0.1)); } });
}
function level(B: Builder, m: THREE.Matrix4) { // tripod and surveyor's level
  for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283; B.add(tube([[Math.cos(a) * 0.06, 1.28, Math.sin(a) * 0.06], [Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42]], [0.02, 0.014], 6, 0, 0), m, WOOD([1.2, 0.95, 0.6])); }
  B.add(cyl(0.075, 0.075, 0.03, 16), m.clone().multiply(xf([0, 1.28, 0])), P(PAINT.steel, 0.6)); B.add(cyl(0.05, 0.045, 0.06, 16), m.clone().multiply(xf([0, 1.31, 0])), P([0.05, 0.12, 0.09], 0.6));
  B.add(cyl(0.028, 0.034, 0.26, 14), m.clone().multiply(xf([-0.13, 1.41, 0], [0, 0, -Math.PI / 2])), P([0.05, 0.12, 0.09], 0.6));
}
export function trowel(B: Builder, m: THREE.Matrix4) {
  B.add(flat(surface(2, 5, (u, v) => [(u - 0.5) * 0.085 * Math.sin(Math.min(1, v * 1.35 + 0.0) * Math.PI * 0.5) * (v > 0.74 ? (1 - v) / 0.26 * 0.55 + 0.45 : 1), 0.004 * (1 - Math.abs(u - 0.5) * 2), -v * 0.0 + (1 - v) * -0.115])), m, P([0.42, 0.4, 0.38], 0.75));
  B.add(tube([[0, 0.004, -0.005], [0, 0.012, 0.012], [0, 0.03, 0.03], [0, 0.034, 0.05]], [0.0045, 0.0045, 0.0045, 0.005], 7, 0, 0), m, P(PAINT.steel, 0.7));
  B.add(lathe([[0, 0], [0.011, 0], [0.011, 0.018], [0.0135, 0.03], [0.0155, 0.06], [0.013, 0.09], [0.0145, 0.108], [0.009, 0.118], [0, 0.12]], 0, 6.2832, 16), m.clone().multiply(xf([0, 0.034, 0.045], [Math.PI / 2, 0, 0])), P([0.45, 0.24, 0.09], 0.55));
}
export function clipboard(B: Builder, m: THREE.Matrix4) {
  B.add(box(0.235, 0.004, 0.33), m, P([0.3, 0.16, 0.07], 0.3)); B.add(box(0.205, 0.0012, 0.285), m.clone().multiply(xf([0, 0.003, 0.012])), P([0.78, 0.76, 0.69], 0.05));
  for (let k = 0; k < 9; k++) B.add(box(0.17 - (k % 3) * 0.02, 0.0004, 0.0009), m.clone().multiply(xf([-(k % 3) * 0.01, 0.0039, -0.08 + k * 0.024])), P([0.3, 0.34, 0.42]));
  B.add(box(0.11, 0.011, 0.028), m.clone().multiply(xf([0, 0.008, -0.145])), P([0.5, 0.5, 0.5], 0.8)); B.add(cyl(0.013, 0.013, 0.09, 12), m.clone().multiply(xf([-0.045, 0.014, -0.157], [0, 0, -Math.PI / 2])), P([0.5, 0.5, 0.5], 0.8));
}

/** adze-dressed timber: rounded-square section, twist, bow and shakes */
function hewn(r0: number, r1: number, h: number, seed: number, square: number): Shape {
  const s = cyl(1, 1, h, 28, true, 0, 1, 26);
  for (let k = 0; k < s.p.length; k += 3) {
    const y = s.p[k + 1], a = Math.atan2(s.p[k + 2], s.p[k]), l = Math.hypot(s.p[k], s.p[k + 2]), tw = a + y * 0.05 * (seed % 2 ? 1 : -1), sq = 1 / Math.pow(Math.pow(Math.abs(Math.cos(tw)), 6) + Math.pow(Math.abs(Math.sin(tw)), 6), 1 / 6);
    const R = l * lerp(r0, r1, y / h) * lerp(1, sq * 0.9, square) * (1 + fbm(Math.cos(a) * 1.3 + seed * 7, y * 0.55 + Math.sin(a) * 1.3, 3) * 0.2 + fbm(a * 5 + seed, y * 0.5, 2) * 0.05), bx = fbm(seed * 3.3, y * 0.4, 2) * 0.09, bz = fbm(seed * 5.7, y * 0.4, 2) * 0.09;
    s.p[k] = Math.cos(a) * R + bx; s.p[k + 2] = Math.sin(a) * R + bz;
  }
  const o = smoothNormals(s); for (let k = 0; k < 27; k++) for (let c = 0; c < 3; c++) { const a = k * 3 + c, b = (28 * 27 + k) * 3 + c, m = o.n[a] + o.n[b]; o.n[a] = o.n[b] = m; } return o;
}
export interface Built { group: THREE.Group; timber: THREE.Object3D | null; blockers: [number, number, number][] }

/** Rock outcrop: the same natural landmark in every era */
function outcrop(st: Stones, ter: Terrain) {
  const o: [number, number, number, number, number, number, number][] = [[-7.4, -15.8, 2.3, 1.25, 1.5, 0.3, 0.05], [-9, -15.2, 1.8, 1.7, 1.4, -0.2, -0.04], [-6.3, -14.9, 1.4, 0.75, 1.1, 0.6, 0.08], [-7.9, -14.5, 2.4, 1.05, 1.2, 0.1, 0.03], [-10.3, -16.1, 1.1, 0.6, 0.9, 1.1, 0.1], [-5.7, -16.3, 0.75, 0.42, 0.6, 2, 0.12], [-8.4, -17.3, 0.9, 0.4, 0.7, 0.8, 0.1]];
  o.forEach(([x, z, w, h, d, a, t], k) => st.add(OUT, k, [x, ter.height(x, z) + h * 0.3, z], [t, a, t], [w, h, d]));
}
const OUT = [21, 22, 23].map((k) => stoneShape(k, 0.8, 14, 0.16));

export function buildStructures(era: EraId, ter: Terrain, m: Materials): Built {
  const g = new THREE.Group(), r = rng(1984 + era.length * 7 + era.charCodeAt(0)), B = new Builder(), blockers: [number, number, number][] = [[-7.9, -15.4, 1.9], [-9.4, -15.6, 1.1], [-6.2, -15.2, 0.7]];
  let timber: THREE.Object3D | null = null;
  const nat = new Stones(EV.recorded, [0.74, 0.73, 0.7]); outcrop(nat, ter); nat.flush(g, m);
  const px = GATE.post;

  if (era === 'iron-age') {
    const st = new Stones(EV.reconstruction); revetment(st, ter, era, r); st.flush(g, m);
    const s2 = new Stones(EV.hypothesis); loose(s2, ter, r, 46, () => [(r() - 0.5) * 6, lerp(-13, 14, r())], 0.06, 0.2);
    // road metalling on the causeway
    loose(s2, ter, r, 90, () => [(r() - 0.5) * 3.6, lerp(-12, 2, r())], 0.05, 0.12); s2.flush(g, m);
    const T = new Builder(), W = { layer: LAYER.timber, tint: [0.62, 0.58, 0.54] as V3, gloss: 0.04, ev: EV.hypothesis };
    const post = (x: number, z: number, rad: number, h: number, s: number) => { T.add(hewn(rad * 1.08, rad * 0.92, h + 0.6, s, s === 1 ? 0.8 : 0.35), xf([x, ter.height(x, z) - 0.6, z], [0.012 * (s % 3) - 0.01, s, 0.014 * (s % 2) - 0.006]), W); blockers.push([x, z, rad + 0.22]); };
    post(-px, -0.7, 0.215, 3.25, 1); post(px, -0.7, 0.165, 3.2, 2); post(-px, 1.5, 0.16, 2.95, 3); post(px, 1.5, 0.15, 2.95, 4);
    const top = Math.max(ter.height(-px, -0.7), ter.height(px, -0.7)) + 3.02;
    T.add(hewn(0.13, 0.1, 5.1, 6, 0.3), xf([-2.55, top, -0.72], [0, 0, -Math.PI / 2]), W); T.add(hewn(0.095, 0.085, 4.9, 7, 0.2), xf([-2.45, top - 0.24, 1.5], [0, 0, -Math.PI / 2]), W);
    for (const s of [-1, 1]) {
      T.add(cyl(0.08, 0.075, 2.7, 9, true, 0.12, 9 + s, 5), xf([s * px, top - 0.13, -1.1], [Math.PI / 2 - 0.05, 0, 0]), W);
      // open leaf of cleft pales, swung back along the passage side
      const y0 = ter.height(s * 1.8, 0.4) + 0.08, lx = s * (px - 0.3);
      for (let k = 0; k < 9; k++) { const z = -0.55 + k * 0.215, h = 2.05 + (r() - 0.5) * 0.22; T.add(cyl(0.085, 0.075, h, 8, true, 0.16, k + s * 4, 5), xf([lx + (r() - 0.5) * 0.02, y0, z], [0, r() * 6, 0], [0.62, 1, 1.2]), W); }
      for (const y of [0.45, 1.6]) T.add(cyl(0.05, 0.045, 2.0, 8, true, 0.12, y * 9, 4), xf([lx - s * 0.1, y0 + y, -0.65], [Math.PI / 2, 0, 0]), W);
      blockers.push([lx, 0, 0.42], [lx, 0.8, 0.42]);
    }
    timber = new THREE.Mesh(T.geometry(), m.obj); timber.userData.depth = m.depthObj; g.add(timber);
    // sparse activity inside: a stack of cut poles, no buildings claimed
    const H = { ...W, tint: [1, 0.92, 0.8] as V3 };
    for (let k = 0; k < 14; k++) { const row = k < 6 ? 0 : k < 11 ? 1 : 2, q = row === 0 ? k - 2.5 : row === 1 ? k - 8 : k - 12; const x = -8.6 + q * 0.17, z = 12.2; B.add(cyl(0.075, 0.06, 2.6, 8, true, 0.16, k, 5), xf([x, ter.height(-8.6, 13) + 0.06 + row * 0.14, z], [Math.PI / 2 + (r() - 0.5) * 0.03, (r() - 0.5) * 0.08, 0]), { ...H, layer: k % 3 ? LAYER.bark : LAYER.timber }); }
  }
  if (era === 'roman') {
    const st = new Stones(EV.reconstruction, [0.93, 0.93, 0.9]); revetment(st, ter, era, r); st.flush(g, m);
    const s2 = new Stones(EV.hypothesis, [0.95, 0.94, 0.9]);
    for (const s of [-1, 1]) loose(s2, ter, r, 34, () => [s * lerp(1.25, 2.9, Math.sqrt(r())), lerp(-5.4, 3.2, r())], 0.16, 0.62);
    loose(s2, ter, r, 110, () => [(r() < 0.5 ? -1 : 1) * lerp(2.4, 24, r()), lerp(-6.8, -4.2, r() * r() + 0.2)], 0.12, 0.6);
    // hypothetical robbing: squared blocks pulled clear and stacked
    for (const [x, z, a, k] of [[3.4, -7.3, 0.3, 0], [4.25, -7.0, 1.1, 1], [3.75, -6.55, 0.6, 2]]) s2.add(blocks, k, [x, ter.height(x, z) + 0.17, z], [0.04, a, 0.03], [0.78, 0.4, 0.5]);
    s2.add(blocks, 4, [3.75, ter.height(3.75, -6.9) + 0.5, -6.95], [0.08, 0.9, -0.06], [0.7, 0.34, 0.48]); s2.flush(g, m); blockers.push([3.8, -6.95, 0.8]);
    B.add(cyl(0.13, 0.07, 0.42, 10, true, 0.45, 3, 5), xf([-px, ter.height(-px, -0.7) - 0.15, -0.7], [0.12, 0, 0.1]), { layer: LAYER.timber, tint: [0.42, 0.38, 0.33], gloss: 0.02, ev: EV.hypothesis }); // rotted stump
  }
  if (era === '1938') {
    const t = TRENCH_1938, top = (x: number, z: number) => ter.surface(x, z), s = new Stones(EV.recorded, [1, 0.97, 0.92], true), s2 = new Stones(EV.modern, [0.95, 0.92, 0.88], true);
    for (const k of [0, 1] as const) addPanel(B, sectionPanel('1938', t, k, top));
    for (const side of [0, 1]) { // kerb of heavy blocks, stone core sloping back to it, upper sloping facing
      const x = side ? t.x1 : t.x0;
      for (let k = 0; k < 44; k++) { const z = lerp(-1.6, 3.4, r()), hi = lerp(0.95, 0.35, smooth(-1.6, 3.4, z)), y = natural(x, z) + r() * hi, q = lerp(0.14, 0.36, r()); s.add(rubble, k, [x, y, z], [r(), r() * 6, r() * 0.5], [q, q * 0.7, q * 1.4]); }
      s.add(blocks, side, [x, natural(x, 3.6) + 0.12, 3.6], [0, 0.1, 0], [0.5, 0.5, 0.7]);
      for (let k = 0; k < 9; k++) { const z = -3.5 + k * 0.27; s.add(blocks, k, [x, Math.min(top(x, z) - 0.2, natural(x, z) + 0.35 + k * 0.11), z], [-0.45, 0, 0], [0.42, 0.2, 0.36]); }
    }
    for (let k = 0; k < 4; k++) s.add(blocks, k, [t.x0 + 0.28 + k * 0.42, ter.height(6, 3.6) + 0.16, 3.6 + (r() - 0.5) * 0.12], [0, r() * 0.3, 0], [0.46, 0.44, 0.6]);
    const c = CLEAR_1938; // packing around the sockets and the worn metalling
    for (const [x, R] of [[-px, 0.5], [px, 0.38]]) for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.28 + 0.3; const X = x + Math.cos(a) * R, Z = -0.7 + Math.sin(a) * R; s.add(blocks, k, [X, ter.height(X, Z) + 0.03, Z], [0, -a, 0.1], [0.17, 0.16, 0.28]); }
    loose(s, ter, r, 70, () => [lerp(-1.6, 1.6, r()), lerp(c.z0 + 0.2, c.z1 - 0.2, r())], 0.05, 0.16);
    spoil(B, s2, ter, 10.4, 5.4, 2.1, 1.05, [0.82, 0.74, 0.64], r, 12); spoil(B, s2, ter, -4.9, 6.8, 1.55, 0.75, [0.7, 0.62, 0.54], r, 7); spoil(B, s2, ter, 9.7, -9.8, 1.5, 0.65, [1.1, 0.95, 0.7], r, 6);
    s.flush(g, m); s2.flush(g, m);
    const y = (x: number, z: number) => ter.height(x, z);
    rod(B, 5.35, y(5.4, 0.2), 0.2, 2, PAINT.black); rod(B, -px - 0.62, y(-px - 0.62, -1.5), -1.5, 2, PAINT.black); rod(B, 0.8, y(0.8, 0.4) + 0.025, 0.4, 1, PAINT.black, [0, 0.35, Math.PI / 2]); rod(B, 7.6, y(7.6, -2.6), -2.6, 2, PAINT.black);
    shovel(B, xf([-3.55, y(-3.55, 5.6) + 0.02, 5.75], [0.2, 0.4, -0.12])); pick(B, xf([-1.4, y(-1.4, 4.1) + 0.05, 4.1], [Math.PI / 2 - 0.06, 2.3, 0]));
    shovel(B, xf([8.7, y(8.7, 5.1) + 0.45, 5.2], [0, -0.5, 0.42]));
    barrow(B, xf([-2.9, y(-2.9, 8.9), 8.9], [0, 2.2, 0]), true); bucket(B, xf([1.75, y(1.75, 2.1), 2.1], [0, 0.6, 0]), [0.24, 0.24, 0.23], 0.55); bucket(B, xf([8.2, y(8.2, 3.2), 3.2], [0, 2, 0]), [0.24, 0.24, 0.23], 0.55);
    // hand sieve on trestles
    const sx = 3.4, sz = 10.4, sy = y(sx, sz); for (const a of [-1, 1]) { B.add(box(1.1, 0.13, 0.025), xf([sx, sy + 0.72, sz + a * 0.34]), WOOD([0.8, 0.7, 0.55])); B.add(box(0.025, 0.13, 0.68), xf([sx + a * 0.54, sy + 0.72, sz]), WOOD([0.8, 0.7, 0.55])); for (const b of [-1, 1]) B.add(box(0.045, 0.74, 0.045), xf([sx + a * 0.5, sy + 0.35, sz + b * 0.33], [b * 0.12, 0, -a * 0.1]), WOOD([0.7, 0.62, 0.5])); }
    B.add(box(1.06, 0.006, 0.66), xf([sx, sy + 0.67, sz]), P([0.12, 0.11, 0.1], 0.4)); blockers.push([sx, sz, 0.8]);
    B.add(box(0.28, 0.05, 2.7), xf([6, ter.surface(4.9, 5) + 0.06, 5.2], [0, Math.PI / 2, 0]), WOOD([0.75, 0.68, 0.55]));
    stringline(B, ter, [[t.x0 - 0.18, t.z0 - 0.2], [t.x0 - 0.18, -7], [t.x0 - 0.18, -3], [t.x0 - 0.18, 0], [t.x0 - 0.18, t.z1 + 0.2]]); stringline(B, ter, [[t.x1 + 0.18, t.z0 - 0.2], [t.x1 + 0.18, -7], [t.x1 + 0.18, -3], [t.x1 + 0.18, 0], [t.x1 + 0.18, t.z1 + 0.2]]);
    blockers.push([10.4, 5.4, 1.7], [-4.9, 6.8, 1.2], [9.7, -9.8, 1.1], [-2.9, 8.9, 0.7]);
  }
  if (era === '1984') {
    const t = TRENCH_1984, top = (x: number, z: number) => ter.surface(x, z), s = new Stones(EV.recorded, [1, 0.97, 0.92], true), s2 = new Stones(EV.modern, [0.95, 0.92, 0.88], true);
    for (const k of [0, 1] as const) addPanel(B, sectionPanel('1984', t, k, top));
    for (const side of [0, 1]) { // rubble raft in section, heavier towards the rear
      const x = side ? t.x1 : t.x0;
      for (let k = 0; k < 120; k++) { const z = lerp(-1.6, 4.3, Math.sqrt(r())), y = natural(x, z) + 0.05 + r() * lerp(0.4, 1.15, smooth(-1.6, 3, z)), q = lerp(0.15, 0.46, r()); if (y < top(x, z) - 0.35) s.add(rubble, k, [x, y, z], [r() * 0.5, r() * 6, r() * 0.4], [q * 0.9, q * 0.65, q * 1.35]); }
    }
    const f = (x: number, z: number) => ter.height(x, z);
    for (let c = 0; c < 4; c++) { let x = t.x0 + 0.05; while (x < t.x1 - 0.15) { const L = lerp(0.35, 0.72, r()); if (r() > c * 0.2) s.add(blocks, (r() * 6) | 0, [Math.min(x + L / 2, t.x1 - L / 2), f(17.5, -4) + 0.14 + c * 0.27, -4 + c * 0.045 + (r() - 0.5) * 0.06], [0, (r() - 0.5) * 0.15, (r() - 0.5) * 0.08], [L * 1.05, 0.3, 0.52]); x += L; } }
    for (let k = 0; k < 7; k++) s.add(blocks, k, [t.x0 + 0.25 + k * 0.42, f(17.5, 4.55) + 0.17, 4.55 + (r() - 0.5) * 0.12], [0, r() * 0.25, 0], [0.47, 0.42, 0.56]); // rear kerb
    for (let k = 0; k < 130; k++) { const x = lerp(t.x0 + 0.15, t.x1 - 0.15, r()), z = lerp(0.6, 4.2, r()), q = lerp(0.18, 0.48, r()); s.add(rubble, k, [x, f(x, z) + q * 0.18, z], [r() * 0.3, r() * 6, r() * 0.3], [q * 1.25, q * 0.6, q]); }
    s.flush(g, m);
    B.add(cyl(0.15, 0.15, 0.012, 24), xf([16.5, f(16.5, -3) + 0.03, -3]), { layer: LAYER.soil, tri: 1.5, tint: [0.2, 0.17, 0.14], ev: EV.recorded }); // post-pit, 0.3 m across
    const u = EXT_1984; loose(s2, ter, r, 40, () => [lerp(u.x0 + 0.15, u.x1 - 0.15, r()), lerp(-35, -24, r())], 0.2, 0.55);
    spoil(B, s2, ter, 12.4, 6.6, 2.6, 1.3, [1.0, 0.84, 0.62], r, 34); spoil(B, s2, ter, 12.2, -9.6, 2, 0.95, [1.15, 0.95, 0.66], r, 14); spoil(B, s2, ter, 22, 2.5, 2.2, 1.1, [0.95, 0.8, 0.6], r, 18);
    loose(s2, ter, r, 26, () => [lerp(7.4, 9.6, r()), lerp(6.4, 8.2, r())], 0.2, 0.5); s2.flush(g, m);
    const R = PAINT.red; rod(B, 16.25, f(16.4, 1.2), 1.2, 2, R); rod(B, 18.75, f(18.6, -2.3), -2.3, 2, R); rod(B, 17.6, f(17.6, -3.3) + 0.03, -3.3, 1, R, [0, 0.2, Math.PI / 2]); rod(B, 15.4, f(15.4, -7), -7, 2, R); rod(B, 3.1, f(3.1, 4.7), 4.7, 2, R); rod(B, 15.2, f(15.2, 8.1), 8.1, 2, R);
    barrow(B, xf([9.9, f(9.9, 9.3), 9.3], [0, 0.9, 0]), false); barrow(B, xf([-2.6, f(-2.6, 6.2), 6.2], [0, 2.5, 0]), false);
    for (const [x, z] of [[4.0, 7.9], [4.45, 8.15], [14.9, 9.2], [15.3, -8.4]]) bucket(B, xf([x, f(x, z), z], [0, x * 3, 0]), PAINT.black, 0.3);
    shovel(B, xf([11.2, f(11.2, 8.1) + 0.3, 8.2], [0.3, 0.8, 0.2])); level(B, xf([6.4, f(6.4, 11), 11], [0, 0.6, 0])); blockers.push([6.4, 11, 0.6]);
    // finds trays on a tarpaulin
    B.add(surface(20, 14, (a, b) => { const x = 2.2 + a * 3.2, z = 9.2 + b * 2.1; return [x, f(x, z) + 0.035 + Math.abs(fbm(x * 2, z * 2, 3)) * 0.05, z]; }), null, P([0.035, 0.06, 0.045], 0.3));
    for (const [x, z] of [[3, 10], [3.6, 10.1], [4.5, 10.5]]) { const y = f(x, z) + 0.09; B.add(box(0.46, 0.012, 0.32), xf([x, y, z], [0, x, 0]), P([0.4, 0.4, 0.37], 0.4)); for (const k of [-1, 1]) { B.add(box(0.46, 0.06, 0.012), xf([x, y, z], [0, x, 0]).multiply(xf([0, 0.03, k * 0.16])), P([0.4, 0.4, 0.37], 0.4)); B.add(box(0.012, 0.06, 0.32), xf([x, y, z], [0, x, 0]).multiply(xf([k * 0.23, 0.03, 0])), P([0.4, 0.4, 0.37], 0.4)); } }
    const L = (x: number) => stringline(B, ter, [[x, t.z0 - 0.3], [x, -11], [x, -6], [x, -3], [x, 0], [x, 4], [x, t.z1 + 0.3]], 0.16); L(t.x0 - 0.3); L(t.x1 + 0.3);
    B.add(box(0.24, 0.045, 4.2), xf([17.5, ter.surface(15.7, 6.2) + 0.06, 6.2], [0, Math.PI / 2, 0]), WOOD([1.1, 0.95, 0.75]));
    blockers.push([12.4, 6.6, 2.1], [12.2, -9.6, 1.6], [22, 2.5, 1.7], [9.9, 9.3, 0.7], [-2.6, 6.2, 0.7]);
  }
  if (era === 'present') {
    const st = new Stones(EV.recorded, [0.85, 0.87, 0.82]); loose(st, ter, r, 26, () => [(r() - 0.5) * 26, lerp(-9, 4, r())], 0.12, 0.42); st.flush(g, m);
    B.add(tube([[-3.4, ter.height(-3.4, 13.2) + 0.1, 13.2], [-2.5, ter.height(-2.5, 13.5) + 0.13, 13.5], [-1.6, ter.height(-1.6, 13.5) + 0.1, 13.5], [-0.7, ter.height(-0.7, 13.9) + 0.14, 13.9]], [0.1, 0.09, 0.07, 0.03], 8, 3, 0.2), null, { layer: LAYER.bark, tint: [1, 0.95, 0.85], ev: EV.none });
  }
  if (!B.empty) { const me = new THREE.Mesh(B.geometry(), m.obj); me.userData.depth = m.depthObj; g.add(me); }
  return { group: g, timber, blockers };
}
