// Boot, game loop, ballistics, life and death of the local player. Rules and co-op live in session.js.
import { createParty } from './party.js';
import { grow, setAge, stepGrow, NEW } from './grow.js';
import * as THREE from 'three';
import { BACK, GOAL, LIMIT, createHillView } from './hill.js';
import { createTedView } from './ted.js';
import { createFredView } from './fred.js';
import { FFA, FLAG, HILL, STAGE, stageOf, travel, trip } from './stage.js';
import { AT, HIDE, REVEAL, WHY, botColor, createFlagView, startSpots } from './flags.js';
import { myFace } from './face.js';
import { createFaceMaker } from './facemaker.js';
import { createWeapon } from './weapon.js';
import { createEffects } from './effects.js';
import { createRockets } from './rockets.js';
import { TRAPS, createTraps } from './traps.js';
import { createZombies, SLAM } from './zombies.js';
import { createAvatars, rayPlayer } from './avatars.js';
import { createSafehouses } from './safehouse.js';
import { createItems } from './items.js';
import { gunInDrop, tierOf } from './rarity.js';
import { createNet } from './net.js';
import { PVP, createSession, PHASE, isBossWave, bossName, bossKinds } from './session.js';
import { createAirdrop, DROP, OUT } from './airdrop.js';
import { CARS, KINDS, MOUNTS, createCars, gunnerOf, landed, mountOf, place, sitAt, touches } from './cars.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createPost } from './post.js';
import { createPlayer } from './player.js';

