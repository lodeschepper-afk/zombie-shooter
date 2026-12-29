// The ground of the park: height, a splat of seven photographed grounds in one texture array, and the pond.
import * as THREE from 'three';
import { fbm, rnd, rr } from './world-kit.js';
import { asset } from './bin.js';
import { BX, BZ, PLAY, POND, PLAZA, SKATE, CAROUSEL, SHELTERS, TREEHOUSE, MAZE, MAZE_MID, pathAt, oval } from './park-map.js';

const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const HALF = 92, CELL = 0.5, N = HALF * 2 / CELL + 1, MS = 768, MH = 96;
const FLAT = [[PLAY.x, PLAY.z, 15, 12], [PLAZA.x, PLAZA.z, 12, 11], [SKATE.x, SKATE.z, SKATE.w, SKATE.d], [CAROUSEL.x, CAROUSEL.z, 5.5, 5.5], [TREEHOUSE.x, TREEHOUSE.z, 3, 3], [37, 38, 4, 4], [-33.5, 31, 14, 14], ...SHELTERS.map((s) => [s.x + s.dir * 0.6, s.z, 5.4, 3.8]), [30, 6.4, 3, 3], [47, 1, 4, 4], [-8, -52, 2, 2]];
function raw(x, z) {
  let flat = 1; for (const [cx, cz, w, d] of FLAT) flat = Math.min(flat, ss(0, 6, Math.max(Math.abs(x - cx) - w, Math.abs(z - cz) - d, 0)));
  let h = ((fbm(x * 0.04 + 31, z * 0.04 + 8, 3) - 0.5) * 2.4 + (fbm(x * 0.3, z * 0.3, 2) - 0.5) * 0.14) * flat;
  const o = oval(POND, x, z); if (o < 1.9) { h *= ss(1, 1.9, o); const e = o + (fbm(x * 0.16 + 5, z * 0.16, 2) - 0.5) * 0.22; h -= POND.depth * ss(1.12, 0.72, e); }
  const d = Math.max(Math.abs(x) - BX - 2, Math.abs(z) - BZ - 2, 0); if (d > 0) h += (1.4 + 1.6 * fbm(x * 0.05, z * 0.05 + 9, 2)) * ss(0, 14, d);
  return h;
}
export function createHeights() {
  const H = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = raw(i * CELL - HALF, j * CELL - HALF);
  return (x, z) => { const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL; if (!(fx >= 0 && fz >= 0 && fx < N - 1 && fz < N - 1)) return raw(x, z); const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i; return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + N] * (1 - u) + H[k + N + 1] * u) * v; };
}
const rag = (x, z, k = 1) => (fbm(x * 0.4 + 9, z * 0.4, 3) - 0.5) * k;
const cobble = (x, z) => ss(0.35, -0.35, Math.hypot(x - PLAZA.x, z - PLAZA.z) - PLAZA.r + rag(x, z, 1.2));
const conc = (x, z) => Math.max(ss(0.12, -0.12, Math.max(Math.abs(x - SKATE.x) - SKATE.w, Math.abs(z - SKATE.z) - SKATE.d)), ss(0.1, -0.1, Math.hypot(x - CAROUSEL.x, z - CAROUSEL.z) - CAROUSEL.r - 1.1));
export const slabAt = (x, z) => Math.max(cobble(x, z), conc(x, z));

const LAYERS = ['gras', 'blad', 'pad', 'zand', 'steen', 'beton'], GRAS = 0;
async function stack(suffix, srgb, size, aniso) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true }), data = new Uint8Array(size * size * 4 * LAYERS.length);
  const pics = await Promise.all(LAYERS.map((n) => new THREE.ImageLoader().loadAsync(asset(`./assets/park/${n}_${suffix}.webp`)))); pics.forEach((p, i) => { g.drawImage(p, 0, 0, size, size); data.set(g.getImageData(0, 0, size, size).data, i * size * size * 4); });
  const t = new THREE.DataArrayTexture(data, size, size, LAYERS.length); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t;
}

