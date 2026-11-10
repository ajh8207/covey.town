import { createPlayerForTesting } from '../../TestUtils';
import {
  GAME_FULL_MESSAGE,
  GAME_NOT_IN_PROGRESS_MESSAGE,
  GAME_NOT_STARTABLE_MESSAGE,
  ONLY_HOST_CAN_START_MESSAGE,
  ONLY_HOST_CAN_UPDATE_SETTINGS_MESSAGE,
  PLAYER_ALREADY_IN_GAME_MESSAGE,
  PLAYER_NOT_IN_GAME_MESSAGE,
  SETTINGS_CANNOT_BE_UPDATED_IN_PROGRESS,
} from '../../lib/InvalidParametersError';
import Player from '../../lib/Player';
import { defaultSessionSettings } from '../impostor/SessionSettings';
import ImpostorGame, {
  MAX_IMPOSTOR_PLAYERS,
  MIN_IMPOSTOR_PLAYERS,
  TASKS_PER_PLAYER,
} from './ImpostorGame';

describe('ImpostorGame', () => {
  let game: ImpostorGame;
  let players: Player[];

  beforeEach(() => {
    game = new ImpostorGame();
    players = Array.from({ length: 12 }, () => createPlayerForTesting());
  });

  describe('Lobby Initialization', () => {
    it('Initializes in WAITING_FOR_PLAYERS status with no host and empty lists', () => {
      expect(game.state.status).toBe('WAITING_FOR_PLAYERS');
      expect(game.host).toBeUndefined();
      expect(game.state.alivePlayers).toEqual([]);
      expect(game.state.deadPlayers).toEqual([]);
      expect(game.state.tasksCompleted).toBe(0);
      expect(game.state.totalTasks).toBe(0);
      expect(game.state.isMeetingActive).toBe(false);
    });
  });

  describe('Joining the Lobby', () => {
    it('Assigns the first player to join as the lobby host', () => {
      game.join(players[0]);
      expect(game.host).toBe(players[0].id);
      expect(game.isHost(players[0])).toBe(true);
      expect(game.isHost(players[1])).toBe(false);
      expect(game.state.status).toBe('WAITING_FOR_PLAYERS');
    });

    it('Keeps the first player as host when subsequent players join', () => {
      game.join(players[0]);
      game.join(players[1]);
      game.join(players[2]);
      expect(game.host).toBe(players[0].id);
      expect(game.state.status).toBe('WAITING_FOR_PLAYERS');
    });

    it('Transitions status to WAITING_TO_START when the 4th player joins', () => {
      game.join(players[0]);
      game.join(players[1]);
      game.join(players[2]);
      expect(game.state.status).toBe('WAITING_FOR_PLAYERS');

      game.join(players[3]);
      expect(game.state.status).toBe('WAITING_TO_START');
      expect(game.host).toBe(players[0].id);
    });

    it('Accepts up to 10 players in the lobby', () => {
      for (let i = 0; i < MAX_IMPOSTOR_PLAYERS; i++) {
        game.join(players[i]);
      }
      expect(game.state.status).toBe('WAITING_TO_START');
      expect(game.host).toBe(players[0].id);
    });

    it('Rejects an 11th player when the lobby is full', () => {
      for (let i = 0; i < MAX_IMPOSTOR_PLAYERS; i++) {
        game.join(players[i]);
      }
      expect(() => game.join(players[MAX_IMPOSTOR_PLAYERS])).toThrowError(GAME_FULL_MESSAGE);
    });

    it('Rejects a player who is already in the game', () => {
      game.join(players[0]);
      expect(() => game.join(players[0])).toThrowError(PLAYER_ALREADY_IN_GAME_MESSAGE);
    });

    it('Rejects joins when the game is already in progress or over', () => {
      for (let i = 0; i < MIN_IMPOSTOR_PLAYERS; i++) {
        game.join(players[i]);
      }
      game.startGame(players[0]);
      expect(game.state.status).toBe('IN_PROGRESS');
      expect(() => game.join(players[4])).toThrowError(GAME_FULL_MESSAGE);

      game.endGame('Crewmates');
      expect(game.state.status).toBe('OVER');
      expect(() => game.join(players[5])).toThrowError(GAME_FULL_MESSAGE);
    });
  });

  describe('Leaving the Lobby and Host Handoff', () => {
    it('Throws an error when a player who is not in the game tries to leave', () => {
      expect(() => game.leave(players[0])).toThrowError(PLAYER_NOT_IN_GAME_MESSAGE);
    });

    it('Leaves a non-host player without changing the host', () => {
      game.join(players[0]);
      game.join(players[1]);
      game.join(players[2]);

      game.leave(players[1]);
      expect(game.host).toBe(players[0].id);
    });

    it('Hands off host status to the next player when the current host leaves', () => {
      game.join(players[0]);
      game.join(players[1]);
      game.join(players[2]);
      game.join(players[3]);

      expect(game.host).toBe(players[0].id);

      game.leave(players[0]);
      expect(game.host).toBe(players[1].id);
      expect(game.isHost(players[1])).toBe(true);
    });

    it('Reverts to WAITING_FOR_PLAYERS if players drop below 4', () => {
      for (let i = 0; i < MIN_IMPOSTOR_PLAYERS; i++) {
        game.join(players[i]);
      }
      expect(game.state.status).toBe('WAITING_TO_START');

      game.leave(players[3]);
      expect(game.state.status).toBe('WAITING_FOR_PLAYERS');
    });

    it('Sets host to undefined when the last player leaves', () => {
      game.join(players[0]);
      game.leave(players[0]);
      expect(game.host).toBeUndefined();
      expect(game.state.status).toBe('WAITING_FOR_PLAYERS');
    });
  });

  describe('Starting the Game', () => {
    beforeEach(() => {
      for (let i = 0; i < MIN_IMPOSTOR_PLAYERS; i++) {
        game.join(players[i]);
      }
    });

    it('Allows the host to start the game when at least 4 players are present', () => {
      expect(game.state.status).toBe('WAITING_TO_START');
      game.startGame(players[0]);
      expect(game.state.status).toBe('IN_PROGRESS');
      expect(game.state.alivePlayers).toEqual(players.slice(0, 4).map(p => p.id));
      expect(game.state.deadPlayers).toEqual([]);
      expect(game.state.totalTasks).toBe(3 * TASKS_PER_PLAYER);
      expect(game.state.tasksCompleted).toBe(0);
      expect(game.roleAssignment).toBeDefined();
      expect(game.roleAssignment?.impostors.length).toBe(1);
      expect(game.roleAssignment?.crewmates.length).toBe(3);
      expect(Object.keys(game.assignedRoles || {})).toHaveLength(4);
    });

    it('Rejects start requests from a player who is not the host', () => {
      expect(() => game.startGame(players[1])).toThrowError(ONLY_HOST_CAN_START_MESSAGE);
      expect(game.state.status).toBe('WAITING_TO_START');
    });

    it('Rejects start requests when fewer than 4 players are in the lobby', () => {
      const smallGame = new ImpostorGame();
      smallGame.join(players[0]);
      smallGame.join(players[1]);
      expect(smallGame.state.status).toBe('WAITING_FOR_PLAYERS');
      expect(() => smallGame.startGame(players[0])).toThrowError(GAME_NOT_STARTABLE_MESSAGE);
    });

    it('Rejects start requests when the game is already in progress', () => {
      game.startGame(players[0]);
      expect(() => game.startGame(players[0])).toThrowError(GAME_NOT_STARTABLE_MESSAGE);
    });
  });

  describe('Game Lifecycle & Moves', () => {
    beforeEach(() => {
      for (let i = 0; i < MIN_IMPOSTOR_PLAYERS; i++) {
        game.join(players[i]);
      }
      game.startGame(players[0]);
    });

    it('Rejects moves when the player is not in the game', () => {
      expect(() =>
        game.applyMove({
          gameID: game.id,
          playerID: players[10].id,
          move: { moveType: 'CallMeeting' },
        }),
      ).toThrowError(PLAYER_NOT_IN_GAME_MESSAGE);
    });

    it('Rejects moves when the game is not in progress', () => {
      game.endGame('Crewmates');
      expect(() =>
        game.applyMove({
          gameID: game.id,
          playerID: players[0].id,
          move: { moveType: 'CallMeeting' },
        }),
      ).toThrowError(GAME_NOT_IN_PROGRESS_MESSAGE);
    });

    it('Correctly records game conclusion and result model in endGame', () => {
      game.endGame('Crewmates');
      expect(game.state.status).toBe('OVER');
      expect(game.state.winner).toBe('Crewmates');
      const model = game.toModel();
      expect(model.result).toBeDefined();
      expect(model.result?.scores[players[0].userName]).toBe(1);
    });

    it('Records winReason and awards scores based on finalRoles in endGame', () => {
      const finalRoles = {
        [players[0].id]: 'Crewmate' as const,
        [players[1].id]: 'Crewmate' as const,
        [players[2].id]: 'Crewmate' as const,
        [players[3].id]: 'Impostor' as const,
      };
      game.endGame('Crewmates', 'TASKS_COMPLETED', finalRoles);
      expect(game.state.status).toBe('OVER');
      expect(game.state.winner).toBe('Crewmates');
      expect(game.state.winReason).toBe('TASKS_COMPLETED');
      expect(game.state.finalRoles).toEqual(finalRoles);

      const model = game.toModel();
      expect(model.result?.scores[players[0].userName]).toBe(1);
      expect(model.result?.scores[players[1].userName]).toBe(1);
      expect(model.result?.scores[players[2].userName]).toBe(1);
      expect(model.result?.scores[players[3].userName]).toBe(0);
    });

    it('Awards scores to Impostors when Impostors win', () => {
      const finalRoles = {
        [players[0].id]: 'Crewmate' as const,
        [players[1].id]: 'Crewmate' as const,
        [players[2].id]: 'Crewmate' as const,
        [players[3].id]: 'Impostor' as const,
      };
      game.endGame('Impostors', 'CREWMATES_ELIMINATED', finalRoles);
      expect(game.state.winner).toBe('Impostors');
      expect(game.state.winReason).toBe('CREWMATES_ELIMINATED');

      const model = game.toModel();
      expect(model.result?.scores[players[0].userName]).toBe(0);
      expect(model.result?.scores[players[3].userName]).toBe(1);
    });

    it('Ends the game if players leaving during progress reduces living players below 2', () => {
      const crewmateIds = Object.keys(game.assignedRoles || {}).filter(
        id => game.assignedRoles?.[id] === 'Crewmate',
      );
      const crewmates = crewmateIds.map(id => players.find(p => p.id === id) as Player);
      game.leave(crewmates[0]);
      game.leave(crewmates[1]);
      expect(game.state.status).toBe('IN_PROGRESS');

      game.leave(crewmates[2]);
      expect(game.state.status).toBe('OVER');
    });

    it('Ends the game when the impostor leaves during in-progress match', () => {
      const impostorId = Object.keys(game.assignedRoles || {}).find(
        id => game.assignedRoles?.[id] === 'Impostor',
      );
      expect(impostorId).toBeDefined();
      const impostorPlayer = players.find(p => p.id === impostorId) as Player;
      game.leave(impostorPlayer);
      expect(game.state.status).toBe('OVER');
      expect(game.state.winner).toBe('Crewmates');
      expect(game.state.winReason).toBe('OPPONENT_DISCONNECTED');
    });

    it('Ends the game with TASKS_COMPLETED when total tasks are reached via applyMove', () => {
      const initialTotal = game.state.totalTasks;
      expect(initialTotal).toBeGreaterThan(0);

      const crewmates = Object.entries(game.assignedRoles || {}).filter(
        ([, role]) => role === 'Crewmate',
      );

      const assignedStations = crewmates.flatMap(([playerID]) =>
        game.taskManager.getPlayerAssignments(playerID).flatMap(task =>
          task.stages.flatMap(stage =>
            stage.stationIds.map(stationID => ({
              playerID,
              stationID,
            })),
          ),
        ),
      );

      assignedStations.forEach(({ playerID, stationID }) => {
        game.applyMove({
          gameID: game.id,
          playerID,
          move: { moveType: 'CompleteTask', taskID: stationID },
        });
      });
      expect(game.state.status).toBe('OVER');
      expect(game.state.winner).toBe('Crewmates');
      expect(game.state.winReason).toBe('TASKS_COMPLETED');
    });
    it('Ignores CompleteTask moves from Impostors', () => {
      const impostorId = Object.keys(game.assignedRoles || {}).find(
        id => game.assignedRoles?.[id] === 'Impostor',
      ) as string;
      expect(impostorId).toBeDefined();
      game.applyMove({
        gameID: game.id,
        playerID: impostorId,
        move: { moveType: 'CompleteTask', taskID: 'impostor-task' },
      });
      expect(game.state.tasksCompleted).toBe(0);
    });

    it('Reduces totalTasks when a crewmate leaves during progress', () => {
      const initialTotal = game.state.totalTasks;
      const crewmateId = Object.keys(game.assignedRoles || {}).find(
        id => game.assignedRoles?.[id] === 'Crewmate',
      );
      expect(crewmateId).toBeDefined();
      const crewmatePlayer = players.find(p => p.id === crewmateId) as Player;
      game.leave(crewmatePlayer);
      expect(game.state.totalTasks).toBe(initialTotal - TASKS_PER_PLAYER);
    });
  });

  describe('setHost', () => {
    it('promotes the designated player to host', () => {
      const customGame = new ImpostorGame();
      customGame.join(players[0]);
      customGame.join(players[1]);
      expect(customGame.host).toBe(players[0].id);
      customGame.setHost(players[1].id);
      expect(customGame.host).toBe(players[1].id);
    });
  });

  describe('Settings and Dynamic Task Allocation', () => {
    it('defaults to defaultSessionSettings upon initialization', () => {
      expect(game.settings).toEqual(defaultSessionSettings);
      expect(game.state.settings).toEqual(defaultSessionSettings);
    });

    it('allows the host to update settings in the lobby', () => {
      game.join(players[0]);
      expect(game.host).toBe(players[0].id);
      game.updateSettings(players[0], {
        tasksPerCrewmate: 6,
        killCooldownSec: 15,
        impostorCount: 2,
      });
      expect(game.settings.tasksPerCrewmate).toBe(6);
      expect(game.settings.killCooldownSec).toBe(15);
      expect(game.settings.impostorCount).toBe(2);
      expect(game.state.settings?.tasksPerCrewmate).toBe(6);
    });

    it('prevents non-host from updating settings', () => {
      game.join(players[0]);
      game.join(players[1]);
      expect(game.host).toBe(players[0].id);
      expect(() => game.updateSettings(players[1], { tasksPerCrewmate: 6 })).toThrow(
        ONLY_HOST_CAN_UPDATE_SETTINGS_MESSAGE,
      );
    });

    it('prevents updating settings when game is in progress or over', () => {
      for (let i = 0; i < 4; i++) {
        game.join(players[i]);
      }
      game.startGame(players[0]);
      expect(game.state.status).toBe('IN_PROGRESS');
      expect(() => game.updateSettings(players[0], { tasksPerCrewmate: 6 })).toThrow(
        SETTINGS_CANNOT_BE_UPDATED_IN_PROGRESS,
      );
    });

    it('validates settings when updating', () => {
      game.join(players[0]);
      expect(() => game.updateSettings(players[0], { killCooldownSec: -5 })).toThrow(
        'Invalid settings: cooldowns, durations, and counts cannot be negative',
      );
      expect(() => game.updateSettings(players[0], { impostorCount: 3 })).toThrow(
        'Invalid settings: impostorCount must be 1 or 2',
      );
      expect(() => game.updateSettings(players[0], { tasksPerCrewmate: 0 })).toThrow(
        'Invalid settings: tasksPerCrewmate must be at least 1',
      );
      expect(() => game.updateSettings(players[0], { tasksPerCrewmate: 0.5 })).toThrow(
        'must be an integer',
      );
      expect(() => game.updateSettings(players[0], { tasksPerCrewmate: 15 })).toThrow(
        'tasksPerCrewmate cannot exceed 10',
      );
      expect(() => game.updateSettings(players[0], { killCooldownSec: 100 })).toThrow(
        'between 5 and 60 seconds',
      );
      expect(() =>
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore
        game.updateSettings(players[0], { maxPlayers: 100 }),
      ).toThrow("unrecognized setting 'maxPlayers'");
      expect(() =>
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore
        game.updateSettings(players[0], { rogueKey: 'bad' }),
      ).toThrow("unrecognized setting 'rogueKey'");
    });

    it('prevents starting game when impostorCount >= half player count', () => {
      for (let i = 0; i < 4; i++) {
        game.join(players[i]);
      }
      game.updateSettings(players[0], { impostorCount: 2 });
      expect(() => game.startGame(players[0])).toThrow(
        'impostorCount (2) must be strictly less than half the player count (4)',
      );

      // Adding 5th player allows 2 impostors
      game.join(players[4]);
      expect(() => game.startGame(players[0])).not.toThrow();
      expect(game.state.status).toBe('IN_PROGRESS');
    });

    it('allows resetting impostorCount back to Auto after setting a custom value', () => {
      game.join(players[0]);
      game.updateSettings(players[0], { impostorCount: 2 });
      expect(game.settings.impostorCount).toBe(2);

      game.updateSettings(players[0], { impostorCount: null });
      expect(game.settings.impostorCount).toBeUndefined();
    });

    it('dynamically computes totalTasks based on tasksPerCrewmate when match starts', () => {
      for (let i = 0; i < 4; i++) {
        game.join(players[i]);
      }
      game.updateSettings(players[0], { tasksPerCrewmate: 7 });
      game.startGame(players[0]);
      // 4 players -> 1 impostor, 3 crewmates -> 3 * 7 = 21 tasks
      expect(game.state.totalTasks).toBe(21);
    });

    it('respects impostorCount override from settings on startGame', () => {
      for (let i = 0; i < 6; i++) {
        game.join(players[i]);
      }
      // Normally 6 players has 1 impostor; override with 2 impostors
      game.updateSettings(players[0], { impostorCount: 2 });
      game.startGame(players[0]);
      // 6 players, 2 impostors -> 4 crewmates -> 4 * 4 = 16 tasks
      expect(game.state.totalTasks).toBe(16);
      const impostors = Object.keys(game.assignedRoles || {}).filter(
        id => game.assignedRoles?.[id] === 'Impostor',
      );
      expect(impostors).toHaveLength(2);
    });

    it('decreases totalTasks by settings.tasksPerCrewmate when crewmate leaves', () => {
      for (let i = 0; i < 4; i++) {
        game.join(players[i]);
      }
      game.updateSettings(players[0], { tasksPerCrewmate: 6 });
      game.startGame(players[0]);
      expect(game.state.totalTasks).toBe(18); // 3 crewmates * 6 tasks = 18
      const crewmateId = Object.keys(game.assignedRoles || {}).find(
        id => game.assignedRoles?.[id] === 'Crewmate',
      );
      expect(crewmateId).toBeDefined();
      const crewmatePlayer = players.find(p => p.id === crewmateId);
      if (crewmatePlayer) {
        game.leave(crewmatePlayer);
        expect(game.state.totalTasks).toBe(12); // 18 - 6 = 12
      }
    });
  });
});
