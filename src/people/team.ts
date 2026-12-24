/**
 * The two excavators of 1984: staged, illustrative work using the supplied likenesses.
 * Positions, poses and actions are interpretation. Nothing here says who did what in 1984.
 */
import * as THREE from 'three';
import type { Terrain } from '../world/Terrain';
import type { Materials } from '../world/Materials';
import { box, Builder, cyl, EV, LAYER, lathe, surface, V3, xf } from '../world/util';
import { Arm, Joints, mix3, P3, Pose, Rig, smooth01 } from './rig';
import { skinMaterials, texture } from './skin';

export const TEAM = [
  { key: 'red', id: 'team-red', title: 'Excavator in a rust-red jacket', x: 16.85, z: -0.55, yaw: 0.3, desc: 'A young man with dark hair and glasses, in a rust-red jacket and blue jeans, kneels on one knee and trowels back a soil layer, pausing to look at what comes up.' },
  { key: 'plaid', id: 'team-plaid', title: 'Excavator in a blue checked shirt', x: 18.15, z: 0.0, yaw: -0.36, desc: 'A young woman with fair wavy hair, in a blue checked shirt with a dark strap, kneels to brush sediment, then sits back to examine a small piece.' },
] as const;
export const TEAM_VIEW = { pos: [17.45, 2.75] as [number, number], look: [17.45, -0.4] as [number, number] };

interface Level { meshes: THREE.Mesh[] }
export interface Member { def: (typeof TEAM)[number]; rig: Rig; root: THREE.Group; full: Level; lod: Level; tool: THREE.Object3D; mats: ReturnType<typeof skinMaterials>[]; still: THREE.RawShaderMaterial[]; yBase: number; ground: (x: number, z: number) => number }

const P = (tint: V3, gloss = 0.2) => ({ layer: LAYER.plain, tint, gloss, ev: EV.modern });
function mesh(B: Builder, m: Materials) { const q = new THREE.Mesh(B.geometry(), m.obj); q.userData.depth = m.depthObj; q.userData.own = true; q.frustumCulled = false; return q; }
/** tool origin is the grip; +Y runs from the grip to the working end */
function trowel(m: Materials) {
  const B = new Builder();
  B.add(cyl(0.017, 0.015, 0.11, 10), xf([0, -0.06, 0]), P([0.36, 0.2, 0.09], 0.35)); B.add(cyl(0.006, 0.006, 0.06, 8), xf([0, 0.05, 0]), P([0.3, 0.3, 0.3], 0.6));
  B.add(surface(6, 6, (u, v) => [(u - 0.5) * 0.085 * (1 - v), 0.11 + v * 0.12, 0]), null, P([0.33, 0.33, 0.34], 0.65)); return mesh(B, m);
}
function brush(m: Materials) {
  const B = new Builder(); B.add(box(0.022, 0.14, 0.018), xf([0, 0.0, 0]), P([0.45, 0.27, 0.1], 0.3)); B.add(box(0.075, 0.03, 0.024), xf([0, 0.085, 0]), P([0.3, 0.16, 0.07], 0.3)); B.add(box(0.07, 0.055, 0.018), xf([0, 0.127, 0]), P([0.5, 0.4, 0.22], 0.05)); return mesh(B, m);
}
/** kneeling mats, tray, buckets and ranging poles */
function kit(m: Materials, ground: (x: number, z: number) => number): THREE.Mesh {
  const B = new Builder(), mat = (x: number, z: number, yaw: number) => B.add(box(0.46, 0.028, 0.34), xf([x, ground(x, z) + 0.016, z], [0, yaw, 0]), P([0.06, 0.09, 0.05], 0.05));
  mat(16.74, -0.6, 0.3); mat(18.09, 0.14, -0.3);
  const tray = (x: number, z: number, yaw: number) => { const y = ground(x, z) + 0.012, c = P([0.3, 0.31, 0.32], 0.5), M = xf([x, y, z], [0, yaw, 0]); B.add(box(0.36, 0.012, 0.26), M, c); for (const [w, d, ox, oz] of [[0.36, 0.012, 0, 0.13], [0.36, 0.012, 0, -0.13], [0.012, 0.26, 0.18, 0], [0.012, 0.26, -0.18, 0]]) B.add(box(w, 0.05, d), M.clone().multiply(xf([ox, 0.026, oz])), c); for (let k = 0; k < 9; k++) B.add(box(0.035, 0.014, 0.028), M.clone().multiply(xf([-0.12 + (k % 3) * 0.11, 0.015, -0.07 + Math.floor(k / 3) * 0.07], [0, k * 1.7, 0.1])), P([0.16, 0.12, 0.09], 0.1)); };
  tray(17.55, 0.75, 0.4);
  for (const [x, z, c] of [[16.4, 1.15, [0.09, 0.1, 0.1]], [18.6, -1.5, [0.04, 0.09, 0.07]]] as [number, number, V3][]) { const y = ground(x, z); B.add(lathe([[0.1, 0.01], [0.15, 0.28], [0.16, 0.3], [0.14, 0.3], [0.1, 0.03], [0, 0.03]], 0, 6.2832, 20), xf([x, y, z]), P(c, 0.35)); B.add(cyl(0.128, 0.128, 0.012, 16), xf([x, y + 0.2, z]), { layer: LAYER.soil, tri: 2, ev: EV.modern }); }
  const pole = (x: number, z: number, rz: number) => { const y = ground(x, z) + 0.03; for (let k = 0; k < 4; k++) B.add(cyl(0.016, 0.016, 0.5, 10, true), xf([x, y, z], [Math.PI / 2, 0, rz]).multiply(xf([0, k * 0.5, 0])), P(k % 2 ? [0.72, 0.7, 0.64] : [0.5, 0.035, 0.025], 0.35)); };
  pole(16.2, -2.4, -1.2);
  return mesh(B, m);
}

