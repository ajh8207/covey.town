// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/** How close (degrees) a bead must be to its notch to lock in. */
export const GYRO_LOCK_DEGREES = 9;

/**
 * The difference between two angles, from 0 to 180 degrees.
 *
 * @param a an angle in degrees
 * @param b another angle in degrees
 * @returns how far apart they are
 */
export function angleGap(a: number, b: number): number {
  const d = (((a - b) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Handles the logic for Stabilize Steering (the gyro): each ring has a bead the player drags round
 * to that ring's notch, where it locks. Done when every bead is locked.
 */
export default class GyroEngine implements TaskEngine {
  private readonly _notches: ReadonlyArray<number>;

  private readonly _random: () => number;

  private _angles: number[] = [];

  private _locked: boolean[] = [];

  /**
   * @param notches the notch angle of each ring, degrees clockwise from up
   * @param random returns a number in [0, 1); Math.random by default, fixed in tests
   */
  constructor(notches: ReadonlyArray<number>, random: () => number = Math.random) {
    this._notches = notches;
    this._random = random;
    this.reset();
  }

  /**
   * Where a ring's bead is.
   *
   * @param ring the ring, 0 outermost
   * @returns its angle in degrees clockwise from up
   */
  angle(ring: number): number {
    return this._angles[ring];
  }

  /**
   * Whether a ring's bead is locked in its notch.
   *
   * @param ring the ring, 0 outermost
   * @returns true once locked
   */
  isLocked(ring: number): boolean {
    return this._locked[ring] === true;
  }

  /**
   * Turns a ring's bead to an angle; it locks (and snaps to the notch) when close enough.
   *
   * @param ring the ring, 0 outermost
   * @param degrees the new angle, clockwise from up
   */
  turn(ring: number, degrees: number): void {
    if (this._locked[ring] || this._notches[ring] === undefined) return;
    this._angles[ring] = ((degrees % 360) + 360) % 360;
    if (angleGap(this._angles[ring], this._notches[ring]) <= GYRO_LOCK_DEGREES) {
      this._angles[ring] = this._notches[ring];
      this._locked[ring] = true;
    }
  }

  /** Whether every bead is locked. */
  isComplete(): boolean {
    return this._locked.every(locked => locked);
  }

  /** Puts every bead at a random angle at least 60 degrees from its notch. */
  reset(): void {
    this._angles = this._notches.map(notch => (notch + 60 + this._random() * 240) % 360);
    this._locked = this._notches.map(() => false);
  }
}
