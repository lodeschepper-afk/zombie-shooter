// Indoors things fall through the ceiling, outdoors they hang from a parachute.
import { STAGE } from './stage.js';
import * as IN from './airdrop-in.js';
import * as SKY from './airdrop-sky.js';
export const OUT = STAGE.out, { DROP, dropSite, createAirdrop } = OUT ? SKY : IN;
