// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Security pass finding 5: CompleteTask and CallMeeting are refused away from the console or the
// emergency button, an honest player at the farthest spot the client allows is still accepted,
// and a refused command changes nothing and sends nothing.
import { ITiledMap } from '@jonbell/tiled-map-type-guard';
import { DeepMockProxy, mock, mockDeep } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import AgoraVideo from '../../lib/AgoraVideo';
import { GAME_NOT_IN_PROGRESS_MESSAGE } from '../../lib/InvalidParametersError';
import Player from '../../lib/Player';
import {
  createPlayerForTesting,
  getEventListener,
  MockedPlayer,
  mockPlayer,
} from '../../TestUtils';
import {
  ForceMovePayload,
  ImpostorMove,
  PlayerLocation,
  TownEmitter,
} from '../../types/CoveyTownSocket';
import FakeClock from '../impostor/FakeClock';
import {
  CLIENT_EDGE_RANGE_PX,
  CLIENT_EMERGENCY_REACH_PX,
  CLIENT_KEEP_MARGIN_PX,
  ConsoleBox,
  EMERGENCY_BUTTON_OUT_OF_RANGE_MESSAGE,
  emergencyButtonSpot,
  EMERGENCY_REACH_PX,
  isWithinEmergencyReach,
  POSITION_UNKNOWN_MESSAGE,
  taskConsoles,
  TASK_NOT_IN_PLAY_MESSAGE,
  TASK_OUT_OF_RANGE_MESSAGE,
  TASK_REACH_PX,
  UNKNOWN_TASK_STATION_MESSAGE,
} from '../impostor/InteractionReach';
import SessionHost from '../impostor/SessionHost';
import Town from '../Town';
import ImpostorArcadeArea from './ImpostorArcadeArea';
import ImpostorGame, { DEFAULT_MEETING_SEATS } from './ImpostorGame';

const mockAgoraVideo = mockDeep<AgoraVideo>();
jest.spyOn(AgoraVideo, 'getInstance').mockReturnValue(mockAgoraVideo);

/** The farthest an honest client uses a console from: its reach plus the keep margin. */
const CLIENT_TASK_MAX_PX = CLIENT_EDGE_RANGE_PX + CLIENT_KEEP_MARGIN_PX;

function standing(x: number, y: number): PlayerLocation {
  return { x, y, moving: false, rotation: 'front' };
}

/** A spot `gap` px out from the console's right edge, level with its middle. */
function rightOf(box: ConsoleBox, gap: number): PlayerLocation {
  return standing(box.x + box.width + gap, box.y + box.height / 2);
}

/** A spot `gap` px out from the console's top left corner, diagonally. */
function offTopLeft(box: ConsoleBox, gap: number): PlayerLocation {
  return standing(box.x - gap / Math.SQRT2, box.y - gap / Math.SQRT2);
}

