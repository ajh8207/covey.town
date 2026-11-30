import assert from 'assert';
import EventEmitter from 'events';
import _ from 'lodash';
import { nanoid } from 'nanoid';
import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import TypedEmitter from 'typed-emitter';
import Interactable from '../components/Town/Interactable';
import ConversationArea from '../components/Town/interactables/ConversationArea';
import GameArea from '../components/Town/interactables/GameArea';
import ViewingArea from '../components/Town/interactables/ViewingArea';
import { LoginController } from '../contexts/LoginControllerContext';
import { TownsService, TownsServiceClient } from '../generated/client';
import useTownController from '../hooks/useTownController';
import {
  ChatMessage,
  CoveyTownSocket,
  ForceMovePayload,
  GameState,
  ImpostorPrivateState,
  ImpostorTaskEffect,
  ImpostorVentEffect,
  Interactable as InteractableAreaModel,
  InteractableCommand,
  InteractableCommandBase,
  InteractableCommandResponse,
  InteractableID,
  PlayerID,
  PlayerLocation,
  TownSettingsUpdate,
  ViewingArea as ViewingAreaModel,
} from '../types/CoveyTownSocket';
import {
  isConnectFourArea,
  isConversationArea,
  isImpostorArea,
  isTicTacToeArea,
  isViewingArea,
} from '../types/TypeUtils';
import ConnectFourAreaController from './interactable/ConnectFourAreaController';
import ConversationAreaController from './interactable/ConversationAreaController';
import AudioPolicy, { canHear, noAudioPolicy } from './impostor/audio/AudioPolicy';
import DebugAudioPolicy, { debugAudioEnabled } from './impostor/audio/DebugAudioPolicy';
import { HEARING_RADIUS_PX } from './video/SpatialMix';
import MovementHeartbeat, { LocationSource } from './impostor/MovementHeartbeat';
import GameAreaController, { GameEventTypes } from './interactable/GameAreaController';
import ImpostorSessionController from './interactable/ImpostorSessionController';
import InteractableAreaController, {
  BaseInteractableEventMap,
  GenericInteractableAreaController,
} from './interactable/InteractableAreaController';
import TicTacToeAreaController from './interactable/TicTacToeAreaController';
import ViewingAreaController from './interactable/ViewingAreaController';
import PlayerController from './PlayerController';

const CALCULATE_NEARBY_PLAYERS_DELAY_MS = 300;
const SOCKET_COMMAND_TIMEOUT_MS = 5000;

export type ConnectionProperties = {
  userName: string;
  townID: string;
  loginController: LoginController;
};

/**
 * The TownController emits these events. Components may subscribe to these events
 * by calling the `addListener` method on a TownController
 */
export type TownEvents = {
  /**
   * An event that indicates that the TownController is now connected to the townService
   * @param providerVideoToken a secret token that can be used to connect to the video service
   */
  connect: (providerVideoToken: string) => void;
  /**
   * An event that indicates that the TownController has been disconnected from the townService
   */
  disconnect: () => void;
  /**
   * An event that indicates that the town settings have been updated. This event is dispatched
   * before updating the properties of this TownController; clients may find the new settings in the parameter
   */
  townSettingsUpdated: (newTownSettings: TownSettingsUpdate) => void;
  /**
   * An event that indicates that the set of players in the town has changed. This event is dispatched
   * before updating the proeprties of this TownController; clients will find the new players in the parameter
   */
  playersChanged: (newPlayers: PlayerController[]) => void;

  /**
   * An event that indicates that a player has moved. This event is dispatched after updating the player's location -
   * the new location can be found on the PlayerController.
   */
  playerMoved: (movedPlayer: PlayerController) => void;

  /**
   * An event that indicates that who can hear whom may have changed for a reason other than
   * movement, e.g. a player died or a meeting started or ended.
   */
  audioPolicyChanged: () => void;

  /**
   * An event that indicates private Impostor game state was received for this player.
   */
  impostorPrivateUpdate: (privateState: ImpostorPrivateState) => void;

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Another crewmate's visual task is playing (a scan, asteroid shots, garbage leaving Storage);
   * the ship scene shows it.
   */
  impostorTaskEffect: (effect: ImpostorTaskEffect) => void;

  /**
   * Another player entered or exited a vent; the ship scene plays the vent open/close animation.
   */
  impostorVentEffect: (effect: ImpostorVentEffect) => void;

  /**
   * An event that indicates the server moved our player (a meeting, a kill, or a spawn). The
   * listener, the ship scene, must move our sprite to `location` (a missing field means "keep
   * the current value") and then call `TownController.ackForceMove(seq)`. Until it does, the
   * server ignores our movement, or for 2 seconds if the acknowledgement is lost.
   */
  forceMove: (payload: ForceMovePayload) => void;

  /**
   * An event that requests launching the Impostor ship scene.
   */
  launchImpostorShip: (sessionController?: ImpostorSessionController) => void;

  /**
   * An event that requests exiting the Impostor ship scene.
   */
  exitImpostorShip: () => void;

  /**
   * An event that indicates that the set of active interactable areas has changed. This event is dispatched
   * after updating the set of interactable areas - the new set of interactable areas can be found on the TownController.
   */
  interactableAreasChanged: () => void;

  /**
   * An event that indicates that a new chat message has been received, which is the parameter passed to the listener
   */
  chatMessage: (message: ChatMessage) => void;
  /**
   * An event that indicates that the 2D game is now paused. Pausing the game should, if nothing else,
   * release all key listeners, so that text entry is possible
   */
  pause: () => void;
  /**
   * An event that indicates that the 2D game should now be unpaused (resumed).
   */
  unPause: () => void;
  /**
   * An event that indicates that the player is now interacting with a different interactable
   * @param typeName the type of interactable
   * @param obj the interactable that is being interacted with
   */
  interact: <T extends Interactable>(typeName: T['name'], obj: T) => void;
};

