// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/** How many stages Start Reactor has; stage n shows the first n steps of the pattern. */
export const REACTOR_STAGES = 5;

/** How many lamps and buttons the panel has (a 3 x 3 grid). */
export const REACTOR_CELLS = 9;

/** What one button press did. */
export type ReactorPress = 'correct' | 'wrong' | 'stageComplete' | 'complete';

/**
 * Handles the logic for the Start Reactor task, a memory game: the panel lights a pattern of
 * cells, one more each stage, and the player repeats it on the buttons. A wrong press restarts
 * the stage.
 */
export default class ReactorEngine implements TaskEngine {
  private readonly _random: () => number;

  private _pattern: number[] = [];

  private _stage = 1;

  private _step = 0;

  /**
   * @param random returns a number in [0, 1); Math.random by default, fixed in tests
   */
  constructor(random: () => number = Math.random) {
    this._random = random;
    this.reset();
  }

  /** The current stage, from 1 to REACTOR_STAGES (one past it once complete). */
  get stage(): number {
    return this._stage;
  }

  /** The cells to show and repeat in the current stage, in order. */
  get stagePattern(): ReadonlyArray<number> {
    return this._pattern.slice(0, this._stage);
  }

  /**
   * Presses a button.
   *
   * @param cell the button, 0 to 8 row by row
   * @returns what the press did; a wrong press starts the stage over
   */
  press(cell: number): ReactorPress {
    if (this.isComplete()) {
      return 'complete';
    }
    if (cell !== this._pattern[this._step]) {
      this._step = 0;
      return 'wrong';
    }
    this._step += 1;
    if (this._step < this._stage) {
      return 'correct';
    }
    this._step = 0;
    this._stage += 1;
    return this.isComplete() ? 'complete' : 'stageComplete';
  }

  /** Whether every stage has been repeated correctly. */
  isComplete(): boolean {
    return this._stage > REACTOR_STAGES;
  }

  /** Makes a new pattern and goes back to stage 1. */
  reset(): void {
    this._pattern = Array.from({ length: REACTOR_STAGES }, () =>
      Math.floor(this._random() * REACTOR_CELLS),
    );
    this._stage = 1;
    this._step = 0;
  }
}
