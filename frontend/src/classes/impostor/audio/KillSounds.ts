// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The victim's kill pop-up sounds, in time with the pop-up's own frames: a sting as it pops in, the
// hit, and the body hitting the floor. No Phaser, so it is tested in Jest.
import { KILL_FPS, KillName } from '../crew/CrewLook';
import { CueName } from './SoundCues';

/** A sound that plays when a kill animation reaches a frame. */
export interface KillCue {
  /** The animation frame (0 to 29, at KILL_FPS) */
  frame: number;
  cue: CueName;
}

/** The sounds as the pop-up appears, before the kill itself starts. */
export const POPUP_CUES: readonly CueName[] = ['killPop', 'killSting'];

/**
 * The hit and fall frames of each kill, measured from the rendered victim frames (where the
 * victim's outline jumps): bonk lands on frame 11 and the body drops on 26; zap shocks from frame 8
 * and drops on 19; the glove punches on 8, the victim lands on 17 and the body drops on 26.
 */
export const victimKillCues: Readonly<Record<KillName, readonly KillCue[]>> = {
  bonk: [
    { frame: 11, cue: 'killBonk' },
    { frame: 26, cue: 'killFall' },
  ],
  zap: [
    { frame: 8, cue: 'killZap' },
    { frame: 19, cue: 'killFall' },
  ],
  glove: [
    { frame: 8, cue: 'killPunch' },
    { frame: 17, cue: 'killLand' },
    { frame: 26, cue: 'killFall' },
  ],
};

/**
 * Follows one pop-up's kill clock and says which sounds are due. The kill starts only once its
 * sharp frames are ready (up to 1.5 s after the pop-up), so the cues follow the kill's own clock,
 * not the pop-up's: a late kill still sounds exactly on its frames.
 */
export class VictimKillSounds {
  private readonly _kill: KillName;

  private _lastFrame = -1;

  /**
   * @param kill which kill animation the pop-up plays
   */
  constructor(kill: KillName) {
    this._kill = kill;
  }

  /**
   * The cues whose frames were reached since the last call.
   *
   * @param killMs milliseconds since the kill animation started; negative until it has
   * @returns the cues to play now, in order
   */
  public due(killMs: number): CueName[] {
    if (killMs < 0) {
      return [];
    }
    const frame = Math.floor((killMs / 1000) * KILL_FPS);
    const cues = victimKillCues[this._kill]
      .filter(each => each.frame > this._lastFrame && each.frame <= frame)
      .map(each => each.cue);
    this._lastFrame = Math.max(this._lastFrame, frame);
    return cues;
  }
}
