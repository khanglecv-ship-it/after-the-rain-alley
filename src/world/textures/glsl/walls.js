// Wall / masonry surfaces. All units meters, v = up. Noise via the batched q()/run() API.

// Troweled mortar (stucco), tile 3 x 6 m. Variants differ only by uC0 (base sRGB color).
export const MORTAR = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.7), 3, 1.0); q(1, vec2(0.7), 3, 2.0);
  q(2, vec2(0.005), 2, 4.0); q(3, vec2(0.04), 3, 5.0);
  q(4, vec2(0.1), 3, 6.0); q(5, vec2(0.1), 3, 7.0); q(6, vec2(0.6), 3, 9.0);
  q(7, vec2(1.2), 4, 11.0); q(8, vec2(0.18), 3, 12.0);
  qStreak(9, 20.0, 0.03); qStreak(12, 21.0, 0.05);
  q(15, vec2(0.05, 0.6), 2, 23.0); q(16, vec2(0.3), 2, 22.0);
  q(17, vec2(0.3), 3, 30.0); q(18, vec2(0.05), 2, 34.0); q(19, vec2(0.08, 0.2), 2, 35.0);
  q(20, vec2(0.012), 2, 31.0); q(21, vec2(0.25), 3, 32.0); q(22, vec2(0.1), 3, 33.0); q(23, vec2(0.9), 3, 40.0);
  run(uv, 0, 24);
  vec2 w = vec2(nb[0], nb[1]);
  float grain = nb[2], lump = nb[3];

  vec2 per = cellsFor(vec2(0.3));
  vec2 nr, nc;
  vec4 v = voro(uv * per + w * 0.22, per, 0.95, 3.0, nr, nc);
  float ridge = 1.0 - smoothstep(0.0, 0.16, v.y - v.x);
  float arcs = sin(length(nr) * 40.0 + v.z * TAU) * smoothstep(0.12, 0.45, v.x);
  float h = ridge * 0.0005 + v.x * 0.0004 + arcs * 0.00007 + grain * 0.00018 + lump * 0.0004;

  // hairline cracks (partial voronoi network, strongly warped)
  vec2 cper = cellsFor(vec2(0.8));
  float ce = voroEdge(uv * cper + w * 0.12 + vec2(nb[4], nb[5]) * 0.04, cper, 0.9, 8.0).x * 0.75;
  float cmask = smoothstep(0.45, 0.75, nb[6]) * smoothstep(0.0, 0.4, nb[5]);
  float crack = (1.0 - smoothstep(0.0012, 0.0038, ce)) * cmask * 0.7;
  h -= crack * 0.0015;

  vec3 col = uC0 * (1.0 + nb[7] * 0.07 + nb[8] * 0.035 + grain * 0.045 + lump * 0.02 - ridge * 0.02);

  // drip streaks from the top (eaves) + shorter heavy runs
  float st = rainS(9, m, 0.05, 1.0, 3.8);
  float st2 = rainS2(12, m, 0.05, 0.9, 5.8, 0.6, 2.8);
  float stAll = sat(st * (0.75 + 0.35 * nb[15]) + st2 * (0.6 + 0.3 * nb[15]));
  col *= mix(vec3(1.0), vec3(0.52, 0.5, 0.47), stAll * 0.8);
  float topB = smoothstep(uTile.y - 0.7 + 0.3 * nb[16], uTile.y, m.y);
  col *= mix(vec3(1.0), vec3(0.6, 0.58, 0.55), topB * 0.75);

  // bottom splash / grime band + algae
  float edgeH = 0.32 + 0.14 * nb[17] + 0.05 * nb[18];
  float band = 1.0 - smoothstep(edgeH - 0.1, edgeH + 0.05, m.y);
  float runs = smoothstep(-0.1, 0.6, nb[19]) * (1.0 - smoothstep(edgeH - 0.05, edgeH + 0.3, m.y));
  float spl = smoothstep(0.35, 0.75, nb[20]) * (1.0 - smoothstep(0.0, edgeH + 0.3, m.y));
  col *= mix(vec3(1.0), vec3(0.5, 0.47, 0.42), sat(band * 0.85 + runs * 0.25));
  col *= 1.0 - spl * 0.25;
  float algae = (1.0 - smoothstep(0.0, max(0.04, 0.14 + 0.16 * nb[21]), m.y)) * sat(0.55 + 1.6 * nb[22]);
  col = mix(col, vec3(0.25, 0.3, 0.18), algae * 0.65);
  col *= 1.0 - crack * 0.45;

  float damp = sat(0.4 + 1.3 * nb[23]);
  float r = 0.9 + grain * 0.04 - ridge * 0.03;
  r -= stAll * 0.25 + band * 0.28 + damp * 0.1 + crack * 0.2 + algae * 0.1;
  col *= 1.0 - (stAll * 0.06 + band * 0.08 + damp * 0.05);
  s.col = col; s.h = h; s.r = clamp(r, 0.35, 1.0);
  s.ao = 1.0 - crack * 0.5 - ridge * 0.04;
}
`;

// Cast concrete family. uVar: 0 concrete (lids, slabs), 1 concreteOld, 2 curbConcrete, 3 uChannel, 4 utilityPole
export const CONCRETE = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  bool old = uVar == 1; bool curb = uVar == 2; bool chan = uVar == 3; bool pole = uVar == 4;
  q(0, vec2(0.003), 2, 1.0); q(1, vec2(0.7), 4, 2.0); q(2, vec2(0.07), 3, 3.0); q(3, vec2(0.8), 3, 4.0);
  qStreak(4, 6.0, pole ? 0.012 : 0.02);
  q(7, vec2(0.35), 4, 7.0); q(8, vec2(0.006), 3, 8.0); q(9, vec2(0.01), 2, 9.0); q(10, vec2(0.25), 4, 10.0);
  q(11, vec2(0.3), 3, 11.0); q(12, vec2(0.4, 0.03), 2, 12.0); q(13, vec2(0.015, 0.8), 3, 13.0);
  q(14, vec2(0.25), 3, 14.0); q(15, vec2(0.15), 3, 15.0); q(16, vec2(0.04, 0.2), 2, 16.0);
  run(uv, 0, 17);
  float grain = nb[0], cloud = nb[1], mott = nb[2];
  vec2 per = cellsFor(vec2(0.018));
  vec2 nr, nc;
  vec4 v = voro(uv * per, per, 0.85, 1.0, nr, nc);
  float pp = pole ? 0.04 : (curb ? 0.12 : (old ? 0.3 : 0.2));
  float pr = mix(0.07, 0.24, v.w);
  float pore = step(v.z, pp) * (1.0 - smoothstep(pr * 0.5, pr, v.x));
  float h = grain * 0.00025 + mott * 0.0005 - pore * 0.0015;
  vec3 col = uC0 * (1.0 + cloud * 0.09 + mott * 0.05 + grain * 0.06);
  col *= 1.0 - pore * 0.55;
  float r = 0.86 + grain * 0.05 + mott * 0.03;
  float ao = 1.0 - pore * 0.6;
  col *= 1.0 - smoothstep(0.2, 0.7, nb[16]) * 0.08;
  // worn smoother patches (foot traffic on lids/slabs)
  if (uVar == 0) { float wear = smoothstep(0.1, 0.6, nb[15]); col *= 1.0 + wear * 0.05; r -= wear * 0.15; }
  float sd = old ? 0.1 : (pole ? -0.1 : ((chan || curb) ? -0.45 : -0.3));
  float st = rainS(4, m, sd, 0.4, uTile.y * 0.95);
  col *= mix(vec3(1.0), old ? vec3(0.36, 0.36, 0.34) : vec3(0.6, 0.58, 0.55), st * 0.75);
  r -= st * 0.22;
  float edgeH = (pole ? 0.5 : 0.18) + 0.1 * nb[14];
  float band = 1.0 - smoothstep(edgeH - 0.1, edgeH + 0.05, m.y);
  col *= mix(vec3(1.0), vec3(0.6, 0.56, 0.5), band * (curb ? 0.3 : 0.55));
  r -= band * 0.15;
  if (old || chan) {
    float lowW = 1.0 - ls(0.0, 0.8, m.y);
    float mm = smoothstep(0.45, 0.8, nb[7] * 0.75 + nb[8] * 0.3 + lowW * (chan ? 0.6 : 0.4) + st * 0.2 - (chan ? 0.25 : 0.1));
    col = mix(col, mix(vec3(0.17, 0.2, 0.1), vec3(0.3, 0.34, 0.14), sat(0.5 + nb[8])), mm * 0.75);
    h += mm * (0.0015 + nb[8] * 0.0012);
    r = mix(r, 0.72, mm);
    vec2 lper = cellsFor(vec2(0.09));
    vec2 lr, lc;
    vec4 lv = voro(uv * lper, lper, 0.9, 9.0, lr, lc);
    float lrad = mix(0.12, 0.4, lv.w);
    float lich = step(lv.z, 0.3) * (1.0 - smoothstep(lrad * 0.75, lrad, lv.x + 0.08 * nb[9]));
    col = mix(col, vec3(0.66, 0.68, 0.6), lich * 0.5 * (1.0 - mm));
    float ef = smoothstep(0.35, 0.7, nb[10]);
    col = mix(col, vec3(0.8, 0.79, 0.76), ef * 0.25 * (1.0 - mm));
  }
  if (chan) {
    float wl = 1.0 - smoothstep(0.07, max(0.1, 0.13 + 0.05 * nb[11]), m.y);
    col *= mix(vec3(1.0), vec3(0.42, 0.4, 0.34), wl);
    r = mix(r, 0.3, wl);
  }
  if (curb) {
    float tire = smoothstep(0.2, 0.6, nb[12]) * (1.0 - smoothstep(0.04, 0.16, m.y));
    col = mix(col, vec3(0.15), tire * 0.45);
  }
  if (pole) {
    float rs = smoothstep(0.45, 0.8, nb[13]) * smoothstep(uTile.y - 1.6, uTile.y - 0.2, m.y);
    col = mix(col, vec3(0.46, 0.32, 0.22), rs * 0.45);
    float seam = 1.0 - smoothstep(0.0015, 0.003, abs(m.x - 0.2));
    col *= 1.0 - seam * 0.12;
  }
  float damp = sat(0.4 + 1.3 * nb[3]);
  r -= damp * 0.1;
  col *= 1.0 - damp * 0.05;
  s.col = col; s.h = h; s.r = clamp(r, 0.25, 1.0); s.ao = ao;
}
`;

