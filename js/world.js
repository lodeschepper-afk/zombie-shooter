// World module: see CONTRACT. Sky, sun, terrain, props, collision, ray queries.
import * as THREE from 'three';
import { installFog, loadAssets, createSky, createMaterials, sunDir, weather } from './world-mat.js';
import { Builder, rnd, rr, setSeed } from './world-kit.js';
import { createHeights, createGround, createDust, slabAt, BX, BZ } from './world-terrain.js';
import { buildProps } from './world-props.js';
import { inShelter } from './world-shelter.js';

export async function createWorld({ scene, renderer, quality, onProgress }) {
  setSeed(90210);
  installFog();
  const tex = await loadAssets(quality, (p) => onProgress && onProgress(p * 0.8));
  const pause = () => new Promise((r) => setTimeout(r, 0));
  const envMap = createSky(scene, renderer, tex);
  const heightAt = createHeights(); await pause();
  const M = createMaterials(tex, quality);
  const B = new Builder(heightAt); B.occl = [];
  buildProps(B, scene, tex, quality); onProgress && onProgress(0.88); await pause();
  B.build(scene, M); onProgress && onProgress(0.94); await pause();
  // tufts hugging the foot of walls and containers
  const clumps = []; for (const o of B.occl) if (o[4] < 0.3) for (const [x, z] of [[o[0] - 0.15, rr(o[2], o[3])], [o[1] + 0.15, rr(o[2], o[3])], [rr(o[0], o[1]), o[2] - 0.15], [rr(o[0], o[1]), o[3] + 0.15]]) if (rnd() < 0.4 && slabAt(x, z) < 0.98 && !B.occl.some((q) => x > q[0] && x < q[1] && z > q[2] && z < q[3])) clumps.push([x, z, 5, 0.22]);
  const { wind } = createGround(scene, tex, quality, heightAt, B.occl, clumps);
  scatterPebbles(scene, tex, M, quality, heightAt);
  const dust = createDust(scene, tex, quality);

  // ---- sun ----
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.70, 0.42), 7.5);
  const ext = quality.tier === 'high' ? 44 : quality.tier === 'medium' ? 34 : 26;
  sun.castShadow = true; sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = 1; sc.far = 190;
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = quality.tier === 'high' ? 0.035 : 0.06; sun.shadow.radius = 1.6;
  scene.add(sun, sun.target);

  const C = B.colliders; // may grow and change after creation: safehouse doors

  // ---- collision ----
  const res = { grounded: false, floorY: 0, surface: 'dirt' };
  function collide(pos, radius, height) {
    const e = 0.4;
    if (!(Math.abs(pos.x) < 1e4 && Math.abs(pos.z) < 1e4)) pos.set(playerStart.pos.x, playerStart.pos.y, playerStart.pos.z);
    for (let it = 0; it < 3; it++) { let hit = false;
      for (let i = 0; i < C.length; i++) { const c = C[i];
        if (c.maxY <= pos.y + e || c.minY >= pos.y + height) continue;
        if (pos.x + radius <= c.minX || pos.x - radius >= c.maxX || pos.z + radius <= c.minZ || pos.z - radius >= c.maxZ) continue;
        const qx = Math.max(c.minX, Math.min(pos.x, c.maxX)), qz = Math.max(c.minZ, Math.min(pos.z, c.maxZ)), dx = pos.x - qx, dz = pos.z - qz, d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (radius - d) / d; pos.x += dx * k; pos.z += dz * k; }
        else { const l = pos.x - c.minX, r = c.maxX - pos.x, n = pos.z - c.minZ, f = c.maxZ - pos.z, m = Math.min(l, r, n, f); if (m === l) pos.x = c.minX - radius; else if (m === r) pos.x = c.maxX + radius; else if (m === n) pos.z = c.minZ - radius; else pos.z = c.maxZ + radius; }
        hit = true; }
      if (!hit) break; }
    // rounded-rectangle bounds
    const R = 8, ax = Math.abs(pos.x) - (BX - R), az = Math.abs(pos.z) - (BZ - R);
    if (ax > 0 && az > 0) { const l = Math.hypot(ax, az); if (l > R) { pos.x = Math.sign(pos.x) * (BX - R + ax / l * R); pos.z = Math.sign(pos.z) * (BZ - R + az / l * R); } }
    else { if (ax > R) pos.x = Math.sign(pos.x) * BX; if (az > R) pos.z = Math.sign(pos.z) * BZ; }
    let fy = heightAt(pos.x, pos.z), sf = slabAt(pos.x, pos.z) > 0.6 ? 'concrete' : 'dirt'; const r2 = radius * 0.7;
    for (let i = 0; i < C.length; i++) { const c = C[i]; if (c.maxY > fy && c.maxY <= pos.y + e && pos.x + r2 > c.minX && pos.x - r2 < c.maxX && pos.z + r2 > c.minZ && pos.z - r2 < c.maxZ) { fy = c.maxY; sf = c.surface; } }
    res.floorY = fy; res.surface = sf; if (pos.y < fy) pos.y = fy; res.grounded = pos.y <= fy + 0.03; return res;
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
  function raycast(o, d, max = 200, out) {
    const ix = inv(d.x), iy = inv(d.y), iz = inv(d.z); let best = max, bi = -1, axis = 0, sg = 0;
    for (let i = 0; i < C.length; i++) { if (C[i].thin) continue; const t = rayBox(C[i], o.x, o.y, o.z, ix, iy, iz, best); if (t >= 0) { best = t; bi = i; axis = hitAxis; sg = hitSign; } }
    const g = terrainRay(o, d, best); if (g < 0 && bi < 0) return null;
    out = out || {}; out.point = out.point || new THREE.Vector3(); out.normal = out.normal || new THREE.Vector3();
    if (g >= 0) { out.distance = g; out.point.copy(o).addScaledVector(d, g); const { x, z } = out.point; out.normal.set(heightAt(x - 0.3, z) - heightAt(x + 0.3, z), 0.6, heightAt(x, z - 0.3) - heightAt(x, z + 0.3)).normalize(); out.surface = slabAt(x, z) > 0.6 ? 'concrete' : 'dirt'; }
    else { out.distance = best; out.point.copy(o).addScaledVector(d, best); out.normal.set(axis === 0 ? sg : 0, axis === 1 ? sg : 0, axis === 2 ? sg : 0); out.surface = C[bi].surface; }
    return out;
  }
  const dv = new THREE.Vector3();
  function lineOfSight(a, b) {
    dv.subVectors(b, a); const L = dv.length(); if (L < 1e-4) return true; dv.multiplyScalar(1 / L); const ix = inv(dv.x), iy = inv(dv.y), iz = inv(dv.z);
    for (let i = 0; i < C.length; i++) if (!C[i].thin && rayBox(C[i], a.x, a.y, a.z, ix, iy, iz, L) >= 0) return false;
    return terrainRay(a, dv, L - 0.05) < 0;
  }

  // ---- gameplay points ----
  const free = (x, z, r, y = heightAt(x, z)) => { if (Math.abs(x) > BX - 3 || Math.abs(z) > BZ - 3) return false; for (const c of C) if (c.maxY > y + 0.4 && c.minY < y + 1.8 && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false; return true; };
  const P = (x, z) => new THREE.Vector3(x, heightAt(x, z), z);
  const playerStart = { pos: P(1, 41), yaw: 0 };
  const enemySpawns = [[-2, -40], [-14, -33], [14, -40], [20, -31], [-24, -35], [30, -22], [-31, -20], [31, -38], [-33, -10], [33, 2], [0, -28], [-6, -44], [32, 15], [-34, 8], [24, -12], [-9, -36]].filter(([x, z]) => free(x, z, 0.6) && !inShelter(x, z, 2)).map(([x, z]) => P(x, z));
  const coverPoints = [];
  for (const c of C) { const h = c.maxY - heightAt((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2), w = c.maxX - c.minX, d = c.maxZ - c.minZ; if (c.thin || h < 0.65 || h > 3.2 || c.minY > 0.8 || Math.max(w, d) < 0.8) continue;
    const mx = (c.minX + c.maxX) / 2, mz = (c.minZ + c.maxZ) / 2; for (const [x, z] of [[c.minX - 0.6, mz], [c.maxX + 0.6, mz], [mx, c.minZ - 0.6], [mx, c.maxZ + 0.6]]) if (free(x, z, 0.4) && !inShelter(x, z) && !coverPoints.some((p) => Math.hypot(p.x - x, p.z - z) < 1.3)) coverPoints.push(P(x, z)); }
  const pickups = [[-1, 11], [9.6, 2.9], [-23, -7.5], [19.5, -19.5], [-16, 8], [23, 5], [5, -17.5], [-20, 26], [-3.8, -31]].filter(([x, z]) => free(x, z, 0.3)).map(([x, z]) => { const p = P(x, z); for (const c of C) if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && c.maxY < p.y + 0.5) p.y = Math.max(p.y, c.maxY); return p; });

  const fwd = new THREE.Vector3(), ctr = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), texel = (2 * ext) / quality.shadowSize;
  right.crossVectors(new THREE.Vector3(0, 1, 0), sunDir).normalize(); up.crossVectors(sunDir, right);
  function update(dt, t, camera) {
    if (wind) { wind.value = t; if (wind.meshes) for (const m of wind.meshes) m.visible = camera.position.distanceToSquared(m.boundingSphere.center) < (m.userData.far + 13) ** 2; }
    if (dust) { dust.uT.value = t; dust.px.value = renderer.domElement.height * 0.9; }
    // shadow window sits ahead of the viewer, snapped to texels so edges do not swim
    camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() > 1e-6) fwd.normalize();
    ctr.copy(camera.position).addScaledVector(fwd, ext * 0.62);
    const a = Math.round(ctr.dot(right) / texel) * texel, b = Math.round(ctr.dot(up) / texel) * texel, c = ctr.dot(sunDir);
    ctr.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(sunDir, c);
    sun.target.position.copy(ctr); sun.position.copy(ctr).addScaledVector(sunDir, 110); sun.target.updateMatrixWorld();
  }
  onProgress && onProgress(1);
  return { heightAt, colliders: C, collide, raycast, lineOfSight, enemySpawns, coverPoints, playerStart, pickups, sun, sunDir, envMap, materials: M, noise: tex.noise, update };
}

function scatterPebbles(scene, tex, M, quality, heightAt) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, n = p.count; for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.8 + 0.35 * Math.sin(x * 5 + z * 3) * Math.cos(y * 4 + z); p.setXYZ(i, x * k, y * k * 0.6, z * k); }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); const aux = new Float32Array(n * 2); for (let i = 0; i < n; i++) { aux[i * 2] = 0.7; aux[i * 2 + 1] = 0.85; } g.setAttribute('aux', new THREE.BufferAttribute(aux, 2));
  const N = quality.tier === 'low' ? 500 : quality.tier === 'medium' ? 1200 : 2600, m = new THREE.InstancedMesh(g, M.rock, N), o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < N; i++) { const x = rr(-BX, BX), z = rr(-BZ, BZ), s = 0.012 + 0.07 * rnd() ** 4; o.position.set(x, heightAt(x, z) + s * 0.2, z); o.rotation.set(rr(-0.4, 0.4), rnd() * 6.3, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setScalar(rr(0.55, 1))); }
  m.receiveShadow = true; m.castShadow = quality.tier === 'high'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.name = 'pebbles'; m.raycast = () => {}; scene.add(m);
}
