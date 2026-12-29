// Heightfield, splat-mapped ground, dry grass and dust.
import * as THREE from 'three';
import { fbm, vnoise, rnd, rr } from './world-kit.js';
import { sunDir, FOG } from './world-mat.js';

export const BX = 72, BZ = 84;            // playable half extents
const HALF = 116, CELL = 0.5, N = (HALF * 2) / CELL + 1; // cached height grid
const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// flat building pads: cx, cz, half w, half d
const PADS = [[-20, -9, 8.5, 6.5], [20, -20, 7.5, 5.5], [-12.7, 36.5, 5.4, 3.8], [21.7, -33.5, 5.4, 3.8],
  [57, -14, 14.5, 25], [55, 44, 12, 9.5], [-55, 50, 12.5, 11], [-59.2, -2, 5.4, 3.8], [42, -68, 30, 3], [30, -56, 4, 4], [-48, -67, 13, 10], [20, 66, 14, 9], [14.6, 38, 8.4, 6.4]];

function rawHeight(x, z) {
  let flat = 1;
  for (const [cx, cz, w, d] of PADS) { const e = Math.max(Math.abs(x - cx) - w, Math.abs(z - cz) - d, 0); flat = Math.min(flat, ss(0, 5, e)); }
  const yard = 0.25 + 0.75 * ss(11, 20, Math.abs(x));
  let h = flat === 0 ? 0 : ((fbm(x * 0.045 + 7, z * 0.045 + 3, 3) - 0.5) * 1.7 + (fbm(x * 0.35, z * 0.35, 2) - 0.5) * 0.16) * flat * yard;
  const qx = Math.max(Math.abs(x) - (BX - 8), 0), qz = Math.max(Math.abs(z) - (BZ - 8), 0), d = Math.hypot(qx, qz) - 7;
  if (d > 0) {
    let top = 2.2 + 5 * fbm(x * 0.05 + 40, z * 0.05 + 9, 3);
    top *= 1 - 0.5 * ss(-14, 14, x);                    // keep the sun side low
    top *= 1 - 0.65 * Math.exp(-(((x + 4) / 16) ** 2)) * ss(10, -10, z); // gap towards the mountains
    const up = ss(0, 11, d), down = 1 - 0.8 * ss(16, 40, d);
    h += top * up * down + (fbm(x * 0.22, z * 0.22, 3) - 0.5) * 1.6 * up * down;
  }
  const far = Math.hypot(x, z);
  if (far > 150) h += (fbm(x * 0.008 + 3, z * 0.008, 3) - 0.55) * 14 * ss(150, 370, far) - ss(150, 840, far) * 4;
  return h;
}

export function createHeights() {
  const H = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = rawHeight(i * CELL - HALF, j * CELL - HALF);
  const heightAt = (x, z) => {
    const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    if (!(fx >= 0 && fz >= 0 && fx < N - 1 && fz < N - 1)) return rawHeight(x, z);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + N] * (1 - u) + H[k + N + 1] * u) * v;
  };
  return heightAt;
}

