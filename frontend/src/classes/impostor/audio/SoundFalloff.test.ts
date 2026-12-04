// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { FULL_VOLUME_PX, HEARING_RADIUS_PX, MAX_PAN, spatialMix } from './SoundFalloff';

const listener = { x: 1000, y: 1000 };
const at = (dx: number, dy = 0) => ({ x: listener.x + dx, y: listener.y + dy });

describe('spatialMix', () => {
  it('plays a sound in the same room at full volume, centred', () => {
    expect(spatialMix(listener, listener)).toEqual({ gain: 1, pan: 0 });
    expect(spatialMix(at(0, FULL_VOLUME_PX), listener).gain).toBe(1);
  });

  it('fades smoothly and never gets louder further away', () => {
    let before = 1;
    for (let distance = 0; distance <= HEARING_RADIUS_PX + 1000; distance += 50) {
      const { gain } = spatialMix(at(0, distance), listener);
      expect(gain).toBeLessThanOrEqual(before);
      before = gain;
    }
  });

  it('is silent at the hearing radius and beyond, so far players hear nothing', () => {
    expect(spatialMix(at(HEARING_RADIUS_PX), listener).gain).toBe(0);
    expect(spatialMix(at(0, HEARING_RADIUS_PX + 1), listener).gain).toBe(0);
    expect(spatialMix(at(0, 9000), listener).gain).toBe(0);
  });

  it('is about half as loud halfway through the fade', () => {
    const halfway = (FULL_VOLUME_PX + HEARING_RADIUS_PX) / 2;
    expect(spatialMix(at(halfway), listener).gain).toBeCloseTo(0.5);
  });

  it('still hears a sound just inside the hearing radius, faintly', () => {
    const { gain } = spatialMix(at(HEARING_RADIUS_PX - 100), listener);
    expect(gain).toBeGreaterThan(0);
    expect(gain).toBeLessThan(0.15);
  });

  it('leans a sound towards the side it is on, up to the pan limit', () => {
    expect(spatialMix(at(600), listener).pan).toBeGreaterThan(0);
    expect(spatialMix(at(-600), listener).pan).toBeLessThan(0);
    expect(spatialMix(at(9000), listener).pan).toBe(MAX_PAN);
    expect(spatialMix(at(-9000), listener).pan).toBe(-MAX_PAN);
    expect(spatialMix(at(0, 900), listener).pan).toBe(0);
  });
});
