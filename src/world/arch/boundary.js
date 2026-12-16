// Front boundaries (block walls with pierced blocks + coping, block + aluminium fence, weathered
// board fences, hedge bases, parking aprons), gateposts with name / address plates, intercoms,
// mailboxes, gate lamps, hinged / accordion gates; side and back boundary walls.
import * as THREE from 'three';
import { makeRng, rand, pick, LOT_GROUND_Y } from '../layout.js';
import { wpick, clamp } from './kit.js';
import { signPlate } from './signs.js';
import { wallLamp } from './openings.js';

const G = LOT_GROUND_Y;
const Z0 = -0.12, Z1 = 0.0;   // wall thickness band on the property line

/** Concrete block wall along local x at z in [za, zb]. */
export function blockWall(kit, x0, x1, h, rng, { za = Z0, zb = Z1, coping = 'cap', pierced = 0, y0 = -0.03, mat = 'concreteBlock' } = {}) {
  if (x1 - x0 < 0.02) return;
  const top = h;
  const solidTop = pierced ? top - 0.2 : top;
  kit.box(mat, x0, y0, za, x1, solidTop, zb, 'b');
  if (pierced) {
    const mod = 0.4;
    const k0 = Math.floor(x0 / mod), k1 = Math.ceil(x1 / mod);
    for (let k = k0; k < k1; k++) {
      const a = Math.max(x0, k * mod), b = Math.min(x1, (k + 1) * mod);
      if (b - a < 0.01) continue;
      const pr = (k % pierced === 0) && b - a > 0.39;
      if (!pr) { kit.box(mat, a, solidTop, za, b, top, zb, 'b'); continue; }
      const f = 0.035;
      kit.box(mat, a, solidTop, za, b, solidTop + f, zb, 'b');
      kit.box(mat, a, top - f, za, b, top, zb, 'b');
      kit.box(mat, a, solidTop + f, za, a + f, top - f, zb, 'tb');
      kit.box(mat, b - f, solidTop + f, za, b, top - f, zb, 'tb');
      // motif: diamond / cross
      const cx = (a + b) / 2, cy = (solidTop + top) / 2, r = 0.075;
      const motif = (k * 13) % 3;
      if (motif === 0) {
        kit.beam(mat, [cx - r * 1.9, cy, (za + zb) / 2], [cx, cy + r, (za + zb) / 2], 0.025, zb - za, [0, 0, 1]);
        kit.beam(mat, [cx, cy + r, (za + zb) / 2], [cx + r * 1.9, cy, (za + zb) / 2], 0.025, zb - za, [0, 0, 1]);
        kit.beam(mat, [cx + r * 1.9, cy, (za + zb) / 2], [cx, cy - r, (za + zb) / 2], 0.025, zb - za, [0, 0, 1]);
        kit.beam(mat, [cx, cy - r, (za + zb) / 2], [cx - r * 1.9, cy, (za + zb) / 2], 0.025, zb - za, [0, 0, 1]);
      } else if (motif === 1) {
        kit.box(mat, cx - 0.0125, solidTop + f, za, cx + 0.0125, top - f, zb, 'tb');
        kit.box(mat, a + f, cy - 0.0125, za, b - f, cy + 0.0125, zb);
      } else {
        kit.box(mat, cx - 0.06, cy - 0.04, za, cx + 0.06, cy + 0.04, zb);
      }
    }
  }
  if (coping === 'cap') kit.box('concrete', x0 - 0.01, top, za - 0.025, x1 + 0.01, top + 0.05, zb + 0.025);
  else if (coping === 'round') {
    kit.box('concreteOld', x0, top, za - 0.01, x1, top + 0.04, zb + 0.01);
    kit.cyl('concreteOld', [x0, top + 0.04, (za + zb) / 2], [x1, top + 0.04, (za + zb) / 2], (zb - za) / 2 + 0.01, 8, true);
  }
}

