// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/** How many digits the O2 code has. */
export const O2_CODE_LENGTH = 5;

/**
 * A new random O2 code. One code belongs to one O2 sabotage: both keypads (O2 and Admin) show it,
 * and it stays the same until the sabotage ends. The sabotage system should call this once when an
 * O2 sabotage starts.
 *
 * @param random returns a number in [0, 1); Math.random by default, fixed in tests
 * @returns five digits
 */
export function newO2Code(random: () => number = Math.random): string {
  return Array.from({ length: O2_CODE_LENGTH }, () => String(Math.floor(random() * 10) % 10)).join(
    '',
  );
}

/**
 * Handles the logic for one O2 keypad (the O2 sabotage fix): the player types the sabotage's code
 * (shared by both keypads) and presses OK. A wrong code clears what was typed. The keypad only
 * reads the code; closing and reopening it never changes it.
 */
export default class O2KeypadEngine implements TaskEngine {
  private readonly _code: () => string;

  private _typed = '';

  private _accepted = false;

  /**
   * @param code the current sabotage's code (read each time, so both keypads always agree)
   */
  constructor(code: () => string) {
    this._code = code;
  }

  /** The code on the note: the current sabotage's code. */
  get code(): string {
    return this._code();
  }

  /** What the player has typed so far. */
  get typed(): string {
    return this._typed;
  }

  /**
   * Types one digit (ignored once the code is full, after it was accepted, or for anything that
   * is not a single digit).
   *
   * @param digit a digit, '0' to '9'
   */
  press(digit: string): void {
    if (this._accepted || this._typed.length >= O2_CODE_LENGTH || !/^[0-9]$/.test(digit)) return;
    this._typed += digit;
  }

  /** Clears what was typed. */
  clear(): void {
    if (!this._accepted) this._typed = '';
  }

  /**
   * Checks what was typed against the code.
   *
   * @returns true if it matches (this keypad is fixed); false clears what was typed
   */
  submit(): boolean {
    if (this._accepted) return true;
    if (this._typed === this.code) {
      this._accepted = true;
      return true;
    }
    this._typed = '';
    return false;
  }

  /** Whether the right code was entered. */
  isComplete(): boolean {
    return this._accepted;
  }

  /** Clears what was typed; the code is the sabotage's and does not change here. */
  reset(): void {
    this._typed = '';
    this._accepted = false;
  }
}
