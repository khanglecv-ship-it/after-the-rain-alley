# After the Rain — a residential alley at dusk (Three.js)

A real-time, first-person walk through a narrow Japanese residential alley just after rain, at the
moment golden hour turns into blue hour. Everything (geometry, textures, sky, clouds) is generated
in code at load time; there are no downloaded assets.

## Run

No build step. Serve the folder over HTTP and open `index.html`:

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1 -Port 8080
```

Then open http://localhost:8080/. Three.js r170 is loaded from the jsDelivr CDN.

**Controls:** click to capture the mouse (or drag to look where the browser refuses mouse capture, such as embedded browser panes) · WASD or ↑/↓ to walk · ←/→ or Q/E to turn · Shift to jog · Esc to release.

## URL options (for lookdev / screenshots)

| Param | Effect |
|---|---|
| `s`, `off`, `yaw`, `pitch` | start position along the alley (m), lateral offset (m), view angles (deg) |
| `still` | disable head bob |
| `shot` | keep the drawing buffer and hide the controls hint (clean screenshots) |
| `debug` | fps / draw calls / triangles overlay |
| `mods=arch,props` | which world modules to build (`none` = sky + road only) |
| `fov` | vertical field of view (default 72°) |
| `sky` | sky cube resolution (default 1024) |
| `norefl`, `nomsaa` | disable planar road reflection / MSAA |
| `pr` | max pixel ratio (default 1) |

From the console: `alley.setView(s, off, yawDeg, pitchDeg)`, `alley.stats()`, `alley.post.params`
(exposure key, bloom, grain, distortion, AO, tone mapping), `alley.LIGHT_TUNING`.

`dev.html?m=arch|props|textures|all` builds one world module in isolation with placeholder lighting.

## How it is built

**Rendering (`src/render/`)**
- `sky.js` — twilight sky gradient plus ray-marched volumetric cumulonimbus towers, cumulus and
  high cirrus (Wrenninge multiple-scattering approximation, dual-lobe phase, light marching toward a
  sun 1.2° above the horizon). Baked once, in tiles, into an HDR cube map that drives the background,
  the PMREM image-based lighting and the haze color.
- `shading.js` — a layer injected into every PBR material:
  - **Global illumination**: sky IBL occluded by a top-down height field of the neighborhood
    (horizon-based sky visibility), with the blocked sky replaced by first-bounce light from the
    surrounding walls; specular occlusion along the reflection vector; up to 64 virtual point lights
    (instant radiosity): bounce light from every street-light / headlight pool, and window spill.
  - Post-rain wetness: darker, glossier horizontal surfaces, splash zone at wall bases, streaks.
  - Exponential height fog colored by the sky cube (aerial perspective in humid air).
- `road.js` — wet asphalt: puddles collect in low spots of a height map, drying wheel tracks and
  patches, drip ripples, and a planar reflection with roughness-driven mip blur and vertical streaking.
- `lights.js` — low sun with fitted shadow frustum, real spot/point lights for the important sources,
  VPLs for the rest, mist glow halos and faint volumetric headlight beams. Shadows are static and
  rendered once.
- `post.js` — HDR pipeline: MSAA scene target, SSAO, GPU auto exposure (center-weighted log average
  with temporal adaptation), physically based bloom, wide-angle barrel distortion with lateral
  chromatic aberration, vignette, ACES (or AgX) tone mapping, split-tone grade, film grain.
- `walk.js` — body-cam walk: footstep-synced head bob, handheld micro-shake, corridor collision.

**World (`src/world/`)**
- `layout.js` — the shared plan: curved centerline, lots, poles, lamps, trees, car.
- `materials.js` + `textures/` — material keys and procedurally generated texture sets.
- `arch/` — houses, apartment, block walls, fences, gateposts, gutters, AC units, U-channels.
- `props/` — utility poles, power lines and service drops, streetlights, trees, pots, car, vending
  machine, curve mirror, road markings.

## Reference images and screenshots

`refs/` holds the reference images generated with ChatGPT and used for lookdev (wide alley view,
ground-level material study, thunderhead and wire silhouettes). `shots/` holds frames captured from
the running scene during the lookdev walk-through (start view, mid-alley pine, looking up at the
wires, pole close-up, oncoming car).

## Performance and known limits

About 2.0 M triangles and ~430 draw calls per frame (the planar road reflection re-renders the scene),
16 real lights (a few of them casting shadows) plus ~40 VPLs. Building the world takes 1–2 s once textures are
generated; a background tab is throttled by the browser and loads much more slowly.

- Lighting is static (baked shadows, fixed sun): the sky does not animate through blue hour.
- Close to the oncoming car its headlights flood the frame, as a body cam would; ~30 m away they read
  as two lamps with wet-road streaks.
- Foliage cards look clumpy up close and don't sway; thin wires can shimmer at a distance.
