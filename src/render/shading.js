// Global shading layer injected into every MeshStandard/Physical material:
//  - world position varying
//  - post-rain wetness (darker, glossier horizontal and splash-zone surfaces)
//  - large-scale sky visibility from a top-down height field (canyon occlusion of the IBL sky light,
//    with occluded sky replaced by first-bounce light from the surrounding walls)
//  - specular occlusion of IBL reflections along the reflection vector
//  - virtual point lights (instant-radiosity bounce light + unshadowed "minor" lights)
//  - aerial perspective / humid haze colored by the sky cube
import * as THREE from 'three';

export const MAX_VPL = 64;

const COMMON_GLSL = /* glsl */`
varying vec3 vGWorld;
`;

const FRAG_PARS = /* glsl */`
uniform sampler2D uHeightMap;
uniform vec4 uHMBounds;            // minX, maxZ, sizeX, sizeZ
uniform vec4 uVplPos[${MAX_VPL}];  // xyz, w = softening radius
uniform vec4 uVplCol[${MAX_VPL}];  // rgb * intensity, w = range
uniform vec4 uVplDir[${MAX_VPL}];  // xyz emitter normal, w = 1 hemispherical emitter / 0 omni
uniform int uVplCount;
uniform samplerCube uSkyCube;
uniform float uFogDensity;
uniform float uFogHeightFalloff;
uniform vec3 uFogTint;
uniform float uWetness;
uniform float uOccluderAlbedo;
uniform float uSkyVisStrength;
uniform float uVplScale;

float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y);
}
float gHeight(vec2 xz) {
  vec2 uv = vec2((xz.x - uHMBounds.x) / uHMBounds.z, (uHMBounds.y - xz.y) / uHMBounds.w);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(uHeightMap, uv).r;
}
float gSkyVisibility(vec3 p, vec3 n) {
  vec2 o = p.xz + n.xz * 0.30;
  float acc = 0.0, wsum = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = (float(i) + 0.5) * 0.7853982;
    vec2 dir = vec2(cos(a), sin(a));
    float maxT = 0.0, dist = 0.4;
    for (int k = 0; k < 7; k++) {
      float h = gHeight(o + dir * dist);
      maxT = max(maxT, (h - p.y - 0.1) / dist);
      dist *= 1.72;
    }
    float sinH = maxT * inversesqrt(1.0 + maxT * maxT);
    float w = mix(clamp(0.5 + 0.5 * dot(n, vec3(dir.x, 0.0, dir.y)), 0.0, 1.0), 1.0, clamp(n.y, 0.0, 1.0));
    acc += (1.0 - sinH) * w; wsum += w;
  }
  return acc / max(wsum, 1e-3);
}
float gSpecVisibility(vec3 p, vec3 R, float rough) {
  if (R.y <= 0.0) return 1.0;
  float lxz = max(length(R.xz), 1e-4);
  vec2 d = R.xz / lxz;
  float slope = R.y / lxz;
  vec2 o = p.xz;
  float occ = 0.0, dist = 0.35;
  for (int k = 0; k < 7; k++) {
    float h = gHeight(o + d * dist);
    occ = max(occ, smoothstep(-0.4, 0.6, h - (p.y + slope * dist)));
    dist *= 1.8;
  }
  return 1.0 - occ * (1.0 - rough * 0.6);
}
vec3 gVplIrradiance(vec3 p, vec3 n) {
  vec3 E = vec3(0.0);
  for (int i = 0; i < ${MAX_VPL}; i++) {
    if (i >= uVplCount) break;
    vec3 L = uVplPos[i].xyz - p;
    float d2 = dot(L, L);
    float range = uVplCol[i].w;
    if (d2 > range * range) continue;
    float d = sqrt(d2);
    vec3 l = L / max(d, 1e-4);
    float soft = uVplPos[i].w;
    float cr = clamp((dot(n, l) + 0.15) / 1.15, 0.0, 1.0);           // slight wrap: area-ish emitter
    float ce = mix(1.0, clamp(dot(uVplDir[i].xyz, -l) * 0.9 + 0.1, 0.0, 1.0), uVplDir[i].w);
    float x = d / range;
    float win = clamp(1.0 - x * x * x * x, 0.0, 1.0); win *= win;
    E += uVplCol[i].rgb * cr * ce * win / (d2 + soft * soft);
  }
  return E * uVplScale;
}
vec3 gApplyFog(vec3 col, vec3 wp) {
  vec3 V = wp - cameraPosition;
  float dist = length(V);
  vec3 vd = V / max(dist, 1e-4);
  // exponential height fog integrated along the ray
  float k = uFogHeightFalloff;
  float h0 = cameraPosition.y, dh = wp.y - h0;
  float lineInt = abs(dh) > 0.01 ? (exp(-k * h0) - exp(-k * wp.y)) / (k * dh) : exp(-k * h0);
  float amt = 1.0 - exp(-uFogDensity * dist * lineInt);
  vec3 fc = textureLod(uSkyCube, vec3(vd.x, max(vd.y, 0.03) , vd.z), 5.0).rgb * uFogTint;
  return mix(col, fc, clamp(amt, 0.0, 1.0));
}
`;

