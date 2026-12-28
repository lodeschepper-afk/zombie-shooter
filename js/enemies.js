// Hostile soldiers: three.js Soldier.glb with a hand written aim/IK layer, squad AI, capsule hitboxes and ragdolls.
import * as THREE from 'three';
import { fetchBinary } from './bin.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const DIR = './assets/enemies/';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
const UP = new V3(0, 1, 0), PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = (a) => { a = (a + PI) % (2 * PI); return a < 0 ? a + PI : a - PI; };
const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const S = 0.01; // the rig is authored in centimetres
const WALK_SPEED = 1.62, RUN_SPEED = 4.6; // native clip speeds
const HP = 100, MAG = 30;

// Bone order matters: parents first.
const NAMES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
const [HIPS, SP0, SP1, SP2, NECK, HEAD, LSH, LARM, LFORE, LHAND, RSH, RARM, RFORE, RHAND,
  LUP, LLEG, LFOOT, LTOE, RUP, RLEG, RFOOT, RTOE] = NAMES.map((_, i) => i);
const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
const NB = NAMES.length;

// Hit capsules: bone a, bone b, radius, extension beyond b, part
const CAPS = [
  [HEAD, HEAD, 0.135, 0.13, 'head'], [HIPS, SP2, 0.2, 0, 'body'], [SP2, NECK, 0.225, 0, 'body'],
  [LARM, LFORE, 0.085, 0, 'limb'], [LFORE, LHAND, 0.07, 0.08, 'limb'],
  [RARM, RFORE, 0.085, 0, 'limb'], [RFORE, RHAND, 0.07, 0.08, 'limb'],
  [LUP, LLEG, 0.115, 0, 'limb'], [LLEG, LFOOT, 0.09, 0.06, 'limb'],
  [RUP, RLEG, 0.115, 0, 'limb'], [RLEG, RFOOT, 0.09, 0.06, 'limb']];

// ---------- maths scratch ----------
const v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), v5 = new V3(), v6 = new V3(), v7 = new V3();
const bx = new V3(), bz = new V3();
const q1 = new Q4(), q2 = new Q4(), q3 = new Q4(), q4 = new Q4();
const m1 = new THREE.Matrix4();

/** Orientation whose +Y is `d` and whose +X is `n` made perpendicular to it. */
function basisQ(d, n, out) {
  bx.copy(n).addScaledVector(d, -n.dot(d)).normalize();
  bz.crossVectors(bx, d);
  return out.setFromRotationMatrix(m1.makeBasis(bx, d, bz));
}
/** Orientation whose -Z looks along f, with optional roll. */
function lookQ(f, roll, out) {
  bx.crossVectors(f, UP).normalize();
  v7.crossVectors(bx, f);
  bz.copy(f).negate();
  out.setFromRotationMatrix(m1.makeBasis(bx, v7, bz));
  if (roll) out.multiply(q4.setFromAxisAngle(bz.set(0, 0, 1), roll));
  return out;
}
function rayCapsule(ro, rd, a, b, r) { // returns distance or -1
  const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z;
  const ox = ro.x - a.x, oy = ro.y - a.y, oz = ro.z - a.z;
  const baba = bax * bax + bay * bay + baz * baz, bard = bax * rd.x + bay * rd.y + baz * rd.z;
  const baoa = bax * ox + bay * oy + baz * oz, rdoa = rd.x * ox + rd.y * oy + rd.z * oz;
  const oaoa = ox * ox + oy * oy + oz * oz;
  const A = baba - bard * bard;
  let B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - r * r * baba, h = B * B - A * C, y = 0;
  if (A > 1e-7) {
    if (h < 0) return -1;
    const t = (-B - Math.sqrt(h)) / A;
    y = baoa + t * bard;
    if (y > 0 && y < baba) return t;
  } else y = bard > 0 ? 0 : baba;
  const cx = y <= 0 ? ox : ro.x - b.x, cy = y <= 0 ? oy : ro.y - b.y, cz = y <= 0 ? oz : ro.z - b.z;
  B = rd.x * cx + rd.y * cy + rd.z * cz; C = cx * cx + cy * cy + cz * cz - r * r; h = B * B - C;
  return h > 0 ? -B - Math.sqrt(h) : -1;
}

