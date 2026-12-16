// Retro streetlights: pole-mounted heads on curved arms (3 styles) and standalone cast-metal lamp posts.
import * as THREE from 'three';
import { cylM, boxM } from '../geom.js';
import { V3, UP, M, basisM, frameFromDir, tube, latheM, beamM, sagPoints, makeRng, rand } from './util.js';

export function buildLamps(env, poles) {
  const { layout, B, mat, lights } = env;
  const mHouse = mat('lampHousing'), mGalv = mat('metalGalv'), mWhite = mat('metalPaintedWhite');
  const mWarm = mat('lampGlowWarm'), mWarmDiff = mat('lampGlowWarm', { level: 0.22 }), mCool = mat('lampGlowCool', { level: 0.3 });
  const mLantern = mat('lampGlowWarm', { level: 0.09, tint: 0xffc27a });
  const shadowPoles = new Set([0, 2]);

  // ---------------- pole-mounted ----------------
  for (const lamp of layout.infra.lamps.filter(l => l.mount === 'pole')) {
    const pole = poles.find(p => Math.abs(p.s - lamp.s) < 0.01 && !p.junction);
    if (!pole) continue;
    const sock = pole.lampSocket;
    const F = frameFromDir(sock.pos, sock.dir); // +Z toward road, origin at pole surface
    const style = pole.lampStyle;
    let lightPos, color, intensity, angle, penumbra;
    if (style === 'box') {
      // short curved arm + shallow rounded oval shade with glowing underside (matches refs)
      const pts = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        pts.push(F.p(0, 0.34 * Math.sin(t * Math.PI * 0.5) ** 0.7, -0.02 + 0.95 * t));
      }
      tube(B.b(mHouse), pts, 0.024, 8, { capEnd: false });
      tube(B.b(mHouse), [F.p(0, -0.32, 0.0), F.p(0, -0.1, 0.3), F.p(0, 0.2, 0.55)], 0.012, 6);
      B.add(cylM(sock.r + 0.02, sock.r + 0.02, 0.06, 12, 1, true), mGalv, M(pole.pos.x, sock.pos.y - 0.32, pole.pos.z));
      // head: tilt up ~8 deg
      const end = pts[pts.length - 1];
      const tilt = 0.14;
      const HZ = F.Z.clone().applyAxisAngle(F.X, -tilt), HY = new THREE.Vector3().crossVectors(HZ, F.X);
      const hc = end.clone().addScaledVector(HZ, 0.24).addScaledVector(HY, -0.02);
      const Hm = basisM(hc, F.X, HY, HZ);
      // shell: flattened ellipsoid top half
      const shell = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.15, 0.085, 0.3);
      B.add(shell, mHouse, Hm);
      const rim = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).scale(0.152, 0.025, 0.302);
      B.add(rim, mHouse, Hm.clone().multiply(M(0, -0.012, 0)));
      // glowing diffuser: shallow bowl under the shell
      const lens = new THREE.SphereGeometry(1, 20, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.142, 0.035, 0.29);
      B.add(lens, mWarmDiff, Hm.clone().multiply(M(0, -0.022, 0)));
      B.add(new THREE.SphereGeometry(0.035, 10, 6).scale(1, 0.5, 1.6), mWarm, Hm.clone().multiply(M(0, -0.03, 0)));
      lightPos = hc.clone().addScaledVector(HY, -0.07);
      color = 0xffb46b; intensity = 700; angle = 1.15; penumbra = 0.75;
    } else if (style === 'enamel') {
      // gooseneck arm with an enamel cone shade and an exposed bulb
      const pts = [];
      for (let k = 0; k <= 14; k++) {
        const t = k / 14, d = 0.98 * t;
        const y = 0.5 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5);
        pts.push(F.p(0, y, d));
      }
      const tip = pts[pts.length - 1];
      const drop = [tip, tip.clone().add(F.d(0, -0.02, 0.08)), tip.clone().add(F.d(0, -0.1, 0.12)), tip.clone().add(F.d(0, -0.18, 0.13))];
      tube(B.b(mHouse), pts.concat(drop.slice(1)), 0.022, 8);
      // decorative scroll brace
      const sc = [];
      for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI * 1.4; sc.push(F.p(0, -0.28 + 0.2 * (1 - Math.cos(a)) * 0.9, 0.05 + 0.12 * Math.sin(a) + k * 0.025)); }
      tube(B.b(mHouse), sc, 0.009, 5);
      B.add(cylM(sock.r + 0.02, sock.r + 0.02, 0.06, 12, 1, true), mGalv, M(pole.pos.x, sock.pos.y - 0.27, pole.pos.z));
      const sp = drop[drop.length - 1];
      const Sm = M(sp.x, sp.y, sp.z);
      B.add(cylM(0.035, 0.03, 0.07, 10), mHouse, Sm.clone().multiply(M(0, -0.02, 0)));
      const outer = latheM([[0.235, -0.19], [0.232, -0.175], [0.17, -0.12], [0.095, -0.07], [0.05, -0.04], [0.04, -0.01]], 20);
      const inner = latheM([[0.036, -0.02], [0.09, -0.074], [0.165, -0.124], [0.226, -0.18]], 20);
      B.add(outer, mat('metalPaintedDark'), Sm);
      B.add(inner, mWhite, Sm);
      B.add(new THREE.TorusGeometry(0.234, 0.006, 4, 24).rotateX(Math.PI / 2), mWhite, Sm.clone().multiply(M(0, -0.185, 0)));
      B.add(new THREE.SphereGeometry(0.052, 12, 8).scale(1, 1.25, 1), mWarm, Sm.clone().multiply(M(0, -0.115, 0)));
      lightPos = sp.clone().add(V3(0, -0.13, 0));
      color = 0xffa862; intensity = 560; angle = 1.05; penumbra = 0.65;
    } else {
      // fluorescent "inverted Fuji" fixture: white reflector + bare tube, along the road
      const a0 = F.p(0, 0, 0), a1 = F.p(0, 0.12, 0.62);
      tube(B.b(mGalv), [a0, a0.clone().lerp(a1, 0.5), a1], 0.021, 8);
      const roadDir = layout.frameAt(Math.min(pole.s, layout.LENGTH)).tan;
      const FX = frameFromDir(a1.clone().add(V3(0, -0.04, 0)).addScaledVector(F.Z, 0.08), roadDir);
      // reflector: top plate + two slanted wings
      const plateL = 0.66;
      B.add(boxM(0.09, 0.012, plateL), mWhite, FX.m.clone().multiply(M(0, 0.0, 0)));
      for (const s of [-1, 1]) B.add(boxM(0.085, 0.008, plateL), mWhite, FX.m.clone().multiply(M(s * 0.075, -0.03, 0, 0, 0, s * 0.75)));
      for (const s of [-1, 1]) B.add(boxM(0.2, 0.06, 0.01), mWhite, FX.m.clone().multiply(M(0, -0.025, s * plateL / 2)));
      B.add(cylM(0.0135, 0.0135, 0.58, 10).rotateX(Math.PI / 2), mCool, FX.m.clone().multiply(M(0, -0.05, 0)));
      for (const s of [-1, 1]) B.add(boxM(0.04, 0.04, 0.03), mat('plasticWhite'), FX.m.clone().multiply(M(0, -0.045, s * 0.3)));
      B.add(cylM(0.022, 0.022, 0.04, 8), mat('plasticGray'), FX.m.clone().multiply(M(0, 0.03, -0.18)));
      lightPos = FX.p(0, -0.07, 0);
      color = 0xdfeeff; intensity = 420; angle = 1.25; penumbra = 0.85;
    }
    // feed wire from the LV rack down to the lamp
    const feedA = pole.att.lv[2].clone().add(V3(0, -0.05, 0));
    tube(B.b(mat('wire')), sagPoints(feedA, sock.pos.clone().add(V3(0, 0.06, 0)), 0.06, 0.25, 8), 0.005, 4);
    const tgt = lightPos.clone().setY(0).addScaledVector(sock.dir, 0.4);
    lights.push({ kind: 'spot', position: lightPos, target: tgt, color, intensity, distance: 24, angle, penumbra,
      castShadow: shadowPoles.has(pole.idx), priority: 0.75 - pole.idx * 0.05, tag: 'streetlight' });
  }

  // ---------------- standalone retro posts ----------------
  for (const lamp of layout.infra.lamps.filter(l => l.mount === 'standalone')) {
    const base = lamp.base.clone(); base.y = 0;
    const f = layout.frameAt(lamp.s);
    const F = frameFromDir(base, f.tan);
    const lm = (x, y, z, rx = 0, ry = 0, rz = 0) => F.m.clone().multiply(M(x, y, z, rx, ry, rz));
    const mPost = mat('lampHousing');
    // cast post (octagonal-ish lathe)
    const prof = [[0.17, 0], [0.17, 0.05], [0.15, 0.07], [0.15, 0.24], [0.125, 0.27], [0.125, 0.31], [0.1, 0.35], [0.085, 0.5],
      [0.07, 0.55], [0.075, 0.6], [0.062, 0.65], [0.058, 1.4], [0.052, 2.8], [0.048, 3.25], [0.062, 3.28], [0.062, 3.33],
      [0.046, 3.37], [0.046, 3.5], [0.07, 3.54], [0.085, 3.6], [0.085, 3.63]];
    B.add(latheM(prof, 10), mPost, lm(0, 0, 0));
    // fluting rings on the shaft
    for (const y of [1.0, 1.7, 2.4]) B.add(cylM(0.064, 0.064, 0.03, 10), mPost, lm(0, y, 0));
    // ladder rest crossbar
    B.add(boxM(0.5, 0.025, 0.025), mPost, lm(0, 3.3, 0, 0, Math.PI / 2 + 0.2, 0));
    for (const s of [-1, 1]) B.add(new THREE.SphereGeometry(0.02, 6, 4), mPost, lm(Math.sin(0.2) * s * 0.25, 3.3, Math.cos(0.2) * s * 0.25));
    // lantern: square frustum with glowing panels, frame edges, pyramid roof, finial
    const y0 = 3.63;
    B.add(latheM([[0.1, 0], [0.1, 0.03], [0.0, 0.035]], 4, Math.PI / 4), mPost, lm(0, y0, 0));
    B.add(latheM([[0.11, 0.03], [0.16, 0.44]], 4, Math.PI / 4), mLantern, lm(0, y0, 0));
    B.add(latheM([[0.15, 0.42], [0.11, 0.03]], 4, Math.PI / 4), mat('lampGlowWarm', { level: 0.05, tint: 0xffb070 }), lm(0, y0, 0));
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2;
      const p0 = F.p(Math.cos(a) * 0.11 * 1.02, y0 + 0.03, Math.sin(a) * 0.11 * 1.02), p1 = F.p(Math.cos(a) * 0.16 * 1.02, y0 + 0.44, Math.sin(a) * 0.16 * 1.02);
      B.add(beamM(p0, p1, 0.018, 0.018), mPost);
    }
    B.add(latheM([[0.0, 0.43], [0.215, 0.44], [0.215, 0.47], [0.11, 0.56], [0.04, 0.63], [0.02, 0.66]], 4, Math.PI / 4), mPost, lm(0, y0, 0));
    B.add(latheM([[0.0, 0.0], [0.03, 0.02], [0.012, 0.06], [0.028, 0.09], [0.0, 0.13]], 8), mPost, lm(0, y0 + 0.66, 0));
    B.add(new THREE.SphereGeometry(0.045, 10, 8), mat('lampGlowWarm', { level: 0.6 }), lm(0, y0 + 0.22, 0));
    const lp = F.p(0, y0 + 0.2, 0);
    lights.push({ kind: 'spot', position: lp, target: lp.clone().setY(0).addScaledVector(f.left, -lamp.side * 0.8), color: 0xffbf78,
      intensity: 320, distance: 16, angle: 1.35, penumbra: 0.8, castShadow: false, priority: 0.6, tag: 'streetlight' });
    env.colliders.push({ kind: 'circle', x: base.x, z: base.z, r: 0.19 });
  }
}
