// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { PlayerLocation } from '../../../types/CoveyTownSocket';
import {
  crewToDraw,
  CrewOnBoard,
  followTarget,
  LOBBY_SPAWN_GAP_PX,
  LOBBY_SPAWN_MARGIN_PX,
  lobbyFloor,
  lobbySpawnArea,
  MapBox,
  randomLobbySpot,
  REMOTE_SNAP_PX,
  shipLocation,
  shouldSendShipLocation,
} from './ShipMotion';

const standing: PlayerLocation = { x: 100, y: 200, rotation: 'front', moving: false };

/** A fixed list of "random" numbers, repeated, so a test can pick the spots tried. */
function numbers(...values: number[]): () => number {
  let next = 0;
  return () => {
    const value = values[next % values.length];
    next += 1;
    return value;
  };
}

// The lobby's colliders in skeld.json (Nov 11).
const westLockers = { x: 4320, y: 348, width: 80, height: 374 };
const eastLockers = { x: 5020, y: 348, width: 80, height: 374 };
const BENCHES = [
  { x: 4440, y: 500, width: 160, height: 92 },
  { x: 4800, y: 500, width: 160, height: 92 },
];
// The back wall's face above the lobby, and the walls around it.
const WALL_FACE = [
  { x: 4289, y: 256 },
  { x: 4290, y: 384 },
  { x: 4448, y: 225 },
  { x: 4961, y: 225 },
  { x: 5120, y: 384 },
  { x: 5120, y: 256 },
  { x: 4961, y: 97 },
  { x: 4448, y: 97 },
];
const WALLS = [
  { x: 4224, y: 256, width: 64, height: 576 },
  { x: 5120, y: 256, width: 64, height: 576 },
  { x: 4448, y: 32, width: 512, height: 64 },
  { x: 4288, y: 832, width: 320, height: 64 },
  { x: 4800, y: 832, width: 320, height: 64 },
];
// The player's collider is 72 x 78, centred on its position.
const HALF_WIDTH = 36;
const HALF_HEIGHT = 39;

describe('lobbyFloor', () => {
  it('Is the wooden floor between the lockers, from the back wall to the bottom wall', () => {
    expect(lobbyFloor(westLockers, eastLockers, WALL_FACE, WALLS)).toEqual({
      x: 4400,
      y: 225,
      width: 620,
      height: 607,
    });
  });
  it('Gives no floor when the map lacks the back wall or the bottom wall', () => {
    expect(lobbyFloor(westLockers, eastLockers, [], WALLS)).toBeUndefined();
    expect(lobbyFloor(westLockers, eastLockers, WALL_FACE, [])).toBeUndefined();
  });
});

describe('lobbySpawnArea', () => {
  it('Shrinks the floor by half a player and a margin, and grows the benches the same', () => {
    const floor = { x: 0, y: 0, width: 500, height: 400 };
    const area = lobbySpawnArea(floor, [{ x: 100, y: 100, width: 50, height: 50 }]);
    const padX = HALF_WIDTH + LOBBY_SPAWN_MARGIN_PX;
    const padY = HALF_HEIGHT + LOBBY_SPAWN_MARGIN_PX;
    expect(area.box).toEqual({ x: padX, y: padY, width: 500 - 2 * padX, height: 400 - 2 * padY });
    expect(area.blocked).toEqual([
      { x: 100 - padX, y: 100 - padY, width: 50 + 2 * padX, height: 50 + 2 * padY },
    ]);
  });
});

