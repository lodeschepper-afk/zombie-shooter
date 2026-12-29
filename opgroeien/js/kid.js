// The players while they are young: MakeHuman bodies (CC0) with a small skeleton, posed by hand-written movement. Nobody gets hurt: who is down sits on the floor seeing stars.
import * as THREE from 'three';
import { fetchBinary } from './bin.js';
import { grow, kindAt } from './grow.js';
import { STAGE } from './stage.js';
import { readFace, weights, greyAt, SKINS, HAIRS, EYES } from './face.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, LIB = {}, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k;
const UP = { spine: 'hips', spine2: 'spine', chest: 'spine2', neck: 'chest', head: 'neck', jaw: 'head' }; for (const s of 'LR') Object.assign(UP, { ['clav.' + s]: 'chest', ['uparm.' + s]: 'clav.' + s, ['foarm.' + s]: 'uparm.' + s, ['hand.' + s]: 'foarm.' + s, ['fingers.' + s]: 'hand.' + s, ['thigh.' + s]: 'hips', ['shin.' + s]: 'thigh.' + s, ['foot.' + s]: 'shin.' + s });
const HOLD = {}; for (const [k, g] of [['rifle', [0, 0.04, -0.33]], ['bayonet', [0, 0.035, -0.32]], ['heavy', [0, 0.03, -0.36]], ['shotgun', [0, 0.035, -0.325]], ['lightning', [0, -0.012, -0.245]]]) HOLD[k] = { at: [0.06, -0.12, 0.3], left: g };
HOLD.drum = { at: [0.1, -0.07, 0.42], left: [-0.028, -0.05, 0] }; HOLD.minigun = { at: [0.02, -0.4, 0.2], left: [0, 0.215, -0.14] }; HOLD.rpg = { at: [0.02, -0.05, 0.14], left: [0, 0.08, -0.175] };

