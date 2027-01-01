// Fred: the rabbit of the family. A white lionhead with a wild mane, pink ears, a black patch around his left eye and a thin black line
// around the other one. Made like Ted (ted-model.js): one smooth skin with locks of hair on it, all in code.
// Nose points to -z, the origin is on the ground below his belly, units are metres; he sits in the rest pose.
import * as THREE from 'three';
import { kit } from './ted-model.js';

const { skinOf, dist, Build, wOut, hairTexture, furMaterial, skinMaterial, wetMaterial, clamp, mix, step, rgb, blend } = kit;
const { PI, sin, cos, sqrt, abs, max, min, exp, hypot, floor } = Math, TAU = PI * 2;
const TIERS = { low: { cell: 0.0125, locks: 1000, segs: 2, wide: 1.5, ball: 8, tex: 256 }, medium: { cell: 0.01, locks: 2200, segs: 3, wide: 1.15, ball: 12, tex: 256 }, high: { cell: 0.0085, locks: 3800, segs: 3, wide: 1, ball: 16, tex: 512 } };

const BONES = [['body', null, 0, 0.1, 0.07], ['chest', 'body', 0, 0.12, -0.03], ['head', 'chest', 0, 0.205, -0.125], ['nose', 'head', 0, 0.222, -0.225], ['lids', 'head', 0, 0.25, -0.172],
  ['earL', 'head', -0.03, 0.288, -0.138], ['earR', 'head', 0.03, 0.288, -0.138], ['tail', 'body', 0, 0.12, 0.175],
  ...[['L', -1], ['R', 1]].flatMap(([s, x]) => [['arm' + s, 'chest', x * 0.034, 0.105, -0.11], ['hip' + s, 'body', x * 0.066, 0.105, 0.085], ['foot' + s, 'hip' + s, x * 0.066, 0.024, 0.115]])];
const BI = {}; BONES.forEach((b, i) => { BI[b[0]] = i; });
const EYE = [0.0535, 0.25, -0.172], EYE_R = 0.0138;

