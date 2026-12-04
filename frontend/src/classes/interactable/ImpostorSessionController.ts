import _ from 'lodash';
import { useEffect, useState } from 'react';
import {
  GameArea,
  GameStatus,
  ImpostorGameSettings,
  ImpostorGameState,
  ImpostorMeetingPhase,
  ImpostorPlayerProfile,
  ImpostorVisualTask,
  ImpostorPrivateState,
  ImpostorRole,
  ImpostorTask,
  ImpostorTeam,
  ImpostorVote,
  ImpostorWinReason,
  InteractableID,
  PlayerID,
  PlayerLocation,
} from '../../types/CoveyTownSocket';
import PlayerController from '../PlayerController';
import TownController from '../TownController';
import GameAreaController, {
  GameEventTypes,
  NO_GAME_IN_PROGRESS_ERROR,
  NO_GAME_STARTABLE,
  PLAYER_NOT_IN_GAME_ERROR,
} from './GameAreaController';

export const defaultImpostorSettings: Readonly<ImpostorGameSettings> = Object.freeze({
  killCooldownSec: 20,
  sabotageCooldownSec: 30,
  discussionDurationSec: 15,
  votingDurationSec: 30,
  resultsDurationSec: 5,
  emergencyMeetingsPerPlayer: 1,
  tasksPerCrewmate: 4,
});

/**
 * Event types emitted by ImpostorSessionController.
 */
export type ImpostorEvents = GameEventTypes & {
  settingsChange: (settings: ImpostorGameSettings) => void;
  profilesChanged: (profiles: Readonly<Record<PlayerID, ImpostorPlayerProfile>>) => void;
  openSettings: () => void;
  closeSettings: () => void;
  phaseChanged: (phase: ImpostorMeetingPhase | undefined) => void;
  roleChanged: (role: ImpostorRole | undefined) => void;
  alivePlayersChanged: (alive: PlayerController[]) => void;
  deadPlayersChanged: (dead: PlayerController[]) => void;
  taskProgressChanged: (completed: number, total: number) => void;
  tasksChanged: (tasks: ReadonlyArray<ImpostorTask>) => void;
  privateStateChanged: (privateState: ImpostorPrivateState) => void;
  meetingCallerChanged: (caller: PlayerController | undefined) => void;
  hasVotedChanged: (voters: PlayerController[]) => void;
  ejectedPlayerChanged: (ejected: PlayerController | 'SKIP' | 'TIE' | undefined) => void;
  cooldownsChanged: () => void;
  bodiesChanged: (bodies: ReadonlyArray<{ playerID: PlayerID; location: PlayerLocation }>) => void;
};

/**
 * Controller responsible for managing the state of an Impostor game session,
 * diffing public and private state updates, and dispatching commands to the server.
 */
export default class ImpostorSessionController extends GameAreaController<
  ImpostorGameState,
  ImpostorEvents
