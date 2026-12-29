// Light and surfaces of the hospital. All light was computed beforehand (bron/bake): a light map for the building and a grid of
// light for everything that moves or stands in it. Three circuits (two flickering ones and the alarm) are kept apart, so they can change.
import * as THREE from 'three';
import { fetchBinary } from './bin.js';
import { BOUNDS } from './map.js';

const DIR = './assets/hospital/', NX = 210, NZ = 176, NY = 10, EM = '40.0';
const SX = BOUNDS.x1 - BOUNDS.x0, SZ = BOUNDS.z1 - BOUNDS.z0;
/** x, y: strength of the two flickering circuits, z: alarm, w: light where the surroundings were photographed. */
export const flick = new THREE.Vector4(1, 1, 0, 1);
flick.clone = function () { return this; }; // materials copy their uniforms: this one has to stay shared

const LIGHT = /* glsl */`
uniform highp sampler3D volA; uniform highp sampler3D volB; uniform vec4 uFlick;
vec3 volLight(vec3 p, vec3 n, out float mean) { // light that falls on a surface at p facing n
  vec3 q = p + n * 0.28, c = vec3((q.x - ${BOUNDS.x0.toFixed(1)}) / ${SX.toFixed(1)}, (q.z - ${BOUNDS.z0.toFixed(1)}) / ${SZ.toFixed(1)}, (q.y + 0.125) / 7.5);
  vec4 a = texture(volA, c), b = texture(volB, c); vec4 e = a * a * a * ${EM}; vec3 d = (b.xyz * 2.0 - 1.0) * 2.0;
  float f = b.w * b.w * b.w * ${EM}, fl = e.w * uFlick.x + f * uFlick.y; mean = dot(e.rgb, vec3(0.3, 0.6, 0.1)) + fl;
  return (e.rgb * max(0.12, 1.0 + dot(d, n)) + vec3(1.0, 0.98, 0.9) * fl * (1.0 + 0.6 * n.y)) + vec3(0.06, 0.066, 0.072);
}
`;

/** Every lit material in the game takes its indirect light from the grid; fog is thin dust in the colour of the corridors. */
export function installLight(tex) {
  const C = THREE.ShaderChunk; if (C.__hospital) return; C.__hospital = true;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogDir;\n#endif'; C.fog_vertex = '#ifdef USE_FOG\n vFogDir = mvPosition.xyz * mat3(viewMatrix);\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying vec3 vFogDir; uniform float fogDensity;\n#endif';
  C.fog_fragment = '#ifdef USE_FOG\n { float fd = length(vFogDir); gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1.0 - exp(-fd * fogDensity)); }\n#endif';
  C.lights_pars_begin = LIGHT + C.lights_pars_begin;
  C.lights_fragment_maps += /* glsl */`
#if defined( STANDARD ) && defined( RE_IndirectDiffuse ) && !defined( BAKED )
 { vec3 wP = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz, wN = inverseTransformDirection(geometryNormal, viewMatrix); float mean; vec3 li = volLight(wP, wN, mean);
   iblIrradiance = li;
   #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
   radiance *= mean / uFlick.w;
   #ifdef USE_CLEARCOAT
   clearcoatRadiance *= mean / uFlick.w;
   #endif
   #endif
 }
#endif
`;
  for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon']) if (THREE.ShaderLib[k]) Object.assign(THREE.ShaderLib[k].uniforms, { volA: { value: tex.volA }, volB: { value: tex.volB }, uFlick: { value: flick } });
}

