// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  SHIP_MOVEMENT_SPEED_PX_PER_S,
  TOWN_MOVEMENT_SPEED_PX_PER_S,
} from '../src/town/impostor/movement/MovementSpeeds';
import {
  BOT_TICK_MS,
  MAX_BOT_COUNT,
  MAX_STEP_MS,
  WalkBox,
  WalkerState,
  botRandom,
  createWalker,
  defaultBotOptions,
  parseBotOptions,
  parseWalkBox,
  relocateWalker,
  resolveTownID,
  stepWalker,
  summaryLines,
  walkSpeed,
} from './botPlanner';

const walkBox: WalkBox = { centerX: 1000, centerY: 500, half: 100 };

describe('parseBotOptions', () => {
  it('uses the documented defaults when nothing is given', () => {
    const options = parseBotOptions([], {});
    expect(options).toEqual({ ...defaultBotOptions, help: false });
    expect(options.bots).toBe(3);
    expect(options.url).toBe('http://localhost:8081');
  });

  it('reads flags, including the box and the switches', () => {
    const options = parseBotOptions(
      ['--bots', '5', '--prefix', 'Zed', '--join-game', '--box', '10,20,30', '--duration', '0'],
      {},
    );
    expect(options.bots).toBe(5);
    expect(options.prefix).toBe('Zed');
    expect(options.joinGame).toBe(true);
    expect(options.box).toEqual({ centerX: 10, centerY: 20, half: 30 });
    expect(options.durationS).toBe(0);
  });

  it('reads environment variables, and a flag wins over the environment', () => {
    const env = { BOT_COUNT: '7', BOT_TOWN: 'abc', BOT_JOIN_GAME: 'true', BOT_ARCADE: 'arc-1' };
    const options = parseBotOptions(['--bots', '2'], env);
    expect(options.bots).toBe(2);
    expect(options.town).toBe('abc');
    expect(options.joinGame).toBe(true);
    expect(options.arcade).toBe('arc-1');
  });

  it('treats --start-game as joining the game too', () => {
    const options = parseBotOptions(['--start-game'], {});
    expect(options.startGame).toBe(true);
    expect(options.joinGame).toBe(true);
  });

  it('reports --help without running', () => {
    expect(parseBotOptions(['--help'], {}).help).toBe(true);
  });

  it.each([
    [['--bots', '0'], 'bots must be'],
    [['--bots', '2.5'], 'bots must be'],
    [['--bots', String(MAX_BOT_COUNT + 1)], 'bots must be'],
    [['--bots', 'many'], 'must be a number'],
    [['--bots'], 'needs a value'],
    [['--nope', '1'], 'unknown option'],
    [['bots'], 'unexpected argument'],
    [['--box', '1,2'], 'box must be'],
    [['--box', '1,2,0'], 'positive'],
    [['--duration', '-1'], 'duration'],
    [['--speed-fraction', '0'], 'speed-fraction'],
    [['--speed-fraction', '1.5'], 'speed-fraction'],
  ])('rejects %j', (argv, message) => {
    expect(() => parseBotOptions(argv, {})).toThrow(message);
  });

  it('rejects a bad boolean in the environment', () => {
    expect(() => parseBotOptions([], { BOT_JOIN_GAME: 'maybe' })).toThrow('true or false');
  });
});

describe('parseWalkBox', () => {
  it('reads x,y,half', () => {
    expect(parseWalkBox('1.5,-2,3')).toEqual({ centerX: 1.5, centerY: -2, half: 3 });
  });
});

describe('resolveTownID', () => {
  const towns = [
    { townID: 'id-1', friendlyName: 'DEBUG_TOWN' },
    { townID: 'id-2', friendlyName: 'Other' },
  ];

  it('finds a town by ID or by friendly name', () => {
    expect(resolveTownID(towns, 'id-2')).toBe('id-2');
    expect(resolveTownID(towns, 'DEBUG_TOWN')).toBe('id-1');
  });

  it('returns undefined when nothing matches', () => {
    expect(resolveTownID(towns, 'missing')).toBeUndefined();
  });
});

describe('walkSpeed', () => {
  it('is a fraction of the server limit for the mode', () => {
    expect(walkSpeed('town', 0.8)).toBeCloseTo(TOWN_MOVEMENT_SPEED_PX_PER_S * 0.8);
    expect(walkSpeed('ship', 0.5)).toBeCloseTo(SHIP_MOVEMENT_SPEED_PX_PER_S * 0.5);
  });

  it('never exceeds the limit, whatever the fraction', () => {
    expect(walkSpeed('town', 3)).toBe(TOWN_MOVEMENT_SPEED_PX_PER_S);
    expect(walkSpeed('ship', 1)).toBe(SHIP_MOVEMENT_SPEED_PX_PER_S);
    expect(walkSpeed('ship', -1)).toBe(0);
  });
});

