/** Villagers and animals built in code and posed on skeletons. They are imagined people, not likenesses. */
import * as THREE from 'three';
import type { Materials } from '../world/Materials';
import { rng, V3 } from '../world/util';
import { BONES, Joints, mix3, P3, Pose, Rig, smooth01 } from '../people/rig';
import { skinMaterials } from '../people/skin';

/** soft-jointed geometry: every vertex follows up to two bones */
class Skin {
  p: number[] = []; n: number[] = []; t: number[] = []; b: number[] = []; w: number[] = []; i: number[] = [];
  private v(p: V3, n: V3, c: V3, bone: number, other = bone, k = 0) { this.p.push(...p); this.n.push(...n); this.t.push(c[0], c[1], c[2], 1); this.b.push(bone, other, 0, 0); this.w.push(1 - k, k, 0, 0); return this.p.length / 3 - 1; }
  /** tube through points; bone weights blend towards `prev`/`next` at the ends */
  limb(pts: V3[], radii: [number, number][], colour: V3, bone: number, prev = bone, next = bone, seg = 9, rough = 0) {
    const rows: number[][] = [], A = new THREE.Vector3(), U = new THREE.Vector3(), W = new THREE.Vector3(), r = rng(bone * 97 + pts.length);
    pts.forEach((p, k) => {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)]; A.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      U.set(0, 0, 1); if (Math.abs(A.z) > 0.9) U.set(0, 1, 0); U.addScaledVector(A, -U.dot(A)).normalize(); W.crossVectors(A, U);
      const [rx, rz] = radii[k], t = k / (pts.length - 1), other = t < 0.5 ? prev : next, mix = other === bone ? 0 : Math.max(0, 0.5 - (t < 0.5 ? t : 1 - t) * 2.2), row: number[] = [];
      for (let s = 0; s <= seg; s++) {
        const g = (s / seg) * 6.2832, c = Math.cos(g), sn = Math.sin(g), j = 1 + (rough && s < seg ? (r() - 0.5) * rough : 0);
        const off = [W.x * c * rx + U.x * sn * rz, W.y * c * rx + U.y * sn * rz, W.z * c * rx + U.z * sn * rz], nm = [W.x * c / rx + U.x * sn / rz, W.y * c / rx + U.y * sn / rz, W.z * c / rx + U.z * sn / rz], l = Math.hypot(nm[0], nm[1], nm[2]) || 1;
        row.push(this.v([p[0] + off[0] * j, p[1] + off[1] * j, p[2] + off[2] * j], [nm[0] / l, nm[1] / l, nm[2] / l], colour, bone, other, mix));
      }
      rows.push(row);
    });
    for (let k = 0; k < rows.length - 1; k++) for (let s = 0; s < seg; s++) { const a = rows[k][s], b = rows[k][s + 1], c = rows[k + 1][s], d = rows[k + 1][s + 1]; this.i.push(a, b, c, b, d, c); }
    for (const [row, k, dir] of [[rows[0], 0, -1], [rows[rows.length - 1], pts.length - 1, 1]] as [number[], number, number][]) {
      const q = pts[k], a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, nm: V3 = [(dir * (b[0] - a[0])) / l, (dir * (b[1] - a[1])) / l, (dir * (b[2] - a[2])) / l];
      const c = this.v([q[0] + nm[0] * radii[k][0] * 0.35, q[1] + nm[1] * radii[k][0] * 0.35, q[2] + nm[2] * radii[k][0] * 0.35], nm, colour, bone);
      for (let s = 0; s < seg; s++) this.i.push(c, row[s], row[s + 1]);
    }
  }
  ball(c: V3, r: V3, colour: V3, bone: number, seg = 10, rough = 0, from = 0, to = 1) {
    const n = 6, pts: V3[] = [], rad: [number, number][] = [];
    for (let k = 0; k <= n; k++) { const a = -Math.PI / 2 + Math.PI * (from + ((to - from) * k) / n); pts.push([c[0], c[1] + Math.sin(a) * r[1], c[2]]); rad.push([Math.max(0.004, Math.cos(a) * r[0]), Math.max(0.004, Math.cos(a) * r[2])]); }
    this.limb(pts, rad, colour, bone, bone, bone, seg, rough);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(this.t, 4));
    g.setAttribute('bones', new THREE.Float32BufferAttribute(this.b, 4)); g.setAttribute('weights', new THREE.Float32BufferAttribute(this.w, 4)); g.setIndex(new THREE.Uint32BufferAttribute(this.i, 1));
    return g;
  }
}
const B = (n: string) => BONES.indexOf(n);
const mid = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export interface Look { skin: V3; hair: V3; top: V3; legs: V3; dress: boolean; long: boolean; cloak?: V3; height: number }
export function joints(height: number): Joints {
  const k = height / 1.72, s = (p: V3): P3 => [p[0] * k, p[1] * k, p[2] * k];
  return { pelvis: s([0, 0.93, 0]), spine: s([0, 1.06, 0]), chest: s([0, 1.23, 0]), neck: s([0, 1.45, -0.01]), head: s([0, 1.53, 0]), top: s([0, 1.72, 0]), sh: s([0.18, 1.37, -0.01]), el: s([0.25, 1.11, -0.02]), wr: s([0.29, 0.87, 0.01]), tip: s([0.3, 0.74, 0.02]), hip: s([0.09, 0.91, 0]), kn: s([0.1, 0.5, 0.005]), an: s([0.11, 0.09, -0.01]), toe: s([0.12, 0.02, 0.14]) };
}
function person(L: Look): THREE.BufferGeometry {
  const S = new Skin(), J = joints(L.height), k = L.height / 1.72, m = (p: P3, s: number): V3 => [p[0] * s, p[1], p[2]], R = (x: number, z = x): [number, number] => [x * k, z * k];
  S.limb([mid(J.pelvis, J.hip as V3, 0), J.spine, J.chest, mid(J.chest, J.neck, 0.55), mid(J.chest, J.neck, 0.92)], [R(0.135, 0.1), R(0.12, 0.09), R(0.15, 0.105), R(0.165, 0.1), R(0.06, 0.055)], L.top, B('chest'), B('pelvis'), B('chest'), 12);
  S.ball([0, J.pelvis[1], 0], [0.14 * k, 0.11 * k, 0.11 * k], L.legs, B('pelvis'));
  S.limb([mid(J.neck, J.head, -0.3), J.head], [R(0.048), R(0.046)], L.skin, B('neck'), B('chest'), B('head'), 8);
  const hy = (J.head[1] + J.top[1]) / 2;
  S.ball([0, hy, 0.012 * k], [0.082 * k, 0.108 * k, 0.094 * k], L.skin, B('head'), 12);
  S.ball([0, hy + 0.022 * k, -0.008 * k], [0.094 * k, 0.102 * k, 0.106 * k], L.hair, B('head'), 12, 0.08, 0.48, 1);
  S.ball([0, hy - 0.015 * k, -0.045 * k], [0.086 * k, L.long ? 0.15 * k : 0.09 * k, 0.062 * k], L.hair, B('head'), 10, 0.12);
  S.ball([0, hy - 0.012 * k, 0.104 * k], [0.013 * k, 0.024 * k, 0.018 * k], L.skin, B('head'), 6);
  for (const s of [-1, 1]) S.ball([s * 0.03 * k, hy + 0.012 * k, 0.1 * k], [0.011 * k, 0.007 * k, 0.006 * k], [0.03, 0.02, 0.015], B('head'), 6);
  for (const [s, side] of [[1, 'l'], [-1, 'r']] as [number, string][]) {
    const sh = m(J.sh, s), el = m(J.el, s), wr = m(J.wr, s), tip = m(J.tip, s), up = B(`${side}Upper`), fo = B(`${side}Fore`), ha = B(`${side}Hand`);
    S.limb([mid(sh, [0, sh[1], 0], 0.25), mid(sh, el, 0.4), el], [R(0.066), R(0.048), R(0.038)], L.top, up, B('chest'), fo);
    S.limb([el, mid(el, wr, 0.4), wr], [R(0.04), R(0.037), R(0.024)], mix3(L.top, L.skin, 0.65) as V3, fo, up, ha, 8);
    S.limb([wr, mid(wr, tip, 0.45), tip], [R(0.026, 0.02), R(0.038, 0.018), R(0.012, 0.01)], L.skin, ha, fo, ha, 7);
    const hip = m(J.hip, s), kn = m(J.kn, s), an = m(J.an, s), toe = m(J.toe, s), th = B(`${side}Thigh`), sn = B(`${side}Shin`), ft = B(`${side}Foot`);
    S.limb([hip, mid(hip, kn, 0.45), kn], [R(0.088), R(0.072), R(0.052)], L.legs, th, B('pelvis'), sn);
    S.limb([kn, mid(kn, an, 0.35), an], [R(0.052), R(0.056), R(0.033)], L.legs, sn, th, ft);
    S.limb([[an[0], an[1] * 0.75, an[2] - 0.05 * k], [toe[0], 0.045 * k, toe[2] * 0.4], [toe[0], 0.032 * k, toe[2]]], [R(0.04, 0.05), R(0.05, 0.042), R(0.034, 0.025)], [0.09, 0.055, 0.03], ft);
    if (L.dress) S.limb([[s * 0.06 * k, J.pelvis[1] + 0.09 * k, 0], mid([s * 0.075 * k, J.pelvis[1] - 0.05, 0], kn, 0.35), [kn[0] * 1.1, kn[1] * 0.62 + 0.02, 0]], [R(0.1, 0.11), R(0.14, 0.14), R(0.13, 0.135)], L.top, th, B('pelvis'), th, 11, 0.05);
    else S.limb([[s * 0.06 * k, J.pelvis[1] + 0.09 * k, 0], mid([s * 0.08 * k, J.pelvis[1], 0], kn, 0.5)], [R(0.095, 0.115), R(0.11, 0.11)], L.top, th, B('pelvis'), th, 11, 0.05);
  }
  S.limb([[0, J.pelvis[1] + 0.055 * k, 0], [0, J.pelvis[1] + 0.1 * k, 0]], [R(0.15, 0.125), R(0.14, 0.11)], [0.07, 0.04, 0.02], B('pelvis'), B('pelvis'), B('pelvis'), 12);
  if (L.cloak) S.limb([[0, J.neck[1] - 0.04, -0.07 * k], [0, J.chest[1], -0.15 * k], [0, J.pelvis[1] - 0.18, -0.17 * k]], [R(0.19, 0.06), R(0.22, 0.045), R(0.24, 0.03)], L.cloak, B('chest'), B('chest'), B('pelvis'), 12, 0.06);
  return S.geometry();
}

