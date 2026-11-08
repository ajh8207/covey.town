// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * Where the parts of the keypad task panel go. Coordinates are pixels in the panel art's own
 * 2048 x 1536 space, copied from `panels.json` (Job C, `panel_keypad`) in the Graveyard Shift art
 * repo. The art itself is in `frontend/public/assets/ui/tasks/`.
 */

/** A point in the panel art's pixel space, or on screen. */
export interface PanelPoint {
  x: number;
  y: number;
}

/** Width of the panel art's coordinate space, in panel pixels. */
export const KEYPAD_PANEL_WIDTH = 2048;

/** Height of the panel art's coordinate space, in panel pixels. */
export const KEYPAD_PANEL_HEIGHT = 1536;

const KEY_COLUMNS = [364, 694, 1024, 1354, 1684];
const KEY_ROWS = [795, 1145];

/**
 * Centres of the ten key sockets, row by row: five columns, then the second row. Index i is at
 * column i % 5 and row floor(i / 5), the same grid the Unlock Manifolds task used before the art.
 */
export const KEYPAD_KEY_SOCKETS: ReadonlyArray<PanelPoint> = KEY_ROWS.flatMap(y =>
  KEY_COLUMNS.map(x => ({ x, y })),
);

/** Width and height of one key, in panel pixels. */
export const KEYPAD_KEY_SIZE = 240;

/** The gauge needle: it turns around its pivot, which sits near its bottom end. */
export const keypadNeedle = {
  pivot: { x: 520, y: 472 },
  width: 60 * 0.714,
  height: 320 * 0.714,
  originX: 30 / 60,
  originY: 280 / 320,
};

/** The amber text display, centre and size in panel pixels. */
export const keypadDisplay = { x: 1500, y: 377, width: 660, height: 238 };

/** The status lamp in the bottom right corner, centre and size in panel pixels. */
export const keypadLamp = { x: 1850, y: 1422, size: 120 * 0.824 };

/** Needle angle in degrees when no key has been pressed (far left of the gauge). */
export const NEEDLE_START_DEGREES = -80;

/** Needle angle in degrees when every key has been pressed (far right of the gauge). */
export const NEEDLE_END_DEGREES = 80;

/**
 * The needle angle for the player's progress, from far left (none done) to far right (all done).
 *
 * @param progress how many keys have been pressed correctly; clamped to 0..total
 * @param total how many keys the task has
 * @returns the angle in degrees, for Phaser's setAngle
 */
export function needleAngle(progress: number, total: number): number {
  const done = Math.min(Math.max(progress, 0), total);
  return NEEDLE_START_DEGREES + ((NEEDLE_END_DEGREES - NEEDLE_START_DEGREES) * done) / total;
}

/**
 * Where a point of the panel art lands on screen when the whole panel is drawn centred on
 * `centre` and `displayWidth` pixels wide (the height follows the art's 4:3 shape).
 *
 * @param point the point in panel pixels
 * @param centre where the panel's centre is drawn
 * @param displayWidth how wide the panel is drawn
 * @returns the point in the same units as `centre`
 */
export function panelPointOnScreen(
  point: PanelPoint,
  centre: PanelPoint,
  displayWidth: number,
): PanelPoint {
  const scale = displayWidth / KEYPAD_PANEL_WIDTH;
  return {
    x: centre.x + (point.x - KEYPAD_PANEL_WIDTH / 2) * scale,
    y: centre.y + (point.y - KEYPAD_PANEL_HEIGHT / 2) * scale,
  };
}
