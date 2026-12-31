// "King of the Hill", every player for themselves. One circle on the map scores: whoever stands in it alone, on foot, gets a point a second.
// Two players in it and nobody scores. The hill moves on after a while. Whoever is shot comes back soon, as often as needed. The first to
// GOAL points wins, or whoever has most when the time is up. Alone it is practice, with zombies who want the hill too. The host decides
// (createHillRules), everybody sees the same state; createHillView draws the circle and the crown.
import * as THREE from 'three';

export const GOAL = 60, MOVE = 45, LIMIT = 360, READY = 10, RADIUS = 6, NEXT = 11, BACK = 4; // points; seconds: per hill, a round, before it starts; metres; seconds: to the next round, until somebody is back
const LOST = 6, STAGES = ['ready', 'fight', 'end'], isNum = (v) => typeof v === 'number' && Number.isFinite(v), num = (v, lo, hi) => (isNum(v) ? Math.max(lo, Math.min(hi, v)) : 0), int = (v, lo, hi) => Math.round(num(v, lo, hi));

/** Places for the hill: level, open to the sky and reachable all around. */
export function hillSpots(nav, world, n = 24) {
  const out = [], up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(); let ex = 0, ez = 0; for (let k = 0; k < nav.n; k++) if (nav.free[k]) { ex = Math.max(ex, Math.abs(nav.cx(k))); ez = Math.max(ez, Math.abs(nav.cz(k))); }
  for (let i = 0; i < 9000 && out.length < n; i++) {
    const k = (Math.random() * nav.n) | 0; if (!nav.free[k]) continue; const x = nav.cx(k), z = nav.cz(k); if (Math.abs(x) > ex * 0.72 || Math.abs(z) > ez * 0.72 || !nav.open(x, z) || out.some((p) => Math.hypot(p.x - x, p.z - z) < 14)) continue;
    const y = world.heightAt(x, z); let good = 0; for (let a = 0; a < 24; a++) { const r = a < 8 ? 2.6 : a < 16 ? 4.4 : RADIUS, px = x + Math.cos(a * 0.785) * r, pz = z + Math.sin(a * 0.785) * r; if (nav.open(px, pz) && Math.abs(world.heightAt(px, pz) - y) < 0.7) good++; }
    if (good < 23 || [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [5, 0], [-5, 0], [0, 5], [0, -5]].some(([a, b]) => world.raycast(at.set(x + a, y + 1, z + b), up, 30))) continue; out.push({ x, y, z });
  }
  return out;
}

