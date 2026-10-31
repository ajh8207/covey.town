// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ITiledMap } from '@jonbell/tiled-map-type-guard';
import { DeepMockProxy, mockDeep, mockReset } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import TwilioVideo from '../lib/TwilioVideo';
import { getEventListener, MockedPlayer, mockPlayer } from '../TestUtils';
import {
  ForceMovePayload,
  ImpostorPrivateState,
  Interactable,
  Player as PlayerModel,
  PlayerID,
  TownEmitter,
} from '../types/CoveyTownSocket';
import FakeClock from './impostor/FakeClock';
import SessionVisibilityPolicy from './impostor/visibility/SessionVisibilityPolicy';
import Town from './Town';

const mockTwilioVideo = mockDeep<TwilioVideo>();
jest.spyOn(TwilioVideo, 'getInstance').mockReturnValue(mockTwilioVideo);

/** One game area, 'Game1' (always active), covering x 700 to 900 and y 600 to 800 */
const mapWithOneArea: ITiledMap = {
  tiledversion: '1.9.0',
  tileheight: 32,
  tilesets: [],
  tilewidth: 32,
  type: 'map',
  layers: [
    {
      id: 4,
      name: 'Objects',
      objects: [
        {
          type: 'GameArea',
          height: 200,
          id: 60,
          name: 'Game1',
          properties: [{ name: 'type', type: 'string', value: 'TicTacToe' }],
          rotation: 0,
          visible: true,
          width: 200,
          x: 700,
          y: 600,
        },
      ],
      opacity: 1,
      type: 'objectgroup',
      visible: true,
      x: 0,
      y: 0,
    },
  ],
};

/** A spot inside 'Game1' */
const insideArea = { x: 750, y: 650 };
/** A spot far from every area, like a ship position (the ship is 9888 x 7264) */
const shipSpot = { x: 5000, y: 4000 };

const privateState: ImpostorPrivateState = {
  gameID: 'game-1',
  role: 'Impostor',
  impostorTeammates: [],
  tasks: [],
  killCooldownEndsAt: 123456,
};

