import { nanoid } from 'nanoid';
import { mock } from 'jest-mock-extended';
import { createPlayerForTesting } from '../../TestUtils';
import {
  GAME_ID_MISSMATCH_MESSAGE,
  GAME_NOT_IN_PROGRESS_MESSAGE,
  INVALID_COMMAND_MESSAGE,
  NO_GAME_IN_LOBBY_MESSAGE,
} from '../../lib/InvalidParametersError';
import Player from '../../lib/Player';
import {
  GameMove,
  ImpostorGameSettings,
  ImpostorGameState,
  ImpostorMove,
  ImpostorRole,
  ImpostorTeam,
  ImpostorWinReason,
  PlayerID,
  TownEmitter,
} from '../../types/CoveyTownSocket';
import { RoleAssignment } from '../impostor/RoleAssigner';
import Game from './Game';
import GameAreaFactory from './GameAreaFactory';
import ImpostorArcadeArea from './ImpostorArcadeArea';
import * as ImpostorGameModule from './ImpostorGame';

class TestingImpostorGame extends Game<ImpostorGameState, ImpostorMove> {
  public roleAssignment?: RoleAssignment;

  public get players(): ReadonlyArray<Player> {
    return this._players;
  }

  public constructor() {
    super({
      status: 'WAITING_TO_START',
      alivePlayers: [],
      deadPlayers: [],
      bodies: [],
      tasksCompleted: 0,
      totalTasks: 0,
      isMeetingActive: false,
    });
  }

  public applyMove(move: GameMove<ImpostorMove>): void {}

  public endGame(
    winner?: ImpostorTeam,
    winReason?: ImpostorWinReason,
    finalRoles?: Record<PlayerID, ImpostorRole>,
  ) {
    this.state = {
      ...this.state,
      status: 'OVER',
      winner,
      winReason,
      finalRoles,
    };
    if (winner) {
      const scores: Record<string, number> = {};
      for (const p of this._players) {
        if (finalRoles) {
          const role = finalRoles[p.id];
          const isWinner =
            (winner === 'Crewmates' && role === 'Crewmate') ||
            (winner === 'Impostors' && role === 'Impostor');
          scores[p.userName] = isWinner ? 1 : 0;
        } else {
          scores[p.userName] = 1;
        }
      }
      this._result = {
        gameID: this.id,
        scores,
      };
    }
  }

  public startGame(player: Player): void {
    this.state = {
      ...this.state,
      status: 'IN_PROGRESS',
    };
  }

  protected _join(_player: Player): void {}

  public setHost(playerID: PlayerID): void {
    const idx = this._players.findIndex(p => p.id === playerID);
    if (idx > 0) {
      const hostPlayer = this._players.splice(idx, 1)[0];
      this._players.unshift(hostPlayer);
    }
  }

  public setConcluding(isConcluding: boolean): void {
    this.state = {
      ...this.state,
      isConcluding,
    };
  }

  public updateSettings(player: Player, settings: Partial<ImpostorGameSettings>): void {
    this.state = {
      ...this.state,
      settings: {
        ...(this.state.settings ?? {
          killCooldownSec: 20,
          sabotageCooldownSec: 30,
          discussionDurationSec: 15,
          votingDurationSec: 30,
          resultsDurationSec: 5,
          emergencyMeetingsPerPlayer: 1,
          tasksPerCrewmate: 4,
        }),
        ...settings,
      },
    };
  }

  protected _leave(player: Player): void {
    this._players = this._players.filter(p => p.id !== player.id);
  }
}

