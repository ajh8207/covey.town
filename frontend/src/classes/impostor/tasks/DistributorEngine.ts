// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';
import { angleGap } from './GyroEngine';

/** How fast each ring turns, in degrees per second. */
export const RING_SPEEDS: ReadonlyArray<number> = [110, 160, 220];

/** How close (degrees) to the top a ring must be when its button is pressed. */
export const RING_WINDOW = 22;

/**
 * Handles the logic for Calibrate Distributor: three rings turn at different speeds, and each must
 * be stopped by pressing its button while its mark passes the top. The clock is passed in.
 */
export default class DistributorEngine implements TaskEngine {
  private readonly _random: () => number;

  private _starts: number[] = [];

  private _locked: boolean[] = [];

  /**
   * @param random returns a number in [0, 1); Math.random by default, fixed in tests
   */
  constructor(random: () => number = Math.random) {
    this._random = random;
    this.reset();
  }

  /**
   * Where a ring's mark is at a time (stopped at the top once locked).
   *
   * @param ring the ring, 0 on the left
   * @param timeMs the time in milliseconds
   * @returns the mark's angle in degrees clockwise from up
   */
  angle(ring: number, timeMs: number): number {
    if (this._locked[ring]) return 0;
    return (this._starts[ring] + (RING_SPEEDS[ring] * timeMs) / 1000) % 360;
  }

  /**
   * Whether a ring is locked.
   *
   * @param ring the ring, 0 on the left
   * @returns true once its button was pressed at the right moment
   */
  isLocked(ring: number): boolean {
    return this._locked[ring] === true;
  }

  /**
   * Presses a ring's button.
   *
   * @param ring the ring, 0 on the left
   * @param timeMs the time of the press in milliseconds
   * @returns true if the mark was at the top and the ring locked
   */
  press(ring: number, timeMs: number): boolean {
    if (this._locked[ring] || RING_SPEEDS[ring] === undefined) return false;
    if (angleGap(this.angle(ring, timeMs), 0) <= RING_WINDOW) {
      this._locked[ring] = true;
      return true;
    }
    return false;
  }

  /** Whether every ring is locked. */
  isComplete(): boolean {
    return this._locked.every(locked => locked);
  }

  /** Unlocks every ring and gives each a random start angle. */
  reset(): void {
    this._starts = RING_SPEEDS.map(() => this._random() * 360);
    this._locked = RING_SPEEDS.map(() => false);
  }
}
