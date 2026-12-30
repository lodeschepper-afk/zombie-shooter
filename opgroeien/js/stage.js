// The places where one grows up. Every place is its own page load (?deel=park), so that a phone only holds one map in memory. What a
// player carries travels along in sessionStorage; players of one room find each other again under the same code.
export const STAGES = [
  { id: 'ziekenhuis', from: 1, to: 5, name: 'Het ziekenhuis', load: 'Ziekenhuis laden', out: false, kit: [] },
  { id: 'park', from: 6, to: 14, name: 'Het park', load: 'Park laden', out: true, go: 'Op naar het park', sub: 'Je bent te groot voor het ziekenhuis', kit: ['rifle', 'shotgun'] },
  { id: 'stad', from: 15, to: 999, name: 'De basis', load: 'Terrein laden', out: true, go: 'De wijde wereld in', sub: 'Je bent te oud voor de speeltuin', kit: ['heavy', 'shotgun'] },
];
/** The other game on the grown-ups' map: every man for himself, see flags.js. Not a place one grows into. */
export const FLAGS = { id: 'stad', key: 'vlag', from: 18, to: 18, name: 'Vlaggenroof', load: 'Terrein laden', out: true, kit: ['rifle', 'shotgun'] };
export const keyOf = (s) => s.key || s.id;
const q = new URLSearchParams(location.search).get('deel');
export const STAGE = q === FLAGS.key ? FLAGS : STAGES.find((s) => s.id === q) || STAGES[0], FLAG = STAGE === FLAGS;
export const stageOf = (age) => STAGES.find((s) => age >= s.from && age <= s.to) || STAGES[STAGES.length - 1];
const KEY = 'groei.reis';
export const urlOf = (s) => location.pathname + (s === STAGES[0] ? '' : '?deel=' + keyOf(s));
/** Goes to another place. trip: what comes along, see main.js. */
export function travel(s, trip) { try { sessionStorage.setItem(KEY, JSON.stringify({ ...trip, to: keyOf(s), at: Date.now() })); } catch { /* private mode: start fresh there */ } location.assign(urlOf(s) + (trip?.code ? '#' + trip.code : '')); }
/** What this player brought from the place before, once. */
export const trip = (() => { try { const t = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); return t && t.to === keyOf(STAGE) && Date.now() - t.at < 300000 ? t : null; } catch { return null; } })();