export async function loadTeam(base: string, m: Materials, group: THREE.Group, terrain: Terrain): Promise<Member[]> {
  const out: Member[] = [];
  for (const def of TEAM) {
    const [meta, buf] = await Promise.all([fetch(`${base}private/${def.key}.json`).then((r) => r.json()), fetch(`${base}private/${def.key}.bin`).then((r) => r.arrayBuffer())]);
    const tex = await Promise.all((meta.images as string[]).map((f) => texture(`${base}private/${f}`, false)));
    const J = meta.joints as Joints, rig = new Rig(J), identity = new Rig(J).matrices, root = new THREE.Group();
    const yBase = terrain.height(def.x, def.z); root.position.set(def.x, yBase, def.z); root.rotation.y = def.yaw; group.add(root);
    const mats = tex.map((t) => skinMaterials(m, rig.matrices, t, EV.modern));
    const level = (name: 'full' | 'lod') => ({ meshes: (meta.levels[name] as any[]).map((g) => {
      const geo = new THREE.BufferGeometry(), arr = <T>(C: new (b: ArrayBuffer, o: number, n: number) => T, s: [number, number]) => new C(buf, s[0], s[1]);
      geo.setAttribute('position', new THREE.BufferAttribute(arr(Float32Array, g.position), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(arr(Float32Array, g.normal), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(arr(Float32Array, g.uv), 2));
      geo.setAttribute('bones', new THREE.BufferAttribute(arr(Uint8Array, g.bones), 4)); geo.setAttribute('weights', new THREE.BufferAttribute(arr(Uint8Array, g.weights), 4, true)); geo.setIndex(new THREE.BufferAttribute(arr(Uint32Array, g.index), 1));
      const q = new THREE.Mesh(geo, mats[g.image].view); q.userData.depth = mats[g.image].depth; q.userData.image = g.image; q.userData.own = true; q.frustumCulled = false; root.add(q); return q;
    }) });
    const full = level('full'), lod = level('lod'), tool = def.key === 'red' ? trowel(m) : brush(m); root.add(tool);
    const cos = Math.cos(def.yaw), sin = Math.sin(def.yaw);
    const ground = (x: number, z: number) => terrain.height(def.x + x * cos + z * sin, def.z - x * sin + z * cos) - yBase;
    out.push({ def, rig, root, full, lod, tool, mats, still: tex.map((t) => skinMaterials(m, identity, t, EV.modern).inspect), yBase, ground });
  }
  group.add(kit(m, (x, z) => terrain.height(x, z)));
  return out;
}

/* ---------- the two work cycles (deterministic functions of time) ---------- */
const pulse = (t: number, a: number, b: number, e = 1.4) => smooth01(a, a + e, t) * (1 - smooth01(b - e, b, t));

/** half-kneeling: trowel, sit up and stretch, lift soil to look at it */
function trowelling(t: number, g: (x: number, z: number) => number): { pose: Pose; tool: P3; dir: P3 } {
  const T = t % 26, up = pulse(T, 13.5, 18.5), look = pulse(T, 18.2, 25.5), stroke = (T % 2.6) / 2.6, pull = smooth01(0, 0.68, stroke), back = smooth01(0.68, 1, stroke), q = pull - back;
  const contact: P3 = [-0.2 + 0.09 * Math.sin(T * 0.45), 0, 0.68 - q * 0.17]; contact[1] = g(contact[0], contact[2]) + 0.012 + Math.sin(back * Math.PI) * 0.05 * (stroke > 0.68 ? 1 : 0);
  const dir: P3 = [0.06, -0.62, 0.78], n = Math.hypot(...dir), d: P3 = [dir[0] / n, dir[1] / n, dir[2] / n], grip: P3 = [contact[0] - d[0] * 0.23, contact[1] - d[1] * 0.23, contact[2] - d[2] * 0.23];
  const gKneeR = g(-0.11, 0.04), gFootL = g(0.19, 0.38), resting: P3 = [0.19, 0.6 + gFootL, 0.27];
  let rArm: Arm = { grip, pole: [-0.9, 0.1, -0.35] }, lArm: Arm = { grip: resting, pole: [0.8, 0.1, -0.3] };
  const stretch: P3 = [-0.2, 0.78, 0.2]; rArm.grip = mix3(rArm.grip, stretch, up);
  const pick: P3 = [0.06, g(0.06, 0.52) + 0.07, 0.52], eye: P3 = [0.07, 0.8, 0.36], lift = smooth01(19.8, 21.6, T) * (1 - smooth01(23.2, 24.4, T));
  lArm.grip = mix3(resting, mix3(pick, eye, lift), look);
  const lean = 1 - up * 0.72 - look * lift * 0.35;
  return {
    pose: { pelvis: [0, 0.545 + gKneeR + up * 0.03, -0.09], turn: 0, lean: [0.36 * lean, 0.43 * lean, 0.42 * lean], twist: -0.12 * (1 - up), neck: -0.3 * lean, head: -0.12 * lean + look * 0.24, look: look * 0.28 - up * 0.25 * Math.sin(T * 1.1),
      lArm, rArm, rLeg: { knee: [-0.11, gKneeR + 0.085, 0.03], ankle: [-0.12, g(-0.12, -0.36) + 0.12, -0.37], foot: 1.25 }, lLeg: { ankle: [0.19, gFootL + 0.085, 0.36], pole: [0.25, 0.6, 1] } },
    tool: up > 0.5 ? [rArm.grip[0], rArm.grip[1], rArm.grip[2]] : grip, dir: mix3(d, [0, -0.3, 0.95], up),
  };
}
/** kneeling: brush, then sit back and turn a small piece over under the brush */
function brushing(t: number, g: (x: number, z: number) => number): { pose: Pose; tool: P3; dir: P3 } {
  const T = (t + 9) % 22, look = pulse(T, 11.5, 20), sweep = Math.sin(T * 5.2);
  const contact: P3 = [-0.12 + sweep * 0.075 + 0.05 * Math.sin(T * 0.6), 0, 0.64 + 0.04 * Math.cos(T * 0.9)]; contact[1] = g(contact[0], contact[2]) + 0.012;
  const raw: P3 = [0.3 * sweep, -0.66, 0.68], n = Math.hypot(...raw), d: P3 = [raw[0] / n, raw[1] / n, raw[2] / n];
  const work: P3 = [contact[0] - d[0] * 0.155, contact[1] - d[1] * 0.155, contact[2] - d[2] * 0.155];
  const hold: P3 = [0.09, 0.73, 0.33], rest: P3 = [0.24, g(0.24, 0.5) + 0.035, 0.5];
  const atHold: P3 = [-0.07 + sweep * 0.025, 0.73, 0.36], grip = mix3(work, atHold, look), k = Math.min(g(-0.11, 0.17), g(0.11, 0.17)), lean = 1 - look * 0.62;
  return {
    pose: { pelvis: [0, 0.5 + k - look * 0.03, -0.06 - look * 0.03], lean: [0.34 * lean, 0.4 * lean, 0.4 * lean], side: -0.05, neck: -0.22 * lean + look * 0.12, head: -0.08 + look * 0.2, look: look * 0.18,
      lArm: { grip: mix3(rest, hold, look), pole: [0.85, 0, -0.35] }, rArm: { grip, pole: [-0.85, 0, -0.35] },
      lLeg: { knee: [0.12, g(0.12, 0.17) + 0.08, 0.17], ankle: [0.12, g(0.12, -0.22) + 0.11, -0.23], foot: 1.3 }, rLeg: { knee: [-0.12, g(-0.12, 0.17) + 0.08, 0.17], ankle: [-0.12, g(-0.12, -0.22) + 0.11, -0.23], foot: 1.3 } },
    tool: grip, dir: mix3(d, [0.85, -0.2, 0.45], look),
  };
}

const UP = new THREE.Vector3(0, 1, 0);
export function animateTeam(team: Member[], time: number, camSite: [number, number, number], near: number) {
  for (const m of team) {
    const c = (m.def.key === 'red' ? trowelling : brushing)(time, m.ground); m.rig.pose(c.pose);
    const hand = m.rig.at.rGrip, d = new THREE.Vector3(...c.dir).normalize(); m.tool.position.copy(hand); m.tool.quaternion.setFromUnitVectors(UP, d);
    const close = Math.hypot(camSite[0] - m.def.x, camSite[2] - m.def.z) < near;
    for (const q of m.full.meshes) q.visible = close; for (const q of m.lod.meshes) q.visible = !close;
  }
}

/** the likeness standing in its original pose (identity bones), for turning over in the inspector */
export function portrait(m: Member): THREE.Object3D {
  const g = new THREE.Group();
  for (const q of m.full.meshes) { const c = new THREE.Mesh(q.geometry, m.still[q.userData.image as number]); c.frustumCulled = false; g.add(c); }
  return g;
}
