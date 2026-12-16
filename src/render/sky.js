// Dusk sky: analytic twilight gradient + ray-marched volumetric cumulonimbus towers, cumulus and
// high cirrus, rendered once (tiled over several frames) into an HDR cube map.
// The cube feeds: scene.background, the PMREM environment (IBL), aerial-perspective fog color.
import * as THREE from 'three';
import { makeRng } from '../world/layout.js';

// ---------- tileable 3D noise texture (CPU, once) ----------
function makeNoise3D(size = 64) {
  const rng = makeRng(9001);
  const N = size, data = new Uint8Array(N * N * N * 4);
  function worleyLayer(cells, seed) {
    const r = makeRng(seed);
    const pts = new Float32Array(cells * cells * cells * 3);
    for (let i = 0; i < pts.length; i++) pts[i] = r();
    const out = new Float32Array(N * N * N);
    const inv = cells / N;
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const px = (x + 0.5) * inv, py = (y + 0.5) * inv, pz = (z + 0.5) * inv;
      const cx = Math.floor(px), cy = Math.floor(py), cz = Math.floor(pz);
      let md = 9;
      for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const ux = cx + dx, uy = cy + dy, uz = cz + dz;
        const wx = (ux + cells) % cells, wy = (uy + cells) % cells, wz = (uz + cells) % cells;
        const k = ((wz * cells + wy) * cells + wx) * 3;
        const fx = ux + pts[k] - px, fy = uy + pts[k + 1] - py, fz = uz + pts[k + 2] - pz;
        const d = fx * fx + fy * fy + fz * fz;
        if (d < md) md = d;
      }
      out[(z * N + y) * N + x] = 1 - Math.min(1, Math.sqrt(md));
    }
    return out;
  }
  function valueLayer(cells, seed) {
    const r = makeRng(seed);
    const lat = new Float32Array(cells * cells * cells);
    for (let i = 0; i < lat.length; i++) lat[i] = r();
    const out = new Float32Array(N * N * N);
    const inv = cells / N;
    const s = t => t * t * (3 - 2 * t);
    const L = (x, y, z) => lat[(((z % cells) * cells + (y % cells)) * cells) + (x % cells)];
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const px = x * inv, py = y * inv, pz = z * inv;
      const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
      const fx = s(px - ix), fy = s(py - iy), fz = s(pz - iz);
      const a = L(ix, iy, iz), b = L(ix + 1, iy, iz), c = L(ix, iy + 1, iz), d = L(ix + 1, iy + 1, iz);
      const e = L(ix, iy, iz + 1), f = L(ix + 1, iy, iz + 1), g = L(ix, iy + 1, iz + 1), h = L(ix + 1, iy + 1, iz + 1);
      const x1 = a + (b - a) * fx, x2 = c + (d - c) * fx, x3 = e + (f - e) * fx, x4 = g + (h - g) * fx;
      const y1 = x1 + (x2 - x1) * fy, y2 = x3 + (x4 - x3) * fy;
      out[(z * N + y) * N + x] = y1 + (y2 - y1) * fz;
    }
    return out;
  }
  const w4 = worleyLayer(4, 11), w8 = worleyLayer(8, 12), w16 = worleyLayer(16, 13), w32 = worleyLayer(32, 14);
  const v4 = valueLayer(4, 21), v8 = valueLayer(8, 22), v16 = valueLayer(16, 23);
  for (let i = 0; i < N * N * N; i++) {
    const perlin = v4[i] * 0.55 + v8[i] * 0.3 + v16[i] * 0.15;
    const wfbmLow = w4[i] * 0.625 + w8[i] * 0.25 + w16[i] * 0.125;
    const pw = THREE.MathUtils.clamp((perlin - (1 - wfbmLow)) / (1 - (1 - wfbmLow) + 1e-4) * 0.5 + perlin * 0.5, 0, 1); // perlin-worley
    data[i * 4 + 0] = pw * 255;
    data[i * 4 + 1] = wfbmLow * 255;
    data[i * 4 + 2] = (w16[i] * 0.625 + w32[i] * 0.375) * 255;
    data[i * 4 + 3] = perlin * 255;
  }
  void rng;
  const tex = new THREE.Data3DTexture(data, N, N, N);
  tex.format = THREE.RGBAFormat;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

