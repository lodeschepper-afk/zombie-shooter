// Static shells and furnishing of the two safehouses. Doors, lamps, signs and stored weapons live in safehouse.js.
// Local frame: +u is the door side, v runs along the front wall. World = centre + dir * (u, v).
import * as THREE from 'three';
import { box, between, mtx, rr } from './world-kit.js';

export const SHELTERS = [
  { id: 'zuid', name: 'Safehouse South', x: -13.5, z: 36.5, dir: 1, wall: 'conc', lining: 'plaster' },
  { id: 'noord', name: 'Safehouse North', x: 22.5, z: -33.5, dir: -1, wall: 'brick', lining: 'conc' },
  { id: 'west', name: 'Safehouse West', x: -60, z: -2, dir: 1, wall: 'plaster', lining: 'conc' },
];
export const DIM = { U: 3.5, V: 2.8, T: 0.3, H: 2.7, F: 0.1, doorW: 1.5, doorH: 2.2 }; // half extents, wall, room height, floor, doorway
export const inShelter = (x, z, m = 0) => SHELTERS.some((s) => Math.abs(x - s.x) < DIM.U + m && Math.abs(z - s.z) < DIM.V + m);

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildShelters(B, bags, list = SHELTERS) {
  for (const S of list) build(B, S, bags);
}

