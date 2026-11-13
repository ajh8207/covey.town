// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Where a ghost may float: anywhere inside the ship's outer line (Kush, Nov 11). A ghost passes
// through walls, so the walls cannot hold it in; this grid does. Pure, so it is tested in Jest.

/** A point on the ship map, in map pixels. */
export interface MapPoint {
  x: number;
  y: number;
}

/** The grid's cell size: one map tile. */
export const INTERIOR_CELL_PX = 32;

/**
 * How many cells are trimmed off the outer line: the outer wall's thickness (64 px). A ghost's
 * centre then stops at the wall's inner face, so its sprite never crosses the hull.
 */
export const HULL_EDGE_CELLS = 2;

/** Whether a point is inside a polygon (ray casting; a point on an edge may go either way). */
function isInPolygon(point: MapPoint, polygon: ReadonlyArray<MapPoint>): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > point.y !== b.y > point.y) {
      const crossX = a.x + ((point.y - a.y) * (b.x - a.x)) / (b.y - a.y);
      if (point.x < crossX) {
        inside = !inside;
      }
    }
  }
  return inside;
}

/**
 * The inside of the ship as a grid of cells. Every cell that a room or wall covers is ship;
 * space is what can be reached from the map's edge without crossing the ship, so the empty
 * pockets between rooms count as inside the outer line too. The outer edge is then trimmed, so a
 * ghost's sprite does not stick out past the hull.
 */
export class ShipInterior {
  private readonly _cellPx: number;

  private readonly _columns: number;

  private readonly _rows: number;

  /** Each cell's distance from space, in cells (0 for space). */
  private readonly _distance: Uint16Array;

  /**
   * Builds the grid once, when the ship scene starts.
   *
   * @param shapes the rooms and walls, each a polygon in map pixels
   * @param widthPx the map's width
   * @param heightPx the map's height
   * @param cellPx the cell size
   */
  constructor(
    shapes: ReadonlyArray<ReadonlyArray<MapPoint>>,
    widthPx: number,
    heightPx: number,
    cellPx = INTERIOR_CELL_PX,
  ) {
    this._cellPx = cellPx;
    this._columns = Math.max(0, Math.ceil(widthPx / cellPx));
    this._rows = Math.max(0, Math.ceil(heightPx / cellPx));
    this._distance = this._distanceFromSpace(this._covered(shapes));
  }

  /**
   * Whether a point is inside the ship's outer line, trimmed by some cells.
   *
   * @param point the point, in map pixels
   * @param edgeCells how many cells to trim off the outer line (0: right up to it)
   */
  public contains(point: MapPoint, edgeCells = HULL_EDGE_CELLS): boolean {
    const column = Math.floor(point.x / this._cellPx);
    const row = Math.floor(point.y / this._cellPx);
    if (column < 0 || row < 0 || column >= this._columns || row >= this._rows) {
      return false;
    }
    return this._distance[row * this._columns + column] > edgeCells;
  }

  /** Marks the cells the shapes cover: cell centres inside a shape, and cells its edges cross. */
  private _covered(shapes: ReadonlyArray<ReadonlyArray<MapPoint>>): Uint8Array {
    const covered = new Uint8Array(this._columns * this._rows);
    const mark = (x: number, y: number) => {
      const column = Math.floor(x / this._cellPx);
      const row = Math.floor(y / this._cellPx);
      if (column >= 0 && row >= 0 && column < this._columns && row < this._rows) {
        covered[row * this._columns + column] = 1;
      }
    };
    for (const shape of shapes) {
      if (shape.length < 3) {
        continue;
      }
      const xs = shape.map(point => point.x);
      const ys = shape.map(point => point.y);
      const firstColumn = Math.max(0, Math.floor(Math.min(...xs) / this._cellPx));
      const lastColumn = Math.min(this._columns - 1, Math.floor(Math.max(...xs) / this._cellPx));
      const firstRow = Math.max(0, Math.floor(Math.min(...ys) / this._cellPx));
      const lastRow = Math.min(this._rows - 1, Math.floor(Math.max(...ys) / this._cellPx));
      for (let row = firstRow; row <= lastRow; row += 1) {
        for (let column = firstColumn; column <= lastColumn; column += 1) {
          const centre = { x: (column + 0.5) * this._cellPx, y: (row + 0.5) * this._cellPx };
          if (isInPolygon(centre, shape)) {
            covered[row * this._columns + column] = 1;
          }
        }
      }
      // A thin or slanted wall may miss every cell centre; its edges still close the hull. Each
      // corner moves 1 px towards the middle first: an edge lying on a cell boundary would
      // otherwise mark the cell beyond it, outside the shape.
      const middle = {
        x: xs.reduce((sum, x) => sum + x, 0) / xs.length,
        y: ys.reduce((sum, y) => sum + y, 0) / ys.length,
      };
      const inset = shape.map(point => {
        const length = Math.hypot(middle.x - point.x, middle.y - point.y) || 1;
        return {
          x: point.x + (middle.x - point.x) / length,
          y: point.y + (middle.y - point.y) / length,
        };
      });
      inset.forEach((a, i) => {
        const b = inset[(i + 1) % inset.length];
        const steps = Math.ceil((2 * Math.hypot(b.x - a.x, b.y - a.y)) / this._cellPx) + 1;
        for (let step = 0; step <= steps; step += 1) {
          mark(a.x + ((b.x - a.x) * step) / steps, a.y + ((b.y - a.y) * step) / steps);
        }
      });
    }
    return covered;
  }

