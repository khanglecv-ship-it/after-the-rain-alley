// Wet asphalt road: geometry along the alley curve + custom shading with puddles (from a height
// field), drying patches, drip ripples and a mip-blurred, vertically streaked planar reflection.
import * as THREE from 'three';
import * as layout from '../world/layout.js';

function frameExt(s) {
  const L = layout.LENGTH;
  if (s >= 0 && s <= L) return layout.frameAt(s);
  const f = layout.frameAt(s < 0 ? 0 : L);
  const d = s < 0 ? s : s - L;
  f.pos.addScaledVector(f.tan, d);
  return f;
}

const ROAD_PARS = /* glsl */`
uniform sampler2D uRefl;
uniform float uTime;
uniform float uPuddleLevel;
uniform float uReflStrength;
uniform sampler2D uRoadHeight;
uniform float uHeightScale;
uniform sampler2D uRoadORM;
uniform sampler2D uDetailMap;
varying vec4 vReflCoord;
varying vec2 vRoad;
float rWet; float rPuddle;
float rFbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * gNoise(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
vec2 rRipples(vec2 p, float t) {
  vec2 acc = vec2(0.0);
  for (int l = 0; l < 2; l++) {
    float sc = l == 0 ? 1.6 : 2.9;
    vec2 q = p * sc + float(l) * 13.1;
    vec2 c = floor(q);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 cell = c + vec2(float(i), float(j));
      float h = gHash(cell);
      if (h > 0.22) continue;
      vec2 ctr = cell + 0.5 + (vec2(gHash(cell + 1.3), gHash(cell + 7.7)) - 0.5) * 0.6;
      float period = 1.8 + h * 16.0;
      float age = fract(t / period + gHash(cell + 3.3)) * period;
      if (age > 1.8) continue;
      vec2 d = q - ctr; float r = length(d);
      float x = r - age * 0.5;
      float ring = sin(x * 40.0) * exp(-x * x * 80.0) * exp(-age * 2.0) * smoothstep(0.0, 0.06, age);
      acc += (d / max(r, 1e-3)) * ring * 0.4;
    }
  }
  return acc;
}
`;

