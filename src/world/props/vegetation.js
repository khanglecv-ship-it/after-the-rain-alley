// Trees (Japanese black pine with cloud-pruned pads, dense broadleaf evergreens), shrubs and hedges.
// Branches are procedural tubes; foliage is alpha-tested cards merged per material with normals bent
// toward the crown surface for soft, volumetric shading.
import * as THREE from 'three';
import { V3, UP, M, frameFromDir, tube, card, randUnit, fbm3, noise3, makeRng, rand, pick } from './util.js';
import { makeLeafSprite } from './signs.js';

const _sprites = {}, _masks = {};
/** Irregular cluster silhouette (white = keep) so a card's outline never shows its square edges. */
function clusterMask(kind) {
  if (_masks[kind]) return _masks[kind];
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  const rng = makeRng(kind === 'needle' ? 91 : kind === 'small' ? 92 : 93);
  g.fillStyle = '#fff';
  const n = kind === 'needle' ? 26 : 18;
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * S * (kind === 'needle' ? 0.27 : 0.25);
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
    const rad = S * (kind === 'needle' ? rand(rng, 0.06, 0.13) : rand(rng, 0.08, 0.16));
    g.beginPath();
    if (kind === 'needle') { // spiky tufts
      for (let k = 0; k <= 22; k++) { const aa = (k / 22) * Math.PI * 2, rr = rad * (k % 2 ? 0.45 : 1.25); g.lineTo(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr); }
    } else g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  _masks[kind] = t;
  return t;
}
/** Foliage material for cards. If the texture library supplies a map for the key we keep it (leaf detail,
 *  normals, roughness) and add our own silhouette alphaMap spanning exactly one tile per card; otherwise
 *  we fall back to a canvas leaf-cluster sprite. Returns { mat, span } (uv extent of one card). */
export function foliageMat(env, key, opts = {}, sprite = 'broad') {
  const cacheKey = key + JSON.stringify(opts) + sprite;
  env._fol ??= new Map();
  if (env._fol.has(cacheKey)) return env._fol.get(cacheKey);
  const base = env.getMat(key, opts);
  let res;
  const tex = base.map;
  const m = base.clone();
  m.name = key;
  m.side = THREE.DoubleSide; m.transparent = false; m.alphaTest = 0.5;
  if (tex && !env.forceOwnFoliage) {
    const rep = tex.repeat.x || 1;
    const mask = clusterMask(sprite).clone();
    mask.repeat.set(rep, tex.repeat.y || rep);
    mask.needsUpdate = true;
    m.alphaMap = mask;
    res = { mat: m, span: 1 / rep };
    if (sprite === 'needle') { m.roughnessMap = null; m.roughness = 0.9; }
  } else {
    _sprites[sprite] ??= makeLeafSprite(sprite === 'needle' ? 'needle' : sprite, sprite === 'needle' ? 11 : sprite === 'small' ? 23 : 7);
    m.map = _sprites[sprite];
    m.alphaMap = null; m.normalMap = null; m.roughnessMap = null; m.aoMap = null;
    res = { mat: m, span: 1 };
  }
  m.needsUpdate = true;
  env._fol.set(cacheKey, res);
  return res;
}

export function buildVegetation(env) {
  const { layout, B, mat } = env;
  const F = {
    camphor: foliageMat(env, 'leaves', { color: 0x56722f }),
    oak: foliageMat(env, 'leaves', { color: 0x34502a }),
    shrub: foliageMat(env, 'leaves', { color: 0x3a5a2c }, 'small'),
    photinia: foliageMat(env, 'leaves', { color: 0x8a3a26 }, 'small'),
    pine: foliageMat(env, 'pineNeedles', {}, 'needle'),
  };
  env.foliage = F;
  const stats = { cards: 0, trees: 0, shrubs: 0, hedges: 0 };
  const lotById = new Map(layout.lots.map(l => [l.id, l]));

  for (const tr of layout.infra.trees) {
    const lot = lotById.get(tr.lotId);
    if (tr.kind === 'pine') pineTree(env, tr, lot, F, stats);
    else broadTree(env, tr, lot, F, stats);
    stats.trees++;
  }
  // shrubs in front yards and garden lots
  for (const lot of layout.lots) {
    if (lot.cap) continue;
    const rng = makeRng(lot.seed + 55);
    const tree = layout.infra.trees.find(t => t.lotId === lot.id);
    const treeLocal = tree ? tree.pos.clone().applyMatrix4(lot.matrix.clone().invert()) : null;
    const spots = [];
    const free = (x, z, rad) => {
      if (Math.abs(x - lot.gate.x) < lot.gate.width / 2 + rad + 0.35) return false;
      if (Math.abs(x) > lot.frontage / 2 - rad - 0.15) return false;
      if (treeLocal && Math.hypot(x - treeLocal.x, z - treeLocal.z) < rad + 0.7) return false;
      for (const p of lot.pots) if (!p.outside && Math.hypot(x - p.x, z - p.z) < rad + 0.35) return false;
      for (const s of spots) if (Math.hypot(x - s.x, z - s.z) < rad + s.rad + 0.05) return false;
      return true;
    };
    let n = 0, zMin = -0.5, zMax;
    if (lot.type === 'house' && lot.setback >= 1.4) { n = 1 + Math.floor(rng() * 3); zMax = lot.setback - 0.45; }
    else if (lot.type === 'apartment') { n = 1 + Math.floor(rng() * 2); zMax = lot.setback - 0.5; }
    else if (lot.type === 'garden') { n = 3 + Math.floor(rng() * 3); zMax = 5.5; }
    for (let k = 0, tries = 0; k < n && tries < 40; tries++) {
      let kind = pick(rng, ['azalea', 'azalea', 'camellia', 'camellia', 'boxwood', 'maki']);
      if (kind === 'maki' && spots.some(s => s.kind === 'maki')) kind = 'camellia';
      const rad = { azalea: rand(rng, 0.45, 0.7), boxwood: rand(rng, 0.35, 0.5), camellia: rand(rng, 0.5, 0.8), maki: 0.45 }[kind];
      const x = rand(rng, -lot.frontage / 2 + 0.5, lot.frontage / 2 - 0.5);
      const z = -rand(rng, Math.max(0.45, rad + 0.15), Math.max(0.6, zMax - rad));
      if (!free(x, z, rad)) continue;
      spots.push({ x, z, rad, kind });
      shrub(env, lot.toWorld(x, layout.LOT_GROUND_Y, z), kind, rad, F, rng, stats);
      k++;
    }
  }
  // hedges
  for (const lot of layout.lots) if (lot.frontType === 'hedge') hedge(env, lot, F, stats);
  wallSpill(env, stats);
  return stats;
}

