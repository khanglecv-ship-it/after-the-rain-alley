// Small two-story wooden / light-steel apartment (アパート): row of units, open 2F corridor with
// railing on steel columns, exterior steel stair with landing, mailboxes, corridor lights,
// washing machines, water heaters, metal / cement siding, low-pitch metal roof or flat parapet roof.
import { makeRng, rand, pick, LOT_GROUND_Y } from '../layout.js';
import { clamp, wpick } from './kit.js';
import { gableRoof } from './roof.js';
import { wallWithOpenings, windowUnit, reveal, litMat } from './openings.js';
import { acUnit, waterHeater, elecMeter, insulatorBracket, clutter } from './details.js';
import { signPlate } from './signs.js';

const G = LOT_GROUND_Y;

export function buildApartment(kit, lot, out, atlas) {
  const rng = makeRng((lot.seed ^ 0x2c1b3c6d) >>> 0);
  const F = lot.frontage, sb = lot.setback, D = lot.depth;
  kit.push(lot.matrix);
  kit.uo = rng() * 6; kit.vo = rng() * 2;
  const xa = -F / 2 + rand(rng, 0.6, 0.95), xb = F / 2 - rand(rng, 0.6, 0.95);
  const zf = -sb, zb = -sb - D;
  const W = xb - xa;
  const nU = clamp(Math.round(W / 3.2), 3, 4), uw = W / nU;
  const fl1 = G + 0.42, fl2 = G + 3.0, H = Math.max(G + 5.7, lot.attachLocal.y + 0.3);
  const cd = 1.05;
  const wallMat = wpick(rng, [['sidingMetal', 0.45], ['sidingCement', 0.3], ['mortarB', 0.25]]);
  const wst = wallMat === 'sidingMetal' ? { vboard: 0.2 } : {};
  const steel = pick(rng, ['metalPaintedDark', 'metalPaintedWhite', 'metalPaintedDark']);
  const doorMat = pick(rng, ['metalPaintedWhite', 'metalPaintedDark', 'aluminumBronze', 'woodTrim']);
  const stairLeft = Math.abs(lot.gate.x - xa) < Math.abs(lot.gate.x - xb);
  const occupancy = rand(rng, 0.4, 0.8);
  const flat = rng() < 0.45;

  // ---- walls
  const faces = [
    { which: 'front', ox: (xa + xb) / 2, oz: zf, ry: 0, len: W },
    { which: 'back', ox: (xa + xb) / 2, oz: zb, ry: Math.PI, len: W },
    { which: 'right', ox: xb, oz: (zf + zb) / 2, ry: Math.PI / 2, len: D },
    { which: 'left', ox: xa, oz: (zf + zb) / 2, ry: -Math.PI / 2, len: D },
  ];
  const doorLights = [];
  for (const f of faces) {
    kit.pushT(f.ox, 0, f.oz, f.ry);
    const u0 = -f.len / 2, u1 = f.len / 2;
    const ops1 = [], ops2 = [], wins = [], doors = [];
    if (f.which === 'front') {
      for (let i = 0; i < nU; i++) {
        const uc = u0 + uw * (i + 0.5);
        for (const [fl, ops] of [[fl1, ops1], [fl2, ops2]]) {
          const du = uc - uw * 0.22, wu = uc + uw * 0.25;
          doors.push({ u: du, y: fl, i, floor: fl === fl1 ? 1 : 2 });
          ops.push({ u0: du - 0.42, u1: du + 0.42, v0: fl, v1: fl + 1.95 });
          const w = { kind: 'frosted', x: wu, y: fl + 1.0, w: 0.74, h: 0.85, grille: true };
          wins.push(w); ops.push({ u0: wu - 0.37, u1: wu + 0.37, v0: w.y, v1: w.y + w.h });
        }
      }
    } else if (f.which === 'back') {
      for (let i = 0; i < nU; i++) {
        const uc = u0 + uw * (i + 0.5);
        for (const [fl, ops] of [[fl1, ops1], [fl2, ops2]]) {
          const w = { kind: 'slide', x: uc, y: fl + 0.05, w: 1.65, h: 1.8, shutter: rng() < 0.4 ? { side: 1, closed: rng() < 0.4 } : null };
          wins.push(w); ops.push({ u0: uc - 0.83, u1: uc + 0.83, v0: w.y, v1: w.y + w.h });
        }
      }
    } else {
      for (const [fl, ops] of [[fl1, ops1], [fl2, ops2]]) {
        if (rng() < 0.75) {
          const x = rand(rng, u0 + 1.5, u1 - 1.5);
          const w = { kind: rng() < 0.6 ? 'frosted' : 'slide', x, y: fl + 1.05, w: 0.74, h: 0.75, grille: rng() < 0.5 };
          wins.push(w); ops.push({ u0: x - 0.37, u1: x + 0.37, v0: w.y, v1: w.y + w.h });
        }
      }
    }
    kit.pushT(0, 0, 0.01);
    wallWithOpenings(kit, 'concrete', u0 - 0.01, u1 + 0.01, G - 0.04, fl1 - 0.05, []);
    kit.pop();
    kit.box('metalGalv', u0 - 0.02, fl1 - 0.06, 0, u1 + 0.02, fl1 - 0.02, 0.03, 'k');
    wallWithOpenings(kit, wallMat, u0, u1, fl1 - 0.05, fl2 - 0.1, ops1, wst);
    wallWithOpenings(kit, wallMat, u0, u1, fl2 - 0.1, H, ops2, wst);
    kit.box(wallMat === 'sidingMetal' ? 'metalPaintedWhite' : 'woodTrim', u0 - 0.02, fl2 - 0.14, 0, u1 + 0.02, fl2 - 0.04, 0.03, 'k');
    if (!flat && (f.which === 'left' || f.which === 'right')) {
      const t = Math.tan(0.2), half = (D + cd) / 2;
      // gable triangle spans wall depth + corridor; wall part covers only the building depth
      const uR = f.which === 'right' ? -f.len / 2 - cd : f.len / 2 + cd;
      const pts = f.which === 'right' ? [[u0 - cd, H, 0], [u1, H, 0], [(u0 - cd + u1) / 2, H + t * half, 0]] : [[u0, H, 0], [u1 + cd, H, 0], [(u0 + u1 + cd) / 2, H + t * half, 0]];
      kit.poly(wallMat, pts);
    }
    for (const w of wins) {
      const lit = rng() < occupancy ? { tint: rng() < 0.3 ? 0xdfeaff : pick(rng, [0xffc080, 0xffb070, 0xffd29a]), level: rand(rng, 0.6, 1.0), style: w.kind === 'frosted' ? 'glow' : (rng() < 0.4 ? 'curtain' : 'room') } : null;
      const L = windowUnit(kit, { ...w, frame: 'aluminum', recess: 0.06, reveal: 'aluminum', lit, grilleMat: 'aluminum', shutter: w.shutter ? { ...w.shutter, mat: 'metalPaintedWhite' } : null, hood: f.which === 'back' ? null : (rng() < 0.5 ? 'metal' : null), hoodMat: 'aluminum' }, rng);
      if (L && f.which === 'front') {
        const p = kit.world(...L.local);
        out.lights.push({ kind: 'spot', position: p, target: kit.world(...L.target), color: L.tint, intensity: 12, distance: 6, angle: 1.0, penumbra: 0.85, castShadow: false, priority: 0.3, tag: 'window' });
      }
    }
    for (const d of doors) {
      reveal(kit, 'aluminum', d.u - 0.42, d.u + 0.42, d.y, d.y + 1.95, 0.06, false);
      kit.box('aluminum', d.u - 0.42, d.y + 1.9, -0.1, d.u + 0.42, d.y + 1.95, -0.06);
      kit.box(doorMat, d.u - 0.39, d.y + 0.01, -0.1, d.u + 0.39, d.y + 1.9, -0.06, 'k');
      kit.box('stainless', d.u + 0.25, d.y + 0.9, -0.06, d.u + 0.33, d.y + 1.0, -0.02);
      kit.box('metalPaintedDark', d.u - 0.06, d.y + 1.48, -0.06, d.u + 0.06, d.y + 1.52, -0.055, 'k');
      kit.box('stainless', d.u - 0.35, d.y + 0.65, -0.06, d.u - 0.17, d.y + 0.69, -0.05, 'k');  // mail slot
      // meter box above the door frame
      kit.box('metalPaintedWhite', d.u - 0.18, d.y + 2.05, 0, d.u + 0.18, d.y + 2.45, 0.16);
      if (rng() < 0.6) waterHeater(kit, d.u + uw * 0.25 + 0.65 > d.u + uw * 0.5 ? d.u - 0.75 : d.u + uw * 0.25 + 0.65, d.y + 1.15, d.y);
      // corridor ceiling lamp
      const lampY = d.floor === 1 ? fl2 - 0.2 : H - 0.06;
      const lm = kit.getMat('entranceLamp', { tint: rng() < 0.4 ? 0xeaf2ff : 0xffd8a0, level: 0.55 });
      kit.box('plasticWhite', d.u - 0.12, lampY - 0.05, 0.35, d.u + 0.12, lampY, 0.55);
      kit.box(lm, d.u - 0.1, lampY - 0.09, 0.37, d.u + 0.1, lampY - 0.05, 0.53);
      doorLights.push({ p: kit.world(d.u, lampY - 0.3, 0.45), floor: d.floor });
      // washing machine on the 2F corridor
      if (d.floor === 2 && rng() < 0.55) {
        const mx = d.u - 0.75;
        kit.box('plasticWhite', mx - 0.32, d.y, 0.08, mx + 0.32, d.y + 0.05, 0.72);
        kit.box('plasticWhite', mx - 0.29, d.y + 0.05, 0.12, mx + 0.29, d.y + 0.98, 0.68);
        kit.box('plasticGray', mx - 0.29, d.y + 0.98, 0.12, mx + 0.29, d.y + 1.0, 0.68);
        kit.cyl('glass', [mx, d.y + 0.985, 0.4], [mx, d.y + 1.0, 0.4], 0.18, 10, true);
      }
    }
    kit.pop();
  }

  // ---- corridor slab, railing, columns
  const cz0 = zf, cz1 = zf + cd;
  const stairW = 0.8, run = 14 * 0.235;
  const sx0 = stairLeft ? xa + 0.15 : xb - 0.15, dir = stairLeft ? 1 : -1;
  const sx1 = sx0 + dir * run;
  const landA = Math.min(sx1, sx1 + dir * 0.95), landB = Math.max(sx1, sx1 + dir * 0.95);
  kit.box('concrete', xa - 0.05, fl2 - 0.2, cz0, xb + 0.05, fl2 - 0.02, cz1, '');
  kit.box('concreteOld', xa - 0.05, fl2 - 0.02, cz0, xb + 0.05, fl2, cz1, 'b');
  kit.box(steel, xa - 0.05, fl2 - 0.26, cz1 - 0.06, xb + 0.05, fl2 - 0.02, cz1);
  const ncol = nU;
  for (let i = 0; i <= ncol; i++) {
    const x = xa + 0.05 + ((W - 0.1) * i) / ncol;
    kit.box(steel, x - 0.05, G, cz1 - 0.12, x + 0.05, fl2 - 0.26, cz1 - 0.02);
    kit.box('concrete', x - 0.1, G - 0.02, cz1 - 0.17, x + 0.1, G + 0.08, cz1 + 0.03);
  }
  // railing
  const railTop = fl2 + 1.1;
  const panel = rng() < 0.45;
  const railSegs = [[xa - 0.05, landA], [landB, xb + 0.05]].filter(s => s[1] - s[0] > 0.1);
  for (const [a, b] of railSegs) {
    if (panel) {
      kit.box(wallMat === 'sidingMetal' ? 'sidingMetal' : 'sidingCement', a, fl2, cz1 - 0.04, b, railTop - 0.05, cz1, '');
      kit.box(steel, a, railTop - 0.05, cz1 - 0.06, b, railTop, cz1 + 0.01);
    } else {
      kit.box(steel, a, railTop - 0.05, cz1 - 0.05, b, railTop, cz1);
      kit.box(steel, a, fl2 + 0.06, cz1 - 0.04, b, fl2 + 0.1, cz1 - 0.01);
      const nb = Math.round((b - a) / 0.11);
      for (let k = 1; k < nb; k++) { const x = a + ((b - a) * k) / nb; kit.box(steel, x - 0.009, fl2 + 0.1, cz1 - 0.035, x + 0.009, railTop - 0.05, cz1 - 0.017, 'tb'); }
    }
  }
  for (const x of [xa - 0.05, xb + 0.05]) {
    kit.box(steel, x - 0.02, railTop - 0.05, cz0, x + 0.02, railTop, cz1);
    if (panel) kit.box(wallMat === 'sidingMetal' ? 'sidingMetal' : 'sidingCement', x - 0.02, fl2, cz0, x + 0.02, railTop - 0.05, cz1);
    else for (let z = cz0 + 0.11; z < cz1 - 0.05; z += 0.11) kit.box(steel, x - 0.009, fl2, z - 0.009, x + 0.009, railTop - 0.05, z + 0.009, 'tb');
  }
  // corridor ceiling under the roof
  kit.quad('sidingCement', [xa - 0.05, H, cz0], [xb + 0.05, H, cz0], [xb + 0.05, H, cz1], [xa - 0.05, H, cz1].slice());
  kit.quad('sidingCement', [xa - 0.05, H - 0.001, cz1], [xb + 0.05, H - 0.001, cz1], [xb + 0.05, H - 0.001, cz0], [xa - 0.05, H - 0.001, cz0]);
  // name plate on the railing / wall
  const ap = atlas.apartment(lot.seed);
  if (panel) { kit.pushT((xa + xb) / 2 + (stairLeft ? 1 : -1), fl2 + 0.65, cz1); signPlate(kit, atlas, ap, 0, 0, 0, 1.3, 0.37, 0.015, 'metalPaintedWhite'); kit.pop(); }
  else { kit.pushT(stairLeft ? xb : xa, 0, zf - 0.4, stairLeft ? Math.PI / 2 : -Math.PI / 2); signPlate(kit, atlas, ap, 0, fl2 + 0.9, 0, 1.2, 0.34, 0.015, 'metalPaintedWhite'); kit.pop(); }

  // ---- exterior steel stair
  const z0 = cz1 + 0.02, z1 = z0 + stairW;
  const rise = (fl2 - G) / 15;
  for (const z of [z0 + 0.03, z1 - 0.03]) kit.beam(steel, [sx0 - dir * 0.15, G + 0.08, z], [sx1, fl2 - 0.08, z], 0.05, 0.2);
  for (let k = 0; k < 14; k++) {
    const x = sx0 + dir * (k * 0.235 + 0.12), y = G + rise * (k + 1);
    kit.box('steelGrating', x - 0.13, y - 0.035, z0 + 0.06, x + 0.13, y, z1 - 0.06);
    kit.box(steel, x - 0.13, y - 0.035, z0 + 0.06, x + 0.13, y - 0.02, z1 - 0.06);
  }
  // landing
  kit.box('steelGrating', landA, fl2 - 0.05, z0 - 0.02, landB, fl2, z1);
  kit.box(steel, landA, fl2 - 0.2, z1 - 0.05, landB, fl2 - 0.05, z1);
  const lpx = landB - (dir > 0 ? 0.05 : landB - landA - 0.05);
  kit.box(steel, (dir > 0 ? landB : landA) - 0.05, G, z1 - 0.1, (dir > 0 ? landB : landA) + 0.05, fl2 - 0.05, z1);
  // handrails
  for (const z of [z1 - 0.02, z0 + 0.04]) {
    kit.cyl(steel, [sx0, G + 0.95, z], [sx1, fl2 + 0.95, z], 0.022, 6);
    for (let k = 0; k <= 4; k++) {
      const t = k / 4, x = sx0 + (sx1 - sx0) * t, y = G + (fl2 - G) * t;
      kit.cyl(steel, [x, y, z], [x, y + 0.95, z], 0.016, 5);
    }
  }
  kit.cyl(steel, [sx1, fl2 + 0.95, z1 - 0.02], [sx1 + dir * 0.95, fl2 + 0.95, z1 - 0.02], 0.022, 6);
  kit.cyl(steel, [sx1 + dir * 0.95, fl2, z1 - 0.02], [sx1 + dir * 0.95, fl2 + 0.95, z1 - 0.02], 0.02, 5);
  kit.box('concrete', Math.min(sx0, sx0 - dir * 0.3), G - 0.02, z0, Math.max(sx0, sx0 - dir * 0.3) + 0.0, G + 0.06, z1, 'b');
  out.colliders.push({ lot, local: [sx0 - dir * 0.1, (z0 + z1) / 2], r: 0.5 });

  // ---- mailboxes on the side wall by the stair
  {
    const sf = stairLeft ? { ox: xa, ry: -Math.PI / 2 } : { ox: xb, ry: Math.PI / 2 };
    kit.pushT(sf.ox, 0, zf - 0.55, sf.ry);
    const n = nU * 2, cols = nU, mw = 0.32, mh = 0.26;
    const mm = pick(rng, ['metalPaintedWhite', 'aluminum', 'metalPaintedDark']);
    const ux0 = stairLeft ? -cols * mw - 0.1 : 0.1;
    kit.box(mm, ux0 - 0.02, G + 0.95, 0, ux0 + cols * mw + 0.02, G + 0.95 + 2 * mh + 0.04, 0.3);
    for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
      const x = ux0 + c * mw, y = G + 0.97 + r * mh;
      kit.box('metalPaintedDark', x + 0.03, y + mh * 0.6, 0.3, x + mw - 0.03, y + mh * 0.68, 0.305, 'k');
      kit.box(mm, x + 0.01, y + 0.01, 0.3, x + mw - 0.01, y + mh - 0.01, 0.31, 'k');
    }
    kit.pop();
  }

  // ---- roof
  if (flat) {
    const x0 = xa - 0.1, x1 = xb + 0.1, za = zb - 0.1, zc = cz1 + 0.1;
    kit.box('concrete', x0, H, za, x1, H + 0.12, zc, '');
    const pm = wallMat === 'mortarB' ? 'mortarB' : 'sidingCement';
    kit.box(pm, x0, H + 0.12, zc - 0.12, x1, H + 0.55, zc, 'b');
    kit.box(pm, x0, H + 0.12, za, x1, H + 0.55, za + 0.12, 'b');
    kit.box(pm, x0, H + 0.12, za, x0 + 0.12, H + 0.55, zc, 'b');
    kit.box(pm, x1 - 0.12, H + 0.12, za, x1, H + 0.55, zc, 'b');
    kit.box('metalGalv', x0 - 0.02, H + 0.55, zc - 0.16, x1 + 0.02, H + 0.6, zc + 0.02);
    kit.box('metalGalv', x0 - 0.02, H + 0.55, za - 0.02, x1 + 0.02, H + 0.6, za + 0.16);
    kit.box('metalGalv', x0 - 0.02, H + 0.55, za, x0 + 0.16, H + 0.6, zc);
    kit.box('metalGalv', x1 - 0.16, H + 0.55, za, x1 + 0.02, H + 0.6, zc);
    kit.box('roofMetal', x0 + 0.12, H + 0.12, za + 0.12, x1 - 0.12, H + 0.14, zc - 0.12, 'b');
    kit.box('concrete', x0, H - 0.1, zc - 0.02, x1, H, zc);
    // drain pipes
    for (const x of [x0 + 0.3, x1 - 0.3]) { kit.cyl('pvcGray', [x, H + 0.2, zc + 0.05], [x, H - 0.2, zc + 0.12], 0.035, 6); kit.cyl('pvcGray', [x, H - 0.2, zc + 0.12], [x, G + 0.05, zc + 0.12], 0.035, 6); }
    // rooftop water tank / vent
    if (rng() < 0.5) { kit.cyl('metalPaintedWhite', [x0 + 1.5, H + 0.14, za + 1.5], [x0 + 1.5, H + 1.1, za + 1.5], 0.45, 12, true); }
    out.ridgeTop = Math.max(out.ridgeTop || 0, H + 0.6);
  } else {
    kit.pushT((xa + xb) / 2, 0, (zb + cz1) / 2);
    const r = gableRoof(kit, { lx: W, dz: D + cd, H, pitch: 0.2, oe: 0.4, ob: 0.35, mat: 'roofMetal', kind: 'metal', trim: pick(rng, ['metalPaintedWhite', 'metalPaintedDark', 'metalGalv']), soffit: 'sidingCement', rafters: false, gutter: pick(rng, ['pvcGray', 'pvcBrown']), ground: G, downpipes: [{ side: 1, x: stairLeft ? W / 2 - 0.15 : -W / 2 + 0.15 }, { side: -1, x: 0 }] });
    kit.pop();
    out.ridgeTop = Math.max(out.ridgeTop || 0, r.ridgeTop);
  }

  // ---- side equipment, AC units, clutter
  for (const [sx, ry] of [[xa, -Math.PI / 2], [xb, Math.PI / 2]]) {
    kit.pushT(sx, 0, (zf + zb) / 2, ry);
    for (let k = 0; k < 2; k++) if (rng() < 0.6) acUnit(kit, rand(rng, -D / 2 + 0.8, D / 2 - 2.5), G, 0.06, rng, { yHole: G + 2.2 + (k ? 2.6 : 0) });
    kit.pop();
  }
  kit.pushT((xa + xb) / 2, 0, zb, Math.PI);
  for (let i = 0; i < nU; i++) if (rng() < 0.7) acUnit(kit, -W / 2 + uw * (i + 0.5) + 1.1, G, 0.05, rng, { yHole: G + 2.3 });
  // 2F back balconies
  kit.box('concrete', -W / 2, fl2 - 0.15, 0, W / 2, fl2, 0.9);
  kit.box(steel, -W / 2, fl2 + 1.0, 0.85, W / 2, fl2 + 1.05, 0.9);
  kit.box('sidingMetal', -W / 2, fl2, 0.88, W / 2, fl2 + 1.0, 0.9, '');
  kit.pop();
  // service drop
  kit.pushT(0, 0, zf);
  const ax = lot.attachLocal.x, ay = lot.attachLocal.y;
  if (ay < H - 0.1) insulatorBracket(kit, ax, ay, lot.attachLocal.z - zf);
  else { kit.cyl('metalGalv', [ax, H - 1.0, 0.06], [ax, ay + 0.1, 0.06], 0.025, 6, true); insulatorBracket(kit, ax, ay, 0.06); }
  kit.pop();

  // corridor light descriptors (only a few make it into the final list)
  doorLights.sort((a, b) => a.floor - b.floor);
  doorLights.forEach((d, i) => out.lights.push({ kind: 'point', position: d.p, color: 0xffe0b0, intensity: d.floor === 1 ? 26 : 20, distance: 6, castShadow: false, priority: 0.62 - i * 0.03, tag: 'corridor' }));

  // front yard: concrete
  kit.box('concrete', -F / 2, G, zf + cd + 0.02, F / 2, G + 0.01, -0.15, 'b');
  kit.uo = kit.vo = 0;
  kit.pop();
}
