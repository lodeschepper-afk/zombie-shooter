// The places where one grows up. Every place is its own page load (?deel=park), so that a phone only holds one map in memory. What a
// player carries travels along in sessionStorage; players of one room find each other again under the same code.
export const STAGES = [
  { id: 'ziekenhuis', from: 1, to: 5, name: 'The hospital', load: 'Loading hospital', out: false, kit: [] },
  { id: 'park', from: 6, to: 14, name: 'The park', load: 'Loading park', out: true, go: 'Off to the park', sub: "You're too big for the hospital", kit: ['rifle', 'shotgun'] },
  { id: 'stad', from: 15, to: 999, name: 'The base', load: 'Loading terrain', out: true, go: 'Out into the wide world', sub: "You're too old for the playground", kit: ['heavy', 'shotgun'] },
];
/** The other game on the grown-ups' map: every man for himself, see flags.js. Not a place one grows into. */
export const FLAGS = { id: 'stad', key: 'vlag', from: 18, to: 18, name: 'Flag Heist', load: 'Loading terrain', out: true, kit: ['rifle', 'shotgun'] };
/** And another one there: hold the hill, see hill.js. */
export const HILLS = { id: 'stad', key: 'hill', from: 18, to: 18, name: 'King of the Hill', load: 'Loading terrain', out: true, kit: ['shotgun', 'axe'] };
export const keyOf = (s) => s.key || s.id;
const q = new URLSearchParams(location.search).get('deel');
export const STAGE = q === FLAGS.key ? FLAGS : q === HILLS.key ? HILLS : STAGES.find((s) => s.id === q) || STAGES[0], FLAG = STAGE === FLAGS, HILL = STAGE === HILLS, FFA = FLAG || HILL; // FFA: one of the games in which everybody is on their own
export const stageOf = (age) => STAGES.find((s) => age >= s.from && age <= s.to) || STAGES[STAGES.length - 1];
const KEY = 'groei.reis';
export const urlOf = (s) => location.pathname + (s === STAGES[0] ? '' : '?deel=' + keyOf(s));
/** Goes to another place. trip: what comes along, see main.js. */
export function travel(s, trip) { try { sessionStorage.setItem(KEY, JSON.stringify({ ...trip, to: keyOf(s), at: Date.now() })); } catch { /* private mode: start fresh there */ } location.assign(urlOf(s) + (trip?.code ? '#' + trip.code : '')); }
/** What this player brought from the place before, once. */
export const trip = (() => { try { const t = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); return t && t.to === keyOf(STAGE) && Date.now() - t.at < 300000 ? t : null; } catch { return null; } })();
