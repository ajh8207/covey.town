// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Express from 'express';
import { ForceMoveReason, PlayerID, PlayerLocation } from '../../../types/CoveyTownSocket';
import SessionHost from '../SessionHost';
import {
  DEV_GHOST_TOWN_NAME,
  DevRouteRegistrar,
  requestedUserName,
} from '../visibility/DevGhostRoutes';

/** The server environment variable that switches the dev forceMove route on. Off by default. */
export const DEV_FORCEMOVE_ENV_VAR = 'DEV_FORCEMOVE_ROUTES';

/** What the dev route needs from a Town: who is in it, and the session's forceMove call. */
export interface DevForceMoveHost extends Pick<SessionHost, 'forceMove'> {
  /** The players currently in the town */
  readonly players: ReadonlyArray<{ readonly id: PlayerID; readonly userName: string }>;
}

/** The part of TownsStore the dev route uses. */
export interface DevForceMoveTownSource {
  /** The publicly listed towns */
  getTowns(): { friendlyName: string; townID: string }[];
  /** The town with this ID, if there is one */
  getTownByID(townID: string): DevForceMoveHost | undefined;
}

const REASONS: ReadonlyArray<ForceMoveReason> = ['MEETING', 'KILL', 'SPAWN'];

/** @returns the query value as a finite number, or undefined if it is missing or not a number */
function numberFrom(value: unknown): number | undefined {
  if (typeof value !== 'string' || value.trim() === '') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Registers `GET /dev/forcemove?player=<n>&x=<x>&y=<y>[&reason=MEETING|KILL|SPAWN]` (or
 * `?name=<userName>` in place of `player`) so a browser tab (or curl) can make the server move one
 * player, standing in for the Impostor session that nothing installs yet. The target's client
 * receives `forceMove`; everyone else just sees the player jump.
 *
 * Does nothing unless the server was started with DEV_FORCEMOVE_ROUTES=true, and even then only
 * acts on the town named DEBUG_TOWN, so a normal town can never be affected.
 *
 * @param app the Express app to add the route to
 * @param towns where to look the dev town up
 * @param env the server environment (injectable for tests)
 * @returns true if the route was registered, false if it is switched off
 */
export default function registerDevForceMoveRoutes(
  app: DevRouteRegistrar,
  towns: DevForceMoveTownSource,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env[DEV_FORCEMOVE_ENV_VAR] !== 'true') {
    return false;
  }

  app.get('/dev/forcemove', (req: Express.Request, res: Express.Response) => {
    const listed = towns.getTowns().find(each => each.friendlyName === DEV_GHOST_TOWN_NAME);
    const town = listed && towns.getTownByID(listed.townID);
    if (!town) {
      res.status(404).json({ message: `There is no town named ${DEV_GHOST_TOWN_NAME}` });
      return;
    }
    const userName = requestedUserName(town, req.query);
    const player = town.players.find(each => each.userName === userName);
    if (userName === undefined || !player) {
      const count = town.players.length;
      res.status(404).json({
        message: `Give a player in the town as ?name=<userName> or ?player=<1 to ${count}>`,
      });
      return;
    }
    const x = numberFrom(req.query.x);
    const y = numberFrom(req.query.y);
    if (x === undefined || y === undefined) {
      res.status(400).json({ message: 'Give a position as ?x=<number>&y=<number>' });
      return;
    }
    const reason = req.query.reason === undefined ? 'SPAWN' : req.query.reason;
    if (!REASONS.includes(reason as ForceMoveReason)) {
      res.status(400).json({ message: `The reason must be one of ${REASONS.join(', ')}` });
      return;
    }
    const location: Partial<PlayerLocation> = { x, y };
    town.forceMove(player.id, location, reason as ForceMoveReason);
    res.status(200).json({ moved: player.userName, location, reason });
  });
  return true;
}
