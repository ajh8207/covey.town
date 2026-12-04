// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  BLINK_HALF_PERIOD_MS,
  CAMERA_FEED_HEIGHT_PX,
  CAMERA_FEED_WIDTH_PX,
  MONITOR_DESK_REACH_PX,
  SECURITY_CAMERAS,
  ScreenBox,
  lightIsLit,
  monitorLayout,
} from './SecurityCameras';

/** The server's camera sight radius (townService CAMERA_VIEW_RADIUS_PX); keep the two equal. */
const SERVER_VIEW_RADIUS_PX = 500;

function overlaps(a: ScreenBox, b: ScreenBox): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

describe('SecurityCameras', () => {
  it('has the four cameras, the same table as the server keeps', () => {
    expect(SECURITY_CAMERAS.map(c => [c.id, c.x, c.y, c.focusX, c.focusY])).toEqual([
      ['UpperHall', 3360, 1740, 3360, 1960],
      ['NavHall', 7750, 2780, 7750, 3000],
      ['LowerHall', 3968, 4570, 3968, 4790],
      ['AdminHall', 5880, 4180, 5880, 4400],
    ]);
  });

  it('gives every camera its own name and label', () => {
    expect(new Set(SECURITY_CAMERAS.map(c => c.id)).size).toBe(4);
    expect(new Set(SECURITY_CAMERAS.map(c => c.label)).size).toBe(4);
  });

  it('keeps every corner of a picture inside the radius the server sends players in', () => {
    const corner = Math.hypot(CAMERA_FEED_WIDTH_PX / 2, CAMERA_FEED_HEIGHT_PX / 2);
    expect(corner).toBeLessThanOrEqual(SERVER_VIEW_RADIUS_PX);
  });

  it('lets the server accept every spot the browser lets a player sit down from', () => {
    // The desk is 210 by 127 px; the farthest spot the browser allows is a corner's reach away,
    // measured from the desk's centre. The server's MONITOR_REACH_PX (380) must cover it.
    const serverReachPx = 380;
    expect(Math.hypot(105, 63.5) + MONITOR_DESK_REACH_PX).toBeLessThanOrEqual(serverReachPx);
  });

  it('hangs each camera on a wall above the hallway it looks at', () => {
    SECURITY_CAMERAS.forEach(camera => {
      expect(camera.focusY).toBeGreaterThan(camera.y);
      expect(camera.focusX).toBe(camera.x);
    });
  });
});

describe('monitorLayout', () => {
  const screens: Array<[number, number]> = [
    [1920, 1080],
    [1280, 720],
    [800, 1000],
    [3840, 1600],
  ];

  it.each(screens)('puts four pictures on a %i by %i screen without overlap', (w, h) => {
    const { cells } = monitorLayout(w, h);
    expect(cells).toHaveLength(4);
    cells.forEach((cell, index) => {
      expect(cell.x).toBeGreaterThanOrEqual(0);
      expect(cell.y).toBeGreaterThanOrEqual(0);
      expect(cell.x + cell.width).toBeLessThanOrEqual(w);
      expect(cell.y + cell.height).toBeLessThanOrEqual(h);
      cells.slice(index + 1).forEach(other => expect(overlaps(cell, other)).toBe(false));
    });
  });

  it.each(screens)('keeps the shape of the picture on a %i by %i screen', (w, h) => {
    monitorLayout(w, h).cells.forEach(cell => {
      expect(cell.width / cell.height).toBeCloseTo(CAMERA_FEED_WIDTH_PX / CAMERA_FEED_HEIGHT_PX, 5);
    });
  });

  it('lists the pictures row by row, and puts the header above them', () => {
    const { cells, header } = monitorLayout(1920, 1080);
    expect(cells[0].y).toBe(cells[1].y);
    expect(cells[2].y).toBe(cells[3].y);
    expect(cells[2].y).toBeGreaterThan(cells[0].y);
    expect(cells[1].x).toBeGreaterThan(cells[0].x);
    expect(header.y + header.height).toBeLessThanOrEqual(cells[0].y);
  });
});

describe('lightIsLit', () => {
  it('is dark whenever nobody watches', () => {
    for (let t = 0; t < 5 * BLINK_HALF_PERIOD_MS; t += 50) {
      expect(lightIsLit(false, t)).toBe(false);
    }
  });

  it('blinks on and off while somebody watches', () => {
    expect(lightIsLit(true, 0)).toBe(true);
    expect(lightIsLit(true, BLINK_HALF_PERIOD_MS - 1)).toBe(true);
    expect(lightIsLit(true, BLINK_HALF_PERIOD_MS)).toBe(false);
    expect(lightIsLit(true, 2 * BLINK_HALF_PERIOD_MS)).toBe(true);
  });
});
