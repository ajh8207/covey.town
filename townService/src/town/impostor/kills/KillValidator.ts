// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import InvalidParametersError from '../../../lib/InvalidParametersError';
import { PlayerID, PlayerLocation } from '../../../types/CoveyTownSocket';

/** The killer may not kill: they are dead, or not in the match. */
export const KILL_NOT_ALLOWED = 'Kill is not allowed';

/** The victim is not a valid target: the killer themself, dead, or not in the match. */
export const KILL_INVALID_TARGET = 'Invalid kill target';

/** The server has no position for the killer or for the victim, so it cannot judge the range. */
export const KILL_POSITION_UNKNOWN = 'Position is unknown';

/** The killer's cooldown has not ended yet. */
export const KILL_ON_COOLDOWN = 'Kill is on cooldown';

/** The victim is farther away than the kill distance. */
export const KILL_OUT_OF_RANGE = 'Target is out of range';

/**
 * How close an Impostor must be to a victim to kill, in pixels, measured between the two player
 * centers: 6 tiles of 32 px on the ship map (`skeld.json`).
 *
 * Where the number comes from, using the real scale of the ship:
 * - A player sprite is 30 x 43 px drawn at scale 3, so about 90 px wide. 192 px is about two
 *   character widths from center to center: clearly "right next to you", not across a room.
 * - Players walk 240 px/s on the ship, so the range is about 0.8 s of walking.
 * - The server judges with estimated positions, which are designed to be at most 250 ms ahead of
 *   the last report, that is up to 60 px off per player at 240 px/s. The range has to leave room
 *   for that.
 *
 * This is a default, not a setting: `SessionSettings` has no kill distance yet (the design doc
 * has `killDistance: 'short' | 'medium' | 'long'`). If it gets one, this is the natural 'medium'.
 */
export const KILL_DISTANCE_PX = 192;

/**
 * Everything the built-in checks need to judge one kill request. The caller fills it in: the
 * validator never reads a clock, a socket or the session.
 */
export interface KillContext {
  /** The player trying to kill */
  killerID: PlayerID;
  /** The player they are trying to kill */
  victimID: PlayerID;
  /** Where the server thinks the killer is now, or undefined if it has no estimate */
  killerLocation: PlayerLocation | undefined;
  /** Where the server thinks the victim is now, or undefined if it has no estimate */
  victimLocation: PlayerLocation | undefined;
  /** The time of the request in epoch milliseconds, read by the caller */
  nowMs: number;
  /** When the killer's cooldown ends in epoch milliseconds, or undefined if none is running */
  killCooldownEndsAtMs: number | undefined;
  /** The longest allowed distance between the two player centers, in pixels */
  killDistancePx: number;
  /**
   * The players of the match who are alive. Dead players, spectators and players who are not in
   * the match must not be in it.
   */
  livingPlayerIDs: ReadonlySet<PlayerID>;
}

/**
 * One rule a kill has to satisfy.
 *
 * @param context the kill request being judged
 * @returns undefined if the kill satisfies the rule, otherwise the message to reject it with
 */
export type KillCheck = (context: KillContext) => string | undefined;

function killerAliveRejection(context: KillContext): string | undefined {
  return context.livingPlayerIDs.has(context.killerID) ? undefined : KILL_NOT_ALLOWED;
}

function selfKillRejection(context: KillContext): string | undefined {
  return context.killerID === context.victimID ? KILL_INVALID_TARGET : undefined;
}

function victimAliveRejection(context: KillContext): string | undefined {
  return context.livingPlayerIDs.has(context.victimID) ? undefined : KILL_INVALID_TARGET;
}

function unknownPositionRejection(context: KillContext): string | undefined {
  return context.killerLocation === undefined || context.victimLocation === undefined
    ? KILL_POSITION_UNKNOWN
    : undefined;
}

