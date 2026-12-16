// Material library. Every world module gets its materials ONLY through getMat(key, opts)
// and getTextureSet(key). Keys below are a fixed contract. The texture module may replace the
// internals (procedural albedo / roughness / normal maps) but must keep keys and signatures.
//
// CONVENTIONS
// - Geometry UVs are in meters, so a texture's `metersPerTile` decides its repeat (repeat = 1/metersPerTile).
// - Do NOT use onBeforeCompile on these materials: the renderer patches all materials globally
//   (wetness, GI probe volume). Use standard maps only.
// - Emissive materials use HDR emissiveIntensity scaled by LEVELS so lighting can be tuned centrally.
import * as THREE from 'three';

export const LEVELS = {
  windowWarm: 3.0,     // lit interior seen through glass / curtains / shoji
  windowCool: 2.2,     // TV / fluorescent rooms
  lampBulb: 40,        // streetlight bulb / tube surface
  entranceLamp: 18,
  headlight: 160,
  tailLight: 12,
  vending: 6,
};

const cache = new Map();
const texSets = new Map();

function std(color, roughness = 0.85, metalness = 0, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

// Fallback definitions (plain colors). The texture module upgrades these with maps.
const BASE = {
  // walls
  mortar:            () => std(0xb9b2a4, 0.92),
  mortarB:           () => std(0xc9bfa8, 0.92),
  mortarDark:        () => std(0x8e8a82, 0.93),
  sidingWood:        () => std(0x4a3a2c, 0.85),
  sidingMetal:       () => std(0x6f7377, 0.55, 0.3),
  sidingCement:      () => std(0xa8a49b, 0.8),
  // roofs
  roofKawara:        () => std(0x5b5f63, 0.55),
  roofKawaraBlue:    () => std(0x2f3a46, 0.35),
  roofSlate:         () => std(0x3a3a3c, 0.6),
  roofMetal:         () => std(0x6a6458, 0.5, 0.5),
  // masonry / concrete
  concreteBlock:     () => std(0x9a968d, 0.95),
  concrete:          () => std(0xa19e96, 0.9),
  concreteOld:       () => std(0x85827a, 0.95),
  stonePaver:        () => std(0x8d8a84, 0.85),
  curbConcrete:      () => std(0x9b978f, 0.9),
  uChannel:          () => std(0x7d7a73, 0.9),
  steelGrating:      () => std(0x3b3936, 0.55, 0.7),
  manhole:           () => std(0x3c3a37, 0.5, 0.7),
  // wood
  woodFence:         () => std(0x6b6253, 0.95),
  woodTrim:          () => std(0x3a2b20, 0.8),
  woodNew:           () => std(0x9c7a55, 0.7),
  // metals
  metalGalv:         () => std(0x9ea3a6, 0.45, 0.9),
  metalPaintedWhite: () => std(0xd8d6d0, 0.5, 0.2),
  metalPaintedDark:  () => std(0x2b2d2f, 0.5, 0.3),
  rust:              () => std(0x6b3d22, 0.9, 0.2),
  aluminum:          () => std(0xb5b8ba, 0.35, 0.9),
  aluminumBronze:    () => std(0x5a4a3a, 0.35, 0.8),
  stainless:         () => std(0xc4c6c8, 0.25, 1.0),
  chrome:            () => std(0xffffff, 0.05, 1.0),
  // glass
  glass:             () => std(0x10161c, 0.05, 0.0, { envMapIntensity: 1.0 }),
  glassFrosted:      () => std(0x8a9096, 0.35, 0.0),
  windowLit:         (o) => std(0x221a10, 0.6, 0, { emissive: new THREE.Color(o.tint ?? 0xffb070), emissiveIntensity: LEVELS.windowWarm * (o.level ?? 1) }),
  shojiLit:          (o) => std(0xe8dcc0, 0.9, 0, { emissive: new THREE.Color(o.tint ?? 0xffc888), emissiveIntensity: LEVELS.windowWarm * (o.level ?? 1) }),
  curtainLit:        (o) => std(0x6a4a30, 0.9, 0, { emissive: new THREE.Color(o.tint ?? 0xff9850), emissiveIntensity: LEVELS.windowWarm * 0.6 * (o.level ?? 1) }),
  // plastics / pipes
  plasticWhite:      () => std(0xd9d7cf, 0.55),
  plasticGray:       () => std(0x8c8d8a, 0.6),
  pvcGray:           () => std(0x8f918f, 0.5),
  pvcBrown:          () => std(0x4b3a2e, 0.5),
  rubber:            () => std(0x151515, 0.85),
  // ground / plants
  gravel:            () => std(0x7a776f, 1.0),
  soil:              () => std(0x3b3026, 1.0),
  mossGround:        () => std(0x3f4a2a, 1.0),
  grassGround:       () => std(0x4a5a2e, 1.0),
  leaves:            (o) => std(o.color ?? 0x3d5a2a, 0.75, 0, { side: THREE.DoubleSide, alphaTest: 0.5 }),
  pineNeedles:       () => std(0x2c3f25, 0.8, 0, { side: THREE.DoubleSide, alphaTest: 0.5 }),
  hedge:             () => std(0x324a26, 0.85),
  bark:              () => std(0x4a3e33, 0.95),
  barkPine:          () => std(0x4f3b2d, 0.95),
  // infrastructure
  utilityPole:       () => std(0x9d9a92, 0.9),
  wire:              () => std(0x0c0c0c, 0.6),
  insulator:         () => std(0xd8d4c8, 0.25),
  transformerGray:   () => std(0x8f9396, 0.5, 0.4),
  lampHousing:       () => std(0x3a3d3f, 0.5, 0.5),
  lampGlowWarm:      (o) => std(0xffffff, 0.3, 0, { emissive: new THREE.Color(o.tint ?? 0xffb46b), emissiveIntensity: LEVELS.lampBulb * (o.level ?? 1) }),
  lampGlowCool:      (o) => std(0xffffff, 0.3, 0, { emissive: new THREE.Color(o.tint ?? 0xdfeeff), emissiveIntensity: LEVELS.lampBulb * (o.level ?? 1) }),
  entranceLamp:      (o) => std(0xffffff, 0.3, 0, { emissive: new THREE.Color(o.tint ?? 0xffc580), emissiveIntensity: LEVELS.entranceLamp * (o.level ?? 1) }),
  vendingFront:      (o) => std(0xffffff, 0.3, 0, { emissive: new THREE.Color(o.tint ?? 0xeaf4ff), emissiveIntensity: LEVELS.vending * (o.level ?? 1) }),
  signBlue:          () => std(0x1f4f8f, 0.4),
  signWhite:         () => std(0xe8e8e2, 0.4),
  mirrorOrange:      () => std(0xd8661e, 0.5),
  mirror:            () => std(0xffffff, 0.02, 1.0),
  roadPaintWhite:    () => std(0xd6d4cc, 0.7),
  roadPaintYellow:   () => std(0xd4a31c, 0.7),
  // vehicles
  carPaint:          (o) => new THREE.MeshPhysicalMaterial({ color: o.color ?? 0xd8d8d4, roughness: 0.35, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 }),
  carGlass:          () => std(0x0a0d10, 0.05, 0.0),
  tire:              () => std(0x111111, 0.9),
  headlightLens:     (o) => std(0xffffff, 0.1, 0, { emissive: new THREE.Color(o.tint ?? 0xf2f6ff), emissiveIntensity: LEVELS.headlight * (o.level ?? 1) }),
  tailLight:         (o) => std(0x400000, 0.2, 0, { emissive: new THREE.Color(0xff1a10), emissiveIntensity: LEVELS.tailLight * (o.level ?? 1) }),
  // pots
  potTerracotta:     () => std(0x8a4a2e, 0.9),
  potPlastic:        (o) => std(o.color ?? 0x2d4a33, 0.6),
  soilPot:           () => std(0x2e251d, 1.0),
};
export const MAT_KEYS = Object.keys(BASE);

/**
 * Returns a cached material. opts may include: tint (hex), level (emissive multiplier), color (hex).
 * Same key + same opts returns the same instance (so merging by material works).
 */
export function getMat(key, opts = {}) {
  const id = key + JSON.stringify(opts);
  if (cache.has(id)) return cache.get(id);
  const make = BASE[key];
  if (!make) { console.warn('[materials] unknown key', key); return getMat('concrete'); }
  const m = make(opts);
  m.name = key;
  upgrade(key, m, opts);
  cache.set(id, m);
  return m;
}

/** Texture sets for custom shaders (e.g. the wet road). Returns { map, normalMap, roughnessMap, heightMap, metersPerTile } or null. */
export function getTextureSet(key) { return texSets.get(key) ?? null; }

// Hook for the texture module: called for every new material.
let upgradeHook = null;
function upgrade(key, m, opts) { if (upgradeHook) upgradeHook(key, m, opts); }

/** Generate textures (async). Must be awaited before building the world. */
export async function initMaterials(renderer) {
  try {
    const mod = await import('./textures/index.js');
    const api = await mod.createTextureLibrary(renderer);
    upgradeHook = api.upgradeMaterial;           // (key, material, opts) => void
    for (const [k, v] of Object.entries(api.textureSets || {})) texSets.set(k, v);
    for (const [id, m] of cache) upgradeHook(m.name, m, JSON.parse(id.slice(m.name.length) || '{}'));
  } catch (e) {
    console.warn('[materials] texture library unavailable, using flat colors:', e.message);
  }
}
