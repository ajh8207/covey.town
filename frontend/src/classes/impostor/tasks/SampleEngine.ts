// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/** How long the sample takes to analyse, in milliseconds. */
export const SAMPLE_TIME_MS = 20000;

/** How many tubes there are. */
export const SAMPLE_TUBES = 5;

/** Where the task is: not started, running, ready to pick, or done. */
export type SamplePhase = 'idle' | 'running' | 'ready' | 'done';

/**
 * Handles the logic for Inspect Sample: start the analysis, wait (the clock keeps running even
 * when the panel is closed), then pick the one odd tube. A wrong pick starts over.
 */
export default class SampleEngine implements TaskEngine {
  private readonly _now: () => number;

  private readonly _random: () => number;

  private _startedAt?: number;

  private _odd = 0;

  private _done = false;

  /**
   * @param now the current time in milliseconds; Date.now by default
   * @param random returns a number in [0, 1); Math.random by default
   */
  constructor(now: () => number = Date.now, random: () => number = Math.random) {
    this._now = now;
    this._random = random;
  }

  /** Where the task is now. */
  get phase(): SamplePhase {
    if (this._done) return 'done';
    if (this._startedAt === undefined) return 'idle';
    return this._now() - this._startedAt >= SAMPLE_TIME_MS ? 'ready' : 'running';
  }

  /** Whole seconds left in the analysis (0 when not running). */
  get secondsLeft(): number {
    if (this.phase !== 'running' || this._startedAt === undefined) return 0;
    return Math.ceil((SAMPLE_TIME_MS - (this._now() - this._startedAt)) / 1000);
  }

  /** The odd tube, once the analysis is done (0 to SAMPLE_TUBES - 1). */
  get oddTube(): number {
    return this._odd;
  }

  /** Starts the analysis (does nothing unless idle). */
  start(): void {
    if (this.phase === 'idle') {
      this._startedAt = this._now();
      this._odd = Math.floor(this._random() * SAMPLE_TUBES) % SAMPLE_TUBES;
    }
  }

  /**
   * Picks a tube.
   *
   * @param tube the tube, 0 on the left
   * @returns true for the odd tube (the task is done); a wrong pick starts over
   */
  pick(tube: number): boolean {
    if (this.phase !== 'ready') return false;
    if (tube === this._odd) {
      this._done = true;
      return true;
    }
    this._startedAt = undefined;
    return false;
  }

  /** Whether the right tube was picked. */
  isComplete(): boolean {
    return this._done;
  }

  /** Back to not started (used only when the whole task restarts, not when the panel closes). */
  reset(): void {
    this._startedAt = undefined;
    this._done = false;
  }
}
