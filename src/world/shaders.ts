/**
 * All surface shading lives here as GLSL ES 3.0 for THREE.RawShaderMaterial.
 * One lighting model is shared by terrain, stone, timber, foliage, grass and sky, so the
 * eras stay visually coherent and nothing depends on Three.js internal shader chunks.
 */
export const COMMON = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
uniform vec3 uSun, uSunCol, uSkyCol, uGroundCol, uFogCol, uFogSun;
uniform float uFog, uExposure, uMono, uFilm, uSat, uEvidence, uTime, uWind, uShadowOn, uXR;
uniform vec2 uRes;
uniform sampler2D uShadow;
uniform mat4 uShadowMat;
uniform vec3 cameraPosition;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=mat2(1.6,-1.2,1.2,1.6)*p+7.1; a*=.5; } return s; }
vec3 lin(vec3 c){ return c*c*(c*.305+.682)+c*.0125; }
float unpackD(vec4 c){ return dot(c, vec4(1., 1./255., 1./65025., 1./16581375.)); }
`;

export const LIGHTING = /* glsl */ `
float shadowAt(vec3 wp, vec3 n){
  if(uShadowOn < .5) return 1.;
  vec4 s = uShadowMat * vec4(wp + n*.06, 1.);
  vec3 q = s.xyz*.5+.5;
  vec2 e = abs(q.xy-.5);
  if(max(e.x,e.y) > .495 || q.z > 1.) return .92;
  float r = (uXR > .5 ? .11 : hash(gl_FragCoord.xy))*6.283, sum = 0.; /* same pattern for both eyes */
  mat2 R = mat2(cos(r), -sin(r), sin(r), cos(r));
  vec2 texel = 1.7/vec2(textureSize(uShadow,0));
  const vec2 P[8] = vec2[8](vec2(-.33,-.94),vec2(.94,-.31),vec2(-.81,.25),vec2(.34,.74),vec2(-.24,.95),vec2(.17,-.38),vec2(-.9,-.4),vec2(.55,.12));
  for(int i=0;i<8;i++) sum += step(q.z-.0009, unpackD(texture(uShadow, q.xy + R*P[i]*texel)));
  return mix(sum/8., 1., smoothstep(.42,.495,max(e.x,e.y))*.9);
}
vec3 light(vec3 alb, vec3 n, vec3 wp, float ao, float gloss, float trans, float sh){
  vec3 v = normalize(cameraPosition-wp), h = normalize(v+uSun);
  float nl = dot(n,uSun), d = max(nl,0.);
  vec3 amb = mix(uGroundCol, uSkyCol, n.y*.5+.5);
  vec3 c = alb*(uSunCol*d*sh + amb*ao);
  c += alb*uSunCol*sh*trans*max(-nl*.7+.25,0.)*vec3(1.05,1.1,.5);
  float a = mix(.75,.22,gloss); a*=a; float nh = max(dot(n,h),0.), k = nh*nh*(a*a-1.)+1.;
  float D = a*a/(3.1416*k*k), F = .04+.96*pow(1.-max(dot(v,h),0.),5.);
  c += uSunCol*sh*d*min(D*F*.25/max(.15,dot(n,v)),3.)*(.35+gloss);
  c += uSkyCol*ao*pow(1.-max(dot(n,v),0.),4.)*.05*(.4+gloss);
  return c;
}
vec3 fogged(vec3 c, vec3 wp){
  vec3 d = wp-cameraPosition; float l = length(d);
  float f = 1.-exp(-pow(l*uFog,1.25));
  vec3 fc = mix(uFogCol, uFogSun, pow(max(dot(d/l,uSun),0.),5.)*.6);
  return mix(c, fc, f);
}
/* evidence overlay: colour AND pattern, so it never relies on hue alone */
vec3 evidence(vec3 c, vec3 wp, float cls){
  if(uEvidence < .01 || cls < .5) return c;
  float g = dot(c, vec3(.3,.59,.11)); vec3 t; float p = 0.;
  float dg = wp.x+wp.y*1.3+wp.z;
  if(cls<1.5){ t = vec3(.10,.62,.28); p = 0.; }
  else if(cls<2.5){ t = vec3(1.,.4,.02); p = step(.78,fract(dg*2.)); }
  else if(cls<3.5){ t = vec3(.55,.22,.95); p = max(step(.8,fract(dg*3.)), step(.8,fract((wp.x-wp.y*1.3-wp.z)*3.))); }
  else { t = vec3(.55,.58,.62); p = step(.62,fract(wp.y*5.)); }
  return mix(c, t*(g*1.7+.05)*(1.-p*.5), uEvidence*.8);
}
vec4 finish(vec3 c){
  c *= uExposure;
  c = (c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
  c = pow(clamp(c,0.,1.), vec3(1./2.2));
  float l = dot(c, vec3(.299,.587,.114));
  c = mix(vec3(l), c, uSat);
  vec2 q = gl_FragCoord.xy/uRes-.5;
  float vig = 1.-dot(q,q)*.38, gr = hash(gl_FragCoord.xy+fract(uTime)*61.)-.5;
  if(uFilm>.01){ vec3 f = c; f = mix(f, f*f*(3.-2.*f), .35); f = f*vec3(1.05,1.,.9)+vec3(.035,.02,.035); c = mix(c,f,uFilm); }
  if(uMono>.01){ float m = l; m = mix(m, m*m*(3.-2.*m), .75); vec3 s = m*vec3(1.,.975,.93)+vec3(.02,.016,.01); c = mix(c,s,uMono); }
  if(uXR < .5) c = c*vig + gr*(.012+.05*uFilm+.075*uMono); /* no screen-fixed vignette or grain in a headset */
  return vec4(c,1.);
}
`;

const PACK = /* glsl */ `
precision highp float; out vec4 o;
vec4 packD(float d){ vec4 e = fract(d*vec4(1.,255.,65025.,16581375.)); e -= e.yzww*vec4(1./255.,1./255.,1./255.,0.); return e; }
`;

/* ---------- shared surface sampling ---------- */
const SURF = /* glsl */ `
uniform sampler2DArray uAlb, uNrm;
const float SPEC[7] = float[7](.08,.12,.22,.16,.1,.14,.5);
void triplanar(vec3 p, vec3 n, float layer, float s, out vec3 alb, out vec3 nn, out float h){
  vec3 w = pow(abs(n), vec3(5.)); w /= w.x+w.y+w.z;
  vec2 a = vec2(p.z,p.y)*s, b = vec2(p.x,p.y)*s+.37, c = p.xz*s+.71;
  vec3 A = texture(uAlb,vec3(a,layer)).rgb, B = texture(uAlb,vec3(b,layer)).rgb, C = texture(uAlb,vec3(c,layer)).rgb;
  vec3 na = texture(uNrm,vec3(a,layer)).xyz, nb = texture(uNrm,vec3(b,layer)).xyz, nc = texture(uNrm,vec3(c,layer)).xyz;
  alb = lin(A)*w.x+lin(B)*w.z+lin(C)*w.y;
  h = na.z*w.x+nb.z*w.z+nc.z*w.y;
  vec2 ta = (na.xy*2.-1.)*w.x, tb = (nb.xy*2.-1.)*w.z, tc = (nc.xy*2.-1.)*w.y;
  nn = normalize(n + vec3(0.,-ta.y,ta.x) + vec3(tb.x,-tb.y,0.) + vec3(tc.x,0.,-tc.y));
}
`;

export const OBJ_VS = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
in vec3 position, normal; in vec2 uv; in vec4 tint, mat;
#ifdef INST
in mat4 instanceMatrix;
#endif
out vec3 vW, vN, vL; out vec2 vUv; out vec4 vT; flat out vec4 vM; /* vN, vL: site-local */
void main(){
  vec4 lp = vec4(position,1.); vec3 ln = normal; vT = tint; vL = position;
  #ifdef INST
  mat3 im = mat3(instanceMatrix); lp = instanceMatrix*lp; ln = im*(normal/vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2])));
  float k = fract(dot(instanceMatrix[3].xyz, vec3(3.17,7.3,5.71))); vT.rgb *= .8+.4*k; vT.r *= 1.+.14*(fract(k*17.)-.5);
  vL = lp.xyz + vec3(k*5.,k*3.,k*7.);
  #endif
  vec4 w = modelMatrix*lp; vW = w.xyz; vUv = uv; vM = mat; vN = ln;
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
export const OBJ_FS = COMMON + LIGHTING + SURF + /* glsl */ `
uniform float uMoss, uInspect; uniform mat4 modelMatrix;
in vec3 vW, vN, vL; in vec2 vUv; in vec4 vT; flat in vec4 vM; out vec4 o;
void main(){
  vec3 n = normalize(vN); if(!gl_FrontFacing) n = -n;
  vec3 alb = vec3(1.), nn = n; float h = .5, L = floor(vM.x+.5);
  if(L < 5.5){
    if(vM.y > 0.) triplanar(vL, n, L, vM.y, alb, nn, h);
    else {
      vec3 t = texture(uNrm,vec3(vUv,L)).xyz; h = t.z; alb = lin(texture(uAlb,vec3(vUv,L)).rgb);
      vec3 dp1=dFdx(vL), dp2=dFdy(vL); vec2 d1=dFdx(vUv), d2=dFdy(vUv);
      vec3 T = dp1*d2.y-dp2*d1.y, B = dp2*d1.x-dp1*d2.x; float il = inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12));
      nn = normalize(n + (T*(t.x*2.-1.)-B*(t.y*2.-1.))*il*.8);
    }
  } else { float s = hash(floor(vL.xy*400.)+floor(vL.z*400.)); alb = vec3(.96+.06*s); }
  alb *= vT.rgb; n = normalize(mat3(modelMatrix)*n); nn = normalize(mat3(modelMatrix)*nn);
  float moss = uMoss*smoothstep(.35,.8,n.y+(fb(vW.xz*3.+vW.y)-.5)*1.1)*step(2.5,L)*step(L,4.5)*(1.-vM.w);
  alb = mix(alb, vec3(.075,.10,.028)*(.6+h), moss*.75);
  float ao = mix(.45,1.,h)*vT.a/max(vT.a,.0001);
  float sh = uInspect>.5 ? 1. : shadowAt(vW,n);
  vec3 c = light(alb, nn, vW, ao*(uInspect>.5?1.:mix(.55,1.,smoothstep(-.6,.7,n.y))), clamp(vT.a,0.,1.), 0., sh);
  c = evidence(c, vW, vM.z);
  if(uInspect<.5) c = fogged(c, vW);
  o = finish(c);
}`;
export const OBJ_DEPTH_FS = PACK + `void main(){ o = packD(gl_FragCoord.z); }`;
export const OBJ_DEPTH_VS = /* glsl */ `
precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position;
#ifdef INST
in mat4 instanceMatrix;
#endif
void main(){ mat4 m = modelMatrix;
  #ifdef INST
  m = m*instanceMatrix;
  #endif
  gl_Position = projectionMatrix*viewMatrix*m*vec4(position,1.); }`;

/* ---------- terrain ---------- */
export const TER_VS = /* glsl */ `
precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
in vec3 position, normal; in vec4 splat; in vec2 aux;
out vec3 vW, vN; out vec4 vS; out vec2 vA; out vec3 vL;
void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; vL=position; vN=normal; vS=splat; vA=aux; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const TER_FS = COMMON + LIGHTING + SURF + /* glsl */ `
uniform vec3 uGrassTint, uSoilTint, uLitterTint; uniform float uFarFields; uniform mat4 modelMatrix;
in vec3 vW, vN, vL; in vec4 vS; in vec2 vA; out vec4 o;
vec3 A(vec2 p, float l, out vec3 n){ /* two scales, one rotated, to hide the repeat */
  vec2 q = mat2(.8,.6,-.6,.8)*p*.37+.3; float m = smoothstep(.35,.65,vn(p*.31+l*9.));
  n = mix(texture(uNrm,vec3(p,l)).xyz, texture(uNrm,vec3(q,l)).xyz, m*.6);
  return mix(lin(texture(uAlb,vec3(p,l)).rgb), lin(texture(uAlb,vec3(q,l)).rgb), m*.6);
}
void main(){
  vec3 n = normalize(vN); vec2 p = vL.xz; float dist = length(cameraPosition-vW);
  vec3 ng,ns,nl; vec3 g = A(p/1.7,1.,ng)*uGrassTint, s = A(p/2.1+.4,0.,ns)*uSoilTint, l = A(p/1.9+.2,2.,nl)*uLitterTint;
  float br = fb(p*.55), fine = vn(p*5.);
  g *= mix(vec3(.8,.86,.7), vec3(1.25,1.12,.95), smoothstep(.25,.75,fb(p*.11+3.)));   /* dry and lush patches */
  vec4 w = vS;                                                                          /* grass, litter, soil, rock */
  w.x *= .55+ng.z*.9; w.y *= .45+nl.z*1.1; w.z *= .6+ns.z*.8+ (fine-.5)*.3;
  w.xyz *= .7+.6*vec3(br, 1.-br, vn(p*1.3+9.));
  w = pow(max(w,0.), vec4(3.)); w /= dot(w,vec4(1.))+1e-5;
  vec3 alb = g*w.x+l*w.y+s*w.z, t = ng*w.x+nl*w.y+ns*w.z; float h = t.z;
  vec3 nn = normalize(n + vec3((t.x*2.-1.),0.,-(t.y*2.-1.))*(w.x*.5+w.y*.9+w.z*.8+w.w));
  if(w.w > .01){ vec3 a,b; float hh; triplanar(vL,n,3.,.5,a,b,hh); alb += a*w.w*.9; nn = normalize(mix(nn,b,w.w)); h = mix(h,hh,w.w); }
  if(n.y < .72){ vec3 a,b; float hh; triplanar(vL,n,0.,.55,a,b,hh); float k = smoothstep(.72,.45,n.y); alb = mix(alb,a*uSoilTint*.92,k); nn = normalize(mix(nn,b,k)); h = mix(h,hh,k); } /* cut faces */
  if(uFarFields>0.){                                                                     /* distant Weald: woods and fields */
    vec2 c = p*.0042; vec2 id = floor(c+.35*vec2(fb(c*1.3),fb(c*1.3+5.))); float k = hash(id);
    vec3 field = mix(vec3(.13,.15,.055), vec3(.27,.23,.11), step(.6,k)); field = mix(field, vec3(.17,.13,.085), step(.86,k));
    float wood = smoothstep(uFarFields-.06,uFarFields+.05, fb(p*.0065+2.)*.6+fb(p*.02)*.4+.05);
    vec3 trees = vec3(.055,.07,.026)*(.5+1.1*fb(p*.16));
    alb = mix(field, trees, wood); nn = normalize(n+wood*vec3(fb(p*.14)-.47,0.,fb(p*.14+9.)-.47)*2.);
  }
  /* from far off the tiled photographs repeat visibly: fade to their average colour, broken up by broad noise */
  float far = smoothstep(45.,170.,dist);
  if(far>0.){ vec3 ag = lin(textureLod(uAlb,vec3(.5,.5,1.),12.).rgb)*uGrassTint, as_ = lin(textureLod(uAlb,vec3(.5,.5,0.),12.).rgb)*uSoilTint, al = lin(textureLod(uAlb,vec3(.5,.5,2.),12.).rgb)*uLitterTint;
    vec3 flatc = (ag*mix(vec3(.75,.85,.65), vec3(1.3,1.15,.95), smoothstep(.3,.7,fb(p*.035+3.)))*w.x + al*w.y + as_*w.z)*(.82+.36*fb(p*.16));
    if(uFarFields==0.){ alb = mix(alb, flatc, far*(1.-w.w)); nn = normalize(mix(nn, n, far*.8)); } }
  n = normalize(mat3(modelMatrix)*n); nn = normalize(mat3(modelMatrix)*nn);
  float sh = shadowAt(vW,n);
  vec3 c = light(alb, nn, vW, vA.x*mix(.55,1.,h), .06*w.z+.1*w.y, .12*w.x, sh);
  c = evidence(c, vW, floor(vA.y+.5));
  o = finish(fogged(c,vW));
}`;

