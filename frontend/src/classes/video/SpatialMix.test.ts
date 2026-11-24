/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */
import {
  FULL_VOLUME_RADIUS_PX,
  HEARING_RADIUS_PX,
  spatialMix,
  volumeAtDistance,
} from './SpatialMix';

const here = { x: 500, y: 500 };

describe('volumeAtDistance', () => {
  it('is full volume up close', () => {
    expect(volumeAtDistance(0)).toBe(1);
    expect(volumeAtDistance(FULL_VOLUME_RADIUS_PX)).toBe(1);
  });
  it('is silent at the edge of hearing and beyond', () => {
    expect(volumeAtDistance(HEARING_RADIUS_PX)).toBe(0);
    expect(volumeAtDistance(HEARING_RADIUS_PX * 3)).toBe(0);
  });
  it('gets quieter with every step away, without jumps', () => {
    let previous = 1;
    for (let d = FULL_VOLUME_RADIUS_PX; d <= HEARING_RADIUS_PX; d += 8) {
      const volume = volumeAtDistance(d);
      expect(volume).toBeLessThanOrEqual(previous);
      expect(previous - volume).toBeLessThan(0.1);
      previous = volume;
    }
  });
  it('fades to silence at 8 tiles, so the next room on the ship is not overheard', () => {
    const tile = 32;
    expect(HEARING_RADIUS_PX).toBe(8 * tile);
    expect(volumeAtDistance(4 * tile)).toBeCloseTo(0.44, 2);
    expect(volumeAtDistance(6 * tile)).toBeCloseTo(0.11, 2);
    expect(volumeAtDistance(7 * tile)).toBeLessThan(0.05);
  });
  it('is well below half volume halfway out', () => {
    const halfway = (FULL_VOLUME_RADIUS_PX + HEARING_RADIUS_PX) / 2;
    expect(volumeAtDistance(halfway)).toBeCloseTo(0.25);
  });
});

describe('spatialMix', () => {
  it('puts a player on the right in the right ear, and on the left in the left', () => {
    expect(spatialMix(here, { x: 700, y: 500 }).pan).toBeCloseTo(0.8);
    expect(spatialMix(here, { x: 300, y: 500 }).pan).toBeCloseTo(-0.8);
  });
  it('centres a player straight above or below', () => {
    expect(spatialMix(here, { x: 500, y: 300 }).pan).toBeCloseTo(0);
    expect(spatialMix(here, { x: 500, y: 700 }).pan).toBeCloseTo(0);
  });
  it('places a diagonal player part way to one side', () => {
    const { pan } = spatialMix(here, { x: 600, y: 400 });
    expect(pan).toBeGreaterThan(0.4);
    expect(pan).toBeLessThan(0.8);
  });
  it('softens the side for a player right on top of the listener', () => {
    expect(Math.abs(spatialMix(here, { x: 504, y: 500 }).pan)).toBeLessThan(0.2);
    expect(spatialMix(here, here)).toEqual({ volume: 1, pan: 0 });
  });
  it('makes a far player quieter than a near one on the same side', () => {
    const near = spatialMix(here, { x: 600, y: 500 });
    const far = spatialMix(here, { x: 800, y: 500 });
    expect(far.volume).toBeLessThan(near.volume);
    expect(far.pan).toBeCloseTo(near.pan);
  });
});