const PRIMS = [];
{
  const e = (tag, bones, k, c, r, tilt = 0) => PRIMS.push({ tag, bones, k, c, r, ct: cos(tilt), st: sin(tilt), R: max(...r) });
  const c = (tag, bones, k, a, b, ra, rb) => PRIMS.push({ tag, bones, k, a, b, ra, rb, l2: (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2 });
  e('torso', { body: 1 }, 0.03, [0, 0.13, 0.078], [0.09, 0.107, 0.108]);
  e('torso', { body: 0.5, chest: 0.5 }, 0.04, [0, 0.12, -0.01], [0.077, 0.09, 0.1]);
  e('torso', { chest: 1 }, 0.035, [0, 0.118, -0.085], [0.064, 0.078, 0.06]);
  c('neck', { chest: 0.5, head: 0.5 }, 0.03, [0, 0.16, -0.085], [0, 0.215, -0.125], 0.056, 0.05);
  e('head', { head: 1 }, 0.02, [0, 0.245, -0.15], [0.057, 0.055, 0.064]);
  c('head', { head: 1 }, 0.02, [0, 0.235, -0.175], [0, 0.218, -0.212], 0.041, 0.025);
  for (const s of [-1, 1]) {
    const S = s < 0 ? 'L' : 'R'; e('cheek', { head: 1 }, 0.015, [s * 0.026, 0.217, -0.178], [0.027, 0.028, 0.038]);
    e('leg', { ['hip' + S]: 1 }, 0.02, [s * 0.066, 0.085, 0.08], [0.036, 0.07, 0.074]);
    c('foot', { ['foot' + S]: 1 }, 0.014, [s * 0.066, 0.021, 0.115], [s * 0.064, 0.019, 0.01], 0.019, 0.019);
    c('arm', { ['arm' + S]: 1 }, 0.016, [s * 0.034, 0.1, -0.115], [s * 0.032, 0.022, -0.142], 0.025, 0.019); e('foot', { ['arm' + S]: 1 }, 0.01, [s * 0.032, 0.018, -0.155], [0.02, 0.0165, 0.028]);
  }
  e('tail', { tail: 1 }, 0.01, [0, 0.12, 0.186], [0.024, 0.027, 0.02]);
}
const only = (a, b, t) => { wOut[0] = BI[a]; wOut[1] = BI[b || a]; wOut[2] = wOut[3] = 0; wOut[4] = 1 - (t || 0); wOut[5] = t || 0; wOut[6] = wOut[7] = 0; };
const wB = new Float32Array(BONES.length), D0 = new Float32Array(PRIMS.length);
function weights(x, y, z) {
  let best = 9, tag = 'torso'; for (let i = 0; i < PRIMS.length; i++) { const d = D0[i] = dist(PRIMS[i], x, y, z); if (d < best) { best = d; tag = PRIMS[i].tag; } }
  wB.fill(0); for (let i = 0; i < PRIMS.length; i++) { const w = exp((best - D0[i]) / 0.008); if (w > 0.02) for (const b in PRIMS[i].bones) wB[BI[b]] += w * PRIMS[i].bones[b]; }
  if (z < -0.214 && tag !== 'foot') { wB.fill(0); wB[BI.nose] = step(-0.212, -0.226, z); wB[BI.head] = 1 - wB[BI.nose] + 1e-4; }
  let s = 0; for (let n = 0; n < 4; n++) { let m = 0; for (let i = 1; i < wB.length; i++) if (wB[i] > wB[m]) m = i; wOut[n] = m; wOut[n + 4] = wB[m]; s += wB[m]; wB[m] = 0; } for (let n = 4; n < 8; n++) wOut[n] /= s; return tag;
}

const K = { white: rgb('#f3efe8'), root: rgb('#e8e1d8'), cream: rgb('#e9dcc6'), beige: rgb('#d2b08a'), black: rgb('#15120f'), grey: rgb('#77685c'), pink: rgb('#efb9aa'), pink2: rgb('#d98d80'), nose: rgb('#dba79c') };

async function make(tier) {
  let seed = 4711; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, ran = () => rnd() * 2 - 1;
  const T = TIERS[tier], tex = hairTexture(T.tex, rnd, tier === 'low'); { const d = tex.image.data; for (let i = 0; i < d.length; i++) if (i % 4 < 3) d[i] = 255 - (255 - d[i]) * 0.2; tex.needsUpdate = true; } /* fine white hair hardly shades itself */ await new Promise((r) => setTimeout(r, 0));
  const S = skinOf(T.cell, PRIMS, [-0.13, -0.02, -0.27], [0.26, 0.35, 0.53]), core = new Build(16000), fur = new Build(T.locks * (T.segs + 1) * 2 + 400), wet = new Build(3000);
  const Q = new THREE.Quaternion(), E = new THREE.Euler(), at = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const c0 = [0, 0, 0], c1 = [0, 0, 0], blot = (x, y, z, a, b, c, r) => step(r, r * 0.72, hypot(x - a, y - b, z - c) + 0.004 * sin(x * 310 + z * 170) * sin(y * 260));
  /** Black around the eyes: his left one (at -x) has a broad patch that runs down and back, the right one only a line above it. */
  const patch = (x, y, z) => { if (abs(x) < 0.02 || z > -0.11 || y < 0.19) return 0; const dy = y - EYE[1], dz = z - EYE[2], n = 0.0022 * sin(dz * 420 + 1) * sin(dy * 380);
    if (x < 0) return max(step(0.0235, 0.019, hypot(dy * 0.95, dz) + n), step(0.0205, 0.016, hypot(dy + 0.015, (dz - 0.011) * 1.1) + n)); return max(step(0.0165, 0.0145, hypot(dy, dz * 0.95) + n), step(0.0085, 0.006, hypot(dy - 0.004, dz - 0.016) + n)); };
  const paint = (tag, x, y, z, ny) => {
    const v = rnd(); blend(K.root, K.white, 0.55, c0); blend(K.white, K.cream, v * v * 0.28 + step(0.1, -0.8, ny) * 0.3, c1);
    if (tag === 'cheek' || tag === 'neck') blend(c1, K.cream, 0.25 * v, c1); if (tag === 'foot') blend(c1, K.cream, 0.45, c1);
    const b = max(blot(x, y, z, 0.03, 0.225, 0.06, 0.04), blot(x, y, z, -0.032, 0.22, 0.112, 0.03)) * 0.62; if (b > 0) { blend(c0, K.beige, b * 0.6, c0); blend(c1, K.beige, b, c1); }
    const g = blot(x, y, z, -0.094, 0.135, 0.06, 0.018); if (g > 0) { blend(c0, K.grey, g * 0.8, c0); blend(c1, K.grey, g, c1); }
    if (tag === 'head' || tag === 'cheek') { const p = patch(x, y, z); if (p > 0.02) { blend(c0, K.black, p, c0); blend(c1, K.black, p, c1); } }
  };
  const P = S.P, N = S.N;
  for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2], tag = weights(x, y, z); paint(tag, x, y, z, N[i + 1]); const nose = step(-0.2305, -0.235, z) * step(0.0135, 0.007, abs(x)) * step(0.204, 0.211, y); if (nose) blend(c0, K.nose, nose, c0); else blend(c0, c1, 0.5, c0); core.v(x, y, z, N[i], N[i + 1], N[i + 2], c0[0], c0[1], c0[2]); }
  for (const i of S.I) core.I.push(i);

  // ---- ears: a leaf that is folded into a scoop, pink inside with a few veins
  const earAt = (s, u, v, o) => { const w = 0.0315 * sin(PI * min(1, 0.16 + v * 0.84) ** 0.8) ** 0.5 * (1 - 0.1 * v), a = u * 1.15, fold = mix(1.5, 0.8, v); // u across -1..1, v from root to tip
    const X = sin(a) / sin(1.15) * w, Z = (1 - cos(a * fold)) * w * 0.62 - 0.01 * sin(v * 2.4), Y = v * 0.128, r = s * (0.38 + 0.1 * v), t = s * -0.42; const x1 = X * cos(t) - Z * sin(t), z1 = -(X * sin(t) + Z * cos(t)); o[0] = s * 0.03 + x1 * cos(r) + Y * sin(r); o[1] = 0.285 + Y * cos(r) - x1 * sin(r); o[2] = -0.136 + z1 + v * 0.018; return o; };
  const nu = T.ball, nv = T.ball + 2, a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  for (const s of [-1, 1]) for (const side of [1, -1]) { // the inside (towards -z) and the back
    earAt(s, 0, 0.5, a); earAt(s, 0.02, 0.5, b); earAt(s, 0, 0.52, c); const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0 ? 1 : -1;
    const o = core.n, bone = s < 0 ? 'earL' : 'earR'; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu * 2 - 1, v = j / nv; earAt(s, u, v, a); earAt(s, u + 0.02, v, b); earAt(s, u, min(1, v + 0.02), c); if (v > 0.98) { earAt(s, u, v - 0.02, c); for (let q = 0; q < 3; q++) c[q] = 2 * a[q] - c[q]; }
      let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); const l = (hypot(nx, ny, nz) || 1) * side * turn; nx /= l; ny /= l; nz /= l;
      const edge = max(step(0.72, 0.97, abs(u)), step(0.88, 0.99, v)), vein = max(step(0.07, 0.02, abs(u - 0.12 + 0.08 * sin(v * 5))), 0.6 * step(0.06, 0.02, abs(abs(u) - 0.25 - v * 0.35 + 0.05 * sin(v * 11)))) * step(0.95, 0.6, v); if (side > 0) { blend(K.pink, K.pink2, 0.25 * (1 - v) + vein * 0.42, c0); blend(c0, K.white, edge, c0); } else blend(K.white, K.cream, 0.25, c0);
      const th = 0.0018 * (1 - edge) * side; only(bone); core.v(a[0] + nx * 0.0018 * (side > 0 ? 0 : 1), a[1] + ny * th, a[2] + nz * 0.0018 * (side > 0 ? 0 : 1), nx, ny, nz, c0[0], c0[1], c0[2]); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = o + j * (nu + 1) + i; side > 0 ? core.I.push(k, k + nu + 1, k + 1, k + 1, k + nu + 1, k + nu + 2) : core.I.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1); }
  }

  // ---- hair
  const g = [0, 0, 0], X = new Float32Array(15), B = new Float32Array(15); let left = T.locks;
  const face = (x, y, z, w) => { const ax = abs(x); if (ax > 0.03 && hypot(y - EYE[1], z - EYE[2]) < EYE_R * 0.95 + w * 0.3 && ax > EYE[0] - 0.02) return true; return z < -0.225 && ax < 0.012 + w * 0.3 && y > 0.2; };
  function lock(px, py, pz, nx, ny, nz, fx, fy, fz, lift, len, wid, wave, long, drop) {
    if (left <= 0) return; const n = T.segs; let ok = false; const ph = rnd() * TAU;
    for (let tries = 0; tries < 3 && !ok; tries++) { ok = true; let x = px - nx * 0.002, y = py - ny * 0.002, z = pz - nz * 0.002, ux = fx * (1 - lift) + nx * lift, uy = fy * (1 - lift) + ny * lift, uz = fz * (1 - lift) + nz * lift, l = hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
      for (let k = 0; k <= n; k++) { const t = k / n; let bx = uy * nz - uz * ny, by = uz * nx - ux * nz, bz = ux * ny - uy * nx; l = hypot(bx, by, bz) || 1; bx /= l; by /= l; bz /= l; X[k * 3] = x; X[k * 3 + 1] = y; X[k * 3 + 2] = z; B[k * 3] = bx; B[k * 3 + 1] = by; B[k * 3 + 2] = bz; if (k && face(x, y, z, wid)) { ok = false; break; }
        const q = sin(ph + t * 4) * wave; ux += (fx * 0.5 + bx * q) / n; uy += (fy * 0.5 + by * q - drop) / n; uz += (fz * 0.5 + bz * q) / n; l = hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l; x += ux * len / n; y += uy * len / n; z += uz * len / n;
        const need = 0.002 + 0.004 * t, d = S.at(x, y, z); if (d < need) { S.grad(x, y, z, g); x += g[0] * (need - d); y += g[1] * (need - d); z += g[2] * (need - d); } if (y < 0.003) y = 0.003; }
      if (!ok) len *= 0.55; }
    if (!ok) return; left--; const u0 = floor(rnd() * 4) * 0.25 + 0.004, v0 = 0.002, sh = 0.95 + rnd() * 0.1, o = fur.n;
    for (let k = 0; k <= n; k++) { const t = k / n, i = k * 3, w = wid * 0.5 * (0.8 + 0.2 * sin(min(1, t * 1.6) * PI / 2)), m = step(0, 0.6, t); for (let s = -1; s <= 1; s += 2) { let ax = nx + B[i] * s * 0.2, ay = ny + B[i + 1] * s * 0.2 + 0.12, az = nz + B[i + 2] * s * 0.2; const h = hypot(ax, ay, az); fur.v(X[i] + B[i] * w * s, max(0.002, X[i + 1] + B[i + 1] * w * s), X[i + 2] + B[i + 2] * w * s, ax / h, ay / h, az / h, mix(c0[0], c1[0], m) * sh, mix(c0[1], c1[1], m) * sh, mix(c0[2], c1[2], m) * sh, s < 0 ? u0 : u0 + 0.242, v0 + t * 0.494, t * t * len); } if (k) { const q = o + k * 2; fur.I.push(q - 2, q - 1, q, q - 1, q + 1, q); } }
  }
  const dens = { torso: 1, neck: 2.2, head: 2.3, cheek: 2.6, leg: 1, arm: 1.2, foot: 1.5, tail: 2.5 }, list = []; let total = 0; const I = S.I;
  for (let i = 0; i < I.length; i += 3) { const p = I[i] * 3, q = I[i + 1] * 3, r = I[i + 2] * 3, x = (P[p] + P[q] + P[r]) / 3, y = (P[p + 1] + P[q + 1] + P[r + 1]) / 3, z = (P[p + 2] + P[q + 2] + P[r + 2]) / 3, tag = weights(x, y, z), ux = P[q] - P[p], uy = P[q + 1] - P[p + 1], uz = P[q + 2] - P[p + 2], vx = P[r] - P[p], vy = P[r + 1] - P[p + 1], vz = P[r + 2] - P[p + 2]; let d = dens[tag] * hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); if (y < 0.03 && N[p + 1] < -0.5) d = 0; total += d; list.push([tag, p, q, r, total]); }
  const manes = tier === 'low' ? 170 : tier === 'medium' ? 330 : 520, want = (T.locks - manes) * 0.94; let j = 0;
  for (let i = 0; i < want; i++) { const s = (i + rnd()) / want * total; while (j < list.length - 1 && list[j][4] < s) j++; while (j > 0 && list[j - 1][4] > s) j--; const [tag, p, q, r] = list[j]; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v, f = (A, k) => A[p + k] * w + A[q + k] * u + A[r + k] * v, x = f(P, 0), y = f(P, 1), z = f(P, 2), nx = f(N, 0), ny = f(N, 1), nz = f(N, 2), sx = x < 0 ? -1 : 1;
    weights(x, y, z); paint(tag, x, y, z, ny); let fx = nx * 0.3 + ran() * 0.15, fy = -0.35 + max(0, ny) * 0.3, fz = 0.9, lift = 0.3, len = 0.03, wid = 0.017, drop = 0.35, long = true;
    if (tag === 'head' || tag === 'cheek') { const muz = step(-0.165, -0.21, z); fx = sx * 0.35 + nx * 0.4; fy = -0.15 + 0.25 * ny; fz = 0.9; lift = 0.18; len = mix(0.02, 0.011, muz); wid = mix(0.013, 0.008, muz); drop = 0.1; long = false; if (tag === 'cheek' && y < 0.215) { len = 0.024; fy = -0.7; fx = sx * 0.6; long = true; } }
    else if (tag === 'neck') { fx = sx * 0.5 + nx * 0.5; fy = -0.8; fz = 0.35; len = 0.045; lift = 0.42; } else if (tag === 'foot') { fz = z < -0.1 || z < 0.06 ? -0.8 : 0.3; fy = -0.3; len = 0.015; wid = 0.012; } else if (tag === 'arm') { fy = -1; fz = 0; len = 0.022; } else if (tag === 'tail') { fx = nx; fy = ny; fz = nz + 0.3; lift = 0.6; len = 0.024; drop = 0; }
    else if (z < -0.08) { fy = -1; fz = 0.1; len = 0.042; lift = 0.34; } // the bib
    lock(x, y, z, nx, ny, nz, fx, fy, fz, lift, len * (0.8 + rnd() * 0.45), wid * T.wide * (0.85 + rnd() * 0.3), 0.25, long, drop); }
  // the mane: long and wild, standing up between the ears and falling down along the cheeks
  const O = new THREE.Vector3(), dir = new THREE.Vector3();
  for (let i = 0; i < manes; i++) { const k = rnd(), top = k < 0.36, s = rnd() < 0.5 ? -1 : 1, an = top ? ran() * 0.5 : s * (0.55 + rnd() * 1.75), zz = top ? -0.155 + rnd() * 0.05 : -0.128 + rnd() * 0.045; O.set(0, 0.235, zz); dir.set(sin(an), cos(an), 0); let r = 0.03; for (let q = 0; q < 30 && S.at(O.x + dir.x * r, O.y + dir.y * r, zz) < 0; q++) r += 0.0035; const x = dir.x * r, y = O.y + dir.y * r, z = zz; S.grad(x, y, z, g); const nx = g[0], ny = g[1], nz = g[2];
    only('head'); blend(K.root, K.white, 0.75, c0); blend(K.white, K.cream, rnd() * 0.25, c1); if (top) lock(x, y, z, nx, ny, nz, s * (0.5 + rnd() * 0.7), 0.5 + ran() * 0.3, -0.15 + ran() * 0.6, 0.55, 0.06 + rnd() * 0.045, 0.016 * T.wide, 0.6, true, 0.75); else lock(x, y, z, nx, ny, nz, s * (0.55 + rnd() * 0.3), -0.8, 0.2 + ran() * 0.45, 0.42, 0.07 + rnd() * 0.045, 0.018 * T.wide, 0.45, true, 0.45); }

  // ---- eyes, the line of the mouth, whiskers
  const ballGeo = new THREE.SphereGeometry(1, T.ball + 4, T.ball).rotateX(-PI / 2);
  for (const s of [-1, 1]) { wet.add(ballGeo, at(s * (EYE[0] - 0.0035), EYE[1], EYE[2], EYE_R, EYE_R, EYE_R, 0, -s * 1.15), (x, y, z) => { const r = hypot(x, y); return z > 0 ? K.black : r < 0.55 ? [0.004, 0.003, 0.003] : [0.026, 0.012, 0.007]; }, () => only('head'));
    core.add(new THREE.SphereGeometry(1, T.ball, 5, 0, TAU, 0, PI * 0.42), at(s * (EYE[0] - 0.003), EYE[1], EYE[2], EYE_R * 1.08, EYE_R * 1.08, EYE_R * 1.08, 0, 0, -s * 0.15), () => K.black, () => only('lids'));
    for (let i = 0; i < 2; i++) core.add(new THREE.SphereGeometry(1, 6, 5), at(s * (0.004 + i * 0.0045), 0.2065 - i * 0.002, -0.2315 + i * 0.002, 0.0035, 0.0012, 0.002, 0, 0, -s * 0.45), () => K.pink2, () => only('nose'));
    if (tier !== 'low') for (let i = 0; i < 6; i++) { const l = 0.055 + rnd() * 0.03, an = -0.35 + i * 0.13, x = s * 0.02, y = 0.212 + (i % 3) * 0.003, z = -0.219 + (i >> 1) * 0.005; core.add(new THREE.CylinderGeometry(0.00012, 0.0004, 1, 3).translate(0, 0.5, 0), at(x, y, z, 1, l, 1, 0.35 + ran() * 0.25, 0, -s * (PI / 2 - an)), () => K.white, () => only('nose')); } }
  return { core: core.done(), fur: fur.done(true), wet: wet.done(), tex, tris: (core.I.length + fur.I.length + wet.I.length) / 3 };
}

