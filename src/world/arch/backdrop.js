// Low-detail town behind the alley: second-row houses, corner huts, 3–4 story buildings,
// 5-story danchi blocks, a water tower. Everything textured with the shared materials,
// windows as framed glass / emissive quads (no recesses), cheap tile roofs (course steps only).
import * as THREE from 'three';
import { rand, pick } from '../layout.js';
import { wpick, clamp } from './kit.js';
import { gableRoof, hipRoof, pentRoof } from './roof.js';
import { litMat } from './openings.js';

const WARM = [0xffb070, 0xffc088, 0xff9d58, 0xffcf9a];

function winQuad(kit, x, y, w, h, rng, litP, frame = 'aluminum', z = 0) {
  kit.box(frame, x - w / 2 - 0.04, y - 0.05, z, x + w / 2 + 0.04, y + h + 0.04, z + 0.05, 'k');
  const lit = rng() < litP;
  const m = lit ? litMat(kit, rng() < 0.3 ? 'curtainLit' : 'windowLit', rng() < 0.15 ? 0xcfe0ff : pick(rng, WARM), rand(rng, 0.55, 1.0)) : (rng() < 0.3 ? 'glassFrosted' : 'glass');
  kit.quad(m, [x - w / 2, y, z + 0.052], [x + w / 2, y, z + 0.052], [x + w / 2, y + h, z + 0.052], [x - w / 2, y + h, z + 0.052]);
  if (w > 1.0) kit.box(frame, x - 0.02, y, z + 0.05, x + 0.02, y + h, z + 0.06, 'k');
  return lit;
}

