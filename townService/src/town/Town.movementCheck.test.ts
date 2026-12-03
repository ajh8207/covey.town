// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { DeepMockProxy, mockDeep, mockReset } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import AgoraVideo from '../lib/AgoraVideo';
import { getEventListener, MockedPlayer, mockPlayer } from '../TestUtils';
import {
  ForceMovePayload,
  Player as PlayerModel,
  PlayerID,
  TownEmitter,
} from '../types/CoveyTownSocket';
import FakeClock from './impostor/FakeClock';
import { FORCE_MOVE_ACK_TIMEOUT_MS } from './impostor/movement/ForceMoveTracker';
import { SHIP_MOVEMENT_SPEED_PX_PER_S } from './impostor/movement/MovementSpeeds';
import Town from './Town';

const mockVideoClient = mockDeep<AgoraVideo>();
jest.spyOn(AgoraVideo, 'getInstance').mockReturnValue(mockVideoClient);

/** Ship coordinates, far from every town area (the ship is 9888 x 7264) */
const spawn = { x: 5000, y: 4000 };
const HEARTBEAT_MS = 100;
const STEP_PX = (SHIP_MOVEMENT_SPEED_PX_PER_S * HEARTBEAT_MS) / 1000;

describe('Town speed check for players in the match (DS-6)', () => {
  const townEmitter: DeepMockProxy<TownEmitter> = mockDeep<TownEmitter>();
  let clock: FakeClock;
  let town: Town;
  let alice: MockedPlayer;
  let bob: MockedPlayer;
  let carol: MockedPlayer;

  function idOf(mockedPlayer: MockedPlayer): PlayerID {
    if (!mockedPlayer.player) {
      throw new Error('Mocked player was not added to the town');
    }
    return mockedPlayer.player.id;
  }

  /** Everything sent to anyone, by any route (own socket, room, whole town), as [event, payload] */
  function everythingSent(): Array<[string, unknown]> {
    const routes = [alice, bob, carol].flatMap(eachPlayer => [
      eachPlayer.socket.emit.mock.calls,
      eachPlayer.socketToRoomMock.emit.mock.calls,
    ]);
    return [...routes, townEmitter.emit.mock.calls].flatMap(calls =>
      calls.map(eachCall => [eachCall[0] as string, eachCall[1]] as [string, unknown]),
    );
  }

  /** The `playerMoved` models about `subject` that were sent to anyone, oldest first */
  function movesSentAbout(subject: MockedPlayer): PlayerModel[] {
    return everythingSent()
      .filter(([event]) => event === 'playerMoved')
      .map(([, model]) => model as PlayerModel)
      .filter(eachModel => eachModel.id === idOf(subject));
  }

  /** The `forceMove` payloads sent to `viewer`'s own socket, oldest first */
  function forceMovesSentTo(viewer: MockedPlayer): ForceMovePayload[] {
    return viewer.socket.emit.mock.calls
      .filter(eachCall => eachCall[0] === 'forceMove')
      .map(eachCall => eachCall[1] as ForceMovePayload);
  }

  function ackLatest(who: MockedPlayer): void {
    const forceMoves = forceMovesSentTo(who);
    getEventListener(who.socket, 'forceMoveAck')(forceMoves[forceMoves.length - 1].seq);
  }

  /** The server puts a player somewhere (a spawn, a meeting seat) and the client acknowledges */
  function placeAt(who: MockedPlayer, x: number, y: number): void {
    town.forceMove(idOf(who), { x, y }, 'SPAWN');
    ackLatest(who);
  }

  /** What the server last accepted for a player */
  function recordedPosition(who: MockedPlayer): { x: number; y: number } | undefined {
    const recorded = town.lastRecordedPositionOf(idOf(who));
    return recorded && { x: recorded.location.x, y: recorded.location.y };
  }

  function clearSentEvents(): void {
    for (const eachPlayer of [alice, bob, carol]) {
      eachPlayer.socket.emit.mockClear();
      eachPlayer.socketToRoomMock.emit.mockClear();
    }
    mockReset(townEmitter);
  }

  beforeEach(async () => {
    clock = new FakeClock(1000000);
    town = new Town(nanoid(), false, nanoid(), townEmitter, clock);
    alice = mockPlayer(town.townID);
    bob = mockPlayer(town.townID);
    carol = mockPlayer(town.townID);
    alice.player = await town.addPlayer(alice.userName, alice.socket);
    bob.player = await town.addPlayer(bob.userName, bob.socket);
    carol.player = await town.addPlayer(carol.userName, carol.socket);
    // Alice and Bob are in the match, on the ship; Carol is an ordinary town player
    town.setPlayersInMatch([idOf(alice), idOf(bob)]);
    placeAt(alice, spawn.x, spawn.y);
    placeAt(bob, spawn.x + 100, spawn.y);
    clearSentEvents();
  });

  describe('Honest walking is never refused', () => {
    it('Accepts a full-speed walk, one heartbeat at a time, and tells everyone each step', () => {
      for (let beat = 1; beat <= 100; beat += 1) {
        clock.advance(HEARTBEAT_MS);
        alice.moveTo(spawn.x + STEP_PX * beat, spawn.y, 'right', true);
      }
      expect(recordedPosition(alice)).toEqual({ x: spawn.x + STEP_PX * 100, y: spawn.y });
      expect(movesSentAbout(alice).length).toBeGreaterThanOrEqual(100);
      expect(forceMovesSentTo(alice)).toEqual([]);
    });
    it('Accepts a full-speed diagonal walk', () => {
      const axisStepPx = STEP_PX / Math.SQRT2;
      for (let beat = 1; beat <= 100; beat += 1) {
        clock.advance(HEARTBEAT_MS);
        alice.moveTo(spawn.x + axisStepPx * beat, spawn.y - axisStepPx * beat, 'right', true);
      }
      expect(forceMovesSentTo(alice)).toEqual([]);
      expect(recordedPosition(alice)?.x).toBeCloseTo(spawn.x + axisStepPx * 100);
    });
    it('Accepts a walk whose moves arrive unevenly, even two in the same millisecond', () => {
      const arrivalGapsMs = [20, 180, 0, 100, 250, 0, 0, 90, 160, 100, 40, 160];
      let walkedMs = 0;
      for (const gap of arrivalGapsMs) {
        clock.advance(gap);
        // The client sent its positions on the 100 ms heartbeat; the network bunched them up
        walkedMs += HEARTBEAT_MS;
        alice.moveTo(spawn.x + (SHIP_MOVEMENT_SPEED_PX_PER_S * walkedMs) / 1000, spawn.y, 'right');
      }
      expect(forceMovesSentTo(alice)).toEqual([]);
      expect(recordedPosition(alice)?.x).toBeCloseTo(
        spawn.x + (SHIP_MOVEMENT_SPEED_PX_PER_S * walkedMs) / 1000,
      );
    });
    it('Accepts turning and stopping on the spot, and tells everyone', () => {
      alice.moveTo(spawn.x, spawn.y, 'left', true);
      alice.moveTo(spawn.x, spawn.y, 'back', true);
      alice.moveTo(spawn.x, spawn.y, 'back', false);
      expect(movesSentAbout(alice).map(each => each.location.moving)).toEqual([true, true, false]);
      expect(forceMovesSentTo(alice)).toEqual([]);
    });
  });

  describe('A jump that no walk could make', () => {
    const jumpTo = { x: spawn.x + 3000, y: spawn.y };

    it('Is not recorded, not applied and not sent to anyone', () => {
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(jumpTo.x, jumpTo.y, 'right', true);
      expect(alice.player?.location.x).toBe(spawn.x);
      expect(recordedPosition(alice)).toEqual(spawn);
      expect(movesSentAbout(alice).filter(each => each.location.x === jumpTo.x)).toEqual([]);
      for (const [event, payload] of everythingSent()) {
        if (event === 'playerMoved') {
          expect((payload as PlayerModel).location.x).not.toBe(jumpTo.x);
        }
      }
    });
    it('Sends the player alone a forceMove back to the last accepted position', () => {
      alice.moveTo(spawn.x + STEP_PX, spawn.y, 'right', true);
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(jumpTo.x, jumpTo.y, 'right', true);
      expect(forceMovesSentTo(alice)).toEqual([
        {
          location: { x: spawn.x + STEP_PX, y: spawn.y, moving: false },
          seq: 2,
          reason: 'SPAWN',
        },
      ]);
      expect(forceMovesSentTo(bob)).toEqual([]);
      expect(forceMovesSentTo(carol)).toEqual([]);
    });
    it('Tells the others the player stands still where they were, not that they jumped', () => {
      alice.moveTo(spawn.x + STEP_PX, spawn.y, 'right', true);
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(jumpTo.x, jumpTo.y, 'right', true);
      const last = movesSentAbout(alice).pop();
      expect(last?.location).toMatchObject({ x: spawn.x + STEP_PX, y: spawn.y, moving: false });
    });
    it('Is refused for 900 px in one heartbeat, which takes over two seconds to walk', () => {
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(spawn.x + 900, spawn.y, 'right', true);
      expect(recordedPosition(alice)).toEqual(spawn);
      expect(forceMovesSentTo(alice)).toHaveLength(1);
    });
    it('Is refused after a long pause too: standing still does not store up a teleport', () => {
      clock.advance(10 * 60 * 1000);
      alice.moveTo(jumpTo.x, jumpTo.y, 'right', true);
      expect(recordedPosition(alice)).toEqual(spawn);
      expect(forceMovesSentTo(alice)).toHaveLength(1);
    });
    it('Moves the player on the server back too, so the kill range uses the right place', () => {
      alice.moveTo(jumpTo.x, jumpTo.y, 'right', true);
      expect(town.estimatedLocationOf(idOf(alice))).toMatchObject(spawn);
    });
    // A position that is not a number never reaches the speed check: the input check (G19)
    // drops the whole move first, so nothing is stored and no correction is needed
    it('Is refused for a position that is not a number, and never stored', () => {
      alice.moveTo(Number.NaN, spawn.y, 'right', true);
      expect(recordedPosition(alice)).toEqual(spawn);
      expect(forceMovesSentTo(alice)).toHaveLength(0);
      expect(alice.player?.location.x).toBe(spawn.x);
    });
    it('Is refused for a position sent as a string', () => {
      alice.moveTo('6000' as unknown as number, spawn.y, 'right', true);
      expect(recordedPosition(alice)).toEqual(spawn);
      expect(forceMovesSentTo(alice)).toHaveLength(0);
    });
  });

  describe('After the correction', () => {
    const jumpTo = { x: spawn.x + 3000, y: spawn.y };

    beforeEach(() => {
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(jumpTo.x, jumpTo.y, 'right', true);
      clearSentEvents();
    });

    it('Ignores the player until they acknowledge: corrected once, not 100 times', () => {
      for (let i = 0; i < 100; i += 1) {
        alice.moveTo(jumpTo.x + i, jumpTo.y, 'right', true);
      }
      expect(everythingSent()).toEqual([]);
    });
    it('Accepts an honest walk from the corrected position once they acknowledge', () => {
      getEventListener(alice.socket, 'forceMoveAck')(2);
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(spawn.x + STEP_PX, spawn.y, 'right', true);
      expect(recordedPosition(alice)).toEqual({ x: spawn.x + STEP_PX, y: spawn.y });
      expect(forceMovesSentTo(alice)).toEqual([]);
    });
    it('Refuses the same jump again after the acknowledgement: no free jump', () => {
      getEventListener(alice.socket, 'forceMoveAck')(2);
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(jumpTo.x, jumpTo.y, 'right', true);
      expect(recordedPosition(alice)).toEqual(spawn);
      expect(forceMovesSentTo(alice)).toHaveLength(1);
    });
    it('Refuses the jump again when the acknowledgement never comes and the wait runs out', () => {
      clock.advance(FORCE_MOVE_ACK_TIMEOUT_MS);
      alice.moveTo(jumpTo.x, jumpTo.y, 'right', true);
      expect(recordedPosition(alice)).toEqual(spawn);
      expect(forceMovesSentTo(alice)).toHaveLength(1);
    });
    it('Does not refill the allowance: repeated jumps of 300 px cannot be made at will', () => {
      // 380 px at once is the most a rested player may hop (about a second of walking)
      getEventListener(alice.socket, 'forceMoveAck')(2);
      alice.moveTo(spawn.x + 380, spawn.y, 'right', true);
      expect(recordedPosition(alice)?.x).toBe(spawn.x + 380);
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        alice.moveTo(spawn.x + 380 + 300, spawn.y, 'right', true);
        const forceMoves = forceMovesSentTo(alice);
        getEventListener(alice.socket, 'forceMoveAck')(forceMoves[forceMoves.length - 1].seq);
      }
      expect(recordedPosition(alice)?.x).toBe(spawn.x + 380);
    });
  });

  describe('Moves the server ordered', () => {
    it('Are never refused, whatever the distance', () => {
      placeAt(alice, 9000, 7000);
      expect(recordedPosition(alice)).toEqual({ x: 9000, y: 7000 });
      expect(alice.player?.location).toMatchObject({ x: 9000, y: 7000 });
    });
    it('Are the new place to walk from: a move after the acknowledgement is accepted', () => {
      placeAt(alice, 9000, 7000);
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(9000 + STEP_PX, 7000, 'right', true);
      expect(recordedPosition(alice)).toEqual({ x: 9000 + STEP_PX, y: 7000 });
    });
    it('Make a move from the old place a jump', () => {
      placeAt(alice, 9000, 7000);
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(spawn.x + STEP_PX, spawn.y, 'right', true);
      expect(recordedPosition(alice)).toEqual({ x: 9000, y: 7000 });
    });
    it('Let the player walk at full speed right after a meeting teleport', () => {
      placeAt(alice, 4749, 1744);
      for (let beat = 1; beat <= 50; beat += 1) {
        clock.advance(HEARTBEAT_MS);
        alice.moveTo(4749 + STEP_PX * beat, 1744, 'right', true);
      }
      expect(forceMovesSentTo(alice)).toHaveLength(1);
    });
  });

  describe('Who is checked', () => {
    it('Never checks a player who is not in the match: the town is the starter town', () => {
      carol.moveTo(3000, 1000, 'front', true);
      carol.moveTo(10, 10, 'front', true);
      carol.moveTo(3700, 1400, 'front', true);
      expect(forceMovesSentTo(carol)).toEqual([]);
      expect(movesSentAbout(carol).map(each => each.location.x)).toEqual([3000, 10, 3700]);
    });
    it('Never checks anyone when there is no match at all', () => {
      town.setPlayersInMatch([]);
      clearSentEvents();
      alice.moveTo(10, 10, 'front', true);
      alice.moveTo(9000, 7000, 'front', true);
      expect(forceMovesSentTo(alice)).toEqual([]);
      expect(movesSentAbout(alice)).toHaveLength(2);
    });
    it('Accepts the first position of a player who just joined the match, wherever it is', () => {
      carol.moveTo(3000, 1000, 'front', true);
      town.setPlayersInMatch([idOf(alice), idOf(bob), idOf(carol)]);
      clearSentEvents();
      // Ship coordinates are nowhere near the town's, and Carol was not placed by a forceMove
      carol.moveTo(5000, 4000, 'front', true);
      expect(recordedPosition(carol)).toEqual({ x: 5000, y: 4000 });
      expect(forceMovesSentTo(carol)).toEqual([]);
      carol.moveTo(5000 + STEP_PX * 30, 4000, 'front', true);
      expect(forceMovesSentTo(carol)).toHaveLength(1);
    });
    it('Stops checking a player the match lets go of', () => {
      town.setPlayersInMatch([idOf(bob)]);
      clearSentEvents();
      alice.moveTo(10, 10, 'front', true);
      expect(forceMovesSentTo(alice)).toEqual([]);
      expect(recordedPosition(alice)).toEqual({ x: 10, y: 10 });
    });
    it('Checks each player on their own: one cheater does not stop another', () => {
      alice.moveTo(spawn.x + 3000, spawn.y, 'right', true);
      clock.advance(HEARTBEAT_MS);
      bob.moveTo(spawn.x + 100 + STEP_PX, spawn.y, 'right', true);
      expect(forceMovesSentTo(alice)).toHaveLength(1);
      expect(forceMovesSentTo(bob)).toEqual([]);
      expect(recordedPosition(bob)).toEqual({ x: spawn.x + 100 + STEP_PX, y: spawn.y });
    });
  });
});
