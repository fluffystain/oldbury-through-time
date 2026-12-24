import * as THREE from 'three';
import data from '../data/artifacts.json';
import { livingObject } from '../living/objects';
import { buildModel } from '../world/Models';
import type { EraScene } from '../world/EraManager';
import type { EraId } from '../world/Terrain';
import { Builder, LAYER, lathe, stoneShape, xf } from '../world/util';
import type { World } from '../world/World';

export interface Artifact { id: string; era: EraId; title: string; date: string; evidenceClass: string; kind: string; description: string; material: string; unknown: string; sources: { label: string; url: string }[]; model: string; position: [number, number, number]; radius: number; views: string[]; size: string; placedInScene: boolean; rotation: number; confidence?: string; archive?: boolean; image?: string; lift?: number }
/** one plain sentence saying whether this kind of thing is known from Oldbury or is only an illustration */
export function standing(a: Artifact): string {
  if (a.archive || a.model === 'person' || /Documentary|equipment/i.test(a.kind)) return '';
  if (/analogue|imagined|hypothesis|interpretation/i.test(a.kind) && !/suggested by excavation|reported at Oldbury/i.test(a.kind)) return 'Interpretive example: not a find from Oldbury.';
  if (/Type recorded|reported at Oldbury|suggested by excavation|Representative model|^Recorded/i.test(a.kind)) return 'Documented at Oldbury. The model shown is illustrative, not the find itself.';
  return '';
}
export const ARTIFACTS = data.items as unknown as Artifact[];
interface Spot { a: Artifact; p: THREE.Vector3; mesh: THREE.Mesh; el: HTMLButtonElement; seen: boolean; d: number }

