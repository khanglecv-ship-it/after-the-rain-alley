// Shared alley layout: the single source of truth for where everything goes.
// Units: meters. Y up. Road surface at y = 0. The alley runs from s = 0 (player start end)
// along a gentle S-curve roughly toward -Z. All modules MUST use these helpers so that
// houses, props, wires and the road line up.
import * as THREE from 'three';

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rand = (rng, a, b) => a + (b - a) * rng();
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];

// ---- Cross-section (offsets measured from the centerline, positive = LEFT side) ----
export const ROAD_HALF = 2.0;        // asphalt is 4.0 m wide
export const CHANNEL_W = 0.45;       // U-shaped drainage channel (with concrete lids/gratings) on both sides
export const PROP_LINE = ROAD_HALF + CHANNEL_W; // property line (front edge of private lots)
export const LOT_GROUND_Y = 0.12;    // private lots sit slightly above the road
export const EYE_HEIGHT = 1.55;      // body-mounted camera height

// ---- Centerline ----
const PTS = [
  [0, 0, 16], [0, 0, 6], [0.3, 0, -8], [1.6, 0, -24], [4.2, 0, -40],
  [7.4, 0, -56], [9.4, 0, -72], [10.0, 0, -88], [9.6, 0, -104],
];
export const curve = new THREE.CatmullRomCurve3(PTS.map(p => new THREE.Vector3(...p)), false, 'centripetal', 0.5);
export const LENGTH = curve.getLength();
const UP = new THREE.Vector3(0, 1, 0);

/** Frame at arc length s (meters, clamped to [0, LENGTH]). left = up x tangent. */
export function frameAt(s) {
  const u = THREE.MathUtils.clamp(s / LENGTH, 0, 1);
  const pos = curve.getPointAt(u);
  const tan = curve.getTangentAt(u).setY(0).normalize();
  const left = new THREE.Vector3().crossVectors(UP, tan).normalize();
  return { s, u, pos, tan, left, right: left.clone().negate() };
}
/** World point at arc length s, lateral offset (positive = left), height y. */
export function roadPoint(s, offset = 0, y = 0) {
  const f = frameAt(s);
  return f.pos.clone().addScaledVector(f.left, offset).setY(y);
}

