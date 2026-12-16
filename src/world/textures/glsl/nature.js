// Vegetation and ground.

// Scatter of ovate leaves on a periodic grid (3x3 neighborhood, nPer leaves per cell, z-ordered).
// Returns x coverage, y top-leaf z, z |y|/halfwidth, w x along leaf (-1 base .. 1 tip).
// lr = random values of the top leaf, tilt = slope term (meters) of the top leaf.
const LEAF_SCATTER = /* glsl */`
vec4 leafScatter(vec2 uv, float cellM, float lenMin, float lenMax, float wr, float salt, int nPer, out vec4 lr, out float tilt) {
  vec2 per = cellsFor(vec2(cellM));
  vec2 p = uv * per;
  vec2 i = floor(p), f = p - i;
  vec2 cm = uTile / per;
  float bestZ = -1.0;
  vec4 res = vec4(0.0, 0.0, 1.0, 0.0);
  lr = vec4(0.0); tilt = 0.0;
  for (int y = -1; y <= 1 + uZ; y++)
  for (int x = -1; x <= 1 + uZ; x++)
  for (int k = 0; k < nPer + uZ; k++) {
    vec2 g = vec2(float(x), float(y));
    float sk = salt + float(k) * 5.0;
    vec2 h1 = hcell(i + g, per, sk);
    vec2 h2 = hcell(i + g, per, sk + 1.0);
    vec2 h3 = hcell(i + g, per, sk + 2.0);
    vec2 d = (f - g - h1) * cm;
    float ang = h2.x * TAU;
    vec2 dir = vec2(cos(ang), sin(ang));
    float L = mix(lenMin, lenMax, h2.y) * 0.5;
    float xl = dot(d, dir) / L;
    float yl = dot(d, vec2(-dir.y, dir.x)) / L;
    float hw = wr * pow(max(0.0, 1.0 - xl * xl), 0.6) * (1.0 - 0.22 * xl);
    float edgeM = (hw - abs(yl)) * L;
    bool leaf = abs(xl) < 1.0 && edgeM > 0.0;
    bool pet = xl < -0.95 && xl > -1.3 && abs(yl) < 0.03;
    if ((leaf || pet) && h3.x > bestZ) {
      bestZ = h3.x;
      res = vec4(leaf ? smoothstep(0.0, 0.0012, edgeM) : 1.0, h3.x, leaf ? abs(yl) / max(hw, 1e-3) : 0.0, xl);
      lr = vec4(h3.y, hcell(i + g, per, sk + 3.0), pet ? 1.0 : 0.0);
      float ta = h3.y * TAU;
      tilt = dot(d, vec2(cos(ta), sin(ta))) * 0.35 * h2.y;
    }
  }
  return res;
}
`;