const MS = 768, MH = 96; // mask size, half extent in metres
// concrete: the yard, the south road, and roads and yards of the outer zones: cx, cz, half w, half d
const SLABS = [[1, 28, 4, 16], [-1, -8, 11, 21], [1, 62, 3.6, 24], [34, -8, 25, 2.6], [57, -14, 13, 23], [-36, -1, 26, 2.4], [-46, 47, 7, 4], [-24, 47, 24, 2.2], [20, 66, 13, 8], [40, 45, 10, 2.4], [30, -56, 3, 3], [4, -58, 2.4, 14]];
export const slabAt = (x, z) => { // cracked concrete with a ragged edge
  let m = 1e9; for (const [cx, cz, w, d] of SLABS) m = Math.min(m, Math.max(Math.abs(x - cx) - w, Math.abs(z - cz) - d));
  if (m > 3.4) return 0; if (m < -3.4) return 1;
  return ss(0.8, -0.8, m + (fbm(x * 0.25 + 50, z * 0.25, 3) - 0.5) * 5);
};
export function createGround(scene, tex, quality, heightAt, occluders, clumps) {
  // mask: r slab, g gravel, b ambient occlusion, a grass density
  const ao = new Float32Array(MS * MS).fill(1), toI = (v) => (v + MH) / (2 * MH) * MS;
  for (const o of occluders) {
    const x0 = Math.max(0, Math.floor(toI(o[0]))), x1 = Math.min(MS - 1, Math.ceil(toI(o[1]))), z0 = Math.max(0, Math.floor(toI(o[2]))), z1 = Math.min(MS - 1, Math.ceil(toI(o[3])));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) ao[j * MS + i] = Math.min(ao[j * MS + i], o[4]);
  }
  const blur = (src, r) => { for (const [s, t] of [[1, MS], [MS, 1]]) { const out = new Float32Array(src.length);
    for (let l = 0; l < MS; l++) { let sum = 0; const at = (k) => src[l * t + Math.max(0, Math.min(MS - 1, k)) * s];
      for (let k = -r; k <= r; k++) sum += at(k);
      for (let k = 0; k < MS; k++) { out[l * t + k * s] = sum / (2 * r + 1); sum += at(k + r + 1) - at(k - r); } }
    src = out; } return src; };
  const a1 = blur(blur(ao, 1), 1), a2 = blur(blur(ao, 4), 3);
  const data = new Uint8Array(MS * MS * 4), grass = new Float32Array(MS * MS);
  for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) {
    const x = (i + 0.5) / MS * 2 * MH - MH, z = (j + 0.5) / MS * 2 * MH - MH, k = j * MS + i;
    const slab = slabAt(x, z), path = Math.exp(-(((x - 1 - Math.sin(z * 0.09) * 3) / 3.2) ** 2)) * ss(BZ, BZ - 10, Math.abs(z));
    const grav = Math.max(ss(0.5, 0.66, fbm(x * 0.09 + 20, z * 0.09 + 11, 4)), path * 0.7);
    const g = ss(0.46, 0.66, fbm(x * 0.11 + 80, z * 0.11 + 31, 4)) * (1 - slab * 0.93) * (1 - path * 0.8) * (ao[k] < 1 ? 0 : 1);
    grass[k] = g; const occ = Math.min(a1[k], a2[k] * 0.6 + 0.4);
    data[k * 4] = slab * 255; data[k * 4 + 1] = grav * 255; data[k * 4 + 2] = occ * 255; data[k * 4 + 3] = g * 255;
  }
  const mask = new THREE.DataTexture(data, MS, MS); mask.magFilter = THREE.LinearFilter; mask.minFilter = THREE.LinearMipmapLinearFilter; mask.generateMipmaps = true; mask.needsUpdate = true;

  // non-uniform grid: dense in the yard, stretching to the horizon
  const S = quality.tier === 'low' ? 186 : 286, pos = new Float32Array((S + 1) ** 2 * 3), nor = new Float32Array(pos.length), idx = [];
  const map = (t) => { const a = Math.abs(t); return Math.sign(t) * (a < 0.76 ? a / 0.76 * 94 : 94 + ((a - 0.76) / 0.24) ** 2.6 * 1078 + (a - 0.76) * 94); };
  for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) {
    const x = map(i / S * 2 - 1), z = map(j / S * 2 - 1), k = (j * (S + 1) + i) * 3, e = Math.max(0.4, Math.hypot(x, z) * 0.012);
    pos[k] = x; pos[k + 1] = heightAt(x, z); pos[k + 2] = z;
    let nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e); const l = Math.hypot(nx, 2 * e, nz);
    nor[k] = nx / l; nor[k + 1] = 2 * e / l; nor[k + 2] = nz / l;
    if (i < S && j < S) { const v = k / 3; idx.push(v, v + S + 1, v + 1, v + 1, v + S + 1, v + S + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const lowQ = quality.tier === 'low';
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { gAd: { value: tex.gA_d }, gAn: { value: tex.gA_n }, gBd: { value: tex.gB_d }, gBn: { value: tex.gB_n }, gCd: { value: tex.gC_d }, gCn: { value: tex.gC_n }, maskT: { value: mask }, noiseT: { value: tex.noise } });
    s.vertexShader = 'varying vec3 vWP;\n' + s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n vWP = transformed;');
    s.fragmentShader = `varying vec3 vWP; uniform sampler2D gAd,gAn,gBd,gBn,gCd,gCn,maskT,noiseT; float gRough; vec2 gN; float gOcc;\n` + s.fragmentShader
      .replace('#include <map_fragment>', `
 vec2 P = vWP.xz; float dist = length(vViewPosition);
 vec4 nA = texture2D(noiseT, P * 0.013), nB = texture2D(noiseT, P * 0.071), nC = texture2D(noiseT, P * 0.4);
 vec4 mk = vec4(0.0, smoothstep(0.45, 0.7, nA.g), 1.0, 0.0);
 vec2 mu_ = P / ${(2 * MH).toFixed(1)} + 0.5; float inM = smoothstep(${MH - 1}.0, ${MH - 6}.0, max(abs(P.x), abs(P.y)));
 mk = mix(mk, texture2D(maskT, mu_), inM);
 vec2 uA = P * 0.31, uA2 = mat2(0.8, 0.6, -0.6, 0.8) * P * 0.117 + 0.37, uB = mat2(0.94, -0.34, 0.34, 0.94) * P * 0.37, uC = P * 0.205;
 vec3 cA = texture2D(gAd, uA).rgb, cA2 = texture2D(gAd, uA2).rgb; vec3 pA = texture2D(gAn, uA).rgb, pA2 = texture2D(gAn, uA2).rgb;
 float mA = clamp(smoothstep(0.35, 0.65, nB.r) * 0.75 + smoothstep(12.0, 45.0, dist) * 0.5, 0.0, 1.0);
 cA = mix(cA, cA2, mA); pA = mix(pA, pA2, mA);
 vec3 cB = texture2D(gBd, uB).rgb, pB = texture2D(gBn, uB).rgb;
 float lA = dot(cA, vec3(0.33)), lB = dot(cB, vec3(0.33));
 float wB = smoothstep(0.35, 0.65, mk.g + (lB - lA) * 0.9 + (nC.r - 0.5) * 0.5);
 vec3 col = mix(cA, cB * vec3(0.95, 0.88, 0.8), wB), pn = mix(pA, pB, wB);
 if (mk.r > 0.01) {
  vec3 cC = texture2D(gCd, uC).rgb, pC = texture2D(gCn, uC).rgb; float lC = dot(cC, vec3(0.33));
  float wC = smoothstep(0.4, 0.62, mk.r - (0.16 - lC) * 2.6 * (1.0 - 0.3 * mk.r) + (nB.g - 0.62) * 0.9 + (nC.b - 0.5) * 0.35);
  cC *= vec3(1.06, 1.02, 0.98) * mix(0.72, 1.12, nB.b); col = mix(col, cC, wC); pn = mix(pn, pC, wC);
 }
 col *= mix(0.72, 1.18, nA.r) * mix(0.84, 1.1, nB.r);
 col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))) * vec3(1.05, 0.97, 0.84), 0.38);
 col = mix(col, vec3(0.20, 0.145, 0.075), mk.a * 0.35);
 gN = (pn.rg * 2.0 - 1.0) * mix(1.05, 0.28, smoothstep(5.0, 45.0, dist)); gRough = clamp(pn.b * 1.05, 0.45, 1.0); gOcc = mk.b;
 diffuseColor.rgb = col * mix(0.75, 1.0, mk.b);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gN.x, 0.0, gN.y, 0.0)).xyz);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gOcc; reflectedLight.indirectSpecular *= gOcc * gOcc * 0.6;');
  };
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = !lowQ; m.name = 'terrain'; m.matrixAutoUpdate = false; scene.add(m);

  const wind = createGrass(scene, tex, quality, heightAt, grass, clumps);
  return { wind };
}

function bladeClump(blades, spread, hMin, hMax, w, segs, bend) {
  const pos = [], nor = [], col = [], idx = [], sway = [];
  for (let b = 0; b < blades; b++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * spread, bx = Math.cos(a) * r, bz = Math.sin(a) * r, h = rr(hMin, hMax), dir = rnd() * 6.283, face = dir + rr(-0.6, 0.6) + 1.57;
    const lean = rr(0.15, 1) * bend * h, tone = rr(0.7, 1.15), wx = Math.cos(face) * w * rr(0.6, 1.2), wz = Math.sin(face) * w, base = pos.length / 3, warm = rnd();
    for (let s = 0; s <= segs; s++) { const t = s / segs, q = t * t, tip = s === segs, W = (1 - t * 0.75) * 0.5;
      const x = bx + Math.cos(dir) * lean * q, z = bz + Math.sin(dir) * lean * q, y = h * (t - 0.18 * bend * q);
      const c = tone * (0.32 + 0.68 * t);
      for (const sd of tip ? [0] : [-1, 1]) { pos.push(x + wx * W * sd, y, z + wz * W * sd); nor.push(Math.cos(dir) * 0.35, 0.92, Math.sin(dir) * 0.35); sway.push(q * h);
        col.push(c * (0.37 + warm * 0.09), c * (0.265 + warm * 0.04), c * (0.115 + (1 - warm) * 0.04)); } }
    for (let s = 0; s < segs; s++) { const v = base + s * 2; if (s < segs - 1) idx.push(v, v + 1, v + 3, v, v + 3, v + 2); else idx.push(v, v + 1, v + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setIndex(idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1));
  return g;
}

/** green: [r, g, b] over the dry colour of the blades. */
const amountNear = (q) => (q.grass ?? 1) < 0.5;
export function createGrass(scene, tex, quality, heightAt, dens, extra, green = [1, 1, 1], share = 1, C = 16, skip = null, near2 = amountNear(quality)) {
  const time = { value: 0 }, amount = quality.grass ?? 1; if (amount <= 0) return time;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uT = time; s.uniforms.noiseT = { value: tex.noise };
    s.vertexShader = `attribute float sway; uniform float uT; uniform sampler2D noiseT; varying float vH;\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
 vec3 rt = instanceMatrix[3].xyz; float gust = textureLod(noiseT, rt.xz * 0.02 - vec2(uT * 0.045, uT * 0.02), 0.0).r;
 float far = smoothstep(${near2 ? '26.0, 40.0' : '48.0, 68.0'}, distance(rt.xz, cameraPosition.xz));
 vec3 wv = vec3(-0.8, 0.0, -0.35) * (gust * gust * 1.6) + vec3(sin(uT * 3.1 + rt.x * 2.0 + rt.z), 0.0, cos(uT * 2.6 + rt.z * 2.3)) * 0.10;
 transformed += (wv * sway) * mat3(instanceMatrix) / max(dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), 0.01);
 transformed *= 1.0 - far; vH = sway;`);
    s.fragmentShader = 'varying float vH;\n' + s.fragmentShader.replace('#include <normal_fragment_begin>', `
 vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
 #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
 { float tr = pow(max(dot(normalize(-vViewPosition), directionalLights[0].direction), 0.0), 4.0) * min(vH * 4.0, 1.0);
   reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * tr * 0.45; }
 #endif
 reflectedLight.indirectDiffuse *= 0.75;`);
  };
  const near = [bladeClump(amount > 0.5 ? 13 : 9, 0.2, 0.14, 0.42, 0.011, 2, 0.8), bladeClump(amount > 0.5 ? 20 : 12, 0.12, 0.3, 0.78, 0.012, 3, 0.75), bladeClump(amount > 0.5 ? 60 : 30, 0.2, 0.25, 0.62, 0.009, 2, 1.7)];
  const cells = new Map(), want = Math.round(52000 * amount * share), o = new THREE.Object3D(), c = new THREE.Color();
  const put = (x, z, type, sc) => { const k = type + '|' + Math.floor(x / C) + '|' + Math.floor(z / C); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([x, z, sc]); };
  for (let i = 0, tries = 0; i < want && tries < want * 12; tries++) {
    const x = rr(-88, 88), z = rr(-94, 94), d = dens[Math.floor((z + MH) / (2 * MH) * MS) * MS + Math.floor((x + MH) / (2 * MH) * MS)];
    if (rnd() > d * d * 1.1 + 0.012 || skip?.(x, z)) continue;
    const r = rnd(); put(x, z, r < 0.78 ? 0 : r < 0.965 ? 1 : 2, rr(0.65, 1.3) * (0.7 + 0.45 * d)); i++;
  }
  for (const [x, z, n, s] of extra) for (let i = 0; i < Math.ceil(n * Math.max(amount, 0.4)); i++) put(x + rr(-s, s), z + rr(-s, s), rnd() < 0.6 ? 0 : 1, rr(0.6, 1.25));
  for (const [k, list] of cells) {
    const m = new THREE.InstancedMesh(near[+k[0]], mat, list.length); let my = 0;
    list.forEach(([x, z, s], i) => { o.position.set(x, heightAt(x, z) - 0.02, z); my += o.position.y; o.rotation.set(0, rnd() * 6.283, 0); o.scale.set(s, s * rr(0.8, 1.2), s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); const t = rr(0.75, 1.15); m.setColorAt(i, c.setRGB(t * green[0], t * rr(0.95, 1.04) * green[1], t * rr(0.85, 1.05) * green[2])); });
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3((+k.split('|')[1] + 0.5) * C, my / list.length, (+k.split('|')[2] + 0.5) * C), C * 0.72 + 2);
    m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'grass'; m.raycast = () => {}; m.userData.far = near2 ? 42 : 70; scene.add(m);
    (time.meshes ||= []).push(m);
  }
  return time;
}

export function createDust(scene, tex, quality) {
  const n = Math.round(900 * (quality.particles ?? 1)); if (!n) return null;
  const p = new Float32Array(n * 3), r = new Float32Array(n); for (let i = 0; i < n; i++) { p.set([rnd(), rnd(), rnd()], i * 3); r[i] = rnd(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('r', new THREE.BufferAttribute(r, 1));
  const u = { uT: { value: 0 }, px: { value: 900 } };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u,
    vertexShader: `attribute float r; uniform float uT, px; varying float vA; void main(){
     vec3 B = vec3(22.0, 7.0, 22.0); vec3 q = position * B + vec3(-uT * (0.35 + r * 0.5), sin(uT * 0.3 + r * 40.0) * 0.4 + uT * 0.03, -uT * 0.2);
     vec3 w = cameraPosition + mod(q - cameraPosition, B) - B * 0.5; vec4 v = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * v;
     float d = -v.z; vec3 dir = normalize(w - cameraPosition); float s = pow(max(dot(dir, vec3(${sunDir.x.toFixed(4)}, ${sunDir.y.toFixed(4)}, ${sunDir.z.toFixed(4)})), 0.0), 4.0);
     vA = (0.05 + 0.9 * s) * smoothstep(0.6, 1.8, d) * smoothstep(11.0, 6.0, d) * (0.3 + 0.7 * r);
     gl_PointSize = clamp((0.006 + 0.012 * r * r) * px / max(d, 0.3), 1.0, 9.0); }`,
    fragmentShader: `varying float vA; void main(){ float a = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(vec3(1.0, 0.74, 0.45) * a * vA * 0.55, 1.0);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }` }));
  m.frustumCulled = false; m.name = 'dust'; m.raycast = () => {}; m.renderOrder = 5; scene.add(m);
  return u;
}
