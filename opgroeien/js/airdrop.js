// The airdrop of a building: something heavy comes through the ceiling. Where it may land and everything one sees of it (dust,
// hole, rubble, crate, smoke). What is in it, who had a share and how old it is live in session.js; the picture follows from that age.
import * as THREE from 'three';

/** Seconds after the call: the ceiling gives way, it touches the ground, the rubble lies still. */
export const DROP = { release: 6, land: 6.75, gone: 8 };
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

/** Host only: a flat, open place 20 to 45 m from the team, not behind a long detour. */
export function dropSite(world, nav, players, room = 2) {
  const team = players.filter(p => p.alive), P = team.length ? team : players, up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3();
  if (!P.length) return null;
  let cx = 0, cz = 0; for (const p of P) { cx += p.pos.x / P.length; cz += p.pos.z / P.length; }
  let best = null, bs = 1e9;
  for (let i = 0; i < (room > 2 ? 260 : 90); i++) {
    const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * (room > 2 ? 35 : 25), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    let ok = true; for (let dx = -room; dx <= room && ok; dx += 1) for (let dz = -room; dz <= room && ok; dz += 1) if (!nav.open(x + dx, z + dz)) ok = false;
    if (!ok) continue;
    const roof = world.roofAt(x, z); if ([[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([dx, dz]) => world.raycast(at.set(x + dx, 1, z + dz), up, roof - 1.2))) continue;
    let path = 1e9, near = 1e9; const k = nav.cell(x, z);
    for (const p of P) { const f = nav.flow(p.id, k); if (f && f.dist[k] < 1e8) path = Math.min(path, f.dist[k] / 10); near = Math.min(near, Math.hypot(p.pos.x - x, p.pos.z - z)); }
    const s = Math.max(0, 18 - near) * 8 + (path < 1e9 ? Math.max(0, path - 45) : 25) + Math.random() * 12;
    if (s < bs) { bs = s; best = { x, z }; }
  }
  return best;
}

function crateTexture(up) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = up ? '#33383c' : '#5a5e3a'; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,20,10' : '190,185,140'},${Math.random() * 0.09})`; g.fillRect(Math.random() * 256, Math.random() * 128, 1 + Math.random() * 26, 1 + Math.random() * 2); }
  g.strokeStyle = up ? '#d9602a' : '#2e301e'; g.lineWidth = 9; g.strokeRect(4, 4, 248, 120); g.lineWidth = 5; g.beginPath(); g.moveTo(66, 0); g.lineTo(66, 128); g.moveTo(190, 0); g.lineTo(190, 128); g.stroke();
  g.fillStyle = '#efe6cf'; if (up) { g.beginPath(); for (const [x, y] of [[128, 14], [164, 52], [142, 52], [142, 86], [114, 86], [114, 52], [92, 52]]) g.lineTo(x, y); g.fill(); } else { g.fillRect(116, 24, 24, 60); g.fillRect(98, 42, 60, 24); }
  g.font = '700 20px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.fillText(up ? 'UPGRADE' : 'VOORRAAD', 128, 110);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** upgrade: the crate with parts for a vehicle. cargo: something else hangs under the parachute (a car), which follows `fall` by itself. */
export function createAirdrop({ scene, world, cargo = false, upgrade = false, onPlane = () => {}, onLand = () => {}, smoke = () => {}, crumble = () => {} }) {
  const group = new THREE.Group(); group.name = 'airdrop'; group.visible = false; scene.add(group);
  // ---- crate
  const crate = new THREE.Group(), side = new THREE.MeshStandardMaterial({ map: crateTexture(upgrade), roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0 }); side.emissiveMap = side.map;
  const lidMat = new THREE.MeshStandardMaterial({ color: upgrade ? 0xb04a1c : 0x484b30, roughness: 0.75 }), box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.95, 1.1), side); box.position.y = 0.56;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.1, 1.18), lidMat); lid.position.y = 1.06;
  crate.add(box, lid); for (const x of [-0.5, 0.5]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 1.16), lidMat); s.position.set(x, 0.05, 0); crate.add(s); }
  crate.visible = !cargo; const fall = new THREE.Group(); fall.add(crate); group.add(fall);
  // ---- hole in the ceiling: a ragged opening with bent grid bars and daylight dust falling through
  const R = cargo ? 2.5 : 1.15, hole = new THREE.Group(), ring = [], N = 26; for (let i = 0; i < N; i++) ring.push(R * (0.78 + 0.34 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1)));
  const disc = new THREE.Shape(ring.map((r, i) => new THREE.Vector2(Math.cos(i / N * 6.2832) * r, Math.sin(i / N * 6.2832) * r))), edge = new THREE.Shape(ring.map((r, i) => new THREE.Vector2(Math.cos(i / N * 6.2832) * (r + 0.07 + 0.05 * (i % 3)), Math.sin(i / N * 6.2832) * (r + 0.07 + 0.05 * (i % 2)))));
  const flat = (g, m, y) => { const o = new THREE.Mesh(g.rotateX(Math.PI / 2), m); o.position.y = y; hole.add(o); return o; };
  flat(new THREE.ShapeGeometry(edge), new THREE.MeshStandardMaterial({ color: 0x8d8878, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }), -0.012); flat(new THREE.ShapeGeometry(disc), new THREE.MeshBasicMaterial({ color: 0x050606, polygonOffset: true, polygonOffsetFactor: -4 }), -0.024);
  const bar = new THREE.MeshStandardMaterial({ color: 0x9a9a92, roughness: 0.5, metalness: 0.5 }); for (let i = 0; i < (cargo ? 13 : 7); i++) { const a = i * 2.399, l = 0.25 + 0.55 * (i * 0.618 % 1), b = new THREE.Mesh(new THREE.BoxGeometry(0.025, l, 0.035), bar); b.position.set(Math.cos(a) * R * 0.95, -l * 0.42, Math.sin(a) * R * 0.95); b.rotation.set(Math.sin(a) * 0.55, a, -Math.cos(a) * 0.55); hole.add(b); }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.8, R * 1.25, 1, 24, 1, true).translate(0, -0.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 u; varying float f; void main(){ u = uv; vec4 v = modelViewMatrix * vec4(position, 1.0); f = abs(dot(normalize(v.xyz), normalize(normalMatrix * normal))); gl_Position = projectionMatrix * v; }', fragmentShader: 'uniform float k; varying vec2 u; varying float f; void main(){ gl_FragColor = vec4(vec3(0.85, 0.95, 1.1) * k * f * f * (0.25 + 0.75 * u.y), 1.0); }' })); hole.add(beam); group.add(hole);
  // ---- rubble: boards, plaster and dust, each with its own path that follows from the age alone
  const bits = cargo ? 46 : 26, rub = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.95 }), bits), rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }, O = new THREE.Object3D(), tint = new THREE.Color(); rub.frustumCulled = false; rub.name = 'rubble';
  for (let i = 0; i < bits; i++) rub.setColorAt(i, tint.setHSL(0.11, 0.09, 0.32 + 0.35 * rnd(i, 9))); group.add(rub);
  function pose(t, h) { for (let i = 0; i < bits; i++) { const a = rnd(i, 1) * 6.283, r = R * Math.sqrt(rnd(i, 2)), v = 0.4 + 2.6 * rnd(i, 3), thick = 0.03 + 0.07 * rnd(i, 6), fallT = Math.sqrt(2 * Math.max(0.1, h - thick) / 13), wait = rnd(i, 4) * 0.35 - 0.12, q = Math.max(0, t - wait), s = Math.min(q, fallT) + (1 - Math.exp(-Math.max(0, q - fallT) * 4)) * 0.22, sp = Math.min(q, fallT);
    O.position.set(Math.cos(a) * (r + v * s), Math.max(thick / 2, h - 6.5 * q * q), Math.sin(a) * (r + v * s)); O.rotation.set(sp < fallT ? sp * 7 * rnd(i, 5) : (rnd(i, 5) - 0.5) * 0.12, a + sp * 3, sp < fallT ? sp * 6 * rnd(i, 7) : 0); const w = 0.12 + 0.42 * rnd(i, 8) ** 2; O.scale.set(w, thick, w * (0.5 + 0.5 * rnd(i, 10))); O.updateMatrix(); rub.setMatrixAt(i, O.matrix); } rub.instanceMatrix.needsUpdate = true; }
  group.traverse(o => { if (o.isMesh && o !== beam) { o.castShadow = o.parent === crate || o === rub; o.receiveShadow = true; } });

  let n = 0, solid = null, landed = false, heard = false, puff = 0, grit = 0, ground = 0, high = 3, still = false;
  const at = new THREE.Vector3();
  function clear() { if (solid) { solid.minY = solid.maxY = -1000; solid = null; } n = 0; group.visible = false; landed = heard = false; }
  const api = {
    group, pos: at, fall,
    /** drop: the session's record or null; mine: this player had a share. */
    update(dt, time, drop, mine) {
      if (!drop) { if (n) clear(); return; }
      if (drop.n !== n) { clear(); n = drop.n; ground = world.heightAt(drop.x, drop.z); at.set(drop.x, ground + 0.7, drop.z); high = world.roofAt(drop.x, drop.z); still = false; hole.position.set(drop.x, ground + high, drop.z); hole.rotation.y = n; beam.scale.y = high; rub.position.set(drop.x, ground, drop.z); rub.rotation.y = n * 1.7; crate.rotation.y = (n % 4) * (Math.PI / 2) + 0.0; group.visible = true; }
      const t = drop.t, down = t >= DROP.release; if (!heard) { heard = true; if (t < 2) onPlane(); }
      hole.visible = rub.visible = fall.visible = down; if (down && !still) { pose(t - DROP.release, high); still = t > DROP.gone + 1; }
      if (!down && t > 0.6) { group.position.x = 0; if ((grit -= dt) <= 0) { grit = 0.05 + 0.25 * (1 - t / DROP.release); crumble(drop.x + (Math.random() - 0.5) * R * 1.6, ground + high - 0.05, drop.z + (Math.random() - 0.5) * R * 1.6); } }
      beam.material.uniforms.k.value = 0.035 + 0.3 * clamp01(1 - (t - DROP.land) / 4);
      const f = clamp01((t - DROP.release) / (DROP.land - DROP.release)), b = clamp01((t - DROP.land) / 0.35); fall.position.set(drop.x, ground + (high + 0.3) * (1 - f * f) + (f === 1 ? Math.sin(b * Math.PI) * 0.12 : 0), drop.z); fall.rotation.set((1 - f) * 0.35, 0, (1 - f) * 0.25);
      if (t >= DROP.land && !landed) {
        landed = true; if (t < DROP.land + 1) onLand(at); const turned = Math.abs(Math.sin(crate.rotation.y)) > 0.5, w = turned ? 0.57 : 0.77, d = turned ? 0.77 : 0.57;
        if (!cargo) solid = { minX: drop.x - w, maxX: drop.x + w, minY: ground - 0.5, maxY: ground + 1.1, minZ: drop.z - d, maxZ: drop.z + d, surface: 'metal' }; if (solid) world.colliders.push(solid);
      }
      side.emissiveIntensity = mine ? 0 : 0.1 + 0.12 * (0.5 + 0.5 * Math.sin(time * 3)); lid.rotation.z = landed && mine ? 0.32 : 0; lid.position.set(landed && mine ? 0.28 : 0, landed && mine ? 1.2 : 1.06, 0);
      if (!mine && (puff -= dt) <= 0) { puff = 0.11; smoke(drop.x + 0.9, ground + 0.15, drop.z + 0.7); }
    },
    reset: clear,
    dispose() { scene.remove(group); group.traverse(o => o.geometry?.dispose()); },
    /** Every part visible in front of the camera once, for the warm-up. */
    prewarm(on, x = 0, z = 0) { group.visible = on; if (on) { for (const o of [fall, rub, hole]) { o.visible = true; o.position.set(x, o === hole ? 2.4 : 0, z); } pose(1, 3); } },
  };
  return api;
}
