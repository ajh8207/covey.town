// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { Direction, PlayerID, PlayerLocation } from '../../../types/CoveyTownSocket';

/** How far past the last recorded position an estimate may reach, in milliseconds of walking. */
export const MAX_EXTRAPOLATION_MS = 250;

/**
 * Which way each rotation moves a player, in map pixels per pixel walked. Matches the town scene:
 * 'front' walks down the screen (+y), 'back' up (-y).
 */
const stepByRotation: Record<Direction, { dx: number; dy: number }> = {
  front: { dx: 0, dy: 1 },
  back: { dx: 0, dy: -1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

/** A position the server accepted, and when */
export interface RecordedPosition {
  /** The position as accepted */
  readonly location: PlayerLocation;
  /** When it was accepted, in the clock's milliseconds */
  readonly atMs: number;
}

/**
 * @param playerID the player whose speed is wanted
 * @returns how fast that player walks right now, in map pixels per second
 */
export type SpeedResolver = (playerID: PlayerID) => number;

/**
 * Remembers each player's last accepted position and estimates where they are now (design doc
 * §15.7), so a rule such as a kill range check can use a position that is at most a heartbeat old.
 *
 * The estimate walks the last position along its rotation at the player's speed, for the time
 * since it was recorded but never more than {@link MAX_EXTRAPOLATION_MS}: a client that stops
 * sending is not walked through walls forever. A rotation is one of four directions, so a
 * diagonal walk (possible in the ship) is estimated along one axis; the cap bounds that error.
 *
 * Pure rule logic: no sockets and no timers. Callers pass the time in.
 */
export default class PositionTracker {
  private readonly _speedOf: SpeedResolver;

  private readonly _recorded = new Map<PlayerID, RecordedPosition>();

  /**
   * @param speedOf how fast each player walks; asked at estimate time, so a player who joins or
   * leaves the match is estimated at their current speed
   */
  constructor(speedOf: SpeedResolver) {
    this._speedOf = speedOf;
  }

  /**
   * Replaces the player's last accepted position.
   *
   * @param playerID the player who moved
   * @param location where they are; copied, so later changes to the object do not leak in
   * @param atMs when the position was accepted
   */
  public record(playerID: PlayerID, location: PlayerLocation, atMs: number): void {
    this._recorded.set(playerID, { location: { ...location }, atMs });
  }

  /**
   * Drops everything known about a player, for when they leave.
   *
   * @param playerID the player who left
   */
  public forget(playerID: PlayerID): void {
    this._recorded.delete(playerID);
  }

  /**
   * @param playerID the player to look up
   * @returns a copy of the player's last accepted position and its time, or undefined if none
   */
  public lastRecorded(playerID: PlayerID): RecordedPosition | undefined {
    const recorded = this._recorded.get(playerID);
    return recorded && { location: { ...recorded.location }, atMs: recorded.atMs };
  }

  /**
   * @param playerID the player to estimate
   * @param nowMs the current time, on the same clock as the recorded times
   * @returns where the player probably is now: the last position if they were standing still or
   * the time is earlier than the record (clock skew), otherwise the last position walked forward
   * for at most {@link MAX_EXTRAPOLATION_MS}; undefined if nothing was recorded
   */
  public estimate(playerID: PlayerID, nowMs: number): PlayerLocation | undefined {
    const recorded = this._recorded.get(playerID);
    if (!recorded) {
      return undefined;
    }
    const { location, atMs } = recorded;
    const walkedMs = Math.min(nowMs - atMs, MAX_EXTRAPOLATION_MS);
    if (!location.moving || walkedMs <= 0) {
      return { ...location };
    }
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // An own-property lookup, so a rotation such as 'foo' or '__proto__' that got recorded anyway
    // is not walked at all instead of throwing or giving NaN (G19 finding 3)
    if (!Object.prototype.hasOwnProperty.call(stepByRotation, location.rotation)) {
      return { ...location };
    }
    const distance = (this._speedOf(playerID) * walkedMs) / 1000;
    const { dx, dy } = stepByRotation[location.rotation];
    return { ...location, x: location.x + dx * distance, y: location.y + dy * distance };
  }
}