// Shared GLSL: twilight sky gradient (used by the sky cube and by fog/aerial perspective helpers).
export const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir;
vec3 twilightSky(vec3 v) {
  float e = v.y;
  float mu = dot(v, uSunDir);
  float sunSide = pow(clamp(mu * 0.5 + 0.5, 0.0, 1.0), 2.2);
  vec3 dir2 = normalize(vec3(v.x, 0.0, v.z));
  float azSun = dot(dir2, normalize(vec3(uSunDir.x, 0.0, uSunDir.z)));
  float he = max(e, 0.0);
  // zenith: deep blue, slightly violet toward anti-solar side
  vec3 zenith = vec3(0.030, 0.062, 0.165);
  vec3 upper  = mix(vec3(0.060, 0.090, 0.230), vec3(0.085, 0.105, 0.245), sunSide);
  // horizon band: anti-solar = earth-shadow blue-gray under a pink Belt of Venus; solar = gold/orange
  vec3 horizAnti = vec3(0.150, 0.130, 0.215);
  vec3 venus     = vec3(0.330, 0.190, 0.250);
  vec3 horizSun  = vec3(1.650, 0.700, 0.240);
  vec3 midSun    = vec3(0.620, 0.330, 0.240);
  float s = smoothstep(-0.2, 1.0, azSun);
  vec3 horizon = mix(horizAnti, horizSun, pow(s, 2.4));
  vec3 mid = mix(venus, midSun, pow(s, 1.6));
  // vertical blend
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.12, he));
  col = mix(col, upper, smoothstep(0.08, 0.38, he));
  col = mix(col, zenith, smoothstep(0.30, 0.95, he));
  // purple transition band between warm horizon and blue upper sky (sun side)
  col += vec3(0.10, 0.03, 0.11) * exp(-pow((he - 0.16) / 0.08, 2.0)) * (0.4 + 0.6 * s);
  // forward-scattering glow around the sun
  float g = max(mu, 0.0);
  col += vec3(2.6, 1.05, 0.38) * pow(g, 32.0) * 1.0 + vec3(1.1, 0.42, 0.15) * pow(g, 10.0) * exp(-he * 5.0) * 0.45;
  // below the horizon: distant hazy ground / town lights (feeds the IBL lower hemisphere)
  if (e < 0.0) {
    vec3 ground = vec3(0.040, 0.036, 0.042) + vec3(0.06, 0.035, 0.02) * pow(s, 2.0);
    col = mix(horizon * 0.55, ground, smoothstep(0.0, 0.10, -e));
  }
  return col;
}
`;

const SKY_FRAG = /* glsl */`
precision highp float;
precision highp sampler3D;
in vec3 vDir;
out vec4 fragColor;
uniform sampler3D uNoise;
uniform float uSunIntensity;
${SKY_GLSL}

float remap(float v, float l0, float h0, float l1, float h1) { return l1 + (v - l0) * (h1 - l1) / max(h0 - l0, 1e-4); }
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * 3.14159 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }

// Towers: xy = center (km), z = radius (km), w = top altitude (km)
const int NT = 7;
const vec4 TOWERS[NT] = vec4[NT](
  vec4(  9.0, -30.0, 5.5, 11.5),
  vec4(-17.0, -40.0, 5.2, 10.5),
  vec4( 15.0,  17.0, 7.5, 13.0),
  vec4(-12.0,  27.0, 5.0,  9.5),
  vec4( 31.0, -12.0, 3.6,  7.0),
  vec4(-31.0,   2.0, 3.2,  6.0),
  vec4(  2.0,  34.0, 4.0,  8.0)
);
const float BASE = 1.4;

