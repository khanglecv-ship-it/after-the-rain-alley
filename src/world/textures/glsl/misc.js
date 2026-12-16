// Wood, glass, grime, emissive windows, road paint.

// Wood family (grain along v). uVar 0 woodFence (vertical boards, tile 1.2 x 2.0), 1 woodTrim, 2 woodNew (tile 0.6 x 1.2).
export const WOOD = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  bool fence = uVar == 0; bool fresh = uVar == 2;
  float bw = fence ? 0.12 : 1000.0;
  float bi = fence ? floor(m.x / bw) : 0.0;
  float bu = m.x - bi * bw;
  vec2 br = hcell(vec2(bi, 0.0), vec2(fence ? 10.0 : 1.0, 1.0), 3.0);
  vec2 go = vec2(br.x * 0.37, br.y * 0.61);
  qm(0, vec2(0.0025, 0.5), 3, 10.0, vec4(1.0, 1.0, go)); qm(1, vec2(0.01, 1.0), 3, 11.0, vec4(1.0, 1.0, go));
  qm(2, vec2(0.04, 0.6), 3, 12.0, vec4(1.0, 1.0, go)); q(3, vec2(0.15), 3, 13.0); q(4, vec2(0.3, 0.3), 3, 14.0);
  qStreak(5, 15.0, 0.015); q(8, vec2(0.6), 3, 16.0); q(9, vec2(0.01), 2, 17.0);
  qm(10, vec2(0.08, 0.6), 3, 18.0, vec4(1.0, 1.0, go));
  run(uv, 0, 11);
  float g = nb[0] * 0.65 + nb[1] * 0.45;
  float gap = fence ? 1.0 - smoothstep(0.0015, 0.003, min(bu, bw - bu)) : 0.0;
  float round_ = fence ? smoothstep(0.0, 0.006, min(bu, bw - bu)) : 1.0;
  float cup = fence ? -0.0015 * (1.0 - pow(2.0 * bu / bw - 1.0, 2.0)) : 0.0;
  float h = round_ * 0.004 + cup + g * 0.0004 - gap * 0.01;
  vec3 col;
  float r;
  if (fence) {
    vec3 dark = vec3(0.24, 0.21, 0.18) * (0.85 + 0.3 * br.x);
    vec3 silver = vec3(0.5, 0.48, 0.45);
    float wthr = smoothstep(0.1, 0.9, nb[2] * 0.5 + (br.y - 0.5) * 1.0 + 0.4 + g * 0.3);
    col = mix(dark, silver, wthr * 0.5);
    col *= 1.0 + g * mix(0.2, 0.4, wthr);
    float st = rainS(5, m, -0.05, 0.6, 1.9);
    col *= 1.0 - st * 0.3;
    float mossH = 0.28 + 0.15 * nb[4] + 0.1 * nb[10];
    float moss = (1.0 - smoothstep(mossH - 0.12, mossH + 0.06, m.y)) * sat(0.55 + nb[3] * 1.4 + nb[9] * 0.5);
    vec3 mossC = mix(vec3(0.17, 0.24, 0.07), vec3(0.32, 0.4, 0.1), sat(0.5 + nb[9]));
    col = mix(col, mossC, moss * 0.85);
    col *= 1.0 - (1.0 - smoothstep(0.0, 0.5, m.y)) * 0.2;
    r = 0.88 + g * 0.04 - st * 0.18 - moss * 0.15;
  } else if (fresh) {
    float ring = fract((m.x + nb[10] * 0.03 + nb[1] * 0.004) / 0.0065);
    float late = smoothstep(0.55, 0.9, ring) * (1.0 - smoothstep(0.9, 1.0, ring));
    col = uC0 * (1.0 + nb[2] * 0.06 + nb[0] * 0.05) * (1.0 - late * 0.22);
    r = 0.62 + late * 0.06;
    h += late * 0.0002;
  } else {
    col = uC0 * (1.0 + g * 0.16 + nb[2] * 0.05);
    float wthr = smoothstep(0.3, 0.9, nb[2] * 0.6 + g * 0.5);
    col = mix(col, vec3(0.36, 0.33, 0.29), wthr * 0.2);
    r = 0.72 + wthr * 0.12;
  }
  vec2 kper = cellsFor(vec2(0.2, 0.4));
  vec2 kr, kc;
  vec4 kv = voro(uv * kper, kper, 0.7, 19.0, kr, kc);
  float kd = length(kr * uTile / kper * vec2(2.0, 1.0));
  float knot = step(kv.z, fence ? 0.25 : 0.12) * (1.0 - smoothstep(0.006, 0.012, kd)) * (1.0 - gap);
  col *= 1.0 - knot * 0.45;
  col = mix(col, vec3(0.03, 0.025, 0.02), gap);
  float damp = sat(0.4 + nb[8] * 1.3);
  r -= damp * 0.08;
  col *= 1.0 - damp * 0.05;
  s.col = col; s.h = h; s.r = mix(r, 0.95, gap); s.ao = mix(1.0, 0.2, gap) * (1.0 - knot * 0.2);
}
`;

// Japanese patterned (kasumi) glass: fine irregular bumps, roughness only (keeps material color). Tile 0.3 m.
export const GLASS_FROSTED = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.004), 3, 1.0); q(1, vec2(0.03), 3, 2.0);
  run(uv, 0, 2);
  vec2 per = cellsFor(vec2(0.0055));
  vec2 nr, nc;
  vec4 v = voro(uv * per, per, 0.9, 3.0, nr, nc);
  s.h = nb[0] * 0.00025 + v.x * v.x * 0.0003;
  s.r = 0.3 + nb[1] * 0.06;
  s.col = vec3(1.0);
}
`;

