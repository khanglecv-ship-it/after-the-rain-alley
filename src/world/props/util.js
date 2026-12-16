// Shared helpers for the props module: fast geometry accumulation (one mesh per material),
// tubes / lathes / cards with meter UVs, catenary curves, value noise, small math helpers.
import * as THREE from 'three';
import { makeRng, rand, pick } from '../layout.js';
export { makeRng, rand, pick };

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3();
const _m3 = new THREE.Matrix3();

/** Matrix from position / euler / scale. */
export function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
}
/** Matrix from an origin and three (orthonormal) axes. */
export function basisM(origin, X, Y, Z) { return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(origin); }
/** Frame whose +Z points along `dir` (horizontalised unless keepY), +Y up. */
export function frameFromDir(origin, dir, keepY = false) {
  const Z = dir.clone(); if (!keepY) Z.y = 0; Z.normalize();
  const X = new THREE.Vector3().crossVectors(UP, Z).normalize();
  const Y = new THREE.Vector3().crossVectors(Z, X).normalize();
  return { origin: origin.clone(), X, Y, Z, m: basisM(origin, X, Y, Z),
    p(x, y, z) { return origin.clone().addScaledVector(X, x).addScaledVector(Y, y).addScaledVector(Z, z); },
    d(x, y, z) { return new THREE.Vector3().addScaledVector(X, x).addScaledVector(Y, y).addScaledVector(Z, z); } };
}

/** Indexed geometry accumulator. */
export class Builder {
  constructor(withColor = false) { this.p = []; this.n = []; this.u = []; this.i = []; this.c = withColor ? [] : null; }
  get count() { return this.p.length / 3; }
  v(x, y, z, nx, ny, nz, u, w, col) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, w);
    if (this.c) { if (col) this.c.push(col.r, col.g, col.b); else this.c.push(1, 1, 1); }
    return this.p.length / 3 - 1;
  }
  t(a, b, c) { this.i.push(a, b, c); }
  addGeometry(g, m = null, col = null) {
    const pos = g.attributes.position;
    if (!g.attributes.normal) g.computeVertexNormals();
    const nor = g.attributes.normal, uv = g.attributes.uv;
    const nm = m ? _m3.getNormalMatrix(m) : null;
    const flip = m ? m.determinant() < 0 : false;
    const base = this.count;
    for (let k = 0; k < pos.count; k++) {
      _v.fromBufferAttribute(pos, k); if (m) _v.applyMatrix4(m);
      _n.fromBufferAttribute(nor, k); if (nm) _n.applyMatrix3(nm).normalize();
      this.v(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0, col);
    }
    const idx = g.index, n = idx ? idx.count : pos.count;
    for (let k = 0; k < n; k += 3) {
      const a = idx ? idx.getX(k) : k, b = idx ? idx.getX(k + 1) : k + 1, c = idx ? idx.getX(k + 2) : k + 2;
      if (flip) this.i.push(base + a, base + c, base + b); else this.i.push(base + a, base + b, base + c);
    }
  }
  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/** One Builder per material; build() -> Group with one Mesh per material. */
export class Buckets {
  constructor() { this.map = new Map(); this.noShadow = new Set(); this.noReceive = new Set(); }
  b(mat) {
    let x = this.map.get(mat);
    if (!x) { x = new Builder(!!mat.vertexColors); this.map.set(mat, x); }
    return x;
  }
  add(g, mat, m = null, col = null) { this.b(mat).addGeometry(g, mat.vertexColors ? m : m, col); return this; }
  build(name) {
    const group = new THREE.Group(); group.name = name;
    let tris = 0;
    for (const [mat, b] of this.map) {
      if (!b.count) continue;
      const geo = b.toGeometry();
      tris += b.i.length / 3;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `${name}:${mat.name || mat.type}`;
      mesh.castShadow = !this.noShadow.has(mat);
      mesh.receiveShadow = !this.noReceive.has(mat);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    group.userData.triangles = tris;
    return group;
  }
}

/** Tube along a polyline (parallel-transport frames). radius: number | array | (t, i) => r. UVs in meters. */
export function tube(b, pts, radius, radial = 4, { capStart = false, capEnd = false, col = null, seam = true } = {}) {
  const n = pts.length;
  if (n < 2) return;
  const T = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)];
    T[i] = new THREE.Vector3().subVectors(c, a).normalize();
  }
  const nrm = Math.abs(T[0].y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  nrm.addScaledVector(T[0], -nrm.dot(T[0])).normalize();
  const bin = new THREE.Vector3();
  const ringN = seam ? radial + 1 : radial;
  const base = b.count;
  let len = 0;
  const rAt = (i) => typeof radius === 'function' ? radius(i / (n - 1), i) : (Array.isArray(radius) ? radius[i] : radius);
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      len += pts[i].distanceTo(pts[i - 1]);
      nrm.addScaledVector(T[i], -nrm.dot(T[i]));
      if (nrm.lengthSq() < 1e-8) nrm.set(T[i].y, -T[i].x, 0);
      nrm.normalize();
    }
    bin.crossVectors(T[i], nrm);
    const r = rAt(i), p = pts[i], circ = Math.PI * 2 * r;
    for (let j = 0; j < ringN; j++) {
      const a = (j / radial) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const nx = nrm.x * ca + bin.x * sa, ny = nrm.y * ca + bin.y * sa, nz = nrm.z * ca + bin.z * sa;
      b.v(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, (j / radial) * circ, len, col);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const j1 = seam ? j + 1 : (j + 1) % radial;
      const a = base + i * ringN + j, c = base + i * ringN + j1;
      const d = base + (i + 1) * ringN + j, e = base + (i + 1) * ringN + j1;
      b.t(a, c, d); b.t(c, e, d);
    }
  }
  const cap = (i, sign) => {
    const p = pts[i], r = rAt(i), t = T[i];
    const nx = t.x * sign, ny = t.y * sign, nz = t.z * sign;
    const center = b.v(p.x, p.y, p.z, nx, ny, nz, 0, 0, col);
    const s0 = b.count;
    for (let j = 0; j < radial; j++) {
      const k = base + i * ringN + j;
      b.v(b.p[k * 3], b.p[k * 3 + 1], b.p[k * 3 + 2], nx, ny, nz, 0, 0, col);
    }
    for (let j = 0; j < radial; j++) {
      const a = s0 + j, c = s0 + (j + 1) % radial;
      if (sign > 0) b.t(center, a, c); else b.t(center, c, a);
    }
  };
  if (capStart) cap(0, -1);
  if (capEnd) cap(n - 1, 1);
}

