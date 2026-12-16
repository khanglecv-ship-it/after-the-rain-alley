// Light rig: low golden sun with shadows, real spot/point lights for the most important artificial
// sources, VPLs (instant-radiosity bounce + minor unshadowed lights), mist glow halos and fake
// volumetric headlight beams.
import * as THREE from 'three';
import * as layout from '../world/layout.js';

export const LIGHT_TUNING = {
  sun: 2.4,
  streetlight: 0.35, // ~8 lux under the lamp: a warm pool, not a stadium
  headlight: 0.07, // wet-road forward glare from GGX dominates the frame otherwise
  window: 0.5,
  entrance: 0.5,
  gate: 0.5,
  corridor: 0.6,
  vending: 1.0,
  default: 1.0,
  bounceAlbedo: 0.14,   // wet asphalt / concrete average albedo for first-bounce VPLs
  maxReal: 16,
};

let glowTex = null;
function getGlowTexture() {
  if (glowTex) return glowTex;
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x + 0.5) / S * 2 - 1, dy = (y + 0.5) / S * 2 - 1, r = Math.sqrt(dx * dx + dy * dy);
    const v = Math.max(0, Math.exp(-r * r * 9) * 0.75 + Math.exp(-r * 3.2) * 0.35 - 0.02) * (1 - Math.min(1, r) ** 4);
    const i = (y * S + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.min(255, v * 255);
  }
  g.putImageData(img, 0, 0);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

