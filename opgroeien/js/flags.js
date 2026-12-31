// "Vlaggenroof", every man for himself. Everybody hides a flag within a minute. After that: take out the others, or steal their flag and
// bring it to the place of your own flag, which puts its owner out as well. Whoever is shot comes back once, at their own flag.
// Among the traps everybody has one fake flag that looks just like the real one: who grabs it is stuck for a moment and in sight of everybody. The last one left wins. The host decides (createFlagRules),
// everybody sees the same list; createFlagView draws the flags.
import * as THREE from 'three';
import { PLAYER_COLORS } from './net.js';

export const STUCK = 3, SEEN = 10; // seconds: held by a bear trap or a fake flag, in sight of everybody after a fake flag
export const HIDE = 60, REVEAL = 180, NEXT = 11, WAIT = 15; // seconds: to hide, until beams show the flags, to the next round, while alone in a room
/** Where a flag is. */
export const AT = { none: 0, home: 1, carried: 2, lying: 3 };
/** Why somebody is out. */
export const WHY = { in: 0, beaten: 1, flag: 2, gone: 3 };
const GRAB = 2.3, HOME = 2.6, LOST = 6, STAGES = ['hide', 'fight', 'end'];
const BOTS = [['bot1', 'Practice flag A'], ['bot2', 'Practice flag B'], ['bot3', 'Practice flag C']];
const isNum = (v) => typeof v === 'number' && Number.isFinite(v), num = (v, lo, hi) => (isNum(v) ? Math.max(lo, Math.min(hi, v)) : 0), int = (v, lo, hi) => Math.round(num(v, lo, hi));
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Places to start, far apart and all of them connected on foot: the same list on every machine for the same game. */
export function startSpots(nav, seed, n, ok = null) {
  const r = random(seed), all = []; for (let i = 0; i < 6000 && all.length < 160; i++) { const k = (r() * nav.n) | 0; if (nav.free[k] && nav.open(nav.cx(k), nav.cz(k)) && (!ok || ok(nav.cx(k), nav.cz(k)))) all.push([nav.cx(k), nav.cz(k)]); }
  const out = all.splice(0, 1); while (out.length < n && all.length) { let best = 0, bd = -1; all.forEach((p, i) => { let d = 1e9; for (const q of out) d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])); if (d > bd) { bd = d; best = i; } }); out.push(all.splice(best, 1)[0]); }
  return out;
}

