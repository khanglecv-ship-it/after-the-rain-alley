// Geometry helpers shared by all world modules.
// CONVENTION: all UVs are in METERS (1 UV unit = 1 m) so world textures tile at a real-world scale.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** Box with per-face UVs in meters. */
export function boxM(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    let su, sv;
    if (nx > 0.5) { su = d; sv = h; } else if (ny > 0.5) { su = w; sv = d; } else { su = w; sv = h; }
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  return g;
}
/** Plane (XY, facing +Z) with UVs in meters. */
export function planeM(w, h, sx = 1, sy = 1) {
  const g = new THREE.PlaneGeometry(w, h, sx, sy);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  return g;
}
/** Cylinder with UVs in meters (u around circumference, v along height). */
export function cylM(rt, rb, h, seg = 12, hseg = 1, open = false) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, hseg, open);
  const uv = g.attributes.uv, circ = Math.PI * (rt + rb);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
/** Applies a transform (position, rotation euler, scale) to a geometry and returns it. */
export function xf(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
  return g.applyMatrix4(m);
}

/**
 * Collects geometries per material and merges them into one Mesh per material.
 * Usage: const b = new MeshBucket(); b.add(geom, mat, matrix?); const group = b.build('name');
 */
export class MeshBucket {
  constructor() { this.map = new Map(); }
  add(geometry, material, matrix = null) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!this.map.has(material)) this.map.set(material, []);
    this.map.get(material).push(g);
  }
  build(name = 'merged', { castShadow = true, receiveShadow = true } = {}) {
    const group = new THREE.Group();
    group.name = name;
    for (const [mat, geoms] of this.map) {
      // merge in chunks to keep individual buffers reasonable
      for (let i = 0; i < geoms.length; i += 4000) {
        const merged = mergeGeometries(geoms.slice(i, i + 4000), false);
        if (!merged) continue;
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow;
        mesh.name = `${name}:${mat.name || mat.type}`;
        group.add(mesh);
      }
    }
    return group;
  }
}
export { mergeGeometries, mergeVertices };
