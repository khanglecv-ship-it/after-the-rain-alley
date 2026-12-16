// Street furniture: vending machine + recycling bin, convex traffic mirror, road markings (止まれ,
// stop line, worn edge lines, 消火栓), manholes / valve lids, fallen leaves, parking details, sign post,
// and placement of the vehicles (moving kei car with headlights, parked kei, bicycles).
import * as THREE from 'three';
import { boxM, cylM, planeM } from '../geom.js';
import { V3, UP, M, basisM, frameFromDir, tube, latheM, beamM, card, randUnit, makeRng, rand, pick } from './util.js';
import { atlasUV, makeVendingTextures, makeRoadMarkAtlas, makeLineWearTex } from './signs.js';
import { buildKei, buildBicycle } from './vehicles.js';
import { LID_Y } from './pots.js';

export function buildStreet(env) {
  const { layout, B, mat, signs, lights, colliders } = env;
  const R = signs.regions, mSign = signs.mat;
  const lotById = new Map(layout.lots.map(l => [l.id, l]));
  const parking = layout.lots.filter(l => l.type === 'parking');

  // ---------------------------------------------------------------- vehicles
  {
    const c = layout.infra.car;
    const F = frameFromDir(c.pos.clone().setY(0), c.heading);
    const { heads } = buildKei(env, F, { color: 0xd9d7cf, lightsOn: true, plate: 'plate0', seed: 3 });
    for (const h of heads) {
      const pos = h.clone().addScaledVector(c.heading, 0.06);
      const tgt = pos.clone().addScaledVector(c.heading, 24).add(V3(0, -1.05, 0));
      lights.push({ kind: 'spot', position: pos, target: tgt, color: 0xfff1dc, intensity: 5500, distance: 70, angle: 0.42, penumbra: 0.55,
        castShadow: true, priority: 1.0, tag: 'headlight' });
    }
    for (const z of [-1.05, 0, 1.05]) { const p = F.p(0, 0, z); colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 0.8 }); }
  }
  // parked kei (lights off) in the parking lot nearest the vending spot, nose to the road
  const vendS = layout.infra.vending.s;
  const pLots = parking.filter(l => l.sideSign === layout.infra.vending.side).sort((a, b) => Math.abs(a.sMid - vendS) - Math.abs(b.sMid - vendS));
  const vendLot = pLots.find(l => l.s0 >= vendS - 0.6) ?? pLots[0];
  const carLot = pLots.find(l => l !== vendLot) ?? parking.find(l => l !== vendLot);
  if (carLot) {
    const F = frameFromDir(carLot.toWorld(0.1, layout.LOT_GROUND_Y, -2.55), carLot.toWorld(0, 0, 1).sub(carLot.toWorld(0, 0, 0)));
    buildKei(env, F, { color: 0x93acb4, lightsOn: false, plate: 'plate1', seed: 9 });
    for (const z of [-1.05, 0, 1.05]) { const p = F.p(0, 0, z); colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 0.8 }); }
  }
  // wheel stops in every parking lot, monthly-parking sign in one
  for (const lot of parking) {
    const zc = lot === carLot ? -2.55 - 1.215 - 0.42 : -4.4;
    const xc = lot === vendLot ? 0.55 : (lot === carLot ? 0.1 : 0);
    for (const s of [-1, 1]) {

      B.add(boxM(0.62, 0.1, 0.13), mat('concrete'), M(...lot.toWorld(xc + s * 0.55, layout.LOT_GROUND_Y + 0.05, zc).toArray(), 0, lot.rotY + Math.PI / 2 + 0.02 * s, 0));
    }
  }
  {
    const lot = parking.find(l => l !== carLot && l !== vendLot) ?? parking[0];
    const x = lot.frontage / 2 - 0.35, z = -0.25;
    for (const dx of [-0.35, 0.35]) B.add(cylM(0.024, 0.024, 2.0, 8), mat('metalGalv'), M(...lot.toWorld(x + dx, layout.LOT_GROUND_Y + 1.0, z).toArray()));
    const g = boxM(0.9, 0.6, 0.012); atlasUV(g, R.parking);
    B.add(g, mSign, M(...lot.toWorld(x, layout.LOT_GROUND_Y + 1.62, z + 0.03).toArray(), 0, lot.rotY, 0));
  }

  // bicycles on the channel lids next to house gates
  {
    const cands = layout.lots.filter(l => (l.type === 'house' || l.type === 'apartment') && !l.cap).sort((a, b) => a.sMid - b.sMid);
    const want = [cands.find(l => l.sMid > 6 && l.sMid < 16), cands.find(l => l.type === 'apartment' && l.sMid > 30 && l.sMid < 50)].filter(Boolean);
    let k = 0;
    for (const lot of want) {
      const rng = makeRng(lot.seed + 1);
      const tries = [];
      for (let x = -lot.frontage / 2 + 1.0; x < lot.frontage / 2 - 1.0; x += 0.25) tries.push(x);
      tries.sort((a, b) => Math.abs(a - lot.gate.x - 1.6) - Math.abs(b - lot.gate.x - 1.6));
      const okX = tries.find(x => {
        if (Math.abs(x - lot.gate.x) < lot.gate.width / 2 + 1.0) return false;
        if (lot.pots.some(p => p.outside && Math.abs(p.x - x) < 1.3)) return false;
        const w = lot.toWorld(x, 0, 0.3);
        if (env.poles.some(p => Math.hypot(p.pos.x - w.x, p.pos.z - w.z) < 1.4)) return false;
        return true;
      });
      if (okX === undefined) continue;
      const pos = lot.toWorld(okX, LID_Y, 0.31);
      const dir = lot.toWorld(1, 0, 0).sub(lot.toWorld(0, 0, 0)).applyAxisAngle(UP, rand(rng, -0.06, 0.06) + (k % 2 ? Math.PI : 0));
      const F = frameFromDir(pos, dir);
      buildBicycle(env, F, { frameMat: k % 2 ? 'aluminum' : 'metalPaintedWhite', seed: 5 + k });
      for (const z of [-0.55, 0, 0.55]) { const p = F.p(0, 0, z); colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 0.3 }); }
      k++;
    }
  }

  // ---------------------------------------------------------------- vending machine + recycling bin
  if (vendLot) {
    const lot = vendLot;
    const x0 = -lot.frontage / 2 + 0.62, zF = -0.1, Wd = 1.0, Hh = 1.83, Dp = 0.72;
    const at = (x, y, z) => lot.toWorld(x, layout.LOT_GROUND_Y + y, z);
    const lm = (x, y, z, rx = 0, ry = 0, rz = 0) => lot.matrix.clone().multiply(M(x, layout.LOT_GROUND_Y + y, z, rx, ry, rz));
    const tx = makeVendingTextures();
    const vm = mat('vendingFront').clone();
    vm.name = 'vendingFront';
    vm.map = tx.map; vm.emissiveMap = tx.emissiveMap; vm.emissive = new THREE.Color(0xffffff);
    vm.emissiveIntensity *= 0.14; // the painted display carries its own brightness; keep the drinks readable
    vm.roughness = 0.35;
    // cabinet
    B.add(boxM(Wd, Hh - 0.06, Dp - 0.02), mat('metalPaintedWhite'), lm(x0, 0.06 + (Hh - 0.06) / 2, zF - 0.02 - (Dp - 0.02) / 2));
    B.add(boxM(Wd - 0.06, 0.06, Dp - 0.1), mat('metalPaintedDark'), lm(x0, 0.03, zF - Dp / 2));
    B.add(boxM(Wd + 0.04, 0.05, Dp + 0.02), mat('metalPaintedWhite'), lm(x0, Hh + 0.0, zF - Dp / 2 + 0.01));
    // front panel (canvas)
    const fp = planeM(Wd, Hh); const uv = fp.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / Wd, uv.getY(i) / Hh);
    B.add(fp, vm, lm(x0, Hh / 2, zF + 0.002));
    // window frame + take-out flap for relief
    for (const [w, h, x, y] of [[0.92, 0.025, 0, 1.725], [0.92, 0.025, 0, 1.015], [0.025, 0.72, -0.46, 1.37], [0.025, 0.72, 0.46, 1.37]]) B.add(boxM(w, h, 0.03), mat('metalPaintedWhite'), lm(x0 + x, y, zF + 0.015));
    B.add(boxM(0.78, 0.04, 0.06), mat('metalPaintedDark'), lm(x0, 0.39, zF + 0.03));
    B.add(boxM(0.78, 0.2, 0.012), mat('metalPaintedDark'), lm(x0, 0.27, zF + 0.012, -0.08, 0, 0));
    B.add(boxM(0.06, 0.1, 0.03), mat('stainless'), lm(x0 + 0.31, 0.92, zF + 0.012));
    // side decals
    for (const s of [-1, 1]) {
      const g = planeM(Dp - 0.06, Hh - 0.2); atlasUV(g, R.vendSide);
      B.add(g, mSign, lm(x0 + s * (Wd / 2 + 0.003), 0.95, zF - Dp / 2, 0, s * Math.PI / 2, 0));
    }
    // the light sits well in front of the face so it pools on the ground without flattening the display
    lights.push({ kind: 'point', position: at(x0, 0.85, zF + 1.3), color: 0xeaf4ff, intensity: 40, distance: 7, castShadow: false, priority: 0.5, tag: 'vending' });
    colliders.push(...[-0.3, 0.3].map(dx => { const p = at(x0 + dx, 0, zF - Dp / 2); return { kind: 'circle', x: p.x, z: p.z, r: 0.42 }; }));
    // recycling bin
    const bx = x0 + 0.85, bz = zF - 0.24;
    B.add(boxM(0.46, 0.72, 0.4), mat('plasticWhite'), lm(bx, 0.36, bz));
    B.add(cylM(0.2, 0.2, 0.46, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), mat('plasticWhite'), lm(bx, 0.72, bz, 0, 0, 0));
    for (const dx of [-0.1, 0.1]) B.add(new THREE.CircleGeometry(0.055, 14), mat('rubber'), lm(bx + dx, 0.82, bz + 0.15, -0.75, 0, 0));
    const lb = planeM(0.4, 0.2); atlasUV(lb, R.recycle);
    B.add(lb, mSign, lm(bx, 0.45, bz + 0.202));
    { const p = at(bx, 0, bz); colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 0.3 }); }
    // a couple of cans on the ground
    for (let k = 0; k < 2; k++) B.add(cylM(0.033, 0.033, 0.12, 10).rotateZ(Math.PI / 2), mat('aluminum'), lm(bx + 0.35 + k * 0.12, 0.033, bz + 0.25 - k * 0.1, 0, k * 1.2 + 0.4, 0));
  }

  // ---------------------------------------------------------------- convex traffic mirror
  {
    const m = layout.infra.mirror;
    const f = layout.frameAt(m.s);
    const base = m.pos.clone().setY(0);
    const face = f.tan.clone().negate().addScaledVector(f.left, -m.side * 0.55).normalize();
    const F = frameFromDir(base, face);
    const mo = mat('mirrorOrange');
    const H = 3.05;
    B.add(cylM(0.038, 0.038, H, 12), mo, F.m.clone().multiply(M(0, H / 2, 0)));
    B.add(new THREE.SphereGeometry(0.042, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mo, F.m.clone().multiply(M(0, H, 0)));
    B.add(latheM([[0.12, 0], [0.1, 0.05], [0.045, 0.07]], 12), mat('concreteOld'), F.m);
    // striped sleeve at the bottom
    B.add(cylM(0.042, 0.042, 1.0, 12, 1, true), env.stripeMat, F.m.clone().multiply(M(0, 0.6, 0)));
    const hc = 2.72, hz = 0.1;
    B.add(beamM(F.p(0, hc, 0.03), F.p(0, hc, hz), 0.05, 0.08), mo);
    for (const y of [hc - 0.2, hc + 0.2]) B.add(cylM(0.046, 0.046, 0.05, 12, 1, true), mat('metalGalv'), F.m.clone().multiply(M(0, y, 0)));
    const Mh = F.m.clone().multiply(M(0, hc, hz + 0.02, Math.PI / 2, 0, 0)); // local +Y now faces +Z (toward traffic)
    // back housing (dish), rim, visor, mirror cap
    B.add(latheM([[0.0, -0.09], [0.22, -0.085], [0.37, -0.05], [0.415, -0.01], [0.42, 0.02]], 28), mo, Mh);
    B.add(new THREE.TorusGeometry(0.405, 0.024, 6, 36).rotateX(Math.PI / 2), mo, Mh.clone().multiply(M(0, 0.025, 0)));
    {
      const vis = new THREE.CylinderGeometry(0.43, 0.43, 0.13, 28, 1, true, Math.PI - 1.2, 2.4);
      const visIn = vis.clone();
      const ix = visIn.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 2]; ix[i + 2] = t; }
      const nn = visIn.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i));
      B.add(vis, mo, Mh.clone().multiply(M(0, 0.08, 0)));
      B.add(visIn, mo, Mh.clone().multiply(M(0, 0.08, 0, 0, 0, 0, 0.99, 1, 0.99)));
    }
    const Rs = 1.25, th = Math.asin(0.39 / Rs);
    const cap = new THREE.SphereGeometry(Rs, 32, 8, 0, Math.PI * 2, 0, th);
    env._mirrorMat ??= Object.assign(mat('mirror').clone(), { name: 'mirror', roughness: 0.07 });
    env._mirrorMat.color.set(0xd3dce2);
    B.add(cap, env._mirrorMat, Mh.clone().multiply(M(0, 0.03 - Rs * Math.cos(th), 0)));
    // plate under the mirror
    const g = boxM(0.4, 0.144, 0.008); atlasUV(g, R.mirrorPlate);
    B.add(g, mSign, F.m.clone().multiply(M(0, 2.2, 0.05)));
    colliders.push({ kind: 'circle', x: base.x, z: base.z, r: 0.08 });
  }

  // ---------------------------------------------------------------- sign post (speed 30 + school route), extinguisher box
  {
    const s = 24.2, off = -(layout.ROAD_HALF - 0.12);
    const base = layout.roadPoint(s, off, 0);
    const F = frameFromDir(base, layout.frameAt(s).tan.clone().negate());
    B.add(cylM(0.03, 0.03, 2.95, 10), mat('metalGalv'), F.m.clone().multiply(M(0, 1.475, 0)));
    B.add(new THREE.SphereGeometry(0.032, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), mat('metalGalv'), F.m.clone().multiply(M(0, 2.95, 0)));
    const disc = new THREE.CircleGeometry(0.3, 28); atlasUV(disc, R.speed30);
    // CircleGeometry uv is 0..1 over the disc
    B.add(disc, mSign, F.m.clone().multiply(M(0, 2.55, 0.045)));
    B.add(new THREE.CircleGeometry(0.3, 28).rotateY(Math.PI), mat('metalGalv'), F.m.clone().multiply(M(0, 2.55, 0.04)));
    const sp = boxM(0.6, 0.22, 0.01); atlasUV(sp, R.school);
    B.add(sp, mSign, F.m.clone().multiply(M(0, 2.07, 0.04)));
    for (const y of [2.07, 2.45, 2.65]) B.add(boxM(0.08, 0.03, 0.05), mat('metalGalv'), F.m.clone().multiply(M(0, y, 0.02)));
    colliders.push({ kind: 'circle', x: base.x, z: base.z, r: 0.06 });
  }
  {
    // red fire-extinguisher box on a short stand by a wall (common in Japanese residential streets)
    const s = 45.3, off = layout.ROAD_HALF + layout.CHANNEL_W - 0.12;
    const base = layout.roadPoint(s, off, LID_Y);
    const F = frameFromDir(base, layout.frameAt(s).left.clone().negate());
    B.add(cylM(0.025, 0.025, 0.7, 8), mat('metalPaintedDark'), F.m.clone().multiply(M(0, 0.35, -0.05)));
    const g = boxM(0.22, 0.52, 0.2); atlasUV(g, R.red);
    B.add(g, mSign, F.m.clone().multiply(M(0, 0.95, 0.02)));
    const fg = planeM(0.09, 0.22); atlasUV(fg, R.extinguisher);
    B.add(fg, mSign, F.m.clone().multiply(M(0, 1.0, 0.121)));
    B.add(latheM([[0.13, 0], [0.13, 0.03], [0.12, 0.05], [0, 0.05]], 4, Math.PI / 4), mat('metalPaintedDark'), F.m.clone().multiply(M(0, 1.21, 0.02)));
    colliders.push({ kind: 'circle', x: base.x, z: base.z, r: 0.18 });
  }

  // ---------------------------------------------------------------- road markings
  const RA = makeRoadMarkAtlas();
  const decal = (key) => {
    const m = mat(key).clone();
    m.name = key + 'Decal';
    m.map = null; m.normalMap = null; m.roughnessMap = null; m.aoMap = null;
    m.color.set(key === 'roadPaintYellow' ? 0xbf921c : 0xc4c2ba); // explicit: the texture upgrade may have set color to white for its map
    m.alphaMap = RA.tex; m.alphaTest = 0.45; m.transparent = false;
    m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
    m.roughness = 0.55;
    return m;
  };
  const mW = decal('roadPaintWhite'), mY = decal('roadPaintYellow');
  B.noShadow.add(mW); B.noShadow.add(mY);
  const Y0 = 0.004;
  const quadOnRoad = (b, s, off, len, wid, reg, yaw = 0, y = Y0) => {
    // quad centred at (s, off): 'len' along +tan (reading up), 'wid' across; uv region reg
    const f = layout.frameAt(s);
    const c = layout.roadPoint(s, off, y);
    const T = f.tan.clone().applyAxisAngle(UP, yaw), Rt = f.left.clone().negate().applyAxisAngle(UP, yaw);
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, bb]) => c.clone().addScaledVector(Rt, a * wid / 2).addScaledVector(T, bb * len / 2));
    const uvs = [[reg.u0, reg.v0], [reg.u1, reg.v0], [reg.u1, reg.v1], [reg.u0, reg.v1]];
    const base = b.count;
    pts.forEach((p, i) => b.v(p.x, p.y, p.z, 0, 1, 0, uvs[i][0], uvs[i][1]));
    b.t(base, base + 1, base + 2); b.t(base, base + 2, base + 3);
  };
  const bw = B.b(mW), by = B.b(mY);
  const Lr = layout.LENGTH;
  const sStop = Lr - 1.2;
  // stop line (0.45 m) across the road
  {
    const n = 8, half = layout.ROAD_HALF - 0.08, reg = RA.regions.solid;
    for (let i = 0; i < n; i++) {
      const o0 = -half + (2 * half) * i / n, o1 = -half + (2 * half) * (i + 1) / n;
      quadOnRoad(bw, sStop, (o0 + o1) / 2, 0.45, (o1 - o0) + 0.001, reg);
    }
  }
  // 止まれ : 止 nearest the stop line, れ farthest; each char ~1.6 m long, 1.1 m wide
  ['tomare0', 'tomare1', 'tomare2'].forEach((k, i) => quadOnRoad(bw, sStop - 1.35 - i * 1.75, 0.15, 1.65, 1.15, RA.regions[k]));
  // fire hydrant lid + yellow 消火栓 marking
  {
    const s = 71.5, off = -1.05;
    const f = layout.frameAt(s);
    const c = layout.roadPoint(s, off, 0.0);
    B.add(boxM(0.62, 0.012, 0.42), mat('manhole'), basisM(c.clone().setY(0.004), f.left, UP, f.tan));
    // yellow frame (4 strips) + text
    const reg = RA.regions.solid;
    quadOnRoad(by, s - 0.38, off, 0.1, 1.05, reg); quadOnRoad(by, s + 0.38, off, 0.1, 1.05, reg);
    quadOnRoad(by, s, off - 0.52, 0.86, 0.1, reg); quadOnRoad(by, s, off + 0.52, 0.86, 0.1, reg);
    quadOnRoad(by, s + 0.95, off, 0.28, 0.8, RA.regions.shoukasen);
  }
  // worn edge lines (路側帯) on long stretches of both sides
  {
    const wear = makeLineWearTex();
    const lm = mat('roadPaintWhite').clone();
    lm.name = 'roadLineDecal'; lm.normalMap = null; lm.roughnessMap = null; lm.color.set(0xb0aea6);
    lm.alphaMap = wear.alpha; lm.map = wear.color; lm.alphaTest = 0.5; lm.polygonOffset = true; lm.polygonOffsetFactor = -2; lm.polygonOffsetUnits = -4; lm.roughness = 0.55;
    B.noShadow.add(lm);
    const b = B.b(lm);
    const runs = [[1, 1.5, 47], [1, 56, 104], [-1, 1.5, 34], [-1, 41, 86]];
    const off = layout.ROAD_HALF - 0.55, w = 0.15;
    for (const [side, s0, s1] of runs) {
      const n = Math.ceil((s1 - s0) / 0.5);
      const base = b.count;
      for (let i = 0; i <= n; i++) {
        const s = s0 + (s1 - s0) * i / n;
        const a = layout.roadPoint(s, side * (off - w / 2), Y0), c = layout.roadPoint(s, side * (off + w / 2), Y0);
        b.v(a.x, a.y, a.z, 0, 1, 0, 0, s / 5); b.v(c.x, c.y, c.z, 0, 1, 0, 1, s / 5);
      }
      for (let i = 0; i < n; i++) {
        const q = base + i * 2;
        if (side > 0) { b.t(q, q + 2, q + 1); b.t(q + 1, q + 2, q + 3); } else { b.t(q, q + 1, q + 2); b.t(q + 1, q + 3, q + 2); }
      }
    }
  }
  // manholes + small valve lids
  {
    const mh = mat('manhole');
    const disc = (r, s, off, y = 0.004) => {
      const c = layout.roadPoint(s, off, 0);
      const top = new THREE.CircleGeometry(r, 32).rotateX(-Math.PI / 2);
      const uv = top.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * r, uv.getY(i) * 2 * r);
      B.add(top, mh, M(c.x, y + 0.004, c.z, 0, rand(makeRng(s * 10 | 0), 0, 6), 0));
      B.add(latheM([[r + 0.045, 0.0], [r + 0.04, y + 0.002], [r + 0.004, y + 0.002], [r, y + 0.004]], 32), mh, M(c.x, 0, c.z));
    };
    disc(0.3, 21.5, 0.15); disc(0.3, 57.5, -0.25); disc(0.3, 92.0, 0.1);
    disc(0.11, 12.3, -1.25); disc(0.1, 48.6, 1.15); disc(0.12, 79.5, -1.3); disc(0.1, 101.5, 1.2);
    for (const [s, off] of [[30.4, 1.3], [63.2, -1.35]]) {
      const c = layout.roadPoint(s, off, 0), f = layout.frameAt(s);
      B.add(boxM(0.3, 0.01, 0.3), mh, basisM(c.clone().setY(0.006), f.left, UP, f.tan));
    }
  }

  // ---------------------------------------------------------------- fallen leaves along the edges under trees
  {
    const lmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    lmat.name = 'fallenLeaves';
    B.noShadow.add(lmat);
    const b = B.b(lmat);
    const pal = [0x6b4a22, 0x8a6a2a, 0x4e3a1e, 0x7a5a1a, 0x5a5a26, 0x3e4a22, 0x9a5a22].map(c => new THREE.Color(c));
    const rng = makeRng(808);
    for (const tr of layout.infra.trees) {
      const rc = layout.toRoadCoords(tr.pos.x, tr.pos.z);
      const side = Math.sign(rc.offset) || 1;
      const N = Math.round(110 * tr.scale * (tr.kind === 'pine' ? 0.5 : 1));
      for (let k = 0; k < N; k++) {
        const s = rc.s + rand(rng, -4, 4) * tr.scale;
        if (s < 0.2 || s > Lr - 0.2) continue;
        const t = Math.pow(rng(), 1.6);
        const off = side * (layout.ROAD_HALF + layout.CHANNEL_W - 0.05 - t * 2.2);
        const onLid = Math.abs(off) > layout.ROAD_HALF;
        const c = layout.roadPoint(s, off, onLid ? LID_Y + 0.004 : 0.004);
        const col = pal[Math.floor(rng() * pal.length)].clone().multiplyScalar(rand(rng, 0.32, 0.62));
        const L = rand(rng, 0.04, 0.08), Wd = L * rand(rng, 0.35, 0.55), a = rng() * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const base = b.count;
        const pts = [[-1, 0], [-0.4, 1], [0.5, 0.8], [1, 0], [0.5, -0.8], [-0.4, -1]];
        b.v(c.x, c.y + 0.002, c.z, 0, 1, 0, 0, 0, col);
        for (const [u, v] of pts) {
          const lx = u * L, lz = v * Wd;
          b.v(c.x + lx * ca - lz * sa, c.y + (Math.abs(u) > 0.9 ? 0.003 : 0), c.z + lx * sa + lz * ca, 0, 1, 0, 0, 0, col);
        }
        for (let i = 0; i < 6; i++) b.t(base, base + 1 + i, base + 1 + ((i + 1) % 6));
      }
    }
  }
}
