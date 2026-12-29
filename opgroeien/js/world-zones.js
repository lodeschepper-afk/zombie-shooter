// The outer ring around the yard: container port, shell building, warehouse, fuel station, railway, water tower, quarry and
// the western outpost. Routes upwards use steps of at most 0.9 m, ladders or stairs; nothing here is a dead end.
import * as THREE from 'three';
import { box, between, mtx, rnd, rr, vnoise } from './world-kit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI, HC = 2.59;

export function buildZones(B, K) {
  const { Z, wall, rubble, bricks, barrel, crate, pallet, barrier, bags, tyre, container, lattice, sheet, boulder, rod, beam, cyl, low } = K, H = B.h;
  const occ = (x0, x1, z0, z1, v = 0.25) => B.occl.push([x0, x1, z0, z1, v]);
  /** Box given by its extents, with a collider unless solid is null. */
  const bx = (mat, x0, x1, z0, z1, y0, y1, solid = 'concrete', o = {}) => { B.add(box(x1 - x0, y1 - y0, z1 - z0, o.bevel ?? 0.015), mat, mtx((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), o); if (solid) B.aabb(x0, x1, z0, z1, y0, y1, solid, o.thin); };
  /** Boards next to each other along the short side. */
  function planks(x0, x1, z0, z1, top, t = 0.06, sag = 0.01) {
    const X = x1 - x0 > z1 - z0, w = X ? z1 - z0 : x1 - x0, n = Math.max(1, Math.round(w / 0.3)), a = rr(0.75, 1);
    for (let i = 0; i < n; i++) { const p = (i + 0.5) / n * w, e = rr(-0.08, 0.08), T = { tint: a * rr(0.8, 1.15) }; if (X) B.add(box(x1 - x0, t, w / n - 0.014, 0.006), 'wood', mtx((x0 + x1) / 2 + e, top - t / 2 - rnd() * sag, z0 + p), T); else B.add(box(w / n - 0.014, t, z1 - z0, 0.006), 'wood', mtx(x0 + p, top - t / 2 - rnd() * sag, (z0 + z1) / 2 + e), { ...T, swap: true }); }
    B.aabb(x0, x1, z0, z1, top - t, top, 'wood');
  }
  /** Steel deck: plate on two beams. */
  function deck(x0, x1, z0, z1, top, mat = 'rust') { bx(mat, x0, x1, z0, z1, top - 0.07, top, 'metal', { tint: 0.9 }); const X = x1 - x0 > z1 - z0; for (const q of [0.12, -0.12]) X ? bx('rust', x0, x1, q > 0 ? z0 + q - 0.05 : z1 + q - 0.05, q > 0 ? z0 + q + 0.05 : z1 + q + 0.05, top - 0.22, top - 0.07, null) : bx('rust', q > 0 ? x0 + q - 0.05 : x1 + q - 0.05, q > 0 ? x0 + q + 0.05 : x1 + q + 0.05, z0, z1, top - 0.22, top - 0.07, null); }
  /** A crate of 0.9 and a stack of 1.8 beside it; (dx, dz) points from the stack to the low crate. */
  function steps(x, z, dx, dz, y) { const s = 0.98, a = rr(-0.03, 0.03), y1 = y ?? H(x, z), y2 = y ?? H(x + dx, z + dz); crate(x, z, s, a, y1, 0.9); crate(x, z, s, -a, y1 + 0.9, 0.9); crate(x + dx * 1.02, z + dz * 1.02, s, a, y2, 0.9); }
  /** Straight flight. (dx, dz) is the direction of going up, x and z the middle of the first tread. */
  function stairs(mat, x, z, dx, dz, y0, n, width, rise = 0.2, run = 0.3) {
    for (let i = 0; i < n; i++) { const cx = x + dx * i * run, cz = z + dz * i * run, h = y0 + (i + 1) * rise, wx = dx ? run / 2 + 0.01 : width / 2, wz = dz ? run / 2 + 0.01 : width / 2;
      B.add(box(wx * 2, rise, wz * 2, 0.01), mat, mtx(cx, h - rise / 2, cz), { tint: 0.88, occ: 0.7 }); B.aabb(cx - wx, cx + wx, cz - wz, cz + wz, Math.max(y0 - 0.1, h - 0.45), h, 'concrete'); }
    const L = (n - 1) * run; for (const s of [-1, 1]) { const o = s * (width / 2 - 0.12), a = V(x + dz * o, y0 - 0.02, z + dx * o), b = V(x + dx * L + dz * o, y0 + (n - 1) * rise - 0.02, z + dz * L + dx * o); beam(mat, a, b, 0.2, { occ: 0.6 }); }
  }
  const post = (mat, x, z, y0, y1, t = 0.16, surface = 'metal') => { B.add(box(t, y1 - y0, t, 0.01), mat, mtx(x, (y0 + y1) / 2, z)); B.aabb(x - t / 2, x + t / 2, z - t / 2, z + t / 2, y0, y1, surface); };
  /** Lookout on four legs with a roof. (nx, nz): side of the ladder. */
  function tower(x, z, h, nx, nz) {
    const y = H(x, z), top = y + h, s = 1.45; for (const a of [-1, 1]) for (const b of [-1, 1]) { const g = H(x + a * s, z + b * s); post('rust', x + a * (s - 0.1), z + b * (s - 0.1), g - 0.3, top + 2.35, 0.14); }
    const n = Math.max(2, Math.round(h / 2)); for (let k = 0; k < n; k++) for (const q of [0, 1, 2, 3]) { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], [a, b] = c[q], [e, f] = c[(q + 1) % 4], r = s - 0.1, y0 = y + 0.2 + (h - 0.5) * k / n, y1 = y + 0.2 + (h - 0.5) * (k + 1) / n; if (k) rod('rust', V(x + a * r, y0, z + b * r), V(x + e * r, y0, z + f * r), 0.03); if (k) rod('rust', V(x + (k % 2 ? a : e) * r, y0, z + (k % 2 ? b : f) * r), V(x + (k % 2 ? e : a) * r, y1, z + (k % 2 ? f : b) * r), 0.022); }
    planks(x - s, x + s, z - s, z + s, top, 0.08, 0.004); occ(x - 1.2, x + 1.2, z - 1.2, z + 1.2, 0.5);
    const e = s - 0.05, g = 0.42; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const lad = a === nx && b === nz, X = a * e, Zz = b * e;
      const seg = (p, q) => Z.rail(x + (a ? X : p), z + (a ? p : Zz), x + (a ? X : q), z + (a ? q : Zz), top); if (lad) { seg(-e, -g); seg(g, e); } else { seg(-e, e); // plates to hide behind
        const w = e * 1.7; B.add(box(a ? 0.03 : w, 0.72, a ? w : 0.03, 0.005), 'roof', mtx(x + X, top + 0.42, z + Zz), { tint: 0.8 }); B.aabb(x + X - (a ? 0.02 : w / 2), x + X + (a ? 0.02 : w / 2), z + Zz - (a ? w / 2 : 0.02), z + Zz + (a ? w / 2 : 0.02), top + 0.06, top + 0.78, 'metal'); } }
    for (let i = 0; i < 3; i++) sheet(x - 1.15 + i * 1.15, top + 2.42, z, 1.2, 3.5, 0.06, 0, 0, 0.9); B.aabb(x - 1.7, x + 1.7, z - 1.7, z + 1.7, top + 2.32, top + 2.4, 'metal');
    return Z.ladder(x + nx * (s + 0.12), z + nz * (s + 0.12), nx, nz, H(x + nx * 1.9, z + nz * 1.9), top);
  }

  // ================= container port (east) =================
  {
    const X = [47, 52.5, 58, 63.5, 69], S = [-34, -27.5, -21, -14.5, -8, -1.5, 5], T = [[1, 0, 2, 1, 0, 1, 1], [1, 2, 0, 1, 1, 0, 2], [0, 1, 3, 0, 2, 1, 0], [1, 1, 0, 1, 3, 0, 1], [2, 0, 1, 1, 0, 2, 1]], M = ['paint', 'paintR', 'paintB', 'rust'], walk = new Set(['1,3', '3,3', '2,1']);
    T.forEach((col, i) => col.forEach((n, j) => { for (let k = 0; k < n; k++) { const y = k ? k * HC : 0, o = !k && walk.has(i + ',' + j); container(X[i] + (k ? rr(-0.04, 0.04) : 0), S[j], PI / 2 + (k && !o && rnd() < 0.5 ? PI : 0), M[(i * 2 + j * 3 + k) % 4 === 3 && k ? 0 : (i * 2 + j * 3 + k) % 4], { y, open: o }); } }));
    // planks across the lanes, level one
    const cross = (i, j, z, lv) => planks(X[i] + 0.7, X[i + 1] - 0.7, z - 0.32, z + 0.32, lv * HC + 0.05, 0.05);
    cross(0, 0, -35, 1); cross(0, 3, -13.6, 1); cross(2, 1, -28.6, 1); cross(3, 3, -15.6, 1); cross(3, 6, 5.8, 1); cross(1, 0, -29.6, 1); cross(1, 5, -6.6, 1);
    // from the ground
    steps(45.2, -33, 0, 1); steps(63.5, 8.6, 0, 1); steps(52.5, -17.0 - 1.1, 0, -1); steps(59.8, 0.9, 1, 0); steps(47, 9, -1, 0);
    // from the first to the second level
    steps(52.1, -31.55, 0, -1, HC); steps(58.4, -4.0, 0, 1, HC); steps(69.3, -11.9, 0, -1, HC); steps(69.2, 2.5, 0, 1, HC); steps(47.3, -17.5, 0, 1, HC);
    // ladders to the two highest stacks
    Z.ladder(58 + 1.36, -21, 1, 0, 0, 3 * HC); Z.ladder(63.5 - 1.36, -8, -1, 0, 0, 3 * HC);
    // gantry crane across the port
    const z = -16.6, top = 13, y0 = top - 1.5; for (const x of [44.1, 71]) { for (const s of [-2.4, 2.4]) { beam('paintR', V(x, -0.2, z + s), V(x, y0, z + s * 0.35), 0.42); for (let k = 0; k < 6; k++) { const q = s * (1 - 0.65 * (k + 0.5) / 6); B.aabb(x - 0.21, x + 0.21, z + q - 0.3, z + q + 0.3, k * y0 / 6, (k + 1) * y0 / 6, 'metal'); } bx('rust', x - 0.35, x + 0.35, z + s - 0.55, z + s + 0.55, 0, 0.55, 'metal'); } beam('paintR', V(x, 4.2, z - 1.8), V(x, 4.2, z + 1.8), 0.26); beam('paintR', V(x, 8.4, z - 1.25), V(x, 8.4, z + 1.25), 0.22); occ(x - 0.5, x + 0.5, z - 3, z + 3, 0.4); }
    lattice(V(43.2, top - 0.85, z), V(71.6, top - 0.85, z), 1.3, 22, 'paintR', 0.13); B.aabb(43.2, 71.6, z - 0.7, z + 0.7, top - 1.55, top - 0.08, 'metal');
    deck(43.2, 71.6, z - 0.85, z + 0.85, top); Z.rail(43.25, z - 0.8, 71.55, z - 0.8, top); Z.rail(43.25, z + 0.8, 71.55, z + 0.8, top); Z.rail(71.55, z - 0.8, 71.55, z + 0.8, top); Z.rail(43.25, z - 0.8, 43.25, z - 0.42, top); Z.rail(43.25, z + 0.42, 43.25, z + 0.8, top);
    Z.ladder(43.04, z, -1, 0, H(42.3, z), top);
    const cy = 7.6; container(55.25, z, 0.05, 'paintB', { y: cy }); for (const a of [-2.6, 2.6]) for (const b of [-1, 1]) rod('rubber', V(55.25 + a, cy + HC, z + b), V(55.25 + a * 0.4, top - 1.5, z + b * 0.6), 0.025);
    barrel(50, -31, 'rust'); barrel(50.6, -30.6, 'paintB'); barrel(55, -9.4, 'rust', true); barrel(66.2, -24, 'paintR'); barrel(61, 3, 'rust'); pallet(49.8, -8, 0.3); pallet(66.4, -11, 1.2); tyre(55.4, -23.6); tyre(66.3, 2.4);
    barrier(43.5, 1.5, PI / 2 + 0.1); barrier(43.2, -26, PI / 2 - 0.1); bags(43.4, -5, 4, 5, PI / 2, 0.6); bags(56, 10.6, 4.4, 5, 0.05, 0.7); crate(67, 11, 1.1, 0.4); crate(66, -37.5, 1.1, 0.2);
  }

  // ================= shell building with scaffolding (south-east) =================
  {
    const x0 = 47, x1 = 65, z0 = 36, z1 = 52, F = 0.12, A = F + 3.2, C = A + 3.2;
    bx('conc', x0 - 0.3, x1 + 0.3, z0 - 0.3, z1 + 0.3, -0.5, F, 'concrete', { tint: 0.95 });
    const sl = (a, b, c, d, y) => bx('conc', a, b, c, d, y - 0.25, y, 'concrete', { occDown: 0.35, tint: rr(0.84, 0.94), bevel: 0.02 });
    sl(x0, 58.6, z0, z1, A); sl(58.6, x1, 37.9, z1, A); sl(63.95, x1, z0, 37.9, A); sl(x0, 58.35, z0, z1, C); occ(x0, x1, z0, z1, 0.4);
    for (const x of [47.3, 53, 59.2, 64.7]) for (const z of [36.3, 44, 51.7]) { if (x === 59.2 && z === 36.3) { post('conc', 58.3, 38.2, F, A - 0.25, 0.36, 'concrete'); continue; } post('conc', x, z, F, A - 0.25, 0.4, 'concrete');
      const up = x < 58; const t = up ? C - 0.25 : A + rr(0.7, 1.1); if (!(x === 59.2 && z === 51.7)) post('conc', x, z, A, t, 0.4, 'concrete'); const e = up ? C : t; if (up) post('conc', x, z, C, C + 0.62, 0.4, 'concrete'); for (let i = 0; i < 4; i++) { const a = V(x + (i & 1 ? 0.12 : -0.12), up ? C + 0.6 : e - 0.05, z + (i & 2 ? 0.12 : -0.12)); rod('rust', a, a.clone().add(V(rr(-0.06, 0.06), rr(0.45, 0.75), rr(-0.06, 0.06))), 0.011); } }
    stairs('conc', 63.6, z0 + 0.95, -1, 0, F, 16, 1.5); stairs('conc', 63.1, z1 - 1.0, -1, 0, A, 16, 1.5);
    // half finished block walls
    wall('conc', x0 + 0.6, z0 + 0.1, 5, 2.4, 'x', { y: F, jag: 1.2, t: 0.2, open: [{ a: 1.6, b: 3, y0: 0.9, y1: 1.9 }] }); wall('brick', 53.4, z1 - 0.1, 5.4, 2.95, 'x', { y: F, t: 0.2, open: [{ a: 1.8, b: 3.2, y0: 0, y1: 2.2 }] }); wall('brick', x1 - 0.2, 44.3, 7.2, 2.9, 'z', { y: F, t: 0.2, jag: 1.4, open: [{ a: 1.4, b: 2.8, y0: 0.9, y1: 2 }] });
    wall('brick', 53, 44.3, 4.4, 2.2, 'z', { y: F, t: 0.2, jag: 1 }); wall('brick', 47.4, z1 - 0.1, 5.2, 1.5, 'x', { y: A, t: 0.2, jag: 0.8 }); wall('brick', x0 + 0.1, 45, 5.8, 1.35, 'z', { y: C, t: 0.2, jag: 0.6 }); wall('brick', 53.2, 36.1, 4.6, 1.2, 'x', { y: C, t: 0.2, jag: 0.5 });
    Z.rail(65, 38, 65, 52, A, 'wood'); Z.rail(58.7, 37.9, 63.9, 37.9, A, 'wood'); Z.rail(58.3, 37, 58.3, 49.8, C, 'wood');
    // scaffolding on the west side: three storeys, two ladders inside, a lookout on top
    const sx0 = 44.7, sx1 = 46.65, zz = [37, 39.8, 42.6, 45.4, 48.2, 51]; const L3 = C + 2.6;
    for (const z of zz) for (const x of [sx0, sx1]) { rod('rust', V(x, -0.1, z), V(x, (z < 43 ? L3 : C) + 1.05, z), 0.026, 7); B.aabb(x - 0.04, x + 0.04, z - 0.04, z + 0.04, 0, (z < 43 ? L3 : C) + 1, 'metal', true); }
    for (let i = 0; i < 5; i++) { const a = zz[i], b = zz[i + 1]; for (const [k, y] of [[0, A], [1, C], [2, L3]]) { if (k === 2 && i > 1) continue; for (const x of [sx0, sx1]) rod('rust', V(x, y - 0.1, a), V(x, y - 0.1, b), 0.022); if (i % 2 === 0) rod('rust', V(sx0, y - 3, a), V(sx0, y - 0.1, b), 0.018); rod('rust', V(sx0, y - 0.1, a), V(sx1, y - 0.1, a), 0.02); } }
    const hole = (y, z) => { planks(sx0, sx1, zz[0], z - 0.75, y, 0.05); if (z + 0.75 < zz[5]) planks(sx0, sx1, z + 0.75, zz[5], y, 0.05); planks(sx0, sx1 - 1.02, z - 0.75, z + 0.75, y, 0.05); };
    // ladders stand in the outer face, so nobody has to squeeze through a hatch
    planks(sx0, sx1, zz[0], zz[5], A, 0.05); planks(sx0, sx1, zz[0], zz[5], C, 0.05); planks(sx0, sx1, zz[0], zz[2], L3, 0.05);
    planks(sx1, x0 + 0.02, 46.2, 47.6, A, 0.05); planks(sx1, x0 + 0.02, 40.4, 41.8, C, 0.05);
    const edge = (y, za, zb, gaps) => { let p = za; for (const g of [...gaps, null]) { const q = g === null ? zb : g - 0.42; Z.rail(sx0, p, sx0, q, y); if (g !== null) p = g + 0.42; } Z.rail(sx0, za, sx1, za, y); };
    edge(A, 37, 51, [49.6]); edge(C, 37, 51, [44]); edge(L3, 37, 42.6, []); Z.rail(sx1, 37, sx1, 42.6, L3); 
    Z.ladder(sx0 - 0.14, 49.6, -1, 0, 0, A); Z.ladder(sx0 - 0.14, 44, -1, 0, 0, C);
    Z.rail(sx0, 51, sx1, 51, A); Z.rail(sx0, 51, sx1, 51, C); Z.ladder(45.67, 42.6 + 0.14, 0, 1, C, L3);
    // building site clutter
    rubble(43, 55.5, 2, 26, ['conc', 'brick']); bricks(50, 41, 1.4, low ? 14 : 36); for (let i = 0, y = F; i < 4; i++, y += 0.144) pallet(62.4, 46.4, 0.1 + rr(-0.05, 0.05), y); B.solid(62.4, 46.4, 1.2, 0.8, 0.1, F + 0.576, 0, 'wood');
    crate(51, 38.6, 1.1, 0.3, A); crate(49, 48.5, 1.05, 0.1, C); barrel(56.6, 42, 'rust', false, A); barrel(48.4, 38, 'paintB', false, F); tyre(61.2, 39.6, F); steps(66.4, 41.5, 0, -1); container(56, 56.6, 0.06, 'paintB', { open: true }); container(66.9, 52.4, PI / 2 - 0.08, 'paint'); steps(59.7, 56.6, 1, 0);
  }

  // ================= warehouse (south-west) =================
  {
    const x0 = -65, x1 = -45, z0 = 43, z1 = 57, F = 0.1, R = 5.2, top = R + 0.22;
    bx('conc', x0 - 0.3, x1 + 0.3, z0 - 0.3, z1 + 0.3, -0.5, F, 'concrete', { tint: 0.92 }); occ(x0, x1, z0, z1, 0.3);
    const w = (a, l = 2) => ({ a, b: a + l, y0: 3, y1: 4.1 }), h = R - F;
    wall('brick', x0, z0, 20, h, 'x', { y: F, open: [w(1.2), w(4.4), { a: 8, b: 12, y0: 0, y1: 3.6 }, w(14), w(17)] }); wall('brick', x0, z1, 20, h, 'x', { y: F, open: [w(1.4), w(5), w(9), { a: 13, b: 15, y0: 0, y1: 2.4 }, w(16.6)] });
    wall('brick', x1, z0, 14, h, 'z', { y: F, open: [{ a: 9, b: 12, y0: 0, y1: 3.2 }] }); wall('brick', x0, z0, 14, h, 'z', { y: F, open: [w(2.4), { a: 6, b: 7.6, y0: 0, y1: 2.3 }, w(10)] });
    for (const x of [-60, -55, -50]) { beam('rust', V(x, R - 0.16, z0), V(x, R - 0.16, z1), 0.3, { occ: 0.4 }); post('rust', x, 50, F, R - 0.3, 0.2); }
    // roof with a hatch above the mezzanine and two broken skylights to drop through
    const hx = -63.4, hz = 53.4, rf = (a, b, c, d) => bx('conc', a, b, c, d, R, top, 'concrete', { occDown: 0.3, tint: 0.8 }); rf(x0 - 0.2, -57, z0 - 0.2, 52.6); rf(-62.6, -57, 52.6, z1 + 0.2); rf(x0 - 0.2, -62.6, 54.2, z1 + 0.2); rf(x0 - 0.2, -64.2, 52.6, 54.2); rf(-57, x1 + 0.2, z0 - 0.2, 47.5); rf(-57, x1 + 0.2, 49.5, z1 + 0.2); rf(-54.4, x1 + 0.2, 47.5, 49.5);
    for (const [a, b, c, d] of [[-57.12, -54.28, 47.38, 47.5], [-57.12, -54.28, 49.5, 49.62], [-57.12, -57, 47.5, 49.5], [-54.4, -54.28, 47.5, 49.5]]) bx('rust', a, b, c, d, top, top + 0.3, 'metal'); beam('rust', V(-56.2, top + 0.1, 47.5), V(-56.2, top + 0.1, 49.5), 0.05); 
    const P = 0.46, lz = 46; bx('brick', x0 - 0.2, x1 + 0.2, z0 - 0.2, z0 + 0.05, top, top + P); bx('brick', x0 - 0.2, x1 + 0.2, z1 - 0.05, z1 + 0.2, top, top + P); bx('brick', x0 - 0.2, x0 + 0.05, z0, z1, top, top + P); bx('brick', x1 - 0.05, x1 + 0.2, z0, lz - 0.45, top, top + P); bx('brick', x1 - 0.05, x1 + 0.2, lz + 0.45, z1, top, top + P);
    Z.ladder(x1 + 0.34, lz, 1, 0, H(-44, lz), top);
    bx('paint', -60.6, -58.4, 45.2, 46.8, top, top + 0.9, 'metal', { tint: 0.8 }); bx('paint', -58.4, -57.2, 45.2, 46.8, top, top + 1.75, 'metal', { tint: 0.7 }); bx('rust', -49.4, -48, 53, 54.4, top, top + 0.8, 'metal'); B.add(cyl(0.3, 14), 'rust', mtx(-48.7, top + 1.15, 53.7, 0, 0, 0, V(1, 0.7, 1))); rod('rust', V(-64, top, 44), V(-64, top + 5, 44), 0.03); bags(-55, 56.2, 3.6, 4, 0, 0); 
    // mezzanine with stairs, below the hatch
    const mz = 2.72; bx('conc', x0 + 0.14, -58.6, 52, z1 - 0.14, mz - 0.18, mz, 'concrete', { occDown: 0.4, tint: 0.75, occ: 0.5 }); for (const x of [-61.8, -58.8]) post('rust', x, 52.2, F, mz - 0.18, 0.16); stairs('rust', -58.35 + 12 * 0.3, 56.0, -1, 0, F, 13, 1.4, 0.2015); Z.rail(x0 + 0.2, 52.06, -58.66, 52.06, mz); Z.rail(-58.66, 52.06, -58.66, 55.2, mz);
    // the hatch ladder hangs on the back wall
    Z.ladder(-64.34 + 0.02, hz, 1, 0, mz, top, { inset: 0.55 }); 
    crate(-60, 53, 1, 0.2, mz); 
    // racks: climbable shelves
    for (const [rx, rz] of [[-63, 45], [-51.6, 46.6], [-51.6, 51.4]]) { for (const a of [-1.45, 1.45]) for (const b of [-0.5, 0.5]) post('paintB', rx + a, rz + b, F, F + 2.75, 0.07); [0.88, 1.78, 2.68].forEach((q, i) => { bx('wood', rx - 1.5 + i * 0, rx + 1.5 - i * 0, rz - 0.53, rz + 0.53, F + q - 0.05, F + q, 'wood', { tint: 0.85, occ: 0.6 }); }); }
    steps(-49.3, 46.6, 1, 0, F); steps(-53.9, 51.4, 0, 1, F); crate(-47, 55, 1.1, 0.1, F); crate(-48.2, 55.1, 1.0, -0.1, F); crate(-61, 48, 1.1, 0.4, F); barrel(-46, 53.4, 'paintR', false, F); barrel(-46.2, 52.6, 'rust', false, F); pallet(-56, 54.6, 0.2, F); pallet(-54.4, 45, 1.3, F); tyre(-59, 50.6, F);
    // loading yard: truck, dock steps
    truck(-52.6, 36.6, 0.06, 'paintR', 'paint'); steps(-43.4, 55, 1, 0); barrier(-41, 40, 0.3); barrier(-37.5, 50.5, PI / 2); container(-39, 58, PI / 2 + 0.1, 'rust'); steps(-39.3, 53.7, 0, -1); bags(-41.6, 44.4, 3.4, 5, PI / 2, 0.5); rubble(-67, 60, 1.6, 20, ['brick', 'conc']); crate(-58, 61, 1.1, 0.4); boulder(-68.5, 40, 1.2); 
  }

  // ---------- vehicles ----------
  function wheel(x, y, z, ry, R = 0.5) { const m = mtx(x, y, z, 0, ry).multiply(mtx(0, 0, 0, PI / 2)); B.add(new THREE.CylinderGeometry(R, R, 0.3, low ? 12 : 20), 'rubber', m); B.add(new THREE.CylinderGeometry(R * 0.55, R * 0.55, 0.32, 10), 'rust', m); }
  /** Lorry with a container on the back. Cab at +x, stairs up: step, bonnet 1.15, cab roof 2.0 + 0.7, container. */
  function truck(x, z, ry, cab, load) {
    const y = H(x, z), c = Math.cos(ry), s = Math.sin(ry), at = (a, b) => [x + c * a + s * b, z - s * a + c * b];
    const P = (mat, a0, a1, b0, b1, h0, h1, surf = 'metal', o = {}) => { const [px, pz] = at((a0 + a1) / 2, (b0 + b1) / 2); B.add(box(a1 - a0, h1 - h0, b1 - b0, o.bevel ?? 0.03), mat, mtx(px, y + (h0 + h1) / 2, pz, 0, ry), o); if (surf) B.solid(px, pz, a1 - a0, b1 - b0, y + h0, y + h1, ry, surf); };
    P('rust', -4.6, 4.2, -0.5, 0.5, 0.62, 0.95, null); const [lx, lz] = at(-1.6, 0); container(lx, lz, ry + PI, load, { y: y + 0.98 }); P('rust', -4.7, 1.5, -1.15, 1.15, 0.35, 0.99, 'metal', { tint: 0.6 });
    P(cab, 1.75, 3.55, -1.15, 1.15, 0.62, 1.62); P(cab, 1.75, 3.5, -1.1, 1.1, 2.32, 2.52, null); P(cab, 1.75, 1.85, -1.1, 1.1, 1.6, 2.36, null); for (const b of [-1.05, 1.05]) for (const a of [1.86, 3.38]) { const [px, pz] = at(a, b); rod(cab, V(px, y + 1.6, pz), V(px + 0, y + 2.4, pz), 0.05); } P('rubber', 1.95, 3.3, -0.98, 0.98, 1.62, 2.34, null, { tint: 0.8 }); { const [px, pz] = at(2.63, 0); B.solid(px, pz, 1.8, 2.25, y + 1.62, y + 2.52, ry, 'metal'); }
    P(cab, 3.55, 4.75, -0.95, 0.95, 0.7, 1.5); P('rust', 4.75, 4.92, -1.15, 1.15, 0.45, 0.85); P(cab, 3.5, 4.7, -1.2, -0.9, 0.85, 1.05, null); P(cab, 3.5, 4.7, 0.9, 1.2, 0.85, 1.05, null);
    for (const a of [4.1, -2.6, -3.75]) for (const b of [-1.02, 1.02]) { const [px, pz] = at(a, b); wheel(px, y + 0.5, pz, ry); } { const [px, pz] = at(4.1, 0); B.solid(px, pz, 1.1, 2.3, y, y + 0.72, ry, 'dirt'); const [qx, qz] = at(-3.2, 0); B.solid(qx, qz, 2.2, 2.3, y, y + 0.6, ry, 'dirt'); }
    B.occl.push(...B.foot(x, z, 9.4, 2.3, ry, 0.2)); const [bx1, bz1] = at(5.5, 0.1); crate(bx1, bz1, 0.95, ry, undefined, 0.8);
  }

  // ================= fuel station and lorry park (south) =================
  {
    const x0 = 9, x1 = 21, z0 = 58, z1 = 65, R = 4.3; for (const x of [11.5, 18.5]) for (const z of [60, 63]) post('paint', x, z, -0.2, R - 0.4, 0.3);
    bx('paint', x0, x1, z0, z1, R - 0.42, R, 'metal', { tint: 0.9, occDown: 0.5 }); for (const [a, b, c, d] of [[x0 - 0.06, x1 + 0.06, z0 - 0.06, z0], [x0 - 0.06, x1 + 0.06, z1, z1 + 0.06], [x0 - 0.06, x0, z0, z1], [x1, x1 + 0.06, z0, z1]]) bx('paintR', a, b, c, d, R - 0.5, R + 0.1, null, { tint: 0.9 }); occ(x0, x1, z0, z1, 0.6);
    for (const x of [11.5, 18.5]) { bx('conc', x - 0.6, x + 0.6, 59, 64, -0.2, 0.18, 'concrete'); for (const z of [61, 62]) { bx('paintB', x - 0.28, x + 0.28, z - 0.36, z + 0.36, 0.18, 1.55, 'metal'); bx('rubber', x - 0.29, x + 0.29, z - 0.25, z + 0.25, 1.1, 1.4, null); } }
    Z.ladder(x0 - 0.2, 61.5, -1, 0, H(8, 61.5), R); bags(18.8, 58.8, 3, 4, 0, 0.0); { const sy = R; bags(12, 64.4, 3, 1, 0, 0); void sy; }
    truck(27, 70, 0.12, 'paintB', 'paintR'); truck(15.5, 72.6, PI - 0.1, 'paint', 'rust'); container(29.5, 60, 0.35, 'paint', { open: true }); steps(26, 61.6, 0, 1); container(33.4, 63.4, PI / 2 + 0.2, 'paintB');
    barrier(5.5, 70, 0.2); barrier(-3, 66, -0.2); barrier(4.2, 58.6, 0.1); barrier(-2.6, 54, 0.15); barrier(3, 77, 0); bags(-4.6, 60.5, 4.2, 5, 0.3, 0.9); bags(23, 77, 4, 5, 0, 0.8); barrel(22.5, 63.6, 'rust'); barrel(22.8, 62.9, 'paintR'); barrel(8, 66.4, 'rust', true); crate(-6.4, 70.4, 1.1, 0.4); crate(-7.4, 69.6, 1.0, 0.2); crate(-6.8, 70, 0.85, 0.3, H(-6.8, 70) + 1.1); tyre(20, 68.6); tyre(20.2, 68.5, H(20, 68.6) + 0.22); pallet(12, 56, 0.4);
    container(-13, 63, 0.4, 'paintR'); container(-17.6, 67.4, PI / 2 + 0.1, 'paint', { open: true }); steps(-9.3, 61.7, 1, 0); container(-13.2, 63.1, 0.36, 'rust', { y: H(-13, 63) + HC }); steps(-16.6, 63.4, 0, 1, undefined);
  }
  tower(-24, 74, 6.3, 0, -1); tower(-46, -26, 6.3, 1, 0); tower(38.5, 26, 6, -1, 0); tower(-8, -66, 6.3, 0, 1);

  // ================= railway (north-east) =================
  {
    const z = -68, y = 0; for (let x = 13; x < 71; x += low ? 1.2 : 0.75) B.add(new THREE.BoxGeometry(0.24, 0.14, 2.5), 'wood', mtx(x, y + 0.03, z, 0, rr(-0.03, 0.03)), { tint: rr(0.5, 0.8) }); for (const s of [-0.72, 0.72]) bx('rust', 12.6, 71, z + s - 0.035, z + s + 0.035, y + 0.08, y + 0.24, null); B.aabb(12.8, 70.9, z - 1.2, z + 1.2, -0.3, 0.12, 'dirt');
    bx('rust', 12.2, 12.6, z - 1, z + 1, 0, 1.1, 'metal'); 
    const bogie = (x) => { for (const a of [-0.8, 0.8]) for (const s of [-0.78, 0.78]) { const m = mtx(x + a, 0.68, z + s, PI / 2); B.add(new THREE.CylinderGeometry(0.44, 0.44, 0.13, low ? 12 : 20), 'rust', m); } bx('rust', x - 1.2, x + 1.2, z - 0.72, z + 0.72, 0.3, 0.98, 'metal', { tint: 0.6 }); };
    const frame = (x, L) => { bx('rust', x - L / 2, x + L / 2, z - 1.3, z + 1.3, 1, 1.18, 'metal', { tint: 0.75 }); bogie(x - L / 2 + 1.8); bogie(x + L / 2 - 1.8); for (const s of [-1, 1]) bx('rust', x + s * (L / 2 + 0.3) - 0.3, x + s * (L / 2 + 0.3) + 0.3, z - 0.16, z + 0.16, 0.8, 1.05, null); occ(x - L / 2, x + L / 2, z - 1.3, z + 1.3, 0.12); };
    const boxcar = (x, mat, lad) => { const L = 10.4, a = x - L / 2, b = x + L / 2, f = 1.18, h = 3.75; frame(x, L); // doors open on both sides
      for (const s of [-1, 1]) { const q = z + s * 1.27; bx(mat, a, x - 1.3, q - 0.04, q + 0.04, f, h, 'metal'); bx(mat, x + 1.3, b, q - 0.04, q + 0.04, f, h, 'metal'); bx(mat, x - 1.3, x + 1.3, q - 0.04, q + 0.04, 3.35, h, 'metal'); bx(mat, x + s * 2.65 - 1.25, x + s * 2.65 + 1.25, q + s * 0.05, q + s * 0.11, f + 0.05, 3.4, null, { tint: 0.75 }); for (let i = 0; i <= 8; i++) { const px = a + 0.05 + (L - 0.1) * i / 8; if (Math.abs(px - x) > 1.25) bx('rust', px - 0.04, px + 0.04, q + s * 0.03, q + s * 0.09, f, h, null); } }
      bx(mat, a, a + 0.08, z - 1.27, z + 1.27, f, h, 'metal'); bx(mat, b - 0.08, b, z - 1.27, z + 1.27, f, h, 'metal'); bx('roof', a - 0.05, b + 0.05, z - 1.35, z + 1.35, h, h + 0.1, 'metal', { tint: 0.75, occDown: 0.4 }); bx('wood', a, b, z - 0.35, z + 0.35, h + 0.1, h + 0.15, 'wood');
      bx('wood', a + 0.08, b - 0.08, z - 1.22, z + 1.22, f, f + 0.03, null, { occ: 0.35 }); if (lad) Z.ladder(lad > 0 ? b + 0.14 : a - 0.14, z + 0.85, lad, 0, 0.12, h + 0.1); crate(x + 3.4, z - 0.4, 1.05, 0.1, f); for (const s of [-1, 1]) crate(x + 0.4, z + s * 2.05, 0.95, 0.05, H(x, z + s * 2), 0.62); };
    boxcar(21, 'paintR', -1); boxcar(46, 'rust', 1);
    // flat wagon with crates, tank wagon
    { const x = 33.5, L = 11; frame(x, L); crate(30, z, 1.2, 0.1, 1.18, 0.9); crate(31.4, z + 0.2, 1.3, 0, 1.18, 0.9); crate(31.4, z + 0.2, 1.2, 0.1, 2.08, 0.9); crate(36.6, z - 0.3, 1.2, 0.2, 1.18, 0.9); bx('conc', 33, 35.2, z - 1.1, z + 1.1, 1.18, 1.7); steps(38.4, z + 2.2, -1, 0); crate(33.5, z + 2, 0.95, 0.1, undefined, 0.7); crate(33, z - 2, 0.95, 0.1, undefined, 0.7); }
    { const x = 59.4, L = 10.4, r = 1.28, cy = 1.3 + r; frame(x, L); const g = new THREE.CylinderGeometry(r, r, 9.4, low ? 18 : 30); B.add(g, 'paintB', mtx(x, cy, z, 0, 0, PI / 2)); for (const a of [-3.8, -1.3, 1.3, 3.8]) B.add(new THREE.TorusGeometry(r + 0.01, 0.04, 6, low ? 18 : 30), 'rust', mtx(x + a, cy, z, 0, PI / 2));
      for (const [h, q] of [[1.18, 1.55, 0.62], [1.55, 2, 1.02], [2, 3.1, 1.26], [3.1, 3.55, 0.98], [3.55, 3.82, 0.62]].map(([a, b, c]) => [[a, b], c])) B.aabb(x - 4.7, x + 4.7, z - q, z + q, h[0], h[1], 'metal'); B.add(cyl(0.45, 16), 'rust', mtx(x, cy + r + 0.1, z, 0, 0, 0, V(1, 0.45, 1))); B.aabb(x - 0.38, x + 0.38, z - 0.38, z + 0.38, 3.8, cy + r + 0.32, 'metal'); deck(x - 4.6, x + 4.6, z - 0.34, z + 0.34, cy + r + 0.06); Z.ladder(x + 4.86, z, 1, 0, 1.18, cy + r + 0.06); crate(x + 5.9, z + 0, 0.95, 0.1, undefined, 0.6); }
    container(27, -61.4, 0.08, 'paint'); steps(23.3, -61.2, -1, 0); container(56, -61, -0.1, 'paintR', { open: true }); barrier(40, -63.4, 0.1); barrier(18, -73, 0.2); bags(47, -62.4, 4, 5, 0, 0.7); bags(33, -75, 4, 5, PI, 0.8); barrel(52, -72.6, 'rust'); barrel(52.6, -72.3, 'paintB'); crate(64.8, -72.6, 1.1, 0.3); rubble(66, -58, 1.8, 24, ['conc', 'rock']); boulder(24, -77, 1.6); boulder(58, -78, 1.9); boulder(69, -63, 1.1);
    pallet(44, -72.4, 0.4); tyre(29, -72.6); container(43, -78, 0.15, 'paintB'); steps(47, -78.8, 1, 0);
  }

  // ================= water tower =================
  {
    const x = 30, z = -53.5, y = 0, d = 9; for (const a of [-1, 1]) for (const b of [-1, 1]) { beam('rust', V(x + a * 2.7, y - 0.3, z + b * 2.7), V(x + a * 1.9, d - 0.3, z + b * 1.9), 0.24); for (let k = 0; k < 6; k++) { const q = 2.7 - 0.8 * (k + 0.5) / 6; B.aabb(x + a * q - 0.17, x + a * q + 0.17, z + b * q - 0.17, z + b * q + 0.17, k * 1.45, (k + 1) * 1.45, 'metal'); } }
    for (let k = 1; k < 4; k++) { const h = k * 2.4, q = 2.7 - 0.8 * h / 8.7, q2 = 2.7 - 0.8 * Math.min(8.6, h + 2.4) / 8.7, c = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; c.forEach(([a, b], i) => { const [e, f] = c[(i + 1) % 4]; rod('rust', V(x + a * q, h, z + b * q), V(x + e * q, h, z + f * q), 0.045); rod('rust', V(x + a * q, h, z + b * q), V(x + e * q2, Math.min(8.6, h + 2.4), z + f * q2), 0.026); }); }
    B.add(new THREE.CylinderGeometry(3.6, 3.6, 0.1, 40), 'rust', mtx(x, d - 0.05, z), { tint: 0.85 }); Z.disc(x, z, 3.6, d - 0.25, d, 'metal'); Z.ring(x, z, 3.52, d, 26, PI / 2, 0.42);
    const r = 2.35, h = 4.2; const g = new THREE.CylinderGeometry(r, r, h, 40, 6, true), u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < p.count; i++) u.setXY(i, u.getX(i) * 2 * PI * r / 1.7, p.getY(i) / 1.7); B.add(g, 'paintB', mtx(x, d + h / 2, z), { uv: 'keep', tint: 0.95 }); for (let k = 0; k <= 3; k++) B.add(new THREE.TorusGeometry(r + 0.01, 0.045, 6, 40), 'rust', mtx(x, d + k * h / 3, z, PI / 2)); B.add(new THREE.CylinderGeometry(0.2, r + 0.1, 1.3, 40, 1, true), 'rust', mtx(x, d + h + 0.65, z)); Z.disc(x, z, r, d, d + h, 'metal'); Z.disc(x, z, 1.2, d + h, d + h + 0.8, 'metal'); rod('rust', V(x, 0, z), V(x, d, z), 0.13); B.aabb(x - 0.13, x + 0.13, z - 0.13, z + 0.13, 0, d, 'metal');
    Z.ladder(x, z + 3.6 + 0.14, 0, 1, H(x, z + 4), d); occ(x - 3, x + 3, z - 3, z + 3, 0.6); barrel(34, -51.5, 'rust'); crate(26, -51.4, 1.1, 0.3); bags(35, -56, 3.4, 5, PI / 2, 0.6);
  }

  // ================= quarry with ledges (north-west) =================
  {
    const face = (x0, x1, z0, z1, y0, y1, jx = 0.1) => { const w = x1 - x0, h = y1 - y0, d = z1 - z0, n = (l) => Math.max(1, Math.round(l / (low ? 1.3 : 0.62))), g = new THREE.BoxGeometry(w, h, d, n(w), Math.max(1, Math.round(h / 0.45)), n(d)), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i) + (x0 + x1) / 2, y = p.getY(i) + (y0 + y1) / 2, z = p.getZ(i) + (z0 + z1) / 2, k = Math.floor(y * 2.3) * 3.7, a = (vnoise(x * 0.9 + z * 1.1 + k, y * 2 + 5) - 0.5) * 2 * jx, b = (vnoise(z * 1.2 - x * 0.8 + 31, y * 2 + k) - 0.5) * 2 * jx, top = Math.abs(y - y1) < 0.01; p.setXYZ(i, p.getX(i) + a, p.getY(i) + (top ? (vnoise(x * 0.8, z * 0.8) - 0.5) * 0.08 : 0), p.getZ(i) + b); }
      const f = g.toNonIndexed(); f.computeVertexNormals(); B.add(f, 'rock', mtx((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), { tint: rr(0.78, 0.95) }); B.aabb(x0, x1, z0, z1, y0, y1, 'concrete'); };
    face(-61, -37, -76, -60.5, -0.6, 0.9); face(-61, -41.5, -76, -63.5, 0.9, 1.8); face(-61, -46, -76, -66.5, 1.8, 2.7); face(-61, -49, -76, -69, 2.7, 3.6); face(-61, -52.5, -76, -71, 3.6, 4.5); face(-61, -56, -76, -72.8, 4.5, 5.4); occ(-61, -37, -76, -60.5, 0.6);
    // cut blocks: cover, stepping stones, and a second small summit
    const block = (x, z, w, h, d, ry = 0, y = H(x, z)) => { const g = box(w, h, d, 0.05); B.add(g, 'rock', mtx(x, y + h / 2, z, 0, ry), { tint: rr(0.85, 1.1) }); B.solid(x, z, w, d, y - 0.3, y + h, ry, 'concrete'); occ(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0.2); };
    block(-34, -64, 2.2, 0.9, 1.6); block(-32.2, -66.6, 2.4, 1.8, 2.4); block(-32.4, -70, 2.6, 2.7, 3); block(-35.6, -58, 2, 0.95, 1.4, 0.3); block(-49, -56.6, 2.4, 1.1, 1.5, 0.2); block(-55, -57.4, 1.8, 0.9, 1.4, -0.3); block(-44, -53, 2.6, 1.0, 1.3, 1.2); block(-39.6, -62, 1.5, 0.8, 1.3, 0.2, 0.9); block(-44, -65, 1.6, 0.9, 1.4, 0.1, 1.8); block(-58.8, -64, 1.8, 0.9, 1.6, 0.2, 1.8); block(-51, -67.7, 1.5, 0.85, 1.2, 0, 2.7); block(-64, -58, 2.4, 1.3, 2, 0.5); block(-28, -60.5, 1.5, 0.9, 2.2, 0.1);
    planks(-37.5, -33.2, -70.4, -69.8, 2.75, 0.06); planks(-46.4, -37.3, -70.5, -69.7, 2.76, 0.07); { post('wood', -42, -70.1, 1.8, 2.69, 0.14, 'wood'); post('wood', -37.4, -70.1, 0.9, 2.69, 0.14, 'wood'); }
    for (const [x, z, r] of [[-65, -70, 1.8], [-66, -64, 1.2], [-29, -72, 1.5], [-52, -50, 1.4], [-63, -50, 1.7], [-40, -79, 1.3], [-58, -79.5, 1.5]]) { boulder(x, z, r); boulder(x + r, z + r * 0.5, r * 0.35, false, 2); } rubble(-37, -56, 2, 34, ['rock']); rubble(-46, -58.6, 1.7, 26, ['rock']); truck(-29.5, -53.4, -0.5, 'paintB', 'rust'); barrel(-31, -57, 'rust'); crate(-54, -59, 1.1, 0.2);
  }

  // ================= western outpost and pipeline =================
  {
    const x = -48.5, y = 2.8, r = 0.55; for (const s of [-0.62, 0.62]) { const g = new THREE.CylinderGeometry(r, r, 46, low ? 14 : 22, 1, true); B.add(g, s > 0 ? 'paint' : 'rust', mtx(x + s, y, 6, PI / 2), { tint: 0.9 }); for (let k = 0; k <= 8; k++) B.add(new THREE.TorusGeometry(r + 0.03, 0.05, 6, low ? 14 : 22), 'rust', mtx(x + s, y, -16.8 + k * 5.7)); for (const e of [-17, 29]) B.add(new THREE.CylinderGeometry(r, r, 0.04, 20), 'rust', mtx(x + s, y, e, PI / 2)); }
    B.aabb(x - 1.1, x + 1.1, -17, 29, y - r, y + 0.1, 'metal'); B.aabb(x - 0.95, x + 0.95, -17, 29, y + 0.1, y + r, 'metal'); planks(x - 0.34, x + 0.34, -17, 29, y + r + 0.05, 0.05, 0.004);
    for (const z of [-15, -4.8, 5.4, 15.6, 26]) { for (const s of [-1.25, 1.25]) post('conc', x + s, z, H(x + s, z) - 0.3, y - r + 0.02, 0.24, 'concrete'); bx('conc', x - 1.4, x + 1.4, z - 0.16, z + 0.16, y - r - 0.22, y - r, 'concrete'); }
    for (const [z, e] of [[-18, -1], [30, 1]]) { const g = H(x, z); crate(x, z + e * 0.1, 1.05, 0, g, 0.9); crate(x, z + e * 0.1, 1.05, 0.03, g + 0.9, 0.9); crate(x, z + e * 0.1, 1.05, 0, g + 1.8, 0.8); crate(x + 1.1, z + e * 0.1, 1.05, 0, H(x + 1.1, z), 0.9); crate(x + 1.1, z + e * 0.1, 1.05, 0.02, H(x + 1.1, z) + 0.9, 0.9); crate(x + 2.2, z + e * 0.1, 1.05, 0.04, H(x + 2.2, z), 0.9); }
    // a ruined house, sandbag nests, containers
    const hx = -64, hz = 16, f = H(hx + 4, hz + 4) + 0.1; bx('conc', hx - 0.3, hx + 8.3, hz - 0.3, hz + 7.3, f - 1.2, f, 'concrete', { tint: 0.9 }); wall('brick', hx, hz, 8, 3, 'x', { y: f, jag: 1.4, open: [{ a: 1.4, b: 2.8, y0: 0.95, y1: 2.2 }, { a: 5, b: 6.4, y0: 0, y1: 2.2 }] }); wall('brick', hx, hz + 7, 8, 3, 'x', { y: f, open: [{ a: 1.2, b: 2.6, y0: 0, y1: 2.2 }, { a: 4.8, b: 6.2, y0: 0.95, y1: 2.2 }] }); wall('brick', hx, hz, 7, 3, 'z', { y: f, open: [{ a: 3, b: 4.4, y0: 0.95, y1: 2.2 }] }); wall('brick', hx + 8, hz, 7, 3, 'z', { y: f, jag: 1.8, open: [{ a: 2.6, b: 4, y0: 0, y1: 2.2 }] });
    bx('conc', hx - 0.2, hx + 4.4, hz - 0.2, hz + 7.2, f + 3, f + 3.22, 'concrete', { occDown: 0.35, tint: 0.85 }); occ(hx, hx + 8, hz, hz + 7, 0.45); rubble(hx + 6.6, hz + 1.6, 1.4, 30, ['brick', 'conc']); bricks(hx + 8.6, hz + 5, 1.6, low ? 16 : 44); { const q = f; for (const [a, h] of [[0, 1], [1.02, 2], [2.04, 3]]) for (let k = 0; k < h; k++) crate(hx + 7.2 - a, hz + 6.2, 1, rr(-0.03, 0.03), q + k * 0.9, 0.9); }
    container(-68.6, -24, PI / 2 + 0.12, 'paint'); container(-63.8, -30, 0.2, 'paintR', { open: true }); steps(-68.8, -19.9, 0, 1); container(-55, 33, 0.5, 'rust'); steps(-58.4, 34.9, -1, 0); bags(-55.4, -11, 4.2, 5, 0.1, 0.9); bags(-41.8, -8.4, 4, 5, PI / 2, 0.8); bags(-54.6, 9.4, 4, 5, 0, 0.7); barrier(-43.6, 3.4, PI / 2); barrier(-42.4, 12.4, 0.3); barrier(-56, -20.4, 0.6); barrier(-66, 6.4, 0.1); crate(-43, -16.6, 1.1, 0.2); crate(-44, -16.2, 1.05, 0.4); crate(-62.4, -14, 1.1, 0.1); barrel(-52, -13, 'rust'); barrel(-52.6, -12.6, 'paintB'); barrel(-45, 20.4, 'rust', true); pallet(-54, -31, 0.5); tyre(-44.4, 25.4); tyre(-61, -36.5); boulder(-68.6, -9, 1.4); boulder(-41, -34, 1.5); boulder(-60, -42, 2); boulder(-68, 29, 1.6); boulder(-43, 31.6, 1.1); rubble(-65.6, -12, 1.4, 16);
  }

  // ================= places in between =================
  container(26, 42.5, 0.7, 'paintR'); steps(22.8, 45.4, -1, 0); container(17, 47.4, 0.05, 'paintB'); container(17.3, 47.5, 0.1, 'paint', { y: H(17, 47.4) + HC }); steps(21.2, 47.6, 1, 0); barrier(9, 49, 0.4); barrier(-6.4, 47.5, 0.1); bags(32, 36, 4, 5, 0.6, 0.8); bags(-28, 53.6, 4, 5, 0.2, 0.8); crate(-24, 60.6, 1.1, 0.5); crate(-23, 61, 1.05, 0.2); boulder(-30, 66, 1.7); boulder(-20, 53, 1.1); boulder(36, 68, 1.6); boulder(60, 72, 1.8); boulder(46, 70, 1.4); boulder(69, 24, 1.5); boulder(-6, 81, 1.5); boulder(48, 28, 1.2); container(54, 25, 0.25, 'paint', { open: true }); steps(50.2, 26, -1, 0); container(63, 21, PI / 2 - 0.2, 'paintR'); barrel(58.8, 27, 'rust'); barrel(59.4, 27.3, 'paint'); container(-20, -53, 0.25, 'paintB'); steps(-23.9, -52, -1, 0); container(-19.6, -53, 0.3, 'paintR', { y: H(-20, -53) + HC }); container(12, -60, PI / 2 - 0.15, 'rust'); barrier(3, -63, 0.2); barrier(-3, -76, 0.4); boulder(4, -78, 1.7); crate(-12.6, -72, 1.1, 0.3); bags(10, -73.6, 4, 5, 0.2, 0.8); container(46.6, -50, 0.12, 'paint'); steps(42.8, -49.6, -1, 0); container(62, -47, -0.25, 'paintB', { open: true }); bags(54, -43.6, 4, 5, 0, 0.8); barrier(40, -40, 0.7); rubble(40, 14, 1.6, 20, ['conc', 'rock']); barrier(40.6, -12.6, PI / 2); crate(41, 3.4, 1.1, 0.3); barrel(56, 66, 'rust'); barrel(56.6, 65.6, 'paintR'); container(62, 66, 0.9, 'paintR'); container(45, 63, PI / 2 + 0.15, 'rust'); steps(45.6, 67, 0, 1);
}
