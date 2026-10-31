// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { PlayerLocation } from '../../types/CoveyTownSocket';
import { devHeartbeatEnabled, liveTownLocation } from './DevHeartbeat';

describe('devHeartbeatEnabled', () => {
  it.each(['true', 'TRUE', ' True '])('Is on for %j', flag => {
    expect(devHeartbeatEnabled(flag)).toBe(true);
  });
  it.each([undefined, '', 'false', '1', 'yes', 'truee'])('Is off for %j', flag => {
    expect(devHeartbeatEnabled(flag)).toBe(false);
  });
});

describe('liveTownLocation', () => {
  const lastSent: PlayerLocation = { x: 10, y: 20, rotation: 'left', moving: true };

  it('Is undefined before the scene has sent anything', () => {
    expect(liveTownLocation(undefined, { x: 1, y: 2 }, false)).toBeUndefined();
  });
  it('Takes x and y from the sprite and the rest from the last sent location', () => {
    expect(liveTownLocation(lastSent, { x: 55, y: 66 }, false)).toEqual({
      x: 55,
      y: 66,
      rotation: 'left',
      moving: true,
    });
  });
  it('Counts a paused scene as standing still', () => {
    expect(liveTownLocation(lastSent, { x: 55, y: 66 }, true)?.moving).toBe(false);
  });
  it('Keeps a standing player standing', () => {
    const standing = { ...lastSent, moving: false };
    expect(liveTownLocation(standing, { x: 55, y: 66 }, false)?.moving).toBe(false);
  });
  it('Does not change the last sent location', () => {
    liveTownLocation(lastSent, { x: 55, y: 66 }, true);
    expect(lastSent).toEqual({ x: 10, y: 20, rotation: 'left', moving: true });
  });
});
