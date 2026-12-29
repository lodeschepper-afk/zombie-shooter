// Post-processing: HDR scene -> ambient occlusion -> bloom + light shafts -> grade (tone map) -> SMAA.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const quadMaterial = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
});

const DOWN = /* glsl */`
uniform sampler2D tMap; uniform vec2 uTexel; uniform float uFirst; varying vec2 vUv;
vec3 s(vec2 o) { vec3 c = texture2D(tMap, vUv + o * uTexel).rgb; float l = c.r + c.g + c.b; return l >= 0.0 && l < 1e6 ? min(c, vec3(60.0)) : vec3(0.0); } // one broken pixel must not spread over the picture
float w(vec3 c) { return mix(1.0, 1.0 / (1.0 + max(c.r, max(c.g, c.b))), uFirst); }
void main() {
  // Weighted by brightness on the first step so single hot pixels do not flicker.
  vec3 a = s(vec2(-1.0, -1.0)), b = s(vec2(1.0, -1.0)), c = s(vec2(-1.0, 1.0)), d = s(vec2(1.0, 1.0)), e = s(vec2(0.0));
  float wa = w(a), wb = w(b), wc = w(c), wd = w(d), we = w(e) * 2.0;
  vec3 col = (a * wa + b * wb + c * wc + d * wd + e * we) / (wa + wb + wc + wd + we);
  float l = max(col.r, max(col.g, col.b));
  col *= mix(1.0, smoothstep(0.9, 2.6, l), uFirst);
  gl_FragColor = vec4(col, 1.0);
}`;

const UP = /* glsl */`
uniform sampler2D tMap; uniform vec2 uTexel; uniform float uGain; varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 c = texture2D(tMap, vUv).rgb * 4.0;
  c += (texture2D(tMap, vUv + vec2(t.x, 0.0)).rgb + texture2D(tMap, vUv - vec2(t.x, 0.0)).rgb
      + texture2D(tMap, vUv + vec2(0.0, t.y)).rgb + texture2D(tMap, vUv - vec2(0.0, t.y)).rgb) * 2.0;
  c += texture2D(tMap, vUv + t).rgb + texture2D(tMap, vUv - t).rgb
     + texture2D(tMap, vUv + vec2(t.x, -t.y)).rgb + texture2D(tMap, vUv + vec2(-t.x, t.y)).rgb;
  gl_FragColor = vec4(c / 16.0 * uGain, 1.0);
}`;

const SHAFTS = /* glsl */`
uniform sampler2D tMap, tDepth; uniform vec2 uSun; uniform float uAspect, uTime; varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 stepv = (uSun - vUv) / 28.0 * 0.85;
  vec2 p = vUv + stepv * hash(gl_FragCoord.xy + uTime);
  vec3 acc = vec3(0.0); float decay = 1.0;
  for (int i = 0; i < 28; i++) {
    vec2 q = clamp(p, 0.001, 0.999);
    float sky = step(0.99999, texture2D(tDepth, q).x);
    vec2 d = (q - uSun) * vec2(uAspect, 1.0);
    acc += min(texture2D(tMap, q).rgb, vec3(4.0)) * sky * exp(-dot(d, d) * 9.0) * decay;
    decay *= 0.955; p += stepv;
  }
  gl_FragColor = vec4(acc / 28.0, 1.0);
}`;

