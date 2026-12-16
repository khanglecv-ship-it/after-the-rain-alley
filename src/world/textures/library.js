// Texture-set definitions (what to bake) and material-key bindings (how a set is applied).
import { MORTAR, CONCRETE, PAVER, BLOCK, SIDING_WOOD, SIDING_METAL, SIDING_CEMENT } from './glsl/walls.js';
import { KAWARA, SLATE, ROOF_METAL } from './glsl/roofs.js';
import { GRATING, MANHOLE, GALV, RUST, PAINTED, BRUSHED } from './glsl/metals.js';
import { LEAVES, PINE, HEDGE, BARK, BARK_PINE, GRASS, MOSS, GRAVEL, SOIL, TERRACOTTA } from './glsl/nature.js';
import { WOOD, GLASS_FROSTED, GLASS_DROPS, GRIME, WINDOWS, ROAD_PAINT } from './glsl/misc.js';
import { ASPHALT, ASPHALT_DETAIL } from './glsl/asphalt.js';

export const PROGRAMS = {
  mortar: MORTAR, concrete: CONCRETE, paver: PAVER, block: BLOCK,
  sidingWood: SIDING_WOOD, sidingMetal: SIDING_METAL, sidingCement: SIDING_CEMENT,
  kawara: KAWARA, slate: SLATE, roofMetal: ROOF_METAL,
  grating: GRATING, manhole: MANHOLE, galv: GALV, rust: RUST, painted: PAINTED, brushed: BRUSHED,
  leaves: LEAVES, pine: PINE, hedge: HEDGE, bark: BARK, barkPine: BARK_PINE,
  grass: GRASS, moss: MOSS, gravel: GRAVEL, soil: SOIL, terracotta: TERRACOTTA,
  wood: WOOD, glassFrosted: GLASS_FROSTED, glassDrops: GLASS_DROPS, grime: GRIME, windows: WINDOWS, roadPaint: ROAD_PAINT,
  asphalt: ASPHALT, asphaltDetail: ASPHALT_DETAIL,
};

let seedN = 1;
// out letters: A albedo (sRGB), O ORM (R ao, G roughness, B metalness), N normal, E emissive (sRGB), X aux
const S = (name, prog, tile, res, extra = {}) => ({ name, prog, tile, res, seed: extra.seed ?? (seedN++ * 7 + 3), out: 'AON', normalStrength: 1, ...extra });

