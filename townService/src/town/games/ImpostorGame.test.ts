import assert from 'assert';
import { mock } from 'jest-mock-extended';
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
import { PlayerLocation } from '../../types/CoveyTownSocket';
import FakeClock from '../impostor/FakeClock';
import { emergencyButtonSpot, taskConsoles } from '../impostor/InteractionReach';
import {
  SHIELD_DURATION_MS,
  SHIELD_NOT_ALLOWED_MESSAGE,
  SHIELD_OUT_OF_REACH_MESSAGE,
  SHIELD_USED_MESSAGE,
  SHIELD_WRONG_PHASE_MESSAGE,
} from '../impostor/kills/GhostShield';
import {
  KILL_INVALID_TARGET,
  KILL_NOT_ALLOWED,
  KILL_ON_COOLDOWN,
  KILL_OUT_OF_RANGE,
  KILL_WRONG_PHASE,
} from '../impostor/kills/KillValidator';
import SessionHost from '../impostor/SessionHost';
import { defaultSessionSettings } from '../impostor/SessionSettings';
import ImpostorGame, {
  DEFAULT_MEETING_SEATS,
  MAX_IMPOSTOR_PLAYERS,
  MIN_IMPOSTOR_PLAYERS,
  TASKS_PER_PLAYER,
} from './ImpostorGame';

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * The middle of a station's console, where the ship scene lets a player use it; the server
 * refuses a CompleteTask from far away, so tests stand the player here first.
 */
function atConsole(stationID: string): PlayerLocation {
  const box = taskConsoles[stationID];
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, moving: false, rotation: 'front' };
}