/** players: the list of the session; me(): own id; feet(id): where somebody stands; floor(x, y, z): the ground below. */
export function createFlagRules({ s, net, world, nav, players, me, online, feet, near, riding, begin, start, refill, jaws }) {
  const F = { stage: 'hide', t: HIDE, list: [], wins: new Map(), winner: '', act, update, reset, begin: fresh, pack, read, of, may, get left() { let n = 0; for (const f of F.list) if (!f.why) n++; return n; }, get shown() { return F.stage === 'end' || (F.stage === 'fight' && F.t > REVEAL); } };
  const p3 = new THREE.Vector3(); let alone = 0;
  const entry = (id, name = '', bot = false) => ({ id, name, bot, at: 0, x: 0, y: 0, z: 0, hx: 0, hy: 0, hz: 0, by: '', why: 0, outBy: '', gone: 0, lives: 1, dead: false, downT: 0, fakes: 1, fake: null, held: 0, seen: 0, seenBy: '' }); // lives: how often this player still comes back
  function of(id) { return F.list.find((f) => f.id === id) || null; }
  function reset() { F.stage = 'hide'; F.t = HIDE; F.list.length = 0; F.winner = ''; alone = 0; }
  function fresh() { reset(); if (!online()) { for (const [id, name] of BOTS) F.list.push(entry(id, name, true)); const spots = startSpots(nav, (Math.random() * 1e9) | 0, 9); F.list.forEach((f, i) => { const q = spots[2 + i * 2] || spots[0]; plant(f, q[0], world.heightAt(q[0], q[1]), q[1]); const e = spots[3 + i * 2]; if (e) { f.fakes = 0; f.fake = { x: e[0], y: world.heightAt(e[0], e[1]), z: e[1] }; } }); } }
  /** Can these two hurt each other? */
  function may(a, b) { if (F.stage !== 'fight' || a === b) return false; const p = of(a), q = of(b); return !!p && !!q && !p.why && !q.why; }
  const floor = (x, y, z) => world.collide(p3.set(x, y + 0.3, z), 0.2, 0.6).floorY;
  function plant(f, x, y, z) { f.at = AT.home; f.x = f.hx = x; f.y = f.hy = y; f.z = f.hz = z; f.by = ''; }
  function drop(f) { f.at = AT.lying; f.by = ''; f.y = Math.min(f.y, floor(f.x, f.y, f.z)); }
  function out(f, why, by = '') {
    if (f.why) return; f.why = why; f.outBy = by; f.at = AT.none; f.by = ''; f.fake = null; f.held = f.seen = 0;
    for (const q of F.list) if (q.at === AT.carried && q.by === f.id) drop(q);
  }

  // ---- what players ask for: a = 'put' (hide the flag here), 'up' (take it back while hiding), 'grab' (steal the flag of player f),
  // 'fake' (put the fake flag here), 'back' (take it up again), 'trick' (grab the fake flag of player f) ----
  function act(a, id = '') { if (s.isHost) return handle(me(), a, id); net.send('flag', { a, f: id }, 'host'); return true; }
  function handle(from, a, id) {
    const p = players.find((q) => q.id === from), mine = of(from), at = feet(from); if (!p || !p.alive || p.wait || !mine || mine.why || !at || s.phase !== 1) return false;
    if (F.stage !== 'end' && a === 'fake' && mine.fakes > 0 && !mine.fake && !p.climb && !riding(from)) { const y = floor(at.x, at.y, at.z); if (at.y - y > 1.2) return false; mine.fakes--; mine.fake = { x: at.x, y, z: at.z }; return true; }
    if (F.stage !== 'end' && a === 'back' && mine.fake && close(at, mine.fake, GRAB + 1)) { mine.fake = null; mine.fakes++; return true; }
    if (F.stage === 'hide') {
      if (a === 'put' && mine.at === AT.none && !p.climb && !riding(from)) { const y = floor(at.x, at.y, at.z); if (at.y - y > 1.2) return false; plant(mine, at.x, y, at.z); return true; }
      if (a === 'up' && mine.at === AT.home) { mine.at = AT.none; return true; }
      return false;
    }
    if (F.stage === 'fight' && a === 'trick') {
      const f = of(id), q = f && f !== mine && !f.why && f.fake; if (!q || riding(from) || !close(at, q, GRAB + (p.remote ? 1.2 : 0.2))) return false;
      f.fake = null; mine.held = STUCK; mine.seen = SEEN; mine.seenBy = f.id; jaws(f.id, at.x, floor(at.x, at.y, at.z), at.z); return true;
    }
    if (F.stage !== 'fight' || a !== 'grab' || F.list.some((q) => q.by === from && q.at === AT.carried)) return false;
    const f = of(id); if (!f || f === mine || f.why || (f.at !== AT.home && f.at !== AT.lying) || !close(at, f, GRAB + (p.remote ? 1.2 : 0.2))) return false;
    f.at = AT.carried; f.by = from; return true;
  }
  const close = (p, f, r) => Math.hypot(p.x - f.x, p.z - f.z) < r && Math.abs(p.y - f.y) < 2.2;
  net.onEvent((type, data, from) => { if (type === 'flag' && net.isHost && online() && data && typeof data.a === 'string') handle(from, data.a, typeof data.f === 'string' ? data.f : ''); });

  // ---- the host's clock ----
  function update(dt) {
    for (const f of F.list) { f.held = f.dead ? 0 : Math.max(0, f.held - dt); f.seen = f.dead ? 0 : Math.max(0, f.seen - dt); }
    if (!s.isHost) { F.t = F.stage === 'fight' ? F.t + dt : Math.max(0, F.t - dt); follow(); return; }
    const here = players.filter((p) => !p.wait);
    if (F.stage === 'hide') {
      for (const p of here) if (!of(p.id)) F.list.push(entry(p.id));
      for (let i = F.list.length - 1; i >= 0; i--) { const f = F.list[i]; if (!f.bot) { if (here.some((p) => p.id === f.id)) f.gone = 0; else if ((f.gone += dt) > LOST) F.list.splice(i, 1); } }
      if (online() && F.list.length < 2) { alone += dt; F.t = Math.max(F.t, WAIT); return; } alone = 0;
      if (F.t > 10 && F.list.length && F.list.every((f) => f.at === AT.home)) F.t = 10; // everybody is ready
      if ((F.t -= dt) <= 0) { for (const f of F.list) if (!f.at) { const at = feet(f.id); if (at) plant(f, at.x, floor(at.x, at.y, at.z), at.z); } F.stage = 'fight'; F.t = 0; start(); }
    } else if (F.stage === 'fight') {
      const was = F.t; F.t += dt; if (was <= REVEAL && F.t > REVEAL) refill(); follow();
      for (const f of F.list) {
        if (f.why || f.bot) continue; const p = here.find((q) => q.id === f.id);
        if (!p) { if ((f.gone += dt) > LOST) out(f, WHY.gone); continue; } f.gone = 0;
        if (p.alive) f.dead = false; else if (!f.dead) { if (f.lives > 0) { f.lives--; f.dead = true; f.downT = 0; } else out(f, WHY.beaten); } else if ((f.downT += dt) > 14) out(f, WHY.beaten); // never came back
      }
      for (const f of F.list) if (!f.why && f.at === AT.carried) { const k = of(f.by); if (!k || k.why || k.dead) drop(f); else if (Math.hypot(f.x - k.hx, f.z - k.hz) < HOME && Math.abs(f.y - k.hy) < 2.5) out(f, WHY.flag, k.id); }
      for (const f of F.list) if (!f.why && f.at === AT.lying) { const p = here.find((q) => q.id === f.id && q.alive), at = p && feet(f.id); if (at && close(at, f, 1.7)) plant(f, f.hx, f.hy, f.hz); }
      const left = F.list.filter((f) => !f.why); if (left.length < 2) { F.stage = 'end'; F.t = NEXT; F.winner = left[0] && !left[0].bot ? left[0].id : ''; if (F.winner) F.wins.set(F.winner, (F.wins.get(F.winner) || 0) + 1); }
      else if (!online() && F.list.every((f) => f.bot || f.why)) { F.stage = 'end'; F.t = NEXT; F.winner = ''; }
    } else if ((F.t -= dt) <= 0) { if (!online() || players.length > 1) begin(); else s.phase = 0; }
  }
  /** A stolen flag is wherever its thief is. */
  function follow() { for (const f of F.list) if (f.at === AT.carried) { const p = feet(f.by); if (p) { f.x = p.x; f.y = p.y; f.z = p.z; } } }

  // ---- to and from the others ----
  const cm = (v) => Math.round(v * 100);
  function pack(tag) { return [STAGES.indexOf(F.stage), Math.round(F.t * 10), F.winner ? tag(F.winner) : -1, F.list.map((f) => [tag(f.id), f.at, f.why, cm(f.x), cm(f.y), cm(f.z), cm(f.hx), cm(f.hy), cm(f.hz), f.by ? tag(f.by) : -1, f.outBy ? tag(f.outBy) : -1, f.lives + (f.dead ? 2 : 0), f.fakes, f.fake ? [cm(f.fake.x), cm(f.fake.y), cm(f.fake.z)] : 0, Math.round(f.held * 10), Math.round(f.seen * 10), f.seenBy ? tag(f.seenBy) : -1]), [...F.wins].filter(([id]) => isNum(tag(id))).map(([id, n]) => [tag(id), n])]; }
  function read(a, untag) {
    if (!Array.isArray(a) || !Array.isArray(a[3])) return; const stage = STAGES[int(a[0], 0, 2)], t = num(a[1], 0, 36000) / 10; if (stage !== F.stage || Math.abs(t - F.t) > 0.5) F.t = t; F.stage = stage; F.winner = untag(a[2]) || '';
    const seen = []; for (const q of a[3].slice(0, 12)) {
      if (!Array.isArray(q) || q.length < 11 || !q.slice(1, 9).every(isNum)) continue; const id = untag(q[0]); if (!id) continue; const f = of(id) || entry(id); seen.push(f); const by = untag(q[9]) || '';
      f.at = int(q[1], 0, 3); f.why = int(q[2], 0, 3); f.outBy = untag(q[10]) || ''; { const l = int(q[11], 0, 3); f.lives = l & 1; f.dead = l > 1; }
      f.fakes = int(q[12], 0, 1); { const e = q[13]; f.fake = Array.isArray(e) && e.length === 3 && e.every(isNum) ? { x: num(e[0], -2e4, 2e4) / 100, y: num(e[1], -2e3, 5e3) / 100, z: num(e[2], -2e4, 2e4) / 100 } : null; }
      { const h = num(q[14], 0, 100) / 10, k = num(q[15], 0, 200) / 10; if (Math.abs(h - f.held) > 0.4 || !h) f.held = h; if (Math.abs(k - f.seen) > 0.4 || !k) f.seen = k; f.seenBy = untag(q[16]) || ''; } f.hx = num(q[6], -2e4, 2e4) / 100; f.hy = num(q[7], -2e3, 5e3) / 100; f.hz = num(q[8], -2e4, 2e4) / 100;
      if (f.at !== AT.carried || f.by !== by) { f.x = num(q[3], -2e4, 2e4) / 100; f.y = num(q[4], -2e3, 5e3) / 100; f.z = num(q[5], -2e4, 2e4) / 100; } f.by = by;
    }
    F.list.length = 0; F.list.push(...seen); F.wins.clear(); if (Array.isArray(a[4])) for (const w of a[4].slice(0, 12)) if (Array.isArray(w) && untag(w[0])) F.wins.set(untag(w[0]), int(w[1], 0, 999));
  }
  return F;
}

