// The park: hills, pond, paths, trees, huts, trampoline, and what you can bump into.
import * as THREE from 'three';
import { bake, clamp, lerp, mesh, paint, part, seeded, smooth } from './kit.js';
export const POND = { x: 6, z: -6 }, WATER = -0.55, EDGE = 74, TRAMP = { x: -17, z: 17, r: 2.3, y: 0.95 }, FIRE = { x: 25, z: 17 };
export const HUTS = [{ x: -40, z: -24, d: 0 }, { x: 38, z: -36, d: 0 }, { x: 45, z: 28, d: 2 }, { x: -32, z: 40, d: 2 }].map((h) => ({ ...h, w: 3.4, l: 2.9 })); // d: side of the door, 0 = +z, 2 = -z
export const SPOTS = [];
const pondR = (a) => 13.5 * (1 + 0.13 * Math.sin(3 * a + 0.6) + 0.1 * Math.sin(2 * a + 1));
export const pondAt = (x, z) => { const dx = x - POND.x, dz = z - POND.z; return Math.hypot(dx, dz) / pondR(Math.atan2(dz, dx)); }; // below 1 is in the pond
const raw = (x, z) => 0.75 * Math.sin(x * 0.07 + 1) * Math.cos(z * 0.06) + 0.45 * Math.sin(x * 0.13 + z * 0.09);
const flats = [...HUTS.map((h) => [h.x, h.z, 4.5, 9]), [TRAMP.x, TRAMP.z, 3, 6], [FIRE.x, FIRE.z, 3, 6]];
export function terrain(x, z) {
  let h = raw(x, z); const r = Math.hypot(x, z);
  for (const [fx, fz, a, b] of flats) { const d = Math.hypot(x - fx, z - fz); if (d < b) h = lerp(0.35 + raw(fx, fz) * 0.4, h, smooth(a, b, d)); }
  const p = pondAt(x, z); if (p < 1.7) h = lerp(h, 0.05, 1 - smooth(1.05, 1.7, p)); if (p < 1.06) h -= 2.1 * (1 - smooth(0.45, 1.06, p));
  if (r > 68) h += (r - 68) ** 1.5 * 0.09; return h;
}
const paths = []; { // rounded paths: one lap around the pond and a branch to every hut
  const ring = []; for (let i = 0; i <= 80; i++) { const a = (i / 80) * Math.PI * 2, r = pondR(a) * 1.42 + 1.5; ring.push([POND.x + Math.cos(a) * r, POND.z + Math.sin(a) * r]); } paths.push(ring);
  const to = (x, z) => { let b = ring[0]; for (const p of ring) if (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(b[0] - x, b[1] - z)) b = p; const o = []; for (let i = 0; i <= 26; i++) { const k = i / 26, w = Math.sin(k * Math.PI * 2) * 2; o.push([lerp(b[0], x, k) + w, lerp(b[1], z, k) - w]); } paths.push(o); };
  for (const h of HUTS) to(h.x, h.z + (h.d ? -h.l - 0.6 : h.l + 0.6)); to(0, 60); to(TRAMP.x + 3, TRAMP.z);
}
const pathGap = (x, z) => { let m = 99; for (const p of paths) for (const q of p) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < m) m = d; } return m; };

export const circles = [], boxes = [], floors = [], perches = []; // things to bump into, stand on, and for birds to sit on
/** Highest thing to stand on for feet at height y. */
export function ground(x, z, y = 99) { let h = terrain(x, z); for (const f of floors) if (f.y <= y + 0.45 && f.y > h && x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) h = f.y; return h; }
export function collide(p, r, y0 = p.y, y1 = p.y + 1.6) {
  for (const c of circles) { if (y0 > c.h) continue; const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r; if (d < m && d > 1e-5) { p.x = c.x + (dx / d) * m; p.z = c.z + (dz / d) * m; } }
  for (const b of boxes) {
    if (y0 + 0.4 > b.y1 || y1 < b.y0) continue; const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d >= r) continue; if (d > 1e-5) { p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; } else { const a = [p.x - b.x0 + r, b.x1 - p.x + r, p.z - b.z0 + r, b.z1 - p.z + r], m = Math.min(...a), i = a.indexOf(m); if (i === 0) p.x -= m; else if (i === 1) p.x += m; else if (i === 2) p.z -= m; else p.z += m; }
  }
  const R = Math.hypot(p.x, p.z); if (R > EDGE) { p.x *= EDGE / R; p.z *= EDGE / R; }
}
/** How far a shot or a look gets before something solid is in the way. */
export function reach(o, d, max) {
  for (let t = 0.3; t < max; t += 0.25) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < terrain(x, z)) return t;
    for (const b of boxes) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y > b.y0 && y < b.y1) return t;
    for (const c of circles) if (y < c.h && (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) return t;
  } return max;
}

