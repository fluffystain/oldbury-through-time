import * as THREE from 'three';
import * as S from './shaders';
import { LAYER_FILES } from './util';

type U = Record<string, { value: any }>;

/** Uniform objects are shared by reference, so one write updates every surface in the scene. */
export class Materials {
  shared: U; terrain: THREE.RawShaderMaterial; far: THREE.RawShaderMaterial; obj: THREE.RawShaderMaterial; inst: THREE.RawShaderMaterial;
  inspect: THREE.RawShaderMaterial; grass: THREE.RawShaderMaterial; sky: THREE.RawShaderMaterial;
  depthObj: THREE.RawShaderMaterial; depthInst: THREE.RawShaderMaterial; depthLeaf: THREE.RawShaderMaterial;
  private leaves = new Map<string, THREE.RawShaderMaterial>();
  private ground: U; private albedo: THREE.DataArrayTexture; private leafTex: THREE.Texture;

  constructor(albedo: THREE.DataArrayTexture, normal: THREE.DataArrayTexture, leafTex: THREE.Texture) {
    this.albedo = albedo; this.leafTex = leafTex;
    const v = (x: number, y: number, z: number) => ({ value: new THREE.Vector3(x, y, z) }), f = (n: number) => ({ value: n });
    this.shared = {
      uSun: v(0, 1, 0), uSunCol: v(1, 1, 1), uSkyCol: v(1, 1, 1), uGroundCol: v(1, 1, 1), uFogCol: v(1, 1, 1), uFogSun: v(1, 1, 1),
      uFog: f(0.002), uExposure: f(1), uMono: f(0), uFilm: f(0), uSat: f(1), uEvidence: f(0), uTime: f(0), uWind: f(1), uShadowOn: f(0), uXR: f(0),
      uRes: { value: new THREE.Vector2(1, 1) }, uShadow: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uAlb: { value: albedo }, uNrm: { value: normal }, uLeaf: { value: leafTex },
    };
    this.ground = { uGrassTint: v(1, 1, 1), uSoilTint: v(1, 1, 1), uLitterTint: v(1, 1, 1) };
    const s = this.shared, D = THREE.DoubleSide;
    this.terrain = this.mk(S.TER_VS, S.TER_FS, { ...s, ...this.ground, uFarFields: f(0) });
    this.far = this.mk(S.TER_VS, S.TER_FS, { ...s, ...this.ground, uFarFields: f(0.5) });
    this.obj = this.mk(S.OBJ_VS, S.OBJ_FS, { ...s, uMoss: f(0), uInspect: f(0) }, D);
    this.inst = this.mk(S.OBJ_VS, S.OBJ_FS, { ...s, uMoss: this.obj.uniforms.uMoss, uInspect: f(0) }, D, { INST: '' });
    this.inspect = this.mk(S.OBJ_VS, S.OBJ_FS, { ...s, uMoss: f(0), uInspect: f(1) }, D);
    this.grass = this.mk(S.GRASS_VS, S.GRASS_FS, { ...s, uGrassTint: this.ground.uGrassTint, uEye: v(0, 0, 0), uSpan: f(40), uBlade: f(1), uField: { value: null }, uFieldBox: { value: new THREE.Vector4() } }, D);
    this.sky = this.mk(S.SKY_VS, S.SKY_FS, { ...s, uCloud: f(0.5), uZenith: v(0.2, 0.3, 0.5) }, THREE.BackSide);
    this.sky.depthWrite = false;
    this.depthObj = this.mk(S.OBJ_DEPTH_VS, S.OBJ_DEPTH_FS, {}, D);
    this.depthInst = this.mk(S.OBJ_DEPTH_VS, S.OBJ_DEPTH_FS, {}, D, { INST: '' });
    this.depthLeaf = this.mk(S.LEAF_VS, S.LEAF_DEPTH_FS, { uTime: f(0), uWind: f(0), uLeaf: { value: leafTex } }, D);
  }
  private mk(vs: string, fs: string, uniforms: U, side: THREE.Side = THREE.FrontSide, defines: Record<string, string> = {}) {
    return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms, side, defines });
  }
  leaf(key: string, tint: [number, number, number], turn: number, ev: number): THREE.RawShaderMaterial {
    let m = this.leaves.get(key);
    if (!m) {
      m = this.mk(S.LEAF_VS, S.LEAF_FS, { ...this.shared, uLeafTint: { value: new THREE.Vector3(...tint) }, uTurn: { value: turn }, uEvClass: { value: ev } }, THREE.DoubleSide);
      this.leaves.set(key, m);
    }
    return m;
  }
  setGround(g: number[], s: number[], l: number[]) {
    this.ground.uGrassTint.value.set(...g); this.ground.uSoilTint.value.set(...s); this.ground.uLitterTint.value.set(...l);
  }
}

/** Loads the local texture set into two texture arrays, with a tinted flat fallback if a file is missing. */
export async function loadTextures(base: string, size: number, onProgress: (f: number) => void) {
  let done = 0; const total = LAYER_FILES.length * 2 + 1, missing: string[] = [];
  const load = async (url: string): Promise<ImageBitmap | null> => {
    try { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); return await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
    catch { missing.push(url); return null; } finally { onProgress(++done / total); }
  };
  const dir = `${base}assets/common/`;
  const [c, n, leaf] = await Promise.all([
    Promise.all(LAYER_FILES.map((f) => load(`${dir}${f}_c.webp`))), Promise.all(LAYER_FILES.map((f) => load(`${dir}${f}_n.jpg`))), load(`${dir}foliage.webp`),
  ]);
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  const pack = (imgs: (ImageBitmap | null)[], fb: string) => {
    const d = new Uint8Array(size * size * 4 * imgs.length);
    imgs.forEach((im, k) => {
      if (im) cx.drawImage(im, 0, 0, size, size); else { cx.fillStyle = fb; cx.fillRect(0, 0, size, size); }
      d.set(cx.getImageData(0, 0, size, size).data, k * size * size * 4);
    });
    const t = new THREE.DataArrayTexture(d, size, size, imgs.length);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  };
  const albedo = pack(c, '#8a7a5c'), normal = pack(n, '#808080');
  let lc: HTMLCanvasElement | ImageBitmap = cv; if (leaf) lc = leaf; else { cx.fillStyle = '#5a6a30'; cx.fillRect(0, 0, size, size); }
  const lt = new THREE.Texture(lc as unknown as HTMLImageElement); lt.flipY = false; lt.generateMipmaps = true; lt.minFilter = THREE.LinearMipmapLinearFilter; lt.magFilter = THREE.LinearFilter; lt.anisotropy = 4; lt.needsUpdate = true;
  return { albedo, normal, leaf: lt, missing };
}
