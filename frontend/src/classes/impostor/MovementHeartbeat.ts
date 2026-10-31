// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { PlayerLocation } from '../../types/CoveyTownSocket';

/** How often the heartbeat re-sends our position while we walk, in milliseconds. */
export const HEARTBEAT_INTERVAL_MS = 100;

/** The timer functions the heartbeat uses, so tests can drive time by hand. */
export interface HeartbeatTimer {
  /** Calls `callback` every `intervalMs` until cleared; returns a handle */
  setInterval(callback: () => void, intervalMs: number): unknown;
  /** Stops an interval started by setInterval */
  clearInterval(handle: unknown): void;
}

/** The browser's own timers */
const browserTimer: HeartbeatTimer = {
  setInterval: (callback, intervalMs) => setInterval(callback, intervalMs),
  clearInterval: handle => clearInterval(handle as ReturnType<typeof setInterval>),
};

/**
 * @returns our player's position right now (the scene's sprite, not the last one sent), or
 * undefined if there is none yet
 */
export type LocationSource = () => PlayerLocation | undefined;

/**
 * Re-sends our position at most every {@link HEARTBEAT_INTERVAL_MS} while we walk, so the server's
 * last known position is never more than one interval old (design doc §15.7). A scene normally
 * sends a position only when the direction changes or we stop; in between the server would
 * otherwise only know where the walk started.
 *
 * Sends nothing while we stand still: the scene already sent the stop. While the server waits for
 * a forced move to be acknowledged it ignores these sends, and the heartbeat keeps sending the
 * newest position, so nothing stale is replayed once the acknowledgement arrives.
 */
export default class MovementHeartbeat {
  private readonly _send: (location: PlayerLocation) => void;

  private readonly _timer: HeartbeatTimer;

  private readonly _intervalMs: number;

  private _currentLocation: LocationSource = () => undefined;

  private _handle: unknown = undefined;

  /**
   * @param send what to do with each position (TownController sends it as a playerMovement)
   * @param timer the timers to use; tests pass fake ones
   * @param intervalMs how often to check, in milliseconds
   */
  constructor(
    send: (location: PlayerLocation) => void,
    timer: HeartbeatTimer = browserTimer,
    intervalMs = HEARTBEAT_INTERVAL_MS,
  ) {
    this._send = send;
    this._timer = timer;
    this._intervalMs = intervalMs;
  }

  /** True between start and stop */
  get isRunning(): boolean {
    return this._handle !== undefined;
  }

  /**
   * Starts the heartbeat. Calling it again while running only switches to the new location
   * source; it never starts a second timer.
   *
   * @param currentLocation where to read our position on each tick
   */
  public start(currentLocation: LocationSource): void {
    this._currentLocation = currentLocation;
    if (this._handle === undefined) {
      this._handle = this._timer.setInterval(() => this._tick(), this._intervalMs);
    }
  }

  /** Stops the heartbeat and clears its timer. Safe to call when it is not running. */
  public stop(): void {
    if (this._handle !== undefined) {
      this._timer.clearInterval(this._handle);
      this._handle = undefined;
    }
  }

  private _tick(): void {
    const location = this._currentLocation();
    if (location?.moving) {
      this._send({ ...location });
    }
  }
}
