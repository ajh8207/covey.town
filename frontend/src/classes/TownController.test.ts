import { mock, mockClear, MockProxy } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import { LoginController } from '../contexts/LoginControllerContext';
import {
  EventNames,
  getEventListener,
  mockTownControllerConnection,
  ReceivedEventParameter,
} from '../TestUtils';
import {
  ChatMessage,
  ConversationArea as ConversationAreaModel,
  CoveyTownSocket,
  ForceMovePayload,
  Player as PlayerModel,
  PlayerLocation,
  ServerToClientEvents,
  TownJoinResponse,
  ViewingArea,
} from '../types/CoveyTownSocket';
import { isConversationArea, isViewingArea } from '../types/TypeUtils';
import PlayerController from './PlayerController';
import TownController, { TownEvents } from './TownController';
import ViewingAreaController from './interactable/ViewingAreaController';

/**
 * Mocks the socket-io client constructor such that it will always return the same
 * mockSocket instance. Returns that mockSocket instance to the caller of this function,
 * allowing tests to make assertions about the messages emitted to the socket, and also to
 * simulate the receipt of events, @see getEventListener
 */
const mockSocket = mock<CoveyTownSocket>();
jest.mock('socket.io-client', () => {
  const actual = jest.requireActual('socket.io-client');
  return {
    ...actual,
    io: () => mockSocket,
  };
});

