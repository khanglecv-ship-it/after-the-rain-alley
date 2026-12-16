// Showa-era two-story (or one-story) wooden house, generated per lot seed.
// Lot-local frame: +Z toward the road, property line z = 0, front wall z = -setback.
import * as THREE from 'three';
import { makeRng, rand, pick, LOT_GROUND_Y } from '../layout.js';
import { clamp, wpick } from './kit.js';
import { gableRoof, hipRoof, pentRoof, downpipe } from './roof.js';
import { wallWithOpenings, windowUnit, doorUnit, wallLamp, reveal, litMat } from './openings.js';
import { acUnit, elecMeter, gasMeter, waterHeater, propane, insulatorBracket, antenna, bsDish, clutter, storageShed } from './details.js';

const G = LOT_GROUND_Y;
const WARM = [0xffb070, 0xffc088, 0xff9d58, 0xffcf9a, 0xffb070];
const COOL = [0xcfe0ff, 0xe2ecff];

function faceOf(r, which) {
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
  switch (which) {
    case 'front': return { ox: cx, oz: r.z1, ry: 0, len: r.x1 - r.x0, toU: (x, z) => x - cx };
    case 'back': return { ox: cx, oz: r.z0, ry: Math.PI, len: r.x1 - r.x0, toU: (x, z) => cx - x };
    case 'right': return { ox: r.x1, oz: cz, ry: Math.PI / 2, len: r.z1 - r.z0, toU: (x, z) => cz - z };
    default: return { ox: r.x0, oz: cz, ry: -Math.PI / 2, len: r.z1 - r.z0, toU: (x, z) => z - cz };
  }
}
const pushFace = (kit, f) => kit.pushT(f.ox, 0, f.oz, f.ry);

/** Lit-state generator for a house (occupancy decides how many rooms are lit). */
function makeLighting(rng, occupancy) {
  const warm = pick(rng, WARM);
  return (kind, frontish = true) => {
    if (rng() > occupancy) return null;
    const cool = rng() < 0.16;
    const tint = cool ? pick(rng, COOL) : (rng() < 0.7 ? warm : pick(rng, WARM));
    const level = cool ? 0.75 + rng() * 0.25 : 0.6 + rng() * 0.45;
    let style = 'room';
    const r = rng();
    if (kind === 'frosted' || kind === 'lattice') style = 'glow';
    else if (r < 0.28) style = 'curtain';
    else if (r < 0.38 && !cool) style = 'shoji';
    return { tint, level, style, ctint: rng() < 0.5 ? undefined : pick(rng, [0xff9a50, 0xffc070, 0xe8a070]) };
  };
}

/** Place windows along a facade span. gen() returns a window spec with w. */
function layoutRow(rng, ua, ub, forbid, gen, maxN = 4) {
  const out = [];
  let u = ua + rand(rng, 0.3, 0.9);
  for (let guard = 0; guard < 24 && out.length < maxN; guard++) {
    const W = gen();
    const bw = W.shutter ? Math.min(0.95, W.w / 2 + 0.06) + 0.02 : 0;
    const need = W.w + bw;
    if (u + need > ub - 0.3) {
      if (W.w > 0.9) continue; // try a smaller one
      break;
    }
    const a = u, b = u + need;
    const hit = forbid.find(f => a < f[1] + 0.25 && b > f[0] - 0.25);
    if (hit) { u = hit[1] + 0.3; continue; }
    W.x = (W.shutter && W.shutter.side < 0) ? a + bw + W.w / 2 : a + W.w / 2;
    out.push(W);
    u = b + rand(rng, 0.35, 1.4);
  }
  return out;
}

