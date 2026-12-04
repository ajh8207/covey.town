// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import fs from 'fs';
import path from 'path';
import { visibilityPolygon } from './VisibilityPolygon';
import { MapSpot } from './VisionFog';
import WallMap, { TiledWallObject, isInsidePolygon, signedArea } from './WallMap';

const HALF = 760;

/** A rectangle's corners, wound one way (clockwise on screen) */
function rect(x0: number, y0: number, x1: number, y1: number): MapSpot[] {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/** The same corners wound the other way */
function reversed(points: MapSpot[]): MapSpot[] {
  return [...points].reverse();
}

/** How many edges near a spot are horizontal at the given height */
function edgesAt(map: WallMap, from: MapSpot, y: number): number {
  return map.segmentsNear(from, HALF).filter(s => s.ay === y && s.by === y).length;
}

describe('Wall faces are lit for a player who sees them from the front', () => {
  const face = rect(0, 0, 100, 50);

  describe('which edges block sight', () => {
    it('Drops the edge facing a viewer in front, and keeps the three others', () => {
      const map = new WallMap([face], 256, new Set([0]));
      const south = { x: 50, y: 200 };
      expect(map.segmentsNear(south, HALF)).toHaveLength(3);
      expect(edgesAt(map, south, 50)).toBe(0);
      expect(edgesAt(map, south, 0)).toBe(1);
    });

    it('Drops the other edge for a viewer on the other side', () => {
      const map = new WallMap([face], 256, new Set([0]));
      const north = { x: 50, y: -200 };
      expect(map.segmentsNear(north, HALF)).toHaveLength(3);
      expect(edgesAt(map, north, 0)).toBe(0);
      expect(edgesAt(map, north, 50)).toBe(1);
    });

    it('Gives the same edges whichever way the outline is wound', () => {
      const forward = new WallMap([face], 256, new Set([0]));
      const backward = new WallMap([reversed(face)], 256, new Set([0]));
      const spots = [
        { x: 50, y: 200 },
        { x: 50, y: -200 },
        { x: -300, y: 25 },
        { x: 400, y: 25 },
      ];
      spots.forEach(spot => {
        expect(forward.segmentsNear(spot, HALF)).toHaveLength(3);
        expect(backward.segmentsNear(spot, HALF)).toHaveLength(3);
      });
    });

    it('Keeps every edge of a wall that is not a face', () => {
      const map = new WallMap([face]);
      expect(map.segmentsNear({ x: 50, y: 200 }, HALF)).toHaveLength(4);
    });

    it('Works for a bent strip: only the edges facing into the corner are dropped', () => {
      const bent: MapSpot[] = [
        { x: 0, y: 0 },
        { x: 300, y: 0 },
        { x: 300, y: 100 },
        { x: 100, y: 100 },
        { x: 100, y: 300 },
        { x: 0, y: 300 },
      ];
      [bent, reversed(bent)].forEach(outline => {
        const map = new WallMap([outline], 256, new Set([0]));
        const kept = map.segmentsNear({ x: 200, y: 200 }, HALF);
        // the two edges that look into the corner are dropped, the four others stay
        expect(kept).toHaveLength(4);
        expect(kept.some(s => s.ay === 100 && s.by === 100)).toBe(false);
        expect(kept.some(s => s.ax === 100 && s.bx === 100)).toBe(false);
      });
    });
  });

  describe('what a viewer sees', () => {
    // a wall top (60 tall) with its face (130 tall) in front of it, like the ship's walls
    const top = rect(0, 0, 600, 60);
    const wallFace = rect(0, 60, 600, 190);
    const viewer = { x: 300, y: 500 };
    const visibleFrom = (map: WallMap, from: MapSpot, point: MapSpot) =>
      isInsidePolygon(point, visibilityPolygon(from, map.segmentsNear(from, HALF), HALF));

    it('Leaves the face in the dark when it blocks sight like any wall', () => {
      const map = new WallMap([top, wallFace]);
      expect(visibleFrom(map, viewer, { x: 300, y: 120 })).toBe(false);
    });

    it('Lights the face, and still hides the wall top and what is behind it', () => {
      const map = new WallMap([top, wallFace], 256, new Set([1]));
      expect(visibleFrom(map, viewer, { x: 300, y: 120 })).toBe(true);
      expect(visibleFrom(map, viewer, { x: 40, y: 185 })).toBe(true);
      expect(visibleFrom(map, viewer, { x: 300, y: 30 })).toBe(false);
      expect(visibleFrom(map, viewer, { x: 300, y: -200 })).toBe(false);
    });

    it('Lights a face that has no wall top behind it, and shows nothing past it', () => {
      const map = new WallMap([wallFace], 256, new Set([0]));
      expect(visibleFrom(map, viewer, { x: 300, y: 120 })).toBe(true);
      expect(visibleFrom(map, viewer, { x: 300, y: 20 })).toBe(false);
    });

    it('Lights a face for a viewer behind it too, and still shows nothing past it', () => {
      const map = new WallMap([wallFace], 256, new Set([0]));
      const behind = { x: 300, y: -300 };
      expect(visibleFrom(map, behind, { x: 300, y: 100 })).toBe(true);
      expect(visibleFrom(map, behind, { x: 300, y: 400 })).toBe(false);
    });
  });
});

describe('signedArea', () => {
  it('has opposite signs for the two windings, and twice the area as its size', () => {
    const square = rect(0, 0, 10, 10);
    expect(Math.abs(signedArea(square))).toBe(200);
    expect(Math.sign(signedArea(square))).toBe(-Math.sign(signedArea(reversed(square))));
  });
});

describe('The ship (skeld.json): the wall faces in the upper hall', () => {
  const mapFile = path.join(__dirname, '../../../../public/assets/maps/skeld.json');
  const map = JSON.parse(fs.readFileSync(mapFile, 'utf8')) as {
    layers: Array<{ name: string; objects?: TiledWallObject[] }>;
  };
  const collision = map.layers.find(layer => layer.name === 'Collision')?.objects ?? [];
  const walls = WallMap.fromTiledObjects(collision);
  const viewer = { x: 3360, y: 1900 };
  const visible = visibilityPolygon(viewer, walls.segmentsNear(viewer, HALF), HALF);

  it('Shows a player in the hallway the wall face in front of them (it holds the panels)', () => {
    // the face of the hallway's wall is 1665 to 1793 tall at this spot
    expect(isInsidePolygon({ x: 3360, y: 1730 }, visible)).toBe(true);
    expect(isInsidePolygon({ x: 3000, y: 1700 }, visible)).toBe(true);
  });

  it('Still shows nothing above the wall top, which is beyond the face', () => {
    expect(isInsidePolygon({ x: 3360, y: 1500 }, visible)).toBe(false);
    expect(isInsidePolygon({ x: 3360, y: 1630 }, visible)).toBe(false);
  });

  it('Still shows the floor the player can see', () => {
    expect(isInsidePolygon({ x: 3360, y: 2000 }, visible)).toBe(true);
  });
});
