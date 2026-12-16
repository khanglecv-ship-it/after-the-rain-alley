// Geometry kit for the architecture module.
// A fast per-material accumulator (like MeshBucket, but writes vertices directly into arrays and
// supports a transform stack), plus primitives whose UVs are in METERS.
// Transforms pushed on the stack must be rigid (rotation + translation, no scale).
import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
const UPY = new THREE.Vector3(0, 1, 0);

class Part {
  constructor(mat) { this.mat = mat; this.p = []; this.n = []; this.uv = []; this.idx = []; this.vc = 0; }
}

export class Kit {
  constructor(getMat) {
    this.getMat = getMat;
    this.parts = new Map();
    this.M = new THREE.Matrix4();
    this.e = this.M.elements;
    this.stack = [];
    this.uo = 0; this.vo = 0;      // UV offsets (per house variation)
  }
  mat(key, opts) { return typeof key === 'string' ? this.getMat(key, opts) : key; }
  part(mat) {
    const m = this.mat(mat);
    let P = this.parts.get(m);
    if (!P) { P = new Part(m); this.parts.set(m, P); }
    return P;
  }
  // ---- transform stack ----
  push(mat4) { this.stack.push(this.M.clone()); this.M.multiply(mat4); this.e = this.M.elements; return this; }
  pushT(x, y, z, ry = 0) { return this.push(_m.compose(_v.set(x, y, z), _q.setFromAxisAngle(UPY, ry), _one)); }
  pushTR(x, y, z, rx, ry, rz) { return this.push(_m.compose(_v.set(x, y, z), _q.setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), _one)); }
  /** Push an orthonormal basis: origin o, x axis ux, y axis uy (arrays). */
  pushBasis(o, ux, uy) {
    const x = new THREE.Vector3(...ux).normalize();
    const y = new THREE.Vector3(...uy);
    y.addScaledVector(x, -y.dot(x)).normalize();
    const z = new THREE.Vector3().crossVectors(x, y);
    const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(o[0], o[1], o[2]);
    return this.push(m);
  }
  pop() { this.M = this.stack.pop(); this.e = this.M.elements; return this; }
  /** World position of a local point under the current transform. */
  world(x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(this.M); }

  // ---- low level ----
  vert(P, x, y, z, nx, ny, nz, u, v) {
    const e = this.e;
    P.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    P.n.push(e[0] * nx + e[4] * ny + e[8] * nz, e[1] * nx + e[5] * ny + e[9] * nz, e[2] * nx + e[6] * ny + e[10] * nz);
    P.uv.push(u, v);
    return P.vc++;
  }
  tri3(P, a, b, c) { P.idx.push(a, b, c); }

  /** Auto planar UV (meters) in the current local frame, chosen from the face normal. */
  auv(x, y, z, nx, ny, nz) {
    if (Math.abs(ny) < 0.72) {
      const l = Math.hypot(nx, nz) || 1;
      return [x * (nz / l) - z * (nx / l) + this.uo, y + this.vo];
    }
    return [x + this.uo, (ny > 0 ? -z : z) + this.vo];
  }

  /** Quad a,b,c,d (CCW seen from the front). uvs optional [[u,v] x4]. */
  quad(mat, a, b, c, d, uvs = null) {
    const P = this.part(mat);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const pts = [a, b, c, d];
    const i0 = P.vc;
    for (let k = 0; k < 4; k++) {
      const p = pts[k];
      const t = uvs ? uvs[k] : this.auv(p[0], p[1], p[2], nx, ny, nz);
      this.vert(P, p[0], p[1], p[2], nx, ny, nz, t[0], t[1]);
    }
    P.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  tri(mat, a, b, c) {
    const P = this.part(mat);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i0 = P.vc;
    for (const p of [a, b, c]) { const t = this.auv(p[0], p[1], p[2], nx, ny, nz); this.vert(P, p[0], p[1], p[2], nx, ny, nz, t[0], t[1]); }
    P.idx.push(i0, i0 + 1, i0 + 2);
  }
  /** Convex polygon (CCW from front), fan triangulated. */
  poly(mat, pts) {
    const P = this.part(mat);
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i0 = P.vc;
    for (const p of pts) { const t = this.auv(p[0], p[1], p[2], nx, ny, nz); this.vert(P, p[0], p[1], p[2], nx, ny, nz, t[0], t[1]); }
    for (let i = 1; i < pts.length - 1; i++) P.idx.push(i0, i0 + i, i0 + i + 1);
  }

  /** Axis-aligned box in the local frame. skip: string of faces to omit: t b f(+z) k(-z) l(-x) r(+x). */
  box(mat, x0, y0, z0, x1, y1, z1, skip = '') {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (y0 > y1) [y0, y1] = [y1, y0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    if (!skip.includes('f')) this.quad(mat, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    if (!skip.includes('k')) this.quad(mat, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    if (!skip.includes('r')) this.quad(mat, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    if (!skip.includes('l')) this.quad(mat, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    if (!skip.includes('t')) this.quad(mat, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (!skip.includes('b')) this.quad(mat, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }
  /** Box by center + size. */
  boxC(mat, cx, cy, cz, w, h, d, skip = '') { this.box(mat, cx - w / 2, cy - h / 2, cz - d / 2, cx + w / 2, cy + h / 2, cz + d / 2, skip); }

  /** Oriented beam from a to b (local points), cross-section w (side) x h (along `up`). align: 0 center, 1 = bottom at line. */
  beam(mat, a, b, w, h, up = [0, 1, 0], skip = '', yAlign = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz);
    if (L < 1e-5) return;
    let ux = up[0], uy = up[1], uz = up[2];
    const d = (ux * dx + uy * dy + uz * dz) / L;
    if (Math.abs(d) > 0.999) { ux = 1; uy = 0; uz = 0; if (Math.abs(dx / L) > 0.9) { ux = 0; uz = 1; } }
    this.pushBasis(a, [dx, dy, dz], [ux, uy, uz]);
    const y0 = yAlign ? 0 : -h / 2;
    this.box(mat, 0, y0, -w / 2, L, y0 + h, w / 2, skip);
    this.pop();
  }

  /** Cylinder between two local points. */
  cyl(mat, a, b, r, seg = 8, caps = false, r2 = null) {
    const P = this.part(mat);
    const ax = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = ax.length(); if (L < 1e-5) return;
    ax.divideScalar(L);
    const t1 = Math.abs(ax.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const p1 = new THREE.Vector3().crossVectors(ax, t1).normalize();
    const p2 = new THREE.Vector3().crossVectors(ax, p1).normalize();
    const rb = r2 ?? r;
    const i0 = P.vc;
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const nx = p1.x * c + p2.x * s, ny = p1.y * c + p2.y * s, nz = p1.z * c + p2.z * s;
      this.vert(P, a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz, th * r, 0);
      this.vert(P, b[0] + nx * rb, b[1] + ny * rb, b[2] + nz * rb, nx, ny, nz, th * r, L);
    }
    for (let i = 0; i < seg; i++) { const k = i0 + i * 2; P.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    if (caps) {
      for (const [p, sgn, rr] of [[a, -1, r], [b, 1, rb]]) {
        const c0 = this.vert(P, p[0], p[1], p[2], ax.x * sgn, ax.y * sgn, ax.z * sgn, 0, 0);
        for (let i = 0; i <= seg; i++) {
          const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
          const ox = (p1.x * c + p2.x * s) * rr, oy = (p1.y * c + p2.y * s) * rr, oz = (p1.z * c + p2.z * s) * rr;
          this.vert(P, p[0] + ox, p[1] + oy, p[2] + oz, ax.x * sgn, ax.y * sgn, ax.z * sgn, c * rr, s * rr);
        }
        for (let i = 0; i < seg; i++) sgn > 0 ? P.idx.push(c0, c0 + 1 + i, c0 + 2 + i) : P.idx.push(c0, c0 + 2 + i, c0 + 1 + i);
      }
    }
  }
  /** Polyline pipe through local points with radius r (simple segments + no joints). */
  pipe(mat, pts, r, seg = 6) { for (let i = 0; i < pts.length - 1; i++) this.cyl(mat, pts[i], pts[i + 1], r, seg); }

  /**
   * Extrude a 2D profile (in the local YZ plane: [z, y] pairs) along local X from x0 to x1.
   * closed: connect last->first. smooth: average normals. caps: fan caps (convex profiles only).
   */
  extrudeX(mat, prof, x0, x1, { closed = false, smooth = false, caps = false } = {}) {
    const P = this.part(mat);
    const n = prof.length, segs = closed ? n : n - 1;
    let along = 0;
    for (let i = 0; i < segs; i++) {
      const a = prof[i], b = prof[(i + 1) % n];
      const dz = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dz, dy) || 1;
      // normal for profile walked CCW (in z-y plane viewed from +x): outward = (dy, -dz) in (z, y)
      let nz = dy / L, ny = -dz / L;
      const i0 = P.vc;
      this.vert(P, x0, a[1], a[0], 0, ny, nz, x0 + this.uo, along);
      this.vert(P, x1, a[1], a[0], 0, ny, nz, x1 + this.uo, along);
      this.vert(P, x1, b[1], b[0], 0, ny, nz, x1 + this.uo, along + L);
      this.vert(P, x0, b[1], b[0], 0, ny, nz, x0 + this.uo, along + L);
      P.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
      along += L;
    }
    if (caps) {
      const pts0 = prof.map(p => [x0, p[1], p[0]]);
      const pts1 = prof.map(p => [x1, p[1], p[0]]).reverse();
      this.poly(mat, pts0); this.poly(mat, pts1);
    }
  }

  /** Disc (n-gon) facing local +Z at z, center (cx, cy). */
  disc(mat, cx, cy, z, r, seg = 12, facing = 1) {
    const pts = [];
    for (let i = 0; i < seg; i++) { const t = (i / seg) * Math.PI * 2 * facing; pts.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r, z]); }
    this.poly(mat, pts);
  }

  /** Builds THREE meshes (one per material). */
  build(name, { castShadow = true, receiveShadow = true, noShadowKeys = [] } = {}) {
    const group = new THREE.Group();
    group.name = name;
    let tris = 0;
    for (const P of this.parts.values()) {
      if (!P.idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(P.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(P.uv, 2));
      g.setIndex(P.vc > 65535 ? new THREE.Uint32BufferAttribute(P.idx, 1) : new THREE.Uint16BufferAttribute(P.idx, 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const mesh = new THREE.Mesh(g, P.mat);
      const em = P.mat.emissiveIntensity > 0.01 && P.mat.emissive && (P.mat.emissive.r + P.mat.emissive.g + P.mat.emissive.b) > 0.01;
      mesh.castShadow = castShadow && !em && !P.mat.transparent && !noShadowKeys.includes(P.mat.name);
      mesh.receiveShadow = receiveShadow;
      mesh.name = `${name}:${P.mat.name || P.mat.type}`;
      tris += P.idx.length / 3;
      group.add(mesh);
    }
    group.userData.tris = tris;
    return group;
  }
}

// ---- small math helpers ----
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export function chance(rng, p) { return rng() < p; }
export function wpick(rng, items) { // [[value, weight], ...]
  let t = 0; for (const it of items) t += it[1];
  let r = rng() * t;
  for (const it of items) { r -= it[1]; if (r <= 0) return it[0]; }
  return items[items.length - 1][0];
}
