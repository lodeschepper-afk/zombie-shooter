// Game rules and the co-op protocol. One peer (the host) simulates zombies, waves, items and doors; every player owns
// their own body. Solo play runs through the same code with no network attached.
//
// Player state (net.setMe), absolute: { g game, p [x,y,z cm], r [yaw,pitch mrad], v [vx,vz dm/s], c crouch, x ads, w weapon,
//   i friendly fire on, o waiting for the next break (never took part in this wave), f shot counter, k melee counter * 4 + kind, t on a ladder, h health, a alive, l lives, s safe, n name,
//   q while driving: [number of the car, x cm, z cm, yaw mrad, v dm/s, steer mrad] }
// World state (net.setWorld), absolute: { g, ph 0|1|2, w wave, l left, t total, q still to spawn, b tenths of a second to the
//   next wave (-1 while fighting), sc score of all together, k [[peer,kills,points,players killed,name]], d [[open,hp]], i items, z [zombie snapshots],
//   (a player is written as the number of their seat, or as their id when they are no longer here)
//   bo [[zombie,hp,max]] living bosses, bq bosses still to come, ad 0 or [number, x dm, z dm, age ds, contents, last wave, [peers that had their share]],
//   ca cars [[number, kind, landing x dm, z dm, age ds, condition, x cm, z cm, yaw mrad, v dm/s, steer mrad, used 1 | upgraded 2, [who sits in each seat]]],
//   up 0 or the upgrade package [number, kind of car, x dm, z dm, age ds] }
// Events: client -> host: hit {h:[[zombie, damage, part 0|1|2]], d:[x,y,z], w weapon, m melee kind, b [x,y,z] centre of a blast in cm}, door {i,o}, take {i}, open {n},
//         slain {f} the sender died from that player's shot; a hit also has v:[[player, damage, part]] for the other players it struck,
//         ride {n} asks for a seat in that car, leave {}, pack {n} opens the upgrade package, crash {n, k impact in m/s}
//         host -> client: bite {a,x,z}, bang {i zombie, p end point in cm, h hits somebody}, credit {p points, h headshot, k zombie type}, got {i,k,w}, gone {i}, shot {a damage, x, z, f from},
//         rock {i,f,p,t,e}, share {n}, reward {w}, frag {a killer, b victim, p points}
import { bossTitle } from './outfits.js';
import { cleanFace } from './face.js';
import { grow } from './grow.js';
import * as THREE from 'three';
import { DROP, dropSite } from './airdrop.js';
import { CARS, KINDS, MOUNTS, landed, mountOf, touches } from './cars.js';
import { MAX_PLAYERS } from './net.js';
import { dropGun } from './rarity.js';
import { TRAPS, packTraps, unpackTraps } from './traps.js';
import { STAGE, FFA, FLAG, HILL } from './stage.js';
import { createTedRules } from './ted.js';
import { createFredRules } from './fred.js';
import { createHillRules } from './hill.js';
import { STUCK, createFlagRules } from './flags.js';

export const PHASE = { lobby: 0, play: 1, over: 2 };
export const isBossWave = w => w > 0 && w % 5 === 0;
const BOSSES = ['The Wrecker', 'The Reaper', 'The Rocketeer', 'Baby Boom'];
export const bossName = kind => bossTitle(kind, BOSSES[kind] || BOSSES[0]);
/** Which bosses come in a boss wave, by kind: 0 stones, 1 minigun, 2 rockets, 3 the Boss Baby. One at 5, 10 (the ice-cream man) and 15 (the Boss Baby), from 20 two. */
const PAIRS = [[0], [3], [2, 0], [3, 2], [1, 0], [2, 1]];
export const bossKinds = w => (!isBossWave(w) ? [] : w < 10 ? [0] : PAIRS[(w / 5 - 2) % PAIRS.length]);
/** The easy first waves are skipped: wave 1 is about what wave 3 used to be, and from there it climbs faster. */
const old = w => (w < 1 ? 0 : 2 + w * 1.2);
/** What it brings to take out another player, and how hard weapons hit players compared with zombies. */
export const FRAG = 250, PVP = 0.5;
export const MOST_TRAPS = 24;
const PARTS = ['body', 'head', 'limb'], REACH = 4.5, BLAST_CAP = 130, SEND_EVERY = 0.07;
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const int = (v, lo, hi, d = lo) => isNum(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d;
const num = (v, lo, hi, d = 0) => isNum(v) ? Math.max(lo, Math.min(hi, v)) : d;

// ---- how hard a wave is. Everything here only ever goes up with the wave number.
const SQUAD = 3, most = 96, BOSS_HP = 5200, BRUTE_HP = 480;
export const difficultyOf = w => 1.7 * (1 - Math.exp(-Math.max(0, old(w) - 1) / 9)); // speed, reactions and part of the damage
export const toughOf = w => 1 + Math.max(0, old(w) - 5) * 0.05; // health
export const angerOf = w => 1 + Math.max(0, old(w) - 8) * 0.035; // damage
const bossesIn = w => bossKinds(w).length, bossHp = w => BOSS_HP * (0.5 + 0.3 * (w / 5 - 1)) * (bossesIn(w) > 1 ? 0.68 : 1);
const plans = [null];
/** What comes in wave w for one player: { count, brutes, bosses, hp of one boss, total health of them all }. After a boss wave extra brutes make up for the boss. */
export function planOf(w, team = 1) {
  for (let i = plans.length; i <= w; i++) {
    const bosses = bossesIn(i), squads = 3.4 + i * 0.75, count = SQUAD * Math.max(1, Math.round(squads * (bosses ? 0.55 : 1))), k = (1 + 0.5 * difficultyOf(i)) * toughOf(i);
    const base = count * 98 * k + bosses * bossHp(i), before = plans[i - 1]?.total || 0, gain = (BRUTE_HP - 98) * k;
    let brutes = i >= 2 ? Math.round(count * Math.min(0.12, 0.03 + i * 0.01)) : 0; brutes = Math.min(count / SQUAD, Math.max(brutes, Math.ceil((before * 1.04 - base) / gain)));
    plans.push({ count, brutes, bosses, hp: bossHp(i), total: base + brutes * gain });
  }
  const p = plans[w], count = Math.min(most, SQUAD * Math.round(p.count * team / SQUAD)); return { count, brutes: Math.min(count / SQUAD, Math.round(p.brutes * team)), bosses: p.bosses, hp: p.hp * team, total: p.total * team };
}

/** Validates the state another player sent. Writes into `o` so that nothing is allocated per frame. */
export function readPlayer(s, o) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.p) || !Array.isArray(s.r)) return false;
  o.g = int(s.g, 0, 1e7); o.x = num(s.p[0], -2e4, 2e4) / 100; o.y = num(s.p[1], -2e3, 5e3) / 100; o.z = num(s.p[2], -2e4, 2e4) / 100;
  o.yaw = num(s.r[0], -1e6, 1e6) / 1000; o.pitch = num(s.r[1], -1600, 1600) / 1000;
  o.vx = num(s.v?.[0], -120, 120) / 10; o.vz = num(s.v?.[1], -120, 120) / 10;
  o.crouch = s.c ? 1 : 0; o.climb = s.t ? 1 : 0; o.ads = s.x ? 1 : 0; o.weapon = typeof s.w === 'string' ? s.w.slice(0, 12) : 'rifle';
  o.shots = int(s.f, 0, 1e9); o.health = int(s.h, 0, 100); o.alive = !!s.a; o.lives = int(s.l, 0, 3); o.safe = !!s.s;
  o.swings = int(s.k, 0, 2e9); o.ff = !!s.i; o.wait = !!s.o;
  const q = s.q; o.drive = null; if (Array.isArray(q) && q.length === 6 && q.every(isNum)) { const d = o.report ||= {}; d.n = int(q[0], 1, 1e5); d.x = num(q[1], -2e4, 2e4) / 100; d.z = num(q[2], -2e4, 2e4) / 100; d.yaw = num(q[3], -7000, 7000) / 1000; d.v = num(q[4], -400, 400) / 10; d.steer = num(q[5], -900, 900) / 1000; o.drive = d; }
  o.nick = typeof s.n === 'string' ? s.n.slice(0, 14) : '';
  return true;
}

