// Mouse + keyboard and multi-touch, behind one small state object.
const MOUSE_RAD = 0.0021, TOUCH_RAD = 0.0052, STICK_R = 52;
const KEYS = {
  KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r',
  ShiftLeft: 'run', ShiftRight: 'run', ControlLeft: 'duck'
};

export function createInput(canvas, { sensitivity = 1 } = {}) {
  const layer = document.getElementById('touch'), stick = document.getElementById('stick'), knob = stick.firstElementChild;
  const move = { x: 0, y: 0 }, look = { dx: 0, dy: 0 }, out = { dx: 0, dy: 0 };
  const held = new Set(), edges = new Map(), lostCbs = [], touches = new Map();
  let isTouch = false, enabled = false, locked = false, wantLock = false, refused = 0, lostAt = -1e9, locking = null;
  let fireDown = false, latch = 0, adsMouse = false, adsToggle = false, crouchToggle = false, touchRun = false;
  let hoverX = null, hoverY = 0, edgeX = 0, edgeY = 0;

  const EDGE_FRAMES = 15; // a press nobody asked for is forgotten, so it cannot act much later
  const press = n => edges.set(n, EDGE_FRAMES);
  const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');
  const setTouch = v => { if (v !== isTouch) { isTouch = v; document.body.classList.toggle('touch', v); reset(); } };
  const btn = (act, on) => layer.querySelectorAll(`[data-act=${act}]`).forEach(b => b.classList.toggle('on', on));

  function reset() {
    held.clear(); edges.clear(); touches.clear();
    move.x = move.y = look.dx = look.dy = edgeX = edgeY = 0;
    fireDown = adsMouse = adsToggle = crouchToggle = touchRun = false; latch = 0; hoverX = null;
    layer.querySelectorAll('.on').forEach(b => b.classList.remove('on'));
    stick.classList.remove('on', 'run'); stick.removeAttribute('style'); knob.style.transform = '';
  }
  function keysToMove() {
    let x = held.has('r') - held.has('l'), y = held.has('f') - held.has('b');
    if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    move.x = x; move.y = y;
  }
  const startFire = () => { fireDown = true; latch = 2; };

  // ---- keyboard
  addEventListener('keydown', e => {
    if (!enabled || e.metaKey || typing(e)) return;
    const k = KEYS[e.code];
    if (k) { setTouch(false); held.add(k); keysToMove(); e.preventDefault(); return; }
    if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
    switch (e.code) {
      case 'KeyR': press('reload'); break;
      case 'Space': press('jump'); held.add('space'); break;
      case 'KeyE': case 'KeyF': press('use'); break;
      case 'KeyH': press('medkit'); break;
      case 'Digit1': case 'Digit2': case 'Digit3': press('slot' + e.code[5]); break;
      case 'Numpad1': case 'Numpad2': case 'Numpad3': press('slot' + e.code[6]); break;
      case 'KeyC': crouchToggle = !crouchToggle; break;
      case 'KeyQ': adsToggle = !adsToggle; press('heavy'); break;
      case 'KeyV': press('melee'); break;
      case 'KeyG': press('bear'); break;
      case 'KeyB': press('spike'); break;
      case 'KeyN': press('fake'); break;
      case 'KeyT': press('friendly'); break;
      case 'Escape': case 'KeyP': press('pause'); break;
      default: return;
    }
    e.preventDefault();
  });
  addEventListener('keyup', e => {
    const k = KEYS[e.code]; if (e.code === 'Space') held.delete('space');
    if (k) { held.delete(k); if (!isTouch) keysToMove(); }
    // macOS sends no keyup for keys held together with Cmd
    if (e.key === 'Meta') { held.clear(); if (!isTouch) keysToMove(); }
  });
  addEventListener('blur', reset);

  // ---- mouse
  canvas.addEventListener('pointerdown', e => {
    if (!enabled) return;
    if (e.pointerType === 'touch') { setTouch(true); touchDown(e); return; } // first finger on a hybrid device
    setTouch(false);
    if (!locked && refused < 2) lock(); // the same click still fires, so a refused lock costs nothing
  });
  addEventListener('mousedown', e => {
    if (!enabled || isTouch || (e.target !== canvas && !locked)) return;
    if (e.button === 0 || (e.button === 2 && e.ctrlKey)) startFire(); // ctrl+click is a right click on a Mac
    else if (e.button === 2) { adsMouse = true; press('heavy'); }
    e.preventDefault();
  });
  addEventListener('mouseup', e => {
    if (e.button === 0) fireDown = false;
    else if (e.button === 2) { adsMouse = false; fireDown = false; }
  });
  let wheel = 0, wheelAt = 0;
  addEventListener('wheel', e => {
    if (!enabled || isTouch) return;
    e.preventDefault();
    if (e.timeStamp - wheelAt < 220) return; // trackpads keep rolling after the fingers stop
    if (e.timeStamp - wheelAt > 600) wheel = 0;
    wheel += e.deltaMode ? e.deltaY * 30 : e.deltaY;
    if (Math.abs(wheel) > 30) { press(wheel > 0 ? 'next' : 'prev'); wheel = 0; wheelAt = e.timeStamp; }
  }, { passive: false });
  addEventListener('contextmenu', e => { if (enabled) e.preventDefault(); });
  addEventListener('mousemove', e => {
    if (!enabled || isTouch) return;
    if (locked) {
      // some browsers report one huge jump right after locking
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      look.dx -= e.movementX * MOUSE_RAD * sensitivity; look.dy -= e.movementY * MOUSE_RAD * sensitivity;
      return;
    }
    // no pointer lock: the cursor steers, and keeps turning near the edges
    if (hoverX !== null) {
      look.dx -= (e.clientX - hoverX) * MOUSE_RAD * 1.4 * sensitivity; look.dy -= (e.clientY - hoverY) * MOUSE_RAD * 1.4 * sensitivity;
    }
    hoverX = e.clientX; hoverY = e.clientY;
    const w = innerWidth, h = innerHeight, m = 0.14;
    const f = u => u < m ? -(1 - u / m) : u > 1 - m ? 1 - (1 - u) / m : 0;
    edgeX = f(e.clientX / w); edgeY = f(e.clientY / h) * 0.6;
  });
  document.addEventListener('mouseleave', () => { hoverX = null; edgeX = edgeY = 0; });

  // ---- pointer lock
  function lock() {
    if (isTouch || typing({ target: document.activeElement })) return Promise.resolve(false);
    if (locked) return Promise.resolve(true);
    if (locking) return locking;
    if (!canvas.requestPointerLock) { refused = 9; return Promise.resolve(false); }
    wantLock = true;
    const cooling = performance.now() - lostAt < 2000; // Chrome refuses a new lock just after Esc
    locking = new Promise(res => {
      let done = false;
      const end = ok => {
        if (done) return; done = true; clearTimeout(t);
        document.removeEventListener('pointerlockchange', yes); document.removeEventListener('pointerlockerror', no);
        locking = null; if (ok) refused = 0; else if (!cooling) refused++;
        res(ok);
      };
      const yes = () => end(document.pointerLockElement === canvas), no = () => end(false);
      const t = setTimeout(no, 900);
      document.addEventListener('pointerlockchange', yes); document.addEventListener('pointerlockerror', no);
      try { canvas.requestPointerLock()?.catch?.(no); } catch { no(); }
    });
    return locking;
  }
  function unlock() { wantLock = false; if (document.pointerLockElement) document.exitPointerLock(); }
  document.addEventListener('pointerlockchange', () => {
    const now = document.pointerLockElement === canvas;
    if (now && !wantLock) { document.exitPointerLock(); return; }
    if (locked && !now) {
      locked = false; lostAt = performance.now(); hoverX = null;
      if (wantLock) { wantLock = false; reset(); lostCbs.forEach(f => f()); }
    }
    locked = now; if (now) { edgeX = edgeY = 0; }
    canvas.style.cursor = now ? 'none' : '';
  });

  // ---- touch
  function touchDown(e) {
    if (!enabled) return;
    e.preventDefault();
    const act = e.target.closest?.('[data-act]')?.dataset.act;
    const t = { kind: 'look', x: e.clientX, y: e.clientY };
    if (act) {
      if (act === 'fire') { t.kind = 'fire'; startFire(); btn('fire', true); }
      else if (act === 'ads') { adsToggle = !adsToggle; btn('ads', adsToggle); press('heavy'); }
      else if (act === 'crouch') { crouchToggle = !crouchToggle; btn('crouch', crouchToggle); }
      else { press(act); t.act = act; btn(act, true); }
    } else if (e.clientX < innerWidth * 0.45 && ![...touches.values()].some(o => o.kind === 'stick')) {
      t.kind = 'stick'; t.ox = e.clientX; t.oy = e.clientY;
      Object.assign(stick.style, { left: e.clientX - 62 + 'px', top: e.clientY - 62 + 'px', bottom: 'auto', margin: '0' });
      stick.classList.add('on');
    }
    touches.set(e.pointerId, t);
    try { e.target.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
  }
  function touchMove(e) {
    const t = touches.get(e.pointerId); if (!t) return;
    e.preventDefault();
    if (t.kind === 'stick') {
      let dx = e.clientX - t.ox, dy = e.clientY - t.oy; const d = Math.hypot(dx, dy);
      if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
      const n = Math.min(1, d / STICK_R), k = n < 0.14 ? 0 : (n - 0.14) / 0.86 / (n || 1);
      move.x = dx / STICK_R * k; move.y = -dy / STICK_R * k;
      touchRun = d > STICK_R * 1.25 && move.y > 0.75;
      stick.classList.toggle('run', touchRun); knob.style.transform = `translate(${dx}px,${dy}px)`;
    } else {
      const dx = e.clientX - t.x, dy = e.clientY - t.y;
      // quick swipes turn further, slow drags stay precise
      const g = TOUCH_RAD * sensitivity * (0.75 + Math.min(1, Math.hypot(dx, dy) / 22));
      look.dx -= dx * g; look.dy -= dy * g * 0.8;
    }
    t.x = e.clientX; t.y = e.clientY;
  }
  function touchUp(e) {
    const t = touches.get(e.pointerId); if (!t) return;
    touches.delete(e.pointerId);
    if (t.kind === 'stick') {
      move.x = move.y = 0; touchRun = false;
      stick.classList.remove('on', 'run'); stick.removeAttribute('style'); knob.style.transform = '';
    } else if (t.kind === 'fire' && ![...touches.values()].some(o => o.kind === 'fire')) { fireDown = false; btn('fire', false); }
    else if (t.act) btn(t.act, false);
  }
  layer.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { setTouch(false); return; } touchDown(e); });
  addEventListener('pointermove', touchMove, { passive: false });
  addEventListener('pointerup', touchUp); addEventListener('pointercancel', touchUp);

  // iOS: no scrolling, double-tap zoom, pinch or callouts while playing
  for (const el of [layer, canvas]) for (const n of ['touchstart', 'touchmove', 'touchend']) el.addEventListener(n, e => e.cancelable && e.preventDefault(), { passive: false });
  for (const n of ['gesturestart', 'gesturechange', 'dblclick', 'selectstart', 'dragstart']) document.addEventListener(n, e => { if (!typing(e)) e.preventDefault(); }, { passive: false });

  setTouch(matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(any-hover:hover)').matches));
  // menus: the help text follows the way the person actually points
  addEventListener('pointerdown', e => { if (!enabled) setTouch(e.pointerType === 'touch'); }, true);

  return {
    move, lock, unlock, reset,
    get isTouch() { return isTouch; }, get locked() { return locked; },
    get fire() { return fireDown || latch > 0; },
    get ads() { return adsMouse || adsToggle; },
    get sprint() { return (held.has('run') && move.y > 0) || touchRun; },
    /** The bottles of the moped: Shift, or the button with the flame. */
    get boost() { return held.has('run') || [...touches.values()].some(t => t.act === 'boost'); },
    /** The jump button is being held: the handbrake of a car. */
    get hold() { return held.has('space') || [...touches.values()].some(t => t.act === 'jump'); },
    get crouch() { return crouchToggle || held.has('duck'); },
    consumeLook() { out.dx = look.dx; out.dy = look.dy; look.dx = look.dy = 0; return out; },
    consume(n) { return edges.delete(n); },
    /** For weapons without a sight: the aim button then only gives a 'heavy' press. */
    dropAds() { if (adsToggle) { adsToggle = false; setTimeout(btn, 120, 'ads', false); } adsMouse = false; },
    onLockLost(cb) { lostCbs.push(cb); },
    setSensitivity(v) { sensitivity = v; },
    setEnabled(b) { if (b !== enabled) { enabled = b; reset(); } },
    // call once at the start of a frame, before reading the state
    update(dt) {
      for (const [n, k] of edges) if (k > 1) edges.set(n, k - 1); else edges.delete(n);
      if (latch > 0) latch--; // a click shorter than a frame still fires once
      if (enabled && !isTouch && !locked && !locking) { look.dx -= edgeX * 2.4 * dt * sensitivity; look.dy -= edgeY * 1.6 * dt * sensitivity; }
    }
  };
}
