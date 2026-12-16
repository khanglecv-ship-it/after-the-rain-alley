// Everyday building equipment: AC outdoor units with duct covers, electric / gas meters, water
// heaters, propane cylinders, TV antennas, BS dishes, service-drop insulator brackets, side-passage
// clutter, steel storage sheds. Functions work in a FACADE frame (wall at z = 0, facing +z) unless noted.
import { wpick } from './kit.js';

/** Outdoor AC unit standing in front of the wall. (x = center, y = bottom). Duct runs up to yHole. */
export function acUnit(kit, x, y, z, rng, { yHole = null, stand = 'ground', ductSide = 1 } = {}) {
  const w = 0.78 + rng() * 0.08, h = 0.54 + rng() * 0.08, d = 0.27;
  const body = 'plasticWhite';
  const z0 = z, z1 = z + d;
  if (stand === 'ground') {
    // plastic feet blocks
    kit.box('plasticGray', x - w / 2 + 0.04, y, z0 + 0.02, x - w / 2 + 0.16, y + 0.12, z1 - 0.02);
    kit.box('plasticGray', x + w / 2 - 0.16, y, z0 + 0.02, x + w / 2 - 0.04, y + 0.12, z1 - 0.02);
    y += 0.12;
  } else if (stand === 'bracket') {
    for (const sx of [-1, 1]) {
      const bx = x + sx * (w / 2 - 0.1);
      kit.box('metalGalv', bx - 0.02, y - 0.04, 0, bx + 0.02, y, z1 + 0.04);
      kit.beam('metalGalv', [bx, y - 0.02, z1], [bx, y - 0.55, 0.0], 0.035, 0.035);
      kit.box('metalGalv', bx - 0.03, y - 0.6, 0, bx + 0.03, y, 0.012);
    }
  }
  kit.box(body, x - w / 2, y, z0, x + w / 2, y + h, z1);
  // fan grille: dark disc + rings
  const gx = x - w / 2 + w * 0.38, gy = y + h * 0.5, r = h * 0.4;
  kit.disc('metalPaintedDark', gx, gy, z1 + 0.002, r, 16);
  for (const rr of [r * 0.98, r * 0.66, r * 0.33]) ring(kit, body, gx, gy, z1 + 0.006, rr, 0.012);
  kit.box(body, gx - r, gy - 0.008, z1 + 0.003, gx + r, gy + 0.008, z1 + 0.01);
  kit.box(body, gx - 0.008, gy - r, z1 + 0.003, gx + 0.008, gy + r, z1 + 0.01);
  kit.disc(body, gx, gy, z1 + 0.012, 0.05, 8);
  // side vent slats
  for (let k = 0; k < 6; k++) { const yy = y + 0.08 + k * (h - 0.16) / 5; kit.box('plasticGray', x + w / 2 - 0.2, yy - 0.006, z1, x + w / 2 - 0.05, yy + 0.006, z1 + 0.006, 'bk'); }
  // pipes: service valves on the side, then a duct cover going to the wall and up
  const sx = ductSide > 0 ? x + w / 2 : x - w / 2;
  kit.box('plasticWhite', sx, y + 0.1, z0 + 0.05, sx + ductSide * 0.1, y + 0.28, z0 + 0.15);
  const dx = sx + ductSide * 0.08;
  if (yHole !== null) {
    const dw = 0.075;
    kit.box('plasticWhite', dx - dw / 2, y + 0.15, 0, dx + dw / 2, y + 0.25, z0 + 0.1, 'k');
    kit.box('plasticWhite', dx - dw / 2, y + 0.15, 0, dx + dw / 2, yHole, 0.07, 'k');
    kit.box('plasticWhite', dx - 0.06, yHole - 0.06, 0, dx + 0.06, yHole + 0.06, 0.09, 'k');
  } else {
    kit.cyl('plasticWhite', [dx, y + 0.2, z0 + 0.1], [dx, y + 0.2, 0], 0.035, 6);
  }
  return { w, h, d };
}

