import * as THREE from 'three';

/** Small seeded random generator so every visitor sees the same illustrative scene. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** smooth minimum with blend radius k */
export const smin = (a: number, b: number, k: number) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};

function hash2(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** value noise, 0..1 */
export function vnoise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash2(ix, iy), hash2(ix + 1, iy), fx), lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), fx), fy);
}
/** fractal noise centred on 0, roughly -1..1 */
export function fbm(x: number, y: number, oct = 4): number {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * (vnoise(x, y) * 2 - 1);
    n += a;
    a *= 0.5;
    const t = x * 1.6 + y * 1.2;
    y = y * 1.6 - x * 1.2;
    x = t + 17.3;
  }
  return s / n;
}

/** Texture-array layers, in file order. PLAIN is a flat layer for painted or metal props. */
export const LAYER = { soil: 0, grass: 1, litter: 2, stone: 3, bark: 4, timber: 5, plain: 6 } as const;
export const LAYER_FILES = ['soil', 'grass', 'litter', 'stone', 'bark', 'timber'];

/** Evidence classes carried on every vertex, so the overlay works on real geometry. */
export const EV = { none: 0, recorded: 1, reconstruction: 2, hypothesis: 3, modern: 4 } as const;

export type V3 = [number, number, number];
export interface Surf {
  layer: number;
  /** linear multiplier on the texture (or the colour itself on the plain layer) */
  tint?: V3;
  gloss?: number;
  /** >0: triplanar repeats per metre. 0: use uv */
  tri?: number;
  ev?: number;
  /** freshly dug or cut: carries no moss */
  clean?: boolean;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3();
export function xf(p: V3, r: V3 = [0, 0, 0], s: V3 | number = 1): THREE.Matrix4 {
  const sc: V3 = typeof s === 'number' ? [s, s, s] : s;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    _q.setFromEuler(_e.set(r[0], r[1], r[2], 'YXZ')).clone(),
    new THREE.Vector3(...sc),
  );
}
void _m; void _p; void _s;

/** Raw triangle soup of one shape, before it is placed. */
export interface Shape { p: number[]; n: number[]; uv: number[]; i: number[] }

/** Accumulates placed shapes that share the world material into one buffer. */
export class Builder {
  p: number[] = []; n: number[] = []; uv: number[] = []; t: number[] = []; m: number[] = []; i: number[] = [];

