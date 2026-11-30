// AI assistance: written with Claude Code, prompted by Kush; see docs/ship-art-v2/README.md.
import fs from 'fs';
import path from 'path';

import { ShipLayout, ShipLayoutObject, ShipPoint } from './ShipLayout';

const MAP_PATHS = [
  path.resolve(__dirname, '../../../../frontend/public/assets/maps/skeld.json'),
  path.resolve(process.cwd(), '../frontend/public/assets/maps/skeld.json'),
];

const MAP_PATH = MAP_PATHS.find(candidate => fs.existsSync(candidate));

if (!MAP_PATH) {
  throw new Error('Could not find frontend/public/assets/maps/skeld.json');
}

const skeldMap = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));

/** A Tiled object as stored in the map file (only the fields these checks read). */
interface MapObject {
  name?: string;
  type?: string;
  x: number;
  y: number;
  point?: boolean;
  polygon?: ShipPoint[];
  properties?: { name: string; value: unknown }[];
}

/** The objects of the map's object layer with this name. */
function layerObjects(name: string): MapObject[] {
  const layer = skeldMap.layers.find((each: { name: string }) => each.name === name);
  return layer?.objects ?? [];
}

/** The outline of a Tiled polygon object in map coordinates. */
function outline(object: MapObject): ShipPoint[] {
  return (object.polygon ?? []).map(point => ({ x: object.x + point.x, y: object.y + point.y }));
}

/** Whether the point is inside the outline (the same rule as ShipLayout.contains). */
function isInside(points: readonly ShipPoint[], point: ShipPoint): boolean {
  return ShipLayout.contains({ polygon: points } as unknown as ShipLayoutObject, point);
}

/** The centre used for these checks: the outline's average, or the point itself. */
function centreOf(object: ShipLayoutObject): ShipPoint {
  if (object.polygon.length === 0) {
    return { x: object.x, y: object.y };
  }
  const sum = object.polygon.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), {
    x: 0,
    y: 0,
  });
  return { x: sum.x / object.polygon.length, y: sum.y / object.polygon.length };
}

describe('Ship map (skeld.json) gameplay invariants', () => {
  let layout: ShipLayout;
  let walls: ShipPoint[][];

  beforeAll(() => {
    layout = ShipLayout.fromMap(skeldMap);
    walls = layerObjects('Collision')
      .filter(object => object.name === 'Wall')
      .map(outline);
  });

  it('keeps the objects the ship scene looks up by name', () => {
    expect(layout.getTaskStation('UnlockManifolds')).toBeDefined();
    expect(layout.spawnSeats.some(seat => seat.name === 'SpawnSeat1')).toBe(true);
    // Task DS-3: lobby blast door lookup in skeld.json
    expect(layout.getDoor('Door')).toBeDefined();
  });

  it('puts every task station, meeting seat and spawn inside a room', () => {
    const placed = [...layout.taskStations, ...layout.meetingSeats, ...layout.spawnSeats];
    expect(placed.length).toBeGreaterThan(0);
    for (const object of placed) {
      const centre = centreOf(object);
      const inRoom = layout.shipRooms.some(room => ShipLayout.contains(room, centre));
      expect({ name: object.name, inRoom }).toEqual({ name: object.name, inRoom: true });
    }
  });

  it('keeps every task station, meeting seat and spawn out of the walls', () => {
    expect(walls.length).toBeGreaterThan(0);
    const placed = [...layout.taskStations, ...layout.meetingSeats, ...layout.spawnSeats];
    for (const object of placed) {
      const centre = centreOf(object);
      const inWall = walls.some(wall => isInside(wall, centre));
      expect({ name: object.name, inWall }).toEqual({ name: object.name, inWall: false });
    }
  });

  it('gives every collision object a closed outline of finite points', () => {
    const colliders = layerObjects('Collision');
    expect(colliders.length).toBeGreaterThan(0);
    for (const collider of colliders) {
      const points = outline(collider);
      expect(points.length).toBeGreaterThanOrEqual(3);
      for (const point of points) {
        expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true);
      }
    }
  });

  it('tags every furniture collider with a blocksVision flag for the future sight system', () => {
    const furniture = layerObjects('Collision').filter(object => object.name !== 'Wall');
    expect(furniture.length).toBeGreaterThan(0);
    for (const piece of furniture) {
      const flag = piece.properties?.find(property => property.name === 'blocksVision')?.value;
      expect({ name: piece.name, flag: typeof flag }).toEqual({
        name: piece.name,
        flag: 'boolean',
      });
    }
  });

  it('places all 14 Skeld vents with unique names', () => {
    const vents = layerObjects('Objects').filter(object => object.type === 'Vent');
    expect(vents).toHaveLength(14);
    const names = new Set(vents.map(v => v.name));
    expect(names.size).toBe(14);
  });
});
