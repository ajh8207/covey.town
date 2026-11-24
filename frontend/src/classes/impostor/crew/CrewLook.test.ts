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
  GHOST_FPS,
  GHOST_FRAMES,
  ghostFrameName,
  GHOST_BOB_PX,
  GHOST_HOVER_PX,
  ghostFloatPx,
  STEP_HOP_FADE_S,
  STEP_HOP_SHARE,
  STEP_SQUASH,
  stepHop,
} from './CrewLook';

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
describe('stepHop', () => {
  const height = 154;
  const top = height * STEP_HOP_SHARE;

  it('touches the floor, squashed, as each foot lands (frames 0 and 12)', () => {
    [0, 0.5].forEach(phase => {
      const hop = stepHop(phase, 1, height);
      expect(hop.liftPx).toBeCloseTo(0);
      expect(hop.scaleY).toBeCloseTo(1 - STEP_SQUASH);
      expect(hop.scaleX).toBeGreaterThan(1);
    });
  });

  it('is at the top of the hop, stretched, as a foot swings through (frames 6 and 18)', () => {
    [0.25, 0.75].forEach(phase => {
      const hop = stepHop(phase, 1, height);
      expect(hop.liftPx).toBeCloseTo(top);
      expect(hop.scaleY).toBeCloseTo(1 + STEP_SQUASH);
      expect(hop.scaleX).toBeLessThan(1);
    });
  });

  it('hops twice per walk cycle, rising and falling smoothly', () => {
    const lifts = Array.from({ length: 49 }, (_unused, i) => stepHop(i / 48, 1, height).liftPx);
    const landings = lifts.filter(lift => lift < 0.01).length;
    expect(landings).toBe(3); // phase 0, 0.5 and 1
    lifts.slice(1).forEach((lift, i) => expect(Math.abs(lift - lifts[i])).toBeLessThan(top / 6));
  });

  it('keeps the body area while squashing', () => {
    [0, 0.1, 0.25, 0.4].forEach(phase => {
      const hop = stepHop(phase, 1, height);
      expect(hop.scaleX * hop.scaleY).toBeCloseTo(1);
    });
  });

  it('does nothing while standing, and scales with the hop weight and figure size', () => {
    expect(stepHop(0.25, 0, height)).toEqual({ liftPx: 0, scaleX: 1, scaleY: 1 });
    expect(stepHop(0.25, 0.5, height).liftPx).toBeCloseTo(top / 2);
    expect(stepHop(0.25, 1, height * 2).liftPx).toBeCloseTo(top * 2);
  });
});

