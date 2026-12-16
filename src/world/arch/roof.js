// Roofs: real tile-course geometry (kawara wave + course steps), ridges with noshi stacks and
// onigawara, barge boards, fascia, soffits / exposed rafters, keraba tiles, gutters, downpipes.
// Every builder works in a canonical frame the caller pushes on the kit.
import * as THREE from 'three';
import { clamp, lerp } from './kit.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _1 = new THREE.Vector3(1, 1, 1);
const _e = new THREE.Euler();
function pushPlane(kit, x, y, z, ry, pitch) {
  _e.set(pitch, ry, 0, 'YXZ');
  kit.push(_m.compose(_v.set(x, y, z), _q.setFromEuler(_e), _1));
}

const TSAMP = [0, 0.13, 0.34, 0.55, 0.68, 0.84];
/**
 * Tile surface in the canonical plane frame: x = u (along eave), y = plane normal, z = -v (v up-slope).
 * o: { L, u0a, u1a (range at eave), u0b, u1b (range at top), kind, phase }
 */
export function tilePlane(kit, mat, o) {
  const kind = o.kind || 'kawara';
  if (kind === 'metal') return metalPlane(kit, mat, o);
  const P = kit.part(mat);
  const kaw = kind === 'kawara';
  // Matches the texture library's J-tile cell (0.265 across x 0.235 up-slope; slate courses 0.182)
  // so geometric waves / course steps line up with the albedo + normal maps (UVs in meters, origin at the eave).
  const A = kaw ? 1 : 0, Pw = 0.265, spp = o.spp ?? 7;
  const T = kaw ? 0.024 : 0.011;
  const C = kaw ? 0.235 : 0.182;
  const L = o.L;
  const nC = Math.max(1, Math.ceil(L / C - 0.05));
  const du = Pw / spp;
  // pan (concave, 68 %) + roll (convex, 32 %) like the texture's profile
  const h = (u) => { const t = ((u / Pw) % 1 + 1) % 1; return t < 0.68 ? -Math.sin(Math.PI * t / 0.68) * 0.022 : Math.sin(Math.PI * (t - 0.68) / 0.32) * 0.014; };
  const hp = (u) => { const t = ((u / Pw) % 1 + 1) % 1; return t < 0.68 ? -Math.cos(Math.PI * t / 0.68) * 0.022 * Math.PI / (0.68 * Pw) : Math.cos(Math.PI * (t - 0.68) / 0.32) * 0.014 * Math.PI / (0.32 * Pw); };
  const umin = (v) => lerp(o.u0a, o.u0b, v / L), umax = (v) => lerp(o.u1a, o.u1b, v / L);
  const lipD = kaw ? 0.06 : 0.03;
  const tz = T / C;
  for (let c = 0; c < nC; c++) {
    const v0 = c * C, v1 = Math.min(L, (c + 1) * C);
    const a0 = umin(v0), b0 = umax(v0), a1 = umin(v1), b1 = umax(v1);
    if (b0 - a0 < 0.02) break;
    const us = [a0];
    if (kaw) {
      for (let k = Math.floor(a0 / Pw); k * Pw < b0; k++) for (const tj of TSAMP) {
        const u = (k + tj) * Pw;
        if (u > a0 + 0.012 && u < b0 - 0.012) us.push(u);
      }
    }
    us.push(b0);
    const n = us.length;
    // surface
    const s0 = P.vc;
    for (let i = 0; i < n; i++) {
      const u = us[i], hh = h(u), d = hp(u), l = Math.hypot(d, 1, tz);
      kit.vert(P, u, hh + T, -v0, -d / l, 1 / l, -tz / l, u, v0);
    }
    for (let i = 0; i < n; i++) {
      const u = clamp(us[i], a1, b1), hh = h(u), d = hp(u), l = Math.hypot(d, 1, tz);
      kit.vert(P, u, hh, -v1, -d / l, 1 / l, -tz / l, u, v1);
    }
    for (let i = 0; i < n - 1; i++) { const lo = s0 + i, hi = s0 + n + i; P.idx.push(lo, lo + 1, hi + 1, lo, hi + 1, hi); }
    // butt (course step) or eave lip
    const b = P.vc;
    for (let i = 0; i < n; i++) { const u = us[i]; kit.vert(P, u, c === 0 ? -lipD : h(u), -v0, 0, 0, 1, u, v0 - 0.03); }
    for (let i = 0; i < n; i++) { const u = us[i]; kit.vert(P, u, h(u) + T, -v0, 0, 0.25, 0.97, u, v0); }
    for (let i = 0; i < n - 1; i++) { const lo = b + i, hi = b + n + i; P.idx.push(lo, lo + 1, hi + 1, lo, hi + 1, hi); }
  }
}

