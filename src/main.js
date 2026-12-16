// Entry point: after-rain dusk alley, first-person walk.
import * as THREE from 'three';
import * as layout from './world/layout.js';
import { initMaterials, getMat, getTextureSet } from './world/materials.js';
import { DuskSky } from './render/sky.js';
import { WorldShading } from './render/shading.js';
import { WetRoad } from './render/road.js';
import { LightRig, LIGHT_TUNING } from './render/lights.js';
import { PostFX } from './render/post.js';
import { WalkController } from './render/walk.js';

const P = new URLSearchParams(location.search);
// phones / tablets: touch joystick + lighter settings (smaller sky bake, no MSAA/SSAO, cheaper reflection)
const MOBILE = P.has('mobile') || matchMedia('(pointer: coarse)').matches;
const $ = id => document.getElementById(id);
const status = (t, p) => { $('status').textContent = t; if (p != null) $('bar').style.width = `${Math.round(p * 100)}%`; };
window.__errors = [];
addEventListener('error', e => { window.__errors.push(String(e.message)); status('Error: ' + e.message); });
addEventListener('unhandledrejection', e => { window.__errors.push(String(e.reason?.stack || e.reason)); status('Error: ' + (e.reason?.message || e.reason)); });

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: P.has('shot') });
const pixelRatio = Math.min(devicePixelRatio, parseFloat(P.get('pr') || '1'));
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // post composite encodes sRGB itself
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;               // static world: shadows rendered once
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(parseFloat(P.get('fov') || '72'), innerWidth / innerHeight, 0.06, 3000);
scene.add(camera);