// Signed "inside-ness" of the cumulonimbus towers: > 0 inside, ~0 at the boundary (units: fraction of radius).
float towerField(vec3 p) {
  float best = -1.0;
  for (int i = 0; i < NT; i++) {
    vec4 t = TOWERS[i];
    float h = (p.y - BASE) / (t.w - BASE);
    if (h < -0.05 || h > 1.05) continue;
    vec2 c = t.xy + vec2(1.0, 0.3) * t.z * 0.7 * h * h;           // wind shear toward +x
    float prof = t.z * (0.80 + 0.22 * sin(h * 3.14159)) * mix(1.0, 0.78, smoothstep(0.55, 0.82, h));
    float anvil = t.z * 1.9 * smoothstep(0.80, 0.96, h);           // anvil spreading at the tropopause
    vec2 dd = p.xz - c;
    dd.x -= t.z * 0.9 * smoothstep(0.8, 1.0, h);                   // anvil blown downwind
    float d = length(dd) / max(prof, anvil);
    float v = 1.0 - d;
    v = min(v, h * 7.0);                                          // flat-ish base
    v = min(v, (1.0 - h) * mix(3.0, 14.0, smoothstep(0.8, 0.95, h))); // domed top, flat anvil
    best = max(best, v);
  }
  return best;
}
float cumulusField(vec3 p) {
  float h = (p.y - 1.3) / 1.9;
  if (h < -0.05 || h > 1.05) return -1.0;
  float cov = texture(uNoise, vec3(p.x * 0.025, 0.37, p.z * 0.025)).a;
  float cells = texture(uNoise, vec3(p.x * 0.11, 0.61, p.z * 0.11)).g;
  float v = (cov - 0.58) * 3.2 + (cells - 0.5) * 0.9 - h * h * 1.4;
  v = min(v, h * 6.0);
  return v;
}
float density(vec3 p, bool detail) {
  float f = max(towerField(p), cumulusField(p));
  if (f < -0.45) return 0.0;
  // billowy (cauliflower) displacement of the boundary at ~5 km and ~1.5 km scales
  float b1 = texture(uNoise, p * 0.055).g;
  float b2 = texture(uNoise, p * 0.17 + vec3(0.13, 0.0, 0.31)).g;
  float b3 = texture(uNoise, p * 0.52 + vec3(0.7, 0.2, 0.1)).g;
  float v = f + (b1 - 0.5) * 0.55 + (b2 - 0.5) * 0.32 + (b3 - 0.5) * 0.2;
  float dens = smoothstep(0.0, 0.10, v);
  if (detail && dens > 0.0 && dens < 1.0) {
    float hf = texture(uNoise, p * 0.62).b;
    dens = clamp(dens - (1.0 - hf) * 0.45 * (1.0 - dens), 0.0, 1.0);
  }
  return dens;
}
float coarseField(vec3 p) { return max(towerField(p), cumulusField(p)); }
float cirrus(vec3 v) {
  if (v.y <= 0.01) return 0.0;
  float t = 7.5 / v.y;            // high thin layer at 7.5 km
  vec3 p = v * t;
  if (length(p.xz) > 120.0) return 0.0;
  vec2 q = p.xz * vec2(0.012, 0.035);
  float a = texture(uNoise, vec3(q, 0.2)).a;
  float b = texture(uNoise, vec3(q * 3.1, 0.6)).g;
  float cov = smoothstep(0.50, 0.85, a * 0.7 + b * 0.35);
  // fibrous fall streaks: noise stretched hard along the upper-level wind (x)
  float f1 = texture(uNoise, vec3(p.xz * vec2(0.018, 0.42), 0.35)).r;
  float f2 = texture(uNoise, vec3(p.xz * vec2(0.045, 1.05), 0.78)).g;
  float fib = smoothstep(0.30, 0.80, f1 * 0.65 + f2 * 0.45);
  float c = clamp(cov * (0.25 + 1.05 * fib) - 0.08 * (1.0 - fib), 0.0, 1.0);
  return c * smoothstep(0.02, 0.10, v.y);
}

vec3 sunColorAt(float alt) {
  // strongly reddened sunlight just at sunset; higher altitudes slightly less red
  return uSunIntensity * vec3(1.0, 0.30 + 0.022 * alt, 0.10 + 0.012 * alt);
}