/**
 * The (frontend) TownController manages the communication between the frontend
 * and the backend. When a player join a town, a new TownController is created,
 * and frontend components can register to receive events (@see CoveyTownEvents).
 *
 * To access the TownController from a React component, use the
 * useTownController hook (@see useTownController). While the town controller
 * can be directly used by React components, it is generally preferable to use the various hooks
 * defined in this file (e.g. @see usePlayers, @see useConversationAreas), which will automatically
 * subscribe to updates to their respective data, triggering the React component that consumes them
 * to re-render when the underlying data changes.
 *
 */
export default class TownController extends (EventEmitter as new () => TypedEmitter<TownEvents>) {
  /** The socket connection to the townsService. Messages emitted here
   * are received by the TownController in that service.
   */
  private _socket: CoveyTownSocket;

  /**
   * The REST API client to access the townsService
   */
  private _townsService: TownsService;

  /**
   * The login controller is used by the frontend application to manage logging in to a town,
   * and is also used to log out of a town.
   */
  private _loginController: LoginController;

  /**
   * The current list of players in the town. Adding or removing players might replace the array
   * with a new one; clients should take note not to retain stale references.
   */
  private _playersInternal: PlayerController[] = [];

  /**
   * The current list of interactable areas in the town. Adding or removing interactable areas might replace the array.
   */
  private _interactableControllers: InteractableAreaController<
    BaseInteractableEventMap,
    InteractableAreaModel
  >[] = [];

  /**
   * The friendly name of the current town, set only once this TownController is connected to the townsService
   */
  private _friendlyNameInternal?: string;

  /**
   * The town ID of the current town, generated by the backend townsService and used to uniquely identify this town with the
   * server and other players
   */
  private readonly _townID: string;

  /**
   * If true, then this town's friendlyName and townID are included in the public listing of active towns.
   * Changes to this variable do not influence the behavior of the server, it must be changed through the townsService API client
   */
  private _townIsPubliclyListedInternal = false;

  /**
   * The username of the player whose browser created this TownController
   */
  private readonly _userName: string;

  /**
   * The user ID of the player whose browser created this TownController. The user ID is set by the backend townsService, and
   * is only available after the service is connected.
   */
  private _userID?: string;

  /**
   * A reference to the Player object that represents the player whose browser created this TownController.
   */
  private _ourPlayer?: PlayerController;

  private _inShipScene = false;

  private _activeSessionController?: ImpostorSessionController;

  /**
   * A secret token that is provided by the townsService when we connect, and is needed
   * for authenticating future API calls as being from the same user who created this TownController.
   */
  private _sessionToken?: string;

  /**
   * A secret token that is provided by the townsService when we connect, and can be used to connect
   * to a third-party video conferecing service.
   */
  private _providerVideoToken?: string;

  /**
   * A flag indicating whether the current 2D game is paused, or not. Pausing the game will prevent it from updating,
   * and will also release any key bindings, allowing all keys to be used for text entry or other purposes.
   */
  private _paused = false;

  /**
   * An event emitter that broadcasts interactable-specific events
   */
  private _interactableEmitter = new EventEmitter();

  /**
   * Decides who is a ghost and whether a meeting is in progress, which @see nearbyPlayers uses to
   * choose whose audio and video to play.
   */
  private _audioPolicy: AudioPolicy = noAudioPolicy;

  /** Re-sends our position every 100 ms while we walk, between start/stopMovementHeartbeat */
  private _movementHeartbeat = new MovementHeartbeat(location => this.emitMovement(location));

  public constructor({ userName, townID, loginController }: ConnectionProperties) {
    super();
    this._townID = townID;
    this._userName = userName;
    this._loginController = loginController;

    /*
        The event emitter will show a warning if more than this number of listeners are registered, as it
        may indicate a leak (listeners that should de-register not de-registering). The default is 10; we expect
        more than 10 listeners because each conversation area might be its own listener, and there are more than 10
        */
    this.setMaxListeners(30);

    const url = process.env.NEXT_PUBLIC_TOWNS_SERVICE_URL;
    assert(url);
    this._socket = io(url, { auth: { userName, townID } });
    this._townsService = new TownsServiceClient({ BASE: url }).towns;
    this.registerSocketListeners();

    // 1.D1 spike only: NEXT_PUBLIC_DEBUG_AUDIO=true makes "ghost*" usernames ghosts, and
    // coveyDebugAudio.meeting(true) in the console starts a meeting in this browser
    if (debugAudioEnabled(process.env.NEXT_PUBLIC_DEBUG_AUDIO)) {
      const debugPolicy = new DebugAudioPolicy(
        () => this.players,
        () => this.emit('audioPolicyChanged'),
      );
      this.audioPolicy = debugPolicy;
      if (typeof window !== 'undefined') {
        (window as unknown as Record<string, unknown>).coveyDebugAudio = {
          meeting: (active: boolean) => debugPolicy.setMeeting(active),
        };
      }
    }
  }

