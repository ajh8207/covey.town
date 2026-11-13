// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  blueprintColours,
  blueprintShapes,
  insideOutline,
  outlineMiddle,
  roomLabel,
  roomHeadcounts,
  roomOfPoint,
  taskMarkers,
} from './ShipBlueprint';

/** A square outline, as Tiled stores polygon points: relative to the object's position. */
const square = (size: number) => [
  { x: 0, y: 0 },
  { x: size, y: 0 },
  { x: size, y: size },
  { x: 0, y: size },
];

const OBJECTS = [
  { name: 'UpperEngine', type: 'ShipRoom', x: 0, y: 0, polygon: square(100) },
  { name: 'MedBay', type: 'ShipRoom', x: 300, y: 0, polygon: square(100) },
  { name: 'CafeToUpperEngineHallway', type: 'ShipRoom', x: 100, y: 40, polygon: square(20) },
  { name: 'EmergencyButton', type: 'ShipRoom', x: 50, y: 50, polygon: square(5) },
  { name: 'Wall', type: '', x: 0, y: 0, polygon: square(10) },
  { name: 'Spawn', type: 'ShipRoom', x: 0, y: 0 },
];

describe('roomLabel', () => {
  it('Splits a name into words, in capitals', () => {
    expect(roomLabel('UpperEngine')).toBe('UPPER ENGINE');
    expect(roomLabel('Communications')).toBe('COMMUNICATIONS');
  });
  it('Keeps the names the ship writes as one word', () => {
    expect(roomLabel('MedBay')).toBe('MEDBAY');
    expect(roomLabel('O2')).toBe('O2');
  });
});

describe('outlineMiddle', () => {
  it('Finds the middle of a square, whichever way round it is drawn', () => {
    const points = square(10);
    expect(outlineMiddle(points)).toEqual({ x: 5, y: 5 });
    expect(outlineMiddle([...points].reverse())).toEqual({ x: 5, y: 5 });
  });
  it('Falls back to the average of the points for a flat outline', () => {
    const flat = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 8, y: 0 },
    ];
    expect(outlineMiddle(flat)).toEqual({ x: 4, y: 0 });
  });
});

describe('blueprintShapes', () => {
  const shapes = blueprintShapes(OBJECTS);
  it('Takes every room and hallway outline, and nothing else', () => {
    expect(shapes.map(shape => shape.name)).toEqual([
      'UpperEngine',
      'MedBay',
      'CafeToUpperEngineHallway',
    ]);
  });
  it('Names rooms but not hallways, in map pixels, with the name in the middle', () => {
    const [engine, , hallway] = shapes;
    expect(engine.label).toBe('UPPER ENGINE');
    expect(engine.labelAt).toEqual({ x: 50, y: 50 });
    expect(hallway.hallway).toBe(true);
    expect(hallway.label).toBeUndefined();
    expect(hallway.points[0]).toEqual({ x: 100, y: 40 });
  });
});

describe('roomOfPoint', () => {
  const shapes = blueprintShapes(OBJECTS);
  it('Gives the room a point is in', () => {
    expect(roomOfPoint({ x: 350, y: 50 }, shapes)).toBe('MEDBAY');
  });
  it('Gives the nearest room for a point in a hallway, never the hallway', () => {
    expect(roomOfPoint({ x: 110, y: 50 }, shapes)).toBe('UPPER ENGINE');
  });
  it('Is undefined with no rooms', () => {
    expect(roomOfPoint({ x: 0, y: 0 }, [])).toBeUndefined();
  });
});

describe('blueprintColours', () => {
  it('Is blue for a Crewmate and red for an Impostor, with black outlines for both', () => {
    const crew = blueprintColours(false);
    const impostor = blueprintColours(true);
    expect(crew.room & 0xff).toBeGreaterThan((crew.room >> 16) & 0xff);
    expect((impostor.room >> 16) & 0xff).toBeGreaterThan(impostor.room & 0xff);
    expect(crew.line).toBe(impostor.line);
  });
});

describe('taskMarkers', () => {
  const where: Record<string, { x: number; y: number }> = {
    SwipeCard: { x: 10, y: 20 },
    FixWiring1: { x: 30, y: 40 },
    FixWiring4: { x: 50, y: 60 },
  };
  const stationAt = (station: string) => where[station];

  it('Marks each station still to do, and drops a finished one', () => {
    const tasks = [
      {
        taskID: 'task-me-1',
        name: 'Fix Wiring',
        completed: false,
        stationIds: ['FixWiring1', 'FixWiring4'],
        completedStations: ['FixWiring1'],
        requiredCount: 2,
      },
      {
        taskID: 'task-me-2',
        name: 'Swipe Card',
        completed: true,
        stationIds: ['SwipeCard'],
        completedStations: ['SwipeCard'],
        requiredCount: 1,
      },
    ];
    expect(taskMarkers(tasks, stationAt)).toEqual([
      { station: 'FixWiring4', at: { x: 50, y: 60 } },
    ]);
  });
  it('Skips a station that is not on the map', () => {
    const tasks = [
      {
        taskID: 't',
        name: 'Lost',
        completed: false,
        stationIds: ['Nowhere'],
        completedStations: [],
        requiredCount: 1,
      },
    ];
    expect(taskMarkers(tasks, stationAt)).toEqual([]);
  });
});

describe('insideOutline', () => {
  it('Tells points inside an outline from points outside it', () => {
    expect(insideOutline({ x: 5, y: 5 }, square(10))).toBe(true);
    expect(insideOutline({ x: 15, y: 5 }, square(10))).toBe(false);
  });
});

describe('roomHeadcounts', () => {
  const shapes = blueprintShapes(OBJECTS);
  it('Counts the crewmates in each room, without saying who, and skips empty rooms', () => {
    const positions = [
      { x: 10, y: 10 },
      { x: 90, y: 90 },
      { x: 350, y: 50 },
    ];
    expect(roomHeadcounts(positions, shapes)).toEqual([
      { name: 'UpperEngine', at: { x: 50, y: 50 }, count: 2 },
      { name: 'MedBay', at: { x: 350, y: 50 }, count: 1 },
    ]);
  });
  it('Does not count crewmates in a hallway', () => {
    expect(roomHeadcounts([{ x: 110, y: 50 }], shapes)).toEqual([]);
  });
});
