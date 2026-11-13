// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import fs from 'fs';
import path from 'path';
import { ghostFits, ghostPosition, MapPoint, ShipInterior } from './ShipInterior';

/** A rectangle as a polygon. */
const box = (x: number, y: number, width: number, height: number): MapPoint[] => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
];

/** A hull: a 64 px wall ring around a room from (320, 320) to (960, 960), on a 1280 px map. */
const HULL_RING = [box(256, 256, 768, 64), box(256, 960, 768, 64), box(256, 256, 64, 768)].concat([
  box(960, 256, 64, 768),
]);
const HULL_ROOM = box(320, 320, 640, 640);

describe('ShipInterior', () => {
  const interior = new ShipInterior([HULL_ROOM, ...HULL_RING], 1280, 1280);

  it('holds the rooms and walls, and none of the space around them', () => {
    expect(interior.contains({ x: 640, y: 640 }, 0)).toBe(true);
    expect(interior.contains({ x: 280, y: 640 }, 0)).toBe(true);
    expect(interior.contains({ x: 100, y: 640 }, 0)).toBe(false);
    expect(interior.contains({ x: 1200, y: 1200 }, 0)).toBe(false);
  });

  it('trims cells off the outer line, the same on every side', () => {
    expect(interior.contains({ x: 270, y: 640 }, 1)).toBe(false);
    expect(interior.contains({ x: 300, y: 640 }, 1)).toBe(true);
    // The right and bottom, where the hull's outer line lies on a cell boundary.
    expect(interior.contains({ x: 1010, y: 640 }, 1)).toBe(false);
    expect(interior.contains({ x: 980, y: 640 }, 1)).toBe(true);
    expect(interior.contains({ x: 640, y: 1010 }, 1)).toBe(false);
    expect(interior.contains({ x: 640, y: 980 }, 1)).toBe(true);
  });

  it('trims the whole outer wall by default, so the centre stops at its inner face', () => {
    expect(interior.contains({ x: 300, y: 640 })).toBe(false);
    expect(interior.contains({ x: 330, y: 640 })).toBe(true);
    expect(interior.contains({ x: 980, y: 640 })).toBe(false);
    expect(interior.contains({ x: 950, y: 640 })).toBe(true);
  });

  it('counts an empty pocket inside the hull as inside the outer line', () => {
    // The ring with no room drawn in it: the middle is a pocket that space cannot reach.
    expect(new ShipInterior(HULL_RING, 1280, 1280).contains({ x: 640, y: 640 })).toBe(true);
  });

  it('lets space in through a gap in the hull', () => {
    const open = [box(256, 256, 768, 64), box(256, 960, 768, 64), box(256, 256, 64, 768)];
    expect(new ShipInterior(open, 1280, 1280).contains({ x: 640, y: 640 })).toBe(false);
  });

  it('closes a thin wall that misses every cell centre', () => {
    const thin = [
      box(256, 256, 768, 4),
      box(256, 1020, 768, 4),
      box(256, 256, 4, 768),
      box(1020, 256, 4, 768),
    ];
    expect(new ShipInterior(thin, 1280, 1280).contains({ x: 640, y: 640 })).toBe(true);
  });

  it('holds nothing when there is no ship, and nothing off the map', () => {
    const empty = new ShipInterior([], 640, 640);
    expect(empty.contains({ x: 320, y: 320 }, 0)).toBe(false);
    expect(interior.contains({ x: -10, y: 320 }, 0)).toBe(false);
    expect(interior.contains({ x: 320, y: 9999 }, 0)).toBe(false);
  });
});

