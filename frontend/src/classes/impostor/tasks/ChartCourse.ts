// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { PanelPoint } from './PanelGeometry';

/** How many grid rows the course's points can sit on. */
export const CHART_ROWS = 5;

/** The biggest jump (in rows) between two neighbouring points, so the route stays smooth. */
export const CHART_MAX_STEP = 2;

/**
 * The grid row of each point of a course: random, but each point moves one or two rows from the
 * last and stays on the grid, so the route always zigzags gently instead of spiking or going flat.
 *
 * @param points how many points the course has
 * @param random returns a number in [0, 1); Math.random by default, fixed in tests
 * @returns the row of each point, from 0 to CHART_ROWS - 1
 */
export function courseRows(points: number, random: () => number = Math.random): number[] {
  const rows = [Math.floor(random() * CHART_ROWS) % CHART_ROWS];
  while (rows.length < points) {
    const last = rows[rows.length - 1];
    const options: number[] = [];
    for (let row = 0; row < CHART_ROWS; row += 1) {
      const step = Math.abs(row - last);
      if (step >= 1 && step <= CHART_MAX_STEP) {
        options.push(row);
      }
    }
    rows.push(options[Math.floor(random() * options.length) % options.length]);
  }
  return rows;
}

/**
 * The closest point to `point` on the line from `from` to `to`, never past either end. This is
 * what keeps the ship on the course: wherever the pointer goes, the ship stays on the line.
 *
 * @param point where the pointer is
 * @param from the start of the line
 * @param to the end of the line
 * @returns the point on the line, and how far along it is, from 0 (start) to 1 (end)
 */
export function closestOnLine(
  point: PanelPoint,
  from: PanelPoint,
  to: PanelPoint,
): { at: PanelPoint; along: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  const raw =
    lengthSquared === 0 ? 0 : ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared;
  const along = Math.max(0, Math.min(1, raw));
  return { at: { x: from.x + dx * along, y: from.y + dy * along }, along };
}