export const SETS = [
  // walls / masonry (tile sizes in meters; v = up)
  S('mortar', 'mortar', [3, 6], [1024, 2048], { c0: 0xbdb5a5, seed: 11, oScale: 0.5 }),
  S('mortarB', 'mortar', [3, 6], [1024, 2048], { c0: 0xcdc2aa, seed: 11, out: 'A', share: 'mortar' }),
  S('mortarDark', 'mortar', [3, 6], [1024, 2048], { c0: 0x938f86, seed: 11, out: 'A', share: 'mortar' }),
  S('concrete', 'concrete', [2, 2], [1024, 1024], { variant: 0, c0: 0xb2afa7, oScale: 0.5 }),
  S('concreteOld', 'concrete', [2, 2], [1024, 1024], { variant: 1, c0: 0x85827a, oScale: 0.5 }),
  S('curbConcrete', 'concrete', [1, 1], [512, 512], { variant: 2, c0: 0x9b978f }),
  S('uChannel', 'concrete', [2, 2], [512, 512], { variant: 3, c0: 0x7d7a73 }),
  S('utilityPole', 'concrete', [1, 4], [256, 1024], { variant: 4, c0: 0x9d9a92 }),
  S('stonePaver', 'paver', [1.2, 1.2], [1024, 1024], { c0: 0x8d8a84, oScale: 0.5 }),
  S('concreteBlock', 'block', [1.6, 2.0], [1024, 1280], { c0: 0x8f8b83, oScale: 0.5 }),
  S('sidingWood', 'sidingWood', [1.82, 1.9], [1024, 1024], { c0: 0x2f241c, oScale: 0.5 }),
  S('sidingMetal', 'sidingMetal', [2, 3.6], [512, 1024], { c0: 0x6f7377 }),
  S('sidingCement', 'sidingCement', [2.73, 1.82], [1024, 512], { c0: 0xa8a49b }),
  // roofs (u along eave, v up the slope)
  S('roofKawara', 'kawara', [2.12, 1.88], [1024, 1024], { variant: 0, c0: 0x5b5f63, seed: 77, oScale: 0.5 }),
  S('roofKawaraBlue', 'kawara', [2.12, 1.88], [1024, 1024], { variant: 1, c0: 0x2f3a46, seed: 77, oScale: 0.5, out: 'AO', share: 'roofKawara' }),
  S('roofSlate', 'slate', [1.82, 1.82], [768, 768], { c0: 0x3a3a3c, oScale: 0.5 }),
  S('roofMetal', 'roofMetal', [2, 2], [768, 768], { c0: 0x6a6458, oScale: 0.5 }),
  // wood (grain along v)
  S('woodFence', 'wood', [1.2, 2.0], [512, 1024], { variant: 0, c0: 0x6b6253 }),
  S('woodTrim', 'wood', [0.6, 1.2], [256, 512], { variant: 1, c0: 0x3a2b20 }),
  S('woodNew', 'wood', [0.6, 1.2], [512, 1024], { variant: 2, c0: 0x9c7a55 }),
  // metals
  S('steelGrating', 'grating', [0.5, 0.5], [512, 512]),
  S('manhole', 'manhole', [0.6, 0.6], [512, 512]),
  S('metalGalv', 'galv', [0.6, 0.6], [512, 512]),
  S('rust', 'rust', [0.6, 0.6], [512, 512]),
  S('metalPaintedWhite', 'painted', [0.5, 0.5], [512, 512], { variant: 0, c0: 0xd8d6d0 }),
  S('metalPaintedDark', 'painted', [0.5, 0.5], [512, 512], { variant: 1, c0: 0x2b2d2f }),
  S('aluminum', 'brushed', [0.5, 0.5], [512, 512], { variant: 0, c0: 0xb5b8ba }),
  S('aluminumBronze', 'brushed', [0.5, 0.5], [512, 512], { variant: 1, c0: 0x5a4a3a }),
  S('stainless', 'brushed', [0.5, 0.5], [512, 512], { variant: 2, c0: 0xc4c6c8 }),
  // glass
  S('glassFrosted', 'glassFrosted', [0.3, 0.3], [512, 512], { out: 'ON' }),
  S('glassDrops', 'glassDrops', [0.25, 0.25], [512, 512], { out: 'ON' }),
  // vegetation / ground
  S('leaves', 'leaves', [0.5, 0.5], [512, 512]),
  S('pineNeedles', 'pine', [0.4, 0.4], [512, 512]),
  S('hedge', 'hedge', [0.5, 0.5], [512, 512]),
  S('bark', 'bark', [0.6, 1.2], [512, 1024], { c0: 0x4a3e33 }),
  S('barkPine', 'barkPine', [0.6, 1.2], [512, 1024]),
  S('grassGround', 'grass', [0.75, 0.75], [512, 512]),
  S('mossGround', 'moss', [0.8, 0.8], [512, 512], { c0: 0x3f4a2a }),
  S('gravel', 'gravel', [1, 1], [1024, 1024], { oScale: 0.5 }),
  S('soil', 'soil', [1, 1], [512, 512], { c0: 0x3b3026 }),
  S('potTerracotta', 'terracotta', [0.8, 0.8], [512, 512], { c0: 0x8a4a2e }),
  // misc
  S('grime', 'grime', [1, 2], [256, 512]),
  S('windowLit', 'windows', [1.8, 1.8], [256, 256], { variant: 0, out: 'E' }),
  S('curtainLit', 'windows', [1.5, 2.0], [384, 512], { variant: 1, c0: 0x6a4a30, out: 'AEN' }),
  S('shojiLit', 'windows', [0.9, 1.82], [512, 1024], { variant: 2, out: 'AOEN' }),
  S('roadPaintWhite', 'roadPaint', [1, 1], [512, 512], { variant: 0, c0: 0xd6d4cc, seed: 91 }),
  S('roadPaintYellow', 'roadPaint', [1, 1], [512, 512], { variant: 1, c0: 0xd4a31c, seed: 91, out: 'A', share: 'roadPaintWhite' }),
  // road (custom shader; textures are NOT pre-scaled: sample with uv / metersPerTile)
  S('asphalt', 'asphalt', [8, 8], [2048, 2048], { out: 'AONX', auxRes: [1024, 1024], repeat: false, seed: 5, oScale: 0.5 }),
  S('asphaltDetail', 'asphaltDetail', [1, 1], [1024, 1024], { out: 'AONX', repeat: false, seed: 6, mean: true }),
];