describe('randomLobbySpot', () => {
  const area = { box: { x: 1000, y: 500, width: 400, height: 200 }, blocked: [] };
  it('Maps the random numbers onto the spawn box', () => {
    expect(randomLobbySpot(area, [], numbers(0, 0))).toEqual({ x: 1000, y: 500 });
    expect(randomLobbySpot(area, [], numbers(1, 1))).toEqual({ x: 1400, y: 700 });
    expect(randomLobbySpot(area, [], numbers(0.5, 0.25))).toEqual({ x: 1200, y: 550 });
  });
  it('Never spawns on furniture', () => {
    const benchInMiddle = { ...area, blocked: [{ x: 1150, y: 550, width: 100, height: 100 }] };
    // The first try is on the bench; the second, in the corner, is free.
    expect(randomLobbySpot(benchInMiddle, [], numbers(0.5, 0.5, 0, 0))).toEqual({
      x: 1000,
      y: 500,
    });
  });
  it('Skips a spot too close to someone already there', () => {
    const spot = randomLobbySpot(area, [{ x: 1000, y: 500 }], numbers(0, 0, 1, 1));
    expect(spot).toEqual({ x: 1400, y: 700 });
  });
  it('Takes the roomiest spot when the lobby is too full', () => {
    const crowd = [
      { x: 1000, y: 500 },
      { x: 1100, y: 500 },
    ];
    // Only two spots are ever tried: one on a crewmate, one 50 px from both.
    const spot = randomLobbySpot(area, crowd, numbers(0, 0, 50 / 400, 0));
    expect(spot).toEqual({ x: 1050, y: 500 });
  });
  it('Falls back to the bottom middle when every try lands on furniture', () => {
    const allBlocked = { ...area, blocked: [area.box] };
    expect(randomLobbySpot(allBlocked, [])).toEqual({ x: 1200, y: 700 });
  });
  it('Puts every crewmate on the open wooden floor of the real lobby', () => {
    const floor = lobbyFloor(westLockers, eastLockers, WALL_FACE, WALLS);
    expect(floor).toBeDefined();
    const lobby = lobbySpawnArea(floor as MapBox, BENCHES);
    const others: Array<{ x: number; y: number }> = [];
    const overlaps = (spot: { x: number; y: number }, box: MapBox) =>
      spot.x + HALF_WIDTH > box.x &&
      spot.x - HALF_WIDTH < box.x + box.width &&
      spot.y + HALF_HEIGHT > box.y &&
      spot.y - HALF_HEIGHT < box.y + box.height;
    for (let i = 0; i < 200; i += 1) {
      const spot = randomLobbySpot(lobby, others.slice(-9));
      expect(spot.x - HALF_WIDTH).toBeGreaterThan(westLockers.x + westLockers.width);
      expect(spot.x + HALF_WIDTH).toBeLessThan(eastLockers.x);
      expect(spot.y - HALF_HEIGHT).toBeGreaterThan(225);
      expect(spot.y + HALF_HEIGHT).toBeLessThan(832);
      BENCHES.forEach(bench => expect(overlaps(spot, bench)).toBe(false));
      others.push(spot);
    }
    // Spread over the whole floor, above the benches as well as below them.
    expect(others.some(spot => spot.y < 500)).toBe(true);
    expect(others.some(spot => spot.y > 592)).toBe(true);
  });
  it('Spaces a crewmate at least the gap from another when there is room', () => {
    const spot = randomLobbySpot(area, [{ x: 1200, y: 600 }]);
    expect(Math.hypot(spot.x - 1200, spot.y - 600)).toBeGreaterThanOrEqual(LOBBY_SPAWN_GAP_PX);
  });
});

describe('shipLocation', () => {
  it('Faces the way the player walks, sideways winning a diagonal', () => {
    expect(shipLocation(0, 0, -1, 0).rotation).toBe('left');
    expect(shipLocation(0, 0, 1, 0).rotation).toBe('right');
    expect(shipLocation(0, 0, 0, -1).rotation).toBe('back');
    expect(shipLocation(0, 0, 0, 1).rotation).toBe('front');
    expect(shipLocation(0, 0, 0.7, 0.7).rotation).toBe('right');
  });
  it('Keeps the last facing while standing, and says whether the player walks', () => {
    expect(shipLocation(0, 0, 0, 0, 'left')).toEqual({
      x: 0,
      y: 0,
      rotation: 'left',
      moving: false,
    });
    expect(shipLocation(0, 0, 1, 0).moving).toBe(true);
  });
  it('Rounds the position to whole pixels', () => {
    expect(shipLocation(10.4, 20.6, 0, 0)).toMatchObject({ x: 10, y: 21 });
  });
});

