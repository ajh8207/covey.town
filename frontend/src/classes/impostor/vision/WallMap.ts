// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { MapSpot } from './VisionFog';

/** One straight piece of a wall's outline, in map pixels, and which wall it belongs to. */
export interface WallSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Index of the wall polygon the segment is an edge of */
  wall: number;
}

/** The fields of a Tiled object that the walls are read from (Phaser's TiledObject has them). */
export interface TiledWallObject {
  name?: string;
  x?: number;
  y?: number;
  rotation?: number;
  polygon?: Array<{ x?: number; y?: number }>;
}

/**
 * Names of the Collision objects that block sight. Walls do, as in Among Us; furniture (tables,
 * stools, consoles, engines) only blocks walking, so a crewmate behind a table is still seen.
 */
export const SIGHT_BLOCKING_NAMES: ReadonlyArray<string> = ['Wall', 'Wall Face'];

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * Names of the Collision objects that are the faces of walls: the strip of wall in front of a
 * wall's top, where the task panels, vents and lights are drawn. A face is lit for a player who
 * sees it from the front (see WallMap), so the panels on it can be told apart.
 */
export const WALL_FACE_NAMES: ReadonlyArray<string> = ['Wall Face'];

/**
 * @param object a Collision object from the map
 * @returns true if it is the face of a wall
 */
export function isWallFace(object: TiledWallObject): boolean {
  return WALL_FACE_NAMES.includes(object.name ?? '');
}

/** Side of one square of the spatial grid, in map pixels. */
export const WALL_GRID_CELL_PX = 256;

/**
 * @param object a Collision object from the map
 * @returns true if it blocks sight
 */
export function blocksSight(object: TiledWallObject): boolean {
  return SIGHT_BLOCKING_NAMES.includes(object.name ?? '');
}

/**
 * Reads a Collision object's outline in map pixels, rotation included (the same way the ship
 * scene builds its colliders).
 *
 * @param object a Collision object from the map
 * @returns its corners, or [] if it is not a polygon of at least three corners
 */