/** Standing at the emergency button, where a CallMeeting is accepted. */
const atButton: PlayerLocation = { ...emergencyButtonSpot, moving: false, rotation: 'front' };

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

    it('Preserves OVER status when the last player leaves a finished game', () => {
      for (let i = 0; i < MIN_IMPOSTOR_PLAYERS; i++) {
        game.join(players[i]);
      }
      game.endGame('Crewmates');
      expect(game.state.status).toBe('OVER');
      for (let i = 0; i < MIN_IMPOSTOR_PLAYERS; i++) {
        game.leave(players[i]);
      }
      expect(game.players).toHaveLength(0);
      expect(game.state.status).toBe('OVER');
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
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
      // A host that knows where each player stands, so each crewmate can walk to the console.
      const spots = new Map<string, PlayerLocation>();
      const host = mock<SessionHost>({
        estimatedLocationOf: (id: string) => spots.get(id),
      });
      game = new ImpostorGame(host);
      for (let i = 0; i < MIN_IMPOSTOR_PLAYERS; i++) {
        game.join(players[i]);
      }
      game.startGame(players[0]);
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
      assignedStations.forEach(({ playerID, stationID }, index) => {
        spots.set(playerID, atConsole(stationID));
        game.applyMove({
          gameID: game.id,
          playerID,
          move: { moveType: 'CompleteTask', taskID: stationID },
        });

        if (index < assignedStations.length - 1) {
          expect(game.state.status).toBe('IN_PROGRESS');
        }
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
        game.updateSettings(players[0], { maxPlayers: 100 } as unknown as Record<string, unknown>),
      ).toThrow("unrecognized setting 'maxPlayers'");
      expect(() =>
        game.updateSettings(players[0], { rogueKey: 'bad' } as unknown as Record<string, unknown>),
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

  describe('Task 4.A1 Session Orchestration & Game Lifecycle', () => {
    let mockHost: SessionHost;
    let fakeClock: FakeClock;
    let orchGame: ImpostorGame;
    let orchPlayers: Player[];
    const locations = new Map<string, PlayerLocation>();

    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ['performance'] });
      mockHost = mock<SessionHost>();
      fakeClock = new FakeClock(1000000);
      orchPlayers = Array.from({ length: 6 }, () => createPlayerForTesting());
      locations.clear();

      mockHost.estimatedLocationOf = jest.fn((id: string) => locations.get(id));
      orchGame = new ImpostorGame(mockHost, fakeClock);
      for (let i = 0; i < 4; i++) {
        orchGame.join(orchPlayers[i]);
      }
    });

    afterEach(() => {
      orchGame.endGame();
      jest.useRealTimers();
    });

    describe('Game Start Orchestration', () => {
      it('Spawns players, configures host match state, and sends private state', () => {
        orchGame.startGame(orchPlayers[0]);

        expect(mockHost.setPlayersInMatch).toHaveBeenCalledWith(
          orchPlayers.slice(0, 4).map(p => p.id),
        );
        expect(mockHost.setVisibilityPolicy).toHaveBeenCalled();
        expect(mockHost.resyncPositions).toHaveBeenCalled();

        for (let i = 0; i < 4; i++) {
          const seat = DEFAULT_MEETING_SEATS[i % DEFAULT_MEETING_SEATS.length];
          expect(mockHost.forceMove).toHaveBeenCalledWith(orchPlayers[i].id, seat, 'SPAWN');
          expect(mockHost.sendPrivateState).toHaveBeenCalledWith(
            orchPlayers[i].id,
            expect.objectContaining({
              gameID: orchGame.id,
              role: expect.any(String),
              tasks: expect.any(Array),
            }),
          );
        }

        for (let i = 0; i < 4; i++) {
          expect(orchGame.visibilityClassOf(orchPlayers[i].id)).toBe('alive');
        }
        expect(orchGame.visibilityClassOf('unknown-outsider')).toBe('outsider');
      });
    });

    describe('Server-Authoritative Kills & Parity Victory', () => {
      let impostor: Player;
      let crewmates: Player[];

      beforeEach(() => {
        orchGame.startGame(orchPlayers[0]);
        const impostorId = Object.keys(orchGame.assignedRoles || {}).find(
          id => orchGame.assignedRoles?.[id] === 'Impostor',
        );
        assert(impostorId);
        const foundImpostor = orchPlayers.find(p => p.id === impostorId);
        assert(foundImpostor);
        impostor = foundImpostor;
        crewmates = orchPlayers.slice(0, 4).filter(p => p.id !== impostorId);

        locations.set(impostor.id, { x: 5000, y: 4000, moving: false, rotation: 'front' });
        locations.set(crewmates[0].id, { x: 5050, y: 4000, moving: false, rotation: 'front' });
        locations.set(crewmates[1].id, { x: 5100, y: 4000, moving: false, rotation: 'front' });
        locations.set(crewmates[2].id, { x: 9000, y: 9000, moving: false, rotation: 'front' });
      });

      it('Rejects kill if on cooldown, then permits kill and updates cooldown and bodies', () => {
        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: impostor.id,
            move: { moveType: 'KillPlayer', victimID: crewmates[0].id },
          }),
        ).toThrow(KILL_ON_COOLDOWN);

        fakeClock.advance(orchGame.settings.killCooldownSec * 1000);

        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: crewmates[0].id,
            move: { moveType: 'KillPlayer', victimID: impostor.id },
          }),
        ).toThrow(KILL_NOT_ALLOWED);

        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: impostor.id,
            move: { moveType: 'KillPlayer', victimID: crewmates[2].id },
          }),
        ).toThrow(KILL_OUT_OF_RANGE);

        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: impostor.id,
            move: { moveType: 'KillPlayer', victimID: impostor.id },
          }),
        ).toThrow(KILL_INVALID_TARGET);

        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: impostor.id,
          move: { moveType: 'KillPlayer', victimID: crewmates[0].id },
        });

        expect(orchGame.state.alivePlayers).not.toContain(crewmates[0].id);
        expect(orchGame.state.deadPlayers).toContain(crewmates[0].id);
        expect(orchGame.visibilityClassOf(crewmates[0].id)).toBe('ghost');
        expect(orchGame.state.bodies).toHaveLength(1);
        expect(orchGame.state.bodies[0].playerID).toBe(crewmates[0].id);
        expect(mockHost.forceMove).toHaveBeenCalledWith(impostor.id, { x: 5050, y: 4000 }, 'KILL');

        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: impostor.id,
            move: { moveType: 'KillPlayer', victimID: crewmates[0].id },
          }),
        ).toThrow(KILL_INVALID_TARGET);
      });

      it('Triggers Impostor parity win when living impostors >= living crewmates', () => {
        fakeClock.advance(orchGame.settings.killCooldownSec * 1000);
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: impostor.id,
          move: { moveType: 'KillPlayer', victimID: crewmates[0].id },
        });
        expect(orchGame.state.status).toBe('IN_PROGRESS');

        fakeClock.advance(orchGame.settings.killCooldownSec * 1000);
        locations.set(crewmates[1].id, { x: 5050, y: 4000, moving: false, rotation: 'front' });
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: impostor.id,
          move: { moveType: 'KillPlayer', victimID: crewmates[1].id },
        });

        expect(orchGame.state.status).toBe('OVER');
        expect(orchGame.state.winner).toBe('Impostors');
        expect(orchGame.state.winReason).toBe('CREWMATES_ELIMINATED');
        expect(mockHost.setVisibilityPolicy).toHaveBeenLastCalledWith(undefined);
        expect(mockHost.setPlayersInMatch).toHaveBeenLastCalledWith([]);
      });
    });

    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    describe('Players aboard the ship (setPlayersAboard)', () => {
      it('Lists everyone in the lobby as aboard after each join', () => {
        expect(mockHost.setPlayersAboard).toHaveBeenLastCalledWith(
          orchPlayers.slice(0, 4).map(p => p.id),
        );
      });
      it('Lists who is left after someone leaves the lobby', () => {
        orchGame.leave(orchPlayers[1]);
        expect(mockHost.setPlayersAboard).toHaveBeenLastCalledWith(
          [orchPlayers[0], orchPlayers[2], orchPlayers[3]].map(p => p.id),
        );
      });
      it('Clears the list when the game ends', () => {
        orchGame.startGame(orchPlayers[0]);
        orchGame.endGame();
        expect(mockHost.setPlayersAboard).toHaveBeenLastCalledWith([]);
      });
    });

    describe('Visual task effects (showTaskEffect)', () => {
      it('Refuses an effect outside a match', () => {
        expect(() => orchGame.showTaskEffect(orchPlayers[0], 'scan', 'SubmitScan')).toThrow();
      });
      describe('During a match', () => {
        let crewmate: Player;
        let impostor: Player;

        beforeEach(() => {
          orchGame.startGame(orchPlayers[0]);
          const inGame = orchPlayers.slice(0, 4);
          crewmate = inGame.find(p => orchGame.assignedRoles?.[p.id] === 'Crewmate') as Player;
          impostor = inGame.find(p => orchGame.assignedRoles?.[p.id] === 'Impostor') as Player;
        });

        /** Gives the crewmate exactly one task, the Medbay scan. */
        const giveScanOnly = () =>
          orchGame.taskManager.assignPlayerTasks(
            crewmate.id,
            [{ id: 'Scan', stages: [{ stationIds: ['SubmitScan'], requiredCount: 1 }] }],
            1,
          );

        it('Passes a living crewmate own visual task on to the host', () => {
          giveScanOnly();
          orchGame.showTaskEffect(crewmate, 'scan', 'SubmitScan');
          expect(mockHost.sendTaskEffect).toHaveBeenCalledWith({
            playerID: crewmate.id,
            kind: 'scan',
            station: 'SubmitScan',
            ending: false,
          });
        });
        it('Refuses an Impostor, so a visual task cannot be faked', () => {
          expect(() => orchGame.showTaskEffect(impostor, 'scan', 'SubmitScan')).toThrow();
          expect(mockHost.sendTaskEffect).not.toHaveBeenCalled();
        });
        it('Refuses a visual task that is not one of the crewmate tasks', () => {
          giveScanOnly();
          expect(() => orchGame.showTaskEffect(crewmate, 'asteroids', 'ClearAsteroids')).toThrow();
          expect(mockHost.sendTaskEffect).not.toHaveBeenCalled();
        });
        it('Refuses a player who is not in the game', () => {
          expect(() => orchGame.showTaskEffect(orchPlayers[5], 'scan', 'SubmitScan')).toThrow();
        });
      });
    });

    describe('Station-based tasks', () => {
      let crewmate: Player;

      beforeEach(() => {
        orchGame.startGame(orchPlayers[0]);
        const crewID = orchPlayers
          .slice(0, 4)
          .map(p => p.id)
          .find(id => orchGame.assignedRoles?.[id] === 'Crewmate');
        crewmate = orchPlayers.find(p => p.id === crewID) as Player;
      });

      it('Gives an Impostor a fake list that never counts towards the task bar', () => {
        const impostorID = orchPlayers
          .slice(0, 4)
          .map(p => p.id)
          .find(id => orchGame.assignedRoles?.[id] === 'Impostor') as string;
        const crewmates = orchPlayers
          .slice(0, 4)
          .filter(p => orchGame.assignedRoles?.[p.id] === 'Crewmate');
        expect(orchGame.tasksForPlayer(impostorID)).toHaveLength(
          orchGame.settings.tasksPerCrewmate,
        );
        expect(orchGame.state.totalTasks).toBe(
          crewmates.length * orchGame.settings.tasksPerCrewmate,
        );
        const before = orchGame.state.tasksCompleted;
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: impostorID,
          move: {
            moveType: 'CompleteTask',
            taskID: orchGame.tasksForPlayer(impostorID)[0].stationIds[0],
          },
        });
        expect(orchGame.state.tasksCompleted).toBe(before);
      });
      it('Finishes a task only when all of its stations are done', () => {
        const before = orchGame.state.tasksCompleted;
        const stations = orchGame.tasksForPlayer(crewmate.id)[0].stationIds ?? [];
        stations.forEach((station, index) => {
          locations.set(crewmate.id, atConsole(station));
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: crewmate.id,
            move: { moveType: 'CompleteTask', taskID: station },
          });
          const finished = index === stations.length - 1;
          expect(orchGame.state.tasksCompleted).toBe(before + (finished ? 1 : 0));
        });
        expect(orchGame.tasksForPlayer(crewmate.id)[0].completed).toBe(true);
      });
      it('Ignores a station that is not one of the crewmate tasks', () => {
        const before = orchGame.state.tasksCompleted;
        const theirs = orchGame.tasksForPlayer(crewmate.id).flatMap(task => task.stationIds ?? []);
        const other = ['StartReactor', 'PrimeShields', 'ClearAsteroids', 'ChartCourse'].find(
          station => !theirs.includes(station),
        ) as string;
        locations.set(crewmate.id, atConsole(other));
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: crewmate.id,
          move: { moveType: 'CompleteTask', taskID: other },
        });
        expect(orchGame.state.tasksCompleted).toBe(before);
      });
      it('Takes the finished tasks of a leaving crewmate off the bar', () => {
        orchGame.tasksForPlayer(crewmate.id)[0].stationIds.forEach(station => {
          locations.set(crewmate.id, atConsole(station));
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: crewmate.id,
            move: { moveType: 'CompleteTask', taskID: station },
          });
        });
        const before = orchGame.state.tasksCompleted;
        orchGame.leave(crewmate);
        expect(orchGame.state.tasksCompleted).toBe(before - 1);
        expect(orchGame.state.tasksCompleted).toBeLessThanOrEqual(orchGame.state.totalTasks);
      });
    });

    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    describe('Ghost shields (ProtectCrewmate)', () => {
      let impostor: Player;
      let ghost: Player;
      let target: Player;
      let bystander: Player;

      const protect = (by: Player, who: Player) =>
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: by.id,
          move: { moveType: 'ProtectCrewmate', targetID: who.id },
        });
      const kill = (who: Player) =>
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: impostor.id,
          move: { moveType: 'KillPlayer', victimID: who.id },
        });
      const lastPrivateStateOf = (player: Player) => {
        const calls = (mockHost.sendPrivateState as jest.Mock).mock.calls.filter(
          eachCall => eachCall[0] === player.id,
        );
        return calls[calls.length - 1]?.[1];
      };

      beforeEach(() => {
        orchGame.startGame(orchPlayers[0]);
        const inGame = orchPlayers.slice(0, 4);
        impostor = inGame.find(p => orchGame.assignedRoles?.[p.id] === 'Impostor') as Player;
        [ghost, target, bystander] = inGame.filter(p => p.id !== impostor.id);
        locations.set(impostor.id, { x: 5000, y: 4000, moving: false, rotation: 'front' });
        locations.set(ghost.id, { x: 5050, y: 4000, moving: false, rotation: 'front' });
        locations.set(target.id, { x: 5100, y: 4000, moving: false, rotation: 'front' });
        locations.set(bystander.id, { x: 9000, y: 9000, moving: false, rotation: 'front' });
        // The first crewmate dies, so they are a ghost next to the target.
        fakeClock.advance(orchGame.settings.killCooldownSec * 1000);
        kill(ghost);
        fakeClock.advance(orchGame.settings.killCooldownSec * 1000);
      });

      it('Stops a kill on the shielded player, but uses up the Impostor kill', () => {
        protect(ghost, target);
        kill(target);
        expect(orchGame.livingPlayerIDs().has(target.id)).toBe(true);
        expect(orchGame.state.bodies).toHaveLength(1);
        expect(orchGame.killCooldownEndsAtOf(impostor.id)).toBe(
          fakeClock.now() + orchGame.settings.killCooldownSec * 1000,
        );
      });
      it('Tells only the Impostor that a shield stopped the kill', () => {
        protect(ghost, target);
        kill(target);
        expect(lastPrivateStateOf(impostor)).toMatchObject({
          shieldBlockedVictim: target.id,
          shieldBlockedAt: fakeClock.now(),
        });
        [target, bystander, ghost].forEach(player => {
          const state = lastPrivateStateOf(player);
          expect(state?.shieldBlockedVictim).toBeUndefined();
          expect(state?.shieldBlockedAt).toBeUndefined();
        });
        expect(JSON.stringify(orchGame.state)).not.toContain('shield');
      });
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
      it('Gives the shielded crewmate and the others nothing that hints at the shield', () => {
        const before = JSON.stringify(orchGame.toModel());
        (mockHost.sendPrivateState as jest.Mock).mockClear();
        (mockHost.forceMove as jest.Mock).mockClear();
        protect(ghost, target);
        kill(target);
        // The public game (what the whole town is sent) is exactly as it was, so the area sends
        // no update; only the ghost and the Impostor are sent anything, and nobody is moved.
        expect(JSON.stringify(orchGame.toModel())).toBe(before);
        const told = (mockHost.sendPrivateState as jest.Mock).mock.calls.map(call => call[0]);
        expect(new Set(told)).toEqual(new Set([ghost.id, impostor.id]));
        expect(mockHost.forceMove).not.toHaveBeenCalled();
      });
      it('Marks the shield as used for the ghost, and refuses a second one', () => {
        protect(ghost, target);
        expect(lastPrivateStateOf(ghost)?.shieldUsed).toBe(true);
        expect(() => protect(ghost, target)).toThrow(SHIELD_USED_MESSAGE);
      });
      it('Lets the kill through once the shield has run out', () => {
        protect(ghost, target);
        fakeClock.advance(SHIELD_DURATION_MS);
        kill(target);
        expect(orchGame.livingPlayerIDs().has(target.id)).toBe(false);
      });
      it('Refuses a living crewmate, and a target out of reach', () => {
        expect(() => protect(target, bystander)).toThrow(SHIELD_NOT_ALLOWED_MESSAGE);
        expect(() => protect(ghost, bystander)).toThrow(SHIELD_OUT_OF_REACH_MESSAGE);
      });
      it('Refuses during a meeting', () => {
        locations.set(target.id, atButton);
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: target.id,
          move: { moveType: 'CallMeeting' },
        });
        expect(() => protect(ghost, target)).toThrow(SHIELD_WRONG_PHASE_MESSAGE);
      });
    });

    describe('Emergency Meetings & Body Reports', () => {
      let impostor: Player;
      let crewmates: Player[];

      beforeEach(() => {
        orchGame.startGame(orchPlayers[0]);
        const impostorId = Object.keys(orchGame.assignedRoles || {}).find(
          id => orchGame.assignedRoles?.[id] === 'Impostor',
        );
        assert(impostorId);
        const foundImpostor = orchPlayers.find(p => p.id === impostorId);
        assert(foundImpostor);
        impostor = foundImpostor;
        crewmates = orchPlayers.slice(0, 4).filter(p => p.id !== impostorId);

        locations.set(impostor.id, { x: 5000, y: 4000, moving: false, rotation: 'front' });
        locations.set(crewmates[0].id, { x: 5050, y: 4000, moving: false, rotation: 'front' });
        locations.set(crewmates[1].id, { x: 5100, y: 4000, moving: false, rotation: 'front' });
        locations.set(crewmates[2].id, { x: 5150, y: 4000, moving: false, rotation: 'front' });
      });

      it('Calling meeting teleports living players to cafeteria seats and clears bodies', () => {
        fakeClock.advance(orchGame.settings.killCooldownSec * 1000);
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: impostor.id,
          move: { moveType: 'KillPlayer', victimID: crewmates[0].id },
        });
        expect(orchGame.state.bodies).toHaveLength(1);

        locations.set(crewmates[1].id, atButton);
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: crewmates[1].id,
          move: { moveType: 'CallMeeting' },
        });

        expect(orchGame.state.isMeetingActive).toBe(true);
        expect(orchGame.state.meetingPhase).toBe('DISCUSSION');
        expect(orchGame.state.meetingCaller).toBe(crewmates[1].id);
        expect(orchGame.state.bodies).toEqual([]);
        expect(mockHost.setMeetingActive).toHaveBeenCalledWith(true);

        orchGame.state.alivePlayers.forEach((pId, idx) => {
          const seat = DEFAULT_MEETING_SEATS[idx % DEFAULT_MEETING_SEATS.length];
          expect(mockHost.forceMove).toHaveBeenCalledWith(pId, seat, 'MEETING');
        });

        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: crewmates[2].id,
            move: { moveType: 'CallMeeting' },
          }),
        ).toThrow('a meeting is already active');

        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: impostor.id,
            move: { moveType: 'KillPlayer', victimID: crewmates[1].id },
          }),
        ).toThrow(KILL_WRONG_PHASE);
      });

      it('Reporting a dead body starts meeting with reporter as caller', () => {
        fakeClock.advance(orchGame.settings.killCooldownSec * 1000);
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: impostor.id,
          move: { moveType: 'KillPlayer', victimID: crewmates[0].id },
        });

        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: crewmates[1].id,
            move: { moveType: 'ReportBody', victimID: crewmates[2].id },
          }),
        ).toThrow('No body found to report');

        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: crewmates[0].id,
            move: { moveType: 'ReportBody', victimID: crewmates[0].id },
          }),
        ).toThrow('Dead players cannot report a body');

        // Unknown position is rejected:
        locations.delete(crewmates[1].id);
        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: crewmates[1].id,
            move: { moveType: 'ReportBody', victimID: crewmates[0].id },
          }),
        ).toThrow('Player position is unknown');

        // NaN coordinates are rejected:
        locations.set(crewmates[1].id, { x: NaN, y: 4000, moving: false, rotation: 'front' });
        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: crewmates[1].id,
            move: { moveType: 'ReportBody', victimID: crewmates[0].id },
          }),
        ).toThrow('Body is out of report range');

        // Body is at (5050, 4000). Set reporter outside REPORT_DISTANCE_PX (192px):
        locations.set(crewmates[1].id, { x: 5050, y: 4300, moving: false, rotation: 'front' });
        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: crewmates[1].id,
            move: { moveType: 'ReportBody', victimID: crewmates[0].id },
          }),
        ).toThrow('Body is out of report range');

        // Move reporter back within range (5100, 4000) (50px distance <= 192px)
        locations.set(crewmates[1].id, { x: 5100, y: 4000, moving: false, rotation: 'front' });
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: crewmates[1].id,
          move: { moveType: 'ReportBody', victimID: crewmates[0].id },
        });

        expect(orchGame.state.isMeetingActive).toBe(true);
        expect(orchGame.state.meetingCaller).toBe(crewmates[1].id);
        expect(orchGame.state.bodies).toEqual([]);
      });

      it('Voting ejects player, marks them ghost, and triggers crewmate win if impostor', () => {
        locations.set(crewmates[0].id, atButton);
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: crewmates[0].id,
          move: { moveType: 'CallMeeting' },
        });

        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: crewmates[0].id,
            move: { moveType: 'CastVote', target: impostor.id },
          }),
        ).toThrow('voting is not open');

        jest.advanceTimersByTime(orchGame.settings.discussionDurationSec * 1000);
        fakeClock.advance(orchGame.settings.discussionDurationSec * 1000);
        expect(orchGame.state.meetingPhase).toBe('VOTING');

        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: crewmates[0].id,
          move: { moveType: 'CastVote', target: impostor.id },
        });
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: crewmates[1].id,
          move: { moveType: 'CastVote', target: impostor.id },
        });
        expect(orchGame.state.hasVoted).toContain(crewmates[0].id);
        expect(orchGame.state.hasVoted).toContain(crewmates[1].id);

        jest.advanceTimersByTime(orchGame.settings.votingDurationSec * 1000);
        fakeClock.advance(orchGame.settings.votingDurationSec * 1000);

        expect(orchGame.state.meetingPhase).toBe('RESULTS');
        expect(orchGame.state.ejectedPlayer).toBe(impostor.id);

        jest.advanceTimersByTime(orchGame.settings.resultsDurationSec * 1000);
        fakeClock.advance(orchGame.settings.resultsDurationSec * 1000);

        expect(orchGame.state.status).toBe('OVER');
        expect(orchGame.state.winner).toBe('Crewmates');
        expect(orchGame.state.winReason).toBe('ALL_IMPOSTORS_EJECTED');
        expect(orchGame.visibilityClassOf(impostor.id)).toBe('ghost');
      });

      it('Resetting kill cooldown after meeting concludes without ejection', () => {
        locations.set(crewmates[0].id, atButton);
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: crewmates[0].id,
          move: { moveType: 'CallMeeting' },
        });
        jest.advanceTimersByTime(orchGame.settings.discussionDurationSec * 1000);
        fakeClock.advance(orchGame.settings.discussionDurationSec * 1000);

        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: crewmates[0].id,
          move: { moveType: 'CastVote', target: 'SKIP' },
        });

        jest.advanceTimersByTime(orchGame.settings.votingDurationSec * 1000);
        fakeClock.advance(orchGame.settings.votingDurationSec * 1000);
        expect(orchGame.state.meetingPhase).toBe('RESULTS');
        expect(orchGame.state.ejectedPlayer).toBe('SKIP');

        jest.advanceTimersByTime(orchGame.settings.resultsDurationSec * 1000);
        fakeClock.advance(orchGame.settings.resultsDurationSec * 1000);

        expect(orchGame.state.isMeetingActive).toBe(false);
        expect(mockHost.setMeetingActive).toHaveBeenLastCalledWith(false);

        expect(() =>
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: impostor.id,
            move: { moveType: 'KillPlayer', victimID: crewmates[0].id },
          }),
        ).toThrow(KILL_ON_COOLDOWN);
      });

      it('Concludes voting immediately when all living players vote', () => {
        locations.set(crewmates[0].id, atButton);
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: crewmates[0].id,
          move: { moveType: 'CallMeeting' },
        });
        jest.advanceTimersByTime(orchGame.settings.discussionDurationSec * 1000);
        fakeClock.advance(orchGame.settings.discussionDurationSec * 1000);
        expect(orchGame.state.meetingPhase).toBe('VOTING');

        for (const player of orchGame.players) {
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: player.id,
            move: { moveType: 'CastVote', target: 'SKIP' },
          });
        }

        expect(orchGame.state.meetingPhase).toBe('RESULTS');
        expect(orchGame.state.ejectedPlayer).toBe('SKIP');
      });

      it('Tracks remaining emergency meetings per player', () => {
        expect(orchGame.emergencyMeetingsRemainingOf(crewmates[0].id)).toBe(
          orchGame.settings.emergencyMeetingsPerPlayer,
        );
      });
    });

    describe('Task Victory & Fake Tasks', () => {
      let crewmates: Player[];
      let impostor: Player;

      beforeEach(() => {
        orchGame.startGame(orchPlayers[0]);
        const impostorId = Object.keys(orchGame.assignedRoles || {}).find(
          id => orchGame.assignedRoles?.[id] === 'Impostor',
        );
        assert(impostorId);
        const foundImpostor = orchPlayers.find(p => p.id === impostorId);
        assert(foundImpostor);
        impostor = foundImpostor;
        crewmates = orchPlayers.slice(0, 4).filter(p => p.id !== impostorId);
      });

      it('Increments tasksCompleted on crewmate task and concludes on quota', () => {
        const total = orchGame.state.totalTasks;
        expect(total).toBe(3 * orchGame.settings.tasksPerCrewmate);

        const assignedStations = crewmates.flatMap(crew =>
          orchGame.taskManager.getPlayerAssignments(crew.id).flatMap(task =>
            task.stages.flatMap(stage =>
              stage.stationIds.map(stationID => ({
                playerID: crew.id,
                stationID,
              })),
            ),
          ),
        );

        assignedStations.forEach(({ playerID, stationID }) => {
          locations.set(playerID, atConsole(stationID));
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID,
            move: { moveType: 'CompleteTask', taskID: stationID },
          });
        });

        expect(orchGame.state.status).toBe('OVER');
        expect(orchGame.state.winner).toBe('Crewmates');
        expect(orchGame.state.winReason).toBe('TASKS_COMPLETED');
      });

      it('Ignores duplicate task completions and caps tasks at tasksPerCrewmate', () => {
        const crew = crewmates[0];
        const task = orchGame.taskManager.getPlayerAssignments(crew.id)[0];

        if (!task) {
          throw new Error('Expected Crewmate to have an assigned task');
        }

        const tasksBefore = orchGame.state.tasksCompleted;
        const assignedStations = task.stages.flatMap(stage => stage.stationIds);
        const firstStation = assignedStations[0];

        if (!firstStation) {
          throw new Error('Expected assigned task to have a station');
        }

        assignedStations.forEach(stationID => {
          locations.set(crew.id, atConsole(stationID));
          orchGame.applyMove({
            gameID: orchGame.id,
            playerID: crew.id,
            move: { moveType: 'CompleteTask', taskID: stationID },
          });
        });

        expect(orchGame.state.tasksCompleted).toBe(tasksBefore + 1);

        // Duplicate submission should not advance tasksCompleted.
        locations.set(crew.id, atConsole(firstStation));
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: crew.id,
          move: { moveType: 'CompleteTask', taskID: firstStation },
        });

        expect(orchGame.state.tasksCompleted).toBe(tasksBefore + 1);
      });
      it('Allows impostors to perform fake tasks without advancing total tasksCompleted', () => {
        const tasksBefore = orchGame.state.tasksCompleted;
        orchGame.applyMove({
          gameID: orchGame.id,
          playerID: impostor.id,
          move: { moveType: 'CompleteTask', taskID: `fake-task-${impostor.id}-1` },
        });
        expect(orchGame.state.tasksCompleted).toBe(tasksBefore);
      });
    });
  });
});