export function buildHouse(kit, lot, out) {
  const rng = makeRng((lot.seed ^ 0x5bd1e995) >>> 0);
  const F = lot.frontage, sb = lot.setback, D = lot.depth;
  const two = lot.floors === 2;
  kit.push(lot.matrix);
  kit.uo = rng() * 7; kit.vo = rng() * 3;

  // ---------------------------------------------------------------- massing
  const gL = rand(rng, 0.5, 1.05), gR = rand(rng, 0.5, 1.05);
  let xa = -F / 2 + gL, xb = F / 2 - gR;
  const dW = lot.door.width;
  xa = Math.min(xa, lot.door.x - dW / 2 - 0.45); xb = Math.max(xb, lot.door.x + dW / 2 + 0.45);
  xa = Math.max(xa, -F / 2 + 0.3); xb = Math.min(xb, F / 2 - 0.3);
  const zf = -sb, zb = -sb - D;
  const ax = lot.attachLocal.x, ay = lot.attachLocal.y;
  const foot = { x0: xa, x1: xb, z0: zb, z1: zf };

  // style
  const era = wpick(rng, [['wood', 0.42], ['mortar', 0.36], ['reno', 0.22]]);
  const roofMat = wpick(rng, [['roofKawara', 0.5], ['roofKawaraBlue', 0.22], ['roofSlate', era === 'reno' ? 0.25 : 0.08], ['roofMetal', 0.14]]);
  const kind = roofMat === 'roofSlate' ? 'slate' : roofMat === 'roofMetal' ? 'metal' : 'kawara';
  const wallSets = {
    wood: () => ({ m1: 'sidingWood', s1: { lap: 0.19, battens: rng() < 0.6 ? 0.91 : 0, battenMat: 'woodTrim' }, m2: rng() < 0.55 ? 'sidingWood' : pick(rng, ['mortar', 'mortarB']), s2: null }),
    mortar: () => ({ m1: pick(rng, ['mortar', 'mortarB', 'mortarDark']), s1: {}, m2: null, s2: null, wains: rng() < 0.45 }),
    reno: () => ({ m1: pick(rng, ['mortar', 'mortarB', 'sidingCement']), s1: {}, m2: pick(rng, ['sidingMetal', 'sidingCement', 'sidingMetal']), s2: {} }),
  };
  const ws = wallSets[era]();
  if (!ws.m2) ws.m2 = ws.m1;
  if (!ws.s2) ws.s2 = ws.m2 === 'sidingWood' ? { lap: 0.19, battens: ws.s1.battens || 0, battenMat: 'woodTrim' } : (ws.m2 === 'sidingMetal' ? { vboard: 0.2 } : {});
  if (ws.m1 === 'sidingMetal') ws.s1 = { vboard: 0.2 };
  const trim = wpick(rng, [['woodTrim', era === 'wood' ? 0.8 : 0.4], ['metalPaintedWhite', 0.2], ['metalGalv', 0.12], ['metalPaintedDark', 0.18]]);
  const rafters = era === 'wood' ? rng() < 0.8 : rng() < 0.35;
  const soffit = rafters ? 'woodTrim' : pick(rng, ['sidingCement', 'metalPaintedWhite', 'woodTrim']);
  const gutMat = wpick(rng, [['pvcGray', 0.32], ['pvcBrown', 0.3], ['metalGalv', 0.18], ['plasticWhite', 0.2]]);
  const sashMat = era === 'wood' && rng() < 0.55 ? 'woodTrim' : (rng() < 0.55 ? 'aluminum' : 'aluminumBronze');
  const occupancy = rng() < 0.12 ? 0.05 : rand(rng, 0.35, 0.75);
  const litGen = makeLighting(rng, occupancy);
  const fndMat = pick(rng, ['concrete', 'mortarDark', 'concreteOld']);

  // heights
  const fT = G + rand(rng, 0.4, 0.52);
  const y2 = G + rand(rng, 2.95, 3.15);
  let roofType = wpick(rng, [['gableX', 0.45], ['gableZ', 0.22], ['hip', 0.33]]);
  if (kind === 'metal' && roofType === 'hip') roofType = 'gableX';
  const pitch = kind === 'kawara' ? rand(rng, 0.42, 0.52) : kind === 'slate' ? rand(rng, 0.38, 0.46) : rand(rng, 0.3, 0.42);
  const oe = rand(rng, 0.55, era === 'wood' ? 0.85 : 0.7), ob = rand(rng, 0.38, 0.6);
  const frontGable = roofType === 'gableZ';
  let H;
  if (two) {
    H = y2 + rand(rng, 2.5, 2.75);
    H = Math.max(H, ay + (rafters || frontGable ? 0.2 : 0.5));
  } else {
    H = G + rand(rng, 2.95, 3.2);
    H = Math.max(H, ay + 0.22);
  }

  // 1F wing (two-story houses on wide lots)
  let wing = null, body2 = { ...foot };
  if (two && (xb - xa) > 6.6 && rng() < 0.42) {
    const side = Math.abs(ax - xa) < Math.abs(ax - xb) ? 1 : -1;  // wing on the side away from the service attach
    const ww = rand(rng, 1.8, 2.7);
    const wset = rng() < 0.6 ? rand(rng, 0.0, 0.7) : 0;
    if (side < 0) { body2.x0 = xa + ww; wing = { side, x0: xa, x1: xa + ww, z0: zb + rand(rng, 0, 1.5), z1: zf - wset }; }
    else { body2.x1 = xb - ww; wing = { side, x0: xb - ww, x1: xb, z0: zb + rand(rng, 0, 1.5), z1: zf - wset }; }
    const dIn = lot.door.x + dW / 2 + 0.5 > wing.x0 && lot.door.x - dW / 2 - 0.5 < wing.x1;
    if (ax < body2.x0 + 0.3 || ax > body2.x1 - 0.3 || dIn) wing = null, body2 = { ...foot };
  }
  const B = two ? body2 : foot;

  // ---------------------------------------------------------------- front features
  const doorStyle = wpick(rng, [['recess', 0.33], ['canopy', 0.37], ['tile', 0.3]]);
  const doorKind = rng() < 0.65 ? 'slide' : 'hinged';
  const doorTH = 2.0 + (doorKind === 'slide' ? 0.36 : 0);
  const doorW = dW;
  const porchY = G + 0.3;
  const doorLit = rng() < 0.55 + occupancy * 0.3;
  const alcove = doorStyle === 'recess' ? { w: doorW + 0.35, d: Math.min(0.95, Math.max(0.6, 2.0)) } : null;
  const doorInWing = wing && lot.door.x > wing.x0 && lot.door.x < wing.x1;

  // balcony / front pent roof (2F)
  let balcony = null, pents = [];
  if (two) {
    const bl = (B.x1 - B.x0);
    if (rng() < 0.38 && bl > 4.5) {
      const bw = Math.min(bl - 1.0, rand(rng, 2.7, 3.7));
      const bc = clamp((B.x0 + B.x1) / 2 + rand(rng, -1.2, 1.2), B.x0 + bw / 2 + 0.3, B.x1 - bw / 2 - 0.3);
      balcony = { x0: bc - bw / 2, x1: bc + bw / 2, d: Math.min(0.95, sb - 0.5), posts: rng() < 0.6 };
      if (Math.abs(ax - bc) < bw / 2 + 0.3) balcony = null;
    }
    if (rng() < 0.7 || era === 'wood') {
      const yTop = y2 + rand(rng, 0.3, 0.42), dp = Math.min(sb - 0.35, rand(rng, 0.6, 0.95));
      const e0 = B.x0 - (wing && wing.side < 0 ? 0 : 0.25), e1 = B.x1 + (wing && wing.side > 0 ? 0 : 0.25);
      let spans = [[e0, e1]];
      if (balcony) spans = [[e0, balcony.x0 - 0.15], [balcony.x1 + 0.15, e1]].filter(s => s[1] - s[0] > 1.4);
      for (const s of spans) pents.push({ x0: s[0], x1: s[1], yTop, dp });
    }
  }
  const pentTop = pents.length ? pents[0].yTop : 0;

  // ---------------------------------------------------------------- foundations + walls
  const lights = out.lights;
  const addWinLight = (L, f, pri) => {
    if (!L) return;
    const p = kit.world(...L.local);
    lights.push({ kind: 'spot', position: p, target: kit.world(...L.target), color: L.tint, intensity: clamp(8 + L.area * 9 * L.level, 10, 40), distance: 8, angle: 1.05, penumbra: 0.85, castShadow: false, priority: pri, tag: 'window' });
  };

  const buildBox = (rect, floors, faces, wallTop, isMain) => {
    for (const which of faces) {
      const f = faceOf(rect, which);
      pushFace(kit, f);
      const u0 = -f.len / 2, u1 = f.len / 2;
      const isFront = which === 'front';
      const openings1 = [], openings2 = [];
      const wins = [];
      // ---- door / alcove on the front of the body that contains it
      let doorU = null;
      if (isFront && lot.door.x > rect.x0 && lot.door.x < rect.x1) {
        doorU = f.toU(lot.door.x, 0);
        if (alcove) openings1.push({ u0: doorU - alcove.w / 2, u1: doorU + alcove.w / 2, v0: G - 0.05, v1: porchY + 2.45 });
        else openings1.push({ u0: doorU - doorW / 2, u1: doorU + doorW / 2, v0: porchY, v1: porchY + doorTH });
      }
      // ---- windows
      const side = which === 'left' || which === 'right';
      const back = which === 'back';
      const forbid1 = [], forbid2 = [];
      if (doorU !== null) forbid1.push([doorU - (alcove ? alcove.w : doorW) / 2 - 0.1, doorU + (alcove ? alcove.w : doorW) / 2 + 0.1]);
      if (isFront && balcony && which === 'front') forbid2.push([f.toU(balcony.x0, 0), f.toU(balcony.x1, 0)]);
      if (side && wing && floors === 2 && ((which === 'left' && wing.side < 0) || (which === 'right' && wing.side > 0))) {
        // this face is hidden in 1F by the wing
        forbid1.push([u0, u1]);
      }
      const gen1 = () => {
        const r = rng();
        if (side || back) {
          if (r < 0.45) return { kind: 'frosted', w: pick(rng, [0.6, 0.74]), h: pick(rng, [0.5, 0.7, 0.9]), sill: fT + rand(rng, 1.0, 1.25), grille: true, hood: rng() < 0.4 ? 'metal' : null };
          if (r < 0.75) return { kind: era === 'wood' && rng() < 0.6 ? 'lattice' : 'slide', w: pick(rng, [1.2, 1.65]), h: 1.1, sill: fT + 0.85, grille: rng() < 0.3, hood: rng() < 0.3 ? 'metal' : null };
          return { kind: 'slide', w: 1.65, h: 1.8, sill: fT + 0.05, shutter: { side: rng() < 0.5 ? -1 : 1, closed: rng() < 0.4 } };
        }
        if (r < 0.32 && era === 'wood') return { kind: 'lattice', w: pick(rng, [1.65, 1.65, 2.5]), h: rand(rng, 1.1, 1.35), sill: fT + 0.75, grille: rng() < 0.25 };
        if (r < 0.48) return { kind: 'frosted', w: pick(rng, [0.6, 0.74, 0.9]), h: pick(rng, [0.6, 0.9]), sill: fT + rand(rng, 0.95, 1.2), grille: true };
        if (r < 0.7) return { kind: 'slide', w: 1.65, h: 1.8, sill: fT + 0.05, shutter: { side: rng() < 0.5 ? -1 : 1, closed: rng() < 0.35 } };
        return { kind: 'slide', w: pick(rng, [1.2, 1.65, 1.65]), h: rand(rng, 1.05, 1.15), sill: fT + 0.85, grille: rng() < 0.35, shutter: rng() < 0.3 ? { side: rng() < 0.5 ? -1 : 1, closed: rng() < 0.3 } : null };
      };
      const sill2 = Math.max(y2 + 0.85, pentTop + 0.2);
      const gen2 = () => {
        const r = rng();
        if (side || back) {
          if (r < 0.35) return { kind: 'frosted', w: 0.74, h: 0.7, sill: sill2 + 0.25, grille: rng() < 0.4 };
          return { kind: era === 'wood' && rng() < 0.4 ? 'lattice' : 'slide', w: pick(rng, [1.2, 1.65]), h: 1.1, sill: sill2, shutter: rng() < 0.4 ? { side: rng() < 0.5 ? -1 : 1, closed: rng() < 0.35 } : null };
        }
        if (r < 0.25 && era === 'wood') return { kind: 'lattice', w: 1.65, h: 1.15, sill: sill2 };
        return { kind: 'slide', w: pick(rng, [1.65, 1.65, 1.2, 2.5]), h: rand(rng, 1.08, 1.2), sill: sill2, shutter: rng() < 0.55 ? { side: rng() < 0.5 ? -1 : 1, closed: rng() < 0.3 } : null };
      };
      const n1 = side ? (rng() < 0.85 ? 2 : 1) : back ? 2 : 4;
      const n2 = side ? (rng() < 0.7 ? 1 : 2) : back ? 2 : 3;
      const top1 = floors === 2 ? y2 - 0.25 : wallTop - 0.35;
      const row1 = layoutRow(rng, u0, u1, forbid1, gen1, n1).filter(w => w.sill + w.h < top1);
      for (const w of row1) { w.y = w.sill; w.floor = 1; wins.push(w); }
      if (floors === 2) {
        const row2 = layoutRow(rng, u0, u1, forbid2, gen2, n2).filter(w => w.sill + w.h < wallTop - 0.35);
        for (const w of row2) { w.y = w.sill; w.floor = 2; wins.push(w); }
        if (isFront && balcony) {
          const bu0 = f.toU(balcony.x0, 0), bu1 = f.toU(balcony.x1, 0);
          const hw = Math.min(2.5, bu1 - bu0 - 0.6);
          wins.push({ kind: 'slide', w: hw, h: 1.85, y: y2 + 0.08, x: (bu0 + bu1) / 2, floor: 2, panes: hw > 2.2 ? 4 : 2 });
        }
      }
      for (const w of wins) {
        const sh = w.shutter ? Math.min(0.95, w.w / 2 + 0.06) : 0;
        (w.floor === 1 ? openings1 : openings2).push({ u0: w.x - w.w / 2, u1: w.x + w.w / 2, v0: w.y, v1: w.y + w.h });
      }
      // ---- wall surfaces
      const fv0 = G - 0.04;
      const fndOpen = openings1.filter(o => o.v0 < fT).map(o => ({ ...o, v0: Math.max(o.v0, fv0) }));
      kit.pushT(0, 0, 0.012);
      wallWithOpenings(kit, fndMat, u0 - 0.012, u1 + 0.012, fv0, fT, fndOpen);
      kit.pop();
      if (which === 'front' || which === 'back' || rng() < 0.7) {
        for (let k = 0; k < 4; k++) {
          const vu = u0 + 0.6 + rng() * (f.len - 1.2);
          if (fndOpen.some(o => vu > o.u0 - 0.3 && vu < o.u1 + 0.3)) continue;
          kit.box('metalPaintedDark', vu - 0.15, fT - 0.24, 0.006, vu + 0.15, fT - 0.12, 0.016);
        }
      }
      // flashing at the sill plate
      kit.box('metalGalv', u0 - 0.02, fT - 0.015, 0, u1 + 0.02, fT + 0.025, 0.035, 'k');
      const m1 = ws.m1, m2 = ws.m2;
      const st1 = (ws.wains && !side) ? {} : ws.s1;
      if (floors === 2) {
        const hidden1 = side && wing && ((which === 'left' && wing.side < 0) || (which === 'right' && wing.side > 0));
        if (!hidden1) {
          if (ws.wains) {
            wallWithOpenings(kit, 'sidingWood', u0, u1, fT, fT + 0.9, openings1, { lap: 0.18 });
            kit.box('woodTrim', u0 - 0.02, fT + 0.88, 0, u1 + 0.02, fT + 0.93, 0.04, 'k');
            wallWithOpenings(kit, m1, u0, u1, fT + 0.9, y2, openings1, st1);
          } else wallWithOpenings(kit, m1, u0, u1, fT, y2, openings1, st1);
        }
        wallWithOpenings(kit, m2, u0, u1, y2, wallTop, openings2, ws.s2);
        // floor band (幕板)
        kit.box(trim, u0 - 0.03, y2 - 0.09, 0, u1 + 0.03, y2 + 0.09, 0.035, 'k');
      } else {
        if (ws.wains) {
          wallWithOpenings(kit, 'sidingWood', u0, u1, fT, fT + 0.9, openings1, { lap: 0.18 });
          kit.box('woodTrim', u0 - 0.02, fT + 0.88, 0, u1 + 0.02, fT + 0.93, 0.04, 'k');
          wallWithOpenings(kit, m1, u0, u1, fT + 0.9, wallTop, openings1, st1);
        } else wallWithOpenings(kit, m1, u0, u1, fT, wallTop, openings1, st1);
      }
      // gable triangle
      const gableFace = (roofType === 'gableX' && side) || (roofType === 'gableZ' && !side);
      if (isMain && gableFace) {
        const t = Math.tan(pitch);
        const gm = floors === 2 ? m2 : m1;
        kit.poly(gm, [[u0, wallTop, 0], [u1, wallTop, 0], [0, wallTop + t * f.len / 2, 0]]);
        if (rng() < 0.7) {
          const vy = wallTop + t * f.len / 2 * 0.45;
          kit.box(trim, -0.3, vy - 0.2, 0, 0.3, vy + 0.2, 0.05);
          for (let k = 0; k < 5; k++) kit.box('metalPaintedDark', -0.25, vy - 0.16 + k * 0.075, 0.05, 0.25, vy - 0.13 + k * 0.075, 0.07, 'b');
        }
      }
      // corner boards (wood houses)
      if (era === 'wood') {
        kit.box('woodTrim', u0 - 0.025, fT, -0.02, u0 + 0.075, wallTop, 0.03, 'k');
        kit.box('woodTrim', u1 - 0.075, fT, -0.02, u1 + 0.025, wallTop, 0.03, 'k');
      }
      // ---- windows
      for (const w of wins) {
        const frosted = w.kind === 'frosted';
        const lit = (w.shutter && w.shutter.closed) ? null : litGen(w.kind, isFront);
        const W = {
          x: w.x, y: w.y, w: w.w, h: w.h, kind: w.kind, frame: w.kind === 'lattice' ? 'woodTrim' : sashMat,
          recess: (m1 === 'sidingWood' && w.floor === 1) || (m2 === 'sidingWood' && w.floor === 2) ? 0.05 : 0.085,
          reveal: w.kind === 'lattice' ? 'woodTrim' : (w.floor === 1 ? m1 : m2),
          lit, grille: w.grille, grilleMat: sashMat === 'woodTrim' ? 'aluminum' : sashMat,
          shutter: w.shutter ? { side: w.shutter.side, closed: w.shutter.closed, mat: era === 'wood' && rng() < 0.6 ? 'woodTrim' : pick(rng, ['metalPaintedWhite', 'aluminumBronze', 'metalGalv']) } : null,
          hood: w.hood || (w.floor === 2 && !w.shutter && rng() < 0.35 ? (era === 'wood' && rng() < 0.5 ? 'tile' : 'metal') : (w.floor === 1 && !pents.length && rng() < 0.3 ? 'metal' : null)),
          hoodMat: roofMat === 'roofMetal' || roofMat === 'roofSlate' ? 'roofKawara' : roofMat,
          panes: w.panes,
        };
        if (W.hood === 'metal') W.hoodMat = pick(rng, ['metalPaintedWhite', 'aluminum', 'metalGalv']);
        if (w.floor === 1 && pents.length && isFront && W.hood) W.hood = null;
        const L = windowUnit(kit, W, rng);
        if (L) addWinLight(L, f, (isFront ? 0.55 : 0.25) + (w.floor === 1 ? 0.05 : 0) + Math.min(0.2, L.area * 0.05) - sb * 0.03);
      }
      kit.pop();
    }
  };

  const wallTopMain = H;
  if (two) {
    buildBox(B, 2, ['front', 'back', 'left', 'right'], wallTopMain, true);
  } else {
    buildBox(foot, 1, ['front', 'back', 'left', 'right'], wallTopMain, true);
  }

  // ---------------------------------------------------------------- main roof
  const Rbase = { mat: roofMat, kind, trim, soffit, rafters, gutter: gutMat, ground: G, pitch, oe, ob, layers: kind === 'kawara' ? 3 + Math.floor(rng() * 3) : 0, phase: rng() };
  const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
  const bw = B.x1 - B.x0, bd = B.z1 - B.z0;
  let roofInfo;
  const dpFront = (lot.door.x > cx ? -1 : 1);
  if (roofType === 'gableX') {
    kit.pushT(cx, 0, cz);
    roofInfo = gableRoof(kit, { ...Rbase, lx: bw, dz: bd, H, downpipes: [{ side: 1, x: dpFront * (bw / 2 - 0.15) }, { side: -1, x: -dpFront * (bw / 2 - 0.15) }] });
    kit.pop();
  } else if (roofType === 'gableZ') {
    kit.pushT(cx, 0, cz, Math.PI / 2);
    roofInfo = gableRoof(kit, { ...Rbase, lx: bd, dz: bw, H, downpipes: [{ side: 1, x: -(bd / 2 - 0.15) }, { side: -1, x: (bd / 2 - 0.15) }] });
    kit.pop();
  } else {
    const along = bw >= bd;
    kit.pushT(cx, 0, cz, along ? 0 : Math.PI / 2);
    const lx = along ? bw : bd, dz = along ? bd : bw;
    roofInfo = hipRoof(kit, { ...Rbase, lx, dz, H, oe: oe * 0.95, downpipes: along ? [{ side: 1, x: dpFront * (lx / 2 - 0.15) }, { side: -1, x: dpFront * (lx / 2 - 0.15) }] : [{ side: 1, x: -(lx / 2 - 0.15) }] });
    kit.pop();
  }
  out.ridgeTop = Math.max(out.ridgeTop || 0, roofInfo.ridgeTop);

  // ---------------------------------------------------------------- front pent roofs (下屋庇)
  const pentMat = kind === 'kawara' ? roofMat : (rng() < 0.5 ? 'roofKawara' : roofMat);
  const pentKind = pentMat === roofMat ? kind : 'kawara';
  const fFront = faceOf(B, 'front');
  for (const p of pents) {
    pushFace(kit, fFront);
    const u0 = fFront.toU(p.x0, 0), u1 = fFront.toU(p.x1, 0);
    const dps = [];
    if (rng() < 0.8) dps.push(lot.door.x > (p.x0 + p.x1) / 2 ? u0 + 0.15 : u1 - 0.15);
    pentRoof(kit, { x0: u0, x1: u1, yTop: p.yTop, dp: p.dp, pitch: 0.42, mat: pentMat, kind: pentKind, trim, soffit, gutter: gutMat, ground: G, downpipes: dps, brackets: rafters ? [] : null, phase: rng() });
    kit.pop();
  }

  // ---------------------------------------------------------------- wing (1F annex with lean-to roof)
  if (wing) {
    const sideFace = faceOf(B, wing.side < 0 ? 'left' : 'right');
    const ww = wing.x1 - wing.x0;
    const t = Math.tan(0.4), yTop = y2 + 0.38;
    const dyW = 0.13 / Math.cos(0.4);
    const wallTopOuter = yTop - dyW - t * ww;
    // walls of the wing: front, outer side, back
    const wr = { x0: wing.x0, x1: wing.x1, z0: wing.z0, z1: wing.z1 };
    for (const which of ['front', 'back', wing.side < 0 ? 'left' : 'right']) {
      const f = faceOf(wr, which);
      pushFace(kit, f);
      const u0 = -f.len / 2, u1 = f.len / 2;
      const outerSide = which !== 'front' && which !== 'back';
      const top = outerSide ? wallTopOuter : wallTopOuter;
      const ops = [], wins = [];
      if (which === 'front') {
        const wy = fT + 0.75, wh = Math.min(1.1, top - 0.18 - wy);
        const w = { kind: era === 'wood' ? 'lattice' : 'slide', w: Math.min(1.65, ww - 0.5), h: wh, y: wy, x: 0 };
        if (wh > 0.5) { wins.push(w); ops.push({ u0: -w.w / 2, u1: w.w / 2, v0: w.y, v1: w.y + w.h }); }
      } else if (outerSide && rng() < 0.7) {
        const w = { kind: 'frosted', w: 0.74, h: 0.7, y: fT + 1.1, x: rand(rng, u0 + 0.8, u1 - 0.8), grille: true };
        wins.push(w); ops.push({ u0: w.x - w.w / 2, u1: w.x + w.w / 2, v0: w.y, v1: w.y + w.h });
      }
      kit.pushT(0, 0, 0.012);
      wallWithOpenings(kit, fndMat, u0 - 0.012, u1 + 0.012, G - 0.04, fT, ops.filter(o => o.v0 < fT));
      kit.pop();
      wallWithOpenings(kit, ws.m1, u0, u1, fT, top, ops, ws.s1);
      if (!outerSide) {
        // sloped top triangle up to the main body wall
        const hiU = (which === 'front') === (wing.side < 0) ? u1 : u0;
        const loU = hiU === u1 ? u0 : u1;
        if (hiU === u1) kit.poly(ws.m1, [[u0, top, 0], [u1, top, 0], [u1, yTop - dyW, 0]]);
        else kit.poly(ws.m1, [[u0, top, 0], [u1, top, 0], [u0, yTop - dyW, 0]]);
      }
      for (const w of wins) {
        const lit = litGen(w.kind, which === 'front');
        const L = windowUnit(kit, { x: w.x, y: w.y, w: w.w, h: w.h, kind: w.kind, frame: w.kind === 'lattice' ? 'woodTrim' : sashMat, recess: 0.06, reveal: ws.m1, lit, grille: w.grille }, rng);
        if (L) addWinLight(L, f, which === 'front' ? 0.5 : 0.2);
      }
      kit.pop();
    }
    // lean-to roof on the main body's side wall
    pushFace(kit, sideFace);
    const ua = sideFace.toU(0, wing.z0), ub = sideFace.toU(0, wing.z1);
    const x0 = Math.min(ua, ub) - 0.3, x1 = Math.max(ua, ub) + 0.35;
    pentRoof(kit, { x0, x1, yTop, dp: ww + 0.45, pitch: 0.4, mat: pentMat, kind: pentKind, trim, soffit, gutter: gutMat, ground: G, downpipes: [wing.side < 0 ? x1 - 0.25 : x0 + 0.25], dpWall: ww, phase: rng() });
    kit.pop();
  }

  // ---------------------------------------------------------------- entrance
  const dx = lot.door.x;
  const doorFaceZ = doorInWing ? wing.z1 : zf;
  if (alcove && !doorInWing) {
    const ad = Math.min(0.95, Math.max(0.65, 0.9));
    const a0 = dx - alcove.w / 2, a1 = dx + alcove.w / 2, top = porchY + 2.45;
    // alcove side walls, ceiling
    kit.quad(ws.m1, [a0, porchY, zf - ad], [a0, porchY, zf], [a0, top, zf], [a0, top, zf - ad]);
    kit.quad(ws.m1, [a1, porchY, zf], [a1, porchY, zf - ad], [a1, top, zf - ad], [a1, top, zf]);
    kit.quad('woodTrim', [a0, top, zf], [a0, top, zf - ad], [a1, top, zf - ad], [a1, top, zf]);
    kit.box('woodTrim', a0 - 0.05, top - 0.02, zf - 0.02, a1 + 0.05, top + 0.12, zf + 0.04, 'k');
    // back wall with the door
    kit.pushT(dx, 0, zf - ad);
    wallWithOpenings(kit, ws.m1, -alcove.w / 2, alcove.w / 2, porchY, top, [{ u0: -doorW / 2, u1: doorW / 2, v0: porchY, v1: porchY + doorTH }], ws.s1);
    doorUnit(kit, { x: 0, y: porchY, w: doorW, h: 2.0, kind: doorKind, transom: doorKind === 'slide', frame: rng() < 0.4 ? 'woodTrim' : 'aluminumBronze', lit: doorLit, tint: 0xffc890, level: 0.55, reveal: ws.m1, grid: rng() < 0.5 ? 'h' : 'x' }, rng);
    kit.pop();
    // floor + ceiling lamp
    kit.box('stonePaver', a0, G, zf - ad, a1, porchY, zf + 0.02, 'b');
    const lm = kit.getMat('entranceLamp', { tint: 0xffc580, level: 1 });
    kit.cyl(lm, [dx, top - 0.06, zf - ad / 2], [dx, top, zf - ad / 2], 0.11, 10, true);
    lights.push({ kind: 'spot', position: kit.world(dx, top - 0.1, zf - ad / 2 + 0.1), target: kit.world(dx, G, zf + 0.8), color: 0xffc27a, intensity: 55, distance: 8, angle: 1.0, penumbra: 0.7, castShadow: false, priority: 0.95 - sb * 0.05, tag: 'entrance' });
    porchSteps(kit, dx, doorW + 0.8, zf + 0.02, sb, porchY, rng, 0.0);
    // nameplate + intercom next to the alcove
    out.signs.push({ kind: 'name', lot, local: [a1 + 0.22, porchY + 1.45, zf + 0.012], w: 0.11, h: 0.3 });
    kit.box('plasticGray', a1 + 0.16, porchY + 1.05, zf, a1 + 0.27, porchY + 1.22, zf + 0.035);
  } else {
    const zD = doorFaceZ;
    kit.pushT(0, 0, zD);
    doorUnit(kit, { x: dx, y: porchY, w: doorW, h: 2.0, kind: doorKind, transom: doorKind === 'slide', frame: rng() < 0.4 ? 'woodTrim' : 'aluminumBronze', lit: doorLit, tint: 0xffc890, level: 0.55, reveal: ws.m1, grid: rng() < 0.5 ? 'h' : 'x' }, rng);
    // canopy
    const cTop = porchY + 2.0 + (doorKind === 'slide' ? 0.36 : 0.3) + 0.15;
    const cw0 = dx - doorW / 2 - 0.45, cw1 = dx + doorW / 2 + 0.45;
    const cdp = Math.min(0.95, sb - 0.4);
    const underFront = pents.some(p => p.x0 < dx && p.x1 > dx) && !doorInWing;
    if (doorStyle === 'tile' && !underFront) {
      pentRoof(kit, { x0: cw0, x1: cw1, yTop: cTop + 0.35, dp: cdp, pitch: 0.42, mat: pentMat, kind: pentKind, trim, soffit, gutter: null, brackets: [cw0 + 0.12, cw1 - 0.12], phase: rng() });
    } else if (!underFront || cTop < pentTop - t2(pents) - 0.3) {
      const cm = pick(rng, ['concrete', 'metalPaintedWhite', 'aluminumBronze']);
      kit.box(cm, cw0, cTop, 0, cw1, cTop + 0.1, cdp);
      kit.box(cm, cw0, cTop + 0.1, cdp - 0.03, cw1, cTop + 0.16, cdp);
    }
    const lampSide = (rng() < 0.5 ? -1 : 1);
    const lx = dx + lampSide * (doorW / 2 + 0.28);
    const lp = wallLamp(kit, lx, porchY + 1.85, { kind: pick(rng, ['box', 'globe', 'lantern']), tint: pick(rng, [0xffc580, 0xffb060, 0xffd8a0]) }, rng);
    lights.push({ kind: 'point', position: lp, color: 0xffc07a, intensity: rand(rng, 35, 70), distance: 7, castShadow: false, priority: 0.92 - sb * 0.05, tag: 'entrance' });
    // nameplate + intercom
    const nx = dx - lampSide * (doorW / 2 + 0.22);
    out.signs.push({ kind: 'name', lot, local: [nx, porchY + 1.5, zD + 0.012], w: 0.11, h: 0.3 });
    kit.box('plasticGray', nx - 0.05, porchY + 1.1, 0, nx + 0.05, porchY + 1.26, 0.035);
    kit.box('metalPaintedDark', nx - 0.035, porchY + 1.13, 0.035, nx + 0.035, porchY + 1.2, 0.04, 'k');
    kit.pop();
    porchSteps(kit, dx, doorW + 0.6, zD, -zD, porchY, rng, 0.0);
  }
  // address plate (blue) on the wall near the door
  if (!['blockWall', 'blockWallFence', 'woodFence'].includes(lot.frontType)) out.signs.push({ kind: 'addr', lot, local: [clamp(dx + (rng() < 0.5 ? -1 : 1) * (doorW / 2 + 0.75), xa + 0.3, xb - 0.3), G + 2.15, (doorInWing ? wing.z1 : zf) + 0.015], w: 0.3, h: 0.1 });

  // ---------------------------------------------------------------- service equipment on the front wall
  kit.pushT(0, 0, zf);
  insulatorBracket(kit, ax, ay, lot.attachLocal.z - zf);
  const mx = clamp(ax + (rng() < 0.5 ? -0.5 : 0.5), B.x0 + 0.3, B.x1 - 0.3);
  const doorClear = (x) => Math.abs(x - dx) > doorW / 2 + 0.45;
  if (doorClear(mx)) {
    elecMeter(kit, mx, G + 1.75);
    kit.cyl('pvcGray', [mx, G + 2.03, 0.04], [mx, ay - 0.15, 0.04], 0.014, 5);
    kit.cyl('pvcGray', [mx, ay - 0.15, 0.04], [ax, ay - 0.1, 0.04], 0.014, 5);
  }
  kit.pop();

  // ---------------------------------------------------------------- AC units, side equipment
  const keep = [...lot.pots.filter(p => !p.outside).map(p => [p.x, p.z])];
  if (lot.setback > 2.3 && !lot.cap) keep.push([lot.gate.x > 0 ? -F / 2 + 1.1 : F / 2 - 1.1, -1.0]);
  const clear = (x, z, r = 0.75) => keep.every(([px, pz]) => Math.hypot(px - x, pz - z) > r) && Math.abs(x - dx) > doorW / 2 + 0.6 && Math.abs(x - lot.gate.x) > lot.gate.width / 2 + 0.3;
  const nAC = rng() < 0.55 ? 2 : 1;
  let acPlaced = 0;
  // A: front wall, ground
  const tryFrontAC = () => {
    for (let k = 0; k < 6; k++) {
      const x = rand(rng, B.x0 + 0.6, B.x1 - 0.6);
      if (!clear(x, zf + 0.3, 0.9)) continue;
      if (sb < 1.3) return false;
      kit.pushT(0, 0, zf);
      acUnit(kit, x, G, 0.07, rng, { yHole: rng() < 0.5 ? G + 2.25 : (two ? y2 + 0.15 : G + 2.3), ductSide: rng() < 0.5 ? -1 : 1 });
      kit.pop();
      return true;
    }
    return false;
  };
  // B: on the front pent roof
  const tryRoofAC = () => {
    if (!pents.length) return false;
    const p = pents[0];
    const x = rand(rng, p.x0 + 0.7, p.x1 - 0.7);
    kit.pushT(0, 0, zf);
    const yb = p.yTop - Math.tan(0.42) * 0.55 + 0.1;
    kit.box('metalGalv', x - 0.4, yb - 0.25, 0.15, x - 0.36, yb, 0.65);
    kit.box('metalGalv', x + 0.36, yb - 0.25, 0.15, x + 0.4, yb, 0.65);
    acUnit(kit, x, yb, 0.22, rng, { stand: 'none', yHole: null });
    kit.pop();
    return true;
  };
  // C: 2F wall bracket on a side face
  const trySideAC = (whichSide) => {
    const f = faceOf(B, whichSide);
    const gap = whichSide === 'left' ? (B.x0 + F / 2) : (F / 2 - B.x1);
    pushFace(kit, f);
    const u = rand(rng, -f.len / 2 + 1.0, -f.len / 2 + 2.6);
    if (two && rng() < 0.5) acUnit(kit, u, y2 + 0.25, 0.08, rng, { stand: 'bracket', yHole: y2 + 1.9 });
    else if (gap > 0.95) acUnit(kit, u, G, 0.06, rng, { yHole: G + 2.2 });
    else { kit.pop(); return false; }
    kit.pop();
    return true;
  };
  const order = [tryFrontAC, tryRoofAC, () => trySideAC(gL > gR ? 'left' : 'right'), () => trySideAC(gL > gR ? 'right' : 'left')];
  if (rng() < 0.5) order.unshift(order.splice(1, 1)[0]);
  for (const fn of order) { if (acPlaced >= nAC) break; if (fn()) acPlaced++; }

  // side passage equipment + clutter
  for (const whichSide of ['left', 'right']) {
    const f = faceOf(foot, whichSide);
    const gap = whichSide === 'left' ? (foot.x0 + F / 2) : (F / 2 - foot.x1);
    pushFace(kit, f);
    const L = f.len;
    if (rng() < 0.75) waterHeater(kit, -L / 2 + rand(rng, 1.2, Math.max(1.3, L - 1.5)), G + 1.0, G);
    if (rng() < 0.6) gasMeter(kit, L / 2 - rand(rng, 0.8, 1.6), G + 0.5, G);
    if (rng() < 0.22 && gap > 0.7) propane(kit, L / 2 - rand(rng, 0.9, 1.8), G, rng);
    kit.pop();
    // clutter in the passage (lot frame)
    const xm = whichSide === 'left' ? (-F / 2 + foot.x0) / 2 : (F / 2 + foot.x1) / 2;
    if (gap > 0.6) {
      const n = Math.floor(rand(rng, 0, 3.2));
      for (let k = 0; k < n; k++) {
        const z = rand(rng, zb + 0.6, zf - 1.0);
        clutter(kit, xm, G, z, rng);
      }
      if (rng() < 0.25 && gap > 1.0) storageShed(kit, xm, G, zb + 1.2, whichSide === 'left' ? Math.PI / 2 : -Math.PI / 2, 1.3, Math.min(0.75, gap - 0.15), 1.6);
    }
  }

  // ---------------------------------------------------------------- balcony
  if (balcony) buildBalcony(kit, balcony, zf, y2, G, rng);

  // ---------------------------------------------------------------- antenna / dish
  if (rng() < 0.65) {
    const t = Math.tan(pitch);
    let px, pz, py;
    if (roofType === 'gableX') { px = (rng() < 0.5 ? B.x0 + 0.3 : B.x1 - 0.3); pz = cz - 0.3; py = roofInfo.ridgeTop - 0.25; }
    else if (roofType === 'gableZ') { px = cx; pz = B.z0 + 0.4; py = roofInfo.ridgeTop - 0.3; }
    else { px = cx + rand(rng, -0.5, 0.5); pz = cz - 0.3; py = roofInfo.ridgeTop - 0.25; }
    antenna(kit, px, py, pz, rand(rng, 1.4, 2.4), rng);
  }
  if (rng() < 0.3 && two) {
    const f = faceOf(B, rng() < 0.5 ? 'front' : (gL > gR ? 'left' : 'right'));
    pushFace(kit, f);
    bsDish(kit, -f.len / 2 + 0.5, y2 + 1.95, 0.05, rng);
    kit.pop();
  }

  // ---------------------------------------------------------------- front yard
  frontYard(kit, lot, { xa, xb, zf, dx, doorW, rng, keep });

  kit.uo = 0; kit.vo = 0;
  kit.pop();
}
const t2 = (pents) => pents.length ? Math.tan(0.42) * pents[0].dp : 0;