describe('TownController', () => {
  let mockLoginController: MockProxy<LoginController>;
  let userName: string;
  let townID: string;
  beforeAll(() => {
    mockLoginController = mock<LoginController>();
    process.env.NEXT_PUBLIC_TOWNS_SERVICE_URL = 'test';
  });
  let testController: TownController;

  /**
   * Testing harness that mocks the arrival of an event from the CoveyTownSocket and expects that
   * a given listener is invoked, optionally with an expected listener parameter.
   *
   * Returns a mock listener callback that represents the listener under expectation
   *
   * @param receivedEvent
   * @param receivedParameter
   * @param listenerToExpect
   * @param expectedListenerParam
   * @returns mock listener mock
   */
  const emitEventAndExpectListenerFiring = <
    ReceivedEventFromSocket extends EventNames<ServerToClientEvents>,
    ExpectedListenerName extends EventNames<TownEvents>,
  >(
    receivedEvent: ReceivedEventFromSocket,
    receivedParameter: ReceivedEventParameter<ReceivedEventFromSocket>,
    listenerToExpect: ExpectedListenerName,
    expectedListenerParam?: Parameters<TownEvents[ExpectedListenerName]>[0],
  ): jest.MockedFunction<TownEvents[ExpectedListenerName]> => {
    const eventListener = getEventListener(mockSocket, receivedEvent);
    const mockListener = jest.fn() as jest.MockedFunction<TownEvents[ExpectedListenerName]>;
    testController.addListener(listenerToExpect, mockListener);
    eventListener(receivedParameter);
    if (expectedListenerParam === undefined) {
      expect(mockListener).toHaveBeenCalled();
    } else {
      expect(mockListener).toHaveBeenCalledWith(expectedListenerParam);
    }
    return mockListener;
  };

  beforeEach(() => {
    mockClear(mockSocket);
    userName = nanoid();
    townID = nanoid();
    testController = new TownController({ userName, townID, loginController: mockLoginController });
  });
  describe('With an unsuccesful connection', () => {
    it('Throws an error', async () => {
      mockSocket.on.mockImplementation((eventName, eventListener) => {
        if (eventName === 'disconnect') {
          const listener = eventListener as () => void;
          listener();
        }
        return mockSocket;
      });
      await expect(testController.connect()).rejects.toThrowError();
      mockSocket.on.mockReset();
    });
  });
  describe('With a successful connection', () => {
    let townJoinResponse: TownJoinResponse;

    beforeEach(async () => {
      townJoinResponse = await mockTownControllerConnection(testController, mockSocket);
    });
    it('Initializes the properties of the controller', () => {
      expect(testController.providerVideoToken).toEqual(townJoinResponse.providerVideoToken);
      expect(testController.friendlyName).toEqual(townJoinResponse.friendlyName);
      expect(testController.townIsPubliclyListed).toEqual(townJoinResponse.isPubliclyListed);
      expect(testController.sessionToken).toEqual(townJoinResponse.sessionToken);
      expect(testController.userID).toEqual(townJoinResponse.userID);
    });

    it('Forwards update town calls to local CoveyTownEvents listeners', () => {
      const newFriendlyName = nanoid();
      emitEventAndExpectListenerFiring(
        'townSettingsUpdated',
        { friendlyName: newFriendlyName },
        'townSettingsUpdated',
        { friendlyName: newFriendlyName },
      );
    });
    it('Forwards delete town calls to local CoveyTownEvents listeners', () => {
      emitEventAndExpectListenerFiring('townClosing', undefined, 'disconnect', undefined);
    });
    it('Forwards chat messages to local CoveyTownEvents listeners', () => {
      const message: ChatMessage = {
        author: nanoid(),
        body: nanoid(),
        dateCreated: new Date(),
        sid: nanoid(),
      };
      emitEventAndExpectListenerFiring('chatMessage', message, 'chatMessage', message);
    });
    it("Emits the local player's movement updates to the socket and to locally subscribed CoveyTownEvents listeners", () => {
      const newLocation: PlayerLocation = { ...testController.ourPlayer.location, x: 10, y: 10 };
      const expectedPlayerUpdate = testController.ourPlayer;
      expectedPlayerUpdate.location = newLocation;
      const movedPlayerListener = jest.fn();

      testController.addListener('playerMoved', movedPlayerListener);

      testController.emitMovement(newLocation);

      //Emits the event to the socket
      expect(mockSocket.emit).toBeCalledWith('playerMovement', newLocation);

      //Emits the playerMovement event to locally subscribed listerners, indicating that the player moved
      expect(movedPlayerListener).toBeCalledWith(expectedPlayerUpdate);

      //Uses the correct (new) location when emitting that update locally
      expect(expectedPlayerUpdate.location).toEqual(newLocation);
    });
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    describe('Forced moves (3.B1)', () => {
      const payload: ForceMovePayload = { location: { x: 120, y: 340 }, seq: 4, reason: 'KILL' };

      it('Passes a forceMove from the server on to local listeners, unchanged', () => {
        emitEventAndExpectListenerFiring('forceMove', payload, 'forceMove', payload);
      });
      it('Keeps a location with fields left out as it came, so the scene can keep the rest', () => {
        const partial: ForceMovePayload = {
          location: { rotation: 'back' },
          seq: 1,
          reason: 'SPAWN',
        };
        const listener = emitEventAndExpectListenerFiring('forceMove', partial, 'forceMove');
        expect(listener.mock.calls[0][0].location).toEqual({ rotation: 'back' });
      });
      it('Tells every listener, and passes on the sequence number and reason', () => {
        const first = jest.fn();
        const second = jest.fn();
        testController.addListener('forceMove', first);
        testController.addListener('forceMove', second);
        getEventListener(mockSocket, 'forceMove')(payload);
        expect(first).toHaveBeenCalledWith(expect.objectContaining({ seq: 4, reason: 'KILL' }));
        expect(second).toHaveBeenCalledTimes(1);
      });
      it('Leaves our player where they are and sends nothing: the scene moves the sprite', () => {
        const before = { ...testController.ourPlayer.location };
        const movedListener = jest.fn();
        testController.addListener('playerMoved', movedListener);
        const onForceMove = getEventListener(mockSocket, 'forceMove');
        mockClear(mockSocket);
        onForceMove(payload);
        expect(testController.ourPlayer.location).toEqual(before);
        expect(movedListener).not.toHaveBeenCalled();
        expect(mockSocket.emit).not.toHaveBeenCalled();
      });
      it('Acknowledges with the sequence number it is given, once, and nothing else', () => {
        mockClear(mockSocket);
        testController.ackForceMove(4);
        expect(mockSocket.emit).toHaveBeenCalledTimes(1);
        expect(mockSocket.emit).toHaveBeenCalledWith('forceMoveAck', 4);
      });
      it('Acknowledges each sequence number the scene passes, so a newer one can follow', () => {
        mockClear(mockSocket);
        testController.ackForceMove(1);
        testController.ackForceMove(2);
        expect(mockSocket.emit).toHaveBeenNthCalledWith(1, 'forceMoveAck', 1);
        expect(mockSocket.emit).toHaveBeenNthCalledWith(2, 'forceMoveAck', 2);
      });
      it('Still sends our movement while the town scene is paused, as in the ship', () => {
        testController.pause();
        const newLocation: PlayerLocation = {
          ...testController.ourPlayer.location,
          x: 9000,
          y: 7000,
        };
        testController.emitMovement(newLocation);
        expect(mockSocket.emit).toHaveBeenCalledWith('playerMovement', newLocation);
        expect(testController.ourPlayer.location).toEqual(newLocation);
      });
    });
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    describe('Movement heartbeat (3.B1)', () => {
      const walking: PlayerLocation = { x: 100, y: 200, rotation: 'right', moving: true };

      /** Socket calls made by a test placing our player, which are not heartbeat sends */
      const placingCalls = new Set<unknown>();

      /** The playerMovement payloads sent to the server, oldest first */
      function movementsSent(): PlayerLocation[] {
        return mockSocket.emit.mock.calls
          .filter(eachCall => eachCall[0] === 'playerMovement' && !placingCalls.has(eachCall))
          .map(eachCall => eachCall[1] as PlayerLocation);
      }

      beforeEach(() => {
        jest.useFakeTimers();
        mockSocket.emit.mockClear();
        placingCalls.clear();
      });
      afterEach(() => {
        testController.stopMovementHeartbeat();
        jest.useRealTimers();
      });

      let callbackLocation: PlayerLocation;

      /**
       * The two ways a scene can start the heartbeat. `place` puts our player somewhere: with no
       * argument through emitMovement (as the ship scene will), with a callback by changing what
       * the callback returns. Sends made by `place` itself are left out of movementsSent, so only
       * heartbeat sends are counted.
       */
      const forms: Array<{
        name: string;
        start: () => void;
        place: (location: PlayerLocation) => void;
      }> = [
        {
          name: 'with no argument (re-sends ourPlayer.location)',
          start: () => testController.startMovementHeartbeat(),
          place: location => {
            testController.emitMovement(location);
            const { calls } = mockSocket.emit.mock;
            placingCalls.add(calls[calls.length - 1]);
          },
        },
        {
          name: 'with a callback (sends the callback location)',
          start: () => testController.startMovementHeartbeat(() => callbackLocation),
          place: location => {
            callbackLocation = location;
          },
        },
      ];

      describe.each(forms)('Started $name', ({ start, place }) => {
        beforeEach(() => {
          // The other form's source stands still, so a test cannot pass by reading the wrong one
          testController.ourPlayer.location = { ...walking, x: -1, moving: false };
          callbackLocation = { ...walking, x: -2, moving: false };
        });

        it('Sends nothing until started', () => {
          place(walking);
          jest.advanceTimersByTime(1000);
          expect(movementsSent()).toEqual([]);
        });
        it('Sends the newest location every 100 ms while we walk', () => {
          place(walking);
          start();
          jest.advanceTimersByTime(99);
          expect(movementsSent()).toEqual([]);
          jest.advanceTimersByTime(1);
          expect(movementsSent()).toEqual([walking]);
          place({ ...walking, x: 117 });
          jest.advanceTimersByTime(200);
          expect(movementsSent().map(each => each.x)).toEqual([100, 117, 117]);
        });
        it('Sends nothing while we stand still, and starts again when we walk', () => {
          place({ ...walking, moving: false });
          start();
          jest.advanceTimersByTime(1000);
          expect(movementsSent()).toEqual([]);
          place(walking);
          jest.advanceTimersByTime(100);
          expect(movementsSent()).toEqual([walking]);
        });
        it('Stops sending after stopMovementHeartbeat, leaving no timer', () => {
          place(walking);
          start();
          jest.advanceTimersByTime(100);
          testController.stopMovementHeartbeat();
          expect(jest.getTimerCount()).toBe(0);
          jest.advanceTimersByTime(1000);
          expect(movementsSent()).toHaveLength(1);
        });
        it('Runs one timer when started twice', () => {
          place(walking);
          start();
          start();
          expect(jest.getTimerCount()).toBe(1);
          jest.advanceTimersByTime(100);
          expect(movementsSent()).toHaveLength(1);
        });
        it('Stops the heartbeat when we disconnect', () => {
          place(walking);
          start();
          testController.disconnect();
          expect(jest.getTimerCount()).toBe(0);
        });
      });

      it('Re-sends exactly the location the ship scene gives emitMovement (no argument)', () => {
        // The shape Arthur's ship scene sends: ship coordinates with rotation and moving set
        const shipStep: PlayerLocation = { x: 5000, y: 4000, rotation: 'left', moving: true };
        testController.emitMovement(shipStep);
        testController.startMovementHeartbeat();
        jest.advanceTimersByTime(100);
        testController.emitMovement({ ...shipStep, x: 4976 });
        jest.advanceTimersByTime(100);
        testController.emitMovement({ ...shipStep, x: 4976, moving: false });
        jest.advanceTimersByTime(500);
        expect(movementsSent()).toEqual([
          shipStep,
          shipStep,
          { ...shipStep, x: 4976 },
          { ...shipStep, x: 4976 },
          { ...shipStep, x: 4976, moving: false },
        ]);
      });
      it('Updates ourPlayer and tells local listeners on each heartbeat send', () => {
        testController.ourPlayer.location = walking;
        const movedListener = jest.fn();
        testController.addListener('playerMoved', movedListener);
        testController.startMovementHeartbeat(() => ({ ...walking, x: 150 }));
        jest.advanceTimersByTime(300);
        expect(movedListener).toHaveBeenCalledTimes(3);
        expect(testController.ourPlayer.location.x).toBe(150);
      });
      it('Keeps sending the newest location while a forced move is unacknowledged', () => {
        let spriteX = 100;
        testController.startMovementHeartbeat(() => ({ ...walking, x: spriteX }));
        getEventListener(mockSocket, 'forceMove')({ location: { x: 5 }, seq: 1, reason: 'KILL' });
        jest.advanceTimersByTime(100);
        spriteX = 5;
        testController.ackForceMove(1);
        jest.advanceTimersByTime(100);
        const sent = mockSocket.emit.mock.calls.map(eachCall => [eachCall[0], eachCall[1]]);
        expect(sent).toEqual([
          ['playerMovement', { ...walking, x: 100 }],
          ['forceMoveAck', 1],
          ['playerMovement', { ...walking, x: 5 }],
        ]);
      });
    });
    describe('nearbyPlayers', () => {
      const placeAt = (player: PlayerController, x: number) => {
        player.location = { x, y: 0, rotation: 'front', moving: false };
      };
      let others: PlayerController[];
      beforeEach(() => {
        others = testController.players.filter(p => p.id !== testController.ourPlayer.id);
        expect(others.length).toBeGreaterThanOrEqual(2);
        placeAt(testController.ourPlayer, 0);
        placeAt(others[0], 10);
        others.slice(1).forEach(p => placeAt(p, 1000));
      });
      it('Uses the proximity rule when no audio policy is installed', () => {
        const ids = testController.nearbyPlayers().map(p => p.id);
        expect(ids).toContain(others[0].id);
        expect(ids).not.toContain(others[1].id);
      });
      it('Excludes nearby ghosts and includes far players during a meeting', () => {
        const listener = jest.fn();
        testController.addListener('audioPolicyChanged', listener);
        testController.audioPolicy = {
          isGhost: id => id === others[0].id,
          meetingActive: () => true,
        };
        expect(listener).toBeCalled();
        const ids = testController.nearbyPlayers().map(p => p.id);
        expect(ids).not.toContain(others[0].id);
        expect(ids).toContain(others[1].id);
      });
    });
    it('Emits locally written chat messages to the socket, and dispatches no other events', () => {
      const testMessage: ChatMessage = {
        author: nanoid(),
        body: nanoid(),
        dateCreated: new Date(),
        sid: nanoid(),
      };
      testController.emitChatMessage(testMessage);

      expect(mockSocket.emit).toBeCalledWith('chatMessage', testMessage);
    });
    it('Emits interactableAreasChanged when a conversation area is created', () => {
      const newConvArea = townJoinResponse.interactables.find(
        eachInteractable => isConversationArea(eachInteractable) && !eachInteractable.topic,
      ) as ConversationAreaModel;
      if (newConvArea) {
        newConvArea.topic = nanoid();
        newConvArea.occupants = [townJoinResponse.userID];
        emitEventAndExpectListenerFiring(
          'interactableUpdate',
          newConvArea,
          'interactableAreasChanged',
        );
      } else {
        fail('Did not find an existing, empty conversation area in the town join response');
      }
    });
    describe('interactableUpdate events', () => {
      describe('Conversation Area updates', () => {
        function emptyConversationArea() {
          return {
            ...(townJoinResponse.interactables.find(
              eachInteractable =>
                isConversationArea(eachInteractable) && eachInteractable.occupants.length == 0,
            ) as ConversationAreaModel),
          };
        }
        function occupiedConversationArea() {
          return {
            ...(townJoinResponse.interactables.find(
              eachInteractable =>
                isConversationArea(eachInteractable) && eachInteractable.occupants.length > 0,
            ) as ConversationAreaModel),
          };
        }
        it('Emits a interactableAreasChanged event with the updated list of conversation areas if the area is newly occupied', () => {
          const convArea = emptyConversationArea();
          convArea.occupants = [townJoinResponse.userID];
          convArea.topic = nanoid();
          const updatedConversationAreas = testController.conversationAreas;

          emitEventAndExpectListenerFiring(
            'interactableUpdate',
            convArea,
            'interactableAreasChanged',
          );

          const updatedController = updatedConversationAreas.find(
            eachArea => eachArea.id === convArea.id,
          );
          expect(updatedController?.topic).toEqual(convArea.topic);
          expect(updatedController?.occupants.map(eachOccupant => eachOccupant.id)).toEqual(
            convArea.occupants,
          );
          expect(updatedController?.toInteractableAreaModel()).toEqual({
            id: convArea.id,
            topic: convArea.topic,
            occupants: [townJoinResponse.userID],
            type: 'ConversationArea',
          });
        });
        it('Emits a interactableAreasChanged event with the updated list of converation areas if the area is newly vacant', () => {
          const convArea = occupiedConversationArea();
          convArea.occupants = [];
          convArea.topic = undefined;
          const updatedConversationAreas = testController.conversationAreas;

          emitEventAndExpectListenerFiring(
            'interactableUpdate',
            convArea,
            'interactableAreasChanged',
          );
          const updatedController = updatedConversationAreas.find(
            eachArea => eachArea.id === convArea.id,
          );
          expect(updatedController?.topic).toEqual(convArea.topic);
          expect(updatedController?.occupants.map(eachOccupant => eachOccupant.id)).toEqual(
            convArea.occupants,
          );
        });
        it('Does not emit a conversationAreasChanged event if the set of active areas has not changed', () => {
          const convArea = occupiedConversationArea();
          convArea.topic = nanoid();
          const updatedConversationAreas = testController.conversationAreas;

          const eventListener = getEventListener(mockSocket, 'interactableUpdate');
          const mockListener = jest.fn() as jest.MockedFunction<
            TownEvents['interactableAreasChanged']
          >;
          testController.addListener('interactableAreasChanged', mockListener);
          eventListener(convArea);
          expect(mockListener).not.toBeCalled();

          const updatedController = updatedConversationAreas.find(
            eachArea => eachArea.id === convArea.id,
          );
          expect(updatedController?.topic).toEqual(convArea.topic);
          expect(updatedController?.occupants.map(eachOccupant => eachOccupant.id)).toEqual(
            convArea.occupants,
          );
        });
        it('Emits a topicChange event if the topic of a conversation area changes', () => {
          const convArea = occupiedConversationArea();
          convArea.topic = nanoid();
          //Set up a topicChange listener
          const topicChangeListener = jest.fn();
          const convAreaController = testController.conversationAreas.find(
            eachArea => eachArea.id === convArea.id,
          );
          if (!convAreaController) {
            fail('Could not find conversation area controller');
            return;
          }
          convAreaController.addListener('topicChange', topicChangeListener);

          // Perform the update
          const eventListener = getEventListener(mockSocket, 'interactableUpdate');
          eventListener(convArea);

          expect(topicChangeListener).toBeCalledWith(convArea.topic);
        });
        it('Does not emit a topicChange event if the topic is unchanged', () => {
          const convArea = occupiedConversationArea();
          //Set up a topicChange listener
          const topicChangeListener = jest.fn();
          const convAreaController = testController.conversationAreas.find(
            eachArea => eachArea.id === convArea.id,
          );
          if (!convAreaController) {
            fail('Could not find conversation area controller');
          }
          convAreaController.addListener('topicChange', topicChangeListener);

          // Perform the update
          const eventListener = getEventListener(mockSocket, 'interactableUpdate');
          eventListener(convArea);

          expect(topicChangeListener).not.toBeCalled();
        });
        it('Emits an occupantsChange event if the occupants changed', () => {
          const convArea = occupiedConversationArea();
          convArea.occupants = [townJoinResponse.userID, townJoinResponse.currentPlayers[1].id];

          //Set up an occupantsChange listener
          const occupantsChangeListener = jest.fn();
          const convAreaController = testController.conversationAreas.find(
            eachArea => eachArea.id === convArea.id,
          );
          if (!convAreaController) {
            fail('Could not find conversation area controller');
          }
          convAreaController.addListener('occupantsChange', occupantsChangeListener);

          // Perform the update
          const eventListener = getEventListener(mockSocket, 'interactableUpdate');
          eventListener(convArea);

          expect(occupantsChangeListener).toBeCalledTimes(1);
        });
        it('Does not emit an occupantsChange if the occupants have not changed', () => {
          const convArea = occupiedConversationArea();
          convArea.topic = nanoid();

          //Set up an occupantsChange listener
          const occupantsChangeListener = jest.fn();
          const convAreaController = testController.conversationAreas.find(
            eachArea => eachArea.id === convArea.id,
          );
          if (!convAreaController) {
            fail('Could not find conversation area controller');
          }
          convAreaController.addListener('occupantsChange', occupantsChangeListener);

          // Perform the update
          const eventListener = getEventListener(mockSocket, 'interactableUpdate');
          eventListener(convArea);

          expect(occupantsChangeListener).not.toBeCalled();
        });
      });
      describe('Viewing Area updates', () => {
        function viewingAreaOnTown() {
          return {
            ...(townJoinResponse.interactables.find(eachInteractable =>
              isViewingArea(eachInteractable),
            ) as ViewingArea),
          };
        }
        let viewingArea: ViewingArea;
        let viewingAreaController: ViewingAreaController;
        let eventListener: (update: ViewingArea) => void;
        beforeEach(() => {
          viewingArea = viewingAreaOnTown();
          const controller = testController.viewingAreas.find(
            eachArea => eachArea.id === viewingArea.id,
          );
          if (!controller) {
            fail(`Could not find viewing area controller for viewing area ${viewingArea.id}`);
          }
          viewingAreaController = controller;
          eventListener = getEventListener(mockSocket, 'interactableUpdate');
        });
        it('Updates the viewing area model', () => {
          viewingArea.video = nanoid();
          viewingArea.elapsedTimeSec++;
          viewingArea.isPlaying = !viewingArea.isPlaying;

          eventListener(viewingArea);

          expect(viewingAreaController.toInteractableAreaModel()).toEqual(viewingArea);
        });
        it('Emits a playbackChange event if isPlaying changes', () => {
          const listener = jest.fn();
          viewingAreaController.addListener('playbackChange', listener);

          viewingArea.isPlaying = !viewingArea.isPlaying;
          eventListener(viewingArea);
          expect(listener).toBeCalledWith(viewingArea.isPlaying);
        });
        it('Emits a progressChange event if the elapsedTimeSec chagnes', () => {
          const listener = jest.fn();
          viewingAreaController.addListener('progressChange', listener);

          viewingArea.elapsedTimeSec++;
          eventListener(viewingArea);
          expect(listener).toBeCalledWith(viewingArea.elapsedTimeSec);
        });
        it('Emits a videoChange event if the video changes', () => {
          const listener = jest.fn();
          viewingAreaController.addListener('videoChange', listener);

          viewingArea.video = nanoid();
          eventListener(viewingArea);
          expect(listener).toBeCalledWith(viewingArea.video);
        });
      });
    });
  });
  describe('Processing events that are received over the socket from the townService', () => {
    let testPlayer: PlayerModel;
    let testPlayerPlayersChangedFn: jest.MockedFunction<TownEvents['playersChanged']>;

    beforeEach(() => {
      //Create a new PlayerModel
      testPlayer = {
        id: nanoid(),
        location: { moving: false, rotation: 'back', x: 0, y: 1, interactableID: nanoid() },
        userName: nanoid(),
      };
      //Add that player to the test town
      testPlayerPlayersChangedFn = emitEventAndExpectListenerFiring(
        'playerJoined',
        testPlayer,
        'playersChanged',
      );
    });
    it('Emits playersChanged events when players join', () => {
      expect(testPlayerPlayersChangedFn).toBeCalledWith([
        PlayerController.fromPlayerModel(testPlayer),
      ]);
    });

    it('Emits playersChanged events when players leave', () => {
      emitEventAndExpectListenerFiring('playerDisconnect', testPlayer, 'playersChanged', []);
    });
    it('Emits playerMoved events when players join', async () => {
      emitEventAndExpectListenerFiring(
        'playerJoined',
        testPlayer,
        'playerMoved',
        PlayerController.fromPlayerModel(testPlayer),
      );
    });
    it('Emits playerMoved events when players move', async () => {
      testPlayer.location = {
        moving: true,
        rotation: 'front',
        x: 1,
        y: 0,
        interactableID: nanoid(),
      };
      emitEventAndExpectListenerFiring(
        'playerMoved',
        testPlayer,
        'playerMoved',
        PlayerController.fromPlayerModel(testPlayer),
      );
    });
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    describe('When the townService hides a player (a ghost) and later shows them again', () => {
      const movedTo = (model: PlayerModel, x: number, y: number): PlayerModel => ({
        ...model,
        location: { ...model.location, x, y },
      });

      it('Drops the player on playerDisconnect and builds a fresh one on playerJoined', () => {
        const hiddenController = testController.players[0];
        hiddenController.gameObjects = {} as PlayerController['gameObjects'];
        getEventListener(mockSocket, 'playerDisconnect')(testPlayer);
        expect(testController.players).toEqual([]);

        getEventListener(mockSocket, 'playerJoined')(movedTo(testPlayer, 50, 60));
        expect(testController.players).toHaveLength(1);
        const shownAgain = testController.players[0];
        expect(shownAgain).not.toBe(hiddenController);
        expect(shownAgain.id).toEqual(testPlayer.id);
        expect([shownAgain.location.x, shownAgain.location.y]).toEqual([50, 60]);
        // the scene draws a sprite for a controller that has none, so the old one is not reused
        expect(shownAgain.gameObjects).toBeUndefined();
      });
      it('Ignores moves of a player it was told had left', () => {
        getEventListener(mockSocket, 'playerDisconnect')(testPlayer);
        const onMove = jest.fn();
        testController.addListener('playerMoved', onMove);
        getEventListener(mockSocket, 'playerMoved')(movedTo(testPlayer, 7, 8));
        expect(onMove).not.toHaveBeenCalled();
        expect(testController.players).toEqual([]);
      });
      it('Leaves every other player untouched', () => {
        const other: PlayerModel = {
          id: nanoid(),
          userName: nanoid(),
          location: { moving: false, rotation: 'front', x: 3, y: 4 },
        };
        getEventListener(mockSocket, 'playerJoined')(other);
        const otherController = testController.players.find(each => each.id === other.id);
        getEventListener(mockSocket, 'playerDisconnect')(testPlayer);
        expect(testController.players).toHaveLength(1);
        expect(testController.players[0]).toBe(otherController);
      });
    });
  });
  it('Disconnects the socket and clears the coveyTownController when disconnection', async () => {
    emitEventAndExpectListenerFiring('townClosing', undefined, 'disconnect');
    expect(mockLoginController.setTownController).toBeCalledWith(null);
  });
});
