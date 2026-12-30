import { FLAG, FLAGS, STAGE, STAGES, keyOf, urlOf } from './stage.js';
import { MAX_PLAYERS } from './net.js';

// DOM HUD and menus. Every setter is cheap to call each frame: it only touches the DOM on change.
const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem('schets.' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('schets.' + k, v); } catch { /* private mode */ } }
};
const FIGURE = '<svg viewBox="0 0 15 25"><circle cx="8" cy="4" r="3"/><path d="M8 7l-1 9M2 13l6-3 5 3M7 16l-4 8M7 16l5 7"/></svg>';
const nl = n => Math.round(n).toLocaleString('nl-NL');
const PX_PER_DEG = 2.6;

export function createHud() {
  const body = document.body, hud = $('hud');
  const cbs = { start: [], resume: [], restart: [], mute: [], quality: [], sens: [], create: [], join: [], leave: [], name: [], store: [], take: [], close: [], friendly: [], goon: [] };
  const emit = (k, ...v) => cbs[k].forEach(f => f(...v));
  const last = {};
  const changed = (k, v) => last[k] !== v && ((last[k] = v), true);
  const text = (k, el, v) => { if (changed(k, v)) el.textContent = v; };

  // compass strip: three turns so that every heading has neighbours on both sides
  const names = { 0: 'N', 45: 'NO', 90: 'O', 135: 'ZO', 180: 'Z', 225: 'ZW', 270: 'W', 315: 'NW' };
  let html = '';
  for (let d = -180; d <= 540; d += 15) {
    const h = (d + 360) % 360;
    html += `<span ${names[h] ? 'class="c"' : ''} style="left:${d * PX_PER_DEG}px">${names[h] || h}</span>`;
  }
  $('strip').innerHTML = html;

  // damage direction arcs
  const dirs = Array.from({ length: 5 }, () => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 300 300');
    s.innerHTML = '<path d="M108 26A130 130 0 0 1 192 26"/>';
    $('dirs').append(s);
    return s;
  });
  let dirI = 0;

  function state(s) {
    body.dataset.state = s; view();
    $('panel').scrollTop = 0;
    if (s !== 'loading' && s !== 'play' && !body.classList.contains('touch')) $(body.dataset.view === 'invited' ? 'invGo' : !$('goon').hidden && (s === 'menu' || s === 'over') ? 'goon' : 'go').focus({ preventScroll: true });
    else if (s === 'loading' || s === 'play') document.activeElement?.blur?.();
  }
  const head = (t, lead, go) => { $('title').textContent = t; $('lead').textContent = lead; goLabel = go; };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const COLOR = /^#[0-9a-f]{3,8}$/i;

  // ---- menu views: home, join (make or enter a room) and room
  const GAME = FLAG ? 'Vlaggenroof' : 'Opgroeien met zombies'; body.classList.toggle('flags', FLAG); document.title = GAME;
  for (const [S, name, sub] of [[STAGES[0], 'Opgroeien', 'Samen tegen de zombies'], [FLAGS, 'Vlaggenroof', 'Ieder voor zich']]) { const a = document.createElement('a'); a.href = urlOf(S); a.innerHTML = `<b>${name}</b><span>${sub}</span>`; if ((S === FLAGS) === FLAG) { a.setAttribute('aria-current', 'page'); a.addEventListener('click', e => e.preventDefault()); } $('modes').append(a); }
  if (FLAG) { $('ff').textContent = 'Eerst heeft iedereen een minuut om een vlag te verstoppen. Daarna schakel je de anderen uit, of je jat hun vlag en brengt die naar de plek van je eigen vlag. Word je neergeschoten, dan kom je een keer terug bij je eigen vlag. Bij je vallen zit een nepvlag: wie die pakt, zit 3 tellen vast en is 10 tellen voor iedereen te zien. Wie als laatste overblijft, wint.'; for (const w of document.querySelectorAll('#help li')) { const k = w.querySelector('kbd'); if (w.className === 'w' || k?.textContent === 'T') w.remove(); else if (/^Valknoppen/.test(w.textContent)) w.lastChild.textContent = 'Berenval, spike trap of nepvlag neerzetten'; else if (k?.textContent === 'E') w.lastChild.textContent = 'Vlag, deur, kist, in- en uitstappen'; else if (/^Tomos/.test(w.textContent)) w.lastChild.textContent = 'Linkerduim is gas en stuur, springen is handrem'; } }
  const LEAD = FLAG ? 'Verstop je vlag, jat die van de anderen en blijf als laatste over. Twee tot negen spelers, zonder zombies.' : { ziekenhuis: 'Je begint als baby in een verlaten ziekenhuis vol zombies. Elke golf die je overleeft, word je een jaar ouder. Alleen of met vrienden.', park: 'Je begint hier als kind van 6 in een verlaten park met een speeltuin, met twee geweren op zak. Elke golf die je overleeft, word je een jaar ouder.', stad: 'Je begint hier als tiener van 15 op de oude basis, met twee geweren op zak. Elke golf die je overleeft, word je een jaar ouder.' }[STAGE.id];
  if (!FLAG) for (const S of STAGES) { const a = document.createElement('a'); a.href = urlOf(S); a.innerHTML = `<b>${S.name}</b><span>vanaf ${S.from} jaar</span>`; if (S === STAGE) a.setAttribute('aria-current', 'page'); $('stages').append(a); }
  let goLabel = 'Alleen spelen', net = { status: 'off', code: '', peers: [], isHost: true, message: '', running: false }, wantJoin = false, busy = false;
  // Invitation links: the room code sits behind the # of the address. Not inside Claude, where the address belongs to the page around us.
  const fromHash = () => (!window.claude && /^#[A-Za-z]{4}$/.test(location.hash) ? location.hash.slice(1).toUpperCase() : '');
  const setHash = c => { try { if (!window.claude && location.hash !== (c && '#' + c)) history.replaceState(null, '', location.pathname + location.search + (c && '#' + c)); } catch { /* the address stays as it is */ } };
  const links = () => net.mode === 'p2p' || net.mode === 'local';
  let invited = fromHash();
  addEventListener('hashchange', () => { if (net.status === 'joined') { setHash(net.code); return; } invited = fromHash(); net.message = ''; if (net.status !== 'connecting') busy = false; view(); });
  let backTo = 0;
  function view() {
    const inRoom = net.status === 'joined', s = body.dataset.state, v = inRoom ? 'room' : s === 'menu' && invited && net.status !== 'unavailable' ? 'invited' : s === 'menu' && (wantJoin || invited) ? 'join' : 'home';
    const was = body.dataset.view; body.dataset.view = v;
    if (inRoom) { busy = false; if (links() && net.code) { invited = net.code; setHash(net.code); } }
    const go = $('go'), waits = inRoom && !net.isHost && (s === 'over' || (s === 'menu' && !net.running));
    const few = FLAG && inRoom && net.isHost && s === 'menu' && !net.running && (net.peers || []).length < 2; go.disabled = waits || few; if (s === 'over') $('goon').hidden = !backTo || (inRoom && !net.isHost); // the host may change while we look at the score
    go.textContent = few ? 'Wachten op een tweede speler' : waits ? 'Wachten op de host' : s === 'menu' ? (!inRoom ? (FLAG ? 'Alleen oefenen' : 'Alleen spelen') : net.isHost ? (net.running ? 'Terug het spel in' : 'Start het spel') : 'Doe mee met het gevecht') : goLabel;
    if (s === 'menu') $('title').textContent = v === 'home' ? GAME : v === 'join' ? 'Samen spelen' : v === 'invited' ? 'Je bent uitgenodigd' : FLAG ? 'Kamer Vlaggenroof' : 'Jullie kamer';
    $('quit').textContent = inRoom ? 'Kamer verlaten' : 'Terug';
    const off = net.status === 'unavailable', con = net.status === 'connecting' || busy;
    $('invO').textContent = invited; $('invGo').textContent = con ? 'Verbinden…' : 'Meedoen'; $('invGo').disabled = con;
    $('share').hidden = !links(); $('linkO').hidden = !linkShown; $('linkO').textContent = link();
    inviteText();
    $('mk').disabled = $('codeGo').disabled = $('code').disabled = off || con;
    $('netMsg').textContent = net.message || (v === 'join' ? (off ? 'Samen spelen kan hier niet.' : con ? 'Verbinden…' : '') : '');
    $('codeO').textContent = net.code || '';
    const list = $('roster'); list.replaceChildren();
    const ps = (net.peers || []).slice(0, MAX_PLAYERS), room = Math.min(MAX_PLAYERS, ps.length + 1);
    for (let i = 0; i < room; i++) {
      const li = el('li', ps[i] ? '' : 'free'); li.innerHTML = FIGURE;
      if (ps[i] && COLOR.test(ps[i].color)) li.firstChild.style.color = ps[i].color;
      li.append(ps[i] ? String(ps[i].name || 'Speler').slice(0, 14) : `Nog ${MAX_PLAYERS - ps.length} ${MAX_PLAYERS - ps.length === 1 ? 'plek' : 'plekken'} vrij`); list.append(li);
    }
    if (was !== v && s === 'menu') { $('panel').scrollTop = 0; if (was && !body.classList.contains('touch')) (v === 'join' ? $('mk') : v === 'invited' ? $('invGo') : go).focus({ preventScroll: true }); }
  }
  const link = () => location.origin + location.pathname + (STAGE === STAGES[0] ? '' : '?deel=' + keyOf(STAGE)) + '#' + (net.code || '');
  let linkShown = false, inviteFor = '';
  function inviteText() {
    const mode = net.mode || 'none', site = /^https:\/\//.test(window.PUBLIC_URL || '') ? window.PUBLIC_URL : '';
    if (inviteFor === mode) return; inviteFor = mode;
    const p = $('invite');
    if (links()) p.textContent = 'Tot negen spelers. Stuur je vrienden de link, meer hebben ze niet nodig. Jullie computers maken direct verbinding en kunnen daarbij elkaars IP-adres zien.';
    else if (mode === 'claude') p.textContent = site ? 'Zonder Claude-account samen spelen kan op de openbare website: ' : 'Tot negen spelers. Vrienden hebben een Claude-account nodig en een uitnodiging van de eigenaar van deze pagina, via Delen.';
    else p.textContent = '';
    if (mode === 'claude' && site) { const a = el('a', '', site.replace(/^https:\/\/|\/$/g, '')); a.href = site; a.target = '_blank'; a.rel = 'noopener'; p.append(a); }
  }
  const joinInvited = () => { if (busy || net.status === 'connecting' || !invited) return; nick.blur(); busy = true; net.message = ''; view(); emit('join', invited, true); };
  $('invGo').addEventListener('click', joinInvited);
  let shareT = 0;
  const phone = () => body.classList.contains('touch') && !!navigator.share, shareLabel = () => { $('share').textContent = phone() ? 'Deel uitnodigingslink' : 'Kopieer uitnodigingslink'; };
  $('share').addEventListener('click', async () => {
    if (phone()) try { await navigator.share({ title: GAME, text: FLAG ? 'Doe mee, ieder voor zich. Verstop je vlag goed.' : 'Doe mee, de zombies komen eraan.', url: link() }); return; } catch (e) { if (e?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(link()); $('share').textContent = 'Link gekopieerd'; }
    catch { linkShown = true; view(); getSelection()?.selectAllChildren($('linkO')); $('share').textContent = 'Kopieer de link hieronder'; }
    clearTimeout(shareT); shareT = setTimeout(shareLabel, 2000);
  });
  $('coop').addEventListener('click', () => { wantJoin = true; net.message = ''; view(); });
  $('quit').addEventListener('click', () => { wantJoin = net.status === 'joined' && body.dataset.state === 'menu'; busy = false; net.message = ''; invited = ''; linkShown = false; setHash(''); emit('leave'); view(); });
  $('mk').addEventListener('click', () => { busy = true; net.message = ''; view(); emit('create'); });
  const code = $('code');
  code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); });
  $('codeF').addEventListener('submit', e => {
    e.preventDefault();
    if (code.value.length < 4) { net.message = 'Een code heeft vier tekens.'; view(); code.focus(); return; }
    code.blur(); busy = true; net.message = ''; view(); emit('join', code.value);
  });
  let copyT = 0;
  $('copy').addEventListener('click', async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(net.code); } catch { ok = false; getSelection()?.selectAllChildren($('codeO')); }
    $('copy').textContent = ok ? 'Gekopieerd' : 'Geselecteerd'; clearTimeout(copyT); copyT = setTimeout(() => { $('copy').textContent = 'Kopieer'; }, 1600);
  });
  const nick = $('nick'), clean = v => v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim().slice(0, 14);
  nick.value = clean(store.get('name') || '');
  nick.addEventListener('input', () => { store.set('name', clean(nick.value)); emit('name', clean(nick.value) || 'Speler'); });
  nick.addEventListener('keydown', e => { if (e.key !== 'Enter') return; nick.blur(); if (body.dataset.view === 'invited') joinInvited(); });

  // ---- weapon locker
  const locker = $('locker');
  const closeLocker = () => { if (!locker.hidden) emit('close'); };
  $('lockX').addEventListener('click', closeLocker);
  locker.addEventListener('click', e => { if (e.target === locker) closeLocker(); });
  addEventListener('keydown', e => { // capture: the key that closes the locker must not reach the game as well
    if (locker.hidden || !['KeyE', 'Escape'].includes(e.code)) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) closeLocker();
  }, true);
  function fill(ul, items, verb, ev, none) {
    ul.replaceChildren(...(items?.length ? items.map(w => {
      const li = el('li'), b = el('button'); b.type = 'button';
      b.append(el('b', '', w.name), el('small', '', w.mag == null ? 'Heeft geen munitie nodig' : `${w.mag} in magazijn, ${w.reserve} reserve`), el('em', '', verb));
      b.addEventListener('click', () => emit(ev, w.id)); li.append(b); return li;
    }) : [(() => { const li = el('li'); li.append(el('p', '', none)); return li; })()]));
  }

  // pointerdown and not click: a phone gives no click while another finger is steering
  $('friendly').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); emit('friendly'); });
  $('go').addEventListener('click', () => {
    const s = body.dataset.state;
    if (s === 'menu') emit('start', net.status === 'joined' ? 'coop' : 'solo'); else if (s === 'pause') emit('resume'); else if (s === 'over') emit('restart');
  });
  $('goon').addEventListener('click', () => emit('goon'));
  $('again').addEventListener('click', () => emit('restart'));
  $('reloadPage').addEventListener('click', () => location.reload());
  $('qual').addEventListener('change', e => emit('quality', e.target.value));

  const sens = $('sens'), snd = $('snd');
  const showSens = () => { $('sensO').textContent = (+sens.value).toFixed(1).replace('.', ','); };
  const s0 = parseFloat(store.get('sens'));
  if (s0 >= 0.2 && s0 <= 3) sens.value = s0;
  showSens();
  sens.addEventListener('input', () => { showSens(); store.set('sens', sens.value); emit('sens', +sens.value); });
  snd.checked = store.get('muted') !== '1';
  snd.addEventListener('change', () => { store.set('muted', snd.checked ? '0' : '1'); emit('mute', !snd.checked); });

  let health = 100, waveSize = 0, waveNo = -1, bannerAnim;
  const flash = $('flash'), hit = $('hit'), cross = $('cross');

  return {
    setLoading(p, t) {
      if (body.dataset.state !== 'loading') state('loading');
      const v = Math.max(0, Math.min(1, p || 0)), pct = Math.round(v * 100);
      $('loadBar').style.transform = `scaleX(${v})`;
      $('load').setAttribute('aria-valuenow', pct);
      $('loadT').textContent = `${t || 'Laden'}, ${pct}%`;
    },
    showMenu(best, birthday = 0) {
      $('goon').hidden = !(birthday > STAGES[0].from); $('goon').textContent = `Verder op je ${birthday}e verjaardag`;
      head(GAME, LEAD, 'Alleen spelen'); net.running = false;
      $('best').textContent = best > 0 ? `Je beste score: ${nl(best)}` : '';
      state('menu');
    },
    showPause({ coop = net.status === 'joined' } = {}) { head('Pauze', FLAG ? (coop ? 'De ronde gaat door. Je bent nog steeds kwetsbaar.' : 'De vlaggen wachten op je.') : coop ? 'Je team vecht door en de zombies ook. Je bent nog steeds kwetsbaar.' : 'De zombies wachten op je.', 'Verder spelen'); $('best').textContent = ''; state('pause'); },
    showGameOver({ score = 0, total = score, ranks = null, wave = 1, kills = 0, accuracy = 0, best = 0, again = 0 } = {}) {
      backTo = again; $('goon').hidden = !again || (net.status === 'joined' && !net.isHost); $('goon').textContent = `Verder vanaf je ${again}e verjaardag`;
      head(net.status === 'joined' ? 'Jullie zijn overrompeld' : 'Je bent overrompeld', '', `Opnieuw vanaf ${STAGE.from} jaar`);
      const acc = accuracy <= 1 ? accuracy * 100 : accuracy;
      $('stats').innerHTML = [['Score', nl(score)], ['Leeftijd bereikt', nl(wave)], ['Zombies geveld', nl(kills)], ['Trefzekerheid', nl(acc) + '%'], ['Beste score', nl(Math.max(best, score))]]
        .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
      if (ranks) { // the table of a game together; names come from other people, so only as text
        $('stats').firstChild.firstChild.textContent = 'Jouw score';
        const box = el('div', 'ranks'), most = ranks[0].points, draw = ranks.length > 1 && ranks[1].points === most;
        box.append(el('dt', '', draw ? 'Gelijkspel' : ranks[0].me ? 'Jij hebt gewonnen' : `${ranks[0].name} heeft gewonnen`));
        for (const [i, r] of ranks.entries()) { const d = el('dd', r.me ? 'me' : ''); d.append(el('i', '', `${i + 1}`), el('span', '', r.name), el('em', '', `${nl(r.kills)} zombies, ${nl(r.frags)} ${r.frags === 1 ? 'speler' : 'spelers'}`), el('b', '', nl(r.points))); box.append(d); }
        const t = el('dd', 'sum'); t.append(el('i'), el('span', '', 'Samen'), el('em'), el('b', '', nl(total))); box.append(t); $('stats').firstChild.after(box);
      }
      $('best').textContent = score > 0 && score >= best ? 'Nieuwe beste score!' : '';
      state('over');
    },
    hideOverlays() { state('play'); },
    onFriendly(cb) { cbs.friendly.push(cb); },
    /** The switch for friendly fire: on, off, or null when playing alone. */
    setFriendly(on) { if (!changed('ff', on)) return; const b = $('friendly'); b.hidden = on === null; b.classList.toggle('off', on === false); b.setAttribute('aria-pressed', String(!!on)); $('friendlyT').textContent = on ? 'aan' : 'uit'; },
    onContinue(cb) { cbs.goon.push(cb); }, onStart(cb) { cbs.start.push(cb); }, onResume(cb) { cbs.resume.push(cb); }, onRestart(cb) { cbs.restart.push(cb); },
    // these two call back at once with the remembered setting
    onMute(cb) { cbs.mute.push(cb); cb(!snd.checked); },
    onSensitivity(cb) { cbs.sens.push(cb); cb(+sens.value); },
    onQuality(cb) { cbs.quality.push(cb); },
    setQuality(tier) { const r = document.querySelector(`#qual input[value="${tier}"]`); if (r) r.checked = true; },

    /** mag null: a weapon without ammunition. */
    setAmmo(mag, reserve, reloading, size = 40) {
      if (changed('bare', mag == null)) $('ammo').classList.toggle('bare', mag == null);
      if (mag == null) { text('amsg', $('ammoMsg'), ''); return; }
      text('mag', $('magN'), String(mag)); text('res', $('resN'), String(reserve));
      const low = mag <= Math.max(3, size * 0.2); if (changed('low', low)) $('ammo').classList.toggle('low', low);
      text('amsg', $('ammoMsg'), reloading ? 'Herladen…' : mag === 0 ? (reserve ? 'Herlaad' : 'Munitie op') : '');
    },
    setHealth(v) {
      v = Math.max(0, Math.min(100, v));
      const r = v > 0 ? Math.max(1, Math.round(v)) : 0;
      if (!changed('hp', r)) return;
      $('hpN').textContent = r; $('hpBar').style.transform = `scaleX(${r / 100})`;
      $('health').classList.toggle('low', r <= 30);
      const vg = $('vignette'); vg.style.opacity = r < 60 ? ((60 - r) / 60) ** 1.2 : 0; vg.classList.toggle('pulse', r <= 30);
      if (r < health - 0.5) flash.animate([{ opacity: Math.min(0.75, 0.25 + (health - r) / 50) }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
      health = r;
    },
    /** total: the points of all players together, left out when playing alone. */
    setScore(n, total) { if (changed('score', n)) $('scoreN').textContent = nl(n); if (changed('total', total)) $('scoreT').textContent = total === undefined ? '' : `Samen ${nl(total)}`; },
    // figures stand for the zombies of this wave, in threes as in the drawing; big waves show a number
    // next: seconds until the next wave, only during a break
    setWave(n, left, next = 0) {
      if (!changed('wave', n + '/' + left + '/' + next)) return;
      if (next > 0) { $('waveN').textContent = `${n + 1} jaar`; const q = $('squad'); q.classList.add('n'); q.textContent = `Zombies over ${next} s`; waveNo = -1; waveSize = 0; return; }
      $('waveN').textContent = n > 0 ? `${n} jaar` : '';
      const total = n !== waveNo ? left : Math.max(waveSize, left);
      const sq = $('squad');
      const many = total > (body.classList.contains('touch') ? 9 : 18);
      if (many) sq.textContent = `${nl(left)} zombies`;
      else if (n !== waveNo || total !== waveSize || sq.classList.contains('n')) sq.innerHTML = FIGURE.repeat(total);
      sq.classList.toggle('n', many); waveNo = n; waveSize = total;
      [...sq.children].forEach((c, i) => c.classList.toggle('x', i >= left));
    },
    /** Red letters while somebody runs off with the own flag; sub null hides them, calm makes them smaller. */
    setStolen(sub, calm = false) { const e = $('stolen'), on = sub != null; if (changed('stOn', on)) e.classList.toggle('on', on); if (!on) return; text('stSub', e.lastChild, sub); if (changed('stCalm', calm)) e.classList.toggle('calm', calm); },
    /** The other game: what to do now, a line below it, and how many are left. */
    setFlags(title, sub, left, hot) {
      if (changed('flT', title)) $('waveN').textContent = title; if (changed('flS', sub)) { $('squad').classList.add('n'); $('squad').textContent = sub; } if (changed('flH', hot)) $('wave').classList.toggle('hot', hot);
      if (changed('flL', left)) { $('scoreN').textContent = left; $('scoreT').textContent = 'nog in het spel'; }
    },
    /** How many fake flags are left to put down. */
    setFakes(n) { if (!changed('fakes', n)) return; $('fakeN').lastChild.textContent = $('tFakeN').textContent = n; $('fakeN').classList.toggle('zero', !n); $('tFake').classList.toggle('zero', !n); },
    setSpread(px) { const s = Math.round(Math.max(3, Math.min(90, px)) * 2) / 2; if (changed('spr', s)) cross.style.setProperty('--s', s + 'px'); },
    setAds(a) { const o = Math.round(Math.max(0, 1 - a * 1.8) * 20) / 20; if (changed('ads', o)) cross.style.opacity = o; },
    hitmarker({ head: h = false, kill = false } = {}) {
      hit.className = kill ? 'kill' : h ? 'head' : '';
      hit.getAnimations().forEach(a => a.cancel());
      hit.animate([{ opacity: 1, transform: `scale(${kill ? 1.5 : 1.2})` }, { opacity: 1, transform: 'scale(1)', offset: 0.35 }, { opacity: 0, transform: 'scale(1)' }], { duration: kill ? 420 : 220 });
    },
    // 0 = in front, positive = clockwise (to the right)
    damageFrom(a) {
      const s = dirs[dirI++ % dirs.length];
      s.style.transform = `rotate(${a}rad)`;
      s.getAnimations().forEach(x => x.cancel());
      s.animate([{ opacity: 0.95 }, { opacity: 0.8, offset: 0.4 }, { opacity: 0 }], { duration: 1100 });
    },
    feed(t, points, tier) {
      const p = document.createElement('p'); p.textContent = t; if (tier) { const r = document.createElement('i'); r.textContent = tier.name; r.style.color = tier.color; p.append(r); }
      if (points) { const b = document.createElement('b'); b.textContent = '+' + nl(points); p.append(b); }
      const f = $('feed'); f.prepend(p); while (f.children.length > 4) f.lastChild.remove();
      p.addEventListener('animationend', () => p.remove());
    },
    banner(t, sub = '') {
      const b = $('banner'); b.children[0].textContent = t; b.children[1].textContent = sub;
      bannerAnim?.cancel();
      bannerAnim = b.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none', offset: 0.1 }, { opacity: 1, transform: 'none', offset: 0.78 }, { opacity: 0 }], { duration: 2800 });
    },
    /** Health bars of living bosses, [{ name, hp, max }], over the top of the screen. */
    setBosses(list) {
      if (changed('bossN', list.length ? list.map(b => b.name).join('|') : '')) { $('boss').innerHTML = list.map(() => '<div><b></b><div class="bar"><u></u><i></i></div></div>').join(''); list.forEach((b, i) => { $('boss').children[i].firstChild.textContent = b.name; }); }
      list.forEach((b, i) => { const k = Math.round(Math.max(0, b.hp / b.max) * 400) / 400; if (changed('boss' + i, k)) for (const e of $('boss').children[i].lastChild.children) e.style.transform = `scaleX(${k})`; });
    },
    /** The dashboard: { kmh, hp, driver, arm: the gun or bottles { gun, label, level 0..1, warn } } while in a car, null outside. */
    setCar(c) {
      const arm = c?.arm, kind = arm ? (arm.gun ? 'gun' : 'jet') : ''; if (changed('armOn', kind)) { body.classList.toggle('gun', kind === 'gun'); body.classList.toggle('jet', kind === 'jet'); }
      if (arm) { const l = Math.round(arm.level * 100); if (changed('armL', l)) $('armBar').style.transform = `scaleX(${l / 100})`; text('armT', $('armT'), arm.label); if (changed('armW', !!arm.warn)) $('arm').classList.toggle('warn', !!arm.warn); }
      const on = c ? (c.driver ? 'drive' : 'ride') : ''; if (changed('carOn', on)) { body.classList.toggle('drive', on === 'drive'); body.classList.toggle('ride', on === 'ride'); } if (!c) return;
      text('kmh', $('kmhN'), String(Math.round(c.kmh))); const h = Math.round(c.hp); if (changed('carHp', c.name + h)) { $('carBar').style.transform = `scaleX(${h / 100})`; $('car').classList.toggle('low', h <= 30); text('carT', $('carT'), h > 0 ? c.name : 'Motor kapot tot je verjaardag'); }
    },
    /** Marker for the airdrop: angle to the right of where one looks, in radians, and the distance. null hides it. */
    setMark(angle, dist) {
      const on = angle !== null, m = $('mark'); if (changed('markOn', on)) m.classList.toggle('on', on); if (!on) return;
      const half = $('compass').clientWidth ? $('compass').clientWidth / 2 - 8 : Math.min(150, innerWidth * 0.2), d = angle * 180 / Math.PI * PX_PER_DEG, x = Math.round(Math.max(-half, Math.min(half, d)));
      if (changed('markX', x)) m.style.transform = `translateX(${x}px)`; const off = d < -half ? '\u2039 ' : '', on2 = d > half ? ' \u203a' : '', t = `${off}${Math.round(dist)} m${on2}`; if (changed('markT', t)) m.lastChild.textContent = t;
    },
    setCompass(yaw) { // camera yaw: 0 looks at -Z (north), positive turns left
      const d = (((-yaw * 180 / Math.PI) % 360) + 360) % 360, x = Math.round(-d * PX_PER_DEG * 2) / 2;
      if (changed('yaw', x)) $('strip').style.transform = `translateX(${x}px)`;
    },
    // ---- co-op and carried items
    /** tier: how rare the thing is ({ name, color }), shown behind the text. */
    setPrompt(t, tier) {
      t = t || ''; if (!changed('prompt', t + (tier?.name || ''))) return; $('promptR').textContent = $('tUseR').textContent = tier ? tier.name : ''; $('promptR').style.color = $('tUseR').style.color = tier ? tier.color : '';
      $('prompt').classList.toggle('on', !!t); if (t) $('promptT').textContent = $('tUseT').textContent = t; $('tUse').hidden = !t;
    },
    setMedkits(n) { if (!changed('med', n)) return; $('medN').lastChild.textContent = $('tMedN').textContent = n; $('medN').classList.toggle('zero', !n); $('tMed').classList.toggle('zero', !n); },
    /** How many traps are left: [bear traps, spike traps]. */
    setTraps(n) { if (!changed('traps', n.join())) return; n.forEach((c, i) => { const s = $(i ? 'spikeN' : 'bearN'), t = $(i ? 'tSpikeN' : 'tBearN'); s.lastChild.textContent = t.textContent = c; s.classList.toggle('zero', !c); t.parentNode.classList.toggle('zero', !c); }); },
    /** Dots on the compass where guns lie: [angle to the north, colour, metres]. They move along with the strip. */
    setLoot(list) {
      const box = $('loot') || (() => { const b = el('div'); b.id = 'loot'; $('strip').append(b); return b; })(); if (!changed('loot', list.map(q => Math.round(q[0] * 57) + q[1] + (q[2] < 20 ? 1 : 0)).join())) return;
      box.replaceChildren(...list.flatMap(([a, color, d]) => [0, 1, 2].map(k => { const i = el('i'); i.style.left = `${((a * 180 / Math.PI + 360) % 360 + (k - 1) * 360) * PX_PER_DEG}px`; i.style.background = color; if (d < 20) i.className = 'near'; return i; })));
    },
    /** The picture goes black round a face. */
    scare(on) { body.classList.toggle('scare', on); if (!on) $('dark').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: 'ease-out' }); },
    setLives(n) { if (!changed('life', n)) return; $('lifeN').lastChild.textContent = n; $('lifeN').classList.toggle('zero', !n); },
    /** Touch buttons that depend on the weapon: the bayonet stab, and what fire and aim do with an axe. */
    setMelee(stab, axe) {
      if (changed('stab', stab)) $('tMelee').hidden = !stab;
      if (changed('axe', axe)) {
        $('touch').classList.toggle('axe', axe);
        $('tFire').setAttribute('aria-label', axe ? 'Slaan' : 'Schieten'); $('tAds').setAttribute('aria-label', axe ? 'Zware slag' : 'Richten');
      }
    },
    setSlots(slots) {
      if (!changed('slots', slots.map(w => w ? w.id + !!w.active : '-').join())) return;
      $('slots').replaceChildren(...slots.flatMap((w, i) => { if (!w || !w.id) return []; const s = el('span', w.active ? 'on' : ''); s.append(el('i', '', i + 1), w.name); return [s]; }));
    },
    setTeam(list) {
      if (!changed('team', list.map(p => [p.name, p.color, p.points, Math.round(p.health), p.alive, p.down, p.wait, p.ff].join()).join('|'))) return;
      const box = $('team'); box.classList.toggle('many', list.length > 4);
      while (box.children.length > list.length) box.lastChild.remove();
      list.forEach((p, i) => {
        let d = box.children[i];
        if (!d) { d = el('div'); const b = el('div', 'bar'); b.append(el('i')); d.append(el('span'), el('b'), b); box.append(d); }
        const out = p.alive === false || p.down;
        d.className = (out ? 'down' : '') + (p.me ? ' me' : '') + (p.ff ? ' ff' : ''); d.children[1].textContent = nl(p.points || 0); d.lastChild.style.color = COLOR.test(p.color) ? p.color : '';
        d.firstChild.textContent = String(p.name || 'Speler').slice(0, 14) + (p.wait ? ', wacht' : out ? ', uit' : '');
        d.lastChild.firstChild.style.transform = `scaleX(${out ? 0 : Math.max(0, Math.min(1, p.health / 100)) || 0})`;
      });
    },
    healProgress(v, label = 'Verband aanleggen') {
      if (v != null && changed('healT', label)) $('heal').firstChild.textContent = label;
      const on = v !== null && v !== undefined; if (changed('healOn', on)) $('heal').classList.toggle('on', on);
      if (on) $('healBar').style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`;
    },
    spectate(t) { t = t || ''; if (changed('spec', t)) $('spec').textContent = t; },
    // fields that are left out keep their value; running = the host's game is under way
    setNet(n) { net = { ...net, message: '', ...n }; if (n.status !== 'connecting' && n.status) busy = false; shareLabel(); view(); },
    onCreate(cb) { cbs.create.push(cb); }, onJoin(cb) { cbs.join.push(cb); }, onLeave(cb) { cbs.leave.push(cb); },
    name: () => clean(nick.value) || 'Speler', onName(cb) { cbs.name.push(cb); },
    showLocker({ stored = [], carried = [] } = {}, { onStore, onTake, onClose } = {}) {
      cbs.store = onStore ? [onStore] : []; cbs.take = onTake ? [onTake] : []; cbs.close = onClose ? [onClose] : [];
      fill($('lockS'), stored, 'Pakken', 'take', 'De kist is leeg. Leg er een wapen in voor later.');
      fill($('lockC'), carried, 'Opbergen', 'store', 'Je hebt geen wapens bij je.');
      const first = locker.hidden; locker.hidden = false; if (first && !body.classList.contains('touch')) $('lockX').focus({ preventScroll: true });
    },
    hideLocker() { locker.hidden = true; if (locker.contains(document.activeElement)) document.activeElement.blur(); },
    get lockerOpen() { return !locker.hidden; },
    error(t) { $('error').hidden = false; $('error').firstElementChild.textContent = t; }
  };
}
