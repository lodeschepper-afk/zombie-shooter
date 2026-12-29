// Autumn trees, hedges, reeds and falling leaves: branches grown by a few rules, leaves as photographed twigs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rnd, rr } from './world-kit.js';
import { asset } from './bin.js';

const V = THREE.Vector3, UP = new V(0, 1, 0);
const WIND = `
 #ifdef USE_INSTANCING
 vec3 rt = (instanceMatrix * vec4(transformed, 1.0)).xyz;
 #else
 vec3 rt = transformed;
 #endif
 transformed.xz += vec2(sin(uT * 1.3 + rt.x * 0.5 + rt.y), cos(uT * 1.1 + rt.z * 0.6 + rt.y * 0.7)) * 0.045 * sway + vec2(sin(uT * 4.1 + rt.x * 3.0), cos(uT * 3.7 + rt.z * 3.0)) * 0.012 * sway;`;

export async function plantMaterials(quality) {
  const L = new THREE.TextureLoader(), time = { value: 0 }, load = async (n, s) => { const t = await L.loadAsync(asset('./assets/park/' + n)); if (s) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = quality.anisotropy || 4; return t; };
  const [leaf, bd, bn, hedge, hedgeN] = await Promise.all([load('blad.webp', 1), load('schors_d.webp', 1), load('schors_n.webp'), load('heg_d.webp', 1), load('heg_n.webp')]); leaf.wrapS = leaf.wrapT = THREE.ClampToEdgeWrapping;
  const sway = (m, kind) => { m.onBeforeCompile = (s) => { s.uniforms.uT = time;
    s.vertexShader = 'attribute float sway; attribute float occ; varying float vO; uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vO = occ;' + WIND);
    if (kind === 'leaf') s.fragmentShader = 'varying float vO;\n' + s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;').replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(0.45, 1.0, vO);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
 #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
 { float back = max(dot(-normal, directionalLights[0].direction), 0.0), tr = pow(max(dot(normalize(-vViewPosition), directionalLights[0].direction), 0.0), 3.0); reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * (tr * 0.5 + back * 0.22) * vO; }
 #endif
 reflectedLight.indirectDiffuse *= mix(0.4, 1.0, vO);`); }; m.customProgramCacheKey = () => 'plant' + kind; return m; };
  const leaves = sway(new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, envMapIntensity: 0.7 }), 'leaf');
  const bark = new THREE.MeshStandardMaterial({ map: bd, roughness: 0.95, metalness: 0 }); // the relief of the bark is packed as xy + roughness
  bark.onBeforeCompile = (s) => { s.uniforms.bn = { value: bn }; s.fragmentShader = 'uniform sampler2D bn;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', `{ vec2 q = texture2D(bn, vMapUv).rg * 2.0 - 1.0; vec3 a = normalize(dFdx(-vViewPosition)), t = normalize(cross(normal, vec3(viewMatrix[1].xyz))); normal = normalize(normal + t * q.x * 0.9 + vec3(viewMatrix[1].xyz) * q.y * 0.6); }`); };
  return { leaves, bark, time, leaf, hedge, hedgeN };
}

/** Tapered tube along points [V, radius]. */
function tube(P, seg, vlen = 2.6) {
  const pos = [], nor = [], uv = [], idx = []; let run = 0; const d = new V(), a = new V(), b = new V(), n = new V();
  P.forEach(([p, r], i) => { d.copy(P[Math.min(P.length - 1, i + 1)][0]).sub(P[Math.max(0, i - 1)][0]).normalize(); a.crossVectors(d, Math.abs(d.y) > 0.9 ? new V(1, 0, 0) : UP).normalize(); b.crossVectors(d, a); if (i) run += p.distanceTo(P[i - 1][0]);
    const rep = Math.max(1, Math.round(P[0][1] * 6.28 / 1.4)); for (let k = 0; k <= seg; k++) { const t = k / seg * Math.PI * 2; n.copy(a).multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)); pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r); nor.push(n.x, n.y, n.z); uv.push(k / seg * rep, run / vlen); if (i && k) { const q = i * (seg + 1) + k; idx.push(q - 1, q, q - seg - 2, q, q - seg - 1, q - seg - 2); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
/** Collects crossed leaf cards. */
function cards() {
  const pos = [], nor = [], uv = [], sway = [], occ = [], idx = [], x = new V(), y = new V(), z = new V();
  return { add(p, size, n, o, dir, sw = 1) { const v = (rnd() * 4) | 0, u0 = (v & 1) * 0.5, v0 = (v >> 1) * 0.5; y.copy(dir).normalize(); x.set(rr(-1, 1), rr(-0.6, 0.6), rr(-1, 1)); x.addScaledVector(y, -x.dot(y)).normalize(); const k = pos.length / 3;
    for (const [a, b] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { pos.push(p.x + x.x * a * size + y.x * b * size, p.y + x.y * a * size + y.y * b * size, p.z + x.z * a * size + y.z * b * size); nor.push(n.x, n.y, n.z); uv.push(u0 + (a + 0.5) * 0.5, v0 + b * 0.5); sway.push(sw * (0.4 + b)); occ.push(o); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3); },
    geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1)); g.setAttribute('occ', new THREE.Float32BufferAttribute(occ, 1)); g.setIndex(idx); return g; } };
}
/** One kind of tree, about h metres high: trunk with branches, and the crown. */
function growTree(h, wide, n, size, segs, from = 0.27) {
  const parts = [], C = cards(), fork = h * rr(0.24, 0.32), r0 = h * 0.028, tips = [], lean = new V(rr(-0.04, 0.04), 1, rr(-0.04, 0.04)), c = new V(0, h * 0.64, 0), rx = h * 0.32 * wide, ry = h * 0.36;
  const at = (t) => new V(lean.x * h * t + Math.sin(t * 5) * h * 0.012, h * t, lean.z * h * t + Math.cos(t * 4) * h * 0.012); const T = [[at(-0.03), r0 * 1.9], [at(0.02), r0 * 1.35], [at(0.07), r0 * 1.08]]; for (let i = 2; i <= 8; i++) T.push([at(i / 9), r0 * (1.02 - i / 9 * 0.92)]); parts.push(tube(T, segs));
  const B = 9; for (let i = 0; i < B; i++) { const t = from + i / B * (0.77 - from), a = i * 2.4 + rr(-0.4, 0.4), p = at(t), L = rx * rr(0.75, 1.05) * (1 - Math.abs(t - 0.45) * 0.7), d = new V(Math.cos(a), rr(0.35, 0.75), Math.sin(a)).normalize(), m = p.clone().addScaledVector(d, L * 0.5), e = p.clone().addScaledVector(d, L); e.y += L * 0.22; const r = r0 * (0.5 - i / B * 0.28);
    parts.push(tube([[p, r], [m, r * 0.62], [e, r * 0.16]], Math.max(4, segs - 3))); tips.push(e, m); for (const s of [-1, 1]) { const q = m.clone().add(new V(-d.z * s, rr(0.1, 0.6), d.x * s).multiplyScalar(L * 0.42)); parts.push(tube([[m, r * 0.45], [q, r * 0.1]], 4)); tips.push(q); } }
  const p = new V(), nn = new V(), dir = new V(); const lumps = tips.map((t) => [t, rr(0.16, 0.25) * h]).concat([[at(0.86), h * 0.2], [at(0.72), h * 0.22]]);
  for (let i = 0; i < n; i++) { const [q, r] = lumps[i % lumps.length]; nn.set(rr(-1, 1), rr(-0.55, 1), rr(-1, 1)).normalize(); p.copy(q).addScaledVector(nn, r * Math.cbrt(rr(0.15, 1))); const out = dir.copy(p).sub(c).divide(new V(rx, ry, rx)), o = Math.min(1, 0.25 + 0.75 * Math.max(0, out.length() * 0.75 + out.y * 0.22)); const N2 = out.clone().multiplyScalar(0.75).add(nn.clone().multiplyScalar(0.45)).add(new V(0, 0.25, 0)).normalize(); dir.copy(nn).add(new V(rr(-0.5, 0.5), rr(-0.7, 0.25), rr(-0.5, 0.5))); C.add(p, size * rr(0.75, 1.25), N2, o, dir); }
  const wood = mergeGeometries(parts, false); return { wood, crown: C.geo(), h };
}
export const TINTS = [[0.62, 0.95, 0.34], [0.8, 0.98, 0.36], [1.25, 1.02, 0.36], [1.5, 0.82, 0.24], [1.5, 0.52, 0.2], [1.15, 0.42, 0.2], [1.1, 0.8, 0.42]];
/** list: [x, z, height, kind 0..3, tint, far]. */
export function plantTrees(scene, M, quality, heightAt, list) {
  const low = quality.tier === 'low', K = low ? 0.55 : quality.tier === 'medium' ? 0.8 : 1, kinds = [growTree(10, 1.05, 470 * K, 1.08, 8), growTree(10, 0.85, 430 * K, 1.05, 8), growTree(10, 1.25, 500 * K, 1.12, 8), growTree(10, 1, 130 * K, 2.3, 5), growTree(10, 1.1, 420 * K, 1.08, 9, 0.56)], o = new THREE.Object3D(), c = new THREE.Color(), bins = new Map();
  for (const t of list) { const k = (t[5] === 2 ? 4 : t[5] ? 3 : t[3] % 3) + '|' + Math.floor(t[0] / (t[5] ? 60 : 38)) + '|' + Math.floor(t[1] / (t[5] ? 60 : 38)); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(t); }
  for (const [k, L] of bins) { const T = kinds[+k[0]], w = new THREE.InstancedMesh(T.wood, M.bark, L.length), l = new THREE.InstancedMesh(T.crown, M.leaves, L.length);
    L.forEach(([x, z, h, , tint], i) => { const s = h / 10; o.position.set(x, heightAt(x, z) - 0.05, z); o.rotation.set(0, (x * 7.3 + z * 3.1) % 6.283, 0); o.scale.set(s * rr(0.92, 1.1), s, s * rr(0.92, 1.1)); o.updateMatrix(); w.setMatrixAt(i, o.matrix); l.setMatrixAt(i, o.matrix); const q = rr(0.85, 1.12), C = TINTS[tint % TINTS.length]; l.setColorAt(i, c.setRGB(C[0] * q, C[1] * q * rr(0.94, 1.05), C[2] * q)); w.setColorAt(i, c.setScalar(rr(0.55, 0.8))); });
    for (const m of [w, l]) { m.castShadow = +k[0] !== 3 || quality.tier === 'high'; m.receiveShadow = true; m.matrixAutoUpdate = false; m.raycast = () => {}; m.computeBoundingSphere(); m.name = 'trees'; scene.add(m); } l.renderOrder = 40; }
}
/** Clipped hedges along segments [x0, z0, x1, z1], t thick, h high: a dark core with twigs all over. */
export function plantHedges(scene, M, quality, heightAt, B, lists) {
  const K = quality.tier === 'low' ? 0.45 : quality.tier === 'medium' ? 0.75 : 1, bins = new Map(), p = new V(), n = new V(), d = new V();
  for (const { segs, t, h, tint, dens = 1 } of lists) for (const [x0, z0, x1, z1] of segs) {
    const L = Math.hypot(x1 - x0, z1 - z0) + t, ux = (x1 - x0) / (L - t), uz = (z1 - z0) / (L - t), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; const n0 = Math.max(1, Math.round(L / 6)), tone = rr(1.12, 1.32);
    for (let q = 0; q < n0; q++) { const w = L / n0, a = -L / 2 + (q + 0.5) * w, bx = cx + ux * a, bz = cz + uz * a, y = heightAt(bx, bz); B.box('hedge', bx, y - 0.4, bz, Math.abs(ux) * (w + 0.3) + Math.abs(uz) * (t - 0.12), h + 0.34, Math.abs(uz) * (w + 0.3) + Math.abs(ux) * (t - 0.12), { tint: tone, bevel: 0.1 }); }
    B.aabb(Math.min(x0, x1) - t / 2, Math.max(x0, x1) + t / 2, Math.min(z0, z1) - t / 2, Math.max(z0, z1) + t / 2, heightAt(cx, cz) - 0.5, heightAt(cx, cz) + h, 'dirt');
    const N = L * (h * 2 + t) * 7 * K * dens; for (let i = 0; i < N; i++) { const a = rr(-L / 2, L / 2), f = rnd() * (h * 2 + t), side = f < h ? 1 : f < h * 2 ? -1 : 0, y = side ? (f % h) : h, off = side ? side * t / 2 : rr(-t / 2, t / 2), x = cx + ux * a - uz * off, z = cz + uz * a + ux * off, k = Math.floor(x / 18) + '|' + Math.floor(z / 18) + '|' + tint; if (!bins.has(k)) bins.set(k, { C: cards(), tint }); n.set(-uz * side, side ? 0.35 : 1, ux * side).normalize(); d.copy(n).multiplyScalar(0.35).add(p.set(rr(-1, 1), rr(-0.2, 1), rr(-1, 1))); p.set(x, heightAt(x, z) + y - 0.12, z).addScaledVector(n, -0.12); bins.get(k).C.add(p, rr(0.24, 0.42), n, 0.35 + 0.65 * Math.min(1, y / (h * 0.8)), d, 0.25); } }
  for (const { C, tint } of bins.values()) { const m = new THREE.Mesh(C.geo(), tint2(M, tint)); m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.raycast = () => {}; m.name = 'hedge'; m.renderOrder = 30; scene.add(m); }
}
const TM = new Map(); function tint2(M, t) { if (!TM.has(t)) { const m = M.leaves.clone(); m.onBeforeCompile = M.leaves.onBeforeCompile; m.customProgramCacheKey = M.leaves.customProgramCacheKey; m.color.setRGB(...(t ? [0.42, 0.72, 0.2] : [0.36, 0.7, 0.2])); TM.set(t, m); } return TM.get(t); }

/** Leaves that come down around the viewer, turning as they fall. */
export function fallingLeaves(scene, M, quality) {
  const n = Math.round(150 * (quality.particles ?? 1)); if (n < 10) return null; const g = new THREE.InstancedBufferGeometry(), s = 0.055, r = new Float32Array(n * 4), time = { value: 0 }; g.setAttribute('position', new THREE.Float32BufferAttribute([-s, -s, 0, s, -s, 0, s, s, 0, -s, s, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (let i = 0; i < r.length; i++) r[i] = rnd(); g.setAttribute('r', new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uT: time }, vertexShader: `attribute vec4 r; uniform float uT; varying vec2 vP; varying vec3 vC; varying float vL;
 void main(){ vec3 B = vec3(30.0, 10.0, 30.0); float t = uT * (0.55 + 0.5 * r.w); vec3 q = r.xyz * B + vec3(-uT * 0.35 + sin(t * 1.7 + r.x * 20.0) * 0.5, -t * 0.8, cos(t * 1.4 + r.z * 20.0) * 0.5 - uT * 0.15); vec3 c = cameraPosition + mod(q - cameraPosition, B) - B * 0.5;
  bool in0 = abs(c.x + 32.5) < 4.2 && abs(c.z) < 3.0; float a = t * 3.0 + r.y * 30.0, b = t * 2.1 + r.x * 30.0; vec3 p = position * (0.6 + 0.8 * r.w); vP = position.xy / ${s.toFixed(3)}; p = vec3(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a), 0.0); p = vec3(p.x, p.y * cos(b), p.y * sin(b)); vL = 0.35 + 0.65 * abs(cos(b + a)); vC = mix(vec3(0.85, 0.36, 0.05), vec3(0.72, 0.55, 0.10), r.w); vec4 v = viewMatrix * vec4(c + p, 1.0); gl_Position = projectionMatrix * v; if (-v.z < 0.7 || in0) gl_Position.z = 9.0; }`,
    fragmentShader: `varying vec2 vP; varying vec3 vC; varying float vL; void main(){ vec2 p = vP; float w = (1.0 - p.y * p.y) * (0.62 - 0.18 * p.y); if (abs(p.x) > w) discard; gl_FragColor = vec4(vC * vL * (0.75 + 0.35 * step(0.06, abs(p.x))) * 1.3, 1.0);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }` })); m.frustumCulled = false; m.name = 'falling'; m.raycast = () => {}; scene.add(m); return time;
}
