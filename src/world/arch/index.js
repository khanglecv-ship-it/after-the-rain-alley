// Architecture module (houses, apartment, walls, fences, gateposts, gutters, AC units, U-channels,
// vista closure / backdrop town).
// Contract: export function buildArchitecture(ctx) -> { group, lights, colliders }
import * as THREE from 'three';
import { Kit, clamp } from './kit.js';
import { buildHouse, frontYard } from './house.js';
import { buildApartment } from './apartment.js';
import { buildFrontBoundary, blockWall, sideWall } from './boundary.js';
import { channelRun } from './channel.js';
import { simpleHouse, hut, blockBuilding, waterTower } from './backdrop.js';
import { SignAtlas, signPlate } from './signs.js';
import { clutter } from './details.js';

export function buildArchitecture(ctx) {
  const t0 = performance.now();
  const { layout, getMat } = ctx;
  const { lots, LENGTH, PROP_LINE, ROAD_HALF, LOT_GROUND_Y: G, makeRng, rand, pick, frameAt, toRoadCoords, infra } = layout;
  const kit = new Kit(getMat);
  const atlas = new SignAtlas(2048);
  const out = { lights: [], colliders: [], signs: [], keepOut: [] };
  const rng = makeRng(90210);

  // ---------------------------------------------------------------- extrapolated frames
  const UP = new THREE.Vector3(0, 1, 0);
  const f0 = frameAt(0), f1 = frameAt(LENGTH);
  const frameX = (s) => {
    if (s < 0) return { pos: f0.pos.clone().addScaledVector(f0.tan, s), tan: f0.tan.clone(), left: f0.left.clone() };
    if (s > LENGTH) return { pos: f1.pos.clone().addScaledVector(f1.tan, s - LENGTH), tan: f1.tan.clone(), left: f1.left.clone() };
    const f = frameAt(s); return { pos: f.pos, tan: f.tan, left: f.left };
  };
  const ptX = (s, off, y = 0) => { const f = frameX(s); return f.pos.clone().addScaledVector(f.left, off).setY(y); };
  /** Lot-like frame: origin on the line at offset `inset` (side sign), +Z toward the road. */
  const lotFrame = (s, sideSign, inset = PROP_LINE) => {
    const f = frameX(s);
    const sideVec = f.left.clone().multiplyScalar(sideSign);
    const origin = f.pos.clone().addScaledVector(sideVec, inset).setY(0);
    const zAxis = sideVec.clone().negate();
    const rotY = Math.atan2(zAxis.x, zAxis.z);
    const matrix = new THREE.Matrix4().compose(origin, new THREE.Quaternion().setFromAxisAngle(UP, rotY), new THREE.Vector3(1, 1, 1));
    return { origin, rotY, matrix };
  };
  const capStart = lots.find(l => l.cap === 'start'), capEnd = lots.find(l => l.cap === 'end');
  const S0 = -2.6, S1 = LENGTH + 6;   // cap property lines in road arc length

  // ---------------------------------------------------------------- fillers (vista closure at both ends)
  let fid = 1000;
  const makeFiller = (side, s0, s1, type, seed) => {
    const sideSign = side === 'L' ? 1 : -1;
    const frontage = s1 - s0, sMid = (s0 + s1) / 2;
    const fr = lotFrame(sMid, sideSign);
    const r = makeRng(seed);
    const lot = { id: fid++, side, sideSign, type, s0, s1, sMid, frontage, depth: rand(r, 7.6, 8.6), setback: rand(r, 1.4, 2.0), floors: r() < 0.8 ? 2 : 1, ...fr, seed, filler: true };
    lot.frontType = type === 'yard' ? 'blockWall' : pick(r, ['blockWall', 'woodFence', 'blockWallFence']);
    const gx = type === 'yard' ? 0 : rand(r, -frontage / 2 + 1.3, frontage / 2 - 1.3);
    lot.gate = type === 'yard' ? { x: 0, width: 0 } : { x: gx, width: rand(r, 0.95, 1.2) };
    lot.door = { x: clamp(gx + rand(r, -0.6, 0.6), -frontage / 2 + 1.1, frontage / 2 - 1.1), width: rand(r, 1.4, 1.7) };
    lot.attachLocal = new THREE.Vector3(clamp(gx + 1.5, -frontage / 2 + 0.8, frontage / 2 - 0.8), lot.floors === 2 ? 5.2 : 3.1, -lot.setback + 0.05);
    lot.pots = [];
    lot.toWorld = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(lot.matrix);
    lot.attachPoint = lot.toWorld(lot.attachLocal.x, lot.attachLocal.y, lot.attachLocal.z);
    return lot;
  };
  const sideLots = { L: [], R: [] };
  for (const l of lots) if (!l.cap) sideLots[l.side].push(l);
  for (const k of ['L', 'R']) sideLots[k].sort((a, b) => a.s0 - b.s0);
  const fillers = [];
  for (const k of ['L', 'R']) {
    const arr = sideLots[k];
    const first = arr[0], last = arr[arr.length - 1];
    const a0 = S0, a1 = first.s0 - 0.7;
    if (a1 - a0 > 1.2) fillers.push(makeFiller(k, a0, a1, 'yard', 4000 + (k === 'L' ? 1 : 2)));
    let b0 = last.s1 + rand(rng, 0.8, 1.2);
    const b1 = S1;
    while (b1 - b0 > 2.0) {
      const rem = b1 - b0;
      if (rem >= 7.5) {
        const fr = rem < 12 ? rem : rand(rng, 7.8, 9.5);
        fillers.push(makeFiller(k, b0, b0 + fr, 'house', 5000 + fid * 13));
        b0 += fr + rand(rng, 0.7, 1.1);
      } else { fillers.push(makeFiller(k, b0, b1, 'yard', 6000 + fid)); break; }
    }
  }
  for (const f of fillers) sideLots[f.side].push(f);
  for (const k of ['L', 'R']) sideLots[k].sort((a, b) => a.s0 - b.s0);

  // address numbering
  const addr = new Map();
  for (const k of ['L', 'R']) { let ban = 1 + Math.floor(rng() * 3); for (const l of sideLots[k]) { addr.set(l, { chome: k === 'L' ? 3 : 2, ban }); ban += 1 + (rng() < 0.3 ? 1 : 0); } }
  addr.set(capStart, { chome: 1, ban: 7 }); addr.set(capEnd, { chome: 4, ban: 2 });

  // ---------------------------------------------------------------- per-lot extensions / back depths
  const backDepth = new Map();
  const ext = new Map();
  for (const k of ['L', 'R']) {
    const arr = sideLots[k];
    arr.forEach((l, i) => {
      const prev = arr[i - 1], next = arr[i + 1];
      const gPrev = prev ? (l.s0 - prev.s1) / 2 : 0, gNext = next ? (next.s1 > 0 ? (next.s0 - l.s1) / 2 : 0) : 0;
      // local +x is +s on the left side, -s on the right side
      ext.set(l, k === 'L' ? { l: gPrev, r: gNext } : { l: gNext, r: gPrev });
      const bd = l.type === 'house' || l.type === 'apartment' ? l.setback + l.depth + rand(rng, 0.9, 1.6) : l.type === 'garden' ? 9.6 : l.type === 'parking' ? 7.9 : 9.5;
      backDepth.set(l, bd);
    });
  }
  ext.set(capStart, { l: 0, r: 0 }); ext.set(capEnd, { l: 0, r: 0 });

  // ---------------------------------------------------------------- lots
  const allLots = [...sideLots.L, ...sideLots.R, capStart, capEnd];
  for (const lot of allLots) {
    const vend = infra?.vending?.pos ? infra.vending.pos.clone().applyMatrix4(lot.matrix.clone().invert()) : null;
    out.keepOut = vend ? [[vend.x, vend.z]] : [];
    if (lot.type === 'house') buildHouse(kit, lot, out);
    else if (lot.type === 'apartment') buildApartment(kit, lot, out, atlas);
    else if (lot.type === 'garden') gardenLot(kit, lot, makeRng(lot.seed + 77));
    else if (lot.type === 'yard') yardLot(kit, lot, makeRng(lot.seed + 99));
    kit.push(lot.matrix);
    buildFrontBoundary(kit, lot, ext.get(lot), out, atlas, addr.get(lot) || { chome: 2, ban: 1 });
    // back wall
    if (!lot.cap) {
      const e = ext.get(lot), bd = backDepth.get(lot);
      kit.pushT(0, 0, -bd);
      blockWall(kit, -lot.frontage / 2 - e.l, lot.frontage / 2 + e.r, pick(makeRng(lot.seed + 5), [1.6, 1.8, 2.0]), rng, { za: -0.06, zb: 0.06, coping: 'none' });
      kit.pop();
    }
    kit.pop();
  }
  // side boundary walls in the inter-lot gaps (perpendicular to the road)
  for (const k of ['L', 'R']) {
    const arr = sideLots[k], sideSign = k === 'L' ? 1 : -1;
    for (let i = 0; i < arr.length - 1; i++) {
      const a = arr[i], b = arr[i + 1];
      const sg = (a.s1 + b.s0) / 2;
      const fr = lotFrame(sg, sideSign);
      kit.push(fr.matrix);
      const depth = Math.max(backDepth.get(a), backDepth.get(b));
      const r2 = makeRng(a.seed + b.seed);
      const h = a.type === 'parking' && b.type === 'parking' ? 0 : pick(r2, [1.2, 1.4, 1.6, 1.8]);
      if (h) sideWall(kit, depth, h, r2);
      // gap ground clutter
      if (r2() < 0.4 && b.s0 - a.s1 > 0.9) clutter(kit, 0.25 * (r2() < 0.5 ? -1 : 1), G, -rand(r2, 2.5, 6), r2);
      kit.pop();
    }
    // outer end walls toward the caps
    for (const [s, dir] of [[S0, 1], [S1, -1]]) {
      const fr = lotFrame(s, sideSign);
      kit.push(fr.matrix);
      const cap = s === S0 ? capStart : capEnd;
      sideWall(kit, 14, 1.8, rng, -(cap.frontage / 2 + 0.25 - PROP_LINE));
      kit.pop();
    }
  }

  // ---------------------------------------------------------------- lot ground ribbons (y = LOT_GROUND_Y)
  const groundMat = (l) => l ? ({ house: 'soil', apartment: 'concreteOld', garden: 'mossGround', parking: 'concrete', yard: 'gravel' }[l.type] || 'soil') : 'soil';
  for (const k of ['L', 'R']) {
    const sideSign = k === 'L' ? 1 : -1, arr = sideLots[k];
    // intervals: lots and gaps
    const iv = [];
    let s = S0;
    for (const l of arr) {
      if (l.s0 > s + 0.01) iv.push([s, l.s0, null]);
      iv.push([Math.max(s, l.s0), l.s1, l]);
      s = l.s1;
    }
    if (s < S1) iv.push([s, S1, null]);
    for (const [a, b, l] of iv) {
      const mat = groundMat(l);
      const inner = l && l.type === 'parking' ? PROP_LINE + 0.4 : PROP_LINE;
      const outer = PROP_LINE + 19;
      const n = Math.max(1, Math.ceil((b - a) / 1.5));
      for (let i = 0; i < n; i++) {
        const sa = a + ((b - a) * i) / n, sb2 = a + ((b - a) * (i + 1)) / n;
        const p = (ss, o) => { const v = ptX(ss, sideSign * o, G); return [v.x, v.y, v.z]; };
        const q = [p(sa, inner), p(sb2, inner), p(sb2, outer), p(sa, outer)];
        if (sideSign > 0) kit.quad(mat, q[0], q[1], q[2], q[3]); else kit.quad(mat, q[0], q[3], q[2], q[1]);
        // front edge face (toward the road)
        const e = [p(sa, inner), p(sb2, inner)];
        const e0 = [e[0][0], 0, e[0][2]], e1 = [e[1][0], 0, e[1][2]];
        if (sideSign > 0) kit.quad(mat, e0, e1, e[1], e[0]); else kit.quad(mat, e1, e0, e[0], e[1]);
      }
    }
  }
  // cap lot grounds
  for (const cap of [capStart, capEnd]) {
    kit.push(cap.matrix);
    const hw = cap.frontage / 2 + 14, dd = cap.setback + cap.depth + 6;
    kit.quad('soil', [-hw, G, 0], [hw, G, 0], [hw, G, -dd], [-hw, G, -dd]);
    kit.quad('soil', [-hw, 0, 0], [hw, 0, 0], [hw, G, 0], [-hw, G, 0]);
    // back wall + side walls of the cap lot
    kit.pushT(0, 0, -(cap.setback + cap.depth + 1.2));
    blockWall(kit, -cap.frontage / 2 - 0.5, cap.frontage / 2 + 0.5, 1.8, rng, { za: -0.06, zb: 0.06, coping: 'none' });
    kit.pop();
    for (const sx of [-1, 1]) { kit.pushT(sx * (cap.frontage / 2 + 0.3), 0, 0); sideWall(kit, cap.setback + cap.depth + 1.2, 1.6, rng); kit.pop(); }
    // front wall wings beyond the frontage to the side property lines
    kit.pop();
  }

  // ---------------------------------------------------------------- U-channels
  const gatesS = { L: [], R: [] }, potsS = { L: [], R: [] }, openS = { L: [], R: [] };
  for (const k of ['L', 'R']) for (const l of sideLots[k]) {
    const dir = k === 'L' ? 1 : -1;
    if (l.frontType === 'open') openS[k].push([l.s0, l.s1]);
    else if (l.gate.width > 0) gatesS[k].push(l.sMid + l.gate.x * dir);
    for (const p of l.pots || []) if (p.outside) potsS[k].push(l.sMid + p.x * dir);
  }
  for (const k of ['L', 'R']) {
    const sideSign = k === 'L' ? 1 : -1;
    const a = S0 + layout.CHANNEL_W, b = S1 - layout.CHANNEL_W;
    const len = b - a;
    // path parameter runs so that the outward direction is always the walking-left side
    const path = (t) => {
      const s = sideSign > 0 ? a + t : b - t;
      const f = frameX(s);
      const tan = sideSign > 0 ? f.tan.clone() : f.tan.clone().negate();
      const o = f.left.clone().multiplyScalar(sideSign);
      return { p: f.pos.clone().addScaledVector(f.left, sideSign * ROAD_HALF).setY(0), t: tan, o };
    };
    const crng = makeRng(sideSign > 0 ? 111 : 222);
    const classify = (t) => {
      const s = sideSign > 0 ? a + t : b - t;
      if (potsS[k].some(ps => Math.abs(ps - s) < 0.6)) return 'lid';
      if (gatesS[k].some(gs => Math.abs(gs - s) < 0.35)) return 'grate';
      if (openS[k].some(([s0, s1]) => s > s0 && s < s1)) return crng() < 0.3 ? 'grate' : 'lid';
      const r = crng();
      return r < 0.035 ? 'grate' : r < 0.05 ? 'open' : 'lid';
    };
    channelRun(kit, path, len, classify, crng);
  }
  // cross channels in front of both caps
  for (const cap of [capStart, capEnd]) {
    kit.push(cap.matrix);
    // in cap-local: road edge line along x at z = CHANNEL_W, outward = -z
    const half = PROP_LINE + layout.CHANNEL_W;
    const path = (t) => ({ p: new THREE.Vector3(-half + t, 0, layout.CHANNEL_W), t: new THREE.Vector3(1, 0, 0), o: new THREE.Vector3(0, 0, -1) });
    channelRun(kit, path, 2 * half, null, makeRng(cap.seed));
    kit.pop();
  }

  // ---------------------------------------------------------------- backdrop: second row, behind caps, distant buildings
  const brng = makeRng(777001);
  const lotRange = (k) => sideLots[k].map(l => [l.s0 - 1.2, l.s1 + 1.2, backDepth.get(l)]);
  for (const k of ['L', 'R']) {
    const sideSign = k === 'L' ? 1 : -1;
    const ranges = lotRange(k);
    let s = -14 + brng() * 3;
    while (s < LENGTH + 20) {
      const w = rand(brng, 7, 10.5);
      const sm = s + w / 2;
      let bd = 0;
      for (const [a, b, d] of ranges) if (a < s + w && b > s) bd = Math.max(bd, d);
      if (bd === 0) bd = (sm < S0 ? capStart.frontage / 2 + 0.5 : capEnd.frontage / 2 + 0.5) - PROP_LINE;
      const off = PROP_LINE + bd + rand(brng, 1.2, 2.6);
      const fr = lotFrame(sm, sideSign, off);
      kit.push(fr.matrix);
      const near = bd < 10.5;
      simpleHouse(kit, brng, { w, d: rand(brng, 7, 9), floors: brng() < 0.82 ? 2 : (brng() < 0.5 ? 1 : 3), y0: 0, litP: 0.4, detail: near ? 1 : 0 });
      kit.pop();
      // occasional third row peeking above
      if (brng() < 0.45) {
        const fr2 = lotFrame(sm + rand(brng, -2, 2), sideSign, off + rand(brng, 10.5, 14));
        kit.push(fr2.matrix);
        simpleHouse(kit, brng, { w: rand(brng, 7, 10), d: 8, floors: brng() < 0.3 ? 3 : 2, y0: 0, litP: 0.35, detail: 0 });
        kit.pop();
      }
      s += w + rand(brng, 0.7, 2.4);
    }
  }
  // behind the caps
  for (const [cap, sgn] of [[capStart, 1], [capEnd, -1]]) {
    const back = cap.setback + cap.depth + 2.5;
    for (const ox of [-10, 0, 10]) {
      const m = cap.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(ox + rand(brng, -1, 1), 0, -back - rand(brng, 0, 1.5)));
      kit.push(m);
      simpleHouse(kit, brng, { w: rand(brng, 8, 9.5), d: 8, floors: ox === 0 ? 2 : (brng() < 0.4 ? 3 : 2), y0: 0, litP: 0.45, detail: 1 });
      kit.pop();
    }
    for (const sx of [-1, 1]) {
      // corner houses beside the cap (beyond its frontage)
      const m = cap.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(sx * (cap.frontage / 2 + 5.5), 0, -1.0)).multiply(new THREE.Matrix4().makeRotationY(sx * Math.PI / 2));
      kit.push(m);
      simpleHouse(kit, brng, { w: 8.5, d: 7.5, floors: 2, y0: 0, litP: 0.4, detail: 1 });
      kit.pop();
    }
  }
  // starting-end yard huts handled by yardLot; distant buildings
  const place = (s, off, rotExtra, fn) => {
    const f = frameX(s);
    const p = f.pos.clone().addScaledVector(f.left, off).setY(0);
    const facing = f.left.clone().multiplyScalar(-Math.sign(off) || 1);   // face the alley
    const ry = Math.atan2(facing.x, facing.z) + rotExtra;
    kit.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(1, 1, 1)));
    fn();
    kit.pop();
  };
  place(58, 40, 0.05, () => blockBuilding(kit, brng, { w: 38, d: 10, floors: 5, style: 'danchi', litP: 0.5 }));
  place(96, -46, -0.25, () => blockBuilding(kit, brng, { w: 32, d: 10, floors: 5, style: 'danchi', litP: 0.45 }));
  place(18, -32, 0.1, () => blockBuilding(kit, brng, { w: 14, d: 10, floors: 4, style: 'mixed', litP: 0.5 }));
  place(80, 33, -0.15, () => blockBuilding(kit, brng, { w: 12, d: 9, floors: 3, style: 'mixed', litP: 0.5 }));
  place(112, -30, 0.2, () => blockBuilding(kit, brng, { w: 16, d: 10, floors: 4, style: 'mixed', litP: 0.45 }));
  place(36, 34, 0, () => blockBuilding(kit, brng, { w: 12, d: 9, floors: 3, style: 'mixed', litP: 0.4 }));
  place(LENGTH + 75, -18, 0.3, () => blockBuilding(kit, brng, { w: 26, d: 11, floors: 8, style: 'danchi', litP: 0.5, fh: 2.9 }));
  place(LENGTH + 48, 16, 0, () => waterTower(kit, brng, 21));
  place(-55, 14, 0.2, () => blockBuilding(kit, brng, { w: 30, d: 10, floors: 5, style: 'danchi', litP: 0.45 }));
  place(-36, -20, 0, () => blockBuilding(kit, brng, { w: 12, d: 9, floors: 3, style: 'mixed', litP: 0.45 }));

  // ---------------------------------------------------------------- signs requested by houses
  for (const sg of out.signs) {
    kit.push(sg.lot.matrix);
    if (sg.kind === 'name') { const nm = atlas.name(sg.lot.seed + 3); signPlate(kit, atlas, nm, sg.local[0], sg.local[1], sg.local[2], sg.w, sg.h, 0.018, nm && nm.style === 'wood' ? 'woodTrim' : 'concrete'); }
    else { const a = addr.get(sg.lot) || { chome: 2, ban: 1 }; signPlate(kit, atlas, atlas.address(a.chome, a.ban), sg.local[0], sg.local[1], sg.local[2], sg.w, sg.h, 0.006, 'signBlue'); }
    kit.pop();
  }

  // ---------------------------------------------------------------- build meshes
  const group = kit.build('architecture');
  group.userData.buildMs = Math.round(performance.now() - t0);

  // ---------------------------------------------------------------- lights: rank and cap
  const scored = out.lights.map(L => {
    const rc = toRoadCoords(L.position.x, L.position.z);
    const d = Math.max(0, Math.abs(rc.offset) - PROP_LINE);
    const inRange = rc.s > -4 && rc.s < LENGTH + 8;
    return { L, s: rc.s, side: Math.sign(rc.offset), score: (L.priority ?? 0.5) * clamp(1.15 - d * 0.07, 0.25, 1.15) * (inRange ? 1 : 0.3) };
  }).sort((a, b) => b.score - a.score);
  const chosen = [];
  for (const c of scored) {
    if (chosen.length >= 30) break;
    const near = chosen.filter(o => Math.abs(o.s - c.s) < 3.5 && o.side === c.side).length;
    if (near >= 2) continue;
    chosen.push(c);
  }
  const lights = chosen.map(c => ({ ...c.L, priority: clamp(c.score, 0, 1) }));

  // ---------------------------------------------------------------- colliders inside the walkable corridor
  const colliders = [];
  for (const c of out.colliders) {
    const p = c.lot.toWorld(c.local[0], 0, c.local[1]);
    const rc = toRoadCoords(p.x, p.z);
    if (Math.abs(rc.offset) - c.r <= PROP_LINE + 0.3) colliders.push({ kind: 'circle', x: p.x, z: p.z, r: c.r });
  }
  group.userData.stats = { buildMs: Math.round(performance.now() - t0), tris: group.userData.tris, meshes: group.children.length, lightsAll: out.lights.length };
  return { group, lights, colliders };
}