function ring(kit, mat, cx, cy, z, r, t, seg = 18) {
  const P = kit.part(mat);
  const i0 = P.vc;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    kit.vert(P, cx + c * (r - t), cy + s * (r - t), z, 0, 0, 1, c * r, s * r);
    kit.vert(P, cx + c * r, cy + s * r, z, 0, 0, 1, c * r, s * r);
  }
  for (let i = 0; i < seg; i++) { const k = i0 + i * 2; P.idx.push(k, k + 1, k + 3, k, k + 3, k + 2); }
}

/** Electric meter on a board (x, y = center). */
export function elecMeter(kit, x, y) {
  kit.box('woodTrim', x - 0.17, y - 0.28, 0, x + 0.17, y + 0.28, 0.02);
  kit.box('plasticGray', x - 0.1, y - 0.16, 0.02, x + 0.1, y + 0.12, 0.13);
  kit.box('glass', x - 0.075, y - 0.05, 0.13, x + 0.075, y + 0.09, 0.14, 'k');
  kit.box('plasticGray', x - 0.06, y - 0.24, 0.02, x + 0.06, y - 0.16, 0.08);
}

/** Gas meter with pipes (x = center, y = bottom). */
export function gasMeter(kit, x, y, yGround) {
  kit.box('metalPaintedWhite', x - 0.15, y, 0.02, x + 0.15, y + 0.34, 0.17);
  kit.box('glass', x - 0.09, y + 0.2, 0.17, x + 0.09, y + 0.28, 0.175, 'k');
  kit.cyl('metalPaintedWhite', [x - 0.1, y, 0.08], [x - 0.1, yGround, 0.08], 0.018, 6);
  kit.cyl('metalPaintedWhite', [x + 0.1, y + 0.34, 0.08], [x + 0.1, y + 0.55, 0.08], 0.018, 6);
  kit.cyl('metalPaintedWhite', [x + 0.1, y + 0.55, 0.08], [x + 0.1, y + 0.55, 0], 0.018, 6);
}

/** Gas water heater (給湯器) on the wall (x = center, y = bottom). */
export function waterHeater(kit, x, y, yGround) {
  kit.box('plasticWhite', x - 0.24, y, 0.02, x + 0.24, y + 0.72, 0.26);
  kit.box('metalPaintedDark', x - 0.14, y + 0.48, 0.26, x + 0.14, y + 0.62, 0.27, 'k');
  for (let k = 0; k < 4; k++) kit.box('plasticGray', x - 0.12, y + 0.5 + k * 0.03, 0.27, x + 0.12, y + 0.51 + k * 0.03, 0.275, 'k');
  kit.box('metalGalv', x - 0.2, y - 0.04, 0.0, x - 0.17, y + 0.1, 0.04);
  for (let k = 0; k < 4; k++) {
    const px = x - 0.15 + k * 0.1;
    kit.cyl(k === 0 ? 'metalPaintedWhite' : 'metalGalv', [px, y, 0.12], [px, y - 0.15, 0.12], 0.013, 6);
    kit.cyl(k % 2 ? 'pvcGray' : 'metalGalv', [px, y - 0.15, 0.12], [px, yGround + 0.02, 0.05 + k * 0.01], 0.013, 6);
  }
  // pipe cover box running down
  kit.box('plasticWhite', x - 0.2, yGround, 0.0, x + 0.2, y - 0.32, 0.18);
}

/** Two propane cylinders standing in front of the wall at (x, y ground). */
export function propane(kit, x, y, rng) {
  for (const dx of [-0.22, 0.22]) {
    const cx = x + dx, cz = 0.25;
    kit.cyl('metalPaintedWhite', [cx, y + 0.02, cz], [cx, y + 1.08, cz], 0.18, 12, false);
    kit.cyl('metalPaintedWhite', [cx, y + 1.08, cz], [cx, y + 1.2, cz], 0.18, 12, true, 0.1);
    kit.cyl('metalGalv', [cx, y + 1.2, cz], [cx, y + 1.29, cz], 0.07, 8, true);
    kit.cyl('metalGalv', [cx, y + 1.25, cz], [cx, y + 1.42, 0.08], 0.01, 4);
  }
  kit.box('concrete', x - 0.48, y, 0.02, x + 0.48, y + 0.04, 0.48);
  kit.box('metalGalv', x - 0.46, y + 0.85, 0.0, x + 0.46, y + 0.86, 0.44, 'b');
  kit.box('metalGalv', x - 0.06, y + 1.38, 0, x + 0.06, y + 1.48, 0.06);
}

