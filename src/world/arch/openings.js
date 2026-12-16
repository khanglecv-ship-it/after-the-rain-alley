// Walls with real openings, window units (aluminium sash, wooden lattice, frosted + grille,
// lit interiors), entrance doors, wall lamps. All functions work in a FACADE frame:
// wall plane z = 0 facing +z, u = local x (to the right seen from outside), v = local y (up).
import * as THREE from 'three';
import { pentRoof } from './roof.js';

let litGlassMat = null;
export function getLitGlass() {
  if (!litGlassMat) {
    litGlassMat = new THREE.MeshStandardMaterial({ color: 0x0a0c0e, roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.18, depthWrite: false });
    litGlassMat.name = 'archLitGlass';
  }
  return litGlassMat;
}

const q2 = (x) => Math.round(x * 20) / 20;
/** Emissive material helpers (quantized so the number of variants / draw calls stays small). */
export function litMat(kit, key, tint, level) {
  return kit.getMat(key, { tint, level: Math.round(level * 4) / 4 || 0.25 });
}

// ------------------------------------------------------------------ wall with openings
/**
 * Single-sided wall surface u in [u0,u1], v in [v0,v1] at z = 0, minus rectangular openings.
 * style: { lap: board height for horizontal lap siding (下見板), battens: spacing for vertical battens, vboard: vertical board width }
 */
export function wallWithOpenings(kit, mat, u0, u1, v0, v1, openings = [], style = {}) {
  const us = new Set([u0, u1]), vs = new Set([v0, v1]);
  const ops = [];
  for (const o of openings) {
    const a = Math.max(u0, o.u0), b = Math.min(u1, o.u1), c = Math.max(v0, o.v0), d = Math.min(v1, o.v1);
    if (b - a < 0.01 || d - c < 0.01) continue;
    ops.push([a, b, c, d]); us.add(a); us.add(b); vs.add(c); vs.add(d);
  }
  const U = [...us].sort((a, b) => a - b), V = [...vs].sort((a, b) => a - b);
  for (let j = 0; j < V.length - 1; j++) {
    const va = V[j], vb = V[j + 1];
    if (vb - va < 1e-4) continue;
    const vm = (va + vb) / 2;
    let start = null;
    for (let i = 0; i <= U.length - 1; i++) {
      let filled = false;
      if (i < U.length - 1) {
        const um = (U[i] + U[i + 1]) / 2;
        filled = U[i + 1] - U[i] > 1e-4 && !ops.some(o => um > o[0] && um < o[1] && vm > o[2] && vm < o[3]);
      }
      if (filled && start === null) start = U[i];
      if (!filled && start !== null) { cell(kit, mat, start, U[i], va, vb, style); start = null; }
    }
  }
  if (style.battens) {
    const bm = style.battenMat || mat;
    // texture battens sit at u = 0.455 + k*0.91 (UV = local x + kit.uo)
    const sp = style.battens;
    const first = u0 + ((((0.455 - kit.uo - u0) % sp) + sp) % sp);
    for (let u = first; u < u1 - 0.05; u += sp) {
      if (u < u0 + 0.05) continue;
      // split battens around openings
      let segs = [[v0, v1]];
      for (const o of ops) if (u > o[0] - 0.03 && u < o[1] + 0.03) segs = segs.flatMap(([a, b]) => [[a, Math.min(b, o[2])], [Math.max(a, o[3]), b]]).filter(([a, b]) => b - a > 0.05);
      for (const [a, b] of segs) kit.box(bm, u - 0.022, a, 0, u + 0.022, b, 0.04, 'bk');
    }
  }
}
function cell(kit, mat, ua, ub, va, vb, st) {
  if (st.lap) {
    // board edges where (v + kit.vo) is a multiple of the board height (matches the siding texture)
    const bh = st.lap, s = 0.018, vo = kit.vo;
    const k0 = Math.floor((va + vo) / bh), k1 = Math.ceil((vb + vo) / bh);
    for (let k = k0; k < k1; k++) {
      const e0 = k * bh - vo;
      const ya = Math.max(va, e0), yb = Math.min(vb, e0 + bh);
      if (yb - ya < 1e-4) continue;
      const za = s * (1 - (ya - e0) / bh), zb = s * (1 - (yb - e0) / bh);
      kit.quad(mat, [ua, ya, za], [ub, ya, za], [ub, yb, zb], [ua, yb, zb]);
      if (Math.abs(ya - e0) < 1e-4) kit.quad(mat, [ua, ya, 0], [ub, ya, 0], [ub, ya, za], [ua, ya, za]);
    }
  } else if (st.vboard) {
    const bw = st.vboard;
    const k0 = Math.floor(ua / bw), k1 = Math.ceil(ub / bw);
    for (let k = k0; k < k1; k++) {
      const xa = Math.max(ua, k * bw), xb = Math.min(ub, (k + 1) * bw);
      if (xb - xa < 1e-4) continue;
      const z = ((k * 7919) % 5) * 0.003;
      kit.quad(mat, [xa, va, z], [xb, va, z], [xb, vb, z], [xa, vb, z]);
      if (z > 0.001) kit.quad(mat, [xb, va, 0], [xb, va, z], [xb, vb, z], [xb, vb, 0]);
    }
  } else {
    kit.quad(mat, [ua, va, 0], [ub, va, 0], [ub, vb, 0], [ua, vb, 0]);
  }
}