// Binding options: set, keepColor (map is a multiplier of material.color), colorMul, keepRough
// (roughnessMap multiplies the original roughness), metal (use ORM.b as metalnessMap), ao:false,
// normalScale, map:false.
const grime = { set: 'grime', keepColor: true, keepRough: true, ao: false, normalScale: 1 };
export const BIND = {
  mortar: { set: 'mortar' }, mortarB: { set: 'mortarB' }, mortarDark: { set: 'mortarDark' },
  sidingWood: { set: 'sidingWood' }, sidingMetal: { set: 'sidingMetal', metal: true }, sidingCement: { set: 'sidingCement' },
  roofKawara: { set: 'roofKawara', metal: true }, roofKawaraBlue: { set: 'roofKawaraBlue', metal: true },
  roofSlate: { set: 'roofSlate', metal: false }, roofMetal: { set: 'roofMetal', metal: true },
  concreteBlock: { set: 'concreteBlock' }, concrete: { set: 'concrete' }, concreteOld: { set: 'concreteOld' },
  stonePaver: { set: 'stonePaver' }, curbConcrete: { set: 'curbConcrete' }, uChannel: { set: 'uChannel' },
  steelGrating: { set: 'steelGrating', metal: true }, manhole: { set: 'manhole', metal: true },
  woodFence: { set: 'woodFence' }, woodTrim: { set: 'woodTrim' }, woodNew: { set: 'woodNew' },
  metalGalv: { set: 'metalGalv', metal: true }, metalPaintedWhite: { set: 'metalPaintedWhite', metal: true },
  metalPaintedDark: { set: 'metalPaintedDark', metal: true }, rust: { set: 'rust', metal: true },
  aluminum: { set: 'aluminum', metal: true }, aluminumBronze: { set: 'aluminumBronze', metal: true },
  stainless: { set: 'stainless', metal: true },
  glass: { set: 'glassDrops', ao: false, normalScale: 0.8 }, carGlass: { set: 'glassDrops', ao: false, normalScale: 0.8 },
  glassFrosted: { set: 'glassFrosted', ao: false, normalScale: 1 },
  windowLit: { set: 'windowLit' }, curtainLit: { set: 'curtainLit', ao: false }, shojiLit: { set: 'shojiLit', ao: false },
  plasticWhite: grime, plasticGray: grime, pvcGray: grime, pvcBrown: grime, rubber: grime, tire: grime,
  potPlastic: grime, lampHousing: grime, transformerGray: grime, signBlue: grime, signWhite: grime,
  mirrorOrange: grime, insulator: grime,
  gravel: { set: 'gravel' }, soil: { set: 'soil' }, soilPot: { set: 'soil', colorScalar: 0.62 },
  mossGround: { set: 'mossGround' }, grassGround: { set: 'grassGround' },
  leaves: { set: 'leaves', keepColor: true, colorMul: 1.12 }, pineNeedles: { set: 'pineNeedles' },
  hedge: { set: 'hedge' }, bark: { set: 'bark' }, barkPine: { set: 'barkPine' },
  utilityPole: { set: 'utilityPole' }, potTerracotta: { set: 'potTerracotta' },
  roadPaintWhite: { set: 'roadPaintWhite' }, roadPaintYellow: { set: 'roadPaintYellow' },
};

const ROAD_DOC = 'u = lateral offset from centerline (u=0 center, wraps), v = along road; sample texture(uv / metersPerTile)';
export const TEXTURE_SETS = {
  asphalt: (sets) => ({
    map: sets.asphalt.albedo, normalMap: sets.asphalt.normal, roughnessMap: sets.asphalt.orm, heightMap: sets.asphalt.aux,
    metersPerTile: 8, layout: ROAD_DOC,
    channels: { roughnessMap: 'R cavity AO, G dry roughness, B water retention (1 = stays wet longest)', heightMap: 'R height 0..1 (0 = low, 0.5 = mean, 1/0.03 m scale) incl. low edges at |u| 1.3..2 m; G same without the edge term' },
  }),
  asphaltDetail: (sets) => ({
    map: sets.asphaltDetail.albedo, normalMap: sets.asphaltDetail.normal, roughnessMap: sets.asphaltDetail.orm, heightMap: sets.asphaltDetail.aux,
    metersPerTile: 1, meanAlbedo: sets.asphaltDetail.mean ?? 0.12, layout: 'isotropic aggregate; combine as macro * detail / meanAlbedo',
    channels: { roughnessMap: 'R cavity AO, G roughness, B water retention', heightMap: 'R (=G) aggregate height 0..1 over ~2.2 mm' },
  }),
};
