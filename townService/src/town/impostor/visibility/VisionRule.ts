// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { PlayerID, PlayerLocation } from '../../../types/CoveyTownSocket';
import { VisibilityClass, VisibilityRule } from './SessionVisibilityPolicy';

/**
 * How far a living Crewmate sees, in ship map pixels (EX-13): the browser draws other players
 * fully inside this radius and fades them out over the fog's soft edge just beyond it. The ship
 * view is always 1500 map pixels tall (a 600 px base view at camera zoom 0.4), so the edge stays
 * on screen. The frontend's VisionFog.ts must use the same value (VisionRule.test.ts checks it).
 */
export const CREWMATE_VISION_RADIUS_PX = 500;

/**
 * How far a living Impostor sees, in ship map pixels. Wider than a Crewmate's, as in Among Us, so
 * an Impostor can spot a lone target first; with the fog's 100 px soft edge it still ends inside
 * half the 1500 px tall view.
 */
export const IMPOSTOR_VISION_RADIUS_PX = 650;

/**
 * The server sends a player's position up to this many times the viewer's vision radius
 * (Crewmate 1000 px, Impostor 1300 px). Past the vision radius the browser draws the player fully
 * faded, so a player who comes into sight is already there and fades in, and one who leaves fades
 * out long before the server stops sending them: nobody pops in or out. Kush's choice: the extra
 * ring is data a cheater could read, but nothing further than twice the sight is ever sent.
 */
export const VISION_SEND_RADIUS_FACTOR = 2;

/**
 * How much further than the send radius a player who is already sent stays sent. Someone standing
 * on the edge would otherwise be joined and dropped with every step. It is at least the furthest
 * the server's position estimate can run ahead of an accepted move (400 px/s for 250 ms = 100 px),
 * so the estimate alone cannot push a pair back and forth across the band.
 */
export const VISION_HYSTERESIS_PX = 100;

/**
 * What the vision rule needs to know about the match. `ImpostorGame` already has these methods.
 */
export interface VisionRoster {
  /**
   * @param playerID the player to classify
   * @returns the player's visibility class now
   */
  visibilityClassOf(playerID: PlayerID): VisibilityClass;

  /** @returns true while the match is in its roaming phase: in progress and no meeting */
  inPlayPhase(): boolean;

  /** @returns the IDs of this match's Impostors */
  impostorIDs(): ReadonlySet<PlayerID>;
}

/**
 * Where the server believes a player is, from positions it accepted; undefined if unknown.
 */
export type TrustedLocationSource = (playerID: PlayerID) => PlayerLocation | undefined;

/**
 * Extra sight a viewer has from the security cameras: whether the viewer may see a subject who
 * stands at the given place even though the subject is beyond the viewer's own send radius.
 */
export type CameraSight = (viewerID: PlayerID, subjectLocation: PlayerLocation) => boolean;

/**
 * @param isImpostor whether the viewer is an Impostor
 * @returns how far the viewer sees, in map pixels
 */
export function visionRadiusOf(isImpostor: boolean): number {
  return isImpostor ? IMPOSTOR_VISION_RADIUS_PX : CREWMATE_VISION_RADIUS_PX;
}

/**
 * @param isImpostor whether the viewer is an Impostor
 * @returns how far away the server still sends other players to the viewer, in map pixels
 */
export function sendRadiusOf(isImpostor: boolean): number {
  return visionRadiusOf(isImpostor) * VISION_SEND_RADIUS_FACTOR;
}

/**
 * The send test with hysteresis: a subject starts being sent at the send radius and only stops
 * beyond the send radius plus {@link VISION_HYSTERESIS_PX}.
 *
 * @param distance how far apart the viewer and the subject are, in map pixels
 * @param radius the viewer's send radius
 * @param wasSent whether the subject was sent to the viewer at the last decision
 * @returns true if the subject is sent to the viewer now
 */
