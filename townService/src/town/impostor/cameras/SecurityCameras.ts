// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The four security cameras of the ship and the monitor desk they are watched from (as in Among
// Us). The frontend keeps the same table in classes/impostor/cameras/SecurityCameras.ts, because
// the two projects cannot import each other; SecurityCameras.test.ts there and here check the
// numbers the rules depend on.
import { PlayerLocation } from '../../../types/CoveyTownSocket';

/** One wall camera and the patch of hallway it films. */
export interface SecurityCamera {
  /** Short unique name, used for the feed's label */
  readonly id: string;
  /** The label the monitor shows above the feed */
  readonly label: string;
  /** Where the camera hangs on the wall, in ship map pixels */
  readonly x: number;
  readonly y: number;
  /** The centre of the picture: the spot in the hallway the camera looks at */
  readonly focusX: number;
  readonly focusY: number;
}

/**
 * The four cameras, all in hallways and none inside a room, as on the Skeld. Each hangs on the
 * wall face of the hallway's wall (see the Collision layer of skeld.json) and looks at the floor
 * in front of it.
 */
export const SECURITY_CAMERAS: ReadonlyArray<SecurityCamera> = [
  { id: 'UpperHall', label: 'UPPER HALL', x: 3360, y: 1740, focusX: 3360, focusY: 1960 },
  { id: 'NavHall', label: 'NAV HALL', x: 7750, y: 2780, focusX: 7750, focusY: 3000 },
  { id: 'LowerHall', label: 'LOWER HALL', x: 3968, y: 4570, focusX: 3968, focusY: 4790 },
  { id: 'AdminHall', label: 'ADMIN HALL', x: 5880, y: 4180, focusX: 5880, focusY: 4400 },
];

/** How wide a camera's picture is, in ship map pixels. */
export const CAMERA_FEED_WIDTH_PX = 800;

/** How tall a camera's picture is, in ship map pixels. */
export const CAMERA_FEED_HEIGHT_PX = 560;

/**
 * How far from a camera's centre a player is still sent to a watcher. The picture's corners are
 * half of 800 by 560 away from the centre, about 488 px, so every player the picture can show is
 * inside this radius and nobody is sent who cannot be seen on a feed.
 */
export const CAMERA_VIEW_RADIUS_PX = 500;

/** Where the monitor desk's screens are (the centre of the Security Monitor Desk collider). */
export const monitorDesk = { x: 2845, y: 2690 } as const;

/**
 * How close to the desk a player must be to start watching. A little more than the browser's own
 * reach, so the server's position estimate never refuses a player the browser let through.
 */
export const MONITOR_REACH_PX = 380;

/**
 * How far from the desk a watcher may drift before the cameras stop feeding them. The browser
 * holds a watcher still, so this only matters to a client that walks away on purpose.
 */
export const MONITOR_STAY_PX = 500;

/**
 * @param location a position on the ship
 * @returns true if the position is close enough to the monitor desk to start watching
 */
export function isAtMonitor(location: PlayerLocation): boolean {
  return Math.hypot(location.x - monitorDesk.x, location.y - monitorDesk.y) <= MONITOR_REACH_PX;
}

/**
 * @param location a position on the ship
 * @returns true if the position is still near enough the desk for the cameras to keep feeding
 */
export function isStillAtMonitor(location: PlayerLocation): boolean {
  return Math.hypot(location.x - monitorDesk.x, location.y - monitorDesk.y) <= MONITOR_STAY_PX;
}

/**
 * @param location a position on the ship
 * @returns true if a camera's picture could show a player standing there
 */
export function isOnCamera(location: PlayerLocation): boolean {
  return SECURITY_CAMERAS.some(
    camera =>
      Math.hypot(location.x - camera.focusX, location.y - camera.focusY) <= CAMERA_VIEW_RADIUS_PX,
  );
}