// Broadleaf cluster card (alpha). Albedo is a near-white MULTIPLIER (material color = leaf color). Tile 0.5 m.
export const LEAVES = LEAF_SCATTER + /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  vec4 lr; float tilt;
  vec4 L = leafScatter(uv, 0.065, 0.05, 0.085, 0.42, 1.0, 3, lr, tilt);
  float cov = L.x;
  float edge = L.z;
  float xl = L.w;
  float lum = mix(0.62, 1.0, lr.x);
  vec3 hue = mix(vec3(0.86, 0.95, 1.0), vec3(1.0, 0.96, 0.62), smoothstep(0.55, 1.0, lr.y));
  vec3 col = hue * lum;
  float midrib = 1.0 - smoothstep(0.03, 0.09, edge);
  float vein = 1.0 - smoothstep(0.0, 0.08, abs(fract((xl * 0.5 + edge * 0.35) * 5.0) - 0.5));
  col *= 1.0 + midrib * 0.22 + vein * 0.06 * (1.0 - midrib);
  col *= 0.82 + 0.18 * (1.0 - edge * edge);
  col *= mix(0.8, 1.0, smoothstep(-1.0, -0.4, xl));
  float spot = step(0.9, lr.z) * (1.0 - smoothstep(0.1, 0.3, length(vec2(xl - 0.3, edge * 0.5))));
  col = mix(col, vec3(0.75, 0.55, 0.3), spot * 0.6);
  if (lr.w > 0.5) col = vec3(0.55, 0.45, 0.32);
  col = mix(vec3(0.78, 0.84, 0.72), col, step(0.001, cov));
  s.col = col;
  s.a = cov;
  s.h = L.y * 0.012 + (1.0 - edge) * 0.0015 + tilt;
  s.r = mix(0.42, 0.62, lr.y) + edge * 0.05;
  s.ao = mix(0.55, 1.0, L.y);
}
`;

// Pine needle tufts (alpha), full-color albedo. Tile 0.4 m.
export const PINE = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  vec2 per = cellsFor(vec2(0.11));
  vec2 p = uv * per;
  vec2 i = floor(p), f = p - i;
  vec2 cm = uTile / per;
  float bestZ = -1.0;
  float cov = 0.0, rr = 0.0, zz = 0.0, rnd = 0.0, twig = 0.0;
  const float NN = 72.0;
  for (int y = -1; y <= 1 + uZ; y++)
  for (int x = -1; x <= 1 + uZ; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 h1 = hcell(i + g, per, 1.0);
    vec2 h2 = hcell(i + g, per, 2.0);
    vec2 d = (f - g - (0.2 + 0.6 * h1)) * cm;
    float r = length(d);
    if (r > 0.13) continue;
    float th = atan(d.y, d.x) / TAU * NN;
    float k0 = floor(th);
    for (int j = -1; j <= 2 + uZ; j++) {
      float kk = mod(k0 + float(j), NN);
      vec2 hn = hc(uvec2(uint(kk), uint(h2.x * 1000.0)), 7.0);
      float thk = (kk + hn.x * 0.8) / NN * TAU;
      float Lk = mix(0.065, 0.115, hn.y);
      float dth = atan(sin(atan(d.y, d.x) - thk), cos(atan(d.y, d.x) - thk));
      float perp = abs(r * sin(dth));
      float w = 0.0024 * (1.0 - 0.45 * r / Lk);
      float along = r * cos(dth);
      if (along > 0.004 && along < Lk && perp < w) {
        float z = h2.y + (1.0 - along / Lk) * 0.05 + hn.x * 0.02;
        if (z > bestZ) { bestZ = z; cov = smoothstep(w, w * 0.5, perp); rr = along / Lk; zz = h2.y; rnd = hn.y; }
      }
    }
    if (r < 0.006 && h2.y + 0.1 > bestZ) { bestZ = h2.y + 0.1; cov = 1.0; twig = 1.0; zz = h2.y; }
  }
  vec3 green = mix(vec3(0.13, 0.2, 0.1), vec3(0.2, 0.28, 0.12), rnd);
  vec3 col = mix(green * 0.7, mix(green, vec3(0.32, 0.38, 0.17), 0.5), smoothstep(0.3, 1.0, rr));
  col = mix(col, vec3(0.3, 0.22, 0.15), twig);
  col = mix(vec3(0.15, 0.21, 0.11), col, step(0.001, cov));
  s.col = col; s.a = cov;
  s.h = zz * 0.02 + (1.0 - rr) * 0.004;
  s.r = 0.55 + rnd * 0.1;
  s.ao = mix(0.5, 1.0, zz) * mix(0.75, 1.0, rr);
}
`;