/** Standing-seam (瓦棒) metal roof plane. */
function metalPlane(kit, mat, o) {
  const L = o.L;
  kit.quad(mat, [o.u0a, 0, 0], [o.u1a, 0, 0], [o.u1b, 0, -L], [o.u0b, 0, -L]);
  // folded eave edge
  kit.quad(mat, [o.u0a, -0.035, 0.005], [o.u1a, -0.035, 0.005], [o.u1a, 0.0, 0.005], [o.u0a, 0.0, 0.005]);
  const sp = o.seam ?? 0.42;
  for (let u = Math.ceil((o.u0a + 0.1) / sp) * sp; u < o.u1a - 0.1; u += sp) {
    let vmax = L;
    if (o.u0b > o.u0a + 1e-3) vmax = Math.min(vmax, L * (u - o.u0a) / (o.u0b - o.u0a));
    if (o.u1b < o.u1a - 1e-3) vmax = Math.min(vmax, L * (o.u1a - u) / (o.u1a - o.u1b));
    if (vmax < 0.1) continue;
    kit.box(mat, u - 0.022, 0, -vmax, u + 0.022, 0.04, 0.0, 'b');
  }
}

// ---------------------------------------------------------------- ridge pieces
/** Ridge stack along local X at z=0, base at y. kind: kawara | slate | metal */
function ridgeStack(kit, x0, x1, y, R, { layers = 4, oni = true, oniEnds = [true, true] } = {}) {
  const kind = R.kind, mat = R.mat;
  if (kind !== 'kawara') {
    const cm = kind === 'metal' ? mat : (R.capMat || 'metalPaintedDark');
    kit.box(cm, x0, y - 0.04, -0.17, x1, y + 0.07, 0.17);
    kit.box(cm, x0, y + 0.07, -0.03, x1, y + 0.1, 0.03, 'b');
    return y + 0.1;
  }
  kit.box(R.plaster || 'mortarB', x0 + 0.02, y - 0.06, -0.2, x1 - 0.02, y + 0.07, 0.2, 'b');
  let yy = y + 0.06;
  for (let i = 0; i < layers; i++) {
    const w = 0.3 - i * 0.022 + (i % 2) * 0.01;
    kit.box(mat, x0 + 0.01, yy, -w / 2, x1 - 0.01, yy + 0.046, w / 2, 'b');
    yy += 0.047;
  }
  const r = 0.085;
  kit.cyl(mat, [x0, yy + 0.015, 0], [x1, yy + 0.015, 0], r, 10, true);
  const top = yy + 0.015 + r;
  if (oni) for (const [sx, en] of [[-1, oniEnds[0]], [1, oniEnds[1]]]) if (en) onigawara(kit, mat, sx > 0 ? x1 : x0, y - 0.06, top + 0.12, sx);
  return top;
}

/** Onigawara: bell-shaped plate at the ridge end facing ±x, with a bird-horn (鳥衾). */
function onigawara(kit, mat, x, y0, yTop, sx) {
  const hw = 0.25, H = yTop - y0, arcR = hw;
  const yb = H - arcR;
  const prof = [[-hw, 0], [hw, 0], [hw, yb]];
  for (let i = 1; i < 8; i++) { const t = (i / 8) * Math.PI; prof.push([Math.cos(t) * arcR, yb + Math.sin(t) * arcR]); }
  prof.push([-hw, yb]);
  kit.pushT(x, y0, 0);
  const xa = sx > 0 ? -0.07 : -0.03, xb = sx > 0 ? 0.03 : 0.07;
  kit.extrudeX(mat, prof, xa, xb, { closed: true, caps: true });
  // bird horn
  kit.cyl(mat, [0, H - 0.1, 0], [sx * 0.42, H + 0.06, 0], 0.045, 8, true, 0.035);
  // raised rim
  kit.box(mat, xa - 0.01 * sx, H * 0.25, -0.05, xb + 0.01 * sx, H * 0.6, 0.05);
  kit.pop();
}

