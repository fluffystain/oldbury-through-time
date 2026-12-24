/**
 * Headset mode (WebXR, immersive-vr), for Meta Quest and similar.
 * The visitor's site position still belongs to the walker; this file only places a "rig"
 * so that the headset sits over that position, and draws the few controls a headset needs
 * (the web page's buttons cannot be seen inside an immersive view).
 */
import * as THREE from 'three';
import eraData from '../data/eras.json';
import evidence from '../data/evidence.json';
import viewpoints from '../data/viewpoints.json';
import { Artifact, HotspotManager, standing } from '../interaction/HotspotManager';
import { NE_GATE, OLD_ROAD, OUTLINE, Place, POND, S_GATE, SPRING, STREAM, toWorld, TRACKS, XZ } from '../fort/geo';
import { EYE } from '../world/CameraController';
import { box } from '../world/util';
import type { EraId } from '../world/Terrain';
import type { ViewId } from '../world/ViewpointManager';
import type { World } from '../world/World';

export interface VrHooks {
  era(): EraId; setEra(id: EraId): Promise<void>; setView(id: ViewId): void;
  evidence(): boolean; setEvidence(on: boolean): void; timber(): boolean; setTimber(on: boolean): void;
  begin(): void; end(): void; frame(dt: number): void;
  object(a: Artifact): { o: THREE.Object3D; owned: boolean }; places(): Place[];
}
interface Item { x: number; y: number; w: number; h: number; label: string; on?: boolean; run: () => void }

const VS = `precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; in vec2 uv; out vec2 v;
void main(){ v = uv; gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`;
const PANEL_FS = `precision highp float; uniform sampler2D uMap; in vec2 v; out vec4 o; void main(){ vec4 t = texture(uMap, v); if(t.a < .02) discard; o = t; }`;
const FLAT_FS = `precision highp float; uniform vec3 uCol; in vec2 v; out vec4 o; void main(){ o = vec4(uCol, 1.); }`;
const flat = (r: number, g: number, b: number) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FLAT_FS, uniforms: { uCol: { value: new THREE.Vector3(r, g, b) } } });
function geometry(p: number[], uv: number[], i: number[]) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(i); return g;
}

/** A flat board drawn on a 2D canvas, with rectangular buttons. */
class Panel {
  items: Item[] = []; hot: Item | null = null; readonly mesh: THREE.Mesh; private cv = document.createElement('canvas'); private tex: THREE.Texture; private paint: (g: CanvasRenderingContext2D) => Item[] = () => [];
  readonly height: number;
  constructor(readonly px: number, readonly py: number, readonly width: number) {
    this.cv.width = px; this.cv.height = py; this.height = (width * py) / px;
    this.tex = new THREE.Texture(this.cv as unknown as HTMLImageElement); this.tex.generateMipmaps = false; this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    const w = width / 2, h = this.height / 2;
    this.mesh = new THREE.Mesh(geometry([-w, -h, 0, w, -h, 0, w, h, 0, -w, h, 0], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3]),
      new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: PANEL_FS, uniforms: { uMap: { value: this.tex } }, transparent: true, depthTest: false, depthWrite: false }));
    this.mesh.renderOrder = 20; this.mesh.visible = false; this.mesh.frustumCulled = false;
  }
  show(paint: (g: CanvasRenderingContext2D) => Item[]) { this.paint = paint; this.hot = null; this.mesh.visible = true; this.redraw(); }
  redraw() {
    const g = this.cv.getContext('2d')!; g.clearRect(0, 0, this.px, this.py); g.fillStyle = 'rgba(27,33,29,.95)'; g.beginPath(); g.roundRect(0, 0, this.px, this.py, 28); g.fill();
    g.textBaseline = 'top'; g.textAlign = 'left'; this.items = this.paint(g);
    for (const b of this.items) {
      const lit = this.hot !== null && this.hot.label === b.label && this.hot.x === b.x && this.hot.y === b.y;
      g.fillStyle = b.on ? '#cfe0a8' : lit ? '#4a5a44' : '#35403a'; g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 14); g.fill();
      if (lit) { g.strokeStyle = '#f2f1e9'; g.lineWidth = 4; g.stroke(); }
      g.fillStyle = b.on ? '#1d2614' : '#f2f1e9'; g.font = '600 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2, b.w - 16); g.textAlign = 'left'; g.textBaseline = 'top';
    }
    this.tex.needsUpdate = true;
  }
  /** ray in the same space as the mesh (rig space); returns distance and button */
  hit(o: THREE.Vector3, d: THREE.Vector3): { t: number; item: Item | null } | null {
    if (!this.mesh.visible) return null;
    const q = this.mesh.quaternion, inv = new THREE.Quaternion().copy(q).invert(), lo = o.clone().sub(this.mesh.position).applyQuaternion(inv), ld = d.clone().applyQuaternion(inv);
    if (Math.abs(ld.z) < 1e-4) return null; const t = -lo.z / ld.z; if (t < 0) return null;
    const u = (lo.x + ld.x * t) / this.width + 0.5, v = 0.5 - (lo.y + ld.y * t) / this.height; if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    const x = u * this.px, y = v * this.py; return { t, item: this.items.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) ?? null };
  }
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, line: number, maxLines: number): number {
  const words = text.split(' '); let row = '', n = 0;
  for (let k = 0; k < words.length; k++) {
    const next = row ? `${row} ${words[k]}` : words[k];
    if (g.measureText(next).width > width && row) { n++; if (n === maxLines) { g.fillText(`${row} …`, x, y); return y + line; } g.fillText(row, x, y); y += line; row = words[k]; } else row = next;
  }
  if (row) { g.fillText(row, x, y); y += line; } return y;
}

