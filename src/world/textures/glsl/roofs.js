// Roof surfaces. Assumed roof UV: u along the eave, v UP the slope (tile tails face -v).

// J-type sangawara. Tile 2.12 x 1.88 m (8 columns x 0.265, 8 courses x 0.235). uVar 0 ibushi (smoked gray), 1 glazed blue.
export const KAWARA = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  bool glaze = uVar == 1;
  q(0, vec2(0.6), 3, 1.0); q(1, vec2(0.004), 2, 2.0); q(2, vec2(0.25), 3, 3.0); q(3, vec2(0.02, 0.3), 2, 4.0);
  q(4, vec2(0.01), 2, 5.0); q(5, vec2(0.7), 3, 6.0); q(6, vec2(0.05), 3, 7.0); q(7, vec2(0.15), 3, 8.0);
  run(uv, 0, 8);
  vec2 tc = vec2(0.265, 0.235);
  vec2 id = floor(m / tc);
  vec2 lp = (m - id * tc) / tc;
  vec2 per = cellsFor(tc);
  vec2 tr = hcell(id, per, 3.0);
  vec2 tr2 = hcell(id, per, 4.0);
  float t = lp.x;
  float prof = t < 0.68 ? -sin(PI * t / 0.68) * 0.022 : sin(PI * (t - 0.68) / 0.32) * 0.012;
  float lip = smoothstep(0.0, 0.07, lp.y);
  float h = prof + (1.0 - lp.y) * 0.02 * mix(0.5, 1.0, lip) + (tr.y - 0.5) * 0.003 + nb[1] * 0.00015;
  float trough = sat(-prof / 0.022);
  float underLip = smoothstep(0.78, 1.0, lp.y);
  vec3 col;
  float r, met;
  if (glaze) {
    col = uC0 * (0.82 + 0.36 * tr2.x) + vec3(-0.012, 0.012, 0.004) * (tr2.y - 0.5) * 2.0;
    col *= 1.0 + nb[6] * 0.05 + nb[0] * 0.05;
    col *= 1.0 - trough * 0.18;
    float fade = smoothstep(0.2, 0.7, nb[2] + (tr.x - 0.5) * 0.5);
    col = mix(col, col * 1.15 + vec3(0.03), fade * 0.35);
    float chipB = step(0.93, tr.x) * (1.0 - smoothstep(0.0, 0.05, lp.y)) * smoothstep(0.2, 0.5, nb[4]);
    col = mix(col, vec3(0.52, 0.4, 0.31), chipB);
    r = 0.22 + fade * 0.15 + nb[1] * 0.02 + chipB * 0.6;
    met = 0.0;
  } else {
    col = mix(uC0 * 0.78, uC0 * 1.3, sat(tr2.x * 0.8 + nb[0] * 0.3 + 0.1));
    float wt = smoothstep(0.1, 0.6, nb[2] + (tr2.y - 0.5) * 0.6);
    col = mix(col, col * 1.1 + 0.035, wt * 0.55);
    col *= 1.0 + nb[6] * 0.04;
    r = mix(0.4, 0.68, wt) + nb[1] * 0.03;
    met = mix(0.3, 0.04, wt);
  }
  float dl = (1.0 - smoothstep(0.0, 0.22, abs(t - 0.34))) * smoothstep(-0.1, 0.6, nb[3]);
  col *= 1.0 - dl * 0.2;
  r -= dl * 0.15;
  vec2 lper = cellsFor(vec2(0.07));
  vec2 lr, lc;
  vec4 lv = voro(uv * lper, lper, 0.9, 9.0, lr, lc);
  float lrad = mix(0.08, 0.25, lv.w);
  float lich = step(lv.z, glaze ? 0.03 : 0.07) * (1.0 - smoothstep(lrad * 0.7, lrad, lv.x + 0.08 * nb[4]));
  vec3 lcol = lv.w > 0.85 ? vec3(0.72, 0.56, 0.28) : vec3(0.68, 0.69, 0.58);
  col = mix(col, lcol, lich * 0.7);
  r = mix(r, 0.9, lich); met *= 1.0 - lich;
  float moss = smoothstep(0.25, 0.65, nb[7]) * underLip * trough;
  col = mix(col, vec3(0.16, 0.22, 0.08), moss * 0.85);
  r = mix(r, 0.8, moss);
  col *= 1.0 - underLip * 0.25;
  float damp = sat(0.4 + nb[5] * 1.3);
  r -= damp * 0.1;
  s.col = col; s.h = h; s.r = r; s.m = met * (1.0 - moss);
  s.ao = (1.0 - underLip * 0.6) * (1.0 - trough * 0.25);
}
`;

// Colonial (cement) slate: 0.91 m pieces, 0.182 m exposure, half offset. Tile 1.82 x 1.82 m.
export const SLATE = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.004), 2, 1.0); q(1, vec2(0.4), 3, 2.0); q(2, vec2(0.08), 3, 3.0); q(3, vec2(0.15), 3, 4.0);
  q(4, vec2(0.01), 2, 5.0); q(5, vec2(0.6), 3, 6.0); q(6, vec2(0.15, 0.004), 2, 7.0);
  run(uv, 0, 7);
  float ch = 0.182;
  float ci = floor(m.y / ch);
  float cv = (m.y - ci * ch) / ch;
  float off = mod(ci, 2.0) * 0.455;
  float px = m.x + off;
  float pi_ = floor(px / 0.91);
  float pu = px - pi_ * 0.91;
  float slit = 1.0 - smoothstep(0.0015, 0.003, min(pu, 0.91 - pu));
  vec2 pr = hcell(vec2(pi_, ci), vec2(2.0, 10.0), 3.0);
  float h = (1.0 - cv) * 0.0045 * smoothstep(0.0, 0.03, cv) - slit * 0.004 + nb[0] * 0.0001 + nb[6] * 0.00012;
  vec3 col = uC0 * (0.88 + 0.24 * pr.x) * (1.0 + nb[2] * 0.05);
  float fade = smoothstep(0.2, 0.65, nb[1] + (pr.y - 0.5) * 0.5);
  col = mix(col, vec3(0.43, 0.43, 0.42), fade * 0.6);
  float mossS = smoothstep(0.2, 0.6, nb[3]) * max(slit, (1.0 - smoothstep(0.0, 0.12, 1.0 - cv)) * 0.7);
  col = mix(col, vec3(0.16, 0.2, 0.09), mossS * 0.8);
  vec2 lper = cellsFor(vec2(0.08));
  vec2 lr, lc;
  vec4 lv = voro(uv * lper, lper, 0.9, 9.0, lr, lc);
  float lrad = mix(0.1, 0.32, lv.w);
  float lich = step(lv.z, 0.1) * (1.0 - smoothstep(lrad * 0.7, lrad, lv.x + 0.08 * nb[4]));
  col = mix(col, vec3(0.62, 0.63, 0.55), lich * 0.6);
  col *= 1.0 - smoothstep(0.85, 1.0, cv) * 0.25 - slit * 0.5;
  float damp = sat(0.4 + nb[5] * 1.3);
  float r = mix(0.5, 0.8, fade) - damp * 0.12;
  r = mix(r, 0.85, max(lich, mossS));
  s.col = col; s.h = h; s.r = r; s.ao = 1.0 - smoothstep(0.85, 1.0, cv) * 0.5 - slit * 0.5;
}
`;