/* ---------- foliage cards (trees, scrub, fern) ---------- */
export const LEAF_VS = /* glsl */ `
precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uTime, uWind;
in vec3 position, normal; in vec2 uv; in vec2 leaf; in mat4 instanceMatrix; /* leaf: inner AO, sway */
out vec3 vW, vN; out vec2 vUv; out vec2 vA; out float vR;
void main(){ mat4 m = modelMatrix*instanceMatrix; vec4 w = m*vec4(position,1.);
  float ph = dot(m[3].xz,vec2(.37,.61));
  vec2 s = vec2(sin(uTime*1.1+ph+w.y*.3), cos(uTime*.83+ph*1.7+w.y*.24))*.05 + vec2(sin(uTime*3.1+w.x*2.+w.z), cos(uTime*2.7+w.z*2.+w.y))*.014;
  w.xz += s*uWind*leaf.y;
  vW=w.xyz; vN=normalize(mat3(m)*normal); vUv=uv; vA=leaf; vR=fract(dot(m[3].xz,vec2(1.31,2.77)));
  gl_Position=projectionMatrix*viewMatrix*w; }`;
export const LEAF_FS = COMMON + LIGHTING + /* glsl */ `
uniform sampler2D uLeaf; uniform vec3 uLeafTint; uniform float uTurn, uEvClass;
in vec3 vW, vN; in vec2 vUv, vA; in float vR; out vec4 o;
void main(){
  vec4 t = texture(uLeaf, vUv); vec2 ts = vUv*1024.; float lod = .5*log2(max(dot(dFdx(ts),dFdx(ts)),dot(dFdy(ts),dFdy(ts)))+1e-6);
  if(t.a*(1.+max(lod,0.)*.32) < .5) discard;
  vec3 alb = lin(t.rgb)*uLeafTint*(.75+.5*vR);
  alb = mix(alb, alb*vec3(2.1,1.25,.55), uTurn*smoothstep(.25,.9,fract(vR*7.)+ (vn(vW.xz*.9+vW.y)-.5)*.6));
  vec3 n = normalize(vN);
  float sh = mix(shadowAt(vW,n), 1., .12);
  vec3 c = light(alb, n, vW, vA.x, .12, .9, sh*mix(.5,1.,vA.x));
  c = evidence(c, vW, uEvClass);
  o = finish(fogged(c,vW));
}`;
export const LEAF_DEPTH_FS = PACK + /* glsl */ `
uniform sampler2D uLeaf; in vec3 vW, vN; in vec2 vUv, vA; in float vR;
void main(){ if(texture(uLeaf,vUv).a < .45) discard; o = packD(gl_FragCoord.z); }`;