// Dense lookup table for nearest-point queries (collision, wetness, etc.)
const LUT_STEP = 0.25;
const LUT = [];
for (let s = 0; s <= LENGTH + 1e-6; s += LUT_STEP) {
  const f = frameAt(s);
  LUT.push({ s, x: f.pos.x, z: f.pos.z, lx: f.left.x, lz: f.left.z });
}
/** Returns { s, offset } of the closest centerline point to world (x, z). offset positive = left. */
export function toRoadCoords(x, z) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < LUT.length; i += 4) {
    const p = LUT[i], d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  const i0 = Math.max(0, best - 4), i1 = Math.min(LUT.length - 1, best + 4);
  for (let i = i0; i <= i1; i++) {
    const p = LUT[i], d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  const p = LUT[best];
  return { s: p.s, offset: (x - p.x) * p.lx + (z - p.z) * p.lz };
}

// ---- Lots ----
// Each lot has a local frame: origin on the property line at the lot's mid-frontage, y = 0.
//   local +Z points TOWARD the road (out of the lot), local +Y up, local X along the frontage.
//   Frontage spans x in [-frontage/2, +frontage/2]. Property line is z = 0.
//   The main building's front wall plane is z = -setback; the building occupies z in [-(setback+depth), -setback].
//   The U-channel occupies z in [0, CHANNEL_W] (outside the lot, between lot and asphalt).
// lot.group transform: position = lot.origin, rotation.y = lot.rotY. Use lot.toWorld(x,y,z) for points.
function makeLotFrame(s, sideSign, inset = PROP_LINE) {
  const f = frameAt(s);
  const sideVec = f.left.clone().multiplyScalar(sideSign);         // points from road into the lot
  const origin = f.pos.clone().addScaledVector(sideVec, inset).setY(0);
  const zAxis = sideVec.clone().negate();                          // toward road
  const rotY = Math.atan2(zAxis.x, zAxis.z);
  const matrix = new THREE.Matrix4().compose(origin, new THREE.Quaternion().setFromAxisAngle(UP, rotY), new THREE.Vector3(1, 1, 1));
  return { origin, rotY, matrix };
}

function genLots() {
  const rng = makeRng(20261213);
  const lots = [];
  let id = 0;
  for (const sideSign of [1, -1]) {
    const side = sideSign > 0 ? 'L' : 'R';
    let s = 0.3 + rng() * 1.5;
    while (s < LENGTH - 4) {
      const r = rng();
      let type = 'house';
      if (r < 0.13) type = 'garden';
      else if (r < 0.21) type = 'parking';
      else if (r < 0.33) type = 'apartment';
      let frontage, depth, setback;
      if (type === 'house') { frontage = rand(rng, 7.5, 10.5); depth = rand(rng, 7.5, 9.5); setback = rand(rng, 1.1, 3.2); }
      else if (type === 'apartment') { frontage = rand(rng, 11.5, 14); depth = rand(rng, 8.5, 10); setback = rand(rng, 1.8, 2.6); }
      else if (type === 'garden') { frontage = rand(rng, 5, 7); depth = 9; setback = 0; }
      else { frontage = rand(rng, 3.2, 5.2); depth = 8; setback = 0; }
      if (s + frontage > LENGTH - 1) break;
      const sMid = s + frontage / 2;
      const fr = makeLotFrame(sMid, sideSign);
      const lot = {
        id: id++, side, sideSign, type, s0: s, s1: s + frontage, sMid, frontage, depth, setback,
        floors: type === 'apartment' ? 2 : (rng() < 0.85 ? 2 : 1),
        ...fr,
        seed: Math.floor(rng() * 1e9),
      };
      // Front boundary treatment along the property line (built by the architecture module,
      // except 'hedge' which is planted by the props/vegetation module).
      lot.frontType = type === 'parking' ? 'open'
        : pick(rng, ['blockWall', 'blockWall', 'blockWallFence', 'woodFence', 'hedge', 'blockWall']);
      // Gate opening in the boundary (local x center, width). Door of the house sits behind it.
      const gw = type === 'parking' ? frontage : rand(rng, 0.95, 1.3);
      const gx = type === 'parking' ? 0 : rand(rng, -frontage / 2 + 1.2, frontage / 2 - 1.2);
      lot.gate = { x: gx, width: gw };
      lot.door = { x: THREE.MathUtils.clamp(gx + rand(rng, -0.8, 0.8), -frontage / 2 + 1, frontage / 2 - 1), width: rand(rng, 1.4, 1.8) };
      // Service-drop attachment on the front facade (electric wire from the nearest pole lands here).
      lot.attachLocal = new THREE.Vector3(THREE.MathUtils.clamp(gx + rand(rng, -2.5, 2.5), -frontage / 2 + 0.6, frontage / 2 - 0.6),
        lot.floors === 2 ? rand(rng, 5.0, 5.6) : 3.2, -setback + 0.05);
      // Potted plant spots (local): kept clear by architecture. Some sit just outside the wall on the channel lid.
      lot.pots = [];
      if (type === 'house' || type === 'apartment') {
        const n = Math.floor(rand(rng, 1, 7));
        for (let k = 0; k < n; k++) {
          const outside = rng() < 0.45 && lot.frontType !== 'hedge';
          const x = THREE.MathUtils.clamp(gx + (rng() < 0.5 ? -1 : 1) * rand(rng, gw / 2 + 0.25, gw / 2 + 1.6), -frontage / 2 + 0.3, frontage / 2 - 0.3);
          lot.pots.push({ x, z: outside ? 0.22 : -0.45, outside, size: rand(rng, 0.6, 1.4) });
        }
      }
      lots.push(lot);
      const gap = type === 'parking' ? rand(rng, 0.2, 0.5) : rand(rng, 0.7, 1.5);
      s += frontage + gap;
    }
  }
  // Two "cap" lots closing the vistas: across the dead end behind the start, and across the far end.
  const capStart = (() => {
    const f = frameAt(0);
    const origin = f.pos.clone().addScaledVector(f.tan, -2.6).setY(0);
    const z = f.tan.clone(); // faces into the alley (+tan)
    const rotY = Math.atan2(z.x, z.z);
    const matrix = new THREE.Matrix4().compose(origin, new THREE.Quaternion().setFromAxisAngle(UP, rotY), new THREE.Vector3(1, 1, 1));
    return { id: id++, side: 'C', sideSign: 0, type: 'house', cap: 'start', frontage: 12, depth: 8, setback: 2.2, floors: 2,
      origin, rotY, matrix, seed: 777, frontType: 'blockWall', gate: { x: 2.2, width: 1.1 }, door: { x: 2.4, width: 1.6 },
      attachLocal: new THREE.Vector3(-1.5, 5.3, -2.15), pots: [{ x: 0.9, z: -0.45, size: 1 }, { x: 3.5, z: 0.16, outside: true, size: 0.8 }] };
  })();
  const capEnd = (() => {
    const f = frameAt(LENGTH);
    const origin = f.pos.clone().addScaledVector(f.tan, 6.0).setY(0);
    const z = f.tan.clone().negate();
    const rotY = Math.atan2(z.x, z.z);
    const matrix = new THREE.Matrix4().compose(origin, new THREE.Quaternion().setFromAxisAngle(UP, rotY), new THREE.Vector3(1, 1, 1));
    return { id: id++, side: 'C', sideSign: 0, type: 'house', cap: 'end', frontage: 16, depth: 9, setback: 1.6, floors: 2,
      origin, rotY, matrix, seed: 999, frontType: 'blockWallFence', gate: { x: -3, width: 1.2 }, door: { x: -3, width: 1.6 },
      attachLocal: new THREE.Vector3(1.0, 5.4, -1.55), pots: [] };
  })();
  lots.push(capStart, capEnd);
  for (const lot of lots) {
    lot.toWorld = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(lot.matrix);
    lot.attachPoint = lot.toWorld(lot.attachLocal.x, lot.attachLocal.y, lot.attachLocal.z);
  }
  return lots;
}
export const lots = genLots();

// ---- Infrastructure spots ----
function genInfra() {
  const rng = makeRng(4242);
  const poles = [];
  let side = 1;
  for (let s = 6; s < LENGTH - 4; s += rand(rng, 24, 31)) {
    // nudge off gate openings on that side
    let ss = s;
    for (let tries = 0; tries < 6; tries++) {
      const blocked = lots.some(l => l.sideSign === side && Math.abs((l.s0 + l.frontage / 2 + l.gate.x * (side > 0 ? 1 : -1)) - ss) < l.gate.width / 2 + 0.6);
      if (!blocked) break;
      ss += 1.3;
    }
    const offset = side * (ROAD_HALF - 0.22);
    const f = frameAt(ss);
    poles.push({ s: ss, side, offset, pos: roadPoint(ss, offset, 0), tan: f.tan.clone(), height: rand(rng, 10.5, 12), hasLamp: true, hasTransformer: rng() < 0.4 });
    side = -side;
  }
  // Streetlights: one on most utility poles + two standalone retro lamps.
  const lamps = poles.filter(p => p.hasLamp).map(p => ({ s: p.s, side: p.side, base: p.pos.clone(), mount: 'pole', warm: true }));
  for (const s of [LENGTH * 0.28, LENGTH * 0.62]) {
    const sd = s < LENGTH * 0.5 ? -1 : 1;
    lamps.push({ s, side: sd, base: roadPoint(s, sd * (ROAD_HALF - 0.12), 0), mount: 'standalone', warm: true });
  }
  // Big garden trees overhanging the alley.
  const trees = [];
  for (const lot of lots) {
    if (lot.cap) continue;
    if (lot.type === 'garden') {
      const r = makeRng(lot.seed);
      trees.push({ lotId: lot.id, kind: r() < 0.5 ? 'pine' : 'broadleaf', pos: lot.toWorld(rand(r, -1, 1), LOT_GROUND_Y, -rand(r, 1.4, 2.6)), scale: rand(r, 0.9, 1.25) });
    } else if (lot.type === 'house' && lot.setback > 2.3) {
      const r = makeRng(lot.seed + 1);
      const x = lot.gate.x > 0 ? -lot.frontage / 2 + 1.1 : lot.frontage / 2 - 1.1;
      trees.push({ lotId: lot.id, kind: r() < 0.55 ? 'pine' : 'broadleaf', pos: lot.toWorld(x, LOT_GROUND_Y, -1.0), scale: rand(r, 0.6, 0.85) });
    }
  }
  // Car with headlights on, at the far end, driving toward the player in its left lane (player's right).
  const carS = LENGTH - 15;
  const cf = frameAt(carS);
  const car = { s: carS, pos: roadPoint(carS, -0.55, 0), heading: cf.tan.clone().negate(), rotY: Math.atan2(-cf.tan.x, -cf.tan.z) };
  // Vending machine in a side gap, convex traffic mirror on the outside of the curve.
  const vendS = LENGTH * 0.42;
  const vending = { s: vendS, side: 1, pos: roadPoint(vendS, PROP_LINE + 0.45, LOT_GROUND_Y), facing: frameAt(vendS).right.clone() };
  const mirrorS = LENGTH * 0.55;
  const mirror = { s: mirrorS, side: 1, pos: roadPoint(mirrorS, ROAD_HALF - 0.1, 0) };
  return { poles, lamps, trees, car, vending, mirror };
}
export const infra = genInfra();

export const START = { s: 7, offset: 0.3, yaw: 0 };