// Corrugated painted steel roofing (namiita), 26 waves per 2 m along u, rust. Tile 2 x 2 m.
export const ROOF_METAL = /* glsl */`
void surf(vec2 uv, vec2 m, inout S s) {
  q(0, vec2(0.4), 3, 1.0); q(1, vec2(0.25), 4, 2.0); q(2, vec2(0.01), 3, 3.0); q(3, vec2(0.012, 0.5), 3, 4.0);
  q(4, vec2(0.08), 3, 5.0); q(5, vec2(0.7), 3, 6.0);
  run(uv, 0, 6);
  float pitch = uTile.x / 26.0;
  float w = sin(TAU * m.x / pitch);
  float h = w * 0.009 + nb[2] * 0.00005;
  float wi = floor(m.x / pitch);
  float cx = m.x - (wi + 0.25) * pitch;
  float rowC = floor((m.y - 0.5) / 1.0 + 0.5);
  float dy = m.y - (0.5 + rowC * 1.0);
  vec2 nid = vec2(wi, rowC);
  vec2 nr = hcell(nid, vec2(26.0, 2.0), 7.0);
  float onNail = step(0.5, mod(wi, 3.0)) * 0.0 + (mod(wi, 3.0) < 0.5 ? 1.0 : 0.0);
  float nd = length(vec2(cx, dy));
  float nail = onNail * (1.0 - smoothstep(0.004, 0.006, nd));
  h += nail * 0.002;
  float halo = onNail * (1.0 - smoothstep(0.006, 0.025, nd)) * nr.x;
  float rs = onNail * step(dy, 0.0) * exp(dy / (0.1 + 0.5 * nr.y)) * (1.0 - smoothstep(0.002, 0.012, abs(cx))) * step(0.3, nr.x);
  float rust = smoothstep(0.45, 0.9, nb[1] - w * 0.1 + nb[3] * 0.3) * (0.6 + 0.3 * nb[2]);
  rust = sat(max(rust, max(halo, rs)));
  float peel = smoothstep(0.55, 0.75, nb[4]) * (1.0 - rust);
  vec3 paint = uC0 * (1.0 + nb[0] * 0.08) * (1.0 + w * 0.04);
  paint = mix(paint, paint * 1.15 + 0.04, smoothstep(0.2, 0.7, nb[0]) * 0.4);
  vec3 col = mix(paint, vec3(0.55, 0.56, 0.55), peel);
  col = mix(col, rustCol(nb[2] * 0.5 + nb[1] * 0.3 - 0.2), rust);
  float damp = sat(0.4 + nb[5] * 1.3);
  float r = mix(mix(0.5, 0.42, peel), 0.88, rust) - damp * 0.1;
  float met = mix(mix(0.12, 0.8, peel), 0.0, rust);
  s.col = col; s.h = h; s.r = r; s.m = met; s.ao = 1.0 - sat(-w) * 0.15;
}
`;
