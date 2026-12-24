import * as THREE from 'three';
import type { EraScene } from './EraManager';
import { clamp, lerp } from './util';
import { BOUNDS, toWorld } from '../fort/geo';
import { ViewId, viewpoint } from './ViewpointManager';

export const EYE = 1.65;
export const MAX_ALT = 420;

/** First-person walker. The pose is kept in site metres and never belongs to an era. */
export class CameraController {
  x = 0; z = 0; yaw = 0; pitch = 0; private y = 0;
  fly = false; alt = 0; jog = false;
  move = { f: 0, s: 0, t: 0, u: 0 }; private goal: [number, number] | null = null; private vel = [0, 0]; bob = 0; moved = 0;
  constructor(readonly camera: THREE.PerspectiveCamera, private site: THREE.Object3D, public era: EraScene) {}

  goTo(id: ViewId) {
    const v = viewpoint(id), T = this.era.terrain; this.x = v.pos[0]; this.z = v.pos[1]; this.goal = null; this.vel = [0, 0]; this.fly = false; this.alt = 0;
    this.unstick(); this.y = T.height(this.x, this.z) + EYE;
    // aim at the undisturbed hill, so framing does not depend on the era
    const [lx, dy, lz] = v.look, dx = lx - this.x, dz = lz - this.z, aim = { exterior: 2.0, gate: 0.95, interior: 1.35 }[id] + dy * 0;
    this.yaw = Math.atan2(-dx, -dz); this.pitch = Math.atan2(aim - (NATURAL_Y[id] + EYE), Math.hypot(dx, dz)); this.sync();
  }
  /** true where a person could stand */
  free(x: number, z: number): boolean {
    if (!this.inBounds(x, z)) return false;
    const id = this.era.id, trench = (id === '1938' && Math.abs(x) < 1.5) || (id === '1984' && x > 16.2 && x < 18.8 && z > -15.5 && z < 8);
    if (this.era.terrain.isDug(x, z) && !trench) return false;
    return !this.era.blockers.some(([a, b, r]) => Math.abs(a - x) < r && Math.hypot(a - x, b - z) < r) && !this.era.land.blocked(x, z);
  }
  private inBounds(x: number, z: number) { const [X, Z] = toWorld(x, z); return X > BOUNDS.x0 && X < BOUNDS.x1 && Z > BOUNDS.z0 && Z < BOUNDS.z1; }
  /** go to a place on the hill (site metres), facing another */
  travel(x: number, z: number, lx: number, lz: number) {
    this.x = x; this.z = z; this.goal = null; this.vel = [0, 0]; this.fly = false; this.alt = 0; this.unstick();
    this.yaw = Math.atan2(-(lx - this.x), -(lz - this.z)); this.pitch = -0.06; this.y = this.era.terrain.height(this.x, this.z) + EYE; this.sync();
  }
  setFly(on: boolean): void {
    if (on === this.fly) return; this.fly = on; this.goal = null;
    if (on) { this.alt = Math.max(this.alt, 45); this.pitch = -0.45; } else { this.alt = 0; this.pitch = Math.max(this.pitch, -0.2); this.unstick(); this.y = this.era.terrain.height(this.x, this.z) + EYE; }
    this.sync();
  }
  private step(x: number, z: number, nx: number, nz: number): boolean {
    if (!this.free(nx, nz)) return !this.free(x, z); // already stuck: allow leaving
    const T = this.era.terrain, d = Math.hypot(nx - x, nz - z) || 1e-3, k = 0.35 / d, h0 = T.height(x, z), h1 = T.height(x + (nx - x) * k, z + (nz - z) * k);
    return h1 - h0 < 0.42 && h0 - h1 < 0.6;
  }
  /** After a date change: shift only if this spot is now inside a wall or trench. Returns metres moved. */
  unstick(): number {
    if (this.fly || this.free(this.x, this.z)) return 0;
    for (let r = 0.4; r < 9; r += 0.4) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, x = this.x + Math.cos(a) * r, z = this.z + Math.sin(a) * r;
      if (this.free(x, z)) { this.x = x; this.z = z; return r; }
    }
    return 0;
  }
  setEra(e: EraScene): number { this.era = e; this.goal = null; const m = this.unstick(); this.y = e.terrain.height(this.x, this.z) + EYE + this.alt; this.sync(); return m; }
  walkTo(x: number, z: number) { if (this.inBounds(x, z)) this.goal = [x, z]; }
  look(dx: number, dy: number) { this.yaw -= dx; this.pitch = clamp(this.pitch - dy, this.fly ? -1.5 : -1.25, 1.1); }

  update(dt: number, reduced: boolean): boolean {
    const m = this.move; this.yaw -= m.t * dt * 1.5; let vx = 0, vz = 0;
    if (m.f || m.s) {
      this.goal = null; const l = Math.max(1, Math.hypot(m.f, m.s)), c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      vx = (-s * m.f + c * m.s) / l; vz = (-c * m.f - s * m.s) / l;
    } else if (this.goal) { const dx = this.goal[0] - this.x, dz = this.goal[1] - this.z, d = Math.hypot(dx, dz); if (d < 0.25) this.goal = null; else { vx = dx / d; vz = dz / d; } }
    const sp = this.fly ? 8 + this.alt * 0.55 : this.jog ? 6.5 : 2.7, k = 1 - Math.exp(-dt * 9); this.vel[0] += (vx * sp - this.vel[0]) * k; this.vel[1] += (vz * sp - this.vel[1]) * k;
    const nx = this.x + this.vel[0] * dt, nz = this.z + this.vel[1] * dt, go = Math.hypot(this.vel[0], this.vel[1]) > 0.03; let did = false;
    if (this.fly) {
      this.alt = clamp(this.alt + m.u * dt * (10 + this.alt * 0.7), 2, MAX_ALT);
      if (go && this.inBounds(nx, nz)) { this.x = nx; this.z = nz; did = true; }
      did ||= !!m.u;
    } else if (go) {
      if (this.step(this.x, this.z, nx, nz)) { this.x = nx; this.z = nz; did = true; }
      else if (this.step(this.x, this.z, nx, this.z)) { this.x = nx; did = true; }
      else if (this.step(this.x, this.z, this.x, nz)) { this.z = nz; did = true; }
      else { this.vel = [0, 0]; this.goal = null; }
      if (did) { const q = Math.hypot(this.vel[0], this.vel[1]) * dt; this.moved += q; this.bob += q; }
    }
    const h = this.era.terrain.height(this.x, this.z) + EYE + this.alt; this.y = lerp(this.y, h, 1 - Math.exp(-dt * (this.fly ? 4 : 10)));
    this.sync(reduced || this.fly ? 0 : Math.sin(this.bob * 4.4) * 0.022 * Math.min(1, Math.hypot(...(this.vel as [number, number]))));
    return did || !!m.t;
  }
  private q = new THREE.Quaternion(); private e = new THREE.Euler();
  sync(bob = 0) {
    this.camera.position.set(this.x, this.y + bob, this.z).applyQuaternion(this.site.quaternion);
    this.camera.quaternion.copy(this.site.quaternion).multiply(this.q.setFromEuler(this.e.set(this.pitch, this.yaw, 0, 'YXZ')));
    this.camera.updateMatrixWorld(true);
  }
  get eye(): [number, number, number] { return [this.x, this.y, this.z]; }
  pose() { return { x: this.x, z: this.z, yaw: this.yaw, pitch: this.pitch }; }
}
/** nominal ground level at each viewpoint, before any earthwork */
const NATURAL_Y: Record<ViewId, number> = { exterior: -2.9, gate: -0.75, interior: 0.35 };
