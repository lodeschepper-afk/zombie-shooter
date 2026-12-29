// Realistic people: MakeHuman bodies (CC0) with a small skeleton, posed by hand-written movement.
import * as THREE from 'three';
import { clamp, lerp } from './kit.js';
import { fetchBinary } from './bin.js';
import { gag } from './gag.js';
import { tool, HOLD } from './models.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, WHO = ['p0', 'p1', 'p2', 'p3', 'oma', 'jog', 'wachter'], LIB = {}, HIP = 0.92;
export const PLAYERS = 4, SKIN = { p0: '#d9a083', p1: '#e2ae94', p2: '#5f3d2b', p3: '#d3a07f', oma: '#dcab95', jog: '#7a4f38', wachter: '#cf9880' };
const UP = { spine: 'hips', spine2: 'spine', chest: 'spine2', neck: 'chest', head: 'neck', jaw: 'head' }; for (const s of 'LR') Object.assign(UP, { ['clav.' + s]: 'chest', ['uparm.' + s]: 'clav.' + s, ['foarm.' + s]: 'uparm.' + s, ['hand.' + s]: 'foarm.' + s, ['fingers.' + s]: 'hand.' + s, ['thigh.' + s]: 'hips', ['shin.' + s]: 'thigh.' + s, ['foot.' + s]: 'shin.' + s });
export async function loadPeople(tick) {
  const tl = new THREE.TextureLoader();
  await Promise.all(WHO.map(async (n) => {
    const D = './assets/people/' + n, [buf, map, nm] = await Promise.all([fetchBinary(D + '.json'), tl.loadAsync(D + '_d.webp'), tl.loadAsync(D + '_n.webp')]);
    const hl = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), at = (T, k) => new T(buf.slice(4 + hl + h.segs[k][0], 4 + hl + h.segs[k][0] + h.segs[k][1] * T.BYTES_PER_ELEMENT));
    const p = at(Uint16Array, 'pos'), no = at(Int8Array, 'nor'), N = h.nv, pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), k = new Float32Array(N * 2); for (let i = 0; i < N; i++) { for (let c = 0; c < 3; c++) { pos[i * 3 + c] = h.lo[c] + (p[i * 4 + c] / 65535) * (h.hi[c] - h.lo[c]); nor[i * 3 + c] = no[i * 4 + c] / 127; } k[i * 2] = p[i * 4 + 3]; k[i * 2 + 1] = no[i * 4 + 3] / 127; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aK', new THREE.BufferAttribute(k, 2)); g.setAttribute('uv', new THREE.BufferAttribute(at(Uint16Array, 'uv'), 2, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(at(Uint8Array, 'jn'), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(at(Uint8Array, 'wt'), 4, true)); g.setIndex(new THREE.BufferAttribute(at(Uint16Array, 'i0'), 1));
    for (const t of [map, nm]) { t.flipY = false; t.anisotropy = 4; } map.colorSpace = THREE.SRGBColorSpace; const J = Object.fromEntries(h.bones.map((b, i) => [b, new V3(...h.joints[i])])); LIB[n] = { g, map, nm, J, bones: h.bones, ends: h.ends, height: h.height, box: new THREE.Box3(new V3(...h.lo), new V3(...h.hi)) }; tick?.();
  }));
}
const HEAD = 1.55, ARM = new Set();
/** Only the triangles of the arms, for the view through your own eyes. */
function armsOf(L) { if (L.arms) return L.arms; ARM.clear(); L.bones.forEach((n, i) => { if (/^(uparm|foarm|hand|fingers)/.test(n)) ARM.add(i); }); const g = L.g.clone(), a = g.index.array, j = g.attributes.skinIndex, w = g.attributes.skinWeight, ok = (v) => { let m = 0, b = 0; for (let k = 0; k < 4; k++) { const q = w.getComponent(v, k); if (q > m) { m = q; b = j.getComponent(v, k); } } return ARM.has(b); }, o = []; for (let i = 0; i < a.length; i += 3) if (ok(a[i]) && ok(a[i + 1]) && ok(a[i + 2])) o.push(a[i], a[i + 1], a[i + 2]); g.setIndex(o); return (L.arms = g); }
const e = new THREE.Euler(), q1 = new Q4(), q2 = new Q4(), q3 = new Q4(), v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), DOWN = new V3(0, -1, 0), TURN = new Q4(0, 1, 0, 0);
const E = (q, x, y, z) => { q.setFromEuler(e.set(x, y, z)); q.x = -q.x; q.z = -q.z; return q; }; // movement is written for people looking along -z, the models look along +z
/** look: 0..3 for players, or 'oma' | 'jogger' | 'wachter'. */
export function buildPerson(look, color, only = false) {
  const id = typeof look === 'number' ? 'p' + (look % PLAYERS) : { jogger: 'jog' }[look] || look, L = LIB[id], J = L.J, root = new THREE.Group(), tilt = new THREE.Group(), rig = new THREE.Group(), B = {}; root.add(tilt); tilt.add(rig); tilt.position.y = HIP; rig.position.y = -HIP; rig.rotation.y = Math.PI;
  const mat = new THREE.MeshStandardMaterial({ map: L.map, normalMap: L.nm, side: THREE.DoubleSide, metalness: 0 }), u = gag(mat, 'person', L.box); u.uSkin.value.set(SKIN[id]); if (typeof look === 'number' && color) u.uTint.value.set(color).lerp(new THREE.Color('#ffffff'), 0.12);
  for (const n of L.bones) { const b = B[n] = new THREE.Bone(), p = UP[n]; b.position.copy(J[n]); if (p) { b.position.sub(J[p]); B[p].add(b); } else rig.add(b); }
  const mesh = new THREE.SkinnedMesh(only ? armsOf(L) : L.g, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = new THREE.Sphere(new V3(0, 1, 0), 2.2); rig.add(mesh); rig.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(L.bones.map((n) => B[n]), L.bones.map((n) => new THREE.Matrix4().makeTranslation(-J[n].x, -J[n].y, -J[n].z))), new THREE.Matrix4());
  const dirOf = (a, b) => b.clone().sub(a).normalize(), S = {}; // resting direction and the turn that lets a limb hang straight down
  for (const s of 'LR') { const tip = new V3(...L.ends['tip' + s]), d = { u: dirOf(J['uparm.' + s], J['foarm.' + s]), f: dirOf(J['foarm.' + s], J['hand.' + s]), h: dirOf(J['hand.' + s], tip), t: dirOf(J['thigh.' + s], J['shin.' + s]), s: dirOf(J['shin.' + s], J['foot.' + s]) }, o = { d, a: J['uparm.' + s].distanceTo(J['foarm.' + s]), b: J['foarm.' + s].distanceTo(J['hand.' + s]) }; for (const k in d) { o[k] = new Q4().setFromUnitVectors(d[k], DOWN); o[k + 'i'] = o[k].clone().invert(); } S[s] = o; }
  // what is held points between the fingers and the thumb
  const grip = new THREE.Group(), long = new THREE.Group(); { const h = S.R.d.h, f = h.clone().multiplyScalar(0.75).add(new V3(0, 0, 1)).normalize(), up = new V3(0, 0, 1).addScaledVector(h, -1.2).normalize(), x = new V3().crossVectors(up, f.clone().negate()).normalize(); up.crossVectors(f.clone().negate(), x); grip.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, f.clone().negate())); grip.position.copy(h).multiplyScalar(0.085).add(new V3(0.02, -0.025, 0.005)); B['hand.R'].add(grip); rig.add(long); }
  if (id === 'oma') { const b = tool('tas'); b.position.y = -0.02; grip.add(b); }
  let held = null, heldId = '', ph = 0, sw = 9, rec = 0; const fist = (s, k) => B['fingers.' + s].quaternion.setFromAxisAngle(v1.set(0, 0, 1), (s === 'R' ? 1 : -1) * k);
  const arm = (s, a, el) => { const o = S[s]; E(q1, a[0], 0, -a[1]); B['uparm.' + s].quaternion.copy(q1).multiply(o.u); E(q1, el, 0, 0); B['foarm.' + s].quaternion.copy(o.ui).multiply(q1).multiply(o.f); E(q1, 0.1, 0, 0); B['hand.' + s].quaternion.copy(o.fi).multiply(q1).multiply(o.h); };
  const leg = (s, a, k, out = 0) => { const o = S[s]; E(q1, a, 0, out); B['thigh.' + s].quaternion.copy(q1).multiply(o.t); E(q1, -k, 0, 0); B['shin.' + s].quaternion.copy(o.ti).multiply(q1).multiply(o.s); E(q1, clamp(-a + k, -0.5, 0.5) * 0.6, 0, 0); B['foot.' + s].quaternion.copy(o.si).multiply(q1); };
  /** Two-bone reach of a hand towards a point in the space of the rig. */
  const reachFor = (s, T, roll, hd) => { const o = S[s], A = J['uparm.' + s], sd = s === 'R' ? -1 : 1; v1.copy(T).sub(A); const d = clamp(v1.length(), 0.12, o.a + o.b - 0.004); v1.normalize(); const c = clamp((o.a * o.a + d * d - o.b * o.b) / (2 * o.a * d), -1, 1); v2.set(sd * 0.55, -1, -0.25); v2.addScaledVector(v1, -v2.dot(v1)).normalize(); v3.copy(v1).multiplyScalar(c).addScaledVector(v2, Math.sqrt(1 - c * c)); v4.copy(v1).multiplyScalar(d).addScaledVector(v3, -o.a).normalize();
    q1.setFromUnitVectors(o.d.u, v3); q2.setFromUnitVectors(o.d.f, v4); B['uparm.' + s].quaternion.copy(q1); B['foarm.' + s].quaternion.copy(q1).invert().multiply(q2); q3.setFromUnitVectors(o.d.h, hd); q1.setFromAxisAngle(hd, roll); q3.premultiply(q1); B['hand.' + s].quaternion.copy(q2).invert().multiply(q3); };
  if (only) { // the arms of whoever plays: x right, y up, z back from the eye
    tilt.position.y = 0; rig.position.set(0, -HEAD, 0.02); mesh.frustumCulled = false; mesh.castShadow = false; const P1 = new V3(), D1 = new V3(), free = new THREE.Group(); root.add(free);
    return { root, mat, grip, u, hold(w) { if (w === heldId) return; heldId = w; held?.removeFromParent(); held = tool(w); free.add(held); }, item(q, a) { free.position.set(...q); free.rotation.set(...a); }, get held() { return held; }, dispose() { root.removeFromParent(); mat.dispose(); mesh.skeleton.dispose(); },
      put(s, p, d, roll, curl) { P1.set(-p[0], p[1] + HEAD, -p[2]); D1.set(-d[0], d[1], -d[2]).normalize(); reachFor(s, P1, roll, D1); fist(s, curl); } };
  }
  const T1 = new V3(), T2 = new V3(), F = new V3();
  return { root, mat, tilt, name: id, head: (t) => { root.updateWorldMatrix(true, true); return B.head.getWorldPosition(t); }, muzzle: (t) => (held && held.userData.muzzle && heldId ? held.localToWorld(t.copy(held.userData.muzzle)) : root.localToWorld(t.set(0, 1.35, -0.8))),
    hold(w) { if (w === heldId) return; heldId = w; held?.removeFromParent(); held = tool(w); (HOLD[w] ? long : grip).add(held); }, swing() { sw = 0; rec = 1; }, dispose() { root.removeFromParent(); mat.dispose(); mesh.skeleton.dispose(); },
    pose(dt, s, t) { // s: { st: 0 normal 1 tumble 2 swim 3 dance 4 dizzy, sp, f, pitch, w }
      ph += dt * (2 + s.sp * 1.75); sw += dt; rec = Math.max(0, rec - dt * 6); u.uSoot.value = s.f & 2 ? 1 : 0; u.uBare.value = s.f & 1 ? 1 : 0;
      const a = clamp(s.sp * 0.15, 0, 0.8), sn = Math.sin(ph), run = clamp((s.sp - 3.5) / 3, 0, 1); let l = [sn * a, -sn * a], k = [0.06 + Math.max(0, -Math.cos(ph)) * a * 1.6, 0.06 + Math.max(0, Math.cos(ph)) * a * 1.6], al = [-sn * a * 0.8, 0.13, 0.2 + a * 0.5 + run * 0.9], ar = [sn * a * 0.8, -0.13, 0.2 + a * 0.5 + run * 0.9]; tilt.position.y = HIP - (s.sp > 0.3 ? Math.abs(sn) * 0.035 : 0); let tz = 0, tx = -clamp(s.sp * 0.02, 0, 0.14), ty = -sn * a * 0.12, two = false, fl = 0.35, fr = 0.35;
      const w = s.w || 'fist', pt = s.pitch || 0; if (HOLD[w]) { two = true; ty = 0; } else if (w !== 'fist') { ar = [0.5 + sn * a * 0.3, -0.1, 0.9]; fr = 1.5; }
      if (sw < 0.4 && !two) { const q = Math.sin(clamp(sw / 0.4, 0, 1) * Math.PI); if (w === 'fist') { ar = [1.55 * q, -0.1 * q, 1.4 * (1 - q)]; ty = 0.35 * q; fr = 1.6; } else { const c = clamp(sw / 0.3, 0, 1); ar = [lerp(2.7, 0.5, c * c), lerp(0.7, -0.6, c), 0.15]; ty = lerp(-0.7, 0.7, c); } }
      if (s.st === 1) { two = false; tilt.rotation.x -= dt * 11; tilt.rotation.z += dt * 3; al = [Math.sin(t * 23) * 1.5, 1.6, 0.3]; ar = [Math.cos(t * 21) * 1.5, -1.6, 0.3]; l = [Math.sin(t * 19), Math.cos(t * 17)]; k = [0.8, 0.5]; }
      else { if (s.st === 2) { two = false; tx = -1.15; tilt.position.y = 0.95; al = [2.2 + Math.sin(t * 5), 0.5, 0.2]; ar = [2.2 - Math.sin(t * 5), -0.5, 0.2]; l = [Math.sin(t * 9) * 0.4, -Math.sin(t * 9) * 0.4]; }
        if (s.st === 3) { const b = t * 9; two = false; tilt.position.y = HIP - 0.02 - Math.abs(Math.sin(b)) * 0.08; tz = Math.sin(b) * 0.16; ty = Math.sin(b / 2) * 0.6; al = [Math.sin(b) > 0 ? 2.8 : 0.5, 0.5, 0.3]; ar = [Math.sin(b) > 0 ? 0.5 : 2.8, -0.5, 0.3]; l = [Math.max(0, Math.sin(b)) * 0.7, Math.max(0, -Math.sin(b)) * 0.7]; k = [l[0] * 1.6, l[1] * 1.6]; }
        if (s.st === 4) { two = false; tx = Math.sin(t * 7) * 0.16; tz = Math.cos(t * 7) * 0.16; al = [0.3, 0.6, 0.5]; ar = [0.3, -0.6, 0.5]; }
        tilt.rotation.set(tx, 0, tz); }
      B.spine.rotation.y = B.chest.rotation.y = ty / 2; B.spine2.rotation.x = Math.sin(t * 1.7 + root.id) * 0.012; const nod = clamp(pt, -0.7, 0.7) + (s.st === 2 ? 0.9 : 0); B.neck.rotation.x = B.head.rotation.x = -nod / 2; B.head.rotation.y = two ? 0 : Math.sin(t * 0.6 + root.id) * 0.15 * (s.sp < 0.5 ? 1 : 0.2);
      arm('L', al, al[2]); long.visible = two || !HOLD[w]; if (two) { const c = HOLD[w], A = J['uparm.R'], cs = Math.cos(pt), si = Math.sin(pt); F.set(0, si, cs); v4.set(c.at[0], c.at[1] * cs + (c.at[2] + -rec * 0.05) * si, (c.at[2] - rec * 0.05) * cs - c.at[1] * si); long.position.copy(A).add(v4); E(q1, pt, 0, 0); long.quaternion.copy(q1).multiply(TURN); T1.copy(long.position).addScaledVector(F, -0.07); T1.y -= 0.02; v4.set(...c.left).applyQuaternion(long.quaternion); T2.copy(long.position).add(v4).addScaledVector(F, -0.06); T2.y -= 0.03; v4.set(0.15, si - 0.25, cs).normalize(); F.copy(v4); reachFor('R', T1, -0.5, F); fist('R', 1.35); v4.set(-0.35, si + 0.1, cs).normalize(); F.copy(v4); reachFor('L', T2, 1.9, F); fist('L', 1.1); }
      else { arm('R', ar, ar[2]); fist('R', fr); fist('L', w === 'fist' && sw < 0.4 ? 1.6 : fl); }
      leg('L', l[0], k[0]); leg('R', l[1], k[1]);
    } };
}