// ------------------------------------------------------------------ helpers
function treeFrame(layout, tr, lot) {
  const Zr = new THREE.Vector3(Math.sin(lot.rotY), 0, Math.cos(lot.rotY));
  const Fr = frameFromDir(tr.pos, Zr);
  const inv = lot.matrix.clone().invert();
  const lp = tr.pos.clone().applyMatrix4(inv);
  return { Fr, zPL: -lp.z, xLot: lp.x, lotZ: lp.z };
}

// ------------------------------------------------------------------ broadleaf
function broadTree(env, tr, lot, F, stats) {
  const { B, mat, layout } = env;
  const rng = makeRng(lot.seed * 3 + 17);
  const S = tr.scale;
  const { Fr, zPL, xLot } = treeFrame(layout, tr, lot);
  const garden = lot.type === 'garden';
  const H = (garden ? 8.6 : 7.4) * S;
  const facadeZ = lot.type === 'house' ? -(lot.setback - (-tr.pos.clone().applyMatrix4(lot.matrix.clone().invert()).z)) + 0.9 : -9;
  const C = V3(rand(rng, -0.3, 0.3), H * 0.6, 1.5 * S + 0.3);
  const Rr = V3(3.2 * S, 2.45 * S, 3.4 * S);
  const seed = rng() * 100;
  const envq = (p) => {
    const q = ((p.x - C.x) / Rr.x) ** 2 + ((p.y - C.y) / Rr.y) ** 2 + ((p.z - C.z) / Rr.z) ** 2;
    const lump = 1 + 0.5 * (fbm3(p.x * 0.45 + seed, p.y * 0.45, p.z * 0.45) - 0.5);
    return q / (lump * lump);
  };
  const minY = (p) => (p.z > zPL - 0.35 ? 3.1 : (p.z > zPL - 1.2 ? 2.4 : 1.6));
  const bark = B.b(mat('bark'));
  const W = (p) => Fr.p(p.x, p.y, p.z);
  const mainF = rng() < 0.6 ? F.camphor : F.oak, altF = mainF === F.camphor ? F.oak : F.camphor;
  const clusters = [];

  // trunk with root flare
  const h0 = rand(rng, 1.9, 2.5) * S;
  const trunk = [];
  for (let k = 0; k <= 8; k++) {
    const t = k / 8;
    trunk.push(V3(Math.sin(t * 2.1 + seed) * 0.08 * S, t * h0, t * t * 0.45 * S));
  }
  const r0 = 0.19 * S;
  tube(bark, trunk.map(W), (t) => r0 * (1 + 0.55 * Math.exp(-t * 14)) * (1 - 0.25 * t), 10);
  // a few surface roots
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7 + rng();
    tube(bark, [V3(0, 0.25, 0), V3(Math.cos(a) * 0.35, 0.04, Math.sin(a) * 0.35), V3(Math.cos(a) * 0.6, -0.04, Math.sin(a) * 0.6)].map(W), [0.07 * S, 0.05 * S, 0.02], 5);
  }

  const tmp = new THREE.Vector3();
  const grow = (p0, dir, len, r, depth) => {
    const segL = [0.5, 0.42, 0.34, 0.28][depth];
    const n = Math.max(2, Math.ceil(len / segL));
    const pts = [p0.clone()], radii = [r];
    const d = dir.clone();
    let p = p0.clone();
    for (let i = 1; i <= n; i++) {
      const out = tmp.copy(p).sub(C).normalize();
      d.addScaledVector(randUnit(rng), [0.18, 0.28, 0.35, 0.4][depth]).addScaledVector(out, [0.12, 0.18, 0.2, 0.15][depth]).addScaledVector(UP, 0.06).normalize();
      if (p.y < minY(p) + 0.6) { d.y += 0.35; d.normalize(); }
      if (p.z < facadeZ + 0.3) { d.z += 0.4; d.normalize(); }
      p = p.clone().addScaledVector(d, len / n);
      pts.push(p); radii.push(r * (1 - 0.5 * i / n));
      if (depth >= 1 && envq(p) > 1.0) break;
    }
    const rs = r > 0.09 ? 8 : r > 0.04 ? 6 : r > 0.016 ? 4 : 3;
    tube(bark, pts.map(W), radii, rs);
    const last = pts.length - 1;
    if (depth < 3) {
      const nc = Math.max(1, Math.min(6, Math.round(len / [0.75, 0.6, 0.45][depth])));
      for (let c = 0; c < nc; c++) {
        const f = 0.25 + 0.75 * (c + 0.2 + rng() * 0.6) / nc;
        const idx = Math.min(last, Math.max(1, Math.round(f * last)));
        const pd = pts[idx].clone().sub(pts[idx - 1]).normalize();
        const axis = randUnit(rng).cross(pd).normalize();
        const cd = pd.clone().applyAxisAngle(axis, rand(rng, 0.45, 1.0));
        grow(pts[idx], cd, len * rand(rng, 0.5, 0.75) * (1 - f * 0.25), Math.max(0.006, radii[idx] * rand(rng, 0.55, 0.72)), depth + 1);
      }
      if (depth >= 2) clusters.push(pts[last]);
    } else {
      clusters.push(pts[last]);
      if (last > 2) clusters.push(pts[Math.floor(last / 2)]);
    }
  };
  const top = trunk[trunk.length - 1];
  const nLead = 4 + (rng() < 0.4 ? 1 : 0);
  for (let k = 0; k < nLead; k++) {
    const az = (k / nLead) * Math.PI * 2 + rand(rng, -0.4, 0.4);
    const el = rand(rng, 0.45, 0.85);
    const d = V3(Math.cos(az) * Math.sin(el), Math.cos(el), Math.sin(az) * Math.sin(el) + 0.35).normalize();
    grow(top, d, rand(rng, 2.6, 3.4) * S, r0 * 0.62, 0);
  }
  // central leader
  grow(top, V3(0, 1, 0.15).normalize(), H * 0.55, r0 * 0.6, 1);

  // foliage cards
  const bm = B.b(mainF.mat), ba = B.b(altF.mat);
  const leafCard = (p, sizeMul = 1) => {
    const radial = p.clone().sub(C); radial.y *= 1.4; radial.normalize();
    const n = radial.clone().multiplyScalar(0.75).add(randUnit(rng).multiplyScalar(0.65)).normalize();
    const sz = rand(rng, 0.55, 0.9) * Math.sqrt(S) * sizeMul;
    // clumps of the secondary colour (light/dark patches in the crown)
    const patch = fbm3(p.x * 0.6 + seed, p.y * 0.6, p.z * 0.6) > 0.58;
    const fm = (patch ? rng() < 0.75 : rng() < 0.12) ? altF : mainF;
    const wp = W(p), wn = Fr.d(n.x, n.y, n.z), wr = Fr.d(radial.x, radial.y, radial.z);
    card(fm === mainF ? bm : ba, wp, wn, randUnit(rng), sz, sz, fm.span, fm.span, wr, 0.62);
    stats.cards++;
  };
  const ok = (p) => envq(p) <= 1.15 && p.y >= minY(p) && p.z >= facadeZ;
  for (const cpos of clusters) {
    const nC = Math.round(rand(rng, 14, 22));
    for (let k = 0; k < nC; k++) {
      const p = cpos.clone().add(randUnit(rng).multiplyScalar(Math.cbrt(rng()) * 0.7 * S));
      if (ok(p)) leafCard(p);
    }
  }
  // shell fill: dense outer foliage layer wherever a twig is near, so the silhouette reads as a full crown
  const nShell = Math.round(2600 * S * S);
  const cl2 = clusters.map(c => c.clone());
  for (let k = 0; k < nShell; k++) {
    const u = randUnit(rng);
    if (u.y < -0.75) continue;
    const lump = 1 + 0.5 * (fbm3((C.x + u.x * Rr.x) * 0.45 + seed, (C.y + u.y * Rr.y) * 0.45, (C.z + u.z * Rr.z) * 0.45) - 0.5);
    const depth = rand(rng, 0.72, 1.02) * lump;
    const p = V3(C.x + u.x * Rr.x * depth, C.y + u.y * Rr.y * depth, C.z + u.z * Rr.z * depth);
    if (!ok(p)) continue;
    let near = false;
    for (let i = 0; i < cl2.length; i++) if (cl2[i].distanceToSquared(p) < 1.1 * 1.1) { near = true; break; }
    if (near) leafCard(p);
  }
}

