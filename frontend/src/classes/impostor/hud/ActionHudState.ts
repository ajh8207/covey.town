// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ImpostorRole } from '../../../types/CoveyTownSocket';

/**
 * How close a target must be for the Kill button to light up, in map pixels. A copy of the
 * server's KILL_DISTANCE_PX in townService/src/town/impostor/kills/KillValidator.ts: the server
 * still decides every kill, this only decides when the button looks ready.
 */
export const KILL_RANGE_PX = 192;

/** How close a body must be for the Report button to light up: the server's REPORT_DISTANCE_PX. */
export const REPORT_RANGE_PX = 192;

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * How close a ghost must be to shield a player, in map pixels. A little inside the server's
 * SHIELD_REACH_PX (260), so a lit button is not refused because of a small difference between the
 * two position estimates.
 */
export const PROTECT_RANGE_PX = 240;

/** A point on the ship map. */
export interface MapSpot {
  x: number;
  y: number;
}

/** What the HUD needs to know to work out how its buttons should look this frame. */
export interface ActionHudInput {
  /** Whether nothing covers the ship: a running match, with no meeting, dialog or task screen. */
  shipInView: boolean;
  /** Whether the local player is alive. Ghosts get no buttons. */
  alive: boolean;
  /** The local player's role, or undefined before roles are handed out. */
  role: ImpostorRole | undefined;
  /** When this player's kill cooldown ends (ms since the epoch), if one is running. */
  killCooldownEndsAt: number | undefined;
  /** The full length of the kill cooldown from the host's settings, in seconds. */
  killCooldownSec: number;
  /** The current time, in ms since the epoch. */
  nowMs: number;
  /** Whether someone this player may kill is in range. */
  killTargetInRange: boolean;
  /** Whether a body is in range. */
  bodyInRange: boolean;
  /** Whether this player has used their one ghost shield. */
  shieldUsed: boolean;
  /** Whether a living player this ghost may shield is in range. */
  protectTargetInRange: boolean;
  /** Whether a vent is within entry range for a living Impostor (DS-5). */
  ventInRange?: boolean;
  /** Whether this Impostor is currently inside a vent (DS-5). */
  inVent?: boolean;
}

/** How one HUD button should look. */
export interface ActionButtonView {
  /** Whether the button is on screen at all. */
  shown: boolean;
  /** Whether pressing it would do something (lit), or not right now (grey). */
  ready: boolean;
  /** How much of the cooldown is left, from 1 (just started) to 0 (over). */
  cooldownFraction: number;
  /** Whole seconds of cooldown left, rounded up. 0 when there is no cooldown. */
  cooldownSeconds: number;
}

/** How both HUD buttons should look. */
export interface ActionHudView {
  kill: ActionButtonView;
  report: ActionButtonView;
  /** The ghost shield: only for a Crewmate ghost who has not used it yet */
  protect: ActionButtonView;
  /** The vent button: only for a living Impostor (DS-5) */
  vent: ActionButtonView;
}

/**
 * The closest candidate within range of a point. Written as "allowed if the distance is at most
 * the range" so that a bad position (NaN) never counts as being in range.
 *
 * @param from where the player stands
 * @param candidates the things that could be in range, each with its location
 * @param range the furthest allowed distance, in map pixels
 * @returns the closest candidate in range, or undefined if there is none
 */
export function nearestInRange<T extends { location: MapSpot }>(
  from: MapSpot,
  candidates: ReadonlyArray<T>,
  range: number,
): T | undefined {
  let nearest: T | undefined;
  let nearestDistance = Infinity;
  candidates.forEach(candidate => {
    const distance = Math.hypot(candidate.location.x - from.x, candidate.location.y - from.y);
    if (distance <= range && distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  });
  return nearest;
}

/**
 * Works out how the Kill, Report and Protect buttons should look. Kill is for living Impostors,
 * Report is for every living player, Protect is for a Crewmate ghost with their shield unused,
 * and none shows while something covers the ship.
 *
 * @param input the current state of the match and the player
 * @returns how each button should look this frame
 */
export function actionHudView(input: ActionHudInput): ActionHudView {
  const onShip = input.shipInView && input.alive && input.role !== undefined;
  const remainingMs = Math.max(0, (input.killCooldownEndsAt ?? 0) - input.nowMs);
  const fullMs = input.killCooldownSec * 1000;
  const cooldownFraction = fullMs > 0 ? Math.min(1, remainingMs / fullMs) : 0;
  const coolingDown = cooldownFraction > 0;
  const killShown = onShip && input.role === 'Impostor';
  const protectShown =
    input.shipInView && !input.alive && input.role === 'Crewmate' && !input.shieldUsed;
  const inVent = Boolean(input.inVent);
  return {
    kill: {
      shown: killShown,
      ready: killShown && !inVent && !coolingDown && input.killTargetInRange,
      cooldownFraction,
      cooldownSeconds: coolingDown ? Math.ceil(remainingMs / 1000) : 0,
    },
    report: {
      shown: onShip,
      ready: onShip && !inVent && input.bodyInRange,
      cooldownFraction: 0,
      cooldownSeconds: 0,
    },
    protect: {
      shown: protectShown,
      ready: protectShown && input.protectTargetInRange,
      cooldownFraction: 0,
      cooldownSeconds: 0,
    },
    vent: {
      shown: killShown && (Boolean(input.ventInRange) || inVent),
      ready: killShown && (Boolean(input.ventInRange) || inVent),
      cooldownFraction: 0,
      cooldownSeconds: 0,
    },
  };
}