// Dense clipped hedge (opaque): small layered leaves over a dark interior. Full-color albedo. Tile 0.5 m.
export const HEDGE = LEAF_SCATTER + /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.15), 3, 1.0); q(1, vec2(0.04), 3, 2.0);
  run(uv, 0, 2);
  vec4 lr; float tilt;
  vec4 L = leafScatter(uv, 0.036, 0.028, 0.048, 0.45, 3.0, 4, lr, tilt);
  float cov = L.x;
  vec3 leaf = mix(vec3(0.13, 0.22, 0.08), vec3(0.24, 0.34, 0.12), lr.x);
  float young = smoothstep(0.82, 0.97, lr.y) * smoothstep(-0.2, 0.4, nb[0]);
  leaf = mix(leaf, lr.z > 0.5 ? vec3(0.45, 0.2, 0.12) : vec3(0.42, 0.48, 0.16), young);
  leaf *= 1.0 + (1.0 - smoothstep(0.03, 0.1, L.z)) * 0.15;
  leaf *= mix(0.7, 1.05, L.y) * (1.0 + nb[1] * 0.1);
  vec3 bg = vec3(0.05, 0.07, 0.035);
  s.col = mix(bg, leaf, cov);
  s.h = mix(-0.03, L.y * 0.02 + tilt, cov);
  s.r = mix(0.9, mix(0.45, 0.62, lr.y), cov);
  s.ao = mix(0.15, mix(0.6, 1.0, L.y), cov);
}
`;

// Furrowed deciduous bark with lichen. Tile 0.6 x 1.2 m (u around trunk, v up).
export const BARK = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.05, 0.3), 4, 1.0); q(1, vec2(0.02, 0.1), 3, 2.0); q(2, vec2(0.006, 0.03), 3, 3.0);
  q(3, vec2(0.12), 3, 4.0); q(4, vec2(0.25), 3, 5.0); q(5, vec2(0.004), 2, 6.0); q(6, vec2(0.2, 0.5), 3, 7.0);
  run(uv, 0, 7);
  float a = abs(nb[0]);
  float furrow = 1.0 - smoothstep(0.02, 0.22, a);
  float plate = smoothstep(0.05, 0.4, a);
  float h = plate * 0.01 + abs(nb[1]) * 0.003 + nb[2] * 0.001 + nb[5] * 0.0003;
  vec3 col = mix(vec3(0.13, 0.1, 0.08), uC0 * 1.2, plate);
  col *= 1.0 + nb[4] * 0.06 + nb[2] * 0.1;
  float lich = smoothstep(0.35, 0.7, nb[3] + nb[2] * 0.4) * plate;
  col = mix(col, vec3(0.5, 0.53, 0.46), lich * 0.35);
  float moss = smoothstep(0.4, 0.8, nb[6] * 0.6 + (1.0 - ls(0.0, 0.5, m.y)) * 0.6) * (1.0 - plate * 0.5);
  col = mix(col, vec3(0.2, 0.25, 0.1), moss * 0.5);
  s.col = col; s.h = h;
  s.r = 0.88 - furrow * 0.05 + lich * 0.05;
  s.ao = 1.0 - furrow * 0.6;
}
`;

// Japanese black pine bark: irregular plates with deep reddish fissures. Tile 0.6 x 1.2 m.
export const BARK_PINE = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.05), 3, 1.0); q(1, vec2(0.05), 3, 2.0); q(2, vec2(0.008), 3, 3.0); q(3, vec2(0.2), 3, 4.0);
  run(uv, 0, 4);
  vec2 per = cellsFor(vec2(0.065, 0.13));
  vec3 e = voroEdge(uv * per + vec2(nb[0], nb[1]) * 0.25, per, 0.85, 1.0);
  float fiss = 1.0 - smoothstep(0.03, 0.11, e.x);
  float plate = smoothstep(0.04, 0.2, e.x);
  vec2 per2 = cellsFor(vec2(0.025, 0.04));
  vec3 e2 = voroEdge(uv * per2 + vec2(nb[1], nb[0]) * 0.3, per2, 0.9, 5.0);
  float flake = smoothstep(0.02, 0.1, e2.x);
  float h = plate * (0.008 + (e.y - 0.5) * 0.004) + flake * plate * 0.0015 + nb[2] * 0.0005 - fiss * 0.006;
  vec3 plateC = mix(vec3(0.27, 0.23, 0.2), vec3(0.4, 0.34, 0.29), e.z) * (1.0 + nb[3] * 0.12);
  vec3 freshC = vec3(0.48, 0.27, 0.17);
  vec3 col = mix(plateC, freshC, (1.0 - flake) * plate * 0.55 * smoothstep(0.3, 0.9, e2.y));
  col = mix(col, vec3(0.2, 0.1, 0.06), fiss);
  col *= 1.0 + nb[2] * 0.1;
  s.col = col; s.h = h; s.r = 0.86 + nb[2] * 0.05; s.ao = 1.0 - fiss * 0.65;
}
`;

// Grass ground cover seen from above (blades in mixed directions, dead straw, dark gaps). Tile 0.75 m.
export const GRASS = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.2), 3, 1.0); q(1, vec2(0.08), 3, 2.0); q(2, vec2(0.4), 3, 3.0);
  run(uv, 0, 3);
  vec2 per = cellsFor(vec2(0.03));
  vec2 p = uv * per;
  vec2 i = floor(p), f = p - i;
  vec2 cm = uTile / per;
  float bestZ = -1.0, cov = 0.0, tt = 0.0, rnd = 0.0, zz = 0.0;
  for (int y = -1; y <= 1 + uZ; y++)
  for (int x = -1; x <= 1 + uZ; x++)
  for (int k = 0; k < 8 + uZ; k++) {
    vec2 g = vec2(float(x), float(y));
    float sk = 10.0 + float(k) * 4.0;
    vec2 h1 = hcell(i + g, per, sk);
    vec2 h2 = hcell(i + g, per, sk + 1.0);
    vec2 h3 = hcell(i + g, per, sk + 2.0);
    vec2 root = (g + h1) * cm;
    float ang = 1.1 + nb[2] * 1.5 + (h2.x - 0.5) * 2.6;
    float len = mix(0.4, 1.0, h2.y) * cm.x;
    vec2 tip = root + vec2(cos(ang), sin(ang)) * len;
    vec2 pp = f * cm;
    vec2 pa = pp - root, ba = tip - root;
    float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    float dd = length(pa - ba * t);
    float w = mix(0.002, 0.0034, h3.y) * (1.0 - 0.65 * t);
    if (dd < w && h3.x > bestZ) { bestZ = h3.x; cov = smoothstep(w, w * 0.4, dd); tt = t; rnd = h3.y; zz = h3.x; }
  }
  float dead = step(0.82, fract(rnd * 7.31));
  vec3 g1 = mix(vec3(0.22, 0.33, 0.09), vec3(0.4, 0.5, 0.16), rnd) * (1.0 + nb[0] * 0.2);
  g1 = mix(g1, vec3(0.45, 0.4, 0.25), dead);
  g1 *= mix(0.7, 1.05, zz) * mix(0.85, 1.1, tt);
  vec3 bg = mix(vec3(0.16, 0.14, 0.08), vec3(0.2, 0.23, 0.1), sat(0.5 + nb[1]));
  s.col = mix(bg, g1, cov);
  s.h = mix(-0.01, zz * 0.01 + tt * 0.002, cov);
  s.r = mix(0.9, 0.62, cov);
  s.ao = mix(0.3, mix(0.65, 1.0, zz), cov);
}
`;