  public get audioPolicy(): AudioPolicy {
    return this._audioPolicy;
  }

  public set audioPolicy(policy: AudioPolicy) {
    this._audioPolicy = policy;
    this.emit('audioPolicyChanged');
  }

  public get sessionToken() {
    return this._sessionToken || '';
  }

  public get userID() {
    const id = this._userID;
    assert(id);
    return id;
  }

  public get townIsPubliclyListed() {
    return this._townIsPubliclyListedInternal;
  }

  private set _townIsPubliclyListed(newSetting: boolean) {
    this._townIsPubliclyListedInternal = newSetting;
    this.emit('townSettingsUpdated', { isPubliclyListed: newSetting });
  }

  public get providerVideoToken() {
    const token = this._providerVideoToken;
    assert(token);
    return token;
  }

  public get userName() {
    return this._userName;
  }

  public get friendlyName() {
    const friendlyName = this._friendlyNameInternal;
    assert(friendlyName);
    return friendlyName;
  }

  private set _friendlyName(newFriendlyName: string) {
    this._friendlyNameInternal = newFriendlyName;
    this.emit('townSettingsUpdated', { friendlyName: newFriendlyName });
  }

  public get paused() {
    return this._paused;
  }

  public get ourPlayer() {
    const ret = this._ourPlayer;
    assert(ret);
    return ret;
  }

  public get townID() {
    return this._townID;
  }

  public pause(): void {
    if (!this._paused) {
      this._paused = true;
      this.emit('pause');
    }
  }

  public unPause(): void {
    if (this._paused) {
      this._paused = false;
      this.emit('unPause');
    }
  }

  public get players(): PlayerController[] {
    return this._playersInternal;
  }

  private set _players(newPlayers: PlayerController[]) {
    this.emit('playersChanged', newPlayers);
    this._playersInternal = newPlayers;
  }

  public getPlayer(id: PlayerID) {
    const ret = this._playersInternal.find(eachPlayer => eachPlayer.id === id);
    assert(ret);
    return ret;
  }

  public get conversationAreas(): ConversationAreaController[] {
    const ret = this._interactableControllers.filter(
      eachInteractable => eachInteractable instanceof ConversationAreaController,
    );
    return ret as ConversationAreaController[];
  }

  public get interactableEmitter() {
    return this._interactableEmitter;
  }

  public get viewingAreas() {
    const ret = this._interactableControllers.filter(
      eachInteractable => eachInteractable instanceof ViewingAreaController,
    );
    return ret as ViewingAreaController[];
  }

  public get gameAreas() {
    const ret = this._interactableControllers.filter(
      eachInteractable => eachInteractable instanceof GameAreaController,
    );
    return ret as GameAreaController<GameState, GameEventTypes>[];
  }

  /**
   * Begin interacting with an interactable object. Emits an event to all listeners.
   * @param interactedObj
   */
  public interact<T extends Interactable>(interactedObj: T) {
    this._interactableEmitter.emit(interactedObj.getType(), interactedObj);
  }

  /**
   * End interacting with an interactable object. Emits an event to all listeners.
   * @param objectNoLongerInteracting
   */
  public interactEnd(objectNoLongerInteracting: Interactable) {
    this._interactableEmitter.emit('endInteraction', objectNoLongerInteracting);
  }

  /**
   * Returns true if our player is currently in the Impostor ship scene.
   */
  public get inShipScene(): boolean {
    return this._inShipScene;
  }

  public get activeSessionController(): ImpostorSessionController | undefined {
    return this._activeSessionController;
  }

  /**
   * Closes the active interactable modal and emits the event to launch the Impostor ship scene.
   */
  public launchShipScene(sessionController?: ImpostorSessionController) {
    this._inShipScene = true;
    this._activeSessionController = sessionController;
    this._interactableEmitter.emit('endInteraction');
    this.emit('launchImpostorShip', sessionController);
  }

  /**
   * Emits the event to exit the Impostor ship scene and return to town.
   */
  public exitShipScene() {
    this._inShipScene = false;
    this._activeSessionController = undefined;
    this.emit('exitImpostorShip');
  }

  public async getChatMessages(_interactableID: string | undefined): Promise<ChatMessage[]> {
    const rawResponse = await this._townsService.getChatMessages(
      this._townID,
      this.sessionToken,
      _interactableID,
    );
    return rawResponse.map(eachMessage => ({
      ...eachMessage,
      dateCreated: new Date(eachMessage.dateCreated),
    }));
  }