async function main() {
  const t0 = performance.now();
  status('Generating materials…', 0.05);
  await initMaterials(renderer);

  status('Rendering the sky (volumetric clouds)…', 0.15);
  const sky = new DuskSky(renderer, { size: parseInt(P.get('sky') || (MOBILE ? '512' : '1024')) });
  await sky.bake(p => status('Rendering the sky (volumetric clouds)…', 0.15 + p * 0.35));
  scene.background = sky.cubeRT.texture;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromCubemap(sky.cubeRT.texture);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.6; // less sky fill: lets the warm practicals carry the facades (closer to ref1)

  const shading = new WorldShading();
  shading.uniforms.uSkyCube.value = sky.cubeRT.texture;

  status('Building the neighborhood…', 0.55);
  await new Promise(r => requestAnimationFrame(r));
  const ctx = { renderer, layout, getMat, getTextureSet, THREE };
  const world = new THREE.Group(); world.name = 'world';
  scene.add(world);
  const lightDescs = [], colliders = [];
  const updaters = [];
  const mods = (P.get('mods') ?? 'arch,props').split(',');
  for (const [name, path, fn] of [['arch', './world/arch/index.js', 'buildArchitecture'], ['props', './world/props/index.js', 'buildProps']].filter(m => mods.includes(m[0]))) {
    try {
      const mod = await import(path);
      const r = mod[fn](ctx);
      world.add(r.group);
      lightDescs.push(...(r.lights || []));
      colliders.push(...(r.colliders || []));
      if (r.update) updaters.push(r.update);
    } catch (e) {
      console.error(`[main] ${name} failed`, e);
      window.__errors.push(`${name}: ${e.message}`);
    }
  }
  // ground beyond everything
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1500, 48).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x24221f, roughness: 1.0, specularIntensity: 0.15, envMapIntensity: 0.4 }));
  ground.position.y = -0.03; ground.name = 'ground';
  world.add(ground);

  const road = new WetRoad(shading, { getTextureSet }, { width: Math.floor(innerWidth * pixelRatio * (MOBILE ? 0.35 : 0.5)), height: Math.floor(innerHeight * pixelRatio * (MOBILE ? 0.35 : 0.5)) });
  scene.add(road.mesh);

  // bounds of the walkable neighborhood (for height field + sun shadow frustum)
  const bounds = new THREE.Box3();
  for (let s = 0; s <= layout.LENGTH; s += 2) {
    bounds.expandByPoint(layout.roadPoint(s, 22, 0)); bounds.expandByPoint(layout.roadPoint(s, -22, 0));
  }
  bounds.expandByPoint(layout.roadPoint(0, 0, 0).add(new THREE.Vector3(0, 0, 18)));
  bounds.min.y = 0; bounds.max.y = 16;

  status('Baking sky visibility…', 0.62);
  world.traverse(o => { if (o.isMesh) { o.castShadow = o.castShadow !== false; o.receiveShadow = true; } });
  ground.castShadow = false; ground.receiveShadow = false;
  shading.bakeHeightMap(renderer, world, bounds, 0.25);
  shading.patch(ground.material, { wet: false });
  shading.patchScene(world);

  status('Lighting…', 0.68);
  const rig = new LightRig(scene, shading);
  rig.addSun(sky.sunDir, bounds);
  const lightInfo = rig.build(lightDescs);
  renderer.shadowMap.needsUpdate = true;

  const post = new PostFX(renderer, Math.floor(innerWidth * pixelRatio), Math.floor(innerHeight * pixelRatio), { samples: P.has('nomsaa') || MOBILE ? 0 : 4 });
  if (MOBILE) post.params.ao = 0;
  const walk = new WalkController(camera, renderer.domElement, { colliders });
  walk.setView(parseFloat(P.get('s') ?? layout.START.s), parseFloat(P.get('off') ?? layout.START.offset), parseFloat(P.get('yaw') || '0'), parseFloat(P.get('pitch') || '0'));
  if (P.has('still')) walk.bobScale = 0;
  if (MOBILE) addJoystick(walk);

  status('Compiling shaders…', 0.8);
  await new Promise(r => requestAnimationFrame(r));
  try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn('compileAsync', e); }

  const buildMs = Math.round(performance.now() - t0);
  status(`Ready (${(buildMs / 1000).toFixed(1)} s)`, 1);
  $('loading').classList.add('done');
  walk.onLockChange = locked => $('hint').classList.toggle('hidden', locked || P.has('shot'));
  walk.onFallback = () => { // pointer lock refused (e.g. an embedded browser): drag to look instead
    $('hint').innerHTML = '<b>Drag</b> to look &nbsp;·&nbsp; <b>WASD</b> move &nbsp;·&nbsp; <b>←/→</b> turn &nbsp;·&nbsp; <b>Shift</b> jog';
    setTimeout(() => $('hint').classList.add('hidden'), 9000); // then get out of the frame
  };
  renderer.domElement.style.touchAction = 'none';
  if (P.has('shot')) $('hint').classList.add('hidden'); // clean frames for screenshots

  const clock = new THREE.Clock();
  let frames = 0, fpsT = 0, fps = 0;
  const hideInReflection = [rig.fx];
  renderer.info.autoReset = false;
  renderer.setAnimationLoop(() => {
    renderer.info.reset();
    const dt = clock.getDelta(), t = clock.elapsedTime;
    walk.update(dt);
    road.uniforms.uTime.value = t;
    for (const u of updaters) u(dt, t);
    post.render(scene, camera, dt, t, () => {
      if (!P.has('norefl')) road.renderReflection(renderer, scene, camera, P.has('fxrefl') ? [] : []);
    });
    frames++; fpsT += dt;
    if (fpsT > 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; if (P.has('debug')) $('debug').textContent = `${fps.toFixed(0)} fps  calls ${renderer.info.render.calls}  tris ${(renderer.info.render.triangles / 1e6).toFixed(2)}M`; }
  });
  void hideInReflection;

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    post.setSize(Math.floor(innerWidth * pixelRatio), Math.floor(innerHeight * pixelRatio));
    road.setSize(innerWidth * pixelRatio * 0.5, innerHeight * pixelRatio * 0.5);
  });

  // debugging / screenshot API
  window.alley = {
    THREE, scene, camera, renderer, post, road, shading, rig, sky, walk, layout, LIGHT_TUNING,
    setView: (s, off = 0, yaw = 0, pitch = 0) => { walk.setView(s, off, yaw, pitch); post.reset = true; },
    stats: () => ({ fps: Math.round(fps), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, buildMs, lights: lightInfo, errors: window.__errors, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries }),
    exposure: () => post.adapt[post.adaptIdx],
  };
  window.__ready = true;
}
/** On-screen joystick (bottom left) feeding walk.stick; swipe anywhere else on the canvas to look. */
function addJoystick(walk) {
  const base = document.createElement('div'), knob = document.createElement('div');
  base.id = 'stick'; knob.id = 'knob'; base.appendChild(knob); document.body.appendChild(base);
  const R = 46; let id = null, cx = 0, cy = 0;
  const set = (x, y) => {
    let dx = x - cx, dy = y - cy; const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    walk.stick.x = dx / R; walk.stick.y = dy / R;
  };
  base.addEventListener('pointerdown', e => {
    e.preventDefault(); id = e.pointerId; base.setPointerCapture(id);
    const r = base.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; set(e.clientX, e.clientY);
  });
  base.addEventListener('pointermove', e => { if (e.pointerId === id) set(e.clientX, e.clientY); });
  const end = e => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; walk.stick.x = walk.stick.y = 0; };
  base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
  const hint = document.getElementById('hint');
  hint.innerHTML = '<b>Joystick</b> to walk &nbsp;·&nbsp; <b>swipe</b> to look';
  setTimeout(() => hint.classList.add('hidden'), 7000);
}

main();
