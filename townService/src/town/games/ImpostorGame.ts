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
  ImpostorPlayerProfile,
  ImpostorPrivateState,
  ImpostorRole,
  ImpostorTask,
  ImpostorTeam,
  ImpostorWinReason,
  PlayerID,
  PlayerLocation,
} from '../../types/CoveyTownSocket';
import Clock, { systemClock } from '../impostor/Clock';
import {
  EMERGENCY_BUTTON_OUT_OF_RANGE_MESSAGE,
  POSITION_UNKNOWN_MESSAGE,
  TASK_NOT_IN_PLAY_MESSAGE,
  TASK_OUT_OF_RANGE_MESSAGE,
  UNKNOWN_TASK_STATION_MESSAGE,
  isWithinEmergencyReach,
  isWithinTaskReach,
  taskConsoleOf,
} from '../impostor/InteractionReach';
import KillFlow, { KillBody, KillRoster } from '../impostor/kills/KillFlow';
import KillValidator, {
  KILL_INVALID_TARGET,
  KillCheck,
  REPORT_DISTANCE_PX,
} from '../impostor/kills/KillValidator';
import MeetingManager from '../impostor/MeetingManager';
import { TASK_EFFECT_NOT_SHOWN_MESSAGE, checkedTaskEffect } from '../impostor/VisualTasks';
import GhostShields from '../impostor/kills/GhostShield';
import { PROFILE_ONLY_IN_LOBBY_MESSAGE, checkedProfile } from '../impostor/PlayerProfile';
import { assignRoles, RoleAssignment } from '../impostor/RoleAssigner';
import SessionHost from '../impostor/SessionHost';
import {
  ALLOWED_HOST_SETTING_KEYS,
  createSessionSettings,
  defaultSessionSettings,
  SessionSettings,
} from '../impostor/SessionSettings';
import SessionVisibilityPolicy, {
  VisibilityClass,
  VisibilityRoster,
  VisibilityRule,
} from '../impostor/visibility/SessionVisibilityPolicy';
import VisionRule from '../impostor/visibility/VisionRule';
import { isAtMonitor, isOnCamera, isStillAtMonitor } from '../impostor/cameras/SecurityCameras';
import VentNetwork, { VENT_EFFECT_VIEW_RADIUS_PX } from '../impostor/vents/VentNetwork';
import { VoteOutcome } from '../impostor/VoteTally';
import Game from './Game';
import TaskManager, { TaskDefinition } from '../impostor/TaskManager';

export const MIN_IMPOSTOR_PLAYERS = defaultSessionSettings.minPlayers;
export const MAX_IMPOSTOR_PLAYERS = defaultSessionSettings.maxPlayers;
export const TASKS_PER_PLAYER = defaultSessionSettings.tasksPerCrewmate;

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * How long an Impostor must wait after leaving a vent before entering any vent again, in seconds.
 * Long enough to stop popping in and out to dodge a chaser or peek at a room, short enough (half
 * the default 20 s kill cooldown) to still use a vent to get away after a kill. A meeting does not
 * reset it: the end time is a clock time, and a meeting lasts longer than this anyway.
 */
export const VENT_COOLDOWN_SEC = 10;

