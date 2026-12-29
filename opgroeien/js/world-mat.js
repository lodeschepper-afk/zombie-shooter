// Sky, fog, shared noise and the "weathered" PBR materials used by every static prop.
import * as THREE from 'three';
import { fetchBinary } from './bin.js';

const BASE = './assets/world/';
export const SUN_ELEV = 13.5 * Math.PI / 180;   // slightly higher than the photo so the yard is not all shadow
const SKY_U_CENTER = 0.42, SKY_U_SUN = 0.6005;  // panorama column that ends up straight ahead (-Z) / holding the sun
export const SUN_AZ = (SKY_U_SUN - SKY_U_CENTER) * Math.PI * 2; // clockwise from -Z
export const sunDir = new THREE.Vector3(
  Math.sin(SUN_AZ) * Math.cos(SUN_ELEV), Math.sin(SUN_ELEV), -Math.cos(SUN_AZ) * Math.cos(SUN_ELEV));
export const FOG = { color: new THREE.Color(0.50, 0.50, 0.50), density: 0.0036 };
const f = (n) => n.toFixed(4);

// ---- directional, height-dependent haze for every material that has fog enabled ----
export function installFog() {
  if (THREE.ShaderChunk.__worldFog) return;
  THREE.ShaderChunk.__worldFog = true;
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogDir;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDir = mvPosition.xyz * mat3(viewMatrix);\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor; varying vec3 vFogDir;
 #ifdef FOG_EXP2
 uniform float fogDensity;
 #else
 uniform float fogNear; uniform float fogFar;
 #endif
#endif`;
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
 {
  float fd = length(vFogDir); vec3 fv = vFogDir / max(fd, 1e-4);
  #ifdef FOG_EXP2
  float hgt = max(cameraPosition.y + vFogDir.y * 0.5, 0.0);
  float ff = 1.0 - exp(-fd * fogDensity * exp(-hgt * 0.035));
  #else
  float ff = smoothstep(fogNear, fogFar, fd);
  #endif
  float mu = max(dot(fv, vec3(${f(sunDir.x)}, ${f(sunDir.y)}, ${f(sunDir.z)})), 0.0);
  vec3 fc = fogColor + vec3(0.62, 0.36, 0.15) * pow(mu, 3.0) + vec3(0.55, 0.33, 0.15) * pow(mu, 14.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fc, ff);
 }
#endif`;
}

const loadTex = (name, srgb, aniso, loader) => loader.loadAsync(BASE + name).then((t) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
});

export async function loadAssets(quality, onProgress, ground = true) {
  const loader = new THREE.TextureLoader();
  const aniso = quality.anisotropy || 4;
  const jobs = {};
  if (ground) for (const k of ['gA', 'gB', 'gC']) { jobs[k + '_d'] = [k + '_d.webp', 1]; jobs[k + '_n'] = [k + '_n.webp', 0]; }
  for (const k of ['conc', 'plaster', 'brick', 'rust', 'roof', 'wood', 'sack', 'rock', 'paint']) {
    jobs[k + '_d'] = [k + '_d.webp', 1]; jobs[k + '_n'] = [k + '_n.webp', 0]; jobs[k + '_arm'] = [k + '_arm.webp', 0];
  }
  jobs.paintR_d = ['paintR_d.webp', 1]; jobs.paintB_d = ['paintB_d.webp', 1];
  jobs.sky = [quality.tier === 'low' ? 'sky_2k.webp' : 'sky_4k.webp', 0];
  const tex = {}; let done = 0; const keys = Object.keys(jobs), total = keys.length + 1;
  const tick = () => onProgress && onProgress(++done / total);
  await Promise.all([
    ...keys.map(async (k) => { tex[k] = await loadTex(jobs[k][0], jobs[k][1], aniso, loader); tick(); }),
    fetchBinary(BASE + 'env.json').then((b) => {
      const t = new THREE.DataTexture(new Uint16Array(b), 256, 128, THREE.RGBAFormat, THREE.HalfFloatType);
      t.mapping = THREE.EquirectangularReflectionMapping;
      t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true;
      tex.env = t; tick();
    }),
  ]);
  tex.sky.generateMipmaps = false; tex.sky.minFilter = THREE.LinearFilter; tex.sky.wrapT = THREE.ClampToEdgeWrapping;
  tex.noise = makeNoise();
  return tex;
}