let BLOB: { g: THREE.BufferGeometry; m: THREE.RawShaderMaterial } | null = null;
/** things that walk cannot be in the baked shadow map, so they carry a soft patch of their own */
function blob(sx: number, sz: number): THREE.Mesh {
  if (!BLOB) {
    const p: number[] = [0, 0.03, 0], i: number[] = []; for (let k = 0; k <= 16; k++) { const a = (k / 16) * 6.2832; p.push(Math.cos(a), 0.03, Math.sin(a)); if (k < 16) i.push(0, k + 2, k + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i);
    BLOB = { g, m: new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, uniforms: {},
      vertexShader: `precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; out float r; void main(){ r = length(position.xz); gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`,
      fragmentShader: `precision highp float; in float r; out vec4 o; void main(){ o = vec4(0.,0.,0.,.38*(1.-smoothstep(.35,1.,r))); }` }) };
  }
  const q = new THREE.Mesh(BLOB.g, BLOB.m); q.scale.set(sx, 1, sz); q.userData.noShadow = true; q.renderOrder = 5; return q;
}
export interface Actor { group: THREE.Group; x: number; z: number; rig: Rig; update(t: number): void; radius: number }
export type Act = 'grind' | 'fire' | 'weave' | 'pot' | 'mend' | 'carry' | 'herd' | 'child' | 'craft' | 'cook';