/** prints are this much bigger in the headset */
const PRINT = 1.7;

export class VrMode {
  active = false;
  private rig = new THREE.Group(); private menu = new Panel(1100, 800, 1.25); private info = new Panel(900, 1100, 0.85);
  private photo = new Panel(1600, 1500, 1.7); private plan = new Panel(900, 1080, 0.8); private mapOn = false; private planAt = ''; private prints = new Set<THREE.Object3D>(); private owned = false;
  private rays: THREE.Mesh[] = []; private dots: { a: Artifact; mesh: THREE.Mesh }[] = []; private dotsFor = ''; private dotGeo: THREE.BufferGeometry;
  private paints = [flat(0.31, 0.76, 0.48), flat(1, 0.68, 0.26), flat(0.73, 0.54, 1), flat(0.76, 0.79, 0.82), flat(1, 1, 1)];
  private object: THREE.Group | null = null; private spin = 0;
  private rigYaw = 0; private head = { x: 0, y: EYE, z: 0, yaw: 0 }; private aligned = false; private prev = 0; private turned = false; private pressed = new Map<string, boolean>(); private hover: Artifact | null = null; private since = 0;

  constructor(private w: World, private hot: HotspotManager, private hooks: VrHooks) {
    const b = box(1, 1, 1), ray = geometry(b.p, b.uv, b.i);
    for (let k = 0; k < 2; k++) { const m = new THREE.Mesh(ray, this.paints[4]); m.visible = false; m.frustumCulled = false; this.rays.push(m); this.rig.add(m); }
    this.dotGeo = ray; this.rig.add(this.menu.mesh); this.rig.add(this.info.mesh); this.rig.add(this.photo.mesh); this.rig.add(this.plan.mesh);
  }

  /** Shows the button only where a headset session can really start. */
  static async offer(button: HTMLElement, w: World, make: () => VrMode): Promise<void> {
    const xr = (navigator as unknown as { xr?: { isSessionSupported(m: string): Promise<boolean>; requestSession(m: string, o: object): Promise<any> } }).xr;
    const r = w.renderer as unknown as { xr?: any };
    if (!xr || !r.xr || !(await xr.isSessionSupported('immersive-vr').catch(() => false))) return;
    let mode: VrMode | null = null; button.hidden = false;
    button.addEventListener('click', async () => {
      if (mode?.active) return;
      try {
        const session = await xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
        mode ??= make(); await mode.start(session);
      } catch (e) { console.warn('The headset view could not start.', e); button.querySelector('span')!.textContent = 'VR failed'; }
    });
  }

