// The airdrop: where it may land, and everything one sees of it (plane, parachute, crate, smoke). What is in it, who had a
// share and how old it is live in session.js; the picture follows from that age alone, so everybody sees the same.
import * as THREE from 'three';

/** Seconds after the call: the crate leaves the plane, touches the ground, the plane is gone. */
export const DROP = { release: 5, land: 13, gone: 13 };
const HIGH = 46, SPEED = 42, clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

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
    const y = world.heightAt(x, z), slope = Math.max(Math.abs(world.heightAt(x + 1, z) - world.heightAt(x - 1, z)), Math.abs(world.heightAt(x, z + 1) - world.heightAt(x, z - 1)));
    if (slope > 0.3 || [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([dx, dz]) => world.raycast(at.set(x + dx, y + 1, z + dz), up, 60))) continue;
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
export function createAirdrop({ scene, world, cargo = false, upgrade = false, onPlane = () => {}, onLand = () => {}, smoke = () => {} }) {
  const group = new THREE.Group(); group.name = 'airdrop'; group.visible = false; scene.add(group);
  // ---- crate
  const crate = new THREE.Group(), side = new THREE.MeshStandardMaterial({ map: crateTexture(upgrade), roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0 }); side.emissiveMap = side.map;
  const lidMat = new THREE.MeshStandardMaterial({ color: upgrade ? 0xb04a1c : 0x484b30, roughness: 0.75 }), box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.95, 1.1), side); box.position.y = 0.56;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.1, 1.18), lidMat); lid.position.y = 1.06;
  crate.add(box, lid); for (const x of [-0.5, 0.5]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 1.16), lidMat); s.position.set(x, 0.05, 0); crate.add(s); }
  // ---- parachute: gores in two colours, shaded from both sides
  const cg = new THREE.SphereGeometry(3.1, 20, 6, 0, Math.PI * 2, 0, Math.PI * 0.42).toNonIndexed(), pos = cg.attributes.position, col = new Float32Array(pos.count * 3), A = new THREE.Color(0xd9602a), B = new THREE.Color(0xe9dfc6);
  for (let i = 0; i < pos.count; i += 3) { const x = pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2), z = pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2), c = Math.floor((Math.atan2(z, x) / Math.PI + 1) * 5) & 1 ? A : B; for (let k = 0; k < 3; k++) c.toArray(col, (i + k) * 3); }
  cg.setAttribute('color', new THREE.BufferAttribute(col, 3)); cg.computeVertexNormals();
  const chute = new THREE.Group(), canopy = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })); canopy.position.y = 3.6; canopy.scale.y = 0.8;
  const lines = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = 3.1 * Math.sin(Math.PI * 0.42), y = 3.6 + 3.1 * Math.cos(Math.PI * 0.42) * 0.8; lines.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a) * 0.5, 1.05, Math.sin(a) * 0.4); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)); chute.add(canopy, new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2a2822 })));
  crate.visible = !cargo; if (cargo) { canopy.scale.set(1.9, 1.5, 1.9); canopy.position.y = 5.2; chute.children[1].scale.set(1.9, 1.62, 2.4); }
  const fall = new THREE.Group(); fall.add(crate, chute); group.add(fall);
  // ---- plane: a heavy transport, only ever seen from far below
  const plane = new THREE.Group(), pm = new THREE.MeshStandardMaterial({ color: 0x5b6158, roughness: 0.7, metalness: 0.2 }), dark = new THREE.MeshStandardMaterial({ color: 0x23251f, roughness: 0.8 });
  const part = (g, x, y, z, m = pm) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); plane.add(o); return o; }; // nose towards +z
  part(new THREE.CapsuleGeometry(1.7, 14, 4, 12).rotateX(Math.PI / 2), 0, 0, 0); part(new THREE.BoxGeometry(30, 0.35, 3), 0, 1.5, 1.5); part(new THREE.BoxGeometry(10, 0.25, 1.9), 0, 1.2, -8.6); part(new THREE.BoxGeometry(0.3, 4.4, 2.4), 0, 3, -8.8);
  const props = [-9.5, -5, 5, 9.5].map(x => { part(new THREE.CylinderGeometry(0.6, 0.45, 3.2, 10).rotateX(Math.PI / 2), x, 1, 2.6); return part(new THREE.BoxGeometry(3.4, 0.18, 0.08), x, 1, 4.3, dark); }); group.add(plane);
  group.traverse(o => { if (o.isMesh) { o.castShadow = !o.parent || o.parent !== plane; o.receiveShadow = o.parent === crate; } });

  let n = 0, solid = null, landed = false, heard = false, puff = 0, ground = 0;
  const at = new THREE.Vector3();
  function clear() { if (solid) { solid.minY = solid.maxY = -1000; solid = null; } n = 0; group.visible = false; landed = heard = false; }
  const api = {
    group, pos: at, fall,
    /** drop: the session's record or null; mine: this player had a share. */
    update(dt, time, drop, mine) {
      if (!drop) { if (n) clear(); return; }
      if (drop.n !== n) { clear(); n = drop.n; ground = world.heightAt(drop.x, drop.z); at.set(drop.x, ground + 0.7, drop.z); crate.rotation.y = (n % 4) * (Math.PI / 2) + 0.0; group.visible = true; }
      const t = drop.t, way = (n % 64) / 64 * Math.PI * 2, s = (t - DROP.release) * SPEED;
      plane.visible = t < DROP.gone; if (plane.visible) { plane.position.set(drop.x + Math.sin(way) * s, ground + HIGH + 3, drop.z + Math.cos(way) * s); plane.rotation.y = way; for (const p of props) p.rotation.z += dt * 40; }
      if (!heard) { heard = true; if (t < 2) onPlane(); }
      const f = clamp01((t - DROP.release) / (DROP.land - DROP.release)), open = clamp01((t - DROP.release) / 1.2); fall.visible = t >= DROP.release;
      // a free fall at first, then steady under the canopy
      const y = f >= 1 ? 0 : HIGH * (1 - f) + Math.sin(f * Math.PI) * 1.5, sway = f < 1 ? Math.sin(t * 1.5) * 0.12 * open : 0; fall.position.set(drop.x, ground + y, drop.z); fall.rotation.set(sway, 0, sway * 0.6);
      const over = clamp01((t - DROP.land) / 1.5); chute.visible = t < DROP.land + 2.6; if (chute.visible) { chute.scale.set(0.3 + 0.7 * open, (0.4 + 0.6 * open) * (1 - over * 0.93), 0.3 + 0.7 * open); chute.position.set(over * 2.4, over * 0.1, over * 0.8); }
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
    prewarm(on, x = 0, z = 0) { group.visible = on; if (on) { plane.position.set(x, world.heightAt(x, z) + 30, z - 60); fall.position.set(x, world.heightAt(x, z), z); } },
  };
  return api;
}
