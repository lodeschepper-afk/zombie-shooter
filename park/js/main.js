import * as THREE from 'three';
import { clamp, lerp, mesh, paint, pick, rnd, turn } from './kit.js';
import { boxes, circles, collide, createWorld, EDGE, FIRE, floors, ground, HUTS, pondAt, POND, reach, SPOTS, terrain, TRAMP, WATER } from './world.js';
import { buildCritter, buildPerson, ITEMS, LOOT, MID, NPCS, ORDER, SIZE, tool } from './models.js';
import { createCritters, POWER } from './critters.js';
import { createFx } from './fx.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createNet } from './net.js';
const $ = (i) => document.getElementById(i), V3 = THREE.Vector3, store = { get(k, d) { try { return JSON.parse(localStorage.getItem('park.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('park.' + k, JSON.stringify(v)); } catch { /* private window */ } } };
const canvas = $('game'), low = matchMedia('(pointer:coarse)').matches || /[?&]low/.test(location.search);
await Promise.race([Promise.allSettled([document.fonts.load('600 58px "Lilita One"'), document.fonts.load('800 38px Nunito')]), new Promise((r) => setTimeout(r, 1500))]);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); let dpr = Math.min(devicePixelRatio || 1, low ? 1.5 : 1.75);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 1, 0.05, 260); scene.add(camera);
const size = () => { renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 82 : 70; camera.updateProjectionMatrix(); }; addEventListener('resize', size); size();
const world = createWorld(scene, renderer, low), fx = createFx(scene, (x, z, y) => (pondAt(x, z) < 0.97 ? Math.max(WATER, ground(x, z, y)) : ground(x, z, y))), audio = createAudio(), input = createInput(canvas), net = createNet();

// ---- pranks to tick off
const TASKS = [['lucht', 'Mep een vogel uit de lucht'], ['veren', 'Schiet een dier uit zijn vacht'], ['roet', 'Geef iemand een roetgezicht'], ['gans', 'Geef gans Gerrit een tik'], ['homerun', 'Homerun: mep iemand 15 meter ver'], ['voer', 'Voer drie dieren'], ['hoog', 'Spring 5 meter hoog op de trampoline'], ['blus', 'Blus jezelf in de vijver']];
const done = new Set(store.get('klaar', [])), ME = { x: 0, y: 0, z: 34, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, sp: 0, st: 0, t: 0, f: 0, soot: 0, bare: 0, safe: 0, hurt: 0, air: false, dance: false, third: false, w: 'fist', sw: 0, fire: 0, cd: 0, strike: 0, fed: 0, pts: 0, bounce: 0, walkD: 0 }; ME.y = ground(0, 34);
const bag = { fist: 1 }, ammo = { gun: 8, flame: 100, bread: 0, reload: 0 }; let playing = false, shake = 0, kick = 0, clock = 0;
if (done.size === TASKS.length) bag.gold = 1;
const drawTasks = () => { $('tasks').replaceChildren(...TASKS.map(([k, t]) => { const l = document.createElement('li'); l.textContent = t; if (done.has(k)) l.className = 'ok'; return l; })); $('taskN').textContent = `${done.size}/${TASKS.length}`; };
function did(k) { if (done.has(k)) return; done.add(k); store.set('klaar', [...done]); drawTasks(); toast('Gelukt: ' + TASKS.find((t) => t[0] === k)[1]); audio.play('win', null, 0.6); fx.confetti({ x: ME.x, y: ME.y + 2, z: ME.z }, 50); ME.pts += 5; if (done.size === TASKS.length) { bag.gold = 1; drawBag(); setTimeout(() => { toast('Alles gelukt! Je krijgt de Gouden kip', 6); fx.confetti({ x: ME.x, y: ME.y + 2.5, z: ME.z }, 200); }, 2200); } }
let toastT = 0; const toast = (s, t = 3.2) => { $('toast').textContent = s; $('toast').classList.add('on'); toastT = t; };
function drawBag() { $('bag').replaceChildren(...ORDER.filter((k) => bag[k]).map((k, i) => { const b = document.createElement('span'); b.className = k === ME.w ? 'on' : ''; const n = document.createElement('kbd'); n.textContent = i + 1; b.append(n, ITEMS[k].name); return b; })); const a = ME.w; $('ammo').textContent = a === 'gun' ? (ammo.reload > 0 ? 'Laden' : `${ammo.gun} / 8`) : a === 'bread' ? `${ammo.bread} stuks` : ''; $('fuel').hidden = a !== 'flame'; $('fuel').firstElementChild.style.width = ammo.flame + '%'; }
function equip(w) { if (!bag[w] || w === ME.w) return; ME.w = w; ME.cd = 0.25; vmTool.clear(); vmTool.add(tool(w)); kick = 0.6; drawBag(); if (w === 'chick' || w === 'gold') audio.play('squeak', null, 0.4); }

// ---- everybody who is not me
const breads = [], critters = createCritters({ breads, players: () => folk, emit: (t, d) => cast(t, d), to: (id, t, d) => net.send(t, d, id) });
const views = critters.list.map((c) => { const n = c.kind === 'npc' ? c.i - (critters.list.length - 3) : -1, v = n >= 0 ? buildPerson(NPCS[n][0]) : buildCritter(c.kind, c.v); if (n >= 0) c.name = NPCS[n][1]; else if (c.kind === 'goose') c.name = 'Gerrit'; if (c.name) v.root.add(tagFor(c.name, '#fff4d6', c.kind === 'goose' ? 1.35 : 2.2)); scene.add(v.root); return v; });
function tagFor(text, color, y) { const c = document.createElement('canvas'); c.width = 384; c.height = 72; const x = c.getContext('2d'); x.font = '800 42px Nunito, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 9; x.strokeStyle = 'rgba(25,45,32,.75)'; x.strokeText(text, 192, 36, 360); x.fillStyle = color; x.fillText(text, 192, 36, 360); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false })); s.scale.set(1.6, 0.3, 1); s.position.y = y; s.renderOrder = 5; return s; }
const mates = new Map(); let folk = [], meView = null;
const myName = () => $('nick').value.trim().slice(0, 14) || 'Speler';
function mate(p) { let m = mates.get(p.id); if (m && m.key !== p.name + p.color) { m.v.dispose(); mates.delete(p.id); m = null; } if (!m) { m = { id: p.id, key: p.name + p.color, name: p.name, color: p.color, v: buildPerson('player', p.color), x: 0, y: 0, z: 0, yaw: 0, sp: 0, first: true, sw: -1, a: null }; m.v.root.add(tagFor(p.name, p.color, 2.15)); scene.add(m.v.root); mates.set(p.id, m); } return m; }

// ---- loot and bread
const loot = SPOTS.map(() => 0), lootT = SPOTS.map(() => 0), lootV = SPOTS.map(([x, y, z]) => { const g = new THREE.Group(); g.position.set(x, y, z); const r = mesh([['ring', [0.26, 0.018], '#ffe14a', [0, -0.12, 0], [Math.PI / 2, 0, 0]]], new THREE.MeshBasicMaterial({ vertexColors: true }), false), h = new THREE.Group(); g.add(r, h); scene.add(g); return { g, h, id: 0 }; });
{ const s = [2, 3, 1, 5, 2, 4, 1, 5]; for (let i = 0; i < 8; i++) { const j = (Math.floor(Math.random() * 4) * 2 + i) % 8; [s[i], s[j]] = [s[j], s[i]]; } s.forEach((v, i) => { loot[i] = v; }); loot[8] = 5; loot[9] = 4; }
const breadV = Array.from({ length: 6 }, () => { const m = tool('bread'); m.visible = false; scene.add(m); return m; });

// ---- what I see of myself
const vm = new THREE.Group(), vmR = new THREE.Group(), vmL = new THREE.Group(), vmTool = new THREE.Group(), skin = paint(); camera.add(vm); vm.add(vmR, vmL); vmR.add(vmTool);
const sleeve = (c) => [['ball', [0.066, 14], '#eebd97', [0, 0, 0], [0, 0, 0], [1, 0.86, 1]], ...[-0.048, -0.016, 0.016, 0.048].flatMap((x) => [['pill', [0.0185, 0.035, 8], '#f4c8a5', [x, 0.022, -0.056], [0.5, 0, 0]], ['ball', [0.02, 8], '#e3ac86', [x, -0.018, -0.066]]]), ['pill', [0.02, 0.05, 8], '#f4c8a5', [-0.02, -0.03, -0.075], [0, 0, 1.4]], ['tube', [0.05, 0.043, 0.2, 12], '#f0c19c', [0, -0.02, 0.14], [Math.PI / 2 - 0.12, 0, 0]], ['tube', [0.075, 0.06, 0.3, 12], c, [0, -0.06, 0.37], [Math.PI / 2 - 0.12, 0, 0]]];
let myColor = ''; function dress() { if (net.color === myColor) return; myColor = net.color; for (const g of [vmR, vmL]) { g.userData.a?.removeFromParent(); g.add(g.userData.a = mesh(sleeve(myColor), skin, false)); } meView?.dispose(); meView = buildPerson('player', myColor); scene.add(meView.root); } dress();

// ---- effects everybody sees
const HAIR = { bird: [['#4f8fd6', '#a9cdf2'], ['#d9573f', '#f3b6a5'], ['#f0bf3a', '#fff0b8'], ['#8d97a6', '#d8dde4'], ['#56a85c', '#bfe3a5']], duck: [['#d9d2c4', '#8a6748', '#1f7a4d']], goose: [['#ffffff', '#ece9df']], rabbit: [['#efe9df', '#b08a63']], npc: [['#ffe14a', '#ffffff']] };
const VOICE = { bird: 'squawk', duck: 'quack', goose: 'honk', rabbit: 'eek', npc: 'ouch' }, BANG = { fist: ['PATS!', 'BAF!', 'TIK!'], bat: ['BONK!', 'KNAL!', 'HOMERUN!'], chick: ['PIEP!', 'KIPLEKKER!', 'SQUEEK!'], gun: ['POEF!', 'PLOP!'], flame: ['ROETSJ!', 'AI AI AI!'], gold: ['KA-TOK!', 'GOUD!'] };
const ANGRY = { bird: ['Tsjiep?!', 'Hier krijg je spijt van'], duck: ['KWAK?!', 'Kwakzalver!'], goose: ['HONK!!!', 'Nu ben je van mij'], rabbit: ['Grrr', 'Wacht maar'], npc: ['Hela! Dat doet men niet!', 'Boef! Kom hier!', 'Mijn goeie broek!', 'Ik bel je moeder!'] };
const mid = (c) => ({ x: c.x, y: c.y + MID[c.kind], z: c.z }), above = (c) => () => ({ x: c.x, y: c.y + (c.kind === 'npc' ? 2.5 : c.kind === 'goose' ? 1.7 : 1), z: c.z });
const clang = { fist: 'slap', bat: 'bonk', chick: 'squeak', gun: 'pop', flame: 'tss', gold: 'squeak' };
function bang(p, k, words = true) { const far = Math.hypot(p.x - camera.position.x, p.z - camera.position.z); audio.play(clang[k], p, 1); if (k === 'bat' || k === 'gold') audio.play('boing', p, 0.5); if (words) fx.word(pick(BANG[k]), { ...p, y: p.y + 0.6 }, { size: clamp(far * 0.12, 0.2, 0.6) }); k === 'flame' ? fx.puff(p, 10, '#3b3633', 0.25) : (fx.stars(p, 6), fx.puff(p, 4)); }
const at10 = (d) => ({ x: d[0] / 10, y: WATER, z: d[1] / 10 });
const ON = {
  raak([i, k, by, fly]) { const c = critters.list[i]; if (!c || !BANG[k]) return; const p = mid(c), cols = HAIR[c.kind][c.kind === 'bird' ? c.v % 5 : 0]; bang(p, k); audio.play(VOICE[c.kind], p, 0.9); if (k !== 'flame') fx.feathers(p, (k === 'gun' ? 46 : k === 'fist' ? 14 : 26) * (c.kind === 'npc' ? 0.3 : 1), cols);
    if (by === net.myId) { ME.pts++; if (c.kind === 'bird' && fly && k !== 'gun' && k !== 'flame') did('lucht'); if (k === 'gun') did('veren'); if (k === 'flame') did('roet'); if (c.kind === 'goose') did('gans'); } },
  pop(i) { const c = critters.list[i]; if (!c) return; fx.puff(mid(c), 8); audio.play('pop', c); }, bots([i]) { const c = critters.list[i]; if (!c) return; audio.play('slap', c, 0.4); fx.puff(c, 4, '#c8b58a', 0.15); if (c.kind !== 'npc') fx.feathers(mid(c), 5, HAIR[c.kind][c.kind === 'bird' ? c.v % 5 : 0]); },
  boing([x, z]) { audio.play('boing', { x, z }); }, plons(d) { const p = at10(d); fx.splash(p); audio.play('splash', p); if (d[2]) { fx.steam(p); audio.play('tss', p); fx.word('TSSSS', { ...p, y: 0.7 }, { c: '#e6f7ff' }); } },
  boos([i]) { const c = critters.list[i]; if (!c) return; fx.word(pick(ANGRY[c.kind]), above(c)(), { bubble: true, size: 0.5, life: 2.2, follow: above(c) }); audio.play(c.kind === 'npc' ? 'grumble' : VOICE[c.kind], c); },
  hap([i]) { const c = critters.list[i]; if (!c) return; fx.hearts({ ...mid(c), y: c.y + 0.7 }, 6); audio.play('munch', c); }, gevoerd() { ME.fed++; ME.pts += 2; if (ME.fed >= 3) did('voer'); else if (!done.has('voer')) toast(`Dieren gevoerd: ${ME.fed} van 3`); },
  ver([i, d]) { const c = critters.list[i]; if (d >= 6 && c) { fx.word(`${d} meter`, { x: c.x, y: c.y + 1.6, z: c.z }, { c: '#8ff0c0', size: 0.6, life: 1.8 }); if (d >= 15) did('homerun'); } },
  au([k, x, y, z]) { const p = { x: x / 10, y: y / 10 + 1, z: z / 10 }; if (BANG[k]) { bang(p, k); audio.play('ouch', p); if (k !== 'flame') fx.feathers(p, 8, HAIR.npc[0]); } }, schot([x, y, z]) { audio.play('shot', { x: x / 10, z: z / 10 }); fx.puff({ x: x / 10, y: y / 10, z: z / 10 }, 3, '#e8e4da', 0.1); },
  mis([x, y, z]) { fx.puff({ x: x / 10, y: y / 10, z: z / 10 }, 4, '#cdbb92', 0.12); },
  // to me only
  slag([k, dx, dz], from) { if (POWER[k] || k === 'flame') struck(k, dx / 100, dz / 100, from); }, bonk([kind, dx, dz]) { struck({ npc: 'bat', goose: 'chick' }[kind] || 'fist', dx / 100, dz / 100, 'dier'); toast({ goose: 'Gerrit heeft je te pakken', npc: 'Een tik met de handtas', duck: 'Gekwakt door een eend', rabbit: 'Een konijnentrap', bird: 'Gepikt door een kale vogel' }[kind] || 'Au'); },
  poep() { audio.play('splat', null, 0.9); $('splat').className = 'on'; $('splat').style.setProperty('--r', rnd(360) + 'deg'); clearTimeout(ON.pt); ON.pt = setTimeout(() => { $('splat').className = ''; }, 3800); fx.word('SPLETS!', { x: ME.x - Math.sin(ME.yaw) * 2, y: ME.y + 1.8, z: ME.z - Math.cos(ME.yaw) * 2 }, { c: '#ffffff' }); toast('De vogel neemt wraak'); },
  kreeg([n, i]) { const k = LOOT[n]; if (!k) return; waiting = 0; if (k === 'bread') ammo.bread += 5; if (k === 'gun') ammo.gun = 8; if (k === 'flame') ammo.flame = 100; const fresh = !bag[k]; bag[k] = 1; audio.play('take', null, 0.7); toast(k === 'bread' ? 'Vijf stuks brood. Gooi ze naar de dieren' : `${ITEMS[k].name} gevonden`); if (fresh) { equip(k); } drawBag(); },
  // to the host only
  mep([i, k, dx, dz], from) { if (net.isHost) critters.hit(i, k, dx / 100, dz / 100, from); }, pak(i, from) { if (!net.isHost || !loot[i]) return; net.send('kreeg', [loot[i], i], from); loot[i] = 0; lootT[i] = 22; }, brood([x, z], from) { if (net.isHost && breads.length < 6) breads.push({ x: x / 10, z: z / 10, n: 3, t: 14, by: from }); },
};
let waiting = 0; const cast = (t, d) => { net.send(t, d); ON[t](d, net.myId); };
net.onEvent((t, d, from) => { try { if (Object.hasOwn(ON, t)) ON[t](d, from); } catch { /* malformed */ } });
net.onWorld((w) => { if (net.isHost) return; critters.unpack(w.c); if (typeof w.l === 'string') for (let i = 0; i < loot.length; i++) loot[i] = +w.l[i] || 0; if (Array.isArray(w.b)) { breads.length = 0; for (const b of w.b.slice(0, 6)) if (Array.isArray(b)) breads.push({ x: b[0] / 10, z: b[1] / 10, n: 3, t: 14, by: '' }); } });
net.onPeerLeft((id) => { const m = mates.get(id); if (m) { fx.puff({ x: m.x, y: m.y + 1, z: m.z }, 14); toast(`${m.name} is weg`); m.v.dispose(); mates.delete(id); } });
net.onHostChange((h) => { if (h) for (const c of critters.list) { c.t = rnd(1, 4); if (c.st === 2) { c.way = []; if (c.kind === 'bird') { c.st = 0; c.t = -1; } } } });
document.addEventListener('visibilitychange', () => { if (document.hidden) net.handover(); });

// ---- being hit, hitting
function struck(k, dx, dz, from) {
  if (ME.safe > 0 && k !== 'flame') return; const pos = [Math.round(ME.x * 10), Math.round(ME.y * 10), Math.round(ME.z * 10)];
  if (k === 'flame') { if (ME.f & 2 || ME.y < WATER - 0.2) return; ME.f |= 2; ME.soot = 45; toast('Je broek rookt! Spring in de vijver', 5); cast('au', [k, ...pos]); return; }
  const p = POWER[k]; ME.hurt++; ME.hurtT = 5; if (k === 'gun') { ME.f |= 1; ME.bare = 14; toast('Je broek is eraf'); }
  const big = k !== 'fist' || ME.hurt >= 3; ME.vx = dx * p[0] * 0.7; ME.vz = dz * p[0] * 0.7; ME.vy = big ? p[1] * 0.85 : 2.6; shake = 0.5; if (big) { ME.st = 1; ME.t = 0; ME.hurt = 0; ME.dance = false; } else ME.slide = 0.35; cast('au', [k, ...pos]);
}
const eye = new V3(), dir = new V3(), tmp = new V3(), aim = () => { eye.set(ME.x, ME.y + (ME.st === 2 ? 1.25 : 1.6), ME.z); dir.set(-Math.sin(ME.yaw) * Math.cos(ME.pitch), Math.sin(ME.pitch), -Math.cos(ME.yaw) * Math.cos(ME.pitch)); };
function targets() { const o = critters.list.map((c) => ({ i: c.i, ...mid(c), r: SIZE[c.kind] })); for (const m of mates.values()) o.push({ id: m.id, x: m.x, y: m.y + 1, z: m.z, r: 0.6 }); return o; }
function strike(t, k) { let dx = dir.x, dz = dir.z; const l = Math.hypot(dx, dz) || 1; dx = Math.round((dx / l) * 100); dz = Math.round((dz / l) * 100); if (t.id) { net.send('slag', [k, dx, dz], t.id); ME.pts++; if (k === 'flame') did('roet'); } else net.send('mep', [t.i, k, dx, dz], 'host'); }
function melee() { aim(); const k = ME.w, R = ITEMS[k].reach, hits = []; for (const t of targets()) { tmp.set(t.x - eye.x, t.y - eye.y, t.z - eye.z); const d = tmp.length() - t.r; tmp.normalize(); if (d < R && (tmp.dot(dir) > 0.72 || (d < 0.7 && tmp.x * dir.x + tmp.z * dir.z > 0.3))) hits.push([d, t]); } hits.sort((a, b) => a[0] - b[0]); for (const [, t] of hits.slice(0, k === 'fist' ? 1 : 3)) strike(t, k); if (hits.length) { shake = Math.max(shake, 0.18); } }
function shoot() { aim(); let best = reach(eye, dir, 60), hit = null; for (const t of targets()) { tmp.set(t.x - eye.x, t.y - eye.y, t.z - eye.z); const b = tmp.dot(dir), R = t.r + 0.06; if (b < 0 || b > best + R || tmp.lengthSq() - b * b > R * R) continue; best = b; hit = t; } kick = 1; cast('schot', [eye.x + dir.x, eye.y + dir.y - 0.1, eye.z + dir.z].map((v) => Math.round(v * 10))); if (hit) strike(hit, 'gun'); else if (best < 59) cast('mis', [eye.x + dir.x * best, eye.y + dir.y * best, eye.z + dir.z * best].map((v) => Math.round(v * 10))); }
let burnT = 0; function burn() { aim(); for (const t of targets()) { tmp.set(t.x - eye.x, t.y - eye.y, t.z - eye.z); const d = tmp.length(); if (d < 7.5 && tmp.normalize().dot(dir) > 0.9 && reach(eye, tmp, d) >= d - 0.7) strike(t, 'flame'); } }
function act(dt) {
  const fresh = input.hit('fire'), w = ME.w, it = ITEMS[w]; ME.cd -= dt; ME.fire = 0; if (ammo.reload > 0 && (ammo.reload -= dt) <= 0) { ammo.gun = 8; drawBag(); }
  if (ME.strike > 0 && (ME.strike -= dt) <= 0) melee(); if (w !== 'flame' && ammo.flame < 100) ammo.flame = Math.min(100, ammo.flame + dt * 9);
  if (ME.st === 1 || ME.dance) return audio.flame(0);
  if (w === 'flame') { if (input.fire && ammo.flame > 1) { ME.fire = 1; ammo.flame = Math.max(0, ammo.flame - dt * 17); if ((burnT -= dt) < 0) { burnT = 0.16; burn(); } } else ammo.flame = Math.min(100, ammo.flame + dt * 14); audio.flame(ME.fire); $('fuel').firstElementChild.style.width = ammo.flame + '%'; return; } audio.flame(0);
  if (!(input.fire || fresh) || ME.cd > 0) return;
  if (w === 'gun') { if (!fresh || ammo.reload > 0) return; if (!ammo.gun) return; ME.cd = it.cd; ammo.gun--; shoot(); if (!ammo.gun) { ammo.reload = 1.2; audio.play('click', null, 0.6); } drawBag(); return; }
  if (w === 'bread') { if (!fresh || !ammo.bread) return; ME.cd = it.cd; ME.sw++; vmT = 0; aim(); const d = Math.min(7, reach(eye, dir, 7)); net.send('brood', [Math.round((ME.x + dir.x * d) * 10), Math.round((ME.z + dir.z * d) * 10)], 'host'); audio.play('whoosh', null, 0.4); if (!--ammo.bread) { delete bag.bread; equip('fist'); } drawBag(); return; }
  ME.cd = it.cd; ME.sw++; ME.strike = w === 'fist' ? 0.1 : 0.17; vmT = 0; side = !side; audio.play('whoosh', null, 0.5);
}
let vmT = 9, side = false;

// ---- my own legs
function moveMe(dt) {
  const w = playing ? input.walk() : { x: 0, y: 0 }; ME.safe -= dt; if ((ME.hurtT = (ME.hurtT || 0) - dt) < 0) ME.hurt = 0;
  if (ME.f & 1 && (ME.bare -= dt) < 0) ME.f &= ~1; if (ME.f & 2 && (ME.soot -= dt) < 0) ME.f &= ~2;
  const was = ME.y, deep = pondAt(ME.x, ME.z) < 1 && terrain(ME.x, ME.z) < WATER - 0.95, inTr = Math.hypot(ME.x - TRAMP.x, ME.z - TRAMP.z) < TRAMP.r;
  let g = ground(ME.x, ME.z, ME.y); if (deep && g < WATER - 0.95) g = WATER - 0.95; if (inTr && ME.y > TRAMP.y - 1) g = Math.max(g, TRAMP.y);
  const swim = deep && g === WATER - 0.95 && ME.y < g + 0.15;
  if (ME.st === 1) { // tumbling
    ME.t += dt; ME.vy -= 16 * dt; ME.x += ME.vx * dt; ME.z += ME.vz * dt; ME.y += ME.vy * dt; collide(ME, 0.35, ME.y, ME.y + 1); if (ME.y < g) { ME.y = g; if (inTr) { ME.vy = 9; audio.play('boing'); } else { if (ME.vy < -3) audio.play('slap', null, 0.4); ME.vy = ME.vy < -3 ? -ME.vy * 0.4 : 0; const k = Math.exp(-(ME.vy ? 1 : 14) * dt); ME.vx *= ME.vy ? 0.65 : k; ME.vz *= ME.vy ? 0.65 : k; } }
    if ((ME.t > 1.3 && ME.y <= g + 0.02 && ME.vy <= 0.1) || ME.t > 5) { ME.st = 0; ME.safe = 1.2; }
  } else {
    if (w.x || w.y) ME.dance = false; let max = swim ? 2.6 : w.run ? 7.2 : 4.3; if (ME.f & 2) max *= 1.2; const l = Math.max(1, Math.hypot(w.x, w.y)), s = Math.sin(ME.yaw), c = Math.cos(ME.yaw), tx = ((w.x * c - w.y * s) / l) * max, tz = ((-w.x * s - w.y * c) / l) * max; ME.slide = (ME.slide || 0) - dt; const k = 1 - Math.exp(-(ME.air || ME.slide > 0 ? 2.2 : 13) * dt);
    ME.vx += (tx - ME.vx) * k; ME.vz += (tz - ME.vz) * k; ME.x += ME.vx * dt; ME.z += ME.vz * dt; collide(ME, 0.32);
    const jump = playing && input.hit('Space'); ME.vy -= 16 * dt; ME.y += ME.vy * dt; ME.air = ME.y > g + 0.06;
    if (ME.y <= g) { const v = -ME.vy; ME.y = g; ME.vy = 0; ME.air = false; if (inTr && g === TRAMP.y && !swim) { const up = Math.min(15.5, v * (input.held.has('Space') || input.touch ? 1.0 : 0.72) + (input.held.has('Space') || (input.touch && v > 4) ? 2.4 : 0)); if (up > 3.5) { ME.vy = up; ME.air = true; audio.play('boing', null, 0.6); } } if (v > 7 && !inTr) { audio.play('slap', null, 0.3); shake = 0.15; } }
    else if (ME.vy <= 0 && ME.y < g + 0.3 && was <= g + 0.32 && !inTr) { ME.y = g; ME.vy = 0; ME.air = false; }
    if (jump && !ME.air) { ME.vy = swim ? 4.5 : inTr ? 8 : 6.3; ME.dance = false; audio.play('jump', null, 0.5); }
    if (inTr) ME.top = 1; else if (!ME.air) ME.top = 0; if (ME.top && ME.y > TRAMP.y + 5) did('hoog');
    ME.st = swim ? 2 : ME.dance ? 3 : 0; if (ME.air) ME.st = ME.st === 3 ? 0 : ME.st;
  }
  ME.sp = Math.hypot(ME.vx, ME.vz); const under = pondAt(ME.x, ME.z) < 1 && ME.y < WATER - 0.35;
  if (under && !ME.under) { cast('plons', [Math.round(ME.x * 10), Math.round(ME.z * 10), ME.f & 2 ? 1 : 0]); if (ME.f & 2) { ME.f &= ~2; did('blus'); } } ME.under = under; if (under && ME.f & 2) { ME.f &= ~2; did('blus'); }
  if (!ME.air && ME.st === 0) { ME.walkD += ME.sp * dt; if (ME.walkD > 2.1) { ME.walkD = 0; audio.play('step', null, 0.5); } }
  if (Math.hypot(ME.x - FIRE.x, ME.z - FIRE.z) < 0.8 && ME.y < FIRE.y + 0.7) struck('flame', 0, 0, '');
}
const camP = new V3(), camL = new V3(); let camK = 0;
function look(dt) {
  if (playing) { ME.yaw -= input.look.x; ME.pitch = clamp(ME.pitch - input.look.y, -1.45, 1.45); }
  const out = ME.third || ME.st === 1 || ME.st === 3; camK = lerp(camK, out ? 1 : 0, 1 - Math.exp(-9 * dt)); if (!out && camK < 0.03) camK = 0; if (ME.third) camK = 1; aim(); shake = Math.max(0, shake - dt * 1.6);
  if (camK > 0) { const p = Math.min(ME.pitch, 0.5); tmp.set(Math.sin(ME.yaw) * Math.cos(p), -Math.sin(p) + 0.18, Math.cos(ME.yaw) * Math.cos(p)).normalize(); const d = Math.min(4.6 * camK, Math.max(0.4, reach(eye, tmp, 4.8) - 0.25)); camera.position.copy(eye).addScaledVector(tmp, d); camera.position.y = Math.max(camera.position.y, terrain(camera.position.x, camera.position.z) + 0.25); } else { camera.position.copy(eye); if (!ME.air && ME.st === 0) camera.position.y += Math.sin(clock * 11) * 0.022 * clamp(ME.sp / 5, 0, 1.2); }
  camera.rotation.set(ME.pitch + rnd(-1, 1) * shake * 0.05, ME.yaw + rnd(-1, 1) * shake * 0.05, rnd(-1, 1) * shake * 0.05 + (ME.f & 2 ? Math.sin(clock * 13) * 0.006 : 0), 'YXZ');
  // hands
  vm.visible = camK < 0.2 && playing; meView.root.visible = playing && !vm.visible; vmT += dt; kick = Math.max(0, kick - dt * 5); skin.color.set(ME.f & 2 ? '#453a36' : '#ffffff'); const b = clamp(ME.sp / 5, 0, 1.2), bx = Math.sin(clock * 5.5) * 0.012 * b, by = Math.abs(Math.cos(clock * 5.5)) * 0.014 * b, w = ME.w, fist = w === 'fist', nar = clamp(camera.aspect, 0.55, 1.2) / 1.2;
  vmR.position.set(0.3 * nar + bx, -0.27 - by, -0.5); vmR.rotation.set(0, 0.1, 0); vmL.position.set(-0.3 * nar + bx, -0.27 + by, -0.48); vmL.rotation.set(0, -0.1, 0); vmL.visible = fist || w === 'flame'; vmTool.position.set(0, fist ? 0 : 0.02, -0.02); vmTool.rotation.set(0, 0, 0);
  if (fist && vmT < 0.3) { const q = Math.sin((vmT / 0.3) * Math.PI), m = side ? vmR : vmL; m.position.x *= 1 - 0.75 * q; m.position.z -= 0.42 * q; m.position.y += 0.15 * q; }
  else if (w === 'gun') { vmR.position.x *= 0.75; vmR.rotation.x = kick * 0.45; vmR.position.z += kick * 0.07; if (ammo.reload > 0) vmR.rotation.x = -Math.sin((ammo.reload / 1.2) * Math.PI) * 0.9; }
  else if (w === 'flame') { vmR.position.x *= 0.8; vmL.position.set(0.05, -0.27, -0.85); vmR.position.y += ME.fire * rnd(-0.004, 0.004); }
  else if (!fist) { vmTool.rotation.x = 0.85; if (vmT < 0.36) { const q = clamp(vmT / 0.36, 0, 1), e = Math.sin(q * Math.PI); vmR.rotation.set(lerp(0.5, -0.75, q) * e * 1.2, lerp(-0.9, 1.35, q), 0.5 * e); vmR.position.x = lerp(0.42, -0.2, q) * nar + 0.1 * (1 - e); vmR.position.y += 0.12 * e; vmR.position.z -= 0.16 * e; vmTool.rotation.x = 0.85 - 0.75 * e; } }
}

// ---- the rest of the world, every frame
let sendT = 0, lootSpin = 0; const lamp = new THREE.PointLight('#ffcf8a', 0, 9, 1.4); scene.add(lamp); const muzzle = new V3();
function others(dt) {
  const seen = new Set(); folk = playing ? [{ id: net.myId, x: ME.x, y: ME.y, z: ME.z, sp: ME.sp }] : [];
  for (const p of net.peers()) { const a = p.state?.a; if (!Array.isArray(a) || a.length < 11 || a.some((v) => !Number.isFinite(v))) continue; const m = mate(p); seen.add(p.id); const x = clamp(a[0] / 100, -EDGE - 1, EDGE + 1), z = clamp(a[1] / 100, -EDGE - 1, EDGE + 1), y = clamp(a[2] / 100, -5, 40), k = m.first || Math.hypot(x - m.x, z - m.z) > 9 ? 1 : 1 - Math.exp(-13 * dt), ox = m.x, oz = m.z; m.x += (x - m.x) * k; m.y += (y - m.y) * k; m.z += (z - m.z) * k; m.yaw = turn(m.yaw, a[3] / 100, k); if (k < 1) m.sp += (Math.hypot(m.x - ox, m.z - oz) / dt - m.sp) * Math.min(1, dt * 9);
    m.st = a[5]; m.f = a[6]; m.pts = a[10]; const w = ORDER[a[7]] || 'fist'; m.v.hold(w); if (m.sw !== a[8]) { if (!m.first) { m.v.swing(); audio.play('whoosh', m, 0.6); } m.sw = a[8]; } m.first = false; m.v.root.position.set(m.x, m.y, m.z); m.v.root.rotation.y = m.yaw; m.v.pose(dt, { st: m.st, sp: m.sp, f: m.f, pitch: a[4] / 100, w }, clock); if (a[9]) { tmp.set(-Math.sin(m.yaw), a[4] / 100, -Math.cos(m.yaw)).normalize(); muzzle.set(m.x, m.y + 1.35, m.z).addScaledVector(tmp, 1); fx.flame(muzzle, tmp); } if (m.f & 2 && Math.random() < dt * 14) fx.smoke({ x: m.x, y: m.y + 1.2, z: m.z }); folk.push({ id: p.id, x: m.x, y: m.y, z: m.z, sp: m.sp }); }
  for (const [id, m] of mates) if (!seen.has(id)) { m.v.dispose(); mates.delete(id); }
  if (net.isHost) { critters.step(dt); for (let i = breads.length - 1; i >= 0; i--) if ((breads[i].t -= dt) < 0 || breads[i].n <= 0) breads.splice(i, 1); for (let i = 0; i < loot.length; i++) if (!loot[i] && (lootT[i] -= dt) < 0) { const miss = [1, 2, 3, 4, 5].filter((k) => !loot.includes(k)); loot[i] = miss.length ? pick(miss) : 1 + Math.floor(Math.random() * 5); } } else critters.follow(dt);
  critters.list.forEach((c, i) => { const v = views[i]; v.root.position.set(c.x, c.y, c.z); if (c.kind === 'npc') { if (c.st === 7) v.root.position.y = WATER - 0.95; v.root.rotation.y = c.yaw; v.hold && c.f & 4 && Math.random() < dt * 2 && v.swing(); v.pose(dt, { st: c.st === 3 ? 1 : c.st === 4 ? 4 : c.st === 7 ? 2 : 0, sp: c.sp, f: c.f, pitch: 0 }, clock); } else { v.root.rotation.y = c.yaw + Math.PI / 2; c.air = c.y > ground(c.x, c.z, c.y) + 0.3; v.pose(dt, c, clock); } if (c.f & 2 && Math.random() < dt * 14) fx.smoke(mid(c)); if (c.f & 8 && Math.random() < dt * 0.8) fx.hearts({ x: c.x, y: c.y + 0.8, z: c.z }, 1); if (c.st === 4 && Math.random() < dt * 7) fx.add({ x: c.x + Math.cos(clock * 6) * 0.3, y: c.y + (c.kind === 'npc' ? 2 : 0.8), z: c.z + Math.sin(clock * 6) * 0.3, k: 2, c: '#ffe14a', s: 0.09, l: 0.6, vr: 4 }); });
  { const h = HUTS.reduce((a, q) => (Math.hypot(q.x - ME.x, q.z - ME.z) < Math.hypot(a.x - ME.x, a.z - ME.z) ? q : a)); lamp.position.set(h.x, terrain(h.x, h.z) + 2.4, h.z); lamp.intensity = Math.hypot(h.x - ME.x, h.z - ME.z) < 22 ? 14 : 0; } lootSpin += dt; lootV.forEach((l, i) => { if (l.id !== loot[i]) { l.id = loot[i]; l.h.clear(); if (l.id) { const m = tool(LOOT[l.id]); m.position.z = 0.28; m.scale.setScalar(0.85); l.h.add(m); } } l.g.visible = !!l.id; l.h.rotation.y = lootSpin + i; l.h.position.y = 0.05 + Math.sin(lootSpin * 2 + i) * 0.04; });
  breadV.forEach((m, i) => { const b = breads[i]; m.visible = !!b; if (b) m.position.set(b.x, (pondAt(b.x, b.z) < 0.97 ? Math.max(WATER, ground(b.x, b.z, 1)) : ground(b.x, b.z, 1)) + 0.04, b.z); });
  if (Math.random() < dt * 40) { const s = rnd(6.28), r = rnd(0.35); fx.add({ x: FIRE.x + Math.cos(s) * r, y: FIRE.y + 0.25, z: FIRE.z + Math.sin(s) * r, vy: rnd(1, 2.4), c: pick(['#ff7a18', '#ffb52e', '#ff4d12']), s: rnd(0.12, 0.24), gs: -0.1, l: rnd(0.4, 0.8), a: 0.8, add: 0.85 }); }
  sendT -= dt; if (sendT < 0) { sendT = 0.05; net.setMe({ a: [ME.x * 100, ME.z * 100, ME.y * 100, (ME.yaw % 6.2832) * 100, ME.pitch * 100, ME.st, ME.f, ORDER.indexOf(ME.w), ME.sw % 1000, ME.fire, ME.pts].map(Math.round) }); if (net.isHost && net.status === 'joined') net.setWorld({ c: critters.pack(), l: loot.join(''), b: breads.map((b) => [Math.round(b.x * 10), Math.round(b.z * 10)]) }); }
}
// ---- pick up, map, scores
let hudT = 0, near = -1; const mc = $('map'), mx = mc.getContext('2d');
function hud(dt) {
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on'); near = -1; let m = 1.9; waiting -= dt;
  SPOTS.forEach(([x, y, z], i) => { const d = Math.hypot(x - ME.x, z - ME.z); if (loot[i] && d < m && Math.abs(y - ME.y - 0.9) < 1.6 && !(bag[LOOT[loot[i]]] && loot[i] !== 5 && loot[i] !== 2 && loot[i] !== 3)) { m = d; near = i; } });
  $('use').hidden = near < 0; if (near >= 0) $('useT').textContent = `${ITEMS[LOOT[loot[near]]].name} pakken`; if (near >= 0 && input.hit('KeyE', 'KeyF') && waiting <= 0) { waiting = 0.6; net.send('pak', near, 'host'); }
  if ((hudT -= dt) > 0) return; hudT = 0.12; const S = 132, k = S / 2 / EDGE, P = (x, z) => { const s = Math.sin(ME.yaw), c = Math.cos(ME.yaw), dx = (x - ME.x) * k * 1.7, dz = (z - ME.z) * k * 1.7; return [S / 2 + dx * c - dz * s, S / 2 + dx * s + dz * c]; };
  mx.clearRect(0, 0, S, S); mx.save(); mx.beginPath(); mx.arc(S / 2, S / 2, S / 2 - 2, 0, 7); mx.clip(); mx.fillStyle = '#5f8f3a'; mx.fillRect(0, 0, S, S); const dot = (x, z, r, c) => { const [a, b] = P(x, z); mx.fillStyle = c; mx.beginPath(); mx.arc(a, b, r, 0, 7); mx.fill(); }; dot(POND.x, POND.z, 13.5 * k * 1.7, '#5fb4cf'); dot(TRAMP.x, TRAMP.z, 3, '#2e5fd0'); const edge = (x, z) => { let [a, b] = P(x, z); const dx = a - S / 2, dy = b - S / 2, d = Math.hypot(dx, dy), q = Math.min(1, (S / 2 - 9) / d); return [S / 2 + dx * q, S / 2 + dy * q]; };
  HUTS.forEach((h, i) => { const [a, b] = edge(h.x, h.z); mx.fillStyle = '#fff'; mx.fillRect(a - 6, b - 5, 12, 11); mx.fillStyle = ['#b5442f', '#2f6f8f', '#d89a2b', '#3f7a2c'][i]; mx.fillRect(a - 4.5, b - 3.5, 9, 8); }); for (const q of mates.values()) { const [a, b] = edge(q.x, q.z); mx.fillStyle = '#fff'; mx.beginPath(); mx.arc(a, b, 5.5, 0, 7); mx.fill(); mx.fillStyle = q.color; mx.beginPath(); mx.arc(a, b, 4, 0, 7); mx.fill(); } mx.restore(); mx.fillStyle = '#fff'; mx.beginPath(); mx.moveTo(S / 2, S / 2 - 7); mx.lineTo(S / 2 + 5, S / 2 + 5); mx.lineTo(S / 2 - 5, S / 2 + 5); mx.fill();
  $('score').replaceChildren(...[{ name: myName(), pts: ME.pts, color: net.color }, ...mates.values()].sort((a, b) => (b.pts || 0) - (a.pts || 0)).map((p) => { const l = document.createElement('li'), b = document.createElement('b'); l.textContent = p.name; l.style.setProperty('--c', p.color); b.textContent = p.pts || 0; l.append(b); return l; }));
}
function keys() { const own = ORDER.filter((k) => bag[k]); for (let i = 0; i < own.length; i++) if (input.hit('Digit' + (i + 1))) equip(own[i]); const n = (input.hit('next', 'KeyQ') ? 1 : 0) - (input.hit('prev') ? 1 : 0); if (n) equip(own[(own.indexOf(ME.w) + n + own.length) % own.length]); if (input.hit('KeyV')) ME.third = !ME.third; if (input.hit('KeyT') && ME.st !== 1) ME.dance = !ME.dance; if (input.hit('KeyR') && ammo.gun < 8 && ME.w === 'gun' && ammo.reload <= 0) { ammo.reload = 1.2; audio.play('click', null, 0.6); drawBag(); } if (input.hit('Tab')) $('todo').classList.toggle('shut'); if (input.hit('pause', 'KeyP')) menu(true); }

// ---- the loop
let slow = 0, frames = 0;
function step(dt) {
  clock += dt; if (playing) { keys(); act(dt); } moveMe(dt); others(dt);
  if (playing) { look(dt); if (ME.fire) { muzzle.set(0.2, -0.18, -1.15); if (vm.visible) camera.localToWorld(muzzle); else muzzle.copy(eye).addScaledVector(dir, 1.1); fx.flame(muzzle, dir); } if (ME.f & 2 && Math.random() < dt * 9) fx.smoke({ x: ME.x - dir.x * -0.7, y: ME.y + 0.9, z: ME.z - dir.z * -0.7 }); meView.hold(ME.w); if (vmT < dt * 1.5) meView.swing(); meView.root.position.set(ME.x, ME.y, ME.z); meView.root.rotation.y = ME.yaw; meView.pose(dt, { st: ME.st, sp: ME.sp, f: ME.f, pitch: ME.pitch, w: ME.w }, clock); if (ME.st === 3 && Math.random() < dt * 3) fx.hearts({ x: ME.x, y: ME.y + 2, z: ME.z }, 1); hud(dt); }
  else { const a = clock * 0.05 + 0.9; camera.position.set(POND.x + Math.cos(a) * 12, 3.1, POND.z + Math.sin(a) * 12); camera.lookAt(POND.x - Math.cos(a) * 14, 1.4, POND.z - Math.sin(a) * 14); vm.visible = false; meView.root.visible = net.status === 'joined' || started; meView.root.position.set(ME.x, ME.y, ME.z); }
  audio.ear.x = playing ? ME.x : camera.position.x; audio.ear.z = playing ? ME.z : camera.position.z; audio.ear.yaw = ME.yaw; audio.update(dt); fx.update(dt); world.update(dt, playing ? tmp.set(ME.x, 0, ME.z) : tmp.set(POND.x, 0, POND.z)); input.clear();
}
let last = performance.now(); function frame(n) { requestAnimationFrame(frame); const raw = (n - last) / 1000; last = n; if (window.__MANUAL) return; step(clamp(raw, 0.001, 0.05)); renderer.render(scene, camera); if (raw < 0.2) { slow += raw; if (++frames === 90) { const f = 90 / slow; if (f < 50 && dpr > (low ? 0.75 : 1)) { dpr = Math.max(low ? 0.75 : 1, dpr * 0.84); size(); } frames = 0; slow = 0; } } }

// ---- menu
let started = false; const msg = (t) => { $('msg').textContent = t; };
function menu(open) { playing = !open; document.body.dataset.state = open ? 'menu' : 'play'; if (open) { audio.flame(0); input.stop(); ME.fire = 0; $('solo').textContent = started ? 'Verder spelen' : 'Alleen spelen'; room(); } else { started = true; input.on = true; audio.start(); store.set('naam', $('nick').value.trim()); net.setName(myName()); dress(); drawBag(); if (!input.touch) input.lock(); } }
const link = () => location.href.split('#')[0] + '#' + net.code; function room() { const j = net.status === 'joined'; $('room').hidden = !j; $('join').hidden = j; $('leave').hidden = !j; if (j) { $('code').textContent = net.code; $('link').value = link(); } }
async function go(f) { audio.start(); net.setName(myName()); for (const b of document.querySelectorAll('#panel button')) b.disabled = true; msg('Verbinden'); const ok = await f(); for (const b of document.querySelectorAll('#panel button')) b.disabled = false; msg(ok ? '' : net.message || 'Dat lukte niet. Probeer het nog eens.'); room(); if (ok) { dress(); history.replaceState(null, '', '#' + net.code); } return ok; }
input.onLost = () => { if (playing) menu(true); }; $('solo').onclick = () => menu(false); $('make').onclick = async () => { if (await go(() => net.create())) msg('Stuur de link naar je vrienden en ga alvast het park in.'); };
$('joinF').onsubmit = async (e) => { e.preventDefault(); $('codeI').blur(); if (await go(() => net.join($('codeI').value))) menu(false); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText(link()); $('copy').textContent = 'Gekopieerd'; } catch { $('link').select(); } setTimeout(() => { $('copy').textContent = 'Kopieer link'; }, 1800); };
$('leave').onclick = async () => { await net.leave(); history.replaceState(null, '', location.pathname + location.search); room(); dress(); };
$('sens').oninput = () => { input.sens = +$('sens').value; store.set('gevoelig', input.sens); }; $('snd').onchange = () => { audio.set($('snd').checked); store.set('geluid', $('snd').checked); }; $('todoB').onclick = () => $('todo').classList.toggle('shut'); addEventListener('keydown', (e) => { if (e.code === 'Escape' && playing) menu(true); });
$('nick').value = store.get('naam', ''); $('sens').value = input.sens = store.get('gevoelig', 1); $('snd').checked = store.get('geluid', true); audio.set($('snd').checked); let lastSt = ''; net.onStatus((s, m) => { if (lastSt === 'joined' && s !== 'joined' && m) toast(m, 6); lastSt = s; if (!playing) room(); });
const inv = location.hash.slice(1).toUpperCase(); if (/^[A-Z]{4}$/.test(inv)) { $('codeI').value = inv; msg('Je bent uitgenodigd. Vul je naam in en kies Meedoen.'); }
if (matchMedia('(max-width:760px),(max-height:480px)').matches) $('todo').classList.add('shut');
if (!/uitgenodigd/.test($('msg').textContent)) msg(''); drawTasks(); drawBag(); step(0.016); renderer.render(scene, camera); menu(true); document.body.classList.add('ready'); requestAnimationFrame(frame);
window.__park = { ME, bag, ammo, critters, net, loot, breads, mates, step, equip, menu, input, renderer, scene, camera, struck, did, done, fx, SPOTS, HUTS, POND, TRAMP, drawBag, render: () => renderer.render(scene, camera) };
