import * as THREE from 'three';
import { bank, CLEAR_1938, EraId, GATE, natural, Terrain, TRENCH_1938, TRENCH_1984 } from './Terrain';
import { addPanel, clipboard, PAINT, sectionPanel, trowel } from './Structures';
import { box, Builder, clamp, cyl, EV, fbm, LAYER, lathe, lerp, rng, Shape, smooth, smoothNormals, stoneShape, surface, V3, xf } from './util';

/** Original procedural proxies for the objects people can inspect. None is a scan of a real find. */
const plain = (tint: V3, gloss = 0.2) => ({ layer: LAYER.plain, tint, gloss });

function jag(seed: number, t: number) { return fbm(t * 3 + seed, seed * 1.7, 2) * 0.55 + fbm(t * 11 + seed, 4, 2) * 0.22; }
/** A broken piece of a thrown or coil-built pot: outer and inner skins plus fracture faces */
function sherd(B: Builder, seed: number, prof: (v: number) => [number, number], thick: number, half: number, tri: number, col: (u: number, v: number, inner: boolean) => V3, edge: V3, gloss: number) {
  const N = 46, M = 40, low = (u: number) => 0.06 + 0.52 * Math.pow(Math.abs(u - 0.42) * 1.75, 1.5) + jag(seed + 5, u * 1.6) * 0.09;
  const pt = (u: number, v: number, inner: boolean): V3 => {
    const vv = lerp(clamp(low(u), 0, 0.92), 1, v), A = half * (0.82 + 0.2 * vv), a = lerp(-A - jag(seed, vv * 2) * 0.13, A + jag(seed + 9, vv * 2) * 0.13, u), [r, y] = prof(vv), q = (inner ? r - thick * (0.85 + 0.25 * vv) : r) + fbm(a * 9 + seed, vv * 7, 3) * 0.0011;
    return [Math.sin(a) * q, y - (inner && v > 0.97 ? 0.002 : 0), Math.cos(a) * q];
  };
  const paint = (s: Shape, f: (k: number) => V3, g: number) => { const o = B.t.length; B.add(s, null, { layer: LAYER.soil, tri, gloss: g }); for (let k = 0; k < s.p.length / 3; k++) { const c = f(k); B.t[o + k * 4] = c[0]; B.t[o + k * 4 + 1] = c[1]; B.t[o + k * 4 + 2] = c[2]; } };
  for (const inn of [false, true]) paint(surface(N, M, (u, v) => pt(u, v, inn), 1, 1, inn), (k) => col(Math.floor(k / (M + 1)) / N, (k % (M + 1)) / M, inn), gloss);
  const strip = (f: (t: number, i: boolean) => V3, n: number, e: V3) => paint(surface(n, 4, (t, w) => { const a = f(t, false), b = f(t, true), j = Math.sin(w * Math.PI) * 0.0011 * fbm(t * 40, w * 5 + seed, 2); return [lerp(a[0], b[0], w) + j, lerp(a[1], b[1], w) + j, lerp(a[2], b[2], w)]; }), () => e, 0.02);
  strip((t, i) => pt(t, 0, i), N, edge); strip((t, i) => pt(t, 1, i), N, col(0.5, 1, false)); strip((t, i) => pt(0, t, i), M, edge); strip((t, i) => pt(1, t, i), M, edge);
}
const curve = (p: [number, number][]) => (v: number): [number, number] => { const t = clamp(v) * (p.length - 1), k = Math.min(p.length - 2, Math.floor(t)), f = t - k, q = (i: number) => p[clamp(i, 0, p.length - 1)], c = (j: 0 | 1) => { const a = q(k - 1)[j], b = q(k)[j], d = q(k + 1)[j], e = q(k + 2)[j]; return 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f * f * f); }; return [c(0), c(1)]; };

