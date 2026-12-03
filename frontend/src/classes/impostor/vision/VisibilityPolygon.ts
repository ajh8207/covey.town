// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { MapSpot, SightShape } from './VisionFog';
import { WallSegment, isInsidePolygon } from './WallMap';

/**
 * How far either side of each wall corner a second and third ray are cast, in radians: the ray
 * just past a corner sees what is behind it, the one just before stops at the wall.
 */
const CORNER_RAY_OFFSET_RAD = 1e-4;

/**
 * Points around a body's centre (map pixels) used to judge how much of it is in view where there
 * is no per-pixel mask: the centre, both sides, the head and the feet of the 72 x 78 collider.
 */
export const BODY_SAMPLE_OFFSETS: ReadonlyArray<MapSpot> = [
  { x: 0, y: 0 },
  { x: -30, y: 0 },
  { x: 30, y: 0 },
  { x: 0, y: -36 },
  { x: 0, y: 36 },
];

/** A segment clipped to the square around the viewer, as plain numbers for the hot loop. */
interface Clipped {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

/**
 * Clips a segment to an axis-aligned box (Liang-Barsky).
 *
 * @returns the part inside the box, or undefined if none of it is
 */
function clippedToBox(
  segment: WallSegment,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): Clipped | undefined {
  const dx = segment.bx - segment.ax;
  const dy = segment.by - segment.ay;
  let from = 0;
  let to = 1;
  const limits: Array<[number, number]> = [
    [-dx, segment.ax - minX],
    [dx, maxX - segment.ax],
    [-dy, segment.ay - minY],
    [dy, maxY - segment.ay],
  ];
  for (const [p, q] of limits) {
    if (p === 0) {
      if (q < 0) {
        return undefined;
      }
    } else {
      const r = q / p;
      if (p < 0) {
        from = Math.max(from, r);
      } else {
        to = Math.min(to, r);
      }
      if (from > to) {
        return undefined;
      }
    }
  }
  return {
    ax: segment.ax + dx * from,
    ay: segment.ay + dy * from,
    bx: segment.ax + dx * to,
    by: segment.ay + dy * to,
  };
}

/**
 * The area a viewer can see, bounded by walls and by a square around them: rays are cast at every
 * wall corner in the square (and just either side of it), each stopping at the nearest wall, and
 * the hits, in angle order, outline the area. The square should reach a little past the edge of
 * sight; the soft circle of sight cuts the rest away.
 *
 * @param viewer where the player stands
 * @param segments the wall edges near the viewer (see WallMap.segmentsNear)
 * @param halfSize half the side of the bounding square, in map pixels
 * @returns the corners of the visible area, in angle order around the viewer
 */
export function visibilityPolygon(
  viewer: MapSpot,
  segments: ReadonlyArray<WallSegment>,
  halfSize: number,
): MapSpot[] {
  const minX = viewer.x - halfSize;
  const minY = viewer.y - halfSize;
  const maxX = viewer.x + halfSize;
  const maxY = viewer.y + halfSize;
  const clipped: Clipped[] = [
    { ax: minX, ay: minY, bx: maxX, by: minY },
    { ax: maxX, ay: minY, bx: maxX, by: maxY },
    { ax: maxX, ay: maxY, bx: minX, by: maxY },
    { ax: minX, ay: maxY, bx: minX, by: minY },
  ];
  segments.forEach(segment => {
    const part = clippedToBox(segment, minX, minY, maxX, maxY);
    if (part) {
      clipped.push(part);
    }
  });
  const angles = new Set<number>();
  clipped.forEach(part => {
    for (const [x, y] of [
      [part.ax, part.ay],
      [part.bx, part.by],
    ]) {
      const angle = Math.atan2(y - viewer.y, x - viewer.x);
      angles.add(angle - CORNER_RAY_OFFSET_RAD);
      angles.add(angle);
      angles.add(angle + CORNER_RAY_OFFSET_RAD);
    }
  });
  return [...angles]
    .sort((a, b) => a - b)
    .map(angle => {
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      let nearest = Infinity;
      for (const part of clipped) {
        const sx = part.bx - part.ax;
        const sy = part.by - part.ay;
        const denominator = dx * sy - dy * sx;
        if (denominator !== 0) {
          const qx = part.ax - viewer.x;
          const qy = part.ay - viewer.y;
          const distance = (qx * sy - qy * sx) / denominator;
          const along = (qx * dy - qy * dx) / denominator;
          if (distance >= 0 && distance < nearest && along >= -1e-9 && along <= 1 + 1e-9) {
            nearest = distance;
          }
        }
      }
      return { x: viewer.x + dx * nearest, y: viewer.y + dy * nearest };
    });
}

/**
 * The shadow outside the visible area, as four-cornered pieces: between each two neighbouring
 * corners of the area, from its edge out to `reach` from the viewer. Together they cover every
 * point within `reach` that the viewer cannot see, so erasing them from the circle of sight
 * leaves exactly what is in view.
 *
 * @param viewer where the player stands
 * @param visible the visible area, from {@link visibilityPolygon}
 * @param reach how far out the shadow must go, in map pixels (past the bounding square)
 * @returns the shadow pieces, each four corners in order
 */
export function shadowQuads(
  viewer: MapSpot,
  visible: ReadonlyArray<MapSpot>,
  reach: number,
): MapSpot[][] {
  const far = (point: MapSpot): MapSpot => {
    const length = Math.hypot(point.x - viewer.x, point.y - viewer.y) || 1;
    return {
      x: viewer.x + ((point.x - viewer.x) / length) * reach,
      y: viewer.y + ((point.y - viewer.y) / length) * reach,
    };
  };
  return visible.map((corner, index) => {
    const next = visible[(index + 1) % visible.length];
    return [corner, next, far(next), far(corner)];
  });
}

/**
 * @param visible the visible area, from {@link visibilityPolygon}
 * @returns a sight shape that sees a body as much as its sample points are in the area: 1 in full
 * view, a part behind a corner, 0 wholly behind a wall
 */
export function lineOfSight(visible: ReadonlyArray<MapSpot>): SightShape {
  return point =>
    BODY_SAMPLE_OFFSETS.filter(offset =>
      isInsidePolygon({ x: point.x + offset.x, y: point.y + offset.y }, visible),
    ).length / BODY_SAMPLE_OFFSETS.length;
}