function cooldownRejection(context: KillContext): string | undefined {
  if (context.killCooldownEndsAtMs === undefined) {
    return undefined;
  }
  // Written as "allowed if now >= end", so that a NaN on either side is rejected.
  return context.nowMs >= context.killCooldownEndsAtMs ? undefined : KILL_ON_COOLDOWN;
}

function rangeRejection(context: KillContext): string | undefined {
  const { killerLocation, victimLocation } = context;
  if (killerLocation === undefined || victimLocation === undefined) {
    // Cannot happen behind unknownPositionRejection; keeps a missing position from ever passing.
    return KILL_POSITION_UNKNOWN;
  }
  const distance = Math.hypot(
    killerLocation.x - victimLocation.x,
    killerLocation.y - victimLocation.y,
  );
  // Written as "allowed if distance <= range", so that a NaN on either side is rejected.
  return distance <= context.killDistancePx ? undefined : KILL_OUT_OF_RANGE;
}

/** The built-in checks in the order they run. */
const BUILT_IN_CHECKS: ReadonlyArray<KillCheck> = [
  killerAliveRejection,
  selfKillRejection,
  victimAliveRejection,
  unknownPositionRejection,
  cooldownRejection,
  rangeRejection,
];

/**
 * Decides whether a kill request is legal (design doc §15.9). Pure rule logic: no sockets, no
 * timers and no clock. The caller reads the time, looks up the estimated positions and passes
 * everything in a {@link KillContext}. This class does not know about roles or the game phase.
 *
 * The built-in checks run in a fixed order and the first one that fails decides the answer:
 * 1. the killer is alive (`KILL_NOT_ALLOWED`);
 * 2. the victim is not the killer (`KILL_INVALID_TARGET`);
 * 3. the victim is alive (`KILL_INVALID_TARGET`);
 * 4. both positions are known (`KILL_POSITION_UNKNOWN`);
 * 5. the cooldown has ended, at the exact end time or later (`KILL_ON_COOLDOWN`);
 * 6. the straight-line distance is at most the kill distance (`KILL_OUT_OF_RANGE`).
 *
 * The order is a privacy rule: a dead or absent victim is rejected before any position is
 * looked at, so a reply never tells a living player how far away a ghost is.
 *
 * Anything that is not a number in the cooldown or range inputs is rejected, never accepted.
 *
 * Extra rules plug in through the constructor as {@link KillCheck} functions, as DS-16 will add
 * "only Impostors kill", "no Impostor victims", "no kills during a meeting" and "simultaneous
 * kills count once". They run after the built-in checks, in the order given, and only for a kill
 * that passed all of them. The roles and the phase are not part of the context, so such a check
 * closes over the session (the way a `VisibilityRule` closes over its roster) and returns a
 * message constant of its own:
 *
 * ```ts
 * const impostorsOnly: KillCheck = context =>
 *   session.roleOf(context.killerID) === 'Impostor' ? undefined : KILL_NOT_ALLOWED;
 * const validator = new KillValidator([impostorsOnly]);
 * ```
 *
 * Because extra checks run last, one of their rejections also tells the killer that they are in
 * range and off cooldown. A rule that must not reveal that, such as hiding a venting Impostor
 * (DS-5), has to be a built-in check placed before the range check, not an extra check.
 */
export default class KillValidator {
  private readonly _checks: ReadonlyArray<KillCheck>;

  /**
   * @param extraChecks additional rules, run in this order after the built-in checks. The list
   * is copied: changing it later does not change this validator.
   */
  constructor(extraChecks: ReadonlyArray<KillCheck> = []) {
    this._checks = [...BUILT_IN_CHECKS, ...extraChecks];
  }

  /**
   * Checks a kill request against every rule.
   *
   * @param context the kill request, with the time and the estimated positions filled in
   * @throws InvalidParametersError with the message of the first rule the kill breaks
   */
  public validate(context: KillContext): void {
    for (const eachCheck of this._checks) {
      const rejection = eachCheck(context);
      if (rejection !== undefined) {
        throw new InvalidParametersError(rejection);
      }
    }
  }
}