// ---------- rifle ----------
function buildRifle() {
  const parts = [];
  const add = (g, x, y, z, c, rough, metal, rx = 0) => {
    g = g.index ? g.toNonIndexed() : g;
    if (rx) g.rotateX(rx);
    g.translate(x, y, z);
    const n = g.attributes.position.count, col = new Float32Array(n * 3), rm = new Float32Array(n * 2);
    const k = new THREE.Color(c);
    for (let i = 0; i < n; i++) { col[i * 3] = k.r; col[i * 3 + 1] = k.g; col[i * 3 + 2] = k.b; rm[i * 2] = rough; rm[i * 2 + 1] = metal; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('rm', new THREE.BufferAttribute(rm, 2));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  // chamfered box: extruded in x
  const box = (w, h, d, b = 0.004) => {
    const s = new THREE.Shape();
    const X = d / 2 - b, Y = h / 2 - b;
    s.moveTo(-X, -Y - b); s.lineTo(X, -Y - b); s.lineTo(X + b, -Y); s.lineTo(X + b, Y); s.lineTo(X, Y + b);
    s.lineTo(-X, Y + b); s.lineTo(-X - b, Y); s.lineTo(-X - b, -Y); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: w - b * 2, bevelEnabled: true, bevelSize: b * 0.6, bevelThickness: b, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, -(w - b * 2) / 2); g.rotateY(PI / 2);
    return g;
  };
  const cyl = (r1, r2, l, n = 10) => new THREE.CylinderGeometry(r1, r2, l, n).rotateX(PI / 2);
  const M = 0x1d1e20, P = 0x15161a, T = 0x3a362b;
  add(box(0.042, 0.062, 0.25), 0, 0.075, -0.06, M, 0.42, 0.75);      // upper receiver
  add(box(0.038, 0.05, 0.17), 0, 0.028, -0.055, P, 0.55, 0.5);        // lower receiver
  add(box(0.03, 0.115, 0.045, 0.008), 0, -0.045, 0.012, P, 0.85, 0, 0.3); // grip
  add(box(0.05, 0.056, 0.27, 0.009), 0, 0.075, -0.32, T, 0.7, 0.1);    // handguard
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) add(box(0.003, 0.014, 0.032, 0.001), s * 0.0262, 0.078, -0.225 - i * 0.046, 0x08080a, 0.9, 0);
  add(cyl(0.009, 0.0095, 0.24), 0, 0.078, -0.56, M, 0.35, 0.9);        // barrel
  add(cyl(0.0145, 0.0145, 0.065, 8), 0, 0.078, -0.69, 0x121315, 0.4, 0.9); // muzzle brake
  add(box(0.022, 0.012, 0.44, 0.002), 0, 0.111, -0.17, P, 0.5, 0.6);   // rail
  for (let i = 0; i < 3; i++) add(box(0.025, 0.07, 0.06, 0.005), 0, -0.02 - i * 0.052, -0.1 - i * i * 0.007 - i * 0.008, 0x26262a, 0.5, 0.5, 0.12 + i * 0.12); // curved mag
  add(cyl(0.016, 0.016, 0.13), 0, 0.075, 0.12, M, 0.4, 0.8);           // buffer tube
  add(box(0.034, 0.1, 0.13, 0.012), 0, 0.045, 0.225, T, 0.75, 0.05);   // stock
  add(box(0.036, 0.125, 0.018, 0.005), 0, 0.04, 0.293, 0x0c0c0d, 0.95, 0); // butt pad
  add(box(0.034, 0.04, 0.05, 0.006), 0, 0.128, -0.05, M, 0.45, 0.6);   // optic
  add(cyl(0.021, 0.021, 0.075, 14), 0, 0.151, -0.05, 0x111214, 0.35, 0.7);
  add(cyl(0.0165, 0.0165, 0.004, 14), 0, 0.151, -0.089, 0x5a1c10, 0.05, 0.9);
  add(box(0.012, 0.035, 0.012, 0.002), 0, 0.125, -0.42, M, 0.5, 0.7);  // front sight
  add(box(0.024, 0.024, 0.06, 0.004), 0.034, 0.08, -0.38, P, 0.5, 0.4); // side light
  const g = mergeGeometries(parts);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: 1 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rm;varying vec2 vRm;varying vec3 vOp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRm=rm;vOp=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vRm;varying vec3 vOp;
float rh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float rn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(rh(i),rh(i+vec3(1,0,0)),f.x),mix(rh(i+vec3(0,1,0)),rh(i+vec3(1,1,0)),f.x),f.y),mix(mix(rh(i+vec3(0,0,1)),rh(i+vec3(1,0,1)),f.x),mix(rh(i+vec3(0,1,1)),rh(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat gr=rn(vOp*60.)*.6+rn(vOp*240.)*.4;diffuseColor.rgb*=.75+.5*gr;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vRm.x+(gr-.5)*.35,.05,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vRm.y;');
  };
  return { g, mat };
}
const MUZZLE = new V3(0, 0.078, -0.74), BUTT = new V3(0, 0.05, 0.3);
const GRIP_R = new V3(0.004, -0.035, 0.012), GRIP_L = new V3(0, 0.04, -0.33), MAG_POS = new V3(0, -0.07, -0.12);

// ---------- navigation grid ----------
class Nav {
  constructor(world) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    const inc = (p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); };
    world.enemySpawns.forEach(inc); world.coverPoints.forEach(inc); (world.pickups || []).forEach(inc); inc(world.playerStart.pos);
    x0 = Math.max(Math.floor(x0) - 10, -110); z0 = Math.max(Math.floor(z0) - 10, -110);
    x1 = Math.min(Math.ceil(x1) + 10, 110); z1 = Math.min(Math.ceil(z1) + 10, 110);
    this.x0 = x0; this.z0 = z0; const w = this.w = x1 - x0, h = this.h = z1 - z0, n = w * h;
    const raw = new Uint8Array(n), p = new V3();
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = x0 + i + 0.5, z = z0 + j + 0.5, y = world.heightAt(x, z);
      p.set(x, y, z);
      const r = world.collide(p, 0.42, 1.7);
      raw[j * w + i] = Math.hypot(p.x - x, p.z - z) < 0.12 && Math.abs(r.floorY - y) < 0.45 ? 1 : 0;
    }
    // Keep only the region that is connected to the player start.
    this.free = new Uint8Array(n);
    let s = -1, bd = 1e9; const ps = world.playerStart.pos;
    for (let k = 0; k < n; k++) if (raw[k]) { const d = Math.hypot(x0 + k % w + 0.5 - ps.x, z0 + ((k / w) | 0) + 0.5 - ps.z); if (d < bd) { bd = d; s = k; } }
    const st = [s]; if (s >= 0) this.free[s] = 1;
    while (st.length) {
      const k = st.pop(), i = k % w, j = (k / w) | 0;
      if (i > 0 && raw[k - 1] && !this.free[k - 1]) { this.free[k - 1] = 1; st.push(k - 1); }
      if (i < w - 1 && raw[k + 1] && !this.free[k + 1]) { this.free[k + 1] = 1; st.push(k + 1); }
      if (j > 0 && raw[k - w] && !this.free[k - w]) { this.free[k - w] = 1; st.push(k - w); }
      if (j < h - 1 && raw[k + w] && !this.free[k + w]) { this.free[k + w] = 1; st.push(k + w); }
    }
    // Cells next to obstacles cost more, so squads do not hug walls.
    this.cost = new Uint8Array(n);
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const k = j * w + i; let c = 0;
      for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (!this.free[k + b * w + a]) c++;
      this.cost[k] = c ? 1 : 0;
    }
    this.gs = new Float32Array(n); this.from = new Int32Array(n); this.seen = new Uint32Array(n); this.closed = new Uint32Array(n);
    this.run = 0; this.heap = new Int32Array(n * 4); this.hf = new Float32Array(n * 4);
  }
  cell(x, z) { const i = Math.floor(x - this.x0), j = Math.floor(z - this.z0); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  isFree(x, z) { const c = this.cell(x, z); return c >= 0 && this.free[c] === 1; }
  nearest(x, z) {
    const ci = clamp(Math.floor(x - this.x0), 0, this.w - 1), cj = clamp(Math.floor(z - this.z0), 0, this.h - 1);
    if (this.free[cj * this.w + ci]) return cj * this.w + ci;
    for (let r = 1; r < 40; r++) {
      let best = -1, bd = 1e9;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const a = ci + i, b = cj + j;
        if (a < 0 || b < 0 || a >= this.w || b >= this.h || !this.free[b * this.w + a]) continue;
        const d = i * i + j * j; if (d < bd) { bd = d; best = b * this.w + a; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  cx(k) { return this.x0 + (k % this.w) + 0.5; }
  cz(k) { return this.z0 + ((k / this.w) | 0) + 0.5; }
  clear(ax, az, bx_, bz_) { // walkable straight line, with body width
    const dx = bx_ - ax, dz = bz_ - az, l = Math.hypot(dx, dz); if (l < 1e-3) return true;
    const n = Math.ceil(l / 0.3), px = (-dz / l) * 0.28, pz = (dx / l) * 0.28;
    for (let i = 0; i <= n; i++) {
      const x = ax + (dx * i) / n, z = az + (dz * i) / n;
      if (!this.isFree(x + px, z + pz) || !this.isFree(x - px, z - pz)) return false;
    }
    return true;
  }
  /** A*; writes smoothed waypoints (x,z pairs) into out, returns success. */
  path(ax, az, bx_, bz_, out) {
    out.length = 0;
    const s = this.nearest(ax, az), g = this.nearest(bx_, bz_);
    if (s < 0 || g < 0) return false;
    const { w, h, heap, hf, gs, from, seen, closed, free, cost } = this, run = ++this.run;
    const gi = g % w, gj = (g / w) | 0;
    const H = (k) => { const a = Math.abs((k % w) - gi), b = Math.abs(((k / w) | 0) - gj); return Math.max(a, b) + 0.414 * Math.min(a, b); };
    let n = 0;
    const push = (k, f) => { let i = n++; while (i) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p; } heap[i] = k; hf[i] = f; };
    const pop = () => {
      const r = heap[0], k = heap[--n], f = hf[n]; let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; heap[i] = heap[c]; hf[i] = hf[c]; i = c; }
      heap[i] = k; hf[i] = f; return r;
    };
    gs[s] = 0; seen[s] = run; from[s] = -1; push(s, H(s));
    let ok = false;
    while (n) {
      const k = pop(); if (k === g) { ok = true; break; }
      if (closed[k] === run) continue; closed[k] = run;
      const i = k % w, j = (k / w) | 0;
      for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
        if (!a && !b) continue;
        const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const m = y * w + x; if (!free[m] || closed[m] === run) continue;
        if (a && b && (!free[k + a] || !free[k + b * w])) continue;
        const c = gs[k] + (a && b ? 1.414 : 1) + cost[m];
        if (seen[m] !== run || c < gs[m]) { seen[m] = run; gs[m] = c; from[m] = k; push(m, c + H(m)); }
      }
    }
    if (!ok) return false;
    const cells = this.tmp || (this.tmp = []); cells.length = 0;
    for (let k = g; k >= 0; k = from[k]) cells.push(k);
    cells.reverse();
    let i = 0;
    while (i < cells.length - 1) {
      let j = Math.min(cells.length - 1, i + 24);
      while (j > i + 1 && !this.clear(this.cx(cells[i]), this.cz(cells[i]), this.cx(cells[j]), this.cz(cells[j]))) j--;
      out.push(this.cx(cells[j]), this.cz(cells[j])); i = j;
    }
    if (!out.length) out.push(this.cx(g), this.cz(g));
    return true;
  }
}

// ---------- shared rig data (bind pose) ----------
function readBind(src) {
  const find = {}; src.traverse((o) => { if (o.isBone) find[o.name.replace(/^mixamorig:?/, '')] = o; });
  const bones = NAMES.map((n) => find[n]);
  const wq = [], wp = [], base = new Q4(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
  for (let i = 0; i < NB; i++) {
    const p = PARENT[i];
    wq[i] = (p < 0 ? base.clone() : wq[p].clone()).multiply(bones[i].quaternion);
    wp[i] = bones[i].position.clone().multiplyScalar(S).applyQuaternion(p < 0 ? base : wq[p]).add(p < 0 ? new V3() : wp[p]);
  }
  const C = [], len = [], F = new V3(0, 0, -1), D = new V3(0, -1, 0);
  const limb = (i, c, leg) => {
    const d = wp[c].clone().sub(wp[i]); len[i] = d.length(); d.normalize();
    const n = leg ? F.clone().cross(d) : d.clone().cross(F);
    C[i] = basisQ(d, n, new Q4()).invert().multiply(wq[i]);
  };
  limb(LARM, LFORE); limb(LFORE, LHAND); limb(RARM, RFORE); limb(RFORE, RHAND);
  limb(LUP, LLEG, 1); limb(LLEG, LFOOT, 1); limb(RUP, RLEG, 1); limb(RLEG, RFOOT, 1);
  for (const [i, s] of [[LHAND, -1], [RHAND, 1]]) C[i] = basisQ(new V3(s, 0, 0), D, new Q4()).invert().multiply(wq[i]);
  // finger curl axes in hand space
  const curl = [-1, 1].map((s, k) => new V3(s, 0, 0).cross(D).applyQuaternion(wq[k ? RHAND : LHAND].clone().invert()).normalize());
  return { base, wq, wp, C, len, curl, headBind: wq[HEAD].clone(), local: bones.map((b) => b.quaternion.clone()) };
}

// ---------- ragdoll topology ----------
const RP = [HIPS, SP2, HEAD, LARM, RARM, LFORE, RFORE, LHAND, RHAND, LUP, RUP, LLEG, RLEG, LFOOT, RFOOT];
const RR = [0.13, 0.15, 0.12, 0.1, 0.1, 0.06, 0.06, 0.05, 0.05, 0.12, 0.12, 0.08, 0.08, 0.07, 0.07];
const RM = [0.5, 0.5, 1, 0.8, 0.8, 1.6, 1.6, 2, 2, 0.8, 0.8, 1, 1, 1.4, 1.4]; // inverse mass
const LINKS = [];
{ const t = [0, 1, 3, 4, 9, 10]; for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) LINKS.push([t[i], t[j]]); }
LINKS.push([1, 2], [3, 5], [5, 7], [4, 6], [6, 8], [9, 11], [11, 13], [10, 12], [12, 14]);
const MINS = [[2, 3, 0.2], [2, 4, 0.2], [2, 0, 0.5], [3, 7, 0.24], [4, 8, 0.24], [9, 13, 0.42], [10, 14, 0.42], [11, 12, 0.17], [13, 14, 0.18], [7, 0, 0.24], [8, 0, 0.24], [7, 1, 0.26], [8, 1, 0.26], [5, 0, 0.26], [6, 0, 0.26], [5, 1, 0.24], [6, 1, 0.24], [11, 1, 0.42], [12, 1, 0.42], [7, 8, 0.12]];

