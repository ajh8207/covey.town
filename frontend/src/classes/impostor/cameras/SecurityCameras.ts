// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The four security cameras of the ship (as in Among Us) and how the monitor lays out their
// pictures. The server keeps the same table in town/impostor/cameras/SecurityCameras.ts, because
// the two projects cannot import each other; SecurityCameras.test.ts checks the numbers the
// rules depend on.

/** One wall camera and the patch of hallway it films. */
export interface SecurityCamera {
  /** Short unique name */
  readonly id: string;
  /** The label the monitor shows above the picture */
  readonly label: string;
  /** Where the camera hangs on the wall, in ship map pixels */
  readonly x: number;
  readonly y: number;
  /** The centre of the picture: the spot in the hallway the camera looks at */
  readonly focusX: number;
  readonly focusY: number;
}

/**
 * The four cameras, all in hallways and none inside a room. Each hangs on the wall face of the
 * hallway's wall (see the Collision layer of skeld.json) and looks at the floor in front of it.
 */
export const SECURITY_CAMERAS: ReadonlyArray<SecurityCamera> = [
  { id: 'UpperHall', label: 'UPPER HALL', x: 3360, y: 1740, focusX: 3360, focusY: 1960 },
  { id: 'NavHall', label: 'NAV HALL', x: 7750, y: 2780, focusX: 7750, focusY: 3000 },
  { id: 'LowerHall', label: 'LOWER HALL', x: 3968, y: 4570, focusX: 3968, focusY: 4790 },
  { id: 'AdminHall', label: 'ADMIN HALL', x: 5880, y: 4180, focusX: 5880, focusY: 4400 },
];

/** How wide a camera's picture is, in ship map pixels (the server sends players inside it). */
export const CAMERA_FEED_WIDTH_PX = 800;

/** How tall a camera's picture is, in ship map pixels. */
export const CAMERA_FEED_HEIGHT_PX = 560;

/** Name of the monitor desk in the map's Collision layer. */
export const MONITOR_DESK_NAME = 'Security Monitor Desk';

/**
 * How close to the desk's edge a player must be to sit down at it. More than a task station's
 * reach, because the chair stands in front of the desk and keeps a player a little way off. The
 * server accepts a little more (MONITOR_REACH_PX there), so it never refuses what this allows.
 */
export const MONITOR_DESK_REACH_PX = 240;

/** How long the red light stays lit, and then dark, while it blinks. */
export const BLINK_HALF_PERIOD_MS = 450;

/** A rectangle on the screen, in canvas pixels. */
export interface ScreenBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How the monitor is laid out on a screen of a given size. */
export interface MonitorLayout {
  /** The pictures, in the order of SECURITY_CAMERAS (two rows of two) */
  readonly cells: ReadonlyArray<ScreenBox>;
  /** The strip above the pictures that holds the title */
  readonly header: ScreenBox;
}

/**
 * Works out where the four pictures go: a two by two grid centred on the screen under a header,
 * every picture the shape of what the camera films (800 by 560) so nothing is stretched.
 *
 * @param width the screen's width, in canvas pixels
 * @param height the screen's height, in canvas pixels
 * @returns the four picture boxes and the header box
 */
export function monitorLayout(width: number, height: number): MonitorLayout {
  const margin = height * 0.04;
  const gap = height * 0.03;
  const headerHeight = height * 0.1;
  const availableWidth = width - margin * 2;
  const availableHeight = height - headerHeight - margin * 2;
  const aspect = CAMERA_FEED_WIDTH_PX / CAMERA_FEED_HEIGHT_PX;
  let cellWidth = (availableWidth - gap) / 2;
  let cellHeight = (availableHeight - gap) / 2;
  if (cellWidth / cellHeight > aspect) {
    cellWidth = cellHeight * aspect;
  } else {
    cellHeight = cellWidth / aspect;
  }
  const gridWidth = cellWidth * 2 + gap;
  const gridHeight = cellHeight * 2 + gap;
  const left = (width - gridWidth) / 2;
  const top = headerHeight + margin + (availableHeight - gridHeight) / 2;
  const cells: ScreenBox[] = [];
  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < 2; column += 1) {
      cells.push({
        x: left + column * (cellWidth + gap),
        y: top + row * (cellHeight + gap),
        width: cellWidth,
        height: cellHeight,
      });
    }
  }
  return { cells, header: { x: left, y: margin, width: gridWidth, height: headerHeight } };
}

/**
 * The red light of a wall camera: blinks while somebody watches, as in Among Us, and is dark
 * otherwise.
 *
 * @param watched whether a living player is watching the cameras now
 * @param timeMs the scene's clock, in milliseconds
 * @returns true if the light is lit at that moment
 */
export function lightIsLit(watched: boolean, timeMs: number): boolean {
  return watched && Math.floor(timeMs / BLINK_HALF_PERIOD_MS) % 2 === 0;
}