/** Reveal (jambs) of an opening, depth d into the wall. */
export function reveal(kit, mat, x0, x1, y0, y1, d, sill = true) {
  kit.quad(mat, [x0, y0, 0], [x0, y0, -d], [x0, y1, -d], [x0, y1, 0]);           // left jamb faces +x
  kit.quad(mat, [x1, y0, -d], [x1, y0, 0], [x1, y1, 0], [x1, y1, -d]);           // right jamb faces -x
  kit.quad(mat, [x0, y1, 0], [x0, y1, -d], [x1, y1, -d], [x1, y1, 0].slice());    // head faces down
  if (sill) kit.quad(mat, [x0, y0, -d], [x0, y0, 0], [x1, y0, 0], [x1, y0, -d]);   // sill faces up
}

// ------------------------------------------------------------------ windows
/**
 * W: { x, y, w, h, kind: 'slide'|'lattice'|'frosted'|'fix', frame, recess, lit, grille, hood, shutter, reveal }
 * lit: { style: 'room'|'curtain'|'shoji'|'glow', tint, level }
 * Returns optional light descriptor seed { local: [x,y,z], tint, size } in facade coords.
 */
export function windowUnit(kit, W, rng) {
  const { x, y, w, h } = W;
  const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h;
  const rec = W.recess ?? 0.07;
  const fm = W.frame || 'aluminum';
  const rm = W.reveal || fm;
  reveal(kit, rm, x0, x1, y, y1, rec, true);
  // outer frame
  const fd = rec + 0.075, fb = 0.035;
  kit.box(fm, x0, y1 - fb, -fd, x1, y1, -rec, 'f');
  kit.box(fm, x0, y, -fd, x1, y + 0.045, -rec + 0.005);
  kit.box(fm, x0, y, -fd, x0 + fb, y1, -rec, 'f');
  kit.box(fm, x1 - fb, y, -fd, x1, y1, -rec, 'f');
  kit.box(fm, x0, y + 0.045, -rec - 0.035, x1, y + 0.06, -rec - 0.03);  // track lip
  // exterior sill flashing
  kit.box(W.sillMat || fm, x0 - 0.03, y - 0.035, -rec, x1 + 0.03, y + 0.002, 0.045);
  const lit = W.lit;
  const kind = W.kind || 'slide';
  // glass material
  let gmat;
  if (kind === 'frosted' || kind === 'lattice') gmat = lit ? litMat(kit, 'shojiLit', lit.tint, (lit.level ?? 1) * (kind === 'lattice' ? 0.75 : 0.55)) : 'glassFrosted';
  else gmat = lit ? null : 'glass';
  if (lit && lit.style === 'shoji') gmat = null;
  // panes
  const n = W.panes || (w > 2.2 ? 4 : (w < 0.7 || kind === 'fix' ? 1 : 2));
  const ix0 = x0 + fb, ix1 = x1 - fb, iy0 = y + 0.045, iy1 = y1 - fb;
  const pw = (ix1 - ix0) / n;
  const pf = kind === 'lattice' ? 0.04 : 0.03;
  const pm = W.paneMat || fm;
  for (let i = 0; i < n; i++) {
    const front = (i % 2 === 0) !== (n === 4 && i >= 2);
    const zA = front ? -rec - 0.01 : -rec - 0.042, zB = zA - 0.028;
    const a = ix0 + i * pw - (i > 0 ? 0.015 : 0), b = ix0 + (i + 1) * pw + (i < n - 1 ? 0.015 : 0);
    kit.box(pm, a, iy0, zB, a + pf, iy1, zA, 'k');
    kit.box(pm, b - pf, iy0, zB, b, iy1, zA, 'k');
    kit.box(pm, a + pf, iy1 - pf, zB, b - pf, iy1, zA, 'k');
    kit.box(pm, a + pf, iy0, zB, b - pf, iy0 + pf * 1.3, zA, 'k');
    const gz = (zA + zB) / 2;
    if (gmat) kit.quad(gmat, [a + pf, iy0 + pf, gz], [b - pf, iy0 + pf, gz], [b - pf, iy1 - pf, gz], [a + pf, iy1 - pf, gz]);
    else if (lit) kit.quad(getLitGlass(), [a + pf, iy0 + pf, gz], [b - pf, iy0 + pf, gz], [b - pf, iy1 - pf, gz], [a + pf, iy1 - pf, gz]);
    if (kind === 'lattice') {
      // wooden lattice (組子): horizontal + vertical muntins
      const nh = Math.max(2, Math.round((iy1 - iy0) / 0.3)), nv = Math.max(1, Math.round((b - a) / 0.32));
      for (let k = 1; k < nh; k++) { const yy = iy0 + ((iy1 - iy0) * k) / nh; kit.box(pm, a + pf, yy - 0.011, gz - 0.006, b - pf, yy + 0.011, zA + 0.004, 'k'); }
      for (let k = 1; k < nv; k++) { const xx = a + ((b - a) * k) / nv; kit.box(pm, xx - 0.011, iy0 + pf, gz - 0.006, xx + 0.011, iy1 - pf, zA + 0.004, 'k'); }
    }
  }
  // interior / shoji / curtains for lit clear windows
  let light = null;
  if (lit) {
    const back = -rec - 0.08;
    const tint = lit.tint, lvl = lit.level ?? 1;
    if (lit.style === 'shoji') {
      const sm = litMat(kit, 'shojiLit', tint, lvl * 0.8);
      const z = back - 0.06;
      kit.quad(sm, [x0, y - 0.05, z], [x1, y - 0.05, z], [x1, y1 + 0.05, z], [x0, y1 + 0.05, z]);
      const lm = 'woodTrim';
      const nh = Math.max(3, Math.round(h / 0.27)), nv = Math.max(2, Math.round(w / 0.3));
      for (let k = 1; k < nh; k++) { const yy = y + (h * k) / nh; kit.box(lm, x0, yy - 0.008, z, x1, yy + 0.008, z + 0.02, 'k'); }
      for (let k = 1; k < nv; k++) { const xx = x0 + (w * k) / nv; kit.box(lm, xx - 0.008, y, z, xx + 0.008, y1, z + 0.02, 'k'); }
    } else if (lit.style === 'curtain' && kind !== 'frosted' && kind !== 'lattice') {
      curtain(kit, litMat(kit, 'curtainLit', lit.ctint ?? tint, lvl), x0 - 0.05, x1 + 0.05, y - 0.05, y1 + 0.05, back - 0.04, rng, 1);
    } else if (kind !== 'frosted' && kind !== 'lattice') {
      const depth = 1.4 + rng() * 1.4;
      const bm = litMat(kit, 'windowLit', tint, lvl), sm2 = litMat(kit, 'windowLit', tint, lvl * 0.5);
      const zb = back - depth, ex = 0.7;
      const rx0 = x0 - ex, rx1 = x1 + ex, ry0 = y - 0.9, ry1 = y1 + 0.35;
      kit.quad(bm, [rx0, ry0, zb], [rx1, ry0, zb], [rx1, ry1, zb], [rx0, ry1, zb]);
      kit.quad(sm2, [rx0, ry0, back], [rx0, ry0, zb], [rx0, ry1, zb], [rx0, ry1, back]);
      kit.quad(sm2, [rx1, ry0, zb], [rx1, ry0, back], [rx1, ry1, back], [rx1, ry1, zb]);
      kit.quad(sm2, [rx0, ry1, back], [rx0, ry1, zb], [rx1, ry1, zb], [rx1, ry1, back]);
      kit.quad(litMat(kit, 'windowLit', tint, lvl * 0.25), [rx0, ry0, zb], [rx0, ry0, back], [rx1, ry0, back], [rx1, ry0, zb]);
      // silhouettes: shelf / lamp shade / furniture
      const dm = 'woodTrim';
      if (rng() < 0.6) { const fx = x0 + rng() * w * 0.6, fw = 0.4 + rng() * 0.6, fh = 0.4 + rng() * 0.7; kit.box(dm, fx, ry0, zb + 0.2, fx + fw, y + fh - 0.5, zb + 0.6); }
      if (rng() < 0.45) { const lx = x + (rng() - 0.5) * w * 0.6, ly = y1 - 0.15 - rng() * 0.2; kit.cyl('plasticWhite', [lx, ly, zb * 0.5], [lx, ly + 0.14, zb * 0.5], 0.09, 8, true, 0.2 * 0.5); kit.cyl('wire', [lx, ly + 0.14, zb * 0.5], [lx, ry1, zb * 0.5], 0.005, 3); }
      if (rng() < 0.75) {
        const cm = litMat(kit, 'curtainLit', lit.ctint ?? tint, lvl);
        const f1 = 0.12 + rng() * 0.3, f2 = 0.12 + rng() * 0.3;
        curtain(kit, cm, x0 - 0.06, x0 + w * f1, y - 0.06, y1 + 0.06, back - 0.03, rng, 1);
        curtain(kit, cm, x1 - w * f2, x1 + 0.06, y - 0.06, y1 + 0.06, back - 0.03, rng, 1);
      }
    }
    light = { local: [x, y + h * 0.5, 0.3], target: [x, y - 2.2, 2.6], tint, area: w * h, level: lvl };
  }
  // shutter box (戸袋) + rails, amado
  if (W.shutter) {
    const S = W.shutter, sm = S.mat || 'metalPaintedWhite';
    const bw = Math.min(0.95, w / 2 + 0.06);
    const sx0 = S.side > 0 ? x1 + 0.02 : x0 - 0.02 - bw, sx1 = sx0 + bw;
    kit.box(sm, sx0, y - 0.08, 0, sx1, y1 + 0.14, 0.17, 'k');
    for (let k = 1; k < 5; k++) { const yy = y - 0.08 + ((h + 0.22) * k) / 5; kit.box(sm, sx0 + 0.01, yy - 0.012, 0.17, sx1 - 0.01, yy + 0.012, 0.18, 'bk'); }
    const ra = Math.min(x0, sx0) - 0.02, rb = Math.max(x1, sx1) + 0.02;
    kit.box(sm, ra, y1 + 0.02, 0, rb, y1 + 0.14, 0.16, 'k');
    kit.box(sm, ra, y - 0.08, 0, rb, y - 0.035, 0.14, 'k');
    if (S.closed) {
      const pm2 = S.panelMat || sm;
      kit.box(pm2, x0 - 0.01, y - 0.035, 0.05, x1 + 0.01, y1 + 0.02, 0.075, 'k');
      for (let yy = y + 0.12; yy < y1 - 0.05; yy += 0.15) kit.box(pm2, x0, yy - 0.01, 0.075, x1, yy + 0.01, 0.085, 'bk');
      for (let k = 1; k < Math.round(w / 0.9); k++) { const xx = x0 + (w * k) / Math.round(w / 0.9); kit.box(pm2, xx - 0.008, y, 0.075, xx + 0.008, y1, 0.09, 'bk'); }
      light = null;
    }
  }
  // security grille (面格子)
  if (W.grille) {
    const gm = W.grilleMat || fm, gz0 = 0.05, gz1 = 0.085;
    kit.box(gm, x0 - 0.04, y - 0.03, gz0, x1 + 0.04, y, gz1);
    kit.box(gm, x0 - 0.04, y1, gz0, x1 + 0.04, y1 + 0.03, gz1);
    kit.box(gm, x0 - 0.04, y, gz0, x0 - 0.01, y1, gz1);
    kit.box(gm, x1 + 0.01, y, gz0, x1 + 0.04, y1, gz1);
    const nb = Math.max(2, Math.round(w / 0.1));
    for (let k = 1; k < nb; k++) { const xx = x0 + (w * k) / nb; kit.box(gm, xx - 0.009, y, gz0 + 0.008, xx + 0.009, y1, gz1 - 0.008, 'tb'); }
    for (const yy of [y + 0.04, y1 - 0.04]) for (const xx of [x0 - 0.025, x1 + 0.025]) kit.box(gm, xx - 0.012, yy - 0.012, 0, xx + 0.012, yy + 0.012, gz0);
  }
  // hood (庇) above the window
  if (W.hood) {
    const yh = y1 + (W.shutter ? 0.2 : 0.1);
    const hw0 = x0 - 0.15 - (W.shutter && W.shutter.side < 0 ? 0.95 : 0), hw1 = x1 + 0.15 + (W.shutter && W.shutter.side > 0 ? 0.95 : 0);
    if (W.hood === 'tile') {
      kit.pushT(0, 0, 0);
      pentRoof(kit, { x0: hw0, x1: hw1, yTop: yh + 0.28, dp: 0.5, pitch: 0.42, mat: W.hoodMat || 'roofKawara', kind: 'kawara', trim: 'woodTrim', soffit: 'woodTrim', gutter: null, flash: 'metalGalv' });
      kit.pop();
    } else {
      const hm = W.hoodMat || 'metalPaintedWhite', dp = 0.38 + (W.hoodDepth || 0);
      kit.quad(hm, [hw0, yh, dp], [hw1, yh, dp], [hw1, yh + 0.1, 0], [hw0, yh + 0.1, 0]);
      kit.quad(hm, [hw0, yh - 0.035, 0], [hw1, yh - 0.035, 0], [hw1, yh - 0.035, dp], [hw0, yh - 0.035, dp]);
      kit.box(hm, hw0, yh - 0.05, dp - 0.012, hw1, yh + 0.005, dp + 0.008);
      kit.poly(hm, [[hw0, yh - 0.035, 0], [hw0, yh - 0.035, dp], [hw0, yh, dp], [hw0, yh + 0.1, 0]]);
      kit.poly(hm, [[hw1, yh - 0.035, 0], [hw1, yh - 0.035, dp], [hw1, yh, dp], [hw1, yh + 0.1, 0]].reverse());
    }
  }
  return light;
}

