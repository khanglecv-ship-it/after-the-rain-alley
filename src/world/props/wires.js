// Overhead lines: HV conductors, LV insulated lines, telecom bundles with lashing wire, CATV,
// extensions off-screen at both ends, branches crossing the alley, and a service drop to every house.
import * as THREE from 'three';
import { cylM } from '../geom.js';
import { V3, UP, M, basisM, tube, latheM, beamM, sagPoints, makeRng, rand } from './util.js';
import { pointExt } from './poles.js';

export function buildWires(env, poles) {
  const { layout, B, mat } = env;
  const wb = B.b(mat('wire'));
  const rng = makeRng(31337);
  const stats = { spans: 0, drops: 0 };
  const W = (a, b, sag, r, radial = 3, segLen = 0.7) => { tube(wb, sagPoints(a, b, sag, segLen, 6), r, radial, { seam: false }); stats.spans++; };

  // telecom bundle: messenger + hanging cable + spiral lashing wire (+ occasional closure)
  const bundle = (a, b, sag, rCable = 0.022, lash = true, closureAt = -1) => {
    const mPts = sagPoints(a, b, sag, 0.6, 8);
    const drop = rCable + 0.012;
    const cPts = mPts.map(p => p.clone().add(V3(0, -drop, 0)));
    // ease the cable into the clamp near both ends
    cPts[0].y += drop * 0.6; cPts[cPts.length - 1].y += drop * 0.6;
    tube(wb, mPts, 0.0045, 3, { seam: false });
    tube(wb, cPts, rCable, 6, { seam: false });
    if (lash) {
      const pitch = 0.3, rh = rCable + 0.006;
      const curve = new THREE.CatmullRomCurve3(cPts.map((p, i) => p.clone().lerp(mPts[i], 0.35)));
      const L = curve.getLength(), n = Math.ceil(L / pitch * 7);
      const pts = [];
      const T = new THREE.Vector3(), N = new THREE.Vector3(), Bn = new THREE.Vector3();
      for (let k = 0; k <= n; k++) {
        const u = k / n, p = curve.getPointAt(u);
        curve.getTangentAt(u, T);
        N.copy(UP).addScaledVector(T, -UP.dot(T)).normalize();
        Bn.crossVectors(T, N);
        const th = (u * L / pitch) * Math.PI * 2;
        pts.push(p.addScaledVector(N, Math.cos(th) * rh * 1.15).addScaledVector(Bn, Math.sin(th) * rh));
      }
      tube(wb, pts, 0.0016, 3, { seam: false });
    }
    if (closureAt >= 0) {
      const i = Math.max(1, Math.min(cPts.length - 2, Math.round(closureAt * (cPts.length - 1))));
      const p = cPts[i].clone().add(V3(0, -0.04, 0));
      const Z = cPts[i + 1].clone().sub(cPts[i - 1]).normalize();
      const X = new THREE.Vector3().crossVectors(UP, Z).normalize(), Y = new THREE.Vector3().crossVectors(Z, X);
      const g = latheM([[0.0, -0.32], [0.03, -0.31], [0.07, -0.26], [0.078, -0.2], [0.078, 0.2], [0.07, 0.26], [0.03, 0.31], [0.0, 0.32]], 12);
      B.add(g, mat('rubber'), basisM(p, X, Z, Y.clone().negate()));
    }
  };

  // ---------------- pole-to-pole spans ----------------
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i].att, b = poles[i + 1].att;
    for (let k = 0; k < 3; k++) W(a.hvA[k], b.hvA[k], 0.016 + k * 0.001, 0.0065, 3);
    if (a.hvB && b.hvB) for (let k = 0; k < 3; k++) W(a.hvB[k], b.hvB[k], 0.018 + k * 0.001, 0.0062, 3);
    for (let k = 0; k < 3; k++) W(a.lv[k], b.lv[k], 0.022 + k * 0.002, 0.0095, 4);
    bundle(a.t1, b.t1, 0.036, 0.024, true, i % 2 === 0 ? 0.1 : 0.88);
    bundle(a.t2, b.t2, 0.031, 0.015, false);
    W(a.t3, b.t3, 0.028, 0.008, 4);
    bundle(a.catv, b.catv, 0.03, 0.011, false, i === 1 ? 0.5 : -1);
  }

  // ---------------- start: HV continues back over the dead end (off-screen) ----------------
  {
    const p0 = poles[0];
    const E = pointExt(layout, -42, 0.6, 0);
    p0.att.hvA.forEach((a, k) => {
      const lateral = a.clone().sub(p0.pos).setY(0);
      const e = E.clone().add(lateral).setY(a.y - 0.3);
      W(a, e, 0.014, 0.0065, 3, 1.0);
    });
    // the low-voltage and telecom lines dead-end here: short tails looped back to the pole
    for (const key of ['t1', 't2', 'catv']) {
      const a = p0.att[key];
      const t = a.clone().addScaledVector(p0.F.Z, -0.15).add(V3(0, -0.35, 0));
      tube(wb, [a, a.clone().lerp(t, 0.5).add(V3(0, 0.02, 0)), t], 0.012, 4);
    }
  }
  // ---------------- far end junction: lines turn along the cross street both ways ----------------
  {
    const px = poles[poles.length - 1];
    const left = layout.frameAt(layout.LENGTH).left;
    const far = (a, dirSign, dist, dy, sag, r, radial) => {
      const e = a.clone().addScaledVector(left, dirSign * dist).addScaledVector(px.F.Z, rand(rng, -1.5, 1.5)); e.y += dy;
      W(a, e, sag, r, radial, 1.0);
    };
    px.att.hvA.forEach(a => far(a, 1, 40, -0.2, 0.015, 0.0065, 3));
    px.att.hvB.forEach(a => far(a, -1, 40, 0.1, 0.016, 0.0062, 3));
    px.att.lv.forEach(a => { far(a, 1, 34, 0, 0.022, 0.0095, 4); far(a, -1, 34, -0.1, 0.022, 0.0095, 4); });
    for (const s of [-1, 1]) {
      const e = px.att.t1.clone().addScaledVector(left, s * 34); e.y -= 0.1;
      bundle(px.att.t1, e, 0.034, 0.024, true);
    }
    { const e = px.att.t2.clone().addScaledVector(left, 32); bundle(px.att.t2, e, 0.03, 0.015, false); }
    { const e = px.att.catv.clone().addScaledVector(left, -32); bundle(px.att.catv, e, 0.03, 0.011, false); }
    far(px.att.t3, -1, 30, 0.1, 0.028, 0.008, 4);
  }
  // ---------------- branches crossing the alley ----------------
  {
    const p1 = poles[1];
    if (p1.att.branch) p1.att.branch.forEach((a, k) => {
      const e = a.clone().addScaledVector(p1.att.branchDir, 38).addScaledVector(p1.F.Z, 2.0); e.y -= 0.4;
      W(a, e, 0.017, 0.0065, 3, 1.0);
    });
    const p2 = poles[2];
    const dir = p2.F.X.clone().multiplyScalar(-p2.side);
    p2.att.lv.forEach(a => { const e = a.clone().addScaledVector(dir, 34).addScaledVector(p2.F.Z, 1.5); e.y += 0.2; W(a, e, 0.022, 0.0095, 4, 1.0); });
    { const e = p2.att.t1.clone().addScaledVector(dir, 34).addScaledVector(p2.F.Z, 1.0); bundle(p2.att.t1, e, 0.03, 0.02, true); }
  }

  // ---------------- service drops ----------------
  const counts = new Map();
  const houses = layout.lots.filter(l => l.type === 'house' || l.type === 'apartment');
  const mGalv = mat('metalGalv'), mIns = mat('insulator');
  const spool = latheM([[0.0, -0.03], [0.026, -0.03], [0.028, -0.022], [0.018, -0.012], [0.018, 0.012], [0.028, 0.022], [0.026, 0.03], [0.0, 0.03]], 8);
  for (const lot of houses) {
    const ap = lot.attachPoint;
    let best = null, bd = Infinity;
    for (const p of poles) {
      const d = Math.hypot(p.pos.x - ap.x, p.pos.z - ap.z);
      if (d < bd) { bd = d; best = p; }
    }
    const k = counts.get(best) ?? 0; counts.set(best, k + 1);
    const dir = ap.clone().sub(best.pos).setY(0).normalize();
    const y = 6.98 - (k % 4) * 0.09;
    const rr = best.r(y);
    const hook = best.pos.clone().addScaledVector(dir, rr + 0.09).setY(y);
    B.add(beamM(best.pos.clone().addScaledVector(dir, rr - 0.01).setY(y), hook, 0.03, 0.02), mGalv);
    B.add(cylM(rr + 0.01, rr + 0.01, 0.035, 12, 1, true), mGalv, M(best.pos.x, y, best.pos.z));
    const L = hook.distanceTo(ap);
    W(hook, ap, 0.03 + rng() * 0.015, 0.0085, 4, 0.45);
    // house end: bracket from the facade + spool insulator, short drip loop into the wall
    const facade = lot.toWorld(lot.attachLocal.x, lot.attachLocal.y, lot.attachLocal.z - 0.05);
    B.add(beamM(facade, ap.clone().add(V3(0, 0.02, 0)), 0.02, 0.02), mGalv);
    const Zf = ap.clone().sub(facade).setY(0).normalize();
    B.add(spool, mIns, M(ap.x, ap.y + 0.03, ap.z));
    const loopEnd = facade.clone().add(V3(0, -0.45, 0)).addScaledVector(Zf, 0.015);
    tube(wb, [ap, ap.clone().addScaledVector(Zf, 0.04).add(V3(0, -0.2, 0)), loopEnd.clone().addScaledVector(Zf, 0.03), loopEnd], 0.0085, 4);
    stats.drops++;
    // telecom drop (thin) for most houses
    if (rng() < 0.75 || lot.type === 'apartment') {
      const src = rng() < 0.5 ? best.att.t2 : best.att.catv;
      const tl = lot.attachLocal;
      const hx = tl.x + (rng() < 0.5 ? -1 : 1) * rand(rng, 0.45, 0.9);
      const hy = tl.y - rand(rng, 0.35, 0.7);
      const hp = lot.toWorld(hx, hy, tl.z);
      const hf = lot.toWorld(hx, hy, tl.z - 0.05);
      W(src.clone().add(V3(0, -0.04, 0)), hp, 0.028 + rng() * 0.02, 0.0042, 3, 0.5);
      B.add(beamM(hf, hp, 0.015, 0.015), mGalv);
      stats.drops++;
    }
  }
  return stats;
}