/** Real colliders plus accessible on-screen markers. Only the current era's objects exist in either. */
export class HotspotManager {
  spots: Spot[] = []; private colliders = new THREE.Group(); private props: THREE.Group | null = null; private ray = new THREE.Raycaster(); private hover: Spot | null = null;
  private ball: THREE.BufferGeometry; private tick = 0;
  constructor(private w: World, private layer: HTMLElement, private pick: (a: Artifact) => void, private icon: (cls: string) => string) {
    const s = lathe(Array.from({ length: 9 }, (_, k) => [Math.sin((k / 8) * Math.PI), -Math.cos((k / 8) * Math.PI)] as [number, number]), 0, Math.PI * 2, 14); this.ball = new THREE.BufferGeometry();
    this.ball.setAttribute('position', new THREE.Float32BufferAttribute(s.p, 3)); this.ball.setIndex(s.i);
    this.colliders.rotation.copy(w.site.rotation);
  }
  setEra(e: EraScene) {
    this.spots.forEach((s) => s.el.remove()); this.colliders.clear(); this.hover = null; this.moving = [];
    if (this.props) { this.props.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); this.props.removeFromParent(); }
    this.props = new THREE.Group(); const T = e.terrain, slabs = new Builder();
    this.spots = ARTIFACTS.filter((a) => a.era === e.id && a.model !== 'person' && !a.model.startsWith('beast-')).map((a) => {
      const [x, z, up] = a.position, y = T.height(x, z);
      if (a.placedInScene) { // representative finds rest on a low slab so nobody mistakes the spot for a findspot
        const small = a.model !== 'report' && a.model !== 'photo', kit = a.model === 'kit-1984', lift = small ? (kit ? 0.06 : 0.2) : 0.69;
        if (small && !kit) slabs.add(stoneShape(41 + a.id.length, 0.88, 7, 0.07), xf([x, y + 0.07, z], [0.02, a.rotation + 0.4, 0.02], [a.radius * 2.5, 0.26, a.radius * 2]), { layer: LAYER.stone, tri: 1.1, gloss: 0.05, ev: 4 });
        const own = livingObject(a.model, this.w.m) as THREE.Mesh | null, me = new THREE.Mesh(own?.geometry ?? buildModel(a.model, T, null), this.w.m.obj); me.position.set(x, y + lift + (a.model === 'slingstone' ? 0.015 : 0), z); me.rotation.y = a.rotation;
        if (a.model.endsWith('sherd')) { me.rotation.set(-1.5, 0, a.rotation); me.position.y += -0.085; me.position.z += 0.07; } me.userData.depth = this.w.m.depthObj; this.props!.add(me);
      }
      const mesh = new THREE.Mesh(this.ball); mesh.position.set(x, y + up, z); mesh.scale.setScalar(a.radius); mesh.userData.id = a.id; this.colliders.add(mesh);
      return this.spot(a, new THREE.Vector3(x, y + up, z), mesh);
    });
    if (!slabs.empty) { const g = new THREE.Mesh(slabs.geometry(), this.w.m.obj); g.userData.depth = this.w.m.depthObj; this.props.add(g); }
    e.group.add(this.props); this.colliders.updateMatrixWorld(true);
  }
  private spot(a: Artifact, p: THREE.Vector3, mesh: THREE.Mesh): Spot {
    const el = document.createElement('button'); el.type = 'button'; el.className = a.archive ? 'marker surprise' : `marker ${a.evidenceClass}`; el.dataset.id = a.id; el.innerHTML = a.archive ? '<i aria-hidden="true">✦</i><span></span>' : `<i aria-hidden="true">${this.icon(a.evidenceClass)}</i><span></span>`;
    el.lastElementChild!.textContent = a.archive ? 'Something to find' : a.title; el.setAttribute('aria-label', a.archive ? 'Pick up a hidden picture' : `Inspect: ${a.title}`); el.hidden = true; el.addEventListener('click', () => this.pick(a)); this.layer.appendChild(el);
    return { a, p, mesh, el, seen: false, d: 0 };
  }
  private moving: { s: Spot; at: () => THREE.Vector3 }[] = [];
  /** add something that arrives later or moves about: people, prints */
  add(a: Artifact, at: () => THREE.Vector3) {
    const mesh = new THREE.Mesh(this.ball); mesh.position.copy(at()); mesh.scale.setScalar(a.radius); mesh.userData.id = a.id; this.colliders.add(mesh); mesh.updateMatrixWorld(true);
    const s = this.spot(a, mesh.position.clone(), mesh); this.spots.push(s); this.moving.push({ s, at });
  }
  /** march from the eye to the target: anything lying behind the ground cannot be selected */
  clear(p: THREE.Vector3, r: number): boolean {
    const [x, y, z] = this.w.walker.eye, T = this.w.current.terrain, d = Math.hypot(p.x - x, p.y - y, p.z - z), n = Math.ceil(d / 0.35), end = 1 - Math.min(0.9, (r + 0.25) / d);
    for (let k = 1; k < n; k++) { const t = k / n; if (t > end) break; if (T.height(x + (p.x - x) * t, z + (p.z - z) * t) > y + (p.y - y) * t) return false; }
    return true;
  }
  private hide: ((a: Artifact) => boolean) | null = null;
  setHidden(f: ((a: Artifact) => boolean) | null) { this.hide = f; }
  /** where a marker is drawn: always above any photograph it would otherwise cover */
  markerPoint(s: Spot, scale = 1, out = new THREE.Vector3()): THREE.Vector3 {
    out.copy(s.p); if (s.a.archive) { out.y += (s.a.lift ?? 0.25) * scale; return out; }
    for (const q of this.spots) if (q.a.archive && Math.hypot(q.p.x - s.p.x, q.p.z - s.p.z) < 0.7) out.y = Math.max(out.y, q.p.y + (q.a.lift ?? 0.25) * scale + 0.2);
    return out;
  }
  visible(): Artifact[] { return this.spots.filter((s) => s.seen).map((s) => s.a); }
  private ui: DOMRect[] = [];
  /** a marker never sits under a panel, where it could be seen but not tapped */
  private covered(x: number, y: number) { return this.ui.some((r) => x > r.left - 20 && x < r.right + 20 && y > r.top - 20 && y < r.bottom + 20); }
  update(force = false) {
    const cam = this.w.camera, W = window.innerWidth, H = window.innerHeight, v = new THREE.Vector3(), slow = force || this.tick++ % 6 === 0; let changed = false; const used: [number, number][] = [];
    for (const { s, at } of this.moving) { s.p.copy(at()); s.mesh.position.copy(s.p); s.mesh.updateMatrixWorld(true); }
    if (slow) this.ui = ['card', 'tools', 'views', 'eras', 'stick', 'legend', 'list', 'map', 'settings', 'move'].map((k) => document.getElementById(k)!.getBoundingClientRect()).filter((r) => r.width > 0);
    for (const s of this.spots) {
      this.markerPoint(s, 1, v).applyQuaternion(this.w.site.quaternion); s.d = v.distanceTo(cam.position); v.project(cam); const on = v.z < 1 && Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.96 && s.d < (s.a.archive ? 9 : 46);
      if (slow || !on) { const q = on && !this.hide?.(s.a) && (!this.w.current.timber || s.a.model !== 'timber' || this.w.timberOn) && this.clear(s.p, s.a.radius); if (q !== s.seen) { s.seen = q; changed = true; } }
      if (s.seen) { const x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H - (s.a.archive ? 24 : 0); s.el.dataset.x = x.toFixed(0); s.el.dataset.y = y.toFixed(0); s.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }
    }
    for (const s of [...this.spots].sort((a, b) => a.d - b.d)) { const x = +(s.el.dataset.x ?? 0), y = +(s.el.dataset.y ?? 0), show = s.seen && !this.covered(x, y) && !used.some(([a, b]) => Math.hypot(a - x, b - y) < 46); if (show) used.push([x, y]); if (s.el.hidden === show) s.el.hidden = !show; s.el.classList.toggle('flip', x > W - 190); }
    return changed;
  }
  private cast(x: number, y: number) { const c = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1); this.ray.setFromCamera(c, this.w.camera); }
  at(x: number, y: number): Spot | null {
    this.cast(x, y); for (const h of this.ray.intersectObjects(this.colliders.children, false)) { const s = this.spots.find((q) => q.mesh === h.object)!; if (s.seen) return s; } return null;
  }
  setHover(x: number, y: number): boolean { const s = this.at(x, y); if (s !== this.hover) { this.hover?.el.classList.remove('hot'); s?.el.classList.add('hot'); this.hover = s; } return !!s; }
  /** where a screen point meets the ground, in site metres */
  ground(x: number, y: number): [number, number] | null {
    this.cast(x, y); const inv = this.w.site.quaternion.clone().invert(), o = this.ray.ray.origin.clone().applyQuaternion(inv), d = this.ray.ray.direction.clone().applyQuaternion(inv), T = this.w.current.terrain;
    for (let t = 0.5; t < 90; t += 0.25) { const X = o.x + d.x * t, Z = o.z + d.z * t; if (T.height(X, Z) > o.y + d.y * t) return [X, Z]; } return null;
  }
}
