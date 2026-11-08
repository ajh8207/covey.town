// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { DeepMockProxy, mockDeep, mockReset } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import TwilioVideo from '../lib/TwilioVideo';
import { getEventListener, MockedPlayer, mockPlayer } from '../TestUtils';
import { Player as PlayerModel, PlayerID, TownEmitter } from '../types/CoveyTownSocket';
import FakeClock from './impostor/FakeClock';
import {
  SHIP_MOVEMENT_SPEED_PX_PER_S,
  TOWN_MOVEMENT_SPEED_PX_PER_S,
} from './impostor/movement/MovementSpeeds';
import Town from './Town';

const mockTwilioVideo = mockDeep<TwilioVideo>();
jest.spyOn(TwilioVideo, 'getInstance').mockReturnValue(mockTwilioVideo);

/** The clock reading when each test starts, so a time of 0 cannot hide a bug */
const START_MS = 10000;

describe('Town position estimates (3.B1 heartbeat)', () => {
  const townEmitter: DeepMockProxy<TownEmitter> = mockDeep<TownEmitter>();
  let clock: FakeClock;
  let town: Town;
  let alice: MockedPlayer;
  let bob: MockedPlayer;

  function idOf(mockedPlayer: MockedPlayer): PlayerID {
    if (!mockedPlayer.player) {
      throw new Error('Mocked player was not added to the town');
    }
    return mockedPlayer.player.id;
  }

  function ack(who: MockedPlayer, seq: number): void {
    getEventListener(who.socket, 'forceMoveAck')(seq);
  }

  beforeEach(async () => {
    mockReset(townEmitter);
    clock = new FakeClock(START_MS);
    town = new Town(nanoid(), false, nanoid(), townEmitter, clock);
    alice = mockPlayer(town.townID);
    bob = mockPlayer(town.townID);
    alice.player = await town.addPlayer(alice.userName, alice.socket);
    bob.player = await town.addPlayer(bob.userName, bob.socket);
    mockReset(townEmitter);
  });

  describe('Before any move', () => {
    it('Has no estimate and no record for a player who has not moved since joining', () => {
      expect(town.estimatedLocationOf(idOf(alice))).toBeUndefined();
      expect(town.lastRecordedPositionOf(idOf(alice))).toBeUndefined();
    });
    it('Has no estimate for a player who is not in the town', () => {
      expect(town.estimatedLocationOf('nobody')).toBeUndefined();
    });
  });

  describe('Recording accepted moves', () => {
    it('Records the accepted position and the clock time it arrived', () => {
      clock.advance(5);
      alice.moveTo(100, 200, 'right', true);
      expect(town.lastRecordedPositionOf(idOf(alice))).toEqual({
        location: { x: 100, y: 200, rotation: 'right', moving: true, interactableID: undefined },
        atMs: START_MS + 5,
      });
    });
    it('Walks a moving town player on at town speed as time passes', () => {
      alice.moveTo(100, 200, 'right', true);
      clock.advance(100);
      const walked = (TOWN_MOVEMENT_SPEED_PX_PER_S * 100) / 1000;
      expect(TOWN_MOVEMENT_SPEED_PX_PER_S).toBe(175);
      expect(town.estimatedLocationOf(idOf(alice))?.x).toBeCloseTo(100 + walked);
      expect(town.estimatedLocationOf(idOf(alice))?.y).toBe(200);
    });
    it('Never walks a player more than 250 ms past their last move', () => {
      alice.moveTo(100, 200, 'front', true);
      clock.advance(5000);
      const capWalk = (TOWN_MOVEMENT_SPEED_PX_PER_S * 250) / 1000;
      expect(town.estimatedLocationOf(idOf(alice))?.y).toBeCloseTo(200 + capWalk);
    });
    it('Leaves a standing player where they stopped', () => {
      alice.moveTo(100, 200, 'left', false);
      clock.advance(200);
      expect(town.estimatedLocationOf(idOf(alice))).toMatchObject({ x: 100, y: 200 });
    });
    it('Starts over from each new move (a heartbeat)', () => {
      alice.moveTo(100, 200, 'right', true);
      clock.advance(100);
      alice.moveTo(117, 200, 'right', true);
      expect(town.estimatedLocationOf(idOf(alice))?.x).toBe(117);
      expect(town.lastRecordedPositionOf(idOf(alice))?.atMs).toBe(START_MS + 100);
    });
    it('Keeps players apart', () => {
      alice.moveTo(100, 200, 'right', true);
      bob.moveTo(900, 900, 'back', false);
      clock.advance(100);
      expect(town.estimatedLocationOf(idOf(bob))).toMatchObject({ x: 900, y: 900 });
    });
  });

  describe('Town speed and match speed', () => {
    it('Walks a player in the match at ship speed', () => {
      town.setPlayersInMatch([idOf(alice)]);
      alice.moveTo(100, 200, 'back', true);
      bob.moveTo(100, 200, 'back', true);
      clock.advance(100);
      expect(town.estimatedLocationOf(idOf(alice))?.y).toBeCloseTo(
        200 - (SHIP_MOVEMENT_SPEED_PX_PER_S * 100) / 1000,
      );
      expect(town.estimatedLocationOf(idOf(bob))?.y).toBeCloseTo(
        200 - (TOWN_MOVEMENT_SPEED_PX_PER_S * 100) / 1000,
      );
    });
    it('Records and estimates the ship location shape the ship scene sends (400 px/s)', () => {
      // What Arthur's ship scene sends through emitMovement: ship coordinates, rotation, moving
      town.setPlayersInMatch([idOf(alice)]);
      alice.moveTo(5000, 4000, 'left', true);
      expect(town.lastRecordedPositionOf(idOf(alice))).toEqual({
        location: { x: 5000, y: 4000, rotation: 'left', moving: true, interactableID: undefined },
        atMs: START_MS,
      });
      clock.advance(100);
      expect(SHIP_MOVEMENT_SPEED_PX_PER_S).toBe(400);
      expect(town.estimatedLocationOf(idOf(alice))).toMatchObject({ x: 4960, y: 4000 });
      alice.moveTo(4960, 4000, 'left', true);
      clock.advance(400);
      // At most 250 ms ahead: 100 px at 400 px/s
      expect(town.estimatedLocationOf(idOf(alice))).toMatchObject({ x: 4860, y: 4000 });
      alice.moveTo(4860, 4000, 'left', false);
      clock.advance(400);
      expect(town.estimatedLocationOf(idOf(alice))).toMatchObject({ x: 4860, moving: false });
    });
    it('Uses the speed for where the player is when estimating, not when recording', () => {
      alice.moveTo(100, 200, 'right', true);
      town.setPlayersInMatch([idOf(alice)]);
      clock.advance(100);
      expect(town.estimatedLocationOf(idOf(alice))?.x).toBeCloseTo(140);
      town.setPlayersInMatch([]);
      expect(town.estimatedLocationOf(idOf(alice))?.x).toBeCloseTo(117.5);
    });
  });

  describe('Forced moves', () => {
    it('Records the forced position as the new last position, standing still', () => {
      alice.moveTo(100, 200, 'right', true);
      clock.advance(30);
      town.forceMove(idOf(alice), { x: 3111, y: 855 }, 'MEETING');
      expect(town.lastRecordedPositionOf(idOf(alice))).toEqual({
        location: { x: 3111, y: 855, rotation: 'right', moving: false, interactableID: undefined },
        atMs: START_MS + 30,
      });
      clock.advance(200);
      expect(town.estimatedLocationOf(idOf(alice))).toMatchObject({ x: 3111, y: 855 });
    });
    it('Does not record moves ignored while the acknowledgement is awaited', () => {
      town.forceMove(idOf(alice), { x: 3111, y: 855 }, 'SPAWN');
      clock.advance(50);
      alice.moveTo(100, 200, 'left', true);
      expect(town.lastRecordedPositionOf(idOf(alice))).toEqual({
        location: { x: 3111, y: 855, rotation: 'front', moving: false, interactableID: undefined },
        atMs: START_MS,
      });
    });
    it('Records moves again once the forced move is acknowledged', () => {
      town.forceMove(idOf(alice), { x: 3111, y: 855 }, 'SPAWN');
      ack(alice, 1);
      clock.advance(50);
      alice.moveTo(3120, 855, 'right', true);
      expect(town.lastRecordedPositionOf(idOf(alice))).toMatchObject({
        location: { x: 3120, moving: true },
        atMs: START_MS + 50,
      });
    });
    it('Records moves again after the acknowledgement times out', () => {
      town.forceMove(idOf(alice), { x: 3111, y: 855 }, 'SPAWN');
      clock.advance(2000);
      alice.moveTo(3000, 855, 'left', false);
      expect(town.lastRecordedPositionOf(idOf(alice))?.location.x).toBe(3000);
    });
    it('Does not record anything for a forced move of a player who is not connected', () => {
      town.forceMove('nobody', { x: 1, y: 1 }, 'SPAWN');
      expect(town.lastRecordedPositionOf('nobody')).toBeUndefined();
    });
  });

  describe('Leaving', () => {
    it('Forgets a player who disconnects, and only that player', () => {
      alice.moveTo(100, 200, 'right', true);
      bob.moveTo(300, 400, 'right', false);
      getEventListener(alice.socket, 'disconnect')('transport close');
      expect(town.estimatedLocationOf(idOf(alice))).toBeUndefined();
      expect(town.lastRecordedPositionOf(idOf(alice))).toBeUndefined();
      expect(town.estimatedLocationOf(idOf(bob))).toMatchObject({ x: 300, y: 400 });
    });
  });

  describe('With no match and nothing marked (the normal town)', () => {
    it('Sends exactly what the starter sends for a move: one broadcast playerMoved', () => {
      alice.moveTo(100, 200, 'right', true);
      expect(townEmitter.emit).toHaveBeenCalledTimes(1);
      const [eventName, model] = townEmitter.emit.mock.calls[0];
      expect(eventName).toBe('playerMoved');
      expect((model as PlayerModel).location).toEqual({
        x: 100,
        y: 200,
        rotation: 'right',
        moving: true,
        interactableID: undefined,
      });
      expect(alice.socket.emit).not.toHaveBeenCalledWith('playerMoved', expect.anything());
    });
    it('Sends nothing and changes no player when an estimate is read', () => {
      alice.moveTo(100, 200, 'right', true);
      mockReset(townEmitter);
      alice.socket.emit.mockClear();
      clock.advance(100);
      town.estimatedLocationOf(idOf(alice));
      town.lastRecordedPositionOf(idOf(alice));
      expect(townEmitter.emit).not.toHaveBeenCalled();
      expect(alice.socket.emit).not.toHaveBeenCalled();
      expect(alice.player?.location).toMatchObject({ x: 100, y: 200 });
    });
    it('Schedules no timers for moves', () => {
      alice.moveTo(100, 200, 'right', true);
      alice.moveTo(110, 200, 'right', true);
      expect(clock.pendingCount).toBe(0);
    });
  });
});