// ---------------------------------------------------------------- gutters & downpipes
const GUT = (() => { const p = []; for (let i = 0; i <= 6; i++) { const t = Math.PI + (i / 6) * Math.PI; p.push([Math.cos(t) * 0.06, Math.sin(t) * 0.06]); } return p; })();
/** Half-round gutter along local X at (z,y) = (zc, yc) (top rim). */
export function gutterX(kit, mat, x0, x1, yc, zc) {
  kit.pushT(0, yc, zc);
  kit.extrudeX(mat, GUT, x0, x1);                      // outer surface
  kit.extrudeX(mat, GUT.slice().reverse(), x0, x1);    // inner surface
  kit.box(mat, x0, -0.006, 0.055, x1, 0.008, 0.07);  // rolled rim
  kit.pop();
  // end caps (both faces)
  for (const x of [x0, x1]) {
    kit.pushT(x, yc, zc, -Math.PI / 2);
    const pts = GUT.map(([a, b]) => [a, b, 0]);
    kit.poly(mat, pts); kit.poly(mat, pts.slice().reverse());
    kit.pop();
  }
}

/** Downpipe from a gutter outlet (x, yTop, zOut) to the wall (zWall) and down to yBot. All local. */
export function downpipe(kit, mat, x, yTop, zOut, zWall, yBot) {
  const r = 0.03, zw = zWall + 0.06;
  const y1 = yTop - 0.12, y2 = y1 - Math.max(0.25, (zOut - zw) * 0.9);
  kit.cyl(mat, [x, yTop + 0.02, zOut], [x, y1, zOut], r * 1.15, 8);
  kit.cyl(mat, [x, y1, zOut], [x, y2, zw], r, 8);
  kit.cyl(mat, [x, y2, zw], [x, yBot + 0.12, zw], r, 8);
  kit.cyl(mat, [x, yBot + 0.12, zw], [x, yBot + 0.02, zw + 0.1], r, 8);
  for (let y = y2 - 0.4; y > yBot + 0.4; y -= 1.1) {
    kit.box(mat, x - 0.04, y - 0.015, zWall, x + 0.04, y + 0.015, zw + 0.035);
  }
}

// ---------------------------------------------------------------- gable roof
/**
 * Canonical: ridge along X, walls x in [-lx/2, lx/2], z in [-dz/2, dz/2], wall top at y = H.
 * R: { lx, dz, H, pitch, oe, ob, mat, kind, trim, soffit, rafters, gutter, ground, downpipes:[...], layers }
 */
