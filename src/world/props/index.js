// Props / infrastructure / vegetation module.
// Contract: export function buildProps(ctx) -> { group, lights, colliders, update?(dt, t) }
import * as THREE from 'three';
import { Buckets } from './util.js';
import { makeSignAtlas, makeStripeMaterial } from './signs.js';
import { buildPoles } from './poles.js';
import { buildWires } from './wires.js';
import { buildLamps } from './lamps.js';
import { buildVegetation } from './vegetation.js';
import { buildPots } from './pots.js';
import { buildStreet } from './street.js';

export function buildProps(ctx) {
  const t0 = performance.now();
  const { layout, getMat } = ctx;
  const B = new Buckets();
  const env = {
    THREE, layout, getMat, B,
    mat: (k, o) => getMat(k, o),
    signs: makeSignAtlas(),
    stripeMat: makeStripeMaterial(),
    colliders: [], lights: [],
    timings: {},
  };
  const step = (name, fn) => { const a = performance.now(); const r = fn(); env.timings[name] = Math.round(performance.now() - a); return r; };

  const poles = step('poles', () => buildPoles(env));
  env.poles = poles;
  step('lamps', () => buildLamps(env, poles));
  const wireStats = step('wires', () => buildWires(env, poles));
  const vegStats = step('vegetation', () => buildVegetation(env));
  const potStats = step('pots', () => buildPots(env));
  step('street', () => buildStreet(env));

  // emissive diffusers should not cast shadows
  for (const m of B.map.keys()) if (m.emissive && m.emissiveIntensity * Math.max(m.emissive.r, m.emissive.g, m.emissive.b) > 0.5) B.noShadow.add(m);
  const group = step('merge', () => B.build('props'));
  env.timings.total = Math.round(performance.now() - t0);
  group.userData.timings = env.timings;
  group.userData.stats = { wires: wireStats, veg: vegStats, pots: potStats };
  console.log('[props] built', env.timings, 'tris', group.userData.triangles, 'meshes', group.children.length, 'lights', env.lights.length, 'colliders', env.colliders.length);
  return { group, lights: env.lights, colliders: env.colliders };
}
