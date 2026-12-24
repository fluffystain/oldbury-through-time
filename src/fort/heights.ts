/** Illustrative height field for the whole hill: a smooth hill shaped to the plan's 500 ft and 600 ft contours, plus banks and ditches. */
import { clamp, fbm, lerp, smooth, vnoise } from '../world/util';
import { EDGE, EdgeKind, insideFort, lineDist, NE_GATE, OUTLINE, POND, px, S_GATE, segDist, STREAM, XZ } from './geo';

const GRID = { x0: -1100, z0: -620, x1: 640, z1: 1900, step: 3 };
const nx = Math.floor((GRID.x1 - GRID.x0) / GRID.step) + 1, nz = Math.floor((GRID.z1 - GRID.z0) / GRID.step) + 1;
interface Field { base: Float32Array; bank: Float32Array; ditch: Float32Array; signed: Float32Array }
let F: Field | null = null;

/** bank height, ditch depth, outside fall (m), fall distance (m) */
const KIND: Record<EdgeKind, [number, number, number, number]> = { n: [1.8, 1.3, 14, 120], ne: [1.8, 1.3, 8, 90], e: [0.55, 0, 38, 75], s: [1.9, 1.4, 22, 110], sw: [2.7, 2.2, 24, 140], w: [2.6, 2.0, 18, 130] };
/** 500 ft crosses the north of the fort and 600 ft rings the southern summit; the north-east gate is taken as about 440 ft */
const RISE: [number, number][] = [[-500, -14], [-120, -4], [0, 0], [374, 18.3], [700, 29], [1000, 47], [1130, 51], [1230, 44], [1500, 12], [2000, -12]];
const rise = (Z: number) => { let i = 1; while (i < RISE.length - 1 && RISE[i][0] < Z) i++; const [a, b] = RISE[i - 1], [c, d] = RISE[i]; return lerp(b, d, clamp((Z - a) / (c - a))); };
const SUMMIT = px(474, 868);

function compute(): Field {
  const base = new Float32Array(nx * nz), bank = new Float32Array(nx * nz), ditch = new Float32Array(nx * nz), signed = new Float32Array(nx * nz);
  const E = OUTLINE.length;
  for (let j = 0; j < nz; j++) {
    const Z = GRID.z0 + j * GRID.step;
    // inside runs along this row
    const cross: number[] = []; for (let i = 0, k = E - 1; i < E; k = i++) { const a = OUTLINE[i], b = OUTLINE[k]; if (a[1] > Z !== b[1] > Z) cross.push(((b[0] - a[0]) * (Z - a[1])) / (b[1] - a[1]) + a[0]); }
    for (let i = 0; i < nx; i++) {
      const X = GRID.x0 + i * GRID.step; let best = 1e9, seg = 0, t = 0;
      for (let s = 0; s < E; s++) { const [d, u] = segDist(X, Z, OUTLINE[s], OUTLINE[(s + 1) % E]); if (d < best) { best = d; seg = s; t = u; } }
      const inside = cross.filter((c) => c > X).length % 2 === 1, sd = inside ? -best : best;
      // blend the character of neighbouring stretches so there are no steps between them
      const near = t < 0.5 ? (seg + E - 1) % E : (seg + 1) % E, w = 0.5 - Math.abs(t - 0.5), mix = smooth(0, 0.35, w);
      const A = KIND[EDGE[seg]], B = KIND[EDGE[near]], K = A.map((v, q) => lerp((v + B[q]) / 2, v, mix));
      const gate = smooth(4, 13, Math.hypot(X - S_GATE[0], Z - S_GATE[1])) * smooth(4, 16, Math.hypot(X - NE_GATE[0], Z - NE_GATE[1]));
      const rough = fbm(X * 0.013 + 4, Z * 0.013, 3), fall = sd > 3 ? K[2] * smooth(3, K[3], sd) + 0.045 * Math.max(0, sd - K[3] * 0.6) : 0;
      let h = rise(Z) + rough * 2.6 + fbm(X * 0.07, Z * 0.07, 2) * 0.35 + 3.5 * (1 - smooth(20, 150, Math.hypot(X - SUMMIT[0], Z - SUMMIT[1])));
      const sv = lineDist(X, Z, STREAM); h -= 2.4 * (1 - smooth(2, 45, sv)) * smooth(-30, 30, -sd + 20) + 0.5 * (1 - smooth(0.5, 2.5, sv));
      h -= 1.1 * (1 - smooth(5, 11, Math.hypot(X - POND[0], Z - POND[1])));
      h -= fall + (sd > 25 ? fbm(X * 0.006, Z * 0.006, 4) * 9 * smooth(25, 120, sd) : 0);
      const wob = 1 + fbm(X * 0.04, Z * 0.04 + 9, 2) * 0.45;
      let bk = K[0] * wob * Math.pow(Math.max(0, 1 - ((sd + 3.5) / 8) ** 2), 1.4), dt = -K[1] * wob * (1 - smooth(1.8, 5, Math.abs(sd - 8)));
      if (EDGE[seg] === 'sw') { bk += 1.7 * wob * Math.pow(Math.max(0, 1 - ((sd - 17) / 6) ** 2), 1.4); dt += -1.7 * wob * (1 - smooth(1.5, 4, Math.abs(sd - 25))); }
      const k = j * nx + i; base[k] = h; bank[k] = bk * gate; ditch[k] = dt * gate; signed[k] = sd;
    }
  }
  return { base, bank, ditch, signed };
}
const field = () => (F ??= compute());
function sample(a: Float32Array, X: number, Z: number): number {
  const u = clamp((X - GRID.x0) / GRID.step, 0, nx - 1.001), v = clamp((Z - GRID.z0) / GRID.step, 0, nz - 1.001), i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * nx + i;
  return lerp(lerp(a[k], a[k + 1], p), lerp(a[k + nx], a[k + nx + 1], p), q);
}
/** distance outside (+) or inside (-) the rampart line, and the size of bank and ditch here */
export const signedDistance = (X: number, Z: number) => sample(field().signed, X, Z);
export const bankAt = (X: number, Z: number) => sample(field().bank, X, Z);
export const ditchAt = (X: number, Z: number) => sample(field().ditch, X, Z);
export const inFort = insideFort;
export function ramparts(X: number, Z: number, kb: number, kd: number): number {
  return farHeight(X, Z) + bankAt(X, Z) * kb + ditchAt(X, Z) * kd;
}
/** beyond the near hills: the low Weald one way, the Downs far off */
export function farHeight(X: number, Z: number): number {
  const c: XZ = [-250, 600], r = Math.hypot(X - c[0], Z - c[1]);
  const near = sample(field().base, X, Z), k = smooth(850, 1500, r);
  const hills = -34 + fbm(X * 0.0017 + 2, Z * 0.0017, 4) * 44 + smooth(1500, 3600, r) * 110 * (0.6 + 0.8 * vnoise(X * 0.0011, Z * 0.0011 + 7));
  return lerp(near, hills, k);
}