const clothes: V3[] = [[0.16, 0.09, 0.045], [0.07, 0.1, 0.05], [0.2, 0.055, 0.035], [0.05, 0.075, 0.12], [0.27, 0.19, 0.08], [0.3, 0.26, 0.19], [0.12, 0.06, 0.07], [0.1, 0.12, 0.1]];
const hairs: V3[] = [[0.04, 0.022, 0.012], [0.1, 0.05, 0.02], [0.28, 0.17, 0.06], [0.2, 0.19, 0.17], [0.16, 0.055, 0.02]];
export function lookFor(seed: number, child = false): Look {
  const r = rng(seed * 131 + 5), woman = r() > 0.5, pick = <T>(a: T[]) => a[(r() * a.length) | 0];
  return { skin: pick([[0.52, 0.3, 0.2], [0.42, 0.23, 0.15], [0.6, 0.36, 0.24]] as V3[]), hair: pick(hairs), top: pick(clothes), legs: pick(clothes), dress: woman, long: woman || r() > 0.6, cloak: r() > 0.68 ? pick(clothes) : undefined, height: child ? 1.05 + r() * 0.2 : woman ? 1.6 + r() * 0.08 : 1.7 + r() * 0.1 };
}

/** the movements of each job, as a function of time */
function pose(act: Act, t: number, H: number, g: (x: number, z: number) => number): Pose {
  const k = H / 1.72, s = Math.sin, y0 = g(0, 0);
  const stand = (over: Partial<Pose> = {}): Pose => ({ pelvis: [0, y0 + 0.92 * k, 0], lean: [0.02, 0.02, 0.02], lArm: { grip: [0.27 * k, y0 + 0.78 * k, 0.04] }, rArm: { grip: [-0.27 * k, y0 + 0.78 * k, 0.04] },
    lLeg: { ankle: [0.11 * k, g(0.11, 0) + 0.09 * k, 0] }, rLeg: { ankle: [-0.11 * k, g(-0.11, 0) + 0.09 * k, 0] }, ...over });
  const kneel = (lean: number, l: P3, r: P3, head = -0.15): Pose => ({ pelvis: [0, y0 + 0.5 * k, -0.08], lean: [lean * 0.35, lean * 0.35, lean * 0.3], neck: -lean * 0.3, head,
    lArm: { grip: l }, rArm: { grip: r },
    lLeg: { knee: [0.12 * k, g(0.12, 0.15) + 0.08, 0.15 * k], ankle: [0.12 * k, g(0.12, -0.2) + 0.1, -0.24 * k], foot: 1.3 }, rLeg: { knee: [-0.12 * k, g(-0.12, 0.15) + 0.08, 0.15 * k], ankle: [-0.12 * k, g(-0.12, -0.2) + 0.1, -0.24 * k], foot: 1.3 } });
  switch (act) {
    case 'grind': { const a = t * 2.1, x = s(a) * 0.07, z = Math.cos(a) * 0.07; return kneel(1.0 + 0.1 * s(a), [x + 0.1, y0 + 0.26, 0.5 + z], [x - 0.06, y0 + 0.27, 0.48 + z]); }
    case 'fire': return kneel(0.6 + 0.12 * s(t * 0.7), [0.2, y0 + 0.3, 0.3], [-0.1 + s(t * 1.9) * 0.09, y0 + 0.5, 0.6 + Math.cos(t * 1.9) * 0.08]);
    case 'cook': { const q = smooth01(0.3, 0.8, s(t * 0.4)); return kneel(0.5 + q * 0.3, [0.12, y0 + 0.62 - q * 0.2, 0.55], [-0.06 + s(t * 2.4) * 0.1, y0 + 0.82, 0.56 + Math.cos(t * 2.4) * 0.1]); }
    case 'pot': return kneel(0.75, [0.13 + s(t * 1.3) * 0.02, y0 + 0.42 + s(t * 0.8) * 0.05, 0.45], [-0.13 - s(t * 1.3) * 0.02, y0 + 0.42 + s(t * 0.8 + 1) * 0.05, 0.45], 0.05);
    case 'craft': return stand({ lean: [0.12, 0.12, 0.1], head: 0.25, lArm: { grip: [0.18, y0 + 0.78, 0.42] }, rArm: { grip: [-0.14 + s(t * 2.6) * 0.14, y0 + 0.8 + Math.abs(s(t * 2.6)) * 0.03, 0.4] } });
    case 'weave': { const a = t * 0.8, x = s(a) * 0.45; return stand({ pelvis: [x * 0.18, y0 + 0.92 * k, 0], lean: [0.04, 0.05, 0.04], lArm: { grip: [Math.max(0.05, x * 0.6 + 0.25), y0 + 1.3 + 0.08 * s(a * 3), 0.42] }, rArm: { grip: [Math.min(-0.05, x * 0.6 - 0.25), y0 + 1.18 + 0.1 * s(a * 3 + 2), 0.42] } }); }
    case 'mend': { const q = Math.max(0, s(t * 2.8)); return { ...stand({ pelvis: [0, y0 + 0.74, -0.08], lean: [0.3, 0.2, 0.15], head: -0.1 }), lArm: { grip: [0.14, y0 + 0.86, 0.48] }, rArm: { grip: [-0.16, y0 + 0.9 + q * 0.32, 0.4 - q * 0.08] }, lLeg: { ankle: [0.14, g(0.14, 0.2) + 0.09, 0.2] }, rLeg: { ankle: [-0.14, g(-0.14, -0.2) + 0.09, -0.2] } }; }
    case 'herd': return stand({ look: s(t * 0.33) * 0.8, twist: s(t * 0.33) * 0.15, rArm: { grip: [-0.32, y0 + 1.05, 0.2] } });
    default: { // walking: carry, child
      const f = t * (act === 'child' ? 7 : 4.3), amp = (act === 'child' ? 0.3 : 0.32) * k, leg = (ph: number, x: number) => ({ ankle: [x, y0 + 0.09 * k + Math.max(0, Math.cos(f + ph)) * 0.11 * k, s(f + ph) * amp] as P3 });
      const bob = Math.abs(Math.cos(f)) * 0.025;
      return { pelvis: [0, y0 + 0.875 * k + bob, 0], lean: [0.06, 0.03, 0.02], twist: s(f) * 0.08,
        lArm: act === 'carry' ? { grip: [0.16, y0 + 1.0 * k, 0.33], pole: [0.8, -0.4, -0.3] } : { grip: [0.27 * k, y0 + 0.82 * k, -s(f) * 0.24] },
        rArm: act === 'carry' ? { grip: [-0.16, y0 + 1.0 * k, 0.33], pole: [-0.8, -0.4, -0.3] } : { grip: [-0.27 * k, y0 + 0.82 * k, s(f) * 0.24] },
        lLeg: leg(0, 0.09 * k), rLeg: leg(Math.PI, -0.09 * k) };
    }
  }
}

