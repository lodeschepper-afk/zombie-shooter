// The goal of the game: save the party. Stage 1: find five stolen things. Stage 2: Koning Gerrit. Stage 3: the party. Only the host runs step().
import { ground } from './world.js';
import { FEAST } from './models.js';
import { pick, rnd } from './kit.js';
export const DAMAGE = { fist: 1, bat: 2, chick: 1.5, bread: 0, flame: 1, knife: 1.5, axe: 3, drum: 0.7, shotgun: 3, rifle: 2, bayonet: 2, heavy: 3, lightning: 3, minigun: 0.7, rpg: 7, gold: 4 }, PARTY = 45;
export function createGoal(api) { // api: critters (list), players(), emit(type, data), to(id, type, data)
  // s stage, r party number, hp and mx of the king, t seconds left, it: per thing [state, a, b]: 0 on animal a, 1 on the ground at a,b, 2 carried by player a, 3 on the table
  const G = { s: 0, r: 0, hp: 0, mx: 1, t: 3, it: FEAST.map(() => [3, 0, 0]) }, L = api.critters.list, gans = L.findIndex((c) => c.kind === 'goose'); let think = 0;
  const has = (id) => G.it.findIndex((q) => q[0] === 2 && q[1] === id), left = () => G.it.filter((q) => q[0] !== 3).length;
  function start() { G.s = 1; G.r++; G.hp = 0; const used = new Set(), take = (f) => { const l = L.filter((c) => f(c) && !used.has(c.i)), c = pick(l); used.add(c.i); return c.i; }, who = [(c) => c.kind === 'rabbit', (c) => c.kind === 'bird', (c) => c.kind === 'duck', (c) => c.i === L.length - 2, (c) => c.kind === 'bird'].sort(() => Math.random() - 0.5); G.it = who.map((f) => [0, take(f), 0]); api.emit('steel', [G.r]); }
  const lay = (j, x, z) => { G.it[j] = [1, Math.round(x * 10), Math.round(z * 10)]; };
  function drop(id) { const j = has(id), p = api.players().find((q) => q.id === id); if (j < 0) return; if (p) lay(j, p.x + rnd(-1, 1), p.z + rnd(-1, 1)); else lay(j, rnd(-6, 6), 30); }
  return { G, gans, has, start, drop,
    hit(i, k) { const j = G.it.findIndex((q) => q[0] === 0 && q[1] === i), c = L[i]; if (G.s === 1 && j >= 0) { lay(j, c.x, c.z); api.emit('valt', [j, i]); } if (G.s === 2 && i === gans && G.hp > 0) { G.hp = Math.max(0, G.hp - (DAMAGE[k] || 1)); if (!G.hp) { G.s = 3; G.t = PARTY; c.f &= ~20; c.ang = 0; c.vy = 13; c.st = 3; api.emit('feest', [G.r]); } } },
    take(j, id) { if (G.s !== 1 || !G.it[j] || G.it[j][0] !== 1 || has(id) >= 0) return; G.it[j] = [2, id, 0]; api.emit('draagt', [j, id]); },
    bring(id) { const j = has(id); if (j < 0) return; G.it[j] = [3, 0, 0]; api.emit('gebracht', [j, id, left()]); if (!left()) { G.s = 2; G.mx = G.hp = Math.round(22 + api.players().length * 16 + G.r * 6); const c = L[gans]; c.f = 16; c.st = 0; c.cool = 0; think = 2.5; api.emit('koning', [G.mx]); } },
    step(dt) {
      if (!api.players().length) return; const c = L[gans];
      if (G.s !== 2) c.f &= ~16;
      if (G.s === 0) { if ((G.t -= dt) < 0) start(); }
      else if (G.s === 1) { for (let j = 0; j < G.it.length; j++) if (G.it[j][0] === 2 && !api.players().some((p) => p.id === G.it[j][1])) lay(j, rnd(-6, 6), 30); }
      else if (G.s === 2) { c.f |= 16; if ((think -= dt) < 0 && c.st !== 3 && c.st !== 4 && !(c.f & 4)) { think = rnd(1, 2.4); const p = api.players().reduce((a, q) => (Math.hypot(q.x - c.x, q.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? q : a)); c.by = p.id; c.f |= 4; c.f &= ~11; c.ang = 9; } }
      else if ((G.t -= dt) < 0) { G.s = 0; G.t = 8; }
    },
    pack: () => [G.s, G.r, Math.round(G.hp * 10), G.mx, Math.round(G.t), ...G.it],
    unpack(a) { if (!Array.isArray(a) || a.length !== 5 + FEAST.length || a.slice(0, 5).some((v) => !Number.isFinite(v)) || a.slice(5).some((q) => !Array.isArray(q) || q.length !== 3)) return; [G.s, G.r, G.hp, G.mx, G.t] = a; G.hp /= 10; G.mx = Math.max(1, G.mx); G.it = a.slice(5); },
    /** Where thing j is now, or null when it stands on the table. */
    where(j) { const [s, a, b] = G.it[j]; if (s === 0) { const c = L[a]; return c && { x: c.x, y: c.y + { bird: 0.42, duck: 0.4, rabbit: 0.42, npc: 1.95, goose: 1.2 }[c.kind], z: c.z, yaw: c.yaw, s: { bird: 0.62, duck: 0.8, rabbit: 0.8 }[c.kind] || 1 }; } if (s === 1) return { x: a / 10, y: Math.max(ground(a / 10, b / 10, 1), -0.55), z: b / 10, yaw: 0, s: 1, loose: 1 }; if (s === 2) { const p = api.players().find((q) => q.id === a); return p && { x: p.x, y: p.y + 1.95, z: p.z, yaw: 0, s: 0.9, by: a }; } return null; } };
}
