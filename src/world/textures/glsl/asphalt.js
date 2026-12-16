// Aged, patched Japanese residential asphalt for the renderer's wet-road shader.
// Layout assumption (road-aligned UVs): u = lateral offset from the centerline (u = 0 at the center,
// wrapping, so the 4 m road spans u in [-2, 2] = [6, 8] U [0, 2] of the 8 m tile), v = along the road.
// Wheel tracks at u = +-0.75, a trench patch strip at u in [-0.95, -0.45], low areas toward u = +-2.
//
// Outputs: albedo (sRGB), ORM-style "roughnessMap": R = cavity AO, G = dry roughness, B = water
// retention (1 = stays wet / puddles longest), aux "heightMap": R = height 0..1 (0 = low) incl. the
// edge lows near the channels, G = same height WITHOUT the edge term (for world-xz mapped use).

export const ASPHALT = /* glsl */`
float rectPatches(vec2 m, out float seam, out vec2 pinfo) {
  vec2 per = vec2(3.0);
  vec2 cm = uTile / per;
  vec2 i = floor(m / cm);
  float inside = 0.0;
  seam = 0.0; pinfo = vec2(0.0);
  for (int y = -1; y <= 1 + uZ; y++)
  for (int x = -1; x <= 1 + uZ; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 h1 = hcell(i + g, per, 40.0);
    vec2 h2 = hcell(i + g, per, 41.0);
    vec2 h3 = hcell(i + g, per, 42.0);
    if (h3.x > 0.62) continue;
    vec2 c = (i + g + 0.2 + 0.6 * h1) * cm;
    vec2 hs = vec2(mix(0.3, 1.1, h2.x), mix(0.25, 0.9, h2.y));
    vec2 d = abs(m - c) - hs;
    float sd = max(d.x, d.y);
    seam = max(seam, 1.0 - smoothstep(0.006, 0.02, abs(sd)));
    if (sd < 0.0) { inside = 1.0; pinfo = vec2(h3.x / 0.62, h1.y); }
  }
  return inside;
}
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(2.0), 4, 1.0); q(1, vec2(0.5), 3, 2.0); q(2, vec2(0.25), 3, 3.0); q(3, vec2(0.03), 2, 4.0);
  q(4, vec2(0.12), 3, 5.0); q(5, vec2(0.9), 4, 6.0); q(6, vec2(1.6), 3, 7.0); q(7, vec2(0.4), 3, 8.0);
  q(8, vec2(0.25), 3, 9.0); q(9, vec2(0.35), 3, 10.0); q(10, vec2(0.35), 3, 11.0); q(11, vec2(1.2), 3, 12.0);
  q(12, vec2(0.3), 3, 13.0); q(13, vec2(0.6), 3, 14.0);
  qm(14, vec2(1000.0, 1.5), 2, 15.0, vec4(0.0, 1.0, 0.0, 0.0));
  q(15, vec2(0.5), 3, 16.0); q(16, vec2(0.01), 2, 17.0); q(17, vec2(0.05), 3, 18.0);
  q(18, vec2(0.08), 3, 19.0); q(19, vec2(0.7), 3, 20.0);
  run(uv, 0, 20);
  float lat = m.x > uTile.x * 0.5 ? m.x - uTile.x : m.x;
  float alat = abs(lat);

  // --- large-scale height: undulation, many small dips, ruts, edge lows ---
  float track = exp(-pow((alat - 0.75 - nb[14] * 0.08) / 0.22, 2.0));
  float edgeLow = smoothstep(1.25, 2.0, alat) * (1.0 - smoothstep(2.0, 2.6, alat));
  float dips = smoothstep(0.1, 0.7, -nb[12]) * 0.004 + smoothstep(0.3, 0.8, -nb[19]) * 0.004;
  float h = nb[0] * 0.005 + nb[12] * 0.002 - dips - track * 0.004 + nb[16] * 0.00025 + nb[3] * 0.0003;

  // --- patches ---
  float seamR; vec2 pinfo;
  float rp = rectPatches(m, seamR, pinfo);
  float irr = smoothstep(0.495, 0.505, nb[5] + nb[4] * 0.06 + nb[17] * 0.015);
  float irr2 = smoothstep(0.52, 0.53, nb[6] + nb[4] * 0.05) * (1.0 - irr);
  float trench = step(-0.95, lat) * step(lat, -0.45);
  float seamT = 1.0 - smoothstep(0.006, 0.02, min(abs(lat + 0.95), abs(lat + 0.45)));
  float seam = max(seamR, seamT);
  h += rp * (pinfo.y < 0.5 ? -0.006 : 0.002) + irr * 0.002 - trench * 0.005 + irr2 * 0.001;

  // --- cracks: sealed (tar) network + longitudinal center crack, hairline alligator near edges ---
  vec2 cper = cellsFor(vec2(1.8));
  float ce = voroEdge(uv * cper + vec2(nb[9], nb[10]) * 0.12, cper, 0.85, 30.0).x * 1.8;
  float cmask = smoothstep(0.0, 0.35, nb[11]);
  float sealN = (1.0 - smoothstep(0.009, 0.016, ce)) * cmask;
  float cl = lat - (0.12 + 0.15 * nb[14] + 0.03 * nb[9]);
  float sealL = (1.0 - smoothstep(0.008, 0.014, abs(cl))) * smoothstep(-0.3, 0.2, nb[15]);
  float seal = sat(max(sealN, sealL) + seam * 0.85);
  vec2 hper = cellsFor(vec2(0.3));
  float he = voroEdge(uv * hper + vec2(nb[10], nb[9]) * 0.08, hper, 0.9, 31.0).x * 0.3;
  float hmask = smoothstep(0.3, 0.7, nb[15] + smoothstep(1.2, 1.9, alat) * 0.45 + irr * 0.2) * (1.0 - seal);
  float hair = (1.0 - smoothstep(0.001, 0.0032, he)) * hmask;
  h += seal * 0.0008 - hair * 0.003;

  // --- albedo ---
  float ravel = smoothstep(0.25, 0.7, nb[7]) * (1.0 - irr) * (1.0 - rp);
  vec3 col = vec3(0.245, 0.245, 0.24) * (1.0 + nb[1] * 0.07 + nb[2] * 0.05 + nb[16] * 0.07 + nb[3] * 0.04);
  col *= vec3(1.0 + nb[0] * 0.015, 1.0, 1.0 - nb[0] * 0.015);
  col *= 1.0 + ravel * 0.12;
  float ptone = pinfo.x < 0.55 ? 0.68 : 1.1;
  col = mix(col, col * ptone * (1.0 + nb[18] * 0.05), rp);
  col = mix(col, col * 0.66, irr);
  col = mix(col, col * 0.85, irr2);
  col = mix(col, col * 0.8, trench);
  col *= 1.0 + track * 0.05;
  float oil = smoothstep(0.35, 0.75, nb[8] + nb[18] * 0.2) * exp(-pow(lat / 0.35, 2.0));
  col *= 1.0 - oil * 0.45;
  col = mix(col, vec3(0.065, 0.065, 0.068), seal * 0.92);
  col *= 1.0 - hair * 0.4;

  // --- roughness / retention / ao ---
  float r = 0.86 + nb[16] * 0.04 + ravel * 0.06;
  r = mix(r, pinfo.x < 0.55 ? 0.76 : 0.88, rp);
  r = mix(r, 0.78, irr);
  r -= track * 0.24 + oil * 0.5;
  r = mix(r, 0.3, seal);
  float hNoEdge = h;
  h -= edgeLow * 0.012;
  float ret = sat(0.45 - h / 0.012) * 0.7 + ravel * 0.2 + hair * 0.4 + rp * 0.1;
  s.col = col; s.h = h; s.r = clamp(r, 0.2, 1.0); s.m = sat(ret);
  s.ao = 1.0 - hair * 0.45 - seam * 0.2;
  s.x = sat(0.5 + h / 0.03);
  s.a = uOut == 4 ? sat(0.5 + hNoEdge / 0.03) : 1.0;
}
`;

