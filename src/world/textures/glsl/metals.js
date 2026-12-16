// Metal surfaces.

// Galvanized steel grating over the U-channel: bearing bars along v (31.25 mm pitch), twisted cross
// bars every 0.1 m, dark wet channel visible in the gaps. Tile 0.5 x 0.5 m.
export const GRATING = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.05), 3, 1.0); q(1, vec2(0.01), 2, 2.0); q(2, vec2(0.12), 3, 3.0); q(3, vec2(0.004), 2, 4.0);
  run(uv, 0, 4);
  float pitch = uTile.x / 16.0;
  float bu = mod(m.x, pitch);
  float bdist = min(bu, pitch - bu);
  float bar = 1.0 - smoothstep(0.0024, 0.0032, bdist);
  float cp = 0.1;
  float cvv = mod(m.y, cp);
  float cdist = min(cvv, cp - cvv);
  float cross_ = 1.0 - smoothstep(0.003, 0.0038, cdist);
  float twist = sin((m.x + m.y * 0.6) * TAU / 0.009) * 0.5 + 0.5;
  float h = mix(-0.035, 0.0, bar);
  h = max(h, cross_ * (-0.0025 + twist * 0.0007) - (1.0 - cross_) * 0.035);
  h -= (1.0 - smoothstep(0.0, 0.0032, bdist)) * 0.0004;
  float solid = max(bar, cross_);
  float rust = smoothstep(0.25, 0.65, nb[0] + nb[1] * 0.3 + (1.0 - bar) * 0.2);
  vec3 galv = vec3(0.45, 0.46, 0.45) * (1.0 + nb[3] * 0.08 + nb[2] * 0.08);
  vec3 col = mix(galv, rustCol(nb[1]), rust * 0.85);
  col *= 1.0 - smoothstep(0.2, 0.7, nb[2]) * 0.25;
  vec3 gapC = vec3(0.03, 0.03, 0.028);
  col = mix(gapC, col, solid);
  float r = mix(0.28, mix(0.5, 0.85, rust), solid);
  s.col = col; s.h = h; s.r = r; s.m = solid * mix(0.75, 0.05, rust); s.ao = mix(0.15, 1.0, solid);
}
`;

// Cast-iron manhole lid (Japanese style): hex studs, lettering ring, emblem, worn shiny tops. Tile 0.6 m.
export const MANHOLE = /* glsl */`
vec4 hexGrid(vec2 p) {
  const vec2 sq = vec2(1.0, 1.7320508);
  vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / sq.xyxy) + 0.5;
  vec4 hh = vec4(p - hC.xy * sq, p - (hC.zw + 0.5) * sq);
  return dot(hh.xy, hh.xy) < dot(hh.zw, hh.zw) ? vec4(hh.xy, hC.xy) : vec4(hh.zw, hC.zw + 9.43);
}
float hexDist(vec2 p) { p = abs(p); return max(dot(p, vec2(0.5, 0.8660254)), p.x); }
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.05), 3, 1.0); q(1, vec2(0.1), 3, 2.0); q(2, vec2(0.003), 2, 3.0); q(3, vec2(0.15), 3, 4.0);
  run(uv, 0, 4);
  vec2 c = m - uTile * 0.5;
  float r = length(c);
  float ang = atan(c.y, c.x);
  float raised = 0.0;
  // hex studs
  vec4 hg = hexGrid(c / 0.028);
  float hd = hexDist(hg.xy);
  float stud = 1.0 - smoothstep(0.36, 0.42, hd);
  // lettering ring (pseudo characters)
  float slots = 44.0;
  float a01 = (ang / TAU + 0.5) * slots;
  float si = floor(a01);
  float sf = fract(a01);
  float rr = (r - 0.2) / 0.032;
  float row = floor(rr * 4.0);
  float rf = fract(rr * 4.0);
  vec2 ch = hc(uvec2(uint(si), uint(max(row, 0.0))), 21.0);
  float letter = step(0.42, ch.x) * step(0.15, sf) * step(sf, 0.85) * step(0.12, rf) * step(rf, 0.88);
  float petal = smoothstep(0.1, 0.5, cos(8.0 * ang)) * step(0.022, r) * step(r, 0.068);
  if (r < 0.015) raised = 1.0;
  else if (r < 0.072) raised = petal;
  else if (r < 0.085) raised = 1.0;
  else if (r < 0.095) raised = 0.0;
  else if (r < 0.195) raised = stud;
  else if (r < 0.2) raised = 1.0;
  else if (r < 0.232) raised = letter;
  else if (r < 0.237) raised = 1.0;
  else if (r < 0.262) raised = stud;
  else if (r < 0.27) raised = 1.0;
  else if (r < 0.276) raised = -1.0;
  else if (r < 0.3) raised = 1.0;
  else raised = 0.6;
  float gap = raised < -0.5 ? 1.0 : 0.0;
  raised = max(raised, 0.0);
  float h = raised * 0.004 - gap * 0.02 + nb[2] * 0.0001;
  float wear = raised * smoothstep(-0.3, 0.5, nb[3]);
  float rust = (1.0 - raised) * smoothstep(-0.2, 0.5, nb[0]) + gap;
  vec3 iron = vec3(0.3, 0.3, 0.29) * (1.0 + nb[2] * 0.1);
  vec3 col = mix(iron, vec3(0.45, 0.45, 0.43), wear);
  col = mix(col, mix(vec3(0.17, 0.12, 0.09), rustCol(nb[0]), 0.5), sat(rust) * 0.85);
  col *= 1.0 - smoothstep(0.3, 0.8, nb[1]) * (1.0 - raised) * 0.3;
  col = mix(col, vec3(0.02), gap);
  s.col = col; s.h = h;
  s.r = mix(mix(0.6, 0.3, wear), 0.85, sat(rust));
  s.m = mix(mix(0.6, 0.85, wear), 0.1, sat(rust));
  s.ao = 1.0 - (1.0 - raised) * 0.35 - gap * 0.5;
}
`;

// Hot-dip galvanized steel with spangle. Tile 0.6 m.
export const GALV = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.12), 4, 1.0); q(1, vec2(0.02, 0.3), 2, 2.0); q(2, vec2(0.3), 3, 3.0); q(3, vec2(0.004), 2, 4.0);
  run(uv, 0, 4);
  vec2 per = cellsFor(vec2(0.022));
  vec2 nr, nc;
  vec4 v = voro(uv * per, per, 1.0, 1.0, nr, nc);
  float ang = v.z * PI;
  vec2 dir = vec2(cos(ang), sin(ang));
  float feather = sin(dot(nr, dir) * 55.0 + v.w * 10.0) * 0.5 + 0.5;
  float b = mix(0.63, 0.72, v.w) * (0.97 + 0.03 * feather);
  float edge = smoothstep(0.0, 0.04, v.y - v.x);
  vec3 col = vec3(b) * vec3(0.95, 0.97, 1.0) * (1.0 + nb[3] * 0.03);
  col *= mix(0.95, 1.0, edge);
  float wr = smoothstep(0.4, 0.75, nb[0]);
  col = mix(col, vec3(0.78, 0.78, 0.75), wr * 0.7);
  float st = smoothstep(0.1, 0.6, nb[1]) * 0.5 + smoothstep(0.3, 0.8, nb[2]) * 0.5;
  col *= 1.0 - st * 0.25;
  s.col = col;
  s.r = mix(mix(0.25, 0.48, v.z) + feather * 0.04, 0.8, wr) + st * 0.1;
  s.m = mix(0.92, 0.25, wr);
  s.h = (v.w - 0.5) * 0.00004 - (1.0 - edge) * 0.00003 + nb[3] * 0.00002;
  s.ao = 1.0;
}
`;