> {
  protected _privateState?: ImpostorPrivateState;

  private readonly _syntheticPlayers = new Map<PlayerID, PlayerController>();

  /**
   * Listener callback for private state updates from TownController.
   */
  private _onPrivateUpdate = (privateState: ImpostorPrivateState): void => {
    if (
      this.status === 'IN_PROGRESS' &&
      this._instanceID &&
      this._model.game?.id &&
      this._instanceID === this._model.game.id &&
      privateState.gameID !== this._instanceID
    ) {
      return;
    }
    this._instanceID = privateState.gameID;
    const oldRole = this._privateState?.role;
    const oldTasks = this._privateState?.tasks;
    const oldKill = this._privateState?.killCooldownEndsAt;
    const oldSabotage = this._privateState?.sabotageCooldownEndsAt;

    this._privateState = privateState;

    if (oldRole !== privateState.role) {
      this.emit('roleChanged', privateState.role);
    }
    if (!_.isEqual(oldTasks, privateState.tasks)) {
      this.emit('tasksChanged', privateState.tasks);
    }
    if (
      oldKill !== privateState.killCooldownEndsAt ||
      oldSabotage !== privateState.sabotageCooldownEndsAt
    ) {
      this.emit('cooldownsChanged');
    }
    this.emit('privateStateChanged', privateState);
  };

  /**
   * Constructs a new ImpostorSessionController.
   *
   * @param id Interactable ID of the game area
   * @param gameArea Initial model of the game area
   * @param townController TownController managing the town connection
   */
  constructor(
    id: InteractableID,
    gameArea: GameArea<ImpostorGameState>,
    townController: TownController,
  ) {
    super(id, gameArea, townController);
    this._instanceID = gameArea.game?.id;
    this._townController.addListener('impostorPrivateUpdate', this._onPrivateUpdate);
  }

  /**
   * Cleans up event listeners on TownController.
   *
   * Note: Interactable controllers live for the lifetime of the TownController session,
   * so this method is primarily intended for explicit teardown, lifecycle symmetry,
   * and unit test isolation.
   */
  public destroy(): void {
    this._townController.removeListener('impostorPrivateUpdate', this._onPrivateUpdate);
  }

  /**
   * The unique instance ID of the active game, or undefined if no game exists.
   */
  get instanceID(): string | undefined {
    return this._instanceID ?? this._model.game?.id;
  }

  /**
   * Configurable session settings (cooldowns, task counts, durations).
   */
  get settings(): ImpostorGameSettings {
    return this._model.game?.state.settings ?? defaultImpostorSettings;
  }

  /**
   * Current meeting phase, or undefined if no meeting is in progress.
   */
  get meetingPhase(): ImpostorMeetingPhase | undefined {
    return this._model.game?.state.meetingPhase;
  }

  /**
   * Whether an emergency meeting or dead body discussion is currently active.
   */
  get isMeetingActive(): boolean {
    return this._model.game?.state.isMeetingActive ?? false;
  }

  /**
   * Helper that resolves a PlayerController by ID, falling back to a cached synthetic controller
   * using the stored playerNames map for eliminated ghosts who are hidden from living players.
   */
  private _playerFor(playerID: PlayerID): PlayerController | undefined {
    const existing = this._townController.players.find(p => p.id === playerID);
    if (existing) {
      return existing;
    }
    const cached = this._syntheticPlayers.get(playerID);
    if (cached) {
      return cached;
    }
    const name = this.playerNames?.[playerID];
    if (name) {
      const synthetic = new PlayerController(playerID, name, {
        x: 0,
        y: 0,
        moving: false,
        rotation: 'front',
      });
      this._syntheticPlayers.set(playerID, synthetic);
      return synthetic;
    }
    return undefined;
  }

  /**
   * All players in the match, including eliminated ghosts hidden by visibility policy.
   */
  override get players(): PlayerController[] {
    const gamePlayerIDs = this._model.game?.players;
    if (gamePlayerIDs && gamePlayerIDs.length > 0) {
      return gamePlayerIDs
        .map(id => this._playerFor(id))
        .filter((p): p is PlayerController => p !== undefined);
    }
    return super.players;
  }

  /**
   * Seconds left in the current meeting phase, as sent by the server when the phase began.
   */
  get meetingTimerSec(): number | undefined {
    return this._model.game?.state.meetingTimerSec;
  }

  /**
   * Player who called the current meeting or reported a dead body.
   */
  get meetingCaller(): PlayerController | undefined {
    const callerID = this._model.game?.state.meetingCaller;
    if (!callerID) {
      return undefined;
    }
    return (
      this._playerFor(callerID) ??
      new PlayerController(callerID, this.playerNames?.[callerID] ?? callerID, {
        x: 0,
        y: 0,
        moving: false,
        rotation: 'front',
      })
    );
  }

  /**
   * Number of emergency meetings this player may still call.
   */
  get emergencyMeetingsRemaining(): number {
    return (
      this._privateState?.emergencyMeetingsRemaining ?? this.settings.emergencyMeetingsPerPlayer
    );
  }

  /**
   * Secret role assigned to the local player, or undefined if not assigned yet.
   */
  get myRole(): ImpostorRole | undefined {
    return this._privateState?.role;
  }

  /**
   * Private state sent only to this client.
   */
  get privateState(): ImpostorPrivateState | undefined {
    return this._privateState;
  }

  /**
   * Task list assigned to the local player.
   */
  get tasks(): ReadonlyArray<ImpostorTask> {
    return this._privateState?.tasks ?? [];
  }

  /**
   * Fellow impostors known to this player (only populated if local player is an impostor).
   */
  get impostorTeammates(): PlayerController[] {
    const teammateIDs = this._privateState?.impostorTeammates;
    if (!teammateIDs) {
      return [];
    }
    return teammateIDs
      .map(id => this._townController.players.find(p => p.id === id))
      .filter((p): p is PlayerController => p !== undefined);
  }

  /**
   * Timestamp (ms) when the kill cooldown expires for this player, if impostor.
   */
  get killCooldownEndsAt(): number | undefined {
    return this._privateState?.killCooldownEndsAt;
  }

  /**
   * Timestamp (ms) when the sabotage cooldown expires for this player, if impostor.
   */
  get sabotageCooldownEndsAt(): number | undefined {
    return this._privateState?.sabotageCooldownEndsAt;
  }

  /**
   * List of players currently alive in the game session.
   */
  get alivePlayers(): PlayerController[] {
    const ids = this._model.game?.state.alivePlayers;
    if (!ids) {
      return [];
    }
    const players = ids.map(id => this._playerFor(id));
    return players.filter((p): p is PlayerController => p !== undefined);
  }

  /**
   * List of players who have died and are now ghosts.
   */
  get deadPlayers(): PlayerController[] {
    const ids = this._model.game?.state.deadPlayers;
    if (!ids) {
      return [];
    }
    const players = ids.map(id => this._playerFor(id));
    return players.filter((p): p is PlayerController => p !== undefined);
  }

  /**
   * Total number of tasks completed across all crewmates.
   */
  get tasksCompleted(): number {
    return this._model.game?.state.tasksCompleted ?? 0;
  }

  /**
   * Total number of tasks required for crewmate task victory.
   */
  get totalTasks(): number {
    return this._model.game?.state.totalTasks ?? 0;
  }

  /**
   * Players who have cast their vote during the current meeting.
   */
  get hasVoted(): PlayerController[] {
    const ids = this._model.game?.state.hasVoted;
    if (!ids) {
      return [];
    }
    const players = ids.map(id => this._playerFor(id));
    return players.filter((p): p is PlayerController => p !== undefined);
  }

  /**
   * Discovered bodies of dead players currently lying on the ship floor.
   */
  get bodies(): ReadonlyArray<{ playerID: PlayerID; location: PlayerLocation }> {
    return this._model.game?.state.bodies ?? [];
  }

  /**
   * Recorded votes revealed when meetingPhase === 'RESULTS'.
   */
  get votes(): ReadonlyArray<ImpostorVote> | undefined {
    return this._model.game?.state.votes;
  }

  /**
   * Ejected player from the last meeting, or 'SKIP', 'TIE', or undefined.
   */
  get ejectedPlayer(): PlayerController | 'SKIP' | 'TIE' | undefined {
    const ejected = this._model.game?.state.ejectedPlayer;
    if (ejected === undefined || ejected === 'SKIP' || ejected === 'TIE') {
      return ejected;
    }
    const resolved = this._playerFor(ejected);
    if (resolved) {
      return resolved;
    }
    const cached = this._syntheticPlayers.get(ejected);
    if (cached) {
      return cached;
    }
    const fallback = new PlayerController(ejected, this.playerNames?.[ejected] ?? ejected, {
      x: 0,
      y: 0,
      moving: false,
      rotation: 'front',
    });
    this._syntheticPlayers.set(ejected, fallback);
    return fallback;
  }

  /**
   * Winning team if the game has ended.
   */
  get winner(): ImpostorTeam | undefined {
    return this._model.game?.state.winner;
  }

  /**
   * Win reason explaining how the game concluded, if status === 'OVER'.
   */
  get winReason(): ImpostorWinReason | undefined {
    return this._model.game?.state.winReason;
  }

  /**
   * Revealed roles of all participating players when the game concludes.
   */
  get finalRoles(): Readonly<Record<PlayerID, ImpostorRole>> | undefined {
    return this._model.game?.state.finalRoles;
  }

  /**
   * Usernames of all players in the match keyed by PlayerID.
   */
  get playerNames(): Readonly<Record<PlayerID, string>> | undefined {
    return this._model.game?.state.playerNames;
  }

  /**
   * What each player chose to be shown as (display name, suit colour), keyed by PlayerID.
   * Empty for players who chose nothing.
   */
  get profiles(): Readonly<Record<PlayerID, ImpostorPlayerProfile>> {
    return this._model.game?.state.profiles ?? {};
  }

  /**
   * PlayerIDs of players who are still alive.
   */
  get alivePlayerIDs(): ReadonlyArray<PlayerID> {
    return this._model.game?.state.alivePlayers ?? [];
  }

  /**
   * Status of the game.
   */
  get status(): GameStatus {
    return this._model.game?.state.status ?? 'WAITING_FOR_PLAYERS';
  }

  /**
   * True if the game is in the post-match concluding decision phase.
   */
  get isConcluding(): boolean {
    return this._model.game?.state.isConcluding ?? false;
  }

  /**
   * True if the local player has joined the game.
   */
  get isPlayer(): boolean {
    return this._model.game?.players.includes(this._townController.ourPlayer.id) ?? false;
  }

  /**
   * The player who created or currently hosts the lobby (the first player to join).
   */
  get host(): PlayerController | undefined {
    return this._players[0];
  }

  /**
   * True if the local player is currently the lobby host.
   */
  get isHost(): boolean {
    return this.host?.id === this._townController.ourPlayer.id;
  }

  /**
   * Minimum players required to start an Impostor game (4).
   */
  get minPlayers(): number {
    return 4;
  }

  /**
   * Maximum players supported in an Impostor game lobby (10).
   */
  get maxPlayers(): number {
    return 10;
  }

  /**
   * True if the lobby has reached maximum player capacity (10).
   */
  get isLobbyFull(): boolean {
    return this._players.length >= 10;
  }

  /**
   * True if the local player is the host and the lobby is ready to start (>= 4 players).
   */
  get canStart(): boolean {
    return this.isHost && this.status === 'WAITING_TO_START' && this._players.length >= 4;
  }

  /**
   * True if the local player is currently alive in the game.
   */
  get isAlive(): boolean {
    return (
      this._model.game?.state.alivePlayers.includes(this._townController.ourPlayer.id) ?? false
    );
  }

  /**
   * True if the local player is currently dead (a ghost).
   */
  get isGhost(): boolean {
    return this._model.game?.state.deadPlayers.includes(this._townController.ourPlayer.id) ?? false;
  }

  /**
   * Returns true if no players are in the game and no occupants in the area.
   */
  public isEmpty(): boolean {
    return (
      this.occupants.length === 0 && (!this._model.game || this._model.game.players.length === 0)
    );
  }

  /**
   * Returns true if the game is active (not waiting for players and not empty).
   */
  public isActive(): boolean {
    return !this.isEmpty() && this.status !== 'WAITING_FOR_PLAYERS';
  }

  /**
   * Updates internal state from a new model, diffing fields to emit events only on change.
   *
   * @param newModel Updated GameArea model from the server
   */
  protected _updateFrom(newModel: GameArea<ImpostorGameState>): void {
    const oldState = this._model.game?.state;
    super._updateFrom(newModel);
    const newState = newModel.game?.state;

    if (!newState) {
      this._syntheticPlayers.clear();
      if (oldState) {
        this.emit('phaseChanged', undefined);
        this.emit('alivePlayersChanged', []);
        this.emit('deadPlayersChanged', []);
        this.emit('taskProgressChanged', 0, 0);
        this.emit('meetingCallerChanged', undefined);
        this.emit('hasVotedChanged', []);
        this.emit('ejectedPlayerChanged', undefined);
        this.emit('bodiesChanged', []);
      }
      return;
    }

    if (oldState?.meetingPhase !== newState.meetingPhase) {
      this.emit('phaseChanged', newState.meetingPhase);
    }
    if (!_.isEqual(oldState?.alivePlayers, newState.alivePlayers)) {
      this.emit('alivePlayersChanged', this.alivePlayers);
    }
    if (!_.isEqual(oldState?.deadPlayers, newState.deadPlayers)) {
      this.emit('deadPlayersChanged', this.deadPlayers);
    }
    if (
      oldState?.tasksCompleted !== newState.tasksCompleted ||
      oldState?.totalTasks !== newState.totalTasks
    ) {
      this.emit('taskProgressChanged', newState.tasksCompleted, newState.totalTasks);
    }
    if (oldState?.meetingCaller !== newState.meetingCaller) {
      this.emit('meetingCallerChanged', this.meetingCaller);
    }
    if (!_.isEqual(oldState?.hasVoted, newState.hasVoted)) {
      this.emit('hasVotedChanged', this.hasVoted);
    }
    if (!_.isEqual(oldState?.ejectedPlayer, newState.ejectedPlayer)) {
      this.emit('ejectedPlayerChanged', this.ejectedPlayer);
    }
    if (!_.isEqual(oldState?.bodies, newState.bodies)) {
      this.emit('bodiesChanged', this.bodies);
    }
    if (!_.isEqual(oldState?.settings, newState.settings)) {
      this.emit('settingsChange', this.settings);
    }
    if (!_.isEqual(oldState?.profiles, newState.profiles)) {
      this.emit('profilesChanged', this.profiles);
    }
    if (newState.status === 'WAITING_FOR_PLAYERS') {
      this._privateState = undefined;
      this._syntheticPlayers.clear();
    }
  }

  public override async joinGame(): Promise<void> {
    this._privateState = undefined;
    this._syntheticPlayers.clear();
    await super.joinGame();
  }

  public override async leaveGame(): Promise<void> {
    this._privateState = undefined;
    this._syntheticPlayers.clear();
    await super.leaveGame();
  }

  /**
   * Sends a request to start the game.
   *
   * @throws NO_GAME_STARTABLE if game is not in WAITING_TO_START status
   */
  public async startGame(): Promise<void> {
    const instanceID = this._instanceID;
    if (!instanceID || this._model.game?.state.status !== 'WAITING_TO_START') {
      throw new Error(NO_GAME_STARTABLE);
    }
    await this._townController.sendInteractableCommand(this.id, {
      gameID: instanceID,
      type: 'StartGame',
    });
  }

  /**
   * Updates session settings in the lobby before a match starts.
   *
   * @param settings Partial settings to update
   */
  public async updateSettings(settings: Partial<ImpostorGameSettings>): Promise<void> {
    const instanceID = this._instanceID;
    if (!instanceID) {
      throw new Error(NO_GAME_IN_PROGRESS_ERROR);
    }
    await this._townController.sendInteractableCommand(this.id, {
      type: 'UpdateSettings',
      gameID: instanceID,
      settings,
    });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Sets this player's own profile (display name and suit colour) for everyone to see. The
   * server only allows it in the lobby and has the last word on the name and the colour.
   *
   * @param profile the whole profile; an empty one clears it
   */
  public async setProfile(profile: ImpostorPlayerProfile): Promise<void> {
    const instanceID = this._instanceID;
    if (!instanceID) {
      throw new Error(NO_GAME_IN_PROGRESS_ERROR);
    }
    await this._townController.sendInteractableCommand(this.id, {
      type: 'SetProfile',
      gameID: instanceID,
      profile,
    });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Asks the server to show this player's visual task to the others (a scan, asteroid shots,
   * garbage leaving Storage). The server shows it only for a living Crewmate's own task.
   *
   * @param kind which visual task
   * @param station the station it plays at
   * @param ending for a scan, true once it has stopped
   */
  public async showTaskEffect(
    kind: ImpostorVisualTask,
    station: string,
    ending?: boolean,
  ): Promise<void> {
    const instanceID = this._instanceID;
    if (!instanceID) {
      throw new Error(NO_GAME_IN_PROGRESS_ERROR);
    }
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ShowTaskEffect',
      gameID: instanceID,
      kind,
      station,
      ending,
    });
  }

  /**
   * Asserts that a game is currently in progress and the local player is a participant.
   */
  private _checkGameInProgressAndPlayer(): GameArea<ImpostorGameState> {
    const instanceID = this._instanceID;
    if (!instanceID || this.status !== 'IN_PROGRESS') {
      throw new Error(NO_GAME_IN_PROGRESS_ERROR);
    }
    if (!this.isPlayer) {
      throw new Error(PLAYER_NOT_IN_GAME_ERROR);
    }
    return this._model;
  }

  /**
   * Initiates an emergency meeting.
   */
  public async callMeeting(): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'CallMeeting',
      },
    });
  }

  /**
   * Reports a discovered dead body, calling an emergency meeting.
   *
   * @param victimID PlayerID of the discovered dead player
   */
  public async reportBody(victimID: PlayerID): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'ReportBody',
        victimID,
      },
    });
  }

  /**
   * Casts a vote during the voting phase of an emergency meeting.
   *
   * @param target PlayerID of the player voted for, or 'SKIP' to skip voting
   */
  public async castVote(target: PlayerID | 'SKIP'): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'CastVote',
        target,
      },
    });
  }

  /**
   * Marks a task as completed.
   *
   * @param taskID ID of the completed task
   */
  public async completeTask(taskID: string): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'CompleteTask',
        taskID,
      },
    });
  }

  /**
   * Kills an alive player (Impostor only).
   *
   * @param victimID PlayerID of the victim to kill
   */
  public async killPlayer(victimID: PlayerID): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'KillPlayer',
        victimID,
      },
    });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Shields a living player near this Crewmate ghost for a moment (the ghost shield, once per
   * match). The server checks everything: that this player is a Crewmate ghost, the reach, and
   * that the shield is unused.
   *
   * @param targetID the living player to shield
   */
  public async protectCrewmate(targetID: PlayerID): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'ProtectCrewmate',
        targetID,
      },
    });
  }

  /** Whether this Crewmate has used their one ghost shield. */
  get shieldUsed(): boolean {
    return this._privateState?.shieldUsed ?? false;
  }

  /** When this Impostor's last kill was stopped by a ghost shield (epoch ms), if it ever was. */
  get shieldBlockedAt(): number | undefined {
    return this._privateState?.shieldBlockedAt;
  }

  /** Who that stopped kill was aimed at. */
  get shieldBlockedVictim(): PlayerID | undefined {
    return this._privateState?.shieldBlockedVictim;
  }

  /**
   * ID of the vent this player is currently inside, if any (Impostor only).
   */
  get currentVentID(): string | undefined {
    return this._privateState?.currentVentID;
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Whether a living player is watching the security cameras now, which makes the red lights on
   * the wall cameras blink for everyone. It never says who is watching.
   */
  get camerasWatched(): boolean {
    return this._model.game?.state.camerasWatched ?? false;
  }

  /**
   * Whether this player is watching the security cameras now (the server confirmed it).
   */
  get isWatchingCameras(): boolean {
    return this._privateState?.watchingCameras ?? false;
  }

  /**
   * Triggers a sabotage event (Impostor only).
   *
   * @param sabotageType Type of sabotage to trigger
   */
  public async sabotage(sabotageType: string): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'Sabotage',
        sabotageType,
      },
    });
  }

  /**
   * Enters a nearby vent (living Impostor only).
   *
   * @param ventID ID of the vent to enter
   */
  public async enterVent(ventID: string): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'EnterVent',
        ventID,
      },
    });
  }

  /**
   * Travels from the current vent to a connected destination vent (Impostor only).
   *
   * @param targetVentID ID of the connected destination vent
   */
  public async travelVent(targetVentID: string): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'TravelVent',
        targetVentID,
      },
    });
  }

  /**
   * Exits the vent this Impostor is currently inside.
   */
  public async exitVent(): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'ExitVent',
      },
    });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Sits down at the Security monitors to watch the four wall cameras. The server only allows it
   * at the monitor desk while the crew roams.
   */
  public async watchCameras(): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'WatchCameras',
      },
    });
  }

  /**
   * Puts the monitors away. Safe to send when not watching.
   */
  public async stopWatchingCameras(): Promise<void> {
    this._checkGameInProgressAndPlayer();
    await this._townController.sendInteractableCommand(this.id, {
      type: 'ImpostorCommand',
      gameID: this._instanceID as string,
      move: {
        moveType: 'StopWatchingCameras',
      },
    });
  }
}