/** Aluminium fence along local x from x0 to x1, from y0 to y1, at z. */
function aluFence(kit, x0, x1, y0, y1, z, mat, style) {
  const n = Math.max(1, Math.round((x1 - x0) / 2));
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; kit.box(mat, x - 0.025, y0, z - 0.025, x + 0.025, y1 + 0.02, z + 0.025); }
  kit.box(mat, x0, y1 - 0.04, z - 0.02, x1, y1, z + 0.02);
  kit.box(mat, x0, y0 + 0.04, z - 0.015, x1, y0 + 0.08, z + 0.015);
  if (style === 'louver') {
    for (let y = y0 + 0.14; y < y1 - 0.06; y += 0.11) kit.beam(mat, [x0, y, z], [x1, y, z], 0.06, 0.012, [0, 0.4, 1]);
  } else {
    const nb = Math.round((x1 - x0) / 0.105);
    for (let k = 1; k < nb; k++) { const x = x0 + ((x1 - x0) * k) / nb; kit.box(mat, x - 0.008, y0 + 0.08, z - 0.012, x + 0.008, y1 - 0.04, z + 0.012, 'tb'); }
  }
}

/** Weathered vertical-board fence (ref: tall gray-brown board fences). */
function woodFence(kit, x0, x1, h, rng, z = -0.06) {
  kit.box('concreteOld', x0, -0.03, -0.12, x1, 0.18, 0.0, 'b');
  const np = Math.max(1, Math.round((x1 - x0) / 1.8));
  for (let i = 0; i <= np; i++) { const x = x0 + ((x1 - x0) * i) / np; kit.box('woodTrim', x - 0.045, 0.18, z - 0.1, x + 0.045, h + 0.04, z - 0.01); }
  for (const yy of [0.4, h * 0.55, h - 0.15]) kit.box('woodFence', x0, yy - 0.04, z - 0.04, x1, yy + 0.04, z - 0.01);
  let x = x0;
  while (x < x1 - 0.02) {
    const bw = Math.min(x1 - x, 0.11 + rng() * 0.07);
    const bh = h - rng() * 0.05 - (rng() < 0.08 ? 0.15 : 0);
    const tilt = (rng() - 0.5) * 0.012;
    kit.box('woodFence', x + 0.003, 0.2, z - 0.005 + tilt, x + bw - 0.004, bh, z + 0.012 + tilt, 'b');
    x += bw + (rng() < 0.3 ? 0.012 : 0.002);
  }
  kit.box('woodTrim', x0, h, z - 0.06, x1, h + 0.035, z + 0.025);
}

function gatePost(kit, x, h, mat, rng, w = 0.3) {
  kit.box(mat, x - w / 2, -0.03, -w, x + w / 2, h, 0.0, 'b');
  kit.box(mat === 'woodTrim' ? 'woodTrim' : 'concrete', x - w / 2 - 0.03, h, -w - 0.03, x + w / 2 + 0.03, h + 0.05, 0.03);
}

/**
 * Build the front boundary of a lot (lot-local frame must already be pushed).
 * ext: { l, r } extension along -x / +x to meet the neighbours in the inter-lot gaps.
 */