export interface Ground { (x: number, z: number): number }
/** a villager doing one job at (x,z), or walking a path there and back */
export function villager(m: Materials, seed: number, act: Act, x: number, z: number, yaw: number, ground: Ground, path?: [number, number][], prop?: THREE.Object3D): Actor {
  const L = lookFor(seed, act === 'child'), geo = person(L), rig = new Rig(joints(L.height)), mats = skinMaterials(m, rig.matrices, null, 3);
  const group = new THREE.Group(), mesh = new THREE.Mesh(geo, mats.view); mesh.userData.own = true; mesh.frustumCulled = false; group.add(mesh); if (prop) { delete prop.userData.depth; group.add(prop); }
  if (path) group.add(blob(0.34, 0.34)); else mesh.userData.depth = mats.depth;
  const lens = path ? path.map((p, i) => (i ? Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0)) : [], total = lens.reduce((a, b) => a + b, 0), speed = act === 'child' ? 1.7 : 0.85;
  const A: Actor = { group, x, z, rig, radius: 0.35, update(t) {
    const T = t + seed * 2.37; let px = x, pz = z, face = yaw;
    if (path) {
      let d = (T * speed) % (total * 2), back = false; if (d > total) { d = total * 2 - d; back = true; }
      for (let i = 1; i < path.length; i++) { if (d <= lens[i] || i === path.length - 1) { const k = Math.min(1, d / lens[i]); px = path[i - 1][0] + (path[i][0] - path[i - 1][0]) * k; pz = path[i - 1][1] + (path[i][1] - path[i - 1][1]) * k; face = Math.atan2(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]) + (back ? Math.PI : 0); break; } d -= lens[i]; }
    }
    A.x = px; A.z = pz; const y = ground(px, pz), c = Math.cos(face), s = Math.sin(face); group.position.set(px, y, pz); group.rotation.y = face;
    rig.pose(pose(act, T, L.height, (a, b) => ground(px + a * c + b * s, pz - a * s + b * c) - y));
    if (prop) { const l = rig.at.lGrip, r = rig.at.rGrip; if (act === 'carry') prop.position.set((l.x + r.x) / 2, (l.y + r.y) / 2 - 0.08, (l.z + r.z) / 2 + 0.06); else prop.position.copy(r); }
  } };
  A.update(0); return A;
}

