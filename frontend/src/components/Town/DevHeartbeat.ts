// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { PlayerLocation } from '../../types/CoveyTownSocket';

/**
 * Dev only. The movement heartbeat is meant for the ship scene (Arthur's), which does not start
 * it yet. With NEXT_PUBLIC_DEV_HEARTBEAT=true the town scene starts it, so `GET /dev/position` on
 * a server started with DEV_POSITION_ROUTES=true shows the server's position staying fresh while
 * someone walks in a browser tab. Off by default.
 *
 * @param flag the value of the NEXT_PUBLIC_DEV_HEARTBEAT environment variable, if any
 * @returns true if the town scene should run the movement heartbeat
 */
export function devHeartbeatEnabled(flag: string | undefined): boolean {
  return flag?.trim().toLowerCase() === 'true';
}

/**
 * Where our player is right now in the town scene. The scene's last sent location keeps the x and
 * y of the moment the direction last changed, so the sprite's centre is used instead. A paused
 * scene has stopped the sprite without sending a stop, so it counts as standing still.
 *
 * @param lastSent the location the scene last sent, if any
 * @param spriteCentre the centre of our sprite now
 * @param paused whether the scene is paused
 * @returns the location to send, or undefined before the scene has sent anything
 */
export function liveTownLocation(
  lastSent: PlayerLocation | undefined,
  spriteCentre: { x: number; y: number },
  paused: boolean,
): PlayerLocation | undefined {
  if (!lastSent) {
    return undefined;
  }
  return {
    ...lastSent,
    x: spriteCentre.x,
    y: spriteCentre.y,
    moving: lastSent.moving && !paused,
  };
}
