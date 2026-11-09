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
  ImpostorPrivateState,
  ImpostorRole,
  ImpostorTask,
  ImpostorTeam,
  ImpostorWinReason,
  PlayerID,
  PlayerLocation,
} from '../../types/CoveyTownSocket';
import Clock, { systemClock } from '../impostor/Clock';
import KillFlow, { KillBody, KillRoster } from '../impostor/kills/KillFlow';
import KillValidator, { KILL_INVALID_TARGET, KillCheck } from '../impostor/kills/KillValidator';
import MeetingManager from '../impostor/MeetingManager';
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
} from '../impostor/visibility/SessionVisibilityPolicy';
import { VoteOutcome } from '../impostor/VoteTally';
import Game from './Game';

export const MIN_IMPOSTOR_PLAYERS = defaultSessionSettings.minPlayers;
export const MAX_IMPOSTOR_PLAYERS = defaultSessionSettings.maxPlayers;
export const TASKS_PER_PLAYER = defaultSessionSettings.tasksPerCrewmate;

/** Default pool of tasks assigned to players */
export const DEFAULT_TASK_POOL: ReadonlyArray<string> = [
  'Unlock Manifolds',
  'Wiring: Cafeteria',
  'Wiring: Electrical',
  'Wiring: Navigation',
  'Swipe Card',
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
  estimatedLocationOf() {
    return undefined;
  },
  isInMatch() {
    return false;
  },
  setPlayersInMatch() {},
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

  private readonly _playerTasks = new Map<PlayerID, ImpostorTask[]>();

  private _roleAssignment?: RoleAssignment;

  private _assignedRoles?: Record<PlayerID, ImpostorRole>;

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

  public setSessionHost(host: SessionHost): void {
    this._host = host;
    if (this._killFlow) {
      this._initKillFlow();
    }
  }

  public setOnStateChange(callback?: (game: ImpostorGame) => void): void {
    this._onStateChange = callback;
  }

  public get host(): PlayerID | undefined {
    return this._players[0]?.id;
  }

  public get settings(): SessionSettings {
    return (this.state.settings as SessionSettings) ?? defaultSessionSettings;
  }

  public get roleAssignment(): RoleAssignment | undefined {
    return this._roleAssignment;
  }

  public get assignedRoles(): Record<PlayerID, ImpostorRole> | undefined {
    return this._assignedRoles;
  }

  public get killFlow(): KillFlow | undefined {
    return this._killFlow;
  }

  public get meetingManager(): MeetingManager | undefined {
    return this._meetingManager;
  }

  public get players(): ReadonlyArray<Player> {
    return this._players;
  }

  public isHost(player: Player): boolean {
    return this.host === player.id;
  }

  public tasksForPlayer(playerID: PlayerID): ReadonlyArray<ImpostorTask> {
    return this._playerTasks.get(playerID) ?? [];
  }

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

    if (this.state.status === 'IN_PROGRESS') {
      const alivePlayers = this.state.alivePlayers.filter(id => id !== player.id);
      const deadPlayers = this.state.deadPlayers.filter(id => id !== player.id);
      const leavingPlayerRole = this._assignedRoles?.[player.id];
      let newTotalTasks = this.state.totalTasks;
      if (leavingPlayerRole === 'Crewmate') {
        newTotalTasks = Math.max(0, this.state.totalTasks - this.settings.tasksPerCrewmate);
      }
      this.state = {
        ...this.state,
        alivePlayers,
        deadPlayers,
        totalTasks: newTotalTasks,
      };

      if (this._assignedRoles) {
        const impostors = this.impostorIDs();
        const aliveImpostors = alivePlayers.filter(id => impostors.has(id));
        const aliveCrewmates = alivePlayers.filter(id => !impostors.has(id));
        if (aliveImpostors.length === 0) {
          this.endGame('Crewmates', 'OPPONENT_DISCONNECTED');
        } else if (aliveCrewmates.length === 0) {
          this.endGame('Impostors', 'CREWMATES_ELIMINATED');
        } else if (newTotalTasks > 0 && this.state.tasksCompleted >= newTotalTasks) {
          this.endGame('Crewmates', 'TASKS_COMPLETED');
        } else if (alivePlayers.length < 2) {
          this.endGame();
        }
      } else if (alivePlayers.length < 2) {
        this.endGame();
      }
    }
  }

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

    const crewmateCount = Array.from(assignment.roles.values()).filter(
      r => r === 'Crewmate',
    ).length;

    this._ghostIDs.clear();
    this._killCooldowns.clear();
    this._emergencyMeetingsRemaining.clear();
    this._playerTasks.clear();

    const nowMs = this._clock.now();
    const initialKillCooldownEndsAt = nowMs + this.settings.killCooldownSec * 1000;

    for (const p of this._players) {
      this._emergencyMeetingsRemaining.set(p.id, this.settings.emergencyMeetingsPerPlayer);
      const role = finalRoles[p.id] ?? 'Crewmate';
      if (role === 'Impostor') {
        this._killCooldowns.set(p.id, initialKillCooldownEndsAt);
      }
      const tasks: ImpostorTask[] = [];
      for (let i = 0; i < this.settings.tasksPerCrewmate; i++) {
        const taskName = DEFAULT_TASK_POOL[i % DEFAULT_TASK_POOL.length];
        tasks.push({
          taskID: `${role === 'Impostor' ? 'fake-task' : 'task'}-${p.id}-${i + 1}`,
          name: taskName,
          completed: false,
        });
      }
      this._playerTasks.set(p.id, tasks);
    }

    this._initKillFlow();
    this._initMeetingManager();

    this.state = {
      ...this.state,
      status: 'IN_PROGRESS',
      alivePlayers: this._players.map(p => p.id),
      deadPlayers: [],
      bodies: [],
      tasksCompleted: 0,
      totalTasks: crewmateCount * this.settings.tasksPerCrewmate,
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

    this._host.setPlayersInMatch(this._players.map(p => p.id));
    this._visibilityPolicy = new SessionVisibilityPolicy(this);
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
    this._meetingManager?.dispose();
    this._host.setVisibilityPolicy(undefined);
    this._host.setMeetingActive(false);
    this._host.setPlayersInMatch([]);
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
        const playerRole = this._assignedRoles?.[move.playerID];
        const tasks = this._playerTasks.get(move.playerID);
        if (tasks) {
          const task = tasks.find(t => t.taskID === moveData.taskID);
          if (task) {
            task.completed = true;
          }
        }
        if (playerRole === 'Crewmate' || !this._assignedRoles) {
          const newTasksCompleted = this.state.tasksCompleted + 1;
          this.state = {
            ...this.state,
            tasksCompleted: newTasksCompleted,
          };
          this._sendPrivateStateForPlayer(move.playerID);
          if (this.state.totalTasks > 0 && newTasksCompleted >= this.state.totalTasks) {
            this.endGame('Crewmates', 'TASKS_COMPLETED');
          }
        } else {
          this._sendPrivateStateForPlayer(move.playerID);
        }
        break;
      }
      case 'KillPlayer': {
        if (!this._killFlow) {
          this._initKillFlow();
        }
        this._killFlow?.kill(move.playerID, moveData.victimID);
        this._sendPrivateStateForPlayer(move.playerID);
        this._checkWinConditions();
        break;
      }
      case 'CallMeeting': {
        if (this.state.isMeetingActive) {
          throw new InvalidParametersError('Cannot start a meeting: a meeting is already active');
        }
        if (!this.state.alivePlayers.includes(move.playerID)) {
          throw new InvalidParametersError('Dead players cannot call an emergency meeting');
        }
        const remaining = this._emergencyMeetingsRemaining.get(move.playerID) ?? 0;
        if (remaining <= 0) {
          throw new InvalidParametersError('No emergency meetings remaining');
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
        const bodyExists = this.state.bodies.some(b => b.playerID === moveData.victimID);
        if (!bodyExists) {
          throw new InvalidParametersError('No body found to report');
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
        break;
      }
      default:
        throw new InvalidParametersError('Invalid move type');
    }
  }

  private _startMeeting(callerID: PlayerID): void {
    if (!this._meetingManager) {
      this._initMeetingManager();
    }
    this.state = {
      ...this.state,
      bodies: [],
    };
    this.state.alivePlayers.forEach((playerID, index) => {
      const seat = DEFAULT_MEETING_SEATS[index % DEFAULT_MEETING_SEATS.length];
      this._host.forceMove(playerID, seat, 'MEETING');
    });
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
    const tasks = this._playerTasks.get(playerID) ?? [];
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
    if (emergencyMeetingsRemaining !== undefined) {
      privateState.emergencyMeetingsRemaining = emergencyMeetingsRemaining;
    }
    this._host.sendPrivateState(playerID, privateState);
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

  public livingPlayerIDs(): ReadonlySet<PlayerID> {
    return new Set(this.state.alivePlayers);
  }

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

  public inPlayPhase(): boolean {
    return this.state.status === 'IN_PROGRESS' && !this.state.isMeetingActive;
  }

  public killCooldownEndsAtOf(playerID: PlayerID): number | undefined {
    return this._killCooldowns.get(playerID);
  }

  public emergencyMeetingsRemainingOf(playerID: PlayerID): number | undefined {
    return this._emergencyMeetingsRemaining.get(playerID);
  }

  public markDead(playerID: PlayerID): void {
    this._ghostIDs.add(playerID);
    this.state = {
      ...this.state,
      alivePlayers: this.state.alivePlayers.filter(id => id !== playerID),
      deadPlayers: [...this.state.deadPlayers.filter(id => id !== playerID), playerID],
    };
  }

  public addBody(body: KillBody): void {
    this.state = {
      ...this.state,
      bodies: [...this.state.bodies, body],
    };
  }

  public setKillCooldownEndsAt(playerID: PlayerID, endsAtMs: number): void {
    this._killCooldowns.set(playerID, endsAtMs);
  }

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
