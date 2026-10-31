// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Express from 'express';
import { PlayerID, PlayerLocation } from '../../../types/CoveyTownSocket';
import {
  DEV_GHOST_TOWN_NAME,
  DevRouteRegistrar,
  requestedUserName,
} from '../visibility/DevGhostRoutes';
import { SHIP_MOVEMENT_SPEED_PX_PER_S, TOWN_MOVEMENT_SPEED_PX_PER_S } from './MovementSpeeds';
import { RecordedPosition } from './PositionTracker';

/** The server environment variable that switches the dev position route on. Off by default. */
export const DEV_POSITION_ENV_VAR = 'DEV_POSITION_ROUTES';

/** What the dev route needs from a Town: who is in it, and what it knows about positions. */
export interface DevPositionHost {
  /** The players currently in the town */
  readonly players: ReadonlyArray<{ readonly id: PlayerID; readonly userName: string }>;
  /** The player's last accepted position and when, if any */
  lastRecordedPositionOf(playerID: PlayerID): RecordedPosition | undefined;
  /** Where the player probably is now, if known */
  estimatedLocationOf(playerID: PlayerID): PlayerLocation | undefined;
  /** Whether the player is in the match, which decides the speed used */
  isInMatch(playerID: PlayerID): boolean;
}

/** The part of TownsStore the dev route uses. */
export interface DevPositionTownSource {
  /** The publicly listed towns */
  getTowns(): { friendlyName: string; townID: string }[];
  /** The town with this ID, if there is one */
  getTownByID(townID: string): DevPositionHost | undefined;
}

/** The live view served at /dev/position/watch; it polls /dev/position with the same query. */
export const WATCH_PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><title>Dev position</title></head>
<body style="font: 16px monospace">
<pre id="out">loading...</pre>
<script>
const out = document.getElementById('out');
async function poll() {
  try {
    const res = await fetch('/dev/position' + location.search);
    out.textContent = new Date().toLocaleTimeString() + '\\n'
      + JSON.stringify(await res.json(), null, 2);
  } catch (err) {
    out.textContent = String(err);
  }
  setTimeout(poll, 200);
}
poll();
</script>
</body></html>
`;

/**
 * Registers `GET /dev/position?player=<n>` (or `?name=<userName>`) so a browser tab can watch what
 * the server knows about a player's position while they walk in another tab: the last position it
 * accepted, how old that is, and the estimate it would use now. Read only: it changes nothing.
 *
 * Does nothing unless the server was started with DEV_POSITION_ROUTES=true, and even then only
 * answers for the town named DEBUG_TOWN.
 *
 * @param app the Express app to add the route to
 * @param towns where to look the dev town up
 * @param env the server environment (injectable for tests)
 * @param now the time on the Town's clock (injectable for tests; the real Town uses Date.now)
 * @returns true if the route was registered, false if it is switched off
 */
export default function registerDevPositionRoutes(
  app: DevRouteRegistrar,
  towns: DevPositionTownSource,
  env: Record<string, string | undefined> = process.env,
  now: () => number = Date.now,
): boolean {
  if (env[DEV_POSITION_ENV_VAR] !== 'true') {
    return false;
  }

  app.get('/dev/position', (req: Express.Request, res: Express.Response) => {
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
    const recorded = town.lastRecordedPositionOf(player.id);
    const inMatch = town.isInMatch(player.id);
    res.status(200).json({
      player: player.userName,
      inMatch,
      speedPxPerS: inMatch ? SHIP_MOVEMENT_SPEED_PX_PER_S : TOWN_MOVEMENT_SPEED_PX_PER_S,
      recorded: recorded?.location ?? null,
      recordedAgeMs: recorded ? now() - recorded.atMs : null,
      estimate: town.estimatedLocationOf(player.id) ?? null,
    });
  });

  // A page that shows /dev/position live, for a window kept beside the game: refreshing a tab by
  // hand would take the keyboard away from the game and stop the walk. Static: the page reads the
  // player from its own address, so nothing from the request is written into it.
  app.get('/dev/position/watch', (_req: Express.Request, res: Express.Response) => {
    res.status(200).type('html').send(WATCH_PAGE);
  });
  return true;
}
