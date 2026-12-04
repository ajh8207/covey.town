export type TownJoinResponse = {
  /** Unique ID that represents this player * */
  userID: string;
  /** Secret token that this player should use to authenticate
   * in future requests to this service * */
  sessionToken: string;
  /** Secret token that this player should use to authenticate
   * in future requests to the video service * */
  providerVideoToken: string;
  /** List of players currently in this town * */
  currentPlayers: Player[];
  /** Friendly name of this town * */
  friendlyName: string;
  /** Is this a private town? * */
  isPubliclyListed: boolean;
  /** Current state of interactables in this town */
  interactables: TypedInteractable[];
}

export type InteractableType =
  | 'ConversationArea'
  | 'ViewingArea'
  | 'TicTacToeArea'
  | 'ConnectFourArea'
  | 'ImpostorArea'
  | 'ImpostorArcade';
export interface Interactable {
  type: InteractableType;
  id: InteractableID;
  occupants: PlayerID[];
}

export type TownSettingsUpdate = {
  friendlyName?: string;
  isPubliclyListed?: boolean;
}

export type Direction = 'front' | 'back' | 'left' | 'right';

export type PlayerID = string;
export interface Player {
  id: PlayerID;
  userName: string;
  location: PlayerLocation;
};

export type XY = { x: number, y: number };

export interface PlayerLocation {
  /* The CENTER x coordinate of this player's location */
  x: number;
  /* The CENTER y coordinate of this player's location */
  y: number;
  /** @enum {string} */
  rotation: Direction;
  moving: boolean;
  interactableID?: string;
};
export type ChatMessage = {
  author: string;
  sid: string;
  body: string;
  dateCreated: Date;
  interactableID?: string;
};

export interface ConversationArea extends Interactable {
  topic?: string;
};
export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
};

export interface ViewingArea extends Interactable {
  video?: string;
  isPlaying: boolean;
  elapsedTimeSec: number;
}

export type GameStatus = 'IN_PROGRESS' | 'WAITING_TO_START' | 'OVER' | 'WAITING_FOR_PLAYERS';
/**
 * Base type for the state of a game
 */
export interface GameState {
  status: GameStatus;
} 

/**
 * Type for the state of a game that can be won
 */
export interface WinnableGameState extends GameState {
  winner?: PlayerID;
}
/**
 * Base type for a move in a game. Implementers should also extend MoveType
 * @see MoveType
 */
export interface GameMove<MoveType> {
  playerID: PlayerID;
  gameID: GameInstanceID;
  move: MoveType;
}

export type TicTacToeGridPosition = 0 | 1 | 2;

/**
 * Type for a move in TicTacToe
 */
export interface TicTacToeMove {
  gamePiece: 'X' | 'O';
  row: TicTacToeGridPosition;
  col: TicTacToeGridPosition;
}

/**
 * Type for the state of a TicTacToe game
 * The state of the game is represented as a list of moves, and the playerIDs of the players (x and o)
 * The first player to join the game is x, the second is o
 */
export interface TicTacToeGameState extends WinnableGameState {
  moves: ReadonlyArray<TicTacToeMove>;
  x?: PlayerID;
  o?: PlayerID;
}

/**
 * Type for the state of a ConnectFour game.
 * The state of the game is represented as a list of moves, and the playerIDs of the players (red and yellow)
 */
export interface ConnectFourGameState extends WinnableGameState {
  // The moves in this game
  moves: ReadonlyArray<ConnectFourMove>;
  // The playerID of the red player, if any
  red?: PlayerID;
  // The playerID of the yellow player, if any
  yellow?: PlayerID;
  // Whether the red player is ready to start the game
  redReady?: boolean;
  // Whether the yellow player is ready to start the game
  yellowReady?: boolean;
  // The color of the player who will make the first move
  firstPlayer: ConnectFourColor;
}

/**
 * Type for a move in ConnectFour
 * Columns are numbered 0-6, with 0 being the leftmost column
 * Rows are numbered 0-5, with 0 being the top row
 */
export interface ConnectFourMove {
  gamePiece: ConnectFourColor;
  col: ConnectFourColIndex;
  row: ConnectFourRowIndex;
}

/**
 * Row indices in ConnectFour start at the top of the board and go down
 */
export type ConnectFourRowIndex = 0 | 1 | 2 | 3 | 4 | 5;
/**
 * Column indices in ConnectFour start at the left of the board and go right
 */
export type ConnectFourColIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type ConnectFourColor = 'Red' | 'Yellow';

/**
 * Role assigned to a player in an Impostor game
 */