/** shade: [x, z, r] of the trees, occ: [x0, x1, z0, z1, dark] at the foot of things. Returns how much grass grows where. */
export async function createParkGround(scene, tex, quality, heightAt, shade, occ) {
  const size = quality.tier === 'low' ? 512 : 1024, [dT, nT] = await Promise.all([stack('d', 1, size, quality.anisotropy || 4), stack('n', 0, size, quality.anisotropy || 4)]);
  const A = new Uint8Array(MS * MS * 4), B = new Uint8Array(MS * MS * 4), grass = new Float32Array(MS * MS), ao = new Float32Array(MS * MS).fill(1), leaf = new Float32Array(MS * MS), I = (v) => (v + MH) / (2 * MH) * MS;
  const each = (x0, x1, z0, z1, f) => { for (let j = Math.max(0, Math.floor(I(z0))); j <= Math.min(MS - 1, Math.ceil(I(z1))); j++) for (let i = Math.max(0, Math.floor(I(x0))); i <= Math.min(MS - 1, Math.ceil(I(x1))); i++) f(j * MS + i, (i + 0.5) / MS * 2 * MH - MH, (j + 0.5) / MS * 2 * MH - MH); };
  for (const [x0, x1, z0, z1, k] of occ) each(x0 - 0.8, x1 + 0.8, z0 - 0.8, z1 + 0.8, (q, x, z) => { const d = Math.max(x0 - x, x - x1, z0 - z, z - z1, 0); ao[q] = Math.min(ao[q], k + (1 - k) * ss(0, 0.8, d)); });
  for (const [x, z, r] of shade) each(x - r * 1.5, x + r * 1.5, z - r * 1.5, z + r * 1.5, (q, a, b) => { const d = Math.hypot(a - x, b - z); leaf[q] = Math.max(leaf[q], ss(r * 1.45, r * 0.4, d)); ao[q] *= 1 - 0.35 * ss(1.4, 0.3, d); });
  each(-MH, MH, -MH, MH, (q, x, z) => {
    const r = rag(x, z, 1.3), path = ss(0.45, -0.45, pathAt(x, z) + r), sand = ss(1.03, 0.97, oval(PLAY, x, z) + r * 0.04), co = cobble(x, z), be = conc(x, z), out = ss(0, 3, Math.max(Math.abs(x) - BX, Math.abs(z) - BZ)), o = oval(POND, x, z), wet = ss(1.22, 1.0, o + r * 0.08);
    const mz = Math.max(MAZE.x0 - x, x - MAZE.x0 - MAZE.n * MAZE.s, MAZE.z0 - z, z - MAZE.z0 - MAZE.m * MAZE.s), maze = ss(0.6, -0.6, mz), hut = Math.min(...SHELTERS.map((s) => Math.max(Math.abs(x - s.x - s.dir * 2) - 4.2, Math.abs(z - s.z) - 2.2)));
    const p = Math.max(path, maze * 0.86, ss(0.8, -0.6, hut + r), ss(4.2, 3.2, Math.hypot(x - 37, z - 38) + r)) * (1 - sand), l = Math.max(Math.min(1, leaf[q] * 0.75 + ss(0.52, 0.7, fbm(x * 0.12 + 70, z * 0.12, 3)) * 0.35), out);
    A[q * 4] = p * 255; A[q * 4 + 1] = sand * 255; A[q * 4 + 2] = ao[q] * 255; A[q * 4 + 3] = l * 255; B[q * 4] = co * 255; B[q * 4 + 1] = be * 255; B[q * 4 + 2] = wet * 255; B[q * 4 + 3] = 255;
    grass[q] = ss(0.36, 0.6, fbm(x * 0.13 + 80, z * 0.13 + 31, 3) + 0.08 + 0.2 * ss(1.35, 1.12, o)) * (1 - Math.min(1, p * 1.5)) * (1 - sand) * (1 - Math.max(co, be)) * (1 - l * 0.55) * (o < 0.98 ? 0 : 1) * (ao[q] < 0.9 && l < 0.2 ? 0.2 : 1) * (1 - out);
  });
  const mask = (d) => { const t = new THREE.DataTexture(d, MS, MS); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }, mA = mask(A), mB = mask(B);

  const S = quality.tier === 'low' ? 160 : quality.tier === 'medium' ? 210 : 300, pos = new Float32Array((S + 1) ** 2 * 3), nor = new Float32Array(pos.length), idx = [], map = (t) => { const a = Math.abs(t); return Math.sign(t) * (a < 0.84 ? a / 0.84 * 66 : 66 + (a - 0.84) / 0.16 * 60 + ((a - 0.84) / 0.16) ** 3 * 160); };
  for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) { const x = map(i / S * 2 - 1), z = map(j / S * 2 - 1), k = (j * (S + 1) + i) * 3, e = 0.4, nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e), l = Math.hypot(nx, 2 * e, nz); pos.set([x, heightAt(x, z), z], k); nor.set([nx / l, 2 * e / l, nz / l], k); if (i < S && j < S) { const v = k / 3; idx.push(v, v + S + 1, v + 1, v + 1, v + S + 1, v + S + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { dT: { value: dT }, nT: { value: nT }, mA: { value: mA }, mB: { value: mB }, noiseT: { value: tex.noise } });
    s.vertexShader = 'varying vec3 vWP;\n' + s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n vWP = transformed;');
    s.fragmentShader = `precision highp sampler2DArray; varying vec3 vWP; uniform sampler2DArray dT, nT; uniform sampler2D mA, mB, noiseT; float gRough; vec2 gN; float gOcc; vec3 gC, gP; float gH;
 void lay(float i, vec2 u, float w, vec3 tint){ if (w < 0.004) return; vec3 c = texture(dT, vec3(u, i)).rgb * tint; float l = dot(c, vec3(0.33)); float k = smoothstep(0.32, 0.68, w + (l - gH) * 1.1 * (1.0 - abs(w * 2.0 - 1.0))); vec3 p = texture(nT, vec3(u, i)).rgb; gC = mix(gC, c, k); gP = mix(gP, p, k); gH = mix(gH, l, k); }\n` + s.fragmentShader
      .replace('#include <map_fragment>', `
 vec2 P = vWP.xz; float dist = length(vViewPosition); vec4 nA = texture2D(noiseT, P * 0.013), nB = texture2D(noiseT, P * 0.071), nC = texture2D(noiseT, P * 0.4);
 vec2 mu_ = P / ${(2 * MH).toFixed(1)} + 0.5; vec4 a = texture2D(mA, mu_), b = texture2D(mB, mu_); vec2 u1 = P * 0.33, u2 = mat2(0.8, 0.6, -0.6, 0.8) * P * 0.13 + 0.37;
 float far = clamp(smoothstep(0.35, 0.65, nB.r) * 0.6 + smoothstep(10.0, 40.0, dist) * 0.5, 0.0, 1.0);
 gC = mix(texture(dT, vec3(u1, 0.0)).rgb, texture(dT, vec3(u2, 0.0)).rgb, far); gP = mix(texture(nT, vec3(u1, 0.0)).rgb, texture(nT, vec3(u2, 0.0)).rgb, far); gC *= mix(vec3(0.62, 0.86, 0.42), vec3(0.95, 1.02, 0.6), nB.g); gH = dot(gC, vec3(0.33));
 float rg = (nC.r - 0.5) * 0.5 + (nB.b - 0.5) * 0.3;
 lay(1.0, mat2(0.94, -0.34, 0.34, 0.94) * P * 0.36, clamp(a.a + rg * step(0.02, a.a), 0.0, 1.0), vec3(1.0));
 lay(2.0, P * 0.4, clamp(a.r + rg * a.r, 0.0, 1.0), vec3(0.98, 0.9, 0.78));
 lay(3.0, P * 0.3, clamp(a.g * 1.1 + rg * 0.25 * a.g, 0.0, 1.0), vec3(1.85, 1.62, 1.22));
 lay(4.0, P * 0.36, clamp(b.r + rg * 0.4 * b.r, 0.0, 1.0), vec3(0.95));
 lay(5.0, P * 0.3, clamp(b.g, 0.0, 1.0), vec3(1.7, 1.66, 1.58));
 float litter = smoothstep(0.62, 0.7, nC.g * 0.6 + nB.r * 0.45) * (1.0 - a.a) * (1.0 - b.b) * (1.0 - a.g * 0.6); lay(1.0, P * 0.42, litter * 0.72, vec3(1.15, 1.0, 0.8));
 gC *= mix(0.78, 1.16, nA.r) * mix(0.88, 1.1, nB.r); gC *= mix(1.0, 0.42, b.b);
 gN = (gP.rg * 2.0 - 1.0) * mix(1.1, 0.3, smoothstep(5.0, 40.0, dist)); gRough = clamp(gP.b * 1.05, 0.5, 1.0) * mix(1.0, 0.72, b.b); gOcc = a.b; diffuseColor.rgb = gC * mix(0.7, 1.0, a.b);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gN.x, 0.0, gN.y, 0.0)).xyz);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gOcc; reflectedLight.indirectSpecular *= gOcc * gOcc * 0.5;');
  };
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'terrain'; m.matrixAutoUpdate = false; m.renderOrder = 50; scene.add(m);
  return grass;
}

export function createPond(scene, tex, quality) {
  const time = { value: 0 }, mat = new THREE.MeshStandardMaterial({ color: 0x141a10, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.86, envMapIntensity: 1.15 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uT = time; s.uniforms.noiseT = { value: tex.noise }; s.vertexShader = 'varying vec3 vWP;\n' + s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = 'varying vec3 vWP; uniform float uT; uniform sampler2D noiseT;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', `
 { vec2 P = vWP.xz; float e = 0.02; vec2 a = P * 0.09 + uT * vec2(0.010, 0.006), b = P * 0.23 - uT * vec2(0.013, -0.009);
   float h = texture2D(noiseT, a).r + 0.5 * texture2D(noiseT, b).g, hx = texture2D(noiseT, a + vec2(e, 0.0)).r + 0.5 * texture2D(noiseT, b + vec2(e, 0.0)).g, hz = texture2D(noiseT, a + vec2(0.0, e)).r + 0.5 * texture2D(noiseT, b + vec2(0.0, e)).g;
   normal = normalize(normal + (viewMatrix * vec4(h - hx, 0.0, h - hz, 0.0)).xyz * 0.22); }`);
  };
  const g = new THREE.CircleGeometry(1, 48); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, mat); m.scale.set(POND.rx * 1.12, 1, POND.rz * 1.12); m.position.set(POND.x, POND.level, POND.z); m.receiveShadow = true; m.name = 'pond'; m.renderOrder = 70; m.raycast = () => {}; scene.add(m); return time;
}