function porchSteps(kit, x, w, z, sb, porchY, rng, _) {
  const mat = rng() < 0.5 ? 'concrete' : 'stonePaver';
  const pd = Math.min(0.85, sb - 0.45);
  if (pd < 0.3) return;
  kit.box(mat, x - w / 2, G - 0.02, z, x + w / 2, porchY, z + pd, 'b');
  const sd = Math.min(0.3, sb - pd - 0.2);
  if (sd > 0.15) kit.box(mat, x - w / 2 + 0.08, G - 0.02, z + pd, x + w / 2 - 0.08, G + 0.15, z + pd + sd, 'b');
}

function buildBalcony(kit, b, zf, y2, G, rng) {
  const m = 'aluminum', d = b.d;
  const x0 = b.x0, x1 = b.x1, z0 = zf, z1 = zf + d, y = y2 + 0.05;
  kit.box(m, x0, y - 0.12, z0, x1, y, z1);
  // railing
  const top = y + 1.05;
  kit.box(m, x0, top - 0.05, z1 - 0.05, x1, top, z1);
  kit.box(m, x0, top - 0.05, z0, x0 + 0.05, top, z1);
  kit.box(m, x1 - 0.05, top - 0.05, z0, x1, top, z1);
  kit.box(m, x0, y + 0.08, z1 - 0.04, x1, y + 0.12, z1);
  for (const px of [x0, x1]) kit.box(m, px - (px === x0 ? 0 : 0.06), y, z1 - 0.06, px + (px === x0 ? 0.06 : 0), top, z1);
  const n = Math.round((x1 - x0) / 0.11);
  for (let k = 1; k < n; k++) { const xx = x0 + ((x1 - x0) * k) / n; kit.box(m, xx - 0.01, y + 0.12, z1 - 0.03, xx + 0.01, top - 0.05, z1 - 0.01, 'tb'); }
  for (const px of [x0 + 0.03, x1 - 0.03]) {
    const nz = Math.round(d / 0.11);
    for (let k = 1; k < nz; k++) { const zz = z0 + (d * k) / nz; kit.box(m, px - 0.01, y, zz - 0.01, px + 0.01, top - 0.05, zz + 0.01, 'tb'); }
  }
  if (b.posts) for (const px of [x0 + 0.05, x1 - 0.05]) kit.box(m, px - 0.04, G, z1 - 0.1, px + 0.04, y - 0.12, z1 - 0.02);
  // laundry poles on brackets
  for (const px of [x0 + 0.15, x1 - 0.15]) kit.box(m, px - 0.015, top, z0 + 0.25, px + 0.015, top + 0.35, z0 + 0.29);
  for (const zz of [z0 + 0.3, z0 + 0.62]) kit.cyl('stainless', [x0 + 0.05, top + 0.32, zz], [x1 - 0.05, top + 0.32, zz], 0.017, 6, true);
  for (const px of [x0 + 0.15, x1 - 0.15]) kit.box(m, px - 0.015, top + 0.3, z0 + 0.25, px + 0.015, top + 0.34, z0 + 0.7);
  // a few hangers / towels left out
  if (rng() < 0.5) {
    const xx = x0 + 0.5 + rng() * (x1 - x0 - 1);
    kit.quad('plasticWhite', [xx, top - 0.25, z0 + 0.62], [xx + 0.5, top - 0.25, z0 + 0.62], [xx + 0.5, top + 0.31, z0 + 0.62], [xx, top + 0.31, z0 + 0.62]);
    kit.quad('plasticWhite', [xx + 0.5, top - 0.25, z0 + 0.61], [xx, top - 0.25, z0 + 0.61], [xx, top + 0.31, z0 + 0.61], [xx + 0.5, top + 0.31, z0 + 0.61]);
  }
}