/** players: the list of the session; feet(id): where somebody stands; intruders(hill): how many zombies stand on it, foes(dt): lets them come, both for practice; calm(): sends them away. */
export function createHillRules({ s, world, nav, players, me, online, feet, riding, begin, start, refill, intruders, foes, calm }) {
  const F = { stage: 'ready', t: READY, list: [], wins: new Map(), winner: '', hill: { x: 0, y: 0, z: 0 }, move: MOVE, holder: '', busy: false, waiting: false, n: 0, update, reset, begin: fresh, pack, read, of, may, inside };
  const entry = (id) => ({ id, pts: 0, held: 0, gone: 0, name: '' }); let spots = null;
  function of(id) { return F.list.find((f) => f.id === id) || null; }
  function reset() { F.stage = 'ready'; F.t = READY; F.list.length = 0; F.winner = F.holder = ''; F.busy = F.waiting = false; F.move = MOVE; F.n = 0; }
  function next() {
    spots ||= hillSpots(nav, world); const h = F.hill, far = spots.filter((p) => F.n === 0 || Math.hypot(p.x - h.x, p.z - h.z) > 32), from = far.length ? far : spots;
    const p = from[(Math.random() * from.length) | 0] || { x: world.playerStart.pos.x, y: world.heightAt(world.playerStart.pos.x, world.playerStart.pos.z), z: world.playerStart.pos.z }; F.hill = { x: p.x, y: p.y, z: p.z }; F.move = MOVE; F.holder = ''; F.busy = false; F.n++;
  }
  function fresh() { reset(); next(); for (const p of players) if (!of(p.id)) F.list.push(entry(p.id)); }
  /** Can these two hurt each other? */
  function may(a, b) { return F.stage === 'fight' && !F.waiting && a !== b && !!of(a) && !!of(b); }
  function inside(p) { const h = F.hill; return !!p && Math.hypot(p.x - h.x, p.z - h.z) < RADIUS && p.y > h.y - 1.5 && p.y < h.y + 4; }
  const best = () => F.list.filter((f) => !f.gone).reduce((b, f) => (!b || f.pts > b.pts ? f : b), null);
  function finish(id) { F.stage = 'end'; F.t = NEXT; F.winner = id; F.holder = ''; F.busy = false; if (id) F.wins.set(id, (F.wins.get(id) || 0) + 1); calm(); }

  function update(dt) {
    for (const f of F.list) f.held = Math.max(0, f.held - dt);
    if (!s.isHost) { if (!F.waiting && !(s.lag > 1)) { if (F.stage === 'fight') { F.t += dt; F.move = Math.max(0, F.move - dt); const h = of(F.holder); if (h) h.pts = Math.min(GOAL, h.pts + dt); } else F.t = Math.max(0, F.t - dt); } return; }
    const here = players.filter((p) => !p.wait);
    if (F.stage !== 'end') {
      for (const p of here) if (!of(p.id)) F.list.push(entry(p.id));
      for (let i = F.list.length - 1; i >= 0; i--) { const f = F.list[i]; if (here.some((p) => p.id === f.id)) f.gone = 0; else if ((f.gone += dt) > LOST) F.list.splice(i, 1); }
      F.waiting = online() && (F.stage === 'ready' ? F.list : here).length < 2; if (F.waiting) { F.holder = ''; F.busy = false; return; }
    }
    if (F.stage === 'ready') { if ((F.t -= dt) <= 0) { F.stage = 'fight'; F.t = 0; F.move = MOVE; start(); } return; }
    if (F.stage === 'end') { if ((F.t -= dt) <= 0) { if (!online() || players.length) begin(); else s.phase = 0; } return; }
    F.t += dt; if (!online()) foes(dt, F.t);
    if ((F.move -= dt) <= 0) { next(); if (F.n % 2) refill(); }
    const on = here.filter((p) => p.alive && !riding(p.id) && inside(feet(p.id))), taken = !online() && on.length > 0 && intruders(F.hill) > 0;
    F.busy = on.length > 1 || taken; F.holder = on.length === 1 && !taken ? on[0].id : '';
    const h = of(F.holder); if (h) { h.pts = Math.min(GOAL, h.pts + dt); if (h.pts >= GOAL) { finish(h.id); return; } }
    if (F.t >= LIMIT) { const b = best(); if (!online()) finish(''); else if (b && b.pts > 0 && !F.list.some((f) => f !== b && !f.gone && Math.floor(f.pts) === Math.floor(b.pts))) finish(b.id); else if (F.t > LIMIT + 120) finish(''); } // level at the top: play on until somebody is ahead
  }

  const cm = (v) => Math.round(v * 100);
  function pack(tag) { return [STAGES.indexOf(F.stage), Math.round(F.t * 10), F.winner ? tag(F.winner) : -1, F.list.map((f) => [tag(f.id), Math.round(f.pts * 10), Math.round(f.held * 10)]), [...F.wins].filter(([id]) => isNum(tag(id))).map(([id, n]) => [tag(id), n]), [cm(F.hill.x), cm(F.hill.y), cm(F.hill.z), F.n], Math.round(F.move * 10), F.holder ? tag(F.holder) : -1, (F.busy ? 1 : 0) | (F.waiting ? 2 : 0)]; }
  function read(a, untag) {
    if (!Array.isArray(a) || !Array.isArray(a[3]) || !Array.isArray(a[5]) || !a[5].every(isNum)) return; const stage = STAGES[int(a[0], 0, 2)], t = num(a[1], 0, 36000) / 10, move = num(a[6], 0, 6000) / 10;
    if (stage !== F.stage || Math.abs(t - F.t) > 0.5) F.t = t; if (Math.abs(move - F.move) > 0.5) F.move = move; F.stage = stage; F.winner = untag(a[2]) || ''; F.holder = untag(a[7]) || ''; { const b = int(a[8], 0, 3); F.busy = !!(b & 1); F.waiting = b > 1; }
    const h = a[5]; F.hill = { x: num(h[0], -2e4, 2e4) / 100, y: num(h[1], -2e3, 5e3) / 100, z: num(h[2], -2e4, 2e4) / 100 }; F.n = int(h[3], 0, 1e4);
    const seen = []; for (const q of a[3].slice(0, 12)) { if (!Array.isArray(q)) continue; const id = untag(q[0]); if (!id) continue; const f = of(id) || entry(id), p = num(q[1], 0, GOAL * 10) / 10, k = num(q[2], 0, 100) / 10; if (Math.abs(p - f.pts) > 0.4 || F.holder !== id) f.pts = p; if (Math.abs(k - f.held) > 0.4 || !k) f.held = k; seen.push(f); }
    F.list.length = 0; F.list.push(...seen); F.wins.clear(); if (Array.isArray(a[4])) for (const w of a[4].slice(0, 12)) if (Array.isArray(w) && untag(w[0])) F.wins.set(untag(w[0]), int(w[1], 0, 999));
  }
  return F;
}