// ------------------------------------------------------------------ black pine (見越しの松)
function pineTree(env, tr, lot, F, stats) {
  const { B, mat, layout } = env;
  const rng = makeRng(lot.seed * 5 + 3);
  const S = tr.scale;
  const { Fr, zPL } = treeFrame(layout, tr, lot);
  const garden = lot.type === 'garden';
  const minY = (p) => (p.z > zPL - 0.35 ? 3.05 : (p.z > zPL - 1.0 ? 2.3 : 1.2));
  const bark = B.b(mat('barkPine'));
  const W = (p) => Fr.p(p.x, p.y, p.z);
  const nb = B.b(F.pine.mat);
  const span = F.pine.span;
  const phi = rng() * 6.28;
  const lat = rng() < 0.5 ? -1 : 1;

  // twisting, leaning trunk that arcs over the wall toward the road
  const Lt = (garden ? 6.4 : 5.2) * S;
  const nT = 18;
  const trunk = [V3(0, 0, 0)];
  const d = V3(lat * 0.12, 1, 0.12).normalize();
  for (let i = 1; i <= nT; i++) {
    const t = i / nT;
    d.addScaledVector(V3(0, 0, 1), 0.055 + 0.07 * t)
      .addScaledVector(V3(1, 0, 0), Math.sin(i * 0.75 + phi) * 0.13)
      .addScaledVector(UP, t < 0.35 ? 0.05 : -0.03).normalize();
    if (d.y < 0.22) { d.y = 0.22; d.normalize(); }
    const p = trunk[i - 1].clone().addScaledVector(d, Lt / nT);
    if (p.y < minY(p) + 0.4) p.y = minY(p) + 0.4;
    trunk.push(p);
  }
  const r0 = 0.17 * S;
  const trunkR = (t) => r0 * (1 + 0.45 * Math.exp(-t * 16)) * (1 - 0.68 * t);
  tube(bark, trunk.map(W), trunkR, 10);
  // secondary trunk / big limb on some pines
  const pads = [];
  const branch = (p0, dir, len, r, padScale) => {
    const n = 5;
    const pts = [p0.clone()];
    const bd = dir.clone();
    for (let i = 1; i <= n; i++) {
      bd.addScaledVector(randUnit(rng), 0.34); bd.y = bd.y * 0.7 + 0.035; bd.normalize();
      pts.push(pts[i - 1].clone().addScaledVector(bd, len / n));
    }
    // keep pads over the alley high enough: lift the branch smoothly
    const end = pts[n];
    const padRy = (0.3 + 0.1 * rng()) * Math.sqrt(S) * padScale;
    const need = minY(end) + padRy * 0.4 + 0.15;
    if (end.y < need) for (let i = 1; i <= n; i++) pts[i].y += (need - end.y) * (i / n) ** 1.3;
    tube(bark, pts.map(W), (t) => r * (1 - 0.65 * t), r > 0.04 ? 6 : 4);
    // sub-twigs fanning into the pad
    const pc = pts[n].clone().add(V3(0, 0.12, 0));
    const pr = (0.4 + 0.22 * len) * padScale * Math.sqrt(S);
    for (let k = 0; k < 4; k++) {
      const a = rng() * Math.PI * 2;
      const tip = pc.clone().add(V3(Math.cos(a) * pr * 0.6, 0.03, Math.sin(a) * pr * 0.6));
      tube(bark, [pts[n - 1], pts[n], tip].map(W), [r * 0.4, r * 0.3, 0.008], 3);
    }
    pads.push({ c: pc, rx: pr * rand(rng, 1.0, 1.25), rz: pr * rand(rng, 0.8, 1.0), ry: padRy, yaw: Math.atan2(bd.x, bd.z) });
    // secondary side shoot with its own smaller pad, a little lower (tiered look)
    if (len > 0.9 * S && padScale > 0.6 && rng() < 0.75) {
      const i0 = 2 + Math.floor(rng() * (n - 2));
      const side = new THREE.Vector3().crossVectors(UP, bd).normalize().multiplyScalar(rng() < 0.5 ? -1 : 1);
      const sd = side.clone().add(bd.clone().multiplyScalar(0.6)).add(V3(0, rand(rng, -0.25, 0.05), 0)).normalize();
      const sl = len * rand(rng, 0.35, 0.55);
      const sp = [pts[i0], pts[i0].clone().addScaledVector(sd, sl * 0.5).add(V3(0, 0.04, 0)), pts[i0].clone().addScaledVector(sd, sl)];
      const sEnd = sp[2];
      const sRy = padRy * 0.8, sNeed = minY(sEnd) + sRy * 0.4 + 0.15;
      if (sEnd.y < sNeed) { sp[1].y += (sNeed - sEnd.y) * 0.5; sp[2].y = sNeed; }
      tube(bark, sp.map(W), [r * 0.55, r * 0.4, r * 0.25], 4);
      const spr = pr * rand(rng, 0.55, 0.75);
      pads.push({ c: sp[2].clone().add(V3(0, 0.08, 0)), rx: spr * 1.15, rz: spr * 0.9, ry: sRy, yaw: Math.atan2(sd.x, sd.z) });
    }
  };
  // branches along the upper 70% of the trunk
  let az = rng() * Math.PI * 2;
  for (let i = Math.floor(nT * 0.28); i <= nT; i++) {
    const t = i / nT;
    const nb2 = i === nT ? 3 : (rng() < 0.85 ? (rng() < 0.3 ? 2 : 1) : 0);
    for (let k = 0; k < nb2; k++) {
      az += 2.39996;
      const dir = V3(Math.cos(az), rand(rng, -0.15, 0.45), Math.sin(az));
      if (dir.z < -0.45) dir.z *= 0.4;         // few branches back toward the house
      dir.z += 0.25; dir.normalize();
      const len = (0.9 + 1.4 * (1 - t)) * S * rand(rng, 0.75, 1.15);
      branch(trunk[i], dir, len, Math.max(0.025, trunkR(t) * 0.45), i === nT ? 1.1 : 1.0);
    }
  }
  // apex pad on the trunk tip
  pads.push({ c: trunk[nT].clone().add(V3(0, 0.25 * S, 0)), rx: 1.05 * S, rz: 0.9 * S, ry: 0.42 * Math.sqrt(S), yaw: 0 });

  // needle cards per pad: flat-bottomed, domed clouds around a dark solid core
  const coreB = B.b(pineCoreMat(env));
  for (const pd of pads) {
    const cy = Math.cos(pd.yaw), sy = Math.sin(pd.yaw);
    {
      const g = _ico.clone(), pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
        const n = 0.72 + 0.5 * noise3(x * 2.6 + pd.c.x * 3, y * 2.6, z * 2.6 + pd.c.z * 3) + 0.12 * noise3(x * 7 + pd.c.z, y * 7, z * 7);
        const lx = x * pd.rx * 0.78 * n, lz = z * pd.rz * 0.78 * n;
        const ly = Math.max(y * pd.ry * 0.72 * n, -pd.ry * 0.22) + pd.ry * 0.1;
        const w = W(pd.c.clone().add(V3(lx * cy + lz * sy, ly, -lx * sy + lz * cy)));
        pa.setXYZ(i, w.x, w.y, w.z);
      }
      // meter UVs from world position (planar, top-down + a bit of height)
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pa.getX(i) + pa.getY(i) * 0.5, pa.getZ(i) + pa.getY(i) * 0.5);
      g.computeVertexNormals();
      coreB.addGeometry(g);
    }
    const N = Math.max(70, Math.min(800, Math.round(520 * pd.rx * pd.rz)));
    for (let k = 0; k < N; k++) {
      const rr = Math.sqrt(rng()), a = rng() * Math.PI * 2;
      const u = Math.cos(a) * rr, v = Math.sin(a) * rr;
      const dome = Math.sqrt(Math.max(0, 1 - rr * rr));
      const lumpy = 0.75 + 0.5 * noise3(u * 2.3 + pd.c.x, v * 2.3, pd.c.z);
      const yTop = pd.ry * dome * lumpy, yBot = -pd.ry * 0.42 * dome;
      const y = yBot + (yTop - yBot) * Math.pow(rng(), 0.55);
      const lx = u * pd.rx, lz = v * pd.rz;
      const p = pd.c.clone().add(V3(lx * cy + lz * sy, y, -lx * sy + lz * cy));
      if (p.y < minY(p) - 0.05) continue;
      const en = V3((p.x - pd.c.x) / (pd.rx * pd.rx), (p.y - pd.c.y) / (pd.ry * pd.ry) * 0.6, (p.z - pd.c.z) / (pd.rz * pd.rz)).normalize();
      const n = en.clone().multiplyScalar(0.6).add(V3(0, y > 0 ? 0.6 : -0.05, 0)).add(randUnit(rng).multiplyScalar(0.45)).normalize();
      const sz = rand(rng, 0.34, 0.52) * Math.sqrt(S);
      card(nb, W(p), Fr.d(n.x, n.y, n.z), randUnit(rng), sz, sz * rand(rng, 0.8, 1.05), span, span, Fr.d(en.x, en.y, en.z), 0.55);
      stats.cards++;
    }
  }
}

