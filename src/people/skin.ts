import * as THREE from 'three';
import { COMMON, LIGHTING, OBJ_DEPTH_FS } from '../world/shaders';
import type { Materials } from '../world/Materials';
import { BONES } from './rig';

const SKIN = `uniform mat4 uBones[${BONES.length}]; in vec4 bones, weights;
mat4 skin(){ return uBones[int(bones.x+.5)]*weights.x + uBones[int(bones.y+.5)]*weights.y + uBones[int(bones.z+.5)]*weights.z + uBones[int(bones.w+.5)]*weights.w; }`;
const VS = `precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position, normal;
#ifdef TEXTURED
in vec2 uv;
#else
in vec4 tint;
#endif
${SKIN}
out vec3 vW, vN; out vec2 vUv; out vec4 vT;
void main(){ mat4 m = modelMatrix*skin(); vec4 w = m*vec4(position,1.); vW = w.xyz; vN = mat3(m)*normal;
#ifdef TEXTURED
  vUv = uv; vT = vec4(1.);
#else
  vUv = vec2(0.); vT = tint;
#endif
  gl_Position = projectionMatrix*viewMatrix*w; }`;
const FS = COMMON + LIGHTING + `
uniform sampler2D uTex; uniform float uInspect, uEvClass; in vec3 vW, vN; in vec2 vUv; in vec4 vT; out vec4 o;
void main(){
  vec3 n = normalize(vN); if(dot(n, cameraPosition-vW) < 0. && !gl_FrontFacing) n = -n;
#ifdef TEXTURED
  vec3 alb = lin(texture(uTex, vUv).rgb);
#else
  vec3 alb = vT.rgb*(.93+.14*vn(vW.xz*60.+vW.y*40.));
#endif
  float sh = uInspect>.5 ? 1. : mix(shadowAt(vW,n), 1., .18);
  vec3 c = light(alb, n, vW, mix(.7,1.,smoothstep(-.6,.7,n.y)), .06, 0., sh) + alb*.06;
  c = evidence(c, vW, uEvClass);
  if(uInspect<.5) c = fogged(c, vW);
  o = finish(c);
}`;
const DEPTH = `precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; ${SKIN}
void main(){ gl_Position = projectionMatrix*viewMatrix*modelMatrix*skin()*vec4(position,1.); }`;

type U = Record<string, { value: unknown }>;
export function skinMaterials(m: Materials, bones: THREE.Matrix4[], tex: THREE.Texture | null, evClass: number) {
  const make = (inspect: number) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, defines: tex ? { TEXTURED: '' } : {},
    uniforms: { ...(m.shared as U), uBones: { value: bones }, uTex: { value: tex }, uInspect: { value: inspect }, uEvClass: { value: evClass } } });
  const depth = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: DEPTH, fragmentShader: OBJ_DEPTH_FS, side: THREE.DoubleSide, uniforms: { uBones: { value: bones } } });
  return { view: make(0), inspect: make(1), depth };
}

const UNLIT_VS = `precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; in vec2 uv; out vec2 v; out vec3 vW;
void main(){ v = uv; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
const PRINT_FS = COMMON + LIGHTING + `uniform sampler2D uTex; uniform float uInspect; in vec2 v; in vec3 vW; out vec4 o;
void main(){ vec3 c = lin(texture(uTex,v).rgb)*.95; if(uInspect<.5) c = fogged(c,vW); o = finish(c); }`;
/** a photograph: shown close to its own colours, whatever the light */
export const printMaterial = (m: Materials, tex: THREE.Texture, inspect = false) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: UNLIT_VS, fragmentShader: PRINT_FS, side: THREE.DoubleSide, uniforms: { ...(m.shared as U), uTex: { value: tex }, uInspect: { value: inspect ? 1 : 0 } } });

const seen = new Map<string, Promise<THREE.Texture>>();
/** one texture per file, however often the 1984 scene is rebuilt */
export function texture(url: string, flipY: boolean): Promise<THREE.Texture> {
  let p = seen.get(url); if (!p) { p = load(url, flipY); seen.set(url, p); p.catch(() => seen.delete(url)); } return p;
}
async function load(url: string, flipY: boolean): Promise<THREE.Texture> {
  const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`);
  const im = await createImageBitmap(await r.blob(), { imageOrientation: flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(im as unknown as HTMLImageElement); t.flipY = false; t.anisotropy = 4; t.needsUpdate = true; return t;
}
