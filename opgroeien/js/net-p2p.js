// Peer-to-peer transport for the public website: no account and no server of our own.
// Public MQTT brokers (three at once, any one is enough) introduce the players to each other; after that the game state travels directly
// between the browsers over WebRTC. A pair that cannot reach each other directly keeps sending its state through the brokers, less often.
// Everything on a broker is encrypted with a key made from the room name, so passers-by see only noise.
export const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
export const ICE_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];

const APP = 'schets-shooter-1';
const MAX_PEERS = 13, STATE_MAX = 9000, WIRE_MAX = 24000, SDP_MAX = 12000, CAND_MAX = 40;
const SEND_MS = 33, IDLE_MS = 250, SLOW_MS = 330, RELAY_MS = 170; // direct: when changed, when unchanged; relayed: while still connecting, and for good
const RTC_STALE_MS = 1800, GONE_MS = 5000, DIAL_MS = 9000, RETRY_MS = [1000, 6000, 20000, 60000];
const ID = /^[a-z0-9]{20}$/;

const now = () => performance.now();
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const isInt = (n) => Number.isInteger(n) && n >= 0 && n < 2 ** 50;
const err = (code, m) => Object.assign(new Error(m), { code });
const randomId = () => { let s = ''; for (const b of crypto.getRandomValues(new Uint8Array(20))) s += 'abcdefghijklmnopqrstuvwxyz012345'[b & 31]; return s; };
const parse = (s) => { try { const o = JSON.parse(s); return isObj(o) ? o : null; } catch { return null; } };

// ------------------------------------------------------------ MQTT 3.1.1, quality of service 0 only
const str = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(type, head, body) {
  const n = head.length + (body ? body.length : 0), len = []; let v = n;
  do { let d = v % 128; v = (v - d) / 128; if (v) d |= 128; len.push(d); } while (v);
  const out = new Uint8Array(1 + len.length + n); out[0] = type; out.set(len, 1); out.set(head, 1 + len.length); if (body) out.set(body, 1 + len.length + head.length);
  return out;
}
/** One connection that keeps itself alive. onUp fires after every successful (re)subscription. */
function mqtt(url, topics, onUp, onDown, onMessage) {
  let ws = null, up = false, closed = false, tries = 0, timer = 0, guard = 0, ping = 0, pinged = 0, buf = new Uint8Array(0);
  const send = (b) => { try { if (ws && ws.readyState === 1 && ws.bufferedAmount < 200000) { ws.send(b); return true; } } catch { /* closing */ } return false; };
  function down() {
    if (!ws) return; const old = ws; ws = null; clearTimeout(guard); clearInterval(ping);
    old.onopen = old.onmessage = old.onclose = old.onerror = null; try { old.close(); } catch { /* already closed */ }
    const was = up; up = false; if (was) { tries = 0; onDown(); }
    if (!closed) timer = setTimeout(open, Math.min(30000, 1000 * 2 ** tries++) * (0.7 + Math.random() * 0.6));
  }
  function open() {
    if (closed) return; buf = new Uint8Array(0); pinged = 0;
    try { ws = new WebSocket(url, 'mqtt'); } catch { ws = {}; down(); return; }
    ws.binaryType = 'arraybuffer'; guard = setTimeout(down, 9000); ws.onclose = ws.onerror = down;
    ws.onopen = () => send(packet(0x10, [...str('MQTT'), 4, 2, 0, 50, ...str(randomId())])); // clean session, keep alive 50 s
    ws.onmessage = (e) => { if (e.data instanceof ArrayBuffer) feed(new Uint8Array(e.data)); };
  }
  function feed(b) {
    if (buf.length) { const j = new Uint8Array(buf.length + b.length); j.set(buf); j.set(b, buf.length); buf = j; } else buf = b;
    let p = 0; const own = ws;
    while (ws === own && buf.length - p >= 2) {
      let len = 0, mul = 1, i = p + 1, d = 128;
      while (i < buf.length && i < p + 5) { d = buf[i++]; len += (d & 127) * mul; mul *= 128; if (d < 128) break; }
      if (d > 127) { if (i >= p + 5) return down(); break; }
      if (len > 262144) return down();
      if (buf.length - i < len) break;
      handle(buf[p], buf.subarray(i, i + len)); p = i + len;
    }
    if (ws === own) buf = p ? buf.slice(p) : buf;
  }
  function handle(h, b) {
    const type = h >> 4;
    if (type === 2) { if (b.length < 2 || b[1] !== 0) return down(); let s = [0, 1]; for (const t of topics) s = [...s, ...str(t), 0]; send(packet(0x82, s)); }
    else if (type === 9) {
      if (b.length < 2 + topics.length || b.subarray(2).some((c) => c > 2)) return down();
      clearTimeout(guard); up = true; ping = setInterval(() => { if (pinged && now() - pinged > 12000) return down(); if (!pinged) { pinged = now(); send(new Uint8Array([0xc0, 0])); } }, 20000); onUp();
    } else if (type === 13) pinged = 0;
    else if (type === 3) {
      const n = b.length >= 2 ? (b[0] << 8) | b[1] : 1e9, off = 2 + n + (h & 6 ? 2 : 0);
      if (off > b.length || h & 1) return; // a retained message is not from someone who is here now
      let t; try { t = dec.decode(b.subarray(2, 2 + n)); } catch { return; }
      onMessage(t, b.slice(off));
    }
  }
  open();
  return {
    get up() { return up; },
    publish: (topic, body) => up && send(packet(0x30, str(topic), body)),
    wake() { if (!ws && !closed) { clearTimeout(timer); tries = 0; open(); } },
    close() { closed = true; clearTimeout(timer); send(new Uint8Array([0xe0, 0])); down(); },
  };
}

