// The house: a hall with rooms on both sides, windows to shoot through, two entrances and a ladder to the flat roof.
// Local frame: u = x, v = z from the centre. The door leaves live in safehouse.js.
import * as THREE from 'three';
import { box, between, mtx, rr } from './world-kit.js';

export const HOUSE = { id: 'huis', name: 'The house', x: 14.6, z: 38, U: 6.8, V: 5.4, T: 0.26, H: 2.9, F: 0.1, W: 1.15, doorH: 2.2, y: 0.1 };
/** Doorways with a leaf. axis: direction of the normal. s: side of the wall the leaf hangs on. h: jamb with the hinge. */
export const HOUSE_DOORS = [
  { id: 'huis-voor', axis: 'u', at: -6.67, c: 0, w: 1.5, s: 1, h: 1, col: 0x4c5f52 },
  { id: 'huis-achter', axis: 'u', at: 6.67, c: 0, w: 1.5, s: -1, h: -1, col: 0x4c5f52 },
  { id: 'huis-kamer', axis: 'v', at: -1.15, c: -3.4, w: 1.4, s: -1, h: -1, col: 0x6d4b30 },
  { id: 'huis-slaap', axis: 'v', at: 1.15, c: -4.3, w: 1.4, s: 1, h: 1, col: 0x6d4b30 },
  { id: 'huis-berging', axis: 'v', at: 1.15, c: 3.7, w: 1.4, s: 1, h: 1, col: 0x6d4b30 },
];
/** Lamps: u, v. The first one also stands for the real light. */
export const HOUSE_LAMPS = [[0, 0], [-3.2, -3.2], [3.6, -3.2], [-3.4, 3.2], [3.2, 3.2]];
export const inHouse = (x, z, m = 0) => Math.abs(x - HOUSE.x) < HOUSE.U + m && Math.abs(z - HOUSE.z) < HOUSE.V + m;

