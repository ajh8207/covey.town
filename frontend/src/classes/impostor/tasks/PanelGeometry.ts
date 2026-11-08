// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.

/** A point in a panel art's pixel space, or on screen. */
export interface PanelPoint {
  x: number;
  y: number;
}

/** The size of a panel art's coordinate space, in panel pixels. */
export interface PanelSize {
  width: number;
  height: number;
}

/** How wide the task panels are drawn, in the ship scene's world pixels. */
export const TASK_PANEL_DISPLAY_WIDTH = 1000;

/**
 * Where a point of a panel's art lands on screen when the whole panel is drawn centred on `centre`
 * and `displayWidth` wide (its height follows the art's shape).
 *
 * @param point the point in panel pixels
 * @param panel the size of the panel art's coordinate space
 * @param centre where the panel's centre is drawn
 * @param displayWidth how wide the panel is drawn
 * @returns the point in the same units as `centre`
 */
export function panelPoint(
  point: PanelPoint,
  panel: PanelSize,
  centre: PanelPoint,
  displayWidth = TASK_PANEL_DISPLAY_WIDTH,
): PanelPoint {
  const scale = displayWidth / panel.width;
  return {
    x: centre.x + (point.x - panel.width / 2) * scale,
    y: centre.y + (point.y - panel.height / 2) * scale,
  };
}