describe('shouldSendShipLocation', () => {
  it('Sends the first location', () => {
    expect(shouldSendShipLocation(undefined, standing)).toBe(true);
  });
  it('Sends a start, a stop and a turn at once', () => {
    const walking = { ...standing, moving: true };
    expect(shouldSendShipLocation(standing, walking)).toBe(true);
    expect(shouldSendShipLocation(walking, standing)).toBe(true);
    expect(shouldSendShipLocation(walking, { ...walking, rotation: 'left' })).toBe(true);
  });
  it('Leaves the resending while walking to the heartbeat', () => {
    const walking = { ...standing, moving: true };
    expect(shouldSendShipLocation(walking, { ...walking, x: 140 })).toBe(false);
  });
  it('Sends nothing more while standing still, unless the player was moved', () => {
    expect(shouldSendShipLocation(standing, { ...standing })).toBe(false);
    expect(shouldSendShipLocation(standing, { ...standing, y: 260 })).toBe(true);
  });
});

describe('crewToDraw', () => {
  const lobby: CrewOnBoard = {
    ourID: 'me',
    sessionPlayerIDs: ['me', 'red', 'blue', 'green'],
    knownIDs: new Set(['me', 'red', 'blue', 'green']),
    inMatch: false,
    deadIDs: new Set(),
    viewerIsGhost: false,
  };

  it('Draws everyone else in the lobby, never this player', () => {
    expect(crewToDraw(lobby)).toEqual([
      { id: 'red', ghost: false },
      { id: 'blue', ghost: false },
      { id: 'green', ghost: false },
    ]);
  });
  it('Draws only players the server told this browser about', () => {
    expect(crewToDraw({ ...lobby, knownIDs: new Set(['me', 'blue']) })).toEqual([
      { id: 'blue', ghost: false },
    ]);
  });
  it('Never draws a ghost for a living player, even one still known', () => {
    const match = { ...lobby, inMatch: true, deadIDs: new Set(['red']) };
    expect(crewToDraw(match).map(each => each.id)).toEqual(['blue', 'green']);
  });
  it('Shows a ghost everyone, the other ghosts see-through', () => {
    const match = { ...lobby, inMatch: true, deadIDs: new Set(['red', 'me']), viewerIsGhost: true };
    expect(crewToDraw(match)).toEqual([
      { id: 'red', ghost: true },
      { id: 'blue', ghost: false },
      { id: 'green', ghost: false },
    ]);
  });
  it('Ignores the dead list outside a match', () => {
    expect(crewToDraw({ ...lobby, deadIDs: new Set(['red']) })).toHaveLength(3);
  });
});

describe('followTarget', () => {
  it('Places a crewmate drawn for the first time at once', () => {
    expect(followTarget(undefined, standing, 16)).toMatchObject({ x: 100, y: 200 });
  });
  it('Jumps a crewmate who is far away (a teleport)', () => {
    const far = { x: standing.x + REMOTE_SNAP_PX + 1, y: standing.y };
    expect(followTarget(far, standing, 16)).toMatchObject({ x: 100, y: 200 });
  });
  it('Glides towards the newest position, walking until caught up', () => {
    const pose = followTarget({ x: 0, y: 200 }, standing, 16);
    expect(pose.x).toBeGreaterThan(0);
    expect(pose.x).toBeLessThan(100);
    expect(pose.walking).toBe(true);
    expect(pose.intentX).toBe(1);
  });
  it('Catches up within a few frames and stops walking', () => {
    let pose = followTarget({ x: 0, y: 200 }, standing, 16);
    for (let frame = 0; frame < 60; frame += 1) {
      pose = followTarget({ x: pose.x, y: pose.y }, standing, 16);
    }
    expect(pose.x).toBeCloseTo(100, 0);
    expect(pose.walking).toBe(false);
  });
  it('Faces the way the server says they face', () => {
    const left = { ...standing, rotation: 'left' as const, moving: true };
    expect(followTarget({ x: 100, y: 200 }, left, 16).intentX).toBe(-1);
  });
  it('Does not move a crewmate on a frame with no time', () => {
    expect(followTarget({ x: 0, y: 200 }, standing, 0).x).toBe(0);
  });
});
