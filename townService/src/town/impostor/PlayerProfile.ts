// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The rules for a player's profile (display name and suit colour) in an Impostor game. The
// browser sends what the player picked; nothing it sends is trusted, so everything is checked
// here before it is shown to the other players.
import InvalidParametersError from '../../lib/InvalidParametersError';
import { ImpostorPlayerProfile } from '../../types/CoveyTownSocket';
import { COSMETIC_SLOTS, isCosmeticId } from './Cosmetics';

/**
 * How many suit colours there are. A profile's colour is a number from 0 to one less than this.
 * The colours themselves are in the frontend (CREW_COLOURS in CrewLook.ts), which must have this
 * many.
 */
export const CREW_COLOUR_COUNT = 10;

/** The longest display name allowed, in characters. */
export const DISPLAY_NAME_MAX_LENGTH = 16;

export const PROFILE_ONLY_IN_LOBBY_MESSAGE = 'A profile can only be changed in the lobby';
export const PROFILE_INVALID_MESSAGE = 'Invalid profile';
export const PROFILE_NAME_INVALID_MESSAGE = 'Invalid display name';
const NAME_LIMIT = `${DISPLAY_NAME_MAX_LENGTH} characters`;
export const PROFILE_NAME_TOO_LONG_MESSAGE = `A display name can have at most ${NAME_LIMIT}`;
export const PROFILE_NAME_TAKEN_MESSAGE = 'That name is already taken';
export const PROFILE_COLOUR_INVALID_MESSAGE = 'Invalid suit colour';
export const PROFILE_COSMETIC_INVALID_MESSAGE = 'Invalid cosmetic';

/**
 * A display name with control characters removed, every run of spaces made one space, and no
 * space at either end.
 *
 * @param raw the name as it was sent
 * @returns the tidied name, which may be empty
 */
export function tidiedDisplayName(raw: string): string {
  const spaced = raw.replace(/\s+/g, ' ');
  const printable = [...spaced].filter(char => char >= ' ' && char !== '\u007f').join('');
  return printable.trim();
}

/**
 * Checks a profile a player sent and returns only the parts that are allowed to be shown.
 * Anything else in it is dropped, so a browser cannot make the server pass extra data on.
 *
 * @param profile what the player sent
 * @param namesInUse the user names and display names of the other players in the game
 * @returns the profile to store; empty if the player chose nothing
 * @throws InvalidParametersError if the name or the colour is not allowed
 */
export function checkedProfile(
  profile: unknown,
  namesInUse: ReadonlyArray<string>,
): ImpostorPlayerProfile {
  if (typeof profile !== 'object' || profile === null || Array.isArray(profile)) {
    throw new InvalidParametersError(PROFILE_INVALID_MESSAGE);
  }
  const { displayName, colour } = profile as Record<string, unknown>;
  const checked: ImpostorPlayerProfile = {};
  if (displayName !== undefined) {
    if (typeof displayName !== 'string') {
      throw new InvalidParametersError(PROFILE_NAME_INVALID_MESSAGE);
    }
    const name = tidiedDisplayName(displayName);
    if (name.length > DISPLAY_NAME_MAX_LENGTH) {
      throw new InvalidParametersError(PROFILE_NAME_TOO_LONG_MESSAGE);
    }
    // Two players with the same name could pass for each other in a meeting.
    const wanted = name.toLowerCase();
    if (name && namesInUse.some(used => tidiedDisplayName(used).toLowerCase() === wanted)) {
      throw new InvalidParametersError(PROFILE_NAME_TAKEN_MESSAGE);
    }
    if (name) {
      checked.displayName = name;
    }
  }
  if (colour !== undefined) {
    // Written as "allowed if it is a whole number in range", so NaN and text are refused.
    const allowed =
      typeof colour === 'number' &&
      Number.isInteger(colour) &&
      colour >= 0 &&
      colour < CREW_COLOUR_COUNT;
    if (!allowed) {
      throw new InvalidParametersError(PROFILE_COLOUR_INVALID_MESSAGE);
    }
    checked.colour = colour as number;
  }
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  // Cosmetics are only ever one of the ids the server lists, so a browser cannot pass on a made-up
  // string (or a huge one) to every other player.
  COSMETIC_SLOTS.forEach(slot => {
    const chosen = (profile as Record<string, unknown>)[slot];
    if (chosen === undefined) {
      return;
    }
    if (!isCosmeticId(slot, chosen)) {
      throw new InvalidParametersError(PROFILE_COSMETIC_INVALID_MESSAGE);
    }
    checked[slot] = chosen;
  });
  return checked;
}