  /**
   * How many cells each cell is from space (0 for space itself), counting diagonal neighbours.
   * Space spreads in from the map's edge through every cell the ship does not cover.
   */
  private _distanceFromSpace(ship: Uint8Array): Uint16Array {
    const columns = this._columns;
    const rows = this._rows;
    const unreached = 0xffff;
    const distance = new Uint16Array(columns * rows).fill(unreached);
    const queue: number[] = [];
    const reach = (cell: number, cells: number) => {
      if (distance[cell] === unreached) {
        distance[cell] = cells;
        queue.push(cell);
      }
    };
    const isOpen = (column: number, row: number) =>
      column >= 0 && row >= 0 && column < columns && row < rows && !ship[row * columns + column];
    for (let column = 0; column < columns; column += 1) {
      for (const row of [0, rows - 1]) {
        if (isOpen(column, row)) reach(row * columns + column, 0);
      }
    }
    for (let row = 0; row < rows; row += 1) {
      for (const column of [0, columns - 1]) {
        if (isOpen(column, row)) reach(row * columns + column, 0);
      }
    }
    // First space floods through the open cells (sides only, so it cannot slip through a
    // diagonal crack in a wall); then the ship's cells get their distance from it.
    for (let next = 0; next < queue.length; next += 1) {
      const column = queue[next] % columns;
      const row = Math.floor(queue[next] / columns);
      for (const [c, r] of [
        [column - 1, row],
        [column + 1, row],
        [column, row - 1],
        [column, row + 1],
      ]) {
        if (isOpen(c, r)) reach(r * columns + c, 0);
      }
    }
    for (let next = 0; next < queue.length; next += 1) {
      const cell = queue[next];
      const column = cell % columns;
      const row = Math.floor(cell / columns);
      for (let r = row - 1; r <= row + 1; r += 1) {
        for (let c = column - 1; c <= column + 1; c += 1) {
          if (c >= 0 && r >= 0 && c < columns && r < rows) {
            reach(r * columns + c, distance[cell] + 1);
          }
        }
      }
    }
    return distance;
  }
}

/** How far a ghost's drawing reaches from its collider's centre, in map pixels. */
export interface GhostReach {
  /** Up to the top of the head. */
  abovePx: number;
  /** Down to the feet. */
  belowPx: number;
  /** Out to each side. */
  sidePx: number;
}

/** A ghost with no size: only its centre counts. */
const noReach: GhostReach = { abovePx: 0, belowPx: 0, sidePx: 0 };

/**
 * Whether a ghost at this spot fits inside the ship. Its centre, sides and feet must stay on the
 * floor (the trimmed outer line: side and bottom walls are not drawn, the floor ends at space),
 * and its head inside the outer line itself (the top walls are drawn up to the hull).
 *
 * @param spot the ghost's centre
 * @param interior the inside of the ship
 * @param reach how far the ghost's drawing reaches from its centre
 */
export function ghostFits(
  spot: MapPoint,
  interior: Pick<ShipInterior, 'contains'>,
  reach: GhostReach = noReach,
): boolean {
  return (
    interior.contains(spot) &&
    interior.contains({ x: spot.x - reach.sidePx, y: spot.y }) &&
    interior.contains({ x: spot.x + reach.sidePx, y: spot.y }) &&
    interior.contains({ x: spot.x, y: spot.y + reach.belowPx }) &&
    interior.contains({ x: spot.x, y: spot.y - reach.abovePx }, 0)
  );
}

/**
 * Where a ghost ends up when it tries to move from one spot to another: there, if it still fits
 * inside the ship; otherwise it slides along the hull on whichever axis fits, or stays put.
 *
 * @param previous where the ghost was, fitting inside the ship
 * @param wanted where the physics moved it this frame
 * @param interior the inside of the ship
 * @param reach how far the ghost's drawing reaches from its centre
 */
export function ghostPosition(
  previous: MapPoint,
  wanted: MapPoint,
  interior: Pick<ShipInterior, 'contains'>,
  reach: GhostReach = noReach,
): MapPoint {
  const fits = (spot: MapPoint) => ghostFits(spot, interior, reach);
  if (fits(wanted)) {
    return wanted;
  }
  const alongX = { x: wanted.x, y: previous.y };
  if (fits(alongX)) {
    return alongX;
  }
  const alongY = { x: previous.x, y: wanted.y };
  if (fits(alongY)) {
    return alongY;
  }
  return previous;
}