const DEATHS = { walker: 'Zombie', runner: 'Runner', brute: 'Brute', deceiver: 'Deceiver', shooter: 'Shooter', boss: 'Boss defeated', stalker: 'The Silent One', bomber: 'Burster' };
const PART_ID = { body: 0, head: 1, limb: 2 };
const MAX_MEDKITS = 3, MAX_LIVES = 3, MAX_TRAPS = 4, FIRST_TRAPS = [2, 1], MEDKIT_HEAL = 60, MEDKIT_TIME = 1.2, RESPAWN_AFTER = 4, LOCKER_MAX = 8;
const store = {
  get(k, d) { try { return localStorage.getItem('groei.' + k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('groei.' + k, String(v)); } catch { /* private mode */ } },
};

const hud = createHud();
function detectTier(renderer, isTouch) {
  const saved = store.get('quality', '');
  if (saved === 'low' || saved === 'medium' || saved === 'high') return saved;
  const cores = navigator.hardwareConcurrency || 4;
  if (isTouch) return cores <= 4 && !/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? 'low' : 'medium';
  let gpu = '';
  try {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  } catch { /* hidden by the browser */ }
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return 'low';
  if (/intel/i.test(gpu) && !/arc/i.test(gpu)) return 'medium';
  return 'high';
}

const qualityFor = (tier, isTouch, renderer) => ({
  tier, isTouch,
  shadowSize: { low: 1024, medium: 2048, high: 4096 }[tier],
  grass: { low: 0.3, medium: 0.6, high: 1 }[tier],
  particles: { low: 0.4, medium: 0.7, high: 1 }[tier],
  anisotropy: Math.min(renderer.capabilities.getMaxAnisotropy(), { low: 2, medium: 4, high: 8 }[tier]),
});

async function boot() {
  hud.setLoading(0, 'Starting');
  const canvas = document.getElementById('game');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
  } catch (e) {
    hud.error("Your browser doesn't support WebGL 2, which this game needs. Try a recent version of Safari, Chrome, Edge or Firefox.");
    return;
  }
  renderer.toneMapping = THREE.NoToneMapping; // The grade pass tone maps.
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;

  const input = createInput(canvas, { sensitivity: +store.get('sens', 1) || 1 });
  const isTouch = !!input.isTouch;
  const quality = qualityFor(detectTier(renderer, isTouch), isTouch, renderer);
  hud.setQuality(quality.tier);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.02, 2500);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  const audio = createAudio();

  // ---- loading ----
  const part = { world: 0, weapon: 0, zombies: 0, avatars: 0 };
  const progress = (key, text) => p => {
    part[key] = Math.max(part[key], Math.min(1, p || 0));
    hud.setLoading(part.world * 0.45 + part.weapon * 0.15 + part.zombies * 0.2 + part.avatars * 0.1, text);
  };
  const onWorld = progress('world', STAGE.load);
  const weaponReady = createWeapon({ scene, camera, renderer, quality, onProgress: progress('weapon', 'Loading weapons') });
  weaponReady.catch(() => {}); // Reported by the await below, also if the world fails first.
  const { createWorld } = STAGE.id === 'stad' ? await import('./stad.js') : STAGE.id === 'park' ? await import('./park.js') : await import('./world.js');
  const world = await createWorld({ scene, renderer, quality, onProgress: onWorld });
  onWorld(1); const tuneAt = world.tune && new THREE.Vector3(world.tune.x, world.heightAt(world.tune.x, world.tune.z) + 2.5, world.tune.z);
  const weapon = await weaponReady;
  Object.defineProperty(weapon, "color", { get: () => (coop() && net.color) || "#7fb4d8", configurable: true });
  const weaponModel = id => weapon.worldModel(id);
  const safehouses = await createSafehouses({ scene, world, quality, weaponModel });
  const zombies = await createZombies({
    scene, world, quality, weaponModel, onProgress: progress('zombies', 'Loading zombies'),
    hooks: {
      onAttack: (z, id, damage) => session.attack(z, id, damage),
      onDoorHit: (z, id, damage) => session.doorHit(z, id, damage),
      onShot: (z, to, id, damage) => session.shot(z, to, id, damage),
      onGlint: z => { if (state.mode !== 'menu') effects.glint(z.muzzle(muzzle)); },
      onKill: (z, head, by) => session.killed(z, head, by),
      onSound: (kind, pos) => { if (state.mode !== 'menu') audio.zombie(kind, pos); },
      onCall: z => session.call(z),
      onThrow: (z, from, to, t, end, k) => session.rock(z, from, to, t, end, k),
      onLaunch: p => { if (state.mode !== 'menu') audio.remoteShot('rpg', p); },
      onTrail: (p, d) => { if (state.mode !== 'menu') effects.trail(p, d); },
      onPop: p => { if (state.mode === 'menu') return; effects.explosion(p); audio.explosion(p); jolt(p, 0.9); },
      onSpray: bossSpray,
      onSlam: (z, p) => { if (state.mode === 'menu') return; effects.shock(p, SLAM.reach, SLAM.speed); audio.slam(p); jolt(p, 1); },
      onCrash: z => { if (state.mode === 'menu') return; end.set(z.pos.x + Math.sin(z.yaw), z.pos.y + 1.2, z.pos.z + Math.cos(z.yaw)); effects.burst(end, 1); audio.thud(end); jolt(end, 0.6); },
      onImpact: (p, k) => { if (state.mode === 'menu') return; if (k) { effects.explosion(p); audio.explosion(p); jolt(p, 1.1); return; } effects.burst(p, 1); audio.rock(p); jolt(p, 0.7); },
    },
  });
  const items = await createItems({ scene, world, safehouses, quality, weaponModel });
  const avatars = await createAvatars({ scene, world, quality, weaponModel });
  part.avatars = 1;
  const effects = createEffects({ scene, camera, quality });
  const tedView = FFA ? null : await createTedView({ scene, world, quality, audio }), fredView = STAGE.id === 'park' ? await createFredView({ scene, world, quality, audio }) : null;
  const party = createParty({ scene, world }), banners = FLAG ? createFlagView({ scene }) : null, hillView = HILL ? createHillView({ scene, world }) : null;
  const net = createNet(), traps = createTraps({ scene, world, effects, audio });
  const crumbs = new THREE.Vector3(), crumble = (x, y, z) => { if (state.mode === 'menu') return; effects.impact(crumbs.set(x, y, z), crumbDir, 'concrete'); }, crumbDir = new THREE.Vector3(0, -1, 0);
  const airdrop = createAirdrop({
    scene, world, smoke: (x, y, z) => effects.beacon(x, y, z), crumble, onPlane: () => { if (state.mode === 'playing') { if (OUT) audio.plane(); else audio.rumble(); hud.banner(OUT ? 'Airdrop incoming' : 'Something is coming through the ceiling', 'Follow the orange smoke: ammo and medkits'); } },
    onLand: p => { if (state.mode !== 'menu') { effects.burst(p, 1.2); audio.thud(p); jolt(p, 0.35); } },
  });
  const packdrop = createAirdrop({ // the crate with parts for a car
    scene, world, upgrade: true, smoke: (x, y, z) => effects.beacon(x, y, z), crumble, onPlane: () => { if (state.mode === 'playing' && session.pack) { if (OUT) audio.plane(); else audio.rumble(); hud.banner(OUT ? 'Upgrade incoming' : 'Upgrade coming through the ceiling', `${CARS[session.pack.kind].up.title}, follow the orange smoke`); } },
    onLand: p => { if (state.mode !== 'menu') { effects.burst(p, 1.2); audio.thud(p); jolt(p, 0.35); } },
  });
  const mount = { aim: { yaw: 0, pitch: 0 }, heat: 0, hot: false, next: 0 }, boost = { left: 1, on: false }; // the gun on the car this player sits in, and the bottles of the moped
  const cars = createCars({
    scene, world, quality, effects, audio,
    aimOf(c) { const i = gunnerOf(c); if (i < 0) return null; if (ridden?.car === c && ridden.seat === i) return mount.aim; const m = session.mates.find(q => q.id === c.seats[i]); return m?.valid ? m : null; },
    async compile(o) { // shaders and textures ahead of time, a little per frame, so that nothing stops when the car arrives
      o.traverse(q => { if (q.isMesh) for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (q.material[k]) renderer.initTexture(q.material[k]); });
      const was = renderer.getRenderTarget(); renderer.setRenderTarget(post.target); const done = renderer.compileAsync(o, camera, scene); renderer.setRenderTarget(was); await Promise.race([done, new Promise(r => setTimeout(r, 8000))]);
    },
    onCrash: (c, k) => { session.crash(c, k); shake = Math.max(shake, Math.min(1, k / 14)); const safe = CARS[c.kind].open ? 8 : 11; if (k > safe) bitten(Math.round((k - safe) * 1.6), c.x - Math.sin(c.yaw) * 5, c.z - Math.cos(c.yaw) * 5); },
    onPlane: c => { if (state.mode !== 'playing') return; if (OUT) audio.plane(); else audio.rumble(); const K = CARS[c.kind]; if (!K.many) hud.banner(`A ${K.name} is on its way`, OUT ? "It's on the parachute, follow the orange smoke" : "Watch out, it's crashing through the ceiling. Follow the orange smoke"); else if (session.cars.filter(q => q.kind === c.kind).length === 1) hud.banner(`${K.many} incoming`, OUT ? "They're on parachutes, follow the orange smoke" : "Watch out, they're crashing through the ceiling. Follow the orange smoke"); },
  });
  /** Something heavy shakes the picture, less with distance. */
  let shake = 0; const jolt = (p, k) => { shake = Math.max(shake, k * Math.max(0, 1 - player.eye.distanceTo(p) / 26)); };

  const player = createPlayer({
    camera, world,
    onStep: (surface, run) => audio.footstep(surface, run),
    onLand: surface => audio.land(surface),
    onSlide(on) { if (on) { audio.swing('heavy'); if (!slid) { slid = true; hud.banner('Wheee!', 'You can shoot while you slide'); } } },
    onLadder() { if (!ladderHint) { ladderHint = true; hud.banner('', input.isTouch ? 'Thumb forward: climb. Jump: let go' : 'Walk: climb up. Space: let go'); } },
  });
  let ladderHint = false, slid = false;
  const rockets = createRockets({ scene, world, zombies, effects, model: weaponModel, onExplode: explode, bodies: rayBody });
  /** The nearest zombie or player on this line: { enemy } or { player }, with part, distance and point. owner: another player's rocket. */
  const selfHit = { player: '', part: '', distance: 0, point: new THREE.Vector3() };
  function rayBody(o, d, max, owner = null) {
    const e = zombies.raycast(o, d, max); if (!coop()) return e;
    // bullets pass through whoever cannot be hurt: friendly fire has to be on for both
    const by = owner ?? net.myId; let best = avatars.raycast(o, d, e ? e.distance : max, owner, id => session.hostile(by, id)) || e;
    if (owner !== null && player.alive && session.hostile(by, net.myId) && rayPlayer(o, d, player.pos, cmd.crouch, best ? best.distance : max, selfHit)) best = selfHit;
    return best;
  }
  const post = createPost({ renderer, scene, camera, quality, sunDir: world.sunDir });

  // ---- state ----
  const state = {
    mode: 'menu', // menu | playing | paused (solo only) | dead (game over screen)
    life: 'alive', // alive | down (an extra life brings this player back shortly) | out (watching the others until the wave is over)
    waits: false, // out because this player arrived during a wave
    time: 0, frames: 0, deathTimer: 0, overlay: false, locker: false, wantsIn: false,
    kills: 0, shots: 0, hits: 0, fired: 0, swings: 0, lives: 1, medkits: 1, traps: [...FIRST_TRAPS], healing: -1, opening: -1, ff: store.get('ff', '1') !== '0', best: +store.get('best', 0) || 0,
  };
  const local = { g: 0, look: player, pos: player.eye, velocity: player.velocity, alive: true, lives: 1, safe: false, climb: false, ff: true, wait: false };
  const session = createSession({
    net, zombies, items, safehouses, world, local, weapons: weapon.defs,
    hooks: { onBite: (damage, x, z, jump) => { if (!jump || !startScare(jump, damage)) bitten(damage, x, z); }, onBang: zombieShot, onCredit: credited, onItem: received, onGone: () => hud.feed('Someone else was faster', 0), onDoor: doorSound, onHost: hostChanged, onTed: tedFound, onShare: shared, onReward: rewarded, onShot: shotByPlayer, onFrag: fragged, onUpgrade: upgraded },
  });
  const coop = () => net.status === 'joined';

  let manual = !!window.__GAME_MANUAL, lost = false;

  // ---- view ----
  let baseFov = 60, pixelRatio = 1, viewH = 1;
  function resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    viewH = h;
    pixelRatio = Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep about 88 degrees across, without a fisheye look in portrait.
    baseFov = THREE.MathUtils.clamp(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(44)) / camera.aspect) * 180 / Math.PI, 50, 74);
    camera.updateProjectionMatrix();
    post.setSize(w, h, pixelRatio);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));
  resize();

  // ---- ballistics ----
  const origin = new THREE.Vector3(), dir = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), upv = new THREE.Vector3();
  const from0 = new THREE.Vector3(), end = new THREE.Vector3(), muzzle = new THREE.Vector3(), tmp = new THREE.Vector3(), normal = new THREE.Vector3();
  const worldHit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), distance: 0, surface: 'dirt' };

  const hitList = [], victims = []; // zombies and players struck: [id, damage, part]

  function shoot() {
    const def = weapon.def;
    state.shots++; state.fired++;
    origin.setFromMatrixPosition(camera.matrixWorld);
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    upv.setFromMatrixColumn(camera.matrixWorld, 1);
    camera.getWorldDirection(fwd);
    weapon.muzzleWorld(muzzle);
    audio.shot(weapon.current);
    if (def.blast) { fireRocket(def); return; }
    if (def.arc) { shock(def); return; }
    bullets(def, weapon.spread());
  }
  /** Bullets from `origin` along `fwd`, drawn from `muzzle`: of the weapon in the hands, or of a gun on a car. */
  function bullets(def, spread) {
    const pellets = def.pellets || 1, range = def.range || RANGE; hitList.length = victims.length = 0;
    let anyHead = false, impacts = 0;
    const through = def.penetrate || 0;
    for (let i = 0; i < pellets; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
      dir.copy(fwd).addScaledVector(right, Math.cos(a) * r).addScaledVector(upv, Math.sin(a) * r).normalize();
      const w = world.raycast(origin, dir, range, worldHit);
      const wall = w ? w.distance : range;
      // A heavy bullet goes on through the first bodies; each one takes some of its force.
      let from = 0, passed = 0, force = 1, last = null;
      from0.copy(origin);
      for (let tries = 0; tries < 8 && passed <= through; tries++) {
        const e = rayBody(from0, dir, wall - from), body = e && (e.enemy || e.player);
        if (!e || e.distance >= wall - from) break;
        const d = from + e.distance;
        if (body !== last) {
          last = body; passed++;
          end.copy(e.point);
          if (i < 4) effects.puff(end);
          const p = PART_ID[e.part] ?? 0, dmg = (def.damage[e.part] ?? def.damage.body) * falloff(def, d) * force;
          force *= 0.75;
          if (p === 1) anyHead = true;
          const into = e.enemy ? hitList : victims, id = e.enemy ? e.enemy.id : e.player, hurt = e.enemy ? dmg : dmg * PVP;
          const known = into.find(h => h[0] === id);
          if (known) { known[1] += hurt; if (p === 1) known[2] = 1; } else into.push([id, hurt, p]);
        }
        if (!through) break;
        from = d + 0.3; from0.copy(origin).addScaledVector(dir, from);
      }
      if (passed > through) { /* stopped in the last body: `end` is there */ }
      else if (w) {
        end.copy(w.point);
        if (impacts++ < 5) effects.impact(end, normal.copy(w.normal), w.surface);
        if (impacts === 1) audio.impact(w.surface, end);
      } else end.copy(origin).addScaledVector(dir, range);
      if (i < 3) effects.tracer(muzzle, end, false);
    }
    effects.muzzleSmoke(muzzle, fwd);
    if (hitList.length || victims.length) {
      state.hits++;
      hud.hitmarker({ head: anyHead, kill: false });
      audio.hit(anyHead);
      session.hit(hitList, fwd, def.id, undefined, undefined, victims);
    }
  }

  // ---- lightning ----
  const links = [], aimAt = new THREE.Vector3(), bodyOf = z => aimAt.set(z.pos.x, z.pos.y + (z.type === 'boss' ? 1.8 : z.crawl ? 0.4 : 1.15), z.pos.z);
  /** Where a shock from o along d goes: { id, player, part, point } per body it runs through, or none; `end` is the last point either way. */
  function conduct(o, d, def, owner = null) {
    const A = def.arc, w = world.raycast(o, d, def.range, worldHit), wall = w ? w.distance : def.range, e = rayBody(o, d, wall, owner); links.length = 0; if (w) end.copy(w.point); else end.copy(o).addScaledVector(d, Math.min(def.range, 16));
    let first = e?.enemy || null; if (e) links.push({ id: e.enemy ? e.enemy.id : e.player, player: !e.enemy, part: PART_ID[e.part] ?? 0, point: e.point.clone(), d: e.distance });
    if (!e) { // it finds a body by itself when the aim is a little off
      let best = A.cone; for (const z of zombies.list) { if (!z.alive) continue; bodyOf(z); const dist = tmp.subVectors(aimAt, o).length(); if (dist > def.range || dist < 0.3) continue; const off = Math.acos(THREE.MathUtils.clamp(tmp.dot(d) / dist, -1, 1)) - Math.atan2(0.3, dist); if (off < best && world.lineOfSight(o, aimAt)) { best = off; first = z; } }
      if (first) links.push({ id: first.id, player: false, part: 0, point: bodyOf(first).clone(), d: first.pos.distanceTo(o) });
    }
    if (!links.length) return links;
    const used = new Set([first]); let at = links[0].point;
    for (let n = 0; n < A.jumps; n++) {
      let next = null, bd = A.radius; for (const z of zombies.list) { if (!z.alive || used.has(z)) continue; const q = bodyOf(z).distanceTo(at); if (q < bd && world.lineOfSight(at, aimAt)) { bd = q; next = z; } }
      if (!next) break; used.add(next); at = bodyOf(next).clone(); links.push({ id: next.id, player: false, part: 0, point: at, d: links[0].d });
    }
    return links;
  }
  /** Draws the arcs from `from` along the bodies of the last conduct(). */
  function drawArcs(from) {
    if (!links.length) { effects.arc(from, end, 0.7); if (worldHit.distance && end.distanceTo(worldHit.point) < 0.01) effects.impact(end, normal.copy(worldHit.normal), worldHit.surface); return; }
    let a = from; links.forEach((l, i) => { effects.arc(a, l.point, i ? 0.7 : 1); a = l.point; });
  }
  function shock(def) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * weapon.spread(); dir.copy(fwd).addScaledVector(right, Math.cos(a) * r).addScaledVector(upv, Math.sin(a) * r).normalize();
    conduct(origin, dir, def); drawArcs(muzzle); hitList.length = victims.length = 0;
    links.forEach((l, i) => { const dmg = (l.part === 1 ? def.damage.head : def.damage.body) * falloff(def, l.d) * def.arc.keep ** i; if (l.player) victims.push([l.id, dmg * PVP, l.part]); else hitList.push([l.id, dmg, l.part]); });
    if (!links.length) return; const head = links[0].part === 1; state.hits++; hud.hitmarker({ head, kill: false }); audio.hit(head); session.hit(hitList, fwd, weapon.current, undefined, undefined, victims);
  }

  // ---- rockets ----
  function fireRocket(def) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * weapon.spread();
    dir.copy(fwd).addScaledVector(right, Math.cos(a) * r).addScaledVector(upv, Math.sin(a) * r).normalize();
    rockets.launch(origin, dir, muzzle, def);
    effects.backblast(muzzle, fwd); effects.muzzleSmoke(muzzle, fwd);
  }
  /** A rocket went off at p. Only for the own rocket (mine) is the damage worked out here. */
  function explode(p, def, mine, body) {
    if (state.mode === 'menu') return;
    effects.explosion(p); audio.explosion(p); jolt(p, 1.1);
    if (!mine || state.mode !== 'playing') return;
    const B = def.blast, direct = body?.enemy; hitList.length = victims.length = 0;
    if (coop()) for (const m of session.mates) {
      if (!m.playing || !m.alive || !session.hostile(net.myId, m.id)) continue;
      const hit = body?.player === m.id, d = hit ? 0 : Math.max(0, Math.hypot(m.x - p.x, m.y + 1 - p.y, m.z - p.z) - 0.5);
      if (d < B.radius && (hit || world.lineOfSight(p, chest.set(m.x, m.y + 1.1 * grow.s, m.z)))) victims.push([m.id, 130 * (1 - d / B.radius), 0]);
    }
    for (const z of zombies.list) {
      if (!z.alive) continue;
      const tall = z.type === 'boss' ? 1.6 : z.crawl ? 0.4 : 1.1, d = z === direct ? 0 : Math.max(0, Math.hypot(z.pos.x - p.x, z.pos.y + tall - p.y, z.pos.z - p.z) - 1);
      if (d > B.radius) continue;
      chest.set(z.pos.x, z.pos.y + tall, z.pos.z);
      if (z !== direct && !world.lineOfSight(p, chest) && !world.lineOfSight(p, chest.setY(z.pos.y + tall * 1.5))) continue; // behind cover
      hitList.push([z.id, z === direct ? Math.max(B.damage, def.damage.body) : B.damage * (1 - 0.8 * d / B.radius), 0]);
    }
    hitList.sort((a, b) => b[1] - a[1]); hitList.length = Math.min(hitList.length, B.targets);
    if (hitList.length || victims.length) { state.hits++; hud.hitmarker({ head: false, kill: false }); audio.hit(false); session.hit(hitList, dir.set(0, 1, 0), def.id, undefined, p, victims); }
    const near = Math.hypot(player.pos.x - p.x, player.pos.y + 1 - p.y, player.pos.z - p.z);
    if (near < 3.6) bitten(Math.round(38 * (1 - near / 3.6)) + 2, p.x, p.z); // standing too close hurts
  }

  // ---- axe and bayonet ----
  const MELEE = ['light', 'heavy', 'stab'], reachTo = new THREE.Vector3(), chest = new THREE.Vector3(), struck = [];
  let swinging = 0, wantMelee = null, wantUntil = 0;
  /** Asks for an attack; it follows right after a running one, or is forgotten after half a second. */
  function askMelee(kind, t) { if (weapon.def.attacks?.[kind]) { wantMelee = kind; wantUntil = t + 0.45; } }
  function tryMelee(t) {
    if (!wantMelee || t > wantUntil) { wantMelee = null; return; }
    if (!weapon.tryMelee(t, wantMelee)) return;
    swinging = Math.max(0, MELEE.indexOf(wantMelee)); wantMelee = null;
    state.swings++; state.shots++;
    audio.swing(MELEE[swinging]);
  }
  weapon.onAction = kind => { if (kind === 'shell' || kind === 'pump') audio[kind](); };
  /** The moment of contact in the animation: whoever stands in the arc, within reach and not behind a wall is hit. */
  weapon.onMeleeHit = a => {
    if (state.mode !== 'playing' || !player.alive || !a) return;
    const kind = MELEE[swinging], half = (a.arc > 7 ? a.arc * Math.PI / 180 : a.arc || 1) / 2, eye = player.eye;
    camera.getWorldDirection(fwd);
    const flat = Math.hypot(fwd.x, fwd.z) || 1, ray = rayBody(eye, fwd, a.range + 0.3), aimed = ray?.enemy || null, aimedMate = ray?.player || null, onHead = !!ray && ray.part === 'head';
    if (ray) end.copy(ray.point);
    struck.length = 0;
    for (const z of zombies.list) {
      if (!z.alive) continue;
      const dx = z.pos.x - eye.x, dz = z.pos.z - eye.z, d = Math.hypot(dx, dz), up = z.pos.y - player.pos.y;
      if (z !== aimed) {
        if (d - 0.35 > a.range || Math.abs(up) > 1.5) continue;
        const off = d < 0.35 ? 0 : Math.acos(THREE.MathUtils.clamp((dx * fwd.x + dz * fwd.z) / (d * flat), -1, 1));
        if (off - Math.atan2(0.3, Math.max(d, 0.3)) > half) continue;
        z.reach = d + off; // Nearest and most central first.
      } else z.reach = -1;
      chest.set(z.pos.x, z.pos.y + (z.crawl ? 0.4 : 1.2), z.pos.z);
      if (z === aimed || world.lineOfSight(eye, chest)) struck.push(z);
    }
    struck.sort((p, q) => p.reach - q.reach);
    if (struck.length > a.maxTargets) struck.length = a.maxTargets;
    hitList.length = victims.length = 0;
    if (coop()) for (const m of session.mates) {
      if (!m.playing || !m.alive || !session.hostile(net.myId, m.id) || victims.length + struck.length >= a.maxTargets && m.id !== aimedMate) continue;
      const dx = m.x - eye.x, dz = m.z - eye.z, d = Math.hypot(dx, dz), head = m.id === aimedMate && onHead; chest.set(m.x, m.y + 1.2, m.z);
      if (m.id !== aimedMate && (d - 0.35 > a.range || Math.abs(m.y - player.pos.y) > 1.5 || Math.acos(THREE.MathUtils.clamp((dx * fwd.x + dz * fwd.z) / (Math.max(d, 0.01) * flat), -1, 1)) - Math.atan2(0.3, Math.max(d, 0.3)) > half || !world.lineOfSight(eye, chest))) continue;
      victims.push([m.id, (head ? a.headDamage : a.damage) * PVP, head ? 1 : 0]); effects.puff(chest.lerp(eye, 0.15));
    }
    for (const z of struck) {
      const head = z === aimed && onHead;
      hitList.push([z.id, head ? a.headDamage : a.damage, head ? 1 : 0]);
      if (z === aimed) chest.copy(end); else chest.set(z.pos.x, z.pos.y + (z.crawl ? 0.4 : 1.2), z.pos.z).lerp(eye, 0.15);
      effects.puff(chest);
    }
    if (hitList.length || victims.length) {
      state.hits++;
      const head = (hitList[0] || victims[0])[2] === 1;
      hud.hitmarker({ head, kill: false });
      audio.meleeHit(kind); if (head) audio.hit(true);
      session.hit(hitList, fwd, weapon.current, kind, undefined, victims);
    } else {
      const w = world.raycast(eye, fwd, a.range, worldHit);
      if (w) { reachTo.copy(w.point); effects.impact(reachTo, normal.copy(w.normal), w.surface); audio.impact(w.surface, reachTo); }
    }
  };
  /** def.falloff = [full damage up to, lowest from, lowest factor]. */
  function falloff(def, d) {
    const [near, far, least] = def.falloff;
    return 1 - (1 - least) * THREE.MathUtils.clamp((d - near) / (far - near), 0, 1);
  }

  function credited(points, headshot, type) {
    state.kills++;
    hud.hitmarker({ head: headshot, kill: true });
    audio.kill();
    hud.feed(`${DEATHS[type] || 'Zombie'}${type === 'boss' ? '' : type === 'deceiver' ? ' unmasked' : headshot ? ', headshot' : ''}`, points);
  }

  /** On the hill a blow hurts less and throws further: hard from close by, a shove from afar. x, z: where it came from. */
  const BACK_SOON = "You're back in a few seconds";
  function knock(damage, x, z) {
    if (ridden || isStuck()) return; let dx = player.pos.x - x, dz = player.pos.z - z; const d = Math.hypot(dx, dz); if (d < 0.15) { dx = Math.sin(player.yaw); dz = Math.cos(player.yaw); } // from right under the feet: backwards
    const k = d < 4.5 ? Math.min(15, 7 + damage * 0.12) : Math.min(11, 2 + damage * 0.15); player.push(dx, dz, k, k > 3 ? 2.6 + k * 0.28 : 0); if (k > 6) audio.whizz();
  }
  function bitten(damage, x, z) {
    if (state.mode !== 'playing' || !player.alive || state.time < state.shieldUntil) return false;
    if (HILL) { knock(damage, x, z); damage *= 0.22; }
    const died = player.takeDamage(damage);
    state.healing = -1; hud.healProgress(null);
    audio.hurt();
    const away = Math.atan2(x - player.pos.x, -(z - player.pos.z)); // 0 = ahead, positive = clockwise.
    hud.damageFrom(Math.atan2(Math.sin(away + player.yaw), Math.cos(away + player.yaw)));
    if (died) die();
    return died;
  }
  // ---- the silent one: whoever it gets hold of looks it in the face ----
  const SCARE = 1.05; let scare = null, dread = 0, breathIn = 0;
  function startScare(id, damage) {
    const z = zombies.find(id); if (scare || !z || !z.alive || state.mode !== 'playing' || !player.alive || state.time < state.shieldUntil || (ridden && ridden.seat === 0)) return false;
    scare = { z, t: 0, damage, yaw: Math.atan2(-(z.pos.x - player.pos.x), -(z.pos.z - player.pos.z)) }; state.shieldUntil = state.time + SCARE; state.healing = state.opening = -1; hud.healProgress(null); hud.scare(true); audio.scare(); return true;
  }
  function endScare() { if (!scare) return; const { z, damage, t } = scare; scare = null; zombies.face(z, camera, false); hud.scare(false); if (weapon.object) weapon.object.visible = player.alive; if (state.mode === 'playing' && t >= SCARE) { state.shieldUntil = 0; bitten(damage, z.pos.x, z.pos.z); state.shieldUntil = state.time + 1; } }
  /** After everything else moved: its face fills the picture, shaking. */
  function stepScare(dt) {
    if (!scare) return; scare.t += dt; const { z, t } = scare; if (t >= SCARE || !player.alive || !z.busy || state.mode !== 'playing') { endScare(); return; }
    const k = 1 - Math.exp(-22 * dt), j = Math.min(1, t * 5); player.yaw += Math.atan2(Math.sin(scare.yaw - player.yaw), Math.cos(scare.yaw - player.yaw)) * k; player.pitch += (0.02 - player.pitch) * k; if (!ridden) player.applyCamera(0);
    camera.rotation.z = Math.sin(t * 61) * 0.035 + Math.sin(t * 23) * 0.03; camera.rotation.x += Math.sin(t * 83) * 0.012; camera.updateMatrixWorld(true); if (weapon.object) weapon.object.visible = false;
    const rush = 1 - (1 - j) ** 3; zombies.face(z, camera, true, 1.15 - 0.80 * rush - 0.09 * Math.max(0, t - 0.35) + Math.sin(t * 97) * 0.008, 0.28 * Math.sin(t * 7) + (Math.sin(t * 47) > 0.55 ? 0.2 : 0), 0.22 + 0.5 * (Math.sin(t * 71) > -0.3 ? 1 : 0));
  }
  /** While it creeps up on somebody: the wind drops, a heart, and breath right behind the ear. */
  function stepDread(dt) {
    let z = null, d = 26; for (const q of zombies.list) if (q.alive && q.type === 'stalker') { const l = Math.hypot(q.pos.x - player.pos.x, q.pos.z - player.pos.z); if (l < d) { d = l; z = q; } }
    const want = z && player.alive && !scare ? 1 - d / 26 : 0; dread += (want - dread) * (1 - Math.exp(-2 * dt)); audio.hush(dread); if (!want) return; if (player.health > 35) audio.heartbeat(want * 0.8);
    if (z.state === 3 && !z.watched && d < 15 && (breathIn -= dt) < 0) { breathIn = 1.5 + Math.random() * 1.6; audio.breath(z.head, 1 - d / 15); }
  }

  // ---- traps ----
  const trapAt = new THREE.Vector3();
  /** Puts a trap down one step ahead. k: 0 bear trap, 1 spikes. */
  function putTrap(k) {
    if (!player.alive || ridden || player.ladder || scare) return; if (!state.traps[k]) { hud.feed(`No ${TRAPS[k].name.toLowerCase()}s left`, 0); audio.dry(); return; }
    const p = player.pos; for (const d of [1.35, 1, 0.6]) {
      trapAt.set(p.x - Math.sin(player.yaw) * d, p.y + 0.3, p.z - Math.cos(player.yaw) * d); const x = trapAt.x, z = trapAt.z, y = world.collide(trapAt, k ? 0.5 : 0.35, 0.6).floorY;
      if (Math.hypot(trapAt.x - x, trapAt.z - z) > 0.12 || Math.abs(y - p.y) > 0.5 || session.traps.some(t => Math.hypot(t.x - x, t.z - z) < 0.8 && Math.abs(t.y - y) < 1)) continue;
      if (session.putTrap(k, { x, y, z }, player.yaw)) { state.traps[k]--; hud.setTraps(state.traps); } return;
    }
    hud.feed('No room for a trap here', 0);
  }
  function moreTraps() { state.traps = state.traps.map(n => Math.min(MAX_TRAPS, n + 1)); hud.feed('+1 bear trap and spike trap', 0); }

  /** Another player shot, struck or blew up this one. */
  function shotByPlayer(damage, x, z, id, name) {
    if (!bitten(damage, x, z)) return;
    hud.banner(`Taken out by ${HILL ? theirName({ id }) : name}`, HILL ? BACK_SOON : FLAG ? (state.life === 'down' ? "You'll come back once at your flag" : "You're spectating until the next round") : state.life === 'down' ? 'Your extra life brings you back somewhere else' : !matesStanding() ? '' : session.inWave ? "You're back in on your next birthday" : "You'll be right back");
    session.slain(id);
  }
  /** The own switch for friendly fire; it can be used at any moment. */
  function toggleFriendly() {
    if (!coop() || FFA) return; if (grow.young) { hud.feed("You can only hurt each other once you're 18", 0); return; } state.ff = !state.ff; store.set('ff', state.ff ? 1 : 0); audio.dry(); hud.setFriendly(state.ff);
    hud.feed(state.ff ? 'Friendly fire is on' : 'Friendly fire is off', 0);
  }
  hud.onFriendly(toggleFriendly);
  /** One player took out another; everybody hears about it. */
  function fragged(byMe, wasMe, killer, victim, points) {
    if (state.mode === 'menu') return;
    if (byMe) { hud.hitmarker({ head: false, kill: true }); audio.kill(); hud.feed(`${victim} taken out`, points); }
    else if (!wasMe) hud.feed(`${killer} took out ${victim}`, 0);
  }

  /** A shot by a zombie, decided by the host: flash, tracer, dust where it lands and a crack when it passes close by. */
  /** One round out of a boss's minigun, as everybody sees it. */
  let sprayed = 0;
  function bossSpray(z, from, d, far, w) {
    if (state.mode === 'menu') return; sprayed++; end.copy(from).addScaledVector(d, far); z.kick = 0.5;
    if (sprayed % 2) audio.remoteShot('minigun', from); effects.enemyFlash(from, d); effects.tracer(from, end, true);
    if (w && sprayed % 2) { effects.impact(w.point, w.normal, w.surface); audio.impact(w.surface, w.point); }
    const along = tmp.subVectors(player.eye, from).dot(d); if (along > 1 && along < far && tmp.addScaledVector(d, -along).lengthSq() < 3) audio.whizz();
  }
  function zombieShot(z, to, onBody) {
    if (state.mode === 'menu') return;
    z.kick = 1; z.muzzle(muzzle); end.copy(to); dir.subVectors(end, muzzle);
    const far = dir.length(); if (far < 0.3) return; dir.divideScalar(far);
    audio.enemyShot(muzzle); effects.enemyFlash(muzzle, dir); effects.tracer(muzzle, end, true);
    if (!onBody) {
      const w = world.raycast(muzzle, dir, far + 0.4, worldHit);
      if (w) { effects.impact(w.point, w.normal, w.surface); audio.impact(w.surface, w.point); }
    }
    const along = tmp.subVectors(player.eye, muzzle).dot(dir);
    if (along > 1 && along < far && tmp.addScaledVector(dir, -along).lengthSq() < 4) audio.whizz();
  }

  // ---- life and death ----
  // An extra life brings you back into the same wave, which simply goes on. Without one you watch the others until the break after it.
  function die() {
    state.life = state.lives > 0 ? 'down' : 'out'; state.waits = false; state.deathTimer = 0;
    closeLocker();
    hud.setAds(0); hud.setPrompt(null);
    if (HILL) { state.lives = 1; state.life = 'down'; hud.banner('You got hit', BACK_SOON); return; }
    if (FLAG) { if (state.life === 'down') hud.banner('You got hit', "You'll come back once at your flag"); else hud.banner("You're out", "You're spectating until the next round"); return; }
    if (state.life === 'down') hud.banner("You're down", 'Your extra life brings you back somewhere else');
    else if (coop() && matesStanding()) hud.banner('You were taken out', session.inWave ? "You're back in on your next birthday" : "You'll be right back");
  }
  const matesStanding = () => session.mates.some(m => m.playing && !m.wait && (m.alive || m.lives > 0));

  // Teammates start side by side, not inside each other; walking into one gently pushes you aside.
  const SEATS = [[0, 0], [1.4, 0], [-1.4, 0], [2.8, 0], [-2.8, 0], [0.7, 1.6], [-0.7, 1.6], [2.1, 1.6], [-2.1, 1.6]]; // to the side, back
  function standApart() {
    if (!coop()) return;
    const p = player.pos, yaw = player.yaw, [off, rear] = SEATS[net.seat] || SEATS[0];
    p.x += Math.cos(yaw) * off + Math.sin(yaw) * rear; p.z += Math.cos(yaw) * rear - Math.sin(yaw) * off;
    world.collide(p, 0.34, 1.8); p.y = Math.max(p.y, world.heightAt(p.x, p.z));
    player.applyCamera(0);
  }
  function makeRoom(dt) {
    if (!coop() || state.life !== 'alive' || player.ladder || ridden || unseen()) return;
    const p = player.pos;
    for (const m of session.mates) {
      if (!m.playing || !m.alive || m.sits || Math.abs(m.y - p.y) > 1.5) continue;
      let dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz);
      if (d >= 0.75) continue;
      if (d < 0.02) { const a = net.seat * 1.7; dx = Math.cos(a); dz = Math.sin(a); d = 1; }
      const k = Math.min(0.75 - Math.min(d, 0.75) || 0.05, 2.2 * dt) / d;
      p.x += dx * k; p.z += dz * k;
      world.collide(p, 0.34, (player.crouch > 0.5 ? 1.25 : 1.8) * grow.s);
    }
  }

  /** Somewhere else every time: far from where one fell, from the places before and above all from the zombies, out of their sight. */
  const cameBack = []; // the last places, so that they are not used again soon
  function freshSpot() {
    const nav = zombies.nav, fell = player.pos, foes = zombies.list.filter(z => z.alive), found = [];
    const add = (x, y, z) => { let near = 60; for (const q of foes) near = Math.min(near, Math.hypot(q.pos.x - x, q.pos.z - z)); const far = Math.min(60, Math.hypot(fell.x - x, fell.z - z)); let used = 40; for (const q of cameBack) used = Math.min(used, Math.hypot(q.x - x, q.z - z)); found.push({ x, y, z, near, far, score: near * 1.5 + far * 0.7 + used * 0.6 + Math.random() * 14 }); };
    for (let i = 0, n = 0; i < 3000 && n < 120; i++) { const k = Math.random() * nav.n | 0; if (!nav.free[k]) continue; const x = nav.cx(k), z = nav.cz(k); if (nav.open(x, z)) { n++; add(x, world.heightAt(x, z), z); } }
    if (!found.length) return null; found.sort((a, b) => b.score - a.score);
    const hidden = p => foes.every(q => Math.hypot(q.pos.x - p.x, q.pos.z - p.z) > 45 || !world.lineOfSight(end.set(p.x, p.y + 1.2, p.z), chest.set(q.pos.x, q.pos.y + 1.2, q.pos.z)));
    const best = found.slice(0, 25).find(hidden) || found[0]; cameBack.push({ x: best.x, z: best.z }); if (cameBack.length > 4) cameBack.shift(); return best;
  }
  /** Back in the game at a new place. pay: this costs an extra life. */
  function comeBack(pay = false) {
    if (pay) state.lives = Math.max(0, state.lives - 1);
    const at = freshSpot(), start = world.playerStart; let look = 0, open = -1; // looking to where there is most room
    if (at) { end.set(at.x, at.y + 1.2, at.z); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, w = world.raycast(end, dir.set(-Math.sin(a), 0, -Math.cos(a)), 40, worldHit), d = w ? w.distance : 40; if (d > open) { open = d; look = a; } } }
    if (at) player.respawn(tmp.set(at.x, at.y, at.z), look); else player.respawn(start.pos, start.yaw);
    state.life = 'alive'; state.waits = false; state.shieldUntil = state.time + 2.5; watching = null; specOn = false;
    if (state.medkits < 1) state.medkits = 1;
    weapon.addAmmo('all');
    hud.spectate(null); audio.heal();
    hud.banner("You're back", pay && !state.lives ? 'That was your last extra life' : '');
  }

  // ---- items, doors and the locker ----
  function received(kind, id) {
    if (state.mode !== 'playing') return;
    audio.pickup(kind);
    if (kind === 'medkit') { state.medkits = Math.min(MAX_MEDKITS, state.medkits + 1); hud.feed('Medkit', 0); }
    else if (kind === 'life') { state.lives = Math.min(MAX_LIVES, state.lives + 1); hud.feed('Extra life', 0); }
    else if (kind === 'ammo') { weapon.addAmmo('all'); hud.feed('Ammo', 0); }
    else if (kind === 'weapon' && weapon.defs[id]) {
      if (weapon.has(id)) { weapon.addAmmo('all'); hud.feed(weapon.defs[id].ammoless ? 'You already have that' : 'Ammo', 0); }
      else { weapon.give(id, {}); audio.swap(); hud.feed(weapon.defs[id].name, 0, tierOf(id)); }
    }
  }
  /** The own share of an airdrop. kind: 1 extra life, and the gun as in rarity.js (only into a free slot). */
  function shared(kind) {
    if (state.mode !== 'playing') return;
    audio.pickup('ammo'); audio.pickup('medkit'); weapon.addAmmo('all'); state.medkits = Math.min(MAX_MEDKITS, state.medkits + 2); hud.feed('Airdrop: ammo and medkits', 0); moreTraps();
    if (kind & 1 && state.lives < MAX_LIVES) { state.lives++; hud.feed('Extra life', 0); }
    const id = gunInDrop(kind);
    if (id && !weapon.has(id) && !weapon.slots.includes(null)) hud.feed(`${weapon.defs[id].name}: no room, store something first`, 0);
    if (id && weapon.defs[id] && !weapon.has(id) && weapon.slots.includes(null)) { weapon.give(id, {}); audio.swap(); hud.feed(weapon.defs[id].name, 0, tierOf(id)); }
  }
  /** After a boss wave everybody is fully supplied again. */
  function rewarded(wave) {
    if (state.mode !== 'playing') return;
    weapon.addAmmo('all'); state.medkits = MAX_MEDKITS; state.lives = Math.min(MAX_LIVES, state.lives + 1); if (state.life === 'alive') player.heal(100);
    audio.pickup('life'); hud.feed('Reward: extra life', 0); hud.feed(`Boss of age ${wave}`, 750 * wave);
  }
  const useful = it => it.kind === 'medkit' ? state.medkits < MAX_MEDKITS : it.kind === 'life' ? state.lives < MAX_LIVES : it.kind === 'ammo' && weapon.slots.some(id => id && !weapon.defs[id].ammoless);

  /** Would this weapon on the ground add nothing? Then it stays there for the others. */
  const pointless = it => it.kind === 'weapon' && weapon.has(it.weapon) && (() => { const w = carried().find(q => q.id === it.weapon), d = weapon.defs[it.weapon]; return !!d.ammoless || w.reserve >= d.reserveMax; })();
  function labelOf(n) {
    if (!n) return null;
    if (n.type === 'item' && n.ref.kind === 'weapon' && !weapon.has(n.ref.weapon) && !weapon.slots.includes(null)) return `Swap ${weapon.def.name} for ${weapon.defs[n.ref.weapon]?.name || 'weapon'}`;
    return n.label;
  }
  function useNearest(n) {
    if (!n || (FFA && isStuck())) return;
    if (n.type === 'item') {
      if (n.ref.kind === 'medkit' && state.medkits >= MAX_MEDKITS) hud.feed('You already carry 3 medkits', 0);
      else if (n.ref.kind === 'life' && state.lives >= MAX_LIVES) hud.feed('You already have 3 extra lives', 0);
      else if (pointless(n.ref)) hud.feed(weapon.defs[n.ref.weapon].ammoless ? 'You already have that' : 'Your ammo is already full', 0);
      else session.take(n.ref);
    } else if (n.type === 'flag') { if (session.flag.act(n.act, n.id)) { audio.pickup('locker'); if (n.act === 'trick') stuckTill = state.time + 0.7; } // until the host says so
    } else if (n.type === 'drop' || n.type === 'pack') { if (state.opening < 0) { state.opens = n; state.opening = 0; state.healing = -1; } }
    else if (n.type === 'ted') { session.petTed(); petAt = state.time; } else if (n.type === 'fred') petFred();
    else if (n.type === 'door') session.toggleDoor(n.ref);
    else if (n.type === 'locker') openLocker();
    else if (n.type === 'station') useStation();
    else if (n.type === 'car') session.getIn(n.ref);
    else if (n.type === 'out') { if (Math.abs(ridden?.car.v || 0) > 7) hud.feed('Slow down first', 0); else { session.getOut(); leaveCar(); } }
  }
  function useStation() {
    if (state.time < (state.stationAt || 0)) { hud.feed('The first aid station is still empty', 0); return; }
    if (player.health >= 100) { hud.feed("You're already healthy", 0); return; }
    state.stationAt = state.time + 45; player.heal(100); audio.heal();
  }
  function startMedkit() {
    if (state.healing >= 0 || state.opening >= 0 || state.medkits < 1 || player.health >= 100) return;
    state.healing = 0;
  }

  const readLocker = () => {
    try {
      const a = JSON.parse(store.get('locker', '[]'));
      return Array.isArray(a) ? a.filter(w => w && Object.hasOwn(weapon.defs, w.id)).slice(0, LOCKER_MAX).map(w => weapon.defs[w.id].ammoless ? { id: w.id, mag: null, reserve: null } : { id: w.id, mag: clampInt(w.mag, weapon.defs[w.id].magSize), reserve: clampInt(w.reserve, weapon.defs[w.id].reserveMax) }) : [];
    } catch { return []; }
  };
  const clampInt = (v, max) => Math.max(0, Math.min(max || 999, Math.round(+v) || 0));
  let lockerItems = readLocker();
  const showStored = () => { for (const h of safehouses.list) h.setStored(lockerItems.map(w => w.id)); };
  const saveLocker = () => { store.set('locker', JSON.stringify(lockerItems)); showStored(); };
  showStored();
  const named = w => ({ id: w.id, name: weapon.defs[w.id].name, mag: w.mag, reserve: w.reserve });

  function openLocker() {
    if (state.locker) return;
    state.locker = true;
    input.setEnabled(false); input.unlock();
    audio.pickup('locker');
    drawLocker();
  }
  function drawLocker() {
    hud.showLocker({ stored: lockerItems.map(named), carried: carried().map(named) }, {
      onStore(id) {
        const w = carried().find(q => q.id === id);
        if (!w || carried().length < 2) { hud.feed('Keep at least one weapon on you', 0); return; }
        if (lockerItems.length >= LOCKER_MAX) { hud.feed('The locker is full', 0); return; }
        weapon.remove(id); lockerItems.push(w); saveLocker(); audio.swap(); drawLocker();
      },
      onTake(id) {
        const i = lockerItems.findIndex(q => q.id === id);
        if (i < 0) return;
        if (weapon.has(id)) { hud.feed('You already carry this weapon', 0); return; }
        const before = carried(), [w] = lockerItems.splice(i, 1);
        const old = weapon.give(id, { mag: w.mag, reserve: w.reserve }); // Swaps when all slots are full.
        const back = old && before.find(q => q.id === old);
        if (back) lockerItems.push(back);
        saveLocker(); audio.swap(); drawLocker();
      },
      onClose() { closeLocker(true); },
    });
  }
  function closeLocker(byPlayer) {
    if (!state.locker) return;
    state.locker = false;
    hud.hideLocker();
    if (state.mode === 'playing' && !state.overlay) { input.setEnabled(true); if (byPlayer) takeControl(); }
  }
  /** What the player carries as [{ id, mag, reserve }]. */
  function carried() { return weapon.inventory().slots.filter(Boolean).map(w => ({ id: w.id, mag: w.mag, reserve: w.reserve })); }

  function doorSound(kind, d) {
    audio.door(kind, d.pos);
    if (kind === 'break' && state.mode === 'playing') hud.banner('The door is broken', "They're getting in");
  }

  // ---- flow ----
  function newGame() {
    if (FFA && coop() && session.isHost && !net.peers().length) { netNote = `${STAGE.name} needs one more player.`; return; }
    if (session.isHost && session.phase !== PHASE.play && !session.begin(HILL ? 4 : STAGE.from - 1)) return;
    enterGame();
  }
  // Who is beaten does not start all over: every birthday is kept, with everything carried at that moment.
  let keptIn = 0; // the game that the kept birthday belongs to
  let kept = null; try { kept = JSON.parse(store.get('verjaardag', 'null')); if (!(kept?.age > 1 && kept.age < 200)) kept = null; } catch { /* nothing kept */ }
  function keep() { if (state.waits || state.life !== 'alive') return; const age = session.wave; keptIn = session.g; if (age < 2) { kept = null; store.set('verjaardag', 'null'); return; }
    kept = { age, guns: carried(), lives: Math.max(1, state.lives), medkits: Math.max(1, state.medkits), traps: [...state.traps], kills: state.kills, ted: tedMine(), score: session.score, points: coop() ? session.tally.get(net.myId)?.points || 0 : session.score, code: coop() ? net.code : '' };
    store.set('verjaardag', JSON.stringify(kept)); }
  const keptHere = () => kept && stageOf(kept.age) === STAGE;
  /** Again from the last birthday. False when there is none to go back to. */
  function goOn() {
    if (!kept || (coop() && kept.code !== net.code)) return false;
    if (!keptHere()) { if (coop()) return false; travel(stageOf(kept.age), { ...kept, code: '', first: true }); return true; }
    if (session.isHost && session.phase !== PHASE.play && !session.begin(kept.age - 1, clampInt(kept.score, 1e8), 12)) return false;
    enterGame({ ...kept, again: true }); return true;
  }
  /** Guns, extra lives and medkits for whoever starts further on, or comes from the place before. */
  function equip(guns, lives, medkits) {
    for (const g of guns) if (weapon.defs[g.id] && !weapon.has(g.id) && weapon.slots.includes(null)) weapon.give(g.id, g.mag == null ? {} : { mag: g.mag, reserve: g.reserve });
    state.lives = clampInt(lives, MAX_LIVES); state.medkits = clampInt(medkits, MAX_MEDKITS);
  }
  /** Puts this player in the running game: also used by late joiners. */
  function enterGame(came = null) {
    maker.close();
    setAge(FFA ? STAGE.from : Math.max(1, session.wave + (session.inWave ? 0 : 1)), true);
    const late = !FFA && session.wave >= STAGE.from, waits = HILL ? false : FLAG ? session.flag.stage !== 'hide' : late && session.inWave && !came; // a running wave is not joined: watch until it is over
    endScare(); weapon.reset(); effects.reset(); rockets.reset(); leaveCar(); player.reset(); standApart(); input.reset();
    Object.assign(state, {
      mode: 'playing', life: waits ? 'out' : 'alive', waits, deathTimer: waits ? 9 : 0, overlay: false, wantsIn: false, kills: 0, shots: 0, hits: 0,
      lives: 1, medkits: 1, traps: [...FIRST_TRAPS], healing: -1, opening: -1, opens: null, shieldUntil: state.time + 2, stationAt: 0, waveAt: 0, tedTold: false, fredTold: false, fredAt: 0, fredFrom: session.inWave ? session.wave : session.wave + 1, seenWave: session.wave, seenIn: session.inWave,
    });
    if (state.locker) { state.locker = false; hud.hideLocker(); }
    if (FLAG) flagStart(); if (HILL) hillStart();
    if (waits) player.alive = false;
    local.g = session.g; shotsSeen.clear(); swingsSeen.clear(); watching = null; specOn = false;
    if (weapon.object) weapon.object.visible = !waits;
    hud.hideOverlays(); hud.healProgress(null); hud.spectate(null); hud.setAds(0); hud.setPrompt(null);
    if (came?.again) keptIn = session.g;
    if (came) { equip(came.guns || [], came.lives, came.medkits); state.traps = FIRST_TRAPS.map((n, i) => clampInt(came.traps?.[i], 9)); state.kills = clampInt(came.kills, 9999); session.carry(clampInt(came.points, 1e6), state.kills, came.ted === 2 ? 2 : 0); if (came.ted && session.isHost && !session.ted?.found) session.ted?.join(myself()); came.again ? hud.banner(`Age ${session.wave + (session.inWave ? 0 : 1)} again`, 'Another chance, with everything you had back then') : hud.banner(STAGE.name, `Now age ${session.wave + (session.inWave ? 0 : 1)}`); }
    else if (FFA) { equip(STAGE.kit.map(id => ({ id })), 1, 2); weapon.select(HILL ? 2 : 1); }
    else if (STAGE.kit.length) equip(STAGE.kit.map(id => ({ id })), 2, 2); // who starts here gets what the others found on the way
    if (HILL) hud.banner('King of the Hill', session.hill.stage === 'fight' ? "You're in, follow the arrow to the hill" : coop() ? 'First to 60 points wins' : 'Hold the circle, keep the zombies out');
    else if (FLAG) { if (waits) hud.banner('A round is already in progress', "You'll join when the next one starts"); else hud.banner('Hide your flag', coop() ? 'Nobody can see you right now' : 'Then find the three practice flags'); }
    else if (came) { /* said above */ }
    else if (session.wave < STAGE.from) hud.banner('Get ready', coop() ? 'Stick together' : 'They heard you');
    else if (waits) hud.banner(`The others are ${session.wave}`, "You'll join on their next birthday");
    else hud.banner(`Age ${session.wave + 1}`, "You're in");
    input.setEnabled(true);
    audio.ambience(true);
  }

  async function takeControl() {
    audio.unlock();
    if (input.isTouch) return;
    try { await input.lock(); } catch { /* the input module steers with the cursor */ }
  }

  function pause() {
    if (state.mode !== 'playing' || state.overlay || state.locker) return;
    input.setEnabled(false); input.reset(); input.unlock();
    if (coop()) state.overlay = true; // The world does not wait for one player.
    else { state.mode = 'paused'; audio.ambience(false); }
    hud.showPause();
  }

  function resume() {
    if (state.mode === 'paused') state.mode = 'playing';
    else if (!state.overlay) return;
    state.overlay = false;
    takeControl();
    input.reset(); input.setEnabled(true);
    audio.ambience(true);
    hud.hideOverlays();
  }

  function toMenu(message) {
    watching = null; specOn = false; endScare();
    state.mode = 'menu'; state.life = 'alive'; state.overlay = false; state.wantsIn = false; local.g = 0;
    closeLocker();
    input.setEnabled(false); input.reset(); input.unlock();
    audio.ambience(false); hud.spectate(null); hud.setPrompt(null); hud.healProgress(null);
    if (weapon.object) weapon.object.visible = true;
    leaveCar(); player.reset(); weapon.reset();
    hud.showMenu(FFA ? 0 : state.best, FFA ? 0 : kept?.age);
    netNote = message || '';
  }

  function finish() {
    state.mode = 'dead'; state.overlay = false; local.g = 0;
    closeLocker();
    input.setEnabled(false); input.reset(); input.unlock();
    audio.gameOver(); audio.ambience(false);
    hud.spectate(null); hud.setPrompt(null); hud.healProgress(null);
    const ranks = session.ranking(), own = coop() ? ranks.find(r => r.me)?.points || 0 : session.score;
    if (own > state.best && !FFA) { state.best = own; store.set('best', state.best); }
    hud.showGameOver({
      score: own, total: session.score, ranks: coop() && ranks.length > 1 ? ranks : null, wave: session.wave, kills: state.kills, best: state.best, accuracy: state.shots ? state.hits / state.shots : 0,
      again: keptHere() && (!coop() || kept.code === net.code) ? kept.age : 0,
    });
  }

  /** The big button in the menu and on the game over screen. */
  function play(fresh = true) {
    if (coop() && !session.isHost && session.phase !== PHASE.play) {
      audio.unlock(); state.wantsIn = true;
      return;
    }
    takeControl(); if (fresh === true || !goOn()) newGame();
  }
  hud.onStart(() => play());
  hud.onContinue(() => play(false));
  hud.onRestart(() => {
    if (state.mode === 'paused') session.stop(); // "Opnieuw beginnen" from the pause menu.
    else if (state.overlay) { resume(); return; }
    play();
  });
  hud.onResume(resume);

  // ---- room ----
  let netNote = '', lastCode = '', shownNet = '', leaving = false;
  async function openRoom(fn, failed) {
    if (state.mode === 'playing' || state.mode === 'paused') toMenu();
    netNote = ''; session.stop();
    try {
      if (await fn()) { shotsSeen.clear(); swingsSeen.clear(); if (state.mode === 'dead') toMenu(); return; }
      if (net.found) { netNote = net.message; setTimeout(() => travel(net.found, { join: true, code: net.code || lastCode }), 900); return; }
      netNote = net.message || failed;
    } catch (e) { netNote = net.message || failed; }
  }
  hud.onCreate(() => openRoom(() => net.create(), "Couldn't create a room. Try again in a moment."));
  hud.onJoin((code, direct) => { // direct: through an invitation link, straight into the game as soon as it runs
    if (direct) audio.unlock(); lastCode = String(code || '').toUpperCase();
    openRoom(async () => { const ok = await net.join(code); if (ok && direct) state.wantsIn = true; return ok; }, "This room wasn't found or is full.");
  });
  hud.onLeave(() => leaveRoom());
  function leaveRoom(message) {
    if (leaving) return; leaving = true;
    net.leave(); avatars.reset(); shotsSeen.clear(); swingsSeen.clear(); session.stop(); toMenu(message);
    leaving = false;
  }
  let wasJoined = false;
  net.onStatus(st => {
    if (wasJoined && st !== 'joined') { // Dropped, or left by choice. The session simply goes on without the others.
      wasJoined = false; avatars.reset(); shotsSeen.clear(); swingsSeen.clear();
      if (!leaving && state.mode === 'playing') { if (state.life === 'out') { session.stop(); toMenu('The connection was lost.'); } else if (FFA) { session.stop(); toMenu('The connection was lost.'); } else hud.banner('Connection lost', "You're playing on solo"); }
    } else if (st === 'joined') wasJoined = true;
  });
  net.onPeerLeft(id => { avatars.remove(id); shotsSeen.delete(id); swingsSeen.delete(id); });
  hud.onName(() => net.setName(hud.name()));
  net.setName(hud.name());
  function hostChanged(mine) { if (mine && coop() && state.mode === 'playing') hud.feed("You're the host now", 0); }

  function showNet() {
    const list = net.peers().map(p => ({ name: p.name, color: p.color }));
    if (coop()) list.unshift({ name: hud.name(), color: net.color });
    const msg = netNote || net.message || '', running = coop() && session.phase === PHASE.play;
    // Whoever is in the room when the host starts goes in as well; those who arrive later press the button.
    if (coop() && !session.isHost && net.world && !running && state.mode !== 'playing') state.wantsIn = true;
    const key = JSON.stringify([net.status, net.code, list, session.isHost, msg, running]);
    if (key === shownNet) return;
    shownNet = key;
    hud.setNet({ mode: net.mode, status: net.status, code: net.code, peers: list, isHost: session.isHost, message: msg, running });
  }

  hud.onMute(b => audio.setMuted(typeof b === 'boolean' ? b : !audio.muted));
  hud.onSensitivity(v => { input.setSensitivity(v); store.set('sens', v); });
  hud.onQuality(tier => {
    store.set('quality', tier);
    quality.tier = tier; // Geometry density follows on the next load; resolution and effects change now.
    post.setTier(tier);
    const size = qualityFor(tier, isTouch, renderer).shadowSize;
    if (world.sun?.shadow && world.sun.shadow.mapSize.x !== size) {
      world.sun.shadow.mapSize.set(size, size);
      world.sun.shadow.map?.dispose();
      world.sun.shadow.map = null;
    }
    adapt.reset();
  });
  input.onLockLost(pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); if (coop()) net.handover(); } });
  window.addEventListener('blur', () => { if (!manual && !coop()) pause(); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; pause(); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; });

  // ---- simulation ----
  const cmd = { x: 0, y: 0, sprint: false, crouch: false, ads: false, jump: false, factor: 1 };
  const wpn = { ads: false, sprint: false, speed01: 0, grounded: true, crouch: false, trigger: false, lookDX: 0, lookDY: 0, time: 0 };
  const maker = createFaceMaker({ from: STAGE.from }), faceAt = new THREE.Vector3(); let faceK = 0;
  const me = { p: [0, 0, 0], r: [0, 0], v: [0, 0] };
  const shotsSeen = new Map(), swingsSeen = new Map(), avatarArgs = {}, team = [];
  let onTarget = false, sprintBlock = 0, nextRocket = 0, sendIn = 0, slowTick = 0, target = null;

  function setFov(aim) {
    const f = THREE.MathUtils.lerp(baseFov, baseFov * (weapon.def.adsFov || 1), aim);
    if (Math.abs(f - camera.fov) > 1e-3) { camera.fov = f; camera.updateProjectionMatrix(); }
  }

  function step(dt) {
    dt = Math.min(dt, 0.05);
    state.time += dt;
    const t = state.time;
    net.update(dt);

    if (state.mode !== 'paused') for (const c of session.cars) if (!(session.ride?.car === c && session.ride.seat === 0 && state.mode === 'playing')) cars.follow(c, dt, session.reported(c));
    if (state.mode === 'playing') { stepPlayer(dt, t); if (world.tune) audio.waltz(dt, tuneAt); }
    else if (state.mode === 'menu') stepMenu(dt, t);

    local.alive = player.alive && state.life === 'alive'; local.wait = state.mode === 'playing' && state.waits; local.ff = state.ff; local.lives = state.lives; local.name = me.n = hud.name() || (coop() ? `Player ${net.seat + 1}` : 'Player'); local.climb = !!player.ladder;
    const house = state.mode === 'playing' ? safehouses.inside(player.pos) : null;
    local.safe = !!house && !!house.door && !house.door.open && house.door.hp > 0;
    if (state.mode !== 'paused') session.update(dt, t);
    if (state.mode === 'playing') followSession(dt);
    else if (state.wantsIn && session.phase === PHASE.play) { const t = journey, k = !FFA && !t && kept && kept.code === net.code && kept.age === session.wave + 1 && !session.inWave && kept.age > STAGE.from ? { ...kept, again: true } : null; journey = null; enterGame(t || k); if (t) pause(); }

    if (state.mode === 'playing' && carsAsked < 2) { const n = session.wave >= 3 || session.cars.some(c => c.kind !== 'tomos') ? 2 : session.wave >= 1 || session.cars.length ? 1 : 0; if (n > carsAsked) { carsAsked = n; cars.preload(n > 1 ? KINDS : ['tomos']); } }
    if (state.mode !== 'paused') cars.update(dt, t, session.cars, ridden?.car.n, state.mode === 'menu');
    if (coop()) { sendMe(dt); stepMates(dt); } stepSelf(); if (coop() || avatars.has('me')) avatars.update(dt);
    if (state.mode !== 'paused') { airdrop.update(dt, t, session.drop, session.hadDrop()); packdrop.update(dt, t, session.pack, false); mount.heat = Math.max(0, mount.heat - dt * MOUNTS.turret.cool); if (mount.heat < 0.3) mount.hot = false; }
    if (state.mode !== 'paused') traps.update(dt, unseen() ? session.traps.filter(q => q.by === (coop() ? net.myId : 'me')) : session.traps, state.mode === 'menu'); if (FLAG) showFlags(t); if (HILL) showHill(t); if (tedView && state.mode !== 'paused') tedView.update(dt, session.phase === PHASE.lobby ? null : session.ted, player.eye, state.mode === 'menu', !session.isHost); if (fredView && state.mode !== 'paused') fredView.update(dt, session.phase === PHASE.lobby ? null : session.fred, player.eye, state.mode === 'menu');
    if (state.mode === 'playing') { stepScare(dt); stepDread(dt); } else endScare();
    safehouses.update(dt, camera); items.update(dt, t);
    if ((slowTick -= dt) <= 0) { slowTick = 0.2; showNet(); if (state.mode === 'playing') showStatus(); }
    world.update(dt, t, camera); t0 = t; stepGrow(dt); party.update(dt);
    audio.spin(state.mode === 'playing' && player.alive ? weapon.spin : 0);
    if (state.mode !== 'paused') rockets.update(dt);
    effects.update(dt);
    audio.setListener(camera);
  }

  // ---- in a car ----
  let carsAsked = 0, ridden = null, orbit = 0, orbitT = 0, camYaw = 0, hintT = 0; const at = new THREE.Vector3(), back = new THREE.Vector3(), chase = new THREE.Vector3(), bumped = new Map();
  function enterCar(q) {
    const first = !ridden; ridden = { car: q.car, seat: q.seat }; orbit = 0; camYaw = q.car.yaw; hintT = 5; world.ownCar = cars.local(q.car).mover; state.healing = state.opening = -1; hud.healProgress(null);
    if (first) player.yaw = q.car.yaw; player.pitch = q.seat ? player.pitch : mountOf(q.car, 0) ? -0.02 : -0.12; chase.set(0, 0, 0); audio.door('close', player.pos);
    const w = CARS[q.car.kind].words; outTarget.label = w ? w[2] : 'Get out'; wheelTarget.label = w ? w[3] : 'Take the wheel';
    if (!q.seat) hud.banner('', input.isTouch ? 'Thumb forward is gas, jump is the handbrake' : 'WASD: drive. Space: handbrake. E: ' + outTarget.label.toLowerCase());
    else hud.banner('', mountOf(q.car, q.seat) ? "You're on the turret" : 'You shoot, the driver drives');
  }
  function leaveCar() { // also after dying, or when the car is gone
    if (!ridden) return; const c = ridden.car; ridden = null; world.ownCar = null; hud.setCar(null);
    if (session.cars.includes(c) && landed(c)) { cars.exit(c, player.pos); audio.door('open', player.pos); }
    player.velocity.set(0, 0, 0); player.pitch = Math.max(-0.4, Math.min(0.4, player.pitch)); if (weapon.object) weapon.object.visible = player.alive; player.applyCamera(0);
  }
  /** The nearest car with a free seat within reach. */
  function carNear() {
    for (const c of session.cars) if (landed(c) && Math.abs(player.pos.y - c.y) < 1.4 && touches(c, player.pos.x, player.pos.z, 1.1) && c.seats.includes('')) { carTarget.ref = c; const w = CARS[c.kind].words; carTarget.label = w ? w[c.seats[0] ? 1 : 0] : c.seats[0] ? `Ride in the ${CARS[c.kind].name}` : `Get in: ${CARS[c.kind].title}`; return carTarget; }
    return null;
  }
  const carTarget = { type: 'car', ref: null, label: '' }, outTarget = { type: 'out', ref: null, label: 'Get out' }, wheelTarget = { type: 'car', ref: null, label: 'Take the wheel' };
  /** The parts from the package are on the car. */
  function upgraded(c) {
    if (state.mode !== 'playing') return; const U = CARS[c.kind].up; end.set(c.x, c.y + 0.8, c.z); effects.burst(end, 0.8); audio.crash(end, 0.25); audio.pickup('life');
    hud.banner(U.title, U.boost ? (input.isTouch ? 'Hold the flame button to boost' : 'Shift or click: boost') : c.kind === 'pickup' ? 'Whoever rides in the back controls it, solo the driver can shoot too' : 'Run them over and click to fire a rocket'); if (ridden?.car === c && ridden.seat === 0 && U.mount) player.pitch = -0.02;
  }
  const pivot = new THREE.Vector3(), aimed = new THREE.Vector3();
  /** The gun on the car: it points at whatever is in the middle of the picture. ahead: how far the own car is in front of the camera. */
  function stepMount(t, live, c, def, ahead) {
    camera.getWorldDirection(fwd); origin.copy(camera.position).addScaledVector(fwd, ahead); right.setFromMatrixColumn(camera.matrixWorld, 0); upv.setFromMatrixColumn(camera.matrixWorld, 1);
    const w = world.raycast(origin, fwd, def.range, worldHit), far = w ? w.distance : def.range, e = rayBody(origin, fwd, far), d = Math.max(4, Math.min(e ? e.distance : far, 120)); aimed.copy(origin).addScaledVector(fwd, d).sub(cars.pivot(c, pivot)).normalize(); if (aimed.dot(fwd) < 0.5) aimed.copy(fwd);
    mount.aim.yaw = Math.atan2(-aimed.x, -aimed.z); mount.aim.pitch = THREE.MathUtils.clamp(Math.asin(aimed.y), -0.6, 1.2);
    if (!live || !input.fire || t < mount.next || mount.hot || state.healing >= 0) return; mount.next = t + def.interval; state.shots++; state.fired++; orbitT = 1.6;
    cars.muzzle(c, aimed, muzzle); audio.shot(def.id); if (!def.blast) effects.enemyFlash(muzzle, aimed);
    if (def.blast) { dir.copy(aimed); rockets.launch(muzzle, dir, muzzle, def); effects.backblast(muzzle, dir); shake = Math.max(shake, 0.35); }
    else { mount.heat += def.heat; if (mount.heat >= 1) { mount.hot = true; audio.dry(); } bullets(def, def.spread * (1 + mount.heat)); shake = Math.max(shake, 0.1); }
    cars.fired(c);
  }
  /** What the dashboard says about the gun or the bottles. */
  const armOf = (def, t) => def ? { gun: true, label: def.blast ? (t < mount.next ? 'Loading rocket' : 'Rocket ready') : mount.hot ? 'Overheated' : 'Turret', level: def.blast ? 1 - Math.max(0, mount.next - t) / def.interval : 1 - Math.min(1, mount.heat), warn: !def.blast && mount.hot } : null;

  /** Whoever stands in the way: the host does the damage, the driver feels the blow. */
  function bumpInto(c, t) {
    if (Math.abs(c.v) < 2.5) return;
    for (const z of zombies.list) {
      if (!z.alive || Math.abs(z.pos.y - c.y) > 1.6 || (bumped.get(z.id) || -9) > t || !touches(c, z.pos.x, z.pos.z, 0.35 * (z.girth || 1) + 0.25)) continue;
      bumped.set(z.id, t + 0.5); end.set(z.pos.x, z.pos.y + 1, z.pos.z); effects.puff(end); effects.puff(end); const k = Math.min(1, Math.abs(c.v) / 18); audio.bump(end, k); shake = Math.max(shake, 0.1 + 0.3 * k * (z.type === 'boss' ? 2 : 1));
      cars.slow(c, (c.up && CARS[c.kind].up.nose && c.v > 0 ? (z.type === 'boss' ? 0.5 : 0.985) : z.type === 'boss' ? 0.15 : z.type === 'brute' ? 0.7 : 0.95) * (CARS[c.kind].two ? 0.9 : 1));
    }
    if (bumped.size > 60) bumped.clear();
  }
  function chaseCamera(c, dt) {
    const K = CARS[c.kind], armed = mountOf(c, 0); if ((orbitT -= dt) <= 0 && Math.abs(c.v) > 2) orbit *= Math.exp(-2.5 * dt); camYaw += Math.atan2(Math.sin(c.yaw - camYaw), Math.cos(c.yaw - camYaw)) * (1 - Math.exp(-7 * dt));
    const yaw = camYaw + orbit, pitch = Math.min(0.35, player.pitch), cp = Math.cos(pitch); at.set(c.x, c.y + (armed ? K.up.at[1] + 0.35 : 1.5), c.z); back.set(Math.sin(yaw) * cp, -Math.sin(pitch) + 0.2, Math.cos(yaw) * cp).normalize();
    const far = K.eye[0] + Math.min(1.2, Math.abs(c.v) * 0.045), w = world.raycast(at, back, far + 0.3, worldHit), d = w ? Math.max(1.2, w.distance - 0.3) : far; chase.x = d < chase.x || !chase.x ? d : chase.x + (d - chase.x) * (1 - Math.exp(-5 * dt));
    camera.position.copy(at).addScaledVector(back, chase.x); camera.position.y = Math.max(camera.position.y, world.heightAt(camera.position.x, camera.position.z) + 0.35);
    camera.rotation.set(pitch - 0.1, yaw, -c.steer * Math.min(1, Math.abs(c.v) / 15) * 0.06); const f = baseFov * (1 + 0.16 * Math.min(1, Math.abs(c.v) / 30)); if (Math.abs(f - camera.fov) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); }
    if (shake > 0.002) { shake *= Math.exp(-5 * dt); camera.rotation.z += Math.sin(state.time * 47) * 0.03 * shake; camera.rotation.x += Math.sin(state.time * 61) * 0.022 * shake; } camera.updateMatrixWorld(true);
  }
  /** Behind the wheel: this replaces everything else in stepPlayer. */
  function stepDriver(dt, t, live, look, use, med) {
    const c = ridden.car, K = CARS[c.kind]; orbit = THREE.MathUtils.clamp(orbit + (live ? look.dx : 0), -3.1, 3.1); player.pitch = THREE.MathUtils.clamp(player.pitch + (live ? look.dy : 0), -0.9, 0.3); if (look.dx || look.dy) orbitT = 1.6;
    const gun = mountOf(c, 0), jet = c.up && K.up.boost; if (jet) { const want = live && c.hp > 0 && (input.boost || input.fire); boost.on = want && boost.left > (boost.on ? 0 : 0.12); boost.left = Math.max(0, Math.min(1, boost.left + dt * (boost.on ? -1 / 2.8 : 1 / 6))); if (boost.on && t > (boost.heard || 0)) { boost.heard = t + 0.28; audio.jet(); shake = Math.max(shake, 0.12); } } else boost.on = false;
    cars.drive(c, dt, live ? input.move.y : 0, live ? input.move.x : 0, live && input.hold, boost.on); bumpInto(c, t);
    place(c, K.seats[0], at); player.yaw = c.yaw + orbit; player.velocity.set(-Math.sin(c.yaw) * c.v, 0, -Math.cos(c.yaw) * c.v); player.sit(dt, at);
    if (live && med) startMedkit(); if (state.healing >= 0) { state.healing += dt; if (state.healing >= MEDKIT_TIME) { state.healing = -1; state.medkits--; player.heal(MEDKIT_HEAL); audio.heal(); hud.healProgress(null); } else hud.healProgress(state.healing / MEDKIT_TIME); }
    chaseCamera(c, dt); if (weapon.object) weapon.object.visible = false; if (gun) { stepMount(t, live, c, gun, 0.3); hud.setSpread(6); hud.setAds(0); }
    target = outTarget; hud.setPrompt(input.isTouch || (hintT -= dt) > 0 || Math.abs(c.v) < 2 ? outTarget.label : null); hud.setHealth(Math.ceil(player.health)); hud.setCompass(player.yaw); mark();
    hud.setCar({ kmh: Math.abs(c.v) * 3.6, hp: c.hp, driver: true, name: K.title, arm: jet ? { boost: true, label: 'Boost', level: boost.left, warn: boost.left < 0.12 } : armOf(gun, t) }); if (live && use) useNearest(outTarget);
  }
  /** The arrow to the airdrop, or to a car nobody has touched yet. */
  function mark() {
    if (FLAG) { markFlag(); return; } if (HILL) { markHill(); return; }
    let q = null, bd = 1e9; const see = (x, z) => { const d = Math.hypot(x - player.pos.x, z - player.pos.z); if (d < bd) { bd = d; q = { x, z }; } };
    for (const c of session.cars) if (!c.used) see(c.sx, c.sz); if (session.drop && !session.hadDrop()) see(session.drop.x, session.drop.z); if (session.pack) see(session.pack.x, session.pack.z); if ((!q || state.time % 12 < 6) && session.ted?.on && !session.ted.found && (session.wave > 1 || Math.hypot(session.ted.x - player.pos.x, session.ted.z - player.pos.z) < 14)) { bd = 1e9; see(session.ted.x, session.ted.z); } if (!q && session.fred?.on && fredOwes() && Math.hypot(session.fred.x - player.pos.x, session.fred.z - player.pos.z) < 35) see(session.fred.x, session.fred.z); if (!q) { hud.setMark(null); return; }
    const x = q.x - player.pos.x, z = q.z - player.pos.z, a = Math.atan2(x, -z) + player.yaw; hud.setMark(Math.atan2(Math.sin(a), Math.cos(a)), Math.hypot(x, z));
  }

  function stepPlayer(dt, t) {
    input.update(dt); if (input.consume('friendly')) toggleFriendly(); const q = player.alive ? session.ride : null; if (q && (!ridden || ridden.car !== q.car || ridden.seat !== q.seat)) enterCar(q); else if (!q && ridden) leaveCar();
    const live = player.alive && !state.overlay && !state.locker && !scare;
    const zoom = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
    const look = input.consumeLook();
    if (ridden && ridden.seat === 0) {
      if (input.consume('pause')) { pause(); if (state.mode !== 'playing') return; }
      const use = input.consume('use'), med = input.consume('medkit'); for (const n of ['fake', 'bear', 'spike', 'reload', 'jump', 'melee', 'heavy', 'next', 'prev', ...SLOTS]) input.consume(n);
      wpn.ads = wpn.sprint = wpn.trigger = false; wpn.speed01 = wpn.lookDX = wpn.lookDY = 0; wpn.time = t; weapon.update(dt, wpn); stepDriver(dt, t, live, look, use, med); return;
    }
    let k = zoom;
    if (input.isTouch && onTarget) k *= 0.55; // Light aim help for thumbs.
    const dYaw = live ? look.dx * k : 0, dPitch = live ? look.dy * k : 0;
    player.yaw += dYaw;
    player.pitch = THREE.MathUtils.clamp(player.pitch + dPitch, -1.45, 1.45);

    if (input.consume('pause')) { pause(); if (state.mode !== 'playing') return; }
    const use = input.consume('use'), med = input.consume('medkit'), rel = input.consume('reload'), jump = input.consume('jump'), bear = input.consume('bear'), spike = input.consume('spike'), fake = input.consume('fake');
    const gun = ridden ? mountOf(ridden.car, ridden.seat) : null; // standing at the turret
    const melee = input.consume('melee'), heavy = input.consume('heavy');
    const next = input.consume('next'), prev = input.consume('prev');
    let slot = -1;
    for (let i = 0; i < 3; i++) if (input.consume(SLOTS[i])) slot = i;
    if (live) {
      if (rel) reloadUntil = t + 1.5; // Asked during a bolt or pump stroke: follows right after it.
      if (t < reloadUntil && startReload()) reloadUntil = 0;
      if (nextRocket && t > nextRocket) { nextRocket = 0; if (weapon.def.blast && !weapon.mag) reloadUntil = t + 0.5; } // the RPG loads itself again
      if (med) startMedkit(); if (bear) putTrap(0); if (spike) putTrap(1); if (fake && FLAG) putFake();
      let swapped = false;
      if (gun) { /* both hands on the grips */ } else if (slot >= 0) swapped = weapon.slots[slot] && weapon.slots[slot] !== weapon.current && weapon.select(slot);
      else if (next || prev) swapped = weapon.next(next ? 1 : -1);
      if (swapped) { audio.swap(); trigger = false; reloadUntil = 0; wantMelee = null; }
      const axe = weapon.def.melee;
      if (axe) input.dropAds(); // That button swings; nothing to aim along.
      if (state.healing < 0 && !gun) {
        if (melee) askMelee(axe ? 'light' : 'stab', t);
        if (heavy && axe) askMelee('heavy', t);
        if (axe && input.fire && !wantMelee) askMelee('light', t);
        tryMelee(t);
      }
    }
    const healing = state.healing >= 0;
    const held = FFA && isStuck(); cmd.x = live && !held ? input.move.x : 0; cmd.y = live && !held ? input.move.y : 0;
    cmd.jump = live && jump && !held; if (held && !ridden) player.velocity.x = player.velocity.z = 0; cmd.crouch = live && !!input.crouch;
    cmd.ads = live && !gun && !!input.ads && !weapon.def.melee && !weapon.attacking && !weapon.reloading && !weapon.swapping && !healing;
    cmd.factor = weapon.def.moveFactor || 1;
    const pull = live && !gun && !!input.fire && !weapon.def.melee, firing = pull && !healing && (weapon.def.auto || !trigger);
    if (!pull) trigger = false;
    sprintBlock = firing || weapon.attacking ? 0.25 : sprintBlock - dt;
    cmd.sprint = live && !!input.sprint && sprintBlock <= 0 && !weapon.reloading && !healing;
    if (ridden) { // standing in the back, or up through the roof: the car carries the player along
      const c = ridden.car, turned = c.yaw - camYaw; camYaw = c.yaw; if (Math.abs(turned) < 1) player.yaw += turned; cmd.sprint = false;
      sitAt(c, ridden.seat, at, player.yaw); player.velocity.set(-Math.sin(c.yaw) * c.v, 0, -Math.cos(c.yaw) * c.v); player.sit(dt, at); hud.setCar({ kmh: Math.abs(c.v) * 3.6, hp: c.hp, driver: false, name: CARS[c.kind].title, arm: armOf(gun, t) });
    } else { player.update(dt, cmd); makeRoom(dt); }

    if (firing && !weapon.swapping && !weapon.attacking) {
      if (weapon.mag > 0) { if (weapon.tryFire(t)) { trigger = true; shoot(); if (weapon.def.blast) nextRocket = t + 0.45; } }
      else if (!weapon.reloading) {
        if (weapon.reserve > 0) startReload();
        else if (t - (state.lastDry || 0) > 0.35) { state.lastDry = t; audio.dry(); trigger = true; }
      }
    }
    if (healing && live) {
      state.healing += dt;
      if (state.healing >= MEDKIT_TIME) { state.healing = -1; state.medkits--; player.heal(MEDKIT_HEAL); audio.heal(); hud.healProgress(null); }
      else hud.healProgress(state.healing / MEDKIT_TIME);
    }
    wpn.ads = cmd.ads; wpn.sprint = player.sprint; wpn.speed01 = player.speed01; wpn.grounded = player.grounded;
    wpn.trigger = firing; wpn.crouch = cmd.crouch; wpn.lookDX = dYaw; wpn.lookDY = dPitch; wpn.time = t;
    weapon.update(dt, wpn);
    if (live) {
      player.yaw += weapon.recoil.yaw;
      player.pitch = THREE.MathUtils.clamp(player.pitch + weapon.recoil.pitch, -1.45, 1.45);
    }
    setFov(player.alive ? weapon.aim : 0);
    player.applyCamera(0);
    if (shake > 0.002) { shake *= Math.exp(-5 * dt); camera.rotation.z += Math.sin(t * 47) * 0.03 * shake; camera.rotation.x += Math.sin(t * 61) * 0.022 * shake; camera.updateMatrixWorld(true); }
    if (weapon.object) weapon.object.visible = player.alive && !gun; if (gun) stepMount(t, live, ridden.car, gun, 0.9);

    // What can be used from here; supplies on the ground are picked up by walking over them.
    if (live) {
      camera.getWorldDirection(dir);
      target = items.nearest(player.eye, dir);
      const d = session.drop, off = d && d.t >= DROP.land && !session.hadDrop() ? Math.hypot(d.x - player.pos.x, d.z - player.pos.z) : 99, by = off < 2.6 && Math.abs(player.pos.y + 0.6 - airdrop.pos.y) < 2;
      const u = session.pack, crate = u && u.t >= DROP.land && Math.hypot(u.x - player.pos.x, u.z - player.pos.z) < 2.6 && Math.abs(player.pos.y + 0.6 - packdrop.pos.y) < 2 ? packTarget : by ? dropTarget : null;
      if (crate && !ridden && (!target || target.type !== 'item')) target = crate; else if (!target || target.type !== 'item' || ridden) target = (ridden ? null : carNear()) || target;
      if (ridden) { target = ridden.car.seats[0] ? outTarget : wheelTarget; wheelTarget.ref = ridden.car; }
      if (FLAG) target = flagTarget(target); if (HILL && target && (target.type === 'locker' || (target.type === 'item' && target.ref.kind === 'life'))) target = null;
      if (!target && !FFA && !ridden) target = fredNear() || tedNear();
      if (state.opening >= 0) {
        if (!crate || crate !== state.opens) { state.opening = -1; hud.healProgress(null); }
        else if ((state.opening += dt) >= 1) { state.opening = -1; hud.healProgress(null); if (crate === packTarget) session.openPack(); else session.openDrop(); }
        else hud.healProgress(state.opening, crate.label);
      }
      hud.setPrompt(ridden && !input.isTouch && (hintT -= dt) < 0 && Math.abs(ridden.car.v) > 2 ? null : labelOf(target), target?.type === 'item' ? target.ref.tier : null);
      if (use) useNearest(target);
      if (!ridden) for (const it of items.list) {
        if (it.active && it.kind !== 'weapon' && Math.abs(it.pos.y - player.pos.y) < 1.8 && Math.hypot(it.pos.x - player.pos.x, it.pos.z - player.pos.z) < 1.1 && useful(it)) session.take(it);
      }
      if (input.isTouch) {
        const e = zombies.raycast(player.eye, dir, 120);
        onTarget = !!e && world.lineOfSight(player.eye, e.point);
      }
    } else { target = null; hud.setPrompt(null); if (state.opening >= 0) { state.opening = -1; hud.healProgress(null); } }

    hud.setAmmo(weapon.mag, weapon.reserve, weapon.reloading, weapon.def.magSize);
    if (input.isTouch) hud.setMelee(!weapon.def.melee && !!weapon.def.attacks?.stab, !!weapon.def.melee);
    hud.setHealth(watching ? watching.health : Math.ceil(player.health));
    hud.setSpread(gun ? 5 : weapon.spread() / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * viewH / 2);
    hud.setAds(player.alive ? (gun ? 0 : weapon.aim) : 1);
    hud.setCompass(player.yaw);
    mark();
  }
  // Ted: whoever finds him makes a friend, later on he likes to be petted in between
  const tedTarget = { type: 'ted', ref: null, label: '' }; let petAt = -9;
  const tedMine = () => (session.ted?.found ? (session.ted.owner === myself() ? 2 : 1) : 0);
  function tedNear() {
    const T = session.ted; if (!T?.on || state.time - petAt < 2.5 || !T.near(player.pos)) return null; const x = T.x - player.eye.x, z = T.z - player.eye.z; if (T.found && (T.foe || dir.x * x + dir.z * z < 0.35 * Math.hypot(x, z))) return null;
    tedTarget.label = T.found ? 'Pet Ted' : 'Make friends with the dog'; return tedTarget;
  }
  function tedFound(mine, name) { if (state.mode !== 'playing') return; if (kept && keptIn === session.g) { kept.ted = mine ? 2 : 1; store.set('verjaardag', JSON.stringify(kept)); } audio.pickup('life'); hud.banner(mine ? 'You found Ted!' : `${name === 'Player' ? 'Your friend' : name} found Ted!`, 'He bites zombies and nothing can hurt him'); }
  // Fred: whoever pets him gets an extra life, one a round for every player
  const fredTarget = { type: 'fred', ref: null, label: '' }; let strokeAt = -9;
  const fredRound = () => Math.max(session.wave, state.fredFrom || 0), fredOwes = () => state.fredAt !== fredRound() && state.lives < MAX_LIVES;
  function fredNear() {
    const F = session.fred; if (!F?.on || state.time - strokeAt < 2.6 || !fredView.near(player.pos)) return null; const x = fredView.pos.x - player.eye.x, z = fredView.pos.z - player.eye.z; if (dir.x * x + dir.z * z < 0.3 * Math.hypot(x, z)) return null;
    fredTarget.label = fredOwes() ? 'Pet Fred for an extra life' : 'Pet Fred'; return fredTarget;
  }
  function petFred() {
    strokeAt = state.time; session.petFred(); const again = state.fredAt === fredRound();
    if (fredOwes()) { state.fredAt = fredRound(); state.lives++; audio.pickup('life'); hud.banner('Fred likes you!', 'You got an extra life'); } else hud.feed(again ? 'Fred: one extra life a round' : 'You already have 3 extra lives', 0);
  }
  const dropTarget = { type: 'drop', ref: null, label: 'Open airdrop' }, packTarget = { type: 'pack', ref: null, label: 'Open upgrade' }, bars = [];
  let reloadUntil = 0;
  const SLOTS = ['slot1', 'slot2', 'slot3'];
  let trigger = false; // Holds back semi-automatic weapons until the button is released.

  /** The wave is over: everybody turns a year older, eats cake and grows. */
  function birthday(age) {
    const boss = isBossWave(age - 1); party.start(player.alive ? player.pos : watching ? chest.set(watching.x, watching.y, watching.z) : player.pos); audio.party();
    if (state.life === 'alive') player.heal(100);
    hud.banner(`Hooray, you're ${age}!`, boss ? 'Boss defeated, cake and an extra life' : NEW[age] || 'Another year older'); hud.feed(boss ? 'Cake: everything refilled' : "Cake: you're healthy again", 0);
  }
  // ---- from one place to the next ----
  let leavingFor = null, leaveAt = 0, ferry = null, journey = trip;
  function go(S) {
    const age = session.wave + 1;
    travel(S, { ...ferry, age, code: coop() ? net.code : '', guns: carried(), lives: Math.max(state.lives, 1), medkits: state.medkits, traps: state.traps, kills: state.kills, ted: tedMine() });
  }
  /** After loading: go on where the place before stopped. */
  async function arrive() {
    // t.join: the page has just loaded, so the first try may come too soon
    let t = journey; if (!t) return; if (t.join) { journey = null; for (let i = 0; i < 4 && state.mode === 'menu'; i++) { if (await net.join(t.code, true)) { state.wantsIn = true; return; } if (net.status === 'unavailable') return; await new Promise(r => setTimeout(r, 900)); } return; } const from = Math.max(STAGE.from, clampInt(t.age, 99)) - 1, score = clampInt(t.score, 1e8);
    if (t.code && /^[A-Z]{4}$/.test(t.code)) {
      netNote = 'The others are on their way…'; if (await net.gather(t.code, t.first, clampInt(t.seat, 9)) && !net.isHost) { state.wantsIn = true; return; }
    }
    if (state.mode !== 'menu') return; journey = null; if (!session.begin(from, score, coop() ? 26 : 12)) return;
    enterGame(t); pause();
  }
  /** Reacts to what the rules (or the host) decided this step. */
  function followSession(dt) {
    if (session.phase === PHASE.play && session.g === local.g) { const age = FFA ? STAGE.from : Math.max(1, session.wave + (session.inWave ? 0 : 1)); if (age !== grow.age) setAge(age, Math.abs(age - grow.age) > 1); }
    world.alarm = session.inWave && (isBossWave(session.wave) || state.time - (state.waveAt || -99) < 14);
    if (session.phase === PHASE.over && local.g === session.g) { if ((state.deathTimer += dt) > 1.6) finish(); return; }
    if (session.phase !== PHASE.play || session.g !== local.g) { // The host started over without us, or stopped.
      if (session.phase === PHASE.play) { const t = journey, k = !FFA && !t && kept && kept.code === net.code && kept.age === session.wave + 1 && !session.inWave && kept.age > STAGE.from ? { ...kept, again: true } : null; journey = null; enterGame(t || k); if (t) pause(); } else if (coop() && session.lag < 1) toMenu('The game has stopped');
      return;
    }
    if (FLAG) { followFlags(dt); return; } if (HILL) { followHill(dt); return; }
    const newWave = session.wave !== state.seenWave && session.inWave, over = state.seenIn && !session.inWave;
    if (newWave) {
      audio.wave();
      if (isBossWave(session.wave)) { const B = bossKinds(session.wave); hud.banner(B.map(bossName).join(' & '), B.includes(2) || B.includes(3) ? 'Keep moving, his rockets land where you walk' : 'Jump over his shockwave, sidestep when he charges'); }
      else hud.banner(`Age ${session.wave}`, session.wave === 1 ? "Don't trust anyone calling for help" : session.wave === 2 ? 'Look behind you now and then' : `${session.total} zombies`);
      state.seenWave = session.wave; state.waveAt = state.time; keep();
    } else if (over) { birthday(session.wave + 1); const S = stageOf(session.wave + 1); if (S !== STAGE && !leavingFor) { leavingFor = S; leaveAt = 7.5; ferry = { first: session.isHost, seat: net.seat, score: session.score, points: coop() ? session.tally.get(net.myId)?.points || 0 : session.score }; } }
    if (leavingFor && (leaveAt -= dt) < 7.5) { if (leaveAt < 3.4 && !ferry.told) { ferry.told = true; hud.banner(`${leavingFor.go}!`, leavingFor.sub); } if (leaveAt < 0) { const S = leavingFor; leaveAt = 1e9; go(S); } }
    if (session.ted?.on && !session.ted.found && !state.tedTold && session.wave >= STAGE.from - 1 && state.time - (state.waveAt || state.time) > 11) { state.tedTold = true; hud.banner('Do you hear that?', 'Somewhere a dog is barking'); }
    if (session.fred?.on && !state.fredTold && fredOwes() && state.time - (state.waveAt || 0) > 18) { state.fredTold = true; hud.banner('That is Fred, the rabbit', 'Pet him in the playground for an extra life, once a round'); }
    if (over) moreTraps();
    state.seenIn = session.inWave;
    if (state.life !== 'alive') {
      state.deathTimer += dt;
      if (over || (newWave && state.life === 'out')) comeBack();
      else if (state.deathTimer > RESPAWN_AFTER && (state.life === 'down' || !session.inWave)) comeBack(session.inWave || !coop() || !matesStanding()); // in the break the team gets you back for free
      if (state.life === 'out' && state.deathTimer > 1.8) spectate(dt);
    }
    if (session.inWave) hud.setWave(Math.max(1, session.wave), session.left); else hud.setWave(session.wave, 0, Math.max(1, Math.ceil(session.between)));
    if (coop()) hud.setScore(session.tally.get(net.myId)?.points || 0, session.score); else hud.setScore(session.score);
    bars.length = 0; for (const b of session.bosses) bars.push({ name: bossName(zombies.find(b.id)?.kind || 0), hp: b.hp, max: b.max }); hud.setBosses(bars);
  }

  // ---- the other game on this map: hide and steal flags (rules in flags.js) ----
  const myself = () => (coop() ? net.myId : 'me'), unseen = () => FLAG && session.flag.stage === 'hide'; // while hiding nobody sees the others
  const flagAt = { type: 'flag', act: '', id: '', label: '' }, drawn = [], was = new Map(); let wasStage = '', ticked = -1, stolenAt = -9;
  const flagName = f => { if (f.id === myself()) return 'you'; if (f.bot) return f.name; const n = session.mates.find(m => m.id === f.id)?.name; if (n && n !== 'Player') return (f.name = n); return f.name ||= `Player ${net.seatIndex(f.id) + 1}`; }; // the name stays known after somebody left
  const flagColor = f => (f.bot ? botColor(f.id) : f.id === myself() ? (coop() ? net.color : '#ffb347') : session.mates.find(m => m.id === f.id)?.color || '#d9dde2');
  const myLoot = () => session.flag.list.find(f => f.at === AT.carried && f.by === myself());
  /** A place of one's own at the start of a round, far away from the others. */
  function flagStart() {
    was.clear(); wasStage = ''; ticked = -1; const spots = startSpots(zombies.nav, session.g, 9), [x, z] = spots[coop() ? net.seat : 0] || [world.playerStart.pos.x, world.playerStart.pos.z];
    player.respawn(tmp.set(x, world.heightAt(x, z), z), Math.atan2(x, z));
  }
  /** The one time somebody comes back: at the place of the own flag, also when the flag itself is gone. */
  function backAtFlag(mine) {
    state.lives = Math.max(0, state.lives - 1); const at = mine?.at || mine?.hx ? tmp.set(mine.hx, mine.hy, mine.hz) : tmp.copy(player.pos); player.respawn(at, player.yaw); input.reset();
    state.life = 'alive'; state.shieldUntil = state.time + 3; watching = null; specOn = false; if (state.medkits < 1) state.medkits = 1; weapon.addAmmo('all'); if (weapon.object) weapon.object.visible = true;
    hud.spectate(null); audio.heal(); hud.banner("You're back at your flag", 'This is your last life');
  }
  function ownFake(mine, p) { const e = mine.fake; if (!e || Math.hypot(e.x - p.x, e.z - p.z) > 1.5 || Math.abs(e.y - p.y) > 1.5) return null; flagAt.act = 'back'; flagAt.label = 'Pick up your fake flag'; return flagAt; }
  /** What E does with flags here; everything else that can be used comes in as other. */
  function flagTarget(other) {
    if (other && (other.type === 'locker' || (other.type === 'item' && other.ref.kind === 'life'))) other = null; if (ridden) return other;
    const F = session.flag, mine = F.of(myself()), p = player.pos; if (!mine || mine.why) return other;
    if (F.stage === 'hide') {
      if (other) return other; if (mine.at === AT.none) { const e = ownFake(mine, p); if (e) return e; if (player.ladder || !player.grounded) return null; flagAt.act = 'put'; flagAt.label = 'Hide your flag here'; return flagAt; }
      if (Math.hypot(mine.x - p.x, mine.z - p.z) < 1.8 && Math.abs(mine.y - p.y) < 1.5) { flagAt.act = 'up'; flagAt.label = 'Pick up your flag'; return flagAt; } return ownFake(mine, p);
    }
    if (F.stage !== 'fight' || myLoot()) return other || ownFake(mine, p);
    for (const f of F.list) if (f !== mine && !f.why && (f.at === AT.home || f.at === AT.lying) && Math.hypot(f.x - p.x, f.z - p.z) < 2.3 && Math.abs(f.y - p.y) < 2) { flagAt.act = 'grab'; flagAt.id = f.id; flagAt.label = f.bot ? `Steal ${f.name}` : `Steal ${flagName(f)}'s flag`; return flagAt; }
    for (const f of F.list) if (f !== mine && !f.why && f.fake && Math.hypot(f.fake.x - p.x, f.fake.z - p.z) < 2.3 && Math.abs(f.fake.y - p.y) < 2) { flagAt.act = 'trick'; flagAt.id = f.id; flagAt.label = f.bot ? `Steal ${f.name}` : `Steal ${flagName(f)}'s flag`; return flagAt; } // the same words as for a real one
    return other || ownFake(mine, p);
  }
  /** Tells what happened since the last step; every machine works it out from the same list. */
  function flagNews() {
    const F = session.flag, me = myself(), left = F.left;
    for (const f of F.list) {
      const q = was.get(f.id); if (q && F.stage !== 'hide') {
        const mine = f.id === me, name = flagName(f), thief = F.of(f.by);
        if (f.why && !q.why) {
          if (f.why === WHY.flag) { const by = F.of(f.outBy), own = f.outBy === me; if (mine) hud.banner("You're out", `${by ? flagName(by) : 'Someone'} brought your flag home`); else if (own) { hud.banner(f.bot ? `${f.name} is yours` : `${name} is out`, left > 1 ? 'Flag captured, on to the next one' : 'Flag captured'); audio.pickup('life'); party.start(player.pos); } else hud.feed(`${by ? flagName(by) : 'Someone'} captured ${name}'s flag`, 0); }
          else if (!mine) hud.feed(f.why === WHY.gone ? `${name} left` : `${name} is out`, 0);
        } else if (f.at === AT.carried && q.at !== AT.carried) {
          if (f.by === me) { hud.banner(f.bot ? `You have ${f.name}` : `You have ${name}'s flag`, 'Carry it to where your own flag stands'); audio.swap(); } else if (mine) { audio.wave(); stolenAt = state.time; } else hud.feed(`${thief ? flagName(thief) : 'Someone'} has ${name}'s flag`, 0);
        } else if (f.at === AT.lying && q.at === AT.carried) { if (mine) hud.banner('Your flag is on the ground', 'Walk over it to send it back'); else hud.feed(`${name}'s flag is on the ground`, 0); }
        else if (f.at === AT.home && q.at === AT.lying) { if (mine) { hud.banner('Your flag is back in place'); audio.pickup('life'); } else hud.feed(`${name}'s flag is back in place`, 0); }
      } else if (f.id === me && F.stage === 'hide' && f.at === AT.home && q?.at !== AT.home) hud.banner('Flag hidden', 'You can still move it');
      if (q && f.seen > q.seen + 1) { // somebody fell for a fake flag
        const o = F.of(f.seenBy), whose = o ? flagName(o) : 'someone'; audio.siren();
        if (f.id === me) { hud.banner('Fake flag!', o?.bot ? "You're stuck. With friends, everyone would see you for 10 seconds" : `Set by ${whose}. You're stuck and everyone can see you`); shake = Math.max(shake, 0.6); } else if (f.seenBy === me) hud.banner(`${flagName(f)} fell for your fake flag`, 'Follow the red beam'); else hud.banner(`${flagName(f)} fell for a fake flag`, 'Follow the red beam');
      }
      if (q) { q.at = f.at; q.why = f.why; q.seen = f.seen; } else was.set(f.id, { at: f.at, why: f.why, seen: f.seen });
    }
  }
  let stuckTill = 0; const isStuck = () => player.alive && (state.time < stuckTill || (session.game.of(myself())?.held || 0) > 0);
  /** The third trap: a flag that looks like the own one. */
  function putFake() {
    const mine = session.flag.of(myself()); if (!player.alive || ridden || player.ladder || !player.grounded || !mine || mine.why || session.flag.stage === 'end') return;
    if (!mine.fakes) { hud.feed(mine.fake ? 'Your fake flag is already out there' : 'Your fake flag is used up', 0); audio.dry(); return; } if (session.flag.act('fake')) { audio.trap('set', player.pos); hud.feed('Fake flag placed', 0); }
  }
  const clockText = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  function followFlags(dt) {
    const F = session.flag, mine = F.of(myself()); world.alarm = F.stage === 'fight' && F.t < 6;
    flagNews();
    if (F.stage !== wasStage) {
      if (F.stage === 'fight' && wasStage) { hud.banner('Go find them!', coop() ? 'Steal flags or take out the others' : 'Steal the three practice flags'); audio.wave(); }
      if (F.stage === 'end') { const won = F.winner && F.winner === myself(), w = F.of(F.winner); hud.banner(won ? 'You win!' : w ? `${flagName(w)} wins!` : 'Nobody wins', won ? "You're the last one standing" : ''); audio.party(); const p = won ? player.pos : session.mates.find(m => m.id === F.winner); if (p) party.start(chest.set(p.x, p.y ?? 0, p.z)); }
      wasStage = F.stage; ticked = -1;
    }
    if (F.stage === 'fight' && F.t > REVEAL && F.t < REVEAL + 1 && ticked !== -2) { ticked = -2; hud.banner('The flags are lighting up', 'Follow the beams of light'); audio.wave(); }
    if (F.stage === 'hide' && F.t < 5.5 && Math.ceil(F.t) !== ticked && session.flag.list.length > 1) { ticked = Math.ceil(F.t); audio.dry(); }
    if (mine?.why && state.life !== 'out' && !state.waits) { state.lives = 0; player.health = 0; player.alive = false; player.velocity.set(0, 0, 0); audio.hurt(); state.life = 'out'; state.deathTimer = 0; state.healing = -1; hud.healProgress(null); closeLocker(); }
    if (state.life !== 'alive') { state.deathTimer += dt; if (state.life === 'out') { if (state.deathTimer > 1.8) spectate(dt); } else if (state.deathTimer > RESPAWN_AFTER && F.stage !== 'end') backAtFlag(mine); }
    { const gone = F.stage === 'fight' && mine && !mine.why && mine.at === AT.carried, thief = gone && F.of(mine.by); hud.setStolen(gone ? `${thief ? flagName(thief) : 'Someone'} has it. Follow the compass and take out the thief` : null, state.time - stolenAt > 5); }
    const loot = myLoot(), alone = coop() && F.stage === 'hide' && F.list.length < 2, t = Math.max(0, F.t);
    if (F.stage === 'hide') hud.setFlags(alone ? 'Waiting for a player' : `Hide your flag, ${clockText(Math.ceil(t))}`, alone ? 'The round starts as soon as someone joins' : mine?.at === AT.home ? 'Your flag is placed. You can still move it' : 'Find a spot where nobody looks', F.left, !alone && t < 10);
    else if (F.stage === 'fight') hud.setFlags(loot ? 'Get to your own spot' : mine && !mine.why && mine.at === AT.carried ? 'Get your flag back' : mine && !mine.why && mine.at === AT.lying ? 'Your flag is on the ground' : 'Find their flags', F.t < REVEAL ? `They light up in ${clockText(Math.ceil(REVEAL - t))}` : 'Follow the beams of light', F.left, !!mine && !mine.why && mine.at > AT.home);
    else hud.setFlags(F.winner === myself() ? 'You win!' : F.winner ? `${flagName(F.of(F.winner) || { id: F.winner })} wins!` : 'Nobody wins', `New round in ${Math.ceil(t)}`, F.left, false);
    hud.setBosses([]);
  }
  /** The compass: to the own place while carrying a flag, otherwise to the own flag. */
  function markFlag() {
    const mine = session.flag.of(myself()); if (!mine || mine.why || !mine.at || session.flag.stage === 'end') { hud.setMark(null); return; } const home = !!myLoot(), x = (home ? mine.hx : mine.x) - player.pos.x, z = (home ? mine.hz : mine.z) - player.pos.z, a = Math.atan2(x, -z) + player.yaw;
    hud.setMark(Math.atan2(Math.sin(a), Math.cos(a)), Math.hypot(x, z));
  }
  const spied = [], letterOf = f => (f.id === myself() ? (coop() ? local.name : 'Y') : f.bot ? f.name.slice(-1) : flagName(f));
  function showFlags(t) {
    drawn.length = spied.length = 0; const F = session.flag; if (state.mode !== 'menu') for (const f of F.list) {
      if (f.seen > 0 && !f.why && f.id !== myself() && F.stage === 'fight') { const m = session.mates.find(q => q.id === f.id); if (m) spied.push(m); }
      if (f.fake && !f.why && (F.stage !== 'hide' || f.id === myself())) { const e = f.fake, v = f.view2 ||= {}, mine = f.id === myself(); v.name = letterOf(f); v.color = flagColor(f); v.home = true; v.how = 1; v.x = v.hx = e.x; v.y = v.hy = e.y; v.z = v.hz = e.z; v.beam = F.shown && F.stage !== 'end' && !mine; drawn.push(v); }
      if (f.why || !f.at) continue; const mine = f.id === myself(); if (F.stage === 'hide' && !mine) continue;
      const v = f.view ||= {}; v.id = f.id; v.name = letterOf(f); v.color = flagColor(f); v.home = true; v.hx = f.hx; v.hy = f.hy; v.hz = f.hz; v.x = f.x; v.y = f.y; v.z = f.z; v.beam = F.shown && F.stage !== 'end' && !mine; v.low = 0; v.how = f.at === AT.home ? 1 : f.at === AT.lying ? 3 : 2;
      if (f.at === AT.carried) { if (f.by === myself()) { v.how = 0; if (ridden) { v.how = 2; v.x = player.pos.x; v.y = player.pos.y; v.z = player.pos.z; v.yaw = ridden.car.yaw; } } else { const m = session.mates.find(q => q.id === f.by); if (!m) v.how = 0; else { if (avatars.spot(m.id, chest)) { v.x = chest.x; v.y = chest.y; v.z = chest.z; } v.yaw = m.yaw; v.low = m.crouch ? 0.4 : 0; } } }
      drawn.push(v);
    }
    banners.update(t, drawn, spied);
  }
  function showFlagStatus() {
    const F = session.flag, near = nearLoot(); if (player.alive && F.stage === 'fight') for (const f of F.list) if (f.id !== myself() && !f.why && (f.at === AT.home || f.at === AT.lying)) { const x = f.x - player.pos.x, z = f.z - player.pos.z, d = Math.hypot(x, z); if (d < 18) near.push([Math.atan2(x, -z), flagColor(f), d]); }
    if (player.alive && F.stage === 'fight') for (const f of F.list) if (f.id !== myself() && !f.why) { if (f.fake) { const x = f.fake.x - player.pos.x, z = f.fake.z - player.pos.z, d = Math.hypot(x, z); if (d < 18) near.push([Math.atan2(x, -z), flagColor(f), d]); } if (f.seen > 0) { const m = session.mates.find(q => q.id === f.id); if (m) near.push([Math.atan2(m.x - player.pos.x, -(m.z - player.pos.z)), '#ff2a1a', 1]); } }
    hud.setFakes(F.of(myself())?.fakes || 0); hud.setLoot(near, player.yaw);
    for (const f of F.list) { const me = f.id === myself(); team.push({ name: me ? local.name : flagName(f), me, points: F.wins.get(f.id) || 0, color: flagColor(f), health: f.why || f.dead ? 0 : 100, alive: !f.why, down: !!f.why, ff: f.at > AT.home }); }
    team.sort((a, b) => (a.down ? 1 : 0) - (b.down ? 1 : 0) || b.points - a.points); hud.setTeam(coop() ? team : []); hud.setFriendly(null);
    if (session.lag > 4) hud.spectate('Connection to the host is unstable'); else if (state.life !== 'out') hud.spectate(null);
  }

  // ---- the third game: hold the hill (rules in hill.js) ----
  const hillAt = new THREE.Vector3(), hillArgs = {}, theirName = f => { if (f.id === myself()) return 'You'; const n = session.mates.find(m => m.id === f.id)?.name; if (n && n !== 'Player') return (f.name = n); return f.name ||= `Player ${net.seatIndex(f.id) + 1}`; }, theirColor = f => (f.id === myself() ? (coop() ? net.color : '#ffb347') : session.mates.find(m => m.id === f.id)?.color || '#d9dde2');
  let hillNo = 0, hillHeld = '', hillStage = '', hillTick = -1; const nearHill = (x, z) => { const h = session.hill.hill, d = Math.hypot(x - h.x, z - h.z); return d > 24 && d < 58; };
  function hillStart() {
    hillNo = session.hill.n; hillHeld = ''; hillStage = ''; hillTick = -1; const h = session.hill.hill, spots = startSpots(zombies.nav, session.g, 9, nearHill), [x, z] = spots[coop() ? net.seat : 0] || spots[0] || [world.playerStart.pos.x, world.playerStart.pos.z];
    player.respawn(tmp.set(x, world.heightAt(x, z), z), Math.atan2(x - h.x, z - h.z));
  }
  /** Back in the game within reach of the hill, away from everybody else. */
  function backNearHill() {
    const h = session.hill.hill, foes = [...session.mates.filter(m => m.playing && m.alive).map(m => ({ x: m.x, y: m.y, z: m.z })), ...zombies.list.filter(z => z.alive).map(z => z.pos)]; let best = null, top = -1e9;
    for (const [x, z] of startSpots(zombies.nav, Math.random() * 1e9 | 0, 24, nearHill)) { const y = world.heightAt(x, z); let near = 45, seen = 0; for (const q of foes) { const d = Math.hypot(q.x - x, q.z - z); near = Math.min(near, d); if (d < 45 && world.lineOfSight(end.set(x, y + 1.5, z), chest.set(q.x, q.y + 1.5, q.z))) seen = 1; } const score = near - seen * 18 + Math.min(20, Math.hypot(player.pos.x - x, player.pos.z - z)) * 0.6 + Math.random() * 8; if (score > top) { top = score; best = { x, y, z }; } }
    if (best) player.respawn(tmp.set(best.x, best.y, best.z), Math.atan2(best.x - h.x, best.z - h.z)); else player.respawn(world.playerStart.pos, world.playerStart.yaw); input.reset();
    state.life = 'alive'; state.lives = 1; state.shieldUntil = state.time + 2.5; state.medkits = Math.max(1, state.medkits); state.traps = state.traps.map((n, i) => Math.max(n, FIRST_TRAPS[i] - 1)); weapon.addAmmo('all'); if (weapon.object) weapon.object.visible = true;
    hud.spectate(null); audio.heal(); hud.banner("You're back", 'Take the hill');
  }
  function followHill(dt) {
    const F = session.hill, me = myself(), mine = F.holder === me, t = Math.max(0, F.t); world.alarm = false;
    if (F.stage !== hillStage) {
      if (F.stage === 'fight' && hillStage) { hud.banner('Go!', 'Get to the hill and hold it on your own'); audio.wave(); }
      if (F.stage === 'end' && hillStage) { const won = F.winner && F.winner === me, w = F.of(F.winner); hud.banner(won ? 'You win!' : w ? `${theirName(w)} wins!` : coop() ? "It's a tie" : "Time's up", won ? 'King of the Hill' : ''); audio.party(); const p = won ? player.pos : session.mates.find(m => m.id === F.winner); if (p) party.start(chest.set(p.x, p.y ?? 0, p.z)); }
      hillStage = F.stage; hillTick = -1; hillNo = F.n; hillHeld = F.holder;
    }
    if (F.stage === 'fight') {
      if (F.n !== hillNo) { hillNo = F.n; hud.banner('The hill has moved', 'Follow the arrow'); audio.wave(); }
      if (F.holder !== hillHeld) { if (mine) { audio.pickup('life'); hud.feed('You hold the hill', 0); } else if (F.holder) hud.feed(`${theirName(F.of(F.holder) || { id: F.holder })} took the hill`, 0); hillHeld = F.holder; }
    }
    const left = F.stage === 'ready' ? t : F.stage === 'fight' ? F.move : 9; if (left < 3.05 && Math.ceil(left) !== hillTick && left > 0 && !F.waiting) { hillTick = Math.ceil(left); audio.dry(); } else if (left > 3.5) hillTick = -1;
    if (state.life !== 'alive') { state.deathTimer += dt; if (state.deathTimer > BACK) backNearHill(); }
    const pts = Math.floor(F.of(me)?.pts || 0), on = F.inside(player.pos) && player.alive, unit = `of ${GOAL} points`;
    if (F.waiting) hud.setFlags('Waiting for a player', 'Goes on when someone joins', pts, false, unit);
    else if (F.stage === 'ready') hud.setFlags(`Starts in ${Math.ceil(t)}`, 'Find the hill and get ready', pts, t < 4, unit);
    else if (F.stage === 'end') hud.setFlags(F.winner === me ? 'You win!' : F.winner ? `${theirName(F.of(F.winner) || { id: F.winner })} wins!` : coop() ? "It's a tie" : "Time's up", `New round in ${Math.ceil(t)}`, pts, false, unit);
    else hud.setFlags(mine ? 'You hold the hill' : F.busy ? (coop() ? 'Contested!' : 'Clear the zombies') : on && ridden ? 'Get off to score' : F.holder ? `${theirName(F.of(F.holder) || { id: F.holder })} holds it` : 'Take the hill', F.t > LIMIT ? 'Overtime, take the lead' : LIMIT - F.t < 30 ? `Time left ${clockText(Math.ceil(LIMIT - F.t))}` : `Hill moves in ${clockText(Math.ceil(F.move))}`, pts, F.busy || (!!F.holder && !mine), unit);
    hud.setBosses([]);
  }
  function markHill() {
    const F = session.hill; if (F.stage === 'end' || F.inside(player.pos)) { hud.setMark(null); return; } const x = F.hill.x - player.pos.x, z = F.hill.z - player.pos.z, a = Math.atan2(x, -z) + player.yaw; hud.setMark(Math.atan2(Math.sin(a), Math.cos(a)), Math.hypot(x, z));
  }
  function showHill(t) {
    const F = session.hill; if (state.mode === 'menu' || !session.g || F.stage === 'end') { hillView.update(t, null); return; } const h = F.of(F.holder), own = F.holder === myself(); hillArgs.color = h ? theirColor(h) : '#ffffff'; hillArgs.busy = F.busy; hillArgs.own = own; hillArgs.head = null; hillArgs.near = F.inside(player.pos);
    if (h && !own) { const m = session.mates.find(q => q.id === h.id); if (m) hillArgs.head = hillAt.set(m.x, m.y + (m.crouch ? 1.62 : 1.8) * grow.s, m.z); } hillView.update(t, F.hill, hillArgs);
  }
  function showHillStatus() {
    const F = session.hill; hud.setLoot(nearLoot(), player.yaw);
    for (const f of F.list) { const me = f.id === myself(), m = me ? null : session.mates.find(q => q.id === f.id), alive = me ? player.alive : !!m?.alive; team.push({ name: me ? local.name : theirName(f), me, points: Math.floor(f.pts), color: theirColor(f), health: me ? player.health : m?.health || 0, alive, down: !alive, ff: f.id === F.holder }); }
    team.sort((a, b) => b.points - a.points || (a.name < b.name ? -1 : 1)); hud.setTeam(coop() ? team : []); hud.setFriendly(null);
    if (session.lag > 4) hud.spectate('Connection to the host is unstable'); else hud.spectate(null);
  }

  const specAt = new THREE.Vector3(); let specOn = false;
  let watching = null; // the team mate we look over the shoulder of
  const seat = new THREE.Vector3(), behind = new THREE.Vector3();
  function spectate(dt) {
    if (!watching?.alive || !watching.playing) watching = session.mates.find(q => q.playing && q.alive) || null; const m = watching;
    if (!m) { specOn = false; hud.spectate(null); return; }
    if (FLAG) hud.spectate(`Spectating ${m.name}. You're back in next round`); else hud.spectate(state.waits || session.inWave ? `Spectating ${m.name}. ${state.waits ? "You'll join on the next birthday" : "You're back in on your next birthday"}` : '');
    seat.set(m.x, m.y + 1.75 * grow.s, m.z);
    behind.set(Math.sin(m.yaw), 0.18, Math.cos(m.yaw)).normalize();
    const w = world.raycast(seat, behind, 3, worldHit), d = w ? Math.max(0.4, w.distance - 0.25) : 2.8;
    seat.addScaledVector(behind, d);
    if (!specOn || specAt.distanceTo(seat) > 8) specAt.copy(seat); else specAt.lerp(seat, 1 - Math.exp(-10 * dt));
    specOn = true; camera.position.copy(specAt);
    camera.rotation.set(-0.08, m.yaw, 0);
    camera.updateMatrixWorld(true);
    player.eye.copy(camera.position);
  }

  function stepMenu(dt, t) {
    if (weapon.object) weapon.object.visible = !maker.open; if (maker.open && avatars.head('me', faceAt)) { // eye to eye with oneself
      const yaw = world.playerStart.yaw + Math.PI, wide = innerWidth > innerHeight, d = 0.5 + 0.3 * grow.s, H = Math.tan(camera.fov * Math.PI / 360) * d, off = wide ? H * camera.aspect * 0.46 : 0, up = wide ? 0 : -H * 0.5, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      faceAt.x = world.playerStart.pos.x; faceAt.z = world.playerStart.pos.z; if (!(faceK > 0) || Math.abs(faceK - faceAt.y) > 0.5) faceK = faceAt.y; faceK += (faceAt.y - faceK) * Math.min(1, dt * 5);
      camera.position.set(faceAt.x + fx * d - fz * off, faceK + up - 0.05, faceAt.z + fz * d + fx * off); maker.aside = Math.atan2(-(fx * d - fz * off), -(fz * d + fx * off)) - Math.atan2(-fx, -fz); maker.aside = Math.atan2(Math.sin(maker.aside), Math.cos(maker.aside)) * 0.8; camera.rotation.set(0, yaw + Math.PI, 0); setFov(0); camera.updateMatrixWorld(true); weapon.update(dt, wpn); return;
    }
    // Slow drift over the yard.
    const ps = world.playerStart, a = Math.sin(t * 0.05) * 0.5;
    const back = Math.sin(t * 0.037) * 3;
    const x = ps.pos.x + Math.cos(ps.yaw) * a * 6 + Math.sin(ps.yaw) * back;
    const z = ps.pos.z - Math.sin(ps.yaw) * a * 6 + Math.cos(ps.yaw) * back;
    camera.position.set(x, world.heightAt(x, z) + (OUT ? 1.6 : 1.15) + Math.sin(t * 0.11) * 0.2, z);
    camera.rotation.set(-0.03 + Math.sin(t * 0.07) * 0.02, ps.yaw + a * 0.35, 0);
    setFov(0);
    camera.updateMatrixWorld(true);
    weapon.recoil.pitch = weapon.recoil.yaw = 0;
    wpn.ads = wpn.sprint = false; wpn.speed01 = 0; wpn.lookDX = wpn.lookDY = 0; wpn.time = t;
    weapon.update(dt, wpn);
  }

  // ---- team mates ----
  function sendMe(dt) {
    if ((sendIn -= dt) > 0) return;
    sendIn = 0.045;
    const q = player;
    me.g = local.g; me.p[0] = Math.round(q.pos.x * 100); me.p[1] = Math.round(q.pos.y * 100); me.p[2] = Math.round(q.pos.z * 100);
    me.r[0] = Math.round(Math.atan2(Math.sin(q.yaw), Math.cos(q.yaw)) * 1000); me.r[1] = Math.round(q.pitch * 1000);
    if (ridden && mountOf(ridden.car, ridden.seat)) { me.r[0] = Math.round(mount.aim.yaw * 1000); me.r[1] = Math.round(mount.aim.pitch * 1000); }
    me.v[0] = Math.round(q.velocity.x * 10); me.v[1] = Math.round(q.velocity.z * 10);
    me.z = myFace.code; me.c = q.crouch > 0.5 ? 1 : 0; me.x = weapon.aim > 0.5 ? 1 : 0; me.w = weapon.current; me.f = state.fired; me.k = state.swings * 4 + swinging;
    me.h = Math.ceil(q.health); me.a = local.alive ? 1 : 0; me.l = state.lives; me.s = local.safe ? 1 : 0; me.t = player.ladder ? 1 : 0; me.i = state.ff ? 1 : 0; me.o = local.wait ? 1 : 0;
    if (ridden && ridden.seat === 0) { const c = ridden.car; me.q = [c.n, Math.round(c.x * 100), Math.round(c.z * 100), Math.round(c.yaw * 1000), Math.round(c.v * 10), Math.round(c.steer * 1000)]; } else delete me.q;
    net.setMe(me);
  }
  /** On a bike one sees oneself from behind. */
  let t0 = 0; const selfArgs = { self: true, name: '', color: '#ffffff', alive: true, mate: true, crouch: 0, vx: 0, vz: 0 }, selfRide = {};
  function stepSelf() {
    const r = state.mode !== 'menu' && ridden && ridden.seat === 0 && player.alive ? cars.rider(ridden.car, 0, selfRide) : null;
    if (state.mode === 'menu') { if (FLAG) hud.setStolen(null); const old = maker.open; setAge(old ? maker.age : STAGE.from, true); const o = selfArgs; o.face = myFace.code; if (old) { const ps = world.playerStart; o.x = ps.pos.x; o.z = ps.pos.z; o.y = world.heightAt(o.x, o.z); o.yaw = Math.PI + ps.yaw + maker.turn + (maker.aside || 0); o.pitch = 0; o.weapon = 'knife'; o.seat = o.rider = null; o.color = coop() ? net.color : '#7fb4d8'; avatars.set('me', o); return; } const ps = world.playerStart, a = Math.PI + ps.yaw + Math.sin(t0 * 0.3) * 0.35; o.x = ps.pos.x - Math.sin(ps.yaw) * 1.9 + Math.cos(ps.yaw) * 0.75; o.z = ps.pos.z - Math.cos(ps.yaw) * 1.9 - Math.sin(ps.yaw) * 0.75; o.y = world.heightAt(o.x, o.z); o.yaw = a; o.pitch = 0; o.weapon = 'minigun'; o.seat = o.rider = null; o.color = '#7fb4d8'; avatars.set('me', o); return; }
    if (!r) { if (avatars.has('me')) avatars.remove('me'); return; }
    const o = selfArgs, c = ridden.car; o.x = r.hips.x; o.y = r.hips.y - 1; o.z = r.hips.z; o.yaw = c.yaw; o.pitch = 0; o.face = myFace.code; o.weapon = weapon.current; o.seat = player.pos; o.rider = r; if (coop()) o.color = net.color; avatars.set('me', o);
  }
  function stepMates(dt) {
    for (const m of session.mates) {
      if (!m.playing || m.wait || unseen()) { avatars.remove(m.id); shotsSeen.delete(m.id); swingsSeen.delete(m.id); continue; }
      const o = avatarArgs;
      o.name = m.name; o.color = m.color; o.face = m.face; o.x = m.x; o.y = m.y; o.z = m.z; o.yaw = m.yaw; o.pitch = m.pitch; o.crouch = m.crouch; o.climb = m.climb;
      o.vx = m.vx; o.vz = m.vz; o.weapon = weapon.defs[m.weapon] ? m.weapon : 'rifle'; o.ads = m.ads; o.alive = m.alive; o.down = !m.alive;
      m.sits = m.gun = null; for (const c of session.cars) { const i = m.alive ? c.seats.indexOf(m.id) : -1; if (i >= 0) { m.sits = sitAt(c, i, m.place ||= new THREE.Vector3(), m.yaw); m.gun = mountOf(c, i); m.car = c; o.hide = i === 0 && !CARS[c.kind].open; o.mate = ridden?.car === c; o.rider = cars.rider(c, i, m.rider ||= {}); if (o.rider?.cab) o.hide = false; } }
      o.seat = m.sits; o.bare = !!m.gun; if (!m.sits) { o.hide = o.mate = false; o.rider = null; }
      avatars.set(m.id, o);
      const pace = Math.hypot(m.vx, m.vz); if (m.alive && !m.sits && !m.climb && pace > 1 && state.mode !== 'menu') { // the feet of the others
        m.walked = (m.walked || 0) + pace * dt; if (m.walked > (pace > 5.2 ? 2.5 : 1.9)) { m.walked = 0; const s = world.collide(chest.set(m.x, m.y + 0.05, m.z), 0.1, 0.5); if (m.y - s.floorY < 0.3) audio.remoteStep(s.surface || 'dirt', chest, pace > 5.2); }
      }
      const seenShots = shotsSeen.get(m.id);
      if (seenShots !== undefined && m.shots > seenShots && m.alive && m.gun && state.mode !== 'menu') { // the gun on their car
        const def = m.gun; dir.set(-Math.sin(m.yaw) * Math.cos(m.pitch), Math.sin(m.pitch), -Math.cos(m.yaw) * Math.cos(m.pitch)); cars.muzzle(m.car, dir, muzzle); cars.fired(m.car); audio.remoteShot(def.id, muzzle); effects.enemyFlash(muzzle, dir);
        if (def.blast) { rockets.launch(muzzle, dir, muzzle, def, m.id); effects.backblast(muzzle, dir); } else { const w = world.raycast(muzzle, dir, 160, worldHit); end.copy(muzzle).addScaledVector(dir, w ? w.distance : 160); effects.tracer(muzzle, end, false); }
      } else if (seenShots !== undefined && m.shots > seenShots && m.alive && state.mode !== 'menu') {
        avatars.fire(m.id);
        if (!avatars.muzzle(m.id, muzzle)) muzzle.set(m.x, m.y + 1.4 * grow.s, m.z);
        audio.remoteShot(o.weapon, muzzle);
        dir.set(-Math.sin(m.yaw) * Math.cos(m.pitch), Math.sin(m.pitch), -Math.cos(m.yaw) * Math.cos(m.pitch));
        const blast = weapon.defs[o.weapon].blast;
        if (blast) { rockets.launch(muzzle, dir, muzzle, weapon.defs[o.weapon], m.id); effects.backblast(muzzle, dir); shotsSeen.set(m.id, m.shots); continue; }
        if (weapon.defs[o.weapon].arc) { conduct(chest.set(m.x, m.y + 1.55 * grow.s, m.z), dir, weapon.defs[o.weapon], m.id); drawArcs(muzzle); shotsSeen.set(m.id, m.shots); continue; }
        const w = world.raycast(muzzle, dir, 160, worldHit);
        end.copy(muzzle).addScaledVector(dir, w ? w.distance : 160);
        effects.tracer(muzzle, end, false); if (o.weapon !== 'heavy') effects.enemyFlash(muzzle, dir);
      }
      shotsSeen.set(m.id, m.shots);
      const seenSwing = swingsSeen.get(m.id);
      if (seenSwing !== undefined && m.swings >> 2 > seenSwing >> 2 && m.alive && state.mode !== 'menu') {
        const kind = MELEE[m.swings & 3] || 'light';
        avatars.swing(m.id, kind); audio.remoteSwing(kind, chest.set(m.x, m.y + 1.4 * grow.s, m.z));
      }
      swingsSeen.set(m.id, m.swings);
    }
  }
  /** Guns lying within a short walk, for the dots on the compass: [[angle to the north, colour], ...]. */
  const loot = [];
  function nearLoot() { loot.length = 0; if (player.alive) for (const i of items.list) { if (!i.active || i.kind !== 'weapon') continue; const x = i.pos.x - player.pos.x, z = i.pos.z - player.pos.z, d = Math.hypot(x, z); if (d < 48 && !weapon.has(i.weapon)) loot.push([Math.atan2(x, -z), i.tier.color, d]); } return loot; }
  function showStatus() {
    hud.setMedkits(state.medkits); hud.setTraps(state.traps); hud.setLoot(nearLoot(), player.yaw); hud.setLives(state.lives);
    hud.setSlots(weapon.slots.map(id => id ? { id, name: weapon.defs[id].name, active: id === weapon.current } : { id: null, name: '', active: false }));
    team.length = 0; if (FLAG) { showFlagStatus(); return; } if (HILL) { showHillStatus(); return; }
    if (coop() && session.mates.some(m => m.playing)) for (const r of session.ranking()) { // everybody here, most points first
      const m = r.me ? null : session.mates.find(q => q.id === r.id && q.playing);
      if (r.me) team.push({ name: r.name, me: true, points: r.points, color: '#ffffff', health: player.health, alive: player.alive, down: !player.alive, wait: state.waits, ff: state.ff });
      else if (m) team.push({ name: m.name, points: r.points, color: m.color, health: m.health, alive: m.alive, down: !m.alive, wait: m.wait, ff: m.ff });
    }
    hud.setTeam(team); hud.setFriendly(coop() && !grow.young ? state.ff : null);
    if (session.lag > 4) hud.spectate('Connection to the host is unstable'); else if (state.life !== 'out') hud.spectate(null);
  }

  function startReload() {
    if (!weapon.reload()) return false;
    state.healing = -1; hud.healProgress(null); if (!weapon.def.shells) audio.reload(weapon.def.reloadTime);
    return true;
  }

  const view = { time: 0, hurt: 0, ads: 0, exposure: 1 };
  function render() {
    view.time = state.time; view.hurt = state.mode === 'menu' || watching ? 0 : player.hurt;
    view.ads = weapon.aim; view.exposure = renderer.toneMappingExposure * world.exposure;
    renderer.info.reset();
    post.render(view);
    state.frames++;
  }

  // ---- adaptive resolution ----
  const adapt = (() => {
    const steps = [0.5, 0.6, 0.7, 0.8, 0.9, 1];
    const first = steps.length - 1 - (pixelRatio > 1.4 ? 2 : 0); let i = first, sum = 0, n = 0, good = 0, cap = steps.length - 1;
    return {
      reset() { cap = steps.length - 1; i = first; sum = n = good = 0; post.setScale(steps[i]); },
      frame(ms) {
        if (ms > 250) return; // A hitch, not a trend.
        sum += ms;
        if (++n < 45) return;
        const avg = sum / n; sum = n = 0;
        if (avg > 19.5 && i > 0) {
          cap = Math.max(1, i - 1); i = Math.max(0, i - (avg > 30 ? 2 : 1)); good = 0; post.setScale(steps[i]);
        } else if (avg < 17.4 && i < cap && ++good > 8) { good = 0; post.setScale(steps[++i]); }
      },
    };
  })();

  adapt.reset();
  // ---- warm-up: compile every shader before the player gets control ----
  hud.setLoading(0.92, 'Preparing light and shadow');
  player.reset();
  weapon.reset();
  weapon.update(0.016, wpn);
  world.update(0.016, 0, camera);
  zombies.prewarm(true); traps.prewarm(true, player.pos.x, player.pos.z - 4); airdrop.prewarm(true, player.pos.x, player.pos.z - 9);
  const hidden = [];
  scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  renderer.setRenderTarget(post.target);
  const compiled = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  await Promise.race([compiled, new Promise(r => setTimeout(r, 15000))]);
  render(); // Uploads all textures and geometry.
  for (const o of hidden) o.visible = false;
  camera.getWorldDirection(dir);
  end.copy(camera.position).addScaledVector(dir, 6);
  normal.set(0, 1, 0);
  for (const s of ['dirt', 'concrete', 'metal', 'wood']) effects.impact(end, normal, s);
  effects.puff(end); effects.tracer(camera.position, end, false); effects.tracer(camera.position, end, true);
  effects.enemyFlash(end, dir); effects.muzzleSmoke(end, dir); effects.explosion(end); effects.shock(end, 8, 8); effects.burst(end);
  effects.update(0.016); party.prewarm(true, end);
  render(); party.prewarm(false); airdrop.prewarm(false); traps.prewarm(false, 0, 0); shake = 0;
  effects.reset();
  zombies.prewarm(false); zombies.reset();
  hud.setLoading(1, 'Ready');

  // ---- loop ----
  let last = performance.now(), idle = 0;
  step(0.016); render();
  input.setEnabled(false);
  hud.showMenu(FFA ? 0 : state.best, FFA ? 0 : kept?.age);
  net.init().catch(() => {}).then(arrive); // Never holds up solo play.

  function frame(now) {
    requestAnimationFrame(frame);
    const ms = now - last; last = now;
    if (manual || lost) return;
    if (state.mode === 'paused' || (state.mode === 'dead' && !coop())) {
      if (++idle % 6 === 0) render(); // Nothing moves: save the battery.
      return;
    }
    advance(ms / 1000);
    render();
    if (state.frames > 60) adapt.frame(ms);
  }
  requestAnimationFrame(frame);

  /** Catches up in small steps, so that a slow frame does not slow the shared world down. */
  function advance(sec) {
    sec = Math.min(sec, coop() ? 0.5 : 0.05);
    while (sec > 0.001) { step(Math.min(sec, 0.05)); sec -= 0.05; }
  }
  // Browsers stop animation frames in a hidden tab. A worker keeps ticking, so the host does not freeze everybody.
  try {
    const src = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' }));
    new Worker(src).onmessage = () => {
      const now = performance.now();
      if (manual || !coop() || now - last < 220) return;
      const sec = (now - last) / 1000; last = now;
      if (state.mode !== 'paused') advance(sec);
    };
  } catch { /* the host hands over when it falls silent */ }

  window.__game = { grow, setAge, birthday,
    get flags() { return session.flag; }, get ted() { return session.ted; }, tedView, get fred() { return session.fred; }, fredView, banners, get hill() { return session.hill; }, hillView, flagTarget, state, step, render, player, weapon, zombies, world, effects, input, camera, renderer, post, scene, pause, resume, newGame, items, safehouses, avatars, net, session, local, hud, audio, comeBack, mount, boost, packdrop, toggleFriendly, useNearest, airdrop, cars, traps, putTrap, get scare() { return scare; }, get ridden() { return ridden; }, debugWave: n => session.debugWave(n),
    setManual(b) { manual = b; },
    setPlayer(x, z, yaw, pitch = 0) {
      player.pos.set(x, world.heightAt(x, z), z); player.velocity.set(0, 0, 0);
      if (yaw !== undefined) player.yaw = yaw;
      player.pitch = pitch; player.applyCamera(0);
    },
    killAll() {
      const d = new THREE.Vector3(0, 0, -1);
      for (const e of [...zombies.list]) if (e.alive) zombies.damage(e, 5000, { part: 'body', dir: d, by: net.status === 'joined' ? net.myId : 'me' });
    },
    hurtPlayer(n) { bitten(n, player.pos.x + 5, player.pos.z); },
    shoot,
  };
}

boot().catch(err => {
  console.error(err);
  hud.error('Loading failed. Refresh the page to try again.');
});
