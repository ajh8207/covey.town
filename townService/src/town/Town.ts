import { ITiledMap, ITiledMapObjectLayer } from '@jonbell/tiled-map-type-guard';
import { nanoid } from 'nanoid';
import { BroadcastOperator } from 'socket.io';
import InvalidParametersError from '../lib/InvalidParametersError';
import IVideoClient from '../lib/IVideoClient';
import Player from '../lib/Player';
import AgoraVideo from '../lib/AgoraVideo';
import {
  ChatMessage,
  ConversationArea as ConversationAreaModel,
  CoveyTownSocket,
  ForceMoveReason,
  ImpostorPrivateState,
  ImpostorTaskEffect,
  ImpostorVentEffect,
  Interactable,
  InteractableID,
  Player as PlayerModel,
  PlayerID,
  PlayerLocation,
  ServerToClientEvents,
  SocketData,
  ViewingArea as ViewingAreaModel,
} from '../types/CoveyTownSocket';
import { logError } from '../Utils';
import ConversationArea from './ConversationArea';
import GameArea from './games/GameArea';
import GameAreaFactory from './games/GameAreaFactory';
import ImpostorArcadeArea from './games/ImpostorArcadeArea';
import Clock, { systemClock } from './impostor/Clock';
import ForceMoveTracker from './impostor/movement/ForceMoveTracker';
import sanitizedMovement from './impostor/movement/MovementInput';
import { MovementGate } from './impostor/movement/MovementGate';
import {
  SHIP_MOVEMENT_SPEED_PX_PER_S,
  TOWN_MOVEMENT_SPEED_PX_PER_S,
} from './impostor/movement/MovementSpeeds';
import MovementValidator from './impostor/movement/MovementValidator';
import PositionTracker, { RecordedPosition } from './impostor/movement/PositionTracker';
import SessionHost from './impostor/SessionHost';
import VisibilityPolicy from './impostor/visibility/VisibilityPolicy';
import InteractableArea from './InteractableArea';
import {
  isWellFormedCommand,
  sanitizedChatMessage,
  sanitizedViewingAreaUpdate,
} from './SocketInput';
import ViewingArea from './ViewingArea';

/** The events that carry a player's model, and so their location */
type PositionEvent = 'playerMoved' | 'playerJoined' | 'playerDisconnect';

/** Fallback area key used by legacy single-session Town methods */
const DEFAULT_SESSION_AREA = 'default';
/**
 * The Town class implements the logic for each town: managing the various events that
 * can occur (e.g. joining a town, moving, leaving a town)
 */
export default class Town implements SessionHost {
  get capacity(): number {
    return this._capacity;
  }

  set isPubliclyListed(value: boolean) {
    this._isPubliclyListed = value;
    this._broadcastEmitter.emit('townSettingsUpdated', { isPubliclyListed: value });
  }

  get isPubliclyListed(): boolean {
    return this._isPubliclyListed;
  }

  get townUpdatePassword(): string {
    return this._townUpdatePassword;
  }

  get players(): Player[] {
    return this._players;
  }

  get occupancy(): number {
    return this.players.length;
  }

  get friendlyName(): string {
    return this._friendlyName;
  }

  set friendlyName(value: string) {
    this._friendlyName = value;
    this._broadcastEmitter.emit('townSettingsUpdated', { friendlyName: value });
  }

  get townID(): string {
    return this._townID;
  }

  get interactables(): InteractableArea[] {
    return this._interactables;
  }

  /** The list of players currently in the town * */
  private _players: Player[] = [];

  /** The videoClient that this CoveyTown will use to provision video resources * */
  private _videoClient: IVideoClient = AgoraVideo.getInstance();

  private _interactables: InteractableArea[] = [];

  private readonly _townID: string;

  private _friendlyName: string;

  private readonly _townUpdatePassword: string;

  private _isPubliclyListed: boolean;

  private _capacity: number;

  private _broadcastEmitter: BroadcastOperator<ServerToClientEvents, SocketData>;

  private _connectedSockets: Set<CoveyTownSocket> = new Set();

  /** Each connected player's own socket, so position updates can be sent per recipient */
  private _socketByPlayer: Map<PlayerID, CoveyTownSocket> = new Map();

  /** Decides who may receive whose position; undefined means broadcast to everyone */
  private _visibilityPolicy?: VisibilityPolicy;

  /**
   * For each connected player, the IDs of the players their browser has been told about (the
   * client's player list). Recorded when they join and kept current by every playerJoined and
   * playerDisconnect sent, so resyncPositions can send only what changed.
   */
  private _knownPlayersByViewer: Map<PlayerID, Set<PlayerID>> = new Map();

  /**
   * For each connected player, the model (as JSON) their browser was last sent for each area.
   * Kept current by every interactableUpdate sent, so a viewer is never sent an unchanged model
   * (which would reveal that a hidden occupant came or went) and resyncPositions can resend only
   * the areas that changed for them.
   */
  private _sentAreasByViewer: Map<PlayerID, Map<InteractableID, string>> = new Map();

  /** Which players still owe the server a `forceMoveAck`, and so have their own moves ignored */
  private readonly _forceMoves: ForceMoveTracker;

  /** The players the session marked as taking part in the match (see `setPlayersInMatch`) */
  private readonly _playersInMatch = new Set<PlayerID>();

  /** The players aboard the ship, in the lobby or the match (see `setPlayersAboard`) */
  private readonly _playersAboard = new Set<PlayerID>();

  /** Whether the session said a meeting is active (see `setMeetingActive`) */
  private _meetingActive = false;

  /** Map of area ID to visibility policy for concurrent sessions (Task DS-9) */
  private _visibilityPoliciesByArea = new Map<string, VisibilityPolicy>();

  /** Map of area ID to players in match for concurrent sessions (Task DS-9) */
  private _playersInMatchByArea = new Map<string, Set<PlayerID>>();

  /** Map of area ID to players aboard for concurrent sessions (Task DS-9) */
  private _playersAboardByArea = new Map<string, Set<PlayerID>>();

  /** Set of area IDs with an active meeting (Task DS-9) */
  private _activeMeetingsByArea = new Set<string>();

  private readonly _clock: Clock;

  /** Each player's last accepted position and when, for estimating where they are now */
  private readonly _positions: PositionTracker;

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** Judges whether a player in the match could have walked to the position they report (DS-6) */
  private readonly _movementValidator = new MovementValidator();

  /** Per area ID, the session's rule for who may not walk right now (see `setMovementGate`) */
  private readonly _movementGatesByArea = new Map<string, MovementGate>();

  private _chatMessages: ChatMessage[] = [];

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * For each player being removed right now, the players who may be told about them, decided
   * before their game forgets them (see `_removePlayer`). Consulted by `_mayReceive` instead of
   * the policy while the departure is announced.
   */
  private readonly _departingAudiences = new Map<PlayerID, Set<PlayerID>>();