/** Opaque dark needle mass for pine pad cores: pineNeedles look without alpha cut-out. */
function pineCoreMat(env) {
  if (env._pineCore) return env._pineCore;
  const m = env.getMat('pineNeedles').clone();
  m.name = 'pineNeedles';
  m.alphaTest = 0; m.alphaMap = null; m.transparent = false; m.side = THREE.FrontSide;
  if (!m.map) m.color = new THREE.Color(0x1f2d1a);
  else m.color = new THREE.Color(0.55, 0.62, 0.52);
  m.roughnessMap = null; m.roughness = 1; m.metalness = 0;
  m.needsUpdate = true;
  env._pineCore = m;
  return m;
}

// ------------------------------------------------------------------ shrubs
const _ico = new THREE.IcosahedronGeometry(1, 2);
function shrub(env, pos, kind, rad, F, rng, stats) {
  const { B, mat } = env;
  const core = B.b(mat('hedge'));
  const fol = kind === 'camellia' ? F.oak : F.shrub;
  const fb = B.b(fol.mat);
  const blobs = [];
  if (kind === 'azalea') blobs.push({ c: V3(0, rad * 0.55, 0), r: V3(rad, rad * 0.62, rad * 0.9) });
  else if (kind === 'boxwood') blobs.push({ c: V3(0, rad * 1.6, 0), r: V3(rad, rad * 1.7, rad) });
  else if (kind === 'camellia') {
    blobs.push({ c: V3(0, 1.05, 0), r: V3(rad, 0.95, rad * 0.9) });
    blobs.push({ c: V3(rad * 0.25, 1.75, 0.1), r: V3(rad * 0.75, 0.6, rad * 0.7) });
  } else { // maki: clipped tiers on a thin trunk
    const h = rand(rng, 2.0, 2.8);
    tube(B.b(mat('bark')), [V3(0, 0, 0), V3(0.05, h * 0.5, 0), V3(0, h, 0.02)].map(p => p.add(pos)), [0.05, 0.035, 0.02], 5);
    for (let k = 0; k < 3; k++) blobs.push({ c: V3(rand(rng, -0.08, 0.08), 0.75 + k * (h - 0.6) / 2.2, rand(rng, -0.08, 0.08)), r: V3(0.42 - k * 0.07, 0.3, 0.42 - k * 0.07) });
  }
  const seed = rng() * 50;
  for (const bl of blobs) {
    const g = _ico.clone();
    const pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      const n = 0.82 + 0.36 * noise3(x * 1.8 + seed, y * 1.8, z * 1.8);
      let py = bl.c.y + y * bl.r.y * n;
      py = Math.max(py, 0.02);
      pa.setXYZ(i, pos.x + bl.c.x + x * bl.r.x * n, pos.y + py, pos.z + bl.c.z + z * bl.r.z * n);
    }
    g.computeVertexNormals();
    core.addGeometry(g);
    // cards on the surface
    const area = 4 * Math.PI * ((bl.r.x * bl.r.y + bl.r.y * bl.r.z + bl.r.x * bl.r.z) / 3);
    const N = Math.max(40, Math.min(420, Math.round(area * 62)));
    for (let k = 0; k < N; k++) {
      const u = randUnit(rng);
      if (u.y < -0.6) continue;
      const n0 = 0.82 + 0.36 * noise3(u.x * 1.8 + seed, u.y * 1.8, u.z * 1.8) + rand(rng, 0.02, 0.12);
      const p = V3(pos.x + bl.c.x + u.x * bl.r.x * n0, pos.y + Math.max(0.05, bl.c.y + u.y * bl.r.y * n0), pos.z + bl.c.z + u.z * bl.r.z * n0);
      const nn = u.clone().add(randUnit(rng).multiplyScalar(0.5)).normalize();
      const sz = rand(rng, 0.2, 0.34);
      card(fb, p, nn, randUnit(rng), sz, sz, fol.span, fol.span, u, 0.6);
      stats.cards++;
    }
  }
  stats.shrubs++;
}