function build(B, S, bags) {
  const { U, V, T, H, F, doorW, doorH } = DIM, d = S.dir, ry = d > 0 ? 0 : Math.PI, y0 = B.h(S.x, S.z), DK = 0.34;
  S.y = y0 + F;
  const X = (u) => S.x + d * u, Z = (v) => S.z + d * v;
  // box by local extents, y relative to the floor
  const bx = (mat, u0, u1, v0, v1, a, b, o = {}) => {
    const w = u1 - u0, l = v1 - v0;
    B.add(box(w, b - a, l, o.bevel ?? 0.012), mat, mtx(X((u0 + u1) / 2), S.y + (a + b) / 2, Z((v0 + v1) / 2), 0, ry), o);
    if (o.solid) B.aabb(Math.min(X(u0), X(u1)), Math.max(X(u0), X(u1)), Math.min(Z(v0), Z(v1)), Math.max(Z(v0), Z(v1)), S.y + a, S.y + b, o.solid);
  };
  const rod = (mat, a, b, r, o = {}) => B.add(new THREE.CylinderGeometry(r, r, 1, 7), mat, between(V3(X(a[0]), S.y + a[1], Z(a[2])), V3(X(b[0]), S.y + b[1], Z(b[2]))), o);

  // foundation and floor
  bx('conc', -U - 0.25, U + 0.25, -V - 0.25, V + 0.25, -0.6, 0, { solid: 'concrete', tint: 0.9 });
  bx('conc', -U + T, U - T, -V + T, V - T, -0.02, 0.012, { occ: DK, tint: 0.7 });
  bx('conc', U + 0.2, U + 1.1, -1.1, 1.1, -0.5, -0.05, { solid: 'concrete', tint: 0.95 });

  // Walls: outer skin plus a darker inner lining. Gun slits are too narrow for anything but bullets.
  const slit = { a: 1.44, b: 1.68, w: 0.55 };
  const wall = (axis, side, from, to, holes) => { // axis 'u' = wall at constant u
    const seg = (p, q, a, b) => { if (q - p < 0.01 || b - a < 0.01) return;
      const place = (mat, n0, n1, o) => axis === 'u' ? bx(mat, Math.min(side * n0, side * n1), Math.max(side * n0, side * n1), p, q, a, b, o) : bx(mat, p, q, Math.min(side * n0, side * n1), Math.max(side * n0, side * n1), a, b, o);
      const E = axis === 'u' ? U : V;
      place(S.wall, E - T + 0.03, E, { solid: 'concrete', bevel: 0.006, tint: 0.92 });
      place(S.lining, E - T, E - T + 0.031, { occ: DK, bevel: 0.002, tint: 0.95 }); };
    let p = from;
    for (const h of holes) { seg(p, h.p, 0, H); seg(h.p, h.q, 0, h.a); seg(h.p, h.q, h.b, H); p = h.q; }
    seg(p, to, 0, H);
  };
  const sl = (c) => ({ p: c - slit.w, q: c + slit.w, a: slit.a, b: slit.b });
  wall('u', 1, -V, V, [sl(-1.72), { p: -doorW / 2, q: doorW / 2, a: 0, b: doorH }]);
  wall('u', -1, -V, V, []);
  wall('v', 1, -U + T, U - T, [sl(1.6)]);
  wall('v', -1, -U + T, U - T, [sl(-1.6)]);
  // thin collider lids keep the solid lining flush: the outer skin leaves 3 cm that nobody notices
  const frame = (axis, side, c) => { const E = (axis === 'u' ? U : V), w = slit.w + 0.07;
    for (const [p, q, a, b] of [[c - w, c + w, slit.a - 0.08, slit.a], [c - w, c + w, slit.b, slit.b + 0.08], [c - w, c - w + 0.07, slit.a, slit.b], [c + w - 0.07, c + w, slit.a, slit.b]])
      axis === 'u' ? bx('rust', E - 0.03, E + 0.035, p, q, a, b, { tint: 0.8, bevel: 0.006 }) : bx('rust', p, q, side > 0 ? E - 0.03 : -E - 0.035, side > 0 ? E + 0.035 : -E + 0.03, a, b, { tint: 0.8, bevel: 0.006 }); };
  frame('u', 1, -1.72); frame('v', 1, 1.6); frame('v', -1, -1.6);
  // welded plates where windows used to be
  for (const side of [1, -1]) { const c = side > 0 ? -1.4 : 1.3, a = side > 0 ? V : -V - 0.05;
    bx('paint', c - 0.75, c + 0.75, a, a + 0.05, 0.85, 2.15, { tint: 0.62 });
    for (const q of [-0.68, 0, 0.68]) for (const h of [0.93, 1.5, 2.07]) bx('rust', c + q - 0.02, c + q + 0.02, side > 0 ? V + 0.05 : -V - 0.07, side > 0 ? V + 0.07 : -V - 0.05, h - 0.02, h + 0.02, { bevel: 0.006 });
    bx('rust', c - 0.8, c + 0.8, side > 0 ? V + 0.05 : -V - 0.09, side > 0 ? V + 0.09 : -V - 0.05, 1.18, 1.25, {}); bx('rust', c - 0.8, c + 0.8, side > 0 ? V + 0.05 : -V - 0.09, side > 0 ? V + 0.09 : -V - 0.05, 1.76, 1.83, {}); }

  // roof
  bx('conc', -U - 0.22, U + 0.22, -V - 0.22, V + 0.22, H, H + 0.24, { solid: 'concrete', occDown: DK, tint: 0.9 });
  for (const a of [-1, 1]) { bx('conc', a > 0 ? U + 0.04 : -U - 0.22, a > 0 ? U + 0.22 : -U - 0.04, -V - 0.22, V + 0.22, H + 0.24, H + 0.44, { tint: 0.85 }); bx('conc', -U, U, a > 0 ? V + 0.04 : -V - 0.22, a > 0 ? V + 0.22 : -V - 0.04, H + 0.24, H + 0.44, { tint: 0.85 }); }
  for (const u of [-1.5, 0.9]) bx('rust', u - 0.07, u + 0.07, -V + T, V - T, H - 0.17, H, { occ: DK });
  // aerial, vent and cable on the roof
  rod('rust', [-2.7, H + 0.2, -2], [-2.7, H + 3.4, -2], 0.025); for (const h of [2.4, 2.8, 3.2]) rod('rust', [-2.7, H + h, -2.5 + (h - 2.4) * 0.3], [-2.7, H + h, -1.5 - (h - 2.4) * 0.3], 0.01);
  bx('rust', -0.6, 0, 1.2, 1.8, H + 0.24, H + 0.72, { tint: 0.8 }); bx('rust', -0.7, 0.1, 1.1, 1.9, H + 0.72, H + 0.78, {});
  rod('rubber', [-2.7, H + 0.4, -2], [U + 0.05, H + 0.46, -1], 0.014); rod('rubber', [U + 0.05, H + 0.46, -1], [U + 0.05, 2.45, -0.95], 0.014);

  // doorway: steel frame, rail for the sliding door, canopy
  const w = doorW / 2;
  bx('rust', U - T - 0.02, U + 0.04, -w - 0.09, -w, 0, doorH + 0.09, { tint: 0.75 }); bx('rust', U - T - 0.02, U + 0.04, w, w + 0.09, 0, doorH + 0.09, { tint: 0.75 }); bx('rust', U - T - 0.02, U + 0.04, -w, w, doorH, doorH + 0.09, { tint: 0.75 });
  bx('rust', U + 0.05, U + 0.17, -w - 0.15, 2.72, doorH + 0.16, doorH + 0.24, { tint: 0.7 }); bx('rust', U - 0.01, U + 0.06, -w - 0.15, 2.72, doorH + 0.12, doorH + 0.28, { tint: 0.8 });
  bx('roof', U, U + 0.62, -w - 0.4, 2.76, doorH + 0.36, doorH + 0.4, { tint: 0.7 });

  // sandbags beside the entrance
  bags(X(U + 0.72), Z(-2.05), 1.7, 5, Math.PI / 2); bags(X(-1.4), Z(V + 0.65), 2.4, 3, 0);

  // ---- furnishing ----
  const o = (t = 1, e = {}) => ({ occ: 0.45, tint: t, ...e });
  // locker: open steel cabinet against the back wall
  const L0 = -U + T, lk = [-2.25, -0.55];
  bx('paint', L0, L0 + 0.03, lk[0], lk[1], 0, 2.05, o(0.55)); for (const v of [lk[0], lk[1] - 0.03]) bx('paint', L0, L0 + 0.46, v, v + 0.03, 0, 2.05, o(0.6));
  for (const h of [0.03, 0.42, 2.02]) bx('paint', L0, L0 + 0.46, lk[0], lk[1], h, h + 0.03, o(0.6));
  bx('wood', L0 + 0.05, L0 + 0.12, lk[0] + 0.05, lk[1] - 0.05, 1.42, 1.49, o(0.6));
  for (const [v, s] of [[lk[0], -1], [lk[1], 1]]) bx('paint', L0 + 0.46, L0 + 0.49, s < 0 ? v - 0.02 : v - 0.62, s < 0 ? v + 0.62 : v + 0.02, 0.03, 0.4, o(0.6));
  B.aabb(...ext(X(L0), X(L0 + 0.5)), ...ext(Z(lk[0]), Z(lk[1])), S.y, S.y + 2.05, 'metal');
  // cot along +v
  const c0 = -2.5, c1 = -0.55, cv = V - T - 0.82;
  for (const u of [c0, c1]) for (const v of [cv, V - T - 0.08]) bx('rust', u - 0.02, u + 0.02, v - 0.02, v + 0.02, 0, 0.42, o());
  bx('rust', c0, c1, cv - 0.02, cv + 0.02, 0.36, 0.4, o()); bx('rust', c0, c1, V - T - 0.1, V - T - 0.06, 0.36, 0.4, o());
  bx('sack', c0 + 0.02, c1 - 0.02, cv + 0.01, V - T - 0.08, 0.38, 0.5, o(0.75, { bevel: 0.05 })); bx('sack', c0 + 0.06, c0 + 0.42, cv + 0.1, V - T - 0.16, 0.49, 0.6, o(1.1, { bevel: 0.05 })); bx('sack', c1 - 0.6, c1 - 0.05, cv, V - T - 0.09, 0.49, 0.56, o([0.5, 0.56, 0.42], { bevel: 0.025 }));
  B.aabb(...ext(X(c0), X(c1)), ...ext(Z(cv), Z(V - T)), S.y, S.y + 0.52, 'dirt');
  // shelves along -v with cans, boxes and jerrycans
  const s0 = 0.35, s1 = 2.35, sv = -V + T;
  for (const u of [s0, s1]) for (const v of [sv + 0.02, sv + 0.4]) bx('rust', u - 0.018, u + 0.018, v - 0.018, v + 0.018, 0, 1.38, o());
  for (const h of [0.12, 0.68, 1.24]) { bx('wood', s0 - 0.03, s1 + 0.03, sv, sv + 0.43, h, h + 0.03, o(0.75));
    let u = s0 + 0.08; while (u < s1 - 0.3) { const k = rr(0, 1), t = u;
      if (k < 0.45) { const n = 2 + (rr(0, 3) | 0); for (let i = 0; i < n && u < s1 - 0.1; i++, u += 0.105) for (const v of [0.12, 0.26]) B.add(new THREE.CylinderGeometry(0.046, 0.046, 0.12, 10), rr(0, 1) < 0.5 ? 'paintR' : 'paint', mtx(X(u + 0.05), S.y + h + 0.09, Z(sv + v)), o(rr(0.7, 1.1))); }
      else if (k < 0.8) { const q = rr(0.26, 0.4), hh = rr(0.16, 0.3); bx('wood', t, t + q, sv + 0.05, sv + 0.36, h + 0.03, h + 0.03 + hh, o(rr(0.85, 1.25))); u += q; }
      else { bx(rr(0, 1) < 0.5 ? 'paintB' : 'paint', t, t + 0.17, sv + 0.06, sv + 0.38, h + 0.03, h + 0.4, o(0.8, { bevel: 0.03 })); u += 0.17; }
      u += rr(0.05, 0.16); } }
  B.aabb(...ext(X(s0 - 0.03), X(s1 + 0.03)), ...ext(Z(sv), Z(sv + 0.43)), S.y, S.y + 1.36, 'wood');
  // small table with radio in the front corner (+v), stool of crates
  bx('wood', 1.7, 2.9, V - T - 0.6, V - T - 0.02, 0.72, 0.76, o(0.8)); for (const u of [1.76, 2.84]) for (const v of [V - T - 0.54, V - T - 0.08]) bx('wood', u - 0.03, u + 0.03, v - 0.03, v + 0.03, 0, 0.72, o(0.7));
  bx('paint', 2.3, 2.72, V - T - 0.42, V - T - 0.12, 0.76, 1.02, o(0.5, { bevel: 0.02 })); bx('rust', 2.36, 2.5, V - T - 0.43, V - T - 0.41, 0.83, 0.95, o(0.5)); rod('rust', [2.65, 1.02, V - T - 0.2], [2.72, 1.6, V - T - 0.16], 0.004); bx('paintR', 1.85, 1.95, V - T - 0.4, V - T - 0.3, 0.76, 0.86, o(0.9));
  B.aabb(...ext(X(1.7), X(2.9)), ...ext(Z(V - T - 0.6), Z(V - T)), S.y, S.y + 0.76, 'wood');
  bx('wood', 0.75, 1.2, V - T - 0.5, V - T - 0.05, 0, 0.42, o(0.8, { solid: 'wood' }));
  // station cabinet on the back wall
  bx('plaster', L0, L0 + 0.2, 0.42, 1.12, 1.05, 1.85, o(1.5, { occ: 0.75, bevel: 0.015 }));

  B.occl.push([S.x - U - 0.2, S.x + U + 0.2, S.z - V - 0.2, S.z + V + 0.2, 0.31]);
}
const ext = (a, b) => [Math.min(a, b), Math.max(a, b)];
