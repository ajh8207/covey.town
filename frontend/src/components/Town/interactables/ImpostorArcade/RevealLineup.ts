// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Where each crewmate stands on the role reveal poster, as in Among Us: this player in the middle
// and biggest, the others to either side, smaller the further out they stand. Pure, so it is
// tested in Jest.
import { PlayerID } from '../../../../types/CoveyTownSocket';

/** One crewmate's place on the poster. */
export interface LineupSpot {
  id: PlayerID;
  /** Places from the middle: 0 is the middle, negative to the left, positive to the right */
  offset: number;
  /** How far back they stand: 0 for this player, then 1, 2, ... going outwards */
  rank: number;
  /** Their size, from 1 (this player) down */
  scale: number;
}

/** The size of the crewmates either side of this player. */
const FIRST_SIDE_SCALE = 0.78;

/** How much smaller each next place out is. */
const SCALE_STEP = 0.07;

/** The smallest a crewmate is drawn. */
const MIN_SCALE = 0.5;

/**
 * The poster's line-up. This player stands in the middle; the others follow in the game's order,
 * starting after this player, first to the right, then to the left, and so on outwards.
 *
 * @param ids the crewmates on the poster, in the game's order
 * @param ourID this player, if they are among them (otherwise the first one stands in the middle)
 * @returns each crewmate's place, this player first
 */
export function revealLineup(ids: ReadonlyArray<PlayerID>, ourID?: PlayerID): LineupSpot[] {
  if (ids.length === 0) {
    return [];
  }
  const start = Math.max(0, ourID === undefined ? 0 : ids.indexOf(ourID));
  const ordered = [...ids.slice(start), ...ids.slice(0, start)];
  return ordered.map((id, place) => {
    const rank = Math.ceil(place / 2);
    // The middle place has no side (and 0 * -1 would be -0).
    let side = 0;
    if (place > 0) {
      side = place % 2 === 1 ? 1 : -1;
    }
    const scale = rank === 0 ? 1 : Math.max(MIN_SCALE, FIRST_SIDE_SCALE - SCALE_STEP * (rank - 1));
    return { id, offset: rank * side, rank, scale };
  });
}