// ------------------------------------------------------------------ hedges
function hedge(env, lot, F, stats) {
  const { B, mat, layout } = env;
  const rng = makeRng(lot.seed + 909);
  const fol = (lot.seed % 3 === 0) ? F.photinia : F.shrub;
  const fol2 = F.shrub;
  const core = B.b(mat('hedge'));
  const top0 = rand(rng, 1.55, 1.75);
  const zf = -0.03, zb = -rand(rng, 0.65, 0.8), y0 = 0.31, yb = layout.LOT_GROUND_Y; // sits on the arch module's 0.3 m block base
  const segs = [];
  const gx0 = lot.gate.x - lot.gate.width / 2, gx1 = lot.gate.x + lot.gate.width / 2;
  const x0 = -lot.frontage / 2 + 0.05, x1 = lot.frontage / 2 - 0.05;
  if (gx0 - 0.3 - x0 > 0.35) segs.push([x0, gx0 - 0.32]);   // leave the gateposts (0.3 m) clear
  if (x1 - gx1 - 0.3 > 0.35) segs.push([gx1 + 0.32, x1]);
  // cross-section profile (z, y) going over the top from front to back
  const prof = (top) => [[zf, y0], [zf + 0.04, y0 + 0.3], [zf + 0.05, top - 0.3], [zf - 0.01, top - 0.06], [(zf + zb) / 2, top], [zb + 0.06, top - 0.06], [zb - 0.02, top - 0.3], [zb, yb]];
  const seed = rng() * 100;
  for (const [a, b] of segs) {
    const n = Math.max(3, Math.ceil((b - a) / 0.14));
    const rings = [];
    for (let i = 0; i <= n; i++) {
      const x = a + (b - a) * (i / n);
      const endT = Math.min(x - a, b - x);
      const taper = Math.min(1, endT / 0.22);
      const top = top0 + 0.08 * (noise3(x * 0.7 + seed, 0, 0) - 0.5) * 2;
      const P = prof(top);
      const cz = (zf + zb) / 2, cy = (y0 + top) / 2;
      rings.push(P.map(([z, y], j) => {
        const nz = noise3(x * 3.1 + seed, j * 0.7, 1.3) - 0.5;
        const k = (0.55 + 0.45 * taper);
        const zz = cz + (z - cz) * k + nz * 0.07, yy = j === 0 || j === P.length - 1 ? y : cy + (y - cy) * (0.75 + 0.25 * taper) + nz * 0.05;
        return lot.toWorld(x, yy, zz);
      }));
    }
    // loft
    const base = core.count;
    for (const ring of rings) for (const p of ring) core.v(p.x, p.y, p.z, 0, 1, 0, p.x, p.y);
    const m = rings[0].length;
    for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) {
      const q = base + i * m + j;
      core.t(q, q + m, q + 1); core.t(q + 1, q + m, q + m + 1);
    }
    // end caps
    for (const [ri, flip] of [[0, false], [n, true]]) {
      const c = rings[ri].reduce((s, p) => s.add(p), V3()).multiplyScalar(1 / m);
      const ci = core.v(c.x, c.y, c.z, 0, 1, 0, 0, 0);
      for (let j = 0; j < m - 1; j++) { const q = base + ri * m + j; flip ? core.t(ci, q + 1, q) : core.t(ci, q, q + 1); }
    }
    // normals: compute later for whole builder chunk -> do it locally now
    fixNormals(core, base);
    // leaf cards
    const len = b - a;
    const N = Math.round(len * 95);
    const fb = B.b(fol.mat), fb2 = B.b(fol2.mat);
    for (let k = 0; k < N; k++) {
      const x = a + rng() * len;
      const top = top0 + 0.08 * (noise3(x * 0.7 + seed, 0, 0) - 0.5) * 2;
      const t = rng();
      let z, y, nz, ny;
      if (t < 0.42) { z = zf + 0.06; y = y0 + 0.04 + rng() * (top - y0 - 0.1); nz = 1; ny = 0.15; }
      else if (t < 0.72) { z = zb + rng() * (zf - zb); y = top + 0.02; nz = 0.1; ny = 1; }
      else { z = zb - 0.04; y = y0 + 0.4 + rng() * (top - y0 - 0.45); nz = -1; ny = 0.15; }
      const p = lot.toWorld(x, y + rand(rng, -0.03, 0.06), z + nz * rand(rng, 0.0, 0.07));
      const nrm = lot.toWorld(0, 0, 0).negate().add(lot.toWorld(rand(rng, -0.4, 0.4), ny + rand(rng, -0.3, 0.3), nz)).normalize();
      const sn = lot.toWorld(0, 0, 0).negate().add(lot.toWorld(0, ny, nz)).normalize();
      const sz = rand(rng, 0.2, 0.32);
      const useTop = fol === F.photinia && (t > 0.42 && t < 0.72 || rng() < 0.3);
      const f = useTop ? fol : fol2;
      card(f === fol ? fb : fb2, p, nrm, randUnit(rng), sz, sz, f.span, f.span, sn, 0.6);
      stats.cards++;
    }
    // colliders along the front
    for (let x = a + 0.25; x < b; x += 0.5) {
      const c = lot.toWorld(x, 0, -0.38);
      env.colliders.push({ kind: 'circle', x: c.x, z: c.z, r: 0.4 });
    }
  }
  stats.hedges++;
}

