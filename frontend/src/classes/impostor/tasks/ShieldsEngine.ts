// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/** How many hexagons the shield panel has. */
export const SHIELD_CELLS = 7;

/**
 * Handles the logic for Prime Shields: some of the seven cells start unprimed (at least two), and
 * tapping one primes it for good. Done when every cell is primed.
 */
export default class ShieldsEngine implements TaskEngine {
  private readonly _random: () => number;

  private _primed: boolean[] = [];

  /**
   * @param random returns a number in [0, 1); Math.random by default, fixed in tests
   */
  constructor(random: () => number = Math.random) {
    this._random = random;
    this.reset();
  }

  /**
   * Whether a cell is primed.
   *
   * @param cell the cell, 0 in the middle
   * @returns true once primed
   */
  isPrimed(cell: number): boolean {
    return this._primed[cell] === true;
  }

  /**
   * Primes a cell (nothing happens if it is already primed).
   *
   * @param cell the cell, 0 in the middle
   */
  prime(cell: number): void {
    if (cell >= 0 && cell < SHIELD_CELLS) {
      this._primed[cell] = true;
    }
  }

  /** Whether every cell is primed. */
  isComplete(): boolean {
    return this._primed.every(primed => primed);
  }

  /** Unprimes a new random set of cells, at least two. */
  reset(): void {
    this._primed = Array.from({ length: SHIELD_CELLS }, () => this._random() < 0.5);
    let unprimed = this._primed.filter(primed => !primed).length;
    for (let cell = 0; unprimed < 2 && cell < SHIELD_CELLS; cell += 1) {
      if (this._primed[cell]) {
        this._primed[cell] = false;
        unprimed += 1;
      }
    }
  }
}
