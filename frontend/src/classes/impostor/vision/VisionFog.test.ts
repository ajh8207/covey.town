// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  CREWMATE_VISION_RADIUS_PX,
  FOG_HALF_SIZE_PX,
  FOG_OUTSIDE_ALPHA,
  FogViewer,
  IMPOSTOR_VISION_RADIUS_PX,
  SERVER_SEND_RADIUS_FACTOR,
  VISION_EDGE_PX,
  circleSight,
  edgeProgressAt,
  fogAlphaAt,
  fogTextureKeyOf,
  intersectedSight,
  sightAlphaAt,
  sightRadiiFor,
  sightTextureKeyOf,
} from './VisionFog';

/** The ship view is 600 base pixels tall at camera zoom 0.4: 1500 map pixels */
const VIEW_HEIGHT_MAP_PX = 600 / 0.4;

const livingCrewmate: FogViewer = {
  status: 'IN_PROGRESS',
  isMeetingActive: false,
  isGhost: false,
  myRole: 'Crewmate',
};

const radii = { clearPx: 500, edgePx: 600 };

describe('VisionFog (EX-13)', () => {
  describe('sightRadiiFor', () => {
    it('Gives a living Crewmate in play the Crewmate radius and a soft edge beyond it', () => {
      expect(sightRadiiFor(livingCrewmate)).toEqual({
        clearPx: CREWMATE_VISION_RADIUS_PX,
        edgePx: CREWMATE_VISION_RADIUS_PX + VISION_EDGE_PX,
      });
    });
    it('Gives a living Impostor the wider Impostor radius', () => {
      const impostorRadii = sightRadiiFor({ ...livingCrewmate, myRole: 'Impostor' });
      expect(impostorRadii?.clearPx).toBe(IMPOSTOR_VISION_RADIUS_PX);
      expect(IMPOSTOR_VISION_RADIUS_PX).toBeGreaterThan(CREWMATE_VISION_RADIUS_PX);
    });
    it('Limits nothing for a ghost, a meeting, a spectator, or outside a running match', () => {
      expect(sightRadiiFor({ ...livingCrewmate, isGhost: true })).toBeUndefined();
      expect(sightRadiiFor({ ...livingCrewmate, isMeetingActive: true })).toBeUndefined();
      expect(sightRadiiFor({ ...livingCrewmate, myRole: undefined })).toBeUndefined();
      expect(sightRadiiFor({ ...livingCrewmate, status: 'WAITING_TO_START' })).toBeUndefined();
      expect(sightRadiiFor({ ...livingCrewmate, status: 'OVER' })).toBeUndefined();
      expect(sightRadiiFor({ ...livingCrewmate, status: undefined })).toBeUndefined();
    });
  });

  describe('The soft edge', () => {
    it('Runs from 0 at the clear circle to 1 at the edge circle, smoothly and steadily', () => {
      expect(edgeProgressAt(0, radii)).toBe(0);
      expect(edgeProgressAt(500, radii)).toBe(0);
      expect(edgeProgressAt(550, radii)).toBeCloseTo(0.5);
      expect(edgeProgressAt(600, radii)).toBe(1);
      expect(edgeProgressAt(5000, radii)).toBe(1);
      let previous = 0;
      for (let distance = 500; distance <= 600; distance += 5) {
        const progress = edgeProgressAt(distance, radii);
        expect(progress).toBeGreaterThanOrEqual(previous);
        previous = progress;
      }
      // Eased at both ends: the first and last steps are smaller than the middle one
      const step = (from: number) => edgeProgressAt(from + 5, radii) - edgeProgressAt(from, radii);
      expect(step(500)).toBeLessThan(step(548));
      expect(step(595)).toBeLessThan(step(548));
    });
    it('Tints the ship translucently outside the sight, never black', () => {
      expect(fogAlphaAt(400, radii)).toBe(0);
      expect(fogAlphaAt(5000, radii)).toBe(FOG_OUTSIDE_ALPHA);
      expect(FOG_OUTSIDE_ALPHA).toBeGreaterThanOrEqual(0.5);
      expect(FOG_OUTSIDE_ALPHA).toBeLessThanOrEqual(0.7);
    });
    it('Fades other players out exactly as the fog darkens', () => {
      expect(sightAlphaAt(400, radii)).toBe(1);
      expect(sightAlphaAt(550, radii)).toBeCloseTo(0.5);
      expect(sightAlphaAt(600, radii)).toBe(0);
      expect(sightAlphaAt(5000, radii)).toBe(0);
      for (let distance = 480; distance <= 620; distance += 10) {
        expect(sightAlphaAt(distance, radii)).toBeCloseTo(
          1 - fogAlphaAt(distance, radii) / FOG_OUTSIDE_ALPHA,
        );
      }
    });
  });

  describe('Sight shapes', () => {
    it('Sees around the viewer as the soft circle does', () => {
      const sight = circleSight({ x: 1000, y: 1000 }, radii);
      expect(sight({ x: 1300, y: 1400 })).toBe(1);
      expect(sight({ x: 1000, y: 1550 })).toBeCloseTo(0.5);
      expect(sight({ x: 1600, y: 1000 })).toBe(0);
    });
    it('Intersects shapes: a point is seen only as much as the most limiting shape allows', () => {
      const circle = circleSight({ x: 0, y: 0 }, radii);
      const leftHalfOnly = (point: { x: number; y: number }) => (point.x < 0 ? 1 : 0);
      const sight = intersectedSight(circle, leftHalfOnly);
      expect(sight({ x: -100, y: 0 })).toBe(1);
      expect(sight({ x: 100, y: 0 })).toBe(0);
      expect(sight({ x: -550, y: 0 })).toBeCloseTo(0.5);
      expect(intersectedSight()({ x: 9000, y: 9000 })).toBe(1);
    });
  });

  describe('Nobody pops in or out', () => {
    it('Starts receiving a player only far beyond where they are drawn', () => {
      for (const radius of [CREWMATE_VISION_RADIUS_PX, IMPOSTOR_VISION_RADIUS_PX]) {
        const edge = { clearPx: radius, edgePx: radius + VISION_EDGE_PX };
        const sendRadius = radius * SERVER_SEND_RADIUS_FACTOR;
        expect(sendRadius).toBeGreaterThan(edge.edgePx);
        // A player who arrives at the send radius is drawn fully faded, and stays so until the
        // edge: they fade in, never appear
        expect(sightAlphaAt(sendRadius, edge)).toBe(0);
        expect(sightAlphaAt(edge.edgePx, edge)).toBe(0);
      }
    });
  });

  it('Keeps the whole soft edge on screen and the fog wider than any normal view', () => {
    expect(IMPOSTOR_VISION_RADIUS_PX + VISION_EDGE_PX).toBeLessThanOrEqual(VIEW_HEIGHT_MAP_PX / 2);
    // A 32:9 window shows 1500 * 32 / 9 map pixels across; the camera may stop at the map edge
    expect(FOG_HALF_SIZE_PX).toBeGreaterThanOrEqual((VIEW_HEIGHT_MAP_PX * 32) / 9 / 2);
  });

  it('Names one texture per pair of circles, different for the fog and the mask', () => {
    const other = { clearPx: 650, edgePx: 750 };
    expect(fogTextureKeyOf(radii)).not.toBe(fogTextureKeyOf(other));
    expect(sightTextureKeyOf(radii)).not.toBe(sightTextureKeyOf(other));
    expect(fogTextureKeyOf(radii)).not.toBe(sightTextureKeyOf(radii));
  });
});