function fixNormals(b, base) {
  // accumulate face normals for vertices >= base
  const nv = b.count - base;
  const acc = new Float32Array(nv * 3);
  const P = b.p, I = b.i;
  const a = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let k = 0; k < I.length; k += 3) {
    const i0 = I[k], i1 = I[k + 1], i2 = I[k + 2];
    if (i0 < base || i1 < base || i2 < base) continue;
    a.set(P[i0 * 3], P[i0 * 3 + 1], P[i0 * 3 + 2]); c.set(P[i1 * 3], P[i1 * 3 + 1], P[i1 * 3 + 2]); d.set(P[i2 * 3], P[i2 * 3 + 1], P[i2 * 3 + 2]);
    e1.subVectors(c, a); e2.subVectors(d, a); e1.cross(e2);
    for (const i of [i0, i1, i2]) { const j = (i - base) * 3; acc[j] += e1.x; acc[j + 1] += e1.y; acc[j + 2] += e1.z; }
  }
  for (let v = 0; v < nv; v++) {
    const j = v * 3, l = Math.hypot(acc[j], acc[j + 1], acc[j + 2]) || 1;
    b.n[(base + v) * 3] = acc[j] / l; b.n[(base + v) * 3 + 1] = acc[j + 1] / l; b.n[(base + v) * 3 + 2] = acc[j + 2] / l;
  }
}