const tl = new THREE.TextureLoader(), BUSY = {}; let quality = 'medium';
/** Only the bodies of this place come along with the page; another one is fetched as soon as somebody needs it. */
export const loadKids = (q) => (quality = q, Promise.all([...new Set(Array.from({ length: Math.max(1, Math.min(STAGE.to + 1, 18) - STAGE.from + 1) }, (_, i) => kindAt(STAGE.from + i)))].filter(Boolean).map(needKid)));
/** The body for this age, or as long as it is on its way another young one: never a grown-up in between. */
export function youngOf(n) { if (!n || LIB[n]) return n; needKid(n).catch(() => { delete BUSY[n]; }); return Object.keys(LIB).pop() || null; }
export function needKid(n) {
  return BUSY[n] ||= (async () => {
    const D = './assets/kids/' + n, [buf, map, nm] = await Promise.all([fetchBinary(D + '.json'), tl.loadAsync(D + '_d.webp'), tl.loadAsync(D + '_n.webp')]);
    const hl = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), at = (T, k) => new T(buf.slice(4 + hl + h.segs[k][0], 4 + hl + h.segs[k][0] + h.segs[k][1] * T.BYTES_PER_ELEMENT));
    const p = at(Uint16Array, 'pos'), no = at(Int8Array, 'nor'), N = h.nv, pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), k = new Float32Array(N * 2); for (let i = 0; i < N; i++) { for (let c = 0; c < 3; c++) { pos[i * 3 + c] = h.lo[c] + (p[i * 4 + c] / 65535) * (h.hi[c] - h.lo[c]); nor[i * 3 + c] = no[i * 4 + c] / 127; } k[i * 2] = p[i * 4 + 3]; k[i * 2 + 1] = no[i * 4 + 3] / 127; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aK', new THREE.BufferAttribute(k, 2)); g.setAttribute('uv', new THREE.BufferAttribute(at(Uint16Array, 'uv'), 2, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(at(Uint8Array, 'jn'), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(at(Uint8Array, 'wt'), 4, true)); g.setIndex(new THREE.BufferAttribute(at(Uint16Array, quality.tier === 'low' ? 'i1' : 'i0'), 1));
    for (const t of [map, nm]) { t.flipY = false; t.anisotropy = 4; } map.colorSpace = THREE.SRGBColorSpace; LIB[n] = { hot: at(Uint16Array, 'hot'), dm: at(Int8Array, 'dm'), sc: h.sc, g, map, nm, J: Object.fromEntries(h.bones.map((b, i) => [b, new V3(...h.joints[i])])), bones: h.bones, ends: h.ends, height: h.height };
  })();
}
const HAIR = new Map(), HMAP = {};
/** A hairstyle on the head of this body, fetched when somebody wears it. */
function needHair(n, s) {
  const key = n + s; if (!HAIR.has(key)) HAIR.set(key, (async () => {
    HMAP[s] ||= tl.loadAsync(`./assets/kids/haar${s}.webp`).then((t) => { t.flipY = false; t.anisotropy = 4; return t; }); const [buf, map] = await Promise.all([fetchBinary(`./assets/kids/${n}_h${s}.json`), HMAP[s]]);
    const hl = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), at = (T, k) => new T(buf.slice(4 + hl + h.segs[k][0], 4 + hl + h.segs[k][0] + h.segs[k][1] * T.BYTES_PER_ELEMENT)), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at(Float32Array, 'pos'), 3)); g.setAttribute('normal', new THREE.BufferAttribute(at(Int8Array, 'nor'), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(at(Float32Array, 'uv'), 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(at(Uint8Array, 'jn'), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(at(Uint8Array, 'wt'), 4, true)); g.setIndex(new THREE.BufferAttribute(at(Uint16Array, 'i'), 1));
    return { g, map, dm: at(Int8Array, 'dm'), sc: h.sc };
  })().catch((e) => { HAIR.delete(key); throw e; })); return HAIR.get(key);
}
/** The same geometry with its own positions: base plus the shapes of a face. */
function shaped(L, w, n, into) {
  const g = into || new THREE.BufferGeometry(), src = L.g.attributes.position.array; if (!into) { for (const k in L.g.attributes) if (k !== 'position') g.setAttribute(k, L.g.attributes[k]); g.setIndex(L.g.index); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(src.length), 3)); }
  const p = g.attributes.position.array, H = L.hot, m = H ? H.length : src.length / 3; p.set(src); const f = L.sc.map((s, k) => s / 127 * w[k]);
  for (let i = 0; i < m; i++) { const v = (H ? H[i] : i) * 3; for (let k = 0; k < n; k++) { if (!f[k]) continue; const o = (i * n + k) * 3; p[v] += L.dm[o] * f[k]; p[v + 1] += L.dm[o + 1] * f[k]; p[v + 2] += L.dm[o + 2] * f[k]; } }
  g.attributes.position.needsUpdate = true; return g;
}
const hairMat = (map, color) => { const m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, alphaTest: 0.32 }); m.color = color; return m; };
function material(L, tint, C) {
  const mat = new THREE.MeshStandardMaterial({ map: L.map, normalMap: L.nm, side: THREE.DoubleSide, metalness: 0 }); mat.customProgramCacheKey = () => 'kid';
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uTint: tint, uSkin: { value: C.skin }, uHair: { value: C.hair }, uEye: { value: C.eye } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aK;varying vec2 vK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=aK;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vK;uniform vec3 uTint,uSkin,uHair,uEye;').replace('#include <map_fragment>', 'vec4 tx=texture2D(map,vMapUv);float K=floor(vK.x+.5);diffuseColor=vec4(tx.rgb,1.);if(K==3.&&tx.a<.17)discard;if(K==1.)diffuseColor.rgb*=mix(vec3(1.),uTint,smoothstep(.55,.85,tx.a));if(K==0.)diffuseColor.rgb*=uSkin;if(K==3.)diffuseColor.rgb*=uHair*1.3;if(K==4.){float ir=smoothstep(.02,.10,tx.b-tx.r);float lu=dot(tx.rgb,vec3(.3,.5,.2));diffuseColor.rgb=mix(tx.rgb,uEye*lu*2.6,ir);}').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vK.y;'); };
  return mat;
}
const e = new THREE.Euler(), q1 = new Q4(), q2 = new Q4(), q3 = new Q4(), v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), DOWN = new V3(0, -1, 0), TURN = new Q4(0, 1, 0, 0), T1 = new V3(), T2 = new V3(), F = new V3();
const E = (q, x, y, z) => { q.setFromEuler(e.set(x, y, z)); q.x = -q.x; q.z = -q.z; return q; }; // movement is written for people looking along -z, the models look along +z
const starG = (() => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i & 1 ? 0.018 : 0.042, a = i / 10 * Math.PI * 2 + Math.PI / 2; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: false }); })();
const starM = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 0.5) });
/** The dummy in the mouth of the smallest ones. */
function dummy(color) { const g = new THREE.Group(), a = new THREE.MeshStandardMaterial({ color, roughness: 0.35 }), b = new THREE.MeshStandardMaterial({ color: 0xf3efe4, roughness: 0.3 }), add = (q, m, z, x = 1, y = 1) => { const o = new THREE.Mesh(q, m); o.position.z = z; o.scale.set(x, y, 1); g.add(o); }; add(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 20).rotateX(Math.PI / 2), b, 0, 1.25, 0.95); add(new THREE.SphereGeometry(0.0065, 12, 8), a, 0.003); add(new THREE.TorusGeometry(0.0105, 0.0017, 8, 20).translate(0, -0.006, 0.0075), a, 0); return g; }