export async function loadHospital(quality, onProgress) {
  const L = new THREE.TextureLoader(), an = quality.anisotropy || 4, tex = {}; let n = 0; const jobs = [];
  const img = (k, url, srgb, wrap = true, data = false) => jobs.push(L.loadAsync(url).then((t) => { if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = data ? 1 : an; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (data) { t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.flipY = false; } tex[k] = t; onProgress?.(++n / jobs.length); }));
  for (const k of ['plas', 'peel', 'floor', 'gar']) { img(k + '_d', DIR + k + '_d.webp', 1); if (k !== 'peel') img(k + '_n', DIR + k + '_n.webp', 0); }
  img('conc_d', './assets/world/conc_d.webp', 1); img('conc_n', './assets/world/conc_n.webp', 0); img('paint_n', './assets/world/paint_n.webp', 0); img('paint_arm', './assets/world/paint_arm.webp', 0);
  img('light', DIR + 'light.webp', 0, false, true); img('flick', DIR + 'flick.webp', 0, false, true); img('plan', DIR + 'plan.webp', 0, false, true);
  jobs.push(fetchBinary(DIR + 'volume.json').then((b) => { const m = NX * NZ * NY * 4; for (const [k, o] of [['volA', 0], ['volB', m]]) { const t = new THREE.Data3DTexture(new Uint8Array(b, o, m), NX, NZ, NY); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; t.clone = function () { return this; }; tex[k] = t; } tex.volume = new Uint8Array(b); }));
  await Promise.all(jobs); return tex;
}
/** Mean light at a point, for the lamp of the players and the sounds of the building. */
export function lightAt(tex, x, y, z) { const i = Math.max(0, Math.min(NX - 1, Math.floor((x - BOUNDS.x0) * 2))), j = Math.max(0, Math.min(NZ - 1, Math.floor((z - BOUNDS.z0) * 2))), k = Math.max(0, Math.min(NY - 1, Math.round((y - 0.25) / 0.75))), o = (k * NZ * NX + j * NX + i) * 4, c = (v) => (v / 255) ** 3 * 40, V = tex.volume, m = NX * NZ * NY * 4; return c(V[o]) * 0.3 + c(V[o + 1]) * 0.6 + c(V[o + 2]) * 0.1 + c(V[o + 3]) * flick.x + c(V[m + o + 3]) * flick.y; }

