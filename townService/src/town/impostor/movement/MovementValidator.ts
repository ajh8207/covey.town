// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { PlayerID } from '../../../types/CoveyTownSocket';

/**
 * How much faster than the legal speed a player may be over any long stretch, as a multiple. The
 * client walks at exactly the legal speed (the ship steps its physics at a fixed 60 Hz), so this
 * only has to absorb the clock difference between the server's receive times and the client's
 * frames, and the rounding of Matter's positions. 25 percent is far more than that and still stops
 * a speed hack that doubles the walk.
 */
export const SPEED_TOLERANCE_FACTOR = 1.25;

/**
 * The most walking, in milliseconds at the legal speed, that a player may have "in the bank".
 * A move is paid for out of the bank. The bank fills as time passes (see
 * {@link SPEED_TOLERANCE_FACTOR}) up to this limit, and starts full.
 *
 * It covers what honest play does to the receive times: a network stall of up to about a second
 * followed by the burst of positions the client sent meanwhile, or two moves arriving together.
 * It is also the biggest single jump a cheater gets, so it is kept to one second of walking
 * (400 px on the ship) and is NOT multiplied by the tolerance factor.
 *
 * A bank, rather than "speed x elapsed time + extra" on every move, is what keeps the extra from
 * being granted again on every move: a hack that adds a little on each heartbeat drains the bank.
 */
export const MAX_BANKED_WALK_MS = 1000;

/**
 * How far into debt the bank may go, in map pixels of walking, for the rounding of positions
 * (they are floats from the physics engine). It is a debt, not a gift: it is paid back out of
 * the time that passes, so it never adds up to more than this once. (A flat allowance on every
 * move would let a cheater send a move of that size a thousand times a second.)
 */
export const DISTANCE_SLACK_PX = 10;

/** A player's last accepted position, and the walking they have banked as of that moment */
interface PlayerMovementState {
  x: number;
  y: number;
  atMs: number;
  bankedWalkMs: number;
}

/**
 * Decides whether a position that a client reported is one a player could have walked to since
 * their last accepted position (DS-6, design doc G14). It is the server's answer to a client that
 * teleports or speeds up, because the client is trusted with its own collisions but not with how
 * far it goes.
 *
 * The rule, for a move to a new position after `elapsed` milliseconds:
 *
 * 1. `bank = min(bank + elapsed x SPEED_TOLERANCE_FACTOR, MAX_BANKED_WALK_MS)`;
 * 2. the move needs `distance / speed` milliseconds of walking, and is accepted when the
 *    bank can pay it (the bank may fall {@link DISTANCE_SLACK_PX} of walking into debt, for
 *    rounding), after which it is paid out of the bank;
 * 3. a rejected move changes nothing, so the next move is judged against the same last accepted
 *    position, and the time since then keeps filling the bank.
 *
 * So over any long stretch a player can cover at most 25 percent more than the legal speed, plus
 * one bank (about a second of walking). A move that does not change x or y (a turn, a stop) costs
 * nothing. A coordinate that is not a finite number is always rejected.
 *
 * Time is passed in, never read, so the class has no timers and no sockets (domain rule 6). The
 * first position of a player, and the first after {@link MovementValidator.forget}, is accepted
 * as it is. A server-forced move must be reported with {@link MovementValidator.rebase}: a
 * teleport the server ordered is legal.
 */
export default class MovementValidator {
  private readonly _states = new Map<PlayerID, PlayerMovementState>();

  /**
   * Judges a reported position and, if it is accepted, makes it the player's new reference.
   *
   * @param playerID the player who moved
   * @param to the position the client reported
   * @param nowMs when the move arrived, in the clock's milliseconds
   * @param speedPxPerS how fast this player may walk right now, in map pixels per second
   * @returns true if the player could have walked there; false if the move must be refused
   */
  public check(
    playerID: PlayerID,
    to: { x: number; y: number },
    nowMs: number,
    speedPxPerS: number,
  ): boolean {
    if (!Number.isFinite(to.x) || !Number.isFinite(to.y)) {
      return false;
    }
    const state = this._states.get(playerID);
    if (!state) {
      this.rebase(playerID, to, nowMs);
      return true;
    }
    const elapsedMs = Math.max(0, nowMs - state.atMs);
    const bankedWalkMs = Math.min(
      state.bankedWalkMs + elapsedMs * SPEED_TOLERANCE_FACTOR,
      MAX_BANKED_WALK_MS,
    );
    const distancePx = Math.hypot(to.x - state.x, to.y - state.y);
    const neededMs = (distancePx / speedPxPerS) * 1000;
    const leftMs = bankedWalkMs - neededMs;
    if (leftMs < -(DISTANCE_SLACK_PX / speedPxPerS) * 1000) {
      return false;
    }
    this._states.set(playerID, {
      x: to.x,
      y: to.y,
      atMs: nowMs,
      bankedWalkMs: leftMs,
    });
    return true;
  }

  /**
   * Makes a position the player's reference with a full bank, without judging it: for a move the
   * server itself ordered (a forced move), after which the player legitimately is there.
   *
   * @param playerID the player who was moved
   * @param at where the server put them
   * @param nowMs when, in the clock's milliseconds
   */
  public rebase(playerID: PlayerID, at: { x: number; y: number }, nowMs: number): void {
    this._states.set(playerID, {
      x: at.x,
      y: at.y,
      atMs: nowMs,
      bankedWalkMs: MAX_BANKED_WALK_MS,
    });
  }

  /**
   * @param playerID the player to look up
   * @returns the last position accepted for the player (where the server sends them back to), or
   * undefined if there is none
   */
  public lastAcceptedOf(playerID: PlayerID): { x: number; y: number } | undefined {
    const state = this._states.get(playerID);
    return state && { x: state.x, y: state.y };
  }

  /**
   * Drops everything known about a player, so their next position is accepted as it is. For a
   * player who leaves, and for one whose coordinates change meaning (joining or leaving the
   * match, whose ship coordinates are nowhere near the town's).
   *
   * @param playerID the player to forget
   */
  public forget(playerID: PlayerID): void {
    this._states.delete(playerID);
  }
}