// Moss carpet: cushions + fine fuzz. Tile 0.8 m.
export const MOSS = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.003), 2, 1.0); q(1, vec2(0.2), 3, 2.0); q(2, vec2(0.05), 3, 3.0); q(3, vec2(0.0015), 2, 4.0);
  run(uv, 0, 4);
  vec2 per = cellsFor(vec2(0.035));
  vec2 nr, nc;
  vec4 v = voro(uv * per + vec2(nb[2]) * 0.3, per, 0.9, 1.0, nr, nc);
  float dome = smoothstep(0.95, 0.15, v.x);
  float crev = (1.0 - smoothstep(0.0, 0.1, v.y - v.x)) * 0.6;
  float h = dome * 0.005 + nb[0] * 0.0012 + nb[3] * 0.0006;
  vec3 col = mix(uC0 * 0.85, uC0 * 1.2, dome);
  col = mix(col, vec3(0.45, 0.46, 0.18), smoothstep(0.2, 0.7, nb[1]) * 0.5);
  col = mix(col, vec3(0.3, 0.24, 0.13), smoothstep(0.4, 0.8, -nb[1]) * 0.4);
  col *= 1.0 + nb[3] * 0.25 + nb[0] * 0.15;
  col = mix(col, vec3(0.12, 0.11, 0.06), crev * 0.5);
  s.col = col; s.h = h; s.r = 0.72 + nb[3] * 0.06; s.ao = 1.0 - crev * 0.5;
}
`;

// Gravel: two layers of rounded stones with dark gaps. Tile 1 m.
export const GRAVEL = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.003), 2, 1.0); q(1, vec2(0.3), 3, 2.0); q(2, vec2(0.04), 2, 3.0);
  run(uv, 0, 3);
  vec2 per = cellsFor(vec2(0.026));
  vec3 e = voroEdge(uv * per, per, 0.95, 1.0);
  vec2 per2 = cellsFor(vec2(0.011));
  vec3 e2 = voroEdge(uv * per2, per2, 0.95, 4.0);
  float big = smoothstep(0.05, 0.1, e.x);
  float bigH = sqrt(sat(e.x / 0.38)) * mix(0.008, 0.014, e.y);
  float smallH = sqrt(sat(e2.x / 0.38)) * 0.005 * smoothstep(0.05, 0.1, e2.x);
  float h = max(bigH * big, smallH);
  bool isBig = bigH * big >= smallH;
  vec2 id = isBig ? e.yz : e2.yz;
  float t = id.x;
  vec3 c = t < 0.35 ? vec3(0.52, 0.51, 0.49) : (t < 0.6 ? vec3(0.33, 0.33, 0.34) : (t < 0.8 ? vec3(0.5, 0.43, 0.35) : vec3(0.68, 0.67, 0.64)));
  c *= 0.85 + 0.3 * id.y;
  c *= 1.0 + nb[0] * 0.12;
  float gap = 1.0 - smoothstep(0.0, 0.004, h);
  vec3 col = mix(c, vec3(0.09, 0.08, 0.07), gap);
  col *= 1.0 + nb[1] * 0.06;
  s.col = col; s.h = h;
  s.r = mix(0.5 + nb[0] * 0.06 + (1.0 - id.y) * 0.1, 0.92, gap);
  s.ao = mix(1.0, 0.35, gap);
}
`;

