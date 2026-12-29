// Small helpers: seeded random, and building one mesh with vertex colours out of simple shapes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const turn = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };
export function seeded(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const GEO = {
  ball: (r = 1, n = 14) => new THREE.SphereGeometry(r, n, Math.round(n * 0.7)), box: (x, y, z) => new THREE.BoxGeometry(x, y, z),
  tube: (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), cone: (r, h, n = 12) => new THREE.ConeGeometry(r, h, n),
  pill: (r, h, n = 10) => new THREE.CapsuleGeometry(r, h, 5, n), ring: (r, t, a = Math.PI * 2) => new THREE.TorusGeometry(r, t, 8, 18, a), ico: (r, d = 2) => new THREE.IcosahedronGeometry(r, d),
};
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), C = new THREE.Color();
/** One part: [shape, args, colour, position, rotation, scale]. */
export function part([shape, args, color, p = [0, 0, 0], r = [0, 0, 0], s = 1]) {
  let g = typeof shape === 'string' ? GEO[shape](...args) : shape.clone(); if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(k === 'color' && color === null)) g.deleteAttribute(k);
  g.applyMatrix4(M.compose(new THREE.Vector3(...p), Q.setFromEuler(EU.set(...r)), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s)));
  if (color !== null) { C.set(color); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) C.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
  return g;
}
export const bake = (parts) => mergeGeometries(parts.map(part));
export const paint = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, ...o });
export function mesh(parts, mat, shadow = true) { const m = new THREE.Mesh(Array.isArray(parts) ? bake(parts) : parts, mat); m.castShadow = shadow; m.receiveShadow = true; return m; }
