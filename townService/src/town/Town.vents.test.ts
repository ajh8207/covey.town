import { ITiledMap } from '@jonbell/tiled-map-type-guard';
import { mock, mockDeep } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import AgoraVideo from '../lib/AgoraVideo';
import Player from '../lib/Player';
import {
  ForceMovePayload,
  ImpostorVentEffect,
  Player as PlayerModel,
  TownEmitter,
} from '../types/CoveyTownSocket';
import { getEventListener, MockedPlayer, mockPlayer } from '../TestUtils';
import ImpostorArcadeArea from './games/ImpostorArcadeArea';
import ImpostorGame, { DEFAULT_MEETING_SEATS } from './games/ImpostorGame';
import VentNetwork from './impostor/vents/VentNetwork';
import Town from './Town';

const mockAgoraVideo = mockDeep<AgoraVideo>();
jest.spyOn(AgoraVideo, 'getInstance').mockReturnValue(mockAgoraVideo);

const arcadeMap: ITiledMap = {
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

function ventEffectsSentTo(viewer: MockedPlayer): ImpostorVentEffect[] {
  return viewer.socket.emit.mock.calls
    .filter(c => c[0] === 'impostorVentEffect')
    .map(c => c[1] as ImpostorVentEffect);
}

function joinsSentTo(viewer: MockedPlayer, subjectID: string): PlayerModel[] {
  return viewer.socket.emit.mock.calls
    .filter(c => c[0] === 'playerJoined' && (c[1] as PlayerModel).id === subjectID)
    .map(c => c[1] as PlayerModel);
}

function ackLatestForceMove(who: MockedPlayer): void {
  const forceMoves = who.socket.emit.mock.calls
    .filter(c => c[0] === 'forceMove')
    .map(c => c[1] as ForceMovePayload);
  const latest = forceMoves[forceMoves.length - 1];
  if (latest) {
    getEventListener(who.socket, 'forceMoveAck')(latest.seq);
  }
}

describe('Town Venting Integration (Task DS-5)', () => {
  let town: Town;
  let arcade: ImpostorArcadeArea;
  let players: MockedPlayer[];
  let game: ImpostorGame;
  let impostor: MockedPlayer;
  let nearCrew: MockedPlayer;
  let farCrew: MockedPlayer;
  let ghostCrew: MockedPlayer;
  const network = new VentNetwork();

  beforeEach(async () => {
    mockAgoraVideo.getTokenForTown.mockClear();
    town = new Town(nanoid(), true, nanoid(), mock<TownEmitter>());
    town.initializeFromMap(arcadeMap);
    arcade = town.getInteractable('Arcade1') as ImpostorArcadeArea;

    players = Array.from({ length: 4 }, () => mockPlayer(town.townID));
    await Promise.all(
      players.map(async p => {
        p.player = await town.addPlayer(p.userName, p.socket);
        arcade.handleCommand({ type: 'JoinGame' }, playerOf(p));
      }),
    );

    game = arcade.game as ImpostorGame;
    arcade.handleCommand({ type: 'StartGame', gameID: game.id }, playerOf(players[0]));
    players.forEach(p => ackLatestForceMove(p));

    const impID = Array.from(game.impostorIDs())[0];
    impostor = players.find(p => playerOf(p).id === impID) as MockedPlayer;
    const crew = players.filter(p => playerOf(p).id !== impID);
    [nearCrew, farCrew, ghostCrew] = crew;
  });

  afterEach(() => {
    game.endGame();
  });

  /**
   * Puts a player somewhere by a server-forced move. A player in the match cannot jump there by
   * sending a position (the speed check, DS-6, refuses a teleport), but the server may move them.
   */
  function placeAt(who: MockedPlayer, x: number, y: number): void {
    town.forceMove(playerOf(who).id, { x, y }, 'SPAWN');
    ackLatestForceMove(who);
  }

  it('scopes impostorVentEffect to nearby living Crewmates and ghosts', () => {
    const elec = network.getVent('VentElectrical');
    const sec = network.getVent('VentSecurity');
    if (!elec || !sec) throw new Error('Expected vents');

    // Eliminate ghostCrew so we can verify ghosts still see distant vent animations
    placeAt(impostor, elec.x, elec.y);
    placeAt(ghostCrew, elec.x + 20, elec.y);
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    arcade.handleCommand(
      {
        type: 'ImpostorCommand',
        gameID: game.id,
        move: { moveType: 'KillPlayer', victimID: playerOf(ghostCrew).id },
      },
      playerOf(impostor),
    );
    nowSpy.mockRestore();
    ackLatestForceMove(impostor);
    expect(game.state.deadPlayers).toContain(playerOf(ghostCrew).id);

    // Position players: nearCrew near Electrical, farCrew 4800+ px away in Navigation
    placeAt(impostor, elec.x, elec.y);
    placeAt(nearCrew, elec.x + 200, elec.y);
    placeAt(farCrew, 8200, 3100);
    placeAt(ghostCrew, 8200, 3100);

    players.forEach(p => p.socket.emit.mockClear());

    // Enter VentElectrical
    arcade.handleCommand(
      {
        type: 'ImpostorCommand',
        gameID: game.id,
        move: { moveType: 'EnterVent', ventID: 'VentElectrical' },
      },
      playerOf(impostor),
    );

    expect(ventEffectsSentTo(farCrew)).toHaveLength(0);
    expect(ventEffectsSentTo(nearCrew)).toEqual([
      { playerID: playerOf(impostor).id, ventID: 'VentElectrical', action: 'enter' },
    ]);
    expect(ventEffectsSentTo(ghostCrew)).toEqual([
      { playerID: playerOf(impostor).id, ventID: 'VentElectrical', action: 'enter' },
    ]);

    // Travel to VentSecurity (far from nearCrew, still far from farCrew)
    players.forEach(p => p.socket.emit.mockClear());
    arcade.handleCommand(
      {
        type: 'ImpostorCommand',
        gameID: game.id,
        move: { moveType: 'TravelVent', targetVentID: 'VentSecurity' },
      },
      playerOf(impostor),
    );
    expect(ventEffectsSentTo(farCrew)).toHaveLength(0);
    expect(ventEffectsSentTo(nearCrew)).toHaveLength(0);

    // Exit at VentSecurity (nearCrew is at ~3650,3650 -> >900 px from Security 2700,3000)
    placeAt(nearCrew, sec.x + 150, sec.y);
    players.forEach(p => p.socket.emit.mockClear());
    arcade.handleCommand(
      {
        type: 'ImpostorCommand',
        gameID: game.id,
        move: { moveType: 'ExitVent' },
      },
      playerOf(impostor),
    );

    expect(ventEffectsSentTo(farCrew)).toHaveLength(0);
    expect(ventEffectsSentTo(nearCrew)).toEqual([
      { playerID: playerOf(impostor).id, ventID: 'VentSecurity', action: 'exit' },
    ]);
    expect(ventEffectsSentTo(ghostCrew)).toEqual([
      { playerID: playerOf(impostor).id, ventID: 'VentSecurity', action: 'exit' },
    ]);
  });

  it('emits playerJoined at the cafeteria seat when a meeting starts while venting', () => {
    const elec = network.getVent('VentElectrical');
    if (!elec) throw new Error('Expected VentElectrical');

    placeAt(impostor, elec.x, elec.y);
    placeAt(farCrew, 4768, 1834);

    arcade.handleCommand(
      {
        type: 'ImpostorCommand',
        gameID: game.id,
        move: { moveType: 'EnterVent', ventID: 'VentElectrical' },
      },
      playerOf(impostor),
    );

    farCrew.socket.emit.mockClear();

    arcade.handleCommand(
      {
        type: 'ImpostorCommand',
        gameID: game.id,
        move: { moveType: 'CallMeeting' },
      },
      playerOf(farCrew),
    );

    const joins = joinsSentTo(farCrew, playerOf(impostor).id);
    expect(joins).toHaveLength(1);
    const impSeatIndex = game.state.alivePlayers.indexOf(playerOf(impostor).id);
    const expectedSeat = DEFAULT_MEETING_SEATS[impSeatIndex % DEFAULT_MEETING_SEATS.length];
    expect(joins[0].location.x).toBe(expectedSeat.x);
    expect(joins[0].location.y).toBe(expectedSeat.y);
    expect(joins[0].location.x).not.toBe(elec.x);
  });
});