/* ---------- animals ---------- */
export type Beast = 'cattle' | 'pig' | 'sheep' | 'goat';
interface Kind { len: number; h: number; girth: [number, number]; leg: number; head: V3; colours: V3[]; rough: number; neck: number }
const KINDS: Record<Beast, Kind> = {
  cattle: { len: 1.55, h: 1.12, girth: [0.3, 0.36], leg: 0.62, head: [0.12, 0.14, 0.25], colours: [[0.075, 0.035, 0.018], [0.035, 0.022, 0.016], [0.16, 0.07, 0.03]], rough: 0.04, neck: 0.5 },
  pig: { len: 0.95, h: 0.62, girth: [0.2, 0.23], leg: 0.3, head: [0.11, 0.12, 0.2], colours: [[0.07, 0.045, 0.032], [0.12, 0.07, 0.045]], rough: 0.1, neck: 0.18 },
  sheep: { len: 0.8, h: 0.68, girth: [0.21, 0.23], leg: 0.38, head: [0.075, 0.085, 0.14], colours: [[0.42, 0.34, 0.22], [0.16, 0.1, 0.06], [0.5, 0.45, 0.33]], rough: 0.24, neck: 0.26 },
  goat: { len: 0.82, h: 0.72, girth: [0.16, 0.19], leg: 0.44, head: [0.07, 0.085, 0.15], colours: [[0.2, 0.14, 0.08], [0.05, 0.035, 0.025]], rough: 0.08, neck: 0.3 },
};
/* bones: 0 body, 1 neck, 2 head, 3..6 upper legs (FL FR BL BR), 7..10 lower legs */
function beastShape(kind: Beast, seed: number) {
  const K = KINDS[kind], r = rng(seed), c = K.colours[(r() * K.colours.length) | 0], S = new Skin(), by = K.h - K.girth[1] * 0.8, L = K.len;
  const dark: V3 = [c[0] * 0.55, c[1] * 0.55, c[2] * 0.55], face: V3 = kind === 'sheep' ? [0.09, 0.055, 0.035] : c, leg: V3 = kind === 'sheep' ? [0.09, 0.055, 0.035] : dark;
  S.limb([[0, by, -L * 0.5], [0, by + 0.01, -L * 0.34], [0, by - 0.02, -L * 0.06], [0, by - 0.01, L * 0.2], [0, by + 0.03, L * 0.36], [0, by + 0.02, L * 0.46]],
    [[K.girth[0] * 0.45, K.girth[1] * 0.55], [K.girth[0] * 0.95, K.girth[1] * 0.95], [K.girth[0] * 1.06, K.girth[1]], [K.girth[0] * 0.95, K.girth[1] * 0.96], [K.girth[0] * 0.9, K.girth[1] * 0.98], [K.girth[0] * 0.5, K.girth[1] * 0.55]], c, 0, 0, 0, 14, K.rough);
  const nb: V3 = [0, by + K.girth[1] * 0.25, L * 0.42], hb: V3 = [0, by + K.girth[1] * 0.25 + K.neck * 0.55, L * 0.42 + K.neck * 0.75];
  S.limb([nb, mid(nb, hb, 0.5), hb], [[K.girth[0] * 0.6, K.girth[1] * 0.6], [K.head[0] * 0.95, K.head[1]], [K.head[0] * 0.85, K.head[1] * 0.85]], c, 1, 0, 2, 10, K.rough * 0.5);
  const nose: V3 = [0, hb[1] - K.head[2] * 0.45, hb[2] + K.head[2] * 0.85];
  S.limb([[0, hb[1] + 0.02, hb[2] - 0.05], mid(hb, nose, 0.45), nose], [[K.head[0], K.head[1]], [K.head[0] * 0.8, K.head[1] * 0.75], [K.head[0] * (kind === 'pig' ? 0.55 : 0.48), K.head[1] * 0.42]], face, 2, 1, 2, 10);
  for (const s of [-1, 1]) {
    S.limb([[s * K.head[0] * 0.8, hb[1] + K.head[1] * 0.5, hb[2]], [s * (K.head[0] + 0.07), hb[1] + K.head[1] * (kind === 'pig' ? 1.2 : 0.55), hb[2] - 0.02]], [[0.035, 0.018], [0.01, 0.006]], face, 2, 2, 2, 6);
    S.ball([s * K.head[0] * 0.72, hb[1] + 0.012, hb[2] + K.head[2] * 0.28], [0.014, 0.014, 0.014], [0.012, 0.008, 0.005], 2, 6);
    if (kind === 'cattle' || kind === 'goat') S.limb([[s * 0.07, hb[1] + K.head[1] * 0.8, hb[2] - 0.02], [s * (kind === 'goat' ? 0.09 : 0.2), hb[1] + K.head[1] + 0.05, hb[2] - 0.02], [s * (kind === 'goat' ? 0.1 : 0.22), hb[1] + K.head[1] + 0.14, hb[2] + (kind === 'goat' ? -0.14 : 0.03)]], [[0.028, 0.028], [0.022, 0.022], [0.006, 0.006]], [0.38, 0.32, 0.22], 2, 2, 2, 6);
  }
  const hips: V3[] = [];
  [[1, 0.32], [-1, 0.32], [1, -0.36], [-1, -0.36]].forEach(([s, z], i) => {
    const top: V3 = [s * K.girth[0] * 0.6, K.leg * 0.92, z * L], knee: V3 = [top[0], K.leg * 0.45, z * L + (i > 1 ? -0.04 : 0.015)], foot: V3 = [top[0], 0.02, z * L]; hips.push(top);
    S.limb([[top[0] * 0.85, by, top[2]], top, knee], [[K.girth[0] * 0.42, K.girth[1] * 0.45], [K.girth[0] * 0.3, K.girth[0] * 0.34], [K.girth[0] * 0.18, K.girth[0] * 0.2]], c, 3 + i, 0, 7 + i, 8);
    S.limb([knee, [foot[0], K.leg * 0.12, foot[2]], foot], [[K.girth[0] * 0.18, K.girth[0] * 0.19], [K.girth[0] * 0.13, K.girth[0] * 0.13], [K.girth[0] * 0.2, K.girth[0] * 0.23]], leg, 7 + i, 3 + i, 7 + i, 8);
  });
  S.limb(kind === 'pig' ? [[0, by + 0.08, -L * 0.49], [0, by + 0.14, -L * 0.55], [0.03, by + 0.08, -L * 0.57]] : [[0, by + K.girth[1] * 0.4, -L * 0.48], [0, by + (kind === 'goat' ? K.girth[1] : -0.12), -L * 0.57], [0, by + (kind === 'cattle' ? -0.48 : kind === 'goat' ? K.girth[1] + 0.1 : -0.22), -L * 0.58]], [[0.025, 0.025], [0.018, 0.018], [kind === 'cattle' ? 0.04 : 0.008, 0.02]], dark, 0, 0, 0, 6);
  return { geometry: S.geometry(), K, hips, nb, hb, knees: hips.map((h, i) => [h[0], K.leg * 0.45, h[2] + (i > 1 ? -0.04 : 0.015)] as V3) };
}
const rot = (pivot: V3, angle: number, out: THREE.Matrix4) => out.makeTranslation(pivot[0], pivot[1], pivot[2]).multiply(new THREE.Matrix4().makeRotationX(angle)).multiply(new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));