// Rain droplets + trails on glass (normal + roughness only). Tile 0.25 m.
export const GLASS_DROPS = /* glsl */`
float drops(vec2 uv, float cellM, float prob, float rmin, float rmax, float salt, out float wet, out float trail) {
  vec2 per = cellsFor(vec2(cellM));
  vec2 p = uv * per;
  vec2 i = floor(p), f = p - i;
  vec2 cm = uTile / per;
  float h = 0.0; wet = 0.0; trail = 0.0;
  for (int y = -1; y <= 1 + uZ; y++)
  for (int x = -1; x <= 1 + uZ; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 h1 = hcell(i + g, per, salt);
    vec2 h2 = hcell(i + g, per, salt + 1.0);
    if (h2.x > prob) continue;
    vec2 d = (f - g - h1) * cm;
    float rad = mix(rmin, rmax, h2.y * h2.y);
    vec2 dd = d * vec2(1.0, 0.85);
    float l = length(dd);
    if (l < rad) h = max(h, sqrt(rad * rad - l * l) * 0.55);
    wet = max(wet, 1.0 - smoothstep(rad, rad * 1.5, l));
    float tl = mix(0.4, 1.0, h1.y) * cm.y * 2.0;
    trail = max(trail, step(0.5, h1.x) * (1.0 - smoothstep(rad * 0.35, rad * 0.6, abs(d.x))) * step(0.0, d.y) * (1.0 - smoothstep(tl * 0.5, tl, d.y)));
  }
  return h;
}
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.05), 3, 1.0); q(1, vec2(0.01), 2, 2.0);
  run(uv, 0, 2);
  float w1, t1, w2, t2;
  float big = drops(uv, 0.024, 0.3, 0.0015, 0.0034, 5.0, w1, t1);
  float small = drops(uv, 0.0055, 0.55, 0.00035, 0.0013, 9.0, w2, t2);
  float h = max(big, small * (1.0 - t1));
  h = max(h, t1 * 0.00008);
  s.h = h;
  float dust = smoothstep(0.0, 0.7, nb[0]) * (1.0 - t1);
  s.r = mix(0.04 + dust * 0.08 + nb[1] * 0.01, 0.02, max(w1, max(w2 * (1.0 - t1), t1)));
  s.col = vec3(1.0);
}
`;

