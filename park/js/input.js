// Mouse and keyboard, or thumbs on a phone.
import { clamp } from './kit.js';
export function createInput(canvas) {
  const held = new Set(), hits = new Set(), look = { x: 0, y: 0 }, move = { x: 0, y: 0, run: false }, el = (i) => document.getElementById(i);
  const st = { on: false, touch: false, fire: false, ads: false, sens: 1, onLost: null }; let drag = false;
  const typing = (e) => /INPUT|TEXTAREA/.test(e.target?.tagName || '');
  addEventListener('keydown', (e) => { if (!st.on || typing(e) || e.metaKey) return; if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); if (!e.repeat) hits.add(e.code); held.add(e.code); });
  addEventListener('keyup', (e) => held.delete(e.code)); addEventListener('blur', () => { held.clear(); st.fire = st.ads = false; });
  addEventListener('mousemove', (e) => { if (!st.on || st.touch || !(document.pointerLockElement === canvas || drag)) return; look.x += e.movementX * 0.0022 * st.sens; look.y += e.movementY * 0.0022 * st.sens; });
  canvas.addEventListener('mousedown', (e) => { if (!st.on || st.touch) return; if (document.pointerLockElement !== canvas) { drag = true; lock(); } if (e.button === 0) { st.fire = true; hits.add('fire'); } if (e.button === 2) st.ads = true; });
  addEventListener('mouseup', (e) => { if (e.button === 2) { st.ads = false; return; } st.fire = false; drag = false; }); addEventListener('contextmenu', (e) => { if (st.on) e.preventDefault(); });
  addEventListener('wheel', (e) => { if (st.on) hits.add(e.deltaY > 0 ? 'next' : 'prev'); }, { passive: true });
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas && st.on && !st.touch) st.onLost?.(); });
  function lock() { try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* dragging works too */ } }
  // ---- touch: left half walks, right half looks
  const stick = el('stick'), knob = stick.firstElementChild, T = new Map();
  const down = (e) => { if (!st.on) return; e.preventDefault(); for (const t of e.changedTouches) { const b = t.target.closest?.('[data-k]'); if (b) { const k = b.dataset.k; hits.add(k); if (k === 'fire') st.fire = true; if (k === 'aim') st.ads = !st.ads; b.classList.add('on'); T.set(t.identifier, { b, k, x: t.clientX, y: t.clientY }); } else if (t.clientX < innerWidth * 0.45) { T.set(t.identifier, { s: 1, x: t.clientX, y: t.clientY }); stick.style.cssText = `left:${t.clientX}px;top:${t.clientY}px;opacity:1`; } else T.set(t.identifier, { x: t.clientX, y: t.clientY }); } };
  const mv = (e) => { if (!st.on) return; e.preventDefault(); for (const t of e.changedTouches) { const o = T.get(t.identifier); if (!o) continue; if (o.s) { const dx = t.clientX - o.x, dy = t.clientY - o.y, d = Math.hypot(dx, dy) || 1, k = Math.min(d, 52) / d; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; move.x = (dx * k) / 52; move.y = -(dy * k) / 52; move.run = d > 58; } else { if (!o.b || o.k === 'fire') { look.x += (t.clientX - o.x) * 0.0055 * st.sens; look.y += (t.clientY - o.y) * 0.0055 * st.sens; } o.x = t.clientX; o.y = t.clientY; } } };
  const up = (e) => { for (const t of e.changedTouches) { const o = T.get(t.identifier); T.delete(t.identifier); if (!o) continue; if (o.b) { o.b.classList.remove('on'); if (o.k === 'fire') st.fire = false; } if (o.s) { move.x = move.y = 0; move.run = false; stick.style.opacity = 0; knob.style.transform = ''; } } };
  const layer = el('touch'); addEventListener('touchstart', () => { if (!st.touch) { st.touch = true; document.body.classList.add('touch'); } }, { passive: true, capture: true });
  for (const n of [canvas, layer]) { n.addEventListener('touchstart', down, { passive: false }); n.addEventListener('touchmove', mv, { passive: false }); n.addEventListener('touchend', up); n.addEventListener('touchcancel', up); }
  return Object.assign(st, { lock, hit: (...k) => k.some((x) => hits.has(x)), clear() { hits.clear(); look.x = look.y = 0; }, look,
    stop() { st.on = false; st.fire = st.ads = false; held.clear(); hits.clear(); T.clear(); move.x = move.y = 0; stick.style.opacity = 0; if (document.pointerLockElement) document.exitPointerLock(); },
    walk() { if (st.touch) return { x: clamp(move.x, -1, 1), y: clamp(move.y, -1, 1), run: move.run }; const k = (...a) => a.some((c) => held.has(c)); return { x: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), y: k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), run: k('ShiftLeft', 'ShiftRight') }; }, held });
}
