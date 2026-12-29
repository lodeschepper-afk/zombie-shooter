// Places every static prop of the outpost. All geometry goes through the Builder.
import * as THREE from 'three';
import { aside, box, between, mtx, rnd, rr, vnoise } from './world-kit.js';
import { buildShelters } from './world-shelter.js';
import { createClimbKit } from './world-climb.js';
import { buildZones } from './world-zones.js';
import { buildHouse } from './world-house.js';
import { BX, BZ } from './world-terrain.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI;
const cyl = (r, seg = 8, r2 = r, open = false) => new THREE.CylinderGeometry(r2, r, 1, seg, 1, open);

export function buildProps(B, scene, tex, quality) {
  const H = B.h, low = quality.tier === 'low';
  const rod = (mat, a, b, r, seg = 6, o = {}) => B.add(cyl(r, seg), mat, between(a, b), o);
  const beam = (mat, a, b, t, o = {}) => B.add(box(t, 1, t, 0.008), mat, between(a, b), o);

  const Z = createClimbKit(B, low);

  // ---------- walls ----------
  // axis 'x': runs +X from (x,z). axis 'z': runs +Z. open: [{a,b,y0,y1}] along the wall
  function wall(mat, x, z, len, h, axis, { open = [], jag = 0, t = 0.28, y = 0, occ = 1, top, surface = 'concrete', rebar = 0 } = {}) {
    const js = x * 3.1 + z * 1.7, qz = mat === 'brick' ? 0.075 : 0.02;
    // broken edge: a coarse bite, then blocky steps and small chips
    const topAt = (s) => { if (top) return Math.max(0.3, top(s)); if (!jag) return h;
      const c = vnoise(s * 0.42 + js, y + 3), k = Math.floor(s * 1.7 + js), st = vnoise(k * 0.77, y + 9);
      const v = jag * Math.max(0, Math.min(1, (c - 0.38) * 2.1)) + (c > 0.36 ? (st - 0.3) * 0.5 : st * 0.05) * Math.min(1, jag) + (vnoise(s * 5 + js, 4) - 0.5) * 0.16;
      return Math.max(0.3, h - Math.max(0, Math.round(v / qz) * qz)); };
    const doors = open.filter((o) => o.y0 <= 0).sort((p, q) => p.a - q.a), wins = open.filter((o) => o.y0 > 0), sh = new THREE.Shape();
    sh.moveTo(0, 0);
    for (const d of doors) { sh.lineTo(d.a, 0); sh.lineTo(d.a, d.y1); sh.lineTo(d.b, d.y1); sh.lineTo(d.b, 0); }
    sh.lineTo(len, 0);
    if (jag || top) { const n = Math.ceil(len / 0.16); for (let i = n; i >= 0; i--) { const s = len * i / n; sh.lineTo(s + (i && i < n ? rr(-0.05, 0.05) : 0), topAt(s) + (jag && mat !== 'brick' ? rr(-0.05, 0.03) : 0)); } } else { sh.lineTo(len, h); sh.lineTo(0, h); }
    for (const w of wins) { const p = new THREE.Path(); p.moveTo(w.a, w.y0); p.lineTo(w.a, w.y1); p.lineTo(w.b, w.y1); p.lineTo(w.b, w.y0); p.closePath(); sh.holes.push(p); }
    const bv = 0.014, g = new THREE.ExtrudeGeometry(sh, { depth: t - bv * 2, bevelEnabled: true, bevelSize: bv, bevelThickness: bv, bevelOffset: -bv, bevelSegments: 1 });
    g.translate(0, 0, -(t - bv * 2) / 2);
    const X = axis === 'x', m = mtx(x, y, z, 0, X ? 0 : -PI / 2); B.add(g, mat, m, { occ, tint: rr(0.94, 1.04) });
    const col = (a, b, y0, y1) => X ? B.aabb(x + a, x + b, z - t / 2, z + t / 2, y + y0, y + y1, surface) : B.aabb(x - t / 2, x + t / 2, z + a, z + b, y + y0, y + y1, surface);
    const cuts = [0, len, ...open.flatMap((o) => [o.a, o.b])].sort((p, q) => p - q);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1]; if (b - a < 0.02) continue; const o = open.find((q) => a >= q.a - 0.01 && b <= q.b + 0.01);
      const n = jag || top ? Math.ceil((b - a) / 1.2) : 1;
      if (o && o.y0 > 0) col(a, b, 0, o.y0);
      for (let k = 0; k < n; k++) { const p = a + (b - a) * k / n, q = a + (b - a) * (k + 1) / n; col(p, q, o ? o.y1 : 0, topAt((p + q) / 2)); }
    }
    for (let i = 0; i < rebar; i++) { const s = rr(0.2, len - 0.2), ty = y + topAt(s) - 0.1, px = X ? x + s : x, pz = X ? z : z + s, a = V(px, ty, pz), b = V(px + rr(-0.12, 0.12), ty + rr(0.25, 0.5), pz + rr(-0.12, 0.12)); rod('rust', a, b, 0.009, 5); rod('rust', b, b.clone().add(V(rr(-0.25, 0.25), rr(0.05, 0.3), rr(-0.25, 0.25))), 0.009, 5); }
  }
  // flat slab with a ragged outline
  function slab(mat, pts, y, t, o = {}) {
    const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: t - 0.03, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelOffset: -0.015, bevelSegments: 1 });
    B.add(g, mat, mtx(0, y + 0.015, 0, -PI / 2), o);
  }

  // ---------- rocks & rubble ----------
  function rockGeo(r, detail, amp, flat = 0.75) {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, s = rnd() * 99, sx = rr(0.75, 1.25), sz = rr(0.75, 1.25);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = vnoise(x * 1.7 + s + y, z * 1.7 + s - y * 1.3), n2 = vnoise(x * 5 + s + y * 3, z * 5 - s + y * 4), k = r * (1 - amp + amp * 2 * (n * 0.8 + n2 * 0.2)); p.setXYZ(i, x * k * sx, y * k * flat, z * k * sz); }
    g.computeVertexNormals(); return g;
  }
  function boulder(x, z, r, solid = true, det = low ? 2 : 3) {
    const y = H(x, z); B.add(rockGeo(r, det, 0.42), 'rock', mtx(x, y + r * 0.18, z, rr(-0.3, 0.3), rnd() * 6, rr(-0.3, 0.3)), { tint: rr(0.7, 1) });
    if (solid && r > 0.45) { const s = r * 0.72; B.aabb(x - s, x + s, z - s, z + s, y - 1, y + r * 0.72, 'concrete'); B.occl.push([x - s, x + s, z - s, z + s, 0.35]); }
  }
  function rubble(x, z, spread, n, mats = ['conc', 'plaster', 'rock']) { aside(() => {
    for (let i = 0; i < n * (low ? 0.5 : 1); i++) { const a = rnd() * 6.28, d = spread * rnd() ** 0.8, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, k = 1 - d / spread, s = rr(0.06, 0.2) + k * rr(0, 0.28);
      const y = H(px, pz) + k * k * spread * 0.16 * rnd();
      if (rnd() < 0.5) B.box(mats[(rnd() * mats.length) | 0], px, y - s * 0.15, pz, s * rr(0.8, 2.2), s * rr(0.4, 0.9), s * rr(0.8, 1.6), { rx: rr(-0.5, 0.5), ry: rnd() * 6, rz: rr(-0.5, 0.5), bevel: 0.02 });
      else B.add(rockGeo(s * 0.8, 1, 0.45), mats[(rnd() * mats.length) | 0], mtx(px, y + s * 0.1, pz, rnd() * 3, rnd() * 6, 0)); } });
    B.occl.push([x - spread * 0.6, x + spread * 0.6, z - spread * 0.6, z + spread * 0.6, 0.6]);
  }
  const bricks = (x, z, sp, n) => aside(() => { for (let i = 0; i < n; i++) { const px = x + (rnd() + rnd() - 1) * sp, pz = z + (rnd() + rnd() - 1) * sp; B.box('brick', px, H(px, pz) + rr(-0.02, 0.04), pz, 0.21, 0.065, 0.1, { rx: rr(-0.4, 0.4), ry: rnd() * 6, rz: rr(-0.3, 0.3), bevel: 0.006, tint: rr(0.7, 1.1) }); } });

  // ---------- loose props ----------
  const bp = [[0, 0.012], [0.275, 0.012], [0.275, 0], [0.292, 0], [0.292, 0.03], [0.284, 0.045], [0.284, 0.27], [0.296, 0.285], [0.296, 0.305], [0.284, 0.32], [0.284, 0.56], [0.296, 0.575], [0.296, 0.595], [0.284, 0.61], [0.284, 0.84], [0.292, 0.852], [0.292, 0.88], [0.275, 0.88], [0.272, 0.855], [0, 0.855]];
  function barrel(x, z, mat, tip = false, y = H(x, z)) {
    const g = new THREE.LatheGeometry(bp.map(([a, b]) => new THREE.Vector2(a, b)), low ? 14 : 24); g.computeVertexNormals();
    const u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < u.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)); if (r > 0.27) u.setXY(i, u.getX(i) * 0.76 + 0.1, p.getY(i) / 2.4 + 0.2); else u.setXY(i, p.getX(i) / 2.4, p.getZ(i) / 2.4); }
    const ry = rnd() * 6.28, t = mat === 'rust' ? rr(0.8, 1.1) : rr(0.75, 1.05);
    if (tip) { B.add(g, mat, mtx(x, y + 0.285, z, PI / 2, ry, 0), { uv: 'keep', tint: t }); B.solid(x + Math.sin(ry) * 0.44, z + Math.cos(ry) * 0.44, 0.88, 0.56, y, y + 0.57, ry + PI / 2, 'metal'); }
    else { B.add(g, mat, mtx(x, y, z, rr(-0.02, 0.02), ry, 0), { uv: 'keep', tint: t }); B.aabb(x - 0.27, x + 0.27, z - 0.27, z + 0.27, y, y + 0.88, 'metal'); }
    B.occl.push([x - 0.3, x + 0.3, z - 0.3, z + 0.3, 0.25]);
  }
  function crate(x, z, s = 1.05, ry = 0, y = H(x, z), hh = s) {
    const T = rr(0.8, 1.05), M = mtx(x, y, z, 0, ry), P = (w, h, d, px, py, pz, swap) => B.add(box(w, h, d, 0.006), 'wood', M.clone().multiply(mtx(px, py, pz)), { tint: T * rr(0.82, 1.1), swap });
    P(s - 0.07, hh - 0.05, s - 0.07, 0, hh / 2, 0); const f = 0.09, e = s / 2 - 0.02, k = s / 2 - f / 2;
    for (const q of [1, -1]) {
      for (const v of [f / 2, hh - f / 2]) { P(s, f, 0.04, 0, v, e * q); P(0.04, f, s - 0.08, e * q, v, 0); }
      for (const r of [1, -1]) { P(f, hh - f * 2, 0.036, k * r, hh / 2, e * q, true); P(0.036, hh - f * 2, f, e * q, hh / 2, (k - 0.04) * r, true); }
      B.add(box(Math.hypot(s - 2 * f, hh - 2 * f), f, 0.03, 0.005), 'wood', M.clone().multiply(mtx(0, hh / 2, (e - 0.006) * q, 0, 0, Math.atan2(hh - 2 * f, s - 2 * f) * q)), { tint: T });
      P(s, 0.02, f, 0, hh - 0.005, k * q);
    }
    B.solid(x, z, s, s, y, y + hh, ry, 'wood'); B.occl.push([x - s / 2, x + s / 2, z - s / 2, z + s / 2, 0.2]);
  }
  function pallet(x, z, ry, y = H(x, z), rx = 0, rz = 0) {
    const M = mtx(x, y, z, rx, ry, rz), T = rr(0.7, 1); const P = (w, h, d, px, py, pz) => B.add(box(w, h, d, 0.004), 'wood', M.clone().multiply(mtx(px, py, pz)), { tint: T * rr(0.8, 1.1) });
    for (let i = 0; i < 7; i++) if (rnd() > 0.06) P(1.2, 0.02, 0.095, rr(-0.01, 0.01), 0.134, -0.35 + i * 0.1167);
    for (const k of [-0.55, 0, 0.55]) { P(0.1, 0.022, 0.8, k, 0.112, 0); for (const j of [-0.35, 0, 0.35]) P(0.1, 0.08, 0.1, k, 0.06, j); P(0.1, 0.02, 0.8, k, 0.01, 0); }
  }
  function barrier(x, z, ry, len = 3, tilt = 0) {
    const s = new THREE.Shape(); s.moveTo(-0.3, 0); s.lineTo(0.3, 0); s.lineTo(0.3, 0.08); s.lineTo(0.13, 0.33); s.lineTo(0.085, 0.86); s.lineTo(-0.085, 0.86); s.lineTo(-0.13, 0.33); s.lineTo(-0.3, 0.08); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: len - 0.05, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.022, bevelOffset: -0.02, bevelSegments: 2 }); g.translate(0, 0, -len / 2 + 0.025);
    const y = H(x, z) - 0.02; B.add(g, 'conc', mtx(x, y, z, 0, ry + PI / 2, tilt), { tint: rr(0.8, 1.02) });
    for (const e of [-1, 1]) { const a = V(Math.cos(ry), 0, -Math.sin(ry)).multiplyScalar(e * len * 0.32).add(V(x, y + 0.84, z)), n = V(Math.cos(ry) * 0.07, 0, -Math.sin(ry) * 0.07); const p = a.clone().sub(n), q = a.clone().add(n), up = V(0, 0.09, 0); rod('rust', p, p.clone().add(up), 0.01, 5); rod('rust', q, q.clone().add(up), 0.01, 5); rod('rust', p.clone().add(up), q.clone().add(up), 0.01, 5); }
    B.solid(x, z, len, 0.4, y - 0.3, y + 0.85, ry, 'concrete'); B.occl.push(...B.foot(x, z, len, 0.55, ry, 0.25));
  }
  const bag = (() => { const g = new THREE.SphereGeometry(1, low ? 8 : 12, low ? 6 : 8), p = g.attributes.position; const sp = (v, e) => Math.sign(v) * Math.abs(v) ** e;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const X_ = sp(x, 0.55), Z_ = sp(z, 0.6); p.setXYZ(i, X_ * 0.315, sp(y, 0.62) * 0.098 * (1 - 0.22 * X_ ** 6), Z_ * 0.19 * (1 - 0.1 * X_ * X_)); } g.computeVertexNormals(); return g; })();
  function bags(x, z, len, rows, ry, curve = 0) { // curve: radians of arc over the length
    const y0 = H(x, z), n = Math.round(len / 0.56);
    for (let r = 0; r < rows; r++) for (let i = 0; i < n - (r % 2); i++) for (const w of r === 0 ? [-0.13, 0.17] : [0]) {
      const t = (i + 0.5 + (r % 2) * 0.5) / n - 0.5; if (r === rows - 1 && rnd() < 0.22) continue;
      let lx = t * len, lz = w, a = ry; if (curve) { const R = len / curve, th = t * curve; lx = Math.sin(th) * (R + w); lz = (R + w) * Math.cos(th) - R; a = ry + th; }
      const px = x + Math.cos(ry) * lx + Math.sin(ry) * lz, pz = z - Math.sin(ry) * lx + Math.cos(ry) * lz;
      B.add(bag.clone(), 'sack', mtx(px, Math.min(y0, H(px, pz)) * 0.5 + H(px, pz) * 0.5 + 0.075 + r * 0.148, pz, rr(-0.06, 0.06), a + rr(-0.12, 0.12), rr(-0.05, 0.05)), { tint: rr(0.72, 1.08), occ: 0.72 + 0.28 * (r / rows) });
    }
    const k = curve ? 5 : 1; for (let i = 0; i < k; i++) { const t = (i + 0.5) / k - 0.5; let lx = t * len, lz = 0, a = ry; if (curve) { const R = len / curve; lx = Math.sin(t * curve) * R; lz = R * Math.cos(t * curve) - R; a += t * curve; }
      const px = x + Math.cos(ry) * lx + Math.sin(ry) * lz, pz = z - Math.sin(ry) * lx + Math.cos(ry) * lz; B.solid(px, pz, len / k, 0.38, y0 - 0.3, y0 + rows * 0.148, a, 'dirt'); B.occl.push(...B.foot(px, pz, len / k, 0.6, a, 0.25)); }
  }
  function tyre(x, z, y = H(x, z), tip = false, R = 0.52) {
    const w = R * 0.42, pr = [[R * 0.56, -w * 0.42], [R * 0.62, -w * 0.5], [R * 0.9, -w * 0.5], [R * 0.985, -w * 0.36], [R, -w * 0.12], [R * 0.975, -w * 0.1], [R * 0.975, -w * 0.05], [R, -w * 0.03], [R, w * 0.03], [R * 0.975, w * 0.05], [R * 0.975, w * 0.1], [R, w * 0.12], [R * 0.985, w * 0.36], [R * 0.9, w * 0.5], [R * 0.62, w * 0.5], [R * 0.56, w * 0.42], [R * 0.6, w * 0.3], [R * 0.6, -w * 0.3], [R * 0.56, -w * 0.42]];
    B.add(new THREE.LatheGeometry(pr.map(([a, b]) => new THREE.Vector2(a, b)), 28), 'rubber', tip ? mtx(x, y + R * 0.96, z, 1.35, rnd() * 6, 0) : mtx(x, y + w / 2, z, rr(-0.03, 0.03), rnd() * 6, 0), { tint: rr(0.9, 1.3) }); return w;
  }

  // ---------- shipping container ----------
  function corr(len, h, dep = 0.036, per = 0.278) { // trapezoid corrugated sheet in XY, facing +Z, both sides
    const pos = [], nor = [], q = [], n = Math.round(len / per), pp = len / n; for (let i = 0; i < n; i++) q.push([i * pp, 0], [(i + 0.27) * pp, 0], [(i + 0.5) * pp, -dep], [(i + 0.77) * pp, -dep]); q.push([len, 0]);
    for (let i = 0; i < q.length - 1; i++) { const [a, az] = q[i], [b, bz] = q[i + 1], l = Math.hypot(b - a, bz - az), nx = -(bz - az) / l, nz = (b - a) / l; pos.push(a, 0, az, b, 0, bz, b, h, bz, a, 0, az, b, h, bz, a, h, az); for (let k = 0; k < 6; k++) nor.push(nx, 0, nz); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
  }
  const flip = (g) => { const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i += 3) for (const a of [p, n]) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, x, y, z); } for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); return g; };
  function container(x, z, ry, mat, { y = H(x, z), open = false, L = 6.06 } = {}) {
    const W = 2.44, Hh = 2.59, M = mtx(x, y, z, 0, ry), T = rr(0.85, 1.05), add = (g, px, py, pz, r = 0, o = {}) => B.add(g, o.mat || mat, M.clone().multiply(mtx(px, py, pz, o.rx || 0, r, o.rz || 0)), { tint: T, ...o });
    const l = L - 0.3, h = Hh - 0.28;
    add(corr(l, h), -l / 2, 0.16, W / 2 - 0.02); add(corr(l, h), l / 2, 0.16, -W / 2 + 0.02, PI); add(corr(W - 0.3, h), -L / 2 + 0.02, 0.16, -W / 2 + 0.15, -PI / 2);
    add(corr(l, W - 0.2, 0.02, 0.21), -l / 2, Hh - 0.03, W / 2 - 0.1, 0, { rx: -PI / 2 });
    if (open) { const o = { occ: 0.22 }; add(flip(corr(l, h)), -l / 2, 0.16, W / 2 - 0.03, 0, o); add(flip(corr(l, h)), l / 2, 0.16, -W / 2 + 0.03, PI, o); add(flip(corr(W - 0.3, h)), -L / 2 + 0.03, 0.16, -W / 2 + 0.15, -PI / 2, o); add(flip(corr(l, W - 0.2, 0.02, 0.21)), -l / 2, Hh - 0.05, W / 2 - 0.1, 0, { rx: -PI / 2, ...o }); add(box(L - 0.2, 0.05, W - 0.1), 0, 0.14, 0, 0, { mat: 'wood', occ: 0.3 }); }
    for (const a of [1, -1]) { for (const b of [1, -1]) { add(box(0.15, Hh - 0.02, 0.15, 0.012), a * (L / 2 - 0.075), Hh / 2, b * (W / 2 - 0.075)); for (const c of [0.06, Hh - 0.06]) add(box(0.18, 0.125, 0.17, 0.01), a * (L / 2 - 0.085), c, b * (W / 2 - 0.08), 0, { mat: 'rust' }); }
      add(box(L - 0.3, 0.13, 0.07), 0, Hh - 0.075, a * (W / 2 - 0.04)); add(box(L - 0.3, 0.15, 0.07), 0, 0.085, a * (W / 2 - 0.04)); add(box(0.08, 0.13, W - 0.3), a * (L / 2 - 0.05), Hh - 0.075, 0); add(box(0.08, 0.15, W - 0.3), a * (L / 2 - 0.05), 0.085, 0); }
    // doors
    const door = (D, s) => { const dw = W / 2 - 0.16, dh = Hh - 0.34, P = (g, px, py, pz, o = {}) => B.add(g, o.mat || mat, D.clone().multiply(mtx(px, py, pz)), { tint: T * 0.97, ...o });
      P(box(0.045, dh, dw, 0.008), 0, dh / 2, s * dw / 2); for (const v of [0.25, 0.5, 0.75]) P(box(0.03, dh * 0.2, dw - 0.16, 0.012), 0.03, dh * v, s * dw / 2);
      for (const k of [0.28, 0.74]) { P(cyl(0.017, 8), 0.075, dh / 2, s * dw * k, { mat: 'rust' }); const last = B.last; for (const v of [0.12, 0.45, 0.88]) P(box(0.05, 0.05, 0.09, 0.006), 0.06, dh * v, s * dw * k, { mat: 'rust' }); P(box(0.02, 0.035, 0.34, 0.005), 0.1, dh * 0.42, s * dw * k + 0.13, { mat: 'rust' }); } };
    const rodFix = (D, s) => { const dw = W / 2 - 0.16, dh = Hh - 0.34; for (const k of [0.28, 0.74]) B.add(cyl(0.017, 8), 'rust', D.clone().multiply(mtx(0.075, dh / 2, s * dw * k, 0, 0, 0, new THREE.Vector3(1, dh, 1)))); };
    for (const s of [1, -1]) { // hinge at the outer post
      const D = M.clone().multiply(mtx(L / 2 - 0.05, 0.17, s * (W / 2 - 0.15), 0, open ? s * -rr(1.9, 2.2) : 0)); door(D, -s); rodFix(D, -s);
    }
    if (open) { // walk-in: thin walls
      const c = Math.cos(ry), sn = Math.sin(ry), at = (lx, lz) => [x + c * lx + sn * lz, z - sn * lx + c * lz];
      for (const s of [1, -1]) { const p = at(0, s * (W / 2 - 0.05)); B.solid(p[0], p[1], L, 0.1, y - 0.2, y + Hh, ry, 'metal'); const q = at(L / 2 + 0.3, s * (W / 2 + 0.38)); B.solid(q[0], q[1], 0.75, 0.75, y, y + 2.4, 0, 'metal', true); }
      const p = at(-L / 2 + 0.05, 0); B.solid(p[0], p[1], 0.1, W, y - 0.2, y + Hh, ry, 'metal'); B.solid(x, z, L, W, y - 0.5, y + 0.16, ry, 'wood'); B.solid(x, z, L, W, y + Hh - 0.08, y + Hh, ry, 'metal');
    } else B.solid(x, z, L, W, y - 0.2, y + Hh, ry, 'metal');
    if (y < 2) B.occl.push(...B.foot(x, z, L, W, ry, 0.12));
  }
  B.foot = (x, z, w, d, ry, v) => { const out = [], n = 8, L = Math.max(w, d), S = Math.min(w, d) / 2, a = w >= d ? ry : ry + PI / 2; for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n - 0.5) * L, px = x + Math.cos(a) * t, pz = z - Math.sin(a) * t, e = Math.abs(Math.sin(2 * a)) < 0.05; const hx = e && Math.abs(Math.cos(a)) > 0.5 ? L / n / 2 : S, hz = e && Math.abs(Math.cos(a)) < 0.5 ? L / n / 2 : S; out.push([px - hx, px + hx, pz - hz, pz + hz, v]); } return out; };

  // ---------- lattice / steel ----------
  function lattice(a, b, w, seg, mat = 'rust', t = 0.09) {
    const d = b.clone().sub(a), l = d.length(), m = between(a, b); const P = (sx, sz, k) => V(sx * w / 2, (k / seg - 0.5) * l, sz * w / 2).applyMatrix4(new THREE.Matrix4().extractRotation(m).setPosition(a.clone().add(b).multiplyScalar(0.5)));
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (const [p, q] of cs) beam(mat, P(p, q, 0), P(p, q, seg), t);
    for (let k = 0; k <= seg; k++) cs.forEach(([p, q], i) => { const [r, s] = cs[(i + 1) % 4]; beam(mat, P(p, q, k), P(r, s, k), t * 0.6); if (k < seg) beam(mat, k % 2 ? P(p, q, k) : P(r, s, k), k % 2 ? P(r, s, k + 1) : P(p, q, k + 1), t * 0.5); });
  }
  function sheet(x, y, z, w, l, rx, ry, rz = 0, occ = 1) { // roofing sheet
    const g = new THREE.PlaneGeometry(w, l, 14, 1), p = g.attributes.position, sag = rr(0, 0.05); for (let i = 0; i < p.count; i++) p.setZ(i, (i % 2) * 0.025 + sag * Math.sin(p.getX(i) * 2)); g.computeVertexNormals(); B.add(g, 'roof', mtx(x, y, z, rx - PI / 2, ry, rz), { occ, tint: rr(0.6, 0.95) });
  }

  // ================= BUILDING A: plastered concrete ruin, two storeys =================
  {
    const x0 = -27, x1 = -13, z0 = -14, z1 = -4, F = 0.12, O = { mat: 'plaster' };
    B.box('conc', -20, -0.4, -9, 14.6, 0.4 + F, 10.6, { occ: 1, tint: 0.95 }); B.aabb(x0 - 0.3, x1 + 0.3, z0 - 0.3, z1 + 0.3, -0.5, F, 'concrete');
    const win = (a, w = 1.5) => ({ a, b: a + w, y0: 0.95, y1: 2.35 });
    wall('plaster', x0, z1, 14, 3.3, 'x', { y: F, open: [win(1.2), win(4), { a: 6.6, b: 8.1, y0: 0, y1: 2.3 }, win(9.4), win(11.7, 1.4)] });
    wall('plaster', x0, z0, 14, 3.3, 'x', { y: F, open: [win(1.4), win(8.5), { a: 11.8, b: 13.1, y0: 0, y1: 2.3 }] });
    wall('plaster', x0, z0, 10, 3.3, 'z', { y: F, open: [win(1.6), win(6.4)] });
    wall('plaster', x1, z0, 10, 3.3, 'z', { y: F, jag: 1.7, rebar: 7, open: [{ a: 5, b: 6.6, y0: 0, y1: 2.0 }] });
    wall('plaster', -20.2, z0 + 0.1, 4.4, 3.1, 'z', { y: F, jag: 0.8, occ: 0.5, rebar: 3 });
    // interior darkening + upper slab with torn edge
    const pts = [[x0, z0], [x0, z1], [-20.6, z1]]; for (let i = 0; i <= 14; i++) pts.push([-19.4 + (vnoise(i * 0.7, 4) - 0.5) * 2.6 + (i > 9 ? 0.7 : 0), z1 - 10 * i / 14]);
    slab('conc', pts, 3.42, 0.24, { occ: 1, occDown: 0.3, tint: 0.85 }); B.aabb(x0, -19.9, z0, z1, 3.42, 3.66, 'concrete'); B.occl.push([x0, -19.2, z0, z1, 0.32], [-19.2, x1, z0, z1, 0.7]);
    for (let i = 0; i < 16; i++) { const z = z0 + 0.4 + i * 0.6, a = V(-20, 3.52, z), b = V(-18.9 + rr(-0.3, 0.5), 3.5 - rr(0, 0.3), z + rr(-0.1, 0.1)); rod('rust', a, b, 0.009, 5); if (rnd() < 0.6) rod('rust', b, b.clone().add(V(rr(0, 0.5), rr(-0.7, 0), rr(-0.2, 0.2))), 0.009, 5); }
    for (const z of [-11.5, -6.5]) { B.box('conc', -23.5, F, z, 0.36, 3.3, 0.36, { occ: 0.45 }); B.aabb(-23.68, -23.32, z - 0.18, z + 0.18, 0, 3.4, 'concrete'); }
    B.box('conc', -23.5, 3.12, -9, 0.3, 0.32, 9.8, { occ: 0.35 });
    // upper storey remains
    const U = 3.66; wall('plaster', x0, z1, 7, 2.9, 'x', { y: U, jag: 2.2, rebar: 5, open: [{ a: 1.4, b: 2.8, y0: 0.9, y1: 1.7 }] });
    wall('plaster', x0, z0, 10, 2.9, 'z', { y: U, jag: 1.6, rebar: 5, open: [{ a: 2.2, b: 3.6, y0: 0.9, y1: 1.6 }, { a: 6.2, b: 7.6, y0: 0.9, y1: 1.6 }] });
    wall('plaster', x0, z0, 6.4, 2.7, 'x', { y: U, jag: 2.6, rebar: 4 });
    // stairs along the back wall
    for (let i = 0; i < 17; i++) { const sx = -14.6 - i * 0.3, h = F + (i + 1) * 0.2; B.box('conc', sx, h - 0.2, z0 + 0.85, 0.32, 0.2, 1.3, { occ: 0.6, tint: 0.85 }); B.aabb(sx - 0.15, sx + 0.15, z0 + 0.2, z0 + 1.5, Math.max(0, h - 0.45), h, 'concrete'); }
    beam('conc', V(-14.5, 0.1, z0 + 0.4), V(-19.5, 3.42, z0 + 0.4), 0.18, { occ: 0.5 }); beam('conc', V(-14.5, 0.1, z0 + 1.3), V(-19.5, 3.42, z0 + 1.3), 0.18, { occ: 0.5 });
    // fallen slab pieces
    B.box('conc', -15.6, 0.5, -6.6, 3.2, 0.22, 2.4, { rx: 0.12, ry: 0.4, rz: 0.42, bevel: 0.03 }); B.aabb(-16.9, -14.3, -7.6, -5.6, 0, 0.85, 'concrete');
    rubble(-15.4, -7.4, 2.3, 60); rubble(-11.6, -11.6, 2.1, 46); rubble(-26, -2.6, 1.6, 26); rubble(-17.6, -3, 1.3, 14);
    crate(-25.8, -12.6, 0.95, 0.2, F); barrel(-21.4, -12.8, 'rust', false, F); pallet(-22, -5.4, 0.5, F);
  }
  // ================= BUILDING B: brick workshop =================
  {
    const x0 = 14, z0 = -24, F = 0.08, win = (a, w = 1.4) => ({ a, b: a + w, y0: 1.0, y1: 2.3 });
    B.box('conc', 20, -0.4, -20, 12.5, 0.4 + F, 8.5, { occ: 1, tint: 0.95 }); B.aabb(13.7, 26.3, -24.3, -15.7, -0.5, F, 'concrete');
    wall('brick', x0, -16, 12, 3.3, 'x', { y: F, jag: 0.7, open: [win(1), win(3.2), { a: 5.6, b: 8, y0: 0, y1: 2.35 }, win(9.4)] });
    wall('brick', x0, z0, 12, 3.3, 'x', { y: F, open: [win(2), win(5.2), win(8.6)] });
    wall('brick', x0, z0, 8, 3.3, 'z', { y: F, top: (s) => 3.3 - Math.max(0, s - 5) * 0.75 - (s > 5 ? 0.3 : 0), open: [{ a: 2.2, b: 3.6, y0: 0, y1: 2.2 }] });
    wall('brick', x0 + 12, z0, 8, 3.3, 'z', { y: F, open: [win(1.5), win(4.8)] });
    B.occl.push([14, 26, -24, -16, 0.42]);
    for (let i = 0; i < 6; i++) { const x = 14.3 + i * 2.28; beam('rust', V(x, 3.5, -24.2), V(x, 3.5, -15.8), 0.13); beam('rust', V(x, 3.55, -24), V(x, 4.5, -20), 0.09); beam('rust', V(x, 3.55, -16), V(x, 4.5, -20), 0.09); beam('rust', V(x, 3.5, -20), V(x, 4.5, -20), 0.07); }
    for (const [z, y] of [[-24, 3.62], [-22, 4.08], [-20, 4.56], [-18, 4.08], [-16, 3.62]]) beam('rust', V(14, y, z), V(26, y, z), 0.07);
    const sl = Math.atan2(0.95, 4); for (let i = 0; i < 12; i++) for (const s of [1, -1]) { const x = 14.5 + i; if ((s > 0 && [1, 2, 6, 7, 8].includes(i)) || (s < 0 && [4, 9].includes(i))) continue; sheet(x, 4.14 + rr(0, 0.02), -20 + s * 2.1, 1.08, 4.35, s * sl, 0, rr(-0.01, 0.01), 0.7); }
    sheet(16.2, 1.7, -17.6, 1.05, 3.6, 0.95, 0.3, 0, 0.6); sheet(12.6, 0.12 + H(12.6, -19), -19, 1.05, 3.2, 0.03, 0.8);
    B.aabb(14, 26, -24.2, -15.8, 3.45, 3.5, 'metal', true);
    bricks(13, -17, 2.6, low ? 50 : 130); bricks(21, -14.4, 2, low ? 14 : 34); rubble(13.2, -16.6, 1.7, 26, ['brick', 'conc']);
    // workbench + shelves
    B.box('wood', 23.8, F + 0.82, -23.2, 3, 0.07, 0.8, { occ: 0.5 }); for (const a of [22.5, 25.1]) for (const b of [-23.5, -22.9]) B.box('wood', a, F, b, 0.08, 0.83, 0.08, { occ: 0.4 }); B.aabb(22.3, 25.3, -23.6, -22.8, 0, 0.98, 'wood');
    crate(24.9, -17.2, 1.05, 0.1, F); crate(24.8, -18.4, 1.0, -0.12, F); crate(24.85, -17.7, 0.85, 0.3, F + 1.05); barrel(15, -22.9, 'paintB', false, F); barrel(15.7, -23.1, 'rust', false, F); let y = F; for (let i = 0; i < 4; i++) y += tyre(18.4 + rr(-0.05, 0.05), -23, y, false, 0.42);
    B.aabb(18, 18.8, -23.4, -22.6, 0, 0.75, 'dirt');
  }

  // ================= yard =================
  container(9.5, 6, 0.07, 'paintR'); container(9.7, 2.9, 0.02, 'paintB', { open: true }); container(9.3, 6.1, 0.12, 'paint', { y: H(9.5, 6) + 2.6 });
  container(-9.5, -19.5, PI / 2 + 0.06, 'paint'); container(-4.2, -31, 0.28, 'paintR', { open: true }); container(28.5, -4, PI / 2 - 0.1, 'paintB'); container(-30, 16, PI / 2 + 0.2, 'paintR'); container(8, -37, PI / 2 + 0.35, 'paintB', { L: 6.06 });
  for (const [x, z, r, l] of [[-3.2, 25, 0.1, 3], [3.4, 20.5, -0.15, 3], [-7.5, 13, 0.5, 3], [0.4, 8.2, 0.05, 3], [-5.6, 1.5, -0.2, 3], [2.8, -7, 0.12, 3], [6.3, -12.5, 1.3, 3], [-1.5, -18, 0.3, 3], [4.4, -25, -0.1, 3], [-12.4, 5.5, 1.45, 3], [18.5, 9.5, 0.7, 3], [21, -9.5, 0, 3]]) barrier(x, z, r, l);
  bags(-14, 21.5, 4.6, 5, 0.25, 0.9); bags(12.3, 24.5, 4, 5, -0.2, 0.8); bags(-1.2, -11.8, 4.4, 6, 0, 1.1); bags(-10.6, -7.6, 3.4, 5, PI / 2); bags(12.2, -29.6, 4.6, 6, 0.1, 1.0); bags(18.2, -4.6, 3.4, 5, 0.2); bags(-20.4, 5, 3.4, 4, 0.1);
  crate(4.6, 13.8, 1.1, 0.3); crate(5.85, 14.1, 1.05, 0.12); crate(5.1, 13.9, 0.9, 0.75, H(5, 13.9) + 1.08); crate(-9.6, 8.6, 1.1, 0.6); crate(-6.2, -13.4, 1.1, 0.15); crate(-6.4, -12.2, 1.05, -0.2); crate(-6.3, -12.9, 0.85, 0.4, H(-6.3, -12.9) + 1.08);
  crate(1.2, -23.8, 1.1, 0.2); crate(15.6, -34.5, 1.15, 0.5); crate(-14.5, -26, 1.1, 0.1); crate(-15.7, -26.2, 1.1, -0.1); crate(27, 8, 1.1, 0.5); crate(-23, 24, 1.1, 0.9); crate(22.6, 19.5, 1.1, 0.2);
  for (const [x, z, m, t] of [[13.4, 9.2, 'rust'], [14, 9.4, 'paintB'], [13.8, 8.6, 'rust'], [15.2, 10.6, 'paint', 1], [-3.7, 14.8, 'paintR'], [-4.3, 14.6, 'rust'], [-5.2, 16.1, 'rust', 1], [-11.4, -14.4, 'rust'], [-11.5, -15.1, 'paintB'], [3, -14.6, 'rust', 1], [6.6, -20.8, 'paint'], [7.2, -20.6, 'rust'], [7, -21.3, 'paintR'], [25.4, -8.8, 'rust'], [26, -9, 'rust'], [-26.4, 9.4, 'paintB', 1], [-27, 11, 'rust'], [1.6, -35, 'rust'], [2.2, -35.3, 'paint'], [-19.5, 30.5, 'rust', 1], [9.8, 31, 'rust'], [10.4, 30.7, 'paintR']]) barrel(x, z, m, !!t);
  for (let i = 0, y = H(7.6, 11.6); i < 5; i++, y += 0.144) pallet(7.6 + rr(-0.05, 0.05), 11.6 + rr(-0.05, 0.05), 0.2 + rr(-0.08, 0.08), y); B.solid(7.6, 11.6, 1.2, 0.8, 0, H(7.6, 11.6) + 0.72, 0.2, 'wood');
  pallet(-8.3, 10.2, 1.1); pallet(3.3, 15.8, 0.6); pallet(-12.6, -18, 0.2, H(-12.6, -18) + 0.35, 1.15); pallet(16.5, -1, 1.9); pallet(6.2, -33, 0.4);
  for (const [x, z, n] of [[-16.6, 13.4, 3], [-17.9, 13, 2], [20.4, 3.2, 4], [21.7, 2.6, 2], [-2.7, -25.8, 2], [11.8, -10.6, 3]]) { let y = H(x, z); const y0 = y; for (let i = 0; i < n; i++) y += tyre(x + rr(-0.07, 0.07), z + rr(-0.07, 0.07), y); B.aabb(x - 0.46, x + 0.46, z - 0.46, z + 0.46, y0, y, 'dirt'); B.occl.push([x - 0.5, x + 0.5, z - 0.5, z + 0.5, 0.25]); }
  tyre(-15.4, 14.4, undefined, true); tyre(19.2, 1.4, undefined, true);
  // concrete pipes
  for (const [x, y, z] of [[-31, 0, 1], [-31, 0, 3.05], [-31, 1.45, 2.02]]) { const s = new THREE.Shape(); s.absarc(0, 0, 0.8, 0, 2 * PI); const h = new THREE.Path(); h.absarc(0, 0, 0.66, 0, 2 * PI, true); s.holes.push(h); const g = new THREE.ExtrudeGeometry(s, { depth: 2.6, curveSegments: low ? 14 : 26, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelOffset: -0.015, bevelSegments: 1 }); const gy = H(-31, 2); B.add(g, 'conc', mtx(x - 1.3, gy + 0.78 + y * 0.96, z, 0, PI / 2), { tint: 0.85 }); if (!y) B.aabb(x - 1.3, x + 1.3, z - 0.75, z + 0.75, gy - 0.3, gy + 1.55, 'concrete'); else B.aabb(x - 1.3, x + 1.3, z - 0.7, z + 0.7, gy + 1.5, gy + 2.9, 'concrete'); }
  B.occl.push([-32.3, -29.7, 0.2, 3.9, 0.15]);

  // ================= silos + conveyor (landmark) =================
  for (const [x, z, r, h, m] of [[3.5, -47, 2.9, 13, 'roof'], [10.2, -48.5, 2.9, 11.5, 'rust']]) {
    const y = H(x, z) + 1.6, top = y + h; for (let k = 0; k < 6; k++) { const a = k * PI / 3 + 0.2, p = V(x + Math.cos(a) * r * 0.9, y - 2.4, z + Math.sin(a) * r * 0.9); beam('rust', p, p.clone().setY(y + 0.4), 0.2); }
    const S = 40, rings = Math.round(h / 1.3), g = new THREE.CylinderGeometry(r, r, h, S, rings * 2, true), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const row = Math.floor(i / (S + 1)); u.setXY(i, u.getX(i) * 2 * PI * r / 1.7, p.getY(i) / 1.7); } B.add(g, m, mtx(x, y + h / 2, z), { uv: 'keep', tint: m === 'roof' ? 0.8 : 1 });
    for (let k = 0; k <= rings; k++) { const t = new THREE.TorusGeometry(r + 0.01, 0.045, 6, S); B.add(t, 'rust', mtx(x, y + k * h / rings, z, PI / 2)); }
    const f = new THREE.CylinderGeometry(r, 0.5, 1.4, S, 1, true); B.add(f, 'rust', mtx(x, y - 0.68, z), { occ: 0.6 });
    // flat deck with a railing and a filling hatch
    B.add(new THREE.CylinderGeometry(r, r, 0.1, S), 'rust', mtx(x, top - 0.05, z), { tint: 0.85 });
    B.add(cyl(0.5, 16), 'rust', mtx(x - 0.6, top + 0.17, z - 1, 0, 0, 0, V(1, 0.34, 1))); B.aabb(x - 1.05, x - 0.15, z - 1.45, z - 0.55, top, top + 0.34, 'metal');
    Z.ring(x, z, r - 0.07, top, 22, PI / 2, 0.42);
    Z.disc(x, z, r, y - 0.4, top, 'metal'); Z.disc(x, z, 1.7, y - 1.4, y - 0.4, 'metal'); Z.disc(x, z, 0.7, y - 2.4, y - 1.4, 'metal');
    for (let k = 0; k < 6; k++) { const a = k * PI / 3 + 0.2, lx = x + Math.cos(a) * r * 0.9, lz = z + Math.sin(a) * r * 0.9; B.aabb(lx - 0.1, lx + 0.1, lz - 0.1, lz + 0.1, y - 2.4, y, 'metal'); }
    Z.ladder(x, z + r + 0.14, 0, 1, H(x, z + r + 0.5), top);
    B.occl.push([x - r, x + r, z - r, z + r, 0.3]);
  }
  { const a = V(-24, H(-24, -42) + 2.2, -42), b = V(0.7, H(3.5, -47) + 17.4, -47); lattice(a, b, 1.3, 20, 'rust', 0.1); const d = b.clone().sub(a); for (let i = 0; i < 13; i++) { const c = a.clone().addScaledVector(d, (i + 0.5) / 13); if (i === 4 || i === 9) continue; B.add(new THREE.BoxGeometry(1.5, d.length() / 13 - 0.03, 0.03), 'roof', new THREE.Matrix4().extractRotation(between(a, b)).setPosition(c.add(V(0, 0.78, 0))), { tint: 0.7 }); }
    for (const t of [0.3, 0.68]) { const c = a.clone().addScaledVector(d, t), y = H(c.x, c.z); lattice(V(c.x, y - 0.3, c.z), V(c.x, c.y - 0.6, c.z), 1.0, Math.max(3, Math.round((c.y - y) / 1.4)), 'rust', 0.1); B.aabb(c.x - 0.6, c.x + 0.6, c.z - 0.6, c.z + 0.6, y, c.y, 'metal'); }
    const y = H(-25, -42); B.box('rust', -25.4, y, -42, 3, 2.6, 2.6, { solid: 'metal', bevel: 0.03 }); B.add(new THREE.CylinderGeometry(2.6, 1.2, 1.7, 4, 1, true).rotateY(PI / 4), 'rust', mtx(-25.4, y + 3.4, -42)); B.occl.push([-27, -24, -43.4, -40.6, 0.2]); }

  // ================= power line =================
  { const tops = []; for (const [x, z] of [[-37, 102], [-36, 72], [-36, 44], [-34.5, 20], [-35, -5], [-33.5, -30], [-34, -56], [-36, -84], [-38, -112]]) { const y = H(x, z), lx = rr(-0.25, 0.25), lz = rr(-0.2, 0.2); B.add(cyl(0.15, 10, 0.1), 'wood', between(V(x, y - 0.4, z), V(x + lx, y + 8.6, z + lz)), { swap: true, tint: 0.55 }); const c = V(x + lx, y + 8, z + lz); B.box('wood', c.x, c.y, c.z, 2.1, 0.12, 0.1, { tint: 0.55 }); const t = []; for (const k of [-0.9, 0, 0.9]) { B.add(cyl(0.045, 8, 0.03), 'conc', mtx(c.x + k, c.y + 0.2, c.z, 0, 0, 0, V(1, 0.18, 1))); t.push(V(c.x + k, c.y + 0.28, c.z)); } tops.push(t); rod('rust', V(x + lx * 0.8, y + 7.4, z), c.clone().add(V(0.7, 0, 0)), 0.018, 5); B.aabb(x - 0.14, x + 0.14, z - 0.14, z + 0.14, y, y + 8, 'wood'); }
    for (let i = 0; i < tops.length - 1; i++) for (let k = 0; k < 3; k++) { if (i === 4 && k === 2) continue; const a = tops[i][k], b = tops[i + 1][k], pts = [], sag = rr(0.9, 1.4); for (let s = 0; s <= 10; s++) { const t = s / 10; pts.push(a.clone().lerp(b, t).add(V(0, -sag * 4 * t * (1 - t), 0))); } B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.018, 4), 'rubber', new THREE.Matrix4(), { tint: 0.7 }); }
    const a = tops[4][2], e = V(-28.6, H(-28.6, -7) + 0.03, -7), pts = [a, a.clone().lerp(e, 0.35).add(V(0, -2.6, 0)), a.clone().lerp(e, 0.7).setY(0.9), e]; B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.018, 4), 'rubber', new THREE.Matrix4(), { tint: 0.7 }); }

  // ================= chain-link fence =================
  fence(B, scene, tex, rod, H);

  // ================= boulders and quarry edge =================
  aside(() => { for (let i = 0; i < (low ? 60 : 125); i++) { const a = rnd() * 6.283, c = Math.cos(a), s = Math.sin(a), k = Math.min((BX + 2) / Math.max(Math.abs(c), 1e-3), (BZ + 2) / Math.max(Math.abs(s), 1e-3)) + rr(0, 13), x = c * k, z = s * k; if (z > BZ - 8 && Math.abs(x) < 9) continue; const r = rr(0.35, 1) ** 2 * 2.3 + 0.2; boulder(x, z, r, false, r > 1 ? undefined : 2); if (rnd() < 0.6) for (let j = 0; j < 3; j++) boulder(x + rr(-1.8, 1.8) * r, z + rr(-1.8, 1.8) * r, rr(0.12, 0.4), false, 1); } });
  for (const [x, z, r] of [[-24, 34, 1.5], [29, 32, 1.3], [32, 22, 1.7], [-33, 30, 1.2], [31, -30, 1.8], [-29, -31, 1.4], [-17, -37, 1.1], [23.5, -40, 1.3], [33.5, -14, 1.1], [16.5, 16.4, 0.9]]) { boulder(x, z, r); boulder(x + r * 1.1, z + r * 0.5, r * 0.4, false, 2); boulder(x - r * 0.5, z + r, r * 0.25, false, 1); }
  buildShelters(B, bags);
  buildHouse(B, { Z, crate, barrel, bags });
  buildZones(B, { Z, wall, slab, rubble, bricks, barrel, crate, pallet, barrier, bags, tyre, container, lattice, sheet, boulder, rockGeo, rod, beam, cyl, low });
  rubble(-8, 27, 1.3, 16, ['conc', 'rock']); rubble(24.5, 13.5, 2, 34, ['conc', 'rock']); rubble(-22, -21, 2.4, 40, ['conc', 'plaster', 'rock']); rubble(12, -3.5, 1.2, 14, ['conc']);
}

