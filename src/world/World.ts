import * as THREE from 'three';
import { CameraController } from './CameraController';
import { EraManager, EraScene } from './EraManager';
import { Lighting } from './Lighting';
import { loadTextures, Materials } from './Materials';
import { EraId, FIELD_N, FIELD_SIZE, Heightmap, setDem } from './Terrain';
import { MOODS } from './Lighting';
import { surface } from './util';
import { Quality, Vegetation } from './Vegetation';

const BEARING = Math.PI / 4;

export class World {
  scene = new THREE.Scene(); site = new THREE.Group(); camera = new THREE.PerspectiveCamera(58, 1, 0.08, 6000);
  renderer!: THREE.WebGLRenderer; m!: Materials; eras!: EraManager; light!: Lighting; veg!: Vegetation; walker!: CameraController; current!: EraScene;
  timberOn = true; private scale = 1; private slow = 0; private n = 0; fps = 0;
  constructor(readonly canvas: HTMLCanvasElement, readonly q: Quality) {}

  async init(base: string, dem: Heightmap | null, keep: number, first: EraId, onProgress: (f: number, msg: string) => void) {
    setDem(dem);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: this.q.name !== 'low' || isHeadset(), powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.info.autoReset = true;
    const tex = await loadTextures(base, this.q.tex, (f) => onProgress(f * 0.6, 'Loading sandstone, soil and leaves'));
    this.m = new Materials(tex.albedo, tex.normal, tex.leaf);
    this.site.rotation.y = -BEARING; this.site.updateMatrixWorld(true); this.scene.add(this.site);
    const dome = surface(32, 16, (u, v) => { const a = u * 6.28319, b = (v - 0.12) * Math.PI * 0.568; return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)]; }), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(dome.p, 3)); g.setIndex(dome.i);
    const sky = new THREE.Mesh(g, this.m.sky); sky.frustumCulled = false; sky.renderOrder = 10; this.m.sky.side = THREE.DoubleSide; this.scene.add(sky);
    onProgress(0.68, 'Growing trees'); await pause();
    this.veg = new Vegetation(this.m, this.q); this.site.add(this.veg.grassMesh);
    this.light = new Lighting(this.m, this.site, this.q.shadow);
    this.eras = new EraManager(this.m, this.veg, this.q, keep);
    onProgress(0.85, 'Shaping the earthworks'); await pause();
    this.show(first); this.walker = new CameraController(this.camera, this.site, this.current); this.resize();
    return tex.missing;
  }
  /** Swap the era group. The camera is not touched here. */
  show(id: EraId): EraScene {
    const e = this.eras.get(id); if (this.current && this.current !== e) this.current.group.removeFromParent();
    this.current = e; if (!e.group.parent) this.site.add(e.group); if (e.timber) e.timber.visible = this.timberOn;
    this.light.apply(id); this.refresh(true); return e;
  }
  private field: THREE.DataTexture | null = null; private box: [number, number, number, number] = [0, 0, 1, 1];
  private growing: { rows: Generator<void, THREE.DataTexture>; box: [number, number, number, number] } | null = null;
  private eyeSite(): [number, number] { return this.walker ? [this.walker.x, this.walker.z] : [0, -12]; }
  /** bring grass, levels of detail and the shadow focus up to the visitor at once */
  refresh(now: boolean) {
    const [x, z] = this.eyeSite(), e = this.current; this.growing = null;
    e.land.update(x, z, now ? 12 : 1);
    const box: [number, number, number, number] = [x - FIELD_SIZE / 2, z - FIELD_SIZE / 2, FIELD_SIZE, FIELD_SIZE];
    this.setField(e.terrain.field(box, FIELD_N), box); this.focusShadow(x, z);
  }
  private setField(t: THREE.DataTexture, box: [number, number, number, number]) {
    this.field?.dispose(); this.field = t; this.box = box; const u = this.m.grass.uniforms; u.uField.value = t; u.uFieldBox.value.set(...box);
  }
  private focusShadow(x: number, z: number) { const gate = Math.hypot(x, z + 5) < 20; this.light.focus = gate ? [0, 0, -5] : [x, this.current.terrain.height(x, z), z]; }
  /** once a frame: keep the near world detailed as the visitor moves */
  follow(dt: number) {
    const c = this.walker, e = this.current, x = c.x, z = c.z, alt = c.alt;
    let dirty = e.land.update(x, z, 1) && alt < 60;
    if (this.growing) { let r = this.growing.rows.next(); for (let k = 0; k < 2 && !r.done; k++) r = this.growing.rows.next(); if (r.done) { this.setField(r.value, this.growing.box); this.growing = null; } }
    else if (alt < 12 && (Math.abs(x - this.box[0] - FIELD_SIZE / 2) > 7 || Math.abs(z - this.box[1] - FIELD_SIZE / 2) > 7)) {
      const box: [number, number, number, number] = [x - FIELD_SIZE / 2, z - FIELD_SIZE / 2, FIELD_SIZE, FIELD_SIZE]; this.growing = { rows: e.terrain.fieldRows(box, FIELD_N), box };
    }
    this.veg.grassMesh.visible = alt < 14;
    const f = this.light.focus, far = Math.hypot(x - f[0], z - f[2]) > (Math.hypot(x, z + 5) < 20 ? 40 : 18);
    this.since += dt; if ((far || dirty) && this.since > 0.6) { this.focusShadow(x, z); this.since = 0; this.bake(); }
    // clearer air and a farther near plane from above, so the whole hill reads
    this.m.shared.uFog.value = MOODS[e.id].density / (1 + Math.max(0, alt - 3) / 45);
    const near = alt > 25 ? 1 : 0.08; if (this.camera.near !== near) { this.camera.near = near; this.camera.updateProjectionMatrix(); }
  }
  private since = 0;
  bake() { const g = this.veg.grassMesh, v = g.visible; this.light.bake(this.renderer, this.scene); g.visible = v; }
  setTimber(on: boolean) { this.timberOn = on; if (this.current.timber) { this.current.timber.visible = on; this.light.bake(this.renderer, this.scene); } }
  resize() {
    if ((this.renderer as unknown as { xr?: { isPresenting: boolean } }).xr?.isPresenting) return; // the headset owns the size
    const w = window.innerWidth, h = window.innerHeight; this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.q.dpr) * this.scale);
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.fov = w < h ? 72 : 58; this.camera.updateProjectionMatrix();
    this.renderer.getDrawingBufferSize(this.m.shared.uRes.value);
  }
  render(time: number, wind: boolean) {
    const s = this.m.shared; s.uTime.value = wind ? time : 3; s.uWind.value = wind ? 1 : 0;
    const [x, y, z] = this.walker.eye; this.m.grass.uniforms.uEye.value.set(x, y, z);
    this.renderer.setClearColor(0x8d979c, 1); this.renderer.render(this.scene, this.camera);
  }
  /** Lower internal resolution when frames are slow; recover when they are fast. */
  pace(dt: number) {
    if (dt > 0.5) return; this.slow = this.slow * 0.95 + dt * 0.05; this.fps = 1 / this.slow; if (++this.n < 70) return; this.n = 0;
    const t = this.slow > 0.036 ? this.scale * 0.85 : this.slow < 0.0185 ? this.scale * 1.08 : this.scale, c = Math.max(0.55, Math.min(1, t));
    if (Math.abs(c - this.scale) > 0.02) { this.scale = c; this.resize(); }
  }
}
export const isHeadset = () => /OculusBrowser|\bQuest\b|PicoBrowser/i.test(navigator.userAgent);
export const pause = () => new Promise<void>((r) => setTimeout(r, 16));
