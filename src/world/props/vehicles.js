// Kei-class tall wagon (generic, no brand) built from two bevelled extrusions (lower body + greenhouse)
// with tumblehome, glass, lights, wheels and trim; plus mamachari bicycles.
import * as THREE from 'three';
import { boxM, cylM, planeM } from '../geom.js';
import { V3, UP, M, basisM, frameFromDir, tube, latheM, beamM, makeRng, rand, pick } from './util.js';
import { atlasUV } from './signs.js';

const L2 = 1.6575, W = 1.475, BS = 0.04, BT = 0.05, D = W - 2 * BT;
const BELT = 0.98, ROOF = 1.625;
const tumble = (y) => 1 - 0.1 * Math.min(1, Math.max(0, (y - BELT) / (ROOF - BELT)));
const plan = (z, y) => {
  let s = 1;
  if (z > 1.3) s *= 1 - 0.075 * Math.min(1, (z - 1.3) / 0.42) ** 2;
  if (z < -1.45) s *= 1 - 0.03 * Math.min(1, (-1.45 - z) / 0.27) ** 2;
  if (y < 0.42) s *= 1 - 0.035 * Math.min(1, (0.42 - y) / 0.22);
  return s;
};

function arc(pts, cz, cy, r, a0, a1, n) {
  for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * (k / n); pts.push([cz + Math.cos(a) * r, cy + Math.sin(a) * r]); }
}
function lowerShape() {
  const p = [[-1.62, 0.225], [-1.565, 0.2]];
  const ra = 0.355, cy = 0.285, a0 = Math.PI + Math.atan2(0.085, 0.345), a1 = -Math.atan2(0.085, 0.345);
  arc(p, -1.215, cy, ra, a0, a1, 14);
  p.push([0.87, 0.2]);
  arc(p, 1.215, cy, ra, a0, a1, 14);
  p.push([1.6, 0.225], [1.638, 0.3], [1.652, 0.45], [1.657, 0.62], [1.652, 0.74], [1.63, 0.825], [1.585, 0.872], [1.45, 0.918], [1.27, 0.962], [1.12, 0.988], [0.95, 0.985],
    [-1.5, 0.985], [-1.615, 0.975], [-1.65, 0.9], [-1.657, 0.6], [-1.652, 0.36], [-1.64, 0.27]);
  return p;
}
function greenhouseShape() {
  return [[-1.63, 0.945], [1.0, 0.945], [1.12, 0.965], [0.56, 1.57], [0.5, 1.598], [0.4, 1.613], [-0.5, 1.625], [-1.4, 1.616], [-1.52, 1.598], [-1.585, 1.56], [-1.625, 1.2], [-1.635, 0.96]];
}
/** Bevelled extrusion of a (z,y) profile across the car width, remapped to car space (x across, z forward). */
function extrudeBody(prof, deform) {
  const shape = new THREE.Shape(prof.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: true, bevelThickness: BT, bevelSize: BS, bevelSegments: 3, curveSegments: 4, steps: 1 });
  const pos = g.attributes.position, nor = g.attributes.normal;
  const P = new Float32Array(pos.count * 3), N = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    // swap triangle winding (axis permutation mirrors)
    const j = i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i;
    const sz = pos.getX(i), sy = pos.getY(i), ex = pos.getZ(i) - D / 2;
    const s = deform(sz, sy);
    P[j * 3] = ex * s; P[j * 3 + 1] = sy; P[j * 3 + 2] = sz;
    N[j * 3] = nor.getZ(i); N[j * 3 + 1] = nor.getY(i); N[j * 3 + 2] = nor.getX(i);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return out;
}
function flipFaces(g) {
  const idx = g.index;
  if (idx) { for (let k = 0; k < idx.count; k += 3) { const a = idx.getX(k + 1); idx.setX(k + 1, idx.getX(k + 2)); idx.setX(k + 2, a); } }
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return g;
}

