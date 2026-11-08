// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  keypadDisplay,
  KEYPAD_KEY_SIZE,
  KEYPAD_KEY_SOCKETS,
  keypadLamp,
  keypadNeedle,
  KEYPAD_PANEL_HEIGHT,
  KEYPAD_PANEL_WIDTH,
  NEEDLE_END_DEGREES,
  NEEDLE_START_DEGREES,
  needleAngle,
  panelPointOnScreen,
} from './KeypadPanelLayout';

describe('KeypadPanelLayout', () => {
  describe('KEYPAD_KEY_SOCKETS', () => {
    it('has one socket for each of the ten numbers', () => {
      expect(KEYPAD_KEY_SOCKETS).toHaveLength(10);
    });

    it('puts index i at column i % 5 and row floor(i / 5), left to right and top to bottom', () => {
      KEYPAD_KEY_SOCKETS.forEach((socket, index) => {
        const sameRow = KEYPAD_KEY_SOCKETS.filter(other => other.y === socket.y);
        const sameColumn = KEYPAD_KEY_SOCKETS.filter(other => other.x === socket.x);
        expect(sameRow.indexOf(socket)).toBe(index % 5);
        expect(sameColumn.indexOf(socket)).toBe(Math.floor(index / 5));
      });
      expect(KEYPAD_KEY_SOCKETS[1].x).toBeGreaterThan(KEYPAD_KEY_SOCKETS[0].x);
      expect(KEYPAD_KEY_SOCKETS[5].y).toBeGreaterThan(KEYPAD_KEY_SOCKETS[0].y);
    });

    it('keeps every whole key inside the panel and keys from overlapping', () => {
      KEYPAD_KEY_SOCKETS.forEach(socket => {
        expect(socket.x - KEYPAD_KEY_SIZE / 2).toBeGreaterThan(0);
        expect(socket.x + KEYPAD_KEY_SIZE / 2).toBeLessThan(KEYPAD_PANEL_WIDTH);
        expect(socket.y - KEYPAD_KEY_SIZE / 2).toBeGreaterThan(0);
        expect(socket.y + KEYPAD_KEY_SIZE / 2).toBeLessThan(KEYPAD_PANEL_HEIGHT);
      });
      expect(KEYPAD_KEY_SOCKETS[1].x - KEYPAD_KEY_SOCKETS[0].x).toBeGreaterThan(KEYPAD_KEY_SIZE);
      expect(KEYPAD_KEY_SOCKETS[5].y - KEYPAD_KEY_SOCKETS[0].y).toBeGreaterThan(KEYPAD_KEY_SIZE);
    });
  });

  it('keeps the needle pivot, display and lamp inside the panel', () => {
    const points = [keypadNeedle.pivot, keypadDisplay, keypadLamp];
    points.forEach(point => {
      expect(point.x).toBeGreaterThan(0);
      expect(point.x).toBeLessThan(KEYPAD_PANEL_WIDTH);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(KEYPAD_PANEL_HEIGHT);
    });
  });

  describe('needleAngle', () => {
    it('is far left with no progress and far right when every key is done', () => {
      expect(needleAngle(0, 10)).toBe(NEEDLE_START_DEGREES);
      expect(needleAngle(10, 10)).toBe(NEEDLE_END_DEGREES);
    });

    it('moves the same step for every key and is centred halfway', () => {
      expect(needleAngle(5, 10)).toBe(0);
      expect(needleAngle(2, 10) - needleAngle(1, 10)).toBeCloseTo(16);
    });

    it('clamps progress outside 0..total', () => {
      expect(needleAngle(-3, 10)).toBe(NEEDLE_START_DEGREES);
      expect(needleAngle(14, 10)).toBe(NEEDLE_END_DEGREES);
    });
  });

  describe('panelPointOnScreen', () => {
    const centre = { x: 400, y: 300 };

    it('draws the panel centre at the given centre', () => {
      const point = { x: KEYPAD_PANEL_WIDTH / 2, y: KEYPAD_PANEL_HEIGHT / 2 };
      expect(panelPointOnScreen(point, centre, 1000)).toEqual(centre);
    });

    it('scales the corners to the display width and keeps the 4:3 shape', () => {
      const topLeft = panelPointOnScreen({ x: 0, y: 0 }, centre, 1000);
      const bottomRight = panelPointOnScreen(
        { x: KEYPAD_PANEL_WIDTH, y: KEYPAD_PANEL_HEIGHT },
        centre,
        1000,
      );
      expect(topLeft).toEqual({ x: -100, y: -75 });
      expect(bottomRight).toEqual({ x: 900, y: 675 });
    });
  });
});