  private async start(session: any) {
    const R = this.w.renderer as any;
    R.xr.enabled = true; R.xr.setReferenceSpaceType('local-floor'); R.xr.setFramebufferScaleFactor?.(0.9);
    this.hooks.begin(); this.active = true; this.aligned = false; this.prev = 0; this.pressed.clear();
    this.w.scene.add(this.rig); this.rig.add(this.w.camera); this.w.m.shared.uXR.value = 1;
    session.addEventListener('end', () => this.stop());
    session.addEventListener('select', (e: any) => this.select(e));
    try { await R.xr.setSession(session); } catch (e) { this.stop(); void session.end().catch(() => {}); throw e; }
    R.xr.setFoveation?.(1);
    R.setAnimationLoop((now: number, frame: any) => { if (frame) this.frame(now, frame); });
  }
  private stop() {
    if (!this.active) return; this.active = false;
    const R = this.w.renderer as any; R.setAnimationLoop(null); R.xr.enabled = false;
    this.closeInfo(); this.hideDots(); this.menu.mesh.visible = this.plan.mesh.visible = false; this.mapOn = false; this.prints.forEach((p) => p.scale.setScalar(1)); this.prints.clear(); this.w.camera.removeFromParent(); this.rig.removeFromParent(); this.w.m.shared.uXR.value = 0;
    this.w.walker.pitch = 0; this.w.walker.move = { f: 0, s: 0, t: 0, u: 0 }; this.w.walker.sync();
    // three restores the canvas size just after the session's end event
    setTimeout(() => { this.w.resize(); this.hooks.end(); }, 0);
  }

