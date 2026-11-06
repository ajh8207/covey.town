// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { panelPoint, PanelPoint, PanelSize } from './PanelGeometry';
import {
  SWITCHBOARD_IN_JACKS,
  SWITCHBOARD_IN_LAMPS,
  SWITCHBOARD_OUT_JACKS,
  SWITCHBOARD_OUT_LAMPS,
  switchboardPanel,
  switchboardPowerLamp,
  WIRE_COLOURS,
} from './SwitchboardPanelLayout';
import {
  tapeBigButton,
  tapeNeedle,
  tapePanel,
  tapePowerLamp,
  tapeProgressBar,
  tapeReels,
} from './TapePanelLayout';

function inside(point: PanelPoint, panel: PanelSize): boolean {
  return point.x > 0 && point.x < panel.width && point.y > 0 && point.y < panel.height;
}

describe('panelPoint', () => {
  it('draws the panel centre at the given centre and scales the corners to the width', () => {
    const panel = { width: 2048, height: 1536 };
    const centre = { x: 400, y: 300 };
    expect(panelPoint({ x: 1024, y: 768 }, panel, centre, 1000)).toEqual(centre);
    expect(panelPoint({ x: 0, y: 0 }, panel, centre, 1000)).toEqual({ x: -100, y: -75 });
  });
});

describe('switchboard layout', () => {
  it('has one jack and one lamp on each side for every wire colour', () => {
    [
      SWITCHBOARD_OUT_JACKS,
      SWITCHBOARD_OUT_LAMPS,
      SWITCHBOARD_IN_JACKS,
      SWITCHBOARD_IN_LAMPS,
    ].forEach(column => expect(column).toHaveLength(WIRE_COLOURS.length));
  });

  it('puts plug jacks left of target jacks, all inside the panel', () => {
    SWITCHBOARD_OUT_JACKS.forEach((jack, i) => {
      expect(jack.x).toBeLessThan(SWITCHBOARD_IN_JACKS[i].x);
      expect(inside(jack, switchboardPanel)).toBe(true);
      expect(inside(SWITCHBOARD_IN_JACKS[i], switchboardPanel)).toBe(true);
    });
    expect(inside(switchboardPowerLamp, switchboardPanel)).toBe(true);
  });
});

describe('tape layout', () => {
  it('keeps every part inside the panel, with the reels left and right of the middle', () => {
    [
      tapeReels.left,
      tapeReels.right,
      tapePowerLamp,
      tapeNeedle.pivot,
      tapeProgressBar,
      tapeBigButton,
    ].forEach(point => expect(inside(point, tapePanel)).toBe(true));
    expect(tapeReels.left.x).toBeLessThan(tapePanel.width / 2);
    expect(tapeReels.right.x).toBeGreaterThan(tapePanel.width / 2);
  });
});
