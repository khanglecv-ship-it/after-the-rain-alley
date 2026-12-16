// Potted plants at every lot.pots spot: terracotta / plastic / glazed pots, planters, styrofoam
// vegetable boxes and small racks, with varied plants (leafy, small trees, flowers, spiky, dead).
import * as THREE from 'three';
import { boxM, cylM } from '../geom.js';
import { V3, UP, M, frameFromDir, tube, latheM, card, randUnit, noise3, makeRng, rand, pick } from './util.js';
import { foliageMat } from './vegetation.js';

export const LID_Y = 0.062; // top of the U-channel lids (outside pots)

export function buildPots(env) {
  const { layout, B, mat } = env;
  const F = env.foliage;
  const fl = {
    pink: foliageMat(env, 'leaves', { color: 0xd8607e }, 'small'),
    red: foliageMat(env, 'leaves', { color: 0xc0302a }, 'small'),
    white: foliageMat(env, 'leaves', { color: 0xe6e0d0 }, 'small'),
    yellow: foliageMat(env, 'leaves', { color: 0xe0b23a }, 'small'),
    dead: foliageMat(env, 'leaves', { color: 0x7a6440 }, 'small'),
    herb: foliageMat(env, 'leaves', { color: 0x5f8a3a }, 'small'),
  };
  const plastics = [0x1d2a20, 0x2d4a33, 0x5a4434, 0xd8d6cf, 0x2a2a2a, 0x8a5a3a];
  const glazes = [0x24364f, 0x4a2e22, 0x2f4a3a];
  const stats = { pots: 0, clusters: 0 };

  for (const lot of layout.lots) {
    const rng = makeRng(lot.seed + 4242);
    for (const spot of lot.pots) {
      const outside = !!spot.outside;
      const baseY = outside ? LID_Y : layout.LOT_GROUND_Y;
      const sz = spot.size ?? 1;
      const r = rng();
      stats.clusters++;
      if (r < 0.14 && !outside) { rack(lot, spot, baseY, rng); continue; }
      if (r < 0.26) { styroBox(lot, spot, baseY, rng, outside); continue; }
      const n = 1 + Math.floor(rng() * (1 + sz * 1.7));
      let x = spot.x - (n - 1) * 0.16 * sz;
      for (let k = 0; k < n; k++) {
        const R = outside ? rand(rng, 0.09, 0.17) : rand(rng, 0.09, 0.23) * (0.7 + 0.4 * sz);
        const z = outside ? (layout.CHANNEL_W / 2 + rand(rng, -0.04, 0.04)) : spot.z + rand(rng, -0.25, 0.25);
        const px = x + rand(rng, -0.05, 0.05);
        const pos = lot.toWorld(px, baseY, outside ? Math.min(z, layout.CHANNEL_W - R - 0.02) : z);
        pot(pos, R, rng);
        if (outside) env.colliders.push({ kind: 'circle', x: pos.x, z: pos.z, r: R + 0.05 });
        x += R * 2 + rand(rng, 0.02, 0.12);
      }
    }
  }
  return stats;

  // ----------------------------------------------------------------
  function pot(pos, R, rng) {
    const t = rng();
    let h, top;
    if (t < 0.42) { // terracotta
      h = R * rand(rng, 0.9, 1.15);
      const g = latheM([[0.0, 0.0], [R * 0.7, 0.0], [R * 0.72, 0.012], [R * 0.97, h - 0.045], [R + 0.014, h - 0.042], [R + 0.016, h], [R - 0.008, h + 0.002], [R - 0.014, h - 0.03], [R * 0.93, h - 0.06]], 18);
      B.add(g, mat('potTerracotta'), M(pos.x, pos.y, pos.z, 0, rng() * 6, 0));
      top = h - 0.055;
    } else if (t < 0.84) { // plastic
      h = R * rand(rng, 0.8, 1.05);
      const col = pick(rng, plastics);
      const g = latheM([[0.0, 0.0], [R * 0.74, 0.0], [R * 0.76, 0.01], [R * 0.98, h - 0.02], [R + 0.008, h - 0.018], [R + 0.008, h], [R - 0.004, h], [R * 0.95, h - 0.05]], 18);
      B.add(g, mat('potPlastic', { color: col }), M(pos.x, pos.y, pos.z));
      top = h - 0.045;
    } else if (t < 0.93) { // glazed ceramic
      h = R * rand(rng, 1.0, 1.3);
      const g = latheM([[0.0, 0.0], [R * 0.62, 0.0], [R * 0.66, 0.02], [R * 1.02, h * 0.45], [R * 1.0, h * 0.8], [R * 0.9, h - 0.01], [R * 0.92, h], [R * 0.84, h], [R * 0.82, h - 0.04]], 20);
      B.add(g, mat('potPlastic', { color: pick(rng, glazes) }), M(pos.x, pos.y, pos.z));
      top = h - 0.05; R *= 0.84;
    } else { // rectangular planter
      const w = R * 3.2, d = R * 1.2; h = R * 0.95;
      B.add(boxM(w, h, d), mat('potPlastic', { color: pick(rng, plastics) }), M(pos.x, pos.y + h / 2, pos.z, 0, rng() * 0.3 - 0.15, 0));
      B.add(boxM(w - 0.03, 0.01, d - 0.03), mat('soilPot'), M(pos.x, pos.y + h - 0.02, pos.z));
      const pr = (p) => plantRow(p, w, d, h - 0.02, rng);
      pr(pos);
      stats.pots++;
      return;
    }
    // soil disk
    B.add(new THREE.CircleGeometry(R * 0.94, 14).rotateX(-Math.PI / 2), mat('soilPot'), M(pos.x, pos.y + top, pos.z));
    plant(pos.clone().add(V3(0, top, 0)), R, rng);
    stats.pots++;
  }

  function plant(p, R, rng) {
    const t = rng();
    if (t < 0.32) leafy(p, R, rng, pick(rng, [F.shrub, fl.herb, F.camphor]), 1);
    else if (t < 0.46) smallTree(p, R, rng);
    else if (t < 0.62) { leafy(p, R, rng, F.shrub, 0.8); flowers(p, R, rng); }
    else if (t < 0.75) spiky(p, R, rng);
    else if (t < 0.85) ball(p, R, rng);
    else if (t < 0.95) dead(p, R, rng);
    else weeds(p, R, rng);
  }
  function leafy(p, R, rng, f, scale = 1) {
    const b = B.b(f.mat);
    const H = R * rand(rng, 1.2, 2.6) * scale;
    const N = Math.round(10 + R * 90 * scale);
    for (let k = 0; k < N; k++) {
      const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * R * 1.25;
      const y = H * (0.2 + 0.8 * rng()) * (1 - 0.5 * (rr / (R * 1.25)) ** 2);
      const c = p.clone().add(V3(Math.cos(a) * rr, y, Math.sin(a) * rr));
      const out = V3(Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6).normalize();
      const n = out.clone().add(randUnit(rng).multiplyScalar(0.6)).normalize();
      const s = rand(rng, 0.12, 0.22) * (0.6 + R * 2);
      card(b, c, n, randUnit(rng), s, s, f.span, f.span, out, 0.5);
    }
  }
  function smallTree(p, R, rng) {
    const H = rand(rng, 0.55, 1.15) * (0.6 + R * 2.2);
    const lean = randUnit(rng).multiplyScalar(0.12); lean.y = 0;
    const pts = [p.clone(), p.clone().add(V3(lean.x * 0.4, H * 0.45, lean.z * 0.4)), p.clone().add(V3(lean.x, H * 0.85, lean.z))];
    tube(B.b(mat('bark')), pts, [0.018 + R * 0.05, 0.012 + R * 0.03, 0.008], 5);
    const top = pts[2];
    const f = pick(rng, [F.camphor, F.oak, F.shrub]);
    const b = B.b(f.mat);
    const cr = rand(rng, 0.2, 0.36) * (0.7 + R * 1.5);
    for (let k = 0; k < 3; k++) {
      const d = randUnit(rng); d.y = Math.abs(d.y) * 0.5;
      tube(B.b(mat('bark')), [top.clone().add(V3(0, -H * 0.15, 0)), top.clone().addScaledVector(d, cr * 0.8)], [0.01, 0.005], 3);
    }
    const N = Math.round(30 + cr * 90);
    for (let k = 0; k < N; k++) {
      const u = randUnit(rng);
      const c = top.clone().add(V3(u.x * cr, u.y * cr * 0.75 + cr * 0.15, u.z * cr));
      const n = u.clone().add(randUnit(rng).multiplyScalar(0.5)).normalize();
      const s = rand(rng, 0.14, 0.24);
      card(b, c, n, randUnit(rng), s, s, f.span, f.span, u, 0.6);
    }
  }
  function flowers(p, R, rng) {
    const f = pick(rng, [fl.pink, fl.red, fl.white, fl.yellow]);
    const b = B.b(f.mat);
    const N = Math.round(6 + R * 50);
    for (let k = 0; k < N; k++) {
      const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * R * 1.1;
      const c = p.clone().add(V3(Math.cos(a) * rr, R * rand(rng, 1.0, 2.0), Math.sin(a) * rr));
      const n = V3(Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4).add(randUnit(rng).multiplyScalar(0.4)).normalize();
      const s = rand(rng, 0.06, 0.11);
      card(b, c, n, randUnit(rng), s, s, f.span, f.span, UP, 0.4);
    }
  }
  function spiky(p, R, rng) {
    const b = B.b(mat('hedge'));
    const N = Math.round(8 + R * 40);
    const tall = rng() < 0.5; // green onion / agapanthus vs aloe
    for (let k = 0; k < N; k++) {
      const a = rng() * Math.PI * 2, rr = rng() * R * 0.5;
      const base = p.clone().add(V3(Math.cos(a) * rr, 0, Math.sin(a) * rr));
      const L = (tall ? rand(rng, 0.35, 0.7) : rand(rng, 0.15, 0.32)) * (0.6 + R * 2);
      const out = tall ? 0.25 : 0.7;
      const d = V3(Math.cos(a) * out, 1, Math.sin(a) * out).normalize();
      const pts = [base, base.clone().addScaledVector(d, L * 0.5), base.clone().addScaledVector(d, L).add(V3(Math.cos(a) * L * 0.15, -L * (tall ? 0.05 : 0.15), Math.sin(a) * L * 0.15))];
      tube(b, pts, [tall ? 0.008 : 0.018, tall ? 0.006 : 0.012, 0.001], 3);
    }
  }
  function ball(p, R, rng) {
    const r0 = R * rand(rng, 1.0, 1.5);
    tube(B.b(mat('bark')), [p, p.clone().add(V3(0, r0 * 0.5, 0))], 0.012, 4);
    const g = new THREE.IcosahedronGeometry(1, 1);
    const pa = g.attributes.position, seed = rng() * 20;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), n = 0.8 + 0.3 * noise3(x * 2 + seed, y * 2, z * 2);
      pa.setXYZ(i, p.x + x * r0 * n, p.y + r0 * 0.9 + y * r0 * 0.85 * n, p.z + z * r0 * n);
    }
    g.computeVertexNormals();
    B.add(g, mat('hedge'));
    const b = B.b(F.shrub.mat);
    for (let k = 0; k < 40 + r0 * 160; k++) {
      const u = randUnit(rng);
      const c = p.clone().add(V3(u.x * r0 * 1.0, r0 * 0.9 + u.y * r0 * 0.9, u.z * r0 * 1.0));
      const s = rand(rng, 0.1, 0.18);
      card(b, c, u.clone().add(randUnit(rng).multiplyScalar(0.5)).normalize(), randUnit(rng), s, s, F.shrub.span, F.shrub.span, u, 0.6);
    }
  }
  function dead(p, R, rng) {
    const bb = B.b(mat('bark'));
    const N = 3 + Math.floor(rng() * 5);
    for (let k = 0; k < N; k++) {
      const d = randUnit(rng); d.y = 1.5 + rng(); d.normalize();
      const L = rand(rng, 0.2, 0.6) * (0.6 + R * 2);
      const a = p.clone().add(V3(rand(rng, -R, R) * 0.3, 0, rand(rng, -R, R) * 0.3));
      const m = a.clone().addScaledVector(d, L * 0.5).add(randUnit(rng).multiplyScalar(0.03));
      tube(bb, [a, m, m.clone().addScaledVector(d, L * 0.5).add(V3(0, -L * 0.1, 0))], [0.006, 0.004, 0.002], 3);
    }
    const b = B.b(fl.dead.mat);
    for (let k = 0; k < 4 + R * 20; k++) {
      const c = p.clone().add(V3(rand(rng, -R, R), rand(rng, 0.01, 0.25), rand(rng, -R, R)));
      const s = rand(rng, 0.08, 0.15);
      card(b, c, V3(rand(rng, -0.5, 0.5), 1, rand(rng, -0.5, 0.5)).normalize(), randUnit(rng), s, s, fl.dead.span, fl.dead.span);
    }
  }
  function weeds(p, R, rng) {
    const b = B.b(fl.herb.mat);
    for (let k = 0; k < 6 + R * 25; k++) {
      const c = p.clone().add(V3(rand(rng, -R, R) * 0.7, rand(rng, 0.02, 0.12), rand(rng, -R, R) * 0.7));
      const s = rand(rng, 0.06, 0.12);
      card(b, c, randUnit(rng).add(V3(0, 1, 0)).normalize(), randUnit(rng), s, s, fl.herb.span, fl.herb.span, UP, 0.5);
    }
  }
  function plantRow(pos, w, d, h, rng) {
    const n = Math.max(2, Math.round(w / 0.18));
    const kind = rng();
    for (let k = 0; k < n; k++) {
      const p = pos.clone().add(V3((k / (n - 1) - 0.5) * (w - 0.12), h, rand(rng, -0.03, 0.03)));
      if (kind < 0.5) flowers(p, 0.08, rng), leafy(p, 0.08, rng, F.shrub, 0.7);
      else leafy(p, 0.09, rng, fl.herb, 1);
    }
  }
  function styroBox(lot, spot, baseY, rng, outside) {
    const w = 0.56, d = outside ? 0.34 : 0.36, h = 0.24;
    const rot = rand(rng, -0.08, 0.08);
    const pos = lot.toWorld(spot.x, baseY, outside ? env.layout.CHANNEL_W / 2 : spot.z);
    const Mtx = M(pos.x, pos.y, pos.z, 0, lot.rotY + rot, 0);
    B.add(boxM(w, h, d).translate(0, h / 2, 0), mat('plasticWhite'), Mtx);
    B.add(boxM(w - 0.05, 0.01, d - 0.05).translate(0, h - 0.03, 0), mat('soilPot'), Mtx);
    const b = B.b(mat('hedge'));
    const lettuce = rng() < 0.5;
    for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
      const lp = V3((i / 5 - 0.5) * (w - 0.12), h - 0.03, (j - 0.5) * (d - 0.14)).applyMatrix4(Mtx);
      if (lettuce) leafy(lp, 0.06, rng, fl.herb, 0.8);
      else for (let k = 0; k < 4; k++) {
        const L = rand(rng, 0.25, 0.45);
        const dd = V3(rand(rng, -0.12, 0.12), 1, rand(rng, -0.12, 0.12)).normalize();
        tube(b, [lp, lp.clone().addScaledVector(dd, L * 0.6), lp.clone().addScaledVector(dd, L).add(V3(0.03, -0.03, 0))], [0.006, 0.005, 0.001], 3);
      }
    }
    if (outside) env.colliders.push({ kind: 'circle', x: pos.x, z: pos.z, r: 0.32 });
    stats.pots++;
  }
  function rack(lot, spot, baseY, rng) {
    const w = rand(rng, 0.6, 0.9), d = 0.3;
    const pos = lot.toWorld(spot.x, baseY, spot.z - 0.05);
    const Mtx = M(pos.x, pos.y, pos.z, 0, lot.rotY, 0);
    const mm = rng() < 0.5 ? mat('metalPaintedWhite') : mat('metalPaintedDark');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add(cylM(0.01, 0.01, 0.75, 5).translate(sx * w / 2, 0.375, sz * d / 2), mm, Mtx);
    for (const [y, dz] of [[0.3, 0.06], [0.7, -0.06]]) {
      B.add(boxM(w, 0.02, d - 0.04).translate(0, y, 0), mm, Mtx);
      const n = Math.max(2, Math.floor(w / 0.22));
      for (let k = 0; k < n; k++) {
        const p = V3((k / (n - 1) - 0.5) * (w - 0.16), y + 0.01, dz * 0).applyMatrix4(Mtx);
        pot(p, rand(rng, 0.07, 0.1), rng);
      }
    }
  }
}
