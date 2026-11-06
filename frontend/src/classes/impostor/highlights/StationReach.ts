// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ImpostorRole } from '../../../types/CoveyTownSocket';

/** A station on the ship map (a TaskStation object): its name and where it is, in map pixels. */
export interface StationSpot {
  name: string;
  x: number;
  y: number;
  /**
   * The console as drawn on the ship (map pixels), when known. Reach is then measured to the
   * nearest edge of this box, so it does not matter where along the console the player stands,
   * or that a wall console's map point sits up inside the wall.
   */
  bounds?: { x: number; y: number; width: number; height: number };
}

/**
 * How far (map pixels) from the edge of a drawn console the player may stand and still use it.
 * The player's position is the middle of its body, which itself is about 40 px from its edge.
 */
export const EDGE_RANGE = 110;

/**
 * Extra distance (map pixels) before the station the player is already using stops glowing, so
 * the glow does not flicker on and off when the player stands right at the edge of the range.
 */
export const KEEP_MARGIN = 40;

/**
 * How far the player is from a station: to the nearest edge of its drawn console (0 when standing
 * over it) when known, otherwise to its map point.
 *
 * @param player where the player is, in map pixels
 * @param station the station
 * @returns the distance in map pixels
 */
export function distanceToStation(player: { x: number; y: number }, station: StationSpot): number {
  const box = station.bounds;
  if (!box) {
    return Math.hypot(station.x - player.x, station.y - player.y);
  }
  const dx = Math.max(box.x - player.x, 0, player.x - (box.x + box.width));
  const dy = Math.max(box.y - player.y, 0, player.y - (box.y + box.height));
  return Math.hypot(dx, dy);
}

/** A station this client can open, and whether the player already finished it. */
export interface PlayableStation {
  name: string;
  completed: boolean;
  /**
   * False while a step that must come first is not done (an upload before any download); a
   * station that is not ready cannot glow or be used. Missing means ready.
   */
  ready?: boolean;
}

/** How close (map pixels) a player must be to a station to use it. */
export const INTERACTION_RANGE = 180;

/**
 * The stations this player may use, so only these can glow for them. Each browser works this out
 * for its own player only, from data the server already sends to that player alone (its role), so
 * nobody else learns anything from it. Impostors have no tasks, so their tasks never glow.
 *
 * @param role the player's role, or undefined before the match starts (the lobby)
 * @param playable the stations this client can open, with whether each is done and ready
 * @returns the names of the stations the player may use now
 */
export function usableStations(
  role: ImpostorRole | undefined,
  playable: ReadonlyArray<PlayableStation>,
): Set<string> {
  if (role === 'Impostor') {
    return new Set();
  }
  return new Set(
    playable
      .filter(station => !station.completed && station.ready !== false)
      .map(station => station.name),
  );
}

/**
 * The nearest usable station within reach of the player, if there is one. When two are in reach
 * the closer one wins. A station with a drawn console is measured to its nearest edge and must be
 * within EDGE_RANGE; one without is measured to its map point and must be within `range`. The
 * station the player already has (`current`) keeps glowing until it is KEEP_MARGIN further away.
 *
 * @param player where the player stands, in map pixels
 * @param stations every station on the map
 * @param usable names of the stations this player may use
 * @param range how close the player must be to a station without a drawn console, in map pixels
 * @param current the station in reach on the previous frame, if any
 * @returns the station to highlight and use, or undefined when none is in reach
 */
export function stationInReach(
  player: { x: number; y: number },
  stations: ReadonlyArray<StationSpot>,
  usable: ReadonlySet<string>,
  range = INTERACTION_RANGE,
  current?: string,
): StationSpot | undefined {
  let nearest: StationSpot | undefined;
  let nearestDistance = Infinity;
  stations.forEach(station => {
    if (!usable.has(station.name)) {
      return;
    }
    const distance = distanceToStation(player, station);
    const limit =
      (station.bounds ? EDGE_RANGE : range) + (station.name === current ? KEEP_MARGIN : 0);
    if (distance <= limit && distance < nearestDistance) {
      nearest = station;
      nearestDistance = distance;
    }
  });
  return nearest;
}