/** Flags on a pole with the first letter of their owner, a foot that marks the home, and a beam of light once they are shown to everybody. */
export function createFlagView({ scene }) {
  const POLE = 1.55, W = 0.74, H = 0.5, NX = 10, group = new THREE.Group(); group.name = 'flags'; scene.add(group);
  const poleG = new THREE.CylinderGeometry(0.014, 0.018, POLE, 8).translate(0, POLE / 2, 0), knobG = new THREE.SphereGeometry(0.032, 12, 8).translate(0, POLE + 0.02, 0), footG = new THREE.CylinderGeometry(0.17, 0.21, 0.05, 20).translate(0, 0.025, 0), beamG = new THREE.CylinderGeometry(0.5, 0.5, 70, 14, 1, true).translate(0, 35, 0);
  const metal = new THREE.MeshStandardMaterial({ color: '#b9bcc0', metalness: 0.75, roughness: 0.35 }), dark = new THREE.MeshStandardMaterial({ color: '#2b2c2e', metalness: 0.4, roughness: 0.6 });
  const make = () => {
    const g = new THREE.Group(), stick = new THREE.Group(), c = document.createElement('canvas'); c.width = 192; c.height = 128; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const geo = new THREE.PlaneGeometry(W, H, NX, 4).translate(W / 2 + 0.014, POLE - H / 2 - 0.03, 0), cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.85, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.16 }));
    const beam = new THREE.Mesh(beamG, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false })), foot = new THREE.Mesh(footG, dark);
    stick.add(new THREE.Mesh(poleG, metal), new THREE.Mesh(knobG, metal), cloth); g.add(stick); for (const m of [...stick.children, foot]) { m.castShadow = true; m.receiveShadow = true; } cloth.frustumCulled = false; g.visible = foot.visible = beam.visible = false; group.add(g, foot, beam);
    return { g, stick, foot, beam, cloth, base: geo.attributes.position.array.slice(), c, map, key: '', id: '' };
  };
  const pool = Array.from({ length: 20 }, make); // real and fake ones
  const spy = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(beamG, new THREE.MeshBasicMaterial({ color: '#ff2a1a', transparent: true, opacity: 0.5, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false, toneMapped: false })); m.renderOrder = 4; m.visible = false; m.scale.set(0.8, 1, 0.8); group.add(m); return m; });
  function paint(v, color, name) {
    const letter = (name.trim()[0] || '?').toUpperCase(), key = color + letter; if (v.key === key) return; v.key = key; const x = v.c.getContext('2d');
    x.fillStyle = color; x.fillRect(0, 0, 192, 128); x.fillStyle = 'rgba(20,16,12,.82)'; x.fillRect(0, 0, 14, 128); x.beginPath(); x.arc(103, 64, 46, 0, 7); x.fill();
    x.fillStyle = color; x.font = '700 74px "Barlow Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(letter, 103, 69); v.map.needsUpdate = true; v.beam.material.color.set(color);
  }
  return {
    group,
    /** list: the flags to draw as { id, name, color, home: show the foot, hx, hy, hz, x, y, z, how: 0 not at all, 1 standing, 2 on somebody's back, 3 lying, yaw, beam } */
    /** seen: who grabbed a fake flag and is now in sight of everybody, straight through walls. */
    update(t, list, seen = []) {
      spy.forEach((m, i) => { const p = seen[i]; m.visible = !!p; if (p) { m.position.set(p.x, p.y + 2.1, p.z); m.material.opacity = 0.4 + 0.18 * Math.sin(t * 9); } });
      for (let i = 0; i < pool.length; i++) {
        const v = pool[i], f = list[i]; v.g.visible = !!f && f.how > 0; v.foot.visible = !!f && !!f.home; v.beam.visible = !!f && !!f.beam; if (!f) continue; paint(v, f.color, f.name);
        if (f.home) v.foot.position.set(f.hx, f.hy, f.hz); if (f.beam) { v.beam.position.set(f.hx, f.hy, f.hz); v.beam.material.opacity = 0.42 + 0.1 * Math.sin(t * 2.4 + i); } if (!v.g.visible) continue;
        v.g.position.set(f.x, f.y, f.z); v.g.rotation.y = f.how === 2 ? f.yaw : i * 1.3 + 0.6;
        if (f.how === 2) { v.stick.position.set(0.1, 0.78 - (f.low || 0), 0.24); v.stick.rotation.set(0.22, Math.PI / 2, -0.12); } else if (f.how === 3) { v.stick.position.set(0, 0.04, 0); v.stick.rotation.set(-1.5, 0, 0); } else { v.stick.position.set(0, 0, 0); v.stick.rotation.set(0, 0, 0); }
        const a = v.cloth.geometry.attributes.position, B = v.base, k0 = f.how === 3 ? 0.15 : 1; for (let j = 0; j < a.count; j++) { const x = B[j * 3], k = x / W; a.setXYZ(j, x - k * k * 0.05, B[j * 3 + 1] - k * k * 0.05, k0 * (Math.sin(k * 5.2 - t * 5.5 + i) * 0.075 * k + Math.sin(k * 9 - t * 8) * 0.018 * k)); } a.needsUpdate = true; v.cloth.geometry.computeVertexNormals();
      }
    },
  };
}
export const botColor = (id) => PLAYER_COLORS[(+id.slice(3) * 3 + 1) % PLAYER_COLORS.length];