let _lower = null, _green = null;
/** Builds one kei wagon. F: frame (Z = heading). Returns world positions of the two headlights. */
export function buildKei(env, F, { color = 0xdcdad2, lightsOn = false, plate = 'plate0', seed = 1 } = {}) {
  const { B, mat, signs } = env;
  const R = signs.regions;
  const rng = makeRng(seed);
  _lower ??= extrudeBody(lowerShape(), (z, y) => plan(z, y));
  _green ??= extrudeBody(greenhouseShape(), (z, y) => tumble(y) * plan(z, y));
  const paint = mat('carPaint', { color });
  const lm = (x, y, z, rx = 0, ry = 0, rz = 0) => F.m.clone().multiply(M(x, y, z, rx, ry, rz));
  const Fm = F.m;
  B.add(_lower, paint, Fm);
  B.add(_green, paint, Fm);
  const mGlass = mat('carGlass'), mDark = mat('rubber'), mTrim = mat('metalPaintedDark'), mChrome = mat('chrome'), mSign = signs.mat;
  const HW = W / 2;

  // ---- side glass (on the flat greenhouse caps, following the tumblehome)
  const windows = [
    [[0.09, 1.012], [0.975, 1.012], [0.53, 1.548], [0.09, 1.548]],
    [[-0.88, 1.012], [-0.01, 1.012], [-0.01, 1.548], [-0.88, 1.548]],
    [[-1.548, 1.04], [-0.985, 1.012], [-0.985, 1.548], [-1.5, 1.548]],
  ];
  const sideQuad = (poly, side, m, off = 0.003) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(poly.map(([z, y]) => new THREE.Vector2(z, y))));
    const pa = g.attributes.position;
    const P = new Float32Array(pa.count * 3);
    for (let i = 0; i < pa.count; i++) {
      const z = pa.getX(i), y = pa.getY(i);
      P[i * 3] = side * (HW * tumble(y) * plan(z, y) + off); P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(P, 3));
    // shape triangles are CCW about the shape normal; the (x,y)->(z,y) remap mirrors them, so the
    // +X side needs a flip to face outward, the -X side already does.
    const ix = Array.from(g.index ? g.index.array : [...Array(pa.count).keys()]);
    if (side > 0) for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; }
    out.setIndex(ix);
    out.computeVertexNormals();
    B.add(out, m, Fm);
  };
  for (const side of [-1, 1]) {
    for (const w of windows) sideQuad(w, side, mGlass);
    sideQuad([[-0.01, 1.012], [0.09, 1.012], [0.09, 1.548], [-0.01, 1.548]], side, mTrim, 0.0025);
    // window surround (black sash strip along the belt)
    sideQuad([[-1.55, 0.99], [1.0, 0.99], [1.0, 1.012], [-1.55, 1.012]], side, mTrim, 0.002);
  }
  // ---- windshield / rear glass on the slopes (offset outward by the bevel)
  const slopeGlass = (a, b, t0, t1, inset, m) => {
    const d = V3(0, b[1] - a[1], b[0] - a[0]).normalize();
    const n = V3(0, d.z, -d.y); // outward for front slope (z,y) -> rotate
    const pA = V3(0, a[1] + (b[1] - a[1]) * t0, a[0] + (b[0] - a[0]) * t0), pB = V3(0, a[1] + (b[1] - a[1]) * t1, a[0] + (b[0] - a[0]) * t1);
    const nn = n.clone().multiplyScalar(Math.sign(n.z || 1) * (a[0] > 0 ? 1 : -1));
    const pts = [];
    for (const [p, s] of [[pA, -1], [pA, 1], [pB, 1], [pB, -1]]) {
      const q = p.clone().addScaledVector(nn, BS + 0.004);
      q.x = s * (HW - inset) * tumble(q.y);
      pts.push(q);
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    g.setIndex(a[0] > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    g.computeVertexNormals();
    B.add(g, m, Fm);
  };
  slopeGlass([1.12, 0.965], [0.56, 1.57], 0.07, 0.94, 0.1, mGlass);
  slopeGlass([-1.635, 0.96], [-1.585, 1.56], 0.28, 0.92, 0.16, mGlass);

  // ---- lights
  const lens = lightsOn ? mat('headlightLens') : mat('glass');
  const tail = mat('tailLight', { level: lightsOn ? 1 : 0 });
  const heads = [];
  for (const s of [-1, 1]) {
    const x = s * 0.5;
    B.add(boxM(0.3, 0.12, 0.1), mat('chrome'), lm(x, 0.79, 1.64, -0.35, 0, 0));
    B.add(boxM(0.27, 0.1, 0.1), lens, lm(x, 0.79, 1.652, -0.35, 0, 0));
    B.add(boxM(0.1, 0.1, 0.16), mat('chrome'), lm(s * 0.64, 0.79, 1.57, -0.3, s * 0.55, 0));
    // amber corner marker
    const am = boxM(0.11, 0.045, 0.04); atlasUV(am, R.amber);
    B.add(am, mSign, lm(s * 0.56, 0.52, 1.672, 0, 0, 0));
    heads.push(F.p(x, 0.79, 1.72));
    // tail lights (vertical, rear corners)
    B.add(boxM(0.13, 0.42, 0.06), tail, lm(s * 0.62, 0.98, -1.665, 0, 0, 0));
    B.add(boxM(0.13, 0.08, 0.06), mat('glass'), lm(s * 0.62, 0.73, -1.665, 0, 0, 0));
    // door mirror
    B.add(boxM(0.06, 0.04, 0.08), paint, lm(s * 0.75, 1.03, 0.98));
    B.add(boxM(0.16, 0.11, 0.075), paint, lm(s * 0.84, 1.07, 0.95, 0, s * 0.12, 0));
    B.add(boxM(0.14, 0.09, 0.005), mat('mirror'), lm(s * 0.84, 1.07, 0.91, 0, s * 0.12, 0));
    // door handles + seams + sill
    for (const z of [0.3, -0.62]) B.add(boxM(0.012, 0.03, 0.13), mTrim, lm(s * (HW + 0.004), 0.9, z));
    for (const z of [1.035, 0.035, -0.93]) B.add(boxM(0.004, 0.62, 0.006), mDark, lm(s * (HW * plan(z, 0.6) + 0.001), 0.66, z));
    B.add(boxM(0.03, 0.08, 1.72), mTrim, lm(s * (HW * 0.965 + 0.005), 0.24, 0));
    // wheel arch liners (inward-facing half cylinders)
    for (const z of [-1.215, 1.215]) {
      const g = flipFaces(new THREE.CylinderGeometry(0.312, 0.312, 0.32, 16, 1, true, -Math.PI / 2 - 0.25, Math.PI + 0.5).rotateZ(Math.PI / 2));
      B.add(g, mDark, lm(s * (HW - 0.16), 0.285, z));
    }
  }
  // grille, bumpers, plates, wipers, antenna
  B.add(boxM(0.6, 0.075, 0.04), mTrim, lm(0, 0.77, 1.67));
  B.add(boxM(0.58, 0.008, 0.01), mChrome, lm(0, 0.805, 1.69));
  B.add(boxM(0.7, 0.07, 0.04), mDark, lm(0, 0.3, 1.675));
  const pf = boxM(0.33, 0.165, 0.012); atlasUV(pf, R[plate]);
  B.add(pf, mSign, lm(0, 0.48, 1.70));
  const pr = boxM(0.33, 0.165, 0.012); atlasUV(pr, R[plate]);
  B.add(pr, mSign, lm(0, 0.55, -1.705, 0, Math.PI, 0));
  B.add(boxM(1.3, 0.06, 0.05), mDark, lm(0, 0.3, -1.68));
  for (const s of [-1, 1]) B.add(boxM(0.5, 0.012, 0.02), mTrim, lm(s * 0.25 - 0.05, 1.035, 1.13, 0.3, s * 0.12, 0));
  B.add(boxM(0.36, 0.012, 0.018), mTrim, lm(0.05, 1.3, -1.69, 0, 0.3, 0.2));
  tube(B.b(mDark), [F.p(-0.3, ROOF + 0.03, -1.3), F.p(-0.3, ROOF + 0.12, -1.42), F.p(-0.3, ROOF + 0.18, -1.55)], 0.004, 3);
  // roof spoiler lip
  B.add(boxM(1.2, 0.025, 0.1), paint, lm(0, 1.63, -1.56, 0.1, 0, 0));

  // ---- wheels
  const tire = latheM([[0.19, -0.072], [0.232, -0.079], [0.266, -0.073], [0.279, -0.05], [0.281, 0], [0.279, 0.05], [0.266, 0.073], [0.232, 0.079], [0.19, 0.072]], 22);
  const hub = latheM([[0.19, 0.06], [0.175, 0.068], [0.13, 0.074], [0.05, 0.079], [0.0, 0.082]], 18);
  const rim = latheM([[0.18, -0.06], [0.19, -0.07], [0.19, 0.07], [0.18, 0.06]], 18);
  for (const s of [-1, 1]) for (const z of [-1.215, 1.215]) {
    const m = lm(s * (HW - 0.13), 0.28, z, 0, 0, -s * Math.PI / 2);
    B.add(tire, mat('tire'), m);
    B.add(hub, mat('aluminum'), m);
    B.add(rim, mTrim, m);
  }
  return { heads };
}

// ------------------------------------------------------------------ bicycle (mamachari)
export function buildBicycle(env, F, { frameMat = 'metalPaintedWhite', seed = 1 } = {}) {
  const { B, mat } = env;
  const rng = makeRng(seed);
  const fm = mat(frameMat), mSt = mat('stainless'), mCh = mat('chrome'), mRub = mat('rubber'), mTire = mat('tire');
  const P = (x, y, z) => F.p(x, y, z);
  const lm = (x, y, z, rx = 0, ry = 0, rz = 0) => F.m.clone().multiply(M(x, y, z, rx, ry, rz));
  const RW = 0.33, zr = -0.53, zf = 0.55, wy = RW;
  // wheels
  for (const z of [zr, zf]) {
    const m = lm(0, wy, z, 0, Math.PI / 2, 0);
    B.add(new THREE.TorusGeometry(RW - 0.017, 0.018, 6, 36), mTire, m);
    B.add(new THREE.TorusGeometry(RW - 0.04, 0.008, 4, 36), mSt, m);
    B.add(cylM(0.022, 0.022, 0.1, 8).rotateX(Math.PI / 2), mSt, m);
    const sb = B.b(mSt);
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2, side = k % 2 ? 0.035 : -0.035;
      const hubP = P(side, wy + Math.sin(a + 0.3) * 0.02, z + Math.cos(a + 0.3) * 0.02);
      const rimP = P(0, wy + Math.sin(a) * (RW - 0.045), z + Math.cos(a) * (RW - 0.045));
      tube(sb, [hubP, rimP], 0.0012, 3);
    }
    // fender
    const fg = new THREE.CylinderGeometry(RW + 0.03, RW + 0.03, 0.05, 20, 1, true, z > 0 ? -0.4 : 0.2, 2.6).rotateZ(Math.PI / 2);
    B.add(fg, mSt, lm(0, wy, z, -Math.PI / 2, 0, 0));
  }
  // frame (step-through)
  const fb = B.b(fm);
  const head = P(0, 0.82, 0.38), bb = P(0, 0.28, -0.02), seat = P(0, 0.78, -0.2);
  tube(fb, [head, P(0, 0.62, 0.28), P(0, 0.36, 0.12), bb], 0.02, 6);
  tube(fb, [bb, P(0, 0.55, -0.12), seat], 0.019, 6);
  for (const s of [-1, 1]) {
    tube(fb, [bb, P(s * 0.06, wy, zr)], 0.011, 5);
    tube(fb, [P(0, 0.72, -0.18), P(s * 0.06, wy + 0.02, zr)], 0.01, 5);
    tube(fb, [P(0, 0.75, 0.42), P(s * 0.05, 0.6, 0.47), P(s * 0.05, wy, zf)], 0.012, 5);
  }
  tube(fb, [P(0, 0.72, 0.36), head, P(0, 0.9, 0.42)], 0.024, 6);
  // handlebar (swept back) + grips + basket
  const hb = B.b(mCh);
  tube(hb, [P(0, 0.9, 0.42), P(0, 1.02, 0.4)], 0.013, 6);
  tube(hb, [P(-0.29, 1.03, 0.22), P(-0.24, 1.04, 0.33), P(-0.1, 1.03, 0.4), P(0.1, 1.03, 0.4), P(0.24, 1.04, 0.33), P(0.29, 1.03, 0.22)], 0.011, 6);
  for (const s of [-1, 1]) tube(B.b(mRub), [P(s * 0.29, 1.03, 0.22), P(s * 0.3, 1.03, 0.12)], 0.016, 6, { capEnd: true, capStart: true });
  const bk = B.b(mat('metalPaintedDark'));
  const bw = 0.36, bd = 0.26, bh = 0.24, by = 0.78, bz = 0.66;
  for (let k = 0; k <= 6; k++) {
    const y = by + (k / 6) * bh;
    tube(bk, [P(-bw / 2, y, bz - bd / 2), P(bw / 2, y, bz - bd / 2), P(bw / 2, y, bz + bd / 2), P(-bw / 2, y, bz + bd / 2), P(-bw / 2, y, bz - bd / 2)], 0.003, 3);
  }
  for (let k = 0; k <= 8; k++) {
    const t = k / 8;
    for (const [a, b] of [[P(-bw / 2 + bw * t, by, bz - bd / 2), P(-bw / 2 + bw * t, by + bh, bz - bd / 2)], [P(-bw / 2 + bw * t, by, bz + bd / 2), P(-bw / 2 + bw * t, by + bh, bz + bd / 2)]]) tube(bk, [a, b], 0.003, 3);
  }
  for (let k = 0; k <= 4; k++) { const t = k / 4; for (const s of [-1, 1]) tube(bk, [P(s * bw / 2, by, bz - bd / 2 + bd * t), P(s * bw / 2, by + bh, bz - bd / 2 + bd * t)], 0.003, 3); }
  B.add(boxM(bw, 0.004, bd), mat('metalPaintedDark'), lm(0, by, bz));
  tube(bk, [P(0, by, bz - bd / 2), P(0, 0.62, 0.5)], 0.008, 4);
  // saddle + seat post
  tube(B.b(mCh), [seat, P(0, 0.93, -0.24)], 0.013, 6);
  B.add(new THREE.SphereGeometry(1, 12, 6).scale(0.1, 0.045, 0.14), mRub, lm(0, 0.97, -0.25));
  // rear rack
  const rk = B.b(mSt);
  for (const s of [-1, 1]) {
    tube(rk, [P(s * 0.07, 0.74, -0.32), P(s * 0.07, 0.74, -0.78)], 0.006, 4);
    tube(rk, [P(s * 0.07, 0.74, -0.7), P(s * 0.06, wy, zr)], 0.005, 4);
  }
  for (let k = 0; k < 4; k++) tube(rk, [P(-0.07, 0.74, -0.35 - k * 0.13), P(0.07, 0.74, -0.35 - k * 0.13)], 0.005, 4);
  // chain guard + crank + stand
  B.add(boxM(0.006, 0.14, 0.62), fm, lm(0.07, 0.3, -0.27, 0.05, 0, 0));
  B.add(cylM(0.1, 0.1, 0.008, 16).rotateZ(Math.PI / 2), mSt, lm(0.06, 0.28, -0.02));
  for (const s of [-1, 1]) tube(B.b(mSt), [P(s * 0.08, 0.28, -0.02), P(s * 0.08, 0.28 + s * 0.12, -0.02 + s * 0.12)], 0.008, 4);
  for (const s of [-1, 1]) tube(B.b(mSt), [P(s * 0.06, wy, zr + 0.02), P(s * 0.12, 0.0, zr - 0.1)], 0.007, 4);
  // dynamo lamp + bell
  B.add(cylM(0.035, 0.03, 0.07, 10).rotateX(Math.PI / 2), mCh, lm(0.06, 0.58, 0.55));
  B.add(new THREE.SphereGeometry(0.025, 8, 6), mCh, lm(-0.2, 1.06, 0.38));
}