function fence(B, scene, tex, rod, H) {
  const N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d');
  c.strokeStyle = '#8b8680'; c.lineWidth = 9; c.lineCap = 'round'; for (const o of [-N, 0, N]) { c.beginPath(); c.moveTo(o - 9, -9); c.lineTo(o + N + 9, N + 9); c.moveTo(o + N + 9, -9); c.lineTo(o - 9, N + 9); c.stroke(); }
  c.strokeStyle = '#c9c0b2'; c.lineWidth = 2.5; for (const o of [-N, 0, N]) { c.beginPath(); c.moveTo(o, -3); c.lineTo(o + N, N - 3); c.moveTo(o + N, -3); c.lineTo(o, N - 3); c.stroke(); }
  // opaque colour everywhere so mipmaps do not darken; alpha from the drawing
  const im = c.getImageData(0, 0, N, N), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 125; d[i + 1] = 118; d[i + 2] = 108; d[i + 3] = 1; } c.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, alphaTest: 0.02, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.55 });
  const runs = [[[38, 36], [38, 27]], [[38, -17], [38, -32]], [[-38, 36], [-38, 24]], [[-38, -14], [-38, -29]],
    ...[-1, 1].flatMap((q) => [[[q * (BX + 0.6), -BZ + 6], [q * (BX + 0.6), BZ - 6]], [[-BX + 6, q * (BZ + 0.6)], [BX - 6, q * (BZ + 0.6)]], [[q * (BX + 0.6), BZ - 6], [q * (BX - 6), BZ + 0.6]], [[q * (BX + 0.6), -BZ + 6], [q * (BX - 6), -BZ - 0.6]]])], pos = [], uv = [], idx = [];
  for (const [a, b] of runs) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 3); let prev = null, broke = false;
    for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n, y = H(x, z), down = rnd() < 0.14, lx = rr(-0.12, 0.12) + (down ? rr(0.7, 1.3) * (rnd() < 0.5 ? 1 : -1) : 0), p = new THREE.Vector3(x, y - 0.2, z), q = new THREE.Vector3(x + lx, y + 2.1 - Math.abs(lx) * 0.35, z + rr(-0.1, 0.1)); rod('rust', p, q, 0.032, 8);
      if (prev && rnd() > 0.1) { const k = pos.length / 3; pos.push(prev.p.x, prev.p.y + 0.2, prev.p.z, p.x, p.y + 0.2, p.z, q.x, q.y, q.z, prev.q.x, prev.q.y, prev.q.z); const w = L / n / 0.075; uv.push(0, 0, w, 0, w, 28, 0, 28); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); rod('rust', prev.q, q, 0.018, 6); if (!down) B.aabb(Math.min(x, prev.p.x) - 0.05, Math.max(x, prev.p.x) + 0.05, Math.min(z, prev.p.z) - 0.05, Math.max(z, prev.p.z) + 0.05, y - 0.3, y + 2, 'metal', true); }
      prev = { p, q }; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.name = 'fence'; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 2; scene.add(m);
}
