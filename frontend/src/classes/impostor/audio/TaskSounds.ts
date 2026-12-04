// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Small rules the task screens use for their sounds: which note a keypad key or a reactor button
// plays, and when a progress bar ticks. No Phaser, so it is tested in Jest.

/** A major pentatonic scale, in semitones: any run of these notes sounds pleasant together. */
const PENTATONIC = [0, 2, 4, 7, 9];

/**
 * The note of a button in a row or grid (the reactor's lights and buttons), so a pattern is a
 * little tune the player can learn by ear.
 *
 * @param cell the button's number, from 0
 * @returns semitones above the beep's own note
 */
export function cellSemitones(cell: number): number {
  const step = Math.max(0, Math.floor(cell));
  return PENTATONIC[step % PENTATONIC.length] + 12 * Math.floor(step / PENTATONIC.length);
}

/**
 * The note of a keypad key: each digit its own step, like a phone's keypad.
 *
 * @param label the key's label, such as '7', 'CLEAR' or 'OK'
 * @returns semitones above the beep's own note
 */
export function keySemitones(label: string): number {
  const digit = Number.parseInt(label, 10);
  return Number.isNaN(digit) ? -5 : cellSemitones(digit);
}

/** Says when a progress bar passes its next mark, so it can tick there and only there. */
export class ProgressTicks {
  private readonly _marks: number;

  private _passed = 0;

  /**
   * @param marks how many ticks the bar makes from empty to full (10 = every 10%)
   */
  constructor(marks: number) {
    this._marks = marks;
  }

  /**
   * Checks the bar's progress now.
   *
   * @param progress from 0 to 1
   * @returns true if it passed a new mark since the last check
   */
  public crossed(progress: number): boolean {
    const mark = Math.floor(Math.min(Math.max(progress, 0), 1) * this._marks);
    if (mark <= this._passed) {
      return false;
    }
    this._passed = mark;
    return true;
  }
}