  add(sh: Shape, mat: THREE.Matrix4 | null, s: Surf): this {
    const base = this.p.length / 3, e = mat ? mat.elements : null, c = s.tint ?? [1, 1, 1];
    // normal matrix for rotation * non-uniform scale = columns divided by their squared length
    let l0 = 1, l1 = 1, l2 = 1;
    if (e) {
      l0 = e[0] ** 2 + e[1] ** 2 + e[2] ** 2; l1 = e[4] ** 2 + e[5] ** 2 + e[6] ** 2; l2 = e[8] ** 2 + e[9] ** 2 + e[10] ** 2;
    }
    for (let k = 0; k < sh.p.length; k += 3) {
      let x = sh.p[k], y = sh.p[k + 1], z = sh.p[k + 2], a = sh.n[k], b = sh.n[k + 1], d = sh.n[k + 2];
      if (e) {
        const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13];
        z = e[2] * x + e[6] * y + e[10] * z + e[14]; x = X; y = Y;
        a /= l0; b /= l1; d /= l2;
        const A = e[0] * a + e[4] * b + e[8] * d, B = e[1] * a + e[5] * b + e[9] * d;
        d = e[2] * a + e[6] * b + e[10] * d; a = A; b = B;
        const l = Math.hypot(a, b, d) || 1; a /= l; b /= l; d /= l;
      }
      this.p.push(x, y, z); this.n.push(a, b, d);
      this.t.push(c[0], c[1], c[2], s.gloss ?? 0.1);
      this.m.push(s.layer, s.tri ?? 0, s.ev ?? 0, s.clean ? 1 : 0);
    }
    for (const u of sh.uv) this.uv.push(u);
    for (const q of sh.i) this.i.push(q + base);
    return this;
  }
  get empty() { return this.i.length === 0; }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.t, 4));
    g.setAttribute('mat', new THREE.Float32BufferAttribute(this.m, 4));
    g.setIndex(new THREE.Uint32BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Recompute normals. `crease` splits nothing: use flat() for faceted shapes. */
export function smoothNormals(s: Shape): Shape {
  const n = new Array(s.p.length).fill(0), { p, i } = s;
  for (let k = 0; k < i.length; k += 3) {
    const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const q of [a, b, c]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; }
  }
  for (let k = 0; k < n.length; k += 3) {
    const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1;
    n[k] /= l; n[k + 1] /= l; n[k + 2] /= l;
  }
  s.n = n;
  return s;
}
export function flat(s: Shape): Shape {
  const o: Shape = { p: [], n: [], uv: [], i: [] };
  for (const q of s.i) {
    o.i.push(o.p.length / 3);
    o.p.push(s.p[q * 3], s.p[q * 3 + 1], s.p[q * 3 + 2]);
    o.uv.push(s.uv[q * 2], s.uv[q * 2 + 1]);
  }
  return smoothNormals(o);
}
/** Averages normals only across faces closer than `deg`, keeping broken arrises crisp */
export function creased(s: Shape, deg = 32): Shape {
  const f = flat(s), c = Math.cos((deg * Math.PI) / 180), at = new Map<string, number[]>(), key = (k: number) => `${f.p[k * 3].toFixed(4)},${f.p[k * 3 + 1].toFixed(4)},${f.p[k * 3 + 2].toFixed(4)}`, n = f.n.slice();
  for (let k = 0; k < f.i.length; k++) { const q = key(k); (at.get(q) ?? at.set(q, []).get(q)!).push(k); }
  for (const l of at.values()) for (const a of l) {
    let x = 0, y = 0, z = 0; for (const b of l) if (f.n[a * 3] * f.n[b * 3] + f.n[a * 3 + 1] * f.n[b * 3 + 1] + f.n[a * 3 + 2] * f.n[b * 3 + 2] > c) { x += f.n[b * 3]; y += f.n[b * 3 + 1]; z += f.n[b * 3 + 2]; }
    const m = Math.hypot(x, y, z) || 1; n[a * 3] = x / m; n[a * 3 + 1] = y / m; n[a * 3 + 2] = z / m;
  }
  f.n = n; return f;
}
/** (nu+1)*(nv+1) surface from f(u,v) -> point; uv scaled by su, sv */
export function surface(nu: number, nv: number, f: (u: number, v: number) => V3, su = 1, sv = 1, flip = false): Shape {
  const s: Shape = { p: [], n: [], uv: [], i: [] };
  for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) {
    s.p.push(...f(a / nu, b / nv)); s.uv.push((a / nu) * su, (b / nv) * sv);
  }
  const w = nv + 1;
  for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
    const q = a * w + b;
    if (flip) s.i.push(q, q + 1, q + w, q + 1, q + w + 1, q + w); else s.i.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
  }
  return smoothNormals(s);
}
/** axis-aligned box centred on the origin; uv in metres */
export function box(w: number, h: number, d: number): Shape {
  const s: Shape = { p: [], n: [], uv: [], i: [] }, x = w / 2, y = h / 2, z = d / 2;
  const f: [V3, V3, V3, V3][] = [
    [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]],
    [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]], [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]],
    [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]], [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]],
  ];
  f.forEach((q, k) => {
    const b = s.p.length / 3, U = k === 2 || k === 3 ? d : w, V = k > 3 ? d : h;
    q.forEach((v) => s.p.push(...v));
    s.uv.push(0, 0, U, 0, U, V, 0, V);
    s.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  return smoothNormals(s);
}
/** tapered cylinder standing on y=0 with optional wobble; uv.v in metres */
export function cyl(r0: number, r1: number, h: number, seg = 12, caps = true, wob = 0, seed = 1, rows = 1): Shape {
  const s = surface(seg, rows, (u, v) => {
    const a = -u * Math.PI * 2, k = 1 + (wob ? fbm(Math.cos(a) * 1.7 + seed * 9, Math.sin(a) * 1.7 + v * h * 0.7, 3) * wob : 0), r = lerp(r0, r1, v) * k;
    const dx = wob ? fbm(seed * 5.1, v * h * 0.5, 2) * wob * 0.4 * v : 0;
    return [Math.cos(a) * r + dx, v * h, Math.sin(a) * r];
  }, Math.max(1, Math.round(r0 * 7)) || 1, h);
  // weld the seam normal
  const w = rows + 1;
  for (let k = 0; k < w; k++) for (let c = 0; c < 3; c++) {
    const a = k * 3 + c, b = (seg * w + k) * 3 + c, m = s.n[a] + s.n[b]; s.n[a] = s.n[b] = m;
  }
  if (caps) for (const v of [0, rows]) {
    const b = s.p.length / 3, up = v ? 1 : -1;
    s.p.push(0, v ? h : 0, 0); s.n.push(0, up, 0); s.uv.push(0.5, 0.5);
    for (let k = 0; k <= seg; k++) {
      const q = (k * w + v) * 3;
      s.p.push(s.p[q], s.p[q + 1], s.p[q + 2]); s.n.push(0, up, 0); s.uv.push(0.5 + s.p[q], 0.5 + s.p[q + 2]);
      if (k < seg) v ? s.i.push(b, b + 1 + k, b + 2 + k) : s.i.push(b, b + 2 + k, b + 1 + k);
    }
  }
  return s;
}
/** lathe of a [radius, y] profile over an angular range */
export function lathe(pr: [number, number][], a0: number, a1: number, seg: number, flip = false): Shape {
  return surface(seg, pr.length - 1, (u, v) => {
    const a = lerp(a0, a1, u), q = pr[Math.round(v * (pr.length - 1))];
    return [Math.cos(a) * q[0], q[1], Math.sin(a) * q[0]];
  }, 1, 1, flip);
}

/** An angular, weathered sandstone block. Unit size; blocky=1 squared, 0 boulder. */
export function stoneShape(seed: number, blocky = 0.8, n = 6, rough = 0.09): Shape {
  const s: Shape = { p: [], n: [], uv: [], i: [] }, idx = new Map<string, number>(), r = rng(seed * 7919 + 3);
  const cut: V3[] = []; // random planes chop corners for broken faces
  const cd: number[] = [];
  for (let k = 0; k < 11; k++) {
    const v: V3 = [r() * 2 - 1, (r() * 2 - 1) * 0.8, r() * 2 - 1], l = Math.hypot(...v) || 1;
    cut.push([v[0] / l, v[1] / l, v[2] / l]); cd.push(lerp(0.47, 0.64, r()));
  }
  const vert = (x: number, y: number, z: number) => {
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`, f = idx.get(key);
    if (f !== undefined) return f;
    const l = Math.hypot(x, y, z), c = 0.5 / l; // blend cube with sphere to round the edges
    const round = lerp(0.6, 0.03, blocky);
    let X = lerp(x, x * c * 1.12, round), Y = lerp(y, y * c * 1.12, round), Z = lerp(z, z * c * 1.12, round);
    for (let k = 0; k < 11; k++) {
      const d = X * cut[k][0] + Y * cut[k][1] + Z * cut[k][2] - cd[k];
      if (d > 0) { X -= cut[k][0] * d; Y -= cut[k][1] * d; Z -= cut[k][2] * d; }
    }
    const q = 1 + (fbm(X * 2.3 + seed * 3.7 + Z * 1.9, Y * 3.1 + Z * 2.1 + seed, 3)) * rough * 1.5;
    const id = s.p.length / 3; s.p.push(X * q, Y * q, Z * q); s.uv.push(X, Y); idx.set(key, id); return id;
  };
  for (let f = 0; f < 6; f++) for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const at = (i: number, j: number) => {
      const u = i / n - 0.5, v = j / n - 0.5;
      return f === 0 ? vert(u, v, 0.5) : f === 1 ? vert(-u, v, -0.5) : f === 2 ? vert(0.5, v, -u) : f === 3 ? vert(-0.5, v, u) : f === 4 ? vert(u, 0.5, -v) : vert(u, -0.5, v);
    };
    const A = at(a, b), B = at(a + 1, b), C = at(a + 1, b + 1), D = at(a, b + 1);
    s.i.push(A, B, C, A, C, D);
  }
  return blocky > 0.1 ? creased(s, 30) : smoothNormals(s);
}