/** Service-drop insulator bracket: world-exact tip at local (x, y, zTip). */
export function insulatorBracket(kit, x, y, zTip) {
  kit.box('metalGalv', x - 0.05, y - 0.12, 0, x + 0.05, y + 0.06, 0.012);
  kit.beam('metalGalv', [x, y - 0.03, 0.0], [x, y - 0.03, zTip + 0.03], 0.018, 0.03);
  kit.cyl('insulator', [x, y - 0.06, zTip], [x, y + 0.03, zTip], 0.032, 8, true, 0.022);
  kit.cyl('insulator', [x, y + 0.03, zTip], [x, y + 0.05, zTip], 0.02, 8, true);
}

/** TV antenna: mast from (x, yBase, z) (local, any frame) */
export function antenna(kit, x, yBase, z, h, rng) {
  const top = yBase + h;
  kit.cyl('metalGalv', [x, yBase, z], [x, top, z], 0.022, 6, true);
  const yaw = rng() * Math.PI * 2;
  const ca = Math.cos(yaw), sa = Math.sin(yaw);
  const yagi = (yy, len, n, elMax) => {
    const a = [x - ca * len * 0.3, yy, z - sa * len * 0.3], b = [x + ca * len * 0.7, yy, z + sa * len * 0.7];
    kit.beam('metalGalv', a, b, 0.016, 0.016);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), px = a[0] + (b[0] - a[0]) * t, pz = a[2] + (b[2] - a[2]) * t;
      const el = elMax * (1 - t * 0.45);
      kit.beam('aluminum', [px + sa * el / 2, yy + 0.012, pz - ca * el / 2], [px - sa * el / 2, yy + 0.012, pz + ca * el / 2], 0.008, 0.008);
    }
    // reflector screen at the back
    kit.beam('aluminum', [a[0] + sa * elMax * 0.6, yy - 0.12, a[2] - ca * elMax * 0.6], [a[0] - sa * elMax * 0.6, yy + 0.12, a[2] + ca * elMax * 0.6], 0.01, 0.01);
  };
  yagi(top - 0.12, 1.3 + rng() * 0.7, 12, 0.34);
  if (rng() < 0.6) yagi(top - 0.65, 0.9 + rng() * 0.5, 8, 0.28);
  // guy wires
  for (let k = 0; k < 3; k++) {
    const a = yaw + 0.6 + k * 2.1, r = 1.2 + rng() * 0.6;
    kit.cyl('wire', [x, top - 0.4, z], [x + Math.cos(a) * r, yBase - 0.2, z + Math.sin(a) * r], 0.004, 3);
  }
}

/** BS satellite dish facing +z (south-west-ish) at (x, y, z) with arm to the wall. */
export function bsDish(kit, x, y, z, rng) {
  kit.cyl('plasticWhite', [x, y, z + 0.06], [x, y + 0.02, z + 0.12], 0.23, 14, true, 0.18);
  kit.beam('plasticWhite', [x, y - 0.15, z + 0.1], [x, y - 0.05, z + 0.42], 0.02, 0.02);
  kit.box('plasticGray', x - 0.04, y - 0.08, z + 0.4, x + 0.04, y, z + 0.5);
  kit.beam('metalGalv', [x, y - 0.05, 0], [x, y - 0.05, z + 0.08], 0.03, 0.03);
  kit.box('metalGalv', x - 0.05, y - 0.15, 0, x + 0.05, y + 0.05, 0.01);
}