/** @param {{quality?: {tier?: string}}} o. update(dt, {hop: 0..1 through the air or -1, speed, pet, eat, up, look, lookUp}) */
export async function createFred({ quality } = {}) {
  const tier = TIERS[quality?.tier] ? quality.tier : 'high', L = await make(tier), group = new THREE.Group(), lean = new THREE.Group(), B = {}; group.name = 'Fred'; group.add(lean);
  const bones = BONES.map(([n, p, x, y, z]) => { const b = new THREE.Bone(), q = p ? BONES[BI[p]] : [0, 0, 0, 0, 0]; B[n] = b; b.position.set(x - q[2], y - q[3], z - q[4]); if (p) B[p].add(b); return b; }); lean.add(B.body); group.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(bones), sway = { value: new THREE.Vector3() }, mats = [skinMaterial(), furMaterial(L.tex, sway), wetMaterial()], ball = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 0.6);
  mats[0].color.setScalar(0.44); mats[1].color.setScalar(0.44); // those coats are lit for a brown dog: a white rabbit would glow in the sun
  [L.core, L.fur, L.wet].forEach((g, i) => { const m = new THREE.SkinnedMesh(g, mats[i]); m.bind(skel, new THREE.Matrix4()); m.boundingSphere = ball; m.castShadow = i === 0; m.receiveShadow = true; m.raycast = () => {}; lean.add(m); });
  const base = Object.fromEntries(BONES.map((b) => [b[0], B[b[0]].position.clone()])), damp = (x, to, k, dt) => x + (to - x) * (1 - exp(-k * dt));
  let time = Math.random() * 9, land = 1, pet = 9, up = 0, eat = 0, look = 0, lookUp = 0, blink = 2, earT = 1, eL = 0, eR = 0, toL = 0, toR = 0, air = 0, was = -1, out = 0, reach = 0, pitch = 0;
  function update(dt, s) {
    dt = clamp(dt || 0, 0, 0.1); time += dt; pet = s.pet ? 0 : pet + dt; const h = s.hop, fly = h >= 0; if (!fly && was >= 0) land = 0; was = h; land = min(1, land + dt / 0.2);
    const rub = pet < 2.2 ? step(0, 0.25, pet) * (1 - step(1.8, 2.2, pet)) : 0; up = damp(up, s.up && !fly && !rub ? 1 : 0, 6, dt); eat = damp(eat, s.eat && !fly ? 1 : 0, 6, dt); air = damp(air, fly ? 1 : 0, 26, dt);
    B.head.scale.setScalar(1.13); const k = fly ? h : 1; out = damp(out, fly ? step(0, 0.2, k) * (1 - step(0.35, 0.72, k)) : 0, 30, dt); reach = damp(reach, fly ? step(0.3, 0.6, k) : 0, 24, dt); pitch = damp(pitch, fly ? mix(0.34, -0.3, step(0.1, 0.9, k)) * sin(PI * min(1, 0.12 + k)) : 0, 30, dt); const squat = sin(PI * land) * 0.02, purr = rub * sin(time * 38) * 0.0008, breath = sin(time * 7) * 0.0012;
    lean.position.set(0, -squat * 0.5, 0); lean.scale.set(1 + squat * 1.2 + breath, 1 - squat * 2.6 - rub * 0.09 + purr + breath, 1 + out * 0.07);
    B.body.rotation.set(pitch + up * 0.52, 0, 0); B.body.position.copy(base.body); B.body.position.y += up * 0.012; B.chest.rotation.set(-pitch * 0.3 + up * 0.38 - eat * 0.14, 0, 0);
    look = damp(look, clamp(s.look || 0, -1, 1), 7, dt); lookUp = damp(lookUp, clamp(s.lookUp || 0, -0.3, 0.6), 7, dt); const nib = eat * sin(time * 21) * 0.03;
    B.head.rotation.set(-pitch * 0.55 - up * 0.8 - eat * 0.5 + lookUp * (1 - eat) - rub * 0.16 + nib, look * (1 - eat), sin(time * 0.6) * 0.05 * (1 - air) + rub * 0.12 * sin(time * 2), 'YXZ'); B.head.position.copy(base.head); B.head.position.y -= eat * 0.055 + rub * 0.018; B.head.position.z -= eat * 0.03;
    B.nose.position.y = base.nose.y + max(0, sin(time * 24)) * 0.0022 * (0.35 + 0.65 * step(-0.2, 0.3, sin(time * 1.3)));
    if ((blink -= dt) < 0) blink = 3 + Math.random() * 5; B.lids.rotation.x = -1.3 * max(blink < 0.14 ? sin(PI * blink / 0.14) : 0, rub * 0.75);
    if ((earT -= dt) < 0) { earT = 0.7 + Math.random() * 2.4; if (Math.random() < 0.6) toL = (Math.random() - 0.4) * 0.5; else toR = (Math.random() - 0.4) * 0.5; } eL = damp(eL, toL, 11, dt); eR = damp(eR, toR, 11, dt); const back = air * 0.5 + rub * 0.95 - squat * 6;
    B.earL.rotation.set(back, eL, rub * 0.18); B.earR.rotation.set(back, eR, -rub * 0.18);
    for (const q of ['L', 'R']) { const d = q === 'L' ? 0.06 : -0.06; B['hip' + q].rotation.x = -pitch * 0.4 - up * 0.52 - out * 1.15 + reach * 0.45; B['foot' + q].rotation.x = -out * 0.7 + reach * 0.1; B['foot' + q].position.z = base['foot' + q].z + out * 0.03;
      B['arm' + q].rotation.x = up * 0.15 + out * 0.5 + reach * 0.75 + d * air + up * 0.25 * sin(time * 1.1 + d * 20) * 0.3; }
    B.tail.rotation.x = -air * 0.4 + rub * 0.2 * sin(time * 20); sway.value.set(sin(time * 1.9) * 0.05, damp(sway.value.y, fly ? 0.5 * cos(PI * k) * -1 : 0, 14, dt), damp(sway.value.z, (s.speed || 0) * 0.14, 8, dt));
  }
  update(0.016, { hop: -1 }); return { group, update, tris: L.tris, pos: B.head, dispose() { group.removeFromParent(); skel.dispose(); mats.forEach((m) => m.dispose()); L.core.dispose(); L.fur.dispose(); L.wet.dispose(); L.tex.dispose(); } };
}
