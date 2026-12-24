import * as THREE from 'three';
import type { EraId } from './Terrain';
import type { Materials } from './Materials';

interface Mood { sun: number[]; sky: number[]; ground: number[]; fog: number[]; fogSun: number[]; zenith: number[]; density: number; exposure: number; cloud: number; sat: number; grass: number[]; soil: number[]; litter: number[]; moss: number; wood: number }
/** Soft daylight throughout. Morning sun from the east-south-east rakes across the north-east-facing bank. */
export const MOODS: Record<EraId, Mood> = {
  'iron-age': { sun: [2.7, 2.35, 1.85], sky: [0.62, 0.72, 0.86], ground: [0.2, 0.19, 0.13], fog: [0.62, 0.68, 0.74], fogSun: [0.95, 0.85, 0.7], zenith: [0.2, 0.33, 0.55], density: 0.0021, exposure: 0.7, cloud: 0.5, sat: 0.82, grass: [0.86, 0.8, 0.86], soil: [0.9, 0.88, 0.88], litter: [1, 1, 1], moss: 0.12, wood: 0.4 },
  roman: { sun: [2.05, 1.9, 1.65], sky: [0.7, 0.76, 0.84], ground: [0.2, 0.2, 0.15], fog: [0.64, 0.68, 0.71], fogSun: [0.85, 0.8, 0.71], zenith: [0.27, 0.36, 0.5], density: 0.0034, exposure: 0.7, cloud: 0.42, sat: 0.86, grass: [0.86, 0.8, 0.8], soil: [0.82, 0.8, 0.8], litter: [1, 1, 1], moss: 0.55, wood: 0.37 },
  '1938': { sun: [2.9, 2.55, 2.0], sky: [0.6, 0.7, 0.85], ground: [0.22, 0.2, 0.15], fog: [0.66, 0.7, 0.74], fogSun: [0.95, 0.87, 0.74], zenith: [0.21, 0.34, 0.55], density: 0.0025, exposure: 0.7, cloud: 0.52, sat: 0.85, grass: [0.9, 0.78, 0.76], soil: [0.88, 0.85, 0.84], litter: [1, 1, 1], moss: 0.4, wood: 0.47 },
  '1984': { sun: [3.05, 2.6, 1.95], sky: [0.58, 0.71, 0.92], ground: [0.22, 0.2, 0.14], fog: [0.62, 0.7, 0.79], fogSun: [0.98, 0.88, 0.72], zenith: [0.14, 0.3, 0.6], density: 0.0019, exposure: 0.7, cloud: 0.58, sat: 0.92, grass: [0.82, 0.84, 0.82], soil: [0.92, 0.87, 0.83], litter: [1, 1, 1], moss: 0.45, wood: 0.44 },
  living: { sun: [2.85, 2.45, 1.85], sky: [0.62, 0.73, 0.89], ground: [0.22, 0.2, 0.13], fog: [0.63, 0.69, 0.76], fogSun: [0.98, 0.87, 0.69], zenith: [0.17, 0.32, 0.58], density: 0.0018, exposure: 0.71, cloud: 0.56, sat: 0.9, grass: [0.86, 0.82, 0.82], soil: [0.92, 0.88, 0.86], litter: [1, 1, 1], moss: 0.12, wood: 0.4 },
  present: { sun: [2.7, 2.35, 1.7], sky: [0.55, 0.64, 0.68], ground: [0.17, 0.15, 0.09], fog: [0.56, 0.61, 0.58], fogSun: [0.95, 0.87, 0.66], zenith: [0.3, 0.4, 0.5], density: 0.0075, exposure: 0.88, cloud: 0.46, sat: 0.86, grass: [0.72, 0.8, 0.74], soil: [0.62, 0.57, 0.54], litter: [0.8, 0.8, 0.82], moss: 0.9, wood: 0.34 },
};

export class Lighting {
  private target: THREE.WebGLRenderTarget; private cam = new THREE.OrthographicCamera(-44, 44, 44, -44, 1, 190);
  readonly sun = new THREE.Vector3(0.74, 0.56, -0.5).normalize();
  constructor(private m: Materials, private site: THREE.Object3D, size: number) {
    this.target = new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: true });
    this.sun.applyQuaternion(site.quaternion).normalize();
    m.shared.uSun.value.copy(this.sun);
  }
  apply(era: EraId) {
    const M = MOODS[era], s = this.m.shared, set = (k: string, v: number[]) => s[k].value.set(v[0], v[1], v[2]);
    set('uSunCol', M.sun); set('uSkyCol', M.sky); set('uGroundCol', M.ground); set('uFogCol', M.fog); set('uFogSun', M.fogSun);
    s.uFog.value = M.density; s.uExposure.value = M.exposure; s.uSat.value = M.sat;
    this.m.sky.uniforms.uCloud.value = M.cloud; this.m.sky.uniforms.uZenith.value.set(...(M.zenith as [number, number, number]));
    this.m.setGround(M.grass, M.soil, M.litter); this.m.obj.uniforms.uMoss.value = M.moss; this.m.far.uniforms.uFarFields.value = M.wood;
  }
  /** Scenes are static, so one shadow render per era (or per timber toggle) is enough. */
  /** site-metre point the shadow map is centred on; follows the visitor across the hill */
  focus: [number, number, number] = [0, 0, -5];
  bake(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    const c = new THREE.Vector3(...this.focus).applyQuaternion(this.site.quaternion);
    this.cam.position.copy(c).addScaledVector(this.sun, 90); this.cam.lookAt(c); this.cam.updateMatrixWorld(true);
    const undo: (() => void)[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      const q = o as THREE.Mesh; if (!q.isMesh || !q.visible) return;
      const mat = q.material; const d = q.userData.depth as THREE.Material | undefined;
      if (d) { q.material = d; undo.push(() => { q.material = mat; }); } else { q.visible = false; undo.push(() => { q.visible = true; }); }
    });
    this.m.shared.uShadow.value = null;
    // in a headset the renderer would swap in the eye cameras, and the eye buffer must be put back
    const r = renderer as unknown as { xr?: { enabled: boolean; isPresenting: boolean }; getRenderTarget?: () => THREE.WebGLRenderTarget | null }, xr = !!r.xr?.enabled, back = r.xr?.isPresenting ? r.getRenderTarget!() : null;
    if (r.xr) r.xr.enabled = false;
    renderer.setClearColor(0xffffff, 1); renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(scene, this.cam); renderer.setRenderTarget(back);
    if (r.xr) r.xr.enabled = xr;
    undo.forEach((f) => f());
    this.m.shared.uShadowMat.value.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse);
    this.m.shared.uShadow.value = this.target.texture; this.m.shared.uShadowOn.value = 1;
  }
  dispose() { this.target.dispose(); }
}