/** Side-passage clutter at ground (lot-local frame, axis aligned). */
export function clutter(kit, x, y, z, rng) {
  const k = wpick(rng, [['blocks', 3], ['tub', 2], ['bucket', 2], ['tires', 1], ['boards', 2], ['tarp', 2], ['crate', 2]]);
  const r = rng() * 0.6 - 0.3;
  kit.pushT(x, y, z, r);
  if (k === 'blocks') {
    const n = 2 + Math.floor(rng() * 4);
    for (let i = 0; i < n; i++) kit.box('concreteBlock', -0.2 + (i % 2) * 0.03, i * 0.19, -0.1, 0.19 + (i % 2) * 0.03, i * 0.19 + 0.19, 0.09);
  } else if (k === 'tub') {
    kit.box('plasticGray', -0.3, 0, -0.22, 0.3, 0.3, 0.22, 'b');
    kit.box('soil', -0.27, 0.28, -0.19, 0.27, 0.29, 0.19, 'b');
  } else if (k === 'bucket') {
    kit.cyl(rng() < 0.5 ? 'plasticGray' : 'signBlue', [0, 0, 0], [0, 0.3, 0], 0.13, 10, true, 0.15);
    if (rng() < 0.5) kit.cyl('plasticWhite', [0.35, 0, 0.05], [0.35, 0.25, 0.05], 0.11, 10, true, 0.13);
  } else if (k === 'tires') {
    for (let i = 0; i < 2 + Math.floor(rng() * 2); i++) kit.cyl('rubber', [0, i * 0.2, 0], [0, i * 0.2 + 0.19, 0], 0.3, 12, true);
  } else if (k === 'boards') {
    for (let i = 0; i < 3; i++) kit.beam(rng() < 0.5 ? 'woodNew' : 'woodFence', [-0.3 + i * 0.12, 0, -0.25], [-0.3 + i * 0.12, 1.4 + rng() * 0.5, 0.05], 0.1, 0.02);
  } else if (k === 'tarp') {
    kit.box('woodFence', -0.4, 0, -0.3, 0.4, 0.35, 0.3, 'b');
    kit.poly('signBlue', [[-0.45, 0.36, 0.33], [0.45, 0.36, 0.33], [0.4, 0.55, 0], [-0.4, 0.55, 0]]);
    kit.poly('signBlue', [[0.45, 0.36, -0.33], [-0.45, 0.36, -0.33], [-0.4, 0.55, 0], [0.4, 0.55, 0]]);
    kit.quad('signBlue', [-0.45, 0.1, 0.34], [0.45, 0.1, 0.34], [0.45, 0.36, 0.33], [-0.45, 0.36, 0.33]);
  } else {
    kit.box('plasticGray', -0.25, 0, -0.18, 0.25, 0.3, 0.18, 'b');
    kit.box('plasticGray', -0.23, 0.3, -0.16, 0.23, 0.58, 0.16, 'b');
  }
  kit.pop();
}

/** Steel storage shed (物置) in lot-local frame, door facing +z rotated by ry. */
export function storageShed(kit, x, y, z, ry, w, d, h) {
  kit.pushT(x, y, z, ry);
  kit.box('metalPaintedWhite', -w / 2, 0.06, -d / 2, w / 2, h, d / 2, 'b');
  kit.box('concrete', -w / 2 - 0.02, 0, -d / 2 - 0.02, w / 2 + 0.02, 0.06, d / 2 + 0.02, 'b');
  kit.box('metalPaintedWhite', -w / 2 - 0.04, h, -d / 2 - 0.05, w / 2 + 0.04, h + 0.06, d / 2 + 0.08);
  kit.box('aluminumBronze', -w / 2 + 0.04, 0.1, d / 2, 0.02, h - 0.06, d / 2 + 0.015, 'k');
  kit.box('metalPaintedWhite', -0.02, 0.1, d / 2 + 0.015, w / 2 - 0.04, h - 0.06, d / 2 + 0.03, 'k');
  kit.box('metalPaintedDark', -0.1, h * 0.45, d / 2 + 0.03, -0.06, h * 0.55, d / 2 + 0.045, 'k');
  kit.pop();
}
