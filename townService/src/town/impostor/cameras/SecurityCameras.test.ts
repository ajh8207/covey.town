// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  CAMERA_FEED_HEIGHT_PX,
  CAMERA_FEED_WIDTH_PX,
  CAMERA_VIEW_RADIUS_PX,
  monitorDesk,
  MONITOR_REACH_PX,
  MONITOR_STAY_PX,
  SECURITY_CAMERAS,
  isAtMonitor,
  isOnCamera,
  isStillAtMonitor,
} from './SecurityCameras';

const at = (x: number, y: number) => ({ x, y, rotation: 'front' as const, moving: false });

describe('SecurityCameras (server)', () => {
  it('has the four cameras, the same table as the browser keeps', () => {
    expect(SECURITY_CAMERAS.map(c => [c.id, c.x, c.y, c.focusX, c.focusY])).toEqual([
      ['UpperHall', 3360, 1740, 3360, 1960],
      ['NavHall', 7750, 2780, 7750, 3000],
      ['LowerHall', 3968, 4570, 3968, 4790],
      ['AdminHall', 5880, 4180, 5880, 4400],
    ]);
  });

  it('keeps every corner of a 800 by 560 picture inside the camera sight radius', () => {
    expect(CAMERA_FEED_WIDTH_PX).toBe(800);
    expect(CAMERA_FEED_HEIGHT_PX).toBe(560);
    expect(Math.hypot(CAMERA_FEED_WIDTH_PX / 2, CAMERA_FEED_HEIGHT_PX / 2)).toBeLessThanOrEqual(
      CAMERA_VIEW_RADIUS_PX,
    );
  });

  it('keeps every camera picture clear of the monitor desk', () => {
    SECURITY_CAMERAS.forEach(camera => {
      const apart = Math.hypot(camera.focusX - monitorDesk.x, camera.focusY - monitorDesk.y);
      expect(apart).toBeGreaterThan(CAMERA_VIEW_RADIUS_PX);
    });
  });

  describe('isAtMonitor / isStillAtMonitor', () => {
    it('accepts a player at the chair and refuses one across the ship', () => {
      expect(isAtMonitor(at(monitorDesk.x, monitorDesk.y + 150))).toBe(true);
      expect(isAtMonitor(at(5000, 2000))).toBe(false);
    });

    it('draws the line at the reach, and a wider line for staying', () => {
      expect(isAtMonitor(at(monitorDesk.x + MONITOR_REACH_PX, monitorDesk.y))).toBe(true);
      expect(isAtMonitor(at(monitorDesk.x + MONITOR_REACH_PX + 1, monitorDesk.y))).toBe(false);
      expect(isStillAtMonitor(at(monitorDesk.x + MONITOR_STAY_PX, monitorDesk.y))).toBe(true);
      expect(isStillAtMonitor(at(monitorDesk.x + MONITOR_STAY_PX + 1, monitorDesk.y))).toBe(false);
      expect(MONITOR_STAY_PX).toBeGreaterThan(MONITOR_REACH_PX);
    });
  });

  describe('isOnCamera', () => {
    it('is true at the centre of every picture and at its far corner', () => {
      SECURITY_CAMERAS.forEach(camera => {
        expect(isOnCamera(at(camera.focusX, camera.focusY))).toBe(true);
        expect(
          isOnCamera(
            at(camera.focusX + CAMERA_FEED_WIDTH_PX / 2, camera.focusY + CAMERA_FEED_HEIGHT_PX / 2),
          ),
        ).toBe(true);
      });
    });

    it('is false beyond the radius and in the middle of nowhere', () => {
      const camera = SECURITY_CAMERAS[0];
      expect(isOnCamera(at(camera.focusX + CAMERA_VIEW_RADIUS_PX + 1, camera.focusY))).toBe(false);
      expect(isOnCamera(at(5100, 2400))).toBe(false);
    });
  });
});