/** The lamps as seen from below: red steady, green and blue the flickering circuits. Reflected by the floors. */
function lampMap(lamps, rooms) {
  const c = document.createElement('canvas'), k = 8; c.width = 1024; c.height = 1024; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 1024); x.scale(1024 / SX, 1024 / SZ); x.translate(-BOUNDS.x0, -BOUNDS.z0); x.globalCompositeOperation = 'lighter';
  for (const r of rooms) for (const s of [r.sky, r.sky2]) if (s) { x.fillStyle = 'rgb(62,0,0)'; x.fillRect(s[0], s[2], s[1] - s[0], s[3] - s[2]); }
  for (const l of lamps) { if (l.kind === 'alarm') continue; x.fillStyle = { lamp: '#f00', flickA: '#0f0', flickB: '#00f' }[l.kind]; x.fillRect(l.x - l.a, l.z - l.b, l.a * 2, l.b * 2); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

const VARS = `varying vec3 vWP; varying vec3 vWN; varying vec2 vLM; varying float vSty; varying vec3 vTint;\n`;
const COMMON = /* glsl */`
uniform sampler2D lightT, flickT, noiseT, planT; vec3 gN; float gRough, gMetal; vec3 gEmit;
float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** 1 on the joints of a grid of size s, faded out where a joint is thinner than a pixel. */
float joints(vec2 p, vec2 s, float w) { vec2 f = fwidth(p) * 0.7, d = abs(fract(p / s - 0.5) - 0.5) * s, a = 1.0 - smoothstep(vec2(w) - f, vec2(w) + f, d); a *= min(vec2(1.0), w * 1.4 / max(f, 1e-5)); return max(a.x, a.y); }
vec2 planUV(vec2 p) { return vec2((p.x - ${BOUNDS.x0.toFixed(1)}) / ${SX.toFixed(1)}, (p.y - ${BOUNDS.z0.toFixed(1)}) / ${SZ.toFixed(1)}); }
vec3 bump(sampler2D t, vec2 uv, float k, out float r) { vec3 s = texture2D(t, uv).rgb; r = s.b; return vec3((s.rg * 2.0 - 1.0) * k, 0.0); }
`;
const FLOOR = /* glsl */`
uniform sampler2D floorD, floorN, garD, garN, lampT;
void surface(inout vec3 col) {
 vec2 P = vWP.xz; float r, s = floor(vSty + 0.5), wall = texture2D(planT, planUV(P)).r * 8.0; vec3 nn;
 vec4 nA = texture2D(noiseT, P * 0.043), nB = texture2D(noiseT, P * 0.21 + 0.3), nC = texture2D(noiseT, P * 0.9);
 vec3 d = texture2D(floorD, P * 0.42).rgb; float det = dot(d, vec3(0.33)) / 0.10; nn = bump(floorN, P * 0.42, 0.35, r); float grime = 0.0, gl = 0.32;
 if (s < 0.5 || s > 3.5) { // sheets of vinyl in squares, a darker band along the walls
  vec2 id = floor(P / 0.6); float h = hash1(id), j = joints(P, vec2(0.6), 0.0022); vec3 base = mix(vec3(0.40, 0.42, 0.36), vec3(0.47, 0.47, 0.41), h); if (h > 0.86) base *= 0.86;
  base *= 0.93 + 0.14 * step(0.5, fract(nC.b * 7.0)); // speckles in the material
  if (s > 3.5) { float q = hash1(id + 7.0); base = q < 0.2 ? vec3(0.62, 0.40, 0.30) : q < 0.4 ? vec3(0.30, 0.46, 0.50) : q < 0.6 ? vec3(0.62, 0.52, 0.26) : vec3(0.56, 0.53, 0.46); base *= 0.9 + 0.1 * h; }
  else { float band = smoothstep(0.36, 0.35, wall) + smoothstep(0.02, 0.012, abs(wall - 0.45)); base = mix(base, vec3(0.11, 0.18, 0.16), clamp(band, 0.0, 1.0)); }
  col = base * mix(0.8, 1.15, clamp(det * 0.8, 0.0, 1.0)); col *= 1.0 - j * 0.55; gl = 0.26; nn += vec3(hash1(id + 3.0) - 0.5, hash1(id + 5.0) - 0.5, 0.0) * 0.012;
 } else if (s < 1.5) { vec2 T = vec2(0.15); float j = joints(P, T, 0.0035), h = hash1(floor(P / T)); col = mix(vec3(0.52, 0.53, 0.50), vec3(0.60, 0.60, 0.56), h) * (h > 0.97 ? 0.6 : 1.0); col = mix(col, vec3(0.10, 0.095, 0.085), j); gl = mix(0.2, 0.9, j); nn += vec3(h - 0.5, hash1(floor(P / T) + 9.0) - 0.5, 0.0) * 0.03;
 } else if (s < 2.5) { vec2 u = P * 0.31; col = texture2D(garD, u).rgb; vec3 c2 = texture2D(garD, u * 0.37 + 0.4).rgb; col = mix(col, c2, smoothstep(0.4, 0.6, nA.g)); col = mix(vec3(dot(col, vec3(0.33))), col, 0.45) * 1.25; nn = bump(garN, u, 0.8, r); gl = 0.55; float j = joints(P, vec2(6.0), 0.006); col *= 1.0 - 0.6 * j; float oil = smoothstep(0.60, 0.72, nB.r * 0.65 + nA.b * 0.35); col *= 1.0 - 0.6 * oil; gl = mix(gl, 0.25, oil);
 } else { vec2 T = vec2(1.2); float j = joints(P, T, 0.003); vec4 a = texture2D(noiseT, P * 3.1), b = texture2D(noiseT, P * 5.3 + 0.4); col = vec3(0.50, 0.46, 0.39); col = mix(col, vec3(0.20, 0.17, 0.15), smoothstep(0.60, 0.64, a.b)); col = mix(col, vec3(0.70, 0.67, 0.60), smoothstep(0.62, 0.66, b.b)); col = mix(col, vec3(0.46, 0.26, 0.18), smoothstep(0.66, 0.70, b.r * 0.4 + a.g * 0.6)); col = mix(col, vec3(0.30, 0.24, 0.12), j); col *= 0.93 + 0.1 * hash1(floor(P / T)); gl = 0.27; }
 // years without a cleaner: dust along the walls, stains, worn paths, a few wet patches
 float edge = exp(-wall * 2.2); grime = clamp(edge * (0.35 + nB.r * 0.9) + smoothstep(0.50, 0.78, nA.r * 0.55 + nB.g * 0.45) * 0.75, 0.0, 1.0) * (0.6 + 0.6 * nC.g);
 col = mix(col, vec3(0.135, 0.115, 0.085) * (0.7 + 0.6 * nC.r), grime * 0.62); float scuff = smoothstep(0.68, 0.8, texture2D(noiseT, vec2(P.x * 0.09 + P.y * 0.02, P.y * 1.3)).b) + smoothstep(0.70, 0.8, texture2D(noiseT, vec2(P.x * 1.2, P.y * 0.08)).b); col *= 1.0 - 0.28 * min(scuff, 1.0);
 gl = mix(gl, 0.85, clamp(grime * 0.9 + scuff * 0.2, 0.0, 1.0)); gl += (nC.b - 0.5) * 0.12;
 float wet = smoothstep(0.66, 0.72, nA.g * 0.8 + nB.r * 0.2); col *= 1.0 - 0.28 * wet; // old stains, dried up: darker, no longer shiny
 gRough = clamp(0.40 + gl * 0.62, 0.45, 1.0); gMetal = 0.0; // worn, dusty and dull gN = normalize(vec3(nn.x, 1.0, -nn.y));
}
/** What a floor mirrors: the ceiling with its lamps, walls and windows, found by walking along the plan. */
vec3 mirror(vec3 p, vec3 V, vec3 n, float rough) {
 vec3 R = reflect(V, n); R.y = max(R.y, 0.015); float L = max(length(R.xz), 1e-4); vec2 d = R.xz / L; float sl = R.y / L, s = 0.05, hit = 0.0, h = 3.0; h = texture2D(planT, planUV(p.xz)).g * 10.0; vec2 q = p.xz; vec4 pl;
 for (int i = 0; i < STEPS; i++) { q = p.xz + d * s; pl = texture2D(planT, planUV(q)); h = pl.g * 10.0; float e = pl.r * 8.0; if (h - s * sl < max(e, 0.07) * sl) { s = h / sl; hit = 1.0; break; } if (e < 0.09) { hit = 2.0; break; } s += max(e * 0.92, 0.07); if (s > 70.0) break; }
 q = p.xz + d * s; float dist = s / max(L, 1e-3), blur = rough * rough * dist, m; vec3 o;
 if (hit < 1.5) { vec3 l = textureLod(lampT, planUV(q), clamp(log2(blur * 14.0 + 0.6), 0.0, 6.0)).rgb; o = volLight(vec3(q.x, h - 0.5, q.y), vec3(0.0, -1.0, 0.0), m) * 0.17 + vec3(1.0, 0.98, 0.9) * (l.r + l.g * uFlick.x + l.b * uFlick.y) * 14.0; }
 else { vec3 w = vec3(q.x - d.x * 0.3, min(s * sl, h), q.y - d.y * 0.3); o = volLight(w, vec3(-d.x, 0.0, -d.y), m) * 0.15; o += vec3(4.0, 4.7, 5.6) * smoothstep(0.3, 0.7, pl.b) * smoothstep(0.7 - blur, 1.1 + blur, w.y) * (1.0 - smoothstep(2.4 - blur, 2.8 + blur, w.y)); }
 return o;
}
`;
const WALL = /* glsl */`
uniform sampler2D plasD, plasN, peelD, concD, concN;
void surface(inout vec3 col) {
 float s = floor(vSty + 0.5), r = 0.7; vec3 N = normalize(vWN), nn = vec3(0.0); bool flat_ = abs(N.y) > 0.5; vec3 T = flat_ ? vec3(1.0, 0.0, 0.0) : normalize(vec3(-N.z, 0.0, N.x)), Bt = flat_ ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
 vec2 P = vec2(dot(vWP, T), dot(vWP, Bt)); vec4 nA = texture2D(noiseT, P * 0.05 + N.xz * 0.37), nB = texture2D(noiseT, P * 0.27 + N.xz * 0.11), nC = texture2D(noiseT, P * 1.1); float y = vWP.y; gMetal = 0.0; gEmit = vec3(0.0); gRough = 0.75;
 if (s < 19.5) {
  float drip = texture2D(noiseT, vec2(P.x * 0.55, y * 0.03)).b, leak = smoothstep(0.56, 0.70, texture2D(noiseT, vec2(P.x * 0.13, 0.31)).g) * smoothstep(0.40, 0.72, drip) * smoothstep(0.4, 3.0, y);
  if (s < 10.5 || s > 12.5) { // paint in two colours on plaster, coming off where the water ran
   vec3 d = texture2D(plasD, P * 0.33).rgb; float k = dot(d, vec3(0.33)) / 0.42; nn = bump(plasN, P * 0.33, 0.7, r); float e = s > 12.5 ? 1.25 + 0.06 * sin(P.x * 4.2) : 1.22; float low = smoothstep(e + 0.006, e - 0.006, y), ln = smoothstep(0.022, 0.016, abs(y - e - 0.02));
   vec3 up = s > 12.5 ? vec3(0.70, 0.64, 0.54) : vec3(0.62, 0.61, 0.54), lo_ = vTint * vTint * 0.92 + 0.02; col = mix(up, lo_, low); col = mix(col, lo_ * 0.35, ln); col *= 0.62 + 0.4 * k; gRough = mix(0.72, 0.42, low);
   if (s > 12.5) { vec2 c = P * vec2(1.6, 1.6), id = floor(c); vec2 f = fract(c) - 0.5 - (vec2(hash1(id), hash1(id + 4.0)) - 0.5) * 0.5; float dot_ = smoothstep(0.13, 0.12, length(f)) * step(0.62, hash1(id + 9.0)) * step(1.5, y) * step(y, 2.9); col = mix(col, hash1(id + 2.0) < 0.33 ? vec3(0.62, 0.30, 0.24) : hash1(id + 2.0) < 0.66 ? vec3(0.28, 0.46, 0.50) : vec3(0.66, 0.50, 0.20), dot_ * 0.8); }
   float pe = nA.r * 0.5 + nB.g * 0.35 + nC.b * 0.15 + leak * 0.14 - low * 0.01, off = smoothstep(0.640, 0.648, pe), rim = smoothstep(0.622, 0.640, pe) - off; vec3 u = texture2D(peelD, P * 0.4).rgb; u = vec3(dot(u, vec3(0.4, 0.4, 0.2))) * vec3(1.5, 1.38, 1.18); col = mix(col, u, off); col = mix(col, col * 1.18, rim); nn.y += rim * 0.35; gRough = mix(gRough, 0.95, off);
  } else if (s < 11.5) { vec2 T2 = vec2(0.15); vec2 id = floor(P / T2); float h = hash1(id), j = joints(P, T2, 0.0028); col = mix(vec3(0.60, 0.62, 0.57), vec3(0.68, 0.69, 0.64), h); gRough = 0.14; nn += vec3(h - 0.5, hash1(id + 3.0) - 0.5, 0.0) * 0.05; float gone = step(0.978, hash1(id + 11.0)) * step(0.45, nA.r); col = mix(col, vec3(0.28, 0.25, 0.21) * (0.7 + 0.6 * nC.b), gone); gRough = mix(gRough, 0.95, max(gone, j)); col = mix(col, vec3(0.17, 0.15, 0.12), j); }
  else { col = texture2D(concD, P * 0.33).rgb * 1.1; nn = bump(concN, P * 0.33, 1.0, r); gRough = 0.9; }
  col = mix(col, col * vec3(0.50, 0.40, 0.27), leak * 0.55); float foot = exp(-y * 3.4) * (0.35 + 0.8 * nB.r); col = mix(col, vec3(0.11, 0.095, 0.07), clamp(foot, 0.0, 0.75)); col *= mix(0.80, 1.08, nA.g);
  float bangs = smoothstep(0.70, 0.78, texture2D(noiseT, vec2(P.x * 0.12, y * 1.9)).b) * smoothstep(1.15, 0.7, y) * smoothstep(0.15, 0.4, y); col *= 1.0 - 0.45 * bangs;
 } else if (s < 20.5) { // suspended ceiling: some boards are stained, some are gone
  vec2 id = floor(P / 0.6); float h = hash1(id + 21.0), j = joints(P, vec2(0.6), 0.012); col = vec3(0.62, 0.61, 0.56) * (0.94 + 0.08 * hash1(id)); vec2 f = fract(P / 0.6) - 0.5; float holes = smoothstep(0.60, 0.66, nC.b) * 0.22 + smoothstep(0.62, 0.68, texture2D(noiseT, P * 2.7).b) * 0.25; col *= 1.0 - holes;
  float st = smoothstep(0.52, 0.66, nA.r * 0.6 + nB.r * 0.4 + 0.10 * step(0.8, hash1(id + 2.0))); float ring = smoothstep(0.5, 0.56, nA.r * 0.6 + nB.r * 0.4 + 0.08) - st; col = mix(col, vec3(0.34, 0.24, 0.13), clamp(st * 0.55 + ring * 0.3, 0.0, 1.0)); nn = vec3((hash1(id + 5.0) - 0.5) * 0.05, (hash1(id + 6.0) - 0.5) * 0.05, 0.0);
  float gone = step(0.925, h) * step(0.36, nA.g); col = mix(col, vec3(0.012) + 0.03 * smoothstep(0.25, 0.5, abs(f.x)) , gone); col = mix(col, vec3(0.50, 0.50, 0.47) * (1.0 - 0.5 * nB.g * nB.g), j); gRough = 0.92;
 } else if (s < 29.5) { col = texture2D(concD, P * 0.27).rgb * 0.95; nn = bump(concN, P * 0.27, 0.9, r); gRough = 0.92; col *= mix(0.6, 1.1, nA.r); }
 else if (s < 39.5) {
  col = vTint * vTint; float w = smoothstep(0.55, 0.75, nB.g * 0.6 + nC.r * 0.4);
  if (s < 30.5) { gRough = 0.42; col *= 0.86 + 0.2 * nB.r; col = mix(col, vec3(0.16, 0.085, 0.045), w * 0.55); gRough = mix(gRough, 0.9, w); }
  else if (s < 31.5) { float g = texture2D(noiseT, vec2(P.x * 0.9, P.y * 0.12)).b; col *= vTint.r > vTint.b * 1.35 ? 0.72 + 0.55 * g : 0.93 + 0.1 * nC.g; gRough = 0.38 + 0.25 * nB.g; }
  else if (s < 32.5) { gMetal = 0.85; col = col * 1.1 + 0.08; gRough = 0.3 + 0.3 * nB.g; col = mix(col, vec3(0.2, 0.12, 0.07), w * 0.35); }
  else if (s < 33.5) { gRough = 0.7; } else if (s < 34.5) { gRough = 0.95; col *= 0.85 + 0.2 * nB.r; col = mix(col, col * vec3(0.6, 0.5, 0.36), smoothstep(0.5, 0.75, nA.b) * 0.7); nn = vec3(sin(P.x * 900.0), sin(P.y * 900.0), 0.0) * 0.03; }
  else if (s < 35.5) { gRough = 0.93; col *= 0.84 + 0.22 * nC.g; } else { gRough = 0.8; col = mix(col, vec3(0.2, 0.19, 0.18), smoothstep(0.42, 0.62, nB.g * 0.5 + nC.b * 0.5) * 0.8); }
  col = mix(col, vec3(0.20, 0.17, 0.13), smoothstep(0.6, 0.9, N.y) * (0.18 + 0.4 * nB.b)); // dust on top
 } else if (s > 42.5 && s < 43.5) { col = vec3(0.35, 0.03, 0.02); gRough = 0.25; gEmit = vec3(16.0, 0.9, 0.4) * uFlick.z; }
 else { float on = s < 40.5 ? 1.0 : s < 41.5 ? uFlick.x : s < 42.5 ? uFlick.y : 0.0; vec2 c = fract(P / 0.02) - 0.5; col = vec3(0.55, 0.55, 0.50) * (0.7 + 0.4 * nB.r); gRough = 0.3; gEmit = vec3(1.0, 0.98, 0.88) * 11.0 * on * (0.75 + 0.35 * smoothstep(0.5, 0.1, length(c))) * (0.8 + 0.3 * nB.r); }
 if (s < 39.5) { float tv = s > 19.5 ? 1.0 : 0.6; }
 gRough = clamp(gRough, 0.06, 1.0); gN = normalize(N + T * nn.x + Bt * nn.y);
}
`;

export function hospitalMaterials(tex, quality, lamps, rooms) {
  const low = quality.tier === 'low', lampT = lampMap(lamps, rooms), make = (code, u, floor) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0 }); m.defines = { STANDARD: '', BAKED: '', STEPS: quality.tier === 'high' ? 26 : 16, ...(floor && !low ? { MIRROR: '' } : {}) };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { lightT: { value: tex.light }, flickT: { value: tex.flick }, noiseT: { value: tex.noise }, planT: { value: tex.plan } }); for (const k in u) s.uniforms[k] = { value: u[k] };
      s.vertexShader = 'attribute vec2 lm; attribute float sty; attribute vec3 tint;\n' + VARS + s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n vWP = transformed; vWN = normal; vLM = lm; vSty = sty; vTint = tint;');
      s.fragmentShader = VARS + s.fragmentShader.replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + COMMON + code)
        .replace('#include <map_fragment>', 'surface(diffuseColor.rgb);').replace('#include <opaque_fragment>', '{ float l = outgoingLight.r + outgoingLight.g + outgoingLight.b; if (!(l >= 0.0 && l < 1e6)) outgoingLight = vec3(0.02); }\n#include <opaque_fragment>').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;').replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = gEmit;')
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
 { vec3 a = texture2D(lightT, vLM).rgb, b = texture2D(flickT, vLM).rgb; vec3 li = a * a * a * ${EM}; b = b * b * b * ${EM}; li += vec3(1.0, 0.98, 0.9) * (b.r * uFlick.x + b.g * uFlick.y) + vec3(1.0, 0.06, 0.03) * b.b * uFlick.z; float sh = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  sh = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
  #endif
  float nl = clamp(dot(gN, normalize(vWN)), 0.0, 1.0); iblIrradiance = (li + vec3(0.07, 0.078, 0.085)) * mix(0.38, 1.0, sh) * mix(0.55, 1.0, nl); float m = dot(li, vec3(0.3, 0.6, 0.1));
  #ifdef MIRROR
  radiance = mirror(vWP, normalize(vWP - cameraPosition), gN, gRough) * mix(0.7, 1.0, sh); radiance = mix(radiance, vec3(m * 0.16), 0.93 * smoothstep(0.30, 0.58, gRough));
  #else
  radiance *= m / uFlick.w * mix(0.6, 1.0, sh);
  #endif
 }`);
    };
    m.customProgramCacheKey = () => 'hospital' + (floor ? 'F' : 'W') + quality.tier; m.shadowSide = THREE.FrontSide; return m;
  };
  return { floor: make(FLOOR, { floorD: tex.floor_d, floorN: tex.floor_n, garD: tex.gar_d, garN: tex.gar_n, lampT }, true), wall: make(WALL, { plasD: tex.plas_d, plasN: tex.plas_n, peelD: tex.peel_d, concD: tex.conc_d, concN: tex.conc_n }, false) };
}

export function makeNoise() { // tiling fractal noise, r and g coarse, b fine
  const N = 256, d = new Uint8Array(N * N * 4); let s = 1234567; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let c = 0; c < 3; c++) { const acc = new Float32Array(N * N); let amp = 1, tot = 0;
    for (let freq = c === 2 ? 32 : 4; freq <= 128; freq *= 2) { const g = new Float32Array(freq * freq); for (let i = 0; i < g.length; i++) g[i] = rnd();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const fx = x * freq / N, fy = y * freq / N, x0 = fx | 0, y0 = fy | 0; let u = fx - x0, v = fy - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const x1 = (x0 + 1) % freq, y1 = (y0 + 1) % freq; acc[y * N + x] += amp * ((g[y0 * freq + x0] * (1 - u) + g[y0 * freq + x1] * u) * (1 - v) + (g[y1 * freq + x0] * (1 - u) + g[y1 * freq + x1] * u) * v); }
      tot += amp; amp *= 0.55; }
    for (let i = 0; i < N * N; i++) d[i * 4 + c] = Math.max(0, Math.min(255, ((acc[i] / tot - 0.5) * 1.9 + 0.5) * 255)); }
  for (let i = 3; i < d.length; i += 4) d[i] = 255; const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
