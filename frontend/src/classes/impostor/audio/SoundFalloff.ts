// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// How loud, and how far left or right, a sound in the ship is for this player: it fades with the
// distance from where it happens to where this player stands, down to silence, so players only
// hear what happens around them (Kush). No Phaser, so it is tested in Jest.

/** A point on the ship map, in map pixels. */
export interface SoundSpot {
  x: number;
  y: number;
}

/** Closer than this (map pixels) a sound plays at full volume: about the same room. */
export const FULL_VOLUME_PX = 350;

/**
 * At this distance and beyond a sound is silent. It matches the distance the server sends a
 * Crewmate other players' positions (twice the 500 px vision radius) and is about the edge of the
 * screen vertically, so a player never hears a task or a vent across the ship.
 */
export const HEARING_RADIUS_PX = 1000;

/** How far left or right a sound can be panned (1 would be one ear only). */
export const MAX_PAN = 0.7;

/** Sideways distance (map pixels) at which a sound is panned fully to MAX_PAN. */
const FULL_PAN_PX = 1000;

/** How a sound is mixed for this player. */
export interface SpatialMix {
  /** Volume multiplier, 0 (out of earshot) to 1 */
  gain: number;
  /** Stereo position, -MAX_PAN (left) to MAX_PAN (right) */
  pan: number;
}

/**
 * The volume and stereo position of a sound. The curve: full volume within FULL_VOLUME_PX, then a
 * smooth S-shaped fade (smoothstep) to silence at HEARING_RADIUS_PX, and silent beyond. A sound to
 * the right of the player leans to the right ear.
 *
 * @param source where the sound happens
 * @param listener where this player stands
 * @returns the volume multiplier and pan
 */
export function spatialMix(source: SoundSpot, listener: SoundSpot): SpatialMix {
  const distance = Math.hypot(source.x - listener.x, source.y - listener.y);
  const past = (distance - FULL_VOLUME_PX) / (HEARING_RADIUS_PX - FULL_VOLUME_PX);
  const t = Math.min(1, Math.max(0, past));
  const gain = 1 - t * t * (3 - 2 * t);
  const pan = Math.max(
    -MAX_PAN,
    Math.min(MAX_PAN, ((source.x - listener.x) / FULL_PAN_PX) * MAX_PAN),
  );
  return { gain, pan };
}