/** The refusal when an Impostor tries to enter a vent before their vent cooldown is over. */
export const VENT_ON_COOLDOWN_MESSAGE = 'Vent is on cooldown';
/** Every task a crewmate can be handed, and the map stations each one is done at. */
export const TASK_POOL: TaskDefinition[] = [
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

/** The 10 cafeteria meeting seat positions from skeld.json */
export const DEFAULT_MEETING_SEATS: ReadonlyArray<PlayerLocation> = [
  { x: 5085, y: 1635, moving: false, rotation: 'front' },
  { x: 5235, y: 1744, moving: false, rotation: 'left' },
  { x: 5292, y: 1920, moving: false, rotation: 'left' },
  { x: 5235, y: 2096, moving: false, rotation: 'left' },
  { x: 5085, y: 2205, moving: false, rotation: 'back' },
  { x: 4899, y: 2205, moving: false, rotation: 'back' },
  { x: 4749, y: 2096, moving: false, rotation: 'right' },
  { x: 4692, y: 1920, moving: false, rotation: 'right' },
  { x: 4749, y: 1744, moving: false, rotation: 'right' },
  { x: 4899, y: 1635, moving: false, rotation: 'front' },
];

const noopHost: SessionHost = {
  setVisibilityPolicy() {},
  resyncPositions() {},
  forceMove() {},
  sendPrivateState() {},
  sendTaskEffect() {},
  sendVentEffect() {},
  estimatedLocationOf() {
    return undefined;
  },
  isInMatch() {
    return false;
  },
  setPlayersInMatch() {},
  setPlayersAboard() {},
  setMeetingActive() {},
};

/**
 * An ImpostorGame manages the full lifecycle and session orchestration of Graveyard Shift:
 * - Lobby management (4-10 players, host handoff, settings).
 * - Match start with secret role assignments, dynamic task quotas, and cafeteria spawn.
 * - Server-authoritative kills via KillFlow with cooldown and range enforcement.
 * - Emergency meetings and body reporting via MeetingManager with cafeteria teleportation.
 * - Server-side win conditions (task completion, crewmate elimination, impostor ejection).
 */
export default class ImpostorGame
  extends Game<ImpostorGameState, ImpostorMove>
  implements KillRoster, VisibilityRoster
{
  private _host: SessionHost;

  private readonly _clock: Clock;

  private _onStateChange?: (game: ImpostorGame) => void;

  private _killFlow?: KillFlow;

  private _meetingManager?: MeetingManager;

  private _visibilityPolicy?: SessionVisibilityPolicy;

  private readonly _ghostIDs = new Set<PlayerID>();

  private readonly _killCooldowns = new Map<PlayerID, number>();

  private readonly _emergencyMeetingsRemaining = new Map<PlayerID, number>();

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Fake tasks for Impostors to pretend with. A second TaskManager, so they look just like real
   * ones, but they never count towards the crew's task bar and cannot be completed.
   */
  private _fakeTasks = new TaskManager();

  /** This match's ghost shields: who has used theirs, and who is shielded until when. */
  private _shields = new GhostShields();

  /** For each Impostor, their last kill a shield stopped: when, and who it was aimed at. */
  private readonly _shieldBlocks = new Map<PlayerID, { atMs: number; victimID: PlayerID }>();

  /** Skeld vent graph used to validate vent entry, travel, and exit. */
  private readonly _ventNetwork = new VentNetwork();

  /** Current vent ID for each Impostor hidden inside a vent (DS-5). */
  private readonly _ventByPlayer = new Map<PlayerID, string>();

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** For each Impostor who left a vent, when they may enter one again (ms since the epoch). */
  private readonly _ventCooldowns = new Map<PlayerID, number>();

  /** Players watching the security cameras from the monitor desk now (the living and ghosts). */
  private readonly _cameraWatchers = new Set<PlayerID>();

  private _roleAssignment?: RoleAssignment;

  private _assignedRoles?: Record<PlayerID, ImpostorRole>;

  private _taskManager = new TaskManager();

  /**
   * Creates a new ImpostorGame instance in WAITING_FOR_PLAYERS status.
   *
   * @param host Optional SessionHost for position synchronization and spatial queries
   * @param clock Optional Clock implementation for time tracking and cooldowns
   */
  public constructor(host: SessionHost = noopHost, clock: Clock = systemClock) {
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
    this._host = host;
    this._clock = clock;
  }

  /**
   * Injects or updates the SessionHost adapter for spatial queries, force moves, and syncs.
   *
   * @param host The SessionHost adapter instance
   */
  public setSessionHost(host: SessionHost): void {
    this._host = host;
    if (this._killFlow) {
      this._initKillFlow();
    }
  }

  /**
   * Registers an optional listener callback invoked whenever the game state changes.
   *
   * @param callback The callback invoked with this game instance
   */
  public setOnStateChange(callback?: (game: ImpostorGame) => void): void {
    this._onStateChange = callback;
  }

  /**
   * The PlayerID of the current lobby host, or undefined if no players have joined.
   * The first player in the players list is always the host.
   */
  public get host(): PlayerID | undefined {
    return this._players[0]?.id;
  }

  /**
   * The current configurable session settings for this game lobby / match.
   */
  public get settings(): SessionSettings {
    return (this.state.settings as SessionSettings) ?? defaultSessionSettings;
  }

  /**
   * The secret role assignment mapping for the current match, if started.
   */
  public get roleAssignment(): RoleAssignment | undefined {
    return this._roleAssignment;
  }

  /**
   * Gets the TaskManager instance responsible
   *  for managing player tasks in the game.
   */
  public get taskManager(): TaskManager {
    return this._taskManager;
  }

  /**
   * Player role assignments indexed by PlayerID, if the match has started.
   */
  public get assignedRoles(): Record<PlayerID, ImpostorRole> | undefined {
    return this._assignedRoles;
  }

  /**
   * The server-authoritative KillFlow manager for this game, if initialized.
   */
  public get killFlow(): KillFlow | undefined {
    return this._killFlow;
  }

  /**
   * The MeetingManager coordinating emergency meetings and voting, if initialized.
   */
  public get meetingManager(): MeetingManager | undefined {
    return this._meetingManager;
  }

  /**
   * All players currently enrolled in this game lobby or match.
   */
  public get players(): ReadonlyArray<Player> {
    return this._players;
  }

  /**
   * Indicates whether the given player is the current lobby host.
   *
   * @param player The player to check
   * @returns True if the player is the host, false otherwise
   */
  public isHost(player: Player): boolean {
    return this.host === player.id;
  }

  /**
   * Returns the assigned task list for a specific player.
   *
   * @param playerID The PlayerID whose tasks to look up
   * @returns Readonly array of assigned ImpostorTasks
   */
  public tasksForPlayer(playerID: PlayerID): ReadonlyArray<ImpostorTask> {
    if (this._assignedRoles?.[playerID] === 'Impostor') {
      return this._fakeTasks.getPlayerTasks(playerID);
    }
    return this._taskManager.getPlayerTasks(playerID) ?? [];
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Sets how a player appears to everyone: a display name and a suit colour. Only allowed in
   * the lobby, so nobody can change their look in the middle of a match. The whole profile is
   * replaced, and an empty one clears it. What is stored is public game state.
   *
   * @param player The player setting their own profile (must be in the game)
   * @param profile What the player's browser sent; every part of it is checked
   * @throws InvalidParametersError if the player is not in the game, the match has started, or
   * the name or colour is not allowed (see checkedProfile)
   */
  public setProfile(player: Player, profile: ImpostorPlayerProfile): void {
    if (!this._players.some(p => p.id === player.id)) {
      throw new InvalidParametersError(PLAYER_NOT_IN_GAME_MESSAGE);
    }
    if (this.state.status === 'IN_PROGRESS' || this.state.status === 'OVER') {
      throw new InvalidParametersError(PROFILE_ONLY_IN_LOBBY_MESSAGE);
    }
    const namesInUse = this._players
      .filter(p => p.id !== player.id)
      .flatMap(p => [p.userName, this.state.profiles?.[p.id]?.displayName ?? '']);
    const checked = checkedProfile(profile, namesInUse);
    const profiles: Record<PlayerID, ImpostorPlayerProfile> = { ...this.state.profiles };
    if (Object.keys(checked).length === 0) {
      delete profiles[player.id];
    } else {
      profiles[player.id] = checked;
    }
    this.state = { ...this.state, profiles };
  }

  /**
   * Updates lobby session settings. Only callable by the host before match start.
   *
   * @param player The player requesting the update (must be host)
   * @param newSettings Partial settings containing valid host-configurable keys
   * @throws InvalidParametersError if game in progress, caller not host, or keys invalid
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

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Adds a player, then tells the Town that everyone in the game is aboard the ship, so their
   * ship positions never put them in a town area.
   *
   * @param player The player joining
   */
  public override join(player: Player): void {
    super.join(player);
    this._syncAboard();
  }

  /**
   * Removes a player, then tells the Town who is still aboard the ship.
   *
   * @param player The player leaving
   */
  public override leave(player: Player): void {
    super.leave(player);
    this._syncAboard();
  }

  /** Tells the Town who is aboard the ship: everyone in the game, until it is over. */
  private _syncAboard(): void {
    this._host.setPlayersAboard(
      this.state.status === 'OVER' ? [] : this._players.map(eachPlayer => eachPlayer.id),
    );
  }

  /**
   * Joins a player to the lobby.
   *
   * @param player The player attempting to join
   * @throws InvalidParametersError if player is already in game, full, or in progress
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
    // A player who leaves the lobby takes their profile with them. One who leaves during a match
    // keeps it, so the final roster still shows the name the others knew them by.
    const inLobby = this.state.status !== 'IN_PROGRESS' && this.state.status !== 'OVER';
    if (inLobby && this.state.profiles?.[player.id]) {
      const profiles: Record<PlayerID, ImpostorPlayerProfile> = { ...this.state.profiles };
      delete profiles[player.id];
      this.state = { ...this.state, profiles };
    }

    if (this.state.status === 'OVER') {
      return;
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
    this._ventByPlayer.delete(player.id);
    this._ventCooldowns.delete(player.id);
    if (this._cameraWatchers.delete(player.id)) {
      this._syncCameraLight();
    }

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
        const impostors = this.impostorIDs();
        const aliveImpostors = alivePlayers.filter(id => impostors.has(id));
        const aliveCrewmates = alivePlayers.filter(id => !impostors.has(id));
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
   * Starts the game, assigns secret roles, spawns players in cafeteria, and begins play phase.
   *
   * @param player The player attempting to start the game (must be host)
   * @throws InvalidParametersError if game not startable, caller not host, or < 4 players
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

    this._ghostIDs.clear();
    this._killCooldowns.clear();
    this._emergencyMeetingsRemaining.clear();
    this._shields = new GhostShields();
    this._shieldBlocks.clear();
    this._fakeTasks.reset();
    for (const p of this._players) {
      if (finalRoles[p.id] === 'Impostor') {
        this._fakeTasks.assignPlayerTasks(p.id, TASK_POOL, this.settings.tasksPerCrewmate);
      }
    }

    const nowMs = this._clock.now();
    const initialKillCooldownEndsAt = nowMs + this.settings.killCooldownSec * 1000;

    for (const p of this._players) {
      this._emergencyMeetingsRemaining.set(p.id, this.settings.emergencyMeetingsPerPlayer);
      const role = finalRoles[p.id] ?? 'Crewmate';
      if (role === 'Impostor') {
        this._killCooldowns.set(p.id, initialKillCooldownEndsAt);
      }
    }

    this._initKillFlow();
    this._initMeetingManager();
    this._taskManager.reset();

    for (const p of this._players) {
      if (finalRoles[p.id] === 'Crewmate') {
        this._taskManager.assignPlayerTasks(p.id, TASK_POOL, this.settings.tasksPerCrewmate);
      }
    }
    this.state = {
      ...this.state,
      status: 'IN_PROGRESS',
      alivePlayers: this._players.map(p => p.id),
      deadPlayers: [],
      bodies: [],
      tasksCompleted: taskProgress.completed,
      totalTasks: taskProgress.total,
      isMeetingActive: false,
      meetingPhase: undefined,
      meetingCaller: undefined,
      hasVoted: undefined,
      votes: undefined,
      ejectedPlayer: undefined,
      meetingTimerSec: undefined,
      winner: undefined,
      winReason: undefined,
      playerNames,
    };

    this._ventByPlayer.clear();
    this._ventCooldowns.clear();
    this._cameraWatchers.clear();
    this.state = { ...this.state, camerasWatched: false };
    this._host.setPlayersInMatch(this._players.map(p => p.id));
    const ventHidingRule: VisibilityRule = {
      name: 'in-vent Impostor hidden from living players (DS-5)',
      hides: (viewerID, subjectID) =>
        this._ventByPlayer.has(subjectID) &&
        (this.visibilityClassOf(viewerID) === 'alive' ||
          this.visibilityClassOf(viewerID) === 'outsider'),
    };
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // Limited vision (EX-13). Listed first so it is asked even while the vent rule hides someone,
    // which keeps its memory of who sees whom current for when they leave the vent.
    const visionRule = new VisionRule(
      this,
      id => this._host.estimatedLocationOf(id),
      (viewerID, subjectLocation) => this._camerasShow(viewerID, subjectLocation),
    );
    this._visibilityPolicy = new SessionVisibilityPolicy(this, [visionRule, ventHidingRule]);
    this._host.setVisibilityPolicy(this._visibilityPolicy);
    this._host.resyncPositions();

    this._players.forEach((p, index) => {
      const seat = DEFAULT_MEETING_SEATS[index % DEFAULT_MEETING_SEATS.length];
      this._host.forceMove(p.id, seat, 'SPAWN');
    });

    for (const p of this._players) {
      this._sendPrivateStateForPlayer(p.id);
    }
  }

  /**
   * Concludes the game, sets winning team, win reason, revealed roles, and scores.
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
      isMeetingActive: false,
      meetingPhase: undefined,
      meetingCaller: undefined,
      hasVoted: undefined,
      votes: undefined,
      ejectedPlayer: undefined,
      meetingTimerSec: undefined,
    };
    this._ventByPlayer.clear();
    this._ventCooldowns.clear();
    this._cameraWatchers.clear();
    this.state = { ...this.state, camerasWatched: false };
    this._meetingManager?.dispose();
    this._host.setVisibilityPolicy(undefined);
    this._host.setMeetingActive(false);
    this._host.setPlayersInMatch([]);
    this._host.setPlayersAboard([]);
    this._host.resyncPositions();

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
   * Applies an in-game move (e.g. CompleteTask, KillPlayer, CallMeeting, ReportBody,
   * CastVote, Sabotage).
   *
   * @param move The move payload to apply
   * @throws InvalidParametersError on invalid phase, permissions, or arguments
   */
  public applyMove(move: GameMove<ImpostorMove>): void {
    if (this.state.status !== 'IN_PROGRESS') {
      throw new InvalidParametersError(GAME_NOT_IN_PROGRESS_MESSAGE);
    }
    if (!this._players.some(p => p.id === move.playerID)) {
      throw new InvalidParametersError(PLAYER_NOT_IN_GAME_MESSAGE);
    }

    const moveData = move.move;
    switch (moveData.moveType) {
      case 'CompleteTask': {
        if (this._assignedRoles?.[move.playerID] !== 'Crewmate') {
          break;
        }
        // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
        // Tasks count only during play and only at the console: the client shows a station's glow
        // within its reach, so a command from elsewhere is refused before anything changes.
        if (!this.inPlayPhase()) {
          throw new InvalidParametersError(TASK_NOT_IN_PLAY_MESSAGE);
        }
        const taskConsole = taskConsoleOf(moveData.taskID);
        if (!taskConsole) {
          throw new InvalidParametersError(UNKNOWN_TASK_STATION_MESSAGE);
        }
        const workerLocation = this._host.estimatedLocationOf(move.playerID);
        if (!workerLocation) {
          throw new InvalidParametersError(POSITION_UNKNOWN_MESSAGE);
        }
        if (!isWithinTaskReach(workerLocation, taskConsole)) {
          throw new InvalidParametersError(TASK_OUT_OF_RANGE_MESSAGE);
        }

        this._taskManager.markStationComplete(move.playerID, moveData.taskID);

        const progress = this._taskManager.getOverallProgress();

        this.state = {
          ...this.state,
          tasksCompleted: progress.completed,
          totalTasks: progress.total,
        };

        this._sendPrivateStateForPlayer(move.playerID);

        if (progress.total > 0 && progress.completed >= progress.total) {
          this.endGame('Crewmates', 'TASKS_COMPLETED');
        }
        break;
      }
      case 'KillPlayer': {
        if (!this._killFlow) {
          this._initKillFlow();
        }
        const kill = this._killFlow?.kill(move.playerID, moveData.victimID);
        if (kill?.shielded) {
          // Only this Impostor learns a shield was there; the victim and the rest never do.
          this._shieldBlocks.set(move.playerID, {
            atMs: this._clock.now(),
            victimID: moveData.victimID,
          });
        }
        this._sendPrivateStateForPlayer(move.playerID);
        this._checkWinConditions();
        break;
      }
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
      case 'ProtectCrewmate': {
        const ghostID = move.playerID;
        this._shields.protect({
          inPlayPhase: this.inPlayPhase(),
          ghostID,
          targetID: moveData.targetID,
          crewmateGhost:
            this._assignedRoles?.[ghostID] === 'Crewmate' &&
            !this.state.alivePlayers.includes(ghostID),
          livingPlayerIDs: this.livingPlayerIDs(),
          ghostLocation: this._host.estimatedLocationOf(ghostID),
          targetLocation: this._host.estimatedLocationOf(moveData.targetID),
          nowMs: this._clock.now(),
        });
        this._sendPrivateStateForPlayer(ghostID);
        break;
      }
      case 'CallMeeting': {
        if (this.state.isMeetingActive) {
          throw new InvalidParametersError('Cannot start a meeting: a meeting is already active');
        }
        if (!this.state.alivePlayers.includes(move.playerID)) {
          throw new InvalidParametersError('Dead players cannot call an emergency meeting');
        }
        if (this._ventByPlayer.has(move.playerID)) {
          throw new InvalidParametersError('Cannot call a meeting while inside a vent');
        }
        const remaining = this._emergencyMeetingsRemaining.get(move.playerID) ?? 0;
        if (remaining <= 0) {
          throw new InvalidParametersError('No emergency meetings remaining');
        }
        // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
        // Only at the button: the client shows it within its reach of the meeting table.
        const callerLocation = this._host.estimatedLocationOf(move.playerID);
        if (!callerLocation) {
          throw new InvalidParametersError(POSITION_UNKNOWN_MESSAGE);
        }
        if (!isWithinEmergencyReach(callerLocation)) {
          throw new InvalidParametersError(EMERGENCY_BUTTON_OUT_OF_RANGE_MESSAGE);
        }
        this._emergencyMeetingsRemaining.set(move.playerID, remaining - 1);
        this._sendPrivateStateForPlayer(move.playerID);
        this._startMeeting(move.playerID);
        break;
      }
      case 'ReportBody': {
        if (this.state.isMeetingActive) {
          throw new InvalidParametersError('Cannot start a meeting: a meeting is already active');
        }
        if (!this.state.alivePlayers.includes(move.playerID)) {
          throw new InvalidParametersError('Dead players cannot report a body');
        }
        if (this._ventByPlayer.has(move.playerID)) {
          throw new InvalidParametersError('Cannot report a body while inside a vent');
        }
        const targetBody = this.state.bodies.find(b => b.playerID === moveData.victimID);
        if (!targetBody) {
          throw new InvalidParametersError('No body found to report');
        }
        const reporterLocation = this._host.estimatedLocationOf(move.playerID);
        if (!reporterLocation) {
          throw new InvalidParametersError('Player position is unknown');
        }
        const dist = Math.hypot(
          reporterLocation.x - targetBody.location.x,
          reporterLocation.y - targetBody.location.y,
        );
        if (!(dist <= REPORT_DISTANCE_PX)) {
          throw new InvalidParametersError('Body is out of report range');
        }
        this._startMeeting(move.playerID);
        break;
      }
      case 'CastVote': {
        if (!this.state.isMeetingActive || !this._meetingManager) {
          throw new InvalidParametersError('Cannot vote: voting is not open');
        }
        try {
          this._meetingManager.castVote(move.playerID, moveData.target);
        } catch (err) {
          throw new InvalidParametersError((err as Error).message);
        }
        const concluded = this._meetingManager.checkAllVoted();
        if (!concluded) {
          this.state = {
            ...this.state,
            hasVoted: this._meetingManager.hasVoted,
          };
        }
        break;
      }
      case 'Sabotage': {
        const playerRole = this._assignedRoles?.[move.playerID];
        if (playerRole !== 'Impostor' || !this.state.alivePlayers.includes(move.playerID)) {
          throw new InvalidParametersError('Only living Impostors can trigger sabotage');
        }
        // Sabotage execution is deferred to Nick's sabotage system (Task 5.D1).
        break;
      }
      case 'EnterVent': {
        this._handleEnterVent(move.playerID, moveData.ventID);
        break;
      }
      case 'TravelVent': {
        this._handleTravelVent(move.playerID, moveData.targetVentID);
        break;
      }
      case 'ExitVent': {
        this._handleExitVent(move.playerID);
        break;
      }
      case 'WatchCameras': {
        this._handleWatchCameras(move.playerID);
        break;
      }
      case 'StopWatchingCameras': {
        this._handleStopWatchingCameras(move.playerID);
        break;
      }
      default:
        throw new InvalidParametersError('Invalid move type');
    }
  }

  private _assertCanVent(playerID: PlayerID): void {
    if (this.state.isMeetingActive) {
      throw new InvalidParametersError('Cannot use vents during a meeting');
    }
    if (
      this._assignedRoles?.[playerID] !== 'Impostor' ||
      !this.state.alivePlayers.includes(playerID)
    ) {
      throw new InvalidParametersError('Only living Impostors can use vents');
    }
  }

  private _sendVentEffect(playerID: PlayerID, ventID: string, action: 'enter' | 'exit'): void {
    const vent = this._ventNetwork.getVent(ventID);
    this._host.sendVentEffect({ playerID, ventID, action }, (viewerID, viewerLocation) => {
      if (
        this.visibilityClassOf(viewerID) !== 'alive' ||
        this._assignedRoles?.[viewerID] === 'Impostor'
      ) {
        return true;
      }
      if (!vent || !viewerLocation) {
        return false;
      }
      return (
        Math.hypot(viewerLocation.x - vent.x, viewerLocation.y - vent.y) <=
        VENT_EFFECT_VIEW_RADIUS_PX
      );
    });
  }

  private _handleEnterVent(playerID: PlayerID, ventID: string): void {
    this._assertCanVent(playerID);
    if (this._ventByPlayer.has(playerID)) {
      throw new InvalidParametersError('Player is already inside a vent');
    }
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    if (this._clock.now() < (this._ventCooldowns.get(playerID) ?? 0)) {
      throw new InvalidParametersError(VENT_ON_COOLDOWN_MESSAGE);
    }
    const vent = this._ventNetwork.getVent(ventID);
    if (!vent) {
      throw new InvalidParametersError(`Unknown vent: ${ventID}`);
    }
    const location = this._host.estimatedLocationOf(playerID);
    if (!location) {
      throw new InvalidParametersError('Player position is unknown');
    }
    if (!this._ventNetwork.isWithinRange(location, ventID)) {
      throw new InvalidParametersError('Vent is out of range');
    }
    this._ventByPlayer.set(playerID, ventID);
    this._host.forceMove(playerID, { x: vent.x, y: vent.y }, 'VENT');
    this._sendVentEffect(playerID, ventID, 'enter');
    this._host.resyncPositions();
    this._sendPrivateStateForPlayer(playerID);
  }

  private _handleTravelVent(playerID: PlayerID, targetVentID: string): void {
    this._assertCanVent(playerID);
    const currentVentID = this._ventByPlayer.get(playerID);
    if (!currentVentID) {
      throw new InvalidParametersError('Player is not inside a vent');
    }
    if (!this._ventNetwork.areConnected(currentVentID, targetVentID)) {
      throw new InvalidParametersError('Target vent is not connected to current vent');
    }
    const targetVent = this._ventNetwork.getVent(targetVentID);
    if (!targetVent) {
      throw new InvalidParametersError(`Unknown vent: ${targetVentID}`);
    }
    this._ventByPlayer.set(playerID, targetVentID);
    this._host.forceMove(playerID, { x: targetVent.x, y: targetVent.y }, 'VENT');
    this._sendPrivateStateForPlayer(playerID);
  }

  private _handleExitVent(playerID: PlayerID): void {
    this._assertCanVent(playerID);
    const currentVentID = this._ventByPlayer.get(playerID);
    if (!currentVentID) {
      throw new InvalidParametersError('Player is not inside a vent');
    }
    const vent = this._ventNetwork.getVent(currentVentID);
    this._ventByPlayer.delete(playerID);
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    this._ventCooldowns.set(playerID, this._clock.now() + VENT_COOLDOWN_SEC * 1000);
    if (vent) {
      this._host.forceMove(playerID, { x: vent.x, y: vent.y }, 'VENT');
    }
    this._host.resyncPositions();
    this._sendVentEffect(playerID, currentVentID, 'exit');
    this._sendPrivateStateForPlayer(playerID);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Starts a player's watch of the security cameras: they may then be sent every player a camera
   * shows, which the vision rule asks `_camerasShow` about. Only in the roaming phase, only from
   * the monitor desk, and never from inside a vent. A ghost may watch too (it sees everyone
   * anyway) but does not make the red lights blink.
   *
   * @param playerID the player who sits down at the monitors
   */
  private _handleWatchCameras(playerID: PlayerID): void {
    if (!this.inPlayPhase()) {
      throw new InvalidParametersError('The cameras can only be watched while the crew roams');
    }
    if (this._ventByPlayer.has(playerID)) {
      throw new InvalidParametersError('Cannot watch the cameras from inside a vent');
    }
    const location = this._host.estimatedLocationOf(playerID);
    if (!location) {
      throw new InvalidParametersError(POSITION_UNKNOWN_MESSAGE);
    }
    if (!isAtMonitor(location)) {
      throw new InvalidParametersError('The security monitors are out of range');
    }
    if (this._cameraWatchers.has(playerID)) {
      return;
    }
    this._cameraWatchers.add(playerID);
    this._syncCameraLight();
    this._host.resyncPositions();
    this._sendPrivateStateForPlayer(playerID);
  }

  /**
   * Ends a player's watch of the cameras. A player who is not watching is ignored, because the
   * browser may send this twice (a meeting also ends the watch).
   *
   * @param playerID the player who puts the monitors away
   */
  private _handleStopWatchingCameras(playerID: PlayerID): void {
    if (!this._cameraWatchers.delete(playerID)) {
      return;
    }
    this._syncCameraLight();
    this._host.resyncPositions();
    this._sendPrivateStateForPlayer(playerID);
  }

  /**
   * Whether the cameras show a viewer a subject standing at a place: the viewer is watching, still
   * near the desk, and the subject is inside a camera's picture. Asked by the vision rule for
   * every position it decides on.
   *
   * @param viewerID the player who would receive the position
   * @param subjectLocation where the subject stands
   * @returns true if the viewer may be sent the subject through the cameras
   */
  private _camerasShow(viewerID: PlayerID, subjectLocation: PlayerLocation): boolean {
    if (!this._cameraWatchers.has(viewerID) || !isOnCamera(subjectLocation)) {
      return false;
    }
    const viewerLocation = this._host.estimatedLocationOf(viewerID);
    return viewerLocation !== undefined && isStillAtMonitor(viewerLocation);
  }

  /**
   * Sets the public `camerasWatched` flag, which makes the red lights on the wall cameras blink:
   * true while a LIVING player watches. A ghost watching leaves the lights off, as in Among Us.
   */
  private _syncCameraLight(): void {
    const lit = Array.from(this._cameraWatchers).some(id => this.state.alivePlayers.includes(id));
    if (lit !== (this.state.camerasWatched ?? false)) {
      this.state = { ...this.state, camerasWatched: lit };
    }
  }

  private _startMeeting(callerID: PlayerID): void {
    if (!this._meetingManager) {
      this._initMeetingManager();
    }
    const ventingPlayers = Array.from(this._ventByPlayer.keys());
    this._ventByPlayer.clear();
    const watchers = Array.from(this._cameraWatchers);
    this._cameraWatchers.clear();
    this._syncCameraLight();
    this.state = {
      ...this.state,
      bodies: [],
    };
    this.state.alivePlayers.forEach((playerID, index) => {
      const seat = DEFAULT_MEETING_SEATS[index % DEFAULT_MEETING_SEATS.length];
      this._host.forceMove(playerID, seat, 'MEETING');
    });
    if (ventingPlayers.length > 0 || watchers.length > 0) {
      this._host.resyncPositions();
      for (const ventingID of new Set([...ventingPlayers, ...watchers])) {
        this._sendPrivateStateForPlayer(ventingID);
      }
    }
    this._host.setMeetingActive(true);
    this._meetingManager?.start(callerID);
    this._syncMeetingState();
  }

  private _syncMeetingState(): void {
    if (this._meetingManager) {
      this.state = {
        ...this.state,
        ...this._meetingManager.toState(),
      };
    }
  }

  private _handleMeetingStateChange(): void {
    if (this.state.status === 'OVER') {
      return;
    }
    if (!this._meetingManager || this._meetingManager.phase === undefined) {
      this._host.setMeetingActive(false);
      const nowMs = this._clock.now();
      const cooldownEnd = nowMs + this.settings.killCooldownSec * 1000;
      for (const impostorID of this.impostorIDs()) {
        if (this.state.alivePlayers.includes(impostorID)) {
          this._killCooldowns.set(impostorID, cooldownEnd);
          this._sendPrivateStateForPlayer(impostorID);
        }
      }
      this.state = {
        ...this.state,
        isMeetingActive: false,
        meetingPhase: undefined,
        meetingCaller: undefined,
        hasVoted: undefined,
        votes: undefined,
        ejectedPlayer: undefined,
        meetingTimerSec: undefined,
      };
      this._checkWinConditions();
    } else {
      this._syncMeetingState();
    }
    this._onStateChange?.(this);
  }

  private _handleMeetingResult(outcome: VoteOutcome): void {
    if (this.state.status === 'OVER') {
      return;
    }
    if (outcome !== 'SKIP' && outcome !== 'TIE') {
      this.markDead(outcome);
      this._host.resyncPositions();
    }
  }

  private _checkWinConditions(): boolean {
    if (this.state.status !== 'IN_PROGRESS') {
      return false;
    }
    const impostors = this.impostorIDs();
    const aliveImpostors = this.state.alivePlayers.filter(id => impostors.has(id));
    const aliveCrewmates = this.state.alivePlayers.filter(id => !impostors.has(id));

    if (aliveImpostors.length === 0) {
      this.endGame('Crewmates', 'ALL_IMPOSTORS_EJECTED');
      return true;
    }
    if (aliveImpostors.length >= aliveCrewmates.length) {
      this.endGame('Impostors', 'CREWMATES_ELIMINATED');
      return true;
    }
    if (this.state.totalTasks > 0 && this.state.tasksCompleted >= this.state.totalTasks) {
      this.endGame('Crewmates', 'TASKS_COMPLETED');
      return true;
    }
    if (this.state.alivePlayers.length < 2) {
      this.endGame();
      return true;
    }
    return false;
  }

  private _sendPrivateStateForPlayer(playerID: PlayerID): void {
    const role = this._assignedRoles?.[playerID] ?? 'Crewmate';
    const teammates =
      role === 'Impostor' ? this._roleAssignment?.getTeammates(playerID) : undefined;
    const tasks = this.tasksForPlayer(playerID);
    const killCooldownEndsAt = role === 'Impostor' ? this._killCooldowns.get(playerID) : undefined;
    const emergencyMeetingsRemaining = this._emergencyMeetingsRemaining.get(playerID);

    const privateState: ImpostorPrivateState = {
      gameID: this.id,
      role,
      impostorTeammates: teammates,
      tasks,
    };
    if (killCooldownEndsAt !== undefined) {
      privateState.killCooldownEndsAt = killCooldownEndsAt;
    }
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    if (role === 'Crewmate') {
      privateState.shieldUsed = this._shields.hasUsed(playerID);
    }
    const blocked = role === 'Impostor' ? this._shieldBlocks.get(playerID) : undefined;
    if (blocked) {
      privateState.shieldBlockedAt = blocked.atMs;
      privateState.shieldBlockedVictim = blocked.victimID;
    }
    if (emergencyMeetingsRemaining !== undefined) {
      privateState.emergencyMeetingsRemaining = emergencyMeetingsRemaining;
    }
    const currentVentID = role === 'Impostor' ? this._ventByPlayer.get(playerID) : undefined;
    if (currentVentID !== undefined) {
      privateState.currentVentID = currentVentID;
    }
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    const ventCooldownEndsAt = role === 'Impostor' ? this._ventCooldowns.get(playerID) : undefined;
    if (ventCooldownEndsAt !== undefined) {
      privateState.ventCooldownEndsAt = ventCooldownEndsAt;
    }
    if (this._cameraWatchers.has(playerID)) {
      privateState.watchingCameras = true;
    }
    this._host.sendPrivateState(playerID, privateState);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Shows a player's visual task to the others (a scan, asteroid shots, garbage leaving Storage),
   * as in the genre. Only during a match, only for a living Crewmate, and only for a visual task
   * that is one of their own (see VisualTasks): an Impostor cannot fake one.
   *
   * @param player the player doing the task
   * @param kind which visual task, as their browser sent it
   * @param station the station, as sent
   * @param ending for a scan, whether it stopped, as sent
   * @throws InvalidParametersError if the match is not running, the player is not a living
   * Crewmate in it, or the effect is not allowed
   */
  public showTaskEffect(player: Player, kind: unknown, station: unknown, ending?: unknown): void {
    if (this.state.status !== 'IN_PROGRESS') {
      throw new InvalidParametersError(GAME_NOT_IN_PROGRESS_MESSAGE);
    }
    if (!this._players.some(eachPlayer => eachPlayer.id === player.id)) {
      throw new InvalidParametersError(PLAYER_NOT_IN_GAME_MESSAGE);
    }
    const crewmate = this._assignedRoles?.[player.id] === 'Crewmate';
    if (!crewmate || !this.state.alivePlayers.includes(player.id)) {
      throw new InvalidParametersError(TASK_EFFECT_NOT_SHOWN_MESSAGE);
    }
    const effect = checkedTaskEffect(
      kind,
      station,
      ending,
      this._taskManager.getPlayerTasks(player.id),
    );
    this._host.sendTaskEffect({ playerID: player.id, ...effect });
  }

  private _initKillFlow(): void {
    const noImpostorVictims: KillCheck = context =>
      context.impostorIDs.has(context.victimID) ? KILL_INVALID_TARGET : undefined;
    this._killFlow = new KillFlow(
      this._host,
      this,
      this._clock,
      this.settings.killCooldownSec,
      new KillValidator([noImpostorVictims]),
      undefined,
      // Read through the session each time: a new match gets new shields.
      { breakIfShielded: (victimID, nowMs) => this._shields.breakIfShielded(victimID, nowMs) },
    );
  }

  private _initMeetingManager(): void {
    this._meetingManager = new MeetingManager(
      this.settings,
      () => this.state.alivePlayers,
      () => this._handleMeetingStateChange(),
      outcome => this._handleMeetingResult(outcome),
    );
  }

  /**
   * Returns the set of PlayerIDs who are currently alive in the match.
   */
  public livingPlayerIDs(): ReadonlySet<PlayerID> {
    return new Set(this.state.alivePlayers);
  }

  /**
   * Returns the set of PlayerIDs assigned the Impostor role for this match.
   */
  public impostorIDs(): ReadonlySet<PlayerID> {
    const set = new Set<PlayerID>();
    if (this._roleAssignment) {
      for (const [id, role] of this._roleAssignment.roles.entries()) {
        if (role === 'Impostor') {
          set.add(id);
        }
      }
    }
    return set;
  }

  /**
   * Returns the set of PlayerIDs currently hidden inside a vent (DS-5).
   */
  public ventingPlayerIDs(): ReadonlySet<PlayerID> {
    return new Set(this._ventByPlayer.keys());
  }

  /**
   * Checks whether the match is actively in the roaming play phase (not in meeting or over).
   *
   * @returns True if IN_PROGRESS and no meeting is active
   */
  public inPlayPhase(): boolean {
    return this.state.status === 'IN_PROGRESS' && !this.state.isMeetingActive;
  }

  /**
   * Returns the timestamp (epoch ms) when the player's kill cooldown expires.
   *
   * @param playerID The player whose cooldown to look up
   * @returns Cooldown expiration epoch ms, or undefined if none
   */
  public killCooldownEndsAtOf(playerID: PlayerID): number | undefined {
    return this._killCooldowns.get(playerID);
  }

  /**
   * Returns how many emergency meetings the player has left to call.
   *
   * @param playerID The player to look up
   * @returns Remaining emergency meetings count, or undefined
   */
  public emergencyMeetingsRemainingOf(playerID: PlayerID): number | undefined {
    return this._emergencyMeetingsRemaining.get(playerID);
  }

  /**
   * Marks a player as dead (ghost), moving them from alivePlayers to deadPlayers.
   *
   * @param playerID The PlayerID of the player who died
   */
  public markDead(playerID: PlayerID): void {
    this._ghostIDs.add(playerID);
    this.state = {
      ...this.state,
      alivePlayers: this.state.alivePlayers.filter(id => id !== playerID),
      deadPlayers: [...this.state.deadPlayers.filter(id => id !== playerID), playerID],
    };
    // A victim at the monitors is cut off, and the lights go out if they were the last watcher
    if (this._cameraWatchers.delete(playerID)) {
      this._syncCameraLight();
    }
  }

  /**
   * Spawns a discovered dead body in the game state.
   *
   * @param body The dead body with location and victim ID
   */
  public addBody(body: KillBody): void {
    this.state = {
      ...this.state,
      bodies: [...this.state.bodies, body],
    };
  }

  /**
   * Sets or resets the kill cooldown expiration timestamp for an Impostor.
   *
   * @param playerID The Impostor's PlayerID
   * @param endsAtMs Cooldown expiration in epoch milliseconds
   */
  public setKillCooldownEndsAt(playerID: PlayerID, endsAtMs: number): void {
    this._killCooldowns.set(playerID, endsAtMs);
  }

  /**
   * Determines the visibility classification for a player (ghost, alive, spectator, outsider).
   *
   * @param playerID The PlayerID to classify
   * @returns Visibility classification
   */
  public visibilityClassOf(playerID: PlayerID): VisibilityClass {
    if (this._ghostIDs.has(playerID)) {
      return 'ghost';
    }
    if (this.state.alivePlayers.includes(playerID)) {
      return 'alive';
    }
    if (this._players.some(p => p.id === playerID)) {
      return 'spectator';
    }
    return 'outsider';
  }
}
