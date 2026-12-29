// The player's own hands in view. Every age has its own pair: MakeHuman hands (CC0) laid around the grip of each weapon by the same measures the gloves were made with.
import * as THREE from 'three';
import { fetchBinary } from './bin.js';
import { grow } from './grow.js';
import { myFace, readFace, SKINS } from './face.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), PA = 0.087, TILT = 0.16, FA = 0.343;
const along = (y, a, d = -1) => new THREE.Matrix4().makeBasis(V(0, -d, 0), V(0, 0, d), V(-1, 0, 0)).setPosition(0, y, -a + d * 0.047); // a hand below (or above) a barrel
const RIGHT = { sx: 1, A: PA, y0: -0.044, shear: TILT, trigger: true, hw: 0.0155, front: 0.0215, wrist: V(0.050, -0.098, -(PA - 0.076)), elbow: V(0.135, -0.215, 0.20) };
const under = (y, a, hw, front, wx, wy, ex, ey, ez) => ({ sx: -1, A: 0, y0: 0, shear: 0, hw, front, wrist: V(wx, y + wy, -(a - 0.070)), elbow: V(ex, ey, -(a - ez)), PL: along(y, a) });
/** Where the hands sit on each weapon; arm: the sleeve moves on its own. */
const GRIPS = {
  rifle: { L: { sx: -1, A: FA, y0: -0.050, shear: 0, hw: 0.018, front: 0.0245, wrist: V(-0.050, -0.108, -(FA - 0.074)), elbow: V(-0.185, -0.285, -0.10) } },
  bayonet: { L: under(-0.023, 0.372, 0.0305, 0.0215, -0.040, -0.066, -0.250, -0.400, 0.50) },
  axe: { R: { sx: 1, A: PA, y0: -0.030, shear: 0, hw: 0.0185, front: 0.0185, wrist: V(0.056, -0.092, -(PA - 0.076)), elbow: V(0.250, -0.420, 0.42), arm: 'armR' }, L: { sx: -1, A: PA, y0: -0.146, shear: 0, hw: 0.0185, front: 0.0185, wrist: V(-0.056, -0.208, -(PA - 0.076)), elbow: V(-0.250, -0.536, 0.42), arm: 'armL' } },
  knife: { R: { sx: 1, A: PA, y0: -0.016, shear: 0, hw: 0.0125, front: 0.0165, wrist: V(0.052, -0.078, -(PA - 0.076)), elbow: V(0.250, -0.420, 0.42), arm: 'armR' } },
  drum: { L: { sx: -1, A: PA + 0.002, y0: -0.056, shear: TILT, hw: 0.0305, front: 0.040, wrist: V(-0.066, -0.120, -(PA - 0.066)), elbow: V(-0.235, -0.290, 0.16) } },
  heavy: { L: under(-0.022, 0.428, 0.0215, 0.022, -0.040, -0.058, -0.190, -0.270, 0.36) },
  shotgun: { L: under(-0.0245, 0.412, 0.0265, 0.0265, -0.046, -0.064, -0.200, -0.280, 0.36) },
  minigun: { L: { sx: -1, A: 0, y0: 0, shear: 0, hw: 0.016, front: 0.017, wrist: V(-0.070, 0.134, -0.196), elbow: V(-0.290, -0.062, 0.064), PL: along(0.138, 0.226, 1) } },
  rpg: { L: under(0.044, 0.262, 0.0245, 0.025, -0.046, -0.062, -0.215, -0.250, 0.38) },
};
/** The torch hangs next to the hands and would burn them white: strong light is squeezed, with the shading kept. */
const soft = (m, bend) => { m.onBeforeCompile = (s) => {
  if (bend) { s.uniforms.uArm = m.userData.arm = { value: new THREE.Matrix4() }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float fore; uniform mat4 uArm;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = mix(normal, mat3(uArm) * normal, fore);').replace('#include <begin_vertex>', 'vec3 transformed = mix(position, (uArm * vec4(position, 1.)).xyz, fore);'); } s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float lum = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b); outgoingLight *= lum > .22 ? pow(lum / .22, -.72) : 1.;\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'hands' + (bend ? 'B' : ''); return m; };
/** Length from wrist to fingertip in the view, and what covers the forearm. */
const LOOK = { baby: [0.122, 'baby'], kleuter: [0.136], kind: [0.152], t12: [0.166, 'tint'], t13: [0.170, 'tint'], t14: [0.174, 'tint'], t15: [0.178, '#55697f'], t16: [0.181, '#2b2d31'], t17: [0.184, '#d8d0b8'], man: [0.188, 'tint'] };
const fileOf = (k) => (k[0] === 't' ? 'tiener' : k), LIB = {}, tl = new THREE.TextureLoader();
function load(f) {
  return LIB[f] ||= (async () => {
    const D = './assets/kids/hand_' + f, [buf, map, nm] = await Promise.all([fetchBinary(D + '.json'), tl.loadAsync(D + '_d.webp'), tl.loadAsync(D + '_n.webp')]), hl = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    const at = (T, k) => new T(buf.slice(4 + hl + h.segs[k][0], 4 + hl + h.segs[k][0] + h.segs[k][1] * T.BYTES_PER_ELEMENT)); for (const t of [map, nm]) { t.flipY = false; t.anisotropy = 4; } map.colorSpace = THREE.SRGBColorSpace;
    const o = { map, nm, n: h.nv, pos: at(Float32Array, 'pos'), nor: at(Int8Array, 'nor'), uv: at(Uint16Array, 'uv'), jn: at(Uint8Array, 'jn'), wt: at(Uint8Array, 'wt'), i: at(Uint16Array, 'i'), hd: h.hd.map((v) => V(...v)), tl: h.tl.map((v) => V(...v)) };
    o.len = o.tl[2 + 6 + 2].length(); return o; // the tip of the middle finger
  })().catch((e) => { delete LIB[f]; throw e; });
}
const basis = (d, across) => { const a = across.clone().addScaledVector(d, -across.dot(d)).normalize(); return new THREE.Matrix4().makeBasis(d, a, V(0, 0, 0).crossVectors(d, a)); };

/** Bends the hand around a grip. Returns { hand, arm }: geometries in the space of the weapon. */
function pose(L, G, size) {
  const S = size / L.len, m = G.sx > 0 ? -1 : 1, fl = (v) => V(v.x * m, v.y, v.z).multiplyScalar(S), hd = L.hd.map(fl), tp = L.tl.map(fl), k = size / 0.19, PL = G.PL || new THREE.Matrix4(), inv = PL.clone().invert();
  const J = (x, y, f) => V(x * G.sx, y, -(G.A + f + G.shear * (y - G.y0))), W = G.wrist.clone().applyMatrix4(inv), E = G.elbow.clone().applyMatrix4(inv), B = (f, j) => 2 + (f - 1) * 3 + j; // bones: forearm, hand, five fingers of three
  const rows = [0, 1, 2, 3].map((i) => { const y = G.y0 - 0.016 - i * 0.0205, r = [0.0102, 0.0106, 0.0101, 0.0089][i] * k, xo = G.hw + r, fo = G.front + r; return i === 0 && G.trigger ? { r, base: J(xo + 0.008 * k, y + 0.002, 0), j: [J(xo + 0.003, y + 0.006, 0.030), J(xo - 0.012, y + 0.003, 0.052), J(0.0035, y - 0.001, 0.0575)] } : { r, base: J(xo + 0.008 * k, y + 0.002, 0), j: [J(xo, y, fo - 0.008 * k), J(xo * 0.12, y - 0.001, fo + 0.001), J(-xo * 0.93, y - 0.002, fo - 0.011)] }; });
  // the row of knuckles lies so far back that the first joints just reach around the front
  const mid = rows[1], first = tp[B(3, 0)].distanceTo(hd[B(3, 0)]), f0 = G.front + mid.r - 0.008 * k - first * 0.96, kn = [2, 3, 4, 5].map((f) => hd[B(f, 0)]), kc = V(0, 0, 0).add(kn[0]).add(kn[1]).add(kn[2]).add(kn[3]).multiplyScalar(0.25);
  const yc = G.y0 - 0.016 - 1.5 * 0.0205, x = G.hw + mid.r + 0.008 * k, K = J(x, yc, f0), d0 = K.clone().sub(W).normalize(), R = basis(d0, V(0, 1, 0)).multiply(basis(kc.clone().normalize(), kn[0].clone().sub(kn[3])).invert()), Q = new THREE.Quaternion().setFromRotationMatrix(R), T = K.clone().sub(kc.clone().applyQuaternion(Q));
  if (G.trigger) T.y += (G.y0 - 0.013) - (kn[0].clone().applyQuaternion(Q).y + T.y);
  const rot = Array.from({ length: 17 }, () => Q.clone()), at = hd.map((h) => h.clone().applyQuaternion(Q).add(T)); at[0].copy(T); at[1].copy(T);
  const turn = (b, dir) => { const r = tp[b].clone().sub(hd[b]).applyQuaternion(Q).normalize(); rot[b] = new THREE.Quaternion().setFromUnitVectors(r, dir).multiply(Q); }, tmp = V(0, 0, 0);
  for (let f = 2; f <= 5; f++) { const row = rows[f - 2], p = at[B(f, 0)].clone(), dy = p.y - row.base.y; for (let j = 0; j < 3; j++) { const b = B(f, j), l = tp[b].distanceTo(hd[b]); at[b].copy(p); let aim = row.j[j]; const last = j < 2 ? null : row.j[2]; tmp.copy(aim); if (!(G.trigger && f === 2)) tmp.y += dy * 0.75; tmp.sub(p); if (tmp.length() < l * 0.35 && last) tmp.set(-G.sx * 0.5, 0, 0.8); tmp.normalize(); turn(b, tmp); p.addScaledVector(tmp, l); } }
  { const y = G.y0, th = [J(-0.004, y - 0.022, -(G.front + 0.018 * k)), J(-G.hw - 0.0085 * k, y - 0.018, -0.012), J(-G.hw - 0.0085 * k, y - 0.020, 0.018)], p = at[B(1, 0)].clone(); for (let j = 0; j < 3; j++) { const b = B(1, j), l = tp[b].distanceTo(hd[b]); at[b].copy(p); tmp.copy(th[j]).sub(p).normalize(); if (j === 0) { const r = tp[b].clone().sub(hd[b]).applyQuaternion(Q).normalize(); tmp.lerp(r, 0.55).normalize(); } turn(b, tmp); p.addScaledVector(tmp, l); } }
  const ax = E.clone().sub(T), len = ax.length(); ax.divideScalar(len); const fore = hd[0].clone().applyQuaternion(Q), L0 = fore.length(); rot[0] = new THREE.Quaternion().setFromUnitVectors(fore.normalize(), ax).multiply(Q); const M = rot.map((q) => new THREE.Matrix4().makeRotationFromQuaternion(q)), ctr = J(0, yc, 0);
  const N = L.n, P = new Float32Array(N * 3), O = new Float32Array(N * 3), C = new Float32Array(N * 3), p = V(0, 0, 0), n = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), fw = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    p.set(0, 0, 0); n.set(0, 0, 0); for (let c = 0; c < 4; c++) { const w = L.wt[i * 4 + c] / 255; if (!w) continue; const q = L.jn[i * 4 + c]; if (q === 0) fw[i] += w; a.set(L.pos[i * 3] * m * S, L.pos[i * 3 + 1] * S, L.pos[i * 3 + 2] * S); if (q > 1) a.sub(hd[q]); a.applyMatrix4(M[q]); if (q === 0) { const t = a.dot(ax); if (t > 0) a.addScaledVector(ax, t * (len / L0 - 1)); } p.addScaledVector(a.add(q > 1 ? at[q] : T), w); b.set(L.nor[i * 4] * m, L.nor[i * 4 + 1], L.nor[i * 4 + 2]).applyMatrix4(M[q]); n.addScaledVector(b, w); }
    n.normalize(); a.copy(ctr).sub(p); const near = a.length(), dark = Math.max(0, a.normalize().dot(n)) * Math.max(0, 1 - near / 0.09); const s = 1 - 0.6 * dark; C.set([s, s * (0.96 + 0.04 * s), s * (0.94 + 0.06 * s)], i * 3); p.applyMatrix4(PL); n.transformDirection(PL); P.set([p.x, p.y, p.z], i * 3); O.set([n.x, n.y, n.z], i * 3);
  }
  const g = new THREE.BufferGeometry(), I = []; for (let t = 0; t < L.i.length; t += 3) m < 0 ? I.push(L.i[t], L.i[t + 2], L.i[t + 1]) : I.push(L.i[t], L.i[t + 1], L.i[t + 2]);
  for (const [k, a, n] of [['position', P, 3], ['normal', O, 3], ['color', C, 3], ['fore', fw, 1]]) g.setAttribute(k, new THREE.BufferAttribute(a, n)); g.setAttribute('uv', new THREE.BufferAttribute(L.uv, 2, true)); g.setIndex(I);
  const fat = new Float32Array(12); for (let i = 0; i < N; i++) if (fw[i] > 0.5) { p.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(inv).sub(T); const t = p.dot(ax), r = Math.sqrt(Math.max(0, p.lengthSq() - t * t)), q = Math.floor(t / len * 11.99); if (q >= 0 && q < 12) fat[q] = Math.max(fat[q], r); }
  const wrist = T.clone().applyMatrix4(PL), elbow = E.clone().applyMatrix4(PL); return { hand: g, wrist, elbow, k, fat };
}
/** A sleeve from the wrist to the elbow, with folds and a cuff. */
function sleeve(W, E, k, fat) {
  const thick = (t) => { const q = Math.max(0, Math.min(10.99, t * 12 - 0.5)), i = q | 0; return Math.max(fat[i], fat[i + 1], fat[Math.min(11, i + 2)]); };
  const ax = E.clone().sub(W), len = ax.length(); ax.divideScalar(len); const u = V(0, 1, 0).cross(ax).normalize(), v = ax.clone().cross(u), nu = 28, nv = 26, P = [], U = [], I = [], s0 = 0.018 * k;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = i / nu * Math.PI * 2, t = j === 0 ? 0.004 : (j - 1) / (nv - 1), d = s0 + t * (len - s0), fold = Math.sin(d * 150 / k + a * 1.1 + Math.sin(a * 2) * 1.6) * 0.5 + Math.sin(d * 83 / k - a * 2) * 0.5; const base = Math.max(0.030 * k, thick(d / len) * 1.02); let r = base + 0.0045 * k + 0.007 * k * Math.min(1, t * 3) + fold * 0.0026 * k * Math.exp(-t); if (d < s0 + 0.022 * k) r = base + 0.0025 * k + 0.0006 * k * Math.sin(a * 46); if (j === 0) r *= 0.86; const q = W.clone().addScaledVector(ax, d).addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r); P.push(q.x, q.y, q.z); U.push(i / nu * 3, d / 0.07); if (i && j) { const c = j * (nu + 1) + i; I.push(c - 1, c - nu - 2, c, c, c - nu - 2, c - nu - 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function dots() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128); return c; }

/** views: the models of the weapons. Swaps the gloves for the hands of the age of the player. */
export function createHands(views, weave) {
  let kind = '', tint = '#7fb4d8', lost = false; const mats = {}, done = new Map(), cloth = soft(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide, bumpMap: weave, bumpScale: 1.2 }));
  const dotted = (() => { const c = dots(), x = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return { t, draw(col) { x.fillStyle = col; x.fillRect(0, 0, 128, 128); x.fillStyle = '#f7f2e6'; for (const [a, b] of [[32, 32], [96, 96]]) { x.beginPath(); x.arc(a, b, 17, 0, 7); x.fill(); } t.needsUpdate = true; } }; })();
  const skinOf = (f, L, arm = '') => mats[f + arm] ||= soft(new THREE.MeshStandardMaterial({ map: L.map, normalMap: L.nm, vertexColors: true, normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.58, metalness: 0, envMapIntensity: 0.8 }), !!arm);
  function paint() { const c = LOOK[kind]?.[1]; cloth.map = c === 'baby' ? dotted.t : null; if (c === 'baby') { dotted.draw('#' + new THREE.Color(tint).lerp(new THREE.Color('#ffffff'), 0.15).getHexString()); cloth.color.set('#ffffff'); } else cloth.color.set(c === 'tint' || !c ? tint : c).multiplyScalar(0.8); cloth.needsUpdate = true; }
  /** Dresses one weapon; what does not fit stays as it was. */
  function dress(v, L) {
    const key = v.id + kind; if (done.has(key)) return; done.set(key, 1); const [size, cover] = LOOK[kind], g = GRIPS[v.id] || {}, f = fileOf(kind);
    for (const [side, G, holder] of [['R', g.R || RIGHT, v.handR], ['L', v.id === 'lightning' ? lightning(v) : g.L, v.handL]]) { if (!G || !holder) continue; const o = pose(L, G, size), arm = G.arm ? v[G.arm] : holder, put = (h, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.receiveShadow = true; m.userData.kind = kind; h.add(m); return m; }; const h = put(holder, o.hand, skinOf(f, L, G.arm)); if (G.arm) h.onBeforeRender = () => { const u = h.material.userData.arm; if (u) u.value.copy(h.matrixWorld).invert().multiply(arm.matrixWorld); }; if (cover) put(arm, sleeve(o.wrist, o.elbow, o.k, o.fat), cloth); }
  }
  const lightning = (v) => { const b = v.handL.children[0]; return b ? under(-0.076, 0.335, 0.0225, 0.0225, -0.046, -0.056, -0.200, -0.300, 0.36) : null; };
  function show(v) { for (const h of [v.handR, v.handL, v.armR, v.armL]) if (h) for (const m of h.children) m.visible = lost ? !m.userData.kind : m.userData.kind === kind; }
  return {
    /** Every frame: v is the weapon in view. */
    update(v, color) {
      if (color !== tint) { tint = color; paint(); } if (kind !== grow.kind) { kind = grow.kind; paint(); } if (!v || !LOOK[kind]) return; const f = fileOf(kind), s = readFace(myFace.code).skin;
      for (const k in mats) if (mats[k].userData.s !== s) { mats[k].userData.s = s; mats[k].color.set(SKINS[s]).multiplyScalar(0.92); }
      if (v.dressed === kind) return; const L = LIB[f]?.ready; if (!L) { if (!LIB[f]) load(f).then((q) => { LIB[f].ready = q; }).catch(() => {}); return; } dress(v, L); show(v); v.dressed = kind;
    },
    /** Loaded before the game starts, so that the gloves are never seen. */
    ready: () => load(fileOf(grow.kind)).then((q) => { LIB[fileOf(grow.kind)].ready = q; }).catch(() => { lost = true; }),
  };
}