/** wanders between points inside its enclosure, stopping to graze */
export function animal(m: Materials, kind: Beast, seed: number, pen: { x: number; z: number; r: number }, ground: Ground): Actor {
  const shape = beastShape(kind, seed), r = rng(seed * 17 + 3), matrices = Array.from({ length: BONES.length }, () => new THREE.Matrix4()), mats = skinMaterials(m, matrices, null, 3);
  const group = new THREE.Group(), mesh = new THREE.Mesh(shape.geometry, mats.view); mesh.userData.own = true; mesh.frustumCulled = false; group.add(mesh); group.add(blob(shape.K.girth[0] * 1.7, shape.K.len * 0.65)); group.scale.setScalar(0.88 + r() * 0.2);
  const pts = Array.from({ length: 5 }, () => { const a = r() * 6.283, d = Math.sqrt(r()) * Math.max(1, pen.r - shape.K.len - 0.8); return [pen.x + Math.cos(a) * d, pen.z + Math.sin(a) * d]; }), speed = kind === 'cattle' ? 0.45 : 0.55;
  const legs = pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return { walk: Math.hypot(q[0] - p[0], q[1] - p[1]) / speed, rest: 5 + r() * 14 }; }), cycle = legs.reduce((a, l) => a + l.walk + l.rest, 0), heading = (i: number) => { const p = pts[(i + pts.length) % pts.length], q = pts[(i + 1) % pts.length]; return Math.atan2(q[0] - p[0], q[1] - p[1]); }, offset = r() * cycle;
  const A: Actor = { group, x: pts[0][0], z: pts[0][1], rig: new Rig(joints(1.7)), radius: shape.K.len * 0.5, update(t) {
    let u = (t + offset) % cycle, i = 0; while (u > legs[i].walk + legs[i].rest) { u -= legs[i].walk + legs[i].rest; i++; }
    const L = legs[i], p = pts[i], q = pts[(i + 1) % pts.length], walking = u < L.walk, k = walking ? u / L.walk : 1;
    let x = p[0] + (q[0] - p[0]) * k, z = p[1] + (q[1] - p[1]) * k;
    let yaw = heading(i); if (walking && u < 2) { const prev = heading(i - 1), d = Math.atan2(Math.sin(yaw - prev), Math.cos(yaw - prev)); yaw = prev + d * smooth01(0, 2, u); }
    const rest = walking ? 0 : u - L.walk, graze = walking ? 0 : smooth01(0.6, 2.2, rest) * (1 - smooth01(L.rest - 2, L.rest - 0.4, rest));
    const ampl = walking ? 0.34 * smooth01(0, 0.6, u) * (1 - smooth01(L.walk - 0.6, L.walk, u)) : 0, f = t * (kind === 'cattle' ? 3.4 : 5.2) + seed;
    matrices[0].identity();
    const neckAngle = graze * (kind === 'pig' ? 0.5 : 1.25) + Math.sin(t * 0.7 + seed) * 0.04 + ampl * Math.sin(f * 2) * 0.06;
    rot(shape.nb, neckAngle, matrices[1]); matrices[2].copy(matrices[1]).multiply(rot(shape.hb, -graze * 0.35 + graze * Math.sin(t * 5 + seed) * 0.07, new THREE.Matrix4()));
    for (let n = 0; n < 4; n++) { const ph = f + (n === 0 || n === 3 ? 0 : Math.PI) + (n > 1 ? 0.5 : 0), swing = Math.sin(ph) * ampl; rot(shape.hips[n], -swing, matrices[3 + n]); matrices[7 + n].copy(matrices[3 + n]).multiply(rot(shape.knees[n], Math.max(0, Math.cos(ph)) * ampl * 1.5 * (n > 1 ? -0.7 : 1), new THREE.Matrix4())); }
    A.x = x; A.z = z; group.position.set(x, ground(x, z), z); group.rotation.y = yaw;
    const s = group.scale.x, fy = ground(x + Math.sin(yaw) * shape.K.len * 0.35 * s, z + Math.cos(yaw) * shape.K.len * 0.35 * s), by = ground(x - Math.sin(yaw) * shape.K.len * 0.35 * s, z - Math.cos(yaw) * shape.K.len * 0.35 * s);
    group.rotation.order = 'YXZ'; group.rotation.x = -Math.atan2(fy - by, shape.K.len * 0.7 * s);
  } };
  A.update(0); return A;
}

/** one animal standing still, for the turntable */
export function beast(m: Materials, kind: Beast): THREE.Object3D {
  const still = Array.from({ length: BONES.length }, () => new THREE.Matrix4()), mats = skinMaterials(m, still, null, 3);
  return new THREE.Mesh(beastShape(kind, 5).geometry, mats.inspect);
}
