// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Which room's floor the victim's kill pop-up shows: the room the victim stood in, or, in a
// hallway, the nearest room (shortest distance to its outline). The lobby has no kills, and
// hallways have no floor of their own. Pure geometry, no Phaser.

/** The rooms that have a floor for the pop-up, named as in the ship map's ShipRoom objects. */
export const FLOOR_ROOMS: readonly string[] = [
  'Cafeteria',
  'Weapons',
  'O2',
  'Navigation',
  'Shields',
  'Communications',
  'Storage',
  'Admin',
  'Electrical',
  'LowerEngine',
  'UpperEngine',
  'Security',
  'Reactor',
  'MedBay',
];

/** A point in map pixels. */
export interface MapPoint {
  x: number;
  y: number;
}

/** A room's outline, in map pixels. */
export interface RoomOutline {
  name: string;
  points: MapPoint[];
}

/** The parts of a Tiled object this needs. */
export interface TiledShape {
  name?: string;
  type?: string;
  x?: number;
  y?: number;
  polygon?: Array<{ x?: number; y?: number }>;
}

/**
 * The outlines of the rooms that have a floor, from the ship map's objects.
 *
 * @param objects every object on the map
 * @returns one outline per floor room found
 */
export function floorRoomOutlines(objects: TiledShape[]): RoomOutline[] {
  return objects
    .filter(o => o.type === 'ShipRoom' && o.name !== undefined && FLOOR_ROOMS.includes(o.name))
    .filter(o => o.polygon !== undefined && o.polygon.length >= 3)
    .map(o => ({
      name: o.name as string,
      points: (o.polygon ?? []).map(p => ({
        x: (o.x ?? 0) + (p.x ?? 0),
        y: (o.y ?? 0) + (p.y ?? 0),
      })),
    }));
}

function isInside(p: MapPoint, points: MapPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

function edgeDistance(p: MapPoint, points: MapPoint[]): number {
  let best = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq;
    const along = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(p.x - a.x - along * dx, p.y - a.y - along * dy));
  }
  return best;
}

/**
 * The room whose floor a kill at this spot shows.
 *
 * @param spot where the victim stood, in map pixels
 * @param rooms the floor rooms' outlines
 * @returns the room the spot is in, else the nearest one; undefined if there are no rooms
 */
export function killRoom(spot: MapPoint, rooms: RoomOutline[]): string | undefined {
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const room of rooms) {
    const distance = isInside(spot, room.points) ? 0 : edgeDistance(spot, room.points);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = room.name;
    }
  }
  return best;
}