describe('ImpostorGame range checks (CompleteTask and CallMeeting)', () => {
  let host: SessionHost;
  let clock: FakeClock;
  let game: ImpostorGame;
  let players: Player[];
  let crewmate: Player;
  let impostor: Player;
  const locations = new Map<string, PlayerLocation>();

  const completeTask = (by: Player, station: string) =>
    game.applyMove({
      gameID: game.id,
      playerID: by.id,
      move: { moveType: 'CompleteTask', taskID: station },
    });
  const callMeeting = (by: Player) =>
    game.applyMove({ gameID: game.id, playerID: by.id, move: { moveType: 'CallMeeting' } });

  /** Gives the crewmate exactly one task, done at this one station. */
  function assignOnly(station: string): void {
    game.taskManager.assignPlayerTasks(
      crewmate.id,
      [{ id: 'Probe', stages: [{ stationIds: [station], requiredCount: 1 }] }],
      1,
    );
  }

  function probeDone(): boolean {
    return game.tasksForPlayer(crewmate.id)[0]?.completed ?? false;
  }

  function clearHostCalls(): void {
    Object.values(host).forEach(each => {
      if (jest.isMockFunction(each)) {
        each.mockClear();
      }
    });
  }

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['performance'] });
    locations.clear();
    host = mock<SessionHost>({ estimatedLocationOf: (id: string) => locations.get(id) });
    clock = new FakeClock(1_000_000);
    game = new ImpostorGame(host, clock);
    players = Array.from({ length: 4 }, () => createPlayerForTesting());
    players.forEach(each => game.join(each));
    game.startGame(players[0]);
    impostor = players.find(each => game.assignedRoles?.[each.id] === 'Impostor') as Player;
    crewmate = players.find(each => game.assignedRoles?.[each.id] === 'Crewmate') as Player;
  });

  afterEach(() => {
    game.endGame();
    jest.useRealTimers();
  });

  describe('CompleteTask', () => {
    // A wall console whose map point is up in the wall face (CleanO2Filter's is 130 px from its
    // drawn box, FixWiring6's 317 px), the helm pair, the Scan pad, and two small consoles.
    it.each([
      'FixWiring6',
      'CleanO2Filter',
      'ChartCourse',
      'StabilizeSteering',
      'SubmitScan',
      'FuelEngine',
      'UnlockManifolds',
    ])('accepts %s from the farthest spot the client allows, plus the estimate error', station => {
      const box = taskConsoles[station];
      assignOnly(station);
      locations.set(crewmate.id, offTopLeft(box, CLIENT_TASK_MAX_PX));
      expect(() => completeTask(crewmate, station)).not.toThrow();
      expect(probeDone()).toBe(true);

      assignOnly(station);
      locations.set(crewmate.id, rightOf(box, TASK_REACH_PX));
      completeTask(crewmate, station);
      expect(probeDone()).toBe(true);
    });

    it('refuses a crewmate across the room, and changes and sends nothing', () => {
      assignOnly('FixWiring6');
      locations.set(crewmate.id, rightOf(taskConsoles.FixWiring6, TASK_REACH_PX + 1));
      const before = JSON.stringify(game.toModel());
      clearHostCalls();

      expect(() => completeTask(crewmate, 'FixWiring6')).toThrow(TASK_OUT_OF_RANGE_MESSAGE);

      expect(JSON.stringify(game.toModel())).toBe(before);
      expect(host.sendPrivateState).not.toHaveBeenCalled();
      expect(host.forceMove).not.toHaveBeenCalled();
      expect(probeDone()).toBe(false);
      // The refused call marked nothing: the same station still counts from the console.
      locations.set(crewmate.id, rightOf(taskConsoles.FixWiring6, 0));
      completeTask(crewmate, 'FixWiring6');
      expect(probeDone()).toBe(true);
    });

    it('refuses a crewmate standing on the map point of a far console from the other side', () => {
      // FixWiring6's map point is 317 px from its console; 250 px past the point is too far.
      assignOnly('FixWiring6');
      locations.set(crewmate.id, standing(4567.67 + 250, 1426.11));
      expect(() => completeTask(crewmate, 'FixWiring6')).toThrow(TASK_OUT_OF_RANGE_MESSAGE);
    });

    it('refuses an unknown or NaN position', () => {
      assignOnly('SubmitScan');
      expect(() => completeTask(crewmate, 'SubmitScan')).toThrow(POSITION_UNKNOWN_MESSAGE);
      locations.set(crewmate.id, standing(NaN, taskConsoles.SubmitScan.y));
      expect(() => completeTask(crewmate, 'SubmitScan')).toThrow(TASK_OUT_OF_RANGE_MESSAGE);
      expect(probeDone()).toBe(false);
    });

    it.each(['NoSuchStation', '__proto__', 'constructor'])(
      'refuses %s: not on the map',
      station => {
        locations.set(crewmate.id, rightOf(taskConsoles.SubmitScan, 0));
        expect(() => completeTask(crewmate, station)).toThrow(UNKNOWN_TASK_STATION_MESSAGE);
      },
    );

    it('refuses during a meeting, and changes nothing', () => {
      assignOnly('SubmitScan');
      locations.set(crewmate.id, rightOf(taskConsoles.SubmitScan, 0));
      locations.set(impostor.id, standing(emergencyButtonSpot.x, emergencyButtonSpot.y));
      callMeeting(impostor);
      expect(game.state.isMeetingActive).toBe(true);
      const before = JSON.stringify(game.toModel());

      expect(() => completeTask(crewmate, 'SubmitScan')).toThrow(TASK_NOT_IN_PLAY_MESSAGE);
      expect(JSON.stringify(game.toModel())).toBe(before);
      expect(probeDone()).toBe(false);
    });

    it('refuses in the lobby and after the match, as every move is', () => {
      const lobby = new ImpostorGame(host, clock);
      players.forEach(each => lobby.join(each));
      expect(() =>
        lobby.applyMove({
          gameID: lobby.id,
          playerID: crewmate.id,
          move: { moveType: 'CompleteTask', taskID: 'SubmitScan' },
        }),
      ).toThrow(GAME_NOT_IN_PROGRESS_MESSAGE);
      game.endGame();
      expect(() => completeTask(crewmate, 'SubmitScan')).toThrow(GAME_NOT_IN_PROGRESS_MESSAGE);
    });

    it('still ignores an Impostor quietly, wherever they stand', () => {
      const before = JSON.stringify(game.toModel());
      expect(() => completeTask(impostor, 'SubmitScan')).not.toThrow();
      expect(JSON.stringify(game.toModel())).toBe(before);
    });
  });

  describe('CallMeeting', () => {
    const { x, y } = emergencyButtonSpot;

    it('accepts from the edge of the client reach, plus the estimate error', () => {
      locations.set(crewmate.id, standing(x - CLIENT_EMERGENCY_REACH_PX, y));
      callMeeting(crewmate);
      expect(game.state.isMeetingActive).toBe(true);
    });

    it('accepts at EMERGENCY_REACH_PX from the button', () => {
      locations.set(crewmate.id, standing(x, y + EMERGENCY_REACH_PX));
      callMeeting(crewmate);
      expect(game.state.meetingCaller).toBe(crewmate.id);
    });

    it('refuses from across the cafeteria, and changes and sends nothing', () => {
      locations.set(crewmate.id, standing(x, y + EMERGENCY_REACH_PX + 1));
      const before = JSON.stringify(game.toModel());
      const remaining = game.emergencyMeetingsRemainingOf(crewmate.id);
      clearHostCalls();

      expect(() => callMeeting(crewmate)).toThrow(EMERGENCY_BUTTON_OUT_OF_RANGE_MESSAGE);

      expect(JSON.stringify(game.toModel())).toBe(before);
      expect(game.state.isMeetingActive).toBe(false);
      expect(game.emergencyMeetingsRemainingOf(crewmate.id)).toBe(remaining);
      expect(host.sendPrivateState).not.toHaveBeenCalled();
      expect(host.forceMove).not.toHaveBeenCalled();
      expect(host.setMeetingActive).not.toHaveBeenCalled();
    });

    it('refuses an unknown or NaN position', () => {
      expect(() => callMeeting(crewmate)).toThrow(POSITION_UNKNOWN_MESSAGE);
      locations.set(crewmate.id, standing(x, NaN));
      expect(() => callMeeting(crewmate)).toThrow(EMERGENCY_BUTTON_OUT_OF_RANGE_MESSAGE);
      expect(game.state.isMeetingActive).toBe(false);
    });

    it('keeps the meeting-already-active check ahead of the range check', () => {
      locations.set(impostor.id, standing(x, y));
      callMeeting(impostor);
      locations.set(crewmate.id, standing(9000, 9000));
      expect(() => callMeeting(crewmate)).toThrow('a meeting is already active');
    });
  });
});