export function gableRoof(kit, R) {
  const t = Math.tan(R.pitch), c = Math.cos(R.pitch);
  const half = R.dz / 2, hx = R.lx / 2, ob = R.ob, oe = R.oe;
  const Th = R.kind === 'kawara' ? 0.2 : 0.14, dy = Th / c;
  const yU = (z) => R.H + t * (half - Math.abs(z));
  const yS = (z) => yU(z) + dy;
  const ze = half + oe, yUe = yU(ze), ySe = yS(ze);
  const X0 = -hx - ob, X1 = hx + ob, W = X1 - X0;
  const ext = 0.05;
  const L = (ze + ext) / c;
  const phase = R.phase || 0;
  // tile planes
  pushPlane(kit, X0, ySe - ext * t, ze + ext, 0, R.pitch);
  tilePlane(kit, R.mat, { L, u0a: 0, u1a: W, u0b: 0, u1b: W, kind: R.kind, phase });
  kit.pop();
  pushPlane(kit, X1, ySe - ext * t, -ze - ext, Math.PI, R.pitch);
  tilePlane(kit, R.mat, { L, u0a: 0, u1a: W, u0b: 0, u1b: W, kind: R.kind, phase: phase + 0.1 });
  kit.pop();
  const kaw = R.kind === 'kawara';
  const surf = kaw ? 0.045 : 0.02;
  // ridge
  const ridgeTop = ridgeStack(kit, X0 - (kaw ? 0.02 : 0), X1 + (kaw ? 0.02 : 0), yS(0) + surf * 0.5, R, { layers: R.layers ?? 4, oni: kaw });
  // fascia + soffit + gutters (front & back)
  for (const sz of [1, -1]) {
    const zf = sz * ze;
    kit.box(R.trim, X0, yUe - 0.07, zf - sz * 0.035, X1, ySe + 0.02, zf, sz > 0 ? 'k' : 'f');
    if (R.rafters) {
      // sloped sheathing + exposed rafters
      if (sz > 0) kit.quad(R.soffit, [X0, yU(half), half], [X1, yU(half), half], [X1, yUe, zf], [X0, yUe, zf]);
      else kit.quad(R.soffit, [X1, yU(half), -half], [X0, yU(half), -half], [X0, yUe, zf], [X1, yUe, zf]);
      const n = Math.floor(R.lx / 0.455);
      for (let i = 0; i <= n; i++) {
        const x = -hx + (i * R.lx) / n;
        kit.beam(R.trim, [x, yU(half - 0.05) - 0.03, sz * (half - 0.05)], [x, yUe - 0.03, zf - sz * 0.03], 0.045, 0.06);
      }
    } else {
      const ys = yUe - 0.07;
      if (sz > 0) kit.quad(R.soffit, [X0, ys, half], [X1, ys, half], [X1, ys, zf], [X0, ys, zf].slice(), null);
      else kit.quad(R.soffit, [X1, ys, -half], [X0, ys, -half], [X0, ys, zf], [X1, ys, zf]);
      // fix facing (soffit must face down)
    }
    if (R.gutter) {
      gutterX(kit, R.gutter, X0 + 0.05, X1 - 0.05, yUe - 0.02, zf + sz * 0.075);
      for (const end of R.downpipes || []) {
        if ((end.side ?? 1) !== sz) continue;
        const x = end.x;
        kit.push(new THREE.Matrix4().makeRotationY(sz > 0 ? 0 : Math.PI));
        const xx = sz > 0 ? x : -x;
        downpipe(kit, R.gutter, xx, yUe - 0.06, ze + 0.075, half, R.ground);
        kit.pop();
      }
    }
  }
  // gable ends: barge boards, verge soffit, keraba, purlin ends
  for (const sx of [-1, 1]) {
    const xb = sx * (hx + ob);
    for (const sz of [-1, 1]) {
      const a = [xb - sx * 0.02, ySe - 0.13, sz * ze], b = [xb - sx * 0.02, yS(0) - 0.13 + 0.02, 0];
      kit.beam(R.trim, a, b, 0.04, 0.27);
      // verge soffit (faces down)
      const xi = sx * hx, xo = xb - sx * 0.04;
      const p0 = [xi, yU(sz * half) - 0.005, sz * half], p1 = [xo, yU(sz * half) - 0.005, sz * half];
      const p2 = [xo, yU(0) - 0.005, 0], p3 = [xi, yU(0) - 0.005, 0];
      const pts = [p0, p1, p2, p3];
      if (sx * sz < 0) kit.quad(R.soffit, ...pts); else kit.quad(R.soffit, p3, p2, p1, p0);
      if (kaw) {
        const k0 = [xb - sx * 0.09, ySe + 0.03, sz * (ze + 0.05)], k1 = [xb - sx * 0.09, yS(0) + 0.05, 0];
        kit.beam(R.mat, k0, k1, 0.25, 0.13);
      } else {
        const k0 = [xb, ySe + 0.0, sz * (ze + 0.02)], k1 = [xb, yS(0) + 0.0, 0];
        kit.beam(R.kind === 'metal' ? R.mat : (R.capMat || 'metalPaintedDark'), k0, k1, 0.06, 0.1);
      }
    }
    if (R.rafters) {
      for (const zz of [0, half * 0.5, -half * 0.5]) {
        const y = yU(zz) - 0.06;
        kit.box(R.trim, Math.min(sx * hx, xb - sx * 0.06), y - 0.06, zz - 0.06, Math.max(sx * hx, xb - sx * 0.06), y + 0.06, zz + 0.06);
      }
    }
  }
  return { eaveY: yUe - 0.07, ridgeTop, yU, yS, ze };
}

