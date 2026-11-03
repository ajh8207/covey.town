import { nanoid } from 'nanoid';
import { mock } from 'jest-mock-extended';
import { createPlayerForTesting } from '../../TestUtils';
import {
  GAME_ID_MISSMATCH_MESSAGE,
  GAME_NOT_IN_PROGRESS_MESSAGE,
  INVALID_COMMAND_MESSAGE,
} from '../../lib/InvalidParametersError';
import Player from '../../lib/Player';
import {
  GameMove,
  ImpostorGameState,
  ImpostorMove,
  TownEmitter,
} from '../../types/CoveyTownSocket';
import Game from './Game';
import GameAreaFactory from './GameAreaFactory';
import ImpostorArcadeArea from './ImpostorArcadeArea';
import * as ImpostorGameModule from './ImpostorGame';

class TestingImpostorGame extends Game<ImpostorGameState, ImpostorMove> {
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

  public endGame(winner?: 'Crewmates' | 'Impostors') {
    this.state = {
      ...this.state,
      status: 'OVER',
      winner,
    };
  }

  public startGame(player: Player): void {
    this.state = {
      ...this.state,
      status: 'IN_PROGRESS',
    };
  }

  protected _join(player: Player): void {
    this._players.push(player);
  }

  protected _leave(player: Player): void {}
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
      gameArea.remove(player1);
      expect(gameArea.isPlayerInGame(player1)).toBe(false);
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
});
