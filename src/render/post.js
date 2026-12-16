// HDR post pipeline: MSAA HDR scene target -> auto exposure (log-average, center weighted, temporal
// adaptation on the GPU) -> physically-based bloom (13-tap down / tent up chain) -> composite with
// wide-angle barrel distortion, lateral chromatic aberration, vignette, AgX tone mapping with a
// punchy look, split-tone grade, film grain and dithering.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const LUM_FRAG = `
uniform sampler2D tHDR; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tHDR, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  l = min(l, 40.0);
  // centre-weighted, but centred a little high and easing off on the bottom of the frame, so the
  // (deliberately dark) wet road in front of the camera doesn't drive exposure up
  vec2 d = (vUv - vec2(0.5, 0.56)) * vec2(1.0, 1.25);
  float w = (exp(-dot(d, d) * 5.0) + 0.15) * mix(0.4, 1.0, smoothstep(0.08, 0.42, vUv.y));
  gl_FragColor = vec4(log(l + 1e-4) * w, w, 0.0, 1.0);
}`;

const ADAPT_FRAG = `
uniform sampler2D tLum; uniform sampler2D tPrev; uniform float uDt; uniform float uReset; uniform float uLod;
varying vec2 vUv;
void main() {
  vec2 s = textureLod(tLum, vec2(0.5), uLod).rg;
  float cur = exp(s.x / max(s.y, 1e-5));
  float prev = texture2D(tPrev, vec2(0.5)).r;
  float speed = cur > prev ? 2.2 : 1.1;
  float a = uReset > 0.5 ? cur : prev + (cur - prev) * (1.0 - exp(-uDt * speed));
  gl_FragColor = vec4(a, cur, 0.0, 1.0);
}`;

const DOWN_FRAG = `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uKaris; varying vec2 vUv;
vec3 S(vec2 o) { return texture2D(tSrc, vUv + o * uTexel).rgb; }
float kw(vec3 c) { return 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))); }
void main() {
  vec3 a = S(vec2(-2, 2)), b = S(vec2(0, 2)), c = S(vec2(2, 2));
  vec3 d = S(vec2(-2, 0)), e = S(vec2(0, 0)), f = S(vec2(2, 0));
  vec3 g = S(vec2(-2, -2)), h = S(vec2(0, -2)), i = S(vec2(2, -2));
  vec3 j = S(vec2(-1, 1)), k = S(vec2(1, 1)), l = S(vec2(-1, -1)), m = S(vec2(1, -1));
  vec3 col;
  if (uKaris > 0.5) {
    vec3 g0 = (a + b + d + e) * 0.25, g1 = (b + c + e + f) * 0.25, g2 = (d + e + g + h) * 0.25, g3 = (e + f + h + i) * 0.25, g4 = (j + k + l + m) * 0.25;
    float w0 = kw(g0), w1 = kw(g1), w2 = kw(g2), w3 = kw(g3), w4 = kw(g4);
    col = (g0 * w0 * 0.125 + g1 * w1 * 0.125 + g2 * w2 * 0.125 + g3 * w3 * 0.125 + g4 * w4 * 0.5) / (w0 * 0.125 + w1 * 0.125 + w2 * 0.125 + w3 * 0.125 + w4 * 0.5);
  } else {
    col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  }
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

const UP_FRAG = `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uRadius; varying vec2 vUv;
void main() {
  vec2 r = uTexel * uRadius;
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += (texture2D(tSrc, vUv + vec2(-r.x, 0)).rgb + texture2D(tSrc, vUv + vec2(r.x, 0)).rgb + texture2D(tSrc, vUv + vec2(0, -r.y)).rgb + texture2D(tSrc, vUv + vec2(0, r.y)).rgb) * 2.0;
  c += texture2D(tSrc, vUv + vec2(-r.x, -r.y)).rgb + texture2D(tSrc, vUv + vec2(r.x, -r.y)).rgb + texture2D(tSrc, vUv + vec2(-r.x, r.y)).rgb + texture2D(tSrc, vUv + vec2(r.x, r.y)).rgb;
  gl_FragColor = vec4(c / 16.0, 1.0);
}`;

const COMPOSITE_FRAG = `
uniform sampler2D tHDR; uniform sampler2D tBloom; uniform sampler2D tAdapt;
uniform float uBloom; uniform float uKey; uniform vec2 uExpRange; uniform float uExpBias;
uniform float uDistort; uniform float uCA; uniform float uVignette; uniform float uGrain; uniform float uTime;
uniform vec2 uRes; uniform float uSat; uniform float uContrast; uniform vec3 uShadowTint; uniform vec3 uHighTint; uniform float uTonemap;
uniform sampler2D tAO; uniform float uAO;
varying vec2 vUv;

const mat3 LIN_REC2020_TO_LIN_SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
const mat3 LIN_SRGB_TO_LIN_REC2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
vec3 agxContrast(vec3 x) { vec3 x2 = x * x; vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
vec3 agx(vec3 color) {
  const mat3 inset = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 outset = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  const float minEv = -12.47393, maxEv = 4.026069;
  color = LIN_SRGB_TO_LIN_REC2020 * color;
  color = inset * color;
  color = max(color, 1e-10);
  color = clamp((log2(color) - minEv) / (maxEv - minEv), 0.0, 1.0);
  color = agxContrast(color);
  // look: contrast + saturation in AgX log space
  color = pow(max(color, 0.0), vec3(uContrast));
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = luma + uSat * (color - luma);
  color = outset * color;
  color = pow(max(vec3(0.0), color), vec3(2.2));
  color = LIN_REC2020_TO_LIN_SRGB * color;
  return clamp(color, 0.0, 1.0);
}
vec3 RRTAndODTFit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 acesFilm(vec3 color) {
  const mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color = inM * (color / 0.6); color = RRTAndODTFit(color); color = outM * color;
  color = clamp(color, 0.0, 1.0);
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  return clamp(luma + (uSat - 0.08) * (color - luma), 0.0, 1.0);
}
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

vec2 distortUV(vec2 uv, float k) {
  vec2 c = uv - 0.5;
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(c.x * aspect, c.y);
  float r2 = dot(p, p);
  float rmax2 = 0.25 * (aspect * aspect + 1.0);
  float f = (1.0 + k * r2) / (1.0 + k * rmax2 * 0.82);
  return 0.5 + c * f;
}
vec3 sceneAt(vec2 uv) {
  vec3 c = texture2D(tHDR, uv).rgb;
  vec3 b = texture2D(tBloom, uv).rgb;
  return mix(c, b, uBloom);
}
void main() {
  float adapted = texture2D(tAdapt, vec2(0.5)).r;
  float exposure = clamp(uKey / max(adapted, 1e-4), uExpRange.x, uExpRange.y) * uExpBias;
  // lens: barrel distortion with lateral chromatic aberration (R/B differ in magnification)
  vec2 uvG = distortUV(vUv, uDistort);
  vec2 uvR = distortUV(vUv, uDistort + uCA);
  vec2 uvB = distortUV(vUv, uDistort - uCA);
  vec3 col = vec3(sceneAt(uvR).r, sceneAt(uvG).g, sceneAt(uvB).b);
  float aoV = texture2D(tAO, uvG).r;
  float lumHDR = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col *= mix(1.0, aoV, uAO * (1.0 - smoothstep(1.5, 6.0, lumHDR * exposure)));
  col *= exposure;
  // optical vignette (cos^4-like falloff)
  vec2 vc = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  float vig = pow(clamp(1.0 - dot(vc, vc) * uVignette, 0.0, 1.0), 1.6);
  col *= vig;
  vec3 m = uTonemap > 0.5 ? acesFilm(col) : agx(col);
  if (uTonemap > 0.5) {
    // display-space S-curve (AgX applies uContrast internally)
    vec3 p = sqrt(m);
    p = mix(p, p * p * (3.0 - 2.0 * p), clamp((uContrast - 1.0) * 2.5, 0.0, 1.0));
    m = p * p;
  }
  // split toning: cool shadows, warm highlights
  float l = dot(m, vec3(0.2126, 0.7152, 0.0722));
  m *= mix(uShadowTint, vec3(1.0), smoothstep(0.0, 0.45, l));
  m *= mix(vec3(1.0), uHighTint, smoothstep(0.45, 1.0, l));
  // film grain: luminance-weighted, slightly coarse, animated
  vec2 gp = floor(gl_FragCoord.xy / 1.35);
  float n = hash12(gp + fract(uTime * 13.17) * 517.0) + hash12(gp * 1.7 + fract(uTime * 7.3) * 211.0) - 1.0;
  float gAmt = uGrain * (0.35 + 0.65 * (1.0 - abs(l * 2.0 - 0.8)));
  m += n * gAmt;
  // slightly lifted blacks (film / compressed footage)
  m = m * 0.985 + 0.008;
  vec3 outc = srgb(clamp(m, 0.0, 1.0));
  outc += (hash12(gl_FragCoord.xy + uTime) - 0.5) / 255.0;
  gl_FragColor = vec4(outc, 1.0);
}`;

const AO_FRAG = `
uniform sampler2D tDepth; uniform mat4 uProjInv; uniform mat4 uProj; uniform vec2 uRes; uniform float uRadius;
varying vec2 vUv;
vec3 viewPos(vec2 uv) { float d = texture2D(tDepth, uv).r; vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  float d0 = texture2D(tDepth, vUv).r;
  if (d0 >= 0.99999) { gl_FragColor = vec4(1.0, -1e4, 0.0, 1.0); return; }
  vec3 p = viewPos(vUv);
  vec2 px = 1.0 / uRes;
  vec3 pr = viewPos(vUv + vec2(px.x, 0.0)), pl = viewPos(vUv - vec2(px.x, 0.0));
  vec3 pu = viewPos(vUv + vec2(0.0, px.y)), pd = viewPos(vUv - vec2(0.0, px.y));
  vec3 dx = abs(pr.z - p.z) < abs(pl.z - p.z) ? pr - p : p - pl;
  vec3 dy = abs(pu.z - p.z) < abs(pd.z - p.z) ? pu - p : p - pd;
  vec3 n = normalize(cross(dx, dy));
  float rad = min(uRadius * uProj[1][1] / -p.z * 0.5, 0.15);
  float ang = ign(gl_FragCoord.xy) * 6.2831853;
  float ao = 0.0;
  for (int i = 0; i < 12; i++) {
    float fi = (float(i) + 0.5) / 12.0;
    float a = ang + float(i) * 2.3999632;
    vec2 off = vec2(cos(a), sin(a)) * rad * sqrt(fi) * vec2(uRes.y / uRes.x, 1.0);
    vec3 v = viewPos(vUv + off) - p;
    float vv = dot(v, v);
    float f = max(0.0, 1.0 - vv / (uRadius * uRadius));
    ao += f * max(0.0, dot(v, n) * inversesqrt(vv + 1e-5) - 0.1);
  }
  ao = clamp(1.0 - ao / 12.0 * 2.4, 0.0, 1.0);
  gl_FragColor = vec4(ao, p.z, 0.0, 1.0);
}`;

const AO_BLUR_FRAG = `
uniform sampler2D tAO; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  vec2 c = texture2D(tAO, vUv).rg;
  float sum = 0.0, wsum = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec2 s = texture2D(tAO, vUv + (vec2(float(x), float(y)) + 0.5) * uTexel).rg;
    float w = 1.0 / (1.0 + abs(s.y - c.y) * 30.0 / max(-c.y, 0.5));
    sum += s.r * w; wsum += w;
  }
  gl_FragColor = vec4(sum / wsum, c.y, 0.0, 1.0);
}`;

export class PostFX {
  constructor(renderer, width, height, { samples = 4 } = {}) {
    this.renderer = renderer;
    this.hdrRT = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples, depthBuffer: true });
    this.hdrRT.depthTexture = new THREE.DepthTexture(width, height);
    this.aoRT = new THREE.WebGLRenderTarget(Math.ceil(width / 2), Math.ceil(height / 2), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.aoBlurRT = this.aoRT.clone();
    this.lumRT = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    const mk1 = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.adapt = [mk1(), mk1()];
    this.adaptIdx = 0;
    this.reset = true;
    this.quad = new FullScreenQuad(null);
    const sm = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    this.lumMat = sm(LUM_FRAG, { tHDR: { value: null } });
    this.adaptMat = sm(ADAPT_FRAG, { tLum: { value: this.lumRT.texture }, tPrev: { value: null }, uDt: { value: 0.016 }, uReset: { value: 1 }, uLod: { value: 8 } });
    this.downMat = sm(DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uKaris: { value: 0 } });
    this.upMat = sm(UP_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 1.0 } });
    this.aoMat = sm(AO_FRAG, { tDepth: { value: this.hdrRT.depthTexture }, uProjInv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uRadius: { value: 0.55 } });
    this.aoBlurMat = sm(AO_BLUR_FRAG, { tAO: { value: this.aoRT.texture }, uTexel: { value: new THREE.Vector2() } });
    this.upMat.blending = THREE.CustomBlending;
    this.upMat.blendEquation = THREE.AddEquation; this.upMat.blendSrc = THREE.OneFactor; this.upMat.blendDst = THREE.OneFactor;
    this.params = {
      bloom: 0.045, key: 0.10, expMin: 0.4, expMax: 9.0, expBias: 1.0,
      distort: 0.075, ca: 0.0045, vignette: 0.55, grain: 0.032,
      sat: 1.18, contrast: 1.2, tonemap: 'aces', ao: 0.75, aoRadius: 0.55,
      shadowTint: new THREE.Color(0.92, 0.98, 1.06), highTint: new THREE.Color(1.04, 1.0, 0.95),
    };
    this.compMat = sm(COMPOSITE_FRAG, {
      tHDR: { value: this.hdrRT.texture }, tBloom: { value: null }, tAdapt: { value: null },
      uBloom: { value: 0 }, uKey: { value: 0 }, uExpRange: { value: new THREE.Vector2() }, uExpBias: { value: 1 },
      uDistort: { value: 0 }, uCA: { value: 0 }, uVignette: { value: 0 }, uGrain: { value: 0 }, uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(width, height) }, uSat: { value: 1 }, uContrast: { value: 1 },
      uShadowTint: { value: new THREE.Color() }, uHighTint: { value: new THREE.Color() }, uTonemap: { value: 1 },
      tAO: { value: this.aoBlurRT.texture }, uAO: { value: 0 },
    });
    this.bloomDown = []; this.levels = 6;
    this.setSize(width, height);
  }

  setSize(w, h) {
    this.width = w; this.height = h;
    this.hdrRT.setSize(w, h);
    this.aoRT.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.aoBlurRT.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.compMat.uniforms.uRes.value.set(w, h);
    for (const rt of this.bloomDown) rt.dispose();
    this.bloomDown = [];
    let bw = w, bh = h;
    for (let i = 0; i < this.levels; i++) {
      bw = Math.max(2, Math.floor(bw / 2)); bh = Math.max(2, Math.floor(bh / 2));
      this.bloomDown.push(new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
    }
  }

  pass(mat, target) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.quad.render(this.renderer);
  }

  render(scene, camera, dt, time, beforeScene) {
    const r = this.renderer;
    beforeScene?.();
    r.setRenderTarget(this.hdrRT);
    r.clear();
    r.render(scene, camera);
    // screen-space ambient occlusion (half res) + depth-aware blur
    const P0 = this.params;
    if (P0.ao > 0) {
      this.aoMat.uniforms.uProj.value.copy(camera.projectionMatrix);
      this.aoMat.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse);
      this.aoMat.uniforms.uRes.value.set(this.aoRT.width, this.aoRT.height);
      this.aoMat.uniforms.uRadius.value = P0.aoRadius;
      this.pass(this.aoMat, this.aoRT);
      this.aoBlurMat.uniforms.uTexel.value.set(1 / this.aoRT.width, 1 / this.aoRT.height);
      this.pass(this.aoBlurMat, this.aoBlurRT);
    }
    // auto exposure
    this.lumMat.uniforms.tHDR.value = this.hdrRT.texture;
    this.pass(this.lumMat, this.lumRT);
    const prev = this.adapt[this.adaptIdx], next = this.adapt[1 - this.adaptIdx];
    this.adaptMat.uniforms.tPrev.value = prev.texture;
    this.adaptMat.uniforms.uDt.value = Math.min(dt, 0.1);
    this.adaptMat.uniforms.uReset.value = this.reset ? 1 : 0;
    this.pass(this.adaptMat, next);
    this.adaptIdx = 1 - this.adaptIdx;
    this.reset = false;
    // bloom chain
    let src = this.hdrRT.texture, sw = this.width, sh = this.height;
    for (let i = 0; i < this.levels; i++) {
      const dst = this.bloomDown[i];
      this.downMat.uniforms.tSrc.value = src;
      this.downMat.uniforms.uTexel.value.set(1 / sw, 1 / sh);
      this.downMat.uniforms.uKaris.value = i === 0 ? 1 : 0;
      this.pass(this.downMat, dst);
      src = dst.texture; sw = dst.width; sh = dst.height;
    }
    r.autoClear = false;
    for (let i = this.levels - 1; i > 0; i--) {
      const s = this.bloomDown[i], d = this.bloomDown[i - 1];
      this.upMat.uniforms.tSrc.value = s.texture;
      this.upMat.uniforms.uTexel.value.set(1 / s.width, 1 / s.height);
      this.pass(this.upMat, d);
    }
    r.autoClear = true;
    // composite
    const P = this.params, U = this.compMat.uniforms;
    U.tBloom.value = this.bloomDown[0].texture;
    U.tAdapt.value = next.texture;
    U.uBloom.value = P.bloom; U.uKey.value = P.key; U.uExpRange.value.set(P.expMin, P.expMax); U.uExpBias.value = P.expBias;
    U.uDistort.value = P.distort; U.uCA.value = P.ca; U.uVignette.value = P.vignette; U.uGrain.value = P.grain; U.uTime.value = time;
    U.uAO.value = P.ao;
    U.uSat.value = P.sat; U.uContrast.value = P.contrast; U.uTonemap.value = P.tonemap === 'agx' ? 0 : 1; U.uShadowTint.value.copy(P.shadowTint); U.uHighTint.value.copy(P.highTint);
    this.pass(this.compMat, null);
  }
}