const GRADE = /* glsl */`
uniform sampler2D tMap, tDepth, tAO, tBloom, tShafts;
uniform float uAO, uBloom, uShafts, uTime, uHurt, uAds, uAspect, uNear, uFar, uSharp;
uniform vec2 uTexel;
varying vec2 vUv;
#include <tonemapping_pars_fragment>
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 toSRGB(vec3 c) { return mix(pow(c, vec3(0.41666)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
void main() {
  vec2 c = vUv - 0.5;
  float r2 = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0)) / (0.25 * uAspect * uAspect + 0.25);
  vec2 ca = c * r2 * (0.0016 + uHurt * 0.006);
  vec3 col = vec3(texture2D(tMap, vUv + ca).r, texture2D(tMap, vUv).g, texture2D(tMap, vUv - ca).b); { float l = col.r + col.g + col.b; if (!(l >= 0.0 && l < 1e6)) col = vec3(0.02); }
  if (uSharp > 0.0) {
    vec3 n = texture2D(tMap, vUv + vec2(uTexel.x, 0.0)).rgb, s = texture2D(tMap, vUv - vec2(uTexel.x, 0.0)).rgb;
    vec3 e = texture2D(tMap, vUv + vec2(0.0, uTexel.y)).rgb, w = texture2D(tMap, vUv - vec2(0.0, uTexel.y)).rgb;
    vec3 lo = min(min(n, s), min(e, w)), hi = max(max(n, s), max(e, w));
    col = clamp(col + (col * 4.0 - n - s - e - w) * uSharp, min(lo, col), max(hi, col));
  }
  if (uAO > 0.0) {
    float z = texture2D(tDepth, vUv).x * 2.0 - 1.0;
    float dist = 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float k = uAO * (1.0 - smoothstep(18.0, 60.0, dist)) * (1.0 - smoothstep(0.8, 3.0, lum));
    col *= mix(1.0, texture2D(tAO, vUv).r, k);
  }
  col += texture2D(tBloom, vUv).rgb * uBloom;
  if (uShafts > 0.0) col += texture2D(tShafts, vUv).rgb * uShafts;
  col *= 1.0 - r2 * (0.42 + uAds * 0.3);
  col = max(ACESFilmicToneMapping(col), 0.0);
  col = toSRGB(clamp(col, 0.0, 1.0));
  // Split tone: cool shadows, warm highlights.
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col += mix(vec3(-0.010, 0.002, 0.016), vec3(0.016, 0.004, -0.014), smoothstep(0.1, 0.75, l));
  col = mix(col, vec3(l), uHurt * 0.65);
  col *= 1.0 - smoothstep(0.15, 1.1, r2) * uHurt * 0.75;
  float g = hash(gl_FragCoord.xy + fract(uTime) * 917.0) - 0.5;
  col += g * mix(0.034, 0.014, l);
  gl_FragColor = vec4(col, 1.0);
}`;