function makeBeam(pos, dir, angle, length, color, strength) {
  const r = Math.tan(angle) * length;
  const geo = new THREE.ConeGeometry(r, length, 32, 8, true);
  geo.translate(0, -length / 2, 0);               // apex at origin, opening toward -Y
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(strength) }, uLen: { value: length } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vT;
      void main() { vT = -position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uLen; varying vec3 vN; varying vec3 vV; varying float vT;
      void main() { float t = clamp(vT / uLen, 0.0, 1.0); float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float a = edge * pow(1.0 - t, 1.8) * smoothstep(0.0, 0.04, t); gl_FragColor = vec4(uColor * a, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(pos);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
  m.renderOrder = 10;
  m.frustumCulled = false;
  m.userData.isFx = true;
  return m;
}

export class LightRig {
  constructor(scene, shading) {
    this.scene = scene; this.shading = shading;
    this.group = new THREE.Group(); this.group.name = 'lights';
    this.fx = new THREE.Group(); this.fx.name = 'lightFx';
    scene.add(this.group, this.fx);
    this.real = [];
  }

  addSun(sunDir, bounds) {
    const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.56, 0.30), LIGHT_TUNING.sun);
    const center = bounds.getCenter(new THREE.Vector3());
    sun.position.copy(center).addScaledVector(sunDir, 300);
    sun.target.position.copy(center);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    // fit the orthographic shadow frustum to the bounds in light space
    const lm = new THREE.Matrix4().lookAt(sun.position, center, new THREE.Vector3(0, 1, 0));
    const inv = lm.clone().invert();
    const pts = [];
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) pts.push(new THREE.Vector3(x, y, z).sub(sun.position).applyMatrix4(inv));
    const box = new THREE.Box3().setFromPoints(pts);
    const cam = sun.shadow.camera;
    cam.left = box.min.x; cam.right = box.max.x; cam.bottom = box.min.y; cam.top = box.max.y;
    cam.near = Math.max(0.5, -box.max.z - 5); cam.far = -box.min.z + 5;
    cam.updateProjectionMatrix();
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.12;
    this.group.add(sun, sun.target);
    this.sun = sun;
    return sun;
  }

  /** descs: merged light descriptors from all world modules. */
  build(descs) {
    const T = LIGHT_TUNING;
    const tagRank = { headlight: 5, streetlight: 4, vending: 3, entrance: 2, window: 1 };
    const sorted = descs.map((d, i) => ({ ...d, i })).sort((a, b) =>
      ((tagRank[b.tag] ?? 0) + (b.priority ?? 0.5)) - ((tagRank[a.tag] ?? 0) + (a.priority ?? 0.5)));
    const vpls = [];
    let nReal = 0;
    const bounceFrom = (d, col, I, dir, angle) => {
      // first bounce off the ground for down-facing spots
      if (dir.y > -0.35) return;
      const t = (0.0 - d.position.y) / dir.y;
      const hit = d.position.clone().addScaledVector(dir, t);
      const omega = 2 * Math.PI * (1 - Math.cos(Math.min(angle, 1.3)));
      const Ib = T.bounceAlbedo * I * omega / Math.PI;
      hit.y = 0.35;
      vpls.push({ pos: hit, color: col.clone().multiplyScalar(Ib), range: 14, soft: 1.2, dir: new THREE.Vector3(0, 1, 0), hemi: true, kind: 'bounce' });
    };
    for (const d of sorted) {
      const mult = T[d.tag] ?? T.default;
      const col = new THREE.Color(d.color ?? 0xffffff);
      const I = (d.intensity ?? 20) * mult;
      const isSpot = d.kind === 'spot';
      const dir = isSpot && d.target ? d.target.clone().sub(d.position).normalize() : new THREE.Vector3(0, -1, 0);
      const angle = d.angle ?? 1.0;
      const promote = nReal < T.maxReal && (d.tag !== 'window' || nReal < T.maxReal - 4);
      if (promote) {
        let L;
        if (isSpot) {
          L = new THREE.SpotLight(col, I, d.distance ?? 30, Math.min(angle, 1.45), d.penumbra ?? 0.7, 2);
          L.target.position.copy(d.target ?? d.position.clone().add(new THREE.Vector3(0, -1, 0)));
          this.group.add(L.target);
          if (d.castShadow) {
            L.castShadow = true;
            L.shadow.mapSize.set(1024, 1024);
            L.shadow.bias = -0.0008; L.shadow.normalBias = 0.03;
            L.shadow.camera.near = 0.2; L.shadow.camera.far = d.distance ?? 30;
          }
        } else {
          L = new THREE.PointLight(col, I, d.distance ?? 12, 2);
        }
        L.position.copy(d.position);
        L.userData.desc = d;
        this.group.add(L);
        this.real.push(L);
        nReal++;
      } else {
        // minor light: unshadowed diffuse-only VPL; windows emit outward toward the alley
        let edir = null, hemi = false;
        if (d.tag === 'window' || d.tag === 'entrance' || d.tag === 'vending') {
          if (d.target) edir = d.target.clone().sub(d.position).setY(0).normalize();
          else {
            const rc = layout.toRoadCoords(d.position.x, d.position.z);
            const rp = layout.roadPoint(rc.s, 0, d.position.y);
            edir = rp.sub(d.position).setY(0);
            if (edir.lengthSq() < 1e-4) edir = null; else edir.normalize();
          }
          hemi = !!edir;
        }
        vpls.push({ pos: d.position.clone(), color: col.clone().multiplyScalar(I), range: d.distance ?? 10, soft: 0.35, dir: edir ?? new THREE.Vector3(0, 1, 0), hemi, kind: 'minor' });
      }
      if (isSpot) bounceFrom(d, col, I, dir, angle);
      // glow halos in the humid air
      if (d.tag === 'streetlight' || d.tag === 'headlight' || d.tag === 'entrance' || d.tag === 'vending') {
        const size = { streetlight: 1.5, headlight: 0.75, entrance: 0.55, vending: 1.8 }[d.tag];
        const k = { streetlight: 1.6, headlight: 0.8, entrance: 0.9, vending: 0.35 }[d.tag];
        const sm = new THREE.SpriteMaterial({ map: getGlowTexture(), color: col.clone().multiplyScalar(k), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
        const sp = new THREE.Sprite(sm);
        sp.position.copy(d.position);
        if (d.tag === 'streetlight') sp.position.y += 0.08;
        sp.scale.setScalar(size);
        sp.userData.isFx = true;
        this.fx.add(sp);
      }
      if (d.tag === 'headlight' && isSpot) {
        this.fx.add(makeBeam(d.position.clone().addScaledVector(dir, 0.05), dir, Math.min(angle, 0.5) * 0.75, 16, col, 0.012));
      }
    }
    // order: bounce first (they matter most), then minor lights by distance-independent intensity
    vpls.sort((a, b) => (a.kind === b.kind ? (b.color.r + b.color.g) - (a.color.r + a.color.g) : a.kind === 'bounce' ? -1 : 1));
    this.vpls = vpls;
    this.shading.setVPLs(vpls);
    return { real: this.real.length, vpl: Math.min(vpls.length, 64), vplTotal: vpls.length };
  }
}
