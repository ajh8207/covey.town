import fs from 'fs';
import path from 'path';

import { ShipLayout } from './ShipLayout';

const MAP_PATHS = [
  path.resolve(__dirname, '../../../../frontend/public/assets/maps/skeld.json'),
  path.resolve(process.cwd(), '../frontend/public/assets/maps/skeld.json'),
];

const MAP_PATH = MAP_PATHS.find(candidate => fs.existsSync(candidate));

if (!MAP_PATH) {
  throw new Error('Could not find frontend/public/assets/maps/skeld.json');
}

const skeldMap = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));

describe('ShipLayout.fromMap', () => {
  let layout: ShipLayout;

  beforeAll(() => {
    layout = ShipLayout.fromMap(skeldMap);
  });

  test('parses all five supported object types from Skeld', () => {
    expect(layout.shipRooms.length).toBeGreaterThan(0);
    expect(layout.taskStations.length).toBeGreaterThan(0);
    expect(layout.doors.length).toBeGreaterThan(0);
    expect(layout.meetingSeats.length).toBeGreaterThan(0);
    expect(layout.spawnSeats.length).toBeGreaterThan(0);
  });

  test('preserves object names and IDs', () => {
    const manifolds = layout.getTaskStation('UnlockManifolds');

    expect(manifolds).toBeDefined();
    expect(manifolds?.name).toBe('UnlockManifolds');
    expect(typeof manifolds?.id).toBe('number');

    const lobbyDoor = layout.getDoor('Door');
    expect(lobbyDoor).toBeDefined();
    expect(lobbyDoor?.name).toBe('Door');
    expect(lobbyDoor?.type).toBe('Door');
    expect(typeof lobbyDoor?.id).toBe('number');
  });

  test('converts polygon coordinates to absolute map coordinates', () => {
    const polygonObjects = layout.getAllObjects().filter(object => object.polygon.length > 0);

    expect(polygonObjects.length).toBeGreaterThan(0);

    for (const object of polygonObjects) {
      for (const point of object.polygon) {
        expect(Number.isFinite(point.x)).toBe(true);
        expect(Number.isFinite(point.y)).toBe(true);
      }
    }
  });

  test('preserves MeetingSeats without polygon geometry', () => {
    expect(layout.meetingSeats.length).toBeGreaterThan(0);

    for (const seat of layout.meetingSeats) {
      expect(seat.polygon).toEqual([]);
    }
  });

  test('finds objects by Tiled ID', () => {
    const original = layout.shipRooms[0];

    expect(layout.getObjectById(original.id)).toEqual(original);
  });

  test('ignores unsupported object types', () => {
    const result = ShipLayout.fromMap({
      layers: [
        {
          name: 'Objects',
          type: 'objectgroup',
          objects: [
            {
              id: 1,
              name: 'Unsupported',
              type: 'UnknownType',
              x: 100,
              y: 100,
            },
          ],
        },
      ],
    });

    expect(result.getAllObjects()).toHaveLength(0);
  });

  test('throws when the Objects layer is missing', () => {
    expect(() => ShipLayout.fromMap({ layers: [] })).toThrow('Objects layer not found');
  });

  test('accounts for object rotation when converting polygon vertices', () => {
    const result = ShipLayout.fromMap({
      layers: [
        {
          name: 'Objects',
          type: 'objectgroup',
          objects: [
            {
              id: 1,
              name: 'RotatedRoom',
              type: 'ShipRoom',
              x: 100,
              y: 200,
              rotation: 90,
              polygon: [{ x: 10, y: 0 }],
            },
          ],
        },
      ],
    });

    expect(result.shipRooms[0].polygon).toHaveLength(1);
    const [point] = result.shipRooms[0].polygon;
    expect(point.x).toBeCloseTo(100);
    expect(point.y).toBeCloseTo(210);
  });
  test('converts object-relative polygon coordinates without rotation', () => {
    const result = ShipLayout.fromMap({
      layers: [
        {
          name: 'Objects',
          type: 'objectgroup',
          objects: [
            {
              id: 1,
              name: 'TestRoom',
              type: 'ShipRoom',
              x: 100,
              y: 200,
              polygon: [
                { x: 10, y: 20 },
                { x: 30, y: 40 },
              ],
            },
          ],
        },
      ],
    });

    expect(result.shipRooms[0].polygon).toEqual([
      { x: 110, y: 220 },
      { x: 130, y: 240 },
    ]);
  });
  test('parses Objects layers nested inside group layers', () => {
    const map = {
      layers: [
        {
          type: 'group',
          name: 'ShipGroup',
          layers: [
            {
              type: 'objectgroup',
              name: 'Objects',
              objects: [
                {
                  id: 101,
                  name: 'NestedUnlockManifolds',
                  type: 'TaskStation',
                  x: 100,
                  y: 200,
                },
              ],
            },
          ],
        },
      ],
    };

    const nestedLayout = ShipLayout.fromMap(map);

    expect(nestedLayout.taskStations).toHaveLength(1);
    expect(nestedLayout.getTaskStation('NestedUnlockManifolds')).toMatchObject({
      id: 101,
      name: 'NestedUnlockManifolds',
      type: 'TaskStation',
      x: 100,
      y: 200,
    });
  });

  test('merges objects from multiple Objects layers', () => {
    const map = {
      layers: [
        {
          type: 'objectgroup',
          name: 'Objects',
          objects: [
            {
              id: 201,
              name: 'Cafeteria',
              type: 'ShipRoom',
              x: 100,
              y: 200,
            },
          ],
        },
        {
          type: 'objectgroup',
          name: 'Objects',
          objects: [
            {
              id: 202,
              name: 'UnlockManifolds',
              type: 'TaskStation',
              x: 300,
              y: 400,
            },
          ],
        },
      ],
    };

    const mergedLayout = ShipLayout.fromMap(map);

    expect(mergedLayout.shipRooms).toHaveLength(1);
    expect(mergedLayout.taskStations).toHaveLength(1);
    expect(mergedLayout.getObjectById(201)?.name).toBe('Cafeteria');
    expect(mergedLayout.getObjectById(202)?.name).toBe('UnlockManifolds');
  });

  test('contains handles a concave polygon', () => {
    const lShape = ShipLayout.fromMap({
      layers: [
        {
          name: 'Objects',
          type: 'objectgroup',
          objects: [
            {
              id: 1,
              name: 'L',
              type: 'ShipRoom',
              x: 0,
              y: 0,
              polygon: [
                { x: 0, y: 0 },
                { x: 100, y: 0 },
                { x: 100, y: 40 },
                { x: 40, y: 40 },
                { x: 40, y: 100 },
                { x: 0, y: 100 },
              ],
            },
          ],
        },
      ],
    }).shipRooms[0];

    expect(ShipLayout.contains(lShape, { x: 20, y: 80 })).toBe(true);
    expect(ShipLayout.contains(lShape, { x: 80, y: 20 })).toBe(true);
    expect(ShipLayout.contains(lShape, { x: 80, y: 80 })).toBe(false);
  });

  test('contains is false for objects without a polygon', () => {
    const seat = layout.meetingSeats[0];

    expect(ShipLayout.contains(seat, { x: seat.x, y: seat.y })).toBe(false);
  });
  test('finds the room containing a point', () => {
    const testLayout = ShipLayout.fromMap({
      layers: [
        {
          type: 'objectgroup',
          name: 'Objects',
          objects: [
            {
              id: 1,
              name: 'Cafeteria',
              type: 'ShipRoom',
              x: 0,
              y: 0,
              width: 100,
              height: 100,
              rotation: 0,
              polygon: [
                { x: 0, y: 0 },
                { x: 100, y: 0 },
                { x: 100, y: 100 },
                { x: 0, y: 100 },
              ],
            },
            {
              id: 2,
              name: 'MedBay',
              type: 'ShipRoom',
              x: 200,
              y: 0,
              width: 100,
              height: 100,
              rotation: 0,
              polygon: [
                { x: 0, y: 0 },
                { x: 100, y: 0 },
                { x: 100, y: 100 },
                { x: 0, y: 100 },
              ],
            },
          ],
        },
      ],
    });

    expect(testLayout.roomAt({ x: 50, y: 50 })?.name).toBe('Cafeteria');
    expect(testLayout.roomAt({ x: 250, y: 50 })?.name).toBe('MedBay');
    expect(testLayout.roomAt({ x: 150, y: 50 })).toBeUndefined();
  });
});
