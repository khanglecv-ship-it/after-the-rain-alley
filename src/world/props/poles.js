// Concrete utility poles with crossarms, insulators, transformers, racks, step bolts, guard sleeves
// and plates. Returns per-pole attachment points (world) used by wires.js and lamps.js.
import * as THREE from 'three';
import { cylM, boxM, planeM, mergeGeometries } from '../geom.js';
import { V3, UP, M, basisM, frameFromDir, tube, latheM, beamM, sagPoints, makeRng, rand } from './util.js';
import { atlasUV } from './signs.js';

const R_BASE = 0.172, R_TOP = 0.096;

/** Extended frame: s beyond [0, LENGTH] continues straight along the end tangents. */
export function frameExt(layout, s) {
  const L = layout.LENGTH;
  if (s >= 0 && s <= L) return layout.frameAt(s);
  const f = layout.frameAt(s < 0 ? 0 : L);
  f.pos = f.pos.clone().addScaledVector(f.tan, s < 0 ? s : s - L);
  return f;
}
export function pointExt(layout, s, off, y = 0) {
  const f = frameExt(layout, s);
  return f.pos.clone().addScaledVector(f.left, off).setY(y);
}

// porcelain pin insulator (height ~0.14) and small spool
let _pinIns = null, _spool = null, _bolt = null, _cutout = null;
function pinInsulator() {
  if (_pinIns) return _pinIns;
  _pinIns = latheM([[0.016, -0.04], [0.016, 0.0], [0.05, 0.012], [0.062, 0.03], [0.04, 0.042], [0.052, 0.062], [0.036, 0.075],
    [0.044, 0.094], [0.03, 0.106], [0.033, 0.122], [0.022, 0.135], [0.0, 0.14]], 10);
  return _pinIns;
}
function spoolInsulator() {
  if (_spool) return _spool;
  _spool = latheM([[0.0, -0.04], [0.034, -0.04], [0.036, -0.03], [0.024, -0.018], [0.024, 0.018], [0.036, 0.03], [0.034, 0.04], [0.0, 0.04]], 10);
  return _spool;
}
function stepBolt() {
  if (_bolt) return _bolt;
  const a = cylM(0.0095, 0.0095, 0.22, 5).rotateZ(Math.PI / 2).translate(0.11, 0, 0);
  const b = cylM(0.0085, 0.0085, 0.05, 5).translate(0.215, 0.02, 0);
  const c = cylM(0.016, 0.016, 0.02, 6).rotateZ(Math.PI / 2).translate(0.02, 0, 0);
  _bolt = mergeGeometries([a.toNonIndexed(), b.toNonIndexed(), c.toNonIndexed()]);
  return _bolt;
}
function cutoutBox() {
  if (_cutout) return _cutout;
  const a = boxM(0.075, 0.25, 0.085);
  const b = cylM(0.018, 0.018, 0.06, 8).translate(0, 0.15, 0);
  const c = cylM(0.018, 0.018, 0.06, 8).translate(0, -0.15, 0);
  _cutout = mergeGeometries([a.toNonIndexed(), b.toNonIndexed(), c.toNonIndexed()]);
  return _cutout;
}

