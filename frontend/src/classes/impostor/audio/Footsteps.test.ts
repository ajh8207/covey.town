// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { CrewClock, defaultTuning, stepHop } from '../crew/CrewLook';
import { DEFAULT_SURFACE, FootstepTracker, roomSurfaces, surfaceAt } from './Footsteps';

const box = (name: string, x: number, y: number, width: number, height: number) => ({
  name,
  points: [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ],
});

describe('surfaceAt', () => {
  const rooms = [
    box('Lobby', 0, 0, 1000, 1000),
    box('CafeToUpperEngineHallway', 1000, 0, 1000, 300),
    box('Cafeteria', 1800, 0, 1000, 1000),
    box('UpperEngine', 3000, 0, 1000, 1000),
  ];

  it('gives each room its own floor', () => {
    expect(surfaceAt({ x: 500, y: 500 }, rooms)).toBe('deck');
    expect(surfaceAt({ x: 2500, y: 500 }, rooms)).toBe('tile');
    expect(surfaceAt({ x: 3500, y: 500 }, rooms)).toBe('grate');
  });

  it('puts the metal deck under hallways and anywhere outside every outline', () => {
    expect(surfaceAt({ x: 1300, y: 100 }, rooms)).toBe(DEFAULT_SURFACE);
    expect(surfaceAt({ x: 9000, y: 9000 }, rooms)).toBe(DEFAULT_SURFACE);
    expect(surfaceAt({ x: 500, y: 500 }, [])).toBe(DEFAULT_SURFACE);
  });

  it('lets the room win where a hallway overlaps its doorway', () => {
    expect(surfaceAt({ x: 1900, y: 100 }, rooms)).toBe('tile');
  });

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  it('keeps the lobby floor where another room outline reaches into the lobby', () => {
    const overlapping = [box('Cafeteria', 600, 0, 1000, 1000), box('Lobby', 0, 0, 1000, 1000)];
    expect(surfaceAt({ x: 800, y: 500 }, overlapping)).toBe('deck');
    expect(surfaceAt({ x: 1200, y: 500 }, overlapping)).toBe('tile');
  });

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  it('puts the lobby and every hallway on one shared floor, as Kush asked', () => {
    const hallways = [
      'CafeToUpperEngineHallway',
      'CafeteriaToStorageHallway',
      'CafeteriaToWeaponsHallway',
      'LowerEngineToStorageHallway',
      'ShieldsToWeaponsHallway',
      'StorageToShieldsHallway',
      'UpperToLowerEngineHallway',
    ];
    const outlines = [
      box('Lobby', 0, 0, 100, 100),
      ...hallways.map(name => box(name, 0, 0, 100, 100)),
    ];
    const lobby = surfaceAt({ x: 50, y: 50 }, [outlines[0]]);
    expect(lobby).toBe(DEFAULT_SURFACE);
    outlines.forEach(outline => expect(surfaceAt({ x: 50, y: 50 }, [outline])).toBe(lobby));
    hallways.forEach(name => expect(roomSurfaces[name]).toBeUndefined());
  });
});

describe('FootstepTracker with the real walk clock', () => {
  const tuning = defaultTuning;
  const frameMs = 1000 / 60;
  const stepPx = (tuning.speedPxPerS * frameMs) / 1000;
  const stridePx = tuning.walkCycleS * tuning.speedPxPerS;

  /** Walks frame by frame and returns the walk phase at each footstep. */
  function walk(clock: CrewClock, tracker: FootstepTracker, frames: number, movedPx = stepPx) {
    const phases: number[] = [];
    for (let i = 0; i < frames; i += 1) {
      clock.advance(frameMs, true, tuning.walkCycleS, movedPx, tuning.speedPxPerS);
      if (tracker.landed(clock.stepCount, true)) {
        phases.push(clock.walkPhase);
      }
    }
    return phases;
  }

  it('steps twice per walk cycle while walking', () => {
    const clock = new CrewClock();
    const tracker = new FootstepTracker();
    tracker.landed(clock.stepCount, true);
    const frames = Math.ceil((2 * stridePx) / stepPx) + 1;
    expect(walk(clock, tracker, frames)).toHaveLength(4);
  });

  it('steps exactly as the hop touches the floor, so sound and legs never drift', () => {
    const clock = new CrewClock();
    const tracker = new FootstepTracker();
    tracker.landed(clock.stepCount, true);
    const peak = stepHop(0.25, 1, tuning.figureHeightMapPx).liftPx;
    const phases = walk(clock, tracker, 400);
    expect(phases.length).toBeGreaterThan(10);
    phases.forEach(phase => {
      expect(stepHop(phase, 1, tuning.figureHeightMapPx).liftPx).toBeLessThan(peak * 0.15);
    });
  });

  it('makes no step on the first look, while standing, or against a wall', () => {
    const clock = new CrewClock();
    const tracker = new FootstepTracker();
    expect(tracker.landed(clock.stepCount, true)).toBe(false);
    for (let i = 0; i < 120; i += 1) {
      clock.advance(frameMs, false, tuning.walkCycleS, 0, tuning.speedPxPerS);
      expect(tracker.landed(clock.stepCount, true)).toBe(false);
    }
    expect(walk(clock, tracker, 120, 0)).toHaveLength(0);
  });

  it('makes no step for a teleport (a spawn, a meeting or a kill snap)', () => {
    const clock = new CrewClock();
    const tracker = new FootstepTracker();
    tracker.landed(clock.stepCount, true);
    expect(walk(clock, tracker, 30, 2000)).toHaveLength(0);
  });

  it('makes no step while floating as a ghost or hidden in a vent', () => {
    const clock = new CrewClock();
    const tracker = new FootstepTracker();
    tracker.landed(clock.stepCount, false);
    for (let i = 0; i < 200; i += 1) {
      clock.advance(frameMs, true, tuning.walkCycleS, stepPx, tuning.speedPxPerS);
      expect(tracker.landed(clock.stepCount, false)).toBe(false);
    }
  });
});
