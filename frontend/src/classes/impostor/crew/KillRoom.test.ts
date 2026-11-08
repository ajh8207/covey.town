// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import fs from 'fs';
import path from 'path';
import { FLOOR_ROOMS, RoomOutline, TiledShape, floorRoomOutlines, killRoom } from './KillRoom';

const square = (name: string, x: number, y: number, size: number): RoomOutline => ({
  name,
  points: [
    { x, y },
    { x: x + size, y },
    { x: x + size, y: y + size },
    { x, y: y + size },
  ],
});

/** Every object on the real ship map. */
function shipObjects(): TiledShape[] {
  const file = path.join(__dirname, '../../../../public/assets/maps/skeld.json');
  const map = JSON.parse(fs.readFileSync(file, 'utf8')) as {
    layers: Array<{ objects?: TiledShape[] }>;
  };
  return map.layers.flatMap(layer => layer.objects ?? []);
}

describe('killRoom', () => {
  const rooms = [square('A', 0, 0, 100), square('B', 300, 0, 100)];

  it('Picks the room the spot is in', () => {
    expect(killRoom({ x: 50, y: 50 }, rooms)).toBe('A');
    expect(killRoom({ x: 350, y: 20 }, rooms)).toBe('B');
  });

  it('Picks the nearest room for a spot in a hallway', () => {
    expect(killRoom({ x: 180, y: 50 }, rooms)).toBe('A');
    expect(killRoom({ x: 230, y: 50 }, rooms)).toBe('B');
  });

  it('Measures to the outline, not to the middle of a room', () => {
    const big = square('Big', 0, 0, 1000);
    const small = square('Small', 1300, 400, 50);
    // 200 px from Big's edge, 1100 px from its middle; 100 px from Small's edge.
    expect(killRoom({ x: 1200, y: 420 }, [big, small])).toBe('Small');
    expect(killRoom({ x: 1050, y: 420 }, [big, small])).toBe('Big');
  });

  it('Has no answer without rooms', () => {
    expect(killRoom({ x: 0, y: 0 }, [])).toBeUndefined();
  });
});

describe('the ship map', () => {
  const outlines = floorRoomOutlines(shipObjects());

  it('Has an outline for every room with a floor, and none for the lobby or hallways', () => {
    expect(outlines.map(o => o.name).sort()).toEqual([...FLOOR_ROOMS].sort());
    expect(outlines.some(o => o.name === 'Lobby' || o.name.includes('Hallway'))).toBe(false);
  });

  it('Finds the room for spots inside rooms', () => {
    expect(killRoom({ x: 1500, y: 3000 }, outlines)).toBe('Reactor');
    expect(killRoom({ x: 3600, y: 2800 }, outlines)).toBe('MedBay');
    expect(killRoom({ x: 5000, y: 2000 }, outlines)).toBe('Cafeteria');
  });

  it('Gives a hallway kill the nearest room', () => {
    expect(killRoom({ x: 3000, y: 1900 }, outlines)).toBe('MedBay');
    expect(killRoom({ x: 5150, y: 3300 }, outlines)).toBe('Storage');
  });

  it('Never gives the lobby, even for a spot in it', () => {
    expect(killRoom({ x: 4700, y: 600 }, outlines)).toBe('Cafeteria');
  });
});
