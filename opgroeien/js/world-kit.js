// Geometry helpers: everything static is baked to world space and merged per material and grid cell.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const TILE = { conc: 3, plaster: 4.6, brick: 2.2, rust: 2, roof: 1.7, wood: 1.3, sack: 0.45, rock: 2.6, paint: 2.4, paintR: 2.4, paintB: 2.4, rubber: 1, hedge: 2.3, canvas: 1, pad: 1 }; // metres per repeat

let seed = 90210;
export const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export const rr = (a, b) => a + (b - a) * rnd();
export const setSeed = (s) => { seed = s; };
/** Runs decoration that draws a different amount of random numbers per quality tier without shifting what follows: every tier must get the same colliders. */
export const aside = (f) => { rnd(); const keep = seed; f(); seed = keep; };
let plain = false;
/** Low tier: slim boxes lose their chamfer (12 instead of 44 triangles). */
export const setPlain = (b) => { plain = b; };

// value noise / fbm on the CPU
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export function vnoise(x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y); let u = x - x0, v = y - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash(x0, y0), b = hash(x0 + 1, y0), c = hash(x0, y0 + 1), d = hash(x0 + 1, y0 + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y, o = 4) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x, y); t += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 5.7; } return s / t; };

// box with chamfered edges whose shading normals wrap around the edge
export function box(w, h, d, b = 0.012) {
  if (plain && Math.min(w, h, d) < 0.16) return new THREE.BoxGeometry(w, h, d);
  b = Math.min(b, w * 0.3, h * 0.3, d * 0.3);
  const X = w / 2, Y = h / 2, Z = d / 2, pos = [], nor = [], idx = [], id = {};
  const ax = [[0, 1, 2], [1, 2, 0], [2, 0, 1]], H = [X, Y, Z];
  for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
    const [n, u, v] = ax[a], base = pos.length / 3;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0]; p[n] = s * H[n]; p[u] = su * (H[u] - b); p[v] = sv * (H[v] - b); pos.push(...p);
      const q = [0, 0, 0]; q[n] = s; nor.push(...q);
      const c = [0, 0, 0]; c[n] = s; c[u] = su; c[v] = sv; id[a + '|' + c.join()] = pos.length / 3 - 1;
    }
    s > 0 ? idx.push(base, base + 1, base + 2, base, base + 2, base + 3) : idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const V = (i) => new THREE.Vector3().fromArray(pos, i * 3), A = new THREE.Vector3(), B = new THREE.Vector3();
  const tri = (i, j, k) => { const p = V(i); A.copy(V(j)).sub(p); B.copy(V(k)).sub(p); A.cross(B); p.add(V(j)).add(V(k)); A.dot(p) >= 0 ? idx.push(i, j, k) : idx.push(i, k, j); };
  for (let a = 0; a < 3; a++) { const o1 = (a + 1) % 3, o2 = (a + 2) % 3;
    for (const s1 of [1, -1]) for (const s2 of [1, -1]) {
      const k = (f, t) => { const c = [0, 0, 0]; c[a] = t; c[o1] = s1; c[o2] = s2; return id[f + '|' + c.join()]; };
      const p = k(o1, -1), q = k(o1, 1), r = k(o2, -1), t = k(o2, 1); tri(p, q, t); tri(p, t, r);
    } }
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) tri(id['0|' + [x, y, z]], id['1|' + [x, y, z]], id['2|' + [x, y, z]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

// per-triangle dominant axis projection, metres / tile, with a random offset. swap=true rotates the pattern 90 degrees
export function boxUV(g, tile, swap = false) {
  if (g.index) g = g.toNonIndexed();
  const p = g.attributes.position, uv = new Float32Array(p.count * 2), ou = rnd(), ov = rnd();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c);
    const x = Math.abs(b.x), y = Math.abs(b.y), z = Math.abs(b.z), ax = x > y && x > z ? 0 : y > z ? 1 : 2;
    for (let k = 0; k < 3; k++) { const j = i + k;
      let u = ax === 0 ? p.getZ(j) : p.getX(j), v = ax === 1 ? p.getZ(j) : p.getY(j);
      if (swap) { const t = u; u = v; v = t; }
      uv[j * 2] = u / tile + ou; uv[j * 2 + 1] = v / tile + ov; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export class Builder {
  constructor(heightAt) { this.h = heightAt; this.cells = new Map(); this.colliders = []; this.ladders = []; this.CELL = 40; }
  // geometry is consumed. o: {tint, occ, uv:'keep'|undefined, swap}
  add(g, mat, m, o = {}) {
    if (o.uv === 'keep') { if (g.index) g = g.toNonIndexed(); } else g = boxUV(g, TILE[mat], o.swap);
    g.applyMatrix4(m);
    const p = g.attributes.position, N = g.attributes.normal, n = p.count, col = new Float32Array(n * 3), aux = new Float32Array(n * 2);
    const t = o.tint ?? rr(0.86, 1.06), T = Array.isArray(t) ? t : [t, t, t]; let cx = 0, cz = 0;
    for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); cx += x; cz += z;
      col[i * 3] = T[0]; col[i * 3 + 1] = T[1]; col[i * 3 + 2] = T[2]; aux[i * 2] = Math.max(0, y - this.h(x, z)); aux[i * 2 + 1] = o.occDown !== undefined && N.getY(i) < -0.5 ? o.occDown : o.occ ?? 1; }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 2));
    const key = mat + '|' + Math.floor(cx / n / this.CELL) + '|' + Math.floor(cz / n / this.CELL);
    if (!this.cells.has(key)) this.cells.set(key, []);
    this.cells.get(key).push(g);
  }
  // oriented box prop, y = bottom
  box(mat, x, y, z, w, h, d, o = {}) {
    this.add(box(w, h, d, o.bevel), mat, mtx(x, y + h / 2, z, o.rx, o.ry, o.rz), o);
    if (o.solid) this.solid(x, z, w, d, y, y + h, o.ry || 0, o.solid);
  }
  // collider for a yaw-rotated footprint: split along its long axis into axis aligned pieces
  solid(x, z, w, d, y0, y1, ry, surface, thin) {
    const s = Math.abs(Math.sin(ry)), c = Math.abs(Math.cos(ry)), long = Math.max(w, d), sh = Math.min(w, d);
    const n = s < 0.02 || c < 0.02 ? 1 : Math.max(1, Math.min(8, Math.round(long / Math.max(sh, 0.3))));
    const a = w >= d ? ry : ry + Math.PI / 2, dx = Math.cos(a), dz = -Math.sin(a), L = long / n;
    const hx = (Math.abs(dx) * L + Math.abs(dz) * sh) / 2, hz = (Math.abs(dz) * L + Math.abs(dx) * sh) / 2;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) * L - long / 2; this.aabb(x + dx * t - hx, x + dx * t + hx, z + dz * t - hz, z + dz * t + hz, y0, y1, surface, thin); }
  }
  aabb(minX, maxX, minZ, maxZ, minY, maxY, surface, thin = false) { this.colliders.push({ minX, maxX, minZ, maxZ, minY, maxY, surface, thin }); }
  build(scene, M) {
    let tris = 0;
    for (const [k, list] of this.cells) {
      const g = mergeGeometries(list, false); list.forEach((q) => q.dispose()); tris += g.attributes.position.count / 3;
      const m = new THREE.Mesh(g, M[k.split('|')[0]]); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'static ' + k;
      scene.add(m);
    }
    this.cells.clear(); return tris;
  }
}
const E = new THREE.Euler(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
export const mtx = (x, y, z, rx = 0, ry = 0, rz = 0, s) => new THREE.Matrix4().compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), s ?? ONE);
// matrix that maps a unit Y cylinder/box of length 1 from a to b
export function between(a, b) {
  const d = b.clone().sub(a), l = d.length(); d.normalize();
  return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d), new THREE.Vector3(1, l, 1));
}
