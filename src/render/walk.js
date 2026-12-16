// First-person "body cam" walking: pointer-lock mouse look (drag-to-look fallback where pointer lock
// is refused), WASD + ↑/↓ to move, ←/→ or Q/E to turn, Shift to jog,
// head bob synced to footsteps, handheld micro-shake, collision with the alley corridor.
import * as THREE from 'three';
import * as layout from '../world/layout.js';

function smoothNoise(t, seed) {
  // cheap 1D value noise
  const i = Math.floor(t), f = t - i;
  const h = n => { const x = Math.sin((n + seed * 17.3) * 127.1) * 43758.5453; return x - Math.floor(x); };
  const u = f * f * (3 - 2 * f);
  return (h(i) * (1 - u) + h(i + 1) * u) * 2 - 1;
}

export class WalkController {
  constructor(camera, dom, { colliders = [] } = {}) {
    this.camera = camera; this.dom = dom; this.colliders = colliders;
    this.yaw = 0; this.pitch = 0;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.keys = new Set();
    this.stepPhase = 0; this.bobAmp = 0; this.t = 0;
    this.enabled = false;
    this.bobScale = 1;
    this.dragLook = false;      // fallback when pointer lock is refused (embedded browsers, iframes)
    this.drag = null;
    this.turnRate = 0;
    this.stick = { x: 0, y: 0 };
    const fallback = () => { if (!this.dragLook) { this.dragLook = true; this.onFallback?.(); } };
    dom.addEventListener('click', () => {
      if (this.enabled || this.dragLook || !dom.requestPointerLock) return;
      try {
        const r = dom.requestPointerLock();
        if (r && typeof r.catch === 'function') r.catch(fallback);
      } catch (e) { fallback(); }
    });
    document.addEventListener('pointerlockerror', fallback);
    document.addEventListener('pointerlockchange', () => { this.enabled = document.pointerLockElement === dom; this.onLockChange?.(this.enabled); });
    document.addEventListener('mousemove', e => {
      if (!this.enabled) return;
      this.look(e.movementX * 0.0019, e.movementY * 0.0019);
    });
    // drag to look (always available without pointer lock)
    dom.addEventListener('pointerdown', e => {
      if (this.enabled || e.button !== 0) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      dom.setPointerCapture?.(e.pointerId);
    });
    dom.addEventListener('pointermove', e => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId || this.enabled) return;
      this.look((e.clientX - d.x) * 0.0042, (e.clientY - d.y) * 0.0042);
      d.x = e.clientX; d.y = e.clientY;
    });
    const endDrag = e => { if (this.drag && this.drag.id === e.pointerId) this.drag = null; };
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', endDrag);
    addEventListener('keydown', e => { this.keys.add(e.code); });
    addEventListener('keyup', e => { this.keys.delete(e.code); });
    addEventListener('blur', () => this.keys.clear());
  }

  /** Rotate the view: dx > 0 turns right, dy > 0 looks down (radians). */
  look(dx, dy) {
    this.yaw -= dx;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy, -1.35, 1.35);
  }

  /** Place at arc length s, lateral offset, yaw relative to the alley direction (deg), pitch (deg). */
  setView(s, offset = 0, yawDeg = 0, pitchDeg = 0) {
    const f = layout.frameAt(s);
    const p = layout.roadPoint(s, offset, 0);
    this.pos.set(p.x, 0, p.z);
    this.yaw = Math.atan2(-f.tan.x, -f.tan.z) + THREE.MathUtils.degToRad(yawDeg);
    this.pitch = THREE.MathUtils.degToRad(pitchDeg);
    this.vel.set(0, 0, 0);
    this.apply(0);
  }

  collide(p) {
    const rc = layout.toRoadCoords(p.x, p.z);
    const maxOff = layout.PROP_LINE + 0.15;
    const sMin = -2.2, sMax = layout.LENGTH + 4.8;
    let { s, offset } = rc;
    if (rc.s <= 0.01 || rc.s >= layout.LENGTH - 0.01) {
      // beyond the ends the LUT clamps; compute along the end tangent
      const end = rc.s <= 0.01 ? 0 : layout.LENGTH;
      const f = layout.frameAt(end);
      const d = new THREE.Vector3(p.x - f.pos.x, 0, p.z - f.pos.z);
      s = end + d.dot(f.tan); offset = d.dot(f.left);
    }
    const cs = THREE.MathUtils.clamp(s, sMin, sMax), co = THREE.MathUtils.clamp(offset, -maxOff, maxOff);
    if (cs !== s || co !== offset) {
      const f = layout.frameAt(THREE.MathUtils.clamp(cs, 0, layout.LENGTH));
      const base = f.pos.clone().addScaledVector(f.tan, cs - THREE.MathUtils.clamp(cs, 0, layout.LENGTH));
      const q = base.addScaledVector(f.left, co);
      p.x = q.x; p.z = q.z;
    }
    for (const c of this.colliders) {
      if (c.kind !== 'circle') continue;
      const dx = p.x - c.x, dz = p.z - c.z, rr = c.r + 0.28;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); p.x = c.x + dx / d * rr; p.z = c.z + dz / d * rr; }
    }
  }

  update(dt) {
    dt = Math.min(dt, 0.1);
    this.t += dt;
    const k = this.keys;
    const st = this.stick; // on-screen touch joystick, x/y in -1..1 (y < 0 = forward)
    const fwd = THREE.MathUtils.clamp((k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - st.y, -1, 1);
    const str = THREE.MathUtils.clamp((k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + st.x, -1, 1);
    // keyboard turning (←/→ or Q/E), eased so it feels like a body turning, not a snap
    const turn = (k.has('ArrowLeft') || k.has('KeyQ') ? 1 : 0) - (k.has('ArrowRight') || k.has('KeyE') ? 1 : 0);
    this.turnRate += (turn * 1.5 - this.turnRate) * (1 - Math.exp(-9 * dt));
    this.yaw += this.turnRate * dt;
    const run = k.has('ShiftLeft') || k.has('ShiftRight');
    const speed = run ? 3.1 : 1.35;
    const dir = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    const wish = dir.multiplyScalar(fwd).addScaledVector(right, str);
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed * Math.min(1, Math.hypot(fwd, str)));
    const accel = wish.lengthSq() > 0 ? 6.0 : 8.0;
    this.vel.lerp(wish, 1 - Math.exp(-accel * dt));
    const next = this.pos.clone().addScaledVector(this.vel, dt);
    this.collide(next);
    this.vel.copy(next).sub(this.pos).divideScalar(Math.max(dt, 1e-4));
    this.pos.copy(next);
    this.apply(dt);
  }

  apply(dt) {
    const v = Math.hypot(this.vel.x, this.vel.z);
    // footsteps: ~1.9 steps/s walking, ~2.7 jogging
    const stepRate = v < 0.05 ? 0 : THREE.MathUtils.mapLinear(Math.min(v, 3.1), 0, 3.1, 1.4, 2.7);
    this.stepPhase += stepRate * dt * Math.PI;           // one half-cycle per step
    const target = Math.min(1, v / 1.35) * this.bobScale;
    this.bobAmp += (target - this.bobAmp) * (1 - Math.exp(-5 * dt));
    const a = this.bobAmp, run = v > 2 ? 1.6 : 1.0;
    const bobY = Math.abs(Math.sin(this.stepPhase)) * 0.032 * a * run - 0.016 * a;
    const bobX = Math.sin(this.stepPhase * 0.5 * 2) * 0.012 * a * run;
    const roll = Math.sin(this.stepPhase) * 0.006 * a * run;
    // handheld / body-mounted micro motion (always on, stronger while moving)
    const t = this.t;
    const shake = 0.0018 + 0.003 * a;
    const nYaw = smoothNoise(t * 0.7, 1) * shake + smoothNoise(t * 2.3, 2) * shake * 0.35;
    const nPitch = smoothNoise(t * 0.8, 3) * shake + Math.cos(this.stepPhase * 2) * 0.004 * a;
    const nRoll = smoothNoise(t * 0.5, 4) * 0.004 + roll;
    const cam = this.camera;
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    cam.position.set(this.pos.x, layout.EYE_HEIGHT + bobY, this.pos.z).addScaledVector(right, bobX);
    cam.rotation.set(0, 0, 0);
    cam.rotation.order = 'YXZ';
    cam.rotation.y = this.yaw + nYaw;
    cam.rotation.x = this.pitch + nPitch;
    cam.rotation.z = nRoll;
    cam.updateMatrixWorld();
  }
}