export function buildFrontBoundary(kit, lot, ext, out, atlas, address) {
  const rng = makeRng((lot.seed * 7 + 11) >>> 0);
  const F = lot.frontage;
  const xL = -F / 2 - ext.l, xR = F / 2 + ext.r;
  const gx = lot.gate.x, gw = lot.gate.width;
  const ga = gx - gw / 2, gb = gx + gw / 2;
  kit.uo = 0.4 * Math.floor(rng() * 12); kit.vo = 0;  // block joints (0.4 x 0.2) line up with wall ends and top
  const ft = lot.frontType;
  const rec = { height: 0 };

  if (gw < 0.1 && ft !== 'open') {
    // closed frontage (filler yards): one continuous tall wall
    blockWall(kit, xL, xR, pick(rng, [1.6, 1.8]), rng, { coping: 'cap', pierced: rng() < 0.4 ? 3 : 0 });
    kit.uo = kit.vo = 0;
    return rec;
  }
  if (ft === 'open') {
    // concrete apron sloping from the channel lids up to the lot ground
    kit.quad('concrete', [xL, 0.065, 0.0], [xR, 0.065, 0.0], [xR, G + 0.004, -0.4], [xL, G + 0.004, -0.4]);
    parkingDetails(kit, lot, rng, atlas, out);
    kit.uo = kit.vo = 0;
    return rec;
  }
  let h, postMat, postH, postW = 0.3;
  const segs = [[xL, ga - (ft === 'woodFence' ? 0.05 : 0.3)], [gb + (ft === 'woodFence' ? 0.05 : 0.3), xR]].filter(s => s[1] - s[0] > 0.05);
  if (ft === 'blockWall') {
    h = lot.cap ? 1.4 : pick(rng, [1.2, 1.4, 1.6, 1.6, 1.8, 1.8]);
    const pierced = rng() < 0.45 ? pick(rng, [2, 3, 4]) : 0;
    const coping = wpick(rng, [['cap', 0.55], ['round', 0.2], ['none', 0.25]]);
    for (const [a, b] of segs) blockWall(kit, a, b, h, rng, { pierced, coping });
    postMat = pick(rng, ['concreteBlock', 'mortar', 'mortarDark', 'stonePaver']);
    postH = h + 0.12;
  } else if (ft === 'blockWallFence') {
    const hb = pick(rng, [0.4, 0.6, 0.6, 0.8]);
    h = hb + rand(rng, 0.7, 0.95);
    const fm = pick(rng, ['aluminum', 'aluminumBronze', 'metalPaintedDark']);
    const style = rng() < 0.35 ? 'louver' : 'bars';
    for (const [a, b] of segs) { blockWall(kit, a, b, hb, rng, { coping: 'cap' }); aluFence(kit, a + 0.05, b - 0.05, hb + 0.05, h, -0.06, fm, style); }
    postMat = pick(rng, ['mortar', 'concreteBlock', 'stonePaver']);
    postH = Math.max(1.3, h);
  } else if (ft === 'woodFence') {
    h = rand(rng, 1.55, 1.9);
    for (const [a, b] of segs) woodFence(kit, a, b, h, rng);
    postMat = 'woodTrim'; postH = h + 0.1; postW = 0.12;
  } else { // hedge: low block base only (vegetation agent plants the hedge)
    h = 0.3;
    for (const [a, b] of segs) blockWall(kit, a, b, 0.3, rng, { coping: 'cap', za: -0.3, zb: 0.0 });
    postMat = pick(rng, ['mortar', 'concreteBlock']);
    postH = 1.25;
  }
  rec.height = h;
  // gateposts
  const pa = ga - postW / 2, pb = gb + postW / 2;
  gatePost(kit, pa, postH, postMat, rng, postW);
  gatePost(kit, pb, postH, postMat, rng, postW);
  out.colliders.push({ lot, local: [pa, -0.15], r: 0.22 }, { lot, local: [pb, -0.15], r: 0.22 });
  // nameplate / address plate / intercom / mailbox on the main post
  const main = rng() < 0.5 ? -1 : 1;
  const mx = main < 0 ? pa : pb;
  const plateZ = 0.0;
  if (ft !== 'woodFence') {
    const nm = atlas.name(lot.seed);
    signPlate(kit, atlas, nm, mx, postH - 0.35, plateZ, 0.1, 0.27, 0.02, nm && nm.style === 'wood' ? 'woodTrim' : 'concrete');
    const ad = atlas.address(address.chome, address.ban);
    signPlate(kit, atlas, ad, mx, postH - 0.68, plateZ, 0.28, 0.093, 0.006, 'signBlue');
    // intercom
    kit.box('plasticGray', mx - 0.05, 1.12, 0, mx + 0.05, 1.28, 0.03);
    kit.box('metalPaintedDark', mx - 0.035, 1.15, 0.03, mx + 0.035, 1.22, 0.035, 'k');
    kit.box('plasticWhite', mx - 0.015, 1.13, 0.03, mx + 0.015, 1.145, 0.04, 'k');
  } else {
    const nm = atlas.name(lot.seed);
    const ax = mx + (main < 0 ? -0.35 : 0.35);
    signPlate(kit, atlas, nm, ax, 1.45, 0.012, 0.1, 0.27, 0.02, 'woodTrim');
    const ad = atlas.address(address.chome, address.ban);
    signPlate(kit, atlas, ad, ax + (main < 0 ? -0.3 : 0.3), 1.45, 0.012, 0.28, 0.093, 0.006, 'signBlue');
  }
  // mailbox on the inner (gate-facing) side of the main post
  {
    const mbm = pick(rng, ['metalPaintedDark', 'metalPaintedWhite', 'rust', 'aluminumBronze']);
    const sx = main < 0 ? 1 : -1;
    const fx = mx + sx * postW / 2;
    kit.box(mbm, Math.min(fx, fx + sx * 0.13), 0.88, -0.27, Math.max(fx, fx + sx * 0.13), 1.2, -0.03);
    kit.box('metalPaintedDark', Math.min(fx, fx + sx * 0.135), 1.12, -0.22, Math.max(fx, fx + sx * 0.135), 1.15, -0.08);
  }
  // gate lamp on top of a post
  if (rng() < 0.28 && ft !== 'woodFence') {
    const lx = main < 0 ? pb : pa;
    kit.pushT(lx, postH + 0.05, -0.15);
    const gm = kit.getMat('entranceLamp', { tint: 0xffc070, level: 0.8 });
    kit.box('metalPaintedDark', -0.05, 0, -0.05, 0.05, 0.12, 0.05);
    kit.box(gm, -0.08, 0.12, -0.08, 0.08, 0.36, 0.08);
    kit.box('metalPaintedDark', -0.1, 0.36, -0.1, 0.1, 0.4, 0.1);
    kit.cyl('metalPaintedDark', [0, 0.4, 0], [0, 0.47, 0], 0.06, 6, true, 0.02);
    out.lights.push({ kind: 'point', position: kit.world(0, 0.25, 0.3), color: 0xffbf70, intensity: 32, distance: 6, castShadow: false, priority: 0.88, tag: 'gate' });
    kit.pop();
  }
  // gate leaves
  const gk = ft === 'woodFence' ? (rng() < 0.5 ? 'wood' : 'none') : wpick(rng, [['none', 0.35], ['hinged', 0.45], ['accordion', 0.2]]);
  const iw = gb - ga;
  if (gk === 'hinged') {
    const gm = pick(rng, ['aluminumBronze', 'aluminum', 'metalPaintedDark']);
    const gh = rand(rng, 1.0, 1.2);
    const lw = iw / 2 - 0.02;
    for (const sd of [-1, 1]) {
      const hx = sd < 0 ? ga + 0.01 : gb - 0.01;
      const open = rng() < 0.3 ? rand(rng, 0.3, 1.2) : 0;
      kit.pushT(hx, 0.06, -0.15, sd < 0 ? open : -open);
      const a = sd < 0 ? 0 : -lw, b = sd < 0 ? lw : 0;
      kit.box(gm, a, 0, -0.02, b, 0.05, 0.02);
      kit.box(gm, a, gh - 0.05, -0.02, b, gh, 0.02);
      kit.box(gm, a, 0, -0.02, a + 0.04, gh, 0.02);
      kit.box(gm, b - 0.04, 0, -0.02, b, gh, 0.02);
      const nb = Math.round(lw / 0.1);
      for (let k = 1; k < nb; k++) { const xx = a + (lw * k) / nb; kit.box(gm, xx - 0.009, 0.05, -0.01, xx + 0.009, gh - 0.05, 0.01, 'tb'); }
      kit.box(gm, a + 0.04, gh * 0.55 - 0.02, -0.012, b - 0.04, gh * 0.55 + 0.02, 0.012);
      kit.pop();
    }
  } else if (gk === 'accordion') {
    const gm = pick(rng, ['aluminum', 'metalPaintedWhite']);
    const gh = 1.05, len = iw * rand(rng, 0.25, 0.95);
    const n = Math.max(3, Math.round(len / 0.12));
    const x0 = ga + 0.02;
    kit.box(gm, x0, 0.05, -0.2, x0 + 0.05, gh, -0.1);
    for (let k = 0; k < n; k++) {
      const xa = x0 + (len * k) / n, xb = x0 + (len * (k + 1)) / n;
      kit.beam(gm, [xa, 0.12, -0.15], [xb, gh - 0.05, -0.15], 0.012, 0.025, [0, 0, 1]);
      kit.beam(gm, [xa, gh - 0.05, -0.15], [xb, 0.12, -0.15], 0.012, 0.025, [0, 0, 1]);
    }
    kit.box(gm, x0, gh - 0.04, -0.17, x0 + len, gh, -0.13);
    kit.box(gm, x0 + len - 0.05, 0.02, -0.2, x0 + len, gh + 0.02, -0.1);
  } else if (gk === 'wood') {
    const lw = iw - 0.04;
    kit.pushT(ga + 0.02, 0.15, -0.1, rng() < 0.3 ? 0.5 : 0);
    for (let x = 0; x < lw; x += 0.13) kit.box('woodFence', x + 0.005, 0, -0.012, Math.min(lw, x + 0.125), h - 0.25, 0.008, 'b');
    kit.box('woodTrim', 0, 0.25, 0.008, lw, 0.32, 0.03);
    kit.box('woodTrim', 0, h - 0.55, 0.008, lw, h - 0.48, 0.03);
    kit.pop();
  }
  // threshold slab in the gate opening
  kit.box('concrete', ga, 0.0, -0.32, gb, G + 0.012, 0.0, 'b');
  kit.uo = kit.vo = 0;
  return rec;
}