  /**
   * @param clock schedules the forced-move acknowledgement timeout and times accepted positions;
   * tests pass a fake one
   */
  constructor(
    friendlyName: string,
    isPubliclyListed: boolean,
    townID: string,
    broadcastEmitter: BroadcastOperator<ServerToClientEvents, SocketData>,
    clock: Clock = systemClock,
  ) {
    this._forceMoves = new ForceMoveTracker(clock);
    this._clock = clock;
    this._positions = new PositionTracker(playerID =>
      this._isOnShip(playerID) ? SHIP_MOVEMENT_SPEED_PX_PER_S : TOWN_MOVEMENT_SPEED_PX_PER_S,
    );
    this._townID = townID;
    this._capacity = 50;
    this._townUpdatePassword = nanoid(24);
    this._isPubliclyListed = isPubliclyListed;
    this._friendlyName = friendlyName;
    this._broadcastEmitter = broadcastEmitter;
  }

  /**
   * Adds a player to this Covey Town, provisioning the necessary credentials for the
   * player, and returning them
   *
   * @param newPlayer The new player to add to the town
   */
  async addPlayer(userName: string, socket: CoveyTownSocket): Promise<Player> {
    const newPlayer = new Player(userName, socket.to(this._townID));
    this._players.push(newPlayer);

    this._connectedSockets.add(socket);
    this._socketByPlayer.set(newPlayer.id, socket);

    // Create a video token for this user to join this town
    newPlayer.videoToken = await this._videoClient.getTokenForTown(this._townID, newPlayer.id);

    // The newcomer's client learns about exactly these players: joinTown builds the initialize
    // snapshot from the same check as soon as this method returns, with nothing in between.
    this._knownPlayersByViewer.set(
      newPlayer.id,
      new Set(this._playersVisibleTo(newPlayer.id).map(eachPlayer => eachPlayer.id)),
    );
    // ...and the interactables list in that snapshot comes from getInteractableModelsVisibleTo
    this._sentAreasByViewer.set(newPlayer.id, new Map());
    this._recordAreasShownTo(newPlayer.id, this._interactables);

    // Notify other players that this player has joined
    this._emitToViewersOf(newPlayer, 'playerJoined', newPlayer.toPlayerModel());

    // Register an event listener for the client socket: if the client disconnects,
    // clean up our listener adapter, and then let the CoveyTownController know that the
    // player's session is disconnected
    socket.on('disconnect', () => {
      this._removePlayer(newPlayer);
      this._connectedSockets.delete(socket);
    });

    // Set up a listener to forward all chat messages to all clients in the town. While a game
    // runs, a message only goes where _mayReceiveChat allows, judged by this socket's player,
    // never message.author, which the browser makes up.
    socket.on('chatMessage', (rawMessage: unknown) => {
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
      // Rebuilt from checked fields, with the author the server knows (G19 findings 1 and 6)
      const message = sanitizedChatMessage(rawMessage, newPlayer.userName);
      if (!message) {
        return;
      }
      if (this._hasActiveVisibilityPolicy() || this._playersInMatch.size > 0) {
        for (const [viewerID, viewerSocket] of this._socketByPlayer) {
          if (this._mayReceiveChat(viewerID, newPlayer.id)) {
            viewerSocket.emit('chatMessage', message);
          }
        }
        // Not stored: the chatMessages history would hand it to players who may not see the sender
        return;
      }
      this._broadcastEmitter.emit('chatMessage', message);
      this._chatMessages.push(message);
      if (this._chatMessages.length > 200) {
        this._chatMessages.shift();
      }
    });

    // Register an event listener for the client socket: if the client updates their
    // location, inform the CoveyTownController. Ignored while the player still owes the server
    // an acknowledgement of a forced move: a move sent before the client saw the teleport must
    // not undo it.
    // A player the session does not let walk (a gate says so) is ignored the same way. A player
    // in the match must also have been able to walk to the position (DS-6); only the match is
    // checked, so the town behaves exactly as the starter's does.
    socket.on('playerMovement', (rawMovement: unknown) => {
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
      // A malformed move is dropped whole: no record, no broadcast (G19 findings 3 and 8)
      const movementData = sanitizedMovement(rawMovement);
      if (!movementData) {
        return;
      }
      if (this._forceMoves.isPending(newPlayer.id)) {
        return;
      }
      try {
        if (this._isMovementBlocked(newPlayer.id) || this._refusesSpeed(newPlayer, movementData)) {
          return;
        }
        this._updatePlayerLocation(newPlayer, movementData);
      } catch (err) {
        logError(err);
      }
    });

    socket.on('forceMoveAck', (seq: number) => {
      this._forceMoves.acknowledge(newPlayer.id, seq);
    });

    // Set up a listener to process updates to interactables.
    // Currently only knows how to process updates for ViewingArea's, and
    // ignores any other updates for any other kind of interactable.
    // For ViewingArea's: dispatches an updateModel call to the viewingArea that
    // corresponds to the interactable being updated. Does not throw an error if
    // the specified viewing area does not exist.
    // With a visibility policy installed, the client's own model is not relayed: its occupant
    // list is what that client may see (a ghost sees everyone), so the server's model is sent
    // instead, filtered for each viewer.
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // Only a well-formed update naming an existing viewing area is used; anything else (null, an
    // update naming the arcade, which has no updateModel) used to throw and stop the server.
    socket.on('interactableUpdate', (rawUpdate: unknown) => {
      try {
        const update = sanitizedViewingAreaUpdate(rawUpdate);
        const viewingArea = this._interactables.find(
          eachInteractable => eachInteractable.id === update?.id,
        );
        if (!update || !(viewingArea instanceof ViewingArea)) {
          return;
        }
        if (!this._hasActiveVisibilityPolicy()) {
          newPlayer.townEmitter.emit('interactableUpdate', update);
          const sentModel = JSON.stringify(update);
          this._sentAreasByViewer.forEach(sentByArea => sentByArea.set(update.id, sentModel));
        }
        viewingArea.updateModel(update);
        if (this._hasActiveVisibilityPolicy()) {
          this._emitAreaUpdate(viewingArea, newPlayer.id);
        }
      } catch (err) {
        logError(err);
      }
    });

    // Set up a listener to process commands to interactables.
    // Dispatches commands to the appropriate interactable and sends the response back to the client
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // A payload that is not a command object with a string interactableID is ignored, and the
    // whole body is guarded, so no command can throw out of the listener (G19 finding 1).
    socket.on('interactableCommand', (rawCommand: unknown) => {
      if (!isWellFormedCommand(rawCommand)) {
        return;
      }
      const command = rawCommand;
      try {
        const interactable = this._interactables.find(
          eachInteractable => eachInteractable.id === command.interactableID,
        );
        if (interactable) {
          try {
            const payload = interactable.handleCommand(command, newPlayer);
            socket.emit('commandResponse', {
              commandID: command.commandID,
              interactableID: command.interactableID,
              isOK: true,
              payload,
            });
          } catch (err) {
            if (err instanceof InvalidParametersError) {
              socket.emit('commandResponse', {
                commandID: command.commandID,
                interactableID: command.interactableID,
                isOK: false,
                error: err.message,
              });
            } else {
              logError(err);
              socket.emit('commandResponse', {
                commandID: command.commandID,
                interactableID: command.interactableID,
                isOK: false,
                error: 'Unknown error',
              });
            }
          }
        } else {
          socket.emit('commandResponse', {
            commandID: command.commandID,
            interactableID: command.interactableID,
            isOK: false,
            error: `No such interactable ${command.interactableID}`,
          });
        }
      } catch (err) {
        logError(err);
      }
    });
    return newPlayer;
  }