void main() {
  vec3 v = normalize(vDir);
  vec3 sky = twilightSky(v);
  vec3 col = sky;
  if (v.y > -0.02) {
    // ray-march the cloud slab
    float y0 = BASE, y1 = 13.0;
    float vy = max(v.y, 0.004);
    float t0 = y0 / vy, t1 = min(y1 / vy, 95.0);
    vec3 scat = vec3(0.0);
    float T = 1.0, tAvg = 0.0;
    float cmu = dot(v, uSunDir);
    float phase = mix(hg(cmu, 0.62), hg(cmu, -0.18), 0.35);
    if (t0 < t1) {
      float t = t0 + fract(sin(dot(v.xy * 91.3 + v.z * 47.1, vec2(12.9898, 78.233))) * 43758.5453) * max((t1 - t0) / 170.0, 0.12);
      float dtBase = (t1 - t0) / 170.0;
      for (int i = 0; i < 220; i++) {
        if (t > t1 || T < 0.01) break;
        vec3 p = v * t;
        float dt = max(dtBase, 0.10 + t * 0.004);
        float coarse = coarseField(p);
        if (coarse < -0.45) { t += dt * (coarse < -0.8 ? 3.0 : 1.5); continue; }
        float d = density(p, true);
        if (d > 0.002) {
          // light march toward the sun
          float od = 0.0, ls = 0.12;
          vec3 lp = p;
          for (int j = 0; j < 6; j++) { lp += uSunDir * ls; od += density(lp, false) * ls; ls *= 1.9; }
          float sigma = 38.0;
          float alt = p.y;
          vec3 sunC = sunColorAt(alt);
          // multiple scattering octaves (Wrenninge)
          vec3 L = vec3(0.0);
          float a = 1.0, b = 1.0, c = 1.0;
          for (int k = 0; k < 3; k++) {
            float ph = mix(hg(cmu, 0.62 * c), hg(cmu, -0.18 * c), 0.35);
            L += a * sunC * ph * exp(-od * sigma * 0.55 * b);
            a *= 0.55; b *= 0.4; c *= 0.5;
          }
          float powder = 1.0 - exp(-d * 6.0);
          L *= mix(1.0, powder * 2.0, 0.5);
          float hn = clamp((alt - BASE) / 10.0, 0.0, 1.0);
          vec3 amb = mix(vec3(0.045, 0.034, 0.070), vec3(0.135, 0.125, 0.270), hn) * 0.6;
          vec3 S = (L * 7.0 + amb) * d * sigma;
          float sE = max(d * sigma, 1e-4);
          float Tr = exp(-sE * dt);
          vec3 Sint = (S - S * Tr) / sE;
          scat += T * Sint;
          tAvg += T * (1.0 - Tr) * t;
          T *= Tr;
        }
        t += dt;
      }
    }
    // aerial perspective: distant clouds fade into the sky behind them
    float alpha = 1.0 - T;
    float hz = alpha > 1e-4 ? exp(-(tAvg / alpha) / 55.0) : 1.0;
    T = 1.0 - alpha * hz;
    scat *= hz;
    // high cirrus, lit from below by the setting sun (fiery streaks)
    float ci = cirrus(v);
    vec3 ciCol = sunColorAt(7.5) * (0.20 + 0.65 * pow(max(cmu * 0.5 + 0.5, 0.0), 3.0)) + vec3(0.10, 0.06, 0.12);
    col = mix(col, ciCol * 0.85, ci * 0.55 * T);
    col = col * T + scat;
  }
  // sun disc (just above the horizon, mostly hidden behind roofs)
  float sd = dot(v, uSunDir);
  if (sd > 0.99996) col += vec3(60.0, 28.0, 9.0);
  fragColor = vec4(col, 1.0);
}
`;

const SKY_VERT = /* glsl */`
out vec3 vDir;
void main() {
  vDir = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`;

export class DuskSky {
  constructor(renderer, { size = 1024, sunElevationDeg = 1.2, sunAzimuthDeg = -146, sunIntensity = 2.0 } = {}) {
    this.renderer = renderer;
    const el = THREE.MathUtils.degToRad(sunElevationDeg), az = THREE.MathUtils.degToRad(sunAzimuthDeg);
    // azimuth measured from +X toward +Z; -146 deg ~ ahead-left of the alley (which runs toward -Z)
    this.sunDir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
    this.sunIntensity = sunIntensity;
    // mipmapped so fog / aerial perspective can take blurry lookups
    this.cubeRT = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.noise = makeNoise3D(64);
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: { uSunDir: { value: this.sunDir }, uNoise: { value: this.noise }, uSunIntensity: { value: sunIntensity } },
      side: THREE.BackSide, depthWrite: false, depthTest: false,
    });
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), this.material));
    this.cubeCam = new THREE.CubeCamera(0.1, 100, this.cubeRT);
  }

  /** Renders the cube in tiles over several frames to avoid GPU timeouts. onProgress(0..1). */
  async bake(onProgress = () => {}) {
    const r = this.renderer, rt = this.cubeRT, cc = this.cubeCam;
    cc.coordinateSystem = r.coordinateSystem;
    cc.updateCoordinateSystem();
    const cams = cc.children;
    const prevAuto = r.autoClear, prevXR = r.xr.enabled;
    r.autoClear = false; r.xr.enabled = false;
    const tiles = 4, S = rt.width, ts = S / tiles;
    const total = 6 * tiles * tiles;
    let n = 0;
    for (let face = 0; face < 6; face++) {
      for (let ty = 0; ty < tiles; ty++) for (let tx = 0; tx < tiles; tx++) {
        rt.scissor.set(tx * ts, ty * ts, ts, ts);
        rt.scissorTest = true;
        r.setRenderTarget(rt, face);
        r.render(this.scene, cams[face]);
        n++;
        if (n % 4 === 0) { onProgress(n / total); r.getContext().flush(); await new Promise(res => setTimeout(res, 0)); }
      }
    }
    rt.scissorTest = false;
    r.setRenderTarget(null);
    r.autoClear = prevAuto; r.xr.enabled = prevXR;
    onProgress(1);
    return rt.texture;
  }
}