// Garden soil: clumps, pebbles, organic litter, wet patches. Tile 1 m. Also used (darker) for pot soil.
export const SOIL = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.004), 2, 1.0); q(1, vec2(0.3), 3, 2.0); q(2, vec2(0.05), 3, 3.0); q(3, vec2(0.012), 2, 4.0);
  q(4, vec2(0.5), 3, 5.0);
  run(uv, 0, 5);
  vec2 per = cellsFor(vec2(0.02));
  vec2 nr, nc;
  vec4 v = voro(uv * per, per, 0.9, 1.0, nr, nc);
  float clump = sat(1.0 - v.x * 1.2);
  float peb = step(v.z, 0.06) * (1.0 - smoothstep(0.18, 0.28, v.x));
  float litter = step(0.94, v.w) * (1.0 - smoothstep(0.2, 0.32, v.x)) * (1.0 - peb);
  float h = clump * 0.004 + nb[0] * 0.0008 + nb[2] * 0.003 + peb * 0.004;
  vec3 col = uC0 * (0.85 + 0.3 * clump) * (1.0 + nb[1] * 0.12 + nb[3] * 0.1);
  col = mix(col, vec3(0.5, 0.47, 0.42), peb);
  col = mix(col, vec3(0.32, 0.22, 0.12), litter * 0.8);
  float wet = smoothstep(0.1, 0.6, nb[4]);
  col *= 1.0 - wet * 0.2;
  s.col = col; s.h = h;
  s.r = mix(0.95, 0.45, wet * (1.0 - clump * 0.5)) - peb * 0.2;
  s.ao = 1.0 - (1.0 - clump) * 0.3;
}
`;

// Terracotta pot: fired clay variation, white mineral crust, algae at the base. Tile 0.8 m.
export const TERRACOTTA = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.003), 2, 1.0); q(1, vec2(0.12), 4, 2.0); q(2, vec2(0.3), 3, 3.0); q(3, vec2(0.03), 3, 4.0);
  q(4, vec2(0.015, 0.15), 2, 5.0);
  run(uv, 0, 5);
  vec3 col = uC0 * (1.0 + nb[2] * 0.08 + nb[0] * 0.06 + nb[3] * 0.05);
  float low = 1.0 - ls(0.0, 0.14, m.y);
  float crust = smoothstep(0.45, 0.85, nb[1] * 0.7 + low * 0.7 + nb[3] * 0.2);
  col = mix(col, vec3(0.8, 0.77, 0.71) * (1.0 + nb[0] * 0.05), crust * 0.6);
  float algae = (1.0 - smoothstep(0.0, max(0.02, 0.05 + 0.03 * nb[2]), m.y));
  col = mix(col, vec3(0.13, 0.15, 0.09), algae * 0.75);
  float st = smoothstep(0.2, 0.7, nb[4]);
  col *= 1.0 - st * 0.12;
  s.col = col; s.h = nb[0] * 0.0003 + crust * 0.0004 + nb[3] * 0.0004;
  s.r = 0.88 + crust * 0.07 - algae * 0.2; s.ao = 1.0;
}
`;
