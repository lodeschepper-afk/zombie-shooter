// Game rules and the co-op protocol. One peer (the host) simulates zombies, waves, items and doors; every player owns
// their own body. Solo play runs through the same code with no network attached.
//
// Player state (net.setMe), absolute: { g game, p [x,y,z cm], r [yaw,pitch mrad], v [vx,vz dm/s], c crouch, x ads, w weapon,
//   f shot counter, k melee counter * 4 + kind, t on a ladder, h health, a alive, l lives, s safe, n name }
// World state (net.setWorld), absolute: { g, ph 0|1|2, w wave, l left, t total, q still to spawn, b tenths of a second to the
//   next wave (-1 while fighting), sc score of all together, k [[peer,kills,points,players killed,name]], d [[open,hp]], i items, z [zombie snapshots],
//   bo [[zombie,hp,max]] living bosses, bq bosses still to come, ad 0 or [number, x dm, z dm, age ds, contents, last wave, [peers that had their share]] }
// Events: client -> host: hit {h:[[zombie, damage, part 0|1|2]], d:[x,y,z], w weapon, m melee kind, b [x,y,z] centre of a blast in cm}, door {i,o}, take {i}, open {n},
//         slain {f} the sender died from that player's shot; a hit also has v:[[player, damage, part]] for the other players it struck
//         host -> client: bite {a,x,z}, bang {i zombie, p end point in cm, h hits somebody}, credit {p points, h headshot, k zombie type}, got {i,k,w}, gone {i}, shot {a damage, x, z, f from},
//         rock {i,f,p,t,e}, share {n}, reward {w}, frag {a killer, b victim, p points}
import * as THREE from 'three';
import { DROP, dropSite } from './airdrop.js';

export const PHASE = { lobby: 0, play: 1, over: 2 };
export const isBossWave = w => w > 0 && w % 10 === 0;
const BOSSES = ['De Sloper', 'De Voorman', 'Betonbeul', 'De Pletter', 'IJzervreter', 'De Hamer'];
export const bossName = (wave, i) => BOSSES[(Math.floor(wave / 10) + i) % BOSSES.length];
/** What it brings to take out another player, and how hard weapons hit players compared with zombies. */
export const FRAG = 250, PVP = 0.5;
const SQUAD = 3, PARTS = ['body', 'head', 'limb'], REACH = 4.5, BLAST_CAP = 130, SEND_EVERY = 0.07;
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const int = (v, lo, hi, d = lo) => isNum(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d;
const num = (v, lo, hi, d = 0) => isNum(v) ? Math.max(lo, Math.min(hi, v)) : d;

/** Validates the state another player sent. Writes into `o` so that nothing is allocated per frame. */
export function readPlayer(s, o) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.p) || !Array.isArray(s.r)) return false;
  o.g = int(s.g, 0, 1e7); o.x = num(s.p[0], -2e4, 2e4) / 100; o.y = num(s.p[1], -2e3, 5e3) / 100; o.z = num(s.p[2], -2e4, 2e4) / 100;
  o.yaw = num(s.r[0], -1e6, 1e6) / 1000; o.pitch = num(s.r[1], -1600, 1600) / 1000;
  o.vx = num(s.v?.[0], -120, 120) / 10; o.vz = num(s.v?.[1], -120, 120) / 10;
  o.crouch = s.c ? 1 : 0; o.climb = s.t ? 1 : 0; o.ads = s.x ? 1 : 0; o.weapon = typeof s.w === 'string' ? s.w.slice(0, 12) : 'rifle';
  o.shots = int(s.f, 0, 1e9); o.health = int(s.h, 0, 100); o.alive = !!s.a; o.lives = int(s.l, 0, 3); o.safe = !!s.s;
  o.swings = int(s.k, 0, 2e9);
  o.nick = typeof s.n === 'string' ? s.n.slice(0, 14) : '';
  return true;
}