export type ImpostorRole = 'Crewmate' | 'Impostor';

/**
 * Winning team in an Impostor game
 */
export type ImpostorTeam = 'Crewmates' | 'Impostors';

/**
 * Win condition that triggered match conclusion.
 */
export type ImpostorWinReason =
  | 'TASKS_COMPLETED'
  | 'ALL_IMPOSTORS_EJECTED'
  | 'CREWMATES_ELIMINATED'
  | 'OPPONENT_DISCONNECTED';


/**
 * Phase of an emergency meeting or body report discussion
 */
export type ImpostorMeetingPhase = 'DISCUSSION' | 'VOTING' | 'RESULTS';

/**
 * Individual player vote during an emergency meeting.
 */
export type ImpostorVote = {
  /** PlayerID of the player who cast the vote */
  voter: PlayerID;
  /** Target PlayerID being voted for, or 'SKIP' */
  target: PlayerID | 'SKIP';
};

/**
 * Representation of an individual task assigned in the game.
 */
export interface ImpostorTask {
  /** Unique identifier for the task */
  taskID: string;
  /** Display name of the task */
  name: string;
  /** Whether the task has been completed */
  completed: boolean;
  /** Station IDs assigned to a task */
  stationIds: ReadonlyArray<string>;
  /** Station IDs that have been completed for this task */
  completedStations: ReadonlyArray<string>;
  /** Number of stations required to complete the task */
  requiredCount: number;
}

/**
 * Reason for a server-forced player repositioning.
 */
export type ForceMoveReason = 'MEETING' | 'KILL' | 'SPAWN' | 'VENT';

/**
 * Payload sent by the server to force-move a player.
 */
export interface ForceMovePayload {
  /** Target location coordinates and orientation */
  location: Partial<PlayerLocation>;
  /** Sequence number to be acknowledged by the client */
  seq: number;
  /** The reason for this forced movement */
  reason: ForceMoveReason;
}

/**
 * Public state of an Impostor game visible to all players in the game area.
 * Secret information (such as who the impostors are) is omitted from this state.
 */
export interface ImpostorGameState extends GameState {
  /** Winning team if the game is over */
  winner?: ImpostorTeam;
  /** PlayerIDs of players who are still alive */
  alivePlayers: ReadonlyArray<PlayerID>;
  /** PlayerIDs of players who have died or become ghosts */
  deadPlayers: ReadonlyArray<PlayerID>;
  /** Bodies lying where players were killed; a report is possible until the body is removed */
  bodies: ReadonlyArray<{ playerID: PlayerID; location: PlayerLocation }>;
  /** Total number of tasks completed across all crewmates */
  tasksCompleted: number;
  /** Total number of tasks required to achieve a task victory */
  totalTasks: number;
  /** Whether an emergency meeting or body report is currently active */
  isMeetingActive: boolean;
  /** Current phase of the active emergency meeting */
  meetingPhase?: ImpostorMeetingPhase;
  /** PlayerID of the player who triggered the meeting or reported a body */
  meetingCaller?: PlayerID;
  /** PlayerIDs of players who have cast a vote during the current meeting */
  hasVoted?: ReadonlyArray<PlayerID>;
  /** Recorded votes; only populated when meetingPhase === 'RESULTS' */
  votes?: ReadonlyArray<ImpostorVote>;
  /** The player ejected during the meeting, or 'SKIP' / 'TIE'; only in RESULTS */
  ejectedPlayer?: PlayerID | 'SKIP' | 'TIE';
  /** Remaining countdown in seconds for discussion or voting */
  meetingTimerSec?: number;
  /** Reason why the game ended, if status === 'OVER' */
  winReason?: ImpostorWinReason;
  /** Revealed roles of all players in the match once the game concludes */
  finalRoles?: Readonly<Record<PlayerID, ImpostorRole>>;
  /** Usernames of all players in the match keyed by PlayerID */
  playerNames?: Readonly<Record<PlayerID, string>>;
  /** What each player chose to be shown as (display name, suit colour), keyed by PlayerID */
  profiles?: Readonly<Record<PlayerID, ImpostorPlayerProfile>>;
  /** Whether the match is in the post-game concluding decision phase */
  isConcluding?: boolean;
  /** Configurable settings for the session (cooldowns, task counts, timers, etc.) */
  settings?: ImpostorGameSettings;
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Whether a living player is watching the security cameras now. It makes the red light blink on
   * every wall camera, as in Among Us; it never says who is watching. A ghost watching does not
   * count.
   */
  camerasWatched?: boolean;
}