export function buildHouse(B, { Z, crate, barrel, bags }) {
  const { U, V, T, H, W, doorH } = HOUSE, y0 = B.h(HOUSE.x, HOUSE.z) + HOUSE.F, DK = 0.5; HOUSE.y = y0;
  const X = (u) => HOUSE.x + u, ZZ = (v) => HOUSE.z + v;
  const bx = (mat, u0, u1, v0, v1, a, b, o = {}) => {
    B.add(box(u1 - u0, b - a, v1 - v0, o.bevel ?? 0.012), mat, mtx(X((u0 + u1) / 2), y0 + (a + b) / 2, ZZ((v0 + v1) / 2)), o);
    if (o.solid) B.aabb(X(u0), X(u1), ZZ(v0), ZZ(v1), y0 + a, y0 + b, o.solid);
  };
  const rod = (mat, a, b, r, o = {}) => B.add(new THREE.CylinderGeometry(r, r, 1, 7), mat, between(new THREE.Vector3(X(a[0]), y0 + a[1], ZZ(a[2])), new THREE.Vector3(X(b[0]), y0 + b[1], ZZ(b[2]))), o);

  // floor: concrete outside, boards inside
  bx('conc', -U - 0.2, U + 0.2, -V - 0.2, V + 0.2, -0.7, 0, { solid: 'concrete', tint: 0.9 });
  for (let i = 0, n = 22; i < n; i++) { const a = -V + T + (2 * V - 2 * T) * i / n, b = a + (2 * V - 2 * T) / n; bx('wood', -U + T, U - T, a + 0.004, b - 0.004, -0.02, 0.014 + rr(0, 0.003), { occ: DK, tint: rr(0.6, 0.78), bevel: 0.003 }); }
  for (const s of [-1, 1]) bx('conc', s > 0 ? U + 0.2 : -U - 1.3, s > 0 ? U + 1.3 : -U - 0.2, -1.2, 1.2, -0.5, -0.05, { solid: 'concrete', tint: 0.95 });

  // walls: pieces around the holes { p, q, a, b }
  const run = (from, to, holes, put) => { let p = from; const seg = (p, q, a, b) => { if (q - p > 0.01 && b - a > 0.01) put(p, q, a, b); };
    for (const h of holes) { seg(p, h.p, 0, H); seg(h.p, h.q, 0, h.a); seg(h.p, h.q, h.b, H); p = h.q; } seg(p, to, 0, H); };
  const win = (c, w = 0.75) => ({ p: c - w, q: c + w, a: 1.0, b: 2.1, win: true }), hole = (c, w) => ({ p: c - w / 2, q: c + w / 2, a: 0, b: doorH });
  const outer = (axis, s, holes) => { const E = axis === 'u' ? U : V, L = axis === 'u' ? V : U - T;
    const at = (mat, n0, n1, p, q, a, b, o) => { const lo = Math.min(s * n0, s * n1), hi = Math.max(s * n0, s * n1); axis === 'u' ? bx(mat, lo, hi, p, q, a, b, o) : bx(mat, p, q, lo, hi, a, b, o); };
    run(-L, L, holes, (p, q, a, b) => { at('brick', E - T + 0.03, E, p, q, a, b, { bevel: 0.005, tint: 1.05 }); at('plaster', E - T, E - T + 0.031, p, q, a, b, { occ: DK, bevel: 0.002, tint: 1.05 }); });
    // colliders over the full thickness
    run(-L, L, holes, (p, q, a, b) => { const lo = Math.min(s * (E - T), s * E), hi = Math.max(s * (E - T), s * E); axis === 'u' ? B.aabb(X(lo), X(hi), ZZ(p), ZZ(q), y0 + a, y0 + b, 'concrete') : B.aabb(X(p), X(q), ZZ(lo), ZZ(hi), y0 + a, y0 + b, 'concrete'); });
    for (const h of holes) { const o = { tint: h.win ? 1.25 : 0.8, bevel: 0.006 }, f = 0.07;
      for (const [p, q, a, b] of [[h.p - f, h.p, h.a, h.b + f], [h.q, h.q + f, h.a, h.b + f], [h.p, h.q, h.b, h.b + f]]) at('wood', E - T - 0.02, E + 0.025, p, q, a, b, o);
      if (h.win) { at('conc', E - T - 0.05, E + 0.09, h.p - 0.1, h.q + 0.1, h.a - 0.07, h.a, { tint: 1 }); // sill, a cross bar and a loose board
        const m = (h.p + h.q) / 2; at('wood', E - 0.15, E - 0.11, m - 0.018, m + 0.018, h.a, h.b, o); } } };
  outer('u', -1, [win(-3.3), hole(0, 1.5), win(3.3)]);
  outer('u', 1, [win(-3.3), hole(0, 1.5)]);
  outer('v', -1, [win(-4.6), win(-1.6), win(2.4), win(5.1, 0.6)]);
  outer('v', 1, [win(-3.6), win(1.6, 0.6), win(4.6, 0.6)]);

  const inner = (axis, c, from, to, holes, t = 0.16) => { const at = (mat, w, p, q, a, b, o) => axis === 'u' ? bx(mat, c - w, c + w, p, q, a, b, o) : bx(mat, p, q, c - w, c + w, a, b, o);
    run(from, to, holes, (p, q, a, b) => at('plaster', t / 2, p, q, a, b, { solid: 'concrete', occ: DK, bevel: 0.004, tint: 1 }));
    for (const h of holes) for (const [p, q, a, b] of [[h.p - 0.07, h.p, 0, h.b + 0.07], [h.q, h.q + 0.07, 0, h.b + 0.07], [h.p, h.q, h.b, h.b + 0.07]]) at('wood', t / 2 + 0.015, p, q, a, b, { occ: 0.6, tint: 0.7, bevel: 0.006 }); };
  const E = U - T, G = V - T;
  inner('v', -W, -E, E, [hole(-3.4, 1.4), hole(3.7, 1.5)]);  // living room | hall, kitchen | hall
  inner('v', W, -E, E, [hole(-4.3, 1.4), hole(3.7, 1.4)]);   // bedroom, store room
  inner('u', 0.5, -G, -W - 0.08, [hole(-3.9, 1.5)]);           // living room | kitchen
  inner('u', -0.4, W + 0.08, G, []);

  // roof with a low edge, open at the ladder
  bx('conc', -U - 0.3, U + 0.3, -V - 0.3, V + 0.3, H, H + 0.22, { solid: 'concrete', occDown: 0.5, tint: 0.88 });
  const R = H + 0.22, lv = 3.3, edge = (u0, u1, v0, v1) => bx('conc', u0, u1, v0, v1, R, R + 0.32, { solid: 'concrete', tint: 0.82 });
  edge(-U - 0.3, U + 0.3, -V - 0.3, -V - 0.1); edge(-U - 0.3, U + 0.3, V + 0.1, V + 0.3); edge(-U - 0.3, -U - 0.1, -V - 0.1, V + 0.1); edge(U + 0.1, U + 0.3, -V - 0.1, lv - 0.5); edge(U + 0.1, U + 0.3, lv + 0.5, V + 0.1);
  bx('brick', 3, 3.9, -3.6, -2.7, R, R + 1.5, { solid: 'concrete' }); bx('conc', 2.92, 3.98, -3.68, -2.62, R + 1.5, R + 1.6, { solid: 'concrete' });
  Z.ladder(X(U + 0.42), ZZ(lv), 1, 0, B.h(X(U + 1), ZZ(lv)), y0 + R, { id: 'huis' });
  // porch
  bx('roof', -U - 1.35, -U, -1.35, 1.35, 2.5, 2.56, { solid: 'metal', occDown: 0.6, tint: 0.8 }); for (const v of [-1.25, 1.25]) { bx('wood', -U - 1.28, -U - 1.18, v - 0.05, v + 0.05, -0.1, 2.5, { solid: 'wood', tint: 0.9 }); }

  // ---- furniture: a few large, readable pieces ----
  const o = (t = 1, e = {}) => ({ occ: 0.6, tint: t, ...e }), F = (u0, u1, v0, v1, a, b, s = 'wood') => B.aabb(X(u0), X(u1), ZZ(v0), ZZ(v1), y0 + a, y0 + b, s);
  const table = (u0, u1, v0, v1, h, t = 0.8) => { bx('wood', u0, u1, v0, v1, h - 0.05, h, o(t)); for (const u of [u0 + 0.06, u1 - 0.06]) for (const v of [v0 + 0.06, v1 - 0.06]) bx('wood', u - 0.03, u + 0.03, v - 0.03, v + 0.03, 0, h - 0.05, o(t * 0.9)); F(u0, u1, v0, v1, 0, h); };
  const shelf = (u0, u1, v0, v1, h, n, fill) => { const e = u1 - u0 > v1 - v0; for (const s of [0, 1]) e ? bx('wood', s ? u1 - 0.03 : u0, s ? u1 : u0 + 0.03, v0, v1, 0, h, o(0.7)) : bx('wood', u0, u1, s ? v1 - 0.03 : v0, s ? v1 : v0 + 0.03, 0, h, o(0.7));
    for (let i = 0; i <= n; i++) { const y = 0.06 + (h - 0.09) * i / n; bx('wood', u0, u1, v0, v1, y, y + 0.03, o(0.75)); if (i === n) continue;
      const a = e ? u0 : v0, b = e ? u1 : v1; for (let p = a + 0.08; p < b - 0.3;) { const w = rr(0.14, 0.42), k = rr(0.12, (h - 0.09) / n - 0.08); if (rr(0, 1) < 0.75) { const m = fill[rr(0, fill.length) | 0], c = o(rr(0.6, 1.2)); e ? bx(m, p, p + w, v0 + 0.05, v1 - 0.05, y + 0.03, y + 0.03 + k, c) : bx(m, u0 + 0.05, u1 - 0.05, p, p + w, y + 0.03, y + 0.03 + k, c); } p += w + rr(0.03, 0.2); } }
    F(u0, u1, v0, v1, 0, h); };
  // living room
  { const u = -5.9, v = -2.95; bx('sack', u - 0.45, u + 0.5, v - 1.05, v + 1.05, 0.08, 0.42, o([0.5, 0.58, 0.5], { bevel: 0.05 })); bx('sack', u - 0.5, u - 0.22, v - 1.05, v + 1.05, 0.3, 0.88, o([0.5, 0.58, 0.5], { bevel: 0.07 })); for (const s of [-1, 1]) bx('sack', u - 0.45, u + 0.5, v + s * 1.12 - 0.12, v + s * 1.12 + 0.12, 0.08, 0.62, o([0.46, 0.54, 0.46], { bevel: 0.05 })); F(u - 0.5, u + 0.5, v - 1.24, v + 1.24, 0, 0.45, 'dirt'); F(u - 0.5, u - 0.22, v - 1.24, v + 1.24, 0.45, 0.88, 'dirt'); }
  table(-4.75, -4.05, -3.6, -2.4, 0.42); shelf(-3.5, -2.6, -G, -G + 0.36, 1.95, 4, ['paint', 'paintR', 'paintB', 'wood']);
  bx('wood', -0.1, 0.4, -2.75, -1.3, 0, 0.62, o(0.6, { solid: 'wood' })); bx('paint', -0.02, 0.3, -2.4, -1.65, 0.64, 1.14, o(0.3, { bevel: 0.03 })); // tv on a low cabinet
  // kitchen
  bx('wood', 1.3, 5.3, -G, -G + 0.6, 0, 0.86, o(0.95, { solid: 'wood' })); bx('conc', 1.28, 5.32, -G, -G + 0.64, 0.86, 0.91, o(1.1, { solid: 'concrete' })); for (let u = 1.3; u < 5.2; u += 0.8) { bx('wood', u + 0.03, u + 0.77, -G + 0.6, -G + 0.62, 0.1, 0.82, o(1.15)); bx('rust', u + 0.62, u + 0.66, -G + 0.62, -G + 0.64, 0.5, 0.68, o(1.2)); }
  bx('paint', 5.75, E, -G, -G + 0.72, 0, 1.85, o(1.5, { solid: 'metal', bevel: 0.03 })); bx('rust', 5.8, 5.83, -G + 0.72, -G + 0.76, 0.9, 1.4, o(1.3));
  table(2.6, 4.2, -3.05, -2.15, 0.76); for (const [u, v, s] of [[2.2, -2.6, -1], [4.62, -2.5, 1]]) { bx('wood', u - 0.21, u + 0.21, v - 0.21, v + 0.21, 0.42, 0.46, o(0.7)); for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) bx('wood', u + a - 0.02, u + a + 0.02, v + b - 0.02, v + b + 0.02, 0, a * s > 0 ? 0.92 : 0.42, o(0.65)); bx('wood', u + s * 0.18 - 0.015, u + s * 0.18 + 0.015, v - 0.2, v + 0.2, 0.66, 0.9, o(0.7)); F(u - 0.2, u + 0.2, v - 0.2, v + 0.2, 0, 0.45); }
  // bedroom: two beds and a wardrobe
  for (const [u0, u1, c] of [[-3.1, -2.1, [0.4, 0.46, 0.6]], [-1.75, -0.75, [0.56, 0.44, 0.36]]]) { const v1 = G - 0.02, v0 = v1 - 2; bx('wood', u0, u1, v0, v1, 0.12, 0.34, o(0.6)); bx('wood', u0, u1, v1 - 0.05, v1, 0, 0.95, o(0.6)); bx('sack', u0 + 0.03, u1 - 0.03, v0 + 0.02, v1 - 0.06, 0.32, 0.5, o(1.1, { bevel: 0.05 })); bx('sack', u0, u1, v0, v0 + 1.35, 0.42, 0.56, o(c, { bevel: 0.03 })); bx('sack', u0 + 0.18, u1 - 0.18, v1 - 0.5, v1 - 0.1, 0.48, 0.62, o(1.3, { bevel: 0.05 })); F(u0, u1, v0, v1, 0, 0.54, 'dirt'); }
  bx('wood', -E, -E + 0.6, 3.75, G, 0, 2.0, o(0.62, { solid: 'wood' })); for (const v of [3.79, 4.47]) bx('wood', -E + 0.6, -E + 0.62, v, v + 0.63, 0.08, 1.94, o(0.8));
  // store room
  shelf(-0.28, 0.12, 1.6, 4.2, 1.9, 4, ['paint', 'paintR', 'paintB', 'wood', 'rust']); shelf(5.95, E, 2.5, 4.6, 1.9, 4, ['paint', 'wood', 'rust']);
  crate(X(1.9), ZZ(3.0), 0.95, 0.15, y0, 0.9); crate(X(5.0), ZZ(4.55), 0.9, -0.1, y0, 0.85); barrel(X(0.65), ZZ(4.7), 'paintB', false, y0);
  // hall: narrow side table
  table(-0.3, 0.75, 0.68, W - 0.09, 0.8, 0.65);
  // outside: bags at the front, crate under a window
  bags(X(-U - 1.0), ZZ(-3.6), 2.2, 4, Math.PI / 2, 0); crate(X(-2.9), ZZ(-V - 0.85), 0.98, 0.05, undefined, 0.85);
  // the crate with the first pistol, straight ahead of the start
  crate(3.6, 35.4, 0.85, 0.12, undefined, 0.75);
  B.occl.push([X(-U - 0.1), X(U + 0.1), ZZ(-V - 0.1), ZZ(V + 0.1), 0.3]);
}
