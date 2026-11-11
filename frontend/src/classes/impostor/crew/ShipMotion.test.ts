// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { PlayerLocation } from '../../../types/CoveyTownSocket';
import {
  crewToDraw,
  CrewOnBoard,
  followTarget,
  LOBBY_SPAWN_GAP_PX,
  lobbyFloorCentre,
  lobbySpawnSpot,
  REMOTE_SNAP_PX,
  shipLocation,
  shouldSendShipLocation,
} from './ShipMotion';

const standing: PlayerLocation = { x: 100, y: 200, rotation: 'front', moving: false };

describe('lobbySpawnSpot', () => {
  const spawn = { x: 1000, y: 500 };
  it('Puts the first crewmate on the spawn point and the next ones beside them', () => {
    expect(lobbySpawnSpot(spawn, 0)).toEqual(spawn);
    expect(lobbySpawnSpot(spawn, 1)).toEqual({ x: 1000 - LOBBY_SPAWN_GAP_PX, y: 500 });
    expect(lobbySpawnSpot(spawn, 2)).toEqual({ x: 1000 + LOBBY_SPAWN_GAP_PX, y: 500 });
  });
  it('Starts a new row below after five', () => {
    expect(lobbySpawnSpot(spawn, 5)).toEqual({ x: 1000, y: 500 + LOBBY_SPAWN_GAP_PX });
  });
  it('Gives ten crewmates ten different spots', () => {
    const spots = Array.from({ length: 10 }, (_unused, index) => lobbySpawnSpot(spawn, index));
    expect(new Set(spots.map(spot => `${spot.x},${spot.y}`)).size).toBe(10);
  });
  it('Treats a missing place (-1) as the first', () => {
    expect(lobbySpawnSpot(spawn, -1)).toEqual(spawn);
  });
});

describe('lobbyFloorCentre', () => {
  // The lobby's colliders in skeld.json (Nov 10).
  const west = { x: 4320, y: 348, width: 80, height: 374 };
  const east = { x: 5020, y: 348, width: 80, height: 374 };
  const benches = [
    { x: 4440, y: 500, width: 160, height: 92 },
    { x: 4800, y: 500, width: 160, height: 92 },
  ];
  // The player's collider is 72 x 78, centred on its position; the bottom wall starts at 832.
  const halfWidth = 36;
  const halfHeight = 39;

  it('Centres between the lockers, below the benches', () => {
    expect(lobbyFloorCentre(west, east, benches)).toEqual({ x: 4710, y: 662 });
  });
  it('Keeps all ten boarding spots on the open floor', () => {
    const centre = lobbyFloorCentre(west, east, benches);
    for (let index = 0; index < 10; index += 1) {
      const spot = lobbySpawnSpot(centre, index);
      expect(spot.x - halfWidth).toBeGreaterThan(west.x + west.width);
      expect(spot.x + halfWidth).toBeLessThan(east.x);
      expect(spot.y - halfHeight).toBeGreaterThan(592);
      expect(spot.y + halfHeight).toBeLessThan(832);
    }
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