// Granite pavers (flamed finish), 0.6 x 0.3 m running bond, tile 1.2 x 1.2 m
export const PAVER = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.004), 2, 1.0); q(1, vec2(0.3), 3, 2.0); q(2, vec2(0.05), 3, 3.0); q(3, vec2(0.006), 2, 4.0);
  q(4, vec2(0.2), 3, 5.0); q(5, vec2(0.6), 3, 6.0); q(6, vec2(0.02), 2, 7.0);
  run(uv, 0, 7);
  vec2 cell = vec2(0.6, 0.3);
  float row = floor(m.y / cell.y);
  float off = mod(row, 2.0) * 0.3;
  vec2 qq = vec2(m.x + off, m.y);
  vec2 id = floor(qq / cell);
  vec2 lp = qq - id * cell;
  vec2 ed = min(lp, cell - lp);
  float chip = smoothstep(0.55, 0.85, nb[6]) * 0.004;
  float e = min(ed.x, ed.y) + 0.0012 * nb[3] - chip;
  vec2 rid = hcell(id, cellsFor(cell), 3.0);
  float joint = 1.0 - smoothstep(0.003, 0.0045, e);
  float bevel = smoothstep(0.003, 0.01, e);
  vec2 gper = cellsFor(vec2(0.0035));
  vec2 gr, gc;
  vec4 g = voro(uv * gper, gper, 1.0, 8.0, gr, gc);
  float t = g.z;
  vec3 gcol = t < 0.13 ? vec3(0.1, 0.1, 0.11) : (t < 0.55 ? vec3(0.6, 0.6, 0.58) : (t < 0.85 ? vec3(0.76, 0.75, 0.72) : vec3(0.47, 0.45, 0.43)));
  vec3 col = mix(uC0, gcol, 0.5) * (0.92 + 0.12 * rid.x) * (1.0 + nb[1] * 0.06);
  float h = bevel * (0.004 + (rid.y - 0.5) * 0.0015) + (g.x < 0.3 ? 0.0 : -0.00015) + nb[0] * 0.0001;
  float mossJ = sat(0.5 + nb[4] * 1.5);
  vec3 jcol = mix(vec3(0.15, 0.13, 0.1), vec3(0.17, 0.23, 0.08), mossJ);
  float nearJ = (1.0 - smoothstep(0.004, 0.025, e)) * mossJ;
  col = mix(col, col * vec3(0.7, 0.75, 0.6), nearJ * 0.5);
  col = mix(col, jcol, joint);
  float wet = smoothstep(0.0, 0.6, nb[5]);
  col *= 1.0 - wet * 0.12 - smoothstep(0.3, 0.7, nb[2]) * 0.08;
  float r = mix(0.95, 0.74 + nb[0] * 0.05 - wet * 0.3, 1.0 - joint);
  s.col = col; s.h = h; s.r = r; s.ao = mix(0.5, 1.0, bevel);
}
`;

// Concrete block wall, 0.39 x 0.19 blocks (0.4 x 0.2 module) stack bond, tile 1.6 x 2.4 m.
// Heavy black streaks from the coping (top of tile), moss in joints and the lower third.
export const BLOCK = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.008), 2, 1.0); q(1, vec2(0.004), 3, 2.0); q(2, vec2(0.15), 3, 3.0);
  qStreak(3, 30.0, 0.03); qStreak(6, 31.0, 0.07);
  q(9, vec2(0.3), 3, 9.0); q(10, vec2(0.2), 3, 10.0); q(11, vec2(0.3), 3, 11.0); q(12, vec2(0.005), 3, 12.0);
  q(13, vec2(0.12), 3, 13.0); q(14, vec2(0.6), 3, 14.0); q(15, vec2(0.05), 2, 15.0); q(16, vec2(0.01, 0.3), 2, 16.0);
  run(uv, 0, 17);
  vec2 cell = vec2(0.4, 0.2);
  vec2 id = floor(m / cell);
  vec2 lp = m - id * cell;
  vec2 ed = min(lp, cell - lp);
  float e = min(ed.x, ed.y) + 0.0012 * nb[0] - 0.003 * smoothstep(0.55, 0.9, nb[15]);
  vec2 rb = hcell(id, cellsFor(cell), 2.0);
  float face = smoothstep(0.005, 0.0075, e);
  vec2 pper = cellsFor(vec2(0.01));
  vec2 pr, pc;
  vec4 pv = voro(uv * pper, pper, 0.9, 3.0, pr, pc);
  float pore = step(pv.z, 0.35) * (1.0 - smoothstep(0.08, 0.25 * (0.5 + pv.w), pv.x));
  float h = face * (0.007 + 0.0006 * (rb.x - 0.5) + nb[1] * 0.0004 - pore * 0.0012);
  h += (1.0 - face) * 0.002 * smoothstep(0.0, 0.005, e);
  vec3 base = uC0 * (0.9 + 0.16 * rb.y) * (1.0 + nb[1] * 0.08 + nb[2] * 0.06) * (1.0 - smoothstep(0.0, 0.8, nb[14]) * 0.1);
  vec3 col = mix(vec3(0.5, 0.49, 0.46), base, face);
  col *= 1.0 - pore * 0.45;
  float below = cell.y - lp.y;
  float ef = exp(-below / 0.035) * smoothstep(0.1, 0.5, nb[9]) * face;
  col = mix(col, vec3(0.86, 0.85, 0.82), ef * 0.4);
  float st = rainS(3, m, 0.14, 0.7, 2.0);
  float st2 = rainS(6, m, -0.05, 0.35, 1.4);
  float stA = sat(st * (0.75 + 0.5 * nb[16]) + st2 * 0.55);
  col *= mix(vec3(1.0), vec3(0.2, 0.2, 0.19), stA * 0.88);
  float lowW = 1.0 - ls(0.0, 0.85, m.y);
  float jm = (1.0 - face) * smoothstep(0.0, 0.4, nb[10] * 0.6 + lowW * 0.9 - 0.25);
  float baseH = 0.16 + 0.12 * nb[11];
  float bm = 1.0 - smoothstep(baseH - 0.08, baseH + 0.08, m.y);
  float pm = smoothstep(0.1, 0.45, nb[13] + lowW * 0.6 - 0.3) * lowW;
  float moss = sat(max(jm, max(bm, pm)) * sat(0.65 + nb[12]));
  vec3 mossC = mix(vec3(0.2, 0.28, 0.07), vec3(0.38, 0.45, 0.1), sat(0.5 + nb[12] + nb[13] * 0.5));
  col = mix(col, mossC, moss * 0.92);
  h += moss * (0.0015 + 0.0015 * nb[12]);
  float damp = sat(0.4 + nb[14] * 1.3);
  float r = mix(0.95, 0.9, face) - stA * 0.25 - damp * 0.08 - lowW * 0.08;
  r = mix(r, 0.72, moss);
  col *= 1.0 - damp * 0.05 - lowW * 0.05;
  s.col = col; s.h = h; s.r = r; s.ao = mix(0.55, 1.0, face) * (1.0 - pore * 0.5);
}
`;

