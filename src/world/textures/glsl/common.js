// Shared GLSL (ES 3.00) for all bake shaders. Everything here is TILEABLE: noise lattices wrap
// with an integer period per tile, so a baked texture repeats seamlessly.
//
// Conventions inside surf(uv, m, s):
//   uv  = 0..1 across the tile, m = uv * uTile = position in METERS inside the tile (v = up).
//   s.col albedo in sRGB (converted to linear on output), s.a alpha, s.r roughness, s.m metalness,
//   s.ao ambient occlusion, s.h height in METERS (used for the normal map), s.e emissive (sRGB),
//   s.x auxiliary 0..1 value (e.g. normalized height for the asphalt heightMap).
// uZ is always 0 at runtime; it is added to loop bounds so the shader compiler cannot unroll the
// loops (keeps compile time of ~40 programs low on ANGLE/D3D).
export const COMMON = /* glsl */`
precision highp float;
precision highp int;
in vec2 vUv;
out highp vec4 outColor;
uniform vec2 uTile;
uniform float uSeed;
uniform int uOut;
uniform int uVar;
uniform int uZ;
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec4 uP;
#define PI 3.14159265359
#define TAU 6.28318530718

struct S { vec3 col; float a; float r; float m; float ao; float h; vec3 e; float x; };

float sat(float x) { return clamp(x, 0.0, 1.0); }
vec3 sat3(vec3 x) { return clamp(x, 0.0, 1.0); }
float ls(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 toLin(vec3 c) { c = sat3(c); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }

uvec2 pcg2d(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v = v ^ (v >> 16u);
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v = v ^ (v >> 16u);
  return v;
}
vec2 hc(uvec2 c, float salt) {
  uint s = uint(salt) * 7919u + uint(uSeed) * 104729u;
  return vec2(pcg2d(c + uvec2(s, s * 31u + 17u))) * (1.0 / 4294967296.0);
}
// integer cell -> wrapped cell index (exact integer math, so periodicity is exact)
uvec2 wrapc(vec2 i, vec2 per) {
  ivec2 pp = max(ivec2(per + 0.5), ivec2(1));
  ivec2 ii = ivec2(floor(i + 0.5)) + pp * 4096;
  return uvec2(ii % pp);
}
vec2 hcell(vec2 i, vec2 per, float salt) { return hc(wrapc(i, per), salt); }

// periodic gradient noise, ~[-1,1]
float gnoise(vec2 p, vec2 per, float salt) {
  vec2 i = floor(p), f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a0 = hcell(i, per, salt).x * TAU;
  float a1 = hcell(i + vec2(1.0, 0.0), per, salt).x * TAU;
  float a2 = hcell(i + vec2(0.0, 1.0), per, salt).x * TAU;
  float a3 = hcell(i + vec2(1.0, 1.0), per, salt).x * TAU;
  float v0 = dot(vec2(cos(a0), sin(a0)), f);
  float v1 = dot(vec2(cos(a1), sin(a1)), f - vec2(1.0, 0.0));
  float v2 = dot(vec2(cos(a2), sin(a2)), f - vec2(0.0, 1.0));
  float v3 = dot(vec2(cos(a3), sin(a3)), f - vec2(1.0, 1.0));
  return 1.6 * mix(mix(v0, v1, u.x), mix(v2, v3, u.x), u.y);
}
float fbm(vec2 p, vec2 per, int oct, float salt) {
  float s = 0.0, a = 1.0, w = 0.0;
  for (int k = 0; k < 8; k++) {
    if (k >= oct + uZ) break;
    s += a * gnoise(p, per, salt + float(k) * 17.0);
    w += a * a; p *= 2.0; per *= 2.0; a *= 0.5;
  }
  return s / sqrt(w);
}
// number of lattice cells across the tile for a feature size in meters (integer => tileable)
vec2 cellsFor(vec2 cellM) { return max(vec2(1.0), floor(uTile / cellM + 0.5)); }
float nz(vec2 uv, vec2 cellM, float salt) { vec2 per = cellsFor(cellM); return gnoise(uv * per, per, salt); }
float fb(vec2 uv, vec2 cellM, int oct, float salt) { vec2 per = cellsFor(cellM); return fbm(uv * per, per, oct, salt); }
float fb1(vec2 uv, float cellM, int oct, float salt) { return fb(uv, vec2(cellM), oct, salt); }

// periodic voronoi. p in cell units. returns (F1, F2, id.x, id.y); nr = vector to nearest point, nc = its cell
vec4 voro(vec2 p, vec2 per, float jit, float salt, out vec2 nr, out vec2 nc) {
  vec2 i = floor(p), f = p - i;
  float d1 = 1e9, d2 = 1e9; vec2 id = vec2(0.0);
  nr = vec2(0.0); nc = vec2(0.0);
  for (int y = -1; y <= 1 + uZ; y++)
  for (int x = -1; x <= 1 + uZ; x++) {
    vec2 g = vec2(float(x), float(y));
    uvec2 c = wrapc(i + g, per);
    vec2 h = hc(c, salt);
    vec2 r = g + 0.5 + jit * (h - 0.5) - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; nr = r; nc = vec2(c); id = hc(c, salt + 1.0); }
    else if (d < d2) { d2 = d; }
  }
  return vec4(sqrt(d1), sqrt(d2), id);
}
// exact distance to the voronoi cell border (cell units) + nearest cell id in .yz
vec3 voroEdge(vec2 p, vec2 per, float jit, float salt) {
  vec2 i = floor(p), f = p - i;
  vec2 mr = vec2(0.0), mg = vec2(0.0); float md = 1e9;
  for (int y = -1; y <= 1 + uZ; y++)
  for (int x = -1; x <= 1 + uZ; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 h = hc(wrapc(i + g, per), salt);
    vec2 r = g + 0.5 + jit * (h - 0.5) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  vec2 id = hc(wrapc(i + mg, per), salt + 1.0);
  md = 1e9;
  for (int y = -2; y <= 2 + uZ; y++)
  for (int x = -2; x <= 2 + uZ; x++) {
    vec2 g = mg + vec2(float(x), float(y));
    vec2 h = hc(wrapc(i + g, per), salt);
    vec2 r = g + 0.5 + jit * (h - 0.5) - f;
    vec2 dr = r - mr;
    if (dot(dr, dr) > 1e-6) md = min(md, dot(0.5 * (mr + r), normalize(dr)));
  }
  return vec3(md, id);
}
float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
// ---- Batched fBm -------------------------------------------------------------------------
// ANGLE/D3D inlines every function call site, so each fbm() call costs ~25 ms of shader compile.
// Instead, materials enqueue requests with q()/qo()/qm() and evaluate them all with ONE call
// site: run(uv, first, end) -> results in nb[j] (~[-1,1], sd ~0.4).
#define NQ 32
vec4 QP[NQ];
vec4 QM[NQ];
float nb[NQ];
void q(int j, vec2 cellM, int oct, float salt) { QP[j] = vec4(cellM, float(oct), salt); QM[j] = vec4(1.0, 1.0, 0.0, 0.0); }
void qo(int j, vec2 cellM, int oct, float salt, vec2 uvOff) { QP[j] = vec4(cellM, float(oct), salt); QM[j] = vec4(1.0, 1.0, uvOff); }
void qm(int j, vec2 cellM, int oct, float salt, vec4 mulOff) { QP[j] = vec4(cellM, float(oct), salt); QM[j] = mulOff; }
void run(vec2 uv, int a, int b) {
  for (int j = a; j < b + uZ; j++) {
    vec2 per = cellsFor(QP[j].xy);
    nb[j] = fbm((uv * QM[j].xy + QM[j].zw) * per, per, int(QP[j].z + 0.5), QP[j].w);
  }
}
// Vertical rain streaks / dirt runs hanging from the TOP of the tile (v = up).
// qStreak enqueues 3 requests (j, j+1, j+2); after run(), rainS() combines them.
// density shifts coverage (-0.5 sparse .. +0.3 heavy). Lengths in meters.
void qStreak(int j, float salt, float fineW) {
  q(j, vec2(fineW, 1.4), 3, salt);
  q(j + 1, vec2(0.2, 3.5), 2, salt + 7.0);
  qm(j + 2, vec2(0.07, 1000.0), 2, salt + 13.0, vec4(1.0, 0.0, 0.0, 0.0));
}
float rainS(int j, vec2 m, float density, float lenMin, float lenMax) {
  float L = mix(lenMin, lenMax, sat(0.5 + 0.9 * nb[j + 2]));
  float dist = uTile.y - m.y;
  float env = 1.0 - smoothstep(L * 0.45, L, dist);
  return sat((nb[j] * 0.9 + nb[j + 1] * 0.7 + density) * 2.2) * env;
}
// Streaks that START at random heights (sills, fittings, cracks) - nb[j+2] picks start and length per column.
float rainS2(int j, vec2 m, float density, float sMin, float sMax, float lenMin, float lenMax) {
  float r = sat(0.5 + 0.9 * nb[j + 2]);
  float S = mix(sMin, sMax, r);
  float L = mix(lenMin, lenMax, fract(r * 7.31));
  float d = S - m.y;
  float env = smoothstep(-0.03, 0.02, d) * (1.0 - smoothstep(L * 0.4, L, d));
  return sat((nb[j] * 0.9 + nb[j + 1] * 0.7 + density) * 2.2) * env;
}
vec3 rustCol(float n) {
  vec3 col = mix(vec3(0.15, 0.085, 0.055), vec3(0.34, 0.18, 0.09), sat(0.5 + n * 1.4));
  return mix(col, vec3(0.47, 0.29, 0.15), sat(n * 1.8 - 0.45));
}
`;