export function buildKid(kind, color, face = '') {
  const L = LIB[kind], J = L.J, HIP = J.hips.y, root = new THREE.Group(), tilt = new THREE.Group(), rig = new THREE.Group(), B = {}; root.add(tilt); tilt.add(rig); tilt.position.y = HIP; rig.position.y = -HIP; rig.rotation.y = Math.PI; root.name = 'kid';
  const tint = { value: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.15) }, C = { skin: new THREE.Color(), hair: new THREE.Color(), eye: new THREE.Color() }, mat = material(L, tint, C);
  for (const n of L.bones) { const b = B[n] = new THREE.Bone(), p = UP[n]; b.position.copy(J[n]); if (p) { b.position.sub(J[p]); B[p].add(b); } else rig.add(b); }
  const mesh = new THREE.SkinnedMesh(shaped(L, [0, 0, 0, 0, 0, 0, 0, 0, 0], 9), mat); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; rig.add(mesh); rig.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(L.bones.map((n) => B[n]), L.bones.map((n) => new THREE.Matrix4().makeTranslation(-J[n].x, -J[n].y, -J[n].z))), new THREE.Matrix4());
  let faceNow = null, greyNow = -1, wig = null, cfg = null, gone = false; const HC = new THREE.Color(), GREY = new THREE.Color('#a9a9a6');
  function grey() { const g = greyAt(grow.age); if (g === greyNow) return; greyNow = g; C.hair.set(HAIRS[cfg.hair]).lerp(GREY, g); HC.copy(C.hair).multiplyScalar(1.55); }
  /** Another face: the head takes its shape at once, the hair follows as soon as it is loaded. */
  function setFace(code) {
    if (code === faceNow) return; faceNow = code; cfg = readFace(code); const w = weights(cfg); shaped(L, w, 9, mesh.geometry); C.skin.set(SKINS[cfg.skin]); C.eye.set(EYES[cfg.eyes]); greyNow = -1; grey();
    if (wig && wig.style === cfg.style) { shaped(wig.L, w, 4, wig.mesh.geometry); return; }
    const st = cfg.style; needHair(kind, st).then((H) => { if (gone || cfg.style !== st) return; if (wig) { wig.mesh.removeFromParent(); wig.mesh.geometry.dispose(); wig.mesh.material.dispose(); } const m = new THREE.SkinnedMesh(shaped(H, weights(cfg), 4), hairMat(H.map, HC)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; rig.add(m); m.bind(mesh.skeleton, new THREE.Matrix4()); wig = { mesh: m, L: H, style: st }; }).catch(() => {});
  }
  setFace(face);
  const dirOf = (a, b) => b.clone().sub(a).normalize(), S = {};
  for (const s of 'LR') { const tip = new V3(...L.ends['tip' + s]), d = { u: dirOf(J['uparm.' + s], J['foarm.' + s]), f: dirOf(J['foarm.' + s], J['hand.' + s]), h: dirOf(J['hand.' + s], tip), t: dirOf(J['thigh.' + s], J['shin.' + s]), s: dirOf(J['shin.' + s], J['foot.' + s]) }, o = { d, a: J['uparm.' + s].distanceTo(J['foarm.' + s]), b: J['foarm.' + s].distanceTo(J['hand.' + s]) }; for (const k in d) { o[k] = new Q4().setFromUnitVectors(d[k], DOWN); o[k + 'i'] = o[k].clone().invert(); } S[s] = o; }
  const reach = S.R.a + S.R.b, arms = reach / 0.52, grip = new THREE.Group(), long = new THREE.Group(); { const h = S.R.d.h, f = h.clone().multiplyScalar(0.75).add(new V3(0, 0, 1)).normalize(), up = new V3(0, 0, 1).addScaledVector(h, -1.2).normalize(), x = new V3().crossVectors(up, f.clone().negate()).normalize(); up.crossVectors(f.clone().negate(), x); grip.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, f.clone().negate())); grip.position.copy(h).multiplyScalar(0.085 * arms); B['hand.R'].add(grip); rig.add(long); }
  let mouth = null; if (kind === 'baby') { mouth = dummy(color); const p = L.g.attributes.position, jx = J.jaw; let z = -1; const my = jx.y - (J.head.y - J.jaw.y) * 0.1; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.012 && Math.abs(p.getY(i) - my) < 0.012) z = Math.max(z, p.getZ(i)); mouth.position.set(0, my - J.head.y, z + 0.004 - J.head.z); B.head.add(mouth); }
  const stars = new THREE.Group(); for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(starG, starM); m.position.set(Math.cos(i * 1.571) * 0.16, 0, Math.sin(i * 1.571) * 0.16); stars.add(m); } stars.visible = false; root.add(stars);
  const bag = new Map(); let held = null, id = '', ph = 0, sw = 9, rec = 0, down = 0, wob = Math.random() * 9;
  const fist = (s, k) => B['fingers.' + s].quaternion.setFromAxisAngle(v1.set(0, 0, 1), (s === 'R' ? 1 : -1) * k);
  const arm = (s, a, el) => { const o = S[s]; E(q1, a[0], 0, -a[1]); B['uparm.' + s].quaternion.copy(q1).multiply(o.u); E(q1, el, 0, 0); B['foarm.' + s].quaternion.copy(o.ui).multiply(q1).multiply(o.f); E(q1, 0.1, 0, 0); B['hand.' + s].quaternion.copy(o.fi).multiply(q1).multiply(o.h); };
  const leg = (s, a, k, out = 0) => { const o = S[s]; E(q1, a, 0, out); B['thigh.' + s].quaternion.copy(q1).multiply(o.t); E(q1, -k, 0, 0); B['shin.' + s].quaternion.copy(o.ti).multiply(q1).multiply(o.s); E(q1, clamp(-a + k, -0.5, 0.5) * 0.6, 0, 0); B['foot.' + s].quaternion.copy(o.si).multiply(q1); };
  /** Two-bone reach of a hand towards a point in the space of the rig. */
  const reachFor = (s, T, roll, hd) => { const o = S[s], A = J['uparm.' + s], sd = s === 'R' ? -1 : 1; v1.copy(T).sub(A); const d = clamp(v1.length(), 0.2 * reach, o.a + o.b - 0.004); v1.normalize(); const c = clamp((o.a * o.a + d * d - o.b * o.b) / (2 * o.a * d), -1, 1); v2.set(sd * 0.55, -1, -0.25); v2.addScaledVector(v1, -v2.dot(v1)).normalize(); v3.copy(v1).multiplyScalar(c).addScaledVector(v2, Math.sqrt(1 - c * c)); v4.copy(v1).multiplyScalar(d).addScaledVector(v3, -o.a).normalize();
    q1.setFromUnitVectors(o.d.u, v3); q2.setFromUnitVectors(o.d.f, v4); B['uparm.' + s].quaternion.copy(q1); B['foarm.' + s].quaternion.copy(q1).invert().multiply(q2); q3.setFromUnitVectors(o.d.h, hd); q1.setFromAxisAngle(hd, roll); q3.premultiply(q1); B['hand.' + s].quaternion.copy(q2).invert().multiply(q3); };
  const inv = new THREE.Matrix4();
  return { root, kind, setFace,
    /** make(id): a fresh model of the weapon, its grip at the origin and the muzzle towards -z. */
    hold(w, make) { if (w === id) return; id = w; if (held) held.visible = false; held = bag.get(w); if (held === undefined) { const m = w === 'none' ? null : make(w); held = m || null; if (m) { const u = m.userData.muzzle, melee = !HOLD[w]; m.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(m), h = new THREE.Group(); h.userData.tip = u?.isVector3 ? u.clone() : new V3(0, 0.05, b.min.z); if (melee) m.rotation.x = -Math.PI / 2; m.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); h.add(m); held = h; (melee ? grip : long).add(h); } bag.set(w, held); } if (held) held.visible = true; },
    swing() { sw = 0; }, fire() { rec = 1; }, paint(c) { tint.value.set(c).lerp(new THREE.Color('#ffffff'), 0.15); },
    muzzle(out) { if (!held) return false; held.updateWorldMatrix(true, false); held.localToWorld(out.copy(held.userData.tip)); return true; },
    head(out) { B.head.updateWorldMatrix(true, false); return out.set(0, 0.6 * (L.height - J.head.y), 0).applyMatrix4(B.head.matrixWorld); },
    dispose() { gone = true; root.removeFromParent(); mat.dispose(); mesh.geometry.dispose(); if (wig) { wig.mesh.geometry.dispose(); wig.mesh.material.dispose(); } mesh.skeleton.dispose(); },
    /** s: { x, y, z, yaw, pitch, sp speed, back, crouch, down, climb, rider, t } */
    pose(dt, s) {
      grey();
      const R = 1.8 * grow.s / L.height, small = clamp((0.75 - grow.s) / 0.3, 0, 1), t = s.t + wob; root.scale.setScalar(R); root.position.set(s.x, s.y, s.z); root.rotation.set(0, s.yaw, 0);
      ph += dt * (2 + s.sp * (1.2 / Math.max(0.4, grow.s))) * (s.back ? -1 : 1); sw += dt; rec = Math.max(0, rec - dt * 7); down = s.down ? Math.min(1, down + dt * 2.6) : Math.max(0, down - dt * 4);
      const a = clamp(s.sp * 0.17, 0, 0.75), sn = Math.sin(ph), run = clamp((s.sp - 3.5) / 3, 0, 1), cr = clamp(s.crouch, 0, 1); let l = [sn * a, -sn * a], k = [0.08 + Math.max(0, -Math.cos(ph)) * a * 1.6, 0.08 + Math.max(0, Math.cos(ph)) * a * 1.6], out = 0.1 * small;
      let al = [-sn * a * 0.8, 0.13 + 0.45 * small, 0.2 + a * 0.5 + run * 0.9], ar = [sn * a * 0.8, -0.13, 0.2 + a * 0.5 + run * 0.9], hy = HIP * (1 - 0.03 * a * Math.abs(sn)), tx = -clamp(s.sp * 0.02, 0, 0.13), ty = -sn * a * 0.12, tz = sn * (s.sp > 0.3 ? 0.05 + 0.15 * small : 0), two = !!HOLD[id] && !!held && !s.climb, fr = 1.45, fl = 0.4; const pt = clamp(s.pitch || 0, -1.1, 1.1);
      if (HOLD[id]) ty = 0; else ar = [0.55 + sn * a * 0.3, -0.12, 0.95];
      if (cr > 0.01) { hy *= 1 - 0.36 * cr; l = [l[0] * 0.5 + 1.15 * cr, l[1] * 0.5 + 0.75 * cr]; k = [k[0] + 1.75 * cr, k[1] + 1.65 * cr]; tx -= 0.12 * cr; }
      if (sw < 0.4 && !two) { const c = clamp(sw / 0.3, 0, 1); ar = [lerp(2.7, 0.5, c * c), lerp(-0.7, 0.6, c), 0.15]; ty = lerp(-0.7, 0.7, c); }
      if (s.climb) { const c = s.y * 5; al = [2.5 + Math.sin(c) * 0.35, 0.1, 0.35]; ar = [2.5 - Math.sin(c) * 0.35, -0.1, 0.35]; l = [0.8 + Math.sin(c) * 0.5, 0.8 - Math.sin(c) * 0.5]; k = [1.3 + Math.sin(c) * 0.5, 1.3 - Math.sin(c) * 0.5]; tz = 0; }
      if (down > 0) { const q = down * down * (3 - 2 * down); two = two && down < 0.3; hy = lerp(hy, HIP * 0.24, q) + Math.sin(Math.PI * clamp(down * 1.6 - 0.6, 0, 1)) * 0.06; l = [lerp(l[0], 1.45, q), lerp(l[1], 1.45, q)]; k = [lerp(k[0], 0.25, q), lerp(k[1], 0.25, q)]; out = lerp(out, 0.38, q); al = [0.35 + 0.1 * Math.sin(t * 5), 0.45, 0.3]; ar = [0.35 - 0.1 * Math.sin(t * 5), -0.45, 0.3]; tx = 0.1 + Math.sin(t * 2.6) * 0.09 * q; tz = Math.cos(t * 2.6) * 0.13 * q; fr = fl = 0.3; }
      if (id === 'none' && !s.rider && !down) { al = [1.42, -0.12, 0.25]; ar = [1.42, 0.12, 0.25]; fr = fl = 1.3; } // at the turret
      const seat = s.rider; if (seat) { tx = -seat.lean; ty = 0; tz = 0; two = false; l = [1.15, 1.15]; k = [1.35, 1.35]; out = 0.32; root.quaternion.copy(seat.q); v1.set(0, -HIP * R, 0).applyQuaternion(seat.q); root.position.copy(seat.hips).add(v1); hy = HIP; }
      tilt.position.y = hy; tilt.rotation.set(tx, 0, tz);
      B.spine.rotation.y = B.chest.rotation.y = ty / 2; B.spine2.rotation.x = Math.sin(t * 1.7) * 0.014; const nod = down ? Math.sin(t * 3.1) * 0.2 : clamp(pt, -0.7, 0.7); B.neck.rotation.x = B.head.rotation.x = -nod / 2; B.head.rotation.z = down * Math.sin(t * 2.6 + 1) * 0.22; B.head.rotation.y = two || down ? 0 : Math.sin(t * 0.6) * 0.18 * (s.sp < 0.5 ? 1 : 0.2);
      const W = (0.62 + 0.38 * grow.s) / R; if (held) held.scale.setScalar(W); long.visible = two; grip.visible = !down && !s.climb && !seat; if (mouth) mouth.position.z += 0;
      if (two) { const c = HOLD[id], A = J['uparm.R'], cs = Math.cos(pt), si = Math.sin(pt), z = (c.at[2] - rec * 0.07) * arms, y = c.at[1] * arms; F.set(0, si, cs); long.position.set(A.x + c.at[0] * arms, A.y + y * cs + z * si, A.z + z * cs - y * si); E(q1, pt, 0, 0); long.quaternion.copy(q1).multiply(TURN); T1.copy(long.position).addScaledVector(F, -0.07 * arms); T1.y -= 0.02; v4.set(...c.left).multiplyScalar(W).applyQuaternion(long.quaternion); T2.copy(long.position).add(v4).addScaledVector(F, -0.06 * arms); T2.y -= 0.03; F.set(0.15, si - 0.25, cs).normalize(); reachFor('R', T1, -0.5, F); fist('R', 1.35); F.set(-0.35, si + 0.1, cs).normalize(); reachFor('L', T2, 1.9, F); fist('L', 1.1); }
      else if (seat?.driver) { root.updateMatrixWorld(true); inv.copy(rig.matrixWorld).invert(); F.set(-0.12, -0.35, 1).normalize(); T1.copy(seat.hands[1]).applyMatrix4(inv); reachFor('R', T1, -1.45, F); T1.copy(seat.hands[0]).applyMatrix4(inv); F.set(0.12, -0.35, 1).normalize(); reachFor('L', T1, 1.45, F); fist('L', 1.4); fist('R', 1.4); }
      else { arm('L', al, al[2]); arm('R', ar, ar[2]); fist('R', fr); fist('L', fl); }
      leg('L', l[0], k[0], out); leg('R', l[1], k[1], -out);
      stars.visible = down > 0.9; if (stars.visible) { B.head.updateWorldMatrix(true, false); root.worldToLocal(B.head.getWorldPosition(stars.position)); stars.position.y += (L.height - J.head.y) + 0.05; stars.rotation.y = t * 3; stars.scale.setScalar(0.5 / R * grow.s + 0.4); }
    } };
}