export function createSession({ net, zombies, items, safehouses, world, local, hooks, weapons = {} }) {
  // local: { id, g, pos (eye), velocity, alive, lives, safe } of this machine's player; g is 0 while in the menu.
  const doors = safehouses.doors || world.doors || [];
  const s = {
    phase: PHASE.lobby, g: 0, wave: 0, left: 0, total: 0, toSpawn: 0, between: 0, inWave: false, nextSquad: 0, score: 0, tally: new Map(),
    bosses: [], bossQueue: 0, drop: null,
    mates: [], isHost: true, lag: 0, begin, update, hit, toggleDoor, take, stop, teamSize, debugWave, openDrop, callDrop, slain, ranking,
  };
  const remote = new Map(); // peer id -> validated state
  const players = [], slots = Array.from({ length: 4 }, () => ({ id: '', pos: new THREE.Vector3(), velocity: new THREE.Vector3(), alive: true, safe: false, climb: false, remote: false }));
  const zArgs = { players, doors, time: 0 };
  const UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), rate = new Map(), pending = new Map(), wounds = new Map(); // victim -> last player who hit them
  let sendIn = 0, wasHost = true, emptyFor = 0, lastWorldAt = 0, clock = 0, deceiverWait = 0, gunners = 0, bossIn = 0; // zombies with a gun still to come in this wave

  const online = () => net.status === 'joined';
  const host = () => !online() || net.isHost;
  const myId = () => online() ? net.myId : 'me';

  // ---- players ----
  function readPlayers() {
    s.mates.length = 0;
    if (online()) for (const p of net.peers()) {
      let o = remote.get(p.id);
      if (!o) remote.set(p.id, o = { id: p.id, valid: false });
      const held = o.weapon; o.valid = readPlayer(p.state, o); if (held !== o.weapon) o.before = held; o.name = (p.name !== 'Speler' && p.name) || o.nick || 'Speler'; o.color = p.color; o.age = p.age || 0;
      o.playing = o.valid && s.g > 0 && o.g === s.g;
      s.mates.push(o);
    }
    players.length = 0;
    const add = (id, x, y, z, vx, vz, alive, safe, climb, remote) => {
      const q = slots[players.length]; if (!q) return;
      q.id = id; q.pos.set(x, y, z); q.velocity.set(vx, 0, vz); q.alive = alive; q.safe = safe; q.climb = climb; q.remote = remote; players.push(q);
    };
    if (local.g && local.g === s.g) add(myId(), local.pos.x, local.pos.y, local.pos.z, local.velocity.x, local.velocity.z, local.alive, local.safe, !!local.climb, false);
    for (const m of s.mates) if (m.playing) add(m.id, m.x, m.y + (m.crouch ? 1.12 : 1.68), m.z, m.vx, m.vz, m.alive, m.safe, !!m.climb, true);
  }
  // ---- points: every player has their own, the score is all of them together ----
  const nameOf = id => (id === myId() ? local.name : remote.get(id)?.name) || s.tally.get(id)?.name || 'Speler';
  function tally(id) { let t = s.tally.get(id); if (!t) s.tally.set(id, t = { kills: 0, points: 0, frags: 0, name: '' }); t.name = nameOf(id); return t; }
  function earn(id, points) { tally(id).points += points; s.score += points; }
  /** Everybody in this game, most points first: [{ id, name, me, kills, points, frags }]. */
  function ranking() {
    const ids = new Set(s.tally.keys()); if (s.g && local.g === s.g) ids.add(myId()); for (const m of s.mates) if (m.playing) ids.add(m.id);
    return [...ids].map(id => { const t = s.tally.get(id); return { id, name: nameOf(id), me: id === myId(), kills: t?.kills || 0, points: t?.points || 0, frags: t?.frags || 0 }; }).sort((a, b) => b.points - a.points || (a.id < b.id ? -1 : 1));
  }
  function teamSize() { return Math.max(1, players.length); }

  // ---- host: game and waves ----
  function begin() {
    if (!host()) return false;
    s.g = 1 + Math.floor(Math.random() * 9e6);
    s.phase = PHASE.play; s.wave = 0; s.left = s.total = s.toSpawn = 0; s.inWave = false; s.between = 5; s.score = 0; s.tally.clear(); wounds.clear();
    emptyFor = 0; deceiverWait = gunners = 0; clearExtras();
    zombies.setAuthority(true); zombies.reset();
    repairDoors();
    items.hostRefill(1);
    sendIn = 0;
    return true;
  }
  /** Back to a private, idle session, such as after leaving a room. */
  function stop() {
    s.phase = PHASE.lobby; s.g = 0; s.wave = s.left = s.total = s.toSpawn = 0; s.inWave = false; s.score = 0; s.tally.clear(); wounds.clear(); s.mates.length = 0; clearExtras();
    remote.clear(); pending.clear(); rate.clear();
    zombies.setAuthority(true); zombies.reset(); repairDoors(); wasHost = true; s.isHost = true; lastWorldAt = clock;
  }
  function clearExtras() { s.bosses.length = 0; s.bossQueue = 0; endDrop(); }
  function repairDoors() { for (const d of doors) { d.setHp(d.maxHp); d.setOpen(true); } }

  const difficulty = () => Math.min(1.5, Math.max(0, (s.wave - 1) / 8.5 - Math.max(0, s.wave - 10) * 0.075));
  function startWave() {
    s.wave = Math.min(99, s.wave + 1); s.inWave = true; s.between = 0; s.nextSquad = 0; deceiverWait = 4 + Math.random() * 10;
    const team = 1 + (teamSize() - 1) * 0.6;
    const boss = isBossWave(s.wave), squads = Math.min(20, Math.max(1, Math.round((s.wave + 1 + Math.max(0, Math.min(8, s.wave - 2)) * 0.25) * team)));
    s.toSpawn = SQUAD * (boss ? Math.ceil(squads * 0.45) : squads); s.bosses.length = 0; s.bossQueue = boss ? (s.wave >= 20 ? 2 : 1) : 0; bossIn = 2;
    s.left = s.total = s.toSpawn + s.bossQueue; gunners = Math.max(1, Math.round(s.toSpawn * gunShare()));
  }
  function spawnBoss() {
    const team = teamSize(), pair = s.wave >= 20, hp = Math.round((zombies.types.boss.hp * (1 + 0.6 * (team - 1)) * (1 + 0.35 * (s.wave / 10 - 1)) * (pair ? 0.7 : 1)) / 10) * 10;
    zArgs.difficulty = difficulty(); if (!zombies.spawn('boss', 1, zArgs, hp)) { bossIn = 1; return; }
    const z = zombies.list[zombies.list.length - 1]; s.bosses.push({ id: z.id, hp, max: hp }); s.bossQueue--; bossIn = 14;
  }
  /** The boss roars for help. */
  s.call = () => { if (!host() || s.phase !== PHASE.play || !s.inWave) return; const n = zombies.alive + SQUAD <= Math.min(waveCap(), 9 + teamSize() * 2) ? squad(Math.random() < 0.4 ? 'runner' : 'walker', SQUAD) : 0; s.total = Math.min(99, s.total + n); };
  const waveCap = () => (online() ? Math.min(16, zombies.cap) : zombies.cap); // a low-tier client can show 17
  /** For tests: starts wave n at once. */
  function debugWave(n) { if (!host() || s.phase !== PHASE.play) return false; for (const z of [...zombies.list]) if (z.alive) z.free(); s.wave = Math.max(0, n - 1); startWave(); return true; }
  const gunShare = () => Math.min(0.35, 0.11 + s.wave * 0.05), aimers = () => (s.wave <= 3 ? 2 : s.wave <= 7 ? 4 : 5);
  /** Walks or runs in a group; some of them bring a gun, spread evenly over the wave. */
  function squad(type, size) {
    let g = 0; for (let i = 0; i < size; i++) if (Math.random() < (gunners - g) / Math.max(1, s.toSpawn - i)) g++;
    const a = g < size ? zombies.spawn(type, size - g, zArgs) || 0 : 0, b = g ? zombies.spawn('shooter', g, zArgs) || 0 : 0;
    gunners -= b; return a + b;
  }
  const deceiverAlive = () => { for (const z of zombies.list) if (z.alive && z.type === 'deceiver') return true; return false; };
  function pickType() {
    const w = s.wave, r = Math.random();
    if (w >= 4 && r < Math.min(0.16, 0.04 + w * 0.01)) return 'brute';
    if (w >= 2 && r > 1 - Math.min(0.5, 0.1 + w * 0.05)) return 'runner';
    return 'walker';
  }
  function updateWaves(dt) {
    if (!s.inWave) { if ((s.between -= dt) <= 0) startWave(); return; }
    const cap = waveCap(), bossOn = s.bosses.length > 0 || s.bossQueue > 0, limit = Math.min(cap, bossOn ? 7 + teamSize() * 2 : 6 + s.wave * 2 + (teamSize() - 1) * 3);
    if (s.bossQueue > 0 && (bossIn -= dt) <= 0) spawnBoss();
    if (s.bosses.length) { const n = s.bosses.length; for (let i = n - 1; i >= 0; i--) { const z = zombies.find(s.bosses[i].id); if (z && z.alive) s.bosses[i].hp = z.hp; else s.bosses.splice(i, 1); } if (!s.bosses.length && !s.bossQueue) s.toSpawn = Math.min(s.toSpawn, SQUAD); }
    s.nextSquad -= dt; deceiverWait -= dt;
    const alive = zombies.alive;
    if (s.toSpawn > 0 && s.nextSquad <= 0 && alive + SQUAD <= limit) {
      zArgs.difficulty = difficulty();
      let n = 0;
      if (s.wave >= 2 && deceiverWait <= 0 && !deceiverAlive()) { n = zombies.spawn('deceiver', 1, zArgs) || 0; deceiverWait = 25; }
      if (!n) { // One leader of a special type, or a plain squad of three.
        const t = pickType(), size = Math.min(s.toSpawn, SQUAD);
        n = t === 'brute' ? zombies.spawn(t, 1, zArgs) || 0 : squad(t, size);
        if (t === 'brute' && size > 1) n += squad('walker', size - 1);
      }
      s.toSpawn = Math.max(0, s.toSpawn - n);
      s.nextSquad = bossOn ? 7 : Math.max(1.1, 4.5 - s.wave * 0.34);
    }
    s.left = s.toSpawn + s.bossQueue + zombies.alive;
    if (s.left === 0) {
      const boss = isBossWave(s.wave), air = boss || (s.wave >= 2 && s.wave % 2 === 0);
      s.inWave = false; s.between = air ? 22 : 14; for (const p of players) earn(p.id, 250 * s.wave * (boss ? 3 : 1)); // for everyone who took part
      if (s.drop && s.wave >= s.drop.end) endDrop();
      if (air) callDrop(boss);
      if (boss) { hooks.onReward(s.wave); if (online()) net.send('reward', { w: s.wave }); }
      repairBroken();
      items.hostRefill(s.wave + 1);
    }
  }
  function repairBroken() { for (const d of doors) if (d.hp < d.maxHp) { const broken = d.hp <= 0; d.setHp(d.maxHp); if (broken) d.setOpen(true); } }

  // ---- airdrop: { n, x, z, t age in seconds, kind bits (1 life, 2 drum pistol, 4 heavy gun, 8 minigun, 16 RPG), end last wave, had peers } ----
  function callDrop(rich) {
    if (!host()) return false; const at = dropSite(world, zombies.nav, players); if (!at) return false;
    endDrop(); const r = Math.random(); s.drop = { n: 1 + Math.floor(Math.random() * 9e4), x: Math.round(at.x * 10) / 10, z: Math.round(at.z * 10) / 10, t: 0, kind: (rich || Math.random() < 0.35 ? 1 : 0) | (rich ? (r > 0.5 ? 16 : 8) : r > 0.87 ? 16 : r > 0.74 ? 8 : r > 0.58 ? 4 : r > 0.32 ? 2 : 0), end: s.wave + 1, had: new Set() };
    return true;
  }
  function endDrop() { if (s.drop?.solid) zombies.nav.block(s.drop.x, s.drop.z, 1.1, false); s.drop = null; }
  function updateDrop(dt) {
    const d = s.drop; if (!d) return; d.t += dt;
    if (d.t >= DROP.land && !d.solid) { d.solid = true; zombies.nav.block(d.x, d.z, 1.1, true); if (host()) zombies.crush(d.x, d.z, 1.5); }
    if (host() && d.t > DROP.land && players.length && players.every(p => d.had.has(p.id))) { d.gone = (d.gone || 0) + dt; if (d.gone > 4) endDrop(); }
  }
  /** The local player's own share; hooks.onShare(kind) follows once it is granted. */
  function openDrop() {
    const d = s.drop; if (!d || d.t < DROP.land || d.had.has(myId()) || (pending.get('drop') || -9) > clock - 1.5) return false;
    if (host()) { d.had.add(myId()); hooks.onShare(d.kind); return true; }
    pending.set('drop', clock); net.send('open', { n: d.n }, 'host'); return true;
  }
  s.hadDrop = () => !!s.drop && s.drop.had.has(myId());

  function checkOver(dt) {
    if (!players.length) { // Everybody went back to the menu.
      if ((emptyFor += dt) > 4) { s.phase = PHASE.lobby; s.g = 0; zombies.reset(); }
      return;
    }
    emptyFor = 0;
    let out = !(local.g === s.g && (local.alive || local.lives > 0));
    for (const m of s.mates) if (m.playing && (m.alive || m.lives > 0)) out = false;
    if (out) s.phase = PHASE.over;
  }

  // ---- damage and credit ----
  /** hits: [[zombieId, damage, part]], and victims: the same with player ids, from the local player's shot, or from a swing of the given kind. */
  function hit(hits, d, weapon, melee, blast, victims = []) {
    if (host()) { for (const v of victims) shootPlayer(myId(), v[0], v[1], local.pos); for (const h of hits) applyHit(myId(), h[0], h[1], h[2], blast ? awayFrom(blast, h[0], d) : d); return; }
    net.send('hit', { b: blast ? [blast.x, blast.y, blast.z].map(v => Math.round(v * 100)) : undefined, h: hits.slice(0, blast ? weapons[weapon].blast.targets : 8).map(h => [h[0], Math.round(h[1]), h[2]]), d: [d.x, d.y, d.z].map(v => Math.round(v * 100) / 100), w: weapon, m: melee, v: victims.length ? victims.slice(0, 3).map(v => [v[0], Math.round(v[1]), v[2]]) : undefined }, 'host');
  }
  /** On the host: one player hits another. Whoever is hit keeps their own health and reports it when this was the last blow. */
  function shootPlayer(by, id, amount, from) {
    if (by === id || !(amount > 0) || s.phase !== PHASE.play) return;
    const p = players.find(q => q.id === id); if (!p || !p.alive) return;
    wounds.set(id, { by, t: clock });
    if (id === myId()) hooks.onShot(Math.round(amount), from.x, from.z, by, nameOf(by));
    else net.send('shot', { a: Math.round(amount), x: Math.round(from.x * 10) / 10, z: Math.round(from.z * 10) / 10, f: by }, id);
  }
  /** The local player died from a shot of this player. */
  function slain(by) { if (host()) frag(by, myId()); else net.send('slain', { f: by }, 'host'); }
  function frag(by, id) {
    const w = wounds.get(id); if (!w || w.by !== by || clock - w.t > 4 || s.phase !== PHASE.play) return;
    wounds.delete(id); earn(by, FRAG); tally(by).frags++;
    hooks.onFrag(by === myId(), id === myId(), nameOf(by), nameOf(id), FRAG);
    if (online()) net.send('frag', { a: by, b: id, p: FRAG });
  }
  /** On the host: the players a client says to have struck, checked against distance and weapon. at = centre of a blast. */
  function remoteVictims(from, m, list, reach, cap, most, at) {
    if (!Array.isArray(list)) return; const done = new Set();
    for (const v of list.slice(0, 3)) {
      if (!Array.isArray(v) || typeof v[0] !== 'string' || done.has(v[0]) || done.size >= most) continue; done.add(v[0]);
      const p = players.find(q => q.id === v[0]); if (!p || Math.hypot(p.pos.x - at.x, p.pos.z - at.z) > reach) continue;
      shootPlayer(from, v[0], num(v[1], 0, cap(int(v[2], 0, 2))), at);
    }
  }
  /** Direction in which a blast at p throws this zombie. */
  function awayFrom(p, id, d) {
    const z = zombies.find(id); if (!z) return d;
    dir.set(z.pos.x - p.x, 0.35, z.pos.z - p.z); return dir.lengthSq() > 0.2 ? dir.normalize() : d;
  }
  function applyHit(by, id, amount, part, d) {
    const z = zombies.find(id);
    if (z && z.alive) zombies.damage(z, amount, { part: PARTS[part], dir: d, by });
  }
  /** Called from the zombies' onKill hook, on the host only. */
  s.killed = (z, headshot, by) => {
    if (s.phase !== PHASE.play || !host()) return;
    const points = (zombies.types[z.type]?.points || 100) + (headshot ? 50 : 0);
    if (!by) return;
    earn(by, points); tally(by).kills++;
    if (by === myId()) hooks.onCredit(points, headshot, z.type);
    else net.send('credit', { p: points, h: headshot ? 1 : 0, k: z.type }, by);
  };
  s.attack = (z, playerId, damage) => {
    if (!host()) return;
    if (playerId === myId()) hooks.onBite(damage, z.pos.x, z.pos.z);
    else if (online()) net.send('bite', { a: Math.round(damage), x: Math.round(z.pos.x * 10) / 10, z: Math.round(z.pos.z * 10) / 10 }, playerId);
  };
  /** Called from the zombies' onShot hook, on the host only: everybody sees the shot, one player may feel it. */
  s.shot = (z, end, playerId, damage) => {
    if (!host()) return;
    hooks.onBang(z, end, !!playerId);
    if (online()) net.send('bang', { i: z.id, p: [end.x, end.y, end.z].map(v => Math.round(v * 100)), h: playerId ? 1 : 0 });
    if (playerId) s.attack(z, playerId, damage);
  };
  /** The boss threw something: everybody sees it fly, the host decides whom it hits. */
  s.rock = (z, f, p, t, e) => {
    if (!host()) return; zombies.throwRock(f, p, t, e, z); const cm = v => Math.round(v * 100);
    if (online()) net.send('rock', { i: z.id, f: f.map(cm), p: p.map(cm), t: cm(t), e: cm(e) });
  };
  s.doorHit = (z, id, damage) => {
    if (!host()) return;
    const d = doors.find(q => q.id === id);
    if (!d || d.open || d.hp <= 0) return;
    d.setHp(Math.max(0, d.hp - damage)); // The door module opens a door that has no health left.
    hooks.onDoor(d.hp <= 0 ? 'break' : 'hit', d);
  };

  // ---- doors and items ----
  function setDoor(d, open) {
    if (d.hp <= 0 || d.open === open) return;
    d.setOpen(open); hooks.onDoor(open ? 'open' : 'close', d);
  }
  function toggleDoor(d) {
    if (host()) setDoor(d, !d.open);
    else net.send('door', { i: doors.indexOf(d), o: d.open ? 0 : 1 }, 'host');
  }
  const near = (from, p, r = REACH) => { const m = remote.get(from); return !!m && m.playing && m.alive && Math.hypot(m.x - p.x, m.z - p.z) < r; };
  /** Asks for an item; hooks.onItem(item) follows once it is really ours. */
  function take(item) {
    if (!item.active || (pending.get(item.id) || -9) > clock - 1.5) return;
    if (host()) { items.setActive(item.id, false); hooks.onItem(item.kind, item.weapon); return; }
    pending.set(item.id, clock);
    net.send('take', { i: item.id }, 'host');
  }

  // ---- incoming events: every field is checked, positions included ----
  function allowed(from, n, perSecond) { // token bucket per sender
    let b = rate.get(from); if (!b) rate.set(from, b = { t: clock, v: perSecond });
    b.v = Math.min(perSecond, b.v + (clock - b.t) * perSecond); b.t = clock;
    if (b.v < n) return false; b.v -= n; return true;
  }
  /** A rocket of another player went off: the zombies must be near it, and it must be within reach of that player. */
  function remoteBlast(from, m, w, data) {
    const B = w.blast; if (!Array.isArray(data.b) || data.b.length !== 3 || !data.b.every(isNum) || !allowed(from + '*', 0.9, 1)) return;
    const [x, y, z] = data.b.map(v => num(v, -2e4, 2e4) / 100); if (Math.hypot(x - m.x, y - m.y, z - m.z) > w.range + 20) return;
    const p = new THREE.Vector3(x, y, z); remoteVictims(from, m, data.v, B.radius + 3, () => BLAST_CAP, 3, p); const done = new Set();
    for (const h of data.h.slice(0, B.targets)) {
      if (!Array.isArray(h) || !Number.isInteger(h[0]) || done.has(h[0])) continue; done.add(h[0]);
      const q = zombies.find(h[0]); if (!q || !q.alive || Math.hypot(q.pos.x - x, q.pos.y + 1 - y, q.pos.z - z) > B.radius + 3) continue;
      applyHit(from, h[0], num(h[1], 0, Math.max(B.damage, w.damage.body)), 0, awayFrom(p, h[0], UP));
    }
  }
  /** A hit from another player: never more, further or faster than the weapon they hold can do. */
  function remoteHit(from, m, data) {
    const w = typeof data.w === 'string' && Object.hasOwn(weapons, data.w) ? weapons[data.w] : null;
    if (!w || (data.w !== m.weapon && data.w !== m.before)) return;
    const a = typeof data.m === 'string' ? (w.attacks && Object.hasOwn(w.attacks, data.m) ? w.attacks[data.m] : null) : w.melee ? null : w;
    if (!a) return;
    if (a.blast) { remoteBlast(from, m, a, data); return; }
    const melee = a !== w, gap = melee ? a.duration || w.interval || 0.6 : w.interval;
    if (!allowed(from, Math.min(0.9, gap * 0.8), 1)) return;
    // Zombies and players have moved on by the time this arrives, hence the slack.
    const most = melee ? a.maxTargets : (w.pellets || 1) > 1 ? 8 : 1 + (w.penetrate || 0), reach = (melee ? a.range + 3 : (w.range || 300) + 5);
    dir.set(num(data.d[0], -1, 1), num(data.d[1], -1, 1), num(data.d[2], -1, 1));
    if (dir.lengthSq() < 0.01) dir.set(0, 0, -1); dir.normalize();
    const capOf = part => Math.ceil(melee ? (part === 1 ? a.headDamage : a.damage) : Math.max(w.damage[PARTS[part]], part === 1 ? w.damage.head : 0) * (w.pellets || 1));
    remoteVictims(from, m, data.v, reach, part => Math.ceil(capOf(part) * PVP), most, m);
    let n = 0;
    for (const h of data.h.slice(0, 8)) {
      if (!Array.isArray(h) || n >= most || !Number.isInteger(h[0])) continue;
      const z = zombies.find(h[0]), part = int(h[2], 0, 2);
      if (!z || !z.alive || Math.hypot(z.pos.x - m.x, z.pos.z - m.z) > reach) continue;
      n++; applyHit(from, h[0], num(h[1], 0, capOf(part)), part, dir);
    }
  }
  net.onEvent((type, data, from) => {
    if (!data || typeof data !== 'object' || !online()) return;
    if (net.isHost) {
      const m = remote.get(from);
      if (!m || !m.playing || s.phase !== PHASE.play) return;
      if (type === 'hit') { if (Array.isArray(data.h) && Array.isArray(data.d) && m.alive) remoteHit(from, m, data); } else if (type === 'door') { const d = doors[int(data.i, 0, 99)]; if (d && near(from, d.pos)) setDoor(d, !!data.o); }
      else if (type === 'slain') { if (typeof data.f === 'string') frag(data.f, from); }
      else if (type === 'open') {
        const d = s.drop; if (!d || data.n !== d.n || d.t < DROP.land || d.had.has(from) || d.had.size > 7 || !near(from, d)) return;
        d.had.add(from); net.send('share', { n: d.n }, from);
      } else if (type === 'take') {
        const it = items.list.find(q => q.id === data.i);
        if (it && it.active && near(from, it.pos)) { items.setActive(it.id, false); net.send('got', { i: it.id, k: it.kind, w: it.weapon || '' }, from); }
        else net.send('gone', { i: data.i }, from);
      }
      return;
    }
    if (from !== hostId()) return;
    if (type === 'bite') hooks.onBite(num(data.a, 0, 60), num(data.x, -200, 200), num(data.z, -200, 200));
    else if (type === 'shot') { if (typeof data.f === 'string' && isNum(data.a)) hooks.onShot(num(data.a, 0, 200), num(data.x, -200, 200), num(data.z, -200, 200), data.f, nameOf(data.f)); }
    else if (type === 'frag') { if (typeof data.a === 'string' && typeof data.b === 'string' && allowed('frag', 1, 6)) hooks.onFrag(data.a === myId(), data.b === myId(), nameOf(data.a), nameOf(data.b), int(data.p, 0, 5000)); }
    else if (type === 'bang') {
      if (!Array.isArray(data.p) || !data.p.every(isNum) || !Number.isInteger(data.i) || !allowed('bang', 1, 14)) return;
      const z = zombies.find(data.i); if (!z || z.type !== 'shooter') return;
      hooks.onBang(z, dir.set(num(data.p[0], -2e4, 2e4) / 100, num(data.p[1], -2e4, 2e4) / 100, num(data.p[2], -2e4, 2e4) / 100), !!data.h);
    } else if (type === 'credit') hooks.onCredit(int(data.p, 0, 5000), !!data.h, typeof data.k === 'string' ? data.k : 'walker');
    else if (type === 'got') { const it = items.list.find(q => q.id === data.i); if (it && pending.delete(it.id)) hooks.onItem(it.kind, it.weapon); }
    else if (type === 'rock') {
      const at = a => Array.isArray(a) && a.length === 3 && a.every(isNum) ? a.map((v, i) => num(v, i === 1 ? -500 : -2e4, i === 1 ? 5000 : 2e4) / 100) : null, f = at(data.f), p = at(data.p);
      if (f && p && allowed('rock', 1, 3)) { const t = num(data.t, 30, 400) / 100; zombies.throwRock(f, p, t, Math.min(t, num(data.e, 5, 400) / 100)); }
    } else if (type === 'share') { if (s.drop && data.n === s.drop.n && pending.delete('drop')) { s.drop.had.add(myId()); hooks.onShare(s.drop.kind); } }
    else if (type === 'reward') { if (allowed('reward', 1, 0.05 * 20) && isBossWave(s.wave) && clock - (s.rewarded ?? -99) > 30) { s.rewarded = clock; hooks.onReward(s.wave); } }
    else if (type === 'gone') { if (pending.delete(data.i)) hooks.onGone(); }
  });
  const hostId = () => net.hostId ?? net.peers().find(p => p.isHost)?.id;

  // ---- world state ----
  function publish() {
    net.setWorld({
      g: s.g, ph: s.phase, w: s.wave, l: s.left, t: s.total, q: s.toSpawn, b: s.inWave ? -1 : Math.max(0, Math.round(s.between * 10)), sc: s.score,
      k: [...s.tally].slice(0, 8).map(([id, t]) => [id, t.kills, t.points, t.frags, t.name]), d: doors.map(d => [d.open ? 1 : 0, Math.round(d.hp)]), i: items.state(), z: s.phase === PHASE.play ? zombies.snapshot() : [],
      bo: s.bosses.map(b => [b.id, Math.max(1, Math.round(b.hp)), b.max]), bq: s.bossQueue,
      ad: s.drop ? [s.drop.n, Math.round(s.drop.x * 10), Math.round(s.drop.z * 10), Math.round(s.drop.t * 10), s.drop.kind, s.drop.end, [...s.drop.had].slice(0, 8)] : 0,
    });
  }
  net.onWorld(o => {
    if (!online() || net.isHost || !o || typeof o !== 'object') return;
    lastWorldAt = clock;
    const g = int(o.g, 0, 1e7);
    if (g !== s.g) { zombies.reset(); pending.clear(); }
    s.g = g; s.phase = int(o.ph, 0, 2); s.wave = int(o.w, 0, 99); s.left = int(o.l, 0, 99); s.total = int(o.t, 0, 99); s.toSpawn = int(o.q, 0, 99);
    s.inWave = o.b === -1; s.between = s.inWave ? 0 : num(o.b, 0, 600) / 10; s.score = int(o.sc, 0, 1e8);
    s.tally.clear();
    if (Array.isArray(o.k)) for (const k of o.k.slice(0, 8)) if (Array.isArray(k) && typeof k[0] === 'string') s.tally.set(k[0], { kills: int(k[1], 0, 1e5), points: int(k[2], 0, 1e8), frags: int(k[3], 0, 1e5), name: typeof k[4] === 'string' ? k[4].slice(0, 14) : '' });
    if (Array.isArray(o.d)) doors.forEach((d, i) => {
      const q = o.d[i]; if (!Array.isArray(q)) return;
      const open = !!q[0], hp = int(q[1], 0, d.maxHp);
      if (hp < d.hp) hooks.onDoor(hp <= 0 ? 'break' : 'hit', d); else if (open !== d.open) hooks.onDoor(open ? 'open' : 'close', d);
      if (hp !== Math.round(d.hp)) d.setHp(hp);
      if (open !== d.open) d.setOpen(open);
    });
    if (typeof o.i === 'string' && o.i.length <= 1000) items.applyState(o.i);
    if (Array.isArray(o.z)) { const z = o.z.filter(v => typeof v === 'string' && v.length <= 1024).slice(0, 2); zombies.applySnapshot(z); }
    s.bosses.length = 0; s.bossQueue = int(o.bq, 0, 2);
    if (Array.isArray(o.bo)) for (const b of o.bo.slice(0, 2)) if (Array.isArray(b) && Number.isInteger(b[0]) && isNum(b[1]) && isNum(b[2])) { const max = int(b[2], 100, 1e5), hp = int(b[1], 1, max); s.bosses.push({ id: b[0], hp, max }); zombies.setBoss(b[0], hp, max); }
    readDrop(o.ad);
  });
  function readDrop(a) {
    if (!Array.isArray(a) || !a.slice(0, 6).every(isNum) || a.length < 7 || !Array.isArray(a[6])) { if (s.drop) endDrop(); return; }
    const n = int(a[0], 1, 1e5), t = num(a[3], 0, 1e5) / 10; let d = s.drop;
    if (!d || d.n !== n) { endDrop(); pending.delete('drop'); d = s.drop = { n, x: num(a[1], -800, 800) / 10, z: num(a[2], -900, 900) / 10, t, had: new Set() }; }
    if (Math.abs(t - d.t) > 0.4) d.t = t; d.kind = int(a[4], 0, 31); d.end = int(a[5], 0, 100); const me = d.had.has(myId()); d.had.clear(); if (me) d.had.add(myId());
    for (const id of a[6].slice(0, 8)) if (typeof id === 'string' && id.length < 64) d.had.add(id);
  }

  // ---- each step ----
  function update(dt, time) {
    clock += dt;
    s.isHost = host();
    if (s.isHost !== wasHost) { // Taking over: the last snapshot becomes the simulation.
      wasHost = s.isHost; pending.clear(); sendIn = 0; lastWorldAt = clock;
      zombies.setAuthority(s.isHost); for (const b of s.bosses) zombies.setBoss(b.id, b.hp, b.max); bossIn = 3; gunners = Math.round(s.toSpawn * gunShare());
      hooks.onHost(s.isHost);
    }
    readPlayers();
    s.lag = s.isHost ? 0 : clock - lastWorldAt;
    if (s.phase === PHASE.play) {
      if (s.isHost) { updateWaves(dt); checkOver(dt); }
      else if (!s.inWave) s.between = Math.max(0, s.between - dt);
      updateDrop(dt);
      zArgs.time = time; zArgs.difficulty = difficulty(); zArgs.aimers = aimers();
      if (s.phase === PHASE.play) zombies.update(dt, zArgs);
    }
    if (online() && s.isHost && (sendIn -= dt) <= 0) { sendIn = SEND_EVERY; publish(); }
  }
  net.onPeerLeft(id => { remote.delete(id); rate.delete(id); });
  return s;
}