/** Lathe geometry with UVs in meters. profile: [[r, y], ...] bottom -> top faces outward. */
export function latheM(profile, seg = 12, phiStart = 0, phiLength = Math.PI * 2) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
  const g = new THREE.LatheGeometry(pts, seg, phiStart, phiLength);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  let rmax = 0; for (const p of pts) rmax = Math.max(rmax, p.x);
  const uv = g.attributes.uv, np = pts.length;
  for (let i = 0; i < uv.count; i++) {
    const j = i % np;
    uv.setXY(i, uv.getX(i) * phiLength * rmax, cum[j]);
  }
  return g;
}

/** Box between two points (long axis along p0->p1), cross-section w (side) x h (up-ish). */
export function beamM(p0, p1, w, h, upHint = UP) {
  const d = new THREE.Vector3().subVectors(p1, p0), L = d.length();
  const Z = d.clone().normalize();
  let X = new THREE.Vector3().crossVectors(upHint, Z);
  if (X.lengthSq() < 1e-6) X.set(1, 0, 0);
  X.normalize();
  const Y = new THREE.Vector3().crossVectors(Z, X).normalize();
  const g = new THREE.BoxGeometry(w, h, L);
  const uv = g.attributes.uv, nn = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nn.getX(i)), ny = Math.abs(nn.getY(i));
    let su, sv; if (nx > 0.5) { su = L; sv = h; } else if (ny > 0.5) { su = w; sv = L; } else { su = w; sv = h; }
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  const mid = p0.clone().add(p1).multiplyScalar(0.5);
  g.applyMatrix4(basisM(mid, X, Y, Z));
  return g;
}

/** Points of a sagging wire between a and b (parabolic approximation of a catenary). */
export function sagPoints(a, b, sagRatio, segLen = 1.0, minSeg = 4) {
  const span = Math.hypot(b.x - a.x, b.z - a.z);
  const L = a.distanceTo(b);
  const n = Math.max(minSeg, Math.ceil(L / segLen));
  const sag = sagRatio * span;
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const p = a.clone().lerp(b, t);
    p.y -= 4 * sag * t * (1 - t);
    pts.push(p);
  }
  return pts;
}

/** Quad card: center c, normal nrm (front face), up hint, size w x h; uv spans [0,us]x[0,vs]. Normals blended toward `bendN`. */
export function card(b, c, nrm, upHint, w, h, us, vs, bendN = null, bend = 0, col = null) {
  _t.copy(upHint).addScaledVector(nrm, -upHint.dot(nrm));
  if (_t.lengthSq() < 1e-6) _t.set(1, 0, 0).addScaledVector(nrm, -nrm.x);
  _t.normalize();
  const bx = new THREE.Vector3().crossVectors(_t, nrm); // right
  let nx = nrm.x, ny = nrm.y, nz = nrm.z;
  if (bendN && bend > 0) {
    nx = nx * (1 - bend) + bendN.x * bend; ny = ny * (1 - bend) + bendN.y * bend; nz = nz * (1 - bend) + bendN.z * bend;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  }
  const hw = w / 2, hh = h / 2;
  const base = b.count;
  const P = (sx, sy) => [c.x + bx.x * sx * hw + _t.x * sy * hh, c.y + bx.y * sx * hw + _t.y * sy * hh, c.z + bx.z * sx * hw + _t.z * sy * hh];
  let q = P(-1, -1); b.v(q[0], q[1], q[2], nx, ny, nz, 0, 0, col);
  q = P(1, -1); b.v(q[0], q[1], q[2], nx, ny, nz, us, 0, col);
  q = P(1, 1); b.v(q[0], q[1], q[2], nx, ny, nz, us, vs, col);
  q = P(-1, 1); b.v(q[0], q[1], q[2], nx, ny, nz, 0, vs, col);
  b.t(base, base + 1, base + 2); b.t(base, base + 2, base + 3);
}

/** Random unit vector. */
export function randUnit(rng, out = new THREE.Vector3()) {
  const u = rng() * 2 - 1, a = rng() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  return out.set(s * Math.cos(a), u, s * Math.sin(a));
}

// ---- value noise ----
function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(xf), v = s(yf), w = s(zf);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
           l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
export function fbm3(x, y, z, oct = 3) {
  let a = 0, f = 1, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) { a += amp * noise3(x * f, y * f, z * f); tot += amp; f *= 2.03; amp *= 0.5; }
  return a / tot;
}

/** Canvas helper. */
export function makeCanvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
export function canvasTex(c, { srgb = true, repeat = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
