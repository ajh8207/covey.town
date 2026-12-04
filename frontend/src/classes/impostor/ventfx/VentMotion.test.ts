// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import fs from 'fs';
import path from 'path';
import {
  VENT_JUMP_MS,
  VENT_LID_CLOSE_AT_MS,
  VENT_LIP_BELOW_PX,
  ventPuffAtMs,
  VENT_TRAVEL_MS,
  isVentTrip,
  standsOnVent,
  ventEnterPose,
  ventExitPose,
  VENT_ART_WIDTH_PX,
  VENT_OUTLINE_MARGIN_PX,
  ventArtAnchor,
  ventForNumber,
  ventInDirection,
  ventOutlineOrigin,
  VENT_ARROW_BOB_HALF_MS,
  VENT_ARROW_BOB_PX,
  VENT_ARROW_STAGGER_MS,
  ventArrowMotion,
} from './VentMotion';

const FIGURE_PX = 154;
const STEPS = Array.from({ length: 101 }, (_, i) => i / 100);

describe('VentMotion', () => {
  describe('timing', () => {
    it('keeps every vent animation short, so it never slows play', () => {
      expect(VENT_JUMP_MS).toBeLessThanOrEqual(500);
      expect(VENT_TRAVEL_MS).toBeLessThanOrEqual(500);
      expect(VENT_LID_CLOSE_AT_MS).toBeLessThanOrEqual(500);
    });

    it('shuts the lid only after the figure is through, and puffs while it is open', () => {
      expect(VENT_LID_CLOSE_AT_MS).toBeGreaterThan(VENT_JUMP_MS);
      expect(ventPuffAtMs.enter).toBeLessThan(VENT_LID_CLOSE_AT_MS);
      expect(ventPuffAtMs.exit).toBeLessThan(VENT_LID_CLOSE_AT_MS);
    });
  });

  describe('ventEnterPose', () => {
    it('starts as the player stands and ends fully below the lip, inside the hole', () => {
      expect(ventEnterPose(0, FIGURE_PX)).toEqual({
        sink: 0,
        lift: 0,
        scaleX: 1,
        scaleY: 1,
        toHole: 0,
      });
      const end = ventEnterPose(1, FIGURE_PX);
      expect(end.toHole).toBe(1);
      expect(end.sink).toBeGreaterThan(FIGURE_PX + VENT_LIP_BELOW_PX);
    });

    it('never sinks back up, and only lifts off the floor during the hop', () => {
      let lastSink = 0;
      STEPS.forEach(step => {
        const pose = ventEnterPose(step, FIGURE_PX);
        expect(pose.sink).toBeGreaterThanOrEqual(lastSink);
        expect(pose.lift).toBeGreaterThanOrEqual(0);
        expect(pose.sink > 0 && pose.lift > 0).toBe(false);
        lastSink = pose.sink;
      });
    });

    it('squashes before the hop and stretches during it', () => {
      expect(ventEnterPose(0.22, FIGURE_PX).scaleY).toBeLessThan(1);
      expect(ventEnterPose(0.5, FIGURE_PX).scaleY).toBeGreaterThan(1);
    });

    it('holds outside 0 to 1', () => {
      expect(ventEnterPose(-1, FIGURE_PX)).toEqual(ventEnterPose(0, FIGURE_PX));
      expect(ventEnterPose(2, FIGURE_PX)).toEqual(ventEnterPose(1, FIGURE_PX));
    });
  });

  describe('ventExitPose', () => {
    it('starts hidden in the hole and ends standing as the player, unsquashed', () => {
      const start = ventExitPose(0, FIGURE_PX);
      expect(start.toHole).toBe(1);
      expect(start.sink).toBeGreaterThan(FIGURE_PX + VENT_LIP_BELOW_PX);
      const end = ventExitPose(1, FIGURE_PX);
      expect(end.sink).toBe(0);
      expect(end.lift).toBe(0);
      expect(end.toHole).toBe(0);
      expect(end.scaleX).toBeCloseTo(1);
      expect(end.scaleY).toBeCloseTo(1);
    });

    it('only rises out of the hole, never back in', () => {
      let lastSink = Infinity;
      STEPS.forEach(step => {
        const pose = ventExitPose(step, FIGURE_PX);
        expect(pose.sink).toBeLessThanOrEqual(lastSink);
        lastSink = pose.sink;
      });
    });

    it('lands with a squash', () => {
      expect(ventExitPose(0.875, FIGURE_PX).scaleY).toBeLessThan(1);
    });
  });

  describe('ventForNumber', () => {
    const targets = ['a', 'b'];

    it('counts from 1', () => {
      expect(ventForNumber(targets, 1)).toBe('a');
      expect(ventForNumber(targets, 2)).toBe('b');
    });

    it('picks nothing for a number with no arrow', () => {
      expect(ventForNumber(targets, 0)).toBeUndefined();
      expect(ventForNumber(targets, 3)).toBeUndefined();
      expect(ventForNumber(targets, 1.5)).toBeUndefined();
    });
  });

  describe('ventInDirection', () => {
    const from = { x: 0, y: 0 };
    const right = { x: 100, y: 10 };
    const up = { x: -10, y: -100 };
    const downLeft = { x: -100, y: 100 };

    it('picks the vent that the key points at', () => {
      expect(ventInDirection(from, [right, up, downLeft], 1, 0)).toBe(right);
      expect(ventInDirection(from, [right, up, downLeft], 0, -1)).toBe(up);
    });

    it('accepts a vent up to 60 degrees off the key, and none further', () => {
      expect(ventInDirection(from, [downLeft], 0, 1)).toBe(downLeft);
      expect(ventInDirection(from, [right, up], -1, 0)).toBeUndefined();
    });

    it('picks nothing for no direction or a vent on the same spot', () => {
      expect(ventInDirection(from, [right], 0, 0)).toBeUndefined();
      expect(ventInDirection(from, [from], 1, 0)).toBeUndefined();
    });
  });

  describe('isVentTrip', () => {
    it('is a trip only from inside a vent to another spot', () => {
      expect(isVentTrip(true, { x: 0, y: 0 }, { x: 500, y: 0 })).toBe(true);
      expect(isVentTrip(true, { x: 0, y: 0 }, { x: 2, y: 2 })).toBe(false);
      expect(isVentTrip(false, { x: 0, y: 0 }, { x: 500, y: 0 })).toBe(false);
    });
  });

  describe('standsOnVent', () => {
    it('is true on a vent and false a step away', () => {
      const vents = [{ x: 100, y: 100 }];
      expect(standsOnVent({ x: 104, y: 100 }, vents)).toBe(true);
      expect(standsOnVent({ x: 140, y: 100 }, vents)).toBe(false);
    });
  });

  describe('ventOutlineOrigin', () => {
    // The shipped outline images (vent_outline.png, vent_outline_open.png): the 100 x 83.5 map px
    // vent art plus a 40 px margin all round, one image pixel per map pixel.
    const outlineWidth = 180;
    const outlineHeight = 164;

    it('puts the vent spot inside the outline image, on the art', () => {
      const origin = ventOutlineOrigin(outlineWidth, outlineHeight);
      const spotX = origin.x * outlineWidth;
      const spotY = origin.y * outlineHeight;
      expect(spotX - VENT_OUTLINE_MARGIN_PX).toBeCloseTo(VENT_ART_WIDTH_PX * ventArtAnchor.x, 5);
      expect(spotY).toBeGreaterThan(VENT_OUTLINE_MARGIN_PX);
      expect(spotY).toBeLessThan(outlineHeight - VENT_OUTLINE_MARGIN_PX);
    });

    it('centres the outline across the vent and a little below the middle of it', () => {
      const origin = ventOutlineOrigin(outlineWidth, outlineHeight);
      expect(origin.x).toBeCloseTo(0.5, 5);
      expect(origin.y).toBeCloseTo(0.6244, 3);
    });

    it.each(['vent_outline.png', 'vent_outline_open.png'])(
      '%s really is the size the placement numbers assume',
      file => {
        const png = fs.readFileSync(
          path.join(__dirname, '../../../../public/assets/ui/vents', file),
        );
        // A PNG's width and height are the first two numbers after its 16 byte signature and tag.
        expect(png.readUInt32BE(16)).toBe(outlineWidth);
        expect(png.readUInt32BE(20)).toBe(outlineHeight);
      },
    );
  });

  describe('ventArrowMotion', () => {
    const vent = { x: 100, y: 100 };

    it('points from the vent to its target and slides that way by the bob distance', () => {
      const right = ventArrowMotion(vent, { x: 400, y: 100 }, 0);
      expect(right.angle).toBeCloseTo(0);
      expect(right.slideX).toBeCloseTo(VENT_ARROW_BOB_PX);
      expect(right.slideY).toBeCloseTo(0);
      const up = ventArrowMotion(vent, { x: 100, y: -200 }, 0);
      expect(up.slideX).toBeCloseTo(0);
      expect(up.slideY).toBeCloseTo(-VENT_ARROW_BOB_PX);
      const diagonal = ventArrowMotion(vent, { x: 0, y: 200 }, 0);
      expect(Math.hypot(diagonal.slideX, diagonal.slideY)).toBeCloseTo(VENT_ARROW_BOB_PX);
      expect(diagonal.slideX).toBeLessThan(0);
      expect(diagonal.slideY).toBeGreaterThan(0);
    });

    it('starts each next arrow a little later, and never before 0', () => {
      const target = { x: 300, y: 300 };
      expect(ventArrowMotion(vent, target, 0).delayMs).toBe(0);
      expect(ventArrowMotion(vent, target, 2).delayMs).toBe(2 * VENT_ARROW_STAGGER_MS);
      expect(ventArrowMotion(vent, target, -1).delayMs).toBe(0);
    });

    it('keeps the slide small and gentle: under 12 px, one cycle about a second', () => {
      expect(VENT_ARROW_BOB_PX).toBeGreaterThanOrEqual(6);
      expect(VENT_ARROW_BOB_PX).toBeLessThanOrEqual(12);
      expect(VENT_ARROW_BOB_HALF_MS * 2).toBeGreaterThanOrEqual(800);
      expect(VENT_ARROW_BOB_HALF_MS * 2).toBeLessThanOrEqual(1000);
    });
  });
});
