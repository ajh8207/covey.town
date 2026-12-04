// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// When the ship's distant one-shots (creaks, clanks, a vent rattle, a hull groan, a far moan) play
// over the ambience bed, and which. The random source and the time are passed in, so it is
// tested in Jest.
import { CueName } from './SoundCues';

/** The distant one-shots the ambience picks from. */
export const AMBIENCE_ONE_SHOTS: readonly CueName[] = [
  'ambienceCreak',
  'ambienceClank',
  'ambienceRattle',
  'ambienceGroan',
  'ambienceMoan',
];

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The dungeon bed
// already has its own drips and far chains, so the one-shots come less often than before (they
// were 8 to 20 s apart): sparse enough that each one is a small surprise.
/** The shortest and longest wait between two one-shots, in milliseconds. */
export const ambienceGapMs = { min: 12000, max: 28000 };

/** How far left or right a one-shot may sit (they come from around the ship, not one place). */
export const AMBIENCE_PAN = 0.8;

/** One distant one-shot to play now. */
export interface AmbienceEvent {
  cue: CueName;
  /** Stereo position, -AMBIENCE_PAN (left) to AMBIENCE_PAN (right) */
  pan: number;
}

/**
 * Spaces the ambience's one-shots out at random, never the same one twice in a row. Driven by the
 * scene's update, so a paused or hidden tab does not pile them up: after a long gap only one plays.
 */
export class AmbienceScheduler {
  private readonly _random: () => number;

  private _nextAtMs: number;

  private _last?: CueName;

  /**
   * Starts the schedule. The first one-shot comes after a normal gap, not at once.
   *
   * @param random a number source in [0, 1)
   * @param nowMs the time now, in milliseconds
   */
  constructor(random: () => number, nowMs: number) {
    this._random = random;
    this._nextAtMs = nowMs + this._gapMs();
  }

  /**
   * The one-shot due now, if any.
   *
   * @param nowMs the time now, in milliseconds
   * @returns what to play, or undefined if nothing is due
   */
  public due(nowMs: number): AmbienceEvent | undefined {
    if (nowMs < this._nextAtMs) {
      return undefined;
    }
    this._nextAtMs = nowMs + this._gapMs();
    const choices = AMBIENCE_ONE_SHOTS.filter(cue => cue !== this._last);
    const cue = choices[Math.min(choices.length - 1, Math.floor(this._random() * choices.length))];
    this._last = cue;
    return { cue, pan: (this._random() * 2 - 1) * AMBIENCE_PAN };
  }

  /** A random wait between ambienceGapMs.min and .max. */
  private _gapMs(): number {
    return ambienceGapMs.min + this._random() * (ambienceGapMs.max - ambienceGapMs.min);
  }
}