  /**
   * Registers listeners for the events that can come from the server to our socket
   */
  registerSocketListeners() {
    /**
     * On chat messages, forward the messages to listeners who subscribe to the controller's events
     */
    this._socket.on('chatMessage', message => {
      this.emit('chatMessage', message);
    });

    /**
     * On changes to town settings, update the local state and emit a townSettingsUpdated event to
     * the controller's event listeners
     */
    this._socket.on('townSettingsUpdated', update => {
      const newFriendlyName = update.friendlyName;
      if (newFriendlyName !== undefined) {
        this._friendlyName = newFriendlyName;
      }
      if (update.isPubliclyListed !== undefined) {
        this._townIsPubliclyListed = update.isPubliclyListed;
      }
    });
    /**
     * On town closing events, emit a disconnect message to the controller's event listeners, and
     * return to the login screen
     */
    this._socket.on('townClosing', () => {
      this.emit('disconnect');
      this._loginController.setTownController(null);
    });
    /**
     * When a new player joins the town, update our local state of players in the town and notify
     * the controller's event listeners that the player has moved to their starting location.
     *
     * Note that setting the players array will also emit an event that the players in the town have changed.
     */
    this._socket.on('playerJoined', newPlayer => {
      const newPlayerObj = PlayerController.fromPlayerModel(newPlayer);
      this._players = this.players.concat([newPlayerObj]);
      this.emit('playerMoved', newPlayerObj);
    });
    /**
     * When a player disconnects from the town, update local state
     *
     * Note that setting the players array will also emit an event that the players in the town have changed.
     */
    this._socket.on('playerDisconnect', disconnectedPlayer => {
      this._players = this.players.filter(eachPlayer => eachPlayer.id !== disconnectedPlayer.id);
    });
    /**
     * When a player moves, update local state and emit an event to the controller's event listeners
     */
    this._socket.on('playerMoved', movedPlayer => {
      const playerToUpdate = this.players.find(eachPlayer => eachPlayer.id === movedPlayer.id);
      if (playerToUpdate) {
        if (playerToUpdate === this._ourPlayer) {
          /*
           * If we are told that WE moved, we shouldn't update our x,y because it's probably lagging behind
           * real time. However: we SHOULD update our interactable ID, because its value is managed by the server
           */
          playerToUpdate.location.interactableID = movedPlayer.location.interactableID;
        } else {
          playerToUpdate.location = movedPlayer.location;
        }
        this.emit('playerMoved', playerToUpdate);
      }
    });

    /**
     * When an interactable's state changes, push that update into the relevant controller
     *
     * If an interactable area transitions from active to inactive (or inactive to active), this handler will emit
     * an interactableAreasChanged event to listeners of this TownController.
     *
     * If the update changes properties of the interactable, the interactable is also expected to emit its own
     * events.
     */
    this._socket.on('interactableUpdate', interactable => {
      try {
        const controller = this._interactableControllers.find(c => c.id === interactable.id);
        if (controller) {
          const activeBefore = controller.isActive();
          controller.updateFrom(interactable, this._playersByIDs(interactable.occupants));
          const activeNow = controller.isActive();
          if (activeBefore !== activeNow) {
            this.emit('interactableAreasChanged');
          }
        }
      } catch (err) {
        console.error('Error updating interactable', interactable);
        console.trace(err);
      }
    });

    /**
     * When private Impostor state is received, emit it to controller listeners
     */
    this._socket.on('impostorPrivateUpdate', privateState => {
      this.emit('impostorPrivateUpdate', privateState);
    });

    /** Another crewmate's visual task: pass it on to the ship scene, which shows it. */
    this._socket.on('impostorTaskEffect', effect => {
      this.emit('impostorTaskEffect', effect);
    });

    /** An Impostor entered or exited a vent: pass it on to the ship scene to animate. */
    this._socket.on('impostorVentEffect', effect => {
      this.emit('impostorVentEffect', effect);
    });

    /**
     * When the server moves our player, pass it on to the listeners (the ship scene). The server
     * sends this to us alone. Nothing is applied here: the scene owns the sprite and must
     * acknowledge with ackForceMove once it has moved it.
     */
    this._socket.on('forceMove', payload => {
      this.emit('forceMove', payload);
    });
  }