  /**
   * Destroys all data related to a player in this town.
   *
   * @param session PlayerSession to destroy
   */
  private _removePlayer(player: Player): void {
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // Who may be told about the leaving player is decided first, while their game still knows
    // them as a ghost or as an Impostor in a vent: leaving the game below forgets both, and may end
    // the match and clear its policy, which would announce them to everyone (G19 finding 2). With
    // no policy and nobody aboard nobody is hidden, so the starter's room broadcast is kept.
    // Only a client that has the player in its list is told (EX-13): with limited vision the
    // estimate may let someone see the leaver who was never sent them, and their disconnect
    // would carry a position they were not allowed.
    if (this._hasActiveVisibilityPolicy() || this._playersAboard.size > 0) {
      const audience = [...this._socketByPlayer.keys()].filter(
        viewerID =>
          this._mayReceive(viewerID, player.id) &&
          (this._knownPlayersByViewer.get(viewerID)?.has(player.id) ?? true),
      );
      this._departingAudiences.set(player.id, new Set(audience));
    }
    this._socketByPlayer.delete(player.id);
    this._forceMoves.forget(player.id);
    this._positions.forget(player.id);
    this._movementValidator.forget(player.id);
    if (player.location.interactableID) {
      try {
        this._removePlayerFromInteractable(player);
      } catch (err) {
        logError(err);
      }
    }
    for (const interactable of this._interactables) {
      if (interactable instanceof ImpostorArcadeArea) {
        try {
          if (interactable.isPlayerInGame(player)) {
            interactable.handlePlayerDisconnect(player);
          }
        } catch (err) {
          logError(err);
        }
      } else if (interactable instanceof GameArea) {
        try {
          if (interactable.isPlayerInGame(player)) {
            interactable.remove(player);
          }
        } catch (err) {
          logError(err);
        }
      }
    }
    // Announce before dropping the player from the list: a visibility policy may need to look
    // the leaving player up while deciding who may be told about them.
    this._emitToViewersOf(player, 'playerDisconnect', player.toPlayerModel());
    // Only now that every announcement is sent does the player leave their area's lists
    this._playersInMatch.delete(player.id);
    for (const players of this._playersInMatchByArea.values()) {
      players.delete(player.id);
    }
    this._playersAboard.delete(player.id);
    for (const players of this._playersAboardByArea.values()) {
      players.delete(player.id);
    }
    this._departingAudiences.delete(player.id);
    this._players = this._players.filter(p => p.id !== player.id);
    this._knownPlayersByViewer.delete(player.id);
    this._knownPlayersByViewer.forEach(eachKnownSet => eachKnownSet.delete(player.id));
    this._sentAreasByViewer.delete(player.id);
  }

  /**
   * Updates the location of a player within the town
   *
   * If the player has changed conversation areas, this method also updates the
   * corresponding ConversationArea objects tracked by the town controller, and dispatches
   * any onConversationUpdated events as appropriate
   *
   * @param player Player to update location for
   * @param location New location for this player
   */
  private _updatePlayerLocation(player: Player, location: PlayerLocation): void {
    const prevInteractable = this._interactables.find(
      conv => conv.id === player.location.interactableID,
    );

    if (this._isOnShip(player.id)) {
      // Ship coordinates (the ship is 9888 x 7264, the town 3840 x 1440) say nothing about town
      // areas, so a ship position can never add the player to one.
      prevInteractable?.remove(player);
      location.interactableID = undefined;
    } else if (!prevInteractable?.contains(location)) {
      if (prevInteractable) {
        // Remove from old area
        prevInteractable.remove(player);
      }
      const newInteractable = this._interactables.find(
        eachArea => eachArea.isActive && eachArea.contains(location),
      );
      if (newInteractable) {
        newInteractable.add(player);
      }
      location.interactableID = newInteractable?.id;
    } else {
      location.interactableID = prevInteractable.id;
    }

    const previousLocation = player.location;
    player.location = location;
    this._positions.record(player.id, location, this._clock.now());

    this._emitPlayerMoved(player, previousLocation);
  }

  /**
   * Installs (or, with undefined, removes) the policy that decides which players may receive
   * which other players' positions. With no policy, positions are broadcast to the whole town.
   * Clients learn about the change when resyncPositions is called, or, for the pairs that
   * involve a player who moves, with that move (EX-13).
   *
   * @param policy the policy to consult for every position update, or undefined for none
   */
  public setVisibilityPolicy(policy: VisibilityPolicy | undefined): void {
    this._visibilityPolicy = policy;
  }

  /**
   * Moves a player to a place of the server's choosing and makes them acknowledge it.
   *
   * The player's position is set on the server and sent to everyone who may see them, through the
   * same choke point as any move. Only the target's socket receives `forceMove`. Until it answers
   * with `forceMoveAck(seq)`, or 2 seconds pass, their own `playerMovement` is ignored. A second
   * call while one is waiting replaces it. A player who is not connected is ignored.
   *
   * @param playerID the player to move
   * @param location the new position; fields left out keep their current value
   * @param reason why the player is being moved
   */
  public forceMove(
    playerID: PlayerID,
    location: Partial<PlayerLocation>,
    reason: ForceMoveReason,
  ): void {
    this._sendForceMove(playerID, location, reason, true);
  }

