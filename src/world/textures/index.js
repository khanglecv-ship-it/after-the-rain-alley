// Procedural texture library.
// Contract: export async function createTextureLibrary(renderer) -> { upgradeMaterial(key, material, opts), textureSets }
import * as THREE from 'three';
import { Baker } from './baker.js';
import { PROGRAMS, SETS, BIND, TEXTURE_SETS } from './library.js';

export async function createTextureLibrary(renderer) {
  const t0 = performance.now();
  const baker = new Baker(renderer);
  const prevRT = renderer.getRenderTarget();
  const sets = {};
  const timing = {};
  const failed = [];
  try {
    for (const [name, src] of Object.entries(PROGRAMS)) baker.program(name, src);
    await baker.compileAll();
    timing.compile = Math.round(performance.now() - t0);
    const t1 = performance.now();
    for (const def of SETS) {
      try {
        const shared = def.share ? sets[def.share] : null;
        if (def.share && !shared) continue;
        const out = baker.bake(def);
        if (!baker.ok(def.prog)) { failed.push(def.name); continue; }
        sets[def.name] = { ...(shared || {}), ...out, def };
        if (def.mean) sets[def.name].mean = baker.meanAlbedo(def);
      } catch (e) {
        failed.push(def.name);
        console.warn('[textures] bake failed', def.name, e);
      }
    }
    timing.bake = Math.round(performance.now() - t1);
  } finally {
    renderer.setRenderTarget(prevRT);
    baker.dispose();
  }

  const textureSets = {};
  for (const [name, f] of Object.entries(TEXTURE_SETS)) {
    try { textureSets[name] = f(sets); } catch (e) { console.warn('[textures] set', name, e); }
  }

  function upgradeMaterial(key, m, opts = {}) {
    try {
      const b = BIND[key];
      if (!b || !m) return;
      const set = sets[b.set];
      if (!set) return;
      applySet(m, set, b, opts);
    } catch (e) {
      console.warn('[textures] upgrade failed for', key, e);
    }
  }

  timing.total = Math.round(performance.now() - t0);
  const info = { timing, megabytes: Math.round(baker.bytes / 1048576), textures: baker.targets.length, failed };
  console.info('[textures] generated', info);
  if (typeof window !== 'undefined') window.__textureLib = { info, sets, textureSets };
  return { upgradeMaterial, textureSets, info };
}

function applySet(m, set, b, opts) {
  if (set.albedo && b.map !== false) {
    m.map = set.albedo;
    if (!b.keepColor) m.color.setScalar(b.colorScalar ?? 1);
    else if (b.colorMul) m.color.multiplyScalar(b.colorMul);
  }
  if (set.orm) {
    if (b.rough !== false) {
      m.roughnessMap = set.orm;
      if (!b.keepRough) m.roughness = b.roughMul ?? 1;
    }
    if (b.metal) { m.metalnessMap = set.orm; m.metalness = 1; }
    else if (b.metal === false) m.metalness = 0;
    if (b.ao !== false) { m.aoMap = set.orm; m.aoMapIntensity = b.aoIntensity ?? 1; }
  }
  if (set.normal && b.normal !== false) {
    m.normalMap = set.normal;
    const ns = b.normalScale ?? 1;
    m.normalScale.set(ns, ns);
  }
  if (set.emissive && b.emissive !== false) m.emissiveMap = set.emissive;
  if (b.envMapIntensity !== undefined) m.envMapIntensity = b.envMapIntensity;
  m.needsUpdate = true;
}