export function createPost({ renderer, scene, camera, quality, sunDir }) {
  const fsq = new FullScreenQuad();
  const LEVELS = 5;
  const cfg = { ao: false, smaa: false, shafts: false };
  let tier = quality.tier, scale = 1, cssW = 1, cssH = 1, dpr = 1, W = 1, H = 1;
  let sceneRT = null, ldrRT = null, shaftsRT = null, gtao = null, smaa = null;
  const bloom = [];

  const hdr = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false };
  const down = quadMaterial(DOWN, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  const up = quadMaterial(UP, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } },
    { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const shafts = quadMaterial(SHAFTS, {
    tMap: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 }, uTime: { value: 0 },
  });
  const grade = quadMaterial(GRADE, {
    tMap: { value: null }, tDepth: { value: null }, tAO: { value: null }, tBloom: { value: null }, tShafts: { value: null },
    toneMappingExposure: { value: 1 },
    uAO: { value: 0 }, uBloom: { value: 0.16 }, uShafts: { value: 0 }, uTime: { value: 0 }, uHurt: { value: 0 }, uAds: { value: 0 },
    uAspect: { value: 1 }, uNear: { value: 0.02 }, uFar: { value: 500 }, uSharp: { value: 0.12 }, uTexel: { value: new THREE.Vector2() },
  });

  function dispose() {
    sceneRT?.depthTexture?.dispose(); sceneRT?.dispose(); ldrRT?.dispose(); shaftsRT?.dispose();
    for (const b of bloom) b.dispose();
    bloom.length = 0; sceneRT = ldrRT = shaftsRT = null;
  }

  function build() {
    dispose();
    cfg.ao = tier === 'high'; cfg.smaa = tier === 'high'; cfg.shafts = tier !== 'low';
    W = Math.max(2, Math.round(cssW * dpr * scale)); H = Math.max(2, Math.round(cssH * dpr * scale));
    const depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    sceneRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: tier === 'low' ? 2 : 4, depthTexture });
    let w = W, h = H;
    for (let i = 0; i < LEVELS; i++) {
      w = Math.max(2, w >> 1); h = Math.max(2, h >> 1);
      bloom.push(new THREE.WebGLRenderTarget(w, h, hdr));
    }
    if (cfg.shafts) shaftsRT = new THREE.WebGLRenderTarget(Math.max(2, W >> 2), Math.max(2, H >> 2), hdr);
    if (cfg.smaa) {
      ldrRT = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false });
      if (!smaa) { smaa = new SMAAPass(); smaa.renderToScreen = true; }
      smaa.setSize(W, H);
    }
    if (cfg.ao) {
      const aw = Math.max(2, W >> 1), ah = Math.max(2, H >> 1);
      if (!gtao) {
        gtao = new GTAOPass(scene, camera, aw, ah);
        gtao.output = GTAOPass.OUTPUT.Off;
        gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1, scale: 1.25, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
        gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: 12 });
      }
      gtao.setGBuffer(depthTexture, undefined); // Normals are rebuilt from the main depth buffer.
      gtao.gtaoMaterial.needsUpdate = gtao.pdMaterial.needsUpdate = true;
      gtao.setSize(aw, ah);
    }
    const u = grade.uniforms;
    u.tMap.value = sceneRT.texture; u.tDepth.value = depthTexture; u.tBloom.value = bloom[0].texture;
    u.tAO.value = cfg.ao ? gtao.pdRenderTarget.texture : null;
    u.tShafts.value = cfg.shafts ? shaftsRT.texture : null;
    u.uAO.value = cfg.ao ? 0.85 : 0; u.uAspect.value = W / H; u.uTexel.value.set(1 / W, 1 / H);
    shafts.uniforms.tMap.value = bloom[1].texture; shafts.uniforms.tDepth.value = depthTexture; shafts.uniforms.uAspect.value = W / H;
  }

  function draw(material, target) {
    fsq.material = material;
    renderer.setRenderTarget(target);
    fsq.render(renderer);
  }

  const sunP = new THREE.Vector3(), fwd = new THREE.Vector3();

  return {
    get scale() { return scale; },
    get target() { return sceneRT; },
    get tier() { return tier; },
    grade,
    setSize(w, h, pixelRatio) {
      if (w === cssW && h === cssH && pixelRatio === dpr && sceneRT) return;
      cssW = w; cssH = h; dpr = pixelRatio; build();
    },
    setScale(s) { if (s !== scale) { scale = s; build(); } },
    setTier(t) { if (t !== tier) { tier = t; build(); } },
    render({ time, hurt, ads, exposure }) {
      const oldAuto = renderer.autoClear;
      renderer.autoClear = true;
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      renderer.autoClear = false;

      if (cfg.ao) gtao.render(renderer, null, sceneRT);

      // Bloom pyramid.
      let src = sceneRT;
      for (let i = 0; i < LEVELS; i++) {
        down.uniforms.tMap.value = src.texture;
        down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
        down.uniforms.uFirst.value = i === 0 ? 1 : 0;
        draw(down, bloom[i]);
        src = bloom[i];
      }

      // Shafts read the thresholded sky before the pyramid is summed back up.
      let shaftGain = 0;
      if (cfg.shafts && sunDir) {
        camera.getWorldDirection(fwd);
        const facing = fwd.dot(sunDir);
        if (facing > 0.1) {
          sunP.copy(camera.position).addScaledVector(sunDir, 100).project(camera);
          shafts.uniforms.uSun.value.set(sunP.x * 0.5 + 0.5, sunP.y * 0.5 + 0.5);
          shafts.uniforms.uTime.value = time % 10;
          const off = Math.max(Math.abs(sunP.x), Math.abs(sunP.y));
          shaftGain = 0.35 * THREE.MathUtils.smoothstep(facing, 0.1, 0.5) * (1 - THREE.MathUtils.smoothstep(off, 1, 1.8));
          if (shaftGain > 0.001) draw(shafts, shaftsRT); else shaftGain = 0;
        }
      }

      for (let i = LEVELS - 1; i > 0; i--) {
        up.uniforms.tMap.value = bloom[i].texture;
        up.uniforms.uTexel.value.set(1 / bloom[i].width, 1 / bloom[i].height);
        up.uniforms.uGain.value = 0.85;
        draw(up, bloom[i - 1]);
      }

      const u = grade.uniforms;
      u.uShafts.value = shaftGain; u.uTime.value = time % 100; u.uHurt.value = hurt; u.uAds.value = ads;
      u.toneMappingExposure.value = exposure; u.uNear.value = camera.near; u.uFar.value = camera.far;
      if (cfg.smaa) {
        draw(grade, ldrRT);
        smaa.render(renderer, null, ldrRT);
      } else {
        draw(grade, null);
      }
      renderer.setRenderTarget(null);
      renderer.autoClear = oldAuto;
    },
  };
}