export const MAIN = /* glsl */`
void main() {
  S s;
  s.col = vec3(0.5); s.a = 1.0; s.r = 0.8; s.m = 0.0; s.ao = 1.0; s.h = 0.0; s.e = vec3(1.0); s.x = 0.0;
  surf(vUv, vUv * uTile, s);
  if (uOut == 0) outColor = vec4(toLin(s.col), sat(s.a));
  else if (uOut == 1) outColor = vec4(sat(s.ao), clamp(s.r, 0.02, 1.0), sat(s.m), 1.0);
  else if (uOut == 2) outColor = vec4(s.h, 0.0, 0.0, 1.0);
  else if (uOut == 3) outColor = vec4(toLin(s.e), 1.0);
  else outColor = vec4(sat(s.x), sat(s.a), 0.0, 1.0);
}
`;

// height (meters, half-float scratch) -> tangent-space normal (OpenGL convention, +Y = +v)
export const NORMAL_FRAG = /* glsl */`
precision highp float;
in vec2 vUv;
out highp vec4 outColor;
uniform sampler2D uH;
uniform vec2 uTexel;
uniform vec2 uMPT;
uniform float uStr;
float H(vec2 o) { return texture(uH, vUv + o * uTexel).r; }
void main() {
  float tl = H(vec2(-1.0, 1.0)), t = H(vec2(0.0, 1.0)), tr = H(vec2(1.0, 1.0));
  float l = H(vec2(-1.0, 0.0)), r = H(vec2(1.0, 0.0));
  float bl = H(vec2(-1.0, -1.0)), b = H(vec2(0.0, -1.0)), br = H(vec2(1.0, -1.0));
  float dx = ((tr + 2.0 * r + br) - (tl + 2.0 * l + bl)) / (8.0 * uMPT.x);
  float dy = ((tl + 2.0 * t + tr) - (bl + 2.0 * b + br)) / (8.0 * uMPT.y);
  vec3 n = normalize(vec3(-dx * uStr, -dy * uStr, 1.0));
  outColor = vec4(n * 0.5 + 0.5, 1.0);
}
`;

export const VERT = /* glsl */`
precision highp float;
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