describe('walk planner', () => {
  const insideBox = (x: number, y: number, box: WalkBox) =>
    Math.abs(x - box.centerX) <= box.half + 1e-9 && Math.abs(y - box.centerY) <= box.half + 1e-9;

  it('starts inside the box, standing', () => {
    const rng = botRandom('t', 1);
    for (let i = 0; i < 50; i += 1) {
      const walker = createWalker(walkBox, rng);
      expect(insideBox(walker.x, walker.y, walkBox)).toBe(true);
      expect(walker.moving).toBe(false);
    }
  });

  it.each([
    ['town', TOWN_MOVEMENT_SPEED_PX_PER_S],
    ['ship', SHIP_MOVEMENT_SPEED_PX_PER_S],
  ] as const)('never moves faster than the %s limit, diagonals included', (mode, limit) => {
    const rng = botRandom('speed', 2);
    let walker = createWalker(walkBox, rng);
    const speed = walkSpeed(mode, 1);
    for (let step = 0; step < 5000; step += 1) {
      const next = stepWalker(walker, walkBox, speed, BOT_TICK_MS, rng);
      const moved = Math.hypot(next.x - walker.x, next.y - walker.y);
      expect(moved).toBeLessThanOrEqual((limit * BOT_TICK_MS) / 1000 + 1e-9);
      expect(insideBox(next.x, next.y, walkBox)).toBe(true);
      walker = next;
    }
  });

  it('actually walks and sometimes stands still', () => {
    const rng = botRandom('mix', 3);
    let walker = createWalker(walkBox, rng);
    let movingSteps = 0;
    let standingSteps = 0;
    for (let step = 0; step < 3000; step += 1) {
      walker = stepWalker(walker, walkBox, 140, BOT_TICK_MS, rng);
      if (walker.moving) movingSteps += 1;
      else standingSteps += 1;
    }
    expect(movingSteps).toBeGreaterThan(500);
    expect(standingSteps).toBeGreaterThan(0);
  });

  it('caps one long step at MAX_STEP_MS so a stalled timer cannot jump', () => {
    const rng = botRandom('cap', 4);
    const start: WalkerState = {
      x: 900,
      y: 500,
      rotation: 'front',
      moving: false,
      target: { x: 1100, y: 500 },
      pauseMs: 0,
    };
    const next = stepWalker(start, walkBox, 100, 60000, rng);
    expect(next.x - start.x).toBeCloseTo((100 * MAX_STEP_MS) / 1000);
  });

  it('faces the way it walks', () => {
    const rng = () => 0.5;
    const base: WalkerState = { x: 0, y: 0, rotation: 'front', moving: false, pauseMs: 0 };
    const face = (tx: number, ty: number) =>
      stepWalker({ ...base, target: { x: tx, y: ty } }, walkBox, 10, BOT_TICK_MS, rng).rotation;
    expect(face(100, 10)).toBe('right');
    expect(face(-100, 10)).toBe('left');
    expect(face(10, 100)).toBe('front');
    expect(face(10, -100)).toBe('back');
  });

  it('stands still while paused and then counts the pause down', () => {
    const rng = () => 0.5;
    const paused: WalkerState = { x: 5, y: 6, rotation: 'left', moving: true, pauseMs: 150 };
    const first = stepWalker(paused, walkBox, 140, BOT_TICK_MS, rng);
    expect(first).toMatchObject({ x: 5, y: 6, moving: false, pauseMs: 50 });
    expect(stepWalker(first, walkBox, 140, BOT_TICK_MS, rng).pauseMs).toBe(0);
  });

  it('walks back into the box from outside it', () => {
    const rng = botRandom('back', 5);
    let walker = relocateWalker(createWalker(walkBox, rng), 5000, 5000);
    expect(walker.target).toBeUndefined();
    for (let step = 0; step < 4000 && !insideBox(walker.x, walker.y, walkBox); step += 1) {
      walker = stepWalker(walker, walkBox, 4000, BOT_TICK_MS, rng);
    }
    expect(insideBox(walker.x, walker.y, walkBox)).toBe(true);
  });

  it('does not change the state it is given', () => {
    const rng = botRandom('pure', 6);
    const walker = createWalker(walkBox, rng);
    const copy = JSON.parse(JSON.stringify(walker));
    stepWalker(walker, walkBox, 140, BOT_TICK_MS, rng);
    expect(walker).toEqual(copy);
  });
});

describe('botRandom', () => {
  it('repeats for the same seed and bot, and differs between bots', () => {
    const a = botRandom('seed', 1);
    const b = botRandom('seed', 1);
    const c = botRandom('seed', 2);
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect([c(), c(), c()]).not.toEqual(first);
  });
});

describe('summaryLines', () => {
  it('gives one sorted line per event type', () => {
    const counts = new Map([
      ['playerMoved', 12],
      ['initialize', 3],
    ]);
    expect(summaryLines('received', counts)).toEqual([
      'received initialize x3',
      'received playerMoved x12',
    ]);
  });
});
