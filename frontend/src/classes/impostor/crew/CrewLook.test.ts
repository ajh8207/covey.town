import {
  CREW_COLOURS,
  CrewClock,
  IDLE_FPS,
  WALK_FRAMES,
  crewColour,
  defaultTuning,
  facesLeft,
  frameName,
  tune,
  KILL_FPS,
  KILL_FRAMES,
  KILL_NAMES,
  killFrameName,
  pickKill,
  DEATH_FRAMES,
  deathFrameName,
} from './CrewLook';

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
describe('CrewLook', () => {
  describe('facesLeft', () => {
    it('Turns left and right with the keys and keeps facing when going up or down', () => {
      expect(facesLeft(-1, false)).toBe(true);
      expect(facesLeft(1, true)).toBe(false);
      expect(facesLeft(0, true)).toBe(true);
      expect(facesLeft(0, false)).toBe(false);
    });
  });

  describe('CrewClock', () => {
    it('Plays one full walk cycle in walkCycleS seconds', () => {
      const clock = new CrewClock();
      const frames = new Set<number>();
      for (let i = 0; i < 30; i++) {
        frames.add(clock.advance(1000 / 60, true, 0.5).index);
      }
      // 30 frames at 60 fps is 0.5 s, one cycle: every walk frame shows once.
      expect(frames.size).toBe(WALK_FRAMES);
    });

    it('Idles at IDLE_FPS while not walking, and the walk carries on where it stopped', () => {
      const clock = new CrewClock();
      clock.advance(100, true, 1);
      const stopped = clock.advance(0, true, 1).index;
      expect(clock.advance(1000 / IDLE_FPS, false, 1)).toEqual({ anim: 'idle', index: 1 });
      expect(clock.advance(0, true, 1).index).toBe(stopped);
    });

    it('Ignores a long stall instead of jumping far ahead', () => {
      const clock = new CrewClock();
      expect(clock.advance(5000, true, 1).index).toBe(Math.floor(0.1 * WALK_FRAMES));
    });
  });

  describe('tune', () => {
    it('Changes one setting at a time and stays inside sensible limits', () => {
      const faster = tune(defaultTuning, 'walkFaster');
      expect(faster.walkCycleS).toBeLessThan(defaultTuning.walkCycleS);
      expect(faster.figureHeightMapPx).toBe(defaultTuning.figureHeightMapPx);
      let t = defaultTuning;
      for (let i = 0; i < 50; i++) {
        t = tune(t, 'speedUp');
      }
      expect(t.speedPxPerS).toBe(800);
      for (let i = 0; i < 50; i++) {
        t = tune(t, 'smaller');
      }
      expect(t.figureHeightMapPx).toBe(60);
    });
  });

  it('Names frames like the atlas', () => {
    expect(frameName({ anim: 'walk', index: 7 })).toBe('walk_07');
  });

  it('Gives a player the same palette colour every time', () => {
    expect(crewColour('abc')).toBe(crewColour('abc'));
    expect(CREW_COLOURS).toContain(crewColour('abc'));
  });
});

describe('kills', () => {
  it('Picks each kill for its share of random numbers', () => {
    expect(pickKill(0)).toBe('bonk');
    expect(pickKill(0.5)).toBe('zap');
    expect(pickKill(0.99)).toBe('glove');
    expect(KILL_NAMES).toContain(pickKill(0.999999));
  });

  it('Plays 30 frames over two seconds and then shows the body', () => {
    expect(killFrameName('zap', 0)).toBe('zap_00');
    expect(killFrameName('zap', 1)).toBe(`zap_${KILL_FPS}`);
    expect(killFrameName('zap', (KILL_FRAMES - 1) / KILL_FPS)).toBe('zap_29');
    expect(killFrameName('zap', KILL_FRAMES / KILL_FPS)).toBe('zap_body');
  });
});

describe('death drop', () => {
  it('Plays its frames and then holds on the body', () => {
    expect(deathFrameName(0)).toBe('death_00');
    expect(deathFrameName(0.5)).toBe('death_07');
    expect(deathFrameName(60)).toBe(`death_${DEATH_FRAMES - 1}`);
  });
});