export class WetRoad {
  constructor(shading, { getTextureSet }, { width = 1024, height = 576 } = {}) {
    this.shading = shading;
    const s0 = -3.6, s1 = layout.LENGTH + 7.5, ds = 0.5;
    const nS = Math.ceil((s1 - s0) / ds), nX = 10;
    const half = layout.ROAD_HALF + 0.03;
    const pos = [], uv = [], road = [], idx = [];
    for (let i = 0; i <= nS; i++) {
      const s = s0 + (i / nS) * (s1 - s0);
      const f = frameExt(s);
      for (let j = 0; j <= nX; j++) {
        const off = -half + (j / nX) * 2 * half;
        const p = f.pos.clone().addScaledVector(f.left, off);
        pos.push(p.x, 0, p.z);
        uv.push(off, s); // asphalt set contract: u = lateral offset (m, 0 = centre), v = distance along the road (m)
        road.push(s, off);
      }
    }
    for (let i = 0; i < nS; i++) for (let j = 0; j < nX; j++) {
      const a = i * (nX + 1) + j, b = a + nX + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1); // CCW seen from above (normal +Y)
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aRoad', new THREE.Float32BufferAttribute(road, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) console.warn('[road] normals point down');

    const set = getTextureSet('asphalt');
    const mat = new THREE.MeshStandardMaterial({ color: set ? 0xffffff : 0x3a3936, roughness: set ? 1.0 : 0.88, metalness: 0, envMapIntensity: 0.25 });
    if (set) {
      const rep = 1 / (set.metersPerTile || 8);
      for (const k of ['map', 'normalMap', 'roughnessMap']) {
        if (!set[k]) continue;
        set[k].wrapS = set[k].wrapT = THREE.RepeatWrapping;
        set[k].repeat.set(rep, rep);
        mat[k] = set[k];
      }
      if (set.normalMap) mat.normalScale = new THREE.Vector2(0.8, 0.8);
    }
    mat.name = 'roadWet';
    mat.userData.noGlobalPatch = true;
    this.reflRT = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 0,
    });
    this.textureMatrix = new THREE.Matrix4();
    this.uniforms = {
      uRefl: { value: this.reflRT.texture },
      uReflMatrix: { value: this.textureMatrix },
      uTime: { value: 0 },
      uPuddleLevel: { value: 0.82 },
      uReflStrength: { value: 1.0 },
      uRoadHeight: { value: set?.heightMap ?? null },
      uHeightScale: { value: 1 / (set?.metersPerTile || 8) },
      uRoadORM: { value: set?.roughnessMap ?? null },
      uDetailMap: { value: null },
    };
    const hasHeight = !!set?.heightMap;
    const detail = getTextureSet('asphaltDetail');
    const hasDetail = !!(hasHeight && detail?.map);
    if (hasDetail) {
      detail.map.wrapS = detail.map.wrapT = THREE.RepeatWrapping;
      this.uniforms.uDetailMap.value = detail.map;
    }
    const defines = (hasHeight ? '#define USE_ROAD_HEIGHT\n' : '') + (hasDetail ? '#define USE_ROAD_DETAIL\n' : '');
    mat.onBeforeCompile = (shader) => {
      shading.inject(shader, { wet: false });
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uReflMatrix;\nattribute vec2 aRoad;\nvarying vec4 vReflCoord;\nvarying vec2 vRoad;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n vReflCoord = uReflMatrix * vec4((modelMatrix * vec4(transformed, 1.0)).xyz, 1.0);\n vRoad = aRoad;');
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', defines + '__ROADPARS__\nvoid main() {')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 rUV = vec2(vRoad.y, vRoad.x); // (lateral, along) in metres
          float big = rFbm(vGWorld.xz * 0.075 + 3.7);
          float mid = rFbm(vGWorld.xz * 0.32 + 11.0);
          float edge = smoothstep(1.05, 1.95, abs(vRoad.y));
          float track = exp(-pow((abs(vRoad.y) - 0.72) / 0.25, 2.0));
          #ifdef USE_ROAD_HEIGHT
            float rH = texture2D(uRoadHeight, rUV * uHeightScale).r;      // includes edge lows
            float retain = texture2D(uRoadORM, rUV * uHeightScale).b;     // 1 = stays wet longest
            float lowness = (1.0 - rH) * 0.85 + (1.0 - big) * 0.55 + (1.0 - mid) * 0.12 + retain * 0.10 - track * 0.06 - 0.12;
          #else
            float rH = rFbm(vGWorld.xz * 0.9);
            float retain = 0.5;
            float lowness = (1.0 - rH) * 0.45 + (1.0 - big) * 0.75 + (1.0 - mid) * 0.25 + edge * 0.30 - track * 0.10;
          #endif
          #ifdef USE_ROAD_DETAIL
            vec3 dA = texture2D(uDetailMap, rUV).rgb;
            vec3 dM = textureLod(uDetailMap, vec2(0.5), 12.0).rgb;        // 1x1 mip = mean albedo
            diffuseColor.rgb *= clamp(dA / max(dM, vec3(1e-3)), 0.4, 2.2);
          #endif
          float depth = lowness - uPuddleLevel;
          float puddle = smoothstep(0.0, 0.03, depth);
          float damp = smoothstep(-0.30, 0.0, depth);
          float dryPatch = smoothstep(0.48, 0.72, rFbm(vGWorld.xz * 0.28 + 9.1) + (0.5 - retain) * 0.35);
          float wetAmt = clamp(max(damp * (1.0 - 0.45 * track), 0.70 - 0.6 * dryPatch - 0.25 * track), 0.0, 1.0);
          wetAmt = max(wetAmt, puddle);
          diffuseColor.rgb *= mix(1.0, 0.40, wetAmt);
          diffuseColor.rgb *= mix(1.0, 0.75, puddle);
          roughnessFactor = mix(roughnessFactor, 0.36, wetAmt);
          roughnessFactor = mix(roughnessFactor, 0.02, puddle);
          vec2 rip = rRipples(vGWorld.xz, uTime) * puddle;
          vec3 nW = normalize(vec3(-rip.x, 1.0, -rip.y));
          vec3 nPud = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
          normal = normalize(mix(normal, nPud, puddle));
          rWet = wetAmt; rPuddle = puddle;
        }`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          vec2 ruv = vReflCoord.xy / vReflCoord.w;
          vec3 nWv = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float rough = material.roughness;
          ruv += nWv.xz * mix(0.05, 0.012, rPuddle);
          float lod = rough * 8.0;
          float stretch = rough * 0.10 + 0.004;
          vec3 refl = vec3(0.0); float wsum = 0.0;
          for (int i = -4; i <= 4; i++) {
            float fi = float(i);
            float w = exp(-fi * fi / 9.0);
            refl += textureLod(uRefl, ruv + vec2(0.0, fi * stretch * 0.25), lod).rgb * w;
            wsum += w;
          }
          refl /= wsum;
          vec3 F0 = mix(material.specularColor, vec3(0.02), rPuddle);
          vec3 brdf = EnvironmentBRDF(geometryNormal, geometryViewDir, F0, material.specularF90, rough);
          reflectedLight.indirectSpecular += refl * brdf * uReflStrength * mix(0.25, 1.0, rWet);
          // punctual-light GGX on the rough wet film washes the whole road grey under lamps and
          // oncoming headlights; real wet asphalt shows that mostly as the mirrored streaks above
          reflectedLight.directSpecular *= mix(0.32, 1.0, rPuddle);
        }`)
        .replace('__ROADPARS__', ROAD_PARS);
    };
    mat.customProgramCacheKey = () => 'wetroad5' + (hasHeight ? 'h' : 'n') + (hasDetail ? 'd' : '');
    this.material = mat;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'road';
    this.mesh.receiveShadow = true;

    this.virtualCamera = new THREE.PerspectiveCamera();
    this._tmp = { n: new THREE.Vector3(0, 1, 0), plane: new THREE.Plane(), clip: new THREE.Vector4(), q: new THREE.Vector4(), view: new THREE.Vector3(), target: new THREE.Vector3(), look: new THREE.Vector3(), rot: new THREE.Matrix4(), camPos: new THREE.Vector3() };
  }

  setSize(w, h) { this.reflRT.setSize(Math.max(64, Math.floor(w)), Math.max(64, Math.floor(h))); }

  /** Renders the mirrored scene across y = 0 into the reflection target. */
  renderReflection(renderer, scene, camera, hide = []) {
    const t = this._tmp, vc = this.virtualCamera, normal = t.n;
    t.camPos.setFromMatrixPosition(camera.matrixWorld);
    if (t.camPos.y <= 0.01) return;
    t.view.copy(t.camPos).negate();               // reflector at origin
    t.view.reflect(normal).negate();
    t.rot.extractRotation(camera.matrixWorld);
    t.look.set(0, 0, -1).applyMatrix4(t.rot).add(t.camPos);
    t.target.copy(t.look).negate().reflect(normal).negate();
    vc.position.copy(t.view);
    vc.up.set(0, 1, 0).applyMatrix4(t.rot).reflect(normal);
    vc.lookAt(t.target);
    vc.far = camera.far; vc.near = camera.near;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);
    vc.layers.mask = camera.layers.mask;
    this.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.textureMatrix.multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    // oblique near plane = water plane
    t.plane.setFromNormalAndCoplanarPoint(normal, new THREE.Vector3(0, 0, 0)).applyMatrix4(vc.matrixWorldInverse);
    t.clip.set(t.plane.normal.x, t.plane.normal.y, t.plane.normal.z, t.plane.constant);
    const pm = vc.projectionMatrix, e = pm.elements;
    t.q.x = (Math.sign(t.clip.x) + e[8]) / e[0];
    t.q.y = (Math.sign(t.clip.y) + e[9]) / e[5];
    t.q.z = -1.0;
    t.q.w = (1.0 + e[10]) / e[14];
    t.clip.multiplyScalar(2.0 / t.clip.dot(t.q));
    e[2] = t.clip.x; e[6] = t.clip.y; e[10] = t.clip.z + 1.0 - 0.003; e[14] = t.clip.w;
    vc.projectionMatrixInverse.copy(pm).invert();

    this.mesh.visible = false;
    for (const o of hide) o.visible = false;
    const prevRT = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.reflRT);
    renderer.clear();
    renderer.render(scene, vc);
    renderer.setRenderTarget(prevRT);
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    for (const o of hide) o.visible = true;
    this.mesh.visible = true;
  }
}