// Heavy rust (flaking scale). Tile 0.6 m.
export const RUST = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.15), 4, 1.0); q(1, vec2(0.03), 3, 2.0); q(2, vec2(0.006), 3, 3.0); q(3, vec2(0.4), 3, 4.0);
  q(4, vec2(0.012), 2, 5.0);
  run(uv, 0, 5);
  vec2 per = cellsFor(vec2(0.025));
  vec3 e = voroEdge(uv * per + vec2(nb[1], nb[0]) * 0.3, per, 0.9, 6.0);
  float plate = smoothstep(0.02, 0.08, e.x);
  float h = plate * (0.0008 + (e.y - 0.5) * 0.0012) + nb[2] * 0.0004 + nb[1] * 0.0006 - smoothstep(0.5, 0.8, nb[4]) * 0.0008;
  vec3 col = rustCol(nb[0] * 0.45 + nb[1] * 0.35 + (e.y - 0.5) * 0.3 - 0.15);
  col *= 1.0 + nb[2] * 0.15;
  col = mix(col, vec3(0.09, 0.065, 0.05), (1.0 - plate) * 0.45 + sat(0.5 + nb[3]) * 0.2);
  s.col = col; s.h = h;
  s.r = 0.88 + nb[2] * 0.05 - smoothstep(0.3, 0.8, -nb[3]) * 0.15;
  s.m = 0.05 + (1.0 - plate) * 0.1;
  s.ao = mix(0.6, 1.0, plate);
}
`;

// Painted steel with scratches, chips, dirt. Tile 0.5 m. uVar 0 white, 1 dark.
export const PAINTED = /* glsl */`
float scratches(vec2 uv, float cellM, float salt) {
  vec2 per = cellsFor(vec2(cellM));
  vec2 p = uv * per;
  vec2 i = floor(p), f = p - i;
  vec2 cm = uTile / per;
  float best = 0.0;
  for (int y = -1; y <= 1 + uZ; y++)
  for (int x = -1; x <= 1 + uZ; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 h1 = hcell(i + g, per, salt);
    vec2 h2 = hcell(i + g, per, salt + 1.0);
    if (h2.x > 0.6) continue;
    vec2 c = (g + h1 - f) * cm;
    float a = (h2.y - 0.5) * 1.2 + (h1.x > 0.7 ? 1.57 : 0.0);
    vec2 d = vec2(cos(a), sin(a)) * mix(0.01, 0.07, h1.y) * 0.5;
    float w = mix(0.0004, 0.0011, h2.y);
    float dd = sdSeg(vec2(0.0), c - d, c + d);
    best = max(best, (1.0 - smoothstep(w * 0.4, w, dd)) * mix(0.5, 1.0, h2.x / 0.6));
  }
  return best;
}
void surf(vec2 uv, vec2 m, inout S s) {
  bool dark = uVar == 1;
  q(0, vec2(0.002), 2, 1.0); q(1, vec2(0.2), 3, 2.0); qStreak(2, 3.0, 0.015); q(5, vec2(0.05), 3, 4.0);
  q(6, vec2(0.01), 2, 5.0); q(7, vec2(0.4), 3, 6.0);
  run(uv, 0, 8);
  float sc = scratches(uv, 0.06, 11.0);
  vec2 per = cellsFor(vec2(0.04));
  vec2 nr, nc;
  vec4 v = voro(uv * per, per, 0.9, 13.0, nr, nc);
  float chip = step(v.z, 0.07) * (1.0 - smoothstep(0.08, 0.16 + 0.1 * v.w, v.x + nb[6] * 0.05));
  vec3 paint = uC0 * (1.0 + nb[1] * 0.04);
  if (!dark) paint *= vec3(1.0, 0.99, 0.95);
  float st = rainS(2, m, -0.2, 0.15, 0.5);
  float grime = smoothstep(0.1, 0.7, nb[5]) * 0.5 + st * 0.6 + (1.0 - smoothstep(0.0, 0.15, m.y)) * 0.4;
  vec3 col = paint * (1.0 - grime * (dark ? 0.15 : 0.22));
  if (dark) col = mix(col, col * 1.6 + 0.03, smoothstep(0.3, 0.8, nb[7]) * 0.35);
  vec3 scC = dark ? vec3(0.5, 0.5, 0.5) : vec3(0.42, 0.41, 0.4);
  col = mix(col, scC, sc * 0.8);
  col = mix(col, rustCol(nb[6]), chip);
  s.col = col;
  s.h = nb[0] * 0.00003 - sc * 0.0001 - chip * 0.0002;
  s.r = mix(mix(0.42, 0.6, grime), 0.3, sc * 0.8);
  s.r = mix(s.r, 0.85, chip);
  s.m = sc * 0.7 * (1.0 - chip);
  s.ao = 1.0 - chip * 0.3;
}
`;

// Brushed metals. Tile 0.5 m. uVar 0 aluminum (oxidized sash), 1 bronze anodized, 2 stainless.
export const BRUSHED = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.25, 0.0012), 3, 1.0); q(1, vec2(0.08, 0.0006), 2, 2.0); q(2, vec2(0.06), 3, 3.0); q(3, vec2(0.12, 0.25), 3, 4.0);
  q(4, vec2(0.2), 3, 5.0); q(5, vec2(0.003), 2, 6.0);
  run(uv, 0, 6);
  float lines = nb[0] * 0.7 + nb[1] * 0.3;
  vec3 col = uC0 * (1.0 + lines * 0.04);
  float baseR = uVar == 2 ? 0.22 : (uVar == 1 ? 0.33 : 0.36);
  float smudge = smoothstep(0.2, 0.7, nb[2]);
  float r = baseR + lines * 0.04 + smudge * 0.03;
  float met = 1.0;
  if (uVar != 2) {
    float ox = smoothstep(0.35, 0.9, nb[3] + nb[4] * 0.3 + nb[5] * 0.08) * (uVar == 0 ? 0.35 : 0.06);
    vec3 oxC = uVar == 0 ? vec3(0.8, 0.8, 0.78) : uC0 * 1.5 + 0.05;
    col = mix(col, oxC, ox * 0.6);
    r = mix(r, 0.75, ox);
    met = mix(1.0, 0.3, ox);
    float dirt = smoothstep(0.2, 0.8, nb[4]);
    col *= 1.0 - dirt * 0.15;
    r += dirt * 0.1;
  }
  s.col = col; s.r = r; s.m = met; s.h = lines * 0.00002 + nb[5] * 0.00001; s.ao = 1.0;
}
`;
