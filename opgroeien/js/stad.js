// World module: see CONTRACT. Sky, sun, terrain, props, collision, ray queries.
import * as THREE from 'three';
import { installFog, loadAssets, createSky, createMaterials, sunDir, weather } from './world-mat.js';
import { Builder, rnd, rr, setSeed, setPlain } from './world-kit.js';
import { createHeights, createGround, createDust, slabAt, BX, BZ } from './world-terrain.js';
import { buildProps } from './world-props.js';
import { inShelter } from './world-shelter.js';
import { HOUSE, inHouse } from './world-house.js';

export async function createWorld({ scene, renderer, quality, onProgress }) {
  setSeed(90210);
  installFog();
  const tex = await loadAssets(quality, (p) => onProgress && onProgress(p * 0.8));
  const pause = () => new Promise((r) => setTimeout(r, 0));
  const envMap = createSky(scene, renderer, tex);
  const heightAt = createHeights(); await pause();
  const M = createMaterials(tex, quality);
  const B = new Builder(heightAt); B.occl = [];
  setPlain(quality.tier === 'low'); buildProps(B, scene, tex, quality); setPlain(false); onProgress && onProgress(0.88); await pause();
  B.build(scene, M); onProgress && onProgress(0.94); await pause();
  // tufts hugging the foot of walls and containers
  const clumps = []; for (const o of B.occl) if (o[4] < 0.3) for (const [x, z] of [[o[0] - 0.15, rr(o[2], o[3])], [o[1] + 0.15, rr(o[2], o[3])], [rr(o[0], o[1]), o[2] - 0.15], [rr(o[0], o[1]), o[3] + 0.15]]) if (rnd() < 0.4 && slabAt(x, z) < 0.98 && !B.occl.some((q) => x > q[0] && x < q[1] && z > q[2] && z < q[3])) clumps.push([x, z, 5, 0.22]);
  const { wind } = createGround(scene, tex, quality, heightAt, B.occl, clumps);
  const pebbles = scatterPebbles(scene, tex, M, quality, heightAt);
  const dust = createDust(scene, tex, quality);

  // ---- sun ----
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.70, 0.42), 7.5);
  const ext = quality.tier === 'high' ? 44 : quality.tier === 'medium' ? 34 : 26;
  sun.castShadow = true; sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = 1; sc.far = 190;
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = quality.tier === 'high' ? 0.035 : 0.06; sun.shadow.radius = 1.6;
  scene.add(sun, sun.target);

  const C = B.colliders; // may grow and change after creation: safehouse doors

  // ---- collider grid ----
  // Fine cells hold everything that can touch a body standing in them, coarse cells serve the rays. Lists keep the order of C.
  const FC = 2, FN = 120, RC = 4, RN = 60, PAD = 1, fine = Array.from({ length: FN * FN }, () => []), coarse = Array.from({ length: RN * RN }, () => []); let known = 0;
  const fi = (v) => { const i = Math.floor(v / FC) + FN / 2; return i < 0 ? 0 : i >= FN ? FN - 1 : i; }, ri = (v) => { const i = Math.floor(v / RC) + RN / 2; return i < 0 ? 0 : i >= RN ? RN - 1 : i; };
  function sync() {
    for (; known < C.length; known++) { const c = C[known];
      for (let j = fi(c.minZ - PAD), j1 = fi(c.maxZ + PAD); j <= j1; j++) for (let i = fi(c.minX - PAD), i1 = fi(c.maxX + PAD); i <= i1; i++) fine[j * FN + i].push(c);
      if (!c.thin) for (let j = ri(c.minZ - 0.01), j1 = ri(c.maxZ + 0.01); j <= j1; j++) for (let i = ri(c.minX - 0.01), i1 = ri(c.maxX + 0.01); i <= i1; i++) coarse[j * RN + i].push(known); }
  }
  // ---- collision ----
  const res = { grounded: false, floorY: 0, surface: 'dirt', ceil: false }, EDGE = 0.4;
  function floorAt(L, pos, r2) {
    let fy = heightAt(pos.x, pos.z); res.surface = '';
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (c.maxY > fy && c.maxY <= pos.y + EDGE && pos.x + r2 > c.minX && pos.x - r2 < c.maxX && pos.z + r2 > c.minZ && pos.z - r2 < c.maxZ) { fy = c.maxY; res.surface = c.surface; } }
    return fy;
  }
  // ---- things that move: cars. { on, x, y, z, yaw, boxes: [{ x, z, hx, hz, y0, y1 }] }, boxes in the frame of the car
  let api = { ownCar: null }; const movers = [], near = (m, x, z, r) => m.on && (m.x - x) ** 2 + (m.z - z) ** 2 < (3.2 + r) ** 2;
  function pushOut(pos, radius, height, skip) {
    let hit = false;
    for (const m of movers) {
      if (m === skip || !near(m, pos.x, pos.z, radius)) continue; const c = Math.cos(m.yaw), s = Math.sin(m.yaw);
      for (const b of m.boxes) {
        if (m.y + b.y1 <= pos.y + EDGE || m.y + b.y0 >= pos.y + height) continue;
        const dx = pos.x - m.x, dz = pos.z - m.z, lx = dx * c - dz * s - b.x, lz = dx * s + dz * c - b.z, ax = Math.abs(lx) - b.hx, az = Math.abs(lz) - b.hz; if (ax >= radius || az >= radius) continue;
        let px = 0, pz = 0;
        if (ax > 0 && az > 0) { const d = Math.hypot(ax, az); if (d >= radius) continue; px = Math.sign(lx) * ax / d * (radius - d); pz = Math.sign(lz) * az / d * (radius - d); }
        else if (ax > az) px = (Math.sign(lx) || 1) * (radius - ax); else pz = (Math.sign(lz) || 1) * (radius - az);
        pos.x += px * c + pz * s; pos.z += -px * s + pz * c; hit = true;
      }
    }
    return hit;
  }
  function moverFloor(pos, r2, fy, skip) {
    for (const m of movers) { if (m === skip || !near(m, pos.x, pos.z, 0)) continue; const c = Math.cos(m.yaw), s = Math.sin(m.yaw), dx = pos.x - m.x, dz = pos.z - m.z;
      for (const b of m.boxes) { const top = m.y + b.y1; if (top > fy && top <= pos.y + EDGE && Math.abs(dx * c - dz * s - b.x) < b.hx + r2 && Math.abs(dx * s + dz * c - b.z) < b.hz + r2) { fy = top; res.surface = 'metal'; } } }
    return fy;
  }
  const lo = new THREE.Vector3(), ld = new THREE.Vector3(), inBox = (b, m) => Math.abs(lo.x - b.x) < b.hx + 0.1 && Math.abs(lo.z - b.z) < b.hz + 0.1 && lo.y > b.y0 - 0.4 && lo.y < b.y1 + 0.1;
  /** Nearest car along a ray, as { t, nx, ny, nz } in mh, or -1. A ray that starts or ends inside a car goes through that car. */
  const mh = { nx: 0, ny: 0, nz: 0 };
  function rayMovers(ox, oy, oz, dx, dy, dz, max, ends) {
    let best = -1;
    for (const m of movers) {
      if (!m.on || m === api.ownCar) continue; const ex = m.x - ox, ez = m.z - oz, along = ex * dx + ez * dz, f = dx * dx + dz * dz, t = f > 1e-9 ? Math.max(0, Math.min(max, along / f)) : 0; if ((ex - dx * t) ** 2 + (ez - dz * t) ** 2 > 10.3) continue;
      const c = Math.cos(m.yaw), s = Math.sin(m.yaw), loc = (v, x, y, z) => v.set(x * c - z * s, y, x * s + z * c);
      if (ends) { loc(lo, ox + dx * max - m.x, oy + dy * max - m.y, oz + dz * max - m.z); if (m.boxes.some(inBox)) continue; }
      loc(lo, ox - m.x, oy - m.y, oz - m.z); if (m.boxes.some(inBox)) continue; loc(ld, dx, dy, dz);
      for (const b of m.boxes) {
        bx.minX = b.x - b.hx; bx.maxX = b.x + b.hx; bx.minZ = b.z - b.hz; bx.maxZ = b.z + b.hz; bx.minY = b.y0; bx.maxY = b.y1;
        const q = rayBox(bx, lo.x, lo.y, lo.z, inv(ld.x), inv(ld.y), inv(ld.z), best < 0 ? max : best); if (q < 0) continue; best = q;
        const nx = hitAxis === 0 ? hitSign : 0, nz = hitAxis === 2 ? hitSign : 0; mh.nx = nx * c + nz * s; mh.ny = hitAxis === 1 ? hitSign : 0; mh.nz = -nx * s + nz * c;
      }
    }
    return best;
  }
  const bx = {};

  /** Moves a body out of walls. Body radius up to PAD. res.ceil: the head touched something above and pos.y was lowered. skip: a car that does not count. */
  function collide(pos, radius, height, skip) {
    if (C.length !== known) sync(); res.ceil = false;
    if (!(Math.abs(pos.x) < 1e4 && Math.abs(pos.z) < 1e4)) pos.set(playerStart.pos.x, playerStart.pos.y, playerStart.pos.z);
    for (let it = 0; it < 4; it++) { let hit = false; const L = fine[fi(pos.z) * FN + fi(pos.x)];
      for (let i = 0; i < L.length; i++) { const c = L[i];
        if (c.maxY <= pos.y + EDGE || c.minY >= pos.y + height) continue;
        if (pos.x + radius <= c.minX || pos.x - radius >= c.maxX || pos.z + radius <= c.minZ || pos.z - radius >= c.maxZ) continue;
        const qx = Math.max(c.minX, Math.min(pos.x, c.maxX)), qz = Math.max(c.minZ, Math.min(pos.z, c.maxZ)), dx = pos.x - qx, dz = pos.z - qz, d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        // a jump against a ceiling stops the jump instead of shoving the body aside
        if (c.minY > pos.y + height * 0.55 && c.minY - height >= floorAt(L, pos, radius * 0.7) - 0.02) { pos.y = c.minY - height; res.ceil = true; continue; }
        if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (radius - d) / d; pos.x += dx * k; pos.z += dz * k; }
        else { const l = pos.x - c.minX, r = c.maxX - pos.x, n = pos.z - c.minZ, f = c.maxZ - pos.z, m = Math.min(l, r, n, f); if (m === l) pos.x = c.minX - radius; else if (m === r) pos.x = c.maxX + radius; else if (m === n) pos.z = c.minZ - radius; else pos.z = c.maxZ + radius; }
        hit = true; }
      if (movers.length && pushOut(pos, radius, height, skip)) hit = true;
      if (!hit) break; }
    // rounded-rectangle bounds
    const R = 8, ax = Math.abs(pos.x) - (BX - R), az = Math.abs(pos.z) - (BZ - R);
    if (ax > 0 && az > 0) { const l = Math.hypot(ax, az); if (l > R) { pos.x = Math.sign(pos.x) * (BX - R + ax / l * R); pos.z = Math.sign(pos.z) * (BZ - R + az / l * R); } }
    else { if (ax > R) pos.x = Math.sign(pos.x) * BX; if (az > R) pos.z = Math.sign(pos.z) * BZ; }
    let fy = floorAt(fine[fi(pos.z) * FN + fi(pos.x)], pos, radius * 0.7); if (movers.length) fy = moverFloor(pos, radius * 0.7, fy, skip); if (!res.surface) res.surface = slabAt(pos.x, pos.z) > 0.6 ? 'concrete' : 'dirt';
    res.floorY = fy; if (pos.y < fy) pos.y = fy; res.grounded = pos.y <= fy + 0.03; return res;
  }

  /** Underside of the lowest box above height `from` over this footprint, or Infinity. */
  function ceiling(pos, radius, from) {
    if (C.length !== known) sync(); let y = Infinity; const r = radius * 0.95, L = fine[fi(pos.z) * FN + fi(pos.x)];
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (c.minY >= from && c.minY < y && pos.x + r > c.minX && pos.x - r < c.maxX && pos.z + r > c.minZ && pos.z - r < c.maxZ) y = c.minY; }
    return y;
  }

  // ---- rays ----
  let hitAxis = 0, hitSign = 0;
  function rayBox(c, ox, oy, oz, ix, iy, iz, max) { // slab test, returns distance or -1
    let a = (c.minX - ox) * ix, b = (c.maxX - ox) * ix, t0 = Math.min(a, b), t1 = Math.max(a, b), ax = 0;
    a = (c.minY - oy) * iy; b = (c.maxY - oy) * iy; let lo = Math.min(a, b), hi = Math.max(a, b); if (lo > t0) { t0 = lo; ax = 1; } if (hi < t1) t1 = hi;
    a = (c.minZ - oz) * iz; b = (c.maxZ - oz) * iz; lo = Math.min(a, b); hi = Math.max(a, b); if (lo > t0) { t0 = lo; ax = 2; } if (hi < t1) t1 = hi;
    if (t1 < t0 || t0 < 0 || t0 > max) return -1; hitAxis = ax; hitSign = -Math.sign(ax === 0 ? ix : ax === 1 ? iy : iz); return t0;
  }
  const inv = (v) => 1 / (Math.abs(v) < 1e-8 ? (v < 0 ? -1e-8 : 1e-8) : v);
  function terrainRay(o, d, max) {
    let t = 0, prev = 0;
    for (let i = 0; i < 400 && t < max; i++) {
      const h = o.y + d.y * t - heightAt(o.x + d.x * t, o.z + d.z * t);
      if (h < 0) { let a = prev, b = t; for (let k = 0; k < 9; k++) { const m = (a + b) / 2; (o.y + d.y * m < heightAt(o.x + d.x * m, o.z + d.z * m)) ? b = m : a = m; } return b; }
      if (h > 14 && d.y >= 0) return -1;
      prev = t; t += Math.max(0.35, Math.min(h * 0.7, 6));
    }
    return -1;
  }
  const seen = new Uint32Array(1 << 15); let turn = 0;
  let bi = -1, axis = 0, sg = 0;
  /** Nearest solid collider along the ray, or any one when `any` is set. Walks the coarse cells in order. */
  function walk(ox, oy, oz, dx, dy, dz, max, any) {
    if (C.length !== known) sync(); if (++turn > 4e9) { seen.fill(0); turn = 1; }
    const ix = inv(dx), iy = inv(dy), iz = inv(dz); let best = max; bi = -1;
    let i = ri(ox), j = ri(oz); const LIM = RC * RN / 2, sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, tdx = Math.abs(ix) * RC, tdz = Math.abs(iz) * RC;
    let tx = ((i - RN / 2 + (sx > 0 ? 1 : 0)) * RC - ox) * ix, tz = ((j - RN / 2 + (sz > 0 ? 1 : 0)) * RC - oz) * iz, t = 0; if (Math.abs(dx) < 1e-7) tx = Infinity; if (Math.abs(dz) < 1e-7) tz = Infinity;
    if (Math.abs(ox) >= LIM || Math.abs(oz) >= LIM) { // from outside the grid: test everything
      for (let k = 0; k < C.length; k++) { if (C[k].thin) continue; const q = rayBox(C[k], ox, oy, oz, ix, iy, iz, best); if (q >= 0) { best = q; bi = k; axis = hitAxis; sg = hitSign; if (any) return best; } } return bi < 0 ? -1 : best; }
    while (t <= best) {
      const L = coarse[j * RN + i];
      for (let q = 0; q < L.length; q++) { const k = L[q]; if (seen[k] === turn) continue; seen[k] = turn; const c = rayBox(C[k], ox, oy, oz, ix, iy, iz, best); if (c >= 0 && (c < best || k > bi)) { best = c; bi = k; axis = hitAxis; sg = hitSign; if (any) return best; } }
      if (tx < tz) { t = tx; tx += tdx; i += sx; if (i < 0 || i >= RN) break; } else { t = tz; tz += tdz; if (t === Infinity) break; j += sz; if (j < 0 || j >= RN) break; }
    }
    return bi < 0 ? -1 : best;
  }
  function raycast(o, d, max = 200, out) {
    const first = walk(o.x, o.y, o.z, d.x, d.y, d.z, max, false), car = movers.length ? rayMovers(o.x, o.y, o.z, d.x, d.y, d.z, first < 0 ? max : first, false) : -1, best = car >= 0 ? car : first < 0 ? max : first;
    const g = terrainRay(o, d, best); if (g < 0 && bi < 0 && car < 0) return null;
    out = out || {}; out.point = out.point || new THREE.Vector3(); out.normal = out.normal || new THREE.Vector3();
    if (g >= 0) { out.distance = g; out.point.copy(o).addScaledVector(d, g); const { x, z } = out.point; out.normal.set(heightAt(x - 0.3, z) - heightAt(x + 0.3, z), 0.6, heightAt(x, z - 0.3) - heightAt(x, z + 0.3)).normalize(); out.surface = slabAt(x, z) > 0.6 ? 'concrete' : 'dirt'; }
    else if (car >= 0) { out.distance = car; out.point.copy(o).addScaledVector(d, car); out.normal.set(mh.nx, mh.ny, mh.nz); out.surface = 'metal'; }
    else { out.distance = best; out.point.copy(o).addScaledVector(d, best); out.normal.set(axis === 0 ? sg : 0, axis === 1 ? sg : 0, axis === 2 ? sg : 0); out.surface = C[bi].surface; }
    return out;
  }
  const dv = new THREE.Vector3();
  function lineOfSight(a, b) {
    dv.subVectors(b, a); const L = dv.length(); if (L < 1e-4) return true; dv.multiplyScalar(1 / L);
    if (walk(a.x, a.y, a.z, dv.x, dv.y, dv.z, L, true) >= 0) return false;
    if (movers.length && rayMovers(a.x, a.y, a.z, dv.x, dv.y, dv.z, L, true) >= 0) return false;
    return terrainRay(a, dv, L - 0.05) < 0;
  }

  // ---- gameplay points ----
  const free = (x, z, r, y = heightAt(x, z)) => { if (Math.abs(x) > BX - 3 || Math.abs(z) > BZ - 3) return false; for (const c of C) if (c.maxY > y + 0.4 && c.minY < y + 1.8 && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false; return true; };
  const P = (x, z) => new THREE.Vector3(x, heightAt(x, z), z);
  const playerStart = { pos: P(1, 41), yaw: 0 };
  const enemySpawns = [[-2, -40], [-14, -33], [14, -40], [20, -31], [-24, -35], [30, -22], [-31, -20], [31, -38], [-33, -10], [33, 2], [0, -28], [-6, -44], [32, 15], [-34, 8], [24, -12], [-9, -36],
    [-20, -60], [-8, -74], [6, -62], [16, -78], [38, -60], [52, -58], [64, -76], [68, -48], [46, -46], [44, 0], [55.3, -1], [66, 14], [44, 24], [68, 30], [66, 62], [50, 60], [36, 56], [38, 76], [12, 78], [2, 60], [-12, 72], [-26, 60], [-34, 76], [-52, 70], [-68, 66], [-42, 36], [-66, 34],
    [-52, 24], [-68, 14], [-44, 8], [-46, -12], [-66, -18], [-54, -36], [-66, -46], [-40, -48], [-30, -76], [HOUSE.x - 2.4, HOUSE.z + 2.2], [HOUSE.x + 4.6, HOUSE.z + 2.2]].filter(([x, z]) => free(x, z, 0.6) && !inShelter(x, z, 2)).map(([x, z]) => P(x, z));
  const coverPoints = [];
  for (const c of C) { const h = c.maxY - heightAt((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2), w = c.maxX - c.minX, d = c.maxZ - c.minZ; if (c.thin || h < 0.65 || h > 3.2 || c.minY > 0.8 || Math.max(w, d) < 0.8) continue;
    const mx = (c.minX + c.maxX) / 2, mz = (c.minZ + c.maxZ) / 2; for (const [x, z] of [[c.minX - 0.6, mz], [c.maxX + 0.6, mz], [mx, c.minZ - 0.6], [mx, c.maxZ + 0.6]]) if (free(x, z, 0.4) && !inShelter(x, z) && !coverPoints.some((p) => Math.hypot(p.x - x, p.z - z) < 1.3)) coverPoints.push(P(x, z)); }
  const pickups = [[-1, 11], [9.6, 2.9], [-23, -7.5], [19.5, -19.5], [-16, 8], [23, 5], [5, -17.5], [-20, 26], [-3.8, -31], [55.3, -11], [44, 30], [-50, 38], [-52, -20], [36, -62], [8, 60]].filter(([x, z]) => free(x, z, 0.3)).map(([x, z]) => { const p = P(x, z); for (const c of C) if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && c.maxY < p.y + 0.5) p.y = Math.max(p.y, c.maxY); return p; });

  const fwd = new THREE.Vector3(), ctr = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), texel = (2 * ext) / quality.shadowSize;
  right.crossVectors(new THREE.Vector3(0, 1, 0), sunDir).normalize(); up.crossVectors(sunDir, right);
  function update(dt, t, camera) {
    if (wind) { wind.value = t; if (wind.meshes) for (const m of wind.meshes) m.visible = camera.position.distanceToSquared(m.boundingSphere.center) < (m.userData.far + 13) ** 2; }
    for (const m of pebbles) m.visible = camera.position.distanceToSquared(m.boundingSphere.center) < 46 * 46;
    if (dust) { dust.uT.value = t; dust.px.value = renderer.domElement.height * 0.9; }
    // shadow window sits ahead of the viewer, snapped to texels so edges do not swim
    camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() > 1e-6) fwd.normalize();
    ctr.copy(camera.position).addScaledVector(fwd, ext * 0.62);
    const a = Math.round(ctr.dot(right) / texel) * texel, b = Math.round(ctr.dot(up) / texel) * texel, c = ctr.dot(sunDir);
    ctr.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(sunDir, c);
    sun.target.position.copy(ctr); sun.position.copy(ctr).addScaledVector(sunDir, 110); sun.target.updateMatrixWorld();
  }
  onProgress && onProgress(1);
  return api = { ownCar: null, heightAt, colliders: C, movers, ladders: B.ladders, collide, ceiling, raycast, lineOfSight, exposure: 1, alarm: false, roofAt: (x, z) => (raycast(new THREE.Vector3(x, heightAt(x, z) + 1, z), new THREE.Vector3(0, 1, 0), 14) ? 0 : 46), enemySpawns, coverPoints, playerStart, pickups, sun, sunDir, envMap, materials: M, noise: tex.noise, update };
}