// Subtle grime MULTIPLIER for plastics, pipes, housings (material color is kept). Tile 1 m.
export const GRIME = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  qStreak(0, 1.0, 0.02); q(3, vec2(0.01), 2, 2.0); q(4, vec2(0.3), 3, 3.0); q(5, vec2(0.15), 3, 4.0);
  q(6, vec2(0.004), 2, 5.0); q(7, vec2(0.5), 3, 6.0);
  run(uv, 0, 8);
  float st = rainS(0, m, -0.2, 0.6, 2.0);
  float spl = smoothstep(0.55, 0.85, nb[3]) * 0.5;
  float smudge = smoothstep(0.2, 0.75, nb[5]) * (0.6 + 0.4 * nb[4]);
  float dirt = sat(st * 0.45 + spl * 0.2 + smudge * 0.2 + nb[6] * 0.04);
  s.col = mix(vec3(1.0), vec3(0.72, 0.69, 0.64), dirt);
  float damp = sat(0.4 + nb[7] * 1.3);
  s.r = 0.92 + dirt * 0.08 - st * 0.15 - damp * 0.1;
  s.h = nb[6] * 0.00003 + smudge * 0.00004;
  s.ao = 1.0;
}
`;

// Emissive windows. uVar 0 windowLit (interior variation, emissive only), 1 curtainLit (folds), 2 shojiLit (kumiko lattice).
export const WINDOWS = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.6), 3, 1.0); q(1, vec2(0.25, 2.0), 2, 2.0); q(2, vec2(0.002, 0.02), 2, 3.0); q(3, vec2(0.2), 3, 4.0);
  q(4, vec2(0.004), 2, 5.0);
  run(uv, 0, 5);
  if (uVar == 0) {
    float e = 0.86 + 0.12 * nb[0] + 0.12 * ls(1.0, 1.8, m.y);
    vec2 cell = vec2(0.45, 0.9);
    vec2 id = floor(m / cell);
    vec2 lp = (m - id * cell) / cell;
    vec2 rr = hcell(id, cellsFor(cell), 5.0);
    float furn = step(rr.x, 0.45) * step(id.y, 0.5);
    float top = mix(0.45, 0.9, rr.y);
    float inR = smoothstep(0.0, 0.06, lp.x) * smoothstep(0.0, 0.06, 1.0 - lp.x) * (1.0 - smoothstep(top - 0.05, top, lp.y));
    e *= 1.0 - furn * inR * 0.45;
    float cur = step(0.7, hcell(vec2(id.x, 0.0), cellsFor(cell), 6.0).x) * (1.0 - smoothstep(0.12, 0.2, lp.x));
    e *= 1.0 - cur * (0.2 + 0.1 * sin(m.x * 90.0));
    s.e = vec3(e);
    s.col = vec3(0.13, 0.1, 0.07);
    s.r = 0.6;
  } else if (uVar == 1) {
    float ph = nb[1] * 2.5;
    float f1 = sin(m.x * TAU / 0.11 + ph);
    float f2 = sin(m.x * TAU / 0.047 + ph * 1.7 + 1.3);
    float fold = f1 * 0.7 + f2 * 0.3;
    float weave = nb[2] * 0.5 + nb[4] * 0.5;
    s.e = vec3(0.78 + 0.2 * fold + 0.04 * weave);
    s.col = uC0 * (0.8 + 0.22 * fold + 0.05 * weave);
    s.h = fold * 0.008 + weave * 0.0001;
    s.r = 0.9;
  } else {
    vec2 cell = vec2(0.225, 0.26);
    vec2 lp = mod(m, cell);
    vec2 dd = min(lp, cell - lp);
    float bar = 1.0 - smoothstep(0.0055, 0.0075, min(dd.x, dd.y));
    vec2 id = floor(m / cell);
    vec2 rr = hcell(id, cellsFor(cell), 7.0);
    float patch_ = step(0.85, rr.x) * 0.06;
    float paper = 0.9 + patch_ + nb[2] * 0.025 + nb[3] * 0.03 + nb[4] * 0.02;
    paper *= 1.0 - (1.0 - smoothstep(0.0, 0.02, min(dd.x, dd.y))) * 0.12;
    s.e = vec3(mix(paper, 0.07, bar));
    s.col = mix(vec3(0.9, 0.86, 0.76) * (1.0 + nb[2] * 0.03), vec3(0.55, 0.42, 0.3), bar);
    s.h = bar * 0.008;
    s.r = mix(0.9, 0.6, bar);
    s.ao = 1.0;
  }
}
`;

// Worn road markings over asphalt aggregate. uVar 0 white, 1 yellow. Tile 1 m.
export const ROAD_PAINT = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.15), 4, 1.0); q(1, vec2(0.03), 3, 2.0); q(2, vec2(0.004), 2, 3.0); q(3, vec2(0.5), 3, 4.0);
  run(uv, 0, 4);
  vec2 per = cellsFor(vec2(0.007));
  vec3 e = voroEdge(uv * per, per, 0.95, 1.0);
  float stone = smoothstep(0.05, 0.2, e.x);
  float top = stone * smoothstep(0.15, 0.35, e.x);
  float worn = smoothstep(0.3, 0.7, nb[0] * 0.55 + nb[1] * 0.45 + top * 0.45 + nb[2] * 0.2 - 0.05);
  vec3 asph = mix(vec3(0.07), vec3(0.3, 0.3, 0.29) * (0.8 + 0.4 * e.y), stone);
  vec3 paint = uC0 * (1.0 + nb[2] * 0.04) * (1.0 - smoothstep(0.2, 0.7, nb[3]) * 0.12);
  s.col = mix(paint, asph, worn);
  s.h = stone * 0.0008 + (1.0 - worn) * 0.0004;
  s.r = mix(0.55 + nb[2] * 0.05, 0.85, worn);
  s.ao = mix(1.0, mix(0.7, 1.0, stone), worn);
}
`;
