// Windows, shafts of light, dust in the air and everything that is written on the walls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lightAt } from './hospital-mat.js';

const plane = (o, u, v) => { const g = new THREE.BufferGeometry(), p = []; for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) p.push(o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

/** Dirty glass with a hazy day behind it. */
export function buildPanes(panes, inRoom, tex) {
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { noiseT: { value: tex.noise } }, vertexShader: 'attribute vec2 k; varying vec2 vUv, vK; varying vec3 vW; void main(){ vUv = uv; vK = k; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D noiseT; varying vec2 vUv, vK; varying vec3 vW; void main(){ vec3 d = normalize(vW - cameraPosition); vec2 q = vK.x > 0.5 ? vW.xz : vec2(vW.x + vW.z, vW.y);
      float el = d.y; vec3 sky = mix(vec3(6.4, 6.3, 5.6), vec3(4.3, 5.2, 6.4), smoothstep(-0.02, 0.5, el)); if (vK.x < 0.5) { float a = atan(d.x, d.z) * 3.0, h = texture2D(noiseT, vec2(a * 0.11, 0.2)).r * 0.16 + texture2D(noiseT, vec2(a * 0.6, 0.7)).b * 0.04 - 0.06; float t = smoothstep(h + 0.012, h - 0.012, el); sky = mix(sky, vec3(1.7, 1.75, 1.55) * (0.7 + 0.5 * texture2D(noiseT, vec2(a * 0.4, el * 2.0)).g), t); sky = mix(sky, vec3(1.5, 1.45, 1.2), smoothstep(-0.05, -0.2, el)); }
      vec4 a = texture2D(noiseT, q * 0.23 + vK.y), b = texture2D(noiseT, vec2(q.x * 1.3, q.y * 0.09) + vK.y); vec2 e = min(vUv, 1.0 - vUv); float dirt = clamp(smoothstep(0.35, 0.75, a.r * 0.6 + b.b * 0.4) * 0.75 + exp(-min(e.x, e.y) * 16.0) * 0.8, 0.0, 0.95);
      gl_FragColor = vec4(mix(sky, vec3(1.5, 1.35, 1.05) * (0.7 + a.b * 0.6), dirt) * 0.85, 1.0); }` });
  const by = new Map(); for (const p of panes) { const g = plane(p.o, p.u, p.v), k = new Float32Array(8); for (let i = 0; i < 4; i++) { k[i * 2] = p.kind === 'sky' ? 1 : 0; k[i * 2 + 1] = p.dirt; } g.setAttribute('k', new THREE.BufferAttribute(k, 2)); const c = p.o.map((v, i) => v + (p.u[i] + p.v[i]) / 2), r = inRoom(Math.max(-44.9, Math.min(59.9, c[0])), Math.max(-43.9, Math.min(43.9, c[2]))); if (!by.has(r)) by.set(r, []); by.get(r).push(g); }
  for (const [r, l] of by) { const m = new THREE.Mesh(mergeGeometries(l), mat); m.name = 'glass'; m.matrixAutoUpdate = false; r.add(m); }
}

/** Sunlight hanging in the dust: every window throws a slanted block of air, whose depth along the view gives the brightness. */
export function buildBeams(MAP, inRoom, tex) {
  const T = { value: 0 }, S = MAP.SUN, unit = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5);
  const make = (o, u, v, n, k) => { // o + u a + v b - sun * s c
    const tFloor = (o[1] + v[1] * 0.5 + (u[1] || 0) * 0.5) / S[1], d = S.map((q) => -q * tFloor * 0.97), A = new THREE.Matrix4().set(u[0], v[0], d[0], o[0], u[1], v[1], d[1], o[1], u[2], v[2], d[2], o[2], 0, 0, 0, 1);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, uniforms: { inv: { value: A.clone().invert() }, A: { value: A }, k: { value: k }, T, noiseT: { value: tex.noise } }, vertexShader: 'uniform mat4 A; varying vec3 vW; void main(){ vec4 w = A * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform mat4 inv; uniform float k, T; uniform sampler2D noiseT; varying vec3 vW; void main(){ vec3 a = (inv * vec4(cameraPosition, 1.0)).xyz, r = vW - cameraPosition; float L = length(r); vec3 d = (inv * vec4(r / L, 0.0)).xyz; vec3 i = 1.0 / d, t0 = -a * i, t1 = (1.0 - a) * i, lo = min(t0, t1), hi = max(t0, t1); float s = max(max(lo.x, lo.y), max(lo.z, 0.0)), e = min(hi.x, min(hi.y, hi.z)); float len = max(0.0, e - s), acc = 0.0;
        for (int q = 0; q < 6; q++) { float t = s + len * (float(q) + 0.5) / 6.0; vec3 p = a + d * t, w = cameraPosition + r / L * t; vec2 g = smoothstep(vec2(0.0), vec2(0.14), p.xy) * smoothstep(vec2(1.0), vec2(0.86), p.xy); acc += g.x * g.y * (1.0 - p.z * 0.75) * (0.5 + texture2D(noiseT, w.xz * 0.21 + vec2(T * 0.006, w.y * 0.3 - T * 0.004)).r); }
        gl_FragColor = vec4(vec3(1.0, 0.82, 0.58) * acc / 6.0 * len * k * smoothstep(0.3, 2.5, L), 1.0); }` });
    const b = new THREE.Mesh(unit, m); b.frustumCulled = false; b.renderOrder = 4; b.raycast = () => {}; b.name = 'beam'; b.onBeforeRender = () => {}; return b; };
  for (const p of MAP.panes) { if (p.kind !== 'win') continue; const x = p.o[0], z = p.o[2], west = x === MAP.BOUNDS.x0, south = z === MAP.BOUNDS.z1; if (!west && !south) continue; const b = make(p.o, p.u, p.v, 0, 0.22); inRoom(west ? x + 0.3 : x + p.u[0] / 2, south ? z - 0.3 : z + p.u[2] / 2).add(b); }
  for (const r of MAP.ROOMS) for (const s of [r.sky, r.sky2]) if (s) inRoom((s[0] + s[1]) / 2, (s[2] + s[3]) / 2).add(make([s[0], r.h + 0.6, s[2]], [s[1] - s[0], 0, 0], [0, 0, s[3] - s[2]], 0, r.name === 'hal' ? 0.05 : 0.16));
  return T;
}

