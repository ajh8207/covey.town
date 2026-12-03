// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { MOVEMENT_SPEED } from '../../../../classes/PlayerController';
import {
  ARCADE_DEPTH_BEHIND_PLAYER,
  ARCADE_DEPTH_IN_FRONT_OF_PLAYER,
  ARCADE_FRAME_COUNT,
  ARCADE_FRAME_RATE,
  arcadeOrigin,
  PLAYER_DEPTH,
  PixelRect,
  cabinetDepth,
  cabinetFootprint,
  interactionZone,
  playerBody,
  rectsOverlap,
  startFrame,
} from './ArcadeCabinetLook';

describe('ArcadeCabinetLook', () => {
  it('Puts the anchor pixel (32, 72) of a 64 x 104 frame on the sprite position', () => {
    expect(arcadeOrigin.x).toBe(0.5);
    expect(arcadeOrigin.y).toBeCloseTo(72 / 104);
  });

  it('Plays about 160 ms per frame', () => {
    expect(1000 / ARCADE_FRAME_RATE).toBeCloseTo(160);
  });

  it('Starts the two map cabinets on different frames', () => {
    expect(startFrame('Graveyard Shift')).not.toBe(startFrame('Graveyard Shift 2'));
  });

  it('Always gives a valid frame and the same frame for the same name', () => {
    ['', 'a', 'Graveyard Shift', 'Graveyard Shift 2', 'x'.repeat(500)].forEach(name => {
      const frame = startFrame(name);
      expect(Number.isInteger(frame)).toBe(true);
      expect(frame).toBeGreaterThanOrEqual(0);
      expect(frame).toBeLessThan(ARCADE_FRAME_COUNT);
      expect(startFrame(name)).toBe(frame);
    });
  });

  it('Draws below the player when the player stands in front of the cabinet', () => {
    expect(cabinetDepth(1136 + 60, 1136)).toBe(ARCADE_DEPTH_BEHIND_PLAYER);
    expect(ARCADE_DEPTH_BEHIND_PLAYER).toBeLessThan(PLAYER_DEPTH);
  });

  it('Draws over the player when the player stands behind the cabinet', () => {
    expect(cabinetDepth(1136 - 60, 1136)).toBe(ARCADE_DEPTH_IN_FRONT_OF_PLAYER);
    expect(ARCADE_DEPTH_IN_FRONT_OF_PLAYER).toBeGreaterThan(PLAYER_DEPTH);
  });

  describe('solid footprint', () => {
    const anchorX = 3712;
    const anchorY = 1272;
    const footprint = cabinetFootprint(anchorX, anchorY);
    const zone = interactionZone(anchorX, anchorY);

    /** Sprite position that puts the player's body at the given top-left corner. */
    const spriteFor = (bodyX: number, bodyY: number) => {
      const body = playerBody(0, 0);
      return { x: bodyX - body.x, y: bodyY - body.y };
    };

    it('Has the numbers the design relies on', () => {
      expect(footprint).toEqual({ x: 3688, y: 1200, width: 48, height: 96 });
      expect(zone).toEqual({ x: 3680, y: 1240, width: 64, height: 64 });
      expect(playerBody(100, 200)).toEqual({ x: 84, y: 192, width: 30, height: 40 });
    });

    it('Covers the whole drawn cabinet: columns 7 to 56, top row 0, base around row 96', () => {
      // Frame pixel (px, py) is at anchor + (px - 32, py - 72).
      expect(footprint.x).toBeLessThanOrEqual(anchorX + (7 - 32) + 1);
      expect(footprint.x + footprint.width).toBeGreaterThanOrEqual(anchorX + (57 - 32) - 1);
      expect(footprint.y).toBe(anchorY - 72);
      expect(footprint.y + footprint.height).toBe(anchorY + 24);
    });

    it('Lets a player flush against the front still reach the zone, by 8 px or more', () => {
      for (let bodyX = footprint.x - 29; bodyX <= footprint.x + footprint.width - 1; bodyX += 1) {
        const at = spriteFor(bodyX, footprint.y + footprint.height);
        const body = playerBody(at.x, at.y);
        expect(rectsOverlap(body, footprint)).toBe(false);
        expect(rectsOverlap(body, zone)).toBe(true);
        expect(zone.y + zone.height - body.y).toBeGreaterThanOrEqual(8);
      }
    });

    it('Lets a player flush against either side reach the zone by 8 px or more', () => {
      // Only while the body is level with the zone: higher up the side, Space is not needed.
      for (let bodyY = zone.y - 39; bodyY <= footprint.y + footprint.height - 1; bodyY += 1) {
        const left = spriteFor(footprint.x - 30, bodyY);
        const right = spriteFor(footprint.x + footprint.width, bodyY);
        [left, right].forEach(at => {
          const body = playerBody(at.x, at.y);
          expect(rectsOverlap(body, footprint)).toBe(false);
          const reachesZone = rectsOverlap(body, zone);
          expect(reachesZone).toBe(bodyY + 40 > zone.y);
          if (reachesZone && bodyY >= zone.y) {
            const overlapX = Math.min(body.x + body.width, zone.x + zone.width);
            expect(overlapX - Math.max(body.x, zone.x)).toBeGreaterThanOrEqual(8);
          }
        });
      }
    });

    it('Stops a player above the top, who then cannot reach the zone (nobody gets behind)', () => {
      for (let bodyX = footprint.x - 29; bodyX <= footprint.x + footprint.width - 1; bodyX += 1) {
        const at = spriteFor(bodyX, footprint.y - 40);
        const body = playerBody(at.x, at.y);
        expect(rectsOverlap(body, footprint)).toBe(false);
        expect(rectsOverlap(body, zone)).toBe(false);
      }
    });

    it('Is too thick to tunnel through at walking speed', () => {
      // Arcade physics takes a deep overlap for tunnelling and skips it: the limit is one step of
      // movement plus the world's overlap bias (4 px). The scene steps at a fixed 60 Hz.
      const stepPixels = MOVEMENT_SPEED / 60;
      const overlapLimit = stepPixels + 4;
      expect(Math.min(footprint.width, footprint.height)).toBeGreaterThan(overlapLimit * 2);
    });

    it('Leaves a walkable gap between the two map cabinets, taller than the player body', () => {
      const upper = cabinetFootprint(3712, 992);
      const lower = cabinetFootprint(3712, 1272);
      expect(upper.y + upper.height).toBe(1016);
      expect(lower.y).toBe(1200);
      expect(lower.y - (upper.y + upper.height)).toBeGreaterThan(40 + 40);
      expect(rectsOverlap(upper, lower)).toBe(false);
    });

    /**
     * Moves a body by one step, then pushes it out of the footprint along the axis with the
     * smaller overlap, as Arcade's separation does. Returns the new body corner.
     */
    const stepAndSeparate = (body: PixelRect, dx: number, dy: number): PixelRect => {
      const moved = { ...body, x: body.x + dx, y: body.y + dy };
      if (!rectsOverlap(moved, footprint)) {
        return moved;
      }
      const pushLeft = moved.x + moved.width - footprint.x;
      const pushRight = footprint.x + footprint.width - moved.x;
      const pushUp = moved.y + moved.height - footprint.y;
      const pushDown = footprint.y + footprint.height - moved.y;
      const smallest = Math.min(pushLeft, pushRight, pushUp, pushDown);
      if (smallest === pushLeft) return { ...moved, x: moved.x - pushLeft };
      if (smallest === pushRight) return { ...moved, x: moved.x + pushRight };
      if (smallest === pushUp) return { ...moved, y: moved.y - pushUp };
      return { ...moved, y: moved.y + pushDown };
    };

    it('Never lets a walking player end a step inside the footprint, from any direction', () => {
      const step = MOVEMENT_SPEED / 60;
      const directions = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [Math.SQRT1_2, Math.SQRT1_2],
        [-Math.SQRT1_2, Math.SQRT1_2],
        [Math.SQRT1_2, -Math.SQRT1_2],
        [-Math.SQRT1_2, -Math.SQRT1_2],
      ];
      const centerX = footprint.x + footprint.width / 2;
      const centerY = footprint.y + footprint.height / 2;
      let walks = 0;
      let insideSteps = 0;
      let crossedWalks = 0;
      directions.forEach(([dirX, dirY]) => {
        for (let offset = -40; offset <= 40; offset += 4) {
          // Start 100 px back along the direction, shifted sideways, and keep walking.
          const sideX = -dirY * offset;
          const sideY = dirX * offset;
          let body: PixelRect = {
            x: centerX - 15 - dirX * 100 + sideX,
            y: centerY - 20 - dirY * 100 + sideY,
            width: 30,
            height: 40,
          };
          if (rectsOverlap(body, footprint)) {
            continue;
          }
          walks += 1;
          for (let i = 0; i < 120; i += 1) {
            body = stepAndSeparate(body, dirX * step, dirY * step);
            insideSteps += rectsOverlap(body, footprint) ? 1 : 0;
          }
          // Walking straight at it must leave the player on the side they started from.
          const crossedX = dirY === 0 && dirX * (body.x + 15 - centerX) > 0 && offset === 0;
          const crossedY = dirX === 0 && dirY * (body.y + 20 - centerY) > 0 && offset === 0;
          crossedWalks += crossedX || crossedY ? 1 : 0;
        }
      });
      expect(walks).toBeGreaterThan(100);
      expect(insideSteps).toBe(0);
      expect(crossedWalks).toBe(0);
    });
  });
});
