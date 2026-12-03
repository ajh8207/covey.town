// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Regression tests for the G19 security pass: malformed socket payloads must not crash the server
// or reach other browsers, and a hidden player who disconnects must not reveal their position.
import { ITiledMap } from '@jonbell/tiled-map-type-guard';
import { DeepMockProxy, mockDeep } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import AgoraVideo from '../lib/AgoraVideo';
import Player from '../lib/Player';
import { getEventListener, MockedPlayer, mockPlayer } from '../TestUtils';
import {
  ChatMessage,
  ForceMovePayload,
  Interactable,
  InteractableCommand,
  InteractableCommandBase,
  Player as PlayerModel,
  PlayerID,
  PlayerLocation,
  TownEmitter,
} from '../types/CoveyTownSocket';
import ImpostorArcadeArea from './games/ImpostorArcadeArea';
import ImpostorGame from './games/ImpostorGame';
import FakeClock from './impostor/FakeClock';
import VentNetwork from './impostor/vents/VentNetwork';
import Town from './Town';

const mockAgoraVideo = mockDeep<AgoraVideo>();
jest.spyOn(AgoraVideo, 'getInstance').mockReturnValue(mockAgoraVideo);

/** One Impostor arcade, one conversation area and one viewing area, none overlapping */
const securityMap: ITiledMap = {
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
          type: 'ImpostorArcade',
          height: 40,
          id: 52,
          name: 'Arcade1',
          rotation: 0,
          visible: true,
          width: 60,
          x: 100,
          y: 100,
        },
        {
          type: 'ConversationArea',
          height: 100,
          id: 53,
          name: 'Conv1',
          rotation: 0,
          visible: true,
          width: 100,
          x: 400,
          y: 100,
        },
        {
          type: 'ViewingArea',
          height: 100,
          id: 54,
          name: 'View1',
          rotation: 0,
          visible: true,
          width: 100,
          x: 700,
          y: 100,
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

/** Payloads a hostile browser can send in place of any event's argument */
const GARBAGE: ReadonlyArray<[string, unknown]> = [
  ['null', null],
  ['undefined', undefined],
  ['a number', 42],
  ['a string', 'text'],
  ['an array', []],
  ['an empty object', {}],
];

/** The events that carry a player's model, and so their location */
const POSITION_EVENTS = ['playerMoved', 'playerJoined', 'playerDisconnect'];

/** Where a hidden player goes, so a leak of it is easy to spot in any payload */
const secretSpot = { x: 6123, y: 2987 };

function playerOf(mocked: MockedPlayer): Player {
  if (!mocked.player) {
    throw new Error('Mocked player was not added to the town');
  }
  return mocked.player;
}

function idOf(mocked: MockedPlayer): PlayerID {
  return playerOf(mocked).id;
}

function ackLatestForceMove(who: MockedPlayer): void {
  const forceMoves = who.socket.emit.mock.calls
    .filter(eachCall => eachCall[0] === 'forceMove')
    .map(eachCall => eachCall[1] as ForceMovePayload);
  const latest = forceMoves[forceMoves.length - 1];
  if (latest) {
    getEventListener(who.socket, 'forceMoveAck')(latest.seq);
  }
}

/**
 * Puts a match player at a spot the way the server does (a forced move, then the ack): a
 * walk of thousands of pixels would be refused by the speed check (DS-6).
 */
function placeAt(town: Town, who: MockedPlayer, x: number, y: number): void {
  town.forceMove(idOf(who), { x, y }, 'SPAWN');
  ackLatestForceMove(who);
}

describe('Town security (G19)', () => {
  let townEmitter: DeepMockProxy<TownEmitter>;
  let clock: FakeClock;
  let town: Town;

  /**
   * Every [event, payload] that may reach the viewer's browser: what its own socket was sent,
   * plus every room broadcast (the town emitter and each player's socket.to(town)), which reaches
   * every browser in the town.
   */
  function receivedBy(viewer: MockedPlayer, everyone: MockedPlayer[]): [string, unknown][] {
    const own = viewer.socket.emit.mock.calls.map(c => [c[0], c[1]] as [string, unknown]);
    const broadcasts = townEmitter.emit.mock.calls.map(c => [c[0], c[1]] as [string, unknown]);
    const roomSends = everyone.flatMap(each =>
      each.socketToRoomMock.emit.mock.calls.map(c => [c[0], c[1]] as [string, unknown]),
    );
    return [...own, ...broadcasts, ...roomSends];
  }

  /** @returns what of the received events would tell the viewer where the subject is */
  function positionLeaks(
    viewer: MockedPlayer,
    everyone: MockedPlayer[],
    subjectID: PlayerID,
    spot: { x: number; y: number },
  ): string[] {
    const spotText = `"x":${spot.x},"y":${spot.y}`;
    return receivedBy(viewer, everyone)
      .filter(
        ([event, payload]) =>
          (POSITION_EVENTS.includes(event) && (payload as PlayerModel).id === subjectID) ||
          JSON.stringify(payload ?? null).includes(spotText),
      )
      .map(([event]) => event);
  }

  function clearAllEmits(everyone: MockedPlayer[]): void {
    townEmitter.emit.mockClear();
    everyone.forEach(each => {
      each.socket.emit.mockClear();
      each.socketToRoomMock.emit.mockClear();
    });
  }

  async function joinPlayers(count: number): Promise<MockedPlayer[]> {
    const joined = Array.from({ length: count }, () => mockPlayer(town.townID));
    // One after another, so the players are added in the order they were made
    await joined.reduce(async (previous, each) => {
      await previous;
      each.player = await town.addPlayer(each.userName, each.socket);
    }, Promise.resolve());
    return joined;
  }

  beforeEach(() => {
    mockAgoraVideo.getTokenForTown.mockClear();
    townEmitter = mockDeep<TownEmitter>();
    clock = new FakeClock(1_000_000);
    town = new Town(nanoid(), false, nanoid(), townEmitter, clock);
    town.initializeFromMap(securityMap);
  });

  describe('Finding 1: malformed payloads never throw out of a socket listener', () => {
    let sender: MockedPlayer;
    let other: MockedPlayer;

    beforeEach(async () => {
      [sender, other] = await joinPlayers(2);
      clearAllEmits([sender, other]);
    });

    function expectNothingSentToOthers(): void {
      expect(other.socket.emit).not.toHaveBeenCalled();
      expect(townEmitter.emit).not.toHaveBeenCalled();
      expect(sender.socketToRoomMock.emit).not.toHaveBeenCalled();
      expect(other.socketToRoomMock.emit).not.toHaveBeenCalled();
    }

    it.each(GARBAGE)('interactableCommand with %s', (_label, payload) => {
      const listener = getEventListener(sender.socket, 'interactableCommand');
      expect(() =>
        listener(payload as InteractableCommand & InteractableCommandBase),
      ).not.toThrow();
      expectNothingSentToOthers();
    });
    it.each(GARBAGE)('interactableUpdate with %s', (_label, payload) => {
      const listener = getEventListener(sender.socket, 'interactableUpdate');
      expect(() => listener(payload as Interactable)).not.toThrow();
      expectNothingSentToOthers();
    });
    it.each(GARBAGE)('playerMovement with %s', (_label, payload) => {
      const listener = getEventListener(sender.socket, 'playerMovement');
      expect(() => listener(payload as PlayerLocation)).not.toThrow();
      expectNothingSentToOthers();
    });
    it.each(GARBAGE)('chatMessage with %s, and the chat history still works', (_label, payload) => {
      const listener = getEventListener(sender.socket, 'chatMessage');
      expect(() => listener(payload as ChatMessage)).not.toThrow();
      expectNothingSentToOthers();
      expect(() => town.getChatMessages(undefined)).not.toThrow();
    });
    it.each(GARBAGE)('forceMoveAck with %s', (_label, payload) => {
      const listener = getEventListener(sender.socket, 'forceMoveAck');
      expect(() => listener(payload as number)).not.toThrow();
      expectNothingSentToOthers();
    });
    it('interactableUpdate naming an area that is not a viewing area is ignored', () => {
      const listener = getEventListener(sender.socket, 'interactableUpdate');
      for (const id of ['Arcade1', 'Conv1', 'NoSuchArea']) {
        const fake = { id, type: 'ViewingArea', occupants: [], isPlaying: true, elapsedTimeSec: 0 };
        expect(() => listener(fake as Interactable)).not.toThrow();
      }
      expectNothingSentToOthers();
    });
    it('interactableUpdate with a malformed viewing area model is not relayed or stored', () => {
      const listener = getEventListener(sender.socket, 'interactableUpdate');
      const bad = { id: 'View1', type: 'ViewingArea', occupants: [], isPlaying: 'yes' };
      expect(() => listener(bad as unknown as Interactable)).not.toThrow();
      expectNothingSentToOthers();
      expect(town.getInteractable('View1').toModel()).toMatchObject({ isPlaying: false });
    });
    it('interactableUpdate relays only the viewing area fields, not extra ones', () => {
      const listener = getEventListener(sender.socket, 'interactableUpdate');
      const update = {
        id: 'View1',
        type: 'ViewingArea',
        occupants: [],
        isPlaying: true,
        elapsedTimeSec: 3,
        video: 'someVideo',
        extra: 'x'.repeat(1000),
      };
      listener(update as Interactable);
      const relayed = sender.socketToRoomMock.emit.mock.calls.find(
        c => c[0] === 'interactableUpdate',
      )?.[1];
      expect(relayed).toEqual({
        id: 'View1',
        type: 'ViewingArea',
        occupants: [],
        isPlaying: true,
        elapsedTimeSec: 3,
        video: 'someVideo',
      });
    });
    it('interactableCommand with a non-string interactableID is ignored', () => {
      const listener = getEventListener(sender.socket, 'interactableCommand');
      const command = { type: 'JoinGame', interactableID: { id: 'Arcade1' }, commandID: 'c1' };
      expect(() =>
        listener(command as unknown as InteractableCommand & InteractableCommandBase),
      ).not.toThrow();
      expectNothingSentToOthers();
    });
  });

  describe('Finding 3 and 8: playerMovement is checked and copied before use', () => {
    let mover: MockedPlayer;
    let other: MockedPlayer;

    beforeEach(async () => {
      [mover, other] = await joinPlayers(2);
      mover.moveTo(1000, 1000, 'left', false);
      clearAllEmits([mover, other]);
    });

    it.each<[string, unknown]>([
      ['x as a string', { x: 'a', y: 10, rotation: 'front', moving: false }],
      ['x as a numeric string', { x: '10', y: 10, rotation: 'front', moving: false }],
      ['y as NaN', { x: 10, y: NaN, rotation: 'front', moving: false }],
      ['x as Infinity', { x: Infinity, y: 10, rotation: 'front', moving: false }],
      ['an unknown rotation', { x: 10, y: 10, rotation: 'foo', moving: true }],
      ['rotation __proto__', { x: 10, y: 10, rotation: '__proto__', moving: true }],
      ['moving as a string', { x: 10, y: 10, rotation: 'front', moving: 'yes' }],
      ['a missing field', { x: 10, y: 10, rotation: 'front' }],
    ])('Drops a move with %s: no record and no broadcast', (_label, payload) => {
      getEventListener(mover.socket, 'playerMovement')(payload as PlayerLocation);
      expect(townEmitter.emit).not.toHaveBeenCalled();
      expect(other.socket.emit).not.toHaveBeenCalled();
      expect(playerOf(mover).location).toMatchObject({ x: 1000, y: 1000, rotation: 'left' });
      expect(town.lastRecordedPositionOf(idOf(mover))?.location).toMatchObject({ x: 1000 });
    });
    it('Never relays an extra field or a 100 KB string to another client', () => {
      const payload = {
        x: 20,
        y: 30,
        rotation: 'back',
        moving: true,
        secret: 'x'.repeat(100_000),
        interactableID: 'Conv1',
      };
      getEventListener(mover.socket, 'playerMovement')(payload as PlayerLocation);
      const sent = townEmitter.emit.mock.calls.find(c => c[0] === 'playerMoved')?.[1] as
        | PlayerModel
        | undefined;
      expect(sent?.location).toEqual({
        x: 20,
        y: 30,
        rotation: 'back',
        moving: true,
        interactableID: undefined,
      });
      expect(JSON.stringify(sent).length).toBeLessThan(1000);
      expect(playerOf(mover).location).not.toHaveProperty('secret');
    });
    it('sendVentEffect sends nothing to a viewer whose check throws, and does not throw', () => {
      town.setPlayersInMatch([idOf(mover), idOf(other)]);
      clearAllEmits([mover, other]);
      const effect = { playerID: idOf(mover), ventID: 'VentElectrical', action: 'enter' as const };
      expect(() =>
        town.sendVentEffect(effect, () => {
          throw new Error('broken estimate');
        }),
      ).not.toThrow();
      expect(other.socket.emit).not.toHaveBeenCalledWith('impostorVentEffect', effect);
    });
  });

  describe('Finding 6: the chat author is decided by the server', () => {
    it('Overwrites the author the browser claims with the user name of the sender', async () => {
      const [alice, bob] = await joinPlayers(2);
      const sent: ChatMessage = {
        author: playerOf(bob).userName,
        body: 'hi',
        dateCreated: new Date(),
        sid: 'm1',
      };
      getEventListener(alice.socket, 'chatMessage')(sent);
      const relayed = townEmitter.emit.mock.calls.find(c => c[0] === 'chatMessage')?.[1];
      expect(relayed).toEqual({ ...sent, author: playerOf(alice).userName });
      expect(town.getChatMessages(undefined)).toEqual([relayed]);
    });
    it('Does not relay a message whose body is not a string', async () => {
      const [alice, bob] = await joinPlayers(2);
      clearAllEmits([alice, bob]);
      const bad = { author: 'a', body: { evil: true }, sid: 'm1', dateCreated: new Date() };
      getEventListener(alice.socket, 'chatMessage')(bad as unknown as ChatMessage);
      expect(townEmitter.emit).not.toHaveBeenCalled();
      expect(town.getChatMessages(undefined)).toEqual([]);
    });
  });

  describe('Finding 3: a bogus move cannot make a player unkillable (real arcade match)', () => {
    it('A nearby Crewmate who sent a bogus rotation can still be killed', async () => {
      const players = await joinPlayers(4);
      const arcade = town.getInteractable('Arcade1') as ImpostorArcadeArea;
      players.forEach(each => arcade.handleCommand({ type: 'JoinGame' }, playerOf(each)));
      const game = arcade.game as ImpostorGame;
      arcade.handleCommand({ type: 'StartGame', gameID: game.id }, playerOf(players[0]));
      players.forEach(each => ackLatestForceMove(each));
      const impostorID = Array.from(game.impostorIDs())[0];
      const impostor = players.find(each => idOf(each) === impostorID) as MockedPlayer;
      const victim = players.find(each => idOf(each) !== impostorID) as MockedPlayer;

      placeAt(town, impostor, 5000, 4000);
      placeAt(town, victim, 5050, 4000);
      const bogus = { x: 5050, y: 4000, rotation: 'foo', moving: true };
      getEventListener(victim.socket, 'playerMovement')(bogus as unknown as PlayerLocation);
      clock.advance(100);

      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
      try {
        expect(() =>
          arcade.handleCommand(
            {
              type: 'ImpostorCommand',
              gameID: game.id,
              move: { moveType: 'KillPlayer', victimID: idOf(victim) },
            },
            playerOf(impostor),
          ),
        ).not.toThrow();
      } finally {
        nowSpy.mockRestore();
      }
      expect(game.state.deadPlayers).toContain(idOf(victim));
      game.endGame();
    });
  });

  describe('Finding 2: a hidden player who disconnects does not reveal their position', () => {
    let players: MockedPlayer[];
    let arcade: ImpostorArcadeArea;
    let game: ImpostorGame;

    async function startMatch(playerCount: number, impostorCount: 1 | 2): Promise<void> {
      players = await joinPlayers(playerCount);
      arcade = town.getInteractable('Arcade1') as ImpostorArcadeArea;
      players.forEach(each => arcade.handleCommand({ type: 'JoinGame' }, playerOf(each)));
      game = arcade.game as ImpostorGame;
      game.updateSettings(playerOf(players[0]), { impostorCount });
      arcade.handleCommand({ type: 'StartGame', gameID: game.id }, playerOf(players[0]));
      players.forEach(each => ackLatestForceMove(each));
    }

    function impostors(): MockedPlayer[] {
      return players.filter(each => game.impostorIDs().has(idOf(each)));
    }

    function crewmates(): MockedPlayer[] {
      return players.filter(each => !game.impostorIDs().has(idOf(each)));
    }

    let killOffsetMs = 0;

    function kill(killer: MockedPlayer, victim: MockedPlayer): void {
      placeAt(town, killer, 5000, 4000);
      placeAt(town, victim, 5050, 4000);
      killOffsetMs += 120_000;
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + killOffsetMs);
      try {
        arcade.handleCommand(
          {
            type: 'ImpostorCommand',
            gameID: game.id,
            move: { moveType: 'KillPlayer', victimID: idOf(victim) },
          },
          playerOf(killer),
        );
      } finally {
        nowSpy.mockRestore();
      }
      ackLatestForceMove(killer);
      expect(game.state.deadPlayers).toContain(idOf(victim));
    }

    function disconnect(who: MockedPlayer): void {
      getEventListener(who.socket, 'disconnect')('transport close');
    }

    afterEach(() => {
      if (game.state.status === 'IN_PROGRESS') {
        game.endGame();
      }
    });

    it('(a) A ghost leaving: the living get nothing about them, other ghosts do', async () => {
      await startMatch(5, 1);
      const [impostor] = impostors();
      const [ghost, otherGhost, ...living] = crewmates();
      kill(impostor, ghost);
      kill(impostor, otherGhost);
      placeAt(town, ghost, secretSpot.x, secretSpot.y);
      clearAllEmits(players);

      disconnect(ghost);

      expect(game.state.status).toBe('IN_PROGRESS');
      for (const viewer of [impostor, ...living]) {
        expect(positionLeaks(viewer, players, idOf(ghost), secretSpot)).toEqual([]);
      }
      const ghostToGhost = otherGhost.socket.emit.mock.calls.filter(
        c => c[0] === 'playerDisconnect' && (c[1] as PlayerModel).id === idOf(ghost),
      );
      expect(ghostToGhost).toHaveLength(1);
    });
    it('(b) An Impostor leaving from a vent: no living Crewmate gets their position', async () => {
      await startMatch(5, 2);
      const [venter, otherImpostor] = impostors();
      const vents = new VentNetwork();
      const elec = vents.getVent('VentElectrical');
      const sec = vents.getVent('VentSecurity');
      if (!elec || !sec) {
        throw new Error('Expected VentElectrical and VentSecurity');
      }
      placeAt(town, venter, elec.x + 10, elec.y);
      arcade.handleCommand(
        {
          type: 'ImpostorCommand',
          gameID: game.id,
          move: { moveType: 'EnterVent', ventID: 'VentElectrical' },
        },
        playerOf(venter),
      );
      ackLatestForceMove(venter);
      arcade.handleCommand(
        {
          type: 'ImpostorCommand',
          gameID: game.id,
          move: { moveType: 'TravelVent', targetVentID: 'VentSecurity' },
        },
        playerOf(venter),
      );
      ackLatestForceMove(venter);
      clearAllEmits(players);

      disconnect(venter);

      expect(game.state.status).toBe('IN_PROGRESS');
      expect(game.impostorIDs().has(idOf(otherImpostor))).toBe(true);
      for (const viewer of crewmates()) {
        expect(positionLeaks(viewer, players, idOf(venter), sec)).toEqual([]);
      }
    });
    it('(b2) The only Impostor leaving from a vent ends the game, unrevealed', async () => {
      await startMatch(4, 1);
      const [venter] = impostors();
      const elec = new VentNetwork().getVent('VentElectrical');
      if (!elec) {
        throw new Error('Expected VentElectrical');
      }
      placeAt(town, venter, elec.x + 10, elec.y);
      arcade.handleCommand(
        {
          type: 'ImpostorCommand',
          gameID: game.id,
          move: { moveType: 'EnterVent', ventID: 'VentElectrical' },
        },
        playerOf(venter),
      );
      ackLatestForceMove(venter);
      clearAllEmits(players);

      disconnect(venter);

      expect(game.state.status).toBe('OVER');
      for (const viewer of crewmates()) {
        expect(positionLeaks(viewer, players, idOf(venter), elec)).toEqual([]);
      }
    });
    it('(c) A living player leaving: everyone who sees them gets playerDisconnect', async () => {
      await startMatch(5, 1);
      const [leaver, ...stayers] = crewmates();
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
      // Everyone within sight of each other (limited vision, EX-13): the seats are up to 600 px
      // apart, wider than a Crewmate's vision
      players.forEach((each, index) => placeAt(town, each, 5000 + 40 * index, 4000));
      clearAllEmits(players);

      disconnect(leaver);

      for (const viewer of [...impostors(), ...stayers]) {
        const disconnects = viewer.socket.emit.mock.calls.filter(
          c => c[0] === 'playerDisconnect' && (c[1] as PlayerModel).id === idOf(leaver),
        );
        expect(disconnects).toHaveLength(1);
      }
    });
    it('(d) The normal town (no match): the departure is still one room broadcast', async () => {
      const [leaver, stayer] = await joinPlayers(2);
      leaver.moveTo(secretSpot.x, secretSpot.y);
      clearAllEmits([leaver, stayer]);

      disconnect(leaver);

      const broadcast = townEmitter.emit.mock.calls.filter(c => c[0] === 'playerDisconnect');
      expect(broadcast).toHaveLength(1);
      expect((broadcast[0][1] as PlayerModel).id).toBe(idOf(leaver));
      expect(stayer.socket.emit).not.toHaveBeenCalled();
      expect(town.players.map(each => each.id)).toEqual([idOf(stayer)]);
    });
  });
});
