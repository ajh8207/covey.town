// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The ghost shield (Kush's design, Nov 10). Each Crewmate ghost may once shield a living player
// near them for a moment. An Impostor who tries to kill a shielded player loses the kill: nobody
// dies, the Impostor's kill cooldown still starts, and only that Impostor learns a shield was
// there. Pure rules and state, no sockets; the time comes in with each call.
import InvalidParametersError from '../../../lib/InvalidParametersError';
import { PlayerID } from '../../../types/CoveyTownSocket';

/** How long a shield lasts, in milliseconds. */
export const SHIELD_DURATION_MS = 2000;

/** How close the ghost must be to the player they shield, in map pixels. */
export const SHIELD_REACH_PX = 260;

export const SHIELD_WRONG_PHASE_MESSAGE =
  'A shield can only be used while the match is being played';
export const SHIELD_NOT_ALLOWED_MESSAGE = 'Only a Crewmate ghost can use a shield';
export const SHIELD_USED_MESSAGE = 'This ghost has already used its shield';
export const SHIELD_TARGET_MESSAGE = 'Only a living player can be shielded';
export const SHIELD_OUT_OF_REACH_MESSAGE = 'That player is too far away to shield';

/** A point on the ship map. */
interface MapSpot {
  x: number;
  y: number;
}

/** Everything a shield request is judged on, gathered by the session. */
export interface ShieldRequest {
  /** Whether the match is being played (not a meeting, the lobby or after the end) */
  inPlayPhase: boolean;
  /** The ghost asking */
  ghostID: PlayerID;
  /** The player they want to shield */
  targetID: PlayerID;
  /** Whether the ghost is a dead Crewmate (an Impostor ghost may not shield) */
  crewmateGhost: boolean;
  /** Everyone alive in the match */
  livingPlayerIDs: ReadonlySet<PlayerID>;
  /** Where the server thinks the ghost is now, if it knows */
  ghostLocation?: MapSpot;
  /** Where the server thinks the target is now, if it knows */
  targetLocation?: MapSpot;
  /** The time of the request, in epoch milliseconds */
  nowMs: number;
}

/** The ghost shields of one match: who has used theirs, and who is shielded until when. */
export default class GhostShields {
  private readonly _used = new Set<PlayerID>();

  private readonly _shieldedUntil = new Map<PlayerID, number>();

  /**
   * Shields a player for SHIELD_DURATION_MS, if the request is allowed. A ghost has one shield
   * per match, whether or not it ever stops a kill.
   *
   * @param request the request, with everything it is judged on
   * @returns when the shield ends, in epoch milliseconds
   * @throws InvalidParametersError if the request is not allowed; nothing changes then
   */
  public protect(request: ShieldRequest): number {
    if (!request.inPlayPhase) {
      throw new InvalidParametersError(SHIELD_WRONG_PHASE_MESSAGE);
    }
    if (!request.crewmateGhost) {
      throw new InvalidParametersError(SHIELD_NOT_ALLOWED_MESSAGE);
    }
    if (this._used.has(request.ghostID)) {
      throw new InvalidParametersError(SHIELD_USED_MESSAGE);
    }
    const target = request.targetID;
    if (target === request.ghostID || !request.livingPlayerIDs.has(target)) {
      throw new InvalidParametersError(SHIELD_TARGET_MESSAGE);
    }
    const from = request.ghostLocation;
    const to = request.targetLocation;
    // Written as "not within reach" so a NaN distance is refused, as in KillValidator (G19)
    if (!from || !to || !(Math.hypot(to.x - from.x, to.y - from.y) <= SHIELD_REACH_PX)) {
      throw new InvalidParametersError(SHIELD_OUT_OF_REACH_MESSAGE);
    }
    const endsAtMs = request.nowMs + SHIELD_DURATION_MS;
    this._used.add(request.ghostID);
    this._shieldedUntil.set(target, Math.max(this._shieldedUntil.get(target) ?? 0, endsAtMs));
    return endsAtMs;
  }

  /**
   * @param ghostID a ghost
   * @returns true once that ghost has used its shield
   */
  public hasUsed(ghostID: PlayerID): boolean {
    return this._used.has(ghostID);
  }

  /**
   * @param playerID a player
   * @param nowMs the time, in epoch milliseconds
   * @returns true while a shield covers the player
   */
  public isShielded(playerID: PlayerID, nowMs: number): boolean {
    return (this._shieldedUntil.get(playerID) ?? 0) > nowMs;
  }

  /**
   * Breaks the shield on a player a kill is aimed at, if one covers them now. A shield stops one
   * kill and is gone after it.
   *
   * @param victimID the player the kill is aimed at
   * @param nowMs the time of the kill, in epoch milliseconds
   * @returns true if a shield stopped the kill
   */
  public breakIfShielded(victimID: PlayerID, nowMs: number): boolean {
    const shielded = this.isShielded(victimID, nowMs);
    this._shieldedUntil.delete(victimID);
    return shielded;
  }
}
