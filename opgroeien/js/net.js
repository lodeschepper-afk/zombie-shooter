import { FFA, FLAGS, HILLS, STAGE, STAGES, keyOf } from './stage.js';
import { p2pTransport, BROKERS } from './net-p2p.js';

// Co-op networking over presence only: every peer keeps one small absolute state object that all others see.
// Intermediate states may be lost, so events travel as a window of unacknowledged entries inside that object.
//
// Wire format of one peer's presence:
//   j  session id (new for every join)        n  name
//   h  [epoch, hostId, hostSession]           m  member list [[id, session, seat]] (host only)
//   s  player state                           w  world state (host only)
//   e  events [[seq, to, type, data]]         a  rows [[peerId, peerSession, acknowledged, start]]
//   t  heartbeat                              c  1 while still creating or joining
//   u  1 when the world was left out this time
const EVENT_MAX = 900, QUEUE_MAX = 600;
export const MAX_PLAYERS = 9;
const SEND_MS = 40, BEAT_MS = 1000, STALE_MS = 5000, GONE_MS = 1500, LAPSE_MS = 10000;
// The number is the version of the game: raise it whenever old and new pages must not share a room.
const PREFIX = 'groei6-', LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
export const PLAYER_COLORS = ['#ffb347', '#6fc3ff', '#9be36b', '#ff8fa3', '#c9a2ff', '#ffe45c', '#5fe0cf', '#ff7a4a', '#d9dde2'];

// ---- compact numbers: each value takes a fixed number of URL-safe base64 characters (6 bits each) ----
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const REV = new Int8Array(128).fill(-1); for (let i = 0; i < 64; i++) REV[B64.charCodeAt(i)] = i;
/** Packs non-negative integers; widths[i] is the number of characters of values[i] (widths repeat). */
export function packInts(values, widths) {
  let s = '';
  for (let i = 0; i < values.length; i++) {
    const w = widths[i % widths.length], max = 64 ** w - 1;
    let v = Math.round(values[i]); v = v > 0 ? Math.min(v, max) : 0; // NaN becomes 0
    let part = ''; for (let k = 0; k < w; k++) { part = B64[v % 64] + part; v = Math.floor(v / 64); }
    s += part;
  }
  return s;
}
/** Reverse of packInts for a whole string. Returns null when the string is malformed. */
export function unpackInts(str, widths, out = []) {
  out.length = 0; if (typeof str !== 'string') return null;
  for (let p = 0, i = 0; p < str.length; i++) {
    const w = widths[i % widths.length]; if (p + w > str.length) return null;
    let v = 0; for (let k = 0; k < w; k++) { const c = str.charCodeAt(p++), d = c < 128 ? REV[c] : -1; if (d < 0) return null; v = v * 64 + d; }
    out.push(v);
  }
  return out;
}

const enc = new TextEncoder();
const bytes = (o) => { const s = JSON.stringify(o); return s === undefined ? 0 : enc.encode(s).length; };
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const isId = (s) => typeof s === 'string' && s.length > 0 && s.length <= 64;
const isInt = (n) => Number.isInteger(n) && n >= 0 && n < 1e9;
const TYPE = /^[A-Za-z][\w-]{0,23}$/;
const cleanName = (s) => (typeof s === 'string' ? s.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, 14) : '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const token = () => { const a = crypto.getRandomValues(new Uint8Array(8)); let s = ''; for (const b of a) s += B64[b & 63]; return s; };
const now = () => performance.now();

const TEXT = {
  noRoom: "Playing together doesn't work here.",
  noClaude: "The code field is locked: playing together only works here if you're signed in to Claude and the owner invited you personally. A public link isn't enough.",
  noServer: 'No connection for playing together. Check your internet and try again.',
  notFound: 'No game found with this code. Both refresh the page and try again.', full: 'This game is full. Nine players is the maximum.',
  badCode: 'A code has four letters.', failed: "Couldn't connect. Try again.", lost: "The connection was lost. You're playing on solo.",
};

