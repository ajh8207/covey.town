// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import fs from 'fs';
import path from 'path';
import {
  BODY_SAMPLE_OFFSETS,
  lineOfSight,
  shadowQuads,
  visibilityPolygon,
} from './VisibilityPolygon';
import { MapSpot, circleSight, intersectedSight } from './VisionFog';
import WallMap, { TiledWallObject, blocksSight, isInsidePolygon } from './WallMap';

/** An axis-aligned solid wall block, as the map's Collision polygons are */
function block(left: number, top: number, right: number, bottom: number): MapSpot[] {
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

const viewer = { x: 0, y: 0 };
const HALF_SIZE = 1000;

/** The line of sight from the viewer in a room made of these wall blocks */
function sightIn(walls: MapSpot[][], from: MapSpot = viewer) {
  const map = new WallMap(walls);
  const visible = visibilityPolygon(from, map.segmentsNear(from, HALF_SIZE), HALF_SIZE);
  return { visible, seen: lineOfSight(visible) };
}

/** Whether exactly this point (not a body around it) is in view */
function pointSeen(visible: MapSpot[], point: MapSpot): boolean {
  return isInsidePolygon(point, visible);
}

describe('Line of sight (EX-9)', () => {
  describe('A corner: a wall slab ending level with the viewer', () => {
    const { visible, seen } = sightIn([block(100, -1000, 200, 0)]);

    it('Hides what is behind the wall and shows what is past its corner', () => {
      expect(pointSeen(visible, { x: 300, y: -200 })).toBe(false);
      expect(pointSeen(visible, { x: 300, y: 50 })).toBe(true);
      expect(pointSeen(visible, { x: 50, y: -500 })).toBe(true);
    });
    it('Shows only part of a body half behind the corner', () => {
      const half = seen({ x: 300, y: -10 });
      expect(half).toBeGreaterThan(0);
      expect(half).toBeLessThan(1);
      expect(seen({ x: 300, y: -300 })).toBe(0);
      expect(seen({ x: 300, y: 200 })).toBe(1);
    });
  });

  describe('A doorway: a wall with a gap', () => {
    const { visible, seen } = sightIn([block(200, -1000, 240, -50), block(200, 50, 240, 1000)]);

    it('Sees through the doorway and not through the wall either side', () => {
      expect(pointSeen(visible, { x: 500, y: 0 })).toBe(true);
      expect(pointSeen(visible, { x: 500, y: 90 })).toBe(true);
      expect(pointSeen(visible, { x: 500, y: 300 })).toBe(false);
      expect(pointSeen(visible, { x: 500, y: -300 })).toBe(false);
    });
    it('Slides a crewmate in across the doorway, never jumping from hidden to shown', () => {
      const seenAlong = [400, 300, 250, 200, 160, 130, 100, 60, 0].map(y => seen({ x: 600, y }));
      expect(seenAlong[0]).toBe(0);
      expect(seenAlong[seenAlong.length - 1]).toBe(1);
      for (let step = 1; step < seenAlong.length; step += 1) {
        expect(seenAlong[step]).toBeGreaterThanOrEqual(seenAlong[step - 1]);
        // Never more than two of the five body points come into view in one 40 to 60 px step
        expect(seenAlong[step] - seenAlong[step - 1]).toBeLessThanOrEqual(
          2 / BODY_SAMPLE_OFFSETS.length,
        );
      }
      expect(seenAlong.some(each => each > 0 && each < 1)).toBe(true);
    });
  });

  describe('A pillar in the middle of a room', () => {
    const { visible, seen } = sightIn([block(300, -50, 400, 50)]);

    it('Casts a shadow behind it only', () => {
      expect(seen({ x: 700, y: 0 })).toBe(0);
      expect(seen({ x: 200, y: 0 })).toBe(1);
      expect(seen({ x: 700, y: 400 })).toBe(1);
      expect(seen({ x: -700, y: 0 })).toBe(1);
    });
    it('Makes shadow pieces that cover what is hidden and nothing in view', () => {
      const quads = shadowQuads(viewer, visible, HALF_SIZE * 2);
      const inShadow = (point: MapSpot) => quads.some(quad => isInsidePolygon(point, quad));
      expect(inShadow({ x: 700, y: 0 })).toBe(true);
      expect(inShadow({ x: 1500, y: 10 })).toBe(true);
      expect(inShadow({ x: 200, y: 0 })).toBe(false);
      expect(inShadow({ x: 700, y: 400 })).toBe(false);
      expect(inShadow({ x: -500, y: -500 })).toBe(false);
    });
  });

  describe('The visible area', () => {
    it('Is the bounding square when there are no walls', () => {
      const { visible, seen } = sightIn([]);
      expect(seen({ x: 900, y: -900 })).toBe(1);
      for (const corner of visible) {
        expect(Math.max(Math.abs(corner.x), Math.abs(corner.y))).toBeCloseTo(HALF_SIZE);
      }
    });
    it('Lists its corners in angle order around the viewer, all inside the square', () => {
      const { visible } = sightIn([block(300, -50, 400, 50), block(-600, -600, -500, 600)]);
      const angles = visible.map(corner => Math.atan2(corner.y, corner.x));
      for (let index = 1; index < angles.length; index += 1) {
        expect(angles[index]).toBeGreaterThanOrEqual(angles[index - 1]);
      }
      for (const corner of visible) {
        expect(Math.abs(corner.x)).toBeLessThanOrEqual(HALF_SIZE + 1e-6);
        expect(Math.abs(corner.y)).toBeLessThanOrEqual(HALF_SIZE + 1e-6);
      }
    });
    it('Ignores a wall the viewer is inside, so a glitch never blinds them', () => {
      const { seen } = sightIn([block(-50, -50, 50, 50), block(300, -50, 400, 50)], {
        x: 10,
        y: 10,
      });
      expect(seen({ x: -400, y: -400 })).toBe(1);
      expect(seen({ x: 700, y: 10 })).toBe(0);
    });
  });

  it('Sees a point only inside the circle of sight and out of the shadows', () => {
    const { seen } = sightIn([block(300, -50, 400, 50)]);
    const sight = intersectedSight(circleSight(viewer, { clearPx: 500, edgePx: 600 }), seen);
    expect(sight({ x: 200, y: 200 })).toBe(1);
    expect(sight({ x: 450, y: 0 })).toBe(0);
    expect(sight({ x: -800, y: 0 })).toBe(0);
    expect(sight({ x: 0, y: 550 })).toBeCloseTo(0.5);
  });
});

describe('The ship walls (skeld.json)', () => {
  const mapFile = path.join(__dirname, '../../../../public/assets/maps/skeld.json');
  const map = JSON.parse(fs.readFileSync(mapFile, 'utf8')) as {
    layers: Array<{ name: string; objects?: TiledWallObject[] }>;
  };
  const collision = map.layers.find(layer => layer.name === 'Collision')?.objects ?? [];
  const walls = WallMap.fromTiledObjects(collision);

  it('Loads every wall of the Collision layer, and none of its furniture', () => {
    const wallObjects = collision.filter(blocksSight);
    expect(collision).toHaveLength(259);
    expect(walls.wallCount).toBe(wallObjects.length);
    expect(walls.segmentCount).toBe(
      wallObjects.reduce((edges, each) => edges + (each.polygon?.length ?? 0), 0),
    );
    expect(wallObjects.length).toBeGreaterThan(150);
    expect(collision.length - wallObjects.length).toBeGreaterThan(0);
  });

  it('Finds each wall edge once near a spot, and only near ones', () => {
    const spot = { x: 5090, y: 1950 };
    const near = walls.segmentsNear(spot, 760);
    expect(new Set(near).size).toBe(near.length);
    expect(near.length).toBeGreaterThan(0);
    expect(near.length).toBeLessThan(walls.segmentCount / 4);
  });

  it('Lets a player see across the cafeteria meeting table (furniture does not block)', () => {
    const table = collision.find(each => each.name === 'Cafeteria Meeting Table');
    const xs = (table?.polygon ?? []).map(point => (table?.x ?? 0) + (point.x ?? 0));
    const ys = (table?.polygon ?? []).map(point => (table?.y ?? 0) + (point.y ?? 0));
    const middleY = (Math.min(...ys) + Math.max(...ys)) / 2;
    const from = { x: Math.min(...xs) - 60, y: middleY };
    const visible = visibilityPolygon(from, walls.segmentsNear(from, 760), 760);
    expect(isInsidePolygon({ x: Math.max(...xs) + 60, y: middleY }, visible)).toBe(true);
  });
});
