// Pooled world effects: tracers, impacts (dust, sparks, chips, bullet holes), cloth puffs, smoke, enemy muzzle flashes.
import * as THREE from 'three';

const DIR = './assets/weapon/';
const SURF = { // dust colour, dust amount, sparks, chips, hole cell, chip colour
  dirt: { c: [0.36, 0.27, 0.18], dust: 7, sparks: 0, chips: 6, cell: 2, chip: [0.16, 0.11, 0.07], size: 1.25 },
  concrete: { c: [0.46, 0.43, 0.38], dust: 6, sparks: 2, chips: 5, cell: 0, chip: [0.42, 0.40, 0.36], size: 1 },
  metal: { c: [0.30, 0.29, 0.27], dust: 1, sparks: 9, chips: 0, cell: 1, chip: [0.2, 0.2, 0.2], size: 0.5 },
  wood: { c: [0.40, 0.29, 0.18], dust: 2, sparks: 0, chips: 6, cell: 3, chip: [0.45, 0.30, 0.17], size: 0.7 },
};
const rnd = (a, b) => a + Math.random() * (b - a);

const BILL_VERT = `
  attribute vec4 iPos, iCol, iAux; // xyz size | rgb alpha | rotation cell 0 0
  varying vec2 vUv, vUv0; varying vec4 vC; varying float vNear;
  #include <common>
  #include <fog_pars_vertex>
  void main(){
    float c = cos(iAux.x), s = sin(iAux.x); vec2 q = mat2(c, s, -s, c) * position.xy;
    vec4 mvPosition = viewMatrix * vec4(iPos.xyz, 1.); mvPosition.xy += q * iPos.w;
    vUv0 = position.xy + .5; vUv = CELL; vC = iCol; vNear = smoothstep(.12, .7, -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

function pool(n, material) { // instanced billboards driven by typed arrays
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('position', q.attributes.position); g.setIndex(q.index); g.instanceCount = n;
  const mk = (name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.visible = false;
  return { n, mesh, i: 0, pos: mk('iPos'), col: mk('iCol'), aux: mk('iAux'), live: 0,
    life: new Float32Array(n), max: new Float32Array(n), vel: new Float32Array(n * 3), grow: new Float32Array(n), spin: new Float32Array(n), alpha: new Float32Array(n), drag: new Float32Array(n), grav: new Float32Array(n) };
}

export function createEffects({ scene, camera, quality = {} }) {
  const amount = quality.particles ?? 1, group = new THREE.Group(); group.name = 'effects'; scene.add(group);
  const tl = new THREE.TextureLoader(), smokeTex = tl.load(DIR + 'smoke.jpg'), flashTex = tl.load(DIR + 'flash.jpg'), holeTex = tl.load(DIR + 'holes.png'); holeTex.colorSpace = THREE.SRGBColorSpace;
  const light = new THREE.Color(1.9, 1.55, 1.2);
  const fogU = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);

  const smokeMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: { ...fogU(), map: { value: smokeTex }, uLight: { value: light } },
    vertexShader: BILL_VERT.replace('CELL', '(position.xy + .5 + vec2(mod(iAux.y, 2.), floor(iAux.y / 2.))) * .5'),
    fragmentShader: `uniform sampler2D map; uniform vec3 uLight; varying vec2 vUv, vUv0; varying vec4 vC; varying float vNear;
      #include <common>
      #include <fog_pars_fragment>
      void main(){ vec3 t = texture2D(map, vUv).rgb; float a = t.r * vC.a * vNear; if (a < .004) discard;
      gl_FragColor = vec4(vC.rgb * uLight * (.62 + (t.g - .5) * .9 + (t.b - .5) * .3), a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
      }` });
  const glowMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { map: { value: flashTex } },
    vertexShader: BILL_VERT.replace('CELL', '(position.xy + .5 + vec2(mod(iAux.y, 4.), 1.)) * vec2(.25, .5)').replace('#include <fog_pars_vertex>', '').replace('#include <fog_vertex>', ''),
    fragmentShader: `uniform sampler2D map; varying vec2 vUv, vUv0; varying vec4 vC; varying float vNear;
      void main(){ float i = texture2D(map, vUv).r; vec3 c = mix(vC.rgb, vec3(1., .92, .75), smoothstep(.35, .95, i)); gl_FragColor = vec4(c * i * (1. + 4. * i) * vC.a, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
  const smoke = pool(Math.max(48, Math.round(200 * amount)), smokeMat), glow = pool(24, glowMat);
  smoke.mesh.renderOrder = 5; glow.mesh.renderOrder = 6; group.add(smoke.mesh, glow.mesh);

  // streaks: tracers and sparks share one instanced, camera-facing ribbon
  const NT = 24, NS = Math.max(24, Math.round(110 * amount)), N = NT + NS;
  const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); sg.setIndex([0, 1, 2, 0, 2, 3]); sg.instanceCount = N;
  const sA = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage), sB = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage), sC = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
  sg.setAttribute('a', sA); sg.setAttribute('b', sB); sg.setAttribute('col', sC); // a: tail xyz + width, b: head xyz + intensity
  const streaks = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 a, b; attribute vec3 col; varying vec3 vC; varying vec2 vQ;
      void main(){ vec3 p = mix(a.xyz, b.xyz, position.x), d = b.xyz - a.xyz; vec3 s = normalize(cross(d + vec3(1e-6), cameraPosition - p) + vec3(1e-7));
      float dist = length(cameraPosition - p); p += s * position.y * max(a.w, dist * .0011) * step(1e-5, a.w); vC = col * b.w; vQ = position.xy; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `varying vec3 vC; varying vec2 vQ; void main(){ float e = 1. - vQ.y * vQ.y; gl_FragColor = vec4(vC * e * e * vQ.x * vQ.x, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); streaks.frustumCulled = false; streaks.visible = false; streaks.renderOrder = 7; group.add(streaks);
  // electric arcs: jagged ribbons of light that jump to another shape a few times and are gone
  const NA = 12, AS = 14, ag = new THREE.InstancedBufferGeometry(); ag.setAttribute('position', sg.attributes.position); ag.setIndex(sg.index); ag.instanceCount = NA * AS * 2;
  const aA = new THREE.InstancedBufferAttribute(new Float32Array(NA * AS * 8), 4).setUsage(THREE.DynamicDrawUsage), aB = new THREE.InstancedBufferAttribute(new Float32Array(NA * AS * 8), 4).setUsage(THREE.DynamicDrawUsage); ag.setAttribute('a', aA); ag.setAttribute('b', aB);
  const arcMesh = new THREE.Mesh(ag, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 a, b; varying float vK; varying vec2 vQ;
      void main(){ vec3 d = b.xyz - a.xyz, p = mix(a.xyz, b.xyz, position.x) + d * (position.x - .5) * .06; vec3 s = normalize(cross(d + vec3(1e-6), cameraPosition - p) + vec3(1e-7));
      float dist = length(cameraPosition - p); p += s * position.y * max(a.w, dist * .0055) * step(1e-5, a.w); vK = b.w; vQ = position.xy; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `varying float vK; varying vec2 vQ; void main(){ float r = abs(vQ.y), halo = pow(1. - r, 2.4), core = smoothstep(.30, .08, r); gl_FragColor = vec4((vec3(.16, .42, 1.7) * halo + vec3(2.4, 3.2, 5.) * core) * vK, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); arcMesh.frustumCulled = false; arcMesh.visible = false; arcMesh.renderOrder = 8; group.add(arcMesh);
  const arcs = Array.from({ length: NA }, () => ({ life: 0, next: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), k: 1 })); let arcI = 0;
  const jag = new Float32Array((AS + 1) * 3), aU = new THREE.Vector3(), aV = new THREE.Vector3(), aD = new THREE.Vector3();
  function shapeArc(n) { // a random walk pinned at both ends, with a few short side branches
    const c = arcs[n], A = aA.array, B = aB.array, o = n * AS * 8; aD.subVectors(c.to, c.from); const len = aD.length() || 1; aD.divideScalar(len); aU.set(0, 1, 0); if (Math.abs(aD.y) > 0.9) aU.set(1, 0, 0); aU.cross(aD).normalize(); aV.crossVectors(aD, aU);
    const wild = Math.min(0.42, 0.05 + len * 0.035); let u = 0, v = 0;
    for (let i = 0; i <= AS; i++) { const t = i / AS, pin = Math.min(1, t * 4, (1 - t) * 4); u = u * 0.55 + rnd(-1, 1) * wild; v = v * 0.55 + rnd(-1, 1) * wild; for (let x = 0; x < 3; x++) jag[i * 3 + x] = c.from.getComponent(x) + aD.getComponent(x) * len * t + (aU.getComponent(x) * u + aV.getComponent(x) * v) * pin; }
    for (let i = 0; i < AS; i++) {
      const k = o + i * 4, j = i * 3, m2 = k + AS * 4, br = i > 1 && Math.random() < 0.38, l = rnd(0.12, 0.5) * Math.min(1, len * 0.2);
      for (let x = 0; x < 3; x++) { A[k + x] = jag[j + x]; B[k + x] = jag[j + 3 + x]; A[m2 + x] = jag[j + x]; B[m2 + x] = jag[j + x] + aD.getComponent(x) * l + (aU.getComponent(x) * Math.sign(rnd(-1, 1)) + aV.getComponent(x) * rnd(-1, 1)) * l; }
      A[k + 3] = 0.034 * c.k; A[m2 + 3] = br ? 0.014 * c.k : 0;
    }
  }
  const tr = Array.from({ length: NT }, () => ({ on: false, from: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0, d: 0, speed: 0, seg: 0 }));
  const spLife = new Float32Array(NS), spP = new Float32Array(NS * 3), spV = new Float32Array(NS * 3); let trI = 0, spI = 0, streakLive = false;

  // bullet holes
  const ND = quality.tier === 'low' ? 40 : 90, dg = new THREE.PlaneGeometry(1, 1), cell = new THREE.InstancedBufferAttribute(new Float32Array(ND * 2), 2); dg.setAttribute('cell', cell);
  const dm = new THREE.MeshStandardMaterial({ map: holeTex, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  dm.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cell;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (uv + cell) * .5;'); };
  dm.customProgramCacheKey = () => 'holes';
  const holes = new THREE.InstancedMesh(dg, dm, ND); holes.frustumCulled = false; holes.receiveShadow = true; holes.instanceMatrix.setUsage(THREE.DynamicDrawUsage); holes.renderOrder = 1; group.add(holes);
  // solid chips
  const NC = Math.max(20, Math.round(70 * amount)), chips = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.95 }), NC);
  chips.frustumCulled = false; chips.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(chips);
  const chLife = new Float32Array(NC), chP = new Float32Array(NC * 3), chV = new Float32Array(NC * 3), chS = new Float32Array(NC), chF = new Float32Array(NC); let chI = 0, chLive = false, dI = 0;

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p = new THREE.Vector3(), s3 = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), e = new THREE.Euler(), tc = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  tc.set(1, 1, 1); for (let i = 0; i < NC; i++) { chips.setMatrixAt(i, ZERO); chips.setColorAt(i, tc); } for (let i = 0; i < ND; i++) holes.setMatrixAt(i, ZERO);

  function emit(P, x, y, z, vx, vy, vz, size, grow, life, r, g, b, a, drag, grav, cellN) {
    const i = P.i; P.i = (i + 1) % P.n; const k = i * 4;
    P.pos.array[k] = x; P.pos.array[k + 1] = y; P.pos.array[k + 2] = z; P.pos.array[k + 3] = size; P.col.array[k] = r; P.col.array[k + 1] = g; P.col.array[k + 2] = b; P.col.array[k + 3] = a; P.aux.array[k] = Math.random() * 6.28; P.aux.array[k + 1] = cellN;
    P.vel[i * 3] = vx; P.vel[i * 3 + 1] = vy; P.vel[i * 3 + 2] = vz; P.life[i] = P.max[i] = life; P.grow[i] = grow; P.alpha[i] = a; P.drag[i] = drag; P.grav[i] = grav; P.spin[i] = rnd(-0.7, 0.7); P.live = 1; P.mesh.visible = true;
  }
  function step(P, dt, flash) {
    if (!P.live) return; let live = 0; const A = P.pos.array, C = P.col.array, X = P.aux.array;
    for (let i = 0; i < P.n; i++) {
      if (P.life[i] <= 0) continue; const k = i * 4, v = i * 3; P.life[i] -= dt;
      if (P.life[i] <= 0) { A[k + 3] = 0; C[k + 3] = 0; continue; } live = 1; const t = 1 - P.life[i] / P.max[i];
      if (flash) { C[k + 3] = P.alpha[i] * (1 - t * 0.7); continue; }
      const dr = Math.exp(-P.drag[i] * dt); P.vel[v] = P.vel[v] * dr + 0.25 * dt; P.vel[v + 1] = P.vel[v + 1] * dr - P.grav[i] * dt; P.vel[v + 2] *= dr;
      A[k] += P.vel[v] * dt; A[k + 1] += P.vel[v + 1] * dt; A[k + 2] += P.vel[v + 2] * dt; A[k + 3] += P.grow[i] * dr * dt; P.grow[i] *= Math.exp(-2.2 * dt); X[k] += P.spin[i] * dt; C[k + 3] = P.alpha[i] * Math.min(1, t * 14) * (1 - t) * (1 - t);
    }
    P.pos.needsUpdate = P.col.needsUpdate = P.aux.needsUpdate = true; if (!live) { P.live = 0; P.mesh.visible = false; }
  }
  function spark(x, y, z, nx, ny, nz, sp) {
    const i = spI; spI = (spI + 1) % NS; spLife[i] = rnd(0.15, 0.45); const k = i * 3; spP[k] = x; spP[k + 1] = y; spP[k + 2] = z;
    spV[k] = (nx + rnd(-0.8, 0.8)) * sp; spV[k + 1] = (ny + rnd(-0.5, 1)) * sp; spV[k + 2] = (nz + rnd(-0.8, 0.8)) * sp; streakLive = true; streaks.visible = true;
  }

  // the shock ring of the boss: a low wall of light and dust that runs outwards, to be jumped over
  const ringMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float k; varying vec2 vU; void main(){ float e = pow(1. - vU.y, 1.6) * k * (.75 + .25 * sin(vU.x * 90.)); gl_FragColor = vec4(vec3(2.6, .95, .3) * e, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
  const rings = [0, 1].map(() => { const r = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 56, 1, true).translate(0, 0.5, 0), ringMat.clone()); r.visible = false; r.frustumCulled = false; r.renderOrder = 6; r.t = -1; group.add(r); return r; });

  const api = {
    light,
    /** An electric shock from one point to another; k: how strong it looks. */
    arc(from, to, k = 1) {
      const n = arcI, c = arcs[n]; arcI = (arcI + 1) % NA; c.from.copy(from); c.to.copy(to); c.k = k; c.life = 0.17; c.next = 0; shapeArc(n); arcMesh.visible = true;
      emit(glow, to.x, to.y, to.z, 0, 0, 0, 1.1 * k, 0, 0.12, 0.12, 0.35, 1, 1.1 * k, 0, 0, (Math.random() * 4) | 0);
    },
    ringMeshes: rings,
    /** Shock ring from p, running `reach` metres at `speed`. */
    shock(p, reach, speed) {
      const r = rings[0].t < 0 ? rings[0] : rings[1]; r.t = 0; r.reach = reach; r.speed = speed; r.position.copy(p); r.visible = true; r.scale.set(0.5, 0.5, 0.5);
      for (let i = 0, n = Math.round(26 * Math.max(0.6, amount)); i < n; i++) { const a = (i / n) * 6.283, v = rnd(4, 9); emit(smoke, p.x + Math.cos(a) * 0.6, p.y + 0.15, p.z + Math.sin(a) * 0.6, Math.cos(a) * v, rnd(0.4, 1.6), Math.sin(a) * v, rnd(0.4, 0.8), rnd(1.6, 2.8), rnd(0.7, 1.3), 0.5, 0.45, 0.37, rnd(0.35, 0.6), 2.2, 0.4, (Math.random() * 4) | 0); }
      for (let i = 0; i < 14; i++) spark(p.x, p.y + 0.1, p.z, rnd(-1, 1), 1, rnd(-1, 1), rnd(3, 7));
    },
    /** A heavy thing hits the ground or a wall: dust, sparks and chips. */
    burst(p, big = 1) {
      const n = Math.round(16 * big * Math.max(0.6, amount)); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = rnd(0.8, 4.5); emit(smoke, p.x, p.y + 0.2, p.z, Math.cos(a) * v, rnd(0.6, 3.4), Math.sin(a) * v, rnd(0.35, 0.8) * big, rnd(1.4, 2.6), rnd(0.7, 1.5), 0.55, 0.52, 0.47, rnd(0.4, 0.7), 2.4, 0.9, (Math.random() * 4) | 0); }
      for (let i = 0; i < 12; i++) spark(p.x, p.y + 0.1, p.z, rnd(-1, 1), 1.2, rnd(-1, 1), rnd(2, 6));
    },
    /** A rocket goes off at p: flash, fire, dark smoke, a ring of dust and sparks. */
    explosion(p) {
      const r4 = () => (Math.random() * 4) | 0, k = Math.max(0.6, amount);
      emit(glow, p.x, p.y + 0.4, p.z, 0, 0, 0, 7, 0, 0.10, 1, 0.85, 0.55, 1.8, 0, 0, r4()); for (let i = 0; i < 4; i++) emit(glow, p.x + rnd(-0.8, 0.8), p.y + rnd(0.2, 1.2), p.z + rnd(-0.8, 0.8), 0, 0, 0, rnd(2.4, 4), 0, rnd(0.12, 0.24), 1, 0.5, 0.14, 1.5, 0, 0, r4());
      for (let i = 0, n = Math.round(15 * k); i < n; i++) { const a = Math.random() * 6.283, v = rnd(1, 6.5); emit(smoke, p.x, p.y + 0.3, p.z, Math.cos(a) * v, rnd(0.5, 6), Math.sin(a) * v, rnd(0.9, 1.7), rnd(5, 9), rnd(0.35, 0.8), 3.2, 1.05, 0.22, 0.95, 3, -0.6, r4()); }
      for (let i = 0, n = Math.round(17 * k); i < n; i++) { const a = Math.random() * 6.283, v = rnd(0.6, 4), g = rnd(0.10, 0.22); emit(smoke, p.x, p.y + rnd(0.2, 0.9), p.z, Math.cos(a) * v, rnd(1, 4.6), Math.sin(a) * v, rnd(1.1, 2), rnd(3, 5), rnd(2.4, 4.6), g, g * 0.94, g * 0.86, rnd(0.7, 0.95), 1.5, -0.3, r4()); }
      for (let i = 0, n = Math.round(14 * k); i < n; i++) { const a = (i / n) * 6.283, v = rnd(8, 13); emit(smoke, p.x, p.y + 0.1, p.z, Math.cos(a) * v, rnd(0.2, 1), Math.sin(a) * v, 0.5, rnd(3, 5), rnd(0.7, 1.2), 0.5, 0.44, 0.35, 0.4, 3.4, 0, r4()); }
      for (let i = 0; i < 26; i++) spark(p.x, p.y + 0.2, p.z, rnd(-1, 1), rnd(0.2, 1.4), rnd(-1, 1), rnd(6, 15));
    },
    /** Smoke behind a flying rocket. */
    trail(p, dir) { emit(smoke, p.x, p.y, p.z, -dir.x * 2 + rnd(-0.3, 0.3), -dir.y * 2 + rnd(0, 0.4), -dir.z * 2 + rnd(-0.3, 0.3), rnd(0.14, 0.24), rnd(0.8, 1.4), rnd(0.7, 1.3), 0.62, 0.6, 0.57, rnd(0.4, 0.6), 2, -0.1, (Math.random() * 4) | 0); },
    /** Sand thrown up by a wheel; vx, vz: speed of the car, k: how much. */
    dust(p, vx, vz, k) { emit(smoke, p.x, p.y, p.z, vx * 0.25 + rnd(-0.6, 0.6), rnd(0.3, 1.1), vz * 0.25 + rnd(-0.6, 0.6), rnd(0.25, 0.45), rnd(1.6, 2.8), rnd(0.8, 1.7), 0.58, 0.5, 0.4, k * rnd(0.22, 0.42), 1.6, 0.1, (Math.random() * 4) | 0); },
    /** Smoke from an engine that suffered too much. */
    fume(p, black) { const g = black ? 0.1 : 0.55; emit(smoke, p.x + rnd(-0.3, 0.3), p.y, p.z + rnd(-0.2, 0.2), rnd(-0.2, 0.4), rnd(1, 1.9), rnd(-0.2, 0.2), rnd(0.2, 0.4), rnd(1, 1.9), rnd(1.4, 2.6), g, g, g, rnd(0.35, 0.6), 0.6, -0.2, (Math.random() * 4) | 0); },
    /** The blast that leaves the back of the tube. */
    backblast(p, dir) {
      for (let i = 0; i < 14; i++) { const v = rnd(3, 11); emit(smoke, p.x - dir.x, p.y - dir.y, p.z - dir.z, -dir.x * v + rnd(-1.3, 1.3), -dir.y * v + rnd(-0.6, 1.4), -dir.z * v + rnd(-1.3, 1.3), rnd(0.2, 0.4), rnd(2, 3.6), rnd(0.6, 1.4), 0.6, 0.57, 0.52, rnd(0.3, 0.5), 2.6, -0.15, (Math.random() * 4) | 0); }
    },
    /** One puff of the orange smoke that marks an airdrop. */
    beacon(x, y, z) { emit(smoke, x, y, z, rnd(0.1, 0.5), rnd(1.6, 2.4), rnd(-0.2, 0.2), rnd(0.3, 0.5), rnd(1.5, 2.3), rnd(3, 4.5), 0.95, 0.3, 0.08, rnd(0.35, 0.5), 0.35, -0.12, (Math.random() * 4) | 0); },
    tracer(from, to, enemy) {
      const t = tr[trI], k = trI * 3; trI = (trI + 1) % NT; t.on = true; t.from.copy(from); t.dir.subVectors(to, from); t.len = t.dir.length(); if (t.len < 0.5) { t.on = false; return; } t.dir.divideScalar(t.len); t.d = 0; t.speed = enemy ? 190 : 330; t.seg = enemy ? 5 : 8;
      if (enemy) { sC.array[k] = 9; sC.array[k + 1] = 2.2; sC.array[k + 2] = 0.7; } else { sC.array[k] = 8; sC.array[k + 1] = 5.2; sC.array[k + 2] = 2.2; } sC.needsUpdate = true; streakLive = true; streaks.visible = true;
    },
    impact(pt, n, surface) {
      const S = SURF[surface] || SURF.concrete, c = S.c, d = Math.max(1, Math.round(S.dust * Math.max(0.5, amount)));
      for (let i = 0; i < d; i++) { const f = i / d, sp = rnd(0.5, 1.4) + f * 4.6, j = rnd(0.85, 1.15); emit(smoke, pt.x + n.x * 0.05, pt.y + n.y * 0.05, pt.z + n.z * 0.05, n.x * sp + rnd(-1.1, 1.1), n.y * sp + rnd(0, 0.8), n.z * sp + rnd(-1.1, 1.1), rnd(0.16, 0.36) * S.size * (1 - f * 0.4), rnd(1.0, 2.8) * S.size * (1 - f * 0.45), rnd(0.6, 1.7), c[0] * j, c[1] * j, c[2] * j, rnd(0.65, 1), 3.2, 0.35, (Math.random() * 4) | 0); }
      for (let i = 0; i < S.sparks; i++) spark(pt.x + n.x * 0.02, pt.y + n.y * 0.02, pt.z + n.z * 0.02, n.x, n.y, n.z, rnd(2, 6.5));
      if (surface === 'metal') emit(glow, pt.x + n.x * 0.03, pt.y + n.y * 0.03, pt.z + n.z * 0.03, 0, 0, 0, rnd(0.25, 0.4), 0, 0.05, 1, 0.5, 0.15, 0.8, 0, 0, (Math.random() * 4) | 0);
      const nc = Math.round(S.chips * amount); for (let i = 0; i < nc; i++) { const j = chI; chI = (chI + 1) % NC; const k = j * 3; chLife[j] = rnd(0.5, 1.1); chP[k] = pt.x + n.x * 0.03; chP[k + 1] = pt.y + n.y * 0.03; chP[k + 2] = pt.z + n.z * 0.03; const sp = rnd(1, 3.4); chV[k] = n.x * sp + rnd(-1, 1); chV[k + 1] = n.y * sp + rnd(0.4, 2.2); chV[k + 2] = n.z * sp + rnd(-1, 1); chS[j] = rnd(0.008, 0.024); chF[j] = pt.y - 0.02 - (Math.abs(n.y) > 0.7 ? 0 : 3); chips.setColorAt(j, tc.setRGB(S.chip[0], S.chip[1], S.chip[2])); chips.instanceColor.needsUpdate = true; chLive = true; }
      // hole decal
      q.setFromUnitVectors(Z, n); q2.setFromAxisAngle(Z, Math.random() * 6.28); q.multiply(q2); const sz = (S.cell === 2 ? 0.20 : S.cell === 1 ? 0.085 : 0.15) * rnd(0.8, 1.25);
      holes.setMatrixAt(dI, m.compose(p.copy(pt).addScaledVector(n, 0.004), q, s3.set(sz, sz, sz))); cell.setXY(dI, S.cell % 2, 1 - (S.cell >> 1)); cell.needsUpdate = holes.instanceMatrix.needsUpdate = true; dI = (dI + 1) % ND;
    },
    puff(pt) { for (let i = 0; i < 4; i++) emit(smoke, pt.x, pt.y, pt.z, rnd(-0.7, 0.7), rnd(-0.1, 0.7), rnd(-0.7, 0.7), rnd(0.16, 0.28), rnd(1.0, 1.8), rnd(0.3, 0.7), 0.36, 0.32, 0.26, rnd(0.35, 0.6), 4, 0.2, (Math.random() * 4) | 0); },
    muzzleSmoke(pos, dir) { const sp = rnd(0.5, 1.1); emit(smoke, pos.x, pos.y, pos.z, dir.x * sp, dir.y * sp + 0.15, dir.z * sp, 0.05, rnd(0.35, 0.6), rnd(0.5, 1.0), 0.5, 0.48, 0.45, 0.11, 2.4, -0.25, (Math.random() * 4) | 0); },
    enemyFlash(pos, dir) { const z = rnd(0.55, 0.95); emit(glow, pos.x + dir.x * 0.1, pos.y + dir.y * 0.1, pos.z + dir.z * 0.1, 0, 0, 0, z, 0, 0.06, 1, 0.45, 0.12, 1.6, 0, 0, (Math.random() * 4) | 0); emit(smoke, pos.x + dir.x * 0.25, pos.y + dir.y * 0.25, pos.z + dir.z * 0.25, dir.x * 1.4, dir.y * 1.4 + 0.2, dir.z * 1.4, 0.14, 0.8, 0.8, 0.45, 0.43, 0.4, 0.28, 3, -0.2, (Math.random() * 4) | 0); },
    /** Sunlight catching a barrel: the warning before a zombie fires. */
    glint(pos) { for (const z of [0.5, 0.26]) emit(glow, pos.x, pos.y, pos.z, 0, 0, 0, z, 0, 0.22, 1, 0.9, 0.7, 0.9, 0, 0, (Math.random() * 4) | 0); },
    update(dt) {
      dt = Math.min(dt, 0.05); for (const r of rings) if (r.t >= 0) { r.t += dt; const d = 0.5 + r.t * r.speed, k = 1 - d / (r.reach + 0.5); if (k <= 0) { r.t = -1; r.visible = false; } else { r.scale.set(d, 0.55, d); r.material.uniforms.k.value = Math.min(1, k * 1.6 + 0.15); } }
      step(smoke, dt, false); step(glow, dt, true);
      if (arcMesh.visible) {
        let live = false; for (let n = 0; n < NA; n++) { const c = arcs[n], o = n * AS * 8; if (c.life <= 0) { if (aA.array[o + 3]) for (let i = 0; i < AS * 2; i++) aA.array[o + i * 4 + 3] = 0; continue; } live = true; c.life -= dt; if ((c.next -= dt) <= 0) { c.next = 0.035; shapeArc(n); } const p1 = Math.max(0, c.life / 0.17) * rnd(0.7, 1.1); for (let i = 0; i < AS * 2; i++) aB.array[o + i * 4 + 3] = p1; }
        aA.needsUpdate = aB.needsUpdate = true; arcMesh.visible = live;
      }
      if (streakLive) {
        let live = false; const A = sA.array, B = sB.array, C = sC.array;
        for (let i = 0; i < NT; i++) { const t = tr[i], k = i * 4; if (!t.on) { A[k + 3] = 0; B[k + 3] = 0; continue; } live = true; t.d += t.speed * dt; const h = Math.min(t.d, t.len), b = Math.max(0, t.d - t.seg); if (b >= t.len) { t.on = false; A[k + 3] = B[k + 3] = 0; continue; }
          A[k] = t.from.x + t.dir.x * b; A[k + 1] = t.from.y + t.dir.y * b; A[k + 2] = t.from.z + t.dir.z * b; A[k + 3] = 0.009; B[k] = t.from.x + t.dir.x * h; B[k + 1] = t.from.y + t.dir.y * h; B[k + 2] = t.from.z + t.dir.z * h; B[k + 3] = 0.8; }
        for (let i = 0; i < NS; i++) { const k = (i + NT) * 4, j = i * 3, c = (i + NT) * 3; if (spLife[i] <= 0) { A[k + 3] = B[k + 3] = 0; continue; } live = true; spLife[i] -= dt; spV[j + 1] -= 9.8 * dt; for (let x = 0; x < 3; x++) { spP[j + x] += spV[j + x] * dt; B[k + x] = spP[j + x]; A[k + x] = spP[j + x] - spV[j + x] * 0.022; } A[k + 3] = 0.0022; B[k + 3] = Math.min(1, spLife[i] * 6); C[c] = 7; C[c + 1] = 3.2; C[c + 2] = 0.9; }
        sA.needsUpdate = sB.needsUpdate = sC.needsUpdate = true; if (!live) { streakLive = false; streaks.visible = false; }
      }
      if (chLive) {
        let live = false; for (let i = 0; i < NC; i++) { if (chLife[i] <= 0) continue; const k = i * 3; chLife[i] -= dt; if (chLife[i] <= 0) { chips.setMatrixAt(i, ZERO); continue; } live = true; chV[k + 1] -= 9.8 * dt; for (let x = 0; x < 3; x++) chP[k + x] += chV[k + x] * dt; if (chP[k + 1] < chF[i]) { chP[k + 1] = chF[i]; chV[k + 1] *= -0.3; chV[k] *= 0.5; chV[k + 2] *= 0.5; }
          e.set(chLife[i] * 17 + i, chLife[i] * 23, i); const z = chS[i]; chips.setMatrixAt(i, m.compose(p.set(chP[k], chP[k + 1], chP[k + 2]), q.setFromEuler(e), s3.set(z, z * 0.7, z * 1.2))); }
        chips.instanceMatrix.needsUpdate = true; chLive = live;
      }
    },
    reset() {
      for (const r of rings) { r.t = -1; r.visible = false; }
      for (const P of [smoke, glow]) { P.life.fill(0); P.pos.array.fill(0); P.col.array.fill(0); P.pos.needsUpdate = P.col.needsUpdate = true; P.mesh.visible = false; P.live = 0; }
      for (const c of arcs) c.life = 0; aA.array.fill(0); arcMesh.visible = false;
      for (const t of tr) t.on = false; spLife.fill(0); chLife.fill(0); streaks.visible = false; streakLive = chLive = false;
      for (let i = 0; i < ND; i++) holes.setMatrixAt(i, ZERO); for (let i = 0; i < NC; i++) chips.setMatrixAt(i, ZERO); holes.instanceMatrix.needsUpdate = chips.instanceMatrix.needsUpdate = true;
    },
  };
  return api;
}