// ------------------------------------------------------------ rooms
async function secrets(name) {
  const base = await crypto.subtle.importKey('raw', enc.encode(name), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(APP), iterations: 60000 }, base, 384));
  const key = await crypto.subtle.importKey('raw', bits.subarray(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { key, topic: APP + '/' + [...bits.subarray(32)].map((b) => b.toString(16).padStart(2, '0')).join('') };
}

export function p2pTransport({ brokers = BROKERS, iceServers = ICE_SERVERS } = {}) {
  return {
    slow: true, // finding each other goes over the internet, so allow more time than on one page
    async join(name) {
      const { key, topic } = await secrets(name), me = randomId();
      const peers = new Map(), byes = new Set(), subs = new Set(), stats = { direct: 0, relayed: 0, dropped: 0 };
      let mine = {}, full = mine, lastWorld = null, text = '{}', open = true, seq = 0, snapshot = [], stale = false, tickAt = now(), hiAt = 0, budget = 800, budgetAt = now();
      const born = now();

      // ---- outgoing over the brokers
      async function seal(o) {
        const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ ...o, i: me, s: o.s ?? ++seq }))));
        const out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return out;
      }
      const post = (to, o, on) => seal(o).then((b) => { if (open) for (const l of on || links) l.publish(topic + '/' + to, b); }).catch(() => {});
      let bye = null; seal({ k: 'bye', s: 2 ** 49 }).then((b) => { bye = b; }); // made in advance, because a closing page cannot wait
      const hello = () => { hiAt = now(); post('all', { k: 'hi' }); };

      // ---- the others
      function rebuild() {
        const row = (peer, isMe, presence, updatedAt) => ({ peer, isMe, sameTab: isMe, kind: 'viewer', by: null, guest: false, presence, updatedAt });
        snapshot = Object.freeze([row(me, true, mine, Date.now()), ...[...peers.values()].filter((p) => p.presence).map((p) => row(p.id, false, p.presence, p.updatedAt))]);
      }
      function changed() { rebuild(); if (stale) return; stale = true; queueMicrotask(() => { stale = false; if (open) for (const s of [...subs]) try { s.cb({ peers: snapshot }); } catch (e) { console.error(e); } }); }
      function find(id) {
        let p = peers.get(id); if (p || byes.has(id) || peers.size >= MAX_PEERS - 1) return p;
        p = { id, presence: null, last: -1, seen: new Set(), at: now(), updatedAt: 0, rtcAt: 0, theirs: false, heard: new Map(), sentAt: 0, sentText: '', relayAt: 0, tokens: 80, tokAt: now(),
          pc: null, ch: null, n: 0, dialAt: 0, fails: 0, nextDial: 0, askAt: 0, cands: [], early: [], count: 0, flushT: 0, linkedAt: 0 };
        peers.set(id, p); return p;
      }
      function remove(p, left) { hangUp(p); peers.delete(p.id); if (left) { byes.add(p.id); if (byes.size > 200) byes.delete(byes.values().next().value); } changed(); }
      function state(p, o) {
        p.theirs = o.o === 1; // the other side receives us directly
        if (!isObj(o.p)) return;
        if (o.s <= p.last) return; p.last = o.s; p.presence = o.p; p.updatedAt = Date.now(); changed();
      }
      const allow = (p) => { const t = now(); p.tokens = Math.min(120, p.tokens + (t - p.tokAt) * 0.09); p.tokAt = t; if (p.tokens < 1) { stats.dropped++; return false; } p.tokens--; return true; };
      async function onWire(link, t, body) {
        const tm = now(); budget = Math.min(800, budget + (tm - budgetAt) * 0.35); budgetAt = tm; // decrypting costs time: at most 350 messages a second
        if (!open || body.length < 30 || body.length > WIRE_MAX || budget < 1 || (t !== topic + '/all' && t !== topic + '/' + me)) { stats.dropped++; return; }
        budget--; let o;
        try { o = parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: body.subarray(0, 12) }, key, body.subarray(12)))); } catch { stats.dropped++; return; }
        if (!open || !o || typeof o.i !== 'string' || !ID.test(o.i) || o.i === me || !isInt(o.s)) return;
        if (o.k === 'bye') { const p = peers.get(o.i); if (p) remove(p, true); return; }
        const isNew = !peers.has(o.i), p = find(o.i); if (!p) return;
        p.heard.set(link, now());
        if (p.seen.has(o.s)) return; // the same message through another broker
        p.seen.add(o.s); if (p.seen.size > 200) for (const v of p.seen) { p.seen.delete(v); if (p.seen.size <= 120) break; }
        if (!allow(p)) return;
        p.at = now(); if (isNew) p.nextDial = p.at;
        if (o.k === 'hi') { p.relayAt = 0; tick(); } // answer at once with our state
        else if (o.k === 'st') { if (body.length < STATE_MAX + 800) state(p, o); if (isNew) tick(); }
        else if (o.k === 'sd') signal(p, o);
        else if (o.k === 'ic') { if (isInt(o.n) && Array.isArray(o.c)) for (const c of o.c.slice(0, CAND_MAX)) candidate(p, o.n, c); }
        else if (o.k === 'rq' && me < p.id && (!p.pc || now() - p.dialAt > 4000)) { p.nextDial = 0; p.fails = Math.min(p.fails, 1); dial(p); }
      }

      // ---- direct connections: the one with the lowest id calls
      const alive = (p) => p.ch && p.ch.readyState === 'open' && now() - Math.max(p.rtcAt, p.linkedAt) < RTC_STALE_MS;
      function hangUp(p) {
        clearTimeout(p.flushT); p.flushT = 0; const { pc, ch } = p; p.pc = p.ch = null; p.theirs = false; p.cands = []; p.linkedAt = p.rtcAt = 0;
        if (ch) { ch.onopen = ch.onclose = ch.onmessage = ch.onerror = null; try { ch.close(); } catch { /* closed */ } }
        if (pc) { pc.onicecandidate = pc.onconnectionstatechange = null; try { pc.close(); } catch { /* closed */ } }
      }
      function failed(p) { // later again; until then the brokers carry the state
        hangUp(p); p.nextDial = now() + RETRY_MS[Math.min(p.fails, RETRY_MS.length - 1)]; p.fails++; p.askAt = 0;
      }
      function line(p, n) {
        hangUp(p); p.n = n; p.dialAt = now(); p.count = 0;
        const pc = new RTCPeerConnection({ iceServers }); p.pc = pc;
        const ch = pc.createDataChannel('s', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 }); p.ch = ch;
        ch.onopen = () => { if (p.ch !== ch) return; p.linkedAt = now(); p.sentAt = 0; tick(); };
        ch.onclose = () => { if (p.ch === ch) failed(p); };
        ch.onmessage = (e) => {
          if (p.ch !== ch || typeof e.data !== 'string' || e.data.length > STATE_MAX + 200 || !allow(p)) return;
          if (e.data === 'bye') { remove(p, true); return; }
          const o = parse(e.data); if (!o || !isInt(o.s)) return;
          p.at = p.rtcAt = now(); p.fails = 0; state(p, o);
        };
        pc.onconnectionstatechange = () => { if (p.pc === pc && pc.connectionState === 'failed') failed(p); };
        pc.onicecandidate = (e) => {
          if (p.pc !== pc || !e.candidate || !e.candidate.candidate || p.cands.length >= CAND_MAX) return;
          p.cands.push([e.candidate.candidate, e.candidate.sdpMid, e.candidate.sdpMLineIndex]);
          p.flushT ||= setTimeout(() => { p.flushT = 0; if (p.pc === pc && pc.localDescription) { post(p.id, { k: 'ic', n, c: p.cands }); p.cands = []; } }, 90);
        };
        return pc;
      }
      async function dial(p) {
        try {
          const n = Math.max(p.n + 1, Math.floor(Date.now() / 1000) % 1e9), pc = line(p, n);
          await pc.setLocalDescription(await pc.createOffer()); if (p.pc === pc) post(p.id, { k: 'sd', n, d: pc.localDescription.sdp });
        } catch { failed(p); }
      }
      async function signal(p, o) {
        if (!isInt(o.n) || typeof o.d !== 'string' || o.d.length > SDP_MAX) return;
        let pc = null;
        try {
          if (me < p.id) { // the answer to our call
            pc = p.pc; if (!pc || o.n !== p.n || pc.signalingState !== 'have-local-offer') return;
            await pc.setRemoteDescription({ type: 'answer', sdp: o.d });
          } else {
            if (o.n <= p.n) return;
            pc = line(p, o.n); await pc.setRemoteDescription({ type: 'offer', sdp: o.d }); await pc.setLocalDescription(await pc.createAnswer());
            if (p.pc === pc) post(p.id, { k: 'sd', n: o.n, d: pc.localDescription.sdp });
          }
          if (p.pc !== pc) return;
          const early = p.early; p.early = []; for (const [n, c] of early) candidate(p, n, c);
        } catch { if (pc && p.pc === pc) failed(p); }
      }
      function candidate(p, n, c) {
        if (!Array.isArray(c) || typeof c[0] !== 'string' || c[0].length > 400 || !(c[1] === null || (typeof c[1] === 'string' && c[1].length < 20)) || !(c[2] === null || isInt(c[2]))) return;
        if (!p.pc || n !== p.n || !p.pc.remoteDescription) { if (n >= p.n && p.early.length < CAND_MAX * 2) p.early.push([n, c]); return; }
        if (p.count++ > CAND_MAX) return;
        p.pc.addIceCandidate({ candidate: c[0], sdpMid: c[1], sdpMLineIndex: c[2] }).catch(() => {});
      }

      // ---- the clock: sending, and noticing who is gone
      function tick() {
        if (!open) return; const t = now(), gap = t - tickAt; let gone = false; tickAt = t;
        if (gap > 1500) for (const p of peers.values()) { p.at += gap; if (p.rtcAt) p.rtcAt += gap; if (p.linkedAt) p.linkedAt += gap; } // this page stood still, which says nothing about the others
        for (const p of [...peers.values()]) {
          if (t - p.at > GONE_MS) { remove(p, false); gone = true; continue; }
          const live = alive(p), one = live && p.rtcAt ? 1 : 0;
          if (p.ch && p.ch.readyState === 'open') {
            const wait = p.sentText === text ? IDLE_MS : SEND_MS - 4;
            if (t - p.sentAt >= wait && p.ch.bufferedAmount < 24000) { p.sentAt = t; p.sentText = text; try { p.ch.send(`{"s":${++seq},"o":${one},"p":${text}}`); stats.direct++; } catch { /* closing */ } }
            if (!live && t - Math.max(p.rtcAt, p.linkedAt) > 6000) failed(p);
          }
          if (!(live && p.rtcAt && p.theirs)) { // one of the two directions does not work (yet)
            const wait = t - p.dialAt < 6000 && p.fails === 0 ? SLOW_MS : RELAY_MS;
            if (t - p.relayAt >= wait) {
              p.relayAt = t; stats.relayed++;
              const good = [...p.heard].filter(([l, at]) => l.up && t - at < 4000).sort((a, b) => b[1] - a[1]).slice(0, 2).map((e) => e[0]);
              post(p.id, { k: 'st', o: one, p: full }, good.length > 1 ? good : null);
            }
          }
          if (typeof RTCPeerConnection !== 'function') continue;
          if (p.pc) { if (p.ch?.readyState !== 'open' && t - p.dialAt > DIAL_MS) failed(p); }
          else if (me < p.id) { if (t >= p.nextDial) dial(p); }
          else if (p.n && t >= p.nextDial && t - p.askAt > 5000) { p.askAt = t; post(p.id, { k: 'rq' }); }
        }
        if (t - hiAt > (t - born < 15000 ? 1500 : gone ? 0 : 8000)) hello();
      }

      let ready, refuse, links = [];
      const first = new Promise((a, b) => { ready = a; refuse = b; });
      links = brokers.slice(0, 5).map((url) => { const l = mqtt(url, [topic + '/all', topic + '/' + me], () => { ready(); if (open) hello(); }, () => {}, (t, b) => onWire(l, t, b)); return l; });
      const patience = setTimeout(() => refuse(err('unavailable', 'no broker answered')), 12000);
      const wake = () => { for (const l of links) l.wake(); };
      const onHide = () => { sayBye(); };
      const onShow = (e) => { if (e.persisted && open) { shut(); for (const s of [...subs]) s.onError?.(err('left', 'page was put aside')); } };
      function sayBye() { for (const p of peers.values()) try { if (p.ch?.readyState === 'open') p.ch.send('bye'); } catch { /* closing */ } if (bye) for (const l of links) l.publish(topic + '/all', bye); }
      let timer = setInterval(tick, 25);
      function shut() {
        if (!open) return; open = false; clearInterval(timer); clearTimeout(patience); removeEventListener('pagehide', onHide); removeEventListener('pageshow', onShow); removeEventListener('online', wake);
        const old = [...peers.values()]; peers.clear(); setTimeout(() => { for (const p of old) hangUp(p); for (const l of links) l.close(); }, 150); // the farewell goes out first
      }
      addEventListener('pagehide', onHide); addEventListener('pageshow', onShow); addEventListener('online', wake);
      rebuild();
      try { await first; } catch (e) { shut(); throw e; } finally { clearTimeout(patience); }

      return {
        name, stats, limit: STATE_MAX - 400, sparse: true, // sparse: a state may leave parts out, nobody misses the one before
        peers: () => snapshot, connected: () => open && (links.some((l) => l.up) || [...peers.values()].some(alive)), gone: (id) => byes.has(id),
        /** How each other player is reached, for tests and for whoever looks into a slow connection. */
        paths: () => [...peers.values()].map((p) => ({ id: p.id, direct: !!(alive(p) && p.rtcAt), theirs: p.theirs, brokers: [...p.heard].filter(([l, at]) => l.up && now() - at < 9000).length })),
        async presence(patch) {
          if (!open) throw err('invalid_argument', 'left');
          const n = { ...mine }; for (const k in patch) if (patch[k] === null) delete n[k]; else n[k] = patch[k];
          const s = JSON.stringify(n); if (enc.encode(s).length > STATE_MAX) throw err('invalid_argument', 'presence too large');
          mine = JSON.parse(s); text = s; if (mine.w) lastWorld = mine.w;
          full = mine; if (mine.u && lastWorld && s.length + JSON.stringify(lastWorld).length < STATE_MAX) full = { ...mine, w: lastWorld }; // over the brokers only few updates go out, so those carry everything
          rebuild();
        },
        onPeers(cb, onError) { const s = { cb, onError }; subs.add(s); changed(); return () => subs.delete(s); },
        async leave() { if (!open) return; sayBye(); shut(); },
      };
    },
  };
}