/** Simple two-story (or one) house. Frame: front wall plane z = 0 facing +z, centered at x = 0, ground y0. */
export function simpleHouse(kit, rng, { w, d, floors = 2, y0 = 0, litP = 0.4, detail = 1 }) {
  const wall = wpick(rng, [['mortar', 0.3], ['mortarB', 0.2], ['sidingWood', 0.25], ['sidingMetal', 0.12], ['mortarDark', 0.13]]);
  const H = y0 + (floors === 1 ? rand(rng, 2.9, 3.3) : floors === 2 ? rand(rng, 5.5, 6.0) : rand(rng, 8.3, 8.8));
  kit.uo = rng() * 5;
  kit.box('concrete', -w / 2 - 0.01, y0 - 0.1, -d - 0.01, w / 2 + 0.01, y0 + 0.42, 0.01, 'tb');
  kit.box(wall, -w / 2, y0 + 0.42, -d, w / 2, H, 0, 'tb');
  const fh = floors === 1 ? 0 : (H - y0) / floors;
  // front & back windows
  for (const [sz, ry] of [[0, 0], [-d, Math.PI]]) {
    kit.pushT(0, 0, sz, ry);
    for (let f = 0; f < floors; f++) {
      const by = y0 + 0.5 + f * (fh || 3);
      let x = -w / 2 + rand(rng, 0.6, 1.2);
      while (x < w / 2 - 1.0) {
        const ww = pick(rng, [0.74, 1.2, 1.65, 1.65]);
        if (x + ww > w / 2 - 0.4) break;
        const tall = f === 0 && rng() < 0.3;
        winQuad(kit, x + ww / 2, by + (tall ? 0.05 : 0.85), ww, tall ? 1.8 : 1.1, rng, litP * (ry ? 0.6 : 1));
        if (detail && rng() < 0.35) kit.box('metalPaintedWhite', x + ww + 0.02, by + 0.7, 0, x + ww + 0.02 + ww / 2, by + 2.05, 0.16, 'k');
        x += ww + rand(rng, 0.6, 1.6);
      }
      if (f > 0) kit.box('woodTrim', -w / 2 - 0.02, by - 0.15, 0, w / 2 + 0.02, by - 0.02, 0.03, 'k');
    }
    kit.pop();
  }
  // side windows
  for (const [sx, ry] of [[-w / 2, -Math.PI / 2], [w / 2, Math.PI / 2]]) {
    kit.pushT(sx, 0, -d / 2, ry);
    for (let f = 0; f < floors; f++) if (rng() < 0.6) winQuad(kit, rand(rng, -d / 2 + 1, d / 2 - 1), y0 + 1.4 + f * (fh || 3), 0.74, 0.8, rng, litP * 0.5);
    kit.pop();
  }
  // roof
  const kind = wpick(rng, [['kawaraBack', 0.55], ['slate', 0.25], ['metal', 0.2]]);
  const mat = kind === 'kawaraBack' ? pick(rng, ['roofKawara', 'roofKawara', 'roofKawaraBlue']) : kind === 'slate' ? 'roofSlate' : 'roofMetal';
  const R = { mat, kind: kind === 'kawaraBack' ? 'slate' : kind, trim: pick(rng, ['woodTrim', 'metalPaintedWhite', 'metalGalv']), soffit: 'woodTrim', rafters: false, gutter: detail ? pick(rng, ['pvcGray', 'pvcBrown']) : null, ground: y0, pitch: kind === 'metal' ? 0.33 : rand(rng, 0.4, 0.5), oe: rand(rng, 0.45, 0.65), ob: 0.4, layers: 2, capMat: kind === 'kawaraBack' ? mat : null };
  const type = rng() < 0.55 ? 'gable' : (rng() < 0.6 ? 'hip' : 'gableZ');
  let walls = [];
  if (type === 'gable') {
    kit.pushT(0, 0, -d / 2); const r = gableRoof(kit, { ...R, lx: w, dz: d, H }); kit.pop();
    for (const sx of [-w / 2, w / 2]) gableTri(kit, wall, sx, -d, 0, H, Math.tan(R.pitch));
  } else if (type === 'gableZ') {
    kit.pushT(0, 0, -d / 2, Math.PI / 2); gableRoof(kit, { ...R, lx: d, dz: w, H }); kit.pop();
    kit.poly(wall, [[-w / 2, H, 0], [w / 2, H, 0], [0, H + Math.tan(R.pitch) * w / 2, 0]]);
    kit.poly(wall, [[w / 2, H, -d], [-w / 2, H, -d], [0, H + Math.tan(R.pitch) * w / 2, -d]]);
  } else {
    const along = w >= d;
    kit.pushT(0, 0, -d / 2, along ? 0 : Math.PI / 2); hipRoof(kit, { ...R, lx: along ? w : d, dz: along ? d : w, H }); kit.pop();
  }
  // optional front pent roof
  if (floors >= 2 && detail && rng() < 0.5) {
    pentRoof(kit, { x0: -w / 2 - 0.2, x1: w / 2 + 0.2, yTop: y0 + fh + 0.35, dp: 0.7, pitch: 0.42, mat, kind: 'slate', trim: R.trim, soffit: 'woodTrim', gutter: null });
  }
  kit.uo = 0;
  return H;
}
function gableTri(kit, mat, x, z0, z1, H, t) {
  const zc = (z0 + z1) / 2, h = H + t * (z1 - z0) / 2;
  if (x < 0) kit.poly(mat, [[x, H, z0], [x, H, z1], [x, h, zc]]);
  else kit.poly(mat, [[x, H, z1], [x, H, z0], [x, h, zc]]);
}

/** Small 1F hut / storeroom with a tiled gable roof. */
export function hut(kit, rng, w, d, y0) {
  const wall = pick(rng, ['sidingWood', 'sidingWood', 'mortarDark', 'sidingMetal']);
  const H = y0 + rand(rng, 2.3, 2.6);
  kit.box('concrete', -w / 2, y0 - 0.05, -d, w / 2, y0 + 0.25, 0, 'b');
  kit.box(wall, -w / 2, y0 + 0.25, -d, w / 2, H, 0, 'tb');
  kit.box('woodTrim', -0.45, y0 + 0.25, 0, 0.45, y0 + 2.0, 0.03, 'k');
  kit.pushT(0, 0, -d / 2, Math.PI / 2);
  gableRoof(kit, { lx: d, dz: w, H, pitch: 0.48, oe: 0.4, ob: 0.3, mat: pick(rng, ['roofKawara', 'roofMetal']), kind: 'slate', trim: 'woodTrim', soffit: 'woodTrim', rafters: true, gutter: null, ground: y0, layers: 2 });
  kit.pop();
  const t = Math.tan(0.48);
  kit.poly(wall, [[-w / 2, H, 0], [w / 2, H, 0], [0, H + t * w / 2, 0]]);
  kit.poly(wall, [[w / 2, H, -d], [-w / 2, H, -d], [0, H + t * w / 2, -d]]);
}