/** Folded curtain panel (zigzag) between xa..xb, ya..yb at depth z. */
export function curtain(kit, mat, xa, xb, ya, yb, z, rng, dir = 1) {
  const fw = 0.075, n = Math.max(2, Math.round((xb - xa) / fw));
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const xx = xa + ((xb - xa) * i) / n, zz = z + (i % 2 ? 0.035 : 0);
    if (prev) kit.quad(mat, [prev[0], ya, prev[1]], [xx, ya, zz], [xx, yb, zz], [prev[0], yb, prev[1]]);
    prev = [xx, zz];
  }
}

// ------------------------------------------------------------------ doors
/**
 * Entrance door unit. D: { x, y (threshold), w, h, kind: 'slide'|'hinged', frame, lit, tint, transom, recess }
 */
export function doorUnit(kit, D, rng) {
  const { x, y, w, h } = D;
  const x0 = x - w / 2, x1 = x + w / 2;
  const th = h + (D.transom ? 0.36 : 0);
  const rec = D.recess ?? 0.09;
  const fm = D.frame || 'aluminumBronze';
  reveal(kit, D.reveal || fm, x0, x1, y, y + th, rec, false);
  const fd = rec + 0.09;
  kit.box(fm, x0, y + th - 0.05, -fd, x1, y + th, -rec, 'f');
  kit.box(fm, x0, y + th - 0.045, -fd, x0 + 0.05, y + th, -rec);
  kit.box(fm, x0, y, -fd, x0 + 0.05, y + th, -rec, 'f');
  kit.box(fm, x1 - 0.05, y, -fd, x1, y + th, -rec, 'f');
  kit.box('stainless', x0, y - 0.01, -fd, x1, y + 0.025, -rec + 0.01);   // threshold rail
  const glow = D.lit ? litMat(kit, 'shojiLit', D.tint ?? 0xffc888, D.level ?? 0.6) : 'glassFrosted';
  if (D.transom) {
    const ty = y + h;
    kit.box(fm, x0, ty - 0.02, -fd, x1, ty + 0.03, -rec, 'f');
    kit.quad(glow, [x0 + 0.05, ty + 0.03, -rec - 0.05], [x1 - 0.05, ty + 0.03, -rec - 0.05], [x1 - 0.05, y + th - 0.05, -rec - 0.05], [x0 + 0.05, y + th - 0.05, -rec - 0.05]);
    const nv = Math.round(w / 0.25);
    for (let k = 1; k < nv; k++) { const xx = x0 + (w * k) / nv; kit.box(fm, xx - 0.01, ty + 0.03, -rec - 0.05, xx + 0.01, y + th - 0.05, -rec - 0.03, 'k'); }
  }
  const ix0 = x0 + 0.05, ix1 = x1 - 0.05, iy0 = y + 0.025, iy1 = y + h - 0.02;
  if (D.kind === 'hinged') {
    const lw = Math.min(0.88, ix1 - ix0);
    const side = rng() < 0.5 ? -1 : 1;
    const la = side < 0 ? ix0 : ix1 - lw, lb = la + lw;
    const z = -rec - 0.04;
    kit.box(D.leafMat || fm, la, iy0, z - 0.04, lb, iy1, z, 'k');
    // slim frosted slit
    const sx = la + lw * 0.5;
    kit.box(fm, sx - 0.1, iy0 + 0.35, z, sx + 0.1, iy1 - 0.3, z + 0.012, 'k');
    kit.quad(glow, [sx - 0.07, iy0 + 0.38, z + 0.014], [sx + 0.07, iy0 + 0.38, z + 0.014], [sx + 0.07, iy1 - 0.33, z + 0.014], [sx - 0.07, iy1 - 0.33, z + 0.014]);
    const hx = side < 0 ? lb - 0.09 : la + 0.09;
    kit.box('stainless', hx - 0.015, iy0 + 0.95, z, hx + 0.015, iy0 + 1.1, z + 0.06);
    // fixed side panel (frosted)
    const fa = side < 0 ? lb : ix0, fb = side < 0 ? ix1 : la;
    if (fb - fa > 0.1) {
      kit.box(fm, fa, iy0, z - 0.03, fb, iy0 + 0.2, z, 'k');
      kit.quad(glow, [fa, iy0 + 0.2, z - 0.02], [fb, iy0 + 0.2, z - 0.02], [fb, iy1, z - 0.02], [fa, iy1, z - 0.02]);
      kit.box(fm, side < 0 ? fa : fb - 0.04, iy0, z - 0.03, side < 0 ? fa + 0.04 : fb, iy1, z, 'k');
    }
  } else {
    // two sliding leaves (引き戸) with lattice and frosted glass
    const half = (ix1 - ix0) / 2;
    for (let i = 0; i < 2; i++) {
      const a = ix0 + i * half - (i ? 0.02 : 0), b = ix0 + (i + 1) * half + (i ? 0 : 0.02);
      const zA = i === 0 ? -rec - 0.015 : -rec - 0.055, zB = zA - 0.035;
      const sf = 0.045;
      kit.box(fm, a, iy0, zB, a + sf, iy1, zA, 'k');
      kit.box(fm, b - sf, iy0, zB, b, iy1, zA, 'k');
      kit.box(fm, a + sf, iy1 - sf, zB, b - sf, iy1, zA, 'k');
      kit.box(fm, a + sf, iy0, zB, b - sf, iy0 + 0.22, zA, 'k');
      const gz = (zA + zB) / 2;
      kit.quad(glow, [a + sf, iy0 + 0.22, gz], [b - sf, iy0 + 0.22, gz], [b - sf, iy1 - sf, gz], [a + sf, iy1 - sf, gz]);
      const nh = D.grid === 'h' ? 7 : 5;
      for (let k = 1; k < nh; k++) { const yy = iy0 + 0.22 + ((iy1 - sf - iy0 - 0.22) * k) / nh; kit.box(fm, a + sf, yy - 0.012, gz - 0.005, b - sf, yy + 0.012, zA + 0.003, 'k'); }
      if (D.grid !== 'h') { const xx = (a + b) / 2; kit.box(fm, xx - 0.012, iy0 + 0.22, gz - 0.005, xx + 0.012, iy1 - sf, zA + 0.003, 'k'); }
      // pull handle
      const hx = i === 0 ? b - 0.09 : a + 0.06;
      kit.box('stainless', hx, iy0 + 0.85, zA, hx + 0.03, iy0 + 1.05, zA + 0.012, 'k');
    }
  }
}

