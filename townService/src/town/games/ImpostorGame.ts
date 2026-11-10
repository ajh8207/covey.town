import InvalidParametersError, {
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
import {
  GameMove,
  ImpostorGameState,
  ImpostorMove,
  ImpostorRole,
  ImpostorTeam,
  ImpostorWinReason,
  PlayerID,
} from '../../types/CoveyTownSocket';
import { assignRoles, RoleAssignment } from '../impostor/RoleAssigner';
import {
  ALLOWED_HOST_SETTING_KEYS,
  createSessionSettings,
  defaultSessionSettings,
  SessionSettings,
} from '../impostor/SessionSettings';
import Game from './Game';
import TaskManager, { TaskDefinition } from '../impostor/TaskManager';

export const MIN_IMPOSTOR_PLAYERS = defaultSessionSettings.minPlayers;
export const MAX_IMPOSTOR_PLAYERS = defaultSessionSettings.maxPlayers;
export const TASKS_PER_PLAYER = defaultSessionSettings.tasksPerCrewmate;
const TASK_POOL: TaskDefinition[] = [
  {
    id: 'Wiring',
    stages: [
      {
        // The order here determines the required Wiring sequence.
        stationIds: [
          'FixWiring1',
          'FixWiring2',
          'FixWiring3',
          'FixWiring4',
          'FixWiring5',
          'FixWiring6',
        ],
        requiredCount: 3,
        ordered: true,
      },
    ],
  },
  {
    id: 'Download',
    stages: [
      {
        stationIds: [
          'DownloadData1',
          'DownloadData2',
          'DownloadData4',
          'DownloadData5',
          'DownloadData6',
        ],
        requiredCount: 1,
      },
      { stationIds: ['DownloadData3'], requiredCount: 1 },
    ],
  },
  { id: 'SwipeCard', stages: [{ stationIds: ['SwipeCard'], requiredCount: 1 }] },
  {
    id: 'Fuel',
    stages: [
      { stationIds: ['Fuel'], requiredCount: 1 },
      { stationIds: ['FuelEngine', 'FuelLowerEngine'], requiredCount: 2 },
    ],
  },
  { id: 'Reactor', stages: [{ stationIds: ['StartReactor'], requiredCount: 1 }] },
  { id: 'Shields', stages: [{ stationIds: ['PrimeShields'], requiredCount: 1 }] },
  { id: 'Asteroids', stages: [{ stationIds: ['ClearAsteroids'], requiredCount: 1 }] },
  { id: 'ChartCourse', stages: [{ stationIds: ['ChartCourse'], requiredCount: 1 }] },
  { id: 'Steering', stages: [{ stationIds: ['StabilizeSteering'], requiredCount: 1 }] },
  { id: 'O2Filter', stages: [{ stationIds: ['CleanO2Filter'], requiredCount: 1 }] },
  {
    id: 'Garbage',
    stages: [
      { stationIds: ['EmptyChute', 'EmptyGarbage'], requiredCount: 1 },
      { stationIds: ['Leaves'], requiredCount: 1 },
    ],
  },
  { id: 'Scan', stages: [{ stationIds: ['SubmitScan'], requiredCount: 1 }] },
  { id: 'Sample', stages: [{ stationIds: ['InspectSample'], requiredCount: 1 }] },
  {
    id: 'Distributor',
    stages: [{ stationIds: ['CalibrateDistributor'], requiredCount: 1 }],
  },
  {
    id: 'DivertPower',
    stages: [{ stationIds: ['DivertPower'], requiredCount: 1 }],
  },
  {
    id: 'AlignEngines',
    stages: [{ stationIds: ['AlignUpper', 'AlignLower'], requiredCount: 2 }],
  },
];
/**
 * An ImpostorGame manages the state and lifecycle of a social deduction game.
 * In Sprint 3 (Task 3.A1), it implements the lobby mechanics:
 * - Supports 4 to 10 players.
 * - The first player to join becomes the host.
 * - When the host leaves, host status hands off to the next joined player.
 * - The host can start the game once at least 4 players have joined.
 */
export default class ImpostorGame extends Game<ImpostorGameState, ImpostorMove> {
  public constructor() {
    super({
      status: 'WAITING_FOR_PLAYERS',
      alivePlayers: [],
      deadPlayers: [],
      bodies: [],
      tasksCompleted: 0,
      totalTasks: 0,
      isMeetingActive: false,
      settings: defaultSessionSettings,
    });
  }

  /**
   * The PlayerID of the current lobby host, or undefined if no players have joined.
   * The first player in the players list is always the host.
   */
  public get host(): PlayerID | undefined {
    return this._players[0]?.id;
  }

  /**
   * The current session settings.
   */
  public get settings(): SessionSettings {
    return (this.state.settings as SessionSettings) ?? defaultSessionSettings;
  }

  /**
   * Updates configurable session settings. Only the host can update settings,
   * and only while in the lobby before the match has started.
   *
   * @param player The player requesting the settings update
   * @param newSettings Partial settings to merge and apply
   * @throws InvalidParametersError if game is already in progress or over
   * @throws InvalidParametersError if player is not the host
   * @throws InvalidParametersError if any setting value is invalid
   */
  public updateSettings(player: Player, newSettings: Partial<SessionSettings>): void {
    if (this.state.status === 'IN_PROGRESS' || this.state.status === 'OVER') {
      throw new InvalidParametersError(SETTINGS_CANNOT_BE_UPDATED_IN_PROGRESS);
    }
    if (player.id !== this.host) {
      throw new InvalidParametersError(ONLY_HOST_CAN_UPDATE_SETTINGS_MESSAGE);
    }
    for (const key of Object.keys(newSettings)) {
      if (!ALLOWED_HOST_SETTING_KEYS.includes(key as typeof ALLOWED_HOST_SETTING_KEYS[number])) {
        throw new InvalidParametersError(`Invalid settings: unrecognized setting '${key}'`);
      }
    }
    const target = { ...this.state.settings };
    if (
      'impostorCount' in newSettings &&
      (newSettings.impostorCount === null || newSettings.impostorCount === undefined)
    ) {
      delete target.impostorCount;
    }
    const sanitizedOverrides: Partial<SessionSettings> = {};
    for (const key of ALLOWED_HOST_SETTING_KEYS) {
      if (key in newSettings) {
        (sanitizedOverrides as Record<string, unknown>)[key] = (
          newSettings as Record<string, unknown>
        )[key];
      }
    }
    if (sanitizedOverrides.impostorCount === null) {
      delete sanitizedOverrides.impostorCount;
    }
    try {
      const merged = createSessionSettings({
        ...target,
        ...sanitizedOverrides,
      });
      this.state = {
        ...this.state,
        settings: merged,
      };
    } catch (e) {
      throw new InvalidParametersError((e as Error).message);
    }
  }

  /**
   * Designates the host player by moving them to the front of the players list.
   *
   * @param playerID The PlayerID of the player to make host
   */
  public setHost(playerID: PlayerID): void {
    const idx = this._players.findIndex(p => p.id === playerID);
    if (idx > 0) {
      const hostPlayer = this._players.splice(idx, 1)[0];
      this._players.unshift(hostPlayer);
    }
  }

  /**
   * Sets whether the game is in the post-match concluding decision phase.
   *
   * @param isConcluding True if concluding, false otherwise
   */
  public setConcluding(isConcluding: boolean): void {
    this.state = {
      ...this.state,
      isConcluding,
    };
  }

  private _roleAssignment?: RoleAssignment;

  private _assignedRoles?: Record<PlayerID, ImpostorRole>;

  private _taskManager = new TaskManager();

  public get taskManager(): TaskManager {
    return this._taskManager;
  }

  public get roleAssignment(): RoleAssignment | undefined {
    return this._roleAssignment;
  }

  public get assignedRoles(): Record<PlayerID, ImpostorRole> | undefined {
    return this._assignedRoles;
  }

  public get players(): ReadonlyArray<Player> {
    return this._players;
  }

  /**
   * Indicates whether the given player is the current lobby host.
   *
   * @param player The player to check
   * @returns true if the player is the host
   */
  public isHost(player: Player): boolean {
    return this.host === player.id;
  }

  /**
   * Joins a player to the lobby.
   *
   * @param player The player attempting to join
   * @throws InvalidParametersError if player is already in the game
   * @throws InvalidParametersError if game is full or already in progress
   */
  protected _join(player: Player): void {
    if (this._players.some(p => p.id === player.id)) {
      throw new InvalidParametersError(PLAYER_ALREADY_IN_GAME_MESSAGE);
    }
    if (this.state.status === 'IN_PROGRESS' || this.state.status === 'OVER') {
      throw new InvalidParametersError(GAME_FULL_MESSAGE);
    }
    if (this._players.length >= MAX_IMPOSTOR_PLAYERS) {
      throw new InvalidParametersError(GAME_FULL_MESSAGE);
    }

    const nextCount = this._players.length + 1;
    if (nextCount >= MIN_IMPOSTOR_PLAYERS) {
      this.state = {
        ...this.state,
        status: 'WAITING_TO_START',
      };
    } else {
      this.state = {
        ...this.state,
        status: 'WAITING_FOR_PLAYERS',
      };
    }
  }

  /**
   * Removes a player from the game.
   * If the host leaves, the next player in line automatically becomes the host.
   *
   * @param player The player leaving the game
   * @throws InvalidParametersError if the player is not in the game
   */
  protected _leave(player: Player): void {
    if (!this._players.some(p => p.id === player.id)) {
      throw new InvalidParametersError(PLAYER_NOT_IN_GAME_MESSAGE);
    }

    const remainingCount = this._players.length - 1;
    if (this.state.status === 'WAITING_TO_START' && remainingCount < MIN_IMPOSTOR_PLAYERS) {
      this.state = {
        ...this.state,
        status: 'WAITING_FOR_PLAYERS',
      };
    } else if (remainingCount === 0) {
      this.state = {
        ...this.state,
        status: 'WAITING_FOR_PLAYERS',
      };
    }
    this._taskManager.removePlayer(player.id);

    if (this.state.status === 'IN_PROGRESS') {
      const alivePlayers = this.state.alivePlayers.filter(id => id !== player.id);
      const deadPlayers = this.state.deadPlayers.filter(id => id !== player.id);
      const taskProgress = this._taskManager.getOverallProgress();

      this.state = {
        ...this.state,
        alivePlayers,
        deadPlayers,
        tasksCompleted: taskProgress.completed,
        totalTasks: taskProgress.total,
      };

      if (this._assignedRoles) {
        const aliveImpostors = alivePlayers.filter(id => this._assignedRoles?.[id] === 'Impostor');
        const aliveCrewmates = alivePlayers.filter(id => this._assignedRoles?.[id] === 'Crewmate');
        if (aliveImpostors.length === 0) {
          this.endGame('Crewmates', 'OPPONENT_DISCONNECTED');
        } else if (aliveCrewmates.length === 0) {
          this.endGame('Impostors', 'CREWMATES_ELIMINATED');
        } else if (taskProgress.total > 0 && this.state.tasksCompleted >= taskProgress.total) {
          this.endGame('Crewmates', 'TASKS_COMPLETED');
        } else if (alivePlayers.length < 2) {
          this.endGame();
        }
      } else if (alivePlayers.length < 2) {
        this.endGame();
      }
    }
  }

  /**
   * Starts the game. Only the host can start, and only when the lobby has at least 4 players.
   *
   * @param player The player attempting to start the game
   * @throws InvalidParametersError if game is not in WAITING_TO_START status
   * @throws InvalidParametersError if caller is not the host
   * @throws InvalidParametersError if lobby has fewer than 4 players
   */
  public startGame(player: Player): void {
    if (this.state.status !== 'WAITING_TO_START') {
      throw new InvalidParametersError(GAME_NOT_STARTABLE_MESSAGE);
    }
    if (player.id !== this.host) {
      throw new InvalidParametersError(ONLY_HOST_CAN_START_MESSAGE);
    }
    if (this._players.length < MIN_IMPOSTOR_PLAYERS) {
      throw new InvalidParametersError(GAME_NOT_STARTABLE_MESSAGE);
    }
    const customImpostors =
      this.settings.impostorCount !== null && this.settings.impostorCount !== undefined
        ? this.settings.impostorCount
        : undefined;
    if (customImpostors !== undefined && customImpostors * 2 >= this._players.length) {
      throw new InvalidParametersError(
        `Cannot start game: impostorCount (${customImpostors}) must be strictly ` +
          `less than half the player count (${this._players.length})`,
      );
    }

    const assignment = assignRoles(
      this._players.map(p => p.id),
      {
        settings: this.settings,
        impostorCount: customImpostors,
      },
    );
    this._roleAssignment = assignment;
    const finalRoles: Record<PlayerID, ImpostorRole> = {};
    const playerNames: Record<PlayerID, string> = {};
    for (const [pId, role] of assignment.roles.entries()) {
      finalRoles[pId] = role;
    }
    for (const p of this._players) {
      playerNames[p.id] = p.userName;
    }
    this._assignedRoles = finalRoles;

    this._taskManager.reset();

    for (const p of this._players) {
      if (finalRoles[p.id] === 'Crewmate') {
        this._taskManager.assignPlayerTasks(p.id, TASK_POOL, this.settings.tasksPerCrewmate);
      }
    }

    const taskProgress = this._taskManager.getOverallProgress();

    this.state = {
      ...this.state,
      status: 'IN_PROGRESS',
      alivePlayers: this._players.map(p => p.id),
      deadPlayers: [],
      bodies: [],
      tasksCompleted: taskProgress.completed,
      totalTasks: taskProgress.total,
      isMeetingActive: false,
      playerNames,
    };
  }

  /**
   * Concludes the game, sets the winning team, win reason, and revealed roles.
   *
   * @param winner The winning team, if any
   * @param winReason The reason the match ended
   * @param finalRoles Mapping of all players' revealed roles
   */
  public endGame(
    winner?: ImpostorTeam,
    winReason?: ImpostorWinReason,
    finalRoles?: Record<PlayerID, ImpostorRole>,
  ): void {
    const rolesToUse = finalRoles ?? this._assignedRoles;
    this.state = {
      ...this.state,
      status: 'OVER',
      winner,
      winReason,
      finalRoles: rolesToUse,
    };
    const scores: { [playerName: string]: number } = {};
    for (const player of this._players) {
      if (winner && finalRoles) {
        const playerRole = finalRoles[player.id];
        const isWinner =
          (winner === 'Crewmates' && playerRole === 'Crewmate') ||
          (winner === 'Impostors' && playerRole === 'Impostor');
        scores[player.userName] = isWinner ? 1 : 0;
      } else {
        scores[player.userName] = winner ? 1 : 0;
      }
    }
    this._result = {
      gameID: this.id,
      scores,
    };
  }

  /**
   * Applies an in-game action.
   *
   * @param move The move payload to apply
   * @throws InvalidParametersError if game is not in progress or player is not in game
   */
  public applyMove(move: GameMove<ImpostorMove>): void {
    if (this.state.status !== 'IN_PROGRESS') {
      throw new InvalidParametersError(GAME_NOT_IN_PROGRESS_MESSAGE);
    }
    if (!this._players.some(p => p.id === move.playerID)) {
      throw new InvalidParametersError(PLAYER_NOT_IN_GAME_MESSAGE);
    }
    if (move.move.moveType === 'CompleteTask') {
      if (this._assignedRoles?.[move.playerID] !== 'Crewmate') {
        return;
      }
      this._taskManager.markStationComplete(move.playerID, move.move.taskID);

      const progress = this._taskManager.getOverallProgress();

      this.state = {
        ...this.state,
        tasksCompleted: progress.completed,
        totalTasks: progress.total,
      };

      if (progress.total > 0 && progress.completed >= progress.total) {
        this.endGame('Crewmates', 'TASKS_COMPLETED');
      }
    }
  }
}
