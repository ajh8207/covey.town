// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  BURST_POINTS,
  burstRadius,
  IMPACT_LINES,
  KILL_BOX_HEIGHT,
  KILL_BOX_MAX_WIDTH,
  popupCentre,
  POP_IN_MS,
  burstOutline,
  impactWedges,
  killBoxScale,
  popIn,
} from './KillPopupLook';

/** A small seeded generator, so each run draws the same shapes. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

describe('burstOutline', () => {
  const width = 1600;
  const height = 900;
  const cx = width * popupCentre.x;
  const cy = height * popupCentre.y;

  it('Goes round the middle with spikes and dips inside the agreed size', () => {
    const points = burstOutline(seeded(3), width, height);
    expect(points).toHaveLength(BURST_POINTS);
    points.forEach((p, i) => {
      const reach = Math.hypot(
        (p.x - cx) / (width * burstRadius.x),
        (p.y - cy) / (height * burstRadius.y),
      );
      if (i % 2 === 0) {
        expect(reach).toBeGreaterThanOrEqual(0.999);
        expect(reach).toBeLessThanOrEqual(1.101);
      } else {
        expect(reach).toBeGreaterThanOrEqual(0.839);
        expect(reach).toBeLessThanOrEqual(0.921);
      }
    });
  });

  it('Is a new shape every time', () => {
    const random = seeded(5);
    expect(burstOutline(random, width, height)).not.toEqual(burstOutline(random, width, height));
  });
});

describe('impactWedges', () => {
  it('Draws the agreed lines, from away from the middle to off screen', () => {
    const width = 800;
    const height = 450;
    const wedges = impactWedges(seeded(9), width, height);
    expect(wedges).toHaveLength(IMPACT_LINES);
    const cx = width * popupCentre.x;
    const cy = height * popupCentre.y;
    const reach = Math.hypot(width, height);
    wedges.forEach(w => {
      const inner = Math.hypot(w.inner.x - cx, w.inner.y - cy);
      expect(inner).toBeGreaterThanOrEqual(reach * 0.18 - 0.001);
      expect(inner).toBeLessThanOrEqual(reach * 0.3 + 0.001);
      expect(Math.hypot(w.outerA.x - cx, w.outerA.y - cy)).toBeCloseTo(reach);
    });
  });

  it('Mixes red and white lines', () => {
    const wedges = impactWedges(seeded(11), 800, 450);
    expect(wedges.some(w => w.white)).toBe(true);
    expect(wedges.some(w => !w.white)).toBe(true);
  });
});

describe('popIn', () => {
  it('Starts small, tilted and clear, and ends full size, level and solid', () => {
    expect(popIn(0)).toEqual({ scale: 0.55, angle: -4, alpha: 0 });
    expect(popIn(POP_IN_MS)).toEqual({ scale: 1, angle: 0, alpha: 1 });
    expect(popIn(POP_IN_MS * 10)).toEqual({ scale: 1, angle: 0, alpha: 1 });
  });

  it('Overshoots a little before it settles', () => {
    const peak = popIn(POP_IN_MS * 0.6);
    expect(peak.scale).toBeCloseTo(1.06);
    expect(peak.angle).toBeCloseTo(1);
  });
});

describe('killBoxScale', () => {
  const bonk = { width: 1308, height: 550 };

  it('Fills two thirds of the height on a wide screen, as in the mock-up', () => {
    const scale = killBoxScale(bonk, 2400, 1000);
    expect(bonk.height * scale).toBeCloseTo(KILL_BOX_HEIGHT * 1000);
    expect(bonk.width * scale).toBeLessThan(KILL_BOX_MAX_WIDTH * 2400);
  });

  it('Shrinks on a narrow screen so the whole animation stays inside', () => {
    const scale = killBoxScale(bonk, 1000, 900);
    expect(bonk.width * scale).toBeCloseTo(KILL_BOX_MAX_WIDTH * 1000);
    expect(bonk.height * scale).toBeLessThan(KILL_BOX_HEIGHT * 900);
  });
});