function scatterPebbles(scene, tex, M, quality, heightAt) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, n = p.count; for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.8 + 0.35 * Math.sin(x * 5 + z * 3) * Math.cos(y * 4 + z); p.setXYZ(i, x * k, y * k * 0.6, z * k); }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); const aux = new Float32Array(n * 2); for (let i = 0; i < n; i++) { aux[i * 2] = 0.7; aux[i * 2 + 1] = 0.85; } g.setAttribute('aux', new THREE.BufferAttribute(aux, 2));
  const N = quality.tier === 'low' ? 1200 : quality.tier === 'medium' ? 3000 : 6400, S = 24, cells = new Map(), o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < N; i++) { const x = rr(-BX - 2, BX + 2), z = rr(-BZ - 2, BZ + 2), k = Math.floor(x / S) + '|' + Math.floor(z / S); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([x, z]); }
  const list = [];
  for (const [k, pts] of cells) { const m = new THREE.InstancedMesh(g, M.rock, pts.length), [ci, cj] = k.split('|').map(Number);
    pts.forEach(([x, z], i) => { const s = 0.012 + 0.07 * rnd() ** 4; o.position.set(x, heightAt(x, z) + s * 0.2, z); o.rotation.set(rr(-0.4, 0.4), rnd() * 6.3, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setScalar(rr(0.55, 1))); });
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3((ci + 0.5) * S, 0, (cj + 0.5) * S), S * 0.72 + 2); m.receiveShadow = true; m.castShadow = quality.tier === 'high'; m.matrixAutoUpdate = false; m.name = 'pebbles'; m.raycast = () => {}; scene.add(m); list.push(m); }
  return list; // shown only close by: they are at most eight centimetres
}
