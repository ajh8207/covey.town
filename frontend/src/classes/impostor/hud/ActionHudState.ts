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

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * How long an Impostor waits after leaving a vent before entering one again, in seconds. A copy of
 * the server's VENT_COOLDOWN_SEC in townService/src/town/games/ImpostorGame.ts, used only to draw
 * the ring: the server refuses an early entry whatever the button shows.
 */
export const VENT_COOLDOWN_SEC = 10;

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
  /** When this Impostor may enter a vent again (ms since the epoch), if they have left one. */
  ventCooldownEndsAt?: number;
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

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * How far a cooldown has to go, for its ring and its count.
 *
 * @param endsAt when it ends (ms since the epoch), if one was started
 * @param fullSec its full length, in seconds
 * @param nowMs the current time, in ms since the epoch
 * @returns the share left (1 just started, 0 over) and the whole seconds left, rounded up
 */
export function cooldownLeft(
  endsAt: number | undefined,
  fullSec: number,
  nowMs: number,
): { fraction: number; seconds: number } {
  const remainingMs = Math.max(0, (endsAt ?? 0) - nowMs);
  const fullMs = fullSec * 1000;
  const fraction = fullMs > 0 ? Math.min(1, remainingMs / fullMs) : 0;
  return { fraction, seconds: fraction > 0 ? Math.ceil(remainingMs / 1000) : 0 };
}

/**
 * Works out how the Kill, Report and Protect buttons should look. Kill is for living Impostors,
 * Report is for every living player, Protect is for a Crewmate ghost with their shield unused,
 * and none shows while something covers the ship. Vent is for a living Impostor near a vent, inside
 * one, or waiting out the vent cooldown (so the countdown stays in sight after walking away); the
 * cooldown greys it only for going in, never for coming out.
 *
 * @param input the current state of the match and the player
 * @returns how each button should look this frame
 */
export function actionHudView(input: ActionHudInput): ActionHudView {
  const onShip = input.shipInView && input.alive && input.role !== undefined;
  const killLeft = cooldownLeft(input.killCooldownEndsAt, input.killCooldownSec, input.nowMs);
  const coolingDown = killLeft.fraction > 0;
  const killShown = onShip && input.role === 'Impostor';
  const protectShown =
    input.shipInView && !input.alive && input.role === 'Crewmate' && !input.shieldUsed;
  const inVent = Boolean(input.inVent);
  const ventLeft = inVent
    ? { fraction: 0, seconds: 0 }
    : cooldownLeft(input.ventCooldownEndsAt, VENT_COOLDOWN_SEC, input.nowMs);
  const ventNear = Boolean(input.ventInRange);
  return {
    kill: {
      shown: killShown,
      ready: killShown && !inVent && !coolingDown && input.killTargetInRange,
      cooldownFraction: killLeft.fraction,
      cooldownSeconds: killLeft.seconds,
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
      shown: killShown && (ventNear || inVent || ventLeft.fraction > 0),
      ready: killShown && (inVent || (ventNear && ventLeft.fraction === 0)),
      cooldownFraction: ventLeft.fraction,
      cooldownSeconds: ventLeft.seconds,
    },
  };
}