export function isWithinVision(distance: number, radius: number, wasSent: boolean): boolean {
  return distance <= (wasSent ? radius + VISION_HYSTERESIS_PX : radius);
}

/**
 * Limited vision (EX-13): during the roaming phase of a match, a living player is not sent the
 * position of a living player who is beyond their send radius (twice their vision radius). The
 * browser hides and fades the players between the two radii. Plugged into SessionVisibilityPolicy
 * next to the vent rule, so it can only hide, never reveal.
 *
 * - Only a living viewer is limited. Ghosts and spectators see everyone; a town player (outsider)
 *   is not limited either, because their town coordinates cannot be compared with ship ones.
 * - Only a living subject is judged here; the base table already hides ghosts and spectators.
 * - During a meeting, and before or after the match, it hides nothing: the meeting seats everyone
 *   at one table and meeting chat goes only to players who may see each other.
 * - A position the server does not know hides the subject (fail closed).
 *
 * It remembers, per viewer and subject, whether the subject was sent at the last decision: that
 * is the hysteresis state. The memory only depends on positions, so asking twice with no move
 * in between gives the same answer.
 */
export default class VisionRule implements VisibilityRule {
  /** @inheritdoc */
  readonly name = 'living players are sent living players within twice their vision (EX-13)';

  private readonly _roster: VisionRoster;

  private readonly _locationOf: TrustedLocationSource;

  /** What a player watching the security cameras may also see, or undefined for no cameras */
  private readonly _cameraSight?: CameraSight;

  /** For each viewer, the subjects they were sent at the last decision */
  private readonly _inSightByViewer = new Map<PlayerID, Set<PlayerID>>();

  /**
   * @param roster the match's classes, phase and Impostors
   * @param locationOf where the server believes each player is
   * @param cameraSight what a viewer watching the security cameras may also see, if there are any
   */
  constructor(roster: VisionRoster, locationOf: TrustedLocationSource, cameraSight?: CameraSight) {
    this._roster = roster;
    this._locationOf = locationOf;
    this._cameraSight = cameraSight;
  }

  /** @inheritdoc */
  hides(viewerID: PlayerID, subjectID: PlayerID): boolean {
    if (!this._roster.inPlayPhase()) {
      // A meeting or the end resets the memory: everyone is judged afresh when play resumes. The
      // meeting table (600 px across) fits inside every send radius, so the table sees itself.
      this._inSightByViewer.clear();
      return false;
    }
    if (
      this._roster.visibilityClassOf(viewerID) !== 'alive' ||
      this._roster.visibilityClassOf(subjectID) !== 'alive'
    ) {
      return false;
    }
    const inSight = this._inSightOf(viewerID);
    const viewerLocation = this._locationOf(viewerID);
    const subjectLocation = this._locationOf(subjectID);
    const visible =
      viewerLocation !== undefined &&
      subjectLocation !== undefined &&
      isWithinVision(
        Math.hypot(viewerLocation.x - subjectLocation.x, viewerLocation.y - subjectLocation.y),
        sendRadiusOf(this._roster.impostorIDs().has(viewerID)),
        inSight.has(subjectID),
      );
    if (visible) {
      inSight.add(subjectID);
    } else {
      inSight.delete(subjectID);
    }
    // A watcher of the security cameras also gets whoever a camera shows. This is asked after the
    // memory above is updated and never changes it, so the hysteresis only ever follows the
    // viewer's own sight and ends cleanly when they put the monitor away.
    const onCamera =
      !visible &&
      subjectLocation !== undefined &&
      this._cameraSight?.(viewerID, subjectLocation) === true;
    return !visible && !onCamera;
  }

  /** @returns the viewer's in-sight set, created empty on first use */
  private _inSightOf(viewerID: PlayerID): Set<PlayerID> {
    let inSight = this._inSightByViewer.get(viewerID);
    if (!inSight) {
      inSight = new Set();
      this._inSightByViewer.set(viewerID, inSight);
    }
    return inSight;
  }
}