const noise = `float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+3.1;a*=.5;}return s;}`;
export const SUN = new THREE.Vector3(-0.55, 0.62, 0.42).normalize();

export function createWorld(scene, renderer, low) {
  const R = seeded(77), time = { value: 0 }, M = new THREE.Object3D(), mat = paint();
  // ---- sky and light
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: time, sun: { value: SUN } },
    vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 d;uniform float t;uniform vec3 sun;${noise}void main(){vec3 v=normalize(d);float h=max(v.y,0.);vec3 c=mix(vec3(.72,.86,.95),vec3(.16,.42,.82),pow(h,.55));float s=max(dot(v,sun),0.);c+=vec3(1.,.75,.4)*(pow(s,8.)*.18+pow(s,900.)*14.);
    vec2 q=v.xz/(h+.12)*1.3+t*.006;float k=smoothstep(.5,.78,fb(q));float l=smoothstep(.45,.9,fb(q+sun.xz*.12));c=mix(c,mix(vec3(1.05,1.03,1.),vec3(.74,.79,.87),l*.8),k*smoothstep(.02,.22,h)*.92);c=mix(c,vec3(.45,.62,.42),smoothstep(0.,-.12,v.y));gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), skyMat); sky.frustumCulled = false; sky.renderOrder = -1;
  { const s = new THREE.Scene(); s.add(sky); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(s, 0.02, 0.1, 50).texture; pm.dispose(); }
  scene.add(sky); scene.environmentIntensity = 0.62; scene.fog = new THREE.Fog('#b7d3dc', 55, 190);
  const sun = new THREE.DirectionalLight('#ffe9c4', 3.1); sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 5, far: 150 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; scene.add(sun, sun.target);

  // ---- ground, with the paths painted on
  const S = low ? 1024 : 2048, W = 200, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d'), px = (v) => ((v + W / 2) / W) * S;
  g.fillStyle = '#6f9a3c'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) { g.fillStyle = ['#7fae45', '#5f8c35', '#88b04a', '#668f33'][i & 3]; g.globalAlpha = 0.16; g.beginPath(); g.arc(R() * S, R() * S, (0.3 + R() * 2.2) * S / W, 0, 7); g.fill(); }
  g.lineCap = g.lineJoin = 'round'; const line = (w, c, a) => { g.globalAlpha = a; g.strokeStyle = c; g.lineWidth = (w * S) / W; for (const p of paths) { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(px(q[0]), px(q[1])) : g.moveTo(px(q[0]), px(q[1])))); g.stroke(); } };
  line(3.1, '#8d8a4c', 0.5); line(2.5, '#c2a878', 1); line(1.7, '#d3bb8c', 0.8);
  const spot = (x, z, r, c) => { const q = g.createRadialGradient(px(x), px(z), 0, px(x), px(z), (r * S) / W); q.addColorStop(0, c); q.addColorStop(0.7, c); q.addColorStop(1, c + '00'); g.globalAlpha = 1; g.fillStyle = q; g.beginPath(); g.arc(px(x), px(z), (r * S) / W, 0, 7); g.fill(); };
  g.globalAlpha = 1; for (const [k, c] of [[1.13, '#a99a62'], [1.07, '#c9b684'], [0.98, '#8b8558'], [0.85, '#5d6b4c']]) { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2, r = pondR(a) * k; g.lineTo(px(POND.x + Math.cos(a) * r), px(POND.z + Math.sin(a) * r)); } g.fill(); }
  spot(FIRE.x, FIRE.z, 2.6, '#75634a'); for (const h of HUTS) spot(h.x, h.z, 5, '#a9966a');
  { const im = g.getImageData(0, 0, S, S), a = im.data; for (let i = 0; i < a.length; i += 4) { const n = (R() - 0.5) * 26; a[i] += n; a[i + 1] += n; a[i + 2] += n * 0.7; } g.putImageData(im, 0, 0); }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.flipY = false;
  const pg = new THREE.PlaneGeometry(W, W, 200, 200); pg.rotateX(-Math.PI / 2); { const p = pg.attributes.position, u = pg.attributes.uv; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, terrain(x, z)); u.setXY(i, x / W + 0.5, z / W + 0.5); } pg.computeVertexNormals(); }
  const land = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map, roughness: 1 })); land.receiveShadow = true; scene.add(land);

  // ---- water
  const wg = new THREE.CircleGeometry(17.5, 48); wg.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(wg, new THREE.ShaderMaterial({ transparent: true, uniforms: { t: time, sun: { value: SUN } },
    vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: `varying vec3 w;uniform float t;uniform vec3 sun;${noise}float hh(vec2 p){return fb(p*.9+t*.25)+.6*fb(p*2.3-t*.33);}void main(){vec3 v=normalize(cameraPosition-w);vec2 p=w.xz;float e=.12;float a=hh(p);vec3 n=normalize(vec3((a-hh(p+vec2(e,0)))*.55,e*2.2,(a-hh(p+vec2(0,e)))*.55));
    float f=.05+.95*pow(1.-max(dot(n,v),0.),4.);vec3 r=reflect(-v,n);vec3 s=mix(vec3(.75,.88,.95),vec3(.22,.5,.85),clamp(r.y,0.,1.));float cl=smoothstep(.5,.8,fb(r.xz/(abs(r.y)+.15)*1.3));s=mix(s,vec3(1.),cl*.7);vec3 c=mix(vec3(.05,.24,.23),s,f);c+=vec3(1.,.85,.6)*pow(max(dot(r,sun),0.),260.)*5.;gl_FragColor=vec4(c,mix(.8,.97,f));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` })); water.position.set(POND.x, WATER, POND.z); scene.add(water);

  // ---- trees: round blobs covered with loose leaves
  const blob = (x, y, z, r, c1, c2, sq = 0.85) => {
    const out = [], ic = new THREE.IcosahedronGeometry(r * 0.93, 2), p = ic.attributes.position, v = new THREE.Vector3(), a = new THREE.Color(c1), b = new THREE.Color(c2), c = new THREE.Color(), col = [];
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + 0.09 * Math.sin(v.x * 5 / r + x) * Math.sin(v.y * 5 / r) * Math.cos(v.z * 4 / r + z); v.multiplyScalar(n); c.copy(a).lerp(b, clamp(v.y / r * 0.5 + 0.4, 0, 1)); col.push(c.r, c.g, c.b); p.setXYZ(i, v.x + x, v.y * sq + y, v.z + z); }
    ic.computeVertexNormals(); ic.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); out.push([ic, [], null]);
    const L = low ? 170 : 480, pos = [], nor = [], lc = [], t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
    for (let i = 0; i < L; i++) {
      v.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); t1.set(R() - 0.5, R() - 0.5, R() - 0.5).cross(v).normalize(); t2.crossVectors(v, t1).addScaledVector(v, 0.5).normalize(); const s = low ? 0.13 + R() * 0.13 : 0.09 + R() * 0.12, k = r * (0.93 + R() * 0.13);
      c.copy(a).lerp(b, clamp(v.y * 0.5 + 0.35 + R() * 0.35, 0, 1)); const o = [v.x * k + x, v.y * k * sq + y, v.z * k + z];
      for (const [e, f] of [[-1, 0], [0, -0.6], [0, 0.6], [1, 0], [0, 0.6], [0, -0.6]]) { pos.push(o[0] + t1.x * e * s + t2.x * f * s, o[1] + t1.y * e * s + t2.y * f * s, o[2] + t1.z * e * s + t2.z * f * s); nor.push(v.x, v.y, v.z); lc.push(c.r, c.g, c.b); }
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3)); out.push([lg, [], null]); return out;
  };
  const kinds = [
    { h: 6.9, r: 0.38, g: bake([['tube', [0.24, 0.42, 3.4, 9], '#6b4a30', [0, 1.6, 0]], ['tube', [0.09, 0.16, 2, 6], '#6b4a30', [0.7, 3.3, 0], [0, 0, -0.8]], ['tube', [0.09, 0.16, 2, 6], '#6b4a30', [-0.6, 3.2, 0.3], [0.3, 0, 0.8]], ...blob(0, 5, 0, 1.95, '#2f5f24', '#7fb23f'), ...blob(1.5, 4.2, 0.3, 1.35, '#2c5a22', '#74a83a'), ...blob(-1.3, 4.1, 0.6, 1.4, '#2c5a22', '#77ab3c'), ...blob(0.1, 4.3, -1.4, 1.35, '#2a5520', '#6fa238')]) },
    { h: 7.4, r: 0.22, g: bake([['tube', [0.13, 0.2, 5, 8], '#e6e0d2', [0, 2.5, 0]], ...[0.7, 1.3, 2.2, 2.9, 3.4].map((y, i) => ['box', [0.2, 0.05, 0.1], '#3b352e', [0.1 * Math.cos(i * 2), y, 0.13 * Math.sin(i * 2)], [0, i * 2, 0]]), ...blob(0, 6.1, 0, 1.3, '#6d8f2c', '#c6cf55', 1.05), ...blob(0.7, 4.9, 0.3, 1.05, '#668a2a', '#b9c64e'), ...blob(-0.6, 5, -0.4, 1.05, '#668a2a', '#bcc850')]) },
    { h: 5.6, r: 0.3, g: bake([['tube', [0.18, 0.32, 2.6, 8], '#573a2e', [0, 1.3, 0]], ...blob(0, 3.9, 0, 1.75, '#b8587c', '#ffd0dc', 0.95), ...blob(1.1, 3.3, 0.2, 1.1, '#b8587c', '#fbc3d3'), ...blob(-1, 3.4, 0.4, 1.15, '#b05076', '#ffcbd9')]) },
  ];
  const leafMat = paint({ side: THREE.DoubleSide, roughness: 0.9 }), sets = kinds.map(() => []);
  const free = (x, z, m) => pondAt(x, z) > 1.25 && pathGap(x, z) > m && HUTS.every((h) => Math.hypot(h.x - x, h.z - z) > 8) && Math.hypot(TRAMP.x - x, TRAMP.z - z) > 6 && Math.hypot(FIRE.x - x, FIRE.z - z) > 5.5 && Math.hypot(x, z - 34) > 5;
  const RT = seeded(12); // its own dice: the trees must stand in the same place on every screen
  for (let n = 0, tries = 0; n < 78 && tries < 6000; tries++) {
    const a = RT() * 6.283, far = n >= 46, r = far ? 77 + RT() * 13 : 14 + RT() * 56, x = Math.cos(a) * r, z = Math.sin(a) * r; if (!far && (!free(x, z, 2.6) || circles.some((c) => Math.hypot(c.x - x, c.z - z) < 5.5))) continue;
    n++; const k = far ? (RT() < 0.8 ? 0 : 1) : RT() < 0.5 ? 0 : RT() < 0.55 ? 1 : 2, s = far ? 1.1 + RT() * 0.6 : 0.85 + RT() * 0.4; sets[k].push([x, z, s, RT() * 6.28]);
    if (!far) { circles.push({ x, z, r: kinds[k].r * s, h: 4 * s }); perches.push([x, terrain(x, z) - 0.1 + kinds[k].h * s, z], [x + kinds[k].r * s + 0.75, terrain(x, z) + 2.3 * s, z, 1]); }
  }
  sets.forEach((l, k) => { const m = new THREE.InstancedMesh(kinds[k].g, leafMat, l.length); l.forEach(([x, z, s, a], i) => { M.position.set(x, terrain(x, z) - 0.1, z); M.rotation.set(0, a, 0); M.scale.setScalar(s); M.updateMatrix(); m.setMatrixAt(i, M.matrix); }); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); });
  // bare low branches, so that some birds sit within reach
  { const low1 = perches.filter((p) => p[3]); const b = new THREE.InstancedMesh(bake([['tube', [0.035, 0.07, 1.3, 6], '#5d4230', [-0.3, 0, 0], [0, 0, -1.45]]]), mat, low1.length); low1.forEach((p, i) => { M.position.set(p[0], p[1] - 0.08, p[2]); M.rotation.set(0, 0, 0); M.scale.setScalar(1); M.updateMatrix(); b.setMatrixAt(i, M.matrix); }); b.castShadow = true; b.frustumCulled = false; scene.add(b); }
  // ---- hedge around the park
  { const m = new THREE.InstancedMesh(bake(blob(0, 0.7, 0, 1.6, '#29501f', '#5f8f33', 0.8)), leafMat, 200); for (let i = 0; i < 200; i++) { const a = (i / 200) * 6.283, r = 75.6 + (i % 3) * 0.3; M.position.set(Math.cos(a) * r, terrain(Math.cos(a) * r, Math.sin(a) * r), Math.sin(a) * r); M.rotation.set(0, i, 0); M.scale.setScalar(1 + (i % 5) * 0.06); M.updateMatrix(); m.setMatrixAt(i, M.matrix); } m.frustumCulled = false; m.receiveShadow = true; scene.add(m); }

  // ---- grass and flowers that wave in the wind
  function field(geo, count, place, sway) {
    const mt = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
    mt.onBeforeCompile = (s) => { s.uniforms.uT = time; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position;vec3 wo=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;transformed.xz+=vec2(sin(uT*1.7+wo.x*.35+wo.z*.2),cos(uT*1.3+wo.z*.4))*position.y*position.y*${sway};`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);'); };
    const m = new THREE.InstancedMesh(geo, mt, count), c = new THREE.Color(); let n = 0;
    for (let i = 0; n < count && i < count * 6; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 72, x = Math.cos(a) * r, z = Math.sin(a) * r, q = place(x, z, c); if (!q) continue; M.position.set(x, terrain(x, z) - 0.03, z); M.rotation.set(0, R() * 6.28, 0); M.scale.setScalar(q); M.updateMatrix(); m.setMatrixAt(n, M.matrix); m.setColorAt(n++, c); }
    m.count = n; m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
  }
  const inHut = (x, z) => HUTS.some((h) => Math.abs(x - h.x) < 4.3 && Math.abs(z - h.z) < 3.8), open = (x, z, m) => pondAt(x, z) > 1.14 && !inHut(x, z) && Math.hypot(x - FIRE.x, z - FIRE.z) > 2.4 && pathGap(x, z) > m;
  { const pos = [], col = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.05 + 0.03 * i, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.24 + ((i * 7) % 5) * 0.05, w = 0.026, b = a * 1.7; pos.push(x - Math.cos(b) * w, 0, z - Math.sin(b) * w, x + Math.cos(b) * w, 0, z + Math.sin(b) * w, x * 1.6, h, z * 1.6); col.push(0.09, 0.19, 0.035, 0.09, 0.19, 0.035, 0.33, 0.5, 0.1); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    field(gg, low ? 7000 : 26000, (x, z, c) => open(x, z, 1.35) && (c.setHSL(0.24 + R() * 0.05, 0.5, 0.72 + R() * 0.25), 0.7 + R() * 0.75), '.55'); }
  field(bake([['tube', [0.012, 0.012, 0.3, 4], '#4c7a2a', [0, 0.15, 0]], ...[0, 1, 2, 3, 4].map((i) => ['ball', [0.045, 6], '#ffffff', [Math.cos(i * 1.257) * 0.055, 0.31, Math.sin(i * 1.257) * 0.055], [0, 0, 0], [1, 0.4, 1]]), ['ball', [0.035, 6], '#f2b21b', [0, 0.325, 0]]]), low ? 350 : 900, (x, z, c) => Math.sin(x * 0.21) * Math.cos(z * 0.17) > 0.15 && open(x, z, 1.7) && (c.set(['#ffffff', '#ff8fa8', '#ffe169', '#b69cff', '#ff7352'][Math.floor(R() * 5)]), 0.9 + R() * 0.6), '.4');
  // reeds
  { const m = new THREE.InstancedMesh(bake([0, 1, 2, 3, 4].flatMap((i) => [['tube', [0.012, 0.018, 1.5, 4], '#6c8a3a', [Math.cos(i * 2) * 0.16, 0.7, Math.sin(i * 2) * 0.16], [Math.sin(i) * 0.12, 0, Math.cos(i) * 0.12]], ...(i % 2 ? [] : [['pill', [0.04, 0.16, 6], '#6b4426', [Math.cos(i * 2) * 0.2, 1.45, Math.sin(i * 2) * 0.2]]])])), mat, 60); for (let i = 0; i < 60; i++) { const a = 3.6 + (i % 3) * 1.15 + R() * 0.55, r = pondR(a) * (0.93 + R() * 0.08), x = POND.x + Math.cos(a) * r, z = POND.z + Math.sin(a) * r; M.position.set(x, terrain(x, z), z); M.rotation.set(0, R() * 6, 0); M.scale.setScalar(0.8 + R() * 0.5); M.updateMatrix(); m.setMatrixAt(i, M.matrix); } m.castShadow = true; m.frustumCulled = false; scene.add(m); }
  // water lilies
  { const l = []; for (let i = 0; i < 16; i++) { const a = R() * 6.28, r = 5 + R() * 6; l.push(['tube', [0.38, 0.38, 0.02, 14], '#4f8d3a', [Math.cos(a) * r, 0.02, Math.sin(a) * r], [0, 0, 0], 0.7 + R() * 0.6]); if (i % 3 === 0) l.push(['cone', [0.14, 0.18, 7], '#ffd3e4', [Math.cos(a) * r, 0.1, Math.sin(a) * r], [Math.PI, 0, 0]]); } const m = mesh(l, mat, false); m.position.copy(water.position); scene.add(m); }

  // ---- huts
  const wood = ['#8a5f3c', '#7d5434', '#946842', '#865a38'], P = []; const add = (...p) => P.push(p);
  HUTS.forEach((h, hi) => {
    const y = terrain(h.x, h.z), T = 0.16, H = 2.9, tint = ['#b5442f', '#2f6f8f', '#d89a2b', '#5a8a3c'][hi], s = h.d ? -1 : 1, B = (x, yy, z, w, hh, l, c, solid = true) => { add('box', [w, hh, l], c, [h.x + x, y + yy, h.z + z * s]); if (solid) boxes.push({ x0: h.x + x - w / 2, x1: h.x + x + w / 2, z0: h.z + z * s - l / 2, z1: h.z + z * s + l / 2, y0: y + yy - hh / 2, y1: y + yy + hh / 2 }); };
    B(0, 0.05, 0, h.w * 2 + 0.5, 0.22, h.l * 2 + 0.5, '#7b6b58', false); floors.push({ x0: h.x - h.w - 0.25, x1: h.x + h.w + 0.25, z0: h.z - h.l - 0.25, z1: h.z + h.l + 0.25, y: y + 0.16 }, { x0: h.x - h.w - 0.6, x1: h.x + h.w + 0.6, z0: h.z - h.l - 0.6, z1: h.z + h.l + 0.6, y: y + H + 0.36 });
    const wall = (x, z, w, l) => { boxes.push({ x0: h.x + x - w / 2, x1: h.x + x + w / 2, z0: h.z + z * s - l / 2, z1: h.z + z * s + l / 2, y0: y, y1: y + H + 0.2 }); for (let i = 0; i < 9; i++) add('box', [w + (w > l ? 0.12 : 0), 0.31, l + (l > w ? 0.12 : 0)], wood[(i * 3 + hi + (x > 0)) % 4], [h.x + x + (i % 2 ? 0.012 : 0), y + 0.32 + i * 0.325, h.z + z * s]); };
    wall(-h.w, 0, T, h.l * 2); wall(h.w, 0, T, h.l * 2); wall(0, -h.l, h.w * 2, T); const side = h.w - 0.85; wall(-h.w + side / 2, h.l, side, T); wall(h.w - side / 2, h.l, side, T);
    B(0, 2.72, h.l, 1.75, 0.55, T, wood[1], false); for (const x of [-0.92, 0.92]) B(x, 1.35, h.l, 0.16, 2.5, 0.28, tint, false); B(0, 2.52, h.l, 2, 0.18, 0.3, tint, false);
    for (const x of [-2.15, 2.15]) { B(x, 1.6, h.l + 0.02, 1, 0.9, 0.22, '#f3ead6', false); B(x, 1.6, h.l + 0.05, 0.82, 0.72, 0.24, '#8fc3d6', false); B(x, 1.6, h.l + 0.07, 0.05, 0.72, 0.25, '#f3ead6', false); B(x, 1.02, h.l + 0.25, 1, 0.2, 0.3, tint, false); for (let i = 0; i < 4; i++) add('ball', [0.1, 6], ['#ff6f7d', '#ffd257', '#ffffff', '#c58bff'][i], [h.x + x - 0.33 + i * 0.22, y + 1.2, h.z + (h.l + 0.27) * s]); }
    B(0, H + 0.2, 0, h.w * 2 + 1.2, 0.3, h.l * 2 + 1.2, tint, false); B(0, H + 0.03, 0, h.w * 2 + 0.9, 0.1, h.l * 2 + 0.9, '#5b3e28', false); B(0, H + 0.4, 0, h.w * 2 + 1, 0.12, h.l * 2 + 1, '#6f9a3c', false); // a grass roof
    B(2.3, 0.6, -2.2, 1.7, 0.1, 0.85, '#a9794c'); B(2.3, 0.34, -2.2, 1.5, 0.5, 0.65, '#7b5434'); B(-2.3, 0.45, -2.1, 1.5, 0.6, 0.85, '#6b4327'); B(-2.3, 0.62, -1.68, 0.22, 0.2, 0.05, '#e2b23a', false); B(0, 0.18, 0, 2.6, 0.03, 1.9, tint, false); B(0, 0.2, 0, 2.2, 0.03, 1.5, '#eadfc6', false);
    SPOTS.push([h.x + 2.3, y + 1.0, h.z - 2.2 * s], [h.x - 2.3, y + 1.1, h.z - 2.1 * s]); perches.push([h.x + 3, y + H + 0.5, h.z + 2.7], [h.x - 2.4, y + H + 0.5, h.z - 2]);
  });
  // ---- jetty, benches, lamps, campfire, trampoline
  { const x = POND.x + 1.5, z0 = POND.z + 5, z1 = POND.z + 15.8; for (let i = 0; i < 27; i++) add('box', [2, 0.08, 0.36], wood[i % 4], [x, 0.16, z0 + 0.2 + i * 0.4]); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) add('tube', [0.09, 0.09, 2.8, 7], '#5b3e28', [x + s * 0.95, -0.85, z0 + 0.4 + i * 2.4]); floors.push({ x0: x - 1, x1: x + 1, z0, z1, y: 0.2 }); SPOTS.push([x, 0.65, z0 + 0.8]); }
  [[-9, 11.5, 0.9], [23, 3, -1.9], [-14, -13, 1.9], [13, -26, -0.3]].forEach(([x, z, a]) => { const y = terrain(x, z), c = Math.cos(a), s = Math.sin(a), at = (u, v) => [x + u * c + v * s, z - u * s + v * c]; for (let i = 0; i < 3; i++) { let q = at(0, i * 0.17); add('box', [1.9, 0.05, 0.14], '#a8733f', [q[0], y + 0.47, q[1]], [0, a, 0]); q = at(0, -0.12 - i * 0.03); add('box', [1.9, 0.13, 0.045], '#a8733f', [q[0], y + 0.64 + i * 0.17, q[1]], [0, a, 0]); } for (const u of [-0.8, 0.8]) { const q = at(u, 0.12); add('box', [0.07, 0.95, 0.5], '#2d3a36', [q[0], y + 0.25, q[1]], [0, a, 0]); } circles.push({ x, z, r: 0.45, h: y + 0.5 }); perches.push([x, y + 1.08, z]); });
  SPOTS.push([-9, terrain(-9, 11.5) + 0.85, 11.5]);
  [[-6, 14], [21, 9], [-15, -8], [3, -28], [26, -14], [-22, 28]].forEach(([x, z]) => { const y = terrain(x, z); add('tube', [0.05, 0.09, 3, 8], '#26332f', [x, y + 1.5, z]); add('ball', [0.2, 10], '#fff3cf', [x, y + 3.1, z]); add('cone', [0.3, 0.2, 10], '#26332f', [x, y + 3.35, z]); circles.push({ x, z, r: 0.12, h: y + 3 }); perches.push([x, y + 3.46, z]); });
  { const y = terrain(FIRE.x, FIRE.z); for (let i = 0; i < 9; i++) add('ico', [0.2, 1], '#8b8a86', [FIRE.x + Math.cos(i * 0.7) * 0.75, y + 0.08, FIRE.z + Math.sin(i * 0.7) * 0.75]); for (let i = 0; i < 4; i++) add('tube', [0.07, 0.09, 1, 7], '#4a3021', [FIRE.x, y + 0.2, FIRE.z], [1.2, i * 1.57, 0]); for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4, x = FIRE.x + Math.cos(a) * 2.5, z = FIRE.z + Math.sin(a) * 2.5; add('tube', [0.24, 0.24, 1.5, 10], '#7b5434', [x, y + 0.2, z], [Math.PI / 2, 0, a, 'XYZ']); circles.push({ x, z, r: 0.35, h: y + 0.4 }); } FIRE.y = y; }
  { const y = terrain(TRAMP.x, TRAMP.z); TRAMP.y = y + 0.85; add('tube', [TRAMP.r - 0.3, TRAMP.r - 0.3, 0.04, 28], '#20242b', [TRAMP.x, TRAMP.y, TRAMP.z]); add('ring', [TRAMP.r - 0.12, 0.16], '#2e7fd0', [TRAMP.x, TRAMP.y, TRAMP.z], [Math.PI / 2, 0, 0]); for (let i = 0; i < 6; i++) add('tube', [0.05, 0.05, 0.85, 6], '#9aa3a8', [TRAMP.x + Math.cos(i * 1.047) * 2.1, y + 0.42, TRAMP.z + Math.sin(i * 1.047) * 2.1]); }
  scene.add(mesh(P, mat));
  // ---- sign at the entrance
  { const c = document.createElement('canvas'); c.width = 512; c.height = 192; const x = c.getContext('2d'); x.fillStyle = '#2f5d3a'; x.fillRect(0, 0, 512, 192); x.strokeStyle = '#f5e9c8'; x.lineWidth = 8; x.strokeRect(12, 12, 488, 168); x.fillStyle = '#f5e9c8'; x.textAlign = 'center'; x.font = '600 58px "Lilita One", sans-serif'; x.fillText('Het Vredespark', 256, 88); x.font = '34px Nunito, sans-serif'; x.fillText('Verboden vogels te meppen', 256, 142); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sg = new THREE.Group(), pl = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.98), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 })); pl.position.set(0, 1.6, 0.06); sg.add(pl, mesh([['box', [2.7, 1.06, 0.08], '#244a2d', [0, 1.6, 0]], ['tube', [0.06, 0.06, 2.1, 7], '#5b3e28', [-1.1, 1, -0.05]], ['tube', [0.06, 0.06, 2.1, 7], '#5b3e28', [1.1, 1, -0.05]]], mat)); sg.position.set(-4.6, terrain(-4.6, 27), 27); sg.rotation.y = 0.35; scene.add(sg); circles.push({ x: -4.6, z: 27, r: 0.8, h: 2.2 }); }

  return { time, update(dt, focus) { time.value += dt; sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(SUN, 80); } };
}