/** Multi-story building (apartment block / mixed use). Frame: front facade z = 0, centered. */
export function blockBuilding(kit, rng, { w, d, floors, style = 'danchi', litP = 0.45, fh = 2.75 }) {
  const wall = style === 'danchi' ? pick(rng, ['mortarB', 'concrete', 'sidingCement']) : pick(rng, ['mortarB', 'sidingCement', 'mortar', 'concreteOld']);
  const H = floors * fh + 0.4;
  kit.uo = rng() * 9;
  kit.box(wall, -w / 2, 0, -d, w / 2, H, 0, 'b');
  const unit = style === 'danchi' ? 3.2 : 2.6;
  const nu = Math.floor(w / unit);
  const x0 = -nu * unit / 2;
  // front: balconies (danchi) or window rows
  for (let f = 0; f < floors; f++) {
    const y = 0.4 + f * fh;
    for (let i = 0; i < nu; i++) {
      const cx = x0 + unit * (i + 0.5);
      if (style === 'danchi') {
        winQuad(kit, cx, y + 0.05, 1.9, 1.85, rng, litP, 'aluminum', 0);
        if (f > 0 || true) {
          kit.box('concrete', cx - unit / 2, y - 0.1, 0, cx + unit / 2, y + 0.05, 1.0);
          kit.box(wall, cx - unit / 2, y + 0.05, 0.92, cx + unit / 2, y + 1.05, 1.0);
          if (i === 0 || rng() < 0.2) kit.box(wall, cx - unit / 2, y + 0.05, 0, cx - unit / 2 + 0.08, y + fh - 0.1, 1.0);
          if (rng() < 0.3) kit.box('plasticWhite', cx + 0.4, y + 0.05, 0.1, cx + 1.15, y + 0.6, 0.38);
        }
      } else {
        winQuad(kit, cx, y + 0.8, 1.5, 1.2, rng, litP, 'aluminum', 0);
      }
    }
    if (style !== 'danchi' && f > 0) kit.box('concreteOld', -w / 2 - 0.02, y - 0.12, 0, w / 2 + 0.02, y, 0.04, 'k');
  }
  if (style === 'danchi') kit.box(wall, -w / 2, H - 0.4, 0, w / 2, H, 1.0, 'b');
  // back: stair cores + small windows
  kit.pushT(0, 0, -d, Math.PI);
  const cores = Math.max(1, Math.round(w / 14));
  for (let c = 0; c < cores; c++) {
    const cx = -w / 2 + (w * (c + 0.5)) / cores;
    kit.box(wall, cx - 1.4, 0, 0, cx + 1.4, H + 0.8, 1.8, 'b');
    for (let f = 0; f < floors; f++) {
      const y = 0.4 + f * fh + 1.2;
      kit.box('metalPaintedDark', cx - 0.6, y, 1.8, cx + 0.6, y + 0.9, 1.81, 'k');
      if (rng() < 0.7) kit.box(kit.getMat('entranceLamp', { tint: 0xeef4ff, level: 0.35 }), cx - 0.15, y + 1.0, 1.8, cx + 0.15, y + 1.08, 1.86, 'k');
    }
  }
  for (let f = 0; f < floors; f++) for (let i = 0; i < nu; i++) if (rng() < 0.85) {
    const cx = x0 + unit * (i + 0.5);
    if (Math.abs(((cx + w / 2) % (w / cores)) - w / cores / 2) < 1.6) continue;
    winQuad(kit, cx + 0.5, 0.4 + f * fh + 1.1, 0.9, 0.8, rng, litP * 0.6, 'aluminum', 0);
  }
  kit.pop();
  // side windows
  for (const [sx, ry] of [[-w / 2, -Math.PI / 2], [w / 2, Math.PI / 2]]) {
    kit.pushT(sx, 0, -d / 2, ry);
    for (let f = 0; f < floors; f++) if (rng() < 0.5) winQuad(kit, rand(rng, -d / 2 + 1.2, d / 2 - 1.2), 0.4 + f * fh + 1.1, 0.74, 0.9, rng, litP * 0.5);
    kit.pop();
  }
  // roof: parapet coping, elevator / stair housing, water tank, antennas
  kit.box('metalGalv', -w / 2 - 0.03, H, -d - 0.03, w / 2 + 0.03, H + 0.08, 0.03 + (style === 'danchi' ? 0 : 0));
  kit.box(wall, -1.6, H, -d * 0.7, 1.6, H + 2.6, -d * 0.2, 'b');
  if (rng() < 0.8) {
    const tx = rand(rng, -w / 3, w / 3);
    for (const [ax, az] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) kit.box('metalGalv', tx + ax - 0.05, H, -d / 2 + az - 0.05, tx + ax + 0.05, H + 1.0, -d / 2 + az + 0.05);
    kit.box('metalPaintedWhite', tx - 1.1, H + 1.0, -d / 2 - 1.1, tx + 1.1, H + 2.6, -d / 2 + 1.1);
  }
  for (let k = 0; k < Math.round(w / 8); k++) {
    const ax = rand(rng, -w / 2 + 1, w / 2 - 1);
    kit.cyl('metalGalv', [ax, H, -d * 0.4], [ax, H + 2.5, -d * 0.4], 0.03, 5, true);
    kit.beam('aluminum', [ax - 0.7, H + 2.3, -d * 0.4], [ax + 0.9, H + 2.3, -d * 0.4], 0.02, 0.02);
    for (let e = 0; e < 8; e++) kit.beam('aluminum', [ax - 0.6 + e * 0.2, H + 2.3, -d * 0.4 - 0.18], [ax - 0.6 + e * 0.2, H + 2.3, -d * 0.4 + 0.18], 0.01, 0.01);
  }
  kit.uo = 0;
  return H;
}