// ---------------------------------------------------------------- hip roof
/** Canonical hip roof: long axis X (lx >= dz). */
export function hipRoof(kit, R) {
  const t = Math.tan(R.pitch), c = Math.cos(R.pitch);
  const hx = R.lx / 2, half = R.dz / 2, oe = R.oe;
  const Th = R.kind === 'kawara' ? 0.2 : 0.14, dy = Th / c;
  const Ex = hx + oe, Ez = half + oe;
  const r = Math.max(0, hx - half);
  const yUe = R.H - t * oe, ySe = yUe + dy;
  const ext = 0.05;
  const L = (Ez + ext) / c;
  const yTopS = ySe + t * Ez;
  const E2x = Ex + ext, E2z = Ez + ext;
  const y0 = ySe - ext * t;
  const kaw = R.kind === 'kawara';
  // front/back trapezoids
  for (const sz of [1, -1]) {
    pushPlane(kit, sz * -E2x, y0, sz * E2z, sz > 0 ? 0 : Math.PI, R.pitch);
    tilePlane(kit, R.mat, { L, u0a: 0, u1a: 2 * E2x, u0b: E2x - r, u1b: E2x + r, kind: R.kind, phase: R.phase || 0 });
    kit.pop();
  }
  // end triangles
  for (const sx of [1, -1]) {
    pushPlane(kit, sx * E2x, y0, sx * E2z, sx > 0 ? Math.PI / 2 : -Math.PI / 2, R.pitch);
    tilePlane(kit, R.mat, { L, u0a: 0, u1a: 2 * E2z, u0b: E2z, u1b: E2z, kind: R.kind, phase: 0.05 });
    kit.pop();
  }
  const surf = kaw ? 0.045 : 0.02;
  // hips
  const hipMat = kaw ? R.mat : (R.kind === 'metal' ? R.mat : (R.capMat || 'metalPaintedDark'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const a = [sx * (Ex + 0.02), ySe + surf, sz * (Ez + 0.02)], b = [sx * r, yTopS + surf, 0];
    if (kaw) {
      kit.beam('mortarB', a, b, 0.3, 0.1, [0, 1, 0]);
      kit.beam(R.mat, [a[0], a[1] + 0.07, a[2]], [b[0], b[1] + 0.07, b[2]], 0.24, 0.05);
      kit.beam(R.mat, [a[0], a[1] + 0.12, a[2]], [b[0], b[1] + 0.12, b[2]], 0.21, 0.05);
      kit.cyl(R.mat, [a[0], a[1] + 0.17, a[2]], [b[0], b[1] + 0.17, b[2]], 0.075, 8, true);
    } else kit.beam(hipMat, [a[0], a[1] + 0.02, a[2]], [b[0], b[1] + 0.02, b[2]], 0.26, 0.08);
  }
  let ridgeTop = yTopS + 0.2;
  if (r > 0.05) ridgeTop = ridgeStack(kit, -r - 0.12, r + 0.12, yTopS + surf * 0.5, R, { layers: (R.layers ?? 4) - 1, oni: kaw });
  // fascia, soffit, gutters on 4 sides
  const ys = yUe - 0.07;
  kit.box(R.trim, -Ex, yUe - 0.07, Ez - 0.035, Ex, ySe + 0.02, Ez, 'k');
  kit.box(R.trim, -Ex, yUe - 0.07, -Ez, Ex, ySe + 0.02, -Ez + 0.035, 'f');
  kit.box(R.trim, Ex - 0.035, yUe - 0.07, -Ez, Ex, ySe + 0.02, Ez, 'l');
  kit.box(R.trim, -Ex, yUe - 0.07, -Ez, -Ex + 0.035, ySe + 0.02, Ez, 'r');
  // soffit ring (faces down)
  kit.quad(R.soffit, [-Ex, ys, Ez], [-hx, ys, half], [hx, ys, half], [Ex, ys, Ez]);
  kit.quad(R.soffit, [Ex, ys, -Ez], [hx, ys, -half], [-hx, ys, -half], [-Ex, ys, -Ez]);
  kit.quad(R.soffit, [Ex, ys, Ez], [hx, ys, half], [hx, ys, -half], [Ex, ys, -Ez]);
  kit.quad(R.soffit, [-Ex, ys, -Ez], [-hx, ys, -half], [-hx, ys, half], [-Ex, ys, Ez]);
  if (R.gutter) {
    gutterX(kit, R.gutter, -Ex, Ex, yUe - 0.02, Ez + 0.075);
    gutterX(kit, R.gutter, -Ex, Ex, yUe - 0.02, -Ez - 0.075);
    kit.pushT(0, 0, 0, Math.PI / 2);
    gutterX(kit, R.gutter, -Ez, Ez, yUe - 0.02, Ex + 0.075);
    gutterX(kit, R.gutter, -Ez, Ez, yUe - 0.02, -Ex - 0.075);
    kit.pop();
    for (const end of R.downpipes || []) {
      const sz = end.side ?? 1;
      kit.push(new THREE.Matrix4().makeRotationY(sz > 0 ? 0 : Math.PI));
      downpipe(kit, R.gutter, sz > 0 ? end.x : -end.x, yUe - 0.06, Ez + 0.075, half, R.ground);
      kit.pop();
    }
  }
  return { eaveY: ys, ridgeTop };
}

// ---------------------------------------------------------------- pent / shed roof
/**
 * Canonical: attached to a wall in plane z = 0 facing +z. x in [x0, x1]. Tile base at the wall: yTop.
 * R: { x0, x1, yTop, dp, pitch, mat, kind, trim, soffit, gutter, brackets, ground, downpipes, flash }
 */
export function pentRoof(kit, R) {
  const t = Math.tan(R.pitch), c = Math.cos(R.pitch);
  const Th = R.kind === 'kawara' ? 0.13 : 0.1, dy = Th / c;
  const ext = 0.05;
  const yEs = R.yTop - t * R.dp;                // tile base at eave line
  const L = (R.dp + ext) / c;
  const W = R.x1 - R.x0;
  pushPlane(kit, R.x0, yEs - ext * t, R.dp + ext, 0, R.pitch);
  tilePlane(kit, R.mat, { L, u0a: 0, u1a: W, u0b: 0, u1b: W, kind: R.kind, phase: R.phase || 0 });
  kit.pop();
  const kaw = R.kind === 'kawara';
  // wall flashing (雨押え)
  kit.box(R.flash || 'metalGalv', R.x0 - 0.02, R.yTop - 0.02, 0, R.x1 + 0.02, R.yTop + (kaw ? 0.12 : 0.08), 0.07, 'b');
  // underside
  const yUw = R.yTop - dy, yUe = yEs - dy;
  kit.quad(R.soffit, [R.x0, yUw - 0.001, 0], [R.x1, yUw - 0.001, 0], [R.x1, yUe - 0.001, R.dp], [R.x0, yUe - 0.001, R.dp]);
  // fascia
  kit.box(R.trim, R.x0 - 0.03, yUe - 0.05, R.dp - 0.035, R.x1 + 0.03, yEs + 0.02, R.dp, 'k');
  // side barge boards + keraba
  for (const x of [R.x0, R.x1]) {
    const sx = x === R.x0 ? -1 : 1;
    kit.beam(R.trim, [x + sx * 0.015, yEs - 0.08, R.dp], [x + sx * 0.015, R.yTop - 0.08, 0.0], 0.035, 0.2);
    if (kaw) kit.beam(R.mat, [x - sx * 0.08, yEs + 0.03, R.dp + 0.05], [x - sx * 0.08, R.yTop + 0.03, 0.02], 0.22, 0.12);
    else kit.beam(R.kind === 'metal' ? R.mat : 'metalPaintedDark', [x, yEs + 0.01, R.dp + 0.02], [x, R.yTop + 0.01, 0.02], 0.05, 0.08);
  }
  if (R.brackets) {
    for (const x of R.brackets) {
      kit.beam(R.trim, [x, yUw - 0.65, 0.02], [x, yUe - 0.03, R.dp - 0.15], 0.06, 0.08);
      kit.beam(R.trim, [x, yUe - 0.05, 0.0], [x, yUe - 0.05, R.dp - 0.04], 0.06, 0.07);
    }
  }
  if (R.gutter) {
    gutterX(kit, R.gutter, R.x0 - 0.02, R.x1 + 0.02, yUe + 0.03, R.dp + 0.075);
    for (const x of R.downpipes || []) downpipe(kit, R.gutter, x, yUe - 0.01, R.dp + 0.075, R.dpWall ?? 0, R.ground);
  }
  return { eaveY: yUe - 0.05 };
}