  /**
   * The work of `forceMove`.
   *
   * @param playerID the player to move
   * @param location the new position; fields left out keep their current value
   * @param reason why the player is being moved
   * @param startSpeedCheckHere true for a move the session ordered: the player may legitimately
   * be at the new position, so the speed check (DS-6) measures from it with a full bank. false
   * for the correction of a refused move, which must not refill the bank: a cheater would get a
   * free jump out of every correction.
   */
  private _sendForceMove(
    playerID: PlayerID,
    location: Partial<PlayerLocation>,
    reason: ForceMoveReason,
    startSpeedCheckHere: boolean,
  ): void {
    const player = this._players.find(eachPlayer => eachPlayer.id === playerID);
    const socket = this._socketByPlayer.get(playerID);
    if (!player || !socket) {
      return;
    }
    const seq = this._forceMoves.issue(playerID);
    this._updatePlayerLocation(player, { ...player.location, ...location });
    // The player is held at the forced position until they acknowledge it, so the estimate must
    // not walk them on from there even if they were walking before.
    this._positions.record(playerID, { ...player.location, moving: false }, this._clock.now());
    if (startSpeedCheckHere && this._playersInMatch.has(playerID)) {
      // A teleport the server ordered is legal: the speed check measures from here on.
      this._movementValidator.rebase(playerID, player.location, this._clock.now());
    }
    socket.emit('forceMove', { location, seq, reason });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Installs or clears the rule that stops a player of an area's match from walking, for example
   * while an Impostor is inside a vent. For every `playerMovement` of a player in that area's
   * match, the Town asks the gate first; if it answers true the move is dropped silently: not
   * recorded, not sent to anyone, and the player is not sent a correction (the session moves a
   * player itself with `forceMove`). Players who are in no match are never asked.
   *
   * @param areaID the arcade area ID (or `DEFAULT_SESSION_AREA` for a single-session Town)
   * @param gate the rule to ask, or undefined to remove it (when the match ends)
   */
  public setMovementGateForArea(areaID: string, gate: MovementGate | undefined): void {
    if (gate) {
      this._movementGatesByArea.set(areaID, gate);
    } else {
      this._movementGatesByArea.delete(areaID);
    }
  }

  /**
   * Same as `setMovementGateForArea` for the single session of a Town that has no arcade areas.
   *
   * @param gate the rule to ask, or undefined to remove it
   */
  public setMovementGate(gate: MovementGate | undefined): void {
    this.setMovementGateForArea(DEFAULT_SESSION_AREA, gate);
  }

  /**
   * @param playerID the player whose move arrived
   * @returns true if the gate of the player's match says they may not walk right now
   */
  private _isMovementBlocked(playerID: PlayerID): boolean {
    const areaID = this.getMatchAreaForPlayer(playerID);
    return areaID !== undefined && this._movementGatesByArea.get(areaID)?.(playerID) === true;
  }

  /**
   * The speed check (DS-6) for a player in the match; anyone else is never refused. A refused
   * move is neither recorded nor sent to anyone. The client is sent back to the last position
   * the server accepted, through `forceMove`: that is the only correction there is, and it also
   * makes the server ignore the player's own moves until they acknowledge it, so a cheater who
   * keeps sending is not corrected again and again.
   *
   * The reason sent is 'SPAWN' (the type has no 'CORRECTION', and the shared types are not this
   * file's to change). The client's forceMove handler does not look at the reason: it puts the
   * player at the position, stops their walk and acknowledges.
   *
   * @param player the player who reported a position
   * @param location the position they reported
   * @returns true if the move must be dropped
   */
  private _refusesSpeed(player: Player, location: PlayerLocation): boolean {
    if (!this._playersInMatch.has(player.id)) {
      return false;
    }
    if (
      this._movementValidator.check(
        player.id,
        location,
        this._clock.now(),
        SHIP_MOVEMENT_SPEED_PX_PER_S,
      )
    ) {
      return false;
    }
    const lastAccepted = this._movementValidator.lastAcceptedOf(player.id);
    if (lastAccepted) {
      this._sendForceMove(player.id, { ...lastAccepted, moving: false }, 'SPAWN', false);
    }
    return true;
  }

  /**
   * Where a player probably is right now: their last accepted position, walked on along its
   * rotation at their speed (ship speed while in the match, town speed otherwise) for the time
   * since, at most 250 ms. Moves ignored while a forced move awaits its acknowledgement are not
   * counted. Part of SessionHost: the kill flow (3.B2) judges the range with it.
   *
   * @param playerID the player to estimate
   * @returns the estimate, or undefined if the player left or has not moved since joining
   */
  public estimatedLocationOf(playerID: PlayerID): PlayerLocation | undefined {
    return this._positions.estimate(playerID, this._clock.now());
  }

  /**
   * @param playerID the player to look up
   * @returns a copy of the player's last accepted position and the clock time it was accepted,
   * or undefined if the player left or has not moved since joining
   */
  public lastRecordedPositionOf(playerID: PlayerID): RecordedPosition | undefined {
    return this._positions.lastRecorded(playerID);
  }

  /**
   * Sends private game state to exactly one player.
   *
   * @param playerID the only player who receives it
   * @param state what to send; a player who is not connected is ignored
   */
  public sendPrivateState(playerID: PlayerID, state: ImpostorPrivateState): void {
    this._socketByPlayer.get(playerID)?.emit('impostorPrivateUpdate', state);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Sends a visual task effect to every other player in the match who may see the crewmate doing
   * it (see SessionHost). Players in the town never get it.
   *
   * @param effect the effect, already checked by the session
   */
  public sendTaskEffect(effect: ImpostorTaskEffect): void {
    const senderArea = this.getMatchAreaForPlayer(effect.playerID);
    for (const [viewerID, socket] of this._socketByPlayer) {
      if (
        viewerID !== effect.playerID &&
        this._playersInMatch.has(viewerID) &&
        (senderArea === undefined || this.getMatchAreaForPlayer(viewerID) === senderArea) &&
        this._mayReceive(viewerID, effect.playerID)
      ) {
        socket.emit('impostorTaskEffect', effect);
      }
    }
  }

  /**
   * Broadcasts an Impostor's vent enter/exit animation to eligible players in the same match.
   *
   * @param effect the vent animation payload
   * @param canViewerSee optional predicate deciding whether a match viewer may see this vent
   */
  public sendVentEffect(
    effect: ImpostorVentEffect,
    canViewerSee?: (viewerID: PlayerID, location: PlayerLocation | undefined) => boolean,
  ): void {
    const senderArea = this.getMatchAreaForPlayer(effect.playerID);
    for (const [viewerID, socket] of this._socketByPlayer) {
      if (
        viewerID !== effect.playerID &&
        this._playersInMatch.has(viewerID) &&
        (senderArea === undefined || this.getMatchAreaForPlayer(viewerID) === senderArea) &&
        (!canViewerSee || this._ventEffectVisibleTo(viewerID, canViewerSee))
      ) {
        socket.emit('impostorVentEffect', effect);
      }
    }
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * @returns the session's answer for one viewer, or false (fail closed: the effect is not sent)
   * if working it out throws, so one viewer's broken position cannot stop the effect reaching the
   * others or make the vent command fail half-way (G19 finding 3)
   */
  private _ventEffectVisibleTo(
    viewerID: PlayerID,
    canViewerSee: (viewerID: PlayerID, location: PlayerLocation | undefined) => boolean,
  ): boolean {
    try {
      return canViewerSee(viewerID, this.estimatedLocationOf(viewerID));
    } catch (err) {
      logError(err);
      return false;
    }
  }

  /**
   * @param playerID the player to check
   * @returns true if the session marked the player as taking part in the match; a set lookup,
   * because it runs for every movement
   */
  public isInMatch(playerID: PlayerID): boolean {
    return this._playersInMatch.has(playerID);
  }

  /**
   * Replaces the list of players taking part in the match; an empty list ends the match. A listed
   * player who stands in a town area is removed from it right away: their `interactableID` is
   * cleared and the players who may see them are told, through the usual choke point.
   *
   * @param playerIDs everyone in the match, or [] when there is none
   */
  public setPlayersInMatch(playerIDs: ReadonlyArray<PlayerID>): void {
    this.setPlayersInMatchForArea(DEFAULT_SESSION_AREA, playerIDs);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * @param playerID the player to check
   * @returns true if the session marked the player as aboard the ship (in its lobby or match)
   */
  public isAboard(playerID: PlayerID): boolean {
    return this._playersAboard.has(playerID);
  }

  /**
   * Replaces the list of players aboard the ship (see SessionHost). A listed player who stands in
   * a town area is taken out of it right away, as for `setPlayersInMatch`. The arcade keeps them
   * in its game: walking off the cabinet never ejects anyone from an Impostor game.
   *
   * @param playerIDs everyone in the game, or [] when the game is over
   */
  public setPlayersAboard(playerIDs: ReadonlyArray<PlayerID>): void {
    this.setPlayersAboardForArea(DEFAULT_SESSION_AREA, playerIDs);
  }

  /** @returns true if the player's positions are ship coordinates: in the match or aboard */
  private _isOnShip(playerID: PlayerID): boolean {
    return this._playersInMatch.has(playerID) || this._playersAboard.has(playerID);
  }

  // AI assistance: written with Claude Code, prompted by Nick; see the PR discussion.
  /**
   * Opens or closes chat between players in the match (3.D2).
   *
   * @param active true while a meeting is active
   */
  public setMeetingActive(active: boolean): void {
    this._meetingActive = active;
    if (active) {
      this._activeMeetingsByArea.add(DEFAULT_SESSION_AREA);
    } else {
      this._activeMeetingsByArea.delete(DEFAULT_SESSION_AREA);
    }
  }

  /**
   * Finds the arcade area ID for which the given player is currently in an active match.
   *
   * @param playerID the player to look up
   * @returns the match area ID, or undefined if the player is not in any match
   */
  public getMatchAreaForPlayer(playerID: PlayerID): string | undefined {
    for (const [areaID, players] of this._playersInMatchByArea) {
      if (players.has(playerID)) {
        return areaID;
      }
    }
    return undefined;
  }

  /**
   * Finds the arcade area ID for which the given player is currently marked aboard the ship.
   *
   * @param playerID the player to look up
   * @returns the aboard area ID, or undefined if the player is not aboard any session
   */
  public getAboardAreaForPlayer(playerID: PlayerID): string | undefined {
    for (const [areaID, players] of this._playersAboardByArea) {
      if (players.has(playerID)) {
        return areaID;
      }
    }
    return undefined;
  }

  /**
   * Finds the arcade area ID for a player's active game session (match or lobby).
   *
   * @param playerID the player to look up
   * @returns the match or aboard area ID, or undefined if the player is in town
   */
  public getGameAreaForPlayer(playerID: PlayerID): string | undefined {
    return this.getMatchAreaForPlayer(playerID) ?? this.getAboardAreaForPlayer(playerID);
  }

  private _rebuildPlayersInMatch(): void {
    const before = new Set(this._playersInMatch);
    this._playersInMatch.clear();
    for (const players of this._playersInMatchByArea.values()) {
      for (const id of players) {
        this._playersInMatch.add(id);
      }
    }
    // Joining or leaving the match changes what the coordinates mean (ship or town), so the
    // speed check starts over for whoever changed.
    for (const id of before) {
      if (!this._playersInMatch.has(id)) {
        this._movementValidator.forget(id);
      }
    }
    for (const id of this._playersInMatch) {
      if (!before.has(id)) {
        this._movementValidator.forget(id);
      }
    }
  }

  private _rebuildPlayersAboard(): void {
    this._playersAboard.clear();
    for (const players of this._playersAboardByArea.values()) {
      for (const id of players) {
        this._playersAboard.add(id);
      }
    }
  }

  /**
   * Installs or clears the visibility policy for a specific arcade area.
   *
   * @param areaID the arcade area ID (or `DEFAULT_SESSION_AREA` for legacy single-session calls)
   * @param policy the visibility policy to install, or undefined to clear it
   */
  public setVisibilityPolicyForArea(areaID: string, policy: VisibilityPolicy | undefined): void {
    if (areaID === DEFAULT_SESSION_AREA) {
      this.setVisibilityPolicy(policy);
      return;
    }
    if (policy) {
      this._visibilityPoliciesByArea.set(areaID, policy);
    } else {
      this._visibilityPoliciesByArea.delete(areaID);
    }
  }

  /**
   * Replaces the list of players taking part in a specific arcade area's match, removing any
   * listed player from town interactable areas.
   *
   * @param areaID the arcade area ID
   * @param playerIDs everyone in that area's match, or [] when the match ends
   */
  public setPlayersInMatchForArea(areaID: string, playerIDs: ReadonlyArray<PlayerID>): void {
    if (playerIDs.length === 0) {
      this._playersInMatchByArea.delete(areaID);
    } else {
      this._playersInMatchByArea.set(areaID, new Set(playerIDs));
    }
    this._rebuildPlayersInMatch();
    for (const player of this._players) {
      if (this._playersInMatch.has(player.id) && player.location.interactableID) {
        this._removePlayerFromInteractable(player);
      }
    }
  }

  /**
   * Replaces the list of players marked aboard a specific arcade area's ship, removing any
   * listed player from town interactable areas.
   *
   * @param areaID the arcade area ID
   * @param playerIDs everyone aboard that area's session, or [] when the game ends
   */
  public setPlayersAboardForArea(areaID: string, playerIDs: ReadonlyArray<PlayerID>): void {
    if (playerIDs.length === 0) {
      this._playersAboardByArea.delete(areaID);
    } else {
      this._playersAboardByArea.set(areaID, new Set(playerIDs));
    }
    this._rebuildPlayersAboard();
    for (const player of this._players) {
      if (this._playersAboard.has(player.id) && player.location.interactableID) {
        this._removePlayerFromInteractable(player);
      }
    }
  }

  /**
   * Opens or closes meeting chat for a specific arcade area.
   *
   * @param areaID the arcade area ID
   * @param active true while a meeting is active in that area
   */
  public setMeetingActiveForArea(areaID: string, active: boolean): void {
    if (areaID === DEFAULT_SESSION_AREA) {
      this.setMeetingActive(active);
      return;
    }
    if (active) {
      this._activeMeetingsByArea.add(areaID);
    } else {
      this._activeMeetingsByArea.delete(areaID);
    }
  }

  /**
   * Checks whether a meeting is currently active for a specific arcade area.
   *
   * @param areaID the arcade area ID
   * @returns true if a meeting is active in that area
   */
  public isMeetingActiveForArea(areaID: string): boolean {
    if (areaID === DEFAULT_SESSION_AREA) {
      return this._meetingActive;
    }
    return this._activeMeetingsByArea.has(areaID);
  }

  /**
   * Creates an area-scoped `SessionHost` adapter so an `ImpostorArcadeArea` can manage its own
   * visibility policy, player rosters, and meeting chat independently of other arcades.
   *
   * @param areaID the arcade area ID to bind to the returned host
   * @returns a `SessionHost` scoped to `areaID`
   */
  public createSessionHostForArea(areaID: string): SessionHost {
    return {
      setVisibilityPolicy: (policy: VisibilityPolicy | undefined): void => {
        this.setVisibilityPolicyForArea(areaID, policy);
      },
      resyncPositions: (): void => {
        this.resyncPositions();
      },
      forceMove: (
        playerID: PlayerID,
        location: Partial<PlayerLocation>,
        reason: ForceMoveReason,
      ): void => {
        this.forceMove(playerID, location, reason);
      },
      sendPrivateState: (playerID: PlayerID, state: ImpostorPrivateState): void => {
        this.sendPrivateState(playerID, state);
      },
      sendTaskEffect: (effect: ImpostorTaskEffect): void => {
        this.sendTaskEffect(effect);
      },
      sendVentEffect: (
        effect: ImpostorVentEffect,
        canViewerSee?: (viewerID: PlayerID, location: PlayerLocation | undefined) => boolean,
      ): void => {
        this.sendVentEffect(effect, canViewerSee);
      },
      estimatedLocationOf: (playerID: PlayerID): PlayerLocation | undefined =>
        this.estimatedLocationOf(playerID),
      isInMatch: (playerID: PlayerID): boolean =>
        this._playersInMatchByArea.get(areaID)?.has(playerID) ?? false,
      setPlayersInMatch: (playerIDs: ReadonlyArray<PlayerID>): void => {
        this.setPlayersInMatchForArea(areaID, playerIDs);
      },
      setPlayersAboard: (playerIDs: ReadonlyArray<PlayerID>): void => {
        this.setPlayersAboardForArea(areaID, playerIDs);
      },
      setMeetingActive: (active: boolean): void => {
        this.setMeetingActiveForArea(areaID, active);
      },
    };
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Brings every client's player list in line with the current policy: sends `playerJoined` for
   * each player the client may now see but was not told about, and `playerDisconnect` for each
   * player it was told about but may no longer see. Sends nothing else, so a client never gets a
   * second `playerJoined` (its handler would add a duplicate sprite).
   *
   * A hidden player's `playerDisconnect` carries their location as of the change, which the
   * client was already sent, as long as the session resyncs right after marking the change.
   *
   * Then resends each area whose occupant list, as that client may see it, differs from the one
   * it was last sent (for example the area a player died in), and no other area.
   */
  public resyncPositions(): void {
    const areaModels = this._interactables.map(eachArea => eachArea.toModel());
    for (const [viewerID, knownIDs] of this._knownPlayersByViewer) {
      const socket = this._socketByPlayer.get(viewerID);
      if (socket) {
        for (const subject of this._players) {
          const mayReceive = this._mayReceive(viewerID, subject.id);
          if (mayReceive !== knownIDs.has(subject.id)) {
            const event = mayReceive ? 'playerJoined' : 'playerDisconnect';
            socket.emit(event, subject.toPlayerModel());
            this._recordSent(viewerID, event, subject.id);
          }
        }
        // After the player list, so an occupant who just became visible is already known
        for (const model of areaModels) {
          this._sendAreaModel(viewerID, socket, this._areaModelFor(viewerID, model));
        }
      }
    }
  }

  /**
   * Sends an area's model to the town. With no policy installed this is the starter's room
   * broadcast. With a policy installed, each connected player gets their own copy listing only
   * the occupants they may see, and only if it differs from the copy they were last sent.
   *
   * @param area the area whose model changed
   * @param skippedViewerID a player not to send it to (the client the change came from)
   */
  private _emitAreaUpdate(area: InteractableArea, skippedViewerID?: PlayerID): void {
    const model = area.toModel();
    if (!this._hasActiveVisibilityPolicy()) {
      this._broadcastEmitter.emit('interactableUpdate', model);
      const sentModel = JSON.stringify(model);
      this._sentAreasByViewer.forEach(sentByArea => sentByArea.set(model.id, sentModel));
      return;
    }
    for (const [viewerID, socket] of this._socketByPlayer) {
      const visibleModel = this._areaModelFor(viewerID, model);
      if (viewerID !== skippedViewerID) {
        this._sendAreaModel(viewerID, socket, visibleModel);
      } else {
        // The client the change came from already shows it
        this._sentAreasByViewer.get(viewerID)?.set(model.id, JSON.stringify(visibleModel));
      }
    }
  }

  /**
   * Sends one viewer their copy of an area's model, unless it is exactly the copy they were last
   * sent, and records it.
   */
  private _sendAreaModel(viewerID: PlayerID, socket: CoveyTownSocket, model: Interactable): void {
    const sentModel = JSON.stringify(model);
    const sentByArea = this._sentAreasByViewer.get(viewerID);
    if (sentByArea?.get(model.id) !== sentModel) {
      socket.emit('interactableUpdate', model);
      sentByArea?.set(model.id, sentModel);
    }
  }

  /** Records that the viewer's client was shown these areas as they stand now */
  private _recordAreasShownTo(viewerID: PlayerID, areas: InteractableArea[]): void {
    const sentByArea = this._sentAreasByViewer.get(viewerID);
    areas.forEach(eachArea =>
      sentByArea?.set(
        eachArea.id,
        JSON.stringify(this._areaModelFor(viewerID, eachArea.toModel())),
      ),
    );
  }

  /**
   * @returns a copy of the area model whose occupants are only the players the viewer may see;
   * every other field is unchanged (game state is not filtered, see the 2.B1b PR)
   */
  private _areaModelFor(viewerID: PlayerID, model: Interactable): Interactable {
    return {
      ...model,
      occupants: model.occupants.filter(eachID => this._mayReceive(viewerID, eachID)),
    };
  }

  /**
   * The interactables list for a newly joined client's `initialize` snapshot: every area, each
   * listing only the occupants the viewer may see.
   *
   * @param viewerID the player whose browser will receive the snapshot
   * @returns a model of every area, filtered for the viewer
   */
  public getInteractableModelsVisibleTo(viewerID: PlayerID): Interactable[] {
    return this._interactables.map(eachArea => this._areaModelFor(viewerID, eachArea.toModel()));
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * The single choke point for sending a player's position to other clients.
   *
   * With no policy installed this is the starter's room broadcast. With a policy installed, the
   * update goes to each connected player's own socket that the policy allows; the subject always
   * receives its own update, because the client learns its interactableID from it.
   *
   * With a policy installed, what a viewer may see can change because someone moved (limited
   * vision, EX-13), so each move also brings the two player lists involving the mover in line,
   * instead of a full resync: see `_sendMoveTo` and `_bringKnownInLine`.
   *
   * @param subject the player whose position changed
   * @param previousLocation where the subject was before this move, which every client that
   * knows the subject was sent; carried by a `playerDisconnect` so it reveals nothing new
   */
  private _emitPlayerMoved(subject: Player, previousLocation?: PlayerLocation): void {
    const model = subject.toPlayerModel();
    if (!this._sendsPerViewer(subject.id)) {
      this._emitToViewersOf(subject, 'playerMoved', model);
      return;
    }
    const lastSeenModel = { ...model, location: previousLocation ?? model.location };
    const subjectSocket = this._socketByPlayer.get(subject.id);
    // The subject always receives its own move: the client learns its interactableID from it
    subjectSocket?.emit('playerMoved', model);
    for (const other of this._players) {
      if (other.id !== subject.id) {
        const otherSocket = this._socketByPlayer.get(other.id);
        if (otherSocket) {
          this._sendMoveTo(other.id, otherSocket, model, lastSeenModel);
        }
        if (subjectSocket) {
          // The mover's own view changed too: players may have come into or gone out of sight
          this._bringKnownInLine(subject.id, subjectSocket, other);
        }
      }
    }
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Tells one viewer about a subject's move, as their player list needs it: a `playerJoined` if
   * the subject just came into sight (it carries the new position, so no `playerMoved` follows),
   * a `playerDisconnect` if the subject just went out of sight, a `playerMoved` if the viewer
   * still sees them, and nothing otherwise.
   *
   * @param viewerID the player whose browser may be told
   * @param socket the viewer's socket
   * @param model the subject's model after the move
   * @param lastSeenModel the subject's model at the position before the move
   */
  private _sendMoveTo(
    viewerID: PlayerID,
    socket: CoveyTownSocket,
    model: PlayerModel,
    lastSeenModel: PlayerModel,
  ): void {
    const mayReceive = this._mayReceive(viewerID, model.id);
    const knownIDs = this._knownPlayersByViewer.get(viewerID);
    const known = knownIDs ? knownIDs.has(model.id) : mayReceive;
    if (mayReceive && known) {
      socket.emit('playerMoved', model);
    } else if (mayReceive) {
      socket.emit('playerJoined', model);
      this._recordSent(viewerID, 'playerJoined', model.id);
    } else if (known) {
      socket.emit('playerDisconnect', lastSeenModel);
      this._recordSent(viewerID, 'playerDisconnect', model.id);
    }
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Brings one viewer's knowledge of one other player in line with what they may see now, as
   * `resyncPositions` does for every pair. The other player did not move, so a `playerDisconnect`
   * carries the position the viewer was last sent, and a `playerJoined` one they may now see.
   *
   * @param viewerID the player whose browser may be told
   * @param socket the viewer's socket
   * @param other the player the viewer may have come to see or stopped seeing
   */
  private _bringKnownInLine(viewerID: PlayerID, socket: CoveyTownSocket, other: Player): void {
    const knownIDs = this._knownPlayersByViewer.get(viewerID);
    if (!knownIDs) {
      return;
    }
    const mayReceive = this._mayReceive(viewerID, other.id);
    if (mayReceive !== knownIDs.has(other.id)) {
      const event = mayReceive ? 'playerJoined' : 'playerDisconnect';
      socket.emit(event, other.toPlayerModel());
      this._recordSent(viewerID, event, other.id);
    }
  }

  /**
   * @returns true if position events about the subject go to each socket separately (a policy is
   * installed, someone is aboard, or the subject is leaving); false for the starter's broadcast
   */
  private _sendsPerViewer(subjectID: PlayerID): boolean {
    return (
      this._hasActiveVisibilityPolicy() ||
      this._playersAboard.size > 0 ||
      this._departingAudiences.has(subjectID)
    );
  }

  /** @returns true if a legacy or area-scoped visibility policy is currently installed */
  private _hasActiveVisibilityPolicy(): boolean {
    return this._visibilityPolicy !== undefined || this._visibilityPoliciesByArea.size > 0;
  }

  /**
   * Sends an event that carries a player's model (and so their location) to the town. With no
   * policy installed this is the starter's room broadcast. With a policy installed, it goes only
   * to the sockets of players allowed to see the subject, plus the subject's own socket.
   *
   * Invariant for 2.B1: a client's player list holds exactly the players it may see. Joins and
   * disconnects are recorded per client so resyncPositions can restore it after a change.
   *
   * @param subject the player the model describes
   * @param event which event to send
   * @param model the payload, always the subject's model
   */
  private _emitToViewersOf(subject: Player, event: PositionEvent, model: PlayerModel): void {
    if (!this._sendsPerViewer(subject.id)) {
      this._broadcastEmitter.emit(event, model);
      this._knownPlayersByViewer.forEach((_knownIDs, viewerID) =>
        this._recordSent(viewerID, event, subject.id),
      );
      return;
    }
    for (const [viewerID, socket] of this._socketByPlayer) {
      if (this._mayReceive(viewerID, subject.id)) {
        socket.emit(event, model);
        this._recordSent(viewerID, event, subject.id);
      }
    }
  }

  /**
   * Updates the record of who a client was told about after it was sent an event: a join adds
   * the subject to its player list and a disconnect removes them. Moves change nothing.
   */
  private _recordSent(viewerID: PlayerID, event: PositionEvent, subjectID: PlayerID): void {
    const knownIDs = this._knownPlayersByViewer.get(viewerID);
    if (event === 'playerJoined') {
      knownIDs?.add(subjectID);
    } else if (event === 'playerDisconnect') {
      knownIDs?.delete(subjectID);
    }
  }

  /**
   * @returns true if the viewer's browser may be told about the subject's position: with no
   * policy everyone may; with one, the subject always may (the client reads its own
   * interactableID from its echoed moves) and others only if the policy allows.
   */
  private _mayReceive(viewerID: PlayerID, subjectID: PlayerID): boolean {
    if (viewerID === subjectID) {
      return true;
    }
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // A leaving player's audience was fixed before their game forgot them (see _removePlayer)
    const departingAudience = this._departingAudiences.get(subjectID);
    if (departingAudience) {
      return departingAudience.has(viewerID);
    }
    const viewerGameArea = this.getGameAreaForPlayer(viewerID);
    const subjectGameArea = this.getGameAreaForPlayer(subjectID);
    if (
      viewerGameArea !== undefined &&
      subjectGameArea !== undefined &&
      viewerGameArea !== subjectGameArea
    ) {
      return false;
    }
    const policy =
      subjectGameArea === undefined || subjectGameArea === DEFAULT_SESSION_AREA
        ? this._visibilityPolicy
        : this._visibilityPoliciesByArea.get(subjectGameArea);
    if (policy && !policy.canSee(viewerID, subjectID)) {
      return false;
    }
    return true;
  }

  /**
   * @returns true if the viewer's browser may be sent the sender's chat message (3.D2): the sender
   * always gets it back; anyone else only if they may see the sender (so the living never get a
   * ghost's message), and two players in the match only while a meeting in their area is active.
   */
  private _mayReceiveChat(viewerID: PlayerID, senderID: PlayerID): boolean {
    if (viewerID === senderID) {
      return true;
    }
    const viewerMatchArea = this.getMatchAreaForPlayer(viewerID);
    const senderMatchArea = this.getMatchAreaForPlayer(senderID);
    if (viewerMatchArea !== undefined && senderMatchArea !== undefined) {
      if (viewerMatchArea !== senderMatchArea) {
        return false;
      }
      const meetingActive = this.isMeetingActiveForArea(viewerMatchArea);
      return this._mayReceive(viewerID, senderID) && meetingActive;
    }
    return this._mayReceive(viewerID, senderID);
  }

  /**
   * The players a newly joined (or resyncing) client may be told about, for its `initialize`
   * snapshot. Always includes the viewer: the client finds itself in this list by its user ID.
   *
   * @param viewerID the player whose browser will receive the snapshot
   * @returns models of every player the viewer may see
   */
  public getPlayerModelsVisibleTo(viewerID: PlayerID): PlayerModel[] {
    return this._playersVisibleTo(viewerID).map(eachPlayer => eachPlayer.toPlayerModel());
  }

  /** @returns the players the viewer may be told about now, the viewer included */
  private _playersVisibleTo(viewerID: PlayerID): Player[] {
    return this._players.filter(eachPlayer => this._mayReceive(viewerID, eachPlayer.id));
  }

  /**
   * Removes a player from a conversation area, updating the conversation area's occupants list,
   * and emitting the appropriate message (area updated or area destroyed)
   *
   * @param player Player to remove from their current conversation area
   */
  private _removePlayerFromInteractable(player: Player): void {
    const area = this._interactables.find(
      eachArea => eachArea.id === player.location.interactableID,
    );
    if (area) {
      area.remove(player);
    }
  }

  /**
   * Creates a new conversation area in this town if there is not currently an active
   * conversation with the same ID. The conversation area ID must match the name of a
   * conversation area that exists in this town's map, and the conversation area must not
   * already have a topic set.
   *
   * If successful creating the conversation area, this method:
   *  Adds any players who are in the region defined by the conversation area to it.
   *  Notifies all players in the town that the conversation area has been updated
   *
   * @param conversationArea Information describing the conversation area to create. Ignores any
   *  occupantsById that are set on the conversation area that is passed to this method.
   *
   * @returns true if the conversation is successfully created, or false if there is no known
   * conversation area with the specified ID or if there is already an active conversation area
   * with the specified ID
   */
  public addConversationArea(conversationArea: ConversationAreaModel): boolean {
    const area = this._interactables.find(
      eachArea => eachArea.id === conversationArea.id,
    ) as ConversationArea;
    if (!area || !conversationArea.topic || area.topic) {
      return false;
    }
    area.topic = conversationArea.topic;
    area.addPlayersWithinBounds(this._players);
    this._emitAreaUpdate(area);
    return true;
  }

  /**
   * Creates a new viewing area in this town if there is not currently an active
   * viewing area with the same ID. The viewing area ID must match the name of a
   * viewing area that exists in this town's map, and the viewing area must not
   * already have a video set.
   *
   * If successful creating the viewing area, this method:
   *    Adds any players who are in the region defined by the viewing area to it
   *    Notifies all players in the town that the viewing area has been updated by
   *      emitting an interactableUpdate event
   *
   * @param viewingArea Information describing the viewing area to create.
   *
   * @returns True if the viewing area was created or false if there is no known
   * viewing area with the specified ID or if there is already an active viewing area
   * with the specified ID or if there is no video URL specified
   */
  public addViewingArea(viewingArea: ViewingAreaModel): boolean {
    const area = this._interactables.find(
      eachArea => eachArea.id === viewingArea.id,
    ) as ViewingArea;
    if (!area || !viewingArea.video || area.video) {
      return false;
    }
    area.updateModel(viewingArea);
    area.addPlayersWithinBounds(this._players);
    this._emitAreaUpdate(area);
    return true;
  }

  /**
   * Fetch a player's session based on the provided session token. Returns undefined if the
   * session token is not valid.
   *
   * @param token
   */
  public getPlayerBySessionToken(token: string): Player | undefined {
    return this.players.find(eachPlayer => eachPlayer.sessionToken === token);
  }

  /**
   * Find an interactable by its ID
   *
   * @param id
   * @returns the interactable
   * @throws Error if no such interactable exists
   */
  public getInteractable(id: string): InteractableArea {
    const ret = this._interactables.find(eachInteractable => eachInteractable.id === id);
    if (!ret) {
      throw new Error(`No such interactable ${id}`);
    }
    return ret;
  }

  /**
   * Retrieves all chat messages, optionally filtered by interactableID
   * @param interactableID optional interactableID to filter by
   */
  public getChatMessages(interactableID: string | undefined) {
    return this._chatMessages.filter(eachMessage => eachMessage.interactableID === interactableID);
  }

  /**
   * Informs all players' clients that they are about to be disconnected, and then
   * disconnects all players.
   */
  public disconnectAllPlayers(): void {
    this._broadcastEmitter.emit('townClosing');
    this._connectedSockets.forEach(eachSocket => eachSocket.disconnect(true));
  }

  /**
   * Initializes the town's state from a JSON map, setting the "interactables" property of this town
   * to instances of InteractableArea that match each interactable in the map.
   *
   * Each tilemap may contain "objects", and those objects may have properties. Towns
   * support two kinds of interactable objects: "ViewingArea" and "ConversationArea."
   * Initializing the town state from the map, then, means instantiating the corresponding objects.
   *
   * This method will throw an Error if the objects are not valid:
   * In the map file, each object is identified with a name. Names must be unique. Each object also has
   * some kind of geometry that establishes where the object is on the map. Objects must not overlap.
   *
   * @param mapFile the map file to read in, defaults to the "indoors" map in the frontend
   * @throws Error if there is no layer named "Objects" in the map, if the objects overlap or if object
   *  names are not unique
   */
  public initializeFromMap(map: ITiledMap) {
    const objectLayer = map.layers.find(
      eachLayer => eachLayer.name === 'Objects',
    ) as ITiledMapObjectLayer;
    if (!objectLayer) {
      throw new Error(`Unable to find objects layer in map`);
    }
    const viewingAreas = objectLayer.objects
      .filter(eachObject => eachObject.type === 'ViewingArea')
      .map(eachViewingAreaObject =>
        ViewingArea.fromMapObject(eachViewingAreaObject, this._broadcastEmitter),
      );

    const conversationAreas = objectLayer.objects
      .filter(eachObject => eachObject.type === 'ConversationArea')
      .map(eachConvAreaObj =>
        ConversationArea.fromMapObject(eachConvAreaObj, this._broadcastEmitter),
      );

    const gameAreas = objectLayer.objects
      .filter(eachObject => eachObject.type === 'GameArea' || eachObject.type === 'ImpostorArcade')
      .map(eachGameAreaObj => GameAreaFactory(eachGameAreaObj, this._broadcastEmitter));

    const newAreas = [...viewingAreas, ...conversationAreas, ...gameAreas];
    this._interactables = this._interactables.concat(newAreas);
    this._validateInteractables();
    // Areas announce occupants' interactableID changes and their own model changes through the
    // visibility choke point
    this._interactables.forEach(eachInteractable => {
      eachInteractable.setPlayerMovedNotifier(player => this._emitPlayerMoved(player));
      eachInteractable.setAreaChangedNotifier(area => this._emitAreaUpdate(area));
      if (eachInteractable instanceof ImpostorArcadeArea) {
        eachInteractable.setSessionHost(this.createSessionHostForArea(eachInteractable.id));
      }
    });
    // Clients already connected start with these areas empty, as a new area from the map is
    this._sentAreasByViewer.forEach((_sentByArea, viewerID) =>
      this._recordAreasShownTo(viewerID, newAreas),
    );
  }

  private _validateInteractables() {
    // Make sure that the IDs are unique
    const interactableIDs = this._interactables.map(eachInteractable => eachInteractable.id);
    if (
      interactableIDs.some(
        item => interactableIDs.indexOf(item) !== interactableIDs.lastIndexOf(item),
      )
    ) {
      throw new Error(
        `Expected all interactable IDs to be unique, but found duplicate interactable ID in ${interactableIDs}`,
      );
    }
    // Make sure that there are no overlapping objects
    for (const interactable of this._interactables) {
      for (const otherInteractable of this._interactables) {
        if (interactable !== otherInteractable && interactable.overlaps(otherInteractable)) {
          throw new Error(
            `Expected interactables not to overlap, but found overlap between ${interactable.id} and ${otherInteractable.id}`,
          );
        }
      }
    }
  }
}