/* ---------- grass: one instanced patch that wraps round the visitor ---------- */
export const GRASS_VS = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 uEye; uniform float uTime, uWind, uSpan, uBlade;
uniform sampler2D uField; uniform vec4 uFieldBox; /* minx, minz, sizex, sizez */
in vec3 position; in vec2 uv; in vec3 seed; /* seed: cell x, cell z, random */
out vec3 vW, vN; out vec2 vC; out float vD;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
vec4 field(vec2 p){ ivec2 sz = textureSize(uField,0); vec2 q = clamp((p-uFieldBox.xy)/uFieldBox.zw,vec2(0.),vec2(1.))*vec2(sz-1); ivec2 i = min(ivec2(q),sz-2); vec2 f = q-vec2(i);
  return mix(mix(texelFetch(uField,i,0),texelFetch(uField,i+ivec2(1,0),0),f.x), mix(texelFetch(uField,i+ivec2(0,1),0),texelFetch(uField,i+ivec2(1,1),0),f.x),f.y); }
void main(){
  vec2 c = seed.xy + uSpan*floor((uEye.xz-seed.xy)/uSpan+.5);
  float r1 = hash(c*.731+3.1), r2 = hash(c*1.37+7.7), r3 = hash(c*.913+1.3);
  vec2 g = c + (vec2(r1,r2)-.5)*.4; vec4 f = field(g); float d = distance(g,uEye.xz);
  float keep = step(r3, f.y)*smoothstep(uSpan*.5, uSpan*.36, d);
  float ht = f.z*(.55+.9*r2)*keep*uBlade, a = r1*6.283, bend = (.35+.6*r3)*ht;
  vec3 p = position; float y = p.y;                       /* y: 0 root, 1 tip */
  float ca = cos(a), sa = sin(a);
  vec2 xz = vec2(p.x*(.6+ht*1.4), p.z*(.6+ht*1.4)+y*y*bend*.6*sign(p.z+.001));
  xz = mat2(ca,sa,-sa,ca)*xz;
  float gust = sin(uTime*1.3+g.x*.35+g.y*.22)*.5+sin(uTime*2.9+g.x*1.1)*.2;
  xz += y*y*ht*vec2(.22,.12)*(gust*uWind+.35);
  vec3 L = vec3(g.x+xz.x*keep, f.x+y*ht-.02, g.y+xz.y*keep);
  vec4 w = modelMatrix*vec4(L,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*vec3(sa*.35*(uv.x-.5), 1., ca*.35*(uv.x-.5)));
  vC = vec2(y, r3*.999+floor(f.w*8.)); vD = r2; gl_Position = projectionMatrix*viewMatrix*w; }`;
export const GRASS_FS = COMMON + LIGHTING + /* glsl */ `
uniform vec3 uGrassTint; in vec3 vW, vN; in vec2 vC; in float vD; out vec4 o;
void main(){
  float dry = floor(vC.y)/8., k = fract(vC.y);
  vec3 gr = mix(vec3(.036,.056,.016), vec3(.088,.105,.034), vD), st = mix(vec3(.17,.135,.06), vec3(.31,.25,.12), vD);
  vec3 alb = mix(gr, st, step(k, dry*1.15)*.9+.06)*uGrassTint*mix(.42,1.2,vC.x);
  vec3 c = light(alb, normalize(vN), vW, mix(.4,1.,vC.x), .15, .75, shadowAt(vW,vec3(0,1,0)));
  o = finish(fogged(c,vW));
}`;

/* ---------- sky ---------- */
export const SKY_VS = /* glsl */ `
precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; out vec3 vD;
void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position = p.xyww*vec4(1.,1.,.99999,1.); }`;
export const SKY_FS = COMMON + LIGHTING + /* glsl */ `
uniform float uCloud; uniform vec3 uZenith; in vec3 vD; out vec4 o;
float f6(vec2 p){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vn(p); p=mat2(1.6,-1.2,1.2,1.6)*p+3.7; a*=.5; } return s; }
void main(){
  vec3 d = normalize(vD); float y = max(d.y,0.), sd = max(dot(d,uSun),0.);
  vec3 c = mix(uFogCol*1.02, uZenith, pow(y,.55));
  vec2 p = d.xz/(y+.16)*.95 + uTime*.0022; float w = f6(p*.8);
  float n = f6(p*1.15+w*1.2), n2 = f6(p*1.15+w*1.2+uSun.xz*.13);
  float m = smoothstep(uCloud-.17,uCloud+.2,n);
  float lit = clamp(.62+(n-n2)*3.2,0.,1.);
  vec3 cl = mix(vec3(.42,.46,.52), vec3(1.12,1.08,1.), lit)*mix(1.,.72,smoothstep(.55,.85,n));
  c = mix(c, cl*uFogCol*1.25, m*smoothstep(.0,.2,y));
  c += uSunCol*(pow(sd,350.)*.9+pow(sd,14.)*.07)*(1.-m*.75);
  c = mix(uFogCol, c, smoothstep(-.02,.16,d.y)); c = mix(c, uFogSun, pow(sd,5.)*.5*(1.-smoothstep(.0,.35,y)));
  o = finish(c);
}`;