export function buildPoles(env) {
  const { layout, B, mat, signs, stripeMat } = env;
  const rng = makeRng(8128);
  const mPole = mat('utilityPole'), mGalv = mat('metalGalv'), mIns = mat('insulator'), mTr = mat('transformerGray');
  const mDark = mat('metalPaintedDark'), mPvc = mat('pvcGray'), mConc = mat('concreteOld'), mWire = mat('wire');
  const mCap = mat('plasticGray'), mSign = signs.mat, R = signs.regions;

  // ---- pole list: layout poles + one junction pole at the far end (lines turn along the cross street)
  const src = layout.infra.poles.map((p, i) => ({ ...p, idx: i, lampStyle: ['box', 'enamel', 'fluoro', 'box'][i % 4] }));
  const L = layout.LENGTH;
  const sx = L + 4.6, offX = -(layout.ROAD_HALF - 0.3);
  src.push({ s: sx, side: -1, offset: offX, pos: pointExt(layout, sx, offX, 0), height: 11.0, hasLamp: false, hasTransformer: true, idx: src.length, junction: true });

  const poles = [];
  for (let i = 0; i < src.length; i++) {
    const p = src[i];
    const prev = i > 0 ? src[i - 1].pos : pointExt(layout, -40, 1.0, 0);
    const next = i < src.length - 1 ? src[i + 1].pos : null;
    const dIn = p.pos.clone().sub(prev).setY(0).normalize();
    const dOut = next ? next.clone().sub(p.pos).setY(0).normalize() : dIn.clone();
    const Z = dIn.clone().add(dOut).normalize();
    const F = frameFromDir(p.pos, Z);
    poles.push(buildPole(p, F, i));
  }

  function buildPole(p, F, i) {
    const H = p.height, side = p.side;
    const r = (y) => R_BASE + (R_TOP - R_BASE) * (y / H);
    const P = (x, y, z) => F.p(x, y, z);
    const lm = (x, y, z, rx = 0, ry = 0, rz = 0) => F.m.clone().multiply(M(x, y, z, rx, ry, rz));
    const att = {};
    const prng = makeRng(1000 + i * 77);

    // shaft + cap + root collar
    B.add(cylM(R_TOP, R_BASE, H, 18, 1, true), mPole, lm(0, H / 2, 0));
    B.add(latheM([[R_TOP + 0.006, -0.02], [R_TOP + 0.006, 0.03], [0.05, 0.075], [0.0, 0.085]], 14), mCap, lm(0, H, 0));
    B.add(latheM([[R_BASE + 0.09, 0], [R_BASE + 0.075, 0.035], [R_BASE + 0.01, 0.05]], 18), mConc, lm(0, 0, 0));
    // yellow/black guard sleeve
    B.add(cylM(r(1.95) + 0.007, r(0.05) + 0.007, 1.9, 20, 1, true), stripeMat, lm(0, 1.0, 0));
    // reflective white band above the sleeve
    B.add(cylM(r(2.0) + 0.006, r(2.0) + 0.006, 0.06, 18, 1, true), mat('metalPaintedWhite'), lm(0, 2.0, 0));

    // step bolts: two lines on opposite sides (along the road), staggered
    const baseAz = (prng() < 0.5 ? 0 : Math.PI / 2) + rand(prng, -0.2, 0.2);
    const bolt = stepBolt();
    for (let k = 0, y = 2.55; y < H - 0.75; k++, y += 0.225) {
      const az = baseAz + (k % 2) * Math.PI + Math.sin(k * 0.7) * 0.03;
      const m = lm(0, y, 0).multiply(M(0, 0, 0, 0, -az, 0)).multiply(M(r(y) - 0.012, 0, 0));
      B.add(bolt, mGalv, m);
    }

    // ---- top crossarm (HV) ----
    const yA = H - 0.32, zA = -(r(yA) + 0.045);
    const armA = addArm(yA, zA, 2.0);
    const pins = [-0.86, 0.34, 0.86];
    att.hvA = pins.map(x => { addPin(x, yA, zA); return P(x, yA + 0.0375 + 0.04 + 0.128, zA); });
    // ---- second HV arm on most poles
    const hasB = i > 0;
    if (hasB) {
      const yB = H - 1.08, zB = -(r(yB) + 0.045);
      addArm(yB, zB, 1.8);
      att.hvB = [-0.78, 0.3, 0.78].map(x => { addPin(x, yB, zB); return P(x, yB + 0.0375 + 0.04 + 0.128, zB); });
    }
    // ---- branch arm (perpendicular) on the second pole for the HV line crossing the alley
    if (i === 1) {
      const yC = H - 1.75, xC = -side * 0 + (side < 0 ? 1 : -1) * (r(yC) + 0.045);
      const sgn = Math.sign(xC);
      B.add(beamM(P(xC, yC, -0.95), P(xC, yC, 0.95), 0.075, 0.075), mGalv);
      B.add(cylM(r(yC) + 0.012, r(yC) + 0.012, 0.06, 12, 1, true), mGalv, lm(0, yC, 0));
      for (const z of [-0.55, 0.55]) B.add(beamM(P(xC, yC - 0.02, z), P(sgn * r(yC - 0.5), yC - 0.5, 0), 0.04, 0.008), mGalv);
      att.branch = [-0.8, 0.3, 0.8].map(z => {
        B.add(cylM(0.014, 0.014, 0.06, 6), mGalv, lm(xC, yC + 0.0375 + 0.02, z));
        B.add(pinInsulator(), mIns, lm(xC, yC + 0.0375 + 0.05, z));
        return P(xC, yC + 0.0375 + 0.05 + 0.135, z);
      });
      att.branchDir = F.X.clone().multiplyScalar(sgn);
    }

    // ---- low-voltage rack (road side) ----
    const xs = -side; // toward road (local X sign)
    const yL = [7.55, 7.3, 7.05];
    B.add(beamM(P(xs * (r(7.3) + 0.02), 6.9, 0), P(xs * (r(7.3) + 0.02), 7.72, 0), 0.05, 0.012, F.X), mGalv);
    for (const y of [6.95, 7.65]) B.add(cylM(r(y) + 0.01, r(y) + 0.01, 0.04, 12, 1, true), mGalv, lm(0, y, 0));
    att.lv = yL.map(y => {
      B.add(beamM(P(xs * (r(y) + 0.02), y, 0), P(xs * (r(y) + 0.08), y, 0), 0.04, 0.03), mGalv);
      B.add(spoolInsulator(), mIns, lm(xs * (r(y) + 0.105), y, 0));
      return P(xs * (r(y) + 0.105), y, 0);
    });

    // ---- telecom attachments: brackets + clamps ----
    const tel = [
      { key: 't1', x: side * 0.32, y: 6.15 },
      { key: 't3', x: -side * 0.24, y: 6.34 },
      { key: 't2', x: -side * 0.3, y: 5.86 },
      { key: 'catv', x: side * 0.27, y: 5.55 },
    ];
    for (const t of tel) {
      const sgn = Math.sign(t.x);
      B.add(beamM(P(sgn * (r(t.y) - 0.01), t.y, 0), P(t.x, t.y, 0), 0.035, 0.035), mGalv);
      B.add(boxM(0.06, 0.07, 0.12), mDark, lm(t.x, t.y - 0.01, 0));
      B.add(cylM(r(t.y) + 0.01, r(t.y) + 0.01, 0.05, 12, 1, true), mGalv, lm(0, t.y, 0));
      att[t.key] = P(t.x, t.y - 0.03, 0);
    }

    // ---- transformer bank ----
    if (p.hasTransformer) addTransformer(p, F, H, r, side, att, armA);

    // ---- riser pipe on some poles ----
    if (i === 1 || i === 3 || i === 4) {
      const az = baseAz + Math.PI / 2;
      const dx = Math.cos(az), dz = Math.sin(az);
      const pts = [];
      for (let y = 0.02; y <= 5.4; y += 0.6) pts.push(P(dx * (r(y) + 0.04), y, dz * (r(y) + 0.04)));
      const top = pts[pts.length - 1];
      pts.push(top.clone().add(F.d(dx * 0.05, 0.25, dz * 0.05)));
      pts.push(top.clone().add(F.d(dx * 0.18, 0.4, dz * 0.18)));
      tube(B.b(mPvc), pts, 0.03, 8, { capEnd: true });
      for (let y = 0.6; y < 5.4; y += 1.2) B.add(cylM(r(y) + 0.075, r(y) + 0.075, 0.025, 14, 1, true), mGalv, lm(0, y, 0));
    }
    // ---- cable slack coil
    if (i === 2 || i === 0) {
      const y = 4.35, az = Math.atan2(F.Z.z, F.Z.x);
      const g = new THREE.TorusGeometry(0.23, 0.013, 5, 28);
      B.add(g, mWire, lm(side * (r(y) + 0.06), y, 0, 0, Math.PI / 2, 0));
      B.add(new THREE.TorusGeometry(0.235, 0.011, 5, 28), mWire, lm(side * (r(y) + 0.075), y + 0.02, 0.01, 0.1, Math.PI / 2, 0));
      B.add(cylM(r(y) + 0.01, r(y) + 0.01, 0.04, 12, 1, true), mGalv, lm(0, y + 0.2, 0));
    }

    // ---- plates & ads ----
    const facing = -1; // plates face back toward the start of the alley (-Z) so the walker reads them
    // pole number plate
    {
      const y = 2.32, g = planeM(0.12, 0.24);
      atlasUV(g, R['num' + (i % 5)]);
      const az = facing < 0 ? Math.PI : 0;
      const off = r(y) + 0.008;
      B.add(g, mSign, lm(-side * 0.0, y, facing * off, 0, az, 0));
    }
    if (i !== 1 && !p.junction) {
      // wrapped ad (巻看板): two half-cylinders around the pole
      const y0 = 2.5, h = 1.2, rr = r(y0 + h / 2) + 0.006;
      for (const half of [0, 1]) {
        const g = new THREE.CylinderGeometry(rr, rr, h, 14, 1, true, half * Math.PI + Math.PI / 2, Math.PI);
        atlasUV(g, R['wrap' + ((i + half * 2) % 4)], { flipU: false });
        B.add(g, mSign, lm(0, y0 + h / 2, 0));
      }
      for (const y of [y0 - 0.01, y0 + h + 0.01]) B.add(cylM(rr + 0.003, rr + 0.003, 0.02, 14, 1, true), mGalv, lm(0, y, 0));
    } else if (!p.junction) {
      // vertical plate ad flat on the pole + a flag plate sticking out over the road
      const y0 = 2.45, h = 1.4, z = facing * (r(y0 + h / 2) + 0.02);
      const g = boxM(0.33, h, 0.012);
      atlasUV(g, R.ad0);
      B.add(g, mSign, lm(0, y0 + h / 2, z, 0, Math.PI, 0));
      for (const y of [y0 + 0.2, y0 + h - 0.2]) B.add(cylM(r(y) + 0.01, r(y) + 0.01, 0.03, 12, 1, true), mGalv, lm(0, y, 0));
    }
    if (i === 1 || i === 2) {
      // flag (sleeve) plate projecting toward the road
      const y0 = 3.75, h = 1.2, w = 0.45, xc = xs * (r(y0 + h / 2) + 0.07 + w / 2);
      const gF = planeM(w, h); atlasUV(gF, R['flag' + (i % 2)]);
      const gB = planeM(w, h); atlasUV(gB, R['flag' + ((i + 1) % 2)]);
      B.add(gF, mSign, lm(xc, y0 + h / 2, -0.012, 0, Math.PI, 0));
      B.add(gB, mSign, lm(xc, y0 + h / 2, 0.012, 0, 0, 0));
      B.add(boxM(w + 0.02, h + 0.02, 0.022), mat('metalPaintedWhite'), lm(xc, y0 + h / 2, 0));
      for (const y of [y0 + 0.15, y0 + h - 0.15]) {
        B.add(beamM(P(xs * (r(y) - 0.01), y, 0), P(xs * (r(y) + 0.08), y, 0), 0.03, 0.03), mGalv);
        B.add(cylM(r(y) + 0.01, r(y) + 0.01, 0.035, 12, 1, true), mGalv, lm(0, y, 0));
      }
    }

    // lamp socket (world) on the road-facing side at ~5 m
    const toRoad = layout.roadPoint(Math.min(Math.max(p.s, 0), layout.LENGTH), 0, 0).sub(p.pos).setY(0).normalize();
    const lampY = 4.95;
    const lampSocket = { pos: p.pos.clone().addScaledVector(toRoad, r(lampY) + 0.01).setY(lampY), dir: toRoad, poleAxis: p.pos.clone(), r: r(lampY) };
    if (p.hasLamp) B.add(cylM(r(lampY) + 0.012, r(lampY) + 0.012, 0.07, 12, 1, true), mGalv, lm(0, lampY, 0));

    env.colliders.push({ kind: 'circle', x: p.pos.x, z: p.pos.z, r: R_BASE + 0.04 });
    return { ...p, F, H, r, att, lampSocket, side };

    // helpers ---------------------------------------------------------------
    function addArm(y, z, len) {
      B.add(beamM(P(-len / 2, y, z), P(len / 2, y, z), 0.075, 0.075), mGalv);
      B.add(cylM(r(y) + 0.012, r(y) + 0.012, 0.07, 12, 1, true), mGalv, lm(0, y, 0));
      for (const x of [-0.58, 0.58]) B.add(beamM(P(x, y - 0.035, z), P(0, y - 0.52, z * 0.85), 0.04, 0.008, F.Z), mGalv);
      B.add(cylM(r(y - 0.52) + 0.01, r(y - 0.52) + 0.01, 0.05, 12, 1, true), mGalv, lm(0, y - 0.52, 0));
      return { y, z };
    }
    function addPin(x, y, z) {
      B.add(cylM(0.014, 0.014, 0.06, 6), mGalv, lm(x, y + 0.0375 + 0.02, z));
      B.add(pinInsulator(), mIns, lm(x, y + 0.0375 + 0.04, z));
    }
  }

  function addTransformer(p, F, H, r, side, att, armA) {
    const P = (x, y, z) => F.p(x, y, z);
    const lm = (x, y, z, rx = 0, ry = 0, rz = 0) => F.m.clone().multiply(M(x, y, z, rx, ry, rz));
    const yT = H - 2.9;
    const xo = side * (r(yT) + 0.32); // lot side
    const cans = [{ z: -0.31, rad: 0.235, h: 0.8 }, { z: 0.3, rad: 0.2, h: 0.66 }];
    for (const c of cans) {
      const yc = yT - (0.8 - c.h) / 2;
      B.add(cylM(c.rad, c.rad, c.h, 20), mTr, lm(xo, yc, c.z));
      B.add(cylM(c.rad + 0.02, c.rad + 0.02, 0.035, 20), mTr, lm(xo, yc + c.h / 2 + 0.018, c.z));
      B.add(cylM(c.rad - 0.03, c.rad - 0.03, 0.05, 16), mTr, lm(xo, yc + c.h / 2 + 0.055, c.z));
      B.add(cylM(c.rad + 0.008, c.rad + 0.008, 0.03, 20, 1, true), mGalv, lm(xo, yc + c.h * 0.3, c.z));
      B.add(cylM(c.rad + 0.008, c.rad + 0.008, 0.03, 20, 1, true), mGalv, lm(xo, yc - c.h * 0.3, c.z));
      // cooling fins
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.3;
        B.add(boxM(0.012, c.h * 0.7, 0.07), mTr, lm(xo + Math.cos(a) * (c.rad + 0.03), yc, c.z + Math.sin(a) * (c.rad + 0.03), 0, -a, 0));
      }
      // HV bushings on top
      for (const dz of [-0.07, 0.07]) B.add(latheM([[0.022, 0], [0.03, 0.02], [0.02, 0.04], [0.028, 0.06], [0.016, 0.085], [0, 0.09]], 8), mIns, lm(xo + side * 0.04, yc + c.h / 2 + 0.07, c.z + dz));
      // LV bushings on the side facing the pole
      for (const dz of [-0.08, 0, 0.08]) B.add(cylM(0.018, 0.018, 0.08, 6).rotateZ(Math.PI / 2), mDark, lm(xo - side * (c.rad + 0.03), yc + c.h * 0.25, c.z + dz));
      c.top = P(xo + side * 0.04, yc + c.h / 2 + 0.16, c.z);
      c.lv = P(xo - side * (c.rad + 0.07), yc + c.h * 0.25, c.z);
    }
    // hanger brackets
    for (const y of [yT + 0.22, yT - 0.22]) {
      B.add(beamM(P(0, y, -0.55), P(0, y, 0.55), 0.06, 0.06).translate(0, 0, 0), mGalv, null);
      B.add(beamM(P(side * (r(y) + 0.02), y, -0.5), P(side * (r(y) + 0.02), y, 0.5), 0.06, 0.06), mGalv);
      B.add(cylM(r(y) + 0.012, r(y) + 0.012, 0.06, 12, 1, true), mGalv, lm(0, y, 0));
      for (const c of cans) B.add(beamM(P(side * (r(y) + 0.02), y, c.z), P(xo - side * (c.rad - 0.02), y, c.z), 0.05, 0.05), mGalv);
    }
    // cutouts on a short arm under the top arm (road-facing side of the pole)
    const yCO = H - 1.55, zCO = r(yCO) + 0.05;
    B.add(beamM(P(-0.62, yCO, zCO), P(0.62, yCO, zCO), 0.065, 0.065), mGalv);
    B.add(cylM(r(yCO) + 0.012, r(yCO) + 0.012, 0.06, 12, 1, true), mGalv, lm(0, yCO, 0));
    const coTops = [], coBots = [];
    [-0.48, 0.02, 0.5].forEach((x) => {
      B.add(cutoutBox(), mIns, lm(x, yCO + 0.2, zCO + 0.05, 0.12, 0, 0));
      coTops.push(P(x, yCO + 0.36, zCO + 0.07));
      coBots.push(P(x, yCO + 0.04, zCO + 0.03));
      // lightning arrester
      B.add(cylM(0.03, 0.03, 0.16, 8), mCap, lm(x + 0.11, yCO + 0.12, zCO + 0.03));
    });
    // jumpers: HV pins -> cutout tops -> transformer bushings ; transformer LV -> rack
    const wb = B.b(mWire);
    att.hvA.forEach((a, k) => tube(wb, sagPoints(a, coTops[k], 0.06, 0.15, 6), 0.0055, 4));
    coBots.forEach((b, k) => tube(wb, sagPoints(b, cans[k % 2].top, 0.05, 0.15, 6), 0.0055, 4));
    cans.forEach((c, k) => att.lv.forEach((l, j) => { if ((j + k) % 2 === 0) tube(wb, sagPoints(c.lv, l, 0.08, 0.15, 8), 0.008, 4); }));
  }

  // ---- guy wire on the first (dead-end) pole: pulls back against the line tension ----
  {
    const p0 = poles[0], F = p0.F;
    const top = F.p(0, 7.25, 0);
    const anchor = p0.pos.clone().addScaledVector(F.Z, -4.2).addScaledVector(F.X, p0.side * 1.05);
    anchor.y = layout.LOT_GROUND_Y;
    const ins = top.clone().lerp(anchor, 0.42);
    tube(B.b(mGalv), [top, ins], 0.0065, 4);
    tube(B.b(mGalv), [ins, anchor], 0.0065, 4);
    B.add(new THREE.SphereGeometry(0.05, 8, 6).scale(1, 1.6, 1), mIns, basisM(ins, F.X, ins.clone().sub(top).normalize(), F.Z));
    // striped guard over the bottom 1.9 m of the guy wire
    const dir = top.clone().sub(anchor).normalize();
    const gEnd = anchor.clone().addScaledVector(dir, 1.9);
    const g = cylM(0.04, 0.04, 1.9, 12, 1, true);
    const Y = dir, X = new THREE.Vector3().crossVectors(UP, Y).normalize(), Z = new THREE.Vector3().crossVectors(X, Y);
    B.add(g, stripeMat, basisM(anchor.clone().lerp(gEnd, 0.5), X, Y, Z));
    B.add(cylM(0.06, 0.08, 0.1, 10), mConc, M(anchor.x, anchor.y + 0.03, anchor.z));
    B.add(cylM(r0(7.25) + 0.012, r0(7.25) + 0.012, 0.06, 12, 1, true), mGalv, F.m.clone().multiply(M(0, 7.25, 0)));
    env.colliders.push({ kind: 'circle', x: anchor.x, z: anchor.z, r: 0.14 });
    function r0(y) { return R_BASE + (R_TOP - R_BASE) * (y / p0.H); }
  }
  return poles;
}