export { ImpostorSessionController as ImpostorAreaController };

/**
 * React hook that returns the current Impostor meeting phase, re-rendering on changes.
 *
 * @param controller ImpostorSessionController to subscribe to
 * @returns Current meeting phase or undefined if no meeting is active
 */
export function useImpostorPhase(
  controller: ImpostorSessionController,
): ImpostorMeetingPhase | undefined {
  const [phase, setPhase] = useState<ImpostorMeetingPhase | undefined>(controller.meetingPhase);
  useEffect(() => {
    controller.addListener('phaseChanged', setPhase);
    return () => {
      controller.removeListener('phaseChanged', setPhase);
    };
  }, [controller]);
  return phase;
}

/**
 * React hook that returns the local player's assigned role, re-rendering on changes.
 *
 * @param controller ImpostorSessionController to subscribe to
 * @returns Assigned ImpostorRole or undefined if not assigned yet
 */
export function useMyRole(controller: ImpostorSessionController): ImpostorRole | undefined {
  const [role, setRole] = useState<ImpostorRole | undefined>(controller.myRole);
  useEffect(() => {
    controller.addListener('roleChanged', setRole);
    return () => {
      controller.removeListener('roleChanged', setRole);
    };
  }, [controller]);
  return role;
}

/**
 * React hook that returns the active session settings, re-rendering on changes.
 *
 * @param controller ImpostorSessionController to subscribe to
 * @returns Configurable ImpostorGameSettings for the active session
 */
export function useImpostorSettings(controller: ImpostorSessionController): ImpostorGameSettings {
  const [settings, setSettings] = useState<ImpostorGameSettings>(controller.settings);
  useEffect(() => {
    controller.addListener('settingsChange', setSettings);
    return () => {
      controller.removeListener('settingsChange', setSettings);
    };
  }, [controller]);
  return settings;
}