export function createDust(scene, quality) {
  const n = Math.round(700 * (quality.particles ?? 1)), p = new Float32Array(n * 3), r = new Float32Array(n); for (let i = 0; i < n; i++) { p.set([Math.random(), Math.random(), Math.random()], i * 3); r[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('r', new THREE.BufferAttribute(r, 1)); const u = { uT: { value: 0 }, px: { value: 900 }, k: { value: 0 } };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: `attribute float r; uniform float uT, px; varying float vA; void main(){ vec3 B = vec3(14.0, 5.0, 14.0), q = position * B + vec3(uT * (0.05 + r * 0.06), sin(uT * 0.25 + r * 40.0) * 0.3 - uT * 0.03, uT * 0.04), w = cameraPosition + mod(q - cameraPosition, B) - B * 0.5; vec4 v = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * v; float d = -v.z; vA = smoothstep(0.4, 1.4, d) * smoothstep(7.0, 3.0, d) * (0.3 + 0.7 * r); gl_PointSize = clamp((0.004 + 0.007 * r * r) * px / max(d, 0.3), 1.0, 7.0); }`,
    fragmentShader: 'varying float vA; uniform float k; void main(){ float a = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(vec3(1.0, 0.9, 0.75) * a * vA * k, 1.0); }' }));
  m.frustumCulled = false; m.name = 'dust'; m.raycast = () => {}; m.renderOrder = 5; scene.add(m); return { update(t, px, light) { u.uT.value = t; u.px.value = px; u.k.value = Math.min(0.5, 0.03 + light * 0.05); } };
}