// Tiling fbm noise, r = coarse, g = other coarse, b = fine
function makeNoise() {
  const N = 256, d = new Uint8Array(N * N * 4);
  let s = 1234567; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let c = 0; c < 3; c++) {
    const acc = new Float32Array(N * N); let amp = 1, tot = 0;
    for (let freq = c === 2 ? 32 : 4; freq <= 128; freq *= 2) {
      const g = new Float32Array(freq * freq); for (let i = 0; i < g.length; i++) g[i] = rnd();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = x * freq / N, fy = y * freq / N, x0 = fx | 0, y0 = fy | 0;
        let u = fx - x0, v = fy - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const x1 = (x0 + 1) % freq, y1 = (y0 + 1) % freq;
        acc[y * N + x] += amp * ((g[y0 * freq + x0] * (1 - u) + g[y0 * freq + x1] * u) * (1 - v) + (g[y1 * freq + x0] * (1 - u) + g[y1 * freq + x1] * u) * v);
      }
      tot += amp; amp *= 0.55;
    }
    for (let i = 0; i < N * N; i++) d[i * 4 + c] = Math.max(0, Math.min(255, ((acc[i] / tot - 0.5) * 1.9 + 0.5) * 255));
  }
  for (let i = 3; i < d.length; i += 4) d[i] = 255;
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export function createSky(scene, renderer, tex) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
    uniforms: { sky: { value: tex.sky }, fogC: { value: FOG.color } },
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform sampler2D sky; uniform vec3 fogC; varying vec3 vD;
      void main(){
        vec3 d = normalize(vD);
        float el = asin(clamp(d.y, -1.0, 1.0)) * 57.29578;
        float az = atan(d.x, -d.z) / 6.2831853;
        vec2 uv = vec2(az + ${f(SKY_U_CENTER)}, 1.0 - (90.0 - max(el, -3.6)) / 94.0);
        vec3 v = textureLod(sky, uv, 0.0).rgb; v = pow(v, vec3(2.2)); v = min(v / (1.004 - v), vec3(60.0));
        float mu = max(dot(d, vec3(${f(sunDir.x)}, ${f(sunDir.y)}, ${f(sunDir.z)})), 0.0);
        vec3 fc = fogC + vec3(0.62,0.36,0.15) * pow(mu,3.0) + vec3(0.55,0.33,0.15) * pow(mu,14.0);
        v = mix(v, fc, 0.18 * exp(-max(el,0.0) * 0.09) + 0.62 * smoothstep(2.6, -0.8, el));
        gl_FragColor = vec4(v, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  m.frustumCulled = false; m.renderOrder = 1000; m.name = 'sky';
  m.matrixAutoUpdate = false; m.raycast = () => {};
  scene.add(m);
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(tex.env).texture; pm.dispose(); tex.env.dispose();
  scene.environment = env; scene.environmentIntensity = 1.45;
  // panorama u for direction: three uses u = atan(z,x)/2pi + .5, so -Z sits at u=.25; rotate so SKY_U_CENTER is there
  scene.environmentRotation.set(0, (SKY_U_CENTER - 0.25) * Math.PI * 2, 0);
  scene.background = FOG.color.clone();
  scene.fog = new THREE.FogExp2(FOG.color.getHex(THREE.LinearSRGBColorSpace), FOG.density);
  scene.fog.color.copy(FOG.color);
  return env;
}

// Tile size in metres per texture
export const TILE = { conc: 3, plaster: 4.6, brick: 2.2, rust: 2, roof: 1.7, wood: 1.3, sack: 0.45, rock: 2.6, paint: 2.4, paintR: 2.4, paintB: 2.4, rubber: 1 };

const AUX_V_PARS = `attribute vec2 aux; varying vec2 vAux; varying vec3 vWP; varying float vUp;\n`;
const AUX_V = `#include <fog_vertex>
 vAux = aux;
 { vec4 wpp = vec4(transformed, 1.0); vec3 wnn = objectNormal;
 #ifdef USE_INSTANCING
  wpp = instanceMatrix * wpp; wnn = mat3(instanceMatrix) * wnn;
 #endif
 vWP = (modelMatrix * wpp).xyz; vUp = normalize(mat3(modelMatrix) * wnn).y; }`;

export function weather(mat, tex, { dust = 1, streak = 0.5 } = {}) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.noiseT = { value: tex.noise };
    s.vertexShader = AUX_V_PARS + s.vertexShader.replace('#include <fog_vertex>', AUX_V);
    s.fragmentShader = `uniform sampler2D noiseT; varying vec2 vAux; varying vec3 vWP; varying float vUp;\n` + s.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
 vec4 nA = texture2D(noiseT, vWP.xz * 0.061 + vWP.yy * vec2(0.043, 0.071));
 vec4 nB = texture2D(noiseT, vWP.xz * 0.31 + vWP.yy * vec2(0.27, -0.21));
 float strk = texture2D(noiseT, vec2((vWP.x + vWP.z) * 0.23, vWP.y * 0.018)).g;
 float wall = 1.0 - smoothstep(0.3, 0.7, abs(vUp));
 diffuseColor.rgb *= mix(0.68, 1.16, nA.r) * mix(1.0, mix(0.55, 1.1, smoothstep(0.25, 0.65, strk)), wall * ${f(streak)});
 #ifdef BREAKUP
 { vec3 m2 = texture2D(map, vMapUv * 0.37 + 0.31).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, m2 * diffuse * 0.95, smoothstep(0.42, 0.62, nB.g * 0.4 + nA.b * 0.6) * 0.8); }
 #endif
 float dirt = 1.0 - smoothstep(0.0, 1.0, vAux.x + (nB.g - 0.5) * 0.9);
 float dustUp = smoothstep(0.55, 0.95, vUp) * smoothstep(0.25, 0.75, nB.r * 0.6 + nA.g * 0.4);
 float sandA = clamp(max(dirt * 0.62, dustUp * 0.6) * ${f(dust)}, 0.0, 1.0);
 diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.225, 0.150, 0.088) * (0.7 + 0.5 * nB.b), sandA);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.95, sandA);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1.0 - sandA;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
 { float oc = vAux.y * mix(0.62, 1.0, smoothstep(0.0, 0.7, vAux.x)); reflectedLight.indirectDiffuse *= oc; reflectedLight.indirectSpecular *= oc * oc; }`);
  };
  mat.customProgramCacheKey = () => `weather${dust}_${streak}`;
  return mat;
}

export function createMaterials(tex, quality) {
  const M = {};
  const mk = (k, base, o = {}) => {
    const { dust, streak, normal = 1, ...rest } = o;
    M[k] = weather(new THREE.MeshStandardMaterial({
      map: tex[k + '_d'], normalMap: tex[base + '_n'], roughnessMap: tex[base + '_arm'], vertexColors: true,
      defines: { STANDARD: '', ...(k === 'plaster' || k === 'conc' || k === 'rock' ? { BREAKUP: '' } : {}) }, normalScale: new THREE.Vector2(normal, normal), roughness: 1, metalness: 0, envMapIntensity: 1, ...rest,
    }), tex, { dust, streak });
    M[k].name = k; M[k].shadowSide = rest.side ?? THREE.FrontSide; // avoids light leaking under walls
  };
  mk('conc', 'conc', { normal: 1.3, streak: 0.8 });
  mk('plaster', 'plaster', { normal: 1.3, streak: 0.6 });
  mk('brick', 'brick', { normal: 1.2, color: 0xc9dbe0 });
  mk('rust', 'rust', { metalness: 0.35, normal: 1.4, dust: 0.7 });
  mk('roof', 'roof', { metalness: 0.45, normal: 1, dust: 0.7, side: THREE.DoubleSide });
  mk('wood', 'wood', { color: 0xc4a37c, normal: 1.3, streak: 0.4, dust: 0.8 });
  mk('sack', 'sack', { normal: 1.2, streak: 0, dust: 0.9, color: 0xd6c7a8 });
  mk('rock', 'rock', { normal: 1.6, streak: 0.2, dust: 1, color: 0xc9b49a });
  mk('paint', 'paint', { metalness: 0.15, streak: 0.9, dust: 0.8, normal: 1 });
  mk('paintR', 'paint', { metalness: 0.15, streak: 0.8, dust: 0.8 });
  mk('paintB', 'paint', { metalness: 0.15, streak: 0.9, dust: 0.8 });
  M.rubber = weather(new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 0.92, normalMap: tex.rock_n, normalScale: new THREE.Vector2(0.4, 0.4), vertexColors: true }), tex, { dust: 1 });
  return M;
}