export function createNet() {
  const subs = { status: [], host: [], left: [], world: [], event: [] };
  const fire = (k, ...a) => { for (const f of subs[k]) try { f(...a); } catch (e) { console.error(e); } };
  const sub = (k) => (cb) => { subs[k].push(cb); return () => { const i = subs[k].indexOf(cb); if (i >= 0) subs[k].splice(i, 1); }; };

  let transport = null, mode = 'none', room = null, unsub = null, initP = null, timer = 0, attempt = 0;
  const noRoom = () => (mode === 'claude' ? TEXT.noClaude : TEXT.noRoom);
  let status = 'off', message = '', code = '', name = '';
  let me = 'solo', session = '', joined = false, asking = false;
  let host = { e: 0, id: '', j: '' }, wasHost = true, hostLostAt = 0, refusedAt = 0, offlineAt = 0;
  let members = [];               // [{id, j, seat}], kept by everybody so that any member can take over
  let found = null;
  const recs = new Map();         // id -> record of another member
  const queue = []; let seq = 0;  // the sequence number never restarts while the page lives
  let myState = {}, myWorld = null, world = null, dirty = true, worldNew = true, worldAt = 0, lastSend = 0, lastBeat = 0, beat = 0, sentKeys = {};
  const stats = { sent: 0, bytes: 0, maxBytes: 0, events: 0, received: 0, queued: 0, oversize: 0, noWorld: 0, lapsed: 0 };

  function setStatus(s, m = '') { if (s === status && m === message) return; status = s; message = m; fire('status', s, m); }
  const amHost = () => !joined || host.id === me;
  function checkHost() { const h = amHost(); if (h !== wasHost) { wasHost = h; fire('host', h); } }
  const seatOf = (id) => members.find((m) => m.id === id)?.seat ?? 0;

  // ------------------------------------------------------------ reading others
  function valid(p) { // cheap shape check of a raw peer entry
    if (!p || !isId(p.peer) || p.kind === 'agent' || !isObj(p.presence)) return null;
    const s = p.presence; return isId(s.j) && s.j.length <= 16 ? s : null;
  }
  function readHost(s) {
    const h = s.h; return Array.isArray(h) && isInt(h[0]) && h[0] > 0 && isId(h[1]) && typeof h[2] === 'string' ? h : null;
  }
  const better = (e, id) => e > host.e || (e === host.e && host.id !== '' && id < host.id);
  function readMembers(m) {
    if (!Array.isArray(m) || m.length > MAX_PLAYERS) return null;
    const out = [], seats = new Set();
    for (const r of m) {
      if (!Array.isArray(r) || !isId(r[0]) || typeof r[1] !== 'string' || !(Number.isInteger(r[2]) && r[2] >= 0 && r[2] < MAX_PLAYERS) || seats.has(r[2]) || out.some((o) => o.id === r[0])) return null;
      seats.add(r[2]); out.push({ id: r[0], j: r[1], seat: r[2] });
    }
    return out;
  }
  const raw = new Map(); // id -> latest valid peer entry, me excluded
  function refresh() {
    raw.clear(); let list; try { list = room.peers(); } catch { list = []; }
    for (const p of list) {
      if (p && p.sameTab) { if (isId(p.peer)) me = p.peer; continue; }
      const s = valid(p); if (s) raw.set(p.peer, s);
    }
  }

  function onChange() { if (!room) return; refresh(); if (joined) process(); }

  function drop(id, notify = true) {
    if (!recs.delete(id)) return; dirty = true;
    if (notify) fire('left', id);
  }
  function process() {
    const t = now();
    // 1. who is host
    for (const [id, s] of raw) {
      if (s.c || !members.some((m) => m.id === id && m.j === s.j)) continue;
      const h = readHost(s);
      if (h && better(h[0], h[1]) && (h[1] === me ? h[2] === session : true)) { host = { e: h[0], id: h[1], j: h[2] }; hostLostAt = 0; dirty = true; }
    }
    // 2. member list: the host admits, everybody else copies the host's list
    if (host.id === me) {
      const before = members.length; members = members.filter((m) => m.id === me || recs.has(m.id) || (raw.get(m.id)?.j === m.j));
      if (members.length !== before) dirty = true;
      for (const [id, s] of raw) {
        const known = members.find((m) => m.id === id);
        if (known) { if (known.j !== s.j) { drop(id); known.j = s.j; dirty = true; } continue; }
        if (s.q !== 1 || members.length >= MAX_PLAYERS) continue;
        let seat = 0; while (members.some((m) => m.seat === seat)) seat++;
        members.push({ id, j: s.j, seat }); dirty = true;
      }
    } else {
      const hs = raw.get(host.id), list = hs && hs.j === host.j && !hs.c ? readMembers(hs.m) : null;
      if (list) {
        const listed = list.some((m) => m.id === me && m.j === session);
        if (listed) { members = list; refusedAt = 0; if (asking) { asking = false; dirty = true; } }
        else { // dropped while we were unreachable: ask to come back
          if (!asking) { asking = true; dirty = true; }
          if (list.length >= MAX_PLAYERS) { refusedAt ||= t; if (t - refusedAt > 4000) { lost(); return; } } else refusedAt = 0;
        }
      }
    }
    // 3. records of the members
    for (const m of members) {
      if (m.id === me) continue;
      const s = raw.get(m.id); let r = recs.get(m.id);
      if (r && r.j !== m.j) { drop(m.id); r = null; }
      if (!s || s.j !== m.j) continue;
      if (!r) { r = { id: m.id, j: m.j, name: '', state: null, last: -1, acked: seq, s: null, at: t, goneAt: 0, lapsed: false }; recs.set(m.id, r); dirty = true; }
      r.goneAt = 0; if (r.s !== s) { r.s = s; r.at = t; if (r.lapsed) { r.lapsed = false; r.acked = seq; dirty = true; } read(r, s); if (!room) return; }
    }
    for (const [id, r] of recs) if (!members.some((m) => m.id === id && m.j === r.j)) drop(id);
      else if (!raw.has(id)) { if (room.gone?.(id)) r.goneAt = t - GONE_MS - 1; else if (!r.goneAt) r.goneAt = t; }
    checkHost();
  }
  function read(r, s) {
    const nm = cleanName(s.n); if (nm) r.name = nm;
    if (isObj(s.s)) r.state = s.s;
    if (r.id === host.id && isObj(s.w) && s.w !== world && !quitting) { world = s.w; fire('world', world); }
    if (Array.isArray(s.a)) for (const row of s.a.slice(0, 16)) {
      if (!Array.isArray(row) || row[0] !== me || row[1] !== session) continue;
      if (isInt(row[2]) && row[2] <= seq && row[2] > r.acked) r.acked = row[2];
      if (isInt(row[3]) && row[3] > r.last) { r.last = row[3]; dirty = true; }
    }
    if (r.last < 0 || !Array.isArray(s.e)) return; // the sender does not know us yet
    for (const ev of s.e.slice(0, 200)) {
      if (!Array.isArray(ev) || ev[0] !== r.last + 1) continue;
      r.last++; dirty = true;
      const [, to, type, data] = ev;
      if (typeof type !== 'string' || !TYPE.test(type)) continue;
      if (to === 0 || to === me || (to === 'h' && host.id === me)) { stats.received++; fire('event', type, data, r.id); if (!room) return; }
    }
  }

  // ------------------------------------------------------------ time based upkeep
  function upkeep(t) {
    let online = true; try { online = room.connected?.() !== false; } catch { /* treat as online */ }
    if (!online) { // our own short outage says nothing about the others
      offlineAt ||= t; if (t - offlineAt < 15000) { for (const r of recs.values()) { r.at = t; r.goneAt = 0; } hostLostAt = 0; return; }
    } else offlineAt = 0;
    for (const [id, r] of recs) {
      if (r.goneAt && t - r.goneAt > GONE_MS) { drop(id); members = members.filter((m) => m.id !== id); continue; }
      if (t - r.at > LAPSE_MS && !r.lapsed) { r.lapsed = true; stats.lapsed++; dirty = true; }
      if (t - r.at > LAPSE_MS * 3) { drop(id); members = members.filter((m) => m.id !== id); }
    }
    if (host.id !== me) {
      const r = recs.get(host.id), ok = r && !r.goneAt && t - r.at < STALE_MS;
      if (ok) hostLostAt = 0; else if (!hostLostAt) hostLostAt = t;
      else if (t - hostLostAt > (r && !r.goneAt ? 200 : 600)) { // the live member with the lowest seat takes over, the next one if that takes too long
        const live = members.filter((m) => m.id !== host.id && (m.id === me || (recs.has(m.id) && !recs.get(m.id).goneAt && t - recs.get(m.id).at < STALE_MS))).sort((a, b) => a.seat - b.seat);
        const rank = live.findIndex((m) => m.id === me);
        if (rank === 0 || t - hostLostAt > 1200 + Math.max(rank, 0) * 1500) { host = { e: host.e + 1, id: me, j: session }; hostLostAt = 0; dirty = true; }
      }
    }
    // forget events that everybody has
    let min = seq; for (const r of recs.values()) if (!r.lapsed && r.acked < min) min = r.acked;
    if (queue.length && queue[0][0] <= min) { while (queue.length && queue[0][0] <= min) queue.shift(); dirty = true; }
    if (queue.length > QUEUE_MAX) { // someone cannot keep up: they resume from now on, the world state brings them back in step
      for (const r of recs.values()) if (r.acked < seq - QUEUE_MAX / 2) { r.acked = seq; dirty = true; }
    }
    stats.queued = queue.length; checkHost();
  }
  function flush(t) {
    if (!room) return;
    if (t - lastBeat > BEAT_MS) { lastBeat = t; beat = (beat + 1) % 1e6; dirty = true; }
    // Everybody sends to everybody, so the more players, the fewer updates each. The world is the biggest part: over direct connections
    // it goes along with only some of the updates, because whoever gets one without it simply keeps the last.
    const others = recs.size, wait = SEND_MS + Math.max(0, others - 3) * 5, LIMIT = room.limit || 3900;
    if (!dirty || t - lastSend < wait) return;
    lastSend = t; dirty = false;
    const o = { j: session, n: name || 'Player', t: beat, c: joined ? null : 1, q: asking ? 1 : null, h: joined ? [host.e, host.id, host.j] : null, m: null, s: null, w: null, a: null, e: null };
    if (joined) {
      o.s = myState; o.a = []; for (const r of recs.values()) o.a.push([r.id, r.j, Math.max(0, r.last), r.acked]);
      if (host.id === me) { o.m = members.map((m) => [m.id, m.j, m.seat]); if (myWorld && (!room.sparse || (worldNew && t - worldAt >= 45 + others * 7) || t - worldAt > 500)) { o.w = myWorld; worldAt = t; worldNew = false; } else if (myWorld) { o.u = 1; dirty ||= worldNew; } }
    }
    for (const k in o) if (o[k] === null) delete o[k];
    let size = bytes(o);
    if (size > LIMIT - 300 && queue.length) stats.oversize++; // events always get through, if need be at the cost of a world update
    if (size > LIMIT && o.w) { size -= bytes(o.w) + 5; delete o.w; dirty = worldNew = true; stats.noWorld++; }
    if (size > LIMIT) { console.warn('net: player state too large'); size -= bytes(o.s) + 5; delete o.s; }
    const ev = [], fill = () => { let left = LIMIT - size - 6; for (const q of queue) { if (q[4] + 1 > left || ev.length >= 200) break; left -= q[4] + 1; ev.push([q[0], q[1], q[2], q[3]]); } };
    fill();
    if (queue.length && !ev.length && o.w) { size -= bytes(o.w) + 5; delete o.w; dirty = worldNew = true; fill(); }
    if (ev.length) o.e = ev;
    const patch = { ...o }; for (const k in sentKeys) if (!(k in o)) patch[k] = null;
    sentKeys = o;
    size = bytes(o); stats.sent++; stats.bytes = size; stats.maxBytes = Math.max(stats.maxBytes, size);
    room.presence(patch).catch((e) => { if (e?.code === 'invalid_argument') console.warn('net:', e.message); else dirty = true; });
  }
  let ticking = false, quitting = false; // quitting: we said goodbye, what still comes in is no longer for us
  function tick() { if (!room || ticking) return; ticking = true; try { const t = now(); if (joined) upkeep(t); flush(t); } finally { ticking = false; } }

  // ------------------------------------------------------------ rooms
  async function enter(c, ask, where = keyOf(STAGE)) {
    const r = await transport.join(PREFIX + where + '-' + c.toLowerCase());
    room = r; quitting = false; session = token(); joined = false; asking = ask; members = []; recs.clear(); raw.clear(); queue.length = 0;
    host = { e: 0, id: '', j: '' }; hostLostAt = refusedAt = offlineAt = 0; world = null; sentKeys = {}; dirty = true; lastSend = 0;
    unsub = r.onPeers(onChange, (e) => { if (room === r) lost(e); });
    timer = setInterval(tick, 50); tick();
    return r;
  }
  function close() { // back to playing alone
    const r = room; clearInterval(timer); unsub?.(); unsub = null; room = null;
    const gone = joined ? [...recs.keys()] : []; joined = asking = false; recs.clear(); members = []; queue.length = 0; code = ''; me = 'solo'; world = null;
    for (const id of gone) fire('left', id);
    checkHost(); return r;
  }
  function lost(e) {
    const dead = e && ['revoked', 'not_granted', 'capability_disabled', 'capability_removed', 'transform_error'].includes(e.code), was = joined;
    attempt++; close(); if (dead) transport = null;
    setStatus(dead ? 'unavailable' : 'lobby', was ? TEXT.lost : dead ? noRoom() : TEXT.failed);
  }
  const until = async (fn, ms, mine) => { const end = now() + ms; while (now() < end) { if (attempt !== mine || !room) return false; refresh(); if (fn()) return true; await sleep(40); } return false; };
  const leaveRoom = async (r) => { try { await r?.leave(); } catch { /* already gone */ } };
  async function begin() {
    const mine = ++attempt; if (room) { const r = close(); await leaveRoom(r); }
    if (!(await init())) return 0;
    if (mine !== attempt) return 0;
    setStatus('connecting'); return mine;
  }
  function fail(mine, text) { if (mine !== attempt) return; const r = room ? close() : null; leaveRoom(r); setStatus(transport ? 'lobby' : 'unavailable', text); }

  function init() {
    return initP ||= (async () => {
      try {
        if (window.__NET_LOCAL) { mode = 'local'; transport = localTransport(); }
        else if (window.claude) { mode = 'claude'; const shared = await window.claude.use?.('room'); transport = shared ? pageTransport(shared) : null; }
        else if ((location.protocol === 'https:' || window.__NET_BROKERS) && window.WebSocket && crypto.subtle) { mode = 'p2p'; transport = p2pTransport({ brokers: window.__NET_BROKERS || BROKERS, iceServers: window.__NET_ICE }); }
      } catch { transport = null; }
      if (transport) setStatus('lobby'); else setStatus('unavailable', noRoom());
      return !!transport;
    })();
  }
  async function create(fixed) {
    const mine = await begin(); if (!mine) return null;
    try {
      for (let n = 0; n < 6; n++) {
        let c = ''; for (const b of crypto.getRandomValues(new Uint8Array(4))) c += LETTERS[b % LETTERS.length];
        if (window.__NET_CODE) c = window.__NET_CODE(n); if (fixed) c = fixed;
        const r = await enter(c, false);
        if (mine !== attempt) { await leaveRoom(r); return null; }
        if (!(await until(() => me !== 'solo', 8000, mine))) throw new Error('no answer');
        if (await until(() => [...raw.values()].some((s) => s.q !== 1), transport?.slow ? 2200 : 1200, mine)) { close(); await leaveRoom(r); if (fixed) return join(fixed); await sleep(Math.random() * 200); continue; } // taken
        if (mine !== attempt || !room) return null;
        code = c; members = [{ id: me, j: session, seat: 0 }]; host = { e: 1, id: me, j: session };
        joined = true; dirty = true; checkHost(); process(); tick(); setStatus('joined'); return c;
      }
      throw new Error('no free code');
    } catch (e) { fail(mine, e?.code === 'unavailable' ? TEXT.noServer : TEXT.failed); return null; }
  }
  /** Together from one place to the next: whoever was host opens the room again, the others look for it. */
  async function gather(c, first, seat = 0) {
    const t = now(), patience = 22000 + seat * 7000;
    while (!first && now() - t < patience) { if (await join(c, true)) return true; if (status === 'unavailable') return false; await sleep(700); }
    return !!(await create(c));
  }
  /** Is this room playing somewhere else? */
  async function elsewhere(c) {
    for (const S of [FLAGS, HILLS, ...STAGES]) { if (S === STAGE) continue; const mine = await begin(); if (!mine) return null; try { await enter(c, false, keyOf(S)); const ok = await until(() => [...raw.values()].some((s) => !s.c && readHost(s)), transport?.slow ? 6000 : 1500, mine); const r = close(); await leaveRoom(r); if (ok) return S; } catch { return null; } if (mine !== attempt) return null; }
    return null;
  }
  async function join(c, here = false) {
    c = String(c || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (c.length !== 4) { setStatus(status, TEXT.badCode); return false; }
    const mine = await begin(); if (!mine) return false;
    try {
      const r = await enter(c, true);
      if (mine !== attempt) { await leaveRoom(r); return false; }
      if (!(await until(() => me !== 'solo', 8000, mine))) throw new Error('no answer');
      const best = () => { let b = null; for (const [id, s] of raw) { if (s.c) continue; const h = readHost(s); if (h && h[1] === id && h[2] === s.j && (!b || h[0] > b.h[0] || (h[0] === b.h[0] && id < b.h[1]))) { const list = readMembers(s.m); if (list) b = { h, list }; } } return b; };
      if (!(await until(best, transport?.slow ? 8000 : 2500, mine))) { if (!here) { const S = await elsewhere(c); if (S) { found = S; fail(attempt, S === FLAGS ? 'This room is playing Flag Heist, loading' : S === HILLS ? 'This room is playing King of the Hill, loading' : FFA ? 'This room is playing Grow Up, loading' : 'Your team has moved on to another place, loading'); return false; } fail(attempt, TEXT.notFound); return false; } fail(mine, TEXT.notFound); return false; }
      const mineIn = (l) => l.some((m) => m.id === me && m.j === session);
      let fullSince = 0;
      await until(() => { const b = best(); if (!b) return false; if (mineIn(b.list)) return true; if (b.list.length >= MAX_PLAYERS) { fullSince ||= now(); return now() - fullSince > (transport?.slow ? 1200 : 400); } fullSince = 0; return false; }, transport?.slow ? 10000 : 6000, mine);
      if (mine !== attempt || !room) return false;
      const b = best();
      if (!b || !mineIn(b.list)) { fail(mine, b && b.list.length >= MAX_PLAYERS ? TEXT.full : TEXT.failed); return false; }
      code = c; members = b.list; host = { e: b.h[0], id: b.h[1], j: b.h[2] }; joined = true; asking = false; dirty = true;
      checkHost(); process(); tick(); setStatus('joined'); return true;
    } catch (e) { fail(mine, e?.code === 'unavailable' ? TEXT.noServer : TEXT.failed); return false; }
  }
  function nextHost() { return [...recs.values()].filter((r) => !r.goneAt && !r.lapsed && now() - r.at < 2500).sort((a, b) => seatOf(a.id) - seatOf(b.id))[0]; }
  /** Gives the host role to another live player, for example when this tab is hidden. */
  function handover() {
    const n = joined && host.id === me && nextHost(); if (!n) return false;
    host = { e: host.e + 1, id: n.id, j: n.j }; dirty = true; lastSend = 0; world = myWorld; tick(); checkHost(); return true;
  }
  async function leave() {
    attempt++; quitting = true; if (!room) { if (status === 'joined' || status === 'connecting') setStatus('lobby'); return; }
    const h = handover(); clearInterval(timer); if (h) await sleep(120);
    if (!room) return;
    const r = close(); setStatus('lobby'); await leaveRoom(r);
  }

  const api = {
    get mode() { return mode; }, get paths() { return room?.paths?.() || []; },
    get status() { return status; }, get message() { return message; }, get code() { return code; }, get myId() { return me; }, get isHost() { return amHost(); },
    get hostId() { return joined ? host.id : me; }, get world() { return quitting ? null : world; }, get color() { return PLAYER_COLORS[seatOf(me)]; }, get seat() { return seatOf(me); }, stats,
    onStatus: sub('status'), onHostChange: sub('host'), onPeerLeft: sub('left'), onWorld: sub('world'), onEvent: sub('event'),
    init, create, join, gather, leave, handover, /** the place where the room of the last join turned out to be */ get found() { return found; },
    setName(n) { n = cleanName(n); if (n !== name) { name = n; dirty = true; } },
    /** Other players. `age` is the number of milliseconds since their last change; the array is new, the states are shared. */
    peers() { const t = now(), out = []; if (joined) for (const m of members) { const r = recs.get(m.id); if (r) out.push({ id: r.id, name: r.name || 'Player', color: PLAYER_COLORS[m.seat], state: r.state, age: t - r.at }); } return out; },
    setMe(o) { if (isObj(o)) { myState = { ...o }; dirty = true; } },
    setWorld(o) { if (isObj(o) && amHost()) { myWorld = { ...o }; dirty = worldNew = true; } },
    /** The seat of a member, -1 for anybody else; and back. Short names for players inside the world state. */
    seatIndex(id) { return joined ? members.find((m) => m.id === id)?.seat ?? -1 : -1; }, idAt(seat) { return members.find((m) => m.seat === seat)?.id || ''; },
    /** Returns false when the event is invalid. Sent to 'host' while being the host, it is delivered locally at once. */
    send(type, data = null, to) {
      if (!TYPE.test(type)) return false;
      if (to === me || (to === 'host' && amHost())) { fire('event', type, data, me); return true; }
      if (!joined || !recs.size) return true;
      let copy; try { copy = JSON.parse(JSON.stringify(data)); } catch { return false; }
      const ev = [seq + 1, to === 'host' ? 'h' : to === undefined || to === null ? 0 : to, type, copy]; const n = bytes(ev);
      if (n > EVENT_MAX) { console.warn('net: event too large', type); return false; }
      ev.push(n); seq++; queue.push(ev); stats.events++; dirty = true; return true;
    },
    update() { tick(); },
  };
  return api;
}

// ---- game rooms inside the one room that everybody on the page shares. Named rooms are not offered to every page, so each player
// carries the code of their game room in presence field `r`, and only players with the same code see each other. ----
function pageTransport(shared) {
  return {
    async join(name) {
      let open = true; const used = new Set();
      const same = (p) => p && (p.sameTab || p.presence?.r === name);
      await shared.presence({ r: name });
      return {
        name, peers: () => shared.peers().filter(same), connected: () => shared.connected(),
        gone: (id) => shared.peers().some((p) => p.peer === id && p.presence?.r !== name), // still on the page, but left this game
        async presence(patch) { if (!open) return; for (const k in patch) used.add(k); await shared.presence({ ...patch, r: name }); },
        onPeers: (f, onError) => shared.onPeers(() => { if (open) f(); }, onError),
        async leave() { if (!open) return; open = false; const clear = { r: null }; for (const k of used) clear[k] = null; await shared.presence(clear); },
      };
    },
  };
}

// ---- test transport with the same surface as a named room, over a BroadcastChannel ----
function localTransport() {
  const id = 'p' + token().replace(/[^a-z0-9]/gi, 'x').toLowerCase() + (Math.random() * 1e4 | 0);
  return {
    async join(name) {
      const ch = new BroadcastChannel('net.' + name), others = new Map(), subsP = new Set(); let mine = {}, open = true, snapshot = [], pending = 0;
      const lag = () => { const l = +window.__NET_LAG || 0; return l * (0.5 + Math.random()); };
      let lastAt = 0;
      const post = (m) => { // keeps the order, like one connection
        const s = JSON.stringify(m), at = Math.max(performance.now() + lag(), lastAt); lastAt = at;
        const go = () => { try { if (open || m.k === 'bye') ch.postMessage(s); } catch { /* closed */ } }; at - performance.now() < 1 ? go() : setTimeout(go, at - performance.now());
      };
      const rebuild = () => { snapshot = Object.freeze([{ peer: id, sameTab: true, isMe: true, kind: 'viewer', by: null, guest: false, presence: mine, updatedAt: Date.now() }, ...[...others.values()].map((o) => o.p)]); };
      const changed = () => { rebuild(); if (pending) return; pending = setTimeout(() => { pending = 0; if (open) for (const f of subsP) f({ peers: snapshot, joined: [], left: [], updated: [] }); }, 8); };
      ch.onmessage = (e) => {
        if (!open) return; let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.k === 'bye') { others.delete(m.id); changed(); return; }
        if (m.k === 'hi') post({ k: 'st', id, s: mine });
        if (m.k !== 'st' && m.k !== 'hi') return;
        others.set(m.id, { at: performance.now(), p: { peer: m.id, sameTab: false, isMe: true, kind: 'viewer', by: null, guest: false, presence: m.s || {}, updatedAt: Date.now() } }); changed();
      };
      let sendT = 0;
      const flush = () => { sendT = 0; if (open && !(window.__NET_DROP && Math.random() < window.__NET_DROP && (sendT = setTimeout(flush, 33)))) post({ k: 'st', id, s: mine }); };
      const beat = setInterval(() => { let c = false; for (const [k, o] of others) if (performance.now() - o.at > 4000) { others.delete(k); c = true; } if (c) changed(); if (!sendT) flush(); }, 1000);
      const bye = () => { try { ch.postMessage(JSON.stringify({ k: 'bye', id })); } catch { /* closed */ } };
      addEventListener('pagehide', bye);
      rebuild(); post({ k: 'hi', id, s: mine });
      return {
        name, peers: () => snapshot, connected: () => open,
        async presence(patch) {
          if (!open) throw Object.assign(new Error('left'), { code: 'invalid_argument' });
          const n = { ...mine }; for (const k in patch) if (patch[k] === null) delete n[k]; else n[k] = patch[k];
          const s = JSON.stringify(n); if (enc.encode(s).length > 4096) throw Object.assign(new Error('presence over 4 KiB'), { code: 'invalid_argument' });
          mine = JSON.parse(s); rebuild(); sendT ||= setTimeout(flush, 33);
        },
        onPeers(f) { subsP.add(f); changed(); return () => subsP.delete(f); },
        async leave() { if (!open) return; bye(); open = false; clearInterval(beat); removeEventListener('pagehide', bye); setTimeout(() => ch.close(), 50); },
      };
    },
  };
}