export function createSession({ net, zombies, items, safehouses, world, local, hooks, weapons = {} }) {
  // local: { id, g, pos (eye), velocity, alive, lives, safe } of this machine's player; g is 0 while in the menu.
  const doors = safehouses.doors || world.doors || [];
  const s = {
    phase: PHASE.lobby, g: 0, wave: 0, left: 0, total: 0, toSpawn: 0, between: 0, inWave: false, nextSquad: 0, score: 0, tally: new Map(),
    bosses: [], bossQueue: 0, drop: null, cars: [], traps: [], pack: null, ride: null,
    mates: [], isHost: true, lag: 0, begin, update, hit, toggleDoor, take, stop, teamSize, debugWave, openDrop, callDrop, slain, ranking, hostile, getIn, getOut, crash, callCar, putTrap, callPack, openPack,
  };
  const remote = new Map(); // peer id -> validated state
  const players = [], slots = Array.from({ length: MAX_PLAYERS }, () => ({ id: '', pos: new THREE.Vector3(), velocity: new THREE.Vector3(), yaw: 0, alive: true, wait: false, safe: false, climb: false, ride: false, remote: false }));
  const zArgs = { players, doors, time: 0 };
  const UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), rate = new Map(), pending = new Map(), wounds = new Map(); // victim -> last player who hit them
  let sendIn = 0, wasHost = true, emptyFor = 0, lastWorldAt = 0, clock = 0, deceiverWait = 0, gunners = 0, bossIn = 0, brutes = 0, stalkers = 0, stalkIn = 0, pace = 1, carIn = 0, packIn = 0, leftAt = -9; // gunners, brutes: still to come in this wave

  const online = () => net.status === 'joined';
  const host = () => !online() || net.isHost;
  const myId = () => online() ? net.myId : 'me';

  // ---- players ----
  function readPlayers() {
    s.mates.length = 0;
    if (online()) for (const p of net.peers()) {
      let o = remote.get(p.id);
      if (!o) remote.set(p.id, o = { id: p.id, valid: false });
      const held = o.weapon; o.valid = readPlayer(p.state, o); if (held !== o.weapon) o.before = held; o.name = (p.name !== 'Player' && p.name) || o.nick || 'Player'; o.face = cleanFace(p.state?.z); o.color = p.color; o.age = p.age || 0;
      o.playing = o.valid && s.g > 0 && o.g === s.g;
      { const t = s.tally.get(p.id); if (t && o.valid) t.name = o.name; } s.mates.push(o);
    }
    players.length = 0;
    const add = (id, yaw, x, y, z, vx, vz, alive, safe, climb, remote, wait) => {
      const q = slots[players.length]; if (!q) return;
      q.id = id; q.yaw = yaw; q.pos.set(x, y, z); q.velocity.set(vx, 0, vz); q.alive = alive; q.safe = safe; q.climb = climb; q.ride = !!seatOf(id); q.remote = remote; q.wait = !!wait; players.push(q);
    };
    if (local.g && local.g === s.g) add(myId(), local.look?.yaw || 0, local.pos.x, local.pos.y, local.pos.z, local.velocity.x, local.velocity.z, local.alive, local.safe, !!local.climb, false, local.wait);
    for (const m of s.mates) if (m.playing) add(m.id, m.yaw, m.x, m.y + (m.crouch ? 1.12 : 1.68) * grow.s, m.z, m.vx, m.vz, m.alive, m.safe, !!m.climb, true, m.wait);
  }
  // ---- points: every player has their own, the score is all of them together ----
  const nameOf = id => (id === myId() ? local.name : remote.get(id)?.name) || s.tally.get(id)?.name || 'Player';
  function tally(id) { let t = s.tally.get(id); if (!t) s.tally.set(id, t = { kills: 0, points: 0, frags: 0, name: '' }); t.name = nameOf(id); return t; }
  function earn(id, points) { tally(id).points += points; s.score += points; }
  /** Everybody in this game, most points first: [{ id, name, me, kills, points, frags }]. */
  function ranking() {
    const ids = new Set(s.tally.keys()); if (s.g && local.g === s.g) ids.add(myId()); for (const m of s.mates) if (m.playing) ids.add(m.id);
    return [...ids].map(id => { const t = s.tally.get(id); return { id, name: nameOf(id), me: id === myId(), kills: t?.kills || 0, points: t?.points || 0, frags: t?.frags || 0 }; }).sort((a, b) => b.points - a.points || (a.id < b.id ? -1 : 1));
  }
  /** How many take part; whoever waits for the next break does not count. */
  function teamSize() { let n = 0; for (const p of players) if (!p.wait) n++; return Math.max(1, n); }
  /** Friendly fire is up to each player: two players can only hurt each other when both have it on. */
  const bold = id => (id === myId() ? !!local.ff : !!remote.get(id)?.ff);
  function hostile(a, b) { if (s.game) return s.game.may(a, b); return a !== b && !grow.young && bold(a) && bold(b); }

  // ---- host: game and waves ----
  /** from: the last year already lived, score: what the team earned so far. */
  const HILL_WAVE = 4; // how strong the zombies are while practising for the hill
  function begin(from = 0, score = 0, rest = 10) {
    if (!host()) return false;
    s.g = 1 + Math.floor(Math.random() * 9e6);
    s.phase = PHASE.play; s.wave = from; s.left = s.total = s.toSpawn = 0; s.inWave = false; s.between = rest; s.score = score; s.tally.clear(); wounds.clear();
    emptyFor = 0; deceiverWait = gunners = brutes = 0; clearExtras();
    zombies.setAuthority(true); zombies.reset();
    repairDoors();
    items.hostRefill(s.game ? 3 : from + 1, { nav: zombies.nav, players, team: s.game ? Math.max(3, teamSize()) : teamSize() }); s.game?.begin(); s.ted?.begin(); s.fred?.begin(); early.clear();
    sendIn = 0;
    return true;
  }
  /** Back to a private, idle session, such as after leaving a room. */
  function stop() {
    s.phase = PHASE.lobby; s.g = 0; s.wave = s.left = s.total = s.toSpawn = 0; s.inWave = false; s.score = 0; s.tally.clear(); wounds.clear(); s.mates.length = 0; clearExtras(); s.game?.reset(); s.game?.wins.clear(); s.ted?.stop(); s.fred?.stop();
    remote.clear(); pending.clear(); rate.clear(); early.clear();
    zombies.setAuthority(true); zombies.reset(); repairDoors(); wasHost = true; s.isHost = true; lastWorldAt = clock;
  }
  function clearExtras() { s.bosses.length = 0; s.bossQueue = 0; endDrop(); for (const c of s.cars) ground(c, false); s.cars.length = 0; s.traps.length = 0; endPack(); s.ride = null; }
  function repairDoors() { for (const d of doors) { d.setHp(d.maxHp); d.setOpen(true); } }

  const difficulty = () => difficultyOf(s.wave), crew = () => 1 + (teamSize() - 1) * 0.6;
  /** Only so many zombies fit in a wave: what a big team misses in numbers, each one gets as health. */
  const tough = () => { const p = planOf(Math.max(1, s.wave)); return toughOf(s.wave) * Math.max(1, p.count * crew() / room()) ** 0.7; };
  /** So many can come within a minute: what is on the field at once and what a team shoots meanwhile. More than that become tougher instead. */
  const room = () => Math.min(most, SQUAD * Math.floor((waveCap() + 8 * teamSize()) / SQUAD));
  function startWave() {
    s.wave = Math.min(99, s.wave + 1); s.inWave = true; s.between = 0; s.nextSquad = 0; deceiverWait = 4 + Math.random() * 8;
    const plan = planOf(s.wave, crew()); zArgs.tough = tough();
    s.toSpawn = Math.min(plan.count, room()); brutes = Math.min(plan.brutes, s.toSpawn / SQUAD); pace = Math.min(5, 46 / (s.toSpawn / SQUAD)); s.bosses.length = 0; s.bossQueue = plan.bosses; bossIn = 2; stalkers = s.wave < 2 ? 0 : s.wave < 6 ? 1 : 2; stalkIn = 6 + Math.random() * 16;
    for (const c of s.cars) c.hp = 100; carIn = 3.5; packIn = 7; // everything repaired, and maybe a new car on its way
    s.left = s.total = s.toSpawn + s.bossQueue; gunners = Math.max(1, Math.round(s.toSpawn * gunShare()));
  }
  const plannedBosses = () => bossKinds(s.wave).length;
  function spawnBoss() {
    const hp = Math.min(1e5, Math.round(planOf(s.wave, crew()).hp / 10) * 10);
    zArgs.difficulty = difficulty(); if (!zombies.spawn('boss', 1, zArgs, hp, bossKinds(s.wave)[plannedBosses() - s.bossQueue] || 0)) { bossIn = 1; return; }
    const z = zombies.list[zombies.list.length - 1]; s.bosses.push({ id: z.id, hp, max: hp }); s.bossQueue--; bossIn = 12;
  }
  /** The boss roars for help. */
  s.call = () => { if (!host() || s.phase !== PHASE.play || !s.inWave) return; const n = zombies.alive + SQUAD <= Math.min(waveCap(), 9 + teamSize() * 2) ? squad(Math.random() < 0.4 ? 'runner' : 'walker', SQUAD) : 0; s.total = Math.min(99, s.total + n); };
  const waveCap = () => (online() ? Math.min(16, zombies.cap) : zombies.cap); // a low-tier client can show 17
  /** For tests: starts wave n at once. */
  function debugWave(n) { if (!host() || s.phase !== PHASE.play) return false; for (const z of [...zombies.list]) if (z.alive) z.free(); s.wave = Math.max(0, n - 1); startWave(); return true; }
  const gunShare = () => Math.min(0.35, 0.11 + old(s.wave) * 0.05), aimers = () => (s.wave <= 1 ? 2 : s.wave <= 4 ? 4 : s.wave <= 9 ? 5 : 6);
  /** Walks or runs in a group; some of them bring a gun, spread evenly over the wave. */
  function squad(type, size) {
    let g = 0; for (let i = 0; i < size; i++) if (Math.random() < (gunners - g) / Math.max(1, s.toSpawn - i)) g++;
    const a = g < size ? zombies.spawn(type, size - g, zArgs) || 0 : 0, b = g ? zombies.spawn('shooter', g, zArgs) || 0 : 0;
    gunners -= b; return a + b;
  }
  const deceiverAlive = () => { for (const z of zombies.list) if (z.alive && z.type === 'deceiver') return true; return false; };
  function pickType() {
    const w = s.wave, r = Math.random();
    if (Math.random() < brutes / Math.max(1, Math.ceil(s.toSpawn / SQUAD))) return 'brute';
    if (r > 1 - Math.min(0.5, 0.1 + old(w) * 0.05)) return 'runner';
    return 'walker';
  }
  function updateWaves(dt) {
    if (!s.inWave) { if ((s.between -= dt) <= 0) startWave(); return; }
    const cap = waveCap(), bossOn = s.bosses.length > 0 || s.bossQueue > 0, limit = Math.min(cap, bossOn ? 10 + Math.floor(s.wave / 5) + teamSize() * 2 : 99);
    if (s.bossQueue > 0 && (bossIn -= dt) <= 0) spawnBoss();
    if (s.bosses.length) { const n = s.bosses.length; for (let i = n - 1; i >= 0; i--) { const z = zombies.find(s.bosses[i].id); if (z && z.alive) s.bosses[i].hp = z.hp; else s.bosses.splice(i, 1); } }
    s.nextSquad -= dt; deceiverWait -= dt; stalkIn -= dt;
    const alive = zombies.alive;
    if (stalkers > 0 && stalkIn <= 0 && s.toSpawn > 0 && alive < cap && !zombies.list.some(z => z.alive && z.type === 'stalker')) { // the silent one always comes alone
      zArgs.difficulty = difficulty(); if (zombies.spawn('stalker', 1, zArgs)) { s.toSpawn--; stalkers--; stalkIn = 14 + Math.random() * 12; } else stalkIn = 2;
    }
    if (s.toSpawn > 0 && s.nextSquad <= 0 && alive + SQUAD <= limit) {
      zArgs.difficulty = difficulty();
      let n = 0;
      if (deceiverWait <= 0 && !deceiverAlive()) { n = zombies.spawn('deceiver', 1, zArgs) || 0; deceiverWait = 18; }
      if (!n) { // One leader of a special type, or a plain squad of three.
        const t = pickType(), size = Math.min(s.toSpawn, SQUAD);
        n = t === 'brute' ? zombies.spawn(t, 1, zArgs) || 0 : squad(t, size); if (t === 'brute' && n) brutes--;
        if (t === 'brute' && size > 1) n += squad('walker', size - 1);
      }
      s.toSpawn = Math.max(0, s.toSpawn - n);
      s.nextSquad = n ? pace : 0.5; // the whole wave is there within a minute
    }
    s.left = s.toSpawn + s.bossQueue + zombies.alive;
    if (s.left === 0) {
      const boss = isBossWave(s.wave), air = boss || (s.wave >= 2 && s.wave % 2 === 0);
      s.inWave = false; s.between = air ? 28 : 18; for (const p of players) if (!p.wait) earn(p.id, 250 * s.wave * (boss ? 3 : 1)); // for everyone who took part
      if (s.drop && s.wave >= s.drop.end) endDrop();
      if (air) callDrop(boss);
      if (boss) { hooks.onReward(s.wave); if (online()) net.send('reward', { w: s.wave }); }
      repairBroken();
      items.hostRefill(s.wave + 1, { nav: zombies.nav, players, team: teamSize() });
    }
  }
  function repairBroken() { for (const d of doors) if (d.hp < d.maxHp) { const broken = d.hp <= 0; d.setHp(d.maxHp); if (broken) d.setOpen(true); } }

  // ---- traps: put down by the players, sprung by the zombies ----
  /** k: which trap; p: where. The host checks that it is within reach of whoever asks. */
  function putTrap(k, p, yaw) { if (host()) return addTrap(myId(), k, p.x, p.y, p.z, yaw); net.send('trap', { k, p: [p.x, p.y, p.z].map(v => Math.round(v * 100)), r: Math.round(yaw * 100) }, 'host'); return true; }
  function addTrap(by, k, x, y, z, yaw) {
    if (s.phase !== PHASE.play || !TRAPS[k] || s.traps.some(t => Math.hypot(t.x - x, t.z - z) < 0.6 && Math.abs(t.y - y) < 1)) return false;
    let n = 1 + Math.floor(Math.random() * 4000); while (s.traps.some(t => t.n === n)) n = n % 4000 + 1; if (s.traps.length >= MOST_TRAPS) s.traps.shift();
    s.traps.push({ n, k, x, y, z, yaw, by, m: 0, age: 0, end: 0, prey: null, struck: new Map() }); return true;
  }
  function updateTraps(dt) {
    if (host()) for (let i = s.traps.length - 1; i >= 0; i--) {
      const t = s.traps[i], T = TRAPS[t.k]; t.struck ||= new Map(); t.age = (t.age || 0) + dt; if (t.age < 0.5) continue; if (s.game && !(t.k === 0 && t.m) && snap(t)) { s.traps.splice(i, 1); continue; }
      if (t.k === 0 && t.m) { // shut: until the zombie is dead or free
        if (!t.end) { t.end = clock + 8; for (const z of zombies.list) if (!t.prey && z.alive && Math.hypot(z.pos.x - t.x, z.pos.z - t.z) < 0.7) { t.prey = z; zombies.grab(z, t.x, t.z, 8); } } // after taking over from another host
        if (t.prey && !(t.prey.alive && t.prey.grip)) { t.prey = null; t.end = Math.min(t.end, clock + 2.5); } if (clock > t.end) s.traps.splice(i, 1); continue;
      }
      for (const z of [...zombies.list]) {
        if (!z.alive || z.on || z.climbT >= 0 || Math.abs(z.pos.y - t.y) > 0.6 || Math.hypot(z.pos.x - t.x, z.pos.z - t.z) > T.reach + 0.12 * ((z.girth || 1) - 1)) continue;
        if (t.k === 0) { if (z.grip) continue; const hold = z.type === 'boss' ? 2.5 : z.type === 'brute' ? 9 : T.hold; t.m = 1; t.end = clock + hold; t.prey = z; zombies.grab(z, t.x, t.z, hold); zombies.damage(z, T.damage, { part: 'body', dir: null, by: t.by }); break; }
        if ((t.struck.get(z.id) || -9) > clock) continue; t.struck.set(z.id, clock + 0.75); t.m++; zombies.damage(z, T.damage, { part: 'body', dir: null, by: t.by }); if (t.m >= T.uses) { s.traps.splice(i, 1); break; }
      }
    }
  }

  // ---- airdrop: { n, x, z, t age in seconds, kind bits (1 life, the gun as in rarity.js), end last wave, had peers } ----
  function callDrop(rich) {
    if (!host()) return false; const at = dropSite(world, zombies.nav, players); if (!at) return false;
    endDrop(); s.drop = { n: 1 + Math.floor(Math.random() * 9e4), x: Math.round(at.x * 10) / 10, z: Math.round(at.z * 10) / 10, t: 0, kind: (rich || Math.random() < 0.35 ? 1 : 0) | dropGun(rich), end: s.wave + 1, had: new Set() };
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

  // ---- cars: three mopeds from wave 5 on, the pick-up from wave 10 on, the Audi from wave 15 on; they stay until the end of the game ----
  function callCar(kind) {
    const most = CARS[kind].count || 1, have = s.cars.filter(c => c.kind === kind).length; if (!host() || have >= most) return false; const at = clearSite(3); if (!at) return false;
    const x = Math.round(at.x * 10) / 10, z = Math.round(at.z * 10) / 10; let n = most * (1 + Math.floor(Math.random() * 2e4)) + have; while (s.cars.some(c => c.n === n)) n += most; // n modulo the number of them is its colour
    s.cars.push(newCar(n, kind, x, z, Math.random() * 6.28 - 3.14, 0)); return true;
  }
  /** A place to land that nothing else stands on or falls towards. */
  function clearSite(room) { for (let i = 0; i < 6; i++) { const at = dropSite(world, zombies.nav, players, room); if (!at) return null; if (![...s.cars.map(c => (landed(c) ? c : { x: c.sx, z: c.sz })), s.drop, s.pack].some(q => q && Math.hypot(q.x - at.x, q.z - at.z) < 5.5)) return at; } return null; }
  // ---- upgrade packages: { n, kind of car, x, z, t age in seconds }. One player opens it, and the parts are on every car of that kind.
  function callPack(kind) { if (!host() || s.pack) return false; const at = clearSite(2); if (!at) return false; s.pack = { n: 1 + Math.floor(Math.random() * 9e4), kind, x: Math.round(at.x * 10) / 10, z: Math.round(at.z * 10) / 10, t: 0 }; return true; }
  function endPack() { if (s.pack?.solid) zombies.nav.block(s.pack.x, s.pack.z, 1.1, false); s.pack = null; }
  function openPack() {
    const p = s.pack; if (!p || p.t < DROP.land || (pending.get('pack') || -9) > clock - 1.5) return false;
    if (host()) fit(); else { pending.set('pack', clock); net.send('pack', { n: p.n }, 'host'); } return true;
  }
  function fit() { for (const c of s.cars) if (c.kind === s.pack.kind) c.up = true; endPack(); }
  function updatePack(dt) {
    if (host() && s.inWave && !s.pack && (packIn -= dt) <= 0) { packIn = 6; for (const k of KINDS) if (s.wave >= CARS[k].up.wave && s.cars.some(c => c.kind === k && landed(c)) && !s.cars.some(c => c.kind === k && c.up) && callPack(k)) break; }
    const p = s.pack; if (p) { p.t += dt; if (p.t >= DROP.land && !p.solid) { p.solid = true; zombies.nav.block(p.x, p.z, 1.1, true); if (host()) zombies.crush(p.x, p.z, 1.5); } }
    for (const c of s.cars) if (c.up && !c.seen) { c.seen = true; hooks.onUpgrade(c); }
  }
  function readPack(a) {
    if (!Array.isArray(a) || a.length < 5 || !a.slice(0, 5).every(isNum)) { if (s.pack) endPack(); return; }
    const n = int(a[0], 1, 1e5), t = num(a[4], 0, 1e5) / 10; if (s.pack?.n !== n) { endPack(); pending.delete('pack'); s.pack = { n, kind: KINDS[int(a[1], 0, KINDS.length - 1)], x: num(a[2], -900, 900) / 10, z: num(a[3], -900, 900) / 10, t }; } if (Math.abs(t - s.pack.t) > 0.4) s.pack.t = t;
  }
  const newCar = (n, kind, x, z, yaw, t) => ({ n, kind, sx: x, sz: z, x, y: world.heightAt(x, z), z, yaw, v: 0, steer: 0, t, hp: 100, seats: CARS[kind].seats.map(() => ''), used: false, up: false, seen: false, lost: [], to: null, struck: new Map(), held: null, still: 0 });
  /** Takes the place of a parked car out of the paths of the zombies, or gives it back. */
  function ground(c, on) {
    if (on === !!c.held) return; const B = zombies.nav, l = CARS[c.kind].half[1] - 0.8, r = CARS[c.kind].two ? 0.6 : 1.05;
    if (on) c.held = [-l, 0, l].map(d => [c.x + Math.sin(c.yaw) * d, c.z + Math.cos(c.yaw) * d]); for (const [x, z] of c.held) B.block(x, z, r, on); if (!on) c.held = null;
  }
  /** Where somebody sits: { car, seat } or null. */
  function seatOf(id) { for (const c of s.cars) { const i = c.seats.indexOf(id); if (i >= 0) return { car: c, seat: i }; } return null; }
  function seat(id, n) {
    const c = s.cars.find(q => q.n === n), p = players.find(q => q.id === id); if (!c || !p || !p.alive || !landed(c)) return false; const now = seatOf(id);
    if (now) { if (now.car !== c || c.seats[0]) return false; c.seats[now.seat] = ''; c.seats[0] = id; return true; } // from the back to the wheel
    if (!touches(c, p.pos.x, p.pos.z, p.remote ? 3 : 2)) return false; const i = c.seats.indexOf(''); if (i < 0) return false;
    c.seats[i] = id; c.used = true; return true;
  }
  function unseat(id) { const q = seatOf(id); if (!q) return; q.car.seats[q.seat] = ''; q.car.struck.set(id, clock + 1.2); }
  function getIn(c) { if ((pending.get('ride') || -9) > clock - 1) return; if (host()) seat(myId(), c.n); else { pending.set('ride', clock); net.send('ride', { n: c.n }, 'host'); } leftAt = -9; }
  function getOut() { leftAt = clock; s.ride = null; if (host()) unseat(myId()); else net.send('leave', { n: 1 }, 'host'); }
  /** The local player drove into something at k metres per second. */
  function crash(c, k) { if (host()) dent(c, k); else net.send('crash', { n: c.n, k: Math.round(k * 10) / 10 }, 'host'); }
  function dent(c, k) { c.hp = Math.max(0, c.hp - Math.min(20, Math.max(0, k - 4) * 1.6)); }
  function updateCars(dt) {
    if (host() && s.inWave && (carIn -= dt) <= 0) { carIn = 5; for (const k of KINDS) if (s.wave >= CARS[k].wave && callCar(k)) break; }
    for (const c of s.cars) {
      const before = landed(c); c.t += dt; if (!landed(c)) continue; if (!before && host()) zombies.crush(c.sx, c.sz, 2.4);
      c.still = Math.abs(c.v) < 0.3 ? c.still + dt : 0; if (c.held && c.still <= 0) ground(c, false); else if (!c.held && c.still > 0.6) ground(c, true);
      if (!host()) continue;
      c.seats.forEach((id, i) => { // out at once when they fell, a little later when they are only out of sight: a connection may stall for a moment
        if (!id) return; const p = players.find(q => q.id === id); if (p?.alive) { c.lost[i] = 0; return; } if (p || (c.lost[i] = (c.lost[i] || 0) + dt) > 3) { c.seats[i] = ''; c.lost[i] = 0; }
      });
      if (Math.abs(c.v) > 2.5) runOver(c);
    }
    const mine = seatOf(myId()); s.ride = mine && local.g === s.g && local.alive && clock - leftAt > 1.2 ? mine : null;
  }
  function runOver(c) {
    const by = c.seats[0] || null, sp = Math.abs(c.v), way = Math.sign(c.v); dir.set(-Math.sin(c.yaw) * way, 0.25, -Math.cos(c.yaw) * way).normalize();
    for (const z of [...zombies.list]) {
      if (!z.alive || Math.abs(z.pos.y - c.y) > 1.6 || (c.struck.get(z.id) || -9) > clock || !touches(c, z.pos.x, z.pos.z, 0.35 * (z.girth || 1) + 0.2)) continue; c.struck.set(z.id, clock + 0.5);
      // the concrete ram takes the blows, so the car itself stays whole
      const big = z.type === 'boss', ram = c.up && CARS[c.kind].up.nose && c.v > 0, mass = (CARS[c.kind].mass || 1) * (ram ? 2 : 1); if (!ram) c.hp = Math.max(0, c.hp - (big ? 9 : z.type === 'brute' ? 4 : 0.8)); zombies.damage(z, mass * (big ? Math.min(350, sp * 20) : sp * sp * 3.2 + 30), { part: 'body', dir, by });
    }
    if (by) for (const p of players) if (p.alive && !p.ride && sp > 4 && (c.struck.get(p.id) || -9) < clock && Math.abs(p.pos.y - 1.6 - c.y) < 1.2 && touches(c, p.pos.x, p.pos.z, 0.5)) { c.struck.set(p.id, clock + 1); shootPlayer(by, p.id, Math.min(95, sp * 6), c); }
  }

  function checkOver(dt) {
    if (!players.length) { // Everybody went back to the menu.
      if ((emptyFor += dt) > 4) { s.phase = PHASE.lobby; s.g = 0; zombies.reset(); }
      return;
    }
    emptyFor = 0;
    // An extra life brings its owner back into the same wave. The game is over once everybody is down without one; whoever waits for the next break does not count.
    let out = !(local.g === s.g && !local.wait && (local.alive || local.lives > 0));
    for (const m of s.mates) if (m.playing && !m.wait && (m.alive || m.lives > 0)) out = false;
    if (out) s.phase = PHASE.over;
  }

  // ---- damage and credit ----
  /** hits: [[zombieId, damage, part]], and victims: the same with player ids, from the local player's shot, or from a swing of the given kind. */
  function hit(hits, d, weapon, melee, blast, victims = []) {
    if (host()) { for (const v of victims) shootPlayer(myId(), v[0], v[1], s.hill && blast ? blast : local.pos); for (const h of hits) applyHit(myId(), h[0], h[1], h[2], blast ? awayFrom(blast, h[0], d) : d); return; }
    net.send('hit', { b: blast ? [blast.x, blast.y, blast.z].map(v => Math.round(v * 100)) : undefined, h: hits.slice(0, blast ? (weapons[weapon] || MOUNTS[weapon]).blast.targets : 8).map(h => [h[0], Math.round(h[1]), h[2]]), d: [d.x, d.y, d.z].map(v => Math.round(v * 100) / 100), w: weapon, m: melee, v: victims.length ? victims.slice(0, 8).map(v => [v[0], Math.round(v[1]), v[2]]) : undefined }, 'host');
  }
  /** On the host: one player hits another. Whoever is hit keeps their own health and reports it when this was the last blow. */
  function shootPlayer(by, id, amount, from) {
    if (!hostile(by, id) || !(amount > 0) || s.phase !== PHASE.play) return;
    const p = players.find(q => q.id === id); if (!p || !p.alive) return; const q = seatOf(id); if (q && !CARS[q.car.kind].open) amount *= 0.6; // the bodywork takes part of it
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
    for (const v of list.slice(0, 8)) {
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
  /** Points from the place before. */
  s.carry = (p, k, d = 0) => { if (host()) { const t = tally(myId()); t.points = p; t.kills = k; } else net.send('carry', { p, k, d }, 'host'); };
  s.killed = (z, headshot, by) => {
    if (s.phase !== PHASE.play || !host()) return;
    const points = (zombies.types[z.type]?.points || 100) + (headshot ? 50 : 0);
    if (!by) return;
    earn(by, points); tally(by).kills++;
    if (by === myId()) hooks.onCredit(points, headshot, z.type);
    else net.send('credit', { p: points, h: headshot ? 1 : 0, k: z.type }, by);
  };
  s.attack = (z, playerId, damage) => {
    if (!host()) return; damage = Math.min(60, damage * angerOf(s.wave)); const q = seatOf(playerId); if (q) { if (!CARS[q.car.kind].open) damage *= 0.5; q.car.hp = Math.max(0, q.car.hp - 1.5); }
    const jump = z.type === 'stalker' && !z.scared && !(q && !q.seat) ? z.id : undefined; if (jump) { z.scared = true; z.cool = 2.6; } // it gets hold of somebody once
    if (playerId === myId()) hooks.onBite(damage, z.pos.x, z.pos.z, jump);
    else if (online()) net.send('bite', { a: Math.round(damage), x: Math.round(z.pos.x * 10) / 10, z: Math.round(z.pos.z * 10) / 10, j: jump }, playerId);
  };
  /** Called from the zombies' onShot hook, on the host only: everybody sees the shot, one player may feel it. */
  s.shot = (z, end, playerId, damage) => {
    if (!host()) return;
    hooks.onBang(z, end, !!playerId);
    if (online()) net.send('bang', { i: z.id, p: [end.x, end.y, end.z].map(v => Math.round(v * 100)), h: playerId ? 1 : 0 });
    if (playerId) s.attack(z, playerId, damage);
  };
  /** The boss threw something: everybody sees it fly, the host decides whom it hits. */
  s.rock = (z, f, p, t, e, k = 0) => {
    if (!host()) return; zombies.throwRock(f, p, t, e, z, k); const cm = v => Math.round(v * 100);
    if (online()) net.send('rock', { i: z.id, f: f.map(cm), p: p.map(cm), t: cm(t), e: cm(e), k });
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
    const p = new THREE.Vector3(x, y, z); remoteVictims(from, m, data.v, B.radius + 3, () => BLAST_CAP, 8, p); const done = new Set();
    for (const h of data.h.slice(0, B.targets)) {
      if (!Array.isArray(h) || !Number.isInteger(h[0]) || done.has(h[0])) continue; done.add(h[0]);
      const q = zombies.find(h[0]); if (!q || !q.alive || Math.hypot(q.pos.x - x, q.pos.y + 1 - y, q.pos.z - z) > B.radius + 3) continue;
      applyHit(from, h[0], num(h[1], 0, Math.max(B.damage, w.damage.body)), 0, awayFrom(p, h[0], UP));
    }
  }
  /** A hit from another player: never more, further or faster than the weapon they hold can do. */
  function remoteHit(from, m, data) {
    const q = seatOf(from), gun = q && mountOf(q.car, q.seat), w = typeof data.w !== 'string' ? null : gun && gun.id === data.w ? gun : Object.hasOwn(weapons, data.w) ? weapons[data.w] : null; // the gun on the car, or the one in the hands
    if (!w || (w !== gun && data.w !== m.weapon && data.w !== m.before)) return;
    const a = typeof data.m === 'string' ? (w.attacks && Object.hasOwn(w.attacks, data.m) ? w.attacks[data.m] : null) : w.melee ? null : w;
    if (!a) return;
    if (a.blast) { remoteBlast(from, m, a, data); return; }
    const melee = a !== w, gap = melee ? a.duration || w.interval || 0.6 : w.interval;
    if (!allowed(from, Math.min(0.9, gap * 0.8), 1)) return;
    // Zombies and players have moved on by the time this arrives, hence the slack.
    const most = melee ? a.maxTargets : (w.pellets || 1) > 1 ? 8 : 1 + (w.arc ? w.arc.jumps : w.penetrate || 0), reach = (melee ? a.range + 3 : (w.range || 300) + 5 + (w.arc ? w.arc.radius * 2 : 0));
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
  const early = new Map(); // what somebody brought along, sent before their first word from this game was heard
  function carried(from, data) { const t = tally(from); if (!t.carried) { t.carried = true; t.points += int(data.p, 0, 1e6); t.kills += int(data.k, 0, 1e4); if (data.d === 2 && s.ted?.found) s.ted.join(from); } }
  net.onEvent((type, data, from) => {
    if (!data || typeof data !== 'object' || !online()) return;
    if (net.isHost) {
      const m = remote.get(from);
      if (type === 'carry' && s.phase === PHASE.play && !m?.playing) { early.set(from, data); return; }
      if (!m || !m.playing || s.phase !== PHASE.play) return;
      if (type === 'hit') { if (Array.isArray(data.h) && Array.isArray(data.d) && m.alive) remoteHit(from, m, data); } else if (type === 'door') { const d = doors[int(data.i, 0, 99)]; if (d && near(from, d.pos)) setDoor(d, !!data.o); }
      else if (type === 'carry') carried(from, data);
      else if (type === 'ted') { if (s.ted && m.alive && allowed(from + 'd', 1, 1) && s.ted.near(m, 3.5)) s.ted.touch(from); }
      else if (type === 'fred') { if (s.fred && m.alive && allowed(from + 'f', 1, 1) && s.fred.near(m, 3.5)) s.fred.touch(); }
      else if (type === 'slain') { if (typeof data.f === 'string') frag(data.f, from); }
      else if (type === 'ride') { if (Number.isInteger(data.n) && allowed(from + 'r', 1, 3)) seat(from, data.n); } else if (type === 'leave') unseat(from);
      else if (type === 'pack') { if (s.pack && data.n === s.pack.n && s.pack.t >= DROP.land && near(from, s.pack)) fit(); }
      else if (type === 'crash') { const q = seatOf(from); if (q && q.seat === 0 && q.car.n === data.n && allowed(from + 'c', 1, 2)) dent(q.car, num(data.k, 0, 40)); }
      else if (type === 'trap') { if (m.alive && Array.isArray(data.p) && data.p.length === 3 && data.p.every(isNum) && allowed(from + 't', 1, 2) && !seatOf(from)) { const [x, y, z] = data.p.map(v => num(v, -2e4, 2e4) / 100); if (near(from, { x, z }) && Math.abs(y - m.y) < 2) addTrap(from, int(data.k, 0, 1), x, y, z, num(data.r, -700, 700) / 100); } }
      else if (type === 'open') {
        const d = s.drop; if (!d || data.n !== d.n || d.t < DROP.land || d.had.has(from) || d.had.size > 40 || !near(from, d)) return;
        d.had.add(from); net.send('share', { n: d.n }, from);
      } else if (type === 'take') {
        const it = items.list.find(q => q.id === data.i);
        if (it && it.active && near(from, it.pos)) { items.setActive(it.id, false); net.send('got', { i: it.id, k: it.kind, w: it.weapon || '' }, from); }
        else net.send('gone', { i: data.i }, from);
      }
      return;
    }
    if (from !== hostId()) return;
    if (type === 'bite') hooks.onBite(num(data.a, 0, 60), num(data.x, -200, 200), num(data.z, -200, 200), Number.isInteger(data.j) ? data.j : 0);
    else if (type === 'shot') { if (typeof data.f === 'string' && isNum(data.a)) hooks.onShot(num(data.a, 0, 200), num(data.x, -200, 200), num(data.z, -200, 200), data.f, nameOf(data.f)); }
    else if (type === 'frag') { if (typeof data.a === 'string' && typeof data.b === 'string' && allowed('frag', 1, 6)) hooks.onFrag(data.a === myId(), data.b === myId(), nameOf(data.a), nameOf(data.b), int(data.p, 0, 5000)); }
    else if (type === 'bang') {
      if (!Array.isArray(data.p) || !data.p.every(isNum) || !Number.isInteger(data.i) || !allowed('bang', 1, 14)) return;
      const z = zombies.find(data.i); if (!z || z.type !== 'shooter') return;
      hooks.onBang(z, dir.set(num(data.p[0], -2e4, 2e4) / 100, num(data.p[1], -2e4, 2e4) / 100, num(data.p[2], -2e4, 2e4) / 100), !!data.h);
    } else if (type === 'credit') hooks.onCredit(int(data.p, 0, 5000), !!data.h, typeof data.k === 'string' ? data.k : 'walker');
    else if (type === 'got') { const it = items.list.find(q => q.id === data.i); if (it && pending.delete(it.id)) hooks.onItem(it.kind, typeof data.w === 'string' && Object.hasOwn(weapons, data.w) ? data.w : it.weapon); }
    else if (type === 'rock') {
      const at = a => Array.isArray(a) && a.length === 3 && a.every(isNum) ? a.map((v, i) => num(v, i === 1 ? -500 : -2e4, i === 1 ? 5000 : 2e4) / 100) : null, f = at(data.f), p = at(data.p);
      if (f && p && allowed('rock', 2, 6)) { const t = num(data.t, 30, 400) / 100; zombies.throwRock(f, p, t, Math.min(t, num(data.e, 5, 400) / 100), null, data.k ? 1 : 0); }
    } else if (type === 'share') { if (s.drop && data.n === s.drop.n && pending.delete('drop')) { s.drop.had.add(myId()); hooks.onShare(s.drop.kind); } }
    else if (type === 'reward') { if (allowed('reward', 1, 0.05 * 20) && isBossWave(s.wave) && clock - (s.rewarded ?? -99) > 30) { s.rewarded = clock; hooks.onReward(s.wave); } }
    else if (type === 'gone') { if (pending.delete(data.i)) hooks.onGone(); }
  });
  const hostId = () => net.hostId ?? net.peers().find(p => p.isHost)?.id;

  // ---- world state ----
  const tag = id => { const i = net.seatIndex(id); return i < 0 ? id : i; }, untag = v => (typeof v === 'string' ? v.slice(0, 64) : Number.isInteger(v) && v >= 0 ? net.idAt(v) : '');
  /** The points of everybody here, then of those who left, as far as there is room. */
  function tallied() {
    const here = [], left = []; for (const [id, t] of s.tally) { const q = tag(id); if (isNum(q)) here.push([q, t.kills, t.points, t.frags]); else if (t.points > 0) left.push([q, t.kills, t.points, t.frags, t.name]); }
    return [...here, ...left.sort((a, b) => b[2] - a[2]).slice(0, MAX_PLAYERS + 3 - here.length)];
  }
  function publish() {
    net.setWorld({
      g: s.g, ph: s.phase, w: s.wave, l: s.left, t: s.total, q: s.toSpawn, b: s.inWave ? -1 : Math.max(0, Math.round(s.between * 10)), sc: s.score,
      k: tallied(), d: doors.map(d => [d.open ? 1 : 0, Math.round(d.hp)]), i: items.state(), z: s.phase === PHASE.play ? zombies.snapshot() : [],
      bo: s.bosses.map(b => [b.id, Math.max(1, Math.round(b.hp)), b.max]), bq: s.bossQueue, tr: packTraps(s.traps, id => { const i = net.seatIndex(id); return i >= 0 && i < 63 ? i : 63; }),
      fl: s.game ? s.game.pack(tag) : undefined, te: s.ted ? s.ted.pack(tag) : undefined, fr: s.fred ? s.fred.pack() : undefined,
      ad: s.drop ? [s.drop.n, Math.round(s.drop.x * 10), Math.round(s.drop.z * 10), Math.round(s.drop.t * 10), s.drop.kind, s.drop.end, [...s.drop.had].map(tag).filter(isNum)] : 0,
      ca: s.cars.map(c => [c.n, KINDS.indexOf(c.kind), Math.round(c.sx * 10), Math.round(c.sz * 10), Math.round(c.t * 10), Math.round(c.hp), Math.round(c.x * 100), Math.round(c.z * 100), Math.round(c.yaw * 1000), Math.round(c.v * 10), Math.round(c.steer * 1000), (c.used ? 1 : 0) | (c.up ? 2 : 0), c.seats.map(id => (id ? tag(id) : -1))]),
      up: s.pack ? [s.pack.n, KINDS.indexOf(s.pack.kind), Math.round(s.pack.x * 10), Math.round(s.pack.z * 10), Math.round(s.pack.t * 10)] : 0,
    });
  }
  net.onWorld(o => {
    if (!online() || net.isHost || !o || typeof o !== 'object') return;
    lastWorldAt = clock;
    const g = int(o.g, 0, 1e7);
    if (g !== s.g) { zombies.reset(); pending.clear(); }
    s.g = g; s.phase = int(o.ph, 0, 2); s.game?.read(o.fl, untag); s.ted?.read(o.te, untag); s.fred?.read(o.fr); s.wave = int(o.w, 0, 99); s.left = int(o.l, 0, 99); s.total = int(o.t, 0, 99); s.toSpawn = int(o.q, 0, 99);
    s.inWave = o.b === -1; s.between = s.inWave ? 0 : num(o.b, 0, 600) / 10; s.score = int(o.sc, 0, 1e8);
    s.tally.clear();
    if (Array.isArray(o.k)) for (const k of o.k.slice(0, 16)) if (Array.isArray(k) && untag(k[0])) s.tally.set(untag(k[0]), { kills: int(k[1], 0, 1e5), points: int(k[2], 0, 1e8), frags: int(k[3], 0, 1e5), name: typeof k[4] === 'string' ? k[4].slice(0, 14) : '' });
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
    readDrop(o.ad); readCars(o.ca); readPack(o.up); s.traps = unpackTraps(o.tr, MOST_TRAPS); for (const t of s.traps) t.by = t.seat < 63 ? net.idAt(t.seat) : null;
  });
  function readCars(a) {
    const seen = new Set();
    if (Array.isArray(a)) for (const q of a.slice(0, KINDS.reduce((n, k) => n + (CARS[k].count || 1), 0))) {
      if (!Array.isArray(q) || q.length < 13 || !q.slice(0, 12).every(isNum) || !Array.isArray(q[12])) continue;
      const n = int(q[0], 1, 1e5), kind = KINDS[int(q[1], 0, KINDS.length - 1)], x = num(q[6], -9000, 9000) / 100, z = num(q[7], -9000, 9000) / 100, yaw = num(q[8], -7000, 7000) / 1000, t = num(q[4], 0, 1e6) / 10; if (seen.has(n)) continue; seen.add(n);
      let c = s.cars.find(p => p.n === n && p.kind === kind); if (!c) { c = newCar(n, kind, num(q[2], -900, 900) / 10, num(q[3], -900, 900) / 10, yaw, t); s.cars.push(c); c.seen = !!(q[11] & 2); if (landed(c)) { c.x = x; c.z = z; } }
      if (Math.abs(t - c.t) > 0.4) c.t = t; c.hp = int(q[5], 0, 100); c.used = !!(q[11] & 1); c.up = !!(q[11] & 2); c.to = Object.assign(c.to || {}, { x, z, yaw, v: num(q[9], -400, 400) / 10, steer: num(q[10], -900, 900) / 1000, age: 0 });
      const mine = c.seats.indexOf(myId()); c.seats = c.seats.map((_, i) => untag(q[12][i])); if (mine < 0 && c.seats.includes(myId())) pending.delete('ride');
    }
    for (let i = s.cars.length - 1; i >= 0; i--) if (!seen.has(s.cars[i].n)) { ground(s.cars[i], false); s.cars.splice(i, 1); }
  }
  /** Where the driver says the car is, or for guests what the host last said; null when it rolls free on this machine. */
  s.reported = c => {
    const id = c.seats[0]; if (id && id !== myId()) { const m = remote.get(id); if (m && m.valid && m.drive && m.drive.n === c.n) { const d = m.drive; if (d.x !== c.lx || d.z !== c.lz || d.yaw !== c.lyaw) { c.lx = d.x; c.lz = d.z; c.lyaw = d.yaw; c.heard = Object.assign(c.heard || {}, { x: d.x, z: d.z, yaw: d.yaw, v: Math.max(-CARS[c.kind].reverse - 2, Math.min((c.up && CARS[c.kind].up.boost || CARS[c.kind].top) + 3, d.v)), steer: d.steer, age: 0 }); } return c.heard; } }
    return host() ? null : c.to;
  };
  function readDrop(a) {
    if (!Array.isArray(a) || !a.slice(0, 6).every(isNum) || a.length < 7 || !Array.isArray(a[6])) { if (s.drop) endDrop(); return; }
    const n = int(a[0], 1, 1e5), t = num(a[3], 0, 1e5) / 10; let d = s.drop;
    if (!d || d.n !== n) { endDrop(); pending.delete('drop'); d = s.drop = { n, x: num(a[1], -800, 800) / 10, z: num(a[2], -900, 900) / 10, t, had: new Set() }; }
    if (Math.abs(t - d.t) > 0.4) d.t = t; d.kind = int(a[4], 0, 127); d.end = int(a[5], 0, 100); const me = d.had.has(myId()); d.had.clear(); if (me) d.had.add(myId());
    for (const v of a[6].slice(0, 16)) { const id = untag(v); if (id) d.had.add(id); }
  }

  // ---- each step ----
  function update(dt, time) {
    clock += dt;
    s.isHost = host();
    if (s.isHost !== wasHost) { // Taking over: the last snapshot becomes the simulation.
      wasHost = s.isHost; pending.clear(); sendIn = 0; lastWorldAt = clock;
      zombies.setAuthority(s.isHost); for (const b of s.bosses) zombies.setBoss(b.id, b.hp, b.max); bossIn = 3; gunners = Math.round(s.toSpawn * gunShare()); { const p = planOf(Math.max(1, s.wave)); pace = Math.min(5, 46 * SQUAD / Math.min(p.count, room())); brutes = Math.round(p.brutes * s.toSpawn / p.count); } for (const c of s.cars) c.struck.clear();
      hooks.onHost(s.isHost);
    }
    readPlayers(); if (early.size && s.isHost && s.phase === PHASE.play) for (const [id, d] of early) if (remote.get(id)?.playing) { early.delete(id); carried(id, d); }
    s.lag = s.isHost ? 0 : clock - lastWorldAt;
    if (s.phase === PHASE.play) {
      if (s.game) { s.game.update(dt); if (s.isHost && !players.length) checkOver(dt); else emptyFor = 0; }
      else if (s.isHost) { updateWaves(dt); checkOver(dt); }
      else if (!s.inWave) s.between = Math.max(0, s.between - dt);
      updateDrop(dt); updateCars(dt); updatePack(dt); updateTraps(dt); if (s.ted && s.isHost) s.ted.update(dt); if (s.fred && s.isHost) s.fred.update(dt);
      zArgs.time = time; zArgs.difficulty = difficulty(); zArgs.aimers = aimers(); zArgs.tough = tough();
      if (s.phase === PHASE.play) zombies.update(dt, zArgs);
    }
    if (online() && s.isHost && (sendIn -= dt) <= 0) { sendIn = SEND_EVERY; publish(); }
  }
  net.onPeerLeft(id => { early.delete(id); remote.delete(id); rate.delete(id); });
  // Ted, the dog: only in the game in which one grows up
  if (!FFA) s.ted = createTedRules({ nav: zombies.nav, zombies, world, players, playing: () => s.inWave, tough: () => toughOf(s.wave), bite: (z, damage, d, by) => zombies.damage(z, damage, { part: 'body', dir: d, by }), onFound: id => hooks.onTed?.(id === myId(), nameOf(id)) });
  if (STAGE.id === 'park') s.fred = createFredRules({ nav: zombies.nav, zombies, world, players }); // the rabbit lives in the playground
  s.petFred = () => { if (host()) s.fred.touch(); else net.send('fred', {}, 'host'); };
  s.petTed = () => { if (host()) s.ted.touch(myId()); else net.send('ted', {}, 'host'); };
  // the other game on this map: hide and steal flags, no zombies
  if (FLAG) s.game = s.flag = createFlagRules({
    s, net, world, nav: zombies.nav, players, me: myId, online, riding: id => !!seatOf(id), feet: id => (id === myId() ? local.look.pos : remote.get(id)?.valid ? remote.get(id) : null),
    begin: () => begin(), jaws: (by, x, y, z) => { if (s.traps.length >= MOST_TRAPS) s.traps.shift(); s.traps.push({ n: 1 + Math.floor(Math.random() * 4000), k: 0, x, y, z, yaw: Math.random() * 3, by, m: 1, age: 1, end: clock + STUCK, prey: null, struck: new Map() }); },
    start: () => { for (let i = 0; i < 3; i++) callCar('tomos'); }, refill: () => items.hostRefill(3, { nav: zombies.nav, players, team: Math.max(3, teamSize()) }),
  });
  // and the third game: hold the hill; alone some zombies want it too
  let foeIn = 5; const zombiesOn = h => { let n = 0; for (const z of zombies.list) if (z.alive && Math.hypot(z.pos.x - h.x, z.pos.z - h.z) < 6) n++; return n; };
  if (HILL) s.game = s.hill = createHillRules({
    s, world, nav: zombies.nav, players, me: myId, online, riding: id => !!seatOf(id), feet: id => (id === myId() ? local.look.pos : remote.get(id)?.valid ? remote.get(id) : null), begin: () => begin(HILL_WAVE),
    start: () => { foeIn = 5; for (let i = 0; i < 3; i++) callCar('tomos'); }, refill: () => items.hostRefill(3, { nav: zombies.nav, players, team: Math.max(3, teamSize()) }), intruders: zombiesOn,
    foes: (dt, t) => { if ((foeIn -= dt) > 0) return; foeIn = 3.5; if (zombies.alive >= Math.min(9, 3 + Math.floor(t / 40))) return; zArgs.difficulty = difficulty(); zombies.spawn(Math.random() < 0.45 ? 'runner' : 'walker', 1, zArgs); },
    calm: () => zombies.reset(),
  });
  /** On the host: whoever steps into the trap of somebody else. */
  function snap(t) {
    for (const p of players) {
      if (!p.alive || p.ride || !hostile(t.by, p.id) || (t.struck.get(p.id) || -9) > clock) continue; const at = p.id === myId() ? local.look.pos : remote.get(p.id); if (!at || Math.abs(at.y - t.y) > 0.6 || Math.hypot(at.x - t.x, at.z - t.z) > TRAPS[t.k].reach + 0.15) continue;
      t.struck.set(p.id, clock + 0.9); if (!t.k) { const f = s.game.of(p.id); if (f) f.held = STUCK; } shootPlayer(t.by, p.id, t.k ? 22 : 35, t); if (!t.k) { t.m = 1; t.end = clock + STUCK; } else if (++t.m >= TRAPS[1].uses / 2) return true; if (!t.k) break;
    }
    return false;
  }
  return s;
}
