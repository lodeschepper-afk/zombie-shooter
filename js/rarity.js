// How good every weapon is, best first, and how often it turns up because of that.
export const TIERS = {
  legendary: { name: 'Legendarisch', color: '#ffb03b' },
  epic: { name: 'Episch', color: '#c58bff' },
  rare: { name: 'Zeldzaam', color: '#6cb6ff' },
  common: { name: 'Normaal', color: '#d9d4c8' },
};
export const RANKING = ['rpg', 'minigun', 'lightning', 'heavy', 'shotgun', 'rifle', 'bayonet', 'drum', 'axe', 'knife'];
const TIER_OF = { rpg: 'legendary', minigun: 'legendary', lightning: 'epic', heavy: 'epic', shotgun: 'rare', rifle: 'rare', bayonet: 'common', drum: 'common', axe: 'common', knife: 'common' };
export const tierOf = (id) => TIERS[TIER_OF[id]] || TIERS.common;
const pick = (a) => a[Math.random() * a.length | 0];

/** What lies on the map in one wave for a team of this size, best first. There is always an RPG or a minigun among it. */
export function weaponsForWave(team = 1) {
  const more = team - 1, first = pick(['rpg', 'minigun']), out = [first];
  if (Math.random() < 0.12 + more * 0.04) out.push(first === 'rpg' ? 'minigun' : 'rpg');
  const chance = 0.45 + more * 0.05; for (const id of ['lightning', 'heavy']) if (Math.random() < chance) out.push(id);
  for (let i = 0; i < 3 + Math.ceil(more / 3); i++) out.push(i < 2 ? ['shotgun', 'rifle'][i] : pick(['shotgun', 'rifle']));
  const plain = ['bayonet', 'drum', 'axe']; for (let i = 0; i < 7 + Math.min(5, more); i++) out.push(i < 3 ? plain[i] : pick(plain));
  return out;
}

/** The gun in an airdrop, as a bit of its content. rich: after a boss. */
export const DROP_GUNS = { drum: 2, heavy: 4, minigun: 8, rpg: 16, shotgun: 32, lightning: 64 };
const ODDS = [['rpg', 0.06, 0.18], ['minigun', 0.06, 0.18], ['lightning', 0.10, 0.22], ['heavy', 0.13, 0.22], ['shotgun', 0.25, 0.20], ['drum', 0.25, 0]];
export function dropGun(rich) { let r = Math.random(); for (const [id, some, much] of ODDS) if ((r -= rich ? much : some) < 0) return DROP_GUNS[id]; return 0; }
export const gunInDrop = (kind) => Object.keys(DROP_GUNS).find((id) => kind & DROP_GUNS[id]) || null;
