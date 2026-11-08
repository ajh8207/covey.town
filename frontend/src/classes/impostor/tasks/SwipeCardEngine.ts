// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/** A swipe faster than this (milliseconds) is too fast to read. */
export const SWIPE_MIN_MS = 450;

/** A swipe slower than this (milliseconds) is too slow to read. */
export const SWIPE_MAX_MS = 1400;

/** How the reader judged a full swipe. */
export type SwipeResult = 'tooFast' | 'tooSlow' | 'accepted';

/**
 * Handles the logic for the Swipe Card task: the card must go all the way through the reader at
 * a steady speed, neither too fast nor too slow.
 */
export default class SwipeCardEngine implements TaskEngine {
  private _accepted = false;

  /**
   * Judges one full swipe.
   *
   * @param durationMs how long the card took from one end of the slot to the other
   * @returns the reader's verdict; an accepted swipe finishes the task
   */
  swipe(durationMs: number): SwipeResult {
    if (durationMs < SWIPE_MIN_MS) {
      return 'tooFast';
    }
    if (durationMs > SWIPE_MAX_MS) {
      return 'tooSlow';
    }
    this._accepted = true;
    return 'accepted';
  }

  /** Whether a swipe was accepted. */
  isComplete(): boolean {
    return this._accepted;
  }

  /** Forgets any accepted swipe. */
  reset(): void {
    this._accepted = false;
  }
}
