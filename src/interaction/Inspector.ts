import * as THREE from 'three';
import { livingObject } from '../living/objects';
import { buildModel } from '../world/Models';
import { clamp } from '../world/util';
import type { World } from '../world/World';
import type { Artifact } from './HotspotManager';

/** Turntable for one object, drawn by the same renderer so the walk pose is never disturbed. */
export class Inspector {
  open: Artifact | null = null; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(32, 1, 0.05, 50); private pivot = new THREE.Group(); private mesh: THREE.Object3D | null = null; private owned = false;
  yaw = 0.6; pitch = 0.32; zoom = 1; private spin = true; private ptr = new Map<number, [number, number]>(); private pinch = 0;
  constructor(private w: World, private stage: HTMLElement) {
    this.scene.add(this.pivot);
    stage.addEventListener('pointerdown', (e) => { this.ptr.set(e.pointerId, [e.clientX, e.clientY]); this.spin = false; try { stage.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } });
    stage.addEventListener('pointermove', (e) => {
      const p = this.ptr.get(e.pointerId); if (!p) return;
      if (this.ptr.size === 1) this.turn((e.clientX - p[0]) * 0.009, (e.clientY - p[1]) * 0.008);
      this.ptr.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.ptr.size === 2) { const [a, b] = [...this.ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (this.pinch) this.scaleBy(d / this.pinch); this.pinch = d; }
    });
    const up = (e: PointerEvent) => { this.ptr.delete(e.pointerId); this.pinch = 0; }; stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', (e) => { e.preventDefault(); this.scaleBy(Math.exp(-e.deltaY * 0.0012)); }, { passive: false });
    stage.addEventListener('keydown', (e) => { const k: Record<string, () => void> = { ArrowLeft: () => this.turn(-0.16, 0), ArrowRight: () => this.turn(0.16, 0), ArrowUp: () => this.turn(0, -0.12), ArrowDown: () => this.turn(0, 0.12), '+': () => this.scaleBy(1.15), '=': () => this.scaleBy(1.15), '-': () => this.scaleBy(0.87) }; if (k[e.key]) { k[e.key](); this.spin = false; e.preventDefault(); e.stopPropagation(); } });
  }
  turn(a: number, b: number) { this.yaw += a; this.pitch = clamp(this.pitch + b, -1.2, 1.35); }
  scaleBy(k: number) { this.zoom = clamp(this.zoom * k, 0.6, 3.2); }
  /** objects registered at run time (people, prints) by artefact id */
  custom = new Map<string, () => THREE.Object3D>();
  /** the right model for an object, shared with the headset view; `owned` geometry is the caller's to dispose */
  build(a: Artifact): { o: THREE.Object3D; owned: boolean } {
    const made = this.custom.get(a.id)?.() ?? livingObject(a.model, this.w.m); if (made) return { o: made, owned: false };
    const tim = this.w.current.timber as THREE.Mesh | null, g = buildModel(a.model, this.w.current.terrain, tim ? tim.geometry : null);
    return { o: new THREE.Mesh(g, this.w.m.inspect), owned: g !== tim?.geometry };
  }
  show(a: Artifact, reduced: boolean) {
    this.clear(); this.open = a; const { o, owned } = this.build(a); this.owned = owned;
    const b = new THREE.Box3();
    o.updateMatrixWorld(true); o.traverse((q) => { const g = (q as THREE.Mesh).geometry; if (g) { g.computeBoundingBox(); b.union(g.boundingBox!.clone().applyMatrix4(q.matrixWorld)); } });
    const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    this.mesh = o; o.position.copy(c).multiplyScalar(-1); this.pivot.add(o); this.pivot.scale.setScalar(2 / s.length());
    const face: Record<string, [number, number]> = { 'section-1938': [-1.25, 0.12], 'section-1984': [-1.25, 0.12], revetment: [2.75, 0.12], robbed: [2.75, 0.2], bank: [0.75, 0.3], 'gate-block': [0.5, 0.6], socket: [0.35, 0.8], timber: [2.75, 0.12], 'iron-sherd': [0.25, 0.05], 'roman-sherd': [0.25, 0.05], postpit: [2.8, 0.25], report: [0.4, 0.95], photo: [0.3, 1.0], 'kit-1984': [0.35, 0.95], 'survey-1938': [0.35, 0.9], quern: [0.4, 0.75], person: [0.25, 0.06], archive: [0, 0], 'ia-sickle': [0.2, 1.0], 'ia-comb': [0.6, 0.9] };
    [this.yaw, this.pitch] = face[a.model] ?? [0.5, 0.35]; this.zoom = a.model === 'archive' ? 1.25 : 1; this.spin = !reduced && a.model !== 'archive';
  }
  clear() { if (this.mesh) { this.pivot.remove(this.mesh); if (this.owned) (this.mesh as THREE.Mesh).geometry.dispose(); this.mesh = null; } this.open = null; }
  render(dt: number) {
    const R = this.w.renderer, r = this.stage.getBoundingClientRect(), H = window.innerHeight; if (this.spin) this.yaw += dt * 0.22;
    this.pivot.rotation.set(this.pitch, this.yaw, 0, 'XYZ'); this.cam.aspect = r.width / Math.max(1, r.height); const d = 3.75 / Math.min(1, this.cam.aspect * 1.05) / this.zoom; this.cam.position.set(0, 0, d); this.cam.updateProjectionMatrix();
    const s = this.w.m.shared, k = ['uSunCol', 'uSkyCol', 'uGroundCol', 'uExposure', 'uMono', 'uFilm', 'uSat', 'uSun'], old = k.map((q) => (typeof s[q].value === 'number' ? s[q].value : s[q].value.clone()));
    s.uSunCol.value.set(2.5, 2.35, 2.1); s.uSkyCol.value.set(0.62, 0.68, 0.74); s.uGroundCol.value.set(0.2, 0.19, 0.17); s.uExposure.value = 0.95; s.uMono.value = 0; s.uFilm.value = 0; s.uSat.value = 1; s.uSun.value.set(-0.5, 0.62, 0.6).normalize();
    R.setClearColor(0x24282a, 1); R.setViewport(r.left, H - r.bottom, r.width, r.height); R.render(this.scene, this.cam); R.setViewport(0, 0, window.innerWidth, H);
    k.forEach((q, i) => { if (typeof old[i] === 'number') s[q].value = old[i]; else s[q].value.copy(old[i]); });
  }
}