/** Water tower (給水塔): concrete shaft with a tank on top. */
export function waterTower(kit, rng, h = 22) {
  kit.cyl('concrete', [0, -0.2, 0], [0, h, 0], 2.0, 20, false, 1.7);
  kit.cyl('concreteOld', [0, -0.2, 0], [0, 1.0, 0], 2.6, 20, true, 2.6);
  for (let k = 1; k < 5; k++) kit.cyl('concreteOld', [0, (h * k) / 5, 0], [0, (h * k) / 5 + 0.25, 0], 2.05 - k * 0.06, 20);
  kit.cyl('concrete', [0, h, 0], [0, h + 1.2, 0], 1.7, 20, false, 4.2);
  kit.cyl('mortarB', [0, h + 1.2, 0], [0, h + 6.5, 0], 4.2, 24, false);
  kit.cyl('concreteOld', [0, h + 6.5, 0], [0, h + 8.0, 0], 4.25, 24, true, 1.2);
  kit.cyl('metalPaintedDark', [0, h + 6.3, 0], [0, h + 6.4, 0], 4.5, 24, true);
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; kit.box('metalPaintedDark', Math.cos(a) * 4.45 - 0.02, h + 6.4, Math.sin(a) * 4.45 - 0.02, Math.cos(a) * 4.45 + 0.02, h + 7.4, Math.sin(a) * 4.45 + 0.02); }
  kit.cyl('metalPaintedDark', [0, h + 7.35, 0], [0, h + 7.42, 0], 4.47, 24);
  kit.box('metalPaintedDark', -0.3, 0, 1.95, 0.3, h, 2.05);
  kit.cyl('metalGalv', [0, h + 8.0, 0], [0, h + 10.5, 0], 0.05, 5, true);
  kit.box(kit.getMat('tailLight', {}), -0.08, h + 10.4, -0.08, 0.08, h + 10.55, 0.08);
}
