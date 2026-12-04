// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Which match moments make a sound: the role reveal as a match starts, a meeting starting (an
// emergency or a reported body), the game ending, and a value changing (the lobby door). Only
// changes count, never the first look, so a player who joins mid-match hears nothing. No Phaser,
// so it is tested in Jest.
import { CueName, revealCues } from './SoundCues';
import { ImpostorRole } from '../../../types/CoveyTownSocket';

/** What the watcher needs to know about the match after each update. */
export interface MatchView {
  /** The game's status, such as IN_PROGRESS or OVER; undefined with no game */
  status?: string;
  /** The meeting phase, such as DISCUSSION; undefined with no meeting */
  meetingPhase?: string;
  /** How many bodies are on the floor */
  bodyCount: number;
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** This player's own secret role, once the server has sent it */
  role?: ImpostorRole;
}

/**
 * Watches the match and says when the role reveal, a meeting alarm or the game-over sting is due.
 * A meeting that starts after a body was on the floor is a report, otherwise an emergency: the
 * same rule the meeting splash uses (the server does not say why a meeting started, and it clears
 * the bodies in the same update that starts it, so a body seen earlier is remembered).
 */
export class MatchCueWatch {
  private _seen?: MatchView;

  private _bodySeen = false;

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * True once this player has been seen outside a running match (the lobby, or a match that
   * ended), so the next match to start owes them a reveal. False on the first look at a running
   * match: a player who arrives mid-match missed the card and hears nothing.
   */
  private _revealDue = false;

  /**
   * Looks at the match after an update.
   *
   * @param view the match now
   * @returns the cues to play, if any
   */
  public observe(view: MatchView): CueName[] {
    const before = this._seen;
    this._seen = { ...view };
    if (view.status !== 'IN_PROGRESS') {
      this._bodySeen = false;
      this._revealDue = true;
    } else if (view.bodyCount > 0) {
      this._bodySeen = true;
    }
    if (!before) {
      return [];
    }
    const cues: CueName[] = [];
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The same
    // rule that opens the reveal card: the match is running and this player's role is known. The
    // role and the status arrive in separate messages, in either order, so whichever comes second
    // plays it, once per match.
    if (this._revealDue && view.status === 'IN_PROGRESS' && view.role) {
      cues.push(revealCues[view.role]);
      this._revealDue = false;
    }
    const started =
      before.meetingPhase === undefined &&
      view.meetingPhase !== undefined &&
      view.meetingPhase !== 'RESULTS';
    if (started) {
      cues.push(this._bodySeen ? 'meetingBody' : 'meetingEmergency');
      this._bodySeen = false;
    }
    if (before.status === 'IN_PROGRESS' && view.status === 'OVER') {
      cues.push('gameOver');
    }
    return cues;
  }
}

/**
 * Says when a value changes. The first value it is given only sets the start, so nothing plays
 * when the scene first looks (a door already shut when a player arrives is not heard shutting).
 */
export class ChangeWatch<T> {
  private _value?: { current: T };

  /**
   * Looks at the value now.
   *
   * @param value the value now
   * @param known false while the value cannot be trusted yet (it is then ignored)
   * @returns true if the value differs from the last one seen
   */
  public changed(value: T, known = true): boolean {
    if (!known) {
      return false;
    }
    const before = this._value;
    this._value = { current: value };
    return before !== undefined && before.current !== value;
  }
}