describe('ImpostorArcadeArea', () => {
  let gameArea: ImpostorArcadeArea;
  let player1: Player;
  let player2: Player;
  let interactableUpdateSpy: jest.SpyInstance;
  const gameConstructorSpy = jest.spyOn(ImpostorGameModule, 'default');
  let game: TestingImpostorGame;

  beforeEach(() => {
    gameConstructorSpy.mockClear();
    game = new TestingImpostorGame();
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore (Mocking game for isolated area testing)
    gameConstructorSpy.mockReturnValue(game);

    player1 = createPlayerForTesting();
    player2 = createPlayerForTesting();
    gameArea = new ImpostorArcadeArea(
      nanoid(),
      { x: 0, y: 0, width: 100, height: 100 },
      mock<TownEmitter>(),
    );
    gameArea.add(player1);
    gameArea.add(player2);

    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore (Accessing protected method for spying)
    interactableUpdateSpy = jest.spyOn(gameArea, '_emitAreaChanged');
  });

  describe('Area Type', () => {
    it('Reports type as ImpostorArcade', () => {
      expect(gameArea.toModel().type).toBe('ImpostorArcade');
    });
  });

  describe('JoinGame command', () => {
    it('Creates a new game when none exists and emits an area update', () => {
      expect(gameArea.game).toBeUndefined();
      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, player1);
      expect(gameArea.game).toBeDefined();
      expect(gameID).toBe(game.id);
      expect(interactableUpdateSpy).toHaveBeenCalled();
    });

    it('Reuses the existing game for subsequent joins', () => {
      const { gameID: firstID } = gameArea.handleCommand({ type: 'JoinGame' }, player1);
      const { gameID: secondID } = gameArea.handleCommand({ type: 'JoinGame' }, player2);
      expect(firstID).toBe(secondID);
      expect(gameConstructorSpy).toHaveBeenCalledTimes(1);
    });

    it('Creates a new game if the previous game ended (OVER)', () => {
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      gameArea.handleCommand({ type: 'JoinGame' }, player2);
      game.endGame('Crewmates');

      gameConstructorSpy.mockClear();
      const newMockGame = new TestingImpostorGame();
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      gameConstructorSpy.mockReturnValue(newMockGame);

      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, player2);
      expect(gameConstructorSpy).toHaveBeenCalledTimes(1);
      expect(gameID).toBe(newMockGame.id);
    });

    it('Retains the designated host when a new match starts and players rejoin', () => {
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      gameArea.handleCommand({ type: 'JoinGame' }, player2);

      game.endGame('Crewmates');

      const nextGame = new TestingImpostorGame();
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      gameConstructorSpy.mockReturnValue(nextGame);

      // Player 2 returns to lobby first
      gameArea.handleCommand({ type: 'JoinGame' }, player2);
      expect(nextGame.players[0].id).toBe(player2.id);

      // Designated host (Player 1) returns to lobby second
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      expect(nextGame.players[0].id).toBe(player1.id);
    });

    it('Hands off designated host when host leaves', () => {
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      gameArea.handleCommand({ type: 'JoinGame' }, player2);
      expect(game.players[0].id).toBe(player1.id);

      // Player 1 leaves
      gameArea.handleCommand({ type: 'LeaveGame', gameID: game.id }, player1);

      game.endGame('Crewmates');
      const nextGame = new TestingImpostorGame();
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      gameConstructorSpy.mockReturnValue(nextGame);

      // Now player 2 should be the designated host
      gameArea.handleCommand({ type: 'JoinGame' }, player2);
      expect(nextGame.players[0].id).toBe(player2.id);
    });

    it('Locks the arcade against outside players while match is concluding', () => {
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      gameArea.handleCommand({ type: 'JoinGame' }, player2);

      game.endGame('Crewmates');

      const nextGame = new TestingImpostorGame();
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      gameConstructorSpy.mockReturnValue(nextGame);

      // Player 1 (participant) returns to lobby
      gameArea.handleCommand({ type: 'JoinGame' }, player1);

      // Player 3 (outsider from Covey Town) attempts to join
      const outsider = createPlayerForTesting();
      expect(() => gameArea.handleCommand({ type: 'JoinGame' }, outsider)).toThrowError(
        'Graveyard Shift match is concluding (Locked)',
      );
    });

    it('Unlocks the arcade once all participants have made their decision', () => {
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      gameArea.handleCommand({ type: 'JoinGame' }, player2);

      game.endGame('Crewmates');

      const nextGame = new TestingImpostorGame();
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      gameConstructorSpy.mockReturnValue(nextGame);

      // Player 1 returns to lobby
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      // Player 2 leaves (exits to town)
      gameArea.handleCommand({ type: 'LeaveGame', gameID: game.id }, player2);

      // All participants decided; now outsider can join!
      const outsider = createPlayerForTesting();
      expect(() => gameArea.handleCommand({ type: 'JoinGame' }, outsider)).not.toThrow();
      expect(nextGame.players.some(p => p.id === outsider.id)).toBe(true);
    });
  });

  describe('LeaveGame command', () => {
    it('Throws an error if no game is in progress', () => {
      expect(() =>
        gameArea.handleCommand({ type: 'LeaveGame', gameID: nanoid() }, player1),
      ).toThrowError(GAME_NOT_IN_PROGRESS_MESSAGE);
    });

    it('Throws an error if gameID does not match the active game', () => {
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      expect(() =>
        gameArea.handleCommand({ type: 'LeaveGame', gameID: 'wrong-id' }, player1),
      ).toThrowError(GAME_ID_MISSMATCH_MESSAGE);
    });

    it('Leaves the game and emits area changed on success', () => {
      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, player1);
      interactableUpdateSpy.mockClear();

      const result = gameArea.handleCommand({ type: 'LeaveGame', gameID }, player1);
      expect(result).toBeUndefined();
      expect(interactableUpdateSpy).toHaveBeenCalled();
    });
  });

  describe('StartGame command', () => {
    it('Throws an error if no game is in progress', () => {
      expect(() =>
        gameArea.handleCommand({ type: 'StartGame', gameID: nanoid() }, player1),
      ).toThrowError(GAME_NOT_IN_PROGRESS_MESSAGE);
    });

    it('Throws an error if gameID does not match the active game', () => {
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      expect(() =>
        gameArea.handleCommand({ type: 'StartGame', gameID: 'wrong-id' }, player1),
      ).toThrowError(GAME_ID_MISSMATCH_MESSAGE);
    });

    it('Starts the game and emits area changed on success', () => {
      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, player1);
      interactableUpdateSpy.mockClear();

      const result = gameArea.handleCommand({ type: 'StartGame', gameID }, player1);
      expect(result).toBeUndefined();
      expect(interactableUpdateSpy).toHaveBeenCalled();
      expect(game.state.status).toBe('IN_PROGRESS');
    });

    it('Sends private state to players when privateStateSender is configured', () => {
      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, player1);
      const privateStateSender = jest.fn();
      gameArea.setPrivateStateSender(privateStateSender);

      game.roleAssignment = {
        roles: new Map([[player1.id, 'Crewmate']]),
        impostors: [],
        crewmates: [player1.id],
        getTeammates: () => undefined,
      };

      gameArea.handleCommand({ type: 'StartGame', gameID }, player1);
      expect(privateStateSender).toHaveBeenCalledWith(player1.id, {
        gameID,
        role: 'Crewmate',
        impostorTeammates: undefined,
        tasks: [],
      });
    });
  });

  describe('ImpostorCommand', () => {
    it('Throws an error if no game is in progress', () => {
      expect(() =>
        gameArea.handleCommand(
          {
            type: 'ImpostorCommand',
            gameID: nanoid(),
            move: { moveType: 'CallMeeting' },
          },
          player1,
        ),
      ).toThrowError(GAME_NOT_IN_PROGRESS_MESSAGE);
    });

    it('Throws an error if gameID does not match', () => {
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      expect(() =>
        gameArea.handleCommand(
          {
            type: 'ImpostorCommand',
            gameID: 'wrong-id',
            move: { moveType: 'CallMeeting' },
          },
          player1,
        ),
      ).toThrowError(GAME_ID_MISSMATCH_MESSAGE);
    });

    it('Dispatches move to game and emits area changed', () => {
      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, player1);
      const applyMoveSpy = jest.spyOn(game, 'applyMove');
      interactableUpdateSpy.mockClear();

      const result = gameArea.handleCommand(
        {
          type: 'ImpostorCommand',
          gameID,
          move: { moveType: 'CallMeeting' },
        },
        player1,
      );
      expect(result).toBeUndefined();
      expect(applyMoveSpy).toHaveBeenCalledWith({
        gameID,
        playerID: player1.id,
        move: { moveType: 'CallMeeting' },
      });
      expect(interactableUpdateSpy).toHaveBeenCalled();
    });
  });

  describe('UpdateSettings command', () => {
    it('Calls updateSettings on game and updates interactable state', () => {
      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, player1);
      const updateSettingsSpy = jest.spyOn(game, 'updateSettings');
      interactableUpdateSpy.mockClear();

      const result = gameArea.handleCommand(
        {
          type: 'UpdateSettings',
          gameID,
          settings: { tasksPerCrewmate: 6, killCooldownSec: 15 },
        },
        player1,
      );
      expect(result).toBeUndefined();
      expect(updateSettingsSpy).toHaveBeenCalledWith(player1, {
        tasksPerCrewmate: 6,
        killCooldownSec: 15,
      });
      expect(game.state.settings?.tasksPerCrewmate).toBe(6);
      expect(interactableUpdateSpy).toHaveBeenCalled();
    });

    it('Throws NO_GAME_IN_LOBBY_MESSAGE if no active game exists', () => {
      expect(() =>
        gameArea.handleCommand(
          {
            type: 'UpdateSettings',
            gameID: nanoid(),
            settings: { tasksPerCrewmate: 6 },
          },
          player1,
        ),
      ).toThrowError(NO_GAME_IN_LOBBY_MESSAGE);
    });

    it('Throws GAME_ID_MISSMATCH_MESSAGE if game ID does not match', () => {
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      expect(() =>
        gameArea.handleCommand(
          {
            type: 'UpdateSettings',
            gameID: nanoid(),
            settings: { tasksPerCrewmate: 6 },
          },
          player1,
        ),
      ).toThrowError(GAME_ID_MISSMATCH_MESSAGE);
    });

    it('Forwards errors thrown by game.updateSettings', () => {
      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, player1);
      jest.spyOn(game, 'updateSettings').mockImplementation(() => {
        throw new Error('Only the host can modify settings');
      });
      expect(() =>
        gameArea.handleCommand(
          {
            type: 'UpdateSettings',
            gameID,
            settings: { tasksPerCrewmate: 6 },
          },
          player2,
        ),
      ).toThrowError('Only the host can modify settings');
    });
  });

  describe('Unsupported Commands', () => {
    it('Throws INVALID_COMMAND_MESSAGE for unknown command types', () => {
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore (Intentionally sending invalid command)
      expect(() => gameArea.handleCommand({ type: 'InvalidCommand' }, player1)).toThrowError(
        INVALID_COMMAND_MESSAGE,
      );
    });
  });

  describe('Match History Recording', () => {
    it('Records match outcome into history when game reaches OVER with a winner', () => {
      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, player1);
      game.endGame('Crewmates');

      // Trigger state updated via a command
      gameArea.handleCommand({ type: 'LeaveGame', gameID }, player1);
      expect(gameArea.history).toHaveLength(1);
      expect(gameArea.history[0].gameID).toBe(gameID);
      expect(gameArea.history[0].scores[player1.userName]).toBe(1);

      // Subsequent events do not duplicate
      gameArea.handleCommand({ type: 'LeaveGame', gameID }, player2);
      expect(gameArea.history).toHaveLength(1);
    });

    it('Reports correctly whether a player is in the game with isPlayerInGame', () => {
      expect(gameArea.isPlayerInGame(player1)).toBe(false);
      gameArea.handleCommand({ type: 'JoinGame' }, player1);
      expect(gameArea.isPlayerInGame(player1)).toBe(true);
      // Moving off the cabinet removes from occupants, but not from the game
      gameArea.remove(player1);
      expect(gameArea.isPlayerInGame(player1)).toBe(true);
      // Disconnect cleanly removes from the game
      gameArea.handlePlayerDisconnect(player1);
      expect(gameArea.isPlayerInGame(player1)).toBe(false);
    });

    it('Records match outcome with finalRoles from game result', () => {
      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, player1);
      gameArea.handleCommand({ type: 'JoinGame' }, player2);

      const finalRoles = {
        [player1.id]: 'Crewmate' as const,
        [player2.id]: 'Impostor' as const,
      };
      game.endGame('Crewmates', 'TASKS_COMPLETED', finalRoles);

      gameArea.handleCommand({ type: 'LeaveGame', gameID }, player1);
      expect(gameArea.history).toHaveLength(1);
      expect(gameArea.history[0].scores[player1.userName]).toBe(1);
      expect(gameArea.history[0].scores[player2.userName]).toBe(0);
    });
  });

  describe('GameAreaFactory Integration', () => {
    it('Instantiates ImpostorArcadeArea when mapObject type is ImpostorArcade', () => {
      const area = GameAreaFactory(
        {
          id: 52,
          name: 'Graveyard Shift',
          type: 'ImpostorArcade',
          visible: true,
          x: 2944,
          y: 1035,
          width: 60,
          height: 40,
        },
        mock<TownEmitter>(),
      );
      expect(area).toBeInstanceOf(ImpostorArcadeArea);
      expect(area.id).toBe('Graveyard Shift');
      expect(area.toModel().type).toBe('ImpostorArcade');
    });
  });

  describe('Game Cleanup on Player Disconnect and Leave', () => {
    let testPlayers: Player[];

    beforeEach(() => {
      testPlayers = [player1, player2, createPlayerForTesting(), createPlayerForTesting()];
    });

    it('Cleans up finished game when all players disconnect so new players can join', () => {
      testPlayers.forEach(p => gameArea.handleCommand({ type: 'JoinGame' }, p));
      expect(gameArea.game).toBeDefined();
      gameArea.handleCommand({ type: 'StartGame', gameID: game.id }, player1);

      game.endGame('Crewmates');
      interactableUpdateSpy.mockClear();
      // All 4 players close their tabs
      testPlayers.forEach(p => gameArea.handlePlayerDisconnect(p));

      expect(interactableUpdateSpy).toHaveBeenCalled();
      expect(gameArea.game).toBeUndefined();

      // New player joins cleanly without error
      const newPlayer = createPlayerForTesting();
      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, newPlayer);
      expect(gameID).toBeDefined();
      expect(gameArea.game?.players).toHaveLength(1);
      expect(gameArea.game?.players[0].id).toBe(newPlayer.id);
    });

    it('Cleans up game when all players disconnect mid-match', () => {
      testPlayers.forEach(p => gameArea.handleCommand({ type: 'JoinGame' }, p));
      gameArea.handleCommand({ type: 'StartGame', gameID: game.id }, player1);

      testPlayers.forEach(p => gameArea.handlePlayerDisconnect(p));
      expect(gameArea.game).toBeUndefined();

      const newPlayer = createPlayerForTesting();
      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, newPlayer);
      expect(gameID).toBeDefined();
      expect(gameArea.game?.players).toHaveLength(1);
    });

    it('Cleans up game when all players exit via LeaveGame and permits new join', () => {
      testPlayers.forEach(p => gameArea.handleCommand({ type: 'JoinGame' }, p));

      testPlayers.forEach(p => gameArea.handleCommand({ type: 'LeaveGame', gameID: game.id }, p));

      const newPlayer = createPlayerForTesting();
      const freshGame = new TestingImpostorGame();
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      gameConstructorSpy.mockReturnValue(freshGame);

      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, newPlayer);
      expect(gameID).toBe(freshGame.id);
      expect(gameArea.game?.players).toHaveLength(1);
    });

    it('Permits new player to join after 1 player returned to lobby and then left', () => {
      testPlayers.forEach(p => gameArea.handleCommand({ type: 'JoinGame' }, p));
      gameArea.handleCommand({ type: 'StartGame', gameID: game.id }, player1);
      game.endGame('Crewmates');

      // player1 returns to lobby
      const lobbyGame = new TestingImpostorGame();
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      gameConstructorSpy.mockReturnValue(lobbyGame);
      gameArea.handleCommand({ type: 'JoinGame' }, player1);

      // Other 3 disconnect
      testPlayers.slice(1).forEach(p => gameArea.handlePlayerDisconnect(p));
      // player1 then disconnects
      gameArea.handlePlayerDisconnect(player1);

      expect(gameArea.game).toBeUndefined();

      const newPlayer = createPlayerForTesting();
      const freshGame = new TestingImpostorGame();
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      gameConstructorSpy.mockReturnValue(freshGame);

      const { gameID } = gameArea.handleCommand({ type: 'JoinGame' }, newPlayer);
      expect(gameID).toBe(freshGame.id);
      expect(gameArea.game?.players).toHaveLength(1);
    });

    it('Handles real ImpostorGame match lifecycle with 4 tabs and post-game disconnects', () => {
      gameConstructorSpy.mockRestore();
      const realArea = new ImpostorArcadeArea(
        'Graveyard Shift',
        { x: 0, y: 0, width: 100, height: 100 },
        mock<TownEmitter>(),
      );
      const players = [
        createPlayerForTesting(),
        createPlayerForTesting(),
        createPlayerForTesting(),
        createPlayerForTesting(),
      ];
      players.forEach(p => realArea.handleCommand({ type: 'JoinGame' }, p));
      const realGame = realArea.game;
      expect(realGame).toBeDefined();
      if (!realGame) {
        throw new Error('Expected realGame to be defined');
      }
      realArea.handleCommand({ type: 'StartGame', gameID: realGame.id }, players[0]);

      realGame.endGame('Crewmates', 'TASKS_COMPLETED');
      // All 4 players close tabs
      players.forEach(p => realArea.handlePlayerDisconnect(p));

      expect(realArea.game).toBeUndefined();

      // New tab opens and joins
      const newPlayer = createPlayerForTesting();
      expect(() => realArea.handleCommand({ type: 'JoinGame' }, newPlayer)).not.toThrow();
      expect(realArea.game?.players).toHaveLength(1);
      expect(realArea.game?.players[0].id).toBe(newPlayer.id);
    });
  });
});