export function outlineOf(object: TiledWallObject): MapSpot[] {
  if (!object.polygon || object.polygon.length < 3) {
    return [];
  }
  const x = object.x ?? 0;
  const y = object.y ?? 0;
  const angle = ((object.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return object.polygon.map(point => {
    const px = point.x ?? 0;
    const py = point.y ?? 0;
    return { x: x + px * cos - py * sin, y: y + px * sin + py * cos };
  });
}

/**
 * @param polygon the polygon's corners, in order
 * @returns twice the polygon's signed area (shoelace); its sign tells which way it is wound
 */
export function signedArea(polygon: ReadonlyArray<MapSpot>): number {
  let sum = 0;
  polygon.forEach((a, index) => {
    const b = polygon[(index + 1) % polygon.length];
    sum += a.x * b.y - b.x * a.y;
  });
  return sum;
}

/**
 * @param point the point to test
 * @param polygon the polygon's corners, in order
 * @returns true if the point is inside the polygon (even-odd rule)
 */
export function isInsidePolygon(point: MapSpot, polygon: ReadonlyArray<MapSpot>): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * The ship's sight-blocking walls as segments, bucketed in a grid so a frame only looks at the
 * walls near the player (a few dozen of the 1,000+ wall edges).
 */
export default class WallMap {
  private readonly _walls: ReadonlyArray<ReadonlyArray<MapSpot>>;

  private readonly _segments: WallSegment[] = [];

  private readonly _cells = new Map<string, number[]>();

  private readonly _cellSize: number;

  /**
   * For each segment of a lit wall face, the direction it faces away from the face (a unit-less
   * normal); undefined for every other segment
   */
  private readonly _outward: Array<MapSpot | undefined> = [];

  /** For each segment, the query that last returned it, so a query lists it once */
  private readonly _seenBy: number[] = [];

  private _query = 0;

  /**
   * @param walls each wall's outline, in map pixels
   * @param cellSize side of one grid square, in map pixels
   * @param litFaces the indexes of the walls that are wall faces. A player sees the face lit:
   *   the edges of a face that face the player do not block sight, so the sight reaches in and
   *   stops at the edges facing away, which is the far side of the face. Nothing past it shows.
   */
  constructor(
    walls: ReadonlyArray<ReadonlyArray<MapSpot>>,
    cellSize = WALL_GRID_CELL_PX,
    litFaces: ReadonlySet<number> = new Set(),
  ) {
    this._walls = walls;
    this._cellSize = cellSize;
    walls.forEach((outline, wall) => {
      // The sign of the outline's area says which way it is wound, and so which side of each of
      // its edges is outside (this works for a bent strip as well as for a rectangle)
      const sign = litFaces.has(wall) ? Math.sign(signedArea(outline)) : 0;
      outline.forEach((a, index) => {
        const b = outline[(index + 1) % outline.length];
        const outward = sign === 0 ? undefined : { x: sign * (b.y - a.y), y: -sign * (b.x - a.x) };
        this._add({ ax: a.x, ay: a.y, bx: b.x, by: b.y, wall }, outward);
      });
    });
  }

  /**
   * @param objects the map's Collision objects
   * @returns the walls among them that block sight
   */
  static fromTiledObjects(objects: ReadonlyArray<TiledWallObject>): WallMap {
    const walls: MapSpot[][] = [];
    const faces = new Set<number>();
    objects.filter(blocksSight).forEach(object => {
      const outline = outlineOf(object);
      if (outline.length >= 3) {
        if (isWallFace(object)) {
          faces.add(walls.length);
        }
        walls.push(outline);
      }
    });
    return new WallMap(walls, WALL_GRID_CELL_PX, faces);
  }

  /** How many walls block sight */
  get wallCount(): number {
    return this._walls.length;
  }

  /** How many wall edges there are */
  get segmentCount(): number {
    return this._segments.length;
  }

  /**
   * The wall edges that may block sight from a point, within a square around it. A wall the point
   * is inside is left out: the player can stand in one only by a glitch, and must not go blind.
   *
   * @param centre the player's position
   * @param halfSize half the side of the square, in map pixels
   * @returns the wall edges touching the square, each once
   */
  public segmentsNear(centre: MapSpot, halfSize: number): WallSegment[] {
    this._query += 1;
    const found: WallSegment[] = [];
    const insideWalls = new Map<number, boolean>();
    const [minCol, maxCol] = this._cellRange(centre.x - halfSize, centre.x + halfSize);
    const [minRow, maxRow] = this._cellRange(centre.y - halfSize, centre.y + halfSize);
    for (let col = minCol; col <= maxCol; col += 1) {
      for (let row = minRow; row <= maxRow; row += 1) {
        for (const index of this._cells.get(`${col},${row}`) ?? []) {
          if (this._seenBy[index] !== this._query) {
            this._seenBy[index] = this._query;
            const segment = this._segments[index];
            let inside = insideWalls.get(segment.wall);
            if (inside === undefined) {
              inside = isInsidePolygon(centre, this._walls[segment.wall]);
              insideWalls.set(segment.wall, inside);
            }
            const outward = this._outward[index];
            const facesViewer =
              outward !== undefined &&
              (centre.x - segment.ax) * outward.x + (centre.y - segment.ay) * outward.y > 0;
            if (!inside && !facesViewer) {
              found.push(segment);
            }
          }
        }
      }
    }
    return found;
  }

  private _add(segment: WallSegment, outward: MapSpot | undefined): void {
    const index = this._segments.length;
    this._segments.push(segment);
    this._outward.push(outward);
    this._seenBy.push(0);
    const [minCol, maxCol] = this._cellRange(
      Math.min(segment.ax, segment.bx),
      Math.max(segment.ax, segment.bx),
    );
    const [minRow, maxRow] = this._cellRange(
      Math.min(segment.ay, segment.by),
      Math.max(segment.ay, segment.by),
    );
    for (let col = minCol; col <= maxCol; col += 1) {
      for (let row = minRow; row <= maxRow; row += 1) {
        const key = `${col},${row}`;
        const cell = this._cells.get(key);
        if (cell) {
          cell.push(index);
        } else {
          this._cells.set(key, [index]);
        }
      }
    }
  }

  /** @returns the first and last grid index covering [from, to] */
  private _cellRange(from: number, to: number): [number, number] {
    return [Math.floor(from / this._cellSize), Math.floor(to / this._cellSize)];
  }
}
