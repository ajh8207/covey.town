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
});
