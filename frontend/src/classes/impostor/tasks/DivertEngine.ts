// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/** The rooms power can be diverted to, in the order of the sliders. */
export const POWER_ROOMS: ReadonlyArray<string> = ['Weapons', 'Shields', 'Security'];

/** How far up (0 bottom, 1 top) the slider must be pushed. */
export const DIVERT_TOP = 0.95;

/**
 * Handles the logic for Divert Power, step 1: one room's slider is the live one, and pushing it to
 * the top sends power there. The other sliders do not move.
 */
export default class DivertEngine implements TaskEngine {
  private readonly _target: number;

  private _level = 0;

  /**
   * @param target which slider is live, an index into POWER_ROOMS
   */
  constructor(target: number) {
    this._target = target;
  }

  /** The room the power goes to. */
  get targetRoom(): string {
    return POWER_ROOMS[this._target];
  }

  /** Which slider is live. */
  get target(): number {
    return this._target;
  }

  /** How far up the live slider is, from 0 to 1. */
  get level(): number {
    return this._level;
  }

  /**
   * Moves a slider.
   *
   * @param slider which slider, an index into POWER_ROOMS
   * @param level how far up, 0 to 1
   * @returns false for a slider that is not the live one (it stays put)
   */
  push(slider: number, level: number): boolean {
    if (slider !== this._target || this.isComplete()) return false;
    this._level = Math.max(0, Math.min(1, level));
    return true;
  }

  /** Whether the live slider is at the top. */
  isComplete(): boolean {
    return this._level >= DIVERT_TOP;
  }

  /** Puts the live slider back at the bottom. */
  reset(): void {
    this._level = 0;
  }
}
