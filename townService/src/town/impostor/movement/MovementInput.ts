// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { Direction, PlayerLocation } from '../../../types/CoveyTownSocket';

/**
 * The four rotations a client may send. Shared types are declarations only, so the values are
 * listed here; the type annotation makes the compiler reject a value that is not a Direction.
 */
const DIRECTIONS: ReadonlyArray<Direction> = ['front', 'back', 'left', 'right'];

/**
 * Checks a `playerMovement` payload exactly as the browser sent it, before the server uses it.
 *
 * The payload comes from a client the server must not trust (design doc §19): it can be null, a
 * number, an object with string coordinates, an unknown rotation such as `'__proto__'`, extra
 * fields or a huge string. Any of those used to be stored as the player's location, which broke
 * the position estimate (and so kills and vents) and was relayed to every other browser.
 *
 * Pure: no sockets, no state. The Town drops the whole message when this returns undefined.
 *
 * @param raw the payload as received
 * @returns a NEW location holding only `x`, `y`, `rotation` and `moving` (no `interactableID`:
 * the Town sets that itself), or undefined if `x` or `y` is not a finite number (numeric strings
 * are refused too), `rotation` is not one of the four directions, or `moving` is not a boolean
 */
export default function sanitizedMovement(raw: unknown): PlayerLocation | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return undefined;
  }
  const { x, y, rotation, moving } = raw as Record<string, unknown>;
  if (
    typeof x !== 'number' ||
    !Number.isFinite(x) ||
    typeof y !== 'number' ||
    !Number.isFinite(y) ||
    typeof moving !== 'boolean' ||
    !DIRECTIONS.some(eachDirection => eachDirection === rotation)
  ) {
    return undefined;
  }
  return { x, y, rotation: rotation as Direction, moving };
}