// Horizontal lap boards (shitami-ita) with vertical battens, weathered dark cedar. Tile 1.82 x 1.9 m.
export const SIDING_WOOD = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  float bh = 0.19;
  float bi = floor(m.y / bh);
  float bv = fract(m.y / bh);
  vec2 rr = hcell(vec2(0.0, bi), vec2(1.0, 10.0), 3.0);
  float bs = 0.91;
  float bxi = floor(m.x / bs);
  float bxu = m.x - bxi * bs;
  float bdx = bxu - 0.455;
  float bd = abs(bdx);
  float batten = 1.0 - smoothstep(0.016, 0.0195, bd);
  vec2 go = vec2(rr.x * 0.37, rr.y * 0.53) * (1.0 - batten) + vec2(0.71, 0.29) * batten;
  qm(0, mix(vec2(0.45, 0.0022), vec2(0.0022, 0.45), batten), 3, 10.0, vec4(1.0, 1.0, go));
  qm(1, mix(vec2(0.9, 0.007), vec2(0.007, 0.9), batten), 3, 11.0, vec4(1.0, 1.0, go));
  q(2, vec2(0.9, 0.06), 3, 12.0); q(3, vec2(0.3, 0.008), 2, 13.0); q(4, vec2(0.3), 3, 14.0);
  qStreak(5, 15.0, 0.02); q(8, vec2(0.004, 0.06), 2, 16.0); q(9, vec2(0.6), 3, 17.0);
  run(uv, 0, 10);
  float lap = ((1.0 - bv) * 0.011 + 0.0015) * smoothstep(0.0, 0.005, bv * bh);
  float g = nb[0] * 0.65 + nb[1] * 0.45;
  float h = lap * (1.0 - batten) + batten * (0.024 - smoothstep(0.012, 0.0195, bd) * 0.004);
  h += g * 0.00035;
  // knots
  vec2 kper = cellsFor(vec2(0.35, 0.19));
  vec2 kr, kc;
  vec4 kv = voro(uv * kper, kper, 0.7, 18.0, kr, kc);
  float kd = length(kr * uTile / kper * vec2(1.0, 2.2));
  float knot = step(kv.z, 0.18) * (1.0 - smoothstep(0.006, 0.011, kd)) * (1.0 - batten);
  vec3 dark = uC0 * (0.85 + 0.3 * rr.x);
  vec3 gray = vec3(0.46, 0.44, 0.41);
  float wthr = sat(0.3 + nb[2] * 0.6 + (rr.y - 0.5) * 0.5 + (1.0 - m.y / uTile.y) * 0.2 + nb[3] * 0.35 + g * 0.25);
  wthr = smoothstep(0.3, 0.95, wthr + step(0.78, rr.x) * 0.3) * (1.0 - batten * 0.4);
  vec3 col = mix(dark, gray, wthr * 0.62);
  col *= 1.0 + g * mix(0.16, 0.38, wthr);
  col *= 1.0 - knot * 0.45;
  // nails through the battens, with iron-stain runs
  float ny = (bv - 0.35) * bh;
  float nd = length(vec2(bdx, ny));
  float nail = (1.0 - smoothstep(0.0018, 0.0028, nd));
  float run_ = step(ny, 0.0) * exp(ny / (0.02 + 0.05 * rr.y)) * (1.0 - smoothstep(0.001, 0.006 + 0.004 * nb[8], abs(bdx)));
  col *= 1.0 - nail * 0.6 - run_ * 0.35;
  float st = rainS(5, m, -0.25, 0.4, 1.8);
  col *= 1.0 - st * 0.18;
  float sh = smoothstep(0.82, 1.0, bv) * (1.0 - batten);
  col *= 1.0 - sh * 0.3 - smoothstep(0.1, 0.6, nb[4]) * 0.06;
  float damp = sat(0.4 + nb[9] * 1.3);
  float r = 0.84 + wthr * 0.08 + g * 0.03 - st * 0.15 - damp * 0.08 - nail * 0.3;
  col *= 1.0 - damp * 0.05;
  s.col = col; s.h = h; s.r = r; s.ao = 1.0 - sh * 0.55 - knot * 0.2;
}
`;

// Ribbed painted steel siding (kaku-nami), ribs vertical 0.1 m pitch, chalky paint, rust bleed. Tile 2 x 3.6 m.
export const SIDING_METAL = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.4), 3, 1.0); q(1, vec2(0.05), 3, 2.0); qStreak(2, 3.0, 0.012); q(5, vec2(0.15, 0.6), 3, 4.0);
  q(6, vec2(0.006), 2, 5.0); q(7, vec2(0.3), 4, 6.0); q(8, vec2(0.02, 0.3), 2, 7.0); q(9, vec2(0.8), 3, 8.0);
  run(uv, 0, 10);
  float p = fract(m.x / 0.1);
  float crest = smoothstep(0.3, 0.4, p) * (1.0 - smoothstep(0.8, 0.9, p));
  float h = crest * 0.015 + nb[6] * 0.00004;
  float sx = mod(m.x - 0.01, 0.2);
  float sxd = min(sx, 0.2 - sx);
  float rowC = floor((m.y - 0.45) / 0.9 + 0.5);
  float dy = m.y - (0.45 + rowC * 0.9);
  vec2 sid = vec2(floor((m.x - 0.01) / 0.2 + 0.5), rowC);
  vec2 sr = hcell(sid, cellsFor(vec2(0.2, 0.9)), 9.0);
  float sdist = length(vec2(sxd, dy));
  float screw = 1.0 - smoothstep(0.004, 0.0055, sdist);
  h += screw * 0.003;
  float halo = (1.0 - smoothstep(0.005, 0.02, sdist)) * sr.x;
  float rs = step(dy, 0.0) * exp(dy / (0.06 + 0.5 * sr.y)) * (1.0 - smoothstep(0.002, 0.009 + 0.006 * nb[8], sxd)) * step(0.35, sr.x);
  float bottom = 1.0 - smoothstep(0.03, max(0.06, 0.1 + 0.06 * nb[5]), m.y);
  float patches = smoothstep(0.55, 0.85, nb[7]) * (1.0 - crest * 0.5);
  float rust = sat(max(max(halo, rs * 0.85), max(bottom, patches)));
  vec3 paint = uC0 * (1.0 + nb[0] * 0.06 + nb[1] * 0.03);
  float chalk = crest * sat(0.45 + nb[0]) * 0.6 + smoothstep(0.2, 0.7, nb[5]) * 0.3;
  paint = mix(paint, paint * 1.18 + 0.05, chalk * 0.55);
  float st = rainS(2, m, -0.15, 0.6, 3.2);
  paint *= 1.0 - st * 0.22 * (1.0 - crest * 0.5);
  vec3 col = mix(paint, rustCol(nb[1] + nb[6] * 0.3), rust);
  col *= 1.0 - screw * 0.4;
  float damp = sat(0.4 + nb[9] * 1.3);
  float r = mix(0.48 + chalk * 0.3 - st * 0.12 - damp * 0.1, 0.88, rust);
  s.col = col; s.h = h; s.r = r; s.m = mix(0.15, 0.0, rust) + screw * 0.5;
  s.ao = 1.0 - (1.0 - crest) * 0.12;
}
`;

