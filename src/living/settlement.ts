/** The imagined community: buildings, people and animals together, with smoke and birds. */
import * as THREE from 'three';
import type { Materials } from '../world/Materials';
import type { Terrain } from '../world/Terrain';
import { Builder, cyl, EV, LAYER, rng, xf } from '../world/util';
import { COMMON, LIGHTING } from '../world/shaders';
import { basket, Blocker, buildVillage, POST } from './buildings';
import { Actor, animal, villager } from './folk';
import { HEARTHS, HOUSES, LOOM, PENS, POTTERY, QUERN, WORKBENCH } from './layout';

export interface Settlement { group: THREE.Group; blockers: Blocker[]; actors: Actor[]; herd: Record<string, Actor>; life: THREE.Group; animate(t: number, x: number, z: number): void }

const SMOKE_VS = `precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uTime, uWind; in vec3 position; in vec3 puff; in vec2 uv; out vec2 v; out float a; out vec3 vW;
void main(){ float age = fract(uTime*.075*puff.y + puff.x); vec4 c = modelMatrix*vec4(position,1.);
  c.y += age*7.; c.x += age*age*4.5*(.4+uWind*.6) + sin(age*9.+puff.z)*.25*age; c.z += age*age*1.8 + cos(age*7.+puff.z)*.2*age;
  vec4 m = viewMatrix*c; float s = .18+age*1.5; m.xy += (uv-.5)*s; v = uv; a = smoothstep(0.,.12,age)*(1.-age)*.34; vW = c.xyz; gl_Position = projectionMatrix*m; }`;
