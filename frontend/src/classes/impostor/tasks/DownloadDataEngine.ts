// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/** How long a download takes, in milliseconds. */
export const DOWNLOAD_DURATION_MS = 8000;

/**
 * Handles the logic for the Download Data task: the player presses a button and the download runs
 * for a fixed time. The clock is passed in, so tests can move time by hand.
 */
export default class DownloadDataEngine implements TaskEngine {
  private readonly _now: () => number;

  private readonly _durationMs: number;

  private _startedAt?: number;

  /**
   * @param now the current time in milliseconds; Date.now by default
   * @param durationMs how long a download takes
   */
  constructor(now: () => number = Date.now, durationMs = DOWNLOAD_DURATION_MS) {
    this._now = now;
    this._durationMs = durationMs;
  }

  /** Whether the download has started and is not finished yet. */
  get isRunning(): boolean {
    return this._startedAt !== undefined && !this.isComplete();
  }

  /**
   * Starts the download.
   *
   * @returns true if it started now; false if it was already started
   */
  start(): boolean {
    if (this._startedAt !== undefined) {
      return false;
    }
    this._startedAt = this._now();
    return true;
  }

  /** How much of the download is done, from 0 (not started) to 1 (finished). */
  progress(): number {
    if (this._startedAt === undefined) {
      return 0;
    }
    return Math.min(1, Math.max(0, (this._now() - this._startedAt) / this._durationMs));
  }

  /** Whether the download has finished. */
  isComplete(): boolean {
    return this.progress() >= 1;
  }

  /** Stops the download and starts over from nothing. */
  reset(): void {
    this._startedAt = undefined;
  }
}