describe('Town forced moves, private state and match membership (3.B1)', () => {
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

  /** The `forceMove` payloads sent directly to `viewer`'s socket, oldest first */
  function forceMovesSentTo(viewer: MockedPlayer): ForceMovePayload[] {
    return viewer.socket.emit.mock.calls
      .filter(eachCall => eachCall[0] === 'forceMove')
      .map(eachCall => eachCall[1] as ForceMovePayload);
  }

  /** The `impostorPrivateUpdate` payloads sent directly to `viewer`'s socket, oldest first */
  function privateUpdatesSentTo(viewer: MockedPlayer): ImpostorPrivateState[] {
    return viewer.socket.emit.mock.calls
      .filter(eachCall => eachCall[0] === 'impostorPrivateUpdate')
      .map(eachCall => eachCall[1] as ImpostorPrivateState);
  }

  /** The names of every event sent to anyone, by any route (own socket, room, whole town) */
  function namesOfEverythingSent(): string[] {
    const sockets = [alice, bob, carol].flatMap(eachPlayer => [
      eachPlayer.socket.emit.mock.calls,
      eachPlayer.socketToRoomMock.emit.mock.calls,
    ]);
    return [...sockets, townEmitter.emit.mock.calls].flatMap(calls =>
      calls.map(eachCall => eachCall[0] as string),
    );
  }

  /** The `playerMoved` models about `subject` that were broadcast to the town */
  function broadcastMovesOf(subject: MockedPlayer): PlayerModel[] {
    return townEmitter.emit.mock.calls
      .filter(eachCall => eachCall[0] === 'playerMoved')
      .map(eachCall => eachCall[1] as PlayerModel)
      .filter(eachModel => eachModel.id === idOf(subject));
  }

  function ack(who: MockedPlayer, seq: unknown): void {
    getEventListener(who.socket, 'forceMoveAck')(seq as number);
  }

  function area(): Interactable {
    return town.getInteractable('Game1').toModel();
  }

  function clearSentEvents(): void {
    for (const eachPlayer of [alice, bob, carol]) {
      eachPlayer.socket.emit.mockClear();
      eachPlayer.socketToRoomMock.emit.mockClear();
    }
    mockReset(townEmitter);
  }

  beforeEach(async () => {
    clock = new FakeClock();
    town = new Town(nanoid(), false, nanoid(), townEmitter, clock);
    town.initializeFromMap(mapWithOneArea);
    alice = mockPlayer(town.townID);
    bob = mockPlayer(town.townID);
    carol = mockPlayer(town.townID);
    alice.player = await town.addPlayer(alice.userName, alice.socket);
    bob.player = await town.addPlayer(bob.userName, bob.socket);
    carol.player = await town.addPlayer(carol.userName, carol.socket);
    for (const eachPlayer of [alice, bob, carol]) {
      eachPlayer.moveTo(shipSpot.x, shipSpot.y, 'front', false);
    }
    clearSentEvents();
  });

  it('Registers a listener for forceMoveAck', () => {
    expect(getEventListener(alice.socket, 'forceMoveAck')).toBeDefined();
  });

  describe('forceMove', () => {
    describe('What is sent', () => {
      it('Sends the target a forceMove with the location, a sequence number and the reason', () => {
        town.forceMove(idOf(alice), { x: 10, y: 20 }, 'MEETING');
        expect(forceMovesSentTo(alice)).toEqual([
          { location: { x: 10, y: 20 }, seq: 1, reason: 'MEETING' },
        ]);
      });
      it('Passes the reason through unchanged', () => {
        town.forceMove(idOf(alice), { x: 1, y: 1 }, 'KILL');
        town.forceMove(idOf(bob), { x: 1, y: 1 }, 'SPAWN');
        expect(forceMovesSentTo(alice)[0].reason).toBe('KILL');
        expect(forceMovesSentTo(bob)[0].reason).toBe('SPAWN');
      });
      it('Sends only the fields it was given', () => {
        town.forceMove(idOf(alice), { rotation: 'back' }, 'SPAWN');
        expect(forceMovesSentTo(alice)[0].location).toEqual({ rotation: 'back' });
      });
      it('Picks the sequence number itself, counting up for each player', () => {
        town.forceMove(idOf(alice), { x: 1, y: 1 }, 'SPAWN');
        town.forceMove(idOf(bob), { x: 1, y: 1 }, 'SPAWN');
        town.forceMove(idOf(alice), { x: 2, y: 2 }, 'MEETING');
        expect(forceMovesSentTo(alice).map(each => each.seq)).toEqual([1, 2]);
        expect(forceMovesSentTo(bob).map(each => each.seq)).toEqual([1]);
      });
      it('Sends the forceMove to the target alone, by no other route', () => {
        town.forceMove(idOf(alice), { x: 10, y: 20 }, 'KILL');
        expect(forceMovesSentTo(bob)).toEqual([]);
        expect(forceMovesSentTo(carol)).toEqual([]);
        expect(namesOfEverythingSent().filter(each => each === 'forceMove')).toHaveLength(1);
        expect(alice.socketToRoomMock.emit).not.toHaveBeenCalledWith(
          'forceMove',
          expect.anything(),
        );
        expect(townEmitter.emit).not.toHaveBeenCalledWith('forceMove', expect.anything());
      });
    });

    describe('The position on the server', () => {
      it('Moves the player, keeping the fields that were left out', () => {
        alice.moveTo(shipSpot.x, shipSpot.y, 'left', true);
        town.forceMove(idOf(alice), { x: 10, y: 20 }, 'KILL');
        expect(alice.player?.location).toEqual({
          x: 10,
          y: 20,
          rotation: 'left',
          moving: true,
          interactableID: undefined,
        });
      });
      it('Tells the town where the player is now, through the usual choke point', () => {
        town.forceMove(idOf(alice), { x: 10, y: 20 }, 'KILL');
        const moves = broadcastMovesOf(alice);
        expect(moves).toHaveLength(1);
        expect(moves[0].location.x).toBe(10);
        expect(moves[0].location.y).toBe(20);
      });
      it('Does not tell a viewer the policy hides the player from', () => {
        town.setVisibilityPolicy(
          new SessionVisibilityPolicy({
            visibilityClassOf: id => (id === idOf(alice) ? 'ghost' : 'alive'),
          }),
        );
        town.forceMove(idOf(alice), { x: 10, y: 20 }, 'KILL');
        const movesOfAlice = (viewer: MockedPlayer) =>
          viewer.socket.emit.mock.calls.filter(
            eachCall =>
              eachCall[0] === 'playerMoved' && (eachCall[1] as PlayerModel).id === idOf(alice),
          );
        expect(movesOfAlice(bob)).toHaveLength(0);
        expect(movesOfAlice(carol)).toHaveLength(0);
        expect(movesOfAlice(alice)).toHaveLength(1);
        expect(forceMovesSentTo(alice)).toHaveLength(1);
      });
    });

    describe('Ignoring the player until they acknowledge', () => {
      beforeEach(() => {
        town.forceMove(idOf(alice), { x: 10, y: 20 }, 'MEETING');
        clearSentEvents();
      });
      it("Ignores the player's own movement", () => {
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(10);
        expect(alice.player?.location.y).toBe(20);
        expect(namesOfEverythingSent()).not.toContain('playerMoved');
      });
      it('Keeps ignoring every move until the acknowledgement, however many arrive', () => {
        alice.moveTo(500, 600);
        alice.moveTo(501, 601);
        alice.moveTo(502, 602);
        expect(alice.player?.location.x).toBe(10);
      });
      it("Does not ignore other players' movement", () => {
        bob.moveTo(3000, 3100);
        expect(bob.player?.location.x).toBe(3000);
        expect(broadcastMovesOf(bob)).toHaveLength(1);
      });
      it('Accepts movement again once the player acknowledges', () => {
        ack(alice, 1);
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(500);
        expect(broadcastMovesOf(alice)).toHaveLength(1);
      });
      it('Does not let another player release them', () => {
        ack(bob, 1);
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(10);
      });
      it('Accepts movement after the 2 second timeout, when the acknowledgement is lost', () => {
        clock.advance(1999);
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(10);
        clock.advance(1);
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(500);
      });
      it('Ignores an acknowledgement that arrives after the timeout', () => {
        clock.advance(2000);
        expect(() => ack(alice, 1)).not.toThrow();
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(500);
      });
    });

    describe('Acknowledgements that do not count', () => {
      beforeEach(() => {
        town.forceMove(idOf(alice), { x: 10, y: 20 }, 'MEETING');
      });
      it.each([
        ['a number never issued', 2],
        ['zero', 0],
        ['a negative number', -1],
        ['not a number', NaN],
        ['a string', '1'],
        ['nothing', undefined],
        ['null', null],
      ])('Ignores %s and keeps ignoring the player', (_name, seq) => {
        expect(() => ack(alice, seq)).not.toThrow();
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(10);
      });
      it('Does not extend the wait when a wrong number is sent', () => {
        clock.advance(1500);
        ack(alice, 99);
        clock.advance(500);
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(500);
      });
      it('Does nothing when nothing is waiting', () => {
        ack(alice, 1);
        expect(() => ack(alice, 1)).not.toThrow();
        expect(() => ack(bob, 1)).not.toThrow();
        bob.moveTo(500, 600);
        expect(bob.player?.location.x).toBe(500);
      });
    });

    describe('A second forceMove while one is waiting', () => {
      beforeEach(() => {
        town.forceMove(idOf(alice), { x: 10, y: 20 }, 'SPAWN');
        town.forceMove(idOf(alice), { x: 30, y: 40 }, 'MEETING');
      });
      it('Delivers both, in order, with rising numbers', () => {
        expect(forceMovesSentTo(alice)).toEqual([
          { location: { x: 10, y: 20 }, seq: 1, reason: 'SPAWN' },
          { location: { x: 30, y: 40 }, seq: 2, reason: 'MEETING' },
        ]);
      });
      it('Leaves the player at the newest position', () => {
        expect(alice.player?.location.x).toBe(30);
        expect(alice.player?.location.y).toBe(40);
      });
      it('Keeps ignoring the player when only the older number is acknowledged', () => {
        ack(alice, 1);
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(30);
      });
      it('Releases the player when the newest number is acknowledged', () => {
        ack(alice, 2);
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(500);
      });
      it('Starts the 2 seconds over', () => {
        clock.advance(1500);
        town.forceMove(idOf(alice), { x: 50, y: 60 }, 'KILL');
        clock.advance(1500);
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(50);
        clock.advance(500);
        alice.moveTo(500, 600);
        expect(alice.player?.location.x).toBe(500);
      });
    });

    describe('When the player leaves', () => {
      it('Cancels the timeout if they disconnect while waiting', () => {
        town.forceMove(idOf(alice), { x: 10, y: 20 }, 'KILL');
        expect(clock.pendingCount).toBe(1);
        getEventListener(alice.socket, 'disconnect')('transport close');
        expect(clock.pendingCount).toBe(0);
      });
      it('Does not throw when time passes after they left', () => {
        town.forceMove(idOf(alice), { x: 10, y: 20 }, 'KILL');
        getEventListener(alice.socket, 'disconnect')('transport close');
        expect(() => clock.advance(5000)).not.toThrow();
      });
      it('Ignores a forceMove for a player who already left', () => {
        const aliceID = idOf(alice);
        getEventListener(alice.socket, 'disconnect')('transport close');
        clearSentEvents();
        expect(() => town.forceMove(aliceID, { x: 10, y: 20 }, 'KILL')).not.toThrow();
        expect(namesOfEverythingSent()).toEqual([]);
        expect(clock.pendingCount).toBe(0);
      });
      it('Ignores a forceMove for an ID nobody has', () => {
        expect(() => town.forceMove('nobody', { x: 10, y: 20 }, 'KILL')).not.toThrow();
        expect(namesOfEverythingSent()).toEqual([]);
        expect(clock.pendingCount).toBe(0);
      });
      it('Does not hold up anyone else', () => {
        town.forceMove(idOf(alice), { x: 10, y: 20 }, 'KILL');
        getEventListener(alice.socket, 'disconnect')('transport close');
        bob.moveTo(500, 600);
        expect(bob.player?.location.x).toBe(500);
      });
    });
  });

  describe('sendPrivateState', () => {
    it('Sends an impostorPrivateUpdate to the target alone', () => {
      town.sendPrivateState(idOf(alice), privateState);
      expect(privateUpdatesSentTo(alice)).toEqual([privateState]);
      expect(privateUpdatesSentTo(bob)).toEqual([]);
      expect(privateUpdatesSentTo(carol)).toEqual([]);
      expect(namesOfEverythingSent()).toEqual(['impostorPrivateUpdate']);
    });
    it('Sends each player their own state', () => {
      town.sendPrivateState(idOf(alice), privateState);
      town.sendPrivateState(idOf(bob), { ...privateState, role: 'Crewmate' });
      expect(privateUpdatesSentTo(alice)[0].role).toBe('Impostor');
      expect(privateUpdatesSentTo(bob)[0].role).toBe('Crewmate');
      expect(privateUpdatesSentTo(carol)).toEqual([]);
    });
    it('Ignores a player who left', () => {
      const aliceID = idOf(alice);
      getEventListener(alice.socket, 'disconnect')('transport close');
      clearSentEvents();
      expect(() => town.sendPrivateState(aliceID, privateState)).not.toThrow();
      expect(namesOfEverythingSent()).toEqual([]);
    });
    it('Ignores an ID nobody has', () => {
      expect(() => town.sendPrivateState('nobody', privateState)).not.toThrow();
      expect(namesOfEverythingSent()).toEqual([]);
    });
  });

  describe('Match membership and town areas', () => {
    describe('With nobody marked as in the match (the starter behavior)', () => {
      it('Reports nobody as in the match', () => {
        expect(town.isInMatch(idOf(alice))).toBe(false);
        expect(town.isInMatch('nobody')).toBe(false);
      });
      it('Adds a player to the area they walk into', () => {
        alice.moveTo(insideArea.x, insideArea.y);
        expect(alice.player?.location.interactableID).toBe('Game1');
        expect(area().occupants).toEqual([idOf(alice)]);
      });
      it('Takes a player out of the area they walk out of', () => {
        alice.moveTo(insideArea.x, insideArea.y);
        alice.moveTo(shipSpot.x, shipSpot.y);
        expect(alice.player?.location.interactableID).toBeUndefined();
        expect(area().occupants).toEqual([]);
      });
      it('Puts a forced move into an area into that area', () => {
        town.forceMove(idOf(alice), insideArea, 'SPAWN');
        expect(alice.player?.location.interactableID).toBe('Game1');
        expect(area().occupants).toEqual([idOf(alice)]);
      });
    });

    describe('setPlayersInMatch and isInMatch', () => {
      it('Marks exactly the listed players', () => {
        town.setPlayersInMatch([idOf(alice), idOf(bob)]);
        expect(town.isInMatch(idOf(alice))).toBe(true);
        expect(town.isInMatch(idOf(bob))).toBe(true);
        expect(town.isInMatch(idOf(carol))).toBe(false);
      });
      it('Replaces the earlier list', () => {
        town.setPlayersInMatch([idOf(alice)]);
        town.setPlayersInMatch([idOf(bob)]);
        expect(town.isInMatch(idOf(alice))).toBe(false);
        expect(town.isInMatch(idOf(bob))).toBe(true);
      });
      it('Ends the match with an empty list', () => {
        town.setPlayersInMatch([idOf(alice), idOf(bob)]);
        town.setPlayersInMatch([]);
        expect(town.isInMatch(idOf(alice))).toBe(false);
        expect(town.isInMatch(idOf(bob))).toBe(false);
      });
      it('Forgets a player who disconnects', () => {
        const aliceID = idOf(alice);
        town.setPlayersInMatch([aliceID]);
        getEventListener(alice.socket, 'disconnect')('transport close');
        expect(town.isInMatch(aliceID)).toBe(false);
      });
      it('Sends nothing to anyone for players who stand in no area', () => {
        town.setPlayersInMatch([idOf(alice), idOf(bob), idOf(carol)]);
        expect(namesOfEverythingSent()).toEqual([]);
      });
    });

    describe('A player in the match', () => {
      beforeEach(() => {
        town.setPlayersInMatch([idOf(alice)]);
      });
      it('Is never added to a town area, even at coordinates inside one', () => {
        alice.moveTo(insideArea.x, insideArea.y);
        expect(alice.player?.location.interactableID).toBeUndefined();
        expect(area().occupants).toEqual([]);
      });
      it('Still has their position stored and told to the town', () => {
        alice.moveTo(insideArea.x, insideArea.y);
        expect(alice.player?.location.x).toBe(insideArea.x);
        const moves = broadcastMovesOf(alice);
        expect(moves).toHaveLength(1);
        expect(moves[0].location.interactableID).toBeUndefined();
      });
      it('Causes no area update by passing a town area spot', () => {
        alice.moveTo(insideArea.x, insideArea.y);
        alice.moveTo(shipSpot.x, shipSpot.y);
        expect(namesOfEverythingSent()).not.toContain('interactableUpdate');
      });
      it('Is not added to an area by a forced move to coordinates inside it', () => {
        town.forceMove(idOf(alice), insideArea, 'MEETING');
        expect(alice.player?.location.interactableID).toBeUndefined();
        expect(area().occupants).toEqual([]);
      });
      it('Does not change what happens to a player who is not in the match', () => {
        bob.moveTo(insideArea.x, insideArea.y);
        expect(bob.player?.location.interactableID).toBe('Game1');
        expect(area().occupants).toEqual([idOf(bob)]);
      });
      it('Walks into town areas again once the match ends', () => {
        town.setPlayersInMatch([]);
        alice.moveTo(insideArea.x, insideArea.y);
        expect(alice.player?.location.interactableID).toBe('Game1');
        expect(area().occupants).toEqual([idOf(alice)]);
      });
    });

    describe('A player already inside a town area when the match starts', () => {
      beforeEach(() => {
        alice.moveTo(insideArea.x, insideArea.y);
        bob.moveTo(insideArea.x + 5, insideArea.y + 5);
        clearSentEvents();
      });
      it('Is taken out of the area at once, with their interactableID cleared', () => {
        town.setPlayersInMatch([idOf(alice)]);
        expect(alice.player?.location.interactableID).toBeUndefined();
        expect(area().occupants).toEqual([idOf(bob)]);
      });
      it('Has the town told that the area and the player changed', () => {
        town.setPlayersInMatch([idOf(alice)]);
        const moves = broadcastMovesOf(alice);
        expect(moves).toHaveLength(1);
        expect(moves[0].location.interactableID).toBeUndefined();
        expect(townEmitter.emit).toHaveBeenCalledWith(
          'interactableUpdate',
          expect.objectContaining({ id: 'Game1', occupants: [idOf(bob)] }),
        );
      });
      it('Leaves a player who is not in the match where they are', () => {
        town.setPlayersInMatch([idOf(alice)]);
        expect(bob.player?.location.interactableID).toBe('Game1');
      });
      it('Does not put them back when they send coordinates inside the area', () => {
        town.setPlayersInMatch([idOf(alice)]);
        alice.moveTo(insideArea.x, insideArea.y);
        expect(alice.player?.location.interactableID).toBeUndefined();
        expect(area().occupants).toEqual([idOf(bob)]);
      });
      it('Leaves the area the normal way when forced away before being marked', () => {
        town.forceMove(idOf(alice), shipSpot, 'SPAWN');
        expect(alice.player?.location.interactableID).toBeUndefined();
        expect(area().occupants).toEqual([idOf(bob)]);
      });
      it('Sends nothing more when listed a second time', () => {
        town.setPlayersInMatch([idOf(alice)]);
        clearSentEvents();
        town.setPlayersInMatch([idOf(alice)]);
        expect(namesOfEverythingSent()).toEqual([]);
      });
    });
  });
});