/**
 * Configurable settings for an Impostor game session.
 */
export interface ImpostorGameSettings {
  /** Optional override for number of impostors (1 or 2, or null/undefined for auto) */
  impostorCount?: number | null;
  /** Cooldown in seconds before an Impostor can perform a kill (default: 20) */
  killCooldownSec: number;
  /** Cooldown in seconds before an Impostor can trigger a sabotage (default: 30) */
  sabotageCooldownSec: number;
  /** Duration in seconds of emergency meeting open discussion (default: 15) */
  discussionDurationSec: number;
  /** Duration in seconds of emergency meeting voting phase (default: 30) */
  votingDurationSec: number;
  /** Duration in seconds of emergency meeting results reveal phase (default: 5) */
  resultsDurationSec: number;
  /** Maximum number of emergency meetings each player may call (default: 1) */
  emergencyMeetingsPerPlayer: number;
  /** Number of tasks assigned to each crewmate (default: 4) */
  tasksPerCrewmate: number;
}

/**
 * Private state of an Impostor game sent only to an individual player.
 * Contains secret role assignment, teammate identities, and private cooldowns.
 */
export interface ImpostorPrivateState {
  /** Unique identifier of the game instance this private state belongs to */
  gameID: GameInstanceID;
  /** Secret role assigned to this player */
  role: ImpostorRole;
  /** PlayerIDs of fellow impostors (only populated if this player is an impostor) */
  impostorTeammates?: ReadonlyArray<PlayerID>;
  /** Task list assigned to this player */
  tasks: ReadonlyArray<ImpostorTask>;
  /** Number of emergency meetings this player may still call */
  emergencyMeetingsRemaining?: number;
  /** Epoch timestamp in milliseconds when the kill cooldown expires (impostor only) */
  killCooldownEndsAt?: number;
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** Whether this Crewmate has used their one ghost shield (Crewmate only) */
  shieldUsed?: boolean;
  /** When this Impostor's last kill was stopped by a ghost shield, epoch ms (Impostor only) */
  shieldBlockedAt?: number;
  /** Who that stopped kill was aimed at (Impostor only) */
  shieldBlockedVictim?: PlayerID;
  /** Epoch timestamp in milliseconds when the sabotage cooldown expires (impostor only) */
  sabotageCooldownEndsAt?: number;
  /** ID of the vent this impostor is currently inside, if any (impostor only) */
  currentVentID?: string;
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** Epoch timestamp in milliseconds when the vent cooldown expires (impostor only) */
  ventCooldownEndsAt?: number;
  /** Whether this player is watching the security cameras now (shown to this player only) */
  watchingCameras?: boolean;
}

/**
 * Move to initiate an emergency meeting.
 */
export interface ImpostorCallMeetingMove {
  moveType: 'CallMeeting';
}

/**
 * Move to report a discovered dead body.
 */
export interface ImpostorReportBodyMove {
  moveType: 'ReportBody';
  /** PlayerID of the discovered dead player */
  victimID: PlayerID;
}

/**
 * Move to cast a vote during an active emergency meeting.
 */
export interface ImpostorCastVoteMove {
  moveType: 'CastVote';
  /** The player being voted against, or 'SKIP' to skip voting */
  target: PlayerID | 'SKIP';
}

/**
 * Move to complete a crewmate task.
 */
export interface ImpostorCompleteTaskMove {
  moveType: 'CompleteTask';
  /** Unique identifier of the task being completed */
  taskID: string;
}

/**
 * Move to execute an impostor kill on a crewmate.
 */
export interface ImpostorKillPlayerMove {
  moveType: 'KillPlayer';
  /** PlayerID of the victim being eliminated */
  victimID: PlayerID;
}

/**
 * Move to trigger an impostor sabotage.
 */
export interface ImpostorSabotageMove {
  moveType: 'Sabotage';
  /** Identifier or name of the sabotage action */
  sabotageType: string;
}

/**
 * Actions that can be performed in an Impostor game
 */
/**
 * Move: a Crewmate ghost shields a living player near them for a moment. A kill aimed at that
 * player in that time is stopped; the Impostor's kill is still used up.
 */
export interface ImpostorProtectMove {
  moveType: 'ProtectCrewmate';
  /** The living player to shield */
  targetID: PlayerID;
}

/**
 * Move for an impostor to enter a nearby vent.
 */
export interface ImpostorEnterVentMove {
  moveType: 'EnterVent';
  /** ID of the vent to enter */
  ventID: string;
}

/**
 * Move for an impostor inside a vent to travel to a connected vent.
 */