/** Signs that hang from the ceiling, room numbers, and what the last people here wrote on the walls. */
export function buildSigns(signs, inRoom) {
  const W = 2048, RH = 128, rows = signs.length, c = document.createElement('canvas'); c.width = W; c.height = 2048; const x = c.getContext('2d'); let cx = 0, cy = 0, rh = 0; const solid = [], paint = [], add = (list, s, w, h, cell, off = 0) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, (cell[0] + uv.getX(i) * cell[2]) / W, 1 - (cell[1] + (1 - uv.getY(i)) * cell[3]) / 2048); g.translate(0, 0, off); g.rotateY(s.ry); g.translate(s.x, s.y, s.z); list.push([g, inRoom(s.x + Math.sin(s.ry) * 0.2, s.z + Math.cos(s.ry) * 0.2)]); };
  const cell = (w, h) => { if (cx + w > W) { cx = 0; cy += rh; rh = 0; } const r = [cx, cy, w, h]; cx += w; rh = Math.max(rh, h); return r; }; const F = '"Barlow Condensed","Arial Narrow",Arial,sans-serif'; const wear = (r, n) => { for (let i = 0; i < n; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '60,48,30' : '20,20,18'},${Math.random() * 0.12})`; const w = Math.random() * 60; x.fillRect(r[0] + Math.random() * (r[2] - w), r[1] + Math.random() * r[3], w, 1 + Math.random() * 5); } };
  for (const s of signs) { x.save(); x.textAlign = 'center'; x.textBaseline = 'middle';
    if (s.kind === 'dir') { const w = 512, h = 96, r = cell(w, h); x.fillStyle = '#1f4e5c'; x.fillRect(...r); x.fillStyle = '#e8ebe4'; x.font = '600 50px ' + F; x.textAlign = 'left'; x.fillText('↑  ' + s.text, r[0] + 26, r[1] + 50, w - 50); wear(r, 70); const H = s.w * h / w; add(solid, s, s.w, H, r, 0.02); const back = { ...s, ry: s.ry + Math.PI }; add(solid, back, s.w, H, r, 0.02); }
    else if (s.kind === 'nr') { const r = cell(96, 96); x.fillStyle = '#d9dbd2'; x.fillRect(...r); x.fillStyle = '#1f4e5c'; x.font = '700 74px ' + F; x.fillText(s.text, r[0] + 48, r[1] + 52); wear(r, 14); add(solid, s, s.w, s.w, r, 0.012); }
    else if (s.kind === 'safe') { const r = cell(512, 100); x.font = '700 64px ' + F; x.fillStyle = 'rgba(214,200,150,.9)'; x.fillText(s.text, r[0] + 256, r[1] + 52, 490); add(paint, s, s.w, s.w * 100 / 512, r, 0.012); }
    else if (s.kind === 'wall') { const r = cell(1400, 130); x.font = '600 104px ' + F; x.fillStyle = '#2c3a3a'; x.fillText(s.text, r[0] + 700, r[1] + 68, 1380); add(paint, s, s.w, s.w * 130 / 1400, r, 0.012); }
    else if (s.kind === 'kids') { const r = cell(800, 170); x.font = 'italic 700 128px "Comic Sans MS","Chalkboard SE",' + F; [...s.text].reduce((p, ch, i) => { x.fillStyle = ['#b2543f', '#3f7f86', '#b98a2c', '#5f8a4d'][i % 4]; x.textAlign = 'left'; x.fillText(ch, p, r[1] + 88 + Math.sin(i) * 9); return p + x.measureText(ch).width; }, r[0] + 20); add(paint, s, s.w, s.w * 170 / 800, r, 0.012); }
    else { const L = s.text.split('\n'), h = 150 * L.length, r = cell(640, h); x.fillStyle = 'rgba(26,24,22,.9)'; x.shadowColor = 'rgba(26,24,22,.6)'; x.shadowBlur = 9; L.forEach((t, i) => { x.save(); x.translate(r[0] + 320, r[1] + 78 + i * 140); x.rotate((Math.random() - 0.5) * 0.06); x.font = '700 126px "Marker Felt","Bradley Hand","Segoe Print",' + F; x.fillText(t, 0, 0, 610); x.restore(); for (let q = 0; q < 6; q++) { const dx = r[0] + 60 + Math.random() * 520; x.fillRect(dx, r[1] + 110 + i * 140, 2.5, 15 + Math.random() * 30); } }); add(paint, s, s.w, s.w * h / 640, r, 0.012); }
    x.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const a = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 }), b = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const [l, m] of [[solid, a], [paint, b]]) { const by = new Map(); for (const [g, r] of l) { if (!by.has(r)) by.set(r, []); by.get(r).push(g); } for (const [r, gs] of by) { const q = new THREE.Mesh(mergeGeometries(gs), m); q.name = 'signs'; r.add(q); } }
  const rod = []; for (const s of signs) if (s.kind === 'dir') for (const d of [-0.4, 0.4]) { const g = new THREE.CylinderGeometry(0.006, 0.006, 0.3, 5); g.translate(d * s.w, 0.3, 0); g.rotateY(s.ry); g.translate(s.x, s.y, s.z); rod.push(g); }
  inRoom(-35, 0).parent.add(new THREE.Mesh(mergeGeometries(rod), new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.4, metalness: 0.7 })));
}