describe('ghostFits and ghostPosition', () => {
  const interior = new ShipInterior([HULL_ROOM, ...HULL_RING], 1280, 1280);

  it('lets a ghost move anywhere inside', () => {
    expect(ghostPosition({ x: 640, y: 640 }, { x: 650, y: 630 }, interior)).toEqual({
      x: 650,
      y: 630,
    });
  });

  it('slides a ghost along the hull when only one direction goes out', () => {
    expect(ghostPosition({ x: 330, y: 640 }, { x: 290, y: 650 }, interior)).toEqual({
      x: 330,
      y: 650,
    });
    expect(ghostPosition({ x: 640, y: 950 }, { x: 650, y: 990 }, interior)).toEqual({
      x: 650,
      y: 950,
    });
  });

  it('keeps a ghost where it was when every way goes out', () => {
    expect(ghostPosition({ x: 330, y: 330 }, { x: 290, y: 290 }, interior)).toEqual({
      x: 330,
      y: 330,
    });
  });

  it('keeps a tall ghost lower at the top, so its head stays inside the hull', () => {
    // The outer line is y 256; a head 100 px above the centre needs the centre at 356 or more.
    const tall = { abovePx: 100, belowPx: 0, sidePx: 0 };
    expect(ghostFits({ x: 640, y: 330 }, interior)).toBe(true);
    expect(ghostFits({ x: 640, y: 330 }, interior, tall)).toBe(false);
    expect(ghostFits({ x: 640, y: 370 }, interior, tall)).toBe(true);
    expect(ghostPosition({ x: 640, y: 380 }, { x: 640, y: 340 }, interior, tall)).toEqual({
      x: 640,
      y: 380,
    });
    // At the bottom the head is further in, so it changes nothing there.
    expect(ghostFits({ x: 640, y: 950 }, interior, tall)).toBe(true);
  });

  it('keeps a ghost sides and feet on the floor, which ends at x 320 and y 960', () => {
    const wide = { abovePx: 0, belowPx: 0, sidePx: 36 };
    expect(ghostFits({ x: 350, y: 640 }, interior, wide)).toBe(false);
    expect(ghostFits({ x: 360, y: 640 }, interior, wide)).toBe(true);
    expect(ghostFits({ x: 930, y: 640 }, interior, wide)).toBe(false);
    const footed = { abovePx: 0, belowPx: 39, sidePx: 0 };
    expect(ghostFits({ x: 640, y: 930 }, interior, footed)).toBe(false);
    expect(ghostFits({ x: 640, y: 915 }, interior, footed)).toBe(true);
  });
});

describe('ShipInterior on the real ship map', () => {
  type MapObject = {
    type?: string;
    x: number;
    y: number;
    polygon?: Array<{ x: number; y: number }>;
  };
  const mapFile = path.join(__dirname, '../../../../public/assets/maps/skeld.json');
  const map = JSON.parse(fs.readFileSync(mapFile, 'utf8')) as {
    width: number;
    height: number;
    tilewidth: number;
    tileheight: number;
    layers: Array<{ name: string; objects?: MapObject[] }>;
  };
  const shapes = map.layers
    .flatMap(layer =>
      (layer.objects ?? []).filter(
        object => layer.name === 'Collision' || object.type === 'ShipRoom',
      ),
    )
    .filter(object => (object.polygon?.length ?? 0) >= 3)
    .map(object =>
      (object.polygon ?? []).map(point => ({ x: object.x + point.x, y: object.y + point.y })),
    );
  const interior = new ShipInterior(shapes, map.width * map.tilewidth, map.height * map.tileheight);

  it('holds every room and hallway, and the space around the ship is outside', () => {
    expect(interior.contains({ x: 5100, y: 1800 })).toBe(true); // Cafeteria
    expect(interior.contains({ x: 4700, y: 600 })).toBe(true); // Lobby
    expect(interior.contains({ x: 1500, y: 3000 })).toBe(true); // Reactor
    expect(interior.contains({ x: 8300, y: 2900 })).toBe(true); // Navigation
    expect(interior.contains({ x: 200, y: 200 }, 0)).toBe(false);
    expect(interior.contains({ x: 9700, y: 7100 }, 0)).toBe(false);
    expect(interior.contains({ x: 3000, y: 300 }, 0)).toBe(false); // space beside the Lobby
  });

  it('stops a ghost drifting up out of the Lobby with its head at the hull (y 32)', () => {
    const headAbovePx = 138;
    const reach = { abovePx: headAbovePx, belowPx: 39, sidePx: 36 };
    let ghost = { x: 4700, y: 600 };
    for (let step = 0; step < 300; step += 1) {
      ghost = ghostPosition(ghost, { x: ghost.x, y: ghost.y - 4 }, interior, reach);
    }
    expect(ghost.y - headAbovePx).toBeGreaterThanOrEqual(32);
    expect(ghost.y - headAbovePx).toBeLessThan(32 + 32);
  });
});