export interface ImpostorTravelVentMove {
  moveType: 'TravelVent';
  /** ID of the connected destination vent */
  targetVentID: string;
}

/**
 * Move for an impostor to exit their current vent.
 */
export interface ImpostorExitVentMove {
  moveType: 'ExitVent';
}

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * Move for a player at the Security monitor desk to start watching the four security cameras.
 * The server adds the sight of each camera to what this player is sent.
 */
export interface ImpostorWatchCamerasMove {
  moveType: 'WatchCameras';
}

/**
 * Move to stop watching the security cameras (the monitor is put away).
 */
export interface ImpostorStopWatchingCamerasMove {
  moveType: 'StopWatchingCameras';
}

export type ImpostorMove =
  | ImpostorCallMeetingMove
  | ImpostorReportBodyMove
  | ImpostorCastVoteMove
  | ImpostorCompleteTaskMove
  | ImpostorKillPlayerMove
  | ImpostorSabotageMove
  | ImpostorProtectMove
  | ImpostorEnterVentMove
  | ImpostorTravelVentMove
  | ImpostorExitVentMove
  | ImpostorWatchCamerasMove
  | ImpostorStopWatchingCamerasMove;

export type InteractableID = string;
export type GameInstanceID = string;

/**
 * Type for the result of a game
 */
export interface GameResult {
  gameID: GameInstanceID;
  scores: { [playerName: string]: number };
}

/**
 * Base type for an *instance* of a game. An instance of a game
 * consists of the present state of the game (which can change over time),
 * the players in the game, and the result of the game
 * @see GameState
 */
export interface GameInstance<T extends GameState> {
  state: T;
  id: GameInstanceID;
  players: PlayerID[];
  result?: GameResult;
}

/**
 * Base type for an area that can host a game
 * @see GameInstance
 */
export interface GameArea<T extends GameState> extends Interactable {
  game: GameInstance<T> | undefined;
  history: GameResult[];
}

/**
 * Base type for an area that can host an Impostor game
 * @see GameArea
 */
export type ImpostorArea = GameArea<ImpostorGameState>;

export type CommandID = string;

/**
 * Base type for a command that can be sent to an interactable.
 * This type is used only by the client/server interface, which decorates
 * an @see InteractableCommand with a commandID and interactableID
 */
interface InteractableCommandBase {
  /**
   * A unique ID for this command. This ID is used to match a command against a response
   */
  commandID: CommandID;
  /**
   * The ID of the interactable that this command is being sent to
   */
  interactableID: InteractableID;
  /**
   * The type of this command
   */
  type: string;
}

export type InteractableCommand =
  | ViewingAreaUpdateCommand
  | JoinGameCommand
  | GameMoveCommand<TicTacToeMove>
  | GameMoveCommand<ConnectFourMove>
  | ImpostorCommand
  | StartGameCommand
  | LeaveGameCommand
  | UpdateSettingsCommand
  | SetProfileCommand
  | ShowTaskEffectCommand;
export interface ViewingAreaUpdateCommand  {
  type: 'ViewingAreaUpdate';
  update: ViewingArea;
}
export interface JoinGameCommand {
  type: 'JoinGame';
}
export interface LeaveGameCommand {
  type: 'LeaveGame';
  gameID: GameInstanceID;
}
export interface StartGameCommand {
  type: 'StartGame';
  gameID: GameInstanceID;
}
export interface GameMoveCommand<MoveType> {
  type: 'GameMove';
  gameID: GameInstanceID;
  move: MoveType;
}
/**
 * Command to execute an in-game move in an Impostor game
 */
export interface ImpostorCommand {
  type: 'ImpostorCommand';
  gameID: GameInstanceID;
  move: ImpostorMove;
}
/**
 * Command to update configurable game settings in the lobby before a match starts
 */
export interface UpdateSettingsCommand {
  type: 'UpdateSettings';
  gameID: GameInstanceID;
  settings: Partial<ImpostorGameSettings>;
}
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * How a player chose to appear to everyone in an Impostor game. It is public: every player in
 * the town receives it, so it must never hold anything secret.
 */
export interface ImpostorPlayerProfile {
  /** The name shown instead of the player's user name (at most 16 characters) */
  displayName?: string;
  /** The suit colour, as a position in the crew colour list (0 to 9) */
  colour?: number;
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** The hat chosen: an item id from the cosmetics list (see townService Cosmetics.ts) */
  hat?: string;
  /** The pet that follows the player */
  pet?: string;
  /** The visor colour */
  visor?: string;
  /** The suit pattern, laid over the suit colour */
  skin?: string;
  /** The style of the plate behind the player's name in meetings */
  nameplate?: string;
}
/**
 * Command to set the sending player's own profile. Only allowed in the lobby, before a match
 * starts. The whole profile is replaced; an empty profile clears it.
 */