// ------------------------------------------------------------------ foliage spilling over front walls
// Shrub masses planted just behind the boundary rise above the wall top and trail strands of ivy-like
// leaves down the street face (as in the reference photos). Works for any wall height 1.2-1.8 m.
export function wallSpill(env, stats) {
  const { layout, B, mat } = env;
  const F = env.foliage;
  const ivy = foliageMat(env, 'leaves', { color: 0x2e4a24 }, 'small');
  const core = B.b(mat('hedge'));
  for (const lot of layout.lots) {
    if (lot.cap || lot.frontType === 'hedge' || lot.frontType === 'open') continue;
    const rng = makeRng(lot.seed + 313);
    const want = lot.type === 'garden' ? 1 + (rng() < 0.6 ? 1 : 0) : (lot.type === 'house' && lot.setback > 1.2 && rng() < 0.45 ? 1 : 0);
    const runs = [];
    for (let k = 0, tries = 0; k < want && tries < 20; tries++) {
      const len = rand(rng, 1.2, lot.type === 'garden' ? 3.2 : 2.4);
      const xc = rand(rng, -lot.frontage / 2 + len / 2 + 0.2, lot.frontage / 2 - len / 2 - 0.2);
      if (Math.abs(xc - lot.gate.x) < lot.gate.width / 2 + len / 2 + 0.55) continue;
      if (lot.pots.some(p => !p.outside && Math.abs(p.x - xc) < len / 2 + 0.4)) continue;
      if (runs.some(r => Math.abs(r - xc) < len + 0.5)) continue;
      runs.push(xc); k++;
      const fol = lot.type === 'garden' && rng() < 0.5 ? F.camphor : F.shrub;
      // core blobs behind the wall
      const nb = Math.max(1, Math.round(len / 0.8));
      const blobs = [];
      for (let i = 0; i < nb; i++) {
        const c = V3(xc - len / 2 + (i + 0.5) * len / nb + rand(rng, -0.15, 0.15), rand(rng, 1.6, 2.05), -rand(rng, 0.32, 0.45));
        const r = V3(len / nb * 0.75 + 0.15, rand(rng, 0.38, 0.55), rand(rng, 0.38, 0.48));
        blobs.push({ c, r });
        const g = _ico.clone(), pa = g.attributes.position, sd = rng() * 30;
        for (let j = 0; j < pa.count; j++) {
          const x = pa.getX(j), y = pa.getY(j), z = pa.getZ(j);
          const n = 0.8 + 0.35 * noise3(x * 1.9 + sd, y * 1.9, z * 1.9);
          const p = lot.toWorld(c.x + x * r.x * n, Math.max(c.y + y * r.y * n, 0.9), Math.min(c.z + z * r.z * n, 0.02));
          pa.setXYZ(j, p.x, p.y, p.z);
        }
        g.computeVertexNormals();
        core.addGeometry(g);
        // surface cards
        const b = B.b(fol.mat);
        const N = Math.round(90 * r.x * r.y + 40);
        for (let j = 0; j < N; j++) {
          const u = randUnit(rng);
          if (u.y < -0.5) continue;
          const lp = V3(c.x + u.x * r.x * rand(rng, 0.85, 1.12), c.y + u.y * r.y * rand(rng, 0.85, 1.12), Math.min(c.z + u.z * r.z * rand(rng, 0.85, 1.12), 0.08));
          const wn = lot.toWorld(u.x, u.y, u.z).sub(lot.origin).normalize();
          const s = rand(rng, 0.2, 0.32);
          card(b, lot.toWorld(lp.x, lp.y, lp.z), wn.clone().add(randUnit(rng).multiplyScalar(0.5)).normalize(), randUnit(rng), s, s, fol.span, fol.span, wn, 0.6);
          stats.cards++;
        }
      }
      // trailing strands down the street face
      const bi = B.b(ivy.mat);
      const nS = Math.round(len * rand(rng, 5, 8));
      for (let j = 0; j < nS; j++) {
        const x = xc + rand(rng, -len / 2, len / 2);
        const yTop = rand(rng, 1.65, 1.95), yEnd = yTop - rand(rng, 0.25, 0.95);
        const wig = rng() * 6;
        for (let y = yTop; y > yEnd; y -= rand(rng, 0.05, 0.09)) {
          const t = (yTop - y) / (yTop - yEnd + 1e-3);
          const lx = x + Math.sin(y * 7 + wig) * 0.04;
          const z = 0.02 + rand(rng, 0.0, 0.05) + (1 - t) * 0.04;
          const p = lot.toWorld(lx, y, z);
          const out = lot.toWorld(rand(rng, -0.5, 0.5), rand(rng, -0.2, 0.5), 1).sub(lot.origin).normalize();
          const s = rand(rng, 0.11, 0.19) * (1 - 0.35 * t);
          card(bi, p, out, randUnit(rng), s, s, ivy.span * 0.6, ivy.span * 0.6, out, 0.5);
          stats.cards++;
        }
      }
    }
  }
}