describe('CrewClock hop', () => {
  it('grows the hop over a moment when a walk starts and settles it after a stop', () => {
    const clock = new CrewClock();
    expect(clock.hopWeight).toBe(0);
    clock.advance(16, true, 0.43);
    expect(clock.hopWeight).toBeGreaterThan(0);
    expect(clock.hopWeight).toBeLessThan(1);
    for (let i = 0; i < 10; i++) clock.advance(16, true, 0.43);
    expect(clock.hopWeight).toBe(1);
    clock.advance(STEP_HOP_FADE_S * 500, false, 0.43);
    expect(clock.hopWeight).toBeCloseTo(0.5);
    clock.advance(STEP_HOP_FADE_S * 1000, false, 0.43);
    expect(clock.hopWeight).toBe(0);
  });

  it('follows the walk frames: a quarter cycle in shows frame 6, the top of the first hop', () => {
    const clock = new CrewClock();
    clock.advance(0.43 * 130, true, 0.43);
    const frame = clock.advance(0.43 * 130, true, 0.43);
    expect(clock.walkPhase).toBeCloseTo(0.26);
    expect(frame.index).toBe(6);
  });

  describe('legs following the ground covered', () => {
    const cycleS = 0.52;
    const speed = 400;
    const stride = cycleS * speed; // 208 px for two steps

    it('plays one walk cycle per stride, at full speed taking walkCycleS seconds', () => {
      const clock = new CrewClock();
      const frameMs = 1000 / 60;
      const steps = Math.round((cycleS * 1000) / frameMs / 2); // half a cycle of 60 Hz frames
      for (let i = 0; i < steps; i++) {
        clock.advance(frameMs, true, cycleS, (speed * frameMs) / 1000, speed);
      }
      expect(clock.walkPhase).toBeCloseTo(0.5, 1);
    });

    it('takes the same steps for the same distance, however fast it was walked', () => {
      const quick = new CrewClock();
      const slow = new CrewClock();
      for (let i = 0; i < 4; i++) quick.advance(16, true, cycleS, stride / 8, speed);
      for (let i = 0; i < 8; i++) slow.advance(16, true, cycleS, stride / 16, speed);
      expect(quick.walkPhase).toBeCloseTo(0.5);
      expect(slow.walkPhase).toBeCloseTo(0.5);
    });

    it('stops the legs and settles the hop when walking into a wall', () => {
      const clock = new CrewClock();
      for (let i = 0; i < 10; i++) clock.advance(16, true, cycleS, 6, speed);
      expect(clock.hopWeight).toBe(1);
      let frame = clock.advance(16, true, cycleS, 0, speed);
      for (let i = 0; i < 20; i++) frame = clock.advance(16, true, cycleS, 0, speed);
      expect(frame.anim).toBe('idle');
      expect(clock.hopWeight).toBe(0);
    });

    it('keeps walking through the short gaps between physics steps', () => {
      const clock = new CrewClock();
      for (let i = 0; i < 12; i++) {
        const frame = clock.advance(11, true, cycleS, i % 3 === 2 ? 0 : 7, speed);
        expect(frame.anim).toBe('walk');
      }
    });

    it('does not spin the legs on a teleport', () => {
      const clock = new CrewClock();
      clock.advance(16, true, cycleS, 10, speed);
      const before = clock.walkPhase;
      clock.advance(16, true, cycleS, 900, speed);
      expect(clock.walkPhase).toBe(before);
    });
  });

  it('keeps the walk phase while standing, so the next walk carries on', () => {
    const clock = new CrewClock();
    clock.advance(50, true, 0.43);
    const phase = clock.walkPhase;
    clock.advance(50, false, 0.43);
    expect(clock.walkPhase).toBe(phase);
  });
});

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

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
describe('ghostFrameName', () => {
  it('Starts the floating loop at its first frame', () => {
    expect(ghostFrameName(0)).toBe('ghost_00');
  });
  it('Moves on one frame every 1 / GHOST_FPS seconds', () => {
    expect(ghostFrameName(1 / GHOST_FPS + 0.001)).toBe('ghost_01');
    expect(ghostFrameName(0.5)).toBe(
      `ghost_${String(Math.floor(0.5 * GHOST_FPS)).padStart(2, '0')}`,
    );
  });
  it('Loops back to the start after the last frame', () => {
    expect(ghostFrameName(GHOST_FRAMES / GHOST_FPS)).toBe('ghost_00');
    expect(ghostFrameName((GHOST_FRAMES - 1) / GHOST_FPS + 0.001)).toBe(
      `ghost_${GHOST_FRAMES - 1}`,
    );
  });
  it('Treats a negative time as the start', () => {
    expect(ghostFrameName(-3)).toBe('ghost_00');
  });
});

describe('ghostFloatPx', () => {
  const loopS = GHOST_FRAMES / GHOST_FPS;
  it('Hovers at the hover height at the start of the loop', () => {
    expect(ghostFloatPx(0)).toBeCloseTo(GHOST_HOVER_PX);
  });
  it('Rises to the top a quarter of the way in and sinks lowest at three quarters', () => {
    expect(ghostFloatPx(loopS / 4)).toBeCloseTo(GHOST_HOVER_PX + GHOST_BOB_PX);
    expect(ghostFloatPx((3 * loopS) / 4)).toBeCloseTo(GHOST_HOVER_PX - GHOST_BOB_PX);
  });
  it('Never sinks to the floor', () => {
    for (let s = 0; s < 4; s += 0.05) {
      expect(ghostFloatPx(s)).toBeGreaterThan(0);
    }
  });
});
