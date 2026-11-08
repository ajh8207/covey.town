// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/** How close (as a share of the full travel, 0 to 1) the marker must be to the line. */
export const ALIGN_TOLERANCE = 0.06;

/**
 * Handles the logic for Align Engine Output: the engine's output marker starts off the target line
 * and the player slides it back. The offset goes from -1 (top) to 1 (bottom); 0 is on the line.
 */
export default class AlignEngine implements TaskEngine {
  private readonly _random: () => number;

  private _offset = 0;

  private _aligned = false;

  /**
   * @param random returns a number in [0, 1); Math.random by default, fixed in tests
   */
  constructor(random: () => number = Math.random) {
    this._random = random;
    this.reset();
  }

  /** Where the marker is, from -1 (top) to 1 (bottom). */
  get offset(): number {
    return this._offset;
  }

  /**
   * Moves the marker.
   *
   * @param offset the new offset, clamped to -1..1
   */
  move(offset: number): void {
    if (!this._aligned) {
      this._offset = Math.max(-1, Math.min(1, offset));
    }
  }

  /**
   * Lets go of the slider; the task is done if the marker is on the line.
   *
   * @returns true when the marker was aligned
   */
  release(): boolean {
    if (Math.abs(this._offset) <= ALIGN_TOLERANCE) {
      this._aligned = true;
    }
    return this._aligned;
  }

  /** Whether the output is aligned. */
  isComplete(): boolean {
    return this._aligned;
  }

  /** Moves the marker well off the line again (at least 0.4 away, either side). */
  reset(): void {
    const size = 0.4 + this._random() * 0.5;
    this._offset = this._random() < 0.5 ? -size : size;
    this._aligned = false;
  }
}
