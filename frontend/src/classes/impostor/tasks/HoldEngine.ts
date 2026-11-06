// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/**
 * Handles the logic for "hold to finish" tasks (Fuel, Empty Garbage): progress only grows while
 * the player holds the control, and is kept when they let go. The clock is passed in, so tests
 * can move time by hand.
 */
export default class HoldEngine implements TaskEngine {
  private readonly _durationMs: number;

  private readonly _now: () => number;

  private _heldMs = 0;

  private _heldSince?: number;

  /**
   * @param durationMs how long the control must be held in total
   * @param now the current time in milliseconds; Date.now by default
   */
  constructor(durationMs: number, now: () => number = Date.now) {
    this._durationMs = durationMs;
    this._now = now;
  }

  /** Whether the control is held right now. */
  get isHeld(): boolean {
    return this._heldSince !== undefined;
  }

  /** Starts holding (does nothing if already held). */
  hold(): void {
    if (this._heldSince === undefined) {
      this._heldSince = this._now();
    }
  }

  /** Lets go; the time held so far counts. */
  release(): void {
    if (this._heldSince !== undefined) {
      this._heldMs += this._now() - this._heldSince;
      this._heldSince = undefined;
    }
  }

  /** How much is done, from 0 to 1. */
  progress(): number {
    const current = this._heldSince === undefined ? 0 : this._now() - this._heldSince;
    return Math.min(1, (this._heldMs + current) / this._durationMs);
  }

  /** Whether the control has been held long enough in total. */
  isComplete(): boolean {
    return this.progress() >= 1;
  }

  /** Starts over from nothing, not held. */
  reset(): void {
    this._heldMs = 0;
    this._heldSince = undefined;
  }
}
