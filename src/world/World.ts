import * as THREE from 'three';
import { CameraController } from './CameraController';
import { EraManager, EraScene } from './EraManager';
import { Lighting } from './Lighting';
import { loadTextures, Materials } from './Materials';
import { EraId, farGeometry, Heightmap, setDem } from './Terrain';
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
    const far = new THREE.Mesh(farGeometry(), this.m.far); far.frustumCulled = false; this.site.add(far);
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
    const u = this.m.grass.uniforms; u.uField.value = e.field; u.uFieldBox.value.set(...e.box);
    this.light.apply(id); return e;
  }
  bake() { this.light.bake(this.renderer, this.scene); }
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