// ---------------------------------------------------------------- garden & yard lots
function gardenLot(kit, lot, rng) {
  kit.push(lot.matrix);
  const F = lot.frontage;
  // stepping stones from the gate toward the back
  const gx = lot.gate.x;
  for (let z = -0.6; z > -8.5; z -= 0.6 + rng() * 0.15) {
    const x = gx + Math.sin(z * 0.6) * 0.6 + (rng() - 0.5) * 0.15;
    if (Math.abs(x) > F / 2 - 0.4) continue;
    kit.pushT(x, 0.12, z, rng() * 3);
    const r = 0.18 + rng() * 0.08, seg = 7, pts = [];
    for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; const rr = r * (0.8 + rng() * 0.3); pts.push([Math.cos(a) * rr, 0.035, -Math.sin(a) * rr]); }
    kit.poly('stonePaver', pts);
    for (let k = 0; k < seg; k++) { const a = pts[k], b = pts[(k + 1) % seg]; kit.quad('stonePaver', [a[0], -0.01, a[2]], [b[0], -0.01, b[2]], [b[0], 0.035, b[2]], [a[0], 0.035, a[2]]); }
    kit.pop();
  }
  // stone lantern (石灯籠)
  if (rng() < 0.7) {
    const x = gx > 0 ? -F / 2 + 1.0 : F / 2 - 1.0, z = -3.2 - rng() * 1.5;
    kit.pushT(x, 0.12, z, rng());
    const m = 'concreteOld';
    kit.box(m, -0.25, 0, -0.25, 0.25, 0.12, 0.25);
    kit.cyl(m, [0, 0.12, 0], [0, 0.75, 0], 0.09, 8);
    kit.box(m, -0.2, 0.75, -0.2, 0.2, 0.85, 0.2);
    kit.box(m, -0.15, 0.85, -0.15, 0.15, 1.1, 0.15);
    kit.box('metalPaintedDark', -0.07, 0.9, 0.145, 0.07, 1.04, 0.155);
    kit.cyl(m, [0, 1.1, 0], [0, 1.3, 0], 0.32, 6, true, 0.05);
    kit.cyl(m, [0, 1.3, 0], [0, 1.42, 0], 0.05, 6, true, 0.02);
    kit.pop();
  }
  kit.pop();
}
function yardLot(kit, lot, rng) {
  kit.push(lot.matrix);
  const F = lot.frontage;
  if (F > 2.6) { kit.pushT(rand2(rng, -F / 2 + 1.4, F / 2 - 1.4), 0.12, -1.6); hut(kit, rng, Math.min(2.6, F - 0.6), 2.6, 0); kit.pop(); }
  for (let k = 0; k < 2; k++) clutter(kit, rand2(rng, -F / 2 + 0.5, F / 2 - 0.5), 0.12, -0.5 - rng() * 0.6, rng);
  kit.pop();
}
const rand2 = (r, a, b) => a + (b - a) * r();