function ironSherd(B: Builder) {
  const c = (u: number, v: number, i: boolean): V3 => { const n = fbm(u * 2.4, v * 2.2 + 3, 3), k = smooth(-0.5, 0.5, n + (v - 0.45) * 0.9); return i ? [0.22, 0.22, 0.24] : [lerp(0.5, 0.15, k), lerp(0.44, 0.155, k), lerp(0.42, 0.18, k)]; };
  sherd(B, 3, curve([[0.075, 0], [0.1, 0.035], [0.112, 0.07], [0.108, 0.098], [0.099, 0.106], [0.1, 0.112], [0.094, 0.121], [0.1, 0.134], [0.108, 0.141], [0.107, 0.146]]), 0.009, 0.62, 5.5, c, [0.34, 0.28, 0.22], 0.34);
}
function romanSherd(B: Builder) {
  const c = (u: number, v: number, i: boolean): V3 => { const n = smooth(0.2, 0.5, fbm(u * 5, v * 5, 3)); return i ? [0.95, 0.56, 0.4] : [lerp(1.0, 1.0, n), lerp(0.46, 0.82, n), lerp(0.32, 0.66, n)]; };
  sherd(B, 8, curve([[0.1, 0], [0.116, 0.03], [0.127, 0.058], [0.131, 0.064], [0.128, 0.07], [0.129, 0.092], [0.132, 0.1], [0.141, 0.106], [0.141, 0.116], [0.133, 0.119]]), 0.007, 0.5, 7, c, [1, 0.52, 0.36], 0.5);
}
function quern(B: Builder) {
  const R = 0.21, H = 0.075, f = (u: number, v: number, top: boolean): V3 => {
    const a = lerp(0.12, 1.75, u) + jag(4, v * 2) * 0.1 * (u < 0.5 ? 1 : -1) * Math.abs(u - 0.5) * 2, r = lerp(0.035 + 0.02 * jag(2, u * 3), R * (1 + 0.02 * fbm(u * 9, 2, 2)), v);
    const y = top ? H + 0.012 * v - 0.008 * smooth(0, 0.4, 1 - v) + Math.sin(r * 300 + fbm(a * 3, 1, 2)) * 0.0011 + fbm(a * 20, r * 90, 3) * 0.0022 : fbm(a * 8, r * 30, 3) * 0.006;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  const s = { layer: LAYER.stone, tri: 2.2, gloss: 0.03, tint: [0.42, 0.43, 0.46] as V3 };
  B.add(surface(50, 60, (u, v) => f(u, v, true), 1, 1, true), null, s); B.add(surface(30, 20, (u, v) => f(u, v, false)), null, s);
  const e = (g: (t: number) => [number, number]) => B.add(surface(34, 12, (t, w) => { const [u, v] = g(t), a = f(u, v, false), b = f(u, v, true), j = Math.sin(w * Math.PI) * fbm(t * 9, w * 5 + u, 3) * 0.012, x = lerp(a[0], b[0], w), z = lerp(a[2], b[2], w); return [x * (1 + j * 4), lerp(a[1], b[1], w), z * (1 + j * 4)]; }), null, s);
  e((t) => [0, t]); e((t) => [1, t]); e((t) => [t, 1]); e((t) => [t, 0]);
}
function groundBlock(B: Builder, ter: Terrain, x0: number, x1: number, z0: number, z1: number, step: number, base: number) {
  const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step), at = (u: number, v: number): V3 => { const x = lerp(x0, x1, u), z = lerp(z0, z1, v); return [x, ter.height(x, z), z]; };
  const top = surface(nx, nz, at, 1, 1, true), o = B.p.length / 3; B.add(top, null, { layer: LAYER.grass, tri: 0.6, gloss: 0.03, tint: [0.72, 0.68, 0.72] });
  for (let k = 0; k < top.p.length / 3; k++) { const x = top.p[k * 3], z = top.p[k * 3 + 2], w = ter.splat(x, z, Math.hypot(top.n[k * 3], top.n[k * 3 + 2]) / Math.max(0.2, Math.abs(top.n[k * 3 + 1]))), b = w[2] > 0.5 || w[3] > 0.3 ? 0 : w[1] > 0.6 ? 2 : 1; B.m[(o + k) * 4] = b; B.m[(o + k) * 4 + 2] = ter.evidenceAt(x, z); if (b === 0) { B.t[(o + k) * 4] = 0.95; B.t[(o + k) * 4 + 1] = 0.85; B.t[(o + k) * 4 + 2] = 0.68; } }
  const side = (f: (t: number) => [number, number], n: number, flip: boolean) => B.add(surface(n, 10, (t, v) => { const [x, z] = f(t); return [x, lerp(base, ter.height(x, z), v), z]; }, 1, 1, flip), null, { layer: LAYER.soil, tri: 0.6, tint: [0.82, 0.68, 0.5], gloss: 0.03 });
  side((t) => [lerp(x0, x1, t), z0], nx, true); side((t) => [lerp(x0, x1, t), z1], nx, false); side((t) => [x0, lerp(z0, z1, t)], nz, false); side((t) => [x1, lerp(z0, z1, t)], nz, true);
}
function cutaway(B: Builder, ter: Terrain, which: '1938' | '1984') {
  const t = which === '1938' ? { ...TRENCH_1938 } : { ...TRENCH_1984 }, r = rng(9); t.z0 = -13.4;
  const top = (x: number, z: number) => ter.surface(x, z), x = t.x0;
  addPanel(B, sectionPanel(which, t, 0, top)); // the soil face, with turf running back from it
  B.add(surface(80, 8, (u, v) => { const z = lerp(t.z0, t.z1, u), X = x - v * 2.6; return [X, top(X, z), z]; }), null, { layer: LAYER.grass, tri: 0.6, gloss: 0.03 });
  const S = { layer: LAYER.stone, tri: 1.2, gloss: 0.05 }, rub = [11, 12, 13].map((k) => stoneShape(k, 0.35, 5, 0.12)), blk = [1, 2, 3].map((k) => stoneShape(k, 0.9, 5, 0.07));
  if (which === '1984') {
    for (let k = 0; k < 150; k++) { const z = lerp(-1.6, 4.3, Math.sqrt(r())), y = natural(x, z) + 0.05 + r() * lerp(0.4, 1.15, smooth(-1.6, 3, z)), q = lerp(0.18, 0.5, r()); B.add(rub[k % 3], xf([x, y, z], [r() * 0.5, r() * 6, r() * 0.4], [q, q * 0.65, q * 1.35]), S); }
    for (let k = 0; k < 5; k++) B.add(blk[k % 3], xf([x + 0.05, natural(x, -4) + k * 0.28, -4 + k * 0.05], [0, 0.1 * k, 0], [0.6, 0.31, 0.6]), S);
    B.add(blk[1], xf([x, natural(x, 4.6) + 0.18, 4.6], [0, 0.1, 0], [0.6, 0.55, 0.7]), S);
  } else {
    for (let k = 0; k < 70; k++) { const z = lerp(-1.6, 3.4, r()), hi = lerp(0.95, 0.35, smooth(-1.6, 3.4, z)), q = lerp(0.16, 0.4, r()); B.add(rub[k % 3], xf([x, natural(x, z) + r() * hi, z], [r(), r() * 6, r() * 0.5], [q, q * 0.7, q * 1.4]), S); }
    B.add(blk[0], xf([x, natural(x, 3.6) + 0.14, 3.6], [0, 0.1, 0], [0.55, 0.52, 0.75]), S);
  }
  const base = Math.min(...Array.from({ length: 30 }, (_, k) => ter.height(x + 0.4, lerp(t.z0, t.z1, k / 29)))) - 0.5;
  B.add(surface(80, 1, (u, v) => { const z = lerp(t.z0, t.z1, u); return [x + 0.08, lerp(base, ter.height(x + 0.4, z) + 0.02, v), z]; }), null, { layer: LAYER.stone, tri: 0.6, tint: [0.95, 0.75, 0.48] });
  B.add(cyl(0.03, 0.03, 2, 10), xf([x + 0.3, ter.height(x + 0.4, 0.6), 0.6]), plain(which === '1938' ? PAINT.white : PAINT.red, 0.3));
}

