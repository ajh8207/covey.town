// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// When a crew member blinks: the visor glow shuts to a thin slit and opens again at random times,
// standing or walking. Pure timing, no Phaser, so it is tested on its own.

/** How shut the visor is: 0 open, 1 half shut, 2 shut to a slit. */
export type BlinkStage = 0 | 1 | 2;

/** Shortest wait between blinks, in seconds. */
export const BLINK_GAP_MIN_S = 2.5;

/** Longest wait between blinks, in seconds. */
export const BLINK_GAP_MAX_S = 6;

/** How often a blink is followed at once by a second one. */
export const DOUBLE_BLINK_CHANCE = 0.2;

/** The pause between the two blinks of a double blink, in seconds. */
export const DOUBLE_BLINK_GAP_S = 0.18;

/** One blink, in milliseconds since it began: when each stage ends. */
const BLINK_STAGES: ReadonlyArray<{ untilMs: number; stage: BlinkStage }> = [
  { untilMs: 45, stage: 1 },
  { untilMs: 120, stage: 2 },
  { untilMs: 165, stage: 1 },
];

/** How long one blink lasts, in milliseconds. */
export const BLINK_MS = BLINK_STAGES[BLINK_STAGES.length - 1].untilMs;

/** Counts down to each blink and plays it. Each figure has its own, so they never blink in step. */
export class CrewBlink {
  private readonly _random: () => number;

  private _waitMs: number;

  private _blinkMs = -1;

  /**
   * Starts waiting for the first blink, a random part of the way into a gap.
   *
   * @param random a source of numbers in [0, 1); Math.random unless a test fixes it
   */
  constructor(random: () => number = Math.random) {
    this._random = random;
    this._waitMs = this._random() * this._gapMs();
  }

  private _gapMs(): number {
    return (BLINK_GAP_MIN_S + this._random() * (BLINK_GAP_MAX_S - BLINK_GAP_MIN_S)) * 1000;
  }

  /**
   * Moves time on.
   *
   * @param dtMs milliseconds since the last frame (negative counts as 0, and over 100 as 100 so
   *   a stalled tab does not skip a blink)
   * @returns how shut the visor is now
   */
  public advance(dtMs: number): BlinkStage {
    const step = Math.min(Math.max(dtMs, 0), 100);
    if (this._blinkMs < 0) {
      this._waitMs -= step;
      if (this._waitMs > 0) {
        return 0;
      }
      this._blinkMs = -this._waitMs;
    } else {
      this._blinkMs += step;
    }
    const current = BLINK_STAGES.find(s => this._blinkMs < s.untilMs);
    if (current) {
      return current.stage;
    }
    this._blinkMs = -1;
    this._waitMs = this._random() < DOUBLE_BLINK_CHANCE ? DOUBLE_BLINK_GAP_S * 1000 : this._gapMs();
    return 0;
  }
}

/**
 * The blink overlay's frame for a body frame.
 *
 * @param bodyFrame the walk or idle frame shown, such as 'walk_07'
 * @param stage how shut the visor is (not 0)
 * @returns the frame name in the blink atlas
 */
export function blinkFrameName(bodyFrame: string, stage: 1 | 2): string {
  return `${bodyFrame}_b${stage}`;
}