// Fine dense-graded aggregate detail layer (1 m tile): angular stones of two sizes in dark binder.
export const ASPHALT_DETAIL = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.0015), 2, 1.0); q(1, vec2(0.08), 3, 2.0); q(2, vec2(0.25), 3, 3.0);
  run(uv, 0, 3);
  vec2 per = cellsFor(vec2(0.0095));
  vec3 e = voroEdge(uv * per, per, 0.9, 1.0);
  float thr = 0.1 + 0.14 * fract(e.y * 7.13);
  float hasBig = step(0.4, e.z);
  float big = hasBig * smoothstep(thr, thr + 0.04, e.x);
  float bigFoot = hasBig * smoothstep(thr - 0.1, thr, e.x);
  vec2 per2 = cellsFor(vec2(0.0042));
  vec3 e2 = voroEdge(uv * per2, per2, 0.9, 4.0);
  float thr2 = 0.12 + 0.14 * fract(e2.y * 5.71);
  float small = step(0.25, e2.z) * smoothstep(thr2, thr2 + 0.06, e2.x) * (1.0 - bigFoot);
  float hb = sqrt(sat((e.x - thr) / 0.22)) * mix(0.0012, 0.002, e.z) * big;
  float hs = sqrt(sat((e2.x - thr2) / 0.2)) * 0.0009 * small;
  float h = max(hb, hs) + nb[0] * 0.00012;
  float stone = max(big, small);
  float t = big > small ? e.y : e2.y;
  float tv = big > small ? e.z : e2.z;
  vec3 sc = t < 0.08 ? vec3(0.37, 0.31, 0.25) : (t < 0.2 ? vec3(0.5, 0.49, 0.47) : vec3(mix(0.2, 0.4, fract(tv * 3.7))));
  float top = big > small ? smoothstep(thr + 0.08, thr + 0.25, e.x) : smoothstep(thr2 + 0.08, thr2 + 0.22, e2.x);
  sc *= 1.0 + top * 0.12 + nb[0] * 0.05;
  vec3 binder = vec3(0.055) * (1.0 + nb[0] * 0.35);
  vec3 col = mix(binder, sc, stone);
  col *= 1.0 + nb[1] * 0.06 + nb[2] * 0.05;
  s.col = col; s.h = h;
  s.r = mix(0.86 + nb[0] * 0.05, mix(0.58, 0.42, top), stone);
  s.m = mix(0.85, 0.2, stone);
  s.ao = mix(0.6, 1.0, stone);
  s.x = sat(h / 0.0022);
  s.a = uOut == 4 ? s.x : 1.0;
}
`;
