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
import { SHIP_MOVEMENT_SPEED_PX_PER_S } from './impostor/movement/MovementSpeeds';
import Town from './Town';

const mockVideoClient = mockDeep<AgoraVideo>();
jest.spyOn(AgoraVideo, 'getInstance').mockReturnValue(mockVideoClient);

/** Ship coordinates, far from every town area */
const ventSpot = { x: 5000, y: 4000 };
const HEARTBEAT_MS = 100;
const STEP_PX = (SHIP_MOVEMENT_SPEED_PX_PER_S * HEARTBEAT_MS) / 1000;

describe('Town movement gate: a player the session does not let walk (vents)', () => {
  const townEmitter: DeepMockProxy<TownEmitter> = mockDeep<TownEmitter>();
  let clock: FakeClock;
  let town: Town;
  let alice: MockedPlayer;
  let bob: MockedPlayer;
  let carol: MockedPlayer;
  /** The players the fake session says are in a vent */
  let venting: Set<PlayerID>;

  function idOf(mockedPlayer: MockedPlayer): PlayerID {
    if (!mockedPlayer.player) {
      throw new Error('Mocked player was not added to the town');
    }
    return mockedPlayer.player.id;
  }

  function everythingSent(): Array<[string, unknown]> {
    const routes = [alice, bob, carol].flatMap(eachPlayer => [
      eachPlayer.socket.emit.mock.calls,
      eachPlayer.socketToRoomMock.emit.mock.calls,
    ]);
    return [...routes, townEmitter.emit.mock.calls].flatMap(calls =>
      calls.map(eachCall => [eachCall[0] as string, eachCall[1]] as [string, unknown]),
    );
  }

  function movesSentAbout(subject: MockedPlayer): PlayerModel[] {
    return everythingSent()
      .filter(([event]) => event === 'playerMoved')
      .map(([, model]) => model as PlayerModel)
      .filter(eachModel => eachModel.id === idOf(subject));
  }

  function forceMovesSentTo(viewer: MockedPlayer): ForceMovePayload[] {
    return viewer.socket.emit.mock.calls
      .filter(eachCall => eachCall[0] === 'forceMove')
      .map(eachCall => eachCall[1] as ForceMovePayload);
  }

  function placeAt(who: MockedPlayer, x: number, y: number): void {
    town.forceMove(idOf(who), { x, y }, 'VENT');
    const forceMoves = forceMovesSentTo(who);
    getEventListener(who.socket, 'forceMoveAck')(forceMoves[forceMoves.length - 1].seq);
  }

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
    venting = new Set();
    town.setPlayersInMatch([idOf(alice), idOf(bob)]);
    town.setMovementGate(playerID => venting.has(playerID));
    // The session puts alice in a vent: she is moved there and it is her reference position
    venting.add(idOf(alice));
    placeAt(alice, ventSpot.x, ventSpot.y);
    placeAt(bob, ventSpot.x + 100, ventSpot.y);
    clearSentEvents();
  });

  describe('While the session says the player is in a vent', () => {
    it('Ignores their moves: not recorded, not applied, sent to no one', () => {
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(ventSpot.x + STEP_PX, ventSpot.y, 'right', true);
      expect(recordedPosition(alice)).toEqual(ventSpot);
      expect(alice.player?.location).toMatchObject(ventSpot);
      expect(movesSentAbout(alice)).toEqual([]);
      expect(everythingSent()).toEqual([]);
    });
    it('Ignores every move of a walk, not only the first', () => {
      for (let beat = 1; beat <= 50; beat += 1) {
        clock.advance(HEARTBEAT_MS);
        alice.moveTo(ventSpot.x + STEP_PX * beat, ventSpot.y, 'right', true);
      }
      expect(recordedPosition(alice)).toEqual(ventSpot);
      expect(everythingSent()).toEqual([]);
    });
    it('Ignores a turn on the spot too', () => {
      alice.moveTo(ventSpot.x, ventSpot.y, 'back', true);
      expect(alice.player?.location.rotation).not.toBe('back');
      expect(everythingSent()).toEqual([]);
    });
    it('Does not correct them: no forceMove is sent', () => {
      alice.moveTo(ventSpot.x + 3000, ventSpot.y, 'right', true);
      expect(forceMovesSentTo(alice)).toEqual([]);
    });
    it('Keeps the position the session uses for the vent exit and the kill range', () => {
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(ventSpot.x + STEP_PX, ventSpot.y, 'right', true);
      clock.advance(HEARTBEAT_MS);
      expect(town.estimatedLocationOf(idOf(alice))).toMatchObject(ventSpot);
    });
    it('Leaves other players alone', () => {
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(ventSpot.x + STEP_PX, ventSpot.y, 'right', true);
      bob.moveTo(ventSpot.x + 100 + STEP_PX, ventSpot.y, 'right', true);
      expect(recordedPosition(bob)).toEqual({ x: ventSpot.x + 100 + STEP_PX, y: ventSpot.y });
      expect(movesSentAbout(bob)).toHaveLength(1);
      expect(movesSentAbout(alice)).toEqual([]);
    });
  });

  describe('After the session says the player is out of the vent', () => {
    beforeEach(() => {
      venting.delete(idOf(alice));
      // The session moves the player out of the vent, as it does on exit
      placeAt(alice, ventSpot.x, ventSpot.y);
      clearSentEvents();
    });

    it('Accepts their moves again, and tells everyone', () => {
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(ventSpot.x + STEP_PX, ventSpot.y, 'right', true);
      expect(recordedPosition(alice)).toEqual({ x: ventSpot.x + STEP_PX, y: ventSpot.y });
      expect(movesSentAbout(alice)).toHaveLength(1);
    });
    it('Still applies the speed check: a jump out of the vent is refused', () => {
      alice.moveTo(ventSpot.x + 3000, ventSpot.y, 'right', true);
      expect(recordedPosition(alice)).toEqual(ventSpot);
      expect(forceMovesSentTo(alice)).toHaveLength(1);
    });
  });

  describe('Who is asked', () => {
    it('Asks the gate for a player in the match, once for each move', () => {
      const asked: PlayerID[] = [];
      town.setMovementGate(playerID => {
        asked.push(playerID);
        return false;
      });
      alice.moveTo(ventSpot.x, ventSpot.y, 'front', false);
      bob.moveTo(ventSpot.x + 100, ventSpot.y, 'front', false);
      expect(asked).toEqual([idOf(alice), idOf(bob)]);
    });
    it('Never asks about a player who is not in the match', () => {
      const asked: PlayerID[] = [];
      town.setMovementGate(playerID => {
        asked.push(playerID);
        return true;
      });
      carol.moveTo(100, 100, 'front', true);
      expect(asked).toEqual([]);
      expect(recordedPosition(carol)).toEqual({ x: 100, y: 100 });
    });
    it('Does not ask once the match is over, so a leftover gate cannot freeze anyone', () => {
      town.setMovementGate(() => true);
      town.setPlayersInMatch([]);
      clearSentEvents();
      alice.moveTo(100, 100, 'front', true);
      expect(recordedPosition(alice)).toEqual({ x: 100, y: 100 });
    });
    it('Asks nothing when no gate is installed, or after it is removed', () => {
      town.setMovementGate(undefined);
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(ventSpot.x + STEP_PX, ventSpot.y, 'right', true);
      expect(recordedPosition(alice)).toEqual({ x: ventSpot.x + STEP_PX, y: ventSpot.y });
    });
    it('Treats a gate that throws as a refusal, and carries on with the next move', () => {
      const trace = jest.spyOn(console, 'trace').mockImplementation(() => undefined);
      town.setMovementGate(() => {
        throw new Error('boom');
      });
      clock.advance(HEARTBEAT_MS);
      expect(() => alice.moveTo(ventSpot.x + STEP_PX, ventSpot.y, 'right', true)).not.toThrow();
      expect(recordedPosition(alice)).toEqual(ventSpot);
      expect(trace).toHaveBeenCalledTimes(1);
      trace.mockRestore();
      town.setMovementGate(() => false);
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(ventSpot.x + STEP_PX, ventSpot.y, 'right', true);
      expect(recordedPosition(alice)).toEqual({ x: ventSpot.x + STEP_PX, y: ventSpot.y });
    });
  });

  describe('Two sessions at once (one gate for each arcade area)', () => {
    beforeEach(() => {
      town.setMovementGate(undefined);
      town.setPlayersInMatch([]);
      town.setPlayersInMatchForArea('arcade-1', [idOf(alice)]);
      town.setPlayersInMatchForArea('arcade-2', [idOf(bob)]);
      placeAt(alice, ventSpot.x, ventSpot.y);
      placeAt(bob, ventSpot.x + 100, ventSpot.y);
      clearSentEvents();
    });

    it('Applies the gate of a player own area only', () => {
      town.setMovementGateForArea('arcade-1', () => true);
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(ventSpot.x + STEP_PX, ventSpot.y, 'right', true);
      bob.moveTo(ventSpot.x + 100 + STEP_PX, ventSpot.y, 'right', true);
      expect(recordedPosition(alice)).toEqual(ventSpot);
      expect(recordedPosition(bob)).toEqual({ x: ventSpot.x + 100 + STEP_PX, y: ventSpot.y });
    });
    it('Lets the other area block its own players', () => {
      town.setMovementGateForArea('arcade-2', playerID => playerID === idOf(bob));
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(ventSpot.x + STEP_PX, ventSpot.y, 'right', true);
      bob.moveTo(ventSpot.x + 100 + STEP_PX, ventSpot.y, 'right', true);
      expect(recordedPosition(alice)).toEqual({ x: ventSpot.x + STEP_PX, y: ventSpot.y });
      expect(recordedPosition(bob)).toEqual({ x: ventSpot.x + 100, y: ventSpot.y });
    });
    it('Removes only the gate of the area it is cleared for', () => {
      town.setMovementGateForArea('arcade-1', () => true);
      town.setMovementGateForArea('arcade-2', () => true);
      town.setMovementGateForArea('arcade-1', undefined);
      clock.advance(HEARTBEAT_MS);
      alice.moveTo(ventSpot.x + STEP_PX, ventSpot.y, 'right', true);
      bob.moveTo(ventSpot.x + 100 + STEP_PX, ventSpot.y, 'right', true);
      expect(recordedPosition(alice)).toEqual({ x: ventSpot.x + STEP_PX, y: ventSpot.y });
      expect(recordedPosition(bob)).toEqual({ x: ventSpot.x + 100, y: ventSpot.y });
    });
  });
});