const SMOKE_FS = COMMON + LIGHTING + `in vec2 v; in float a; in vec3 vW; out vec4 o;
void main(){ float d = length(v-.5)*2.; float k = smoothstep(1.,.1,d)*(.65+.7*vn(v*4.+vW.xz*.6)); if(k*a < .01) discard; vec3 c = fogged((uSkyCol+uSunCol*.25)*.45, vW); o = finish(c); o.a = k*a; }`;
function smoke(m: Materials, sources: [number, number, number][]): THREE.Mesh {
  const p: number[] = [], puff: number[] = [], uv: number[] = [], i: number[] = [], r = rng(8);
  for (const [x, y, z] of sources) for (let k = 0; k < 14; k++) { const o = p.length / 3, ph = k / 14 + r() * 0.03, sp = 0.9 + r() * 0.2, seed = r() * 6; for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { p.push(x, y, z); puff.push(ph, sp, seed); uv.push(a, b); } i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('puff', new THREE.Float32BufferAttribute(puff, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(i);
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SMOKE_VS, fragmentShader: SMOKE_FS, uniforms: { ...(m.shared as Record<string, { value: unknown }>) }, transparent: true, depthWrite: false });
  const q = new THREE.Mesh(g, mat); q.frustumCulled = false; q.userData.own = true; q.userData.noShadow = true; q.renderOrder = 20; return q;
}

export function buildSettlement(T: Terrain, m: Materials): Settlement {
  const group = new THREE.Group(); group.name = 'settlement'; const ground = (x: number, z: number) => T.height(x, z);
  const v = buildVillage(T), village = new THREE.Mesh(v.geometry, m.obj); village.userData.depth = m.depthObj; village.userData.own = true; village.frustumCulled = false; group.add(village);
  const life = new THREE.Group(); life.name = 'life'; group.add(life);
  const prop = (build: (b: Builder) => void) => { const b = new Builder(); build(b); const q = new THREE.Mesh(b.geometry(), m.obj); q.userData.depth = m.depthObj; q.userData.own = true; return q; };
  const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
  const stick = () => prop((b) => b.add(cyl(0.017, 0.012, 1.45, 6), xf([0, -1.0, 0]), POST));
  const load = () => prop((b) => basket(b, 0, -0.14, 0, 0.2, 0.26));
  const actors: Actor[] = [
    villager(m, 1, 'grind', QUERN[0], QUERN[1] - 0.55, 0, ground),
    villager(m, 2, 'fire', HEARTHS[0][0] - 1.05, HEARTHS[0][1], face(HEARTHS[0][0] - 1.05, HEARTHS[0][1], ...HEARTHS[0]), ground),
    villager(m, 3, 'cook', HEARTHS[0][0] + 0.7, HEARTHS[0][1] + 0.75, face(HEARTHS[0][0] + 0.7, HEARTHS[0][1] + 0.75, ...HEARTHS[0]), ground),
    villager(m, 4, 'weave', LOOM[0] + Math.sin(LOOM[2]) * 0.5, LOOM[1] + Math.cos(LOOM[2]) * 0.5, LOOM[2] + Math.PI, ground),
    villager(m, 5, 'pot', POTTERY[0] + 0.3, POTTERY[1] + 0.5, face(POTTERY[0] + 0.3, POTTERY[1] + 0.5, POTTERY[0] + 0.3, POTTERY[1] - 1), ground),
    villager(m, 6, 'mend', -6, 33.55, Math.PI, ground),
    villager(m, 7, 'craft', WORKBENCH[0] - 0.3, WORKBENCH[1] - 0.62, 0, ground),
    villager(m, 8, 'carry', 0, 0, 0, ground, [[0.5, 30], [1.5, 42], [6, 53], [15, 58]], load()),
    villager(m, 9, 'carry', 0, 0, 0, ground, [[10.5, 35.5], [2, 45], [-8, 51], [-16, 57]], load()),
    villager(m, 10, 'herd', 38, 44, 0, ground, undefined, stick()),
    villager(m, 11, 'child', 0, 0, 0, ground, [[5, 55], [0, 59], [-6, 56], [-9, 61]]),
    villager(m, 12, 'child', 0, 0, 0, ground, [[6, 57], [1, 62], [-5, 59]]),
    villager(m, 13, 'herd', -28, 68, -2.2, ground, undefined, stick()),
    villager(m, 14, 'grind', 238, 593, 1.2, ground),
    villager(m, 15, 'fire', 240, 589.9, 0, ground),
    villager(m, 16, 'carry', 0, 0, 0, ground, [[234, 598], [246, 590], [252, 584]], load()),
    villager(m, 17, 'craft', 441, 809, 0.8, ground),
    villager(m, 18, 'fire', 443, 810.9, 0, ground),
  ];
  const herd: Record<string, Actor> = {};
  PENS.forEach((p, k) => { for (let i = 0; i < p.n; i++) { const a = animal(m, p.kind, 100 + k * 20 + i, p, ground); herd[`beast-${p.kind}`] ??= a; actors.push(a); } });
  actors.forEach((a) => life.add(a.group));
  const fires: [number, number, number][] = [...HEARTHS.map(([x, z]) => [x, ground(x, z) + 0.5, z] as [number, number, number]), ...HOUSES.filter((h) => h.enter).map((h) => [h.x, ground(h.x, h.z) + h.r * 0.82 + 2.1, h.z] as [number, number, number])];
  group.add(smoke(m, fires));
  // a few birds circling: small dark shapes
  const birds = Array.from({ length: 7 }, (_, k) => {
    const q = prop((b) => b.add({ p: [0, 0, 0.12, -0.34, 0.06, -0.04, 0, 0, -0.08, 0.34, 0.06, -0.04], n: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [0, 0, 1, 0, 1, 1, 0, 1], i: [0, 1, 2, 0, 2, 3] }, null, { layer: LAYER.plain, tint: [0.02, 0.02, 0.025], ev: EV.hypothesis }));
    q.userData.depth = undefined; q.userData.noShadow = true; q.frustumCulled = false; life.add(q); return { q, k };
  });
  return {
    group, blockers: v.blockers, actors, herd, life,
    animate(t, x, z) {
      for (const a of actors) { const d = Math.hypot(a.x - x, a.z - z); a.group.visible = d < 240; if (d < 130) a.update(t); }
      for (const { q, k } of birds) { const a = t * 0.16 + k * 0.9, R = 18 + k * 3; q.position.set(x * 0 + 4 + Math.cos(a) * R, ground(0, 45) + 16 + k * 0.9 + Math.sin(t * 0.7 + k) * 1.2, 55 + Math.sin(a) * R); q.rotation.set(0, -a, 0); q.scale.set(1, 1 + Math.sin(t * 9 + k) * 2.2, 1); }
    },
  };
}