/** Approach path, gravel beds, moss strips. Lot-local frame. */
export function frontYard(kit, lot, { xa, xb, zf, dx, doorW, rng, keep }) {
  const F = lot.frontage;
  const gx = lot.gate.x;
  const style = rng() < 0.45 ? 'stones' : (rng() < 0.6 ? 'concrete' : 'pavers');
  // yard base: gravel bed or concrete over the whole front yard
  const base = rng() < 0.55 ? 'gravel' : 'concreteOld';
  kit.box(base, -F / 2, G, zf + 0.0, F / 2, G + 0.008, -0.15, 'b');
  // moss / soil strip along the boundary wall
  if (rng() < 0.7) kit.box('mossGround', -F / 2, G + 0.008, -0.6, F / 2, G + 0.012, -0.15, 'b');
  const zP = zf + 1.05;
  if (style === 'concrete') {
    // L-shaped concrete path gate -> door
    kit.box('concrete', gx - 0.55, G, -0.15 - Math.max(0.1, -zP - 0.15), gx + 0.55, G + 0.02, -0.15, 'b');
    const a = Math.min(gx - 0.55, dx - 0.5), b2 = Math.max(gx + 0.55, dx + 0.5);
    kit.box('concrete', a, G, zf + 0.85, b2, G + 0.02, Math.min(zP + 0.4, -0.2), 'b');
  } else {
    const p0 = [gx, -0.45], p1 = [dx, zf + 1.1];
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const n = Math.max(1, Math.round(L / 0.55));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = p0[0] + (p1[0] - p0[0]) * t + (rng() - 0.5) * 0.12, z = p0[1] + (p1[1] - p0[1]) * t;
      if (z > -0.25) continue;
      if (style === 'stones') {
        const r = 0.2 + rng() * 0.08, seg = 7;
        const pts = [];
        for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2 + rng() * 0.4; const rr = r * (0.8 + rng() * 0.3); pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
        kit.pushT(x, G, z, rng() * 3);
        const top = pts.map(([a, b]) => [a, 0.035, -b]);
        kit.poly('stonePaver', top);
        for (let k = 0; k < seg; k++) { const a = pts[k], b = pts[(k + 1) % seg]; kit.quad('stonePaver', [a[0], -0.01, -a[1]], [b[0], -0.01, -b[1]], [b[0], 0.035, -b[1]], [a[0], 0.035, -a[1]]); }
        kit.pop();
      } else {
        kit.pushT(x, G, z, Math.atan2(p1[0] - p0[0], p1[1] - p0[1]));
        kit.box('stonePaver', -0.3, 0, -0.2, 0.3, 0.03, 0.2, 'b');
        kit.pop();
      }
    }
  }
}