/** The circle on the ground with a low wall of light, a beam to find it from afar, and the crown: above the hill, or above the head of whoever holds it. */
export function createHillView({ scene, world }) {
  const N = 72, group = new THREE.Group(); group.name = 'hill'; group.visible = false; scene.add(group);
  const light = (opacity, extra) => new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, ...extra });
  const strip = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 6), 3)); const c = new Float32Array((N + 1) * 8), ix = []; for (let i = 0; i <= N; i++) { c.set([1, 1, 1, 1, 1, 1, 1, 0], i * 8); if (i < N) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } g.setAttribute('color', new THREE.BufferAttribute(c, 4)); g.setIndex(ix); return g; };
  const wall = new THREE.Mesh(strip(), light(0.5, { vertexColors: true })), ring = new THREE.Mesh(strip(), light(0.95, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); ring.geometry.deleteAttribute('color');
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 80, 16, 1, true).translate(0, 44, 0), light(0.3)); wall.frustumCulled = ring.frustumCulled = beam.frustumCulled = false; wall.renderOrder = 2; group.add(wall, ring, beam);
  // the crown: a band with five points and a ball on each
  const gold = new THREE.MeshStandardMaterial({ color: '#ffc531', metalness: 0.85, roughness: 0.25, emissive: '#c67a00', emissiveIntensity: 0.55, side: THREE.DoubleSide }), gem = new THREE.MeshStandardMaterial({ color: '#d1203a', roughness: 0.2, emissive: '#8f0f22', emissiveIntensity: 0.6 }), crown = new THREE.Group();
  { const g = new THREE.CylinderGeometry(0.23, 0.19, 0.24, 40, 2, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.1) { const a = Math.atan2(p.getX(i), p.getZ(i)), k = Math.abs(((a / (Math.PI * 2) * 5) % 1 + 1) % 1 - 0.5) * 2; p.setY(i, 0.02 + k * 0.15); } g.computeVertexNormals(); crown.add(new THREE.Mesh(g, gold));
    crown.add(new THREE.Mesh(new THREE.TorusGeometry(0.192, 0.014, 8, 40).rotateX(Math.PI / 2).translate(0, -0.115, 0), gold)); const ball = new THREE.SphereGeometry(0.028, 10, 8), stone = new THREE.OctahedronGeometry(0.03); for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4, b = new THREE.Mesh(ball, gold), q = new THREE.Mesh(stone, gem); b.position.set(Math.sin(a) * 0.226, 0.185, Math.cos(a) * 0.226); q.position.set(Math.sin(a) * 0.206, -0.04, Math.cos(a) * 0.206); crown.add(b, q); } for (const m of crown.children) m.castShadow = true; }
  scene.add(crown); crown.visible = false; let key = '', wanted = new THREE.Color('#ffffff');
  /** Lays the circle over the ground. */
  function lay(h) {
    const a = ring.geometry.attributes.position, b = wall.geometry.attributes.position;
    for (let i = 0; i <= N; i++) { const t = i / N * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), y = (r) => { const g = world.heightAt(h.x + c * r, h.z + s * r); return Math.abs(g - h.y) < 1.5 ? g : h.y; }, y0 = y(RADIUS - 0.22), y1 = y(RADIUS); a.setXYZ(i * 2, h.x + c * (RADIUS - 0.22), y0 + 0.04, h.z + s * (RADIUS - 0.22)); a.setXYZ(i * 2 + 1, h.x + c * RADIUS, y1 + 0.04, h.z + s * RADIUS); b.setXYZ(i * 2, h.x + c * RADIUS, y1 + 0.02, h.z + s * RADIUS); b.setXYZ(i * 2 + 1, h.x + c * RADIUS, y1 + 1.5, h.z + s * RADIUS); }
    a.needsUpdate = b.needsUpdate = true; beam.position.set(h.x, h.y, h.z);
  }
  return {
    group, crown,
    /** hill: where, or null for nothing; color: of the holder; busy: several want it; head: where the head of the holder is, or null; own: we hold it ourselves. */
    update(t, hill, { color = '#ffffff', busy = false, head = null, own = false, near = false } = {}) {
      group.visible = crown.visible = !!hill; if (!hill) { key = ''; return; } const k = hill.x + ',' + hill.z; if (k !== key) { key = k; lay(hill); }
      wanted.set(busy ? (Math.sin(t * 11) > 0 ? '#ff3b2b' : '#ffffff') : color); for (const m of [wall, ring, beam]) m.material.color.lerp(wanted, busy ? 0.5 : 0.15); wall.material.opacity = 0.42 + 0.12 * Math.sin(t * 2.6); beam.material.opacity = own ? 0.12 : 0.3;
      if (head) crown.position.set(head.x, head.y + 0.5 + Math.sin(t * 2) * 0.03, head.z), crown.scale.setScalar(1); else crown.position.set(hill.x, hill.y + (near ? 4.8 : 3.4) + Math.sin(t * 1.6) * 0.12, hill.z), crown.scale.setScalar(near ? 1.8 : 3); crown.rotation.y = t * 0.9;
    },
  };
}