export class WorldShading {
  constructor() {
    const v4 = () => Array.from({ length: MAX_VPL }, () => new THREE.Vector4());
    const dummyHM = new THREE.DataTexture(new Float32Array([0, 0, 0, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType);
    dummyHM.needsUpdate = true;
    this.uniforms = {
      uHeightMap: { value: dummyHM },
      uHMBounds: { value: new THREE.Vector4(-1, 1, 2, 2) },
      uVplPos: { value: v4() }, uVplCol: { value: v4() }, uVplDir: { value: v4() },
      uVplCount: { value: 0 },
      uSkyCube: { value: null },
      uFogDensity: { value: 0.0022 },
      uFogHeightFalloff: { value: 0.06 },
      uFogTint: { value: new THREE.Color(1, 1, 1) },
      uWetness: { value: 1.0 },
      uOccluderAlbedo: { value: 0.15 },
      uSkyVisStrength: { value: 1.0 },
      uVplScale: { value: 1.0 },
    };
    this.patched = new WeakSet();
  }

  /** Injects the shading layer into a shader object inside onBeforeCompile. opts.wet=false disables wetness. */
  inject(shader, { wet = true, fog = true } = {}) {
    Object.assign(shader.uniforms, this.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + COMMON_GLSL)
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 gwp = vec4(transformed, 1.0);
          #ifdef USE_BATCHING
            gwp = batchingMatrix * gwp;
          #endif
          #ifdef USE_INSTANCING
            gwp = instanceMatrix * gwp;
          #endif
          vGWorld = (modelMatrix * gwp).xyz;
        }`);
    let fs = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON_GLSL + FRAG_PARS);
    if (wet) {
      fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 gNw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float up = smoothstep(0.55, 0.95, gNw.y);
          float n1 = gNoise(vGWorld.xz * 0.45 + vGWorld.y * 0.3);
          float n2 = gNoise(vGWorld.xz * 2.3 + vec2(vGWorld.y * 1.7, 0.0));
          float splash = (1.0 - smoothstep(0.05, 0.55, vGWorld.y)) * (1.0 - up);
          float streak = (1.0 - up) * smoothstep(0.62, 0.9, gNoise(vec2((vGWorld.x + vGWorld.z) * 7.0, vGWorld.y * 0.35))) * 0.45;
          float wet = uWetness * clamp(up * (0.35 + 0.65 * smoothstep(0.35, 0.75, n1)) + splash * (0.45 + 0.55 * n2) + streak, 0.0, 1.0);
          float porous = smoothstep(0.35, 0.9, roughnessFactor) * (1.0 - metalnessFactor);
          diffuseColor.rgb *= mix(1.0, 0.58, wet * porous);
          roughnessFactor = mix(roughnessFactor, mix(0.38, 0.14, up), wet * (0.55 + 0.45 * up));
        }`);
    }
    fs = fs.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      {
        vec3 gNg = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
        float skyVis = mix(1.0, gSkyVisibility(vGWorld, gNg), uSkyVisStrength);
        #if defined( RE_IndirectDiffuse )
          iblIrradiance *= skyVis + (1.0 - skyVis) * uOccluderAlbedo;
          irradiance += gVplIrradiance(vGWorld, gNg);
        #endif
        #if defined( RE_IndirectSpecular )
          vec3 gR = reflect(normalize(vGWorld - cameraPosition), gNg);
          float specVis = gSpecVisibility(vGWorld, gR, material.roughness);
          radiance *= mix(uOccluderAlbedo * 0.6, 1.0, specVis) * mix(0.5, 1.0, skyVis);
        #endif
      }`);
    if (fog) {
      fs = fs.replace('#include <fog_fragment>', `#include <fog_fragment>
        gl_FragColor.rgb = gApplyFog(gl_FragColor.rgb, vGWorld);`);
    }
    // Luminaires are not points: soften the inverse-square near field (~0.55 m source radius) so
    // pole shafts, signs and walls right next to a lamp head don't blow out. <1 % change beyond 5 m.
    const LP = THREE.ShaderChunk.lights_pars_begin;
    const LPsoft = LP.replace('float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );',
      'float distanceFalloff = 1.0 / ( pow( lightDistance, decayExponent ) + 0.3 );');
    if (LPsoft !== LP) fs = fs.replace('#include <lights_pars_begin>', LPsoft);
    shader.fragmentShader = fs;
  }

  /** Patches a material in place (idempotent). */
  patch(material, opts = {}) {
    if (!material || !material.isMeshStandardMaterial || this.patched.has(material)) return;
    this.patched.add(material);
    const prev = material.onBeforeCompile;
    const prevKey = material.customProgramCacheKey;
    const key = 'gw2' + (opts.wet === false ? 'd' : 'w') + (opts.fog === false ? 'n' : 'f');
    material.onBeforeCompile = (shader, r) => { prev?.call(material, shader, r); this.inject(shader, opts); };
    material.customProgramCacheKey = () => key + (prevKey ? prevKey.call(material) : '');
    material.needsUpdate = true;
  }

  patchScene(root, skip = new Set()) {
    root.traverse(o => {
      if (!o.isMesh || skip.has(o)) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m || m.userData.noGlobalPatch) continue;
        // emissive-dominant materials (lamps, windows) stay dry; glass handled the same
        const emissive = m.emissive && m.emissiveIntensity * Math.max(m.emissive.r, m.emissive.g, m.emissive.b) > 0.5;
        this.patch(m, { wet: !emissive && m.name !== 'glass' && m.name !== 'carGlass' });
      }
    });
  }

  /** Renders a top-down height field of the scene (max height per texel) for sky visibility. */
  bakeHeightMap(renderer, root, bounds, texelSize = 0.25) {
    // overrideMaterial only works on a Scene: temporarily re-parent the root into one
    const parent = root.parent;
    const scene = new THREE.Scene();
    scene.add(root);
    try { return this._bakeHeightMap(renderer, scene, bounds, texelSize); }
    finally { if (parent) parent.add(root); }
  }

  _bakeHeightMap(renderer, scene, bounds, texelSize) {
    const sx = bounds.max.x - bounds.min.x, sz = bounds.max.z - bounds.min.z;
    const w = Math.min(1024, Math.ceil(sx / texelSize)), h = Math.min(2048, Math.ceil(sz / texelSize));
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    const cx = (bounds.min.x + bounds.max.x) / 2, cz = (bounds.min.z + bounds.max.z) / 2;
    const cam = new THREE.OrthographicCamera(-sx / 2, sx / 2, sz / 2, -sz / 2, 1, 400);
    cam.position.set(cx, 200, cz);
    cam.up.set(0, 0, -1);
    cam.lookAt(cx, 0, cz);
    cam.updateMatrixWorld();
    const mat = new THREE.ShaderMaterial({
      vertexShader: `varying float vH;
        void main() {
          vec4 wp = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          wp = modelMatrix * wp;
          vH = wp.y;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `varying float vH; void main() { gl_FragColor = vec4(max(vH, 0.0), 0.0, 0.0, 1.0); }`,
      side: THREE.DoubleSide,
    });
    const prevOverride = scene.overrideMaterial, prevBg = scene.background;
    scene.overrideMaterial = mat; scene.background = null;
    const prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    renderer.setClearColor(prevClear, prevAlpha);
    scene.overrideMaterial = prevOverride; scene.background = prevBg;
    this.uniforms.uHeightMap.value = rt.texture;
    this.uniforms.uHMBounds.value.set(bounds.min.x, bounds.max.z, sx, sz);
    this.heightRT = rt;
    return rt;
  }

  /** Sets virtual point lights: [{ pos, color(THREE.Color, already * intensity), range, soft, dir?, hemi }] */
  setVPLs(list) {
    const n = Math.min(list.length, MAX_VPL);
    const U = this.uniforms;
    for (let i = 0; i < n; i++) {
      const v = list[i];
      U.uVplPos.value[i].set(v.pos.x, v.pos.y, v.pos.z, v.soft ?? 0.5);
      U.uVplCol.value[i].set(v.color.r, v.color.g, v.color.b, v.range ?? 12);
      const d = v.dir ?? new THREE.Vector3(0, 1, 0);
      U.uVplDir.value[i].set(d.x, d.y, d.z, v.hemi ? 1 : 0);
    }
    U.uVplCount.value = n;
    if (list.length > MAX_VPL) console.warn('[shading] VPL list truncated', list.length);
  }
}
