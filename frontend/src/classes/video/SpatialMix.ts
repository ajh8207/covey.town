/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 *
 * Spatial voice for the town: how loud another player sounds and which side the voice comes
 * from, worked out from where both players stand. Pure: no Web Audio, no timers.
 */

/** One tile of the town map, in pixels */
const TILE_PX = 32;

/** Closer than this a voice is at full volume (two tiles) */
export const FULL_VOLUME_RADIUS_PX = 2 * TILE_PX;

/**
 * At this distance a voice has faded to silence (eight tiles). Nothing blocks sound through
 * walls, so a wider range would let players overhear the next room on the ship (Nick's review of
 * PR #40). The call stops receiving a player beyond it: they could not be heard anyway.
 */
export const HEARING_RADIUS_PX = 8 * TILE_PX;

/** How far a voice moves to one ear; never all the way, so both ears still hear everyone */
const MAX_PAN = 0.8;

/** Within this distance the side is softened, so a player walking past does not jump ears */
const SOFT_PAN_RADIUS_PX = TILE_PX;

/** A point on the map, in pixels */
export interface MapPoint {
  /** Pixels from the left of the map */
  x: number;
  /** Pixels from the top of the map */
  y: number;
}

/** How one voice is played */
export interface SpatialMix {
  /** 0 (silent) to 1 (full volume) */
  volume: number;
  /** -1 (left ear only) to 1 (right ear only); 0 is centred */
  pan: number;
}

/** Full volume from the middle: meetings, and players sharing an area such as a game table */
export const centredMix: SpatialMix = { volume: 1, pan: 0 };

/**
 * How loud a voice is at a distance: full up to FULL_VOLUME_RADIUS_PX, then fading along a
 * curve (quick at first, gentle at the end, which sounds even to the ear) to silence at
 * HEARING_RADIUS_PX.
 *
 * @param distance pixels between the listener and the speaker
 */
export function volumeAtDistance(distance: number): number {
  if (distance <= FULL_VOLUME_RADIUS_PX) {
    return 1;
  }
  if (distance >= HEARING_RADIUS_PX) {
    return 0;
  }
  const fadeLength = HEARING_RADIUS_PX - FULL_VOLUME_RADIUS_PX;
  const remaining = 1 - (distance - FULL_VOLUME_RADIUS_PX) / fadeLength;
  return remaining * remaining;
}

/**
 * The volume and side of a speaker's voice for a listener. The map is seen from above, so only
 * left and right are told apart: a player straight above or below sounds centred.
 *
 * @param listener where the listening player stands
 * @param speaker where the speaking player stands
 */
export function spatialMix(listener: MapPoint, speaker: MapPoint): SpatialMix {
  const dx = speaker.x - listener.x;
  const dy = speaker.y - listener.y;
  const distance = Math.sqrt(dx * dx + dy * dy);
  const pan = (MAX_PAN * dx) / Math.max(distance, SOFT_PAN_RADIUS_PX);
  return { volume: volumeAtDistance(distance), pan };
}
