// U-shaped drainage channels on both road edges (offsets ±[ROAD_HALF, PROP_LINE]) with
// separate ~0.5 m concrete lids (finger-notch slots, small gaps, height/tilt/tone variation),
// steel gratings in front of gates and driveways, a few missing lids showing water.
import * as THREE from 'three';
import { makeRng, rand, ROAD_HALF, PROP_LINE, CHANNEL_W } from '../layout.js';

const TOP = 0.05;        // channel wall top (small curb above the asphalt)
const LID = 0.062;       // lid top
const BOT = -0.3, WATER = -0.235;

/**
 * Builds a channel along a path. path(t) -> { p: Vector3 (road-edge point at y=0), t: tangent (unit, horizontal), o: outward unit (toward the lot) }
 * for t in [0, len] (meters). classify(t) -> 'lid' | 'grate' | 'open' (optional).
 */
export function channelRun(kit, path, len, classify, rng) {
  const W = CHANNEL_W;
  const wIn0 = 0.075, wIn1 = W - 0.055;
  // walls / bottom / water as ribbons (≈1 m steps)
  const n = Math.max(1, Math.ceil(len / 1.0));
  const P = (t, w, y) => { const f = path(t); return [f.p.x + f.o.x * w, y, f.p.z + f.o.z * w]; };
  for (let i = 0; i < n; i++) {
    const a = (len * i) / n, b = (len * (i + 1)) / n;
    // road face of the curb (faces the road = -o)
    quadW(kit, 'uChannel', P(a, 0, -0.02), P(b, 0, -0.02), P(b, 0, TOP), P(a, 0, TOP));
    // curb top (chamfer)
    quadW(kit, 'uChannel', P(a, 0, TOP), P(b, 0, TOP), P(b, 0.05, TOP), P(a, 0.05, TOP));
    quadW(kit, 'uChannel', P(a, W - 0.012, TOP), P(b, W - 0.012, TOP), P(b, W, TOP), P(a, W, TOP));
    // inner walls
    quadW(kit, 'uChannel', P(a, wIn0, BOT), P(b, wIn0, BOT), P(b, wIn0, LID - 0.09), P(a, wIn0, LID - 0.09), true);
    quadW(kit, 'uChannel', P(b, wIn1, BOT), P(a, wIn1, BOT), P(a, wIn1, LID - 0.09), P(b, wIn1, LID - 0.09), true);
    // rebates
    quadW(kit, 'uChannel', P(a, 0.05, LID - 0.09), P(b, 0.05, LID - 0.09), P(b, wIn0, LID - 0.09), P(a, wIn0, LID - 0.09));
    quadW(kit, 'uChannel', P(a, wIn1, LID - 0.09), P(b, wIn1, LID - 0.09), P(b, W - 0.012, LID - 0.09), P(a, W - 0.012, LID - 0.09));
    quadW(kit, 'uChannel', P(a, 0.05, LID - 0.09), P(b, 0.05, LID - 0.09), P(b, 0.05, TOP), P(a, 0.05, TOP), true);
    // bottom + water
    quadW(kit, 'concreteOld', P(a, wIn0, BOT), P(b, wIn0, BOT), P(b, wIn1, BOT), P(a, wIn1, BOT));
    if (rng() < 0.75) quadW(kit, 'glass', P(a, wIn0, WATER), P(b, wIn0, WATER), P(b, wIn1, WATER), P(a, wIn1, WATER));
  }
  // lids
  const L = 0.5;
  const nl = Math.floor(len / L);
  const off = (len - nl * L) / 2;
  for (let i = 0; i < nl; i++) {
    const t0 = off + i * L, tc = t0 + L / 2;
    const f = path(tc);
    const kind = classify ? classify(tc) : 'lid';
    if (kind === 'open') continue;
    const o = f.p.clone().addScaledVector(f.o, 0.05);
    const tilt = (rng() - 0.5) * 0.012, roll = (rng() - 0.5) * 0.01;
    const up = [f.o.x * roll, 1, f.o.z * roll];
    const tx = f.t.x + 0, tz = f.t.z + 0;
    kit.pushBasis([o.x, 0, o.z], [tx, tilt, tz], up);
    // local: x along t, y up, z = x × y -> (t × up). Our outward direction relative to local z:
    // local z = t x up = -o, so the outward offset w maps to z = -w
    const wz = (w) => -w;
    const lw = W - 0.05 - 0.012;      // lid width
    const x0 = -L / 2 + 0.004 + rng() * 0.004, x1 = L / 2 - 0.004 - rng() * 0.004;
    const yt = LID + (rng() - 0.5) * 0.014;
    if (kind === 'grate') {
      grating(kit, x0, x1, wz, lw, yt);
    } else {
      const mat = rng() < 0.45 ? 'concreteOld' : 'concrete';
      kit.uo = rng() * 4; kit.vo = rng() * 4;
      const zA = Math.min(wz(0), wz(lw)), zB = Math.max(wz(0), wz(lw));
      const nA = 0.04;
      // main slab
      kit.box(mat, x0 + nA, yt - 0.09, zA, x1, yt, zB, 'b');
      // notch end: two pieces leaving a finger slot in the middle
      const s0 = lw * 0.36, s1 = lw * 0.64;
      const za0 = Math.min(wz(0), wz(s0)), zb0 = Math.max(wz(0), wz(s0));
      const za1 = Math.min(wz(s1), wz(lw)), zb1 = Math.max(wz(s1), wz(lw));
      kit.box(mat, x0, yt - 0.09, za0, x0 + nA, yt, zb0, 'b');
      kit.box(mat, x0, yt - 0.09, za1, x0 + nA, yt, zb1, 'b');
      kit.uo = kit.vo = 0;
    }
    kit.pop();
  }
}

function grating(kit, x0, x1, wz, lw, yt) {
  const m = 'steelGrating';
  const zA = Math.min(wz(0), wz(lw)), zB = Math.max(wz(0), wz(lw));
  const d = 0.035;
  kit.box(m, x0, yt - d, zA, x1, yt, zA + 0.012, 'b');
  kit.box(m, x0, yt - d, zB - 0.012, x1, yt, zB, 'b');
  kit.box(m, x0, yt - d, zA, x0 + 0.012, yt, zB, 'b');
  kit.box(m, x1 - 0.012, yt - d, zA, x1, yt, zB, 'b');
  const nb = Math.round((x1 - x0) / 0.032);
  for (let k = 1; k < nb; k++) { const x = x0 + ((x1 - x0) * k) / nb; kit.box(m, x - 0.0035, yt - d, zA + 0.012, x + 0.0035, yt - 0.002, zB - 0.012, 'b'); }
  for (const f of [0.33, 0.66]) { const z = zA + (zB - zA) * f; kit.box(m, x0 + 0.012, yt - 0.012, z - 0.003, x1 - 0.012, yt - 0.004, z + 0.003, 'b'); }
}

function quadW(kit, mat, a, b, c, d, both = false) {
  kit.quad(mat, a, b, c, d);
  if (both) kit.quad(mat, b, a, d, c);
}