export async function createEnemies({ scene, world, quality = {}, onProgress = () => {}, hooks = {}, puppets = 0 /* only posed bodies without AI, see avatars.js */ }) {
  const cap = quality.tier === 'low' ? 6 : 9, POOL = puppets || cap + 3;
  // ---- assets ----
  let done = 0; const step = () => onProgress(Math.min(1, ++done / 7));
  const tl = new THREE.TextureLoader();
  const tex = async (f, srgb) => {
    const t = await tl.loadAsync(DIR + f); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, quality.anisotropy || 4); step(); return t;
  };
  const [gltf, nrm, orm, det, olive, urban, sand] = await Promise.all([
    fetchBinary(DIR + 'soldier.json').then((b) => new GLTFLoader().parseAsync(b, DIR)).then((g) => { step(); return g; }),
    tex('body_n.jpg'), tex('body_orm.jpg'), tex('detail_n.jpg'), tex('body_olive.jpg', 1), tex('body_urban.jpg', 1), tex('body_sand.jpg', 1)]);
  const bind = readBind(gltf.scene);
  const addDetail = (s) => {
    s.uniforms.detailN = { value: det };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D detailN;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{vec3 dn=texture2D(detailN,vNormalMapUv*14.).xyz*2.-1.;normal=normalize(normal+tbn*vec3(dn.xy*.32,0.));}');
  };
  const bodyMats = [olive, urban, sand].map((map) => {
    const m = new THREE.MeshStandardMaterial({ map, normalMap: nrm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, normalScale: new THREE.Vector2(1.2, 1.2) });
    if (quality.tier !== 'low') m.onBeforeCompile = addDetail;
    return m;
  });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x5c4a36, roughness: 0.13, metalness: 1, envMapIntensity: 1.2 });
  const rifle = buildRifle();
  const glintTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,240,215,1)'); g.addColorStop(0.15, 'rgba(255,190,120,.6)'); g.addColorStop(1, 'rgba(255,140,60,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();

  const nav = puppets ? null : new Nav(world);
  const cover = puppets ? [] : world.coverPoints.filter((p) => { const k = nav.nearest(p.x, p.z); return k >= 0 && Math.hypot(nav.cx(k) - p.x, nav.cz(k) - p.z) < 2.5; })
    .map((p) => { const k = nav.nearest(p.x, p.z); return { x: nav.isFree(p.x, p.z) ? p.x : nav.cx(k), z: nav.isFree(p.x, p.z) ? p.z : nav.cz(k), user: null }; });

  let serial = 0, frame = 0, lastSpawn = -1, squadId = 0, clock = 0, pathBudget = 0;
  const eye = new V3(), pvel = new V3(); let pAlive = true;
  const list = [], pool = [], dead = [];
  const shotFrom = new V3(), shotTo = new V3(), dirT = new V3();

  // =====================================================================
  class Enemy {
    constructor(i) {
      const root = this.root = new THREE.Group(); root.name = 'enemy'; root.visible = false;
      const model = SkeletonUtils.clone(gltf.scene); root.add(model);
      const find = {}; model.traverse((o) => {
        if (o.isBone) find[o.name.replace(/^mixamorig:?/, '')] = o;
        if (o.isSkinnedMesh) {
          o.castShadow = true; o.receiveShadow = true;
          const visor = /visor/i.test(o.name + (o.material && o.material.name)); o.material = visor ? visorMat : bodyMats[i % 3];
          if (!visor) this.mesh = o; else o.castShadow = false;
          o.boundingSphere = new THREE.Sphere(new V3(0, 0, 90), 260); // centimetres, generous for ragdolls
        }
      });
      this.b = NAMES.map((n) => find[n]);
      this.wq = NAMES.map(() => new Q4()); this.wp = NAMES.map(() => new V3());
      this.clipQ = NAMES.map((_, k) => this.b[k].quaternion.clone()); this.clipHip = this.b[0].position.clone();
      this.baseQ = new Q4();
      // static finger curl
      ['Left', 'Right'].forEach((s, k) => {
        for (const [f, a] of [['Index', k ? 0.55 : 0.75], ['Middle', 0.95], ['Ring', 1], ['Pinky', 1]]) for (let j = 1; j < 4; j++)
          find[s + 'Hand' + f + j]?.quaternion.setFromAxisAngle(bind.curl[k], a * (j === 1 ? 0.85 : 1));
        for (let j = 1; j < 3; j++) find[s + 'HandThumb' + j]?.quaternion.setFromAxisAngle(bind.curl[k], 0.55);
      });
      this.mixer = new THREE.AnimationMixer(model);
      this.act = {}; for (const n of ['Idle', 'Walk', 'Run']) { const a = this.act[n] = this.mixer.clipAction(gltf.animations.find((c) => c.name === n)); a.play(); a.setEffectiveWeight(n === 'Idle' ? 1 : 0); }
      this.gun = new THREE.Mesh(rifle.g, rifle.mat); this.gun.castShadow = true; this.gun.receiveShadow = true;
      this.gun.visible = false; scene.add(root, this.gun);
      this.glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      this.glint.visible = false; this.glint.position.set(0, 0.151, -0.11); this.gun.add(this.glint);
      this.pos = new V3(); this.vel = new V3(); this.want = new V3(); this.aimDir = new V3(0, 0, -1); this.gunQ = new Q4(); this.gunP = new V3();
      this.path = []; this.losEye = new V3(); this.state = 'pool'; this.busy = false; this.alive = false;
      this.rp = RP.map(() => new V3()); this.ro = RP.map(() => new V3());
      this.rest = new Float32Array(LINKS.length); this.dq = NAMES.map(() => new Q4()); this.dp = NAMES.map(() => new V3());
      this.near = []; this.gv = new V3(); this.gw = new V3(); this.flinchAxis = new V3(1, 0, 0);
    }
    start(x, z, yaw, diff, squad, idx) {
      this.id = ++serial; this.alive = this.busy = true; this.health = HP; this.squad = squad; this.idx = idx; this.diff = diff;
      this.pos.set(x, world.heightAt(x, z), z); this.vel.set(0, 0, 0); this.want.set(0, 0, 0);
      this.legYaw = this.aimYaw = yaw; this.legDir = 1; this.back = this.turning = false; this.strafe = 0; this.dist = 50; this.holdT = 1; this.maxBursts = 2; this.aimPitch = 0; this.aim = 0; this.crouch = 0; this.wantCrouch = 0; this.wantAim = 0;
      this.flinch = 0; this.kick = 0; this.mag = MAG; this.reload = 0; this.telegraph = 0; this.burst = 0; this.shotT = 0; this.cool = rnd(0.4, 1.5);
      this.path.length = 0; this.wp0 = 0; this.anchorX = this.anchorZ = 1e9; this.anchorT = 0; this.stuckT = 0; this.stuckN = 0; this.progress = 1e9; this.canSee = false; this.seen = 0; this.unseen = 0; this.losT = rnd(0, 0.2);
      this.age = 0; this.stateT = 0; this.bursts = 0; this.goalCover = null; this.lastSeen = eye.clone(); this.strafeT = 0; this.stepPhase = 0; this.deadT = 0; this.slide = 0;
      this.state = 'idle'; this.stateT = idx * 0.25; this.phase = Math.random() * 6; this.runSpeed = rnd(4.0, 4.6) + diff * 0.5;
      this.root.visible = this.gun.visible = true; this.glint.visible = false; this.root.scale.setScalar(1);
      this.mesh.material = bodyMats[(squad + (idx === 0 ? 2 : 0)) % 3];
      this.gun.scale.setScalar(1);
      this.mixer.setTime(Math.random() * 2);
      for (let i = 0; i < NB; i++) this.clipQ[i].copy(this.b[i].quaternion); this.clipHip.copy(this.b[0].position);
      this.pose(0);
    }
    // ------------------------------------------------------------- posing
    fk(i) {
      const p = PARENT[i], b = this.b[i], pq = p < 0 ? this.baseQ : this.wq[p];
      this.wq[i].multiplyQuaternions(pq, b.quaternion);
      this.wp[i].copy(b.position).multiplyScalar(S).applyQuaternion(pq).add(p < 0 ? this.root.position : this.wp[p]);
    }
    /** Give bone i the world orientation q. */
    setW(i, q) {
      const p = PARENT[i];
      this.wq[i].copy(q);
      this.b[i].quaternion.copy(p < 0 ? this.baseQ : this.wq[p]).invert().multiply(q);
    }
    ik(a, m, e, target, pole) { // two bone IK, writes world orientations of a and m, position of m and e
      const A = this.wp[a], l1 = bind.len[a], l2 = bind.len[m];
      v1.subVectors(target, A); let d = v1.length(); v1.divideScalar(d || 1); d = clamp(d, 0.12, (l1 + l2) * 0.998);
      v2.copy(pole).addScaledVector(v1, -pole.dot(v1)).normalize();
      const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
      v3.copy(v1).multiplyScalar(x).addScaledVector(v2, h);           // a -> joint
      v4.copy(v1).multiplyScalar(d).sub(v3).normalize();              // joint -> end
      v5.crossVectors(v2, v1);                                        // hinge
      this.wp[m].copy(A).add(v3); this.wp[e].copy(A).addScaledVector(v1, d);
      this.setW(a, basisQ(v3.normalize(), v5, q1).multiply(bind.C[a]));
      this.setW(m, basisQ(v4, v5, q1).multiply(bind.C[m]));
    }
    pose(dt) {
      const b = this.b, wq = this.wq, wp = this.wp;
      // animation blend
      const sp = Math.hypot(this.vel.x, this.vel.z);
      const run = smooth((sp - 2.1) / 1.4), walk = smooth(sp / 0.7) * (1 - run), idle = 1 - smooth(sp / 0.7);
      this.act.Idle.setEffectiveWeight(idle); this.act.Walk.setEffectiveWeight(walk); this.act.Run.setEffectiveWeight(run);
      this.act.Walk.setEffectiveTimeScale(clamp(sp / WALK_SPEED, 0.5, 1.8) * this.legDir); this.act.Run.setEffectiveTimeScale(clamp(sp / RUN_SPEED, 0.6, 1.3) * this.legDir);
      this.act.Idle.setEffectiveTimeScale(0.6);
      for (let i = 0; i < NB; i++) b[i].quaternion.copy(this.clipQ[i]); b[0].position.copy(this.clipHip);
      this.mixer.update(dt);
      for (let i = 0; i < NB; i++) this.clipQ[i].copy(b[i].quaternion); this.clipHip.copy(b[0].position);

      const seat = this.rider; // avatars.js: on a bike, see rider() in cars.js
      if (seat) {
        this.root.quaternion.copy(seat.q); this.baseQ.copy(seat.q).multiply(bind.base);
        this.root.position.copy(seat.hips).sub(v6.copy(b[0].position).multiplyScalar(S).applyQuaternion(this.baseQ));
      } else { this.root.position.copy(this.pos); this.root.rotation.set(0, this.legYaw, 0); this.baseQ.setFromAxisAngle(UP, this.legYaw).multiply(bind.base); }
      for (let i = 0; i <= HEAD; i++) this.fk(i);
      for (let i = LUP; i < NB; i++) this.fk(i);

      // crouch: drop the hips and keep the feet where the clip put them
      const cr = smooth(this.crouch);
      if (cr > 0.001) {
        const ff = this.fwd || (this.fwd = new V3()); ff.set(-Math.sin(this.legYaw), 0, -Math.cos(this.legYaw));
        const lf = this.lf || (this.lf = new V3()), rf = this.rf || (this.rf = new V3()), lq = this.lq || (this.lq = new Q4()), rq = this.rq || (this.rq = new Q4());
        lf.copy(wp[LFOOT]).addScaledVector(ff, 0.14 * cr); rf.copy(wp[RFOOT]).addScaledVector(ff, -0.2 * cr); rf.y += 0.05 * cr; lq.copy(wq[LFOOT]); rq.copy(wq[RFOOT]);
        rq.premultiply(q2.setFromAxisAngle(v6.crossVectors(ff, UP), -0.45 * cr));
        b[0].position.z -= 40 * cr;
        this.fk(HIPS); for (let i = SP0; i <= HEAD; i++) this.fk(i); this.fk(LUP); this.fk(RUP);
        v6.set(-ff.z, 0, ff.x).multiplyScalar(0.28);
        const pole = this.pole || (this.pole = new V3());
        this.ik(LUP, LLEG, LFOOT, lf, pole.copy(ff).sub(v6)); this.ik(RUP, RLEG, RFOOT, rf, pole.copy(ff).add(v6.set(-ff.z, 0, ff.x).multiplyScalar(0.28)));
        this.setW(LFOOT, lq); this.setW(RFOOT, rq); this.fk(LTOE); this.fk(RTOE);
      }
      if (seat) this.straddle(seat);
      // torso twist towards the target, bladed stance, plus recoil and flinch
      const aim = smooth(this.aim);
      const f = this.aimDir; f.set(-Math.sin(this.aimYaw) * Math.cos(this.aimPitch), Math.sin(this.aimPitch), -Math.cos(this.aimYaw) * Math.cos(this.aimPitch));
      const right = this.right || (this.right = new V3()); right.crossVectors(f, UP).normalize();
      const cl = this.climb ? smooth(this.climb.w) : 0; // avatars.js: on a ladder
      const twist = (clamp(wrap(this.aimYaw - this.legYaw), -1.5, 1.5) - 0.42 * aim - 0.12) * (1 - cl);
      const lean = (this.aimPitch * 0.8 - 0.1 * aim) * (1 - cl) - 0.16 * cr + this.kick * 0.05 - 0.08 * cl - (seat ? (seat.driver ? 0.62 : 0.12) : 0);
      const fl = this.flinch * this.flinch;
      for (let i = SP0; i <= SP2; i++) {
        this.fk(i); q2.copy(wq[i]);
        q2.premultiply(q3.setFromAxisAngle(right, lean / 3)).premultiply(q3.setFromAxisAngle(UP, twist / 3));
        if (fl > 0.001) q2.premultiply(q3.setFromAxisAngle(this.flinchAxis, fl * 0.2));
        this.setW(i, q2);
        // later segments inherit the rotation through their parent, so only a third is added per bone
      }
      this.fk(NECK); this.fk(HEAD);
      lookQ(f, -0.14 * aim, q2).multiply(bind.headBind);
      q3.copy(wq[HEAD]).slerp(q2, 0.35 + 0.6 * aim);
      if (fl > 0.001) q3.premultiply(q1.setFromAxisAngle(this.flinchAxis, fl * 0.35));
      this.setW(HEAD, q3);
      this.fk(LSH); this.fk(RSH); 
      // right shoulder forward/up a little when shouldering the rifle
      this.fk(LARM); this.fk(RARM);

      // rifle: low ready <-> shouldered
      const bob = Math.sin(this.act.Run.time / 0.7 * PI * 4) * run + Math.sin(this.act.Walk.time / 1.0333 * PI * 4) * walk * 0.4;
      lookQ(f, 0, q1);
      q2.copy(q1).multiply(q3.setFromAxisAngle(v6.set(0, 1, 0), 0.75)).multiply(q3.setFromAxisAngle(v6.set(1, 0, 0), -0.5 + bob * 0.05));
      q2.multiply(q3.setFromAxisAngle(v6.set(0, 0, 1), 0.25));
      const rl = this.reload > 0 ? smooth(Math.min(this.reload, 2.2 - this.reload) / 0.35) : 0;
      this.gunQ.copy(q2).slerp(q1, aim);
      if (rl) this.gunQ.multiply(q3.setFromAxisAngle(v6.set(0, 0, 1), -0.35 * rl)).multiply(q3.setFromAxisAngle(v6.set(1, 0, 0), 0.3 * rl));
      if (this.turn) this.gunQ.multiply(this.turn); // avatars.js: another way to hold it
      // butt position in the shoulder pocket
      const butt = v5.copy(wp[RARM]).addScaledVector(right, lerp(-0.02, -0.055, aim)).addScaledVector(f, lerp(0.17, 0.13, aim) - this.kick * 0.035);
      butt.y += lerp(-0.13 + bob * 0.012, 0.035, aim);
      if (this.shift) butt.addScaledVector(right, this.shift.x).addScaledVector(UP, this.shift.y).addScaledVector(f, this.shift.z);
      this.gunP.copy(this.butt || BUTT).applyQuaternion(this.gunQ).negate().add(butt);
      if (cl > 0) this.sling(cl); else if (seat?.driver) this.sling(1, 0.55);
      this.gun.position.copy(this.gunP); this.gun.quaternion.copy(this.gunQ);

      // hands
      const hr = this.hr || (this.hr = new V3()), hl = this.hl || (this.hl = new V3()), pole = this.pole || (this.pole = new V3());
      const hqr = this.hqr || (this.hqr = new Q4()), hql = this.hql || (this.hql = new Q4()), d = this.hd || (this.hd = new V3()), p = this.hp || (this.hp = new V3());
      d.set(-0.1, -0.35, -0.93).normalize(); p.set(-1, 0, 0.1);                          // right: fingers forward, palm left
      hr.copy(GRIP_R).addScaledVector(d, -0.085).addScaledVector(p, -0.035).applyQuaternion(this.gunQ).add(this.gunP);
      basisQ(d, p.addScaledVector(d, -p.dot(d)).normalize(), hqr).premultiply(this.gunQ).multiply(bind.C[RHAND]);
      d.set(0.45, 0.12, -0.88).normalize(); p.set(0.25, 1, 0);                            // left: palm up under the handguard
      p.addScaledVector(d, -p.dot(d)).normalize();
      hl.copy(this.gripL || GRIP_L);
      if (rl) { const g = Math.sin(clamp((2.2 - this.reload) / 2.2, 0, 1) * PI); hl.lerp(v6.copy(MAG_POS).add(v7.set(-0.03, -0.24 * g * g, 0.12 * g)), rl); }
      hl.addScaledVector(d, -0.09).addScaledVector(p, -0.045).applyQuaternion(this.gunQ).add(this.gunP);
      basisQ(d, p, hql).premultiply(this.gunQ).multiply(bind.C[LHAND]);
      if (cl > 0) this.hang(cl, hr, hl, hqr, hql);
      const bars = seat?.driver; if (bars) this.steer(seat, hr, hl, hqr, hql);
      if (bars) pole.copy(right).addScaledVector(UP, 0.25).addScaledVector(f, -0.3); else pole.set(0, -1, 0).addScaledVector(right, 0.75).addScaledVector(f, -0.25); this.ik(RARM, RFORE, RHAND, hr, pole);
      if (bars) pole.copy(right).negate().addScaledVector(UP, 0.25).addScaledVector(f, -0.3); else pole.set(0, -1, 0).addScaledVector(right, -0.45).addScaledVector(f, -0.05); this.ik(LARM, LFORE, LHAND, hl, pole);
      this.setW(RHAND, hqr); this.setW(LHAND, hql);
    }
    /** On a bike: knees round the tank, feet on the pegs. */
    straddle(seat) {
      const f = this.cf || (this.cf = new V3()), side = this.cs || (this.cs = new V3()), pole = this.pole || (this.pole = new V3()), fq = this.fq || (this.fq = new Q4());
      f.set(0, 0, -1).applyQuaternion(seat.q); side.set(1, 0, 0).applyQuaternion(seat.q);
      for (const i of [0, 1]) {
        const F = i ? RFOOT : LFOOT; fq.copy(this.wq[F]); pole.copy(f).addScaledVector(UP, 0.35).addScaledVector(side, i ? 0.3 : -0.3);
        this.ik(i ? RUP : LUP, i ? RLEG : LLEG, F, seat.feet[i], pole); this.setW(F, fq); this.fk(i ? RTOE : LTOE);
      }
    }
    /** Both hands round the grips. */
    steer(seat, hr, hl, hqr, hql) {
      const d = this.hd, p = this.hp, f = this.cf, side = this.cs, up = v7.crossVectors(side, f);
      for (const i of [0, 1]) {
        d.copy(f).multiplyScalar(0.9).addScaledVector(up, 0.1).addScaledVector(side, i ? -0.18 : 0.18).normalize(); p.copy(up).negate().addScaledVector(f, 0.35); p.addScaledVector(d, -p.dot(d)).normalize();
        (i ? hr : hl).copy(seat.hands[i]).addScaledVector(d, -0.085).addScaledVector(p, -0.03); basisQ(d, p, i ? hqr : hql).multiply(bind.C[i ? RHAND : LHAND]);
      }
    }
    /** On a ladder, or behind the handlebar and leaning forward: the weapon goes on the back, barrel up. */
    sling(k, bow = 0) {
      const f = this.cf || (this.cf = new V3()), side = this.cs || (this.cs = new V3()), up = this.cu || (this.cu = new V3());
      f.set(-Math.sin(this.legYaw), 0, -Math.cos(this.legYaw)); side.set(-f.z, 0, f.x);
      up.set(0, 0.93, 0).addScaledVector(side, 0.36).addScaledVector(f, bow).normalize(); if (bow) f.addScaledVector(up, -f.dot(up)).normalize(); bz.copy(up).negate(); v7.crossVectors(bz, f).normalize();
      this.gunQ.slerp(q2.setFromRotationMatrix(m1.makeBasis(f, v7, bz)), k);
      v6.copy(this.wp[SP2]).addScaledVector(f, -0.2).addScaledVector(up, -0.22); this.gunP.lerp(v6, k);
    }
    /** Hands and feet on the rungs, moving two rungs at a time: left hand with right foot. */
    hang(k, hr, hl, hqr, hql) {
      const { l, y } = this.climb, f = this.cf, side = this.cs, wp = this.wp, pole = this.pole, t = v6, h = y - l.y0;
      const rung = (base, o) => { const v = (h + base) / 0.6 - o, n = Math.floor(v); return l.y0 + 0.6 * (n + smooth((v - n - 0.55) / 0.45) + o); };
      const away = (base, o) => { const v = (h + base) / 0.6 - o, q = v - Math.floor(v); return q > 0.55 ? Math.sin((q - 0.55) / 0.45 * PI) : 0; }; // off the rung while it moves up
      const top = l.y1 + 0.9;
      for (let i = 0; i < 2; i++) {
        const o = i * 0.5, s = i ? 1 : -1, ho = 0.5 - o; // i = 0: left
        const hand = i ? hr : hl, hq = i ? hqr : hql;
        t.set(l.x, Math.min(rung(1.66, o), top) - 0.07, l.z).addScaledVector(side, s * 0.17).addScaledVector(f, -0.05 - 0.09 * away(1.66, o)); hand.lerp(t, k);
        v7.set(0, 1, 0).addScaledVector(f, 0.35).addScaledVector(side, -s * 0.12).normalize(); pole.copy(f);
        hq.slerp(basisQ(v7, pole, q2).multiply(bind.C[i ? RHAND : LHAND]), k);
        // feet: the ball of the foot on the rung
        const U = i ? RUP : LUP, L = i ? RLEG : LLEG, F = i ? RFOOT : LFOOT, fy = Math.max(rung(0.42, ho) + 0.09, y + 0.07);
        t.set(l.x, fy, l.z).addScaledVector(side, s * 0.12).addScaledVector(f, -0.13 - 0.1 * away(0.42, ho)); t.sub(wp[F]).multiplyScalar(k).add(wp[F]);
        const fq = this.fq || (this.fq = new Q4()); fq.copy(this.wq[F]); pole.copy(f).addScaledVector(side, s * 0.45); this.hf = (this.hf || new V3()).copy(t);
        this.ik(U, L, F, this.hf, pole); this.setW(F, fq); this.fk(i ? RTOE : LTOE);
      }
    }
    muzzle(out) { return out.copy(MUZZLE).applyQuaternion(this.gunQ).add(this.gunP); }

    // ------------------------------------------------------------- AI
    go(x, z, run) {
      if (pathBudget <= 0) return false; pathBudget--;
      if (!nav.path(this.pos.x, this.pos.z, x, z, this.path)) { this.path.length = 0; return false; }
      this.wp0 = 0; this.running = run; this.state = 'move'; this.stateT = 0; this.progress = 1e9; this.stuckT = 0; return true;
    }
    freeCover() { if (this.goalCover) { this.goalCover.user = null; this.goalCover = null; } }
    pickGoal(away) {
      this.freeCover();
      const px = eye.x, pz = eye.z, pref = Math.max(9, 24 - this.age * 0.22 - this.diff * 5), eh = v6;
      let best = null, bs = 1e9;
      for (const c of cover) {
        if (c.user) continue;
        const dp = Math.hypot(c.x - px, c.z - pz), de = Math.hypot(c.x - this.pos.x, c.z - this.pos.z);
        if (dp < 6 || de < 2 || de > 45) continue;
        let s = Math.abs(dp - pref) * 1.3 + de * 0.55 + Math.random() * 8;
        if (s > bs) continue;
        eh.set(c.x, world.heightAt(c.x, c.z) + 0.8, c.z); if (world.lineOfSight(eh, eye)) s += 9;
        eh.y += 0.8; if (!world.lineOfSight(eh, eye)) s += 5;
        if (s < bs) { bs = s; best = c; }
      }
      if (best && !away && Math.random() < 0.85) { if (this.go(best.x, best.z, true)) { this.goalCover = best; best.user = this; return true; } return false; }
      // open ground around the player, preferring positions with a view
      let gx = 0, gz = 0; bs = 1e9;
      const base = Math.atan2(this.pos.x - px, this.pos.z - pz);
      for (let i = 0; i < 10; i++) {
        const a = base + rnd(-1.1, 1.1), r = pref * rnd(0.7, 1.15), x = px + Math.sin(a) * r, z = pz + Math.cos(a) * r;
        if (!nav.isFree(x, z)) continue;
        eh.set(x, world.heightAt(x, z) + 1.6, z);
        const s = Math.hypot(x - this.pos.x, z - this.pos.z) * 0.5 + (world.lineOfSight(eh, eye) ? 0 : 14) + Math.random() * 6;
        if (s < bs) { bs = s; gx = x; gz = z; }
      }
      if (bs < 1e8) return this.go(gx, gz, true);
      return this.go(px + rnd(-6, 6), pz + rnd(-6, 6), true);
    }
    think(dt) {
      this.age += dt; this.stateT += dt;
      const dx = eye.x - this.pos.x, dz = eye.z - this.pos.z, dist = Math.hypot(dx, dz);
      this.dist = dist;
      if ((this.losT -= dt) <= 0) {
        this.losT = 0.16 + Math.random() * 0.06;
        this.losEye.copy(this.pos); this.losEye.y += 1.62 - 0.38 * this.crouch;
        this.canSee = pAlive && dist < 90 && world.lineOfSight(this.losEye, eye);
      }
      if (this.canSee) { this.seen += dt; this.unseen = 0; this.lastSeen.copy(eye); } else { this.seen = Math.max(0, this.seen - dt * 2); this.unseen += dt; }
      this.want.set(0, 0, 0); this.wantCrouch = 0; this.wantAim = this.canSee ? 1 : 0;

      if (this.reload > 0) { this.reload -= dt; if (this.reload <= 0) { this.reload = 0; this.mag = MAG; } }
      switch (this.state) {
        case 'idle': if (this.stateT > 0.2 && this.pickGoal()) break; break;
        case 'move': this.follow(dt); break;
        case 'cover':
          this.wantCrouch = 1; this.wantAim = 0.0;
          if (this.mag < 12 && !this.reload) this.reload = 2.2;
          if (this.stateT > this.holdT && !this.reload) { this.set('engage'); this.bursts = 0; this.maxBursts = 2 + (Math.random() * 2 | 0); this.cool = 0.15; }
          break;
        case 'engage': this.engage(dt); break;
      }
      if (this.state !== 'engage') this.maybeFireOnMove();
      this.shoot(dt);
      if (!pAlive && this.state !== 'move') { this.wantAim = 0; this.telegraph = 0; this.burst = 0; }
      if (this.burst > 0 || this.telegraph > 0) this.wantAim = 1;
      if (this.reload > 0) this.wantAim = Math.min(this.wantAim, 0.35);
      if (this.state === 'move' && this.running && !this.burst && !this.telegraph) this.wantAim = 0;
    }
    set(s) { this.state = s; this.stateT = 0; }
    follow(dt) {
      const P = this.path;
      if (this.wp0 >= P.length) { this.arrive(); return; }
      let dx = P[this.wp0] - this.pos.x, dz = P[this.wp0 + 1] - this.pos.z, d = Math.hypot(dx, dz);
      const last = this.wp0 >= P.length - 2;
      if (d < (last ? 0.3 : 0.55)) { this.wp0 += 2; this.progress = 1e9; if (last) { this.arrive(); return; } return this.follow(dt); }
      // close enough to the player already: fight instead of running into them
      if (this.dist < 6 && this.canSee) { this.freeCover(); this.set('engage'); this.bursts = 0; this.maxBursts = 3; return; }
      // Last resort when wedged between props: hop to a nearby free cell, only while out of the player's sight.
      if (Math.hypot(this.pos.x - this.anchorX, this.pos.z - this.anchorZ) > 1) { this.anchorX = this.pos.x; this.anchorZ = this.pos.z; this.anchorT = 0; }
      else if ((this.anchorT += dt) > 3 && !this.canSee) {
        const r = Math.min(3, this.anchorT - 2.5), k = nav.nearest(this.pos.x + rnd(-r, r), this.pos.z + rnd(-r, r));
        if (k >= 0) { this.pos.x = nav.cx(k); this.pos.z = nav.cz(k); this.pos.y = world.heightAt(this.pos.x, this.pos.z); }
        this.pickGoal(false); return;
      }
      const sp = (this.running ? this.runSpeed : 1.7) * (last ? clamp(d / 1.2, 0.4, 1) : 1);
      this.want.set((dx / d) * sp, 0, (dz / d) * sp);
      if (d < this.progress - 0.15) { this.progress = d; this.stuckT = 0; } else if ((this.stuckT += dt) > 0.9) this.unstick();
    }
    unstick() {
      this.stuckT = 0; this.progress = 1e9; this.stuckN++;
      if (this.stuckN % 3 === 0) { // walk to the centre of the nearest free cell first
        const k = nav.nearest(this.pos.x + rnd(-1.5, 1.5), this.pos.z + rnd(-1.5, 1.5));
        if (k >= 0) { this.path.length = 0; this.path.push(nav.cx(k), nav.cz(k)); this.wp0 = 0; this.freeCover(); return; }
      }
      if (!this.pickGoal(this.stuckN % 2 === 0)) this.set('idle');
    }
    arrive() {
      this.path.length = 0; this.stuckN = 0;
      if (this.goalCover) { this.set('cover'); this.holdT = rnd(0.5, 1.5) * (1.2 - this.diff * 0.5); }
      else { this.set('engage'); this.bursts = 0; this.maxBursts = 2 + (Math.random() * 3 | 0); }
    }
    engage(dt) {
      if (this.unseen > 1.1 && this.stateT > 1.1) { this.pickGoal(this.goalCover && Math.random() < 0.5); return; }
      if (!this.reload && this.mag <= 0) { if (this.goalCover) { this.set('cover'); this.holdT = 0.4; } else this.reload = 2.2; return; }
      if (this.bursts >= this.maxBursts && !this.burst && !this.telegraph) {
        this.bursts = 0;
        if (this.goalCover && Math.random() < 0.55) { this.set('cover'); this.holdT = rnd(0.8, 2) * (1.2 - this.diff * 0.5); return; }
        if (this.pickGoal(Math.random() < 0.4)) return;
      }
      if (this.stateT > 14) { this.pickGoal(true); return; }
      // strafe between bursts
      if ((this.strafeT -= dt) <= 0) {
        this.strafeT = rnd(0.7, 1.7); this.strafe = 0;
        if (Math.random() < 0.65 && this.dist > 1) {
          const s = Math.random() < 0.5 ? -1 : 1, nx = (-(eye.z - this.pos.z) / this.dist) * s, nz = ((eye.x - this.pos.x) / this.dist) * s;
          for (const k of [1, -1]) if (nav.clear(this.pos.x, this.pos.z, this.pos.x + nx * k * 2, this.pos.z + nz * k * 2)) { this.strafe = 1; this.sx = nx * k; this.sz = nz * k; break; }
        }
      }
      if (this.strafe) this.want.set(this.sx * 1.45, 0, this.sz * 1.45);
      if (this.dist < 4.5) { const bx_ = (this.pos.x - eye.x) / (this.dist || 1), bz_ = (this.pos.z - eye.z) / (this.dist || 1); if (nav.isFree(this.pos.x + bx_, this.pos.z + bz_)) this.want.set(bx_ * 1.7, 0, bz_ * 1.7); }
      this.tryBurst(dt);
    }
    maybeFireOnMove() {
      if (this.state === 'move' && this.canSee && this.seen > 1 && this.dist < 30 && !this.burst && !this.telegraph && this.cool <= 0 && this.mag > 6 && Math.random() < 0.012) { this.running = false; this.tryBurst(0); }
      else if (this.state === 'move' && !this.running && !this.burst && !this.telegraph && this.unseen > 0.5) this.running = true;
    }
    tryBurst() {
      if (!this.canSee || this.reload || this.burst || this.telegraph || this.cool > 0 || this.mag <= 0) return;
      let n = 0; for (const e of list) if (e.alive && (e.burst || e.telegraph > 0)) n++;
      if (n >= 1 + Math.round(this.diff * 2)) { this.cool = rnd(0.1, 0.35); return; }
      this.telegraph = lerp(0.62, 0.32, this.diff);
    }
    shoot(dt) {
      this.cool -= dt; this.glint.visible = false;
      if (this.telegraph > 0) {
        this.telegraph -= dt;
        const t = 1 - this.telegraph / 0.6; this.glint.visible = true; this.glint.scale.setScalar((0.1 + 0.3 * t) * (1 + this.dist * 0.035)); this.glint.material.opacity = 0.4 + 0.6 * t;
        if (!pAlive || (!this.canSee && this.unseen > 0.4)) { this.telegraph = 0; return; }
        if (this.telegraph <= 0) { this.telegraph = 0; this.burst = 3 + (Math.random() * (2 + this.diff * 3) | 0); this.shotT = 0; this.first = true; }
      } else if (this.burst > 0) {
        this.shotT -= dt;
        if (this.aim > 0.85 && this.shotT <= 0) {
          this.shotT = 0.115; this.fire(); this.burst--;
          if (this.mag <= 0) this.burst = 0;
          if (!this.burst) { this.bursts++; this.cool = rnd(0.7, 1.5) * (1.25 - this.diff * 0.55); }
        }
      }
    }
    fire() {
      this.mag--; this.kick = 1;
      const from = this.muzzle(shotFrom), to = shotTo.copy(eye), d = from.distanceTo(eye);
      let p = lerp(0.16, 0.34, this.diff) * clamp(1.25 - d / 60, 0.3, 1.1);
      const ps = Math.hypot(pvel.x, pvel.z); if (ps > 2.5) p *= ps > 5 ? 0.5 : 0.7;
      if (this.seen < 0.9) p *= 0.35; if (this.first) p *= 0.4; this.first = false;
      if (Math.hypot(this.vel.x, this.vel.z) > 1) p *= 0.75;
      const clear = world.lineOfSight(from, eye);
      let hit = pAlive && clear && Math.random() < p;
      if (hit) to.y -= 0.12;
      else {
        dirT.subVectors(eye, from).normalize();
        const r = rnd(0.35, 0.7) + d * 0.02, a = Math.random() * 2 * PI;
        v1.crossVectors(dirT, UP).normalize(); v2.crossVectors(v1, dirT);
        to.addScaledVector(v1, Math.cos(a) * r).addScaledVector(v2, Math.sin(a) * r * 0.7);
        dirT.subVectors(to, from).normalize();
        const w = world.raycast(from, dirT, 140);
        if (w) to.copy(w.point); else to.copy(from).addScaledVector(dirT, 140);
      }
      hooks.onFire && hooks.onFire(this, from, to, hit, hit ? Math.round(lerp(6, 11, this.diff) * rnd(0.85, 1.15)) : 0);
    }
    // ------------------------------------------------------------- movement
    move(dt) {
      const w = this.want;
      // separation from squad mates and the player
      for (const o of list) if (o !== this && o.alive) {
        const x = this.pos.x - o.pos.x, z = this.pos.z - o.pos.z, d = Math.hypot(x, z);
        if (d < 1.4) { const k = ((1.4 - d) / 1.4) * 3.2, a = d > 0.01 ? 1 / d : 0; w.x += (a ? x * a : Math.sin(this.id)) * k + z * a * k * 0.4; w.z += (a ? z * a : Math.cos(this.id)) * k - x * a * k * 0.4; }
      }
      if (this.dist < 1.3) { const a = 1 / Math.max(this.dist, 0.05); w.x += (this.pos.x - eye.x) * a * 3; w.z += (this.pos.z - eye.z) * a * 3; }
      if (this.flinch > 0.3) w.multiplyScalar(0.45);
      this.vel.x = damp(this.vel.x, w.x, 8, dt); this.vel.z = damp(this.vel.z, w.z, 8, dt);
      const ox = this.pos.x, oz = this.pos.z, oy = this.pos.y;
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
      const c = world.collide(this.pos, 0.36, 1.75);
      let fy = c.floorY; if (!Number.isFinite(fy)) fy = world.heightAt(this.pos.x, this.pos.z);
      this.pos.y = damp(oy, fy, 14, dt);
      if (dt > 0) { // real velocity after collision, so legs do not run against a wall
        const rx = (this.pos.x - ox) / dt, rz = (this.pos.z - oz) / dt;
        if (Math.hypot(rx, rz) < Math.hypot(this.vel.x, this.vel.z)) { this.vel.x = lerp(this.vel.x, rx, 0.5); this.vel.z = lerp(this.vel.z, rz, 0.5); }
      }
      this.aim = damp(this.aim, this.wantAim, 9, dt); if (this.aim > 0.97 && this.wantAim === 1) this.aim = 1;
      this.crouch = damp(this.crouch, this.wantCrouch, 7, dt); this.kick = damp(this.kick, 0, 16, dt); this.flinch = Math.max(0, this.flinch - dt * 3.2);
      // facing
      const sp = Math.hypot(this.vel.x, this.vel.z), t = this.canSee ? eye : this.lastSeen;
      const ty = Math.atan2(-(t.x - this.pos.x), -(t.z - this.pos.z)), mv = Math.atan2(-this.vel.x, -this.vel.z);
      const look = this.wantAim > 0.5 || sp < 0.4 ? ty : mv;
      this.aimYaw = wrap(this.aimYaw + wrap(look - this.aimYaw) * (1 - Math.exp(-(this.wantAim > 0.5 ? 9 : 7) * dt)));
      const hy = this.wp[SP2].y || this.pos.y + 1.4, ep = this.wantAim > 0.5 ? Math.atan2(eye.y - 0.12 - hy, Math.max(this.dist, 1)) : 0;
      this.aimPitch = damp(this.aimPitch, clamp(ep, -0.9, 0.9), 8, dt);
      let ly = this.legYaw; this.legDir = 1;
      if (sp > 0.35) {
        const rel = wrap(mv - this.aimYaw), back = this.back ? Math.abs(rel) > 1.4 : Math.abs(rel) > 1.85;
        this.back = back; if (back) { this.legDir = -1; ly = mv + PI; } else ly = mv;
        ly = this.aimYaw + clamp(wrap(ly - this.aimYaw), -1.25, 1.25);
      } else if (Math.abs(wrap(this.aimYaw - 0.3 - this.legYaw)) > 0.55 || this.turning) {
        ly = this.aimYaw - 0.3; this.turning = Math.abs(wrap(ly - this.legYaw)) > 0.08;
      }
      this.legYaw = wrap(this.legYaw + wrap(ly - this.legYaw) * (1 - Math.exp(-9 * dt)));
      if (hooks.onStep && sp > 0.8) { this.stepPhase += (sp * dt) / (sp > 2.5 ? 1.5 : 0.8); if (this.stepPhase > 1) { this.stepPhase -= 1; hooks.onStep(this); } }
    }
    // ------------------------------------------------------------- death
    die(dir, part) {
      this.alive = false; this.freeCover(); this.state = 'dead'; this.deadT = 0; this.asleep = false; this.acc = 0; this.glint.visible = false; this.telegraph = this.burst = 0;
      for (let i = 0; i < NB; i++) { this.dq[i].copy(this.wq[i]); this.dp[i].copy(this.wp[i]); }
      const k = 1 / 60;
      const jx = dir ? dir.x : -this.aimDir.x, jz = dir ? dir.z : -this.aimDir.z, top = part === 'head' ? 1.5 : 1;
      for (let i = 0; i < RP.length; i++) {
        const p = this.rp[i].copy(this.wp[RP[i]]); if (i === 2) p.y += 0.08;
        const upper = i < 5 ? 1 : i < 9 ? 0.8 : 0.1, w = i === 2 ? top * 1.3 : upper;
        const imp = 2.1 * w;
        this.ro[i].set(p.x - (this.vel.x * 0.8 + jx * imp + rnd(-0.25, 0.25)) * k, p.y - (0.35 * upper + rnd(-0.1, 0.1)) * k, p.z - (this.vel.z * 0.8 + jz * imp + rnd(-0.25, 0.25)) * k);
      }
      if (part === 'limb') { const s = Math.random() < 0.5 ? 11 : 12; this.ro[s].x += jx * 0.03; this.ro[s].z += jz * 0.03; }
      for (let i = 0; i < LINKS.length; i++) this.rest[i] = this.rp[LINKS[i][0]].distanceTo(this.rp[LINKS[i][1]]);
      this.B0 = (this.B0 || new Q4()); this.torsoQ(this.B0); this.B0.invert(); this.hipOff = (this.hipOff || new V3()).subVectors(this.wp[HIPS], this.rp[0]);
      this.near.length = 0;
      for (const c of world.colliders) if (c.minX < this.pos.x + 3 && c.maxX > this.pos.x - 3 && c.minZ < this.pos.z + 3 && c.maxZ > this.pos.z - 3) this.near.push(c);
      this.gv.set(this.vel.x * 0.5 + jx * 0.8 + rnd(-0.5, 0.5), 1.2, this.vel.z * 0.5 + jz * 0.8 + rnd(-0.5, 0.5)); this.gw.set(rnd(-2, 2), rnd(-3, 3), rnd(-3, 3)); this.gunDone = false;
    }
    torsoQ(out) {
      v1.addVectors(this.rp[3], this.rp[4]).multiplyScalar(0.5).sub(v2.addVectors(this.rp[9], this.rp[10]).multiplyScalar(0.5)).normalize();
      v3.subVectors(this.rp[4], this.rp[3]);
      return basisQ(v1, v3, out);
    }
    floorAt(x, z, y) { // highest support below y
      let f = world.heightAt(x, z);
      for (const c of this.near) if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && c.maxY > f && c.maxY < y + 0.25) f = c.maxY;
      return f;
    }
    ragStep() {
      const P = this.rp, O = this.ro, h = 1 / 60, t = this.deadT;
      const drag = t < 1.2 ? 0.992 : 0.95;
      for (let i = 0; i < P.length; i++) {
        const p = P[i], o = O[i];
        const vx = clamp((p.x - o.x) * drag, -0.2, 0.2), vy = clamp((p.y - o.y) * drag, -0.2, 0.2), vz = clamp((p.z - o.z) * drag, -0.2, 0.2);
        o.copy(p); p.x += vx; p.y += vy - 9.81 * h * h; p.z += vz;
      }
      const sep = (a, b, d, min) => {
        const p = P[a], q = P[b], dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
        if (min && l >= d) return;
        const k = (l - d) / l / (RM[a] + RM[b]), ka = k * RM[a], kb = k * RM[b];
        p.x += dx * ka; p.y += dy * ka; p.z += dz * ka; q.x -= dx * kb; q.y -= dy * kb; q.z -= dz * kb;
      };
      for (let it = 0; it < 8; it++) {
        for (let i = 0; i < LINKS.length; i++) sep(LINKS[i][0], LINKS[i][1], this.rest[i], false);
        for (const m of MINS) sep(m[0], m[1], m[2], true);
        // knees only bend forward, elbows only backward
        v1.subVectors(P[4], P[3]); v2.subVectors(P[1], P[0]); v3.crossVectors(v2, v1).normalize(); // torso forward
        for (let s = 0; s < 2; s++) {
          const H = P[9 + s], K = P[11 + s], F = P[13 + s], A = P[3 + s], E = P[5 + s], W = P[7 + s];
          let k = (K.x - (H.x + F.x) / 2) * v3.x + (K.y - (H.y + F.y) / 2) * v3.y + (K.z - (H.z + F.z) / 2) * v3.z;
          if (k < 0.02) { k = (0.02 - k) * 0.35; K.addScaledVector(v3, k); F.addScaledVector(v3, -k * 0.5); H.addScaledVector(v3, -k * 0.5); }
          k = (E.x - (A.x + W.x) / 2) * v3.x + (E.y - (A.y + W.y) / 2) * v3.y + (E.z - (A.z + W.z) / 2) * v3.z;
          if (k > 0) { E.addScaledVector(v3, -k * 0.3); W.addScaledVector(v3, k * 0.3); }
        }
        for (let i = 0; i < P.length; i++) this.contact(P[i], O[i], RR[i]);
      }
    }
    contact(p, o, r) {
      for (const c of this.near) {
        const x0 = c.minX - r, x1 = c.maxX + r, z0 = c.minZ - r, z1 = c.maxZ + r, y0 = c.minY - r, y1 = c.maxY + r;
        if (p.x <= x0 || p.x >= x1 || p.z <= z0 || p.z >= z1 || p.y <= y0 || p.y >= y1) continue;
        const a = p.x - x0, b = x1 - p.x, d = p.z - z0, e = z1 - p.z, u = y1 - p.y, m = Math.min(a, b, d, e, u);
        if (m === u) { p.y = y1; o.x += (p.x - o.x) * 0.35; o.z += (p.z - o.z) * 0.35; } else if (m === a) p.x = x0; else if (m === b) p.x = x1; else if (m === d) p.z = z0; else p.z = z1;
      }
      const f = world.heightAt(p.x, p.z) + r;
      if (p.y < f) { p.y = f; o.x += (p.x - o.x) * 0.3; o.z += (p.z - o.z) * 0.3; o.y = p.y; }
    }
    /** Follow the child particle: rotate the death pose by the torso delta, then by the limb's own swing. */
    limb(i, a, c, childBone, R) {
      v1.subVectors(this.dp[childBone], this.dp[i]).applyQuaternion(R).normalize(); v2.subVectors(this.rp[c], this.rp[a]).normalize();
      q3.setFromUnitVectors(v1, v2).multiply(R).multiply(this.dq[i]); this.setW(i, q3);
    }
    ragPose() {
      const R = this.R || (this.R = new Q4()); this.torsoQ(R).multiply(this.B0);
      v1.copy(this.hipOff).applyQuaternion(R).add(this.rp[0]).sub(this.root.position).applyQuaternion(q2.copy(this.baseQ).invert()).multiplyScalar(1 / S);
      this.b[0].position.copy(v1);
      for (let i = 0; i <= SP2; i++) { q2.multiplyQuaternions(R, this.dq[i]); this.setW(i, q2); }
      this.fk(NECK); v1.subVectors(this.dp[HEAD], this.dp[SP2]).setY(v1.y + 0.08).applyQuaternion(R).normalize(); v2.subVectors(this.rp[2], this.rp[1]).normalize();
      q1.setFromUnitVectors(v1, v2).multiply(R); this.setW(NECK, q2.multiplyQuaternions(q1, this.dq[NECK])); this.setW(HEAD, q2.multiplyQuaternions(q1, this.dq[HEAD]));
      q2.multiplyQuaternions(R, this.dq[LSH]); this.setW(LSH, q2); q2.multiplyQuaternions(R, this.dq[RSH]); this.setW(RSH, q2);
      this.limb(LARM, 3, 5, LFORE, R); this.limb(LFORE, 5, 7, LHAND, R); this.limb(RARM, 4, 6, RFORE, R); this.limb(RFORE, 6, 8, RHAND, R);
      this.limb(LUP, 9, 11, LLEG, R); this.limb(LLEG, 11, 13, LFOOT, R); this.limb(RUP, 10, 12, RLEG, R); this.limb(RLEG, 12, 14, RFOOT, R);
      // hands and feet keep their relation to the limb (feet relax)
      for (const [f, l] of FEET) { q2.copy(this.dq[l]).invert().multiply(this.dq[f]); q3.multiplyQuaternions(this.wq[l], q2); this.setW(f, q3); }
    }
    updateDead(dt) {
      this.deadT += dt;
      if (!this.asleep) {
        this.acc += dt; let n = 0;
        while (this.acc >= 1 / 60 && n++ < 4) { this.acc -= 1 / 60; this.ragStep(); }
        this.ragPose();
        if (this.deadT > 4) this.asleep = true;
      }
      if (!this.gunDone) { // dropped rifle: tumble, then lie on its side
        const g = this.gun; this.gv.y -= 9.81 * dt; g.position.addScaledVector(this.gv, dt);
        q1.set(this.gw.x * dt * 0.5, this.gw.y * dt * 0.5, this.gw.z * dt * 0.5, 0).multiply(g.quaternion);
        g.quaternion.set(g.quaternion.x + q1.x, g.quaternion.y + q1.y, g.quaternion.z + q1.z, g.quaternion.w + q1.w).normalize();
        const f = this.floorAt(g.position.x, g.position.z, g.position.y) + 0.035;
        if (g.position.y < f + 0.12) {
          v1.set(0, 0, -1).applyQuaternion(g.quaternion); q2.setFromAxisAngle(UP, Math.atan2(-v1.x, -v1.z)).multiply(q3.setFromAxisAngle(v6.set(0, 0, 1), PI / 2 - 0.08));
          g.quaternion.slerp(q2, 1 - Math.exp(-14 * dt)); this.gw.multiplyScalar(Math.exp(-10 * dt));
        }
        if (g.position.y < f) { g.position.y = f; this.gv.y = Math.abs(this.gv.y) > 1 ? -this.gv.y * 0.25 : 0; this.gv.x *= Math.exp(-9 * dt); this.gv.z *= Math.exp(-9 * dt); }
        if (this.deadT > 3) this.gunDone = true;
      }
      const life = dead.length > 4 ? 6 : 14;
      if (this.deadT > life || this.slide > 0) { // sink away
        this.slide += dt; const y = this.slide * 0.22; this.root.position.y = this.pos.y - y; this.gun.position.y -= dt * 0.22;
        if (this.slide > 2.6) this.release();
      }
    }
    release() {
      this.busy = this.alive = false; this.state = 'pool'; this.freeCover(); this.root.visible = this.gun.visible = false; this.glint.visible = false;
      let i = dead.indexOf(this); if (i >= 0) dead.splice(i, 1); i = list.indexOf(this); if (i >= 0) list.splice(i, 1);
    }
    update(dt) {
      if (!this.alive) { this.updateDead(dt); return; }
      this.think(dt); this.move(dt); this.pose(dt);
    }
  }
  const FEET = [[LHAND, LFORE], [RHAND, RFORE], [LFOOT, LLEG], [RFOOT, RLEG]];

  for (let i = 0; i < POOL; i++) pool.push(new Enemy(i));

  const hitOut = { enemy: null, point: new V3(), normal: new V3(), distance: 0, part: 'body' };
  const capA = new V3(), capB = new V3();
  const api = {
    list, cap, nav, pool,
    get alive() { let n = 0; for (const e of list) if (e.alive) n++; return n; },
    /** Spawns up to `count` soldiers near one spawn point, returns how many were placed. */
    spawnSquad(count, { difficulty = 0, awayFrom = eye } = {}) {
      count = Math.min(count, cap - api.alive); if (count <= 0) return 0;
      let best = 0, bs = -1e9;
      world.enemySpawns.forEach((s, i) => {
        const d = Math.hypot(s.x - awayFrom.x, s.z - awayFrom.z); v6.set(s.x, world.heightAt(s.x, s.z) + 1.6, s.z);
        let k = Math.min(d, 38) + Math.random() * 14 - (d < 22 ? 60 : 0) - (i === lastSpawn ? 25 : 0) - (world.lineOfSight(v6, awayFrom) ? 8 : 0);
        for (const e of list) if (e.alive && Math.hypot(e.pos.x - s.x, e.pos.z - s.z) < 4) k -= 20;
        if (k > bs) { bs = k; best = i; }
      });
      lastSpawn = best; const s = world.enemySpawns[best], sq = squadId++;
      const yaw = Math.atan2(-(awayFrom.x - s.x), -(awayFrom.z - s.z)), used = new Set(); let n = 0;
      for (let i = 0; i < count; i++) {
        let e = pool.find((q) => !q.busy); if (!e && dead.length) { e = dead[0]; e.release(); } if (!e) break;
        let k = -1;
        for (let t = 0; t < 12; t++) { // wedge formation, leader in front
          const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1, a = t * 0.5;
          const lx = side * row * 1.7 + (t ? Math.sin(a * 3) * a : 0), lz = row * 1.5 + (t ? Math.cos(a * 3) * a : 0);
          const c = nav.nearest(s.x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, s.z - Math.sin(yaw) * lx + Math.cos(yaw) * lz);
          if (c >= 0 && !used.has(c)) { k = c; break; }
        }
        if (k < 0) break; used.add(k);
        e.start(nav.cx(k), nav.cz(k), yaw, clamp(difficulty, 0, 1), sq, i); list.push(e); n++;
      }
      return n;
    },
    /** Nearest hit on a living soldier. The result object is reused between calls. */
    raycast(origin, dir, maxDist = 200) {
      let best = maxDist, he = null, hc = 0;
      for (const e of list) {
        if (!e.alive) continue;
        const c = e.wp[SP0], ox = c.x - origin.x, oy = c.y - origin.y, oz = c.z - origin.z, t = ox * dir.x + oy * dir.y + oz * dir.z;
        if (ox * ox + oy * oy + oz * oz - t * t > 1.7 || t < -1.4 || t > best + 1.4) continue;
        for (let i = 0; i < CAPS.length; i++) {
          setCap(e, i); const d = rayCapsule(origin, dir, capA, capB, CAPS[i][2]);
          if (d >= 0 && d < best) { best = d; he = e; hc = i; }
        }
      }
      if (!he) return null;
      setCap(he, hc);
      hitOut.enemy = he; hitOut.distance = best; hitOut.part = CAPS[hc][4]; hitOut.point.copy(dir).multiplyScalar(best).add(origin);
      v1.subVectors(capB, capA); const l = v1.lengthSq(), t = l > 1e-8 ? clamp(v2.subVectors(hitOut.point, capA).dot(v1) / l, 0, 1) : 0;
      hitOut.normal.copy(capA).addScaledVector(v1, t).sub(hitOut.point).negate().normalize();
      return hitOut;
    },
    /** Applies `amount` as is (headshot multipliers are up to the caller). */
    damage(enemy, amount, { part = 'body', dir = null } = {}) {
      if (!enemy || !enemy.alive || !(amount > 0)) return { killed: false };
      enemy.health -= amount; enemy.flinch = 1;
      if (dir) enemy.flinchAxis.crossVectors(UP, dir).normalize(); if (enemy.flinchAxis.lengthSq() < 0.5) enemy.flinchAxis.set(1, 0, 0);
      if (enemy.telegraph > 0) enemy.telegraph += 0.12;
      if (enemy.health <= 0) { enemy.health = 0; enemy.die(dir, part); dead.push(enemy); hooks.onKill && hooks.onKill(enemy, part === 'head'); return { killed: true }; }
      // hurt while exposed: sometimes break off to cover
      if (enemy.state === 'engage' && enemy.health < 60 && Math.random() < 0.5) { enemy.burst = 0; if (enemy.goalCover) { enemy.set('cover'); enemy.holdT = rnd(0.8, 1.6); } }
      return { killed: false };
    },
    update(dt, player) {
      dt = Math.min(dt, 0.05); if (dt <= 0) return; frame++; clock += dt; pathBudget = 2;
      if (player) { eye.copy(player.pos); if (player.velocity) pvel.copy(player.velocity); pAlive = player.alive !== false; }
      for (let i = list.length - 1; i >= 0; i--) if (list[i]) list[i].update(dt);
    },
    reset() { for (const e of pool) if (e.busy) e.release(); list.length = dead.length = 0; cover.forEach((c) => (c.user = null)); lastSpawn = -1; },
    /** Makes every material/mesh visible once so shaders can be compiled up front: call before renderer.compile. */
    prewarm(on) { for (let i = 0; i < 3; i++) if (!pool[i].busy) { pool[i].mesh.material = bodyMats[i]; pool[i].root.visible = pool[i].gun.visible = pool[i].glint.visible = on; pool[i].root.position.set(0, -50, 0); pool[i].gun.position.set(0, -50, 0); } },
  };
  function setCap(e, i) {
    const c = CAPS[i]; capA.copy(e.wp[c[0]]);
    if (c[0] === HEAD) { capA.y += 0.03; capB.set(0, c[3], 0).applyQuaternion(q1.copy(e.wq[HEAD]).multiply(headInv)).add(capA); }
    else { capB.copy(e.wp[c[1]]); if (c[3]) { v1.subVectors(capB, capA).normalize(); capB.addScaledVector(v1, c[3]); } }
  }
  const headInv = bind.headBind.clone().invert();
  onProgress(1);
  return api;
}