export interface SetProfileCommand {
  type: 'SetProfile';
  gameID: GameInstanceID;
  profile: ImpostorPlayerProfile;
}
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/** A task whose effect the other players see while it plays, which proves a crewmate is real. */
export type ImpostorVisualTask = 'scan' | 'asteroids' | 'garbage';

/** One visual task effect, sent to the players who may see the player doing it. */
export interface ImpostorTaskEffect {
  /** The crewmate doing the task */
  playerID: PlayerID;
  kind: ImpostorVisualTask;
  /** The station it plays at */
  station: string;
  /** For a scan: true once it has stopped (finished or cancelled) */
  ending: boolean;
}

/**
 * Command: this player's visual task is playing, so show it to the others. The server passes it
 * on only for a living Crewmate's own task, so an Impostor cannot fake one.
 */
export interface ShowTaskEffectCommand {
  type: 'ShowTaskEffect';
  gameID: GameInstanceID;
  kind: ImpostorVisualTask;
  station: string;
  /** For a scan: true once it has stopped */
  ending?: boolean;
}
export type InteractableCommandReturnType<CommandType extends InteractableCommand> = 
  CommandType extends JoinGameCommand ? { gameID: string}:
  CommandType extends ViewingAreaUpdateCommand ? undefined :
  CommandType extends GameMoveCommand<TicTacToeMove> ? undefined :
  CommandType extends ImpostorCommand ? undefined :
  CommandType extends LeaveGameCommand ? undefined :
  CommandType extends StartGameCommand ? undefined :
  CommandType extends UpdateSettingsCommand ? undefined :
  CommandType extends SetProfileCommand ? undefined :
  CommandType extends ShowTaskEffectCommand ? undefined :
  never;

export type InteractableCommandResponse<MessageType> = {
  commandID: CommandID;
  interactableID: InteractableID;
  error?: string;
  payload?: InteractableCommandResponseMap[MessageType];
}

/**
 * Broadcast when an Impostor enters or exits a vent so nearby players see the vent animation.
 */
export interface ImpostorVentEffect {
  /** PlayerID of the Impostor entering or exiting the vent */
  playerID: PlayerID;
  /** ID of the vent being entered or exited */
  ventID: string;
  /** Whether the Impostor is entering or exiting */
  action: 'enter' | 'exit';
}

export interface ServerToClientEvents {
  playerMoved: (movedPlayer: Player) => void;
  playerDisconnect: (disconnectedPlayer: Player) => void;
  playerJoined: (newPlayer: Player) => void;
  initialize: (initialData: TownJoinResponse) => void;
  townSettingsUpdated: (update: TownSettingsUpdate) => void;
  townClosing: () => void;
  chatMessage: (message: ChatMessage) => void;
  interactableUpdate: (interactable: Interactable) => void;
  commandResponse: (response: InteractableCommandResponse) => void;
  /**
   * Forces a player to move to a designated location (e.g. teleporting to emergency meeting
   * table or round spawn point).
   * @param payload Target location, sequence number, and context reason.
   */
  forceMove: (payload: ForceMovePayload) => void;
  /**
   * Sends private, asymmetric state to an individual player in an Impostor game
   * (e.g. secret role, impostor teammates, private tasks, cooldowns).
   * @param privateState The private state payload for the recipient player.
   */
  impostorPrivateUpdate: (privateState: ImpostorPrivateState) => void;
  /**
   * A crewmate's visual task is playing (a scan, asteroid shots, garbage leaving Storage), sent to
   * the players in the match who may see that crewmate.
   * @param effect the effect to show
   */
  impostorTaskEffect: (effect: ImpostorTaskEffect) => void;
  /**
   * Broadcast when an Impostor enters or exits a vent so other match players see the animation.
   * @param effect the vent animation payload
   */
  impostorVentEffect: (effect: ImpostorVentEffect) => void;
}

export interface ClientToServerEvents {
  chatMessage: (message: ChatMessage) => void;
  playerMovement: (movementData: PlayerLocation) => void;
  interactableUpdate: (update: Interactable) => void;
  interactableCommand: (command: InteractableCommand & InteractableCommandBase) => void;
  /**
   * Acknowledges receipt of a forced repositioning event from the server.
   * @param seq The sequence number of the forceMove that is being acknowledged.
   */
  forceMoveAck: (seq: number) => void;
}