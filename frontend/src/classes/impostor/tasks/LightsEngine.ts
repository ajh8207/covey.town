// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/** How many switches the panel has. */
export const LIGHT_SWITCH_COUNT = 5;

/**
 * Handles the logic for the Fix Lights panel: five switches start in a random mix of up and down
 * (never all up), and the lights come back when every switch is up.
 */
export default class LightsEngine implements TaskEngine {
  private readonly _random: () => number;

  private _up: boolean[] = [];

  /**
   * @param random returns a number in [0, 1); Math.random by default, fixed in tests
   */
  constructor(random: () => number = Math.random) {
    this._random = random;
    this.reset();
  }

  /**
   * Whether a switch is up.
   *
   * @param index the switch, 0 on the left
   * @returns true when it is up
   */
  isUp(index: number): boolean {
    return this._up[index] === true;
  }

  /**
   * Flips a switch (nothing happens once every switch is up).
   *
   * @param index the switch, 0 on the left
   */
  toggle(index: number): void {
    if (index >= 0 && index < LIGHT_SWITCH_COUNT && !this.isComplete()) {
      this._up[index] = !this._up[index];
    }
  }

  /** Whether every switch is up. */
  isComplete(): boolean {
    return this._up.every(up => up);
  }

  /** Sets the switches to a new random mix with at least one down. */
  reset(): void {
    this._up = Array.from({ length: LIGHT_SWITCH_COUNT }, () => this._random() < 0.5);
    if (this._up.every(up => up)) {
      this._up[Math.floor(this._random() * LIGHT_SWITCH_COUNT) % LIGHT_SWITCH_COUNT] = false;
    }
  }
}