/** One Impostor arcade, so a real Town (and its position estimate) runs the match. */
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

describe('Range checks with a real Town position estimate', () => {
  let townEmitter: DeepMockProxy<TownEmitter>;
  let clock: FakeClock;
  let town: Town;
  let arcade: ImpostorArcadeArea;
  let game: ImpostorGame;
  let players: MockedPlayer[];

  function playerOf(mocked: MockedPlayer): Player {
    if (!mocked.player) {
      throw new Error('Mocked player was not added to the town');
    }
    return mocked.player;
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

  /** Puts a match player somewhere the way the server does: a forced move, then the ack. */
  function placeAt(who: MockedPlayer, x: number, y: number): void {
    town.forceMove(playerOf(who).id, { x, y }, 'SPAWN');
    ackLatestForceMove(who);
  }

  function command(by: MockedPlayer, move: ImpostorMove): void {
    arcade.handleCommand({ type: 'ImpostorCommand', gameID: game.id, move }, playerOf(by));
  }

  function crewmates(): MockedPlayer[] {
    return players.filter(each => !game.impostorIDs().has(playerOf(each).id));
  }

  beforeEach(async () => {
    townEmitter = mockDeep<TownEmitter>();
    clock = new FakeClock(1_000_000);
    town = new Town(nanoid(), false, nanoid(), townEmitter, clock);
    town.initializeFromMap(arcadeMap);
    arcade = town.getInteractable('Arcade1') as ImpostorArcadeArea;
    players = Array.from({ length: 4 }, () => mockPlayer(town.townID));
    // One after another, so the players join the lobby in the order they were made
    await players.reduce(async (previous, each) => {
      await previous;
      each.player = await town.addPlayer(each.userName, each.socket);
      arcade.handleCommand({ type: 'JoinGame' }, playerOf(each));
    }, Promise.resolve());
    game = arcade.game as ImpostorGame;
    arcade.handleCommand({ type: 'StartGame', gameID: game.id }, playerOf(players[0]));
    players.forEach(each => ackLatestForceMove(each));
  });

  afterEach(() => {
    if (game.state.status === 'IN_PROGRESS') {
      game.endGame();
    }
  });

  it('accepts a CallMeeting from a spawn seat right after the match starts', () => {
    for (const [index, each] of players.entries()) {
      const seat = DEFAULT_MEETING_SEATS[index];
      expect(town.estimatedLocationOf(playerOf(each).id)).toMatchObject({ x: seat.x, y: seat.y });
    }
    // All ten seats (a full match uses them all) are within the server's reach of the button.
    expect(DEFAULT_MEETING_SEATS.filter(seat => !isWithinEmergencyReach(seat))).toEqual([]);
    expect(() => command(crewmates()[0], { moveType: 'CallMeeting' })).not.toThrow();
    expect(game.state.isMeetingActive).toBe(true);
  });

  it('accepts a task from a player the estimate walks on 250 ms past the client reach', () => {
    const [worker] = crewmates();
    const { id } = playerOf(worker);
    const box = taskConsoles.SubmitScan;
    game.taskManager.assignPlayerTasks(
      id,
      [{ id: 'Probe', stages: [{ stationIds: ['SubmitScan'], requiredCount: 1 }] }],
      1,
    );
    const startX = box.x + box.width + CLIENT_TASK_MAX_PX;
    const middleY = box.y + box.height / 2;
    placeAt(worker, startX, middleY);
    // The last report says walking away to the right; the estimate walks it on (at most 250 ms).
    worker.moveTo(startX, middleY, 'right', true);
    clock.advance(1000);
    expect(town.estimatedLocationOf(id)?.x).toBeCloseTo(box.x + box.width + TASK_REACH_PX);

    expect(() => command(worker, { moveType: 'CompleteTask', taskID: 'SubmitScan' })).not.toThrow();
    expect(game.tasksForPlayer(id)[0].completed).toBe(true);
  });

  it('sends no update to anyone when a command is refused', () => {
    const [worker] = crewmates();
    placeAt(worker, 9000, 9000);
    townEmitter.emit.mockClear();
    players.forEach(each => {
      each.socket.emit.mockClear();
      each.socketToRoomMock.emit.mockClear();
    });

    expect(() => command(worker, { moveType: 'CallMeeting' })).toThrow(
      EMERGENCY_BUTTON_OUT_OF_RANGE_MESSAGE,
    );
    expect(() => command(worker, { moveType: 'CompleteTask', taskID: 'SubmitScan' })).toThrow(
      TASK_OUT_OF_RANGE_MESSAGE,
    );

    expect(townEmitter.emit).not.toHaveBeenCalled();
    players.forEach(each => {
      expect(each.socket.emit).not.toHaveBeenCalled();
      expect(each.socketToRoomMock.emit).not.toHaveBeenCalled();
    });
    expect(game.state.isMeetingActive).toBe(false);
  });
});
