// Task DS-9: Multi-Machine Arcade Sessions Unit & Integration Tests
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { ITiledMap } from '@jonbell/tiled-map-type-guard';
import { mock, mockDeep } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import Player from '../lib/Player';
import AgoraVideo from '../lib/AgoraVideo';
import {
  ChatMessage,
  ImpostorTaskEffect,
  TownEmitter,
  ViewingArea as ViewingAreaModel,
} from '../types/CoveyTownSocket';
import { getEventListener, MockedPlayer, mockPlayer } from '../TestUtils';
import ImpostorArcadeArea from './games/ImpostorArcadeArea';
import ImpostorGame from './games/ImpostorGame';
import SessionVisibilityPolicy, {
  VisibilityClass,
} from './impostor/visibility/SessionVisibilityPolicy';
import Town from './Town';
import ViewingArea from './ViewingArea';

const mockAgoraVideo = mockDeep<AgoraVideo>();
jest.spyOn(AgoraVideo, 'getInstance').mockReturnValue(mockAgoraVideo);

const twoArcadeMap: ITiledMap = {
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
          type: 'ImpostorArcade',
          height: 40,
          id: 56,
          name: 'Arcade2',
          rotation: 0,
          visible: true,
          width: 60,
          x: 300,
          y: 100,
        },
        {
          type: 'ViewingArea',
          height: 40,
          id: 60,
          name: 'ViewingArea1',
          rotation: 0,
          visible: true,
          width: 60,
          x: 500,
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

function playerOf(mocked: MockedPlayer): Player {
  if (!mocked.player) {
    throw new Error('player is undefined');
  }
  return mocked.player;
}

function idOf(player: MockedPlayer): string {
  return playerOf(player).id;
}

function activeGame(area: ImpostorArcadeArea): ImpostorGame {
  if (!area.game) {
    throw new Error('game is undefined');
  }
  return area.game as ImpostorGame;
}

function chatSentTo(viewer: MockedPlayer): ChatMessage[] {
  return viewer.socket.emit.mock.calls
    .filter(eachCall => eachCall[0] === 'chatMessage')
    .map(eachCall => eachCall[1] as ChatMessage);
}

function taskEffectsSentTo(viewer: MockedPlayer): ImpostorTaskEffect[] {
  return viewer.socket.emit.mock.calls
    .filter(eachCall => eachCall[0] === 'impostorTaskEffect')
    .map(eachCall => eachCall[1] as ImpostorTaskEffect);
}

describe('Town Multi-Machine Arcade Sessions (Task DS-9)', () => {
  let town: Town;
  let townEmitter: ReturnType<typeof mock<TownEmitter>>;
  let arcade1: ImpostorArcadeArea;
  let arcade2: ImpostorArcadeArea;

  beforeEach(() => {
    mockAgoraVideo.getTokenForTown.mockClear();
    townEmitter = mock<TownEmitter>();
    town = new Town(nanoid(), true, nanoid(), townEmitter);
    town.initializeFromMap(twoArcadeMap);
    arcade1 = town.getInteractable('Arcade1') as ImpostorArcadeArea;
    arcade2 = town.getInteractable('Arcade2') as ImpostorArcadeArea;
  });

  describe('Map initialization and session hosting', () => {
    it('Instantiates two distinct ImpostorArcadeArea interactables from the map', () => {
      expect(arcade1).toBeInstanceOf(ImpostorArcadeArea);
      expect(arcade2).toBeInstanceOf(ImpostorArcadeArea);
      expect(arcade1.id).toBe('Arcade1');
      expect(arcade2.id).toBe('Arcade2');
    });

    it('Wires independent session hosts to each arcade cabinet', () => {
      const host1 = town.createSessionHostForArea('Arcade1');
      const host2 = town.createSessionHostForArea('Arcade2');
      expect(host1).toBeDefined();
      expect(host2).toBeDefined();
      expect(host1).not.toBe(host2);
    });

    it('Loads the real indoors.json tilemap without interactable overlaps', () => {
      const mapPath = resolve(__dirname, '../../../frontend/public/assets/tilemaps/indoors.json');
      const raw = JSON.parse(readFileSync(mapPath, 'utf8'));
      const realMap = ITiledMap.parse(raw);
      const realTown = new Town(nanoid(), true, nanoid(), mock<TownEmitter>());
      expect(() => realTown.initializeFromMap(realMap)).not.toThrow();
      expect(realTown.getInteractable('Graveyard Shift')).toBeInstanceOf(ImpostorArcadeArea);
      expect(realTown.getInteractable('Graveyard Shift 2')).toBeInstanceOf(ImpostorArcadeArea);
    });
  });

  describe('Concurrent Lobbies', () => {
    let p1: MockedPlayer;
    let p2: MockedPlayer;
    let p3: MockedPlayer;
    let p4: MockedPlayer;

    beforeEach(async () => {
      p1 = mockPlayer(town.townID);
      p2 = mockPlayer(town.townID);
      p3 = mockPlayer(town.townID);
      p4 = mockPlayer(town.townID);
      p1.player = await town.addPlayer(p1.userName, p1.socket);
      p2.player = await town.addPlayer(p2.userName, p2.socket);
      p3.player = await town.addPlayer(p3.userName, p3.socket);
      p4.player = await town.addPlayer(p4.userName, p4.socket);
    });

    it('Allows players to join separate arcade lobbies concurrently', () => {
      arcade1.handleCommand({ type: 'JoinGame' }, playerOf(p1));
      arcade1.handleCommand({ type: 'JoinGame' }, playerOf(p2));
      arcade2.handleCommand({ type: 'JoinGame' }, playerOf(p3));
      arcade2.handleCommand({ type: 'JoinGame' }, playerOf(p4));

      expect(arcade1.game?.players.map(p => p.id)).toEqual([idOf(p1), idOf(p2)]);
      expect(arcade2.game?.players.map(p => p.id)).toEqual([idOf(p3), idOf(p4)]);

      expect(town.getAboardAreaForPlayer(idOf(p1))).toBe('Arcade1');
      expect(town.getAboardAreaForPlayer(idOf(p2))).toBe('Arcade1');
      expect(town.getAboardAreaForPlayer(idOf(p3))).toBe('Arcade2');
      expect(town.getAboardAreaForPlayer(idOf(p4))).toBe('Arcade2');
      expect(town.isAboard(idOf(p1))).toBe(true);
      expect(town.isAboard(idOf(p3))).toBe(true);
    });

    it('Isolates movement events between players in different arcade lobbies', () => {
      arcade1.handleCommand({ type: 'JoinGame' }, playerOf(p1));
      arcade1.handleCommand({ type: 'JoinGame' }, playerOf(p2));
      arcade2.handleCommand({ type: 'JoinGame' }, playerOf(p3));
      arcade2.handleCommand({ type: 'JoinGame' }, playerOf(p4));

      p1.socket.emit.mockClear();
      p2.socket.emit.mockClear();
      p3.socket.emit.mockClear();
      p4.socket.emit.mockClear();

      p1.moveTo(350, 450);

      // p2 (same game) receives p1's movement
      const p2MoveEvents = p2.socket.emit.mock.calls.filter(c => c[0] === 'playerMoved');
      expect(p2MoveEvents.length).toBeGreaterThan(0);

      // p3 and p4 (different game) do NOT receive p1's movement
      const p3MoveEvents = p3.socket.emit.mock.calls.filter(c => c[0] === 'playerMoved');
      const p4MoveEvents = p4.socket.emit.mock.calls.filter(c => c[0] === 'playerMoved');
      expect(p3MoveEvents).toHaveLength(0);
      expect(p4MoveEvents).toHaveLength(0);
    });
  });

  describe('Concurrent Games In Progress', () => {
    let p1: MockedPlayer;
    let p2: MockedPlayer;
    let p3: MockedPlayer;
    let p4: MockedPlayer;
    let q1: MockedPlayer;
    let q2: MockedPlayer;
    let q3: MockedPlayer;
    let q4: MockedPlayer;

    beforeEach(async () => {
      p1 = mockPlayer(town.townID);
      p2 = mockPlayer(town.townID);
      p3 = mockPlayer(town.townID);
      p4 = mockPlayer(town.townID);
      q1 = mockPlayer(town.townID);
      q2 = mockPlayer(town.townID);
      q3 = mockPlayer(town.townID);
      q4 = mockPlayer(town.townID);

      await Promise.all(
        [p1, p2, p3, p4, q1, q2, q3, q4].map(async p => {
          p.player = await town.addPlayer(p.userName, p.socket);
        }),
      );

      // 4 players join Arcade 1
      for (const p of [p1, p2, p3, p4]) {
        arcade1.handleCommand({ type: 'JoinGame' }, playerOf(p));
      }
      // 4 players join Arcade 2
      for (const q of [q1, q2, q3, q4]) {
        arcade2.handleCommand({ type: 'JoinGame' }, playerOf(q));
      }
    });

    it('Starting match in Cabinet 1 leaves Cabinet 2 lobby active and unstarted', () => {
      const game1ID = activeGame(arcade1).id;
      arcade1.handleCommand({ type: 'StartGame', gameID: game1ID }, playerOf(p1));

      expect(arcade1.game?.state.status).toBe('IN_PROGRESS');
      expect(arcade2.game?.state.status).toBe('WAITING_TO_START');

      expect(town.isInMatch(idOf(p1))).toBe(true);
      expect(town.isInMatch(idOf(q1))).toBe(false);
      expect(town.getMatchAreaForPlayer(idOf(p1))).toBe('Arcade1');
      expect(town.getMatchAreaForPlayer(idOf(q1))).toBeUndefined();
    });

    it('Runs two separate matches concurrently with independent game state', () => {
      const game1ID = activeGame(arcade1).id;
      const game2ID = activeGame(arcade2).id;
      expect(game1ID).not.toBe(game2ID);

      arcade1.handleCommand({ type: 'StartGame', gameID: game1ID }, playerOf(p1));
      arcade2.handleCommand({ type: 'StartGame', gameID: game2ID }, playerOf(q1));

      expect(arcade1.game?.state.status).toBe('IN_PROGRESS');
      expect(arcade2.game?.state.status).toBe('IN_PROGRESS');

      expect(town.getMatchAreaForPlayer(idOf(p1))).toBe('Arcade1');
      expect(town.getMatchAreaForPlayer(idOf(q1))).toBe('Arcade2');

      expect(town.isInMatch(idOf(p1))).toBe(true);
      expect(town.isInMatch(idOf(q1))).toBe(true);
    });

    it('Isolates in-game chat to players in the same match during meetings', () => {
      const game1ID = activeGame(arcade1).id;
      const game2ID = activeGame(arcade2).id;
      arcade1.handleCommand({ type: 'StartGame', gameID: game1ID }, playerOf(p1));
      arcade2.handleCommand({ type: 'StartGame', gameID: game2ID }, playerOf(q1));

      const message: ChatMessage = {
        author: idOf(p1),
        body: 'Cabinet 1 meeting discussion',
        dateCreated: new Date(),
        sid: 'chat-test-msg',
      };

      // Outside meetings: blocked between all match players
      getEventListener(p1.socket, 'chatMessage')(message);
      expect(chatSentTo(p2)).toHaveLength(0);
      expect(chatSentTo(q1)).toHaveLength(0);
      // The server writes the sender's user name as author (G19)
      const relayed = { ...message, author: p1.userName };
      expect(chatSentTo(p1)).toEqual([relayed]);

      // Cabinet 1 calls a meeting
      town.setMeetingActiveForArea('Arcade1', true);
      p1.socket.emit.mockClear();
      p2.socket.emit.mockClear();
      q1.socket.emit.mockClear();

      getEventListener(p1.socket, 'chatMessage')(message);

      // p2 (Cabinet 1) receives the message
      expect(chatSentTo(p2)).toEqual([relayed]);
      // q1 (Cabinet 2) does NOT receive the message
      expect(chatSentTo(q1)).toHaveLength(0);
      // p1 (author) receives its own message echoed
      expect(chatSentTo(p1)).toEqual([relayed]);

      // Message from q1 in Cabinet 2 (not in meeting) is still blocked
      p1.socket.emit.mockClear();
      p2.socket.emit.mockClear();
      q1.socket.emit.mockClear();
      q2.socket.emit.mockClear();

      const qMessage: ChatMessage = {
        author: idOf(q1),
        body: 'Cabinet 2 chat',
        dateCreated: new Date(),
        sid: 'chat-q-msg',
      };
      getEventListener(q1.socket, 'chatMessage')(qMessage);
      expect(chatSentTo(q2)).toHaveLength(0);
      expect(chatSentTo(p1)).toHaveLength(0);
      expect(chatSentTo(q1)).toEqual([{ ...qMessage, author: q1.userName }]);
    });

    it('Isolates task visual effects to the same match area', () => {
      const game1ID = activeGame(arcade1).id;
      const game2ID = activeGame(arcade2).id;
      arcade1.handleCommand({ type: 'StartGame', gameID: game1ID }, playerOf(p1));
      arcade2.handleCommand({ type: 'StartGame', gameID: game2ID }, playerOf(q1));

      p1.socket.emit.mockClear();
      p2.socket.emit.mockClear();
      q1.socket.emit.mockClear();
      q2.socket.emit.mockClear();

      const effect: ImpostorTaskEffect = {
        playerID: idOf(p1),
        kind: 'asteroids',
        station: 'Weapons',
        ending: true,
      };

      town.sendTaskEffect(effect);

      // p2 (Cabinet 1) receives the task effect
      expect(taskEffectsSentTo(p2)).toEqual([effect]);
      // p1 (author) does not receive it back
      expect(taskEffectsSentTo(p1)).toHaveLength(0);
      // q1 and q2 (Cabinet 2) never receive Cabinet 1's task effect
      expect(taskEffectsSentTo(q1)).toHaveLength(0);
      expect(taskEffectsSentTo(q2)).toHaveLength(0);
    });

    it('Ending game in Cabinet 1 does not affect Cabinet 2 match in progress', () => {
      const game1ID = activeGame(arcade1).id;
      const game2ID = activeGame(arcade2).id;
      arcade1.handleCommand({ type: 'StartGame', gameID: game1ID }, playerOf(p1));
      arcade2.handleCommand({ type: 'StartGame', gameID: game2ID }, playerOf(q1));

      const game1 = activeGame(arcade1);
      game1.endGame('Crewmates');

      expect(arcade1.game?.state.status).toBe('OVER');
      expect(arcade2.game?.state.status).toBe('IN_PROGRESS');

      // Cabinet 2 players are still in match
      expect(town.isInMatch(idOf(q1))).toBe(true);
      expect(town.isInMatch(idOf(q2))).toBe(true);
      expect(town.getMatchAreaForPlayer(idOf(q1))).toBe('Arcade2');

      // Cabinet 1 players are no longer in match
      expect(town.isInMatch(idOf(p1))).toBe(false);
      expect(town.getMatchAreaForPlayer(idOf(p1))).toBeUndefined();
    });

    it('Filters area updates and ViewingArea relays using area-scoped policies', () => {
      const viewingAreaModel: ViewingAreaModel = {
        id: 'ViewingArea1',
        elapsedTimeSec: 0,
        isPlaying: false,
        video: undefined,
        occupants: [],
        type: 'ViewingArea',
      };
      const viewingArea = town.getInteractable('ViewingArea1') as ViewingArea;

      const classByPlayer = new Map<string, VisibilityClass>([
        [idOf(p1), 'alive'],
        [idOf(p2), 'ghost'],
        [idOf(p3), 'spectator'],
      ]);
      town.setPlayersInMatchForArea('Arcade1', [idOf(p1), idOf(p2), idOf(p3)]);
      town.setVisibilityPolicyForArea(
        'Arcade1',
        new SessionVisibilityPolicy({
          visibilityClassOf: classifiedID => classByPlayer.get(classifiedID) ?? 'outsider',
        }),
      );

      p1.socket.emit.mockClear();
      p2.socket.emit.mockClear();
      townEmitter.emit.mockClear();

      viewingArea.add(playerOf(p1));
      viewingArea.add(playerOf(p2));
      viewingArea.add(playerOf(p3));

      const p1AreaUpdates = p1.socket.emit.mock.calls
        .filter(c => c[0] === 'interactableUpdate')
        .map(c => c[1] as ViewingAreaModel);
      expect(p1AreaUpdates.length).toBeGreaterThan(0);
      expect(p1AreaUpdates[p1AreaUpdates.length - 1].occupants).toEqual([idOf(p1)]);

      const p2AreaUpdates = p2.socket.emit.mock.calls
        .filter(c => c[0] === 'interactableUpdate')
        .map(c => c[1] as ViewingAreaModel);
      expect(p2AreaUpdates.length).toBeGreaterThan(0);
      expect(p2AreaUpdates[p2AreaUpdates.length - 1].occupants).toEqual([
        idOf(p1),
        idOf(p2),
        idOf(p3),
      ]);

      expect(townEmitter.emit.mock.calls.filter(c => c[0] === 'interactableUpdate')).toHaveLength(
        0,
      );

      // Verify ViewingArea interactableUpdate relay also filters per viewer
      p1.socket.emit.mockClear();
      p2.socket.emit.mockClear();
      townEmitter.emit.mockClear();

      const relayHandler = getEventListener(p2.socket, 'interactableUpdate') as (
        update: ViewingAreaModel,
      ) => void;
      relayHandler({
        ...viewingAreaModel,
        isPlaying: true,
        elapsedTimeSec: 12,
        occupants: [idOf(p1), idOf(p2), idOf(p3)],
      });

      const relayedToP1 = p1.socket.emit.mock.calls
        .filter(c => c[0] === 'interactableUpdate')
        .map(c => c[1] as ViewingAreaModel);
      expect(relayedToP1).toHaveLength(1);
      expect(relayedToP1[0].occupants).toEqual([idOf(p1)]);
      expect(relayedToP1[0].isPlaying).toBe(true);
      expect(townEmitter.emit.mock.calls.filter(c => c[0] === 'interactableUpdate')).toHaveLength(
        0,
      );
    });
  });
});
