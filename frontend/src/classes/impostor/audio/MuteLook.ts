// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// What the speaker button shows for a mute state: which badge and which label. No Phaser, so it
// is tested in Jest together with MuteState.
import { MUTE_KEY } from './SoundSettings';

/** The texture key of the "sound on" badge. */
export const BADGE_ON_KEY = 'badge-sound-on';

/** The texture key of the "muted" badge. */
export const BADGE_MUTED_KEY = 'badge-sound-muted';

/**
 * The texture to show.
 *
 * @param muted true while the ship is muted
 * @returns the key of the matching badge
 */
export function badgeKey(muted: boolean): string {
  return muted ? BADGE_MUTED_KEY : BADGE_ON_KEY;
}

/**
 * The words on the button's hover label.
 *
 * @param muted true while the ship is muted
 * @returns what the label says
 */
export function muteLabel(muted: boolean): string {
  return muted ? `Muted (${MUTE_KEY})` : `Sound on (${MUTE_KEY})`;
}