  /**
   * Tells the server our player has applied a forced move, so it accepts our movement again.
   *
   * @param seq the `seq` of the `forceMove` event being acknowledged
   */
  public ackForceMove(seq: number) {
    this._socket.emit('forceMoveAck', seq);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Starts re-sending our position every 100 ms while we walk (through emitMovement), so the
   * server's estimate of where we are stays fresh during a match. Meant to be called when the
   * ship opens, usually with no argument: `startMovementHeartbeat()`. Starting again while
   * running only switches the location source; it never starts a second timer.
   *
   * While the server awaits a forceMoveAck it ignores these sends; after the ack the next tick
   * sends the newest position, so nothing from before the forced move is replayed.
   *
   * @param currentLocation optional. Left out, each tick re-sends ourPlayer.location, which
   * emitMovement keeps current, so it is as fresh as the scene's last emitMovement call. Given,
   * each tick sends the location it returns instead (for example the sprite's position, for a
   * scene that calls emitMovement only when the direction changes).
   */
  public startMovementHeartbeat(currentLocation?: LocationSource) {
    this._movementHeartbeat.start(currentLocation ?? (() => this._ourPlayer?.location));
  }

  /** Stops the movement heartbeat (when the ship closes). Safe to call when it is not running. */
  public stopMovementHeartbeat() {
    this._movementHeartbeat.stop();
  }

  /**
   * Emit a movement event for the current player, updating the state locally and
   * also notifying the townService that our player moved.
   *
   * Note: it is the responsibility of the townService to set the 'interactableID' parameter
   * of the player's location, and any interactableID set here may be overwritten by the townService
   *
   * @param newLocation
   */
  public emitMovement(newLocation: PlayerLocation) {
    this._socket.emit('playerMovement', newLocation);
    const ourPlayer = this._ourPlayer;
    assert(ourPlayer);
    ourPlayer.location = newLocation;
    this.emit('playerMoved', ourPlayer);
  }

  /**
   * Emit a chat message to the townService
   *
   * @param message
   */
  public emitChatMessage(message: ChatMessage) {
    this._socket.emit('chatMessage', message);
  }

  /**
   * Sends an InteractableArea command to the townService. Returns a promise that resolves
   * when the command is acknowledged by the server.
   *
   * If the command is not acknowledged within SOCKET_COMMAND_TIMEOUT_MS, the promise will reject.
   *
   * If the command is acknowledged successfully, the promise will resolve with the payload of the response.
   *
   * If the command is acknowledged with an error, the promise will reject with the error.
   *
   * @param interactableID ID of the interactable area to send the command to
   * @param command The command to send @see InteractableCommand
   * @returns A promise for the InteractableResponse corresponding to the command
   *
   **/
  public async sendInteractableCommand<CommandType extends InteractableCommand>(
    interactableID: InteractableID,
    command: CommandType,
  ): Promise<InteractableCommandResponse<CommandType>['payload']> {
    const commandMessage: InteractableCommand & InteractableCommandBase = {
      ...command,
      commandID: nanoid(),
      interactableID: interactableID,
    };
    return new Promise((resolve, reject) => {
      const watchdog = setTimeout(() => {
        reject('Command timed out');
      }, SOCKET_COMMAND_TIMEOUT_MS);

      const ackListener = (response: InteractableCommandResponse<CommandType>) => {
        if (response.commandID === commandMessage.commandID) {
          clearTimeout(watchdog);
          this._socket.off('commandResponse', ackListener);
          if (response.error) {
            reject(response.error);
          } else {
            resolve(response.payload);
          }
        }
      };
      this._socket.on('commandResponse', ackListener);
      this._socket.emit('interactableCommand', commandMessage);
    });
  }

  /**
   * Update the settings of the current town. Sends the request to update the settings to the townService,
   * and does not update the local model. If the update is successful, then the townService will inform us
   * of the updated settings. Throws an error if the request is not successful.
   *
   * @param roomUpdatePassword
   * @param updatedSettings
   */
  async updateTown(
    roomUpdatePassword: string,
    updatedSettings: { isPubliclyListed: boolean; friendlyName: string },
  ) {
    await this._townsService.updateTown(this._townID, roomUpdatePassword, updatedSettings);
  }

  /**
   * Delete the current town. Sends the request to the townService, and sends an error if the request is
   * not successful
   *
   * @param roomUpdatePassword
   */
  async deleteTown(roomUpdatePassword: string) {
    await this._townsService.deleteTown(this._townID, roomUpdatePassword);
  }

  /**
   * Create a new conversation area, sending the request to the townService. Throws an error if the request
   * is not successful. Does not immediately update local state about the new conversation area - it will be
   * updated once the townService creates the area and emits an interactableUpdate
   *
   * @param newArea
   */
  async createConversationArea(newArea: { topic?: string; id: string; occupants: Array<string> }) {
    await this._townsService.createConversationArea(this.townID, this.sessionToken, newArea);
  }

  /**
   * Create a new viewing area, sending the request to the townService. Throws an error if the request
   * is not successful. Does not immediately update local state about the new viewing area - it will be
   * updated once the townService creates the area and emits an interactableUpdate
   *
   * @param newArea
   */
  async createViewingArea(newArea: Omit<ViewingAreaModel, 'type'>) {
    await this._townsService.createViewingArea(this.townID, this.sessionToken, newArea);
  }

  /**
   * Disconnect from the town, notifying the townService that we are leaving and returning
   * to the login page
   */
  public disconnect() {
    this._movementHeartbeat.stop();
    this._socket.disconnect();
    this._loginController.setTownController(null);
  }

  /**
   * Connect to the townService. Throws an error if it is unable to connect
   * @returns
   */
  public async connect() {
    /*
         The connection is only valid if we receive an 'initialize' callback, and is invalid if the disconnect
         handler is called. Wrap the return of connect in a promise that is resolved upon initialize or rejected
         upon disconnect.
         */
    return new Promise<void>((resolve, reject) => {
      this._socket.connect();
      this._socket.on('initialize', initialData => {
        this._providerVideoToken = initialData.providerVideoToken;
        this._friendlyNameInternal = initialData.friendlyName;
        this._townIsPubliclyListedInternal = initialData.isPubliclyListed;
        this._sessionToken = initialData.sessionToken;
        this._players = initialData.currentPlayers.map(eachPlayerModel =>
          PlayerController.fromPlayerModel(eachPlayerModel),
        );

        this._interactableControllers = [];
        initialData.interactables.forEach(eachInteractable => {
          if (isConversationArea(eachInteractable)) {
            this._interactableControllers.push(
              ConversationAreaController.fromConversationAreaModel(
                eachInteractable,
                this._playersByIDs.bind(this),
              ),
            );
          } else if (isViewingArea(eachInteractable)) {
            this._interactableControllers.push(new ViewingAreaController(eachInteractable));
          } else if (isTicTacToeArea(eachInteractable)) {
            this._interactableControllers.push(
              new TicTacToeAreaController(eachInteractable.id, eachInteractable, this),
            );
          } else if (isConnectFourArea(eachInteractable)) {
            this._interactableControllers.push(
              new ConnectFourAreaController(eachInteractable.id, eachInteractable, this),
            );
          } else if (isImpostorArea(eachInteractable)) {
            this._interactableControllers.push(
              new ImpostorSessionController(eachInteractable.id, eachInteractable, this),
            );
          }
        });
        this._userID = initialData.userID;
        this._ourPlayer = this.players.find(eachPlayer => eachPlayer.id == this.userID);
        this.emit('connect', initialData.providerVideoToken);
        resolve();
      });
      this._socket.on('disconnect', () => {
        reject(new Error('Invalid town ID'));
      });
    });
  }

  /**
   * Retrieve the viewing area controller that corresponds to a viewingAreaModel, creating one if necessary
   *
   * @param viewingArea
   * @returns
   */
  public getViewingAreaController(viewingArea: ViewingArea): ViewingAreaController {
    const existingController = this._interactableControllers.find(
      eachExistingArea => eachExistingArea.id === viewingArea.name,
    );
    if (existingController instanceof ViewingAreaController) {
      return existingController;
    } else {
      throw new Error(`No such viewing area controller ${existingController}`);
    }
  }

  public getConversationAreaController(
    converationArea: ConversationArea,
  ): ConversationAreaController {
    const existingController = this._interactableControllers.find(
      eachExistingArea => eachExistingArea.id === converationArea.name,
    );
    if (existingController instanceof ConversationAreaController) {
      return existingController;
    } else {
      throw new Error(`No such viewing area controller ${existingController}`);
    }
  }

  /**
   * Retrives the game area controller corresponding to a game area by ID, or
   * throws an error if the game area controller does not exist
   *
   * @param gameArea
   * @returns
   */
  public getGameAreaController<GameType extends GameState, EventsType extends GameEventTypes>(
    gameArea: GameArea,
  ): GameAreaController<GameType, EventsType> {
    const existingController = this._interactableControllers.find(
      eachExistingArea => eachExistingArea.id === gameArea.name,
    );
    if (existingController instanceof GameAreaController) {
      return existingController as GameAreaController<GameType, EventsType>;
    } else {
      throw new Error('Game area controller not created');
    }
  }

  /**
   * Emit a viewing area update to the townService
   * @param viewingArea The Viewing Area Controller that is updated and should be emitted
   *    with the event
   */
  public emitViewingAreaUpdate(viewingArea: ViewingAreaController) {
    this._socket.emit('interactableUpdate', viewingArea.toInteractableAreaModel());
  }

  /**
   * Determine which players are "nearby" -- that they should be included in our video call.
   * The audio policy can exclude ghosts and, during a meeting, include everyone (@see canHear).
   */
  public nearbyPlayers(): PlayerController[] {
    const isNearby = (p: PlayerController) => {
      if (p.location && this.ourPlayer.location) {
        if (this.ourPlayer.location.interactableID || p.location.interactableID) {
          return p.location.interactableID === this.ourPlayer.location.interactableID;
        }
        const dx = p.location.x - this.ourPlayer.location.x;
        const dy = p.location.y - this.ourPlayer.location.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        // AI assistance (Claude Code, prompted by Kush): was 80 px; voices now fade with distance
        // (SpatialMix) and are silent only at the edge of this wider range
        return d < HEARING_RADIUS_PX;
      }
      return false;
    };
    return this.players.filter(p => canHear(this.ourPlayer, p, this._audioPolicy, isNearby));
  }

  private _playersByIDs(playerIDs: string[]): PlayerController[] {
    return this._playersInternal.filter(eachPlayer => playerIDs.includes(eachPlayer.id));
  }
}

/**
 * A react hook to retrieve the settings for this town
 *
 * This hook will cause components that use it to re-render when the settings change.
 *
 * This hook relies on the TownControllerContext.
 * @returns an object with the properties "friendlyName" and "isPubliclyListed",
 *  representing the current settings of the current town
 */
export function useTownSettings() {
  const townController = useTownController();
  const [friendlyName, setFriendlyName] = useState<string>(townController.friendlyName);
  const [isPubliclyListed, setIsPubliclyListed] = useState<boolean>(
    townController.townIsPubliclyListed,
  );
  useEffect(() => {
    const updateTownSettings = (update: TownSettingsUpdate) => {
      const newName = update.friendlyName;
      const newPublicSetting = update.isPubliclyListed;
      if (newName !== undefined) {
        setFriendlyName(newName);
      }
      if (newPublicSetting !== undefined) {
        setIsPubliclyListed(newPublicSetting);
      }
    };
    townController.addListener('townSettingsUpdated', updateTownSettings);
    return () => {
      townController.removeListener('townSettingsUpdated', updateTownSettings);
    };
  }, [townController]);
  return { friendlyName, isPubliclyListed };
}

/**
 * A react hook to retrieve an interactable area controller
 *
 * This function will throw an error if the interactable area controller does not exist.
 *
 * This hook relies on the TownControllerContext.
 *
 * @param interactableAreaID The ID of the interactable area to retrieve the controller for
 * @throws Error if there is no interactable area controller matching the specified ID
 */
export function useInteractableAreaController<T>(interactableAreaID: string): T {
  const townController = useTownController();
  const gameAreaController = townController.gameAreas.find(
    eachArea => eachArea.id == interactableAreaID,
  );
  if (!gameAreaController) {
    //Look for a viewing area
    const viewingAreaController = townController.viewingAreas.find(
      eachArea => eachArea.id == interactableAreaID,
    );
    if (viewingAreaController) {
      return viewingAreaController as unknown as T;
    }
    throw new Error(`Requested interactable area ${interactableAreaID} does not exist`);
  }
  return gameAreaController as unknown as T;
}

/**
 * A react hook to retrieve the active conversation areas. This hook will re-render any components
 * that use it when the set of conversation areas changes. It does *not* re-render its dependent components
 * when the state of one of those areas changes - if that is desired, @see useConversationAreaTopic and @see useConversationAreaOccupants
 *
 * This hook relies on the TownControllerContext.
 *
 * @returns the list of conversation area controllers that are currently "active"
 */
export function useActiveConversationAreas(): ConversationAreaController[] {
  const townController = useTownController();
  const [conversationAreas, setConversationAreas] = useState<ConversationAreaController[]>(
    townController.conversationAreas.filter(eachArea => !eachArea.isEmpty()),
  );
  useEffect(() => {
    const updater = () => {
      const allAreas = townController.conversationAreas;
      setConversationAreas(allAreas.filter(eachArea => !eachArea.isEmpty()));
    };
    townController.addListener('interactableAreasChanged', updater);
    return () => {
      townController.removeListener('interactableAreasChanged', updater);
    };
  }, [townController, setConversationAreas]);
  return conversationAreas;
}

/**
 * A react hook to retrieve the active interactable areas. This hook will re-render any components
 * that use it when the set of interactable areas changes. It does *not* re-render its dependent components
 * when the state of one of those areas changes - if that is desired, see the events that are emitted
 * by each interactable area controller.
 *
 * This hook relies on the TownControllerContext.
 *
 * @returns the list of interactable area controllers that are currently "active"
 */
export function useActiveInteractableAreas(): GenericInteractableAreaController[] {
  const townController = useTownController();
  const [interactableAreas, setInteractableAreas] = useState<GenericInteractableAreaController[]>(
    (townController.gameAreas as GenericInteractableAreaController[])
      .concat(townController.conversationAreas, townController.viewingAreas)
      .filter(eachArea => eachArea.isActive()),
  );
  useEffect(() => {
    const updater = () => {
      const allAreas = (townController.gameAreas as GenericInteractableAreaController[]).concat(
        townController.conversationAreas,
        townController.viewingAreas,
      );
      setInteractableAreas(allAreas.filter(eachArea => eachArea.isActive()));
    };
    townController.addListener('interactableAreasChanged', updater);
    return () => {
      townController.removeListener('interactableAreasChanged', updater);
    };
  }, [townController]);
  return interactableAreas;
}

/**
 * A react hook to retrieve the active interactable areas. This hook will re-render any components
 * that use it when the set of interactable areas changes. It does *not* re-render its dependent components
 * when the state of one of those areas changes - if that is desired, see the events that are emitted
 * by each interactable area controller.
 *
 * This hook relies on the TownControllerContext.
 *
 * @returns the list of interactable area controllers that are currently "active"
 */
export function useActiveInteractableAreasSortedByOccupancyAndName(): GenericInteractableAreaController[] {
  const townController = useTownController();
  type InteractableAreaReadAheadOccupancy = {
    area: GenericInteractableAreaController;
    occupancy: number;
    updater?: (newOccupants: PlayerController[]) => void;
  };

  const [interactableAreas, setInteractableAreas] = useState<InteractableAreaReadAheadOccupancy[]>(
    (townController.gameAreas as GenericInteractableAreaController[])
      .concat(townController.conversationAreas, townController.viewingAreas)
      .filter(eachArea => eachArea.isActive())
      .map(area => ({ area, occupancy: area.occupants.length })),
  );

  useEffect(() => {
    const interactableAreaSorter = (
      a: InteractableAreaReadAheadOccupancy,
      b: InteractableAreaReadAheadOccupancy,
    ) => {
      if (a.occupancy === b.occupancy)
        return a.area.friendlyName.localeCompare(b.area.friendlyName, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
      return b.area.occupants.length - a.area.occupants.length;
    };

    const onAreaSetChanged = () => {
      const allAreas = (townController.gameAreas as GenericInteractableAreaController[]).concat(
        townController.conversationAreas,
        townController.viewingAreas,
      );
      const activeAreas = allAreas.filter(eachArea => eachArea.isActive());
      // Update the areas, *and* the occupancy listeners by comparing the new set of areas to the old set
      setInteractableAreas(prevAreaPairs => {
        const newAreaPairs = [...prevAreaPairs]; //Copy the old set of areas
        const prevAreas = prevAreaPairs.map(eachAreaOccupancyPair => eachAreaOccupancyPair.area);
        //Find newly added areas, need to add listeners for them
        const newAreas = activeAreas.filter(eachActiveArea => !prevAreas.includes(eachActiveArea));
        //Create listeners for the new areas and add then to the new set of area-pairs
        newAreas.forEach(area => {
          // Listener for the area needs to use the "newOccupants" parameter to update the state
          const listener = (newOccupants: PlayerController[]) => {
            setInteractableAreas(areaUpdaterPrevAreas => {
              //Update our local state with the new occupancy
              const updatedPairs = areaUpdaterPrevAreas.map(eachPair => {
                //Find the area that was updated, and update its occupancy
                if (eachPair.area === area) {
                  return { ...eachPair, occupancy: newOccupants.length };
                }
                //Otherwise, return the old area, no change
                return eachPair;
              });
              // Sort the areas by occupancy and name
              updatedPairs.sort(interactableAreaSorter);
              return updatedPairs;
            });
          };
          area.addListener('occupantsChange', listener);
          const newAreaPair = { area, occupancy: area.occupants.length, updater: listener };
          newAreaPairs.push(newAreaPair);
        });
        //Find removed areas, need to remove listeners for them
        const removedAreas = prevAreas.filter(eachPrevArea => !activeAreas.includes(eachPrevArea));
        //Remove listeners for the removed areas
        removedAreas.forEach(removedArea => {
          const removedPair = prevAreaPairs.find(eachPair => eachPair.area === removedArea);
          if (removedPair && removedPair.updater) {
            removedPair.area.removeListener('occupantsChange', removedPair.updater);
          }
        });
        return newAreaPairs;
      });
    };
    townController.addListener('interactableAreasChanged', onAreaSetChanged);
    return () => {
      townController.removeListener('interactableAreasChanged', onAreaSetChanged);
    };
  }, [townController]);
  return interactableAreas.map(eachPair => eachPair.area);
}

/**
 * A react hook to return the PlayerController's corresponding to each player in the town.
 *
 * This hook will cause components that use it to re-render when the set of players in the town changes.
 *
 * This hook will *not* trigger re-renders if a player moves.
 *
 * This hook relies on the TownControllerContext.
 *
 * @returns an array of PlayerController's, representing the current set of players in the town
 */
export function usePlayers(): PlayerController[] {
  const townController = useTownController();
  const [players, setPlayers] = useState<PlayerController[]>(townController.players);
  useEffect(() => {
    townController.addListener('playersChanged', setPlayers);
    return () => {
      townController.removeListener('playersChanged', setPlayers);
    };
  }, [townController, setPlayers]);
  return players;
}

function samePlayers(a1: PlayerController[], a2: PlayerController[]) {
  if (a1.length !== a2.length) return false;
  const ids1 = a1.map(p => p.id).sort();
  const ids2 = a2.map(p => p.id).sort();
  return _.isEqual(ids1, ids2);
}

/**
 * A react hook to retrieve the interactable that is *currently* be interacted with by the player in this frontend.
 * A player is "interacting" with the Interactable if they are within it, and press the spacebar.
 *
 * This hook will cause any component that uses it to re-render when the object that the player is interacting with changes.
 *
 * This hook relies on the TownControllerContext.
 *
 * @param interactableType
 */
export function useInteractable<T extends Interactable>(
  interactableType: T['name'],
): T | undefined {
  const townController = useTownController();
  const [interactable, setInteractable] = useState<T | undefined>(undefined);
  useEffect(() => {
    const onInteract = (interactWith: T) => {
      setInteractable(interactWith);
    };
    const offInteract = () => {
      setInteractable(undefined);
    };
    townController.interactableEmitter.on(interactableType, onInteract);
    townController.interactableEmitter.on('endInteraction', offInteract);

    return () => {
      townController.interactableEmitter.off(interactableType, onInteract);
      townController.interactableEmitter.off('endInteraction', offInteract);
    };
  }, [interactableType, townController, setInteractable]);
  return interactable;
}
/**
 * A react hook to retrieve the players that should be included in the video call
 *
 * This hook will cause components that  use it to re-render when the set of players in the video call changes.
 *
 * This hook relies on the TownControllerContext.
 * @returns
 */
export function usePlayersInVideoCall(): PlayerController[] {
  const townController = useTownController();
  const [playersInCall, setPlayersInCall] = useState<PlayerController[]>([]);
  useEffect(() => {
    let lastRecalculatedNearbyPlayers = 0;
    let prevNearbyPlayers: PlayerController[] = [];
    const updatePlayersInCall = (force = false) => {
      const now = Date.now();
      // To reduce re-renders, only recalculate the nearby players every so often
      if (force || now - lastRecalculatedNearbyPlayers > CALCULATE_NEARBY_PLAYERS_DELAY_MS) {
        lastRecalculatedNearbyPlayers = now;
        const nearbyPlayers = townController.nearbyPlayers();
        if (!samePlayers(nearbyPlayers, prevNearbyPlayers)) {
          prevNearbyPlayers = nearbyPlayers;
          setPlayersInCall(nearbyPlayers);
        }
      }
    };
    const onMove = () => updatePlayersInCall();
    // A death or meeting change must never be dropped by the throttle
    const onAudioPolicyChanged = () => updatePlayersInCall(true);
    townController.addListener('playerMoved', onMove);
    townController.addListener('playersChanged', onMove);
    townController.addListener('audioPolicyChanged', onAudioPolicyChanged);
    updatePlayersInCall();
    return () => {
      townController.removeListener('playerMoved', onMove);
      townController.removeListener('playersChanged', onMove);
      townController.removeListener('audioPolicyChanged', onAudioPolicyChanged);
    };
  }, [townController, setPlayersInCall]);
  return playersInCall;
}
