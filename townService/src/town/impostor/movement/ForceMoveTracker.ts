// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { PlayerID } from '../../../types/CoveyTownSocket';
import Clock, { TimerHandle } from '../Clock';

/** How long a player's own movement stays ignored while waiting for `forceMoveAck`. */
export const FORCE_MOVE_ACK_TIMEOUT_MS = 2000;

/** The forced move a player has not acknowledged yet */
interface PendingForceMove {
  seq: number;
  timer: TimerHandle;
}

/**
 * Remembers which players owe the server an acknowledgement of a forced move (design doc §15.7).
 * While a player owes one, the Town ignores that player's own movement, so a move the client sent
 * before it saw the teleport cannot undo the teleport. A lost acknowledgement cannot freeze
 * anyone: the player is released after {@link FORCE_MOVE_ACK_TIMEOUT_MS}.
 *
 * Pure rule logic: no sockets, and time comes from the injected {@link Clock}.
 */
export default class ForceMoveTracker {
  private readonly _clock: Clock;

  private readonly _timeoutMs: number;

  private readonly _pending = new Map<PlayerID, PendingForceMove>();

  private readonly _lastSeq = new Map<PlayerID, number>();

  /**
   * @param clock where the acknowledgement timeout is scheduled
   * @param timeoutMs how long to wait for an acknowledgement before releasing the player
   */
  constructor(clock: Clock, timeoutMs = FORCE_MOVE_ACK_TIMEOUT_MS) {
    this._clock = clock;
    this._timeoutMs = timeoutMs;
  }

  /**
   * Starts waiting for the player's acknowledgement. If one is already awaited, this replaces
   * it: the newest forced move wins, the earlier sequence number becomes stale, and the timeout
   * starts over.
   *
   * Numbers count up per player (1, 2, 3, ...), so a client learns nothing about forced moves
   * that happened to other players.
   *
   * @param playerID the player being moved
   * @returns the sequence number to send to that player
   */
  public issue(playerID: PlayerID): number {
    this._cancelTimer(playerID);
    const seq = (this._lastSeq.get(playerID) ?? 0) + 1;
    this._lastSeq.set(playerID, seq);
    const timer = this._clock.setTimeout(() => {
      if (this._pending.get(playerID)?.seq === seq) {
        this._pending.delete(playerID);
      }
    }, this._timeoutMs);
    this._pending.set(playerID, { seq, timer });
    return seq;
  }

  /**
   * @param playerID the player to check
   * @returns true if the player's own movement must be ignored right now
   */
  public isPending(playerID: PlayerID): boolean {
    return this._pending.has(playerID);
  }

  /**
   * Handles a `forceMoveAck`. Only the awaited sequence number releases the player; a stale or
   * never-issued number, an acknowledgement when none is awaited, and one that arrives after the
   * timeout are all ignored.
   *
   * @param playerID the player who sent the acknowledgement
   * @param seq the sequence number they acknowledged
   * @returns true if this released the player
   */
  public acknowledge(playerID: PlayerID, seq: number): boolean {
    if (this._pending.get(playerID)?.seq !== seq) {
      return false;
    }
    this._cancelTimer(playerID);
    this._pending.delete(playerID);
    return true;
  }

  /**
   * Drops everything known about a player, including the timeout, for when they disconnect.
   *
   * @param playerID the player who left
   */
  public forget(playerID: PlayerID): void {
    this._cancelTimer(playerID);
    this._pending.delete(playerID);
    this._lastSeq.delete(playerID);
  }

  private _cancelTimer(playerID: PlayerID): void {
    const pending = this._pending.get(playerID);
    if (pending) {
      this._clock.clearTimeout(pending.timer);
    }
  }
}