/** Wall lamp (bracket + glowing glass). Returns world-space light position (slightly in front). */
export function wallLamp(kit, x, y, style, rng) {
  const hm = style.housing || 'metalPaintedDark';
  const gm = kit.getMat('entranceLamp', { tint: style.tint ?? 0xffc580, level: style.level ?? 1 });
  if (style.kind === 'box') {
    kit.box(hm, x - 0.08, y - 0.13, 0, x + 0.08, y + 0.13, 0.025);
    kit.box(gm, x - 0.065, y - 0.11, 0.025, x + 0.065, y + 0.1, 0.1);
    kit.box(hm, x - 0.075, y + 0.1, 0.02, x + 0.075, y + 0.125, 0.11);
  } else if (style.kind === 'globe') {
    kit.box(hm, x - 0.05, y - 0.07, 0, x + 0.05, y + 0.07, 0.02);
    kit.cyl(gm, [x, y - 0.11, 0.13], [x, y + 0.1, 0.13], 0.075, 10, true, 0.06);
    kit.box(hm, x - 0.015, y - 0.015, 0.02, x + 0.015, y + 0.015, 0.08);
  } else { // lantern on an arm
    kit.box(hm, x - 0.04, y + 0.12, 0, x + 0.04, y + 0.26, 0.02);
    kit.box(hm, x - 0.01, y + 0.2, 0.02, x + 0.01, y + 0.23, 0.17);
    kit.box(hm, x - 0.085, y + 0.11, 0.08, x + 0.085, y + 0.15, 0.25);
    kit.box(gm, x - 0.065, y - 0.12, 0.1, x + 0.065, y + 0.11, 0.23);
    for (const [ax, az] of [[-0.07, 0.09], [0.07, 0.09], [-0.07, 0.24], [0.07, 0.24]]) kit.box(hm, x + ax - 0.008, y - 0.13, az - 0.008, x + ax + 0.008, y + 0.12, az + 0.008);
    kit.box(hm, x - 0.06, y - 0.15, 0.1, x + 0.06, y - 0.12, 0.23);
  }
  return kit.world(x, y, 0.35);
}