export function buildModel(kind: string, ter: Terrain, timber: THREE.BufferGeometry | null): THREE.BufferGeometry {
  if (kind === 'timber' && timber) return timber;
  const B = new Builder(), r = rng(12), S = (tint: V3 = [1, 1, 1], tri = 1.1) => ({ layer: LAYER.stone, tri, tint, gloss: 0.05, ev: EV.none });
  const wall = (n: number, ruin: number) => { for (let c = 0; c < 6; c++) { let x = -1.5 + (c % 2) * 0.12; while (x < 1.35) { const L = lerp(0.35, 0.8, r()); if (r() > ruin * c * 0.12) B.add(stoneShape(1 + ((r() * 6) | 0), 0.9, 7, 0.08), xf([Math.min(x + L / 2, 1.5), 0.14 + c * 0.27, c * 0.04 + (r() - 0.5) * 0.06], [(r() - 0.5) * 0.06, (r() - 0.5) * 0.1, (r() - 0.5) * 0.06], [L * 1.06, 0.3, 0.52]), S()); x += L; } } B.add(surface(20, 14, (u, v) => { const x = lerp(-1.6, 1.6, u), z = lerp(0.12, 1.6, v); return [x, lerp(1.5, 1.95, v) - ruin * 0.5 * (1 - v) + fbm(x * 2, z * 2, 3) * 0.12, z]; }, 1, 1, true), null, { layer: LAYER.soil, tri: 0.7, tint: [1, 0.85, 0.62] }); B.add(surface(20, 14, (u, v) => { const x = lerp(-1.6, 1.6, u), y = lerp(-0.05, 1.5 - ruin * 0.5, v); return [x, y, 0.24 + fbm(x * 3, y * 3, 3) * 0.06]; }), null, { layer: LAYER.soil, tri: 0.7, tint: [1.1, 0.9, 0.62] }); void n; };
  switch (kind) {
    case 'bank': groundBlock(B, ter, 3, 9.5, -14, 9.5, 0.16, -4.4); break;
    case 'gate-block': groundBlock(B, ter, -8, 8, -11, 9, 0.17, -3.6); break;
    case 'socket': { const c = CLEAR_1938; groundBlock(B, ter, c.x0 - 0.5, c.x1 + 0.5, c.z0 - 0.4, c.z1 + 0.5, 0.05, -1.9);
      for (const [x, R] of [[-GATE.post, 0.5], [GATE.post, 0.38]]) for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.28 + 0.3, X = x + Math.cos(a) * R, Z = -0.7 + Math.sin(a) * R; B.add(stoneShape(k + 1, 0.85, 5, 0.08), xf([X, ter.height(X, Z) + 0.03, Z], [0, -a, 0.1], [0.17, 0.16, 0.28]), S()); } break; }
    case 'outcrop': [[0, 0, 2.3, 1.25, 1.5, 0.3], [-1.6, 0.5, 1.8, 1.7, 1.4, -0.2], [1.1, 0.8, 1.4, 0.75, 1.1, 0.6], [-0.4, 1.3, 2.4, 1.05, 1.2, 0.1]].forEach(([x, z, w, h, d, a], k) => B.add(stoneShape(21 + (k % 3), 0.75, 20, 0.13), xf([x, h * 0.42, z], [0.05, a, 0.05], [w, h, d]), S([1, 0.98, 0.92], 0.6))); break;
    case 'revetment': wall(6, 0); break;
    case 'robbed': wall(6, 2.1); B.add(stoneShape(3, 0.9, 10, 0.08), xf([0.4, 0.22, -1.05], [0.05, 0.5, 0.04], [0.8, 0.42, 0.55]), S()); for (let k = 0; k < 4; k++) B.add(stoneShape(12 + k, 0.4, 7, 0.12), xf([-1 + k * 0.45, 0.1, -0.6 - r() * 0.6], [r(), r() * 6, 0], [0.34, 0.2, 0.28]), S()); break;
    case 'iron-sherd': ironSherd(B); break;
    case 'roman-sherd': romanSherd(B); break;
    case 'quern': quern(B); break;
    case 'slingstone': B.add(surface(56, 40, (u, v) => { const a = -u * 6.2832, b = (v - 0.5) * Math.PI, x = Math.cos(a) * Math.cos(b), y = Math.sin(b), z = Math.sin(a) * Math.cos(b), q = 1 + fbm(x * 1.4 + 3, y * 1.4 + z * 1.1, 3) * 0.09 + fbm(x * 9, y * 9 + z * 7, 2) * 0.006; return [x * 0.027 * q, y * 0.019 * q, z * 0.022 * q]; }), null, { layer: LAYER.soil, tri: 9, tint: [0.95, 1.0, 1.12], gloss: 0.3 }); break;
    case 'survey-1938': for (let k = 0; k < 4; k++) B.add(cyl(0.0175, 0.0175, 0.125, 18), xf([-0.25 + k * 0.125, 0.02, -0.12], [0, 0, -Math.PI / 2]), plain(k % 2 ? PAINT.white : PAINT.black, 0.4)); trowel(B, xf([0, 0.012, 0.03], [0, Math.PI / 2 - 0.25, 0])); break;
    case 'kit-1984': clipboard(B, xf([-0.16, 0, 0], [0, 0.16, 0])); trowel(B, xf([0.12, 0.012, 0.02], [0, 0.3, 0])); for (let k = 0; k < 4; k++) B.add(cyl(0.0125, 0.0125, 0.1, 16), xf([0.24, 0.013, -0.2 + k * 0.1], [Math.PI / 2, 0, 0.05]), plain(k % 2 ? PAINT.white : PAINT.red, 0.4)); B.add(lathe([[0.012, 0], [0.034, 0], [0.036, 0.008], [0.036, 0.016], [0.012, 0.016]], 0, 6.283, 26), xf([0.13, 0, -0.17]), plain([0.55, 0.4, 0.04], 0.5)); break;
    case 'report': { const c = plain([0.23, 0.27, 0.2], 0.12); B.add(box(0.155, 0.003, 0.235), xf([0, 0, 0]), c); B.add(box(0.15, 0.014, 0.229), xf([0.001, 0.0085, 0]), plain([0.72, 0.67, 0.55], 0.05)); B.add(box(0.155, 0.003, 0.235), xf([0, 0.017, 0]), c); B.add(box(0.012, 0.02, 0.235), xf([-0.077, 0.0085, 0]), plain([0.16, 0.07, 0.045], 0.25)); B.add(box(0.08, 0.0006, 0.045), xf([0.01, 0.0188, -0.05]), plain([0.68, 0.62, 0.48], 0.05)); break; }
    case 'photo': B.add(box(0.26, 0.004, 0.21), null, plain([0.34, 0.31, 0.26], 0.05)); B.add(box(0.216, 0.0012, 0.166), xf([0, 0.0026, -0.006]), plain([0.72, 0.7, 0.64], 0.3)); B.add(box(0.2, 0.0012, 0.15), xf([0, 0.0032, -0.006]), plain([0.27, 0.27, 0.26], 0.6)); break;
    case 'section-1938': cutaway(B, ter, '1938'); break;
    case 'section-1984': cutaway(B, ter, '1984'); break;
    case 'raft': { for (let k = 0; k < 90; k++) { const x = (r() - 0.5) * 2.8, z = lerp(-0.6, 2.2, r()), q = lerp(0.2, 0.5, r()); B.add(stoneShape(11 + (k % 4), 0.35, 5, 0.12), xf([x, q * 0.22 + r() * 0.12, z], [r() * 0.3, r() * 6, r() * 0.3], [q * 1.25, q * 0.6, q]), S()); } for (let k = 0; k < 7; k++) B.add(stoneShape(1 + (k % 6), 0.9, 7, 0.08), xf([-1.3 + k * 0.43, 0.2, 2.5], [0, r() * 0.25, 0], [0.48, 0.44, 0.58]), S()); B.add(box(3.1, 0.1, 3.7), xf([0, -0.03, 0.9]), { layer: LAYER.soil, tri: 0.7, tint: [0.62, 0.62, 0.6] }); break; }
    case 'stump': B.add(cyl(0.13, 0.06, 0.42, 26, true, 0.5, 3, 16), null, { layer: LAYER.timber, tint: [0.62, 0.57, 0.5], gloss: 0.02 }); break;
    case 'postpit': { // cut in half to show the profile
      const s = { layer: LAYER.soil, tri: 1.4, gloss: 0.03 };
      B.add(lathe([[0, -0.6], [0.14, -0.59], [0.15, -0.3], [0.155, 0], [0.62, 0.01], [0.62, -0.95], [0, -0.95]], 0, Math.PI, 40), null, { ...s, tint: [0.62, 0.63, 0.62] });
      B.add(surface(60, 40, (u, v) => { const x = lerp(-0.62, 0.62, u), y = lerp(-0.95, 0.0, v); return [x, y, -0.002 + fbm(x * 9, y * 9, 3) * 0.008]; }), null, { ...s, tint: [1.2, 0.95, 0.6] });
      B.add(surface(20, 30, (u, v) => { const x = lerp(-0.15, 0.15, u), y = lerp(-0.6, 0.02, v); return [x, y, -0.016 + fbm(x * 12, y * 12, 3) * 0.008]; }), null, { ...s, tint: [0.3, 0.26, 0.21] });
      B.add(surface(60, 4, (u, v) => { const x = lerp(-0.62, 0.62, u), y = lerp(-0.07, 0.012, v); return [x, y, -0.013 + fbm(x * 9, y * 9, 3) * 0.006]; }), null, { ...s, tint: [0.62, 0.63, 0.62] }); break; }
    default: B.add(stoneShape(5, 0.8, 10), null, S());
  }
  void bank; void smoothNormals;
  return B.geometry();
}