function parkingDetails(kit, lot, rng, atlas, out) {
  const F = lot.frontage, d = 7.2;
  const keep = out.keepOut || [];
  const ok = (x, z, r) => keep.every(k => Math.hypot(k[0] - x, k[1] - z) > r);
  const nst = Math.max(1, Math.round(F / 2.5));
  for (let i = 0; i <= nst; i++) {
    const x = -F / 2 + (F * i) / nst;
    if (i > 0 && i < nst || F > 3.5) kit.box('roadPaintWhite', x - 0.05, G + 0.002, -d + 0.4, x + 0.05, G + 0.006, -1.0, 'b');
  }
  for (let i = 0; i < nst; i++) {
    const x = -F / 2 + (F * (i + 0.5)) / nst;
    for (const sx of [-0.45, 0.45]) if (ok(x + sx, -d + 0.95, 1.2)) kit.box('concreteOld', x + sx - 0.3, G, -d + 0.8, x + sx + 0.3, G + 0.11, -d + 1.0, 'b');
  }
  if (rng() < 0.6 && ok(F / 2 - 0.4, -d + 0.5, 1.3)) {
    const sx = F / 2 - 0.5;
    kit.cyl('metalGalv', [sx - 0.3, G, -d + 0.35], [sx - 0.3, G + 1.9, -d + 0.35], 0.025, 6, true);
    kit.cyl('metalGalv', [sx + 0.3, G, -d + 0.35], [sx + 0.3, G + 1.9, -d + 0.35], 0.025, 6, true);
    kit.pushT(sx, G + 1.55, -d + 0.38);
    signPlate(kit, atlas, atlas.parking(), 0, 0, 0, 0.66, 0.44, 0.01, 'metalPaintedWhite');
    kit.pop();
  }
}

/** Block wall perpendicular to the road (side boundary), built in a frame whose +z points to the road. */
export function sideWall(kit, depth, h, rng, startZ = -0.12) {
  kit.pushT(0, 0, 0, Math.PI / 2);   // local x now runs along -z of the frame (into the lot)
  blockWall(kit, -startZ, depth, h, rng, { za: -0.06, zb: 0.06, coping: rng() < 0.6 ? 'cap' : 'none' });
  kit.pop();
}
