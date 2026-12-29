// What stands and lies where, for the place we are in: spots for supplies, safehouses, doors.
import { STAGE } from './stage.js';
const M = STAGE.id === 'stad' ? await import('./stad-place.js') : STAGE.id === 'park' ? await import('./park-map.js') : await import('./map.js');
export const SPOTS = M.spots, PLACES = M.PLACES, SHELTERS = M.SHELTERS, DOORS = M.DOORS;
export const DIM = M.DIM || { U: 3.5, V: 2.8, T: 0.1, H: 3, F: 0, doorW: 1.5, doorH: 2.2 }, HOUSE = M.HOUSE || { x: 0, z: 0, y: 0, T: 0.2, doorH: 2.2 }, HOUSE_LAMPS = M.HOUSE_LAMPS || [];