  /* ---------- per frame ---------- */
  private frame(now: number, frame: any) {
    const R = this.w.renderer as any, space = R.xr.getReferenceSpace(), pose = frame.getViewerPose(space), walker = this.w.walker, dt = this.prev ? Math.min(0.1, (now - this.prev) / 1000) : 1 / 72; this.prev = now;
    if (pose) {
      const p = pose.transform.position, o = pose.transform.orientation, yaw = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(o.x, o.y, o.z, o.w), 'YXZ').y;
      if (!this.aligned) { this.head = { x: p.x, y: p.y, z: p.z, yaw }; this.align(); this.aligned = true; this.openMenu(); }
      // real steps in the room move the visitor on the site too
      const [dx, dz] = this.turn(p.x - this.head.x, p.z - this.head.z); walker.x += dx; walker.z += dz;
      this.head = { x: p.x, y: p.y, z: p.z, yaw };
    }
    const session = R.xr.getSession(); let f = 0, s = 0;
    for (const src of session.inputSources) {
      const gp = src.gamepad; if (!gp) continue; const ax = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] ?? 0, ay = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] ?? 0;
      if (src.handedness === 'left') { if (Math.hypot(ax, ay) > 0.18) { s = ax * 0.75; f = -ay * 0.75; } }
      else if (src.handedness === 'right') {
        if (this.object && Math.abs(ax) > 0.25) this.spin += ax * dt * 2.5;
        else if (Math.abs(ax) > 0.65) { if (!this.turned) { this.rigYaw -= Math.sign(ax) * (Math.PI / 6); this.turned = true; } } else if (Math.abs(ax) < 0.35) this.turned = false;
      }
      // A or X (and B or Y) open and close the menu
      const down = !!(gp.buttons[4]?.pressed || gp.buttons[5]?.pressed); if (down && !this.pressed.get(src.handedness)) this.toggleMenu(); this.pressed.set(src.handedness, down);
      // pressing either thumbstick in shows or hides the map
      const click = !!gp.buttons[3]?.pressed; if (click && !this.pressed.get(`${src.handedness}-map`)) this.toggleMap(); this.pressed.set(`${src.handedness}-map`, click);
    }
    walker.yaw = this.rigYaw + this.head.yaw; walker.move.f = f; walker.move.s = s; walker.update(dt, true);
    this.place(); this.dotsUpdate(); this.mapUpdate(); this.pointers(frame, space);
    if (this.object) { this.spin += dt * 0.35; this.object.rotation.y = this.spin; }
    this.hooks.frame(dt);
  }
  private turn(x: number, z: number): [number, number] { const c = Math.cos(this.rigYaw), s = Math.sin(this.rigYaw); return [x * c + z * s, -x * s + z * c]; }
  /** face the way the walker was facing */
  private align() { this.rigYaw = this.w.walker.yaw - this.head.yaw; }
  private place() {
    const site = this.w.site.quaternion, [x, y, z] = this.w.walker.eye, [ox, oz] = this.turn(this.head.x, this.head.z);
    this.rig.position.set(x - ox, y - EYE, z - oz).applyQuaternion(site);
    this.rig.quaternion.copy(site).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, this.rigYaw, 0, 'YXZ')));
    this.rig.updateMatrixWorld(true);
  }

  /* ---------- objects in the landscape ---------- */
  private dotsUpdate() {
    const era = this.hooks.era(), key = `${era}:${this.hot.spots.length}:${this.hot.spots[0]?.a.id}`;
    if (key !== this.dotsFor) {
      this.dots.forEach((d) => d.mesh.removeFromParent()); this.dotsFor = key; this.since = 0;
      this.w.current.group.traverse((o) => { if (o.userData.print) { o.scale.setScalar(PRINT); this.prints.add(o); } });
      this.dots = this.hot.spots.map((s) => { const m = new THREE.Mesh(this.dotGeo, this.paints[Math.max(0, evidence.classes.findIndex((c) => c.key === s.a.evidenceClass))]); this.hot.markerPoint(s, PRINT, m.position); m.rotation.set(0.6, 0.8, 0); m.scale.setScalar(0.07); m.frustumCulled = false; m.visible = false; this.w.site.add(m); return { a: s.a, mesh: m }; });
    }
    const check = this.since++ % 12 === 0, [x, , z] = this.w.walker.eye;
    this.dots.forEach((d, k) => {
      const s = this.hot.spots[k]; if (!s) return;
      this.hot.markerPoint(s, PRINT, d.mesh.position);
      if (check) d.mesh.visible = Math.hypot(s.p.x - x, s.p.z - z) < 30 && (s.a.model !== 'timber' || this.hooks.timber()) && this.hot.clear(s.p, s.a.radius);
      d.mesh.scale.setScalar((d.a === this.hover ? 0.14 : 0.07) * (this.photo.mesh.visible ? 0 : 1));
    });
  }
  private hideDots() { this.dots.forEach((d) => d.mesh.removeFromParent()); this.dots = []; this.dotsFor = ''; }

  /* ---------- pointing and selecting ---------- */
  private ray(frame: any, space: any, src: any): { o: THREE.Vector3; d: THREE.Vector3 } | null {
    const pose = frame.getPose(src.targetRaySpace, space); if (!pose) return null;
    const p = pose.transform.position, q = pose.transform.orientation;
    return { o: new THREE.Vector3(p.x, p.y, p.z), d: new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)) };
  }
  /** what a ray (rig space) is pointing at: a panel first, then an object, then the ground */
  private target(o: THREE.Vector3, d: THREE.Vector3): { t: number; panel?: Panel; item?: Item | null; art?: Artifact; ground?: [number, number] } {
    for (const panel of [this.photo, this.info, this.menu, this.plan]) { const h = panel.hit(o, d); if (h) return { t: h.t, panel, item: h.item }; }
    if (this.photo.mesh.visible) return { t: 6 };
    const site = this.w.site.quaternion, inv = new THREE.Quaternion().copy(site).invert();
    const so = o.clone().applyQuaternion(this.rig.quaternion).add(this.rig.position).applyQuaternion(inv), sd = d.clone().applyQuaternion(this.rig.quaternion).applyQuaternion(inv);
    let best: { t: number; art: Artifact } | null = null;
    this.dots.forEach((dot, k) => {
      if (!dot.mesh.visible) return; const s = this.hot.spots[k];
      for (const [p, r] of [[s.p, s.a.radius * (s.a.archive ? PRINT : 1)], [dot.mesh.position, 0.09]] as const) { // the object itself, or its marker
        const v = p.clone().sub(so), t = v.dot(sd); if (t < 0) continue; if (Math.sqrt(Math.max(0, v.lengthSq() - t * t)) < Math.max(r, 0.04 * t) && (!best || t < best.t)) best = { t, art: s.a };
      }
    });
    if (best) return best;
    const T = this.w.current.terrain;
    for (let t = 0.4; t < 30; t += 0.15) { const x = so.x + sd.x * t, z = so.z + sd.z * t; if (T.height(x, z) > so.y + sd.y * t) return { t, ground: [x, z] }; }
    return { t: 6 };
  }
  private pointers(frame: any, space: any) {
    const session = (this.w.renderer as any).xr.getSession(); let n = 0; const seen = new Map<Panel, Item | null>(); this.hover = null;
    for (const src of session.inputSources) {
      if (n > 1 || src.targetRayMode !== 'tracked-pointer') continue; const r = this.ray(frame, space, src); if (!r) continue;
      const hit = this.target(r.o, r.d), m = this.rays[n++], len = Math.min(hit.t, 8);
      m.visible = true; m.scale.set(0.0028, 0.0028, len); m.position.copy(r.o).addScaledVector(r.d, len / 2); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), r.d);
      if (hit.panel && hit.item) seen.set(hit.panel, hit.item); if (hit.art) this.hover = hit.art;
    }
    for (; n < 2; n++) this.rays[n].visible = false;
    for (const panel of [this.menu, this.info, this.photo, this.plan]) { const it = seen.get(panel) ?? null; if (panel.mesh.visible && it?.label !== panel.hot?.label) { panel.hot = it; panel.redraw(); } }
  }
  private select(e: any) {
    if (!this.active) return; const r = this.ray(e.frame, (this.w.renderer as any).xr.getReferenceSpace(), e.inputSource); if (!r) return;
    this.place(); const hit = this.target(r.o, r.d);
    if (hit.panel) hit.item?.run();
    else if (this.photo.mesh.visible) return; // a photograph stays up until it is closed
    else if (hit.art) this.openInfo(hit.art);
    else if (hit.ground && this.w.walker.free(...hit.ground)) { [this.w.walker.x, this.w.walker.z] = hit.ground; }
    else if (!hit.ground) this.toggleMenu(); // pointing at the sky: the way back to the menu without an A button
  }

  /* ---------- panels ---------- */
  /** put a board in front of where the visitor is looking, upright */
  private front(o: THREE.Object3D, dist: number, side: number, drop: number) {
    const y = this.head.yaw, fx = -Math.sin(y), fz = -Math.cos(y);
    o.position.set(this.head.x + fx * dist - fz * side, Math.max(1, this.head.y) - drop, this.head.z + fz * dist + fx * side); o.rotation.set(0, y, 0);
  }
  private toggleMenu() { if (this.info.mesh.visible || this.photo.mesh.visible) { this.closeInfo(); return; } if (this.menu.mesh.visible) this.menu.mesh.visible = false; else this.openMenu(); }
  private openMenu() { this.closeInfo(); this.front(this.menu.mesh, 1.6, 0, 0.12); this.menu.show((g) => this.paintMenu(g)); }
  private paintMenu(g: CanvasRenderingContext2D): Item[] {
    const era = eraData.find((e) => e.id === this.hooks.era())!, items: Item[] = [];
    g.fillStyle = '#cfe0a8'; g.font = '600 28px system-ui, sans-serif'; g.fillText('Oldbury Through Time · north-east gate', 40, 32);
    g.fillStyle = '#f2f1e9'; g.font = '600 54px system-ui, sans-serif'; g.fillText(era.label, 40, 74, 1020);
    g.fillStyle = '#c3c7b9'; g.font = '26px system-ui, sans-serif'; wrap(g, era.confidence, 40, 144, 1020, 34, 2);
    g.fillText('Period', 40, 224);
    eraData.forEach((e, k) => items.push({ x: 40 + k * 172, y: 262, w: 164, h: 84, label: e.short, on: e.id === era.id, run: () => { void this.changeEra(e.id as EraId); } }));
    g.fillText('Jump to', 40, 372);
    viewpoints.forEach((v, k) => items.push({ x: 40 + k * 344, y: 410, w: 332, h: 84, label: v.label, run: () => { this.hooks.setView(v.id as ViewId); this.align(); this.place(); this.menu.mesh.visible = false; } }));
    items.push({ x: 383, y: 524, w: 333, h: 76, label: 'Map', on: this.mapOn, run: () => this.toggleMap() });
    items.push({ x: 40, y: 524, w: 333, h: 76, label: 'Evidence colours', on: this.hooks.evidence(), run: () => { this.hooks.setEvidence(!this.hooks.evidence()); this.menu.redraw(); } });
    if (era.id === 'iron-age') items.push({ x: 726, y: 524, w: 334, h: 76, label: 'Guessed timber gate', on: this.hooks.timber(), run: () => { this.hooks.setTimber(!this.hooks.timber()); this.since = 0; this.menu.redraw(); } });
    g.fillStyle = '#c3c7b9'; g.font = '25px system-ui, sans-serif'; wrap(g, 'Left stick: walk. Right stick: turn. Trigger or pinch: press a button, open a marker, or jump to the ground you point at. A or X, or trigger at the sky: this menu. Press a stick in: map. The ground is illustrative, not surveyed.', 40, 616, 1020, 32, 3);
    items.push({ x: 40, y: 728, w: 505, h: 52, label: 'Close menu', run: () => { this.menu.mesh.visible = false; } });
    items.push({ x: 555, y: 728, w: 505, h: 52, label: 'Leave VR', run: () => { void (this.w.renderer as any).xr.getSession()?.end(); } });
    return items;
  }
  private async changeEra(id: EraId) {
    if (id === this.hooks.era()) return; this.hideDots(); const label = eraData.find((e) => e.id === id)!.label;
    this.menu.show((g) => { g.fillStyle = '#f2f1e9'; g.font = '600 48px system-ui, sans-serif'; g.fillText(`Building ${label}…`, 40, 340, 1020); return []; });
    await new Promise((r) => setTimeout(r, 120)); if (!this.active) return;
    await this.hooks.setEra(id); if (this.active) this.openMenu();
  }
  private toggleMap() { this.mapOn = !this.mapOn; this.planAt = ''; if (this.mapOn) { this.closeInfo(); this.menu.mesh.visible = false; } else this.plan.mesh.visible = false; }
  /** the plan steps aside while a board is open, and follows the visitor */
  private mapUpdate() {
    const show = this.mapOn && !this.menu.mesh.visible && !this.info.mesh.visible && !this.photo.mesh.visible;
    if (!show) { this.plan.mesh.visible = false; return; }
    const k = this.w.walker, key = `${this.hooks.era()} ${k.x.toFixed(0)} ${k.z.toFixed(0)} ${(k.yaw * 8).toFixed(0)}`;
    if (!this.plan.mesh.visible) { this.front(this.plan.mesh, 1.25, -0.5, 0.3); this.planAt = key; this.plan.show((g) => this.paintMap(g)); }
    else if (key !== this.planAt) { this.planAt = key; this.plan.redraw(); }
  }
  private paintMap(g: CanvasRenderingContext2D): Item[] {
    const S = 0.49, path = (l: XZ[], close = false) => { g.beginPath(); l.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (close) g.closePath(); };
    const dot = (p: XZ, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); };
    g.fillStyle = '#f2f1e9'; g.font = '600 40px system-ui, sans-serif'; g.fillText('The whole hillfort', 40, 28); g.font = '600 30px system-ui, sans-serif'; g.fillText('N ↑', 800, 34);
    g.save(); g.translate(450, 90); g.scale(S, S); g.translate(160, 260); g.lineJoin = 'round';
    path(OUTLINE, true); g.fillStyle = '#3f5138'; g.fill(); g.strokeStyle = '#d8c38c'; g.lineWidth = 16; g.stroke();
    path(STREAM); g.strokeStyle = '#7fb2c9'; g.lineWidth = 9; g.stroke(); dot(POND, 18, '#7fb2c9'); dot(SPRING, 10, '#7fb2c9');
    g.strokeStyle = '#d9d6c8'; g.setLineDash([26, 18]); path(OLD_ROAD); g.lineWidth = 8; g.stroke(); g.lineWidth = 4; for (const t of TRACKS) { path(t); g.stroke(); } g.setLineDash([]);
    dot(NE_GATE, 18, '#fff'); dot(S_GATE, 18, '#fff');
    const places = this.hooks.places(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 58px system-ui, sans-serif';
    places.forEach((p, n) => { dot(p.at, 46, '#222a25'); g.fillStyle = '#f2f1e9'; g.fillText(String(n + 1), p.at[0], p.at[1] + 3); });
    const w = this.w.walker, [X, Z] = toWorld(w.x, w.z); g.translate(X, Z); g.rotate(Math.PI / 4 - w.yaw);
    g.fillStyle = 'rgba(255,221,80,.55)'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 190, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45); g.closePath(); g.fill(); dot([0, 0], 34, '#ffdd50'); g.restore();
    g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = '#c3c7b9'; g.font = '24px system-ui, sans-serif';
    places.forEach((p, n) => g.fillText(`${n + 1}  ${p.label}`, 40, 690 + n * 34, 360));
    g.fillText('Yellow: you and the way you face.', 40, 940); g.fillText('Traced plan, not surveyed.', 40, 972);
    return [{ x: 560, y: 990, w: 300, h: 70, label: 'Hide map', run: () => this.toggleMap() }];
  }
  private openPhoto(a: Artifact) {
    this.closeInfo(); this.menu.mesh.visible = false; this.front(this.photo.mesh, 1.7, 0, 0.05);
    const img = new Image();
    this.photo.show((g) => {
      g.fillStyle = '#f2f1e9'; g.font = '600 50px system-ui, sans-serif'; g.fillText(a.title, 40, 30, 1520);
      if (img.complete && img.naturalWidth) { const k = Math.min(1520 / img.naturalWidth, 1080 / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; g.drawImage(img, 800 - w / 2, 110 + (1080 - h) / 2, w, h); }
      else g.fillText('Loading the picture…', 560, 620);
      g.font = '34px system-ui, sans-serif'; wrap(g, a.description, 40, 1220, 1520, 44, 3);
      return [{ x: 40, y: 1385, w: 1520, h: 90, label: 'Close', run: () => this.closeInfo() }];
    });
    img.onload = () => { if (this.photo.mesh.visible) this.photo.redraw(); }; img.src = a.image!;
  }
  private openInfo(a: Artifact) {
    if (a.archive && a.image) { this.openPhoto(a); return; }
    this.closeInfo(); this.menu.mesh.visible = false; this.front(this.info.mesh, 1.3, 0.22, 0.1);
    const c = evidence.classes.find((k) => k.key === a.evidenceClass)!;
    this.info.show((g) => {
      g.fillStyle = '#f2f1e9'; g.font = '600 46px system-ui, sans-serif'; let y = wrap(g, a.title, 40, 36, 820, 52, 3) + 8;
      g.fillStyle = '#cfe0a8'; g.font = '600 28px system-ui, sans-serif'; y = wrap(g, `${c.icon} ${a.kind} · ${a.date}`, 40, y, 820, 36, 2) + 12;
      g.fillStyle = '#f2f1e9'; g.font = '28px system-ui, sans-serif'; y = wrap(g, a.description, 40, y, 820, 37, 10) + 16;
      g.fillStyle = '#c3c7b9'; g.font = '600 26px system-ui, sans-serif'; g.fillText('Not known', 40, y); y += 34; g.font = '26px system-ui, sans-serif'; y = wrap(g, a.unknown, 40, y, 820, 34, 6) + 14;
      wrap(g, `${standing(a)} Material: ${a.material}. Size: ${a.size}. The placing is illustrative, not a findspot.`, 40, y, 820, 34, 6);
      return [{ x: 40, y: 1000, w: 820, h: 72, label: 'Close', run: () => this.closeInfo() }];
    });
    const { o, owned } = this.hooks.object(a), bounds = new THREE.Box3(); this.owned = owned;
    o.updateMatrixWorld(true); o.traverse((q) => { q.frustumCulled = false; const g = (q as THREE.Mesh).geometry; if (g) { g.computeBoundingBox(); bounds.union(g.boundingBox!.clone().applyMatrix4(q.matrixWorld)); } });
    const centre = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
    o.position.copy(centre).multiplyScalar(-1); this.object = new THREE.Group(); this.object.add(o); this.object.scale.setScalar(0.55 / size.length());
    this.front(this.object, 1.0, -0.45, 0.35); this.spin = this.object.rotation.y + 0.5; this.rig.add(this.object);
  }
  private closeInfo() {
    this.info.mesh.visible = this.photo.mesh.visible = false; if (!this.object) return;
    if (this.owned) (this.object.children[0] as THREE.Mesh).geometry.dispose(); this.object.removeFromParent(); this.object = null;
  }
}
