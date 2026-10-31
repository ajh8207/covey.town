// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { devForceMoveEnabled } from './DevForceMove';

describe('devForceMoveEnabled', () => {
  it.each(['true', 'TRUE', ' True '])('Is on for %j', flag => {
    expect(devForceMoveEnabled(flag)).toBe(true);
  });
  it.each([undefined, '', 'false', '1', 'yes', 'truee'])('Is off for %j', flag => {
    expect(devForceMoveEnabled(flag)).toBe(false);
  });
});