// Ceramic siding panels (tile-look emboss), 0.455 m panel rows, caulk joint every 2.73 m. Tile 2.73 x 1.82 m.
export const SIDING_CEMENT = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.004), 2, 1.0); q(1, vec2(0.5), 3, 2.0); q(2, vec2(0.06), 3, 3.0); qStreak(3, 4.0, 0.03);
  q(6, vec2(0.3), 3, 5.0); q(7, vec2(0.6), 3, 6.0); q(8, vec2(0.012), 2, 7.0);
  run(uv, 0, 9);
  float ch = 0.2275;
  float ci = floor(m.y / ch);
  float cv = m.y - ci * ch;
  float off = mod(ci, 2.0) * 0.2275;
  float bx = m.x + off;
  float bi = floor(bx / 0.455);
  float bu = bx - bi * 0.455;
  float ex = min(bu, 0.455 - bu), ey = min(cv, ch - cv);
  float groove = 1.0 - smoothstep(0.0025, 0.004, min(ex, ey));
  float py = mod(m.y, 0.455);
  float pj = 1.0 - smoothstep(0.003, 0.0045, min(py, 0.455 - py));
  float caulk = 1.0 - smoothstep(0.005, 0.0065, min(m.x, uTile.x - m.x));
  vec2 br = hcell(vec2(bi, ci), vec2(6.0, 8.0), 7.0);
  float h = nb[2] * 0.0006 + nb[0] * 0.0002 + (br.x - 0.5) * 0.0008 - groove * 0.003 - pj * 0.002;
  h = mix(h, -0.002, caulk);
  vec3 col = uC0 * (0.9 + 0.18 * br.x) * vec3(1.0 + (br.y - 0.5) * 0.06, 1.0, 1.0 - (br.y - 0.5) * 0.06);
  col *= 1.0 + nb[2] * 0.05 + nb[8] * 0.04;
  col *= 1.0 - groove * 0.25;
  float dirt = exp(-(ch - cv) / 0.025) * 0.12 * (1.0 - groove);
  col *= 1.0 - dirt;
  float st = rainS(3, m, -0.2, 0.3, 1.6);
  col *= 1.0 - st * 0.2;
  float low = (1.0 - smoothstep(0.0, max(0.05, 0.2 + 0.1 * nb[6]), m.y));
  col = mix(col, vec3(0.38, 0.4, 0.3), low * 0.35);
  col = mix(col, vec3(0.42, 0.42, 0.41), caulk);
  float damp = sat(0.4 + nb[7] * 1.3);
  float r = 0.8 + nb[0] * 0.04 - st * 0.15 - damp * 0.08;
  r = mix(r, 0.55, caulk);
  col *= 1.0 - damp * 0.04;
  s.col = col; s.h = h; s.r = r; s.ao = 1.0 - groove * 0.4 - pj * 0.3;
}
`;
