// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ITiledMap } from '@jonbell/tiled-map-type-guard';
import { DeepMockProxy, mockDeep, mockReset } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import AgoraVideo from '../lib/AgoraVideo';
import Player from '../lib/Player';
import { getEventListener, MockedPlayer, mockPlayer } from '../TestUtils';
import {
  ChatMessage,
  ForceMovePayload,
  ImpostorMove,
  Interactable,
  Player as PlayerModel,
  PlayerID,
  TownEmitter,
} from '../types/CoveyTownSocket';
import ImpostorArcadeArea from './games/ImpostorArcadeArea';
import ImpostorGame, { DEFAULT_MEETING_SEATS, VENT_COOLDOWN_SEC } from './games/ImpostorGame';
import FakeClock from './impostor/FakeClock';
import { SHIP_MOVEMENT_SPEED_PX_PER_S } from './impostor/movement/MovementSpeeds';
import { defaultSessionSettings } from './impostor/SessionSettings';
import VentNetwork from './impostor/vents/VentNetwork';
import {
  CREWMATE_VISION_RADIUS_PX,
  IMPOSTOR_VISION_RADIUS_PX,
  VISION_HYSTERESIS_PX,
  VISION_SEND_RADIUS_FACTOR,
} from './impostor/visibility/VisionRule';
import Town from './Town';

const mockAgoraVideo = mockDeep<AgoraVideo>();
jest.spyOn(AgoraVideo, 'getInstance').mockReturnValue(mockAgoraVideo);

/** Two arcade cabinets, so one test can check that a match does not reach the other cabinet */
const twoArcadeMap: ITiledMap = {
  tiledversion: '1.9.0',
  tileheight: 32,
  tilesets: [],
  tilewidth: 32,
  type: 'map',
  layers: [
    {
      id: 4,
      name: 'Objects',
      objects: ['Arcade1', 'Arcade2'].map((name, index) => ({
        type: 'ImpostorArcade',
        height: 40,
        id: 52 + index,
        name,
        rotation: 0,
        visible: true,
        width: 60,
        x: 100 + 200 * index,
        y: 100,
      })),
      opacity: 1,
      type: 'objectgroup',
      visible: true,
      x: 0,
      y: 0,
    },
  ],
};

const HEARTBEAT_MS = 100;

/** How far away a Crewmate is still sent other players: twice their vision radius */
const CREW_SEND_PX = CREWMATE_VISION_RADIUS_PX * VISION_SEND_RADIUS_FACTOR;

/** How far away an Impostor is still sent other players */
const IMPOSTOR_SEND_PX = IMPOSTOR_VISION_RADIUS_PX * VISION_SEND_RADIUS_FACTOR;

/** How far an honest client walks between two heartbeats */
const STEP_PX = (SHIP_MOVEMENT_SPEED_PX_PER_S * HEARTBEAT_MS) / 1000;

const POSITION_EVENTS = ['playerMoved', 'playerJoined', 'playerDisconnect'];

/** Spots on the ship 1500 px or more apart, beyond every send radius and band */
const FAR_SPOTS = [
  { x: 2000, y: 1000 },
  { x: 4000, y: 3000 },
  { x: 5500, y: 3000 },
  { x: 4000, y: 5500 },
  { x: 7000, y: 5500 },
];

const electricalVent = (() => {
  const vent = new VentNetwork().getVent('VentElectrical');
  if (!vent) {
    throw new Error('Expected VentElectrical');
  }
  return { x: vent.x, y: vent.y };
})();

function playerOf(mocked: MockedPlayer): Player {
  if (!mocked.player) {
    throw new Error('Mocked player was not added to the town');
  }
  return mocked.player;
}

function idOf(mocked: MockedPlayer): PlayerID {
  return playerOf(mocked).id;
}

function distanceBetween(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** The position events about `subject` sent to `viewer`'s own socket, oldest first */
function positionEventsAbout(
  viewer: MockedPlayer,
  subject: MockedPlayer,
): Array<{ event: string; model: PlayerModel }> {
  return viewer.socket.emit.mock.calls
    .filter(
      eachCall =>
        POSITION_EVENTS.includes(eachCall[0]) && (eachCall[1] as PlayerModel).id === idOf(subject),
    )
    .map(eachCall => ({ event: eachCall[0] as string, model: eachCall[1] as PlayerModel }));
}

/** Just the names of those events */
function eventNamesAbout(viewer: MockedPlayer, subject: MockedPlayer): string[] {
  return positionEventsAbout(viewer, subject).map(each => each.event);
}

function countOf(names: string[], event: string): number {
  return names.filter(each => each === event).length;
}

function ackLatestForceMove(who: MockedPlayer): void {
  const forceMoves = who.socket.emit.mock.calls
    .filter(eachCall => eachCall[0] === 'forceMove')
    .map(eachCall => eachCall[1] as ForceMovePayload);
  const latest = forceMoves[forceMoves.length - 1];
  if (latest) {
    getEventListener(who.socket, 'forceMoveAck')(latest.seq);
  }
}

describe('Limited vision on the production path (EX-13)', () => {
  const townEmitter: DeepMockProxy<TownEmitter> = mockDeep<TownEmitter>();
  let clock: FakeClock;
  let town: Town;
  let arcade: ImpostorArcadeArea;
  let game: ImpostorGame;
  let players: MockedPlayer[];
  let impostor: MockedPlayer;
  let crew: MockedPlayer[];

  function clearSentEvents(): void {
    for (const eachPlayer of players) {
      eachPlayer.socket.emit.mockClear();
      eachPlayer.socketToRoomMock.emit.mockClear();
    }
    mockReset(townEmitter);
  }

  /** The server puts a player somewhere and the client acknowledges, as a spawn does */
  function placeAt(who: MockedPlayer, x: number, y: number): void {
    town.forceMove(idOf(who), { x, y }, 'SPAWN');
    ackLatestForceMove(who);
  }

  /**
   * Walks a player in a straight line at full speed, one heartbeat at a time, and stops there.
   * Fails if the speed check refused any step, so every step really reached the other clients.
   */
  function walkTo(who: MockedPlayer, x: number, y: number): void {
    const forceMovesBefore = who.socket.emit.mock.calls.filter(c => c[0] === 'forceMove').length;
    const start = town.lastRecordedPositionOf(idOf(who))?.location ?? playerOf(who).location;
    const steps = Math.ceil(distanceBetween(start, { x, y }) / STEP_PX);
    for (let step = 1; step <= steps; step += 1) {
      clock.advance(HEARTBEAT_MS);
      const fraction = step / steps;
      const stepX = start.x + (x - start.x) * fraction;
      who.moveTo(stepX, start.y + (y - start.y) * fraction, 'right', true);
    }
    clock.advance(HEARTBEAT_MS);
    who.moveTo(x, y, 'front', false);
    const forceMovesAfter = who.socket.emit.mock.calls.filter(c => c[0] === 'forceMove').length;
    expect(forceMovesAfter).toBe(forceMovesBefore);
  }

  async function joinPlayers(count: number): Promise<MockedPlayer[]> {
    const joined = Array.from({ length: count }, () => mockPlayer(town.townID));
    // One after another, so the players are added in the order they were made
    await joined.reduce(async (previous, eachPlayer) => {
      await previous;
      eachPlayer.player = await town.addPlayer(eachPlayer.userName, eachPlayer.socket);
    }, Promise.resolve());
    return joined;
  }

  beforeEach(async () => {
    mockReset(townEmitter);
    clock = new FakeClock(1_000_000);
    town = new Town(nanoid(), false, nanoid(), townEmitter, clock);
    town.initializeFromMap(twoArcadeMap);
    arcade = town.getInteractable('Arcade1') as ImpostorArcadeArea;
    players = await joinPlayers(5);
    players.forEach(each => arcade.handleCommand({ type: 'JoinGame' }, playerOf(each)));
    game = arcade.game as ImpostorGame;
    game.updateSettings(playerOf(players[0]), { impostorCount: 1 });
    arcade.handleCommand({ type: 'StartGame', gameID: game.id }, playerOf(players[0]));
    players.forEach(each => ackLatestForceMove(each));
    impostor = players.find(each => game.impostorIDs().has(idOf(each))) as MockedPlayer;
    crew = players.filter(each => each !== impostor);
    [impostor, ...crew].forEach((each, index) =>
      placeAt(each, FAR_SPOTS[index].x, FAR_SPOTS[index].y),
    );
    clearSentEvents();
  });

  afterEach(() => {
    jest.useRealTimers();
    if (game.state.status === 'IN_PROGRESS') {
      game.endGame();
    }
  });

  it('Sends a far living player nothing about another who walks around', () => {
    const [walker, ...others] = crew;
    walkTo(walker, FAR_SPOTS[1].x + 200, FAR_SPOTS[1].y);
    walkTo(walker, FAR_SPOTS[1].x, FAR_SPOTS[1].y + 200);

    for (const eachViewer of [impostor, ...others]) {
      expect(positionEventsAbout(eachViewer, walker)).toEqual([]);
      expect(eventNamesAbout(walker, eachViewer)).toEqual([]);
    }
    expect(townEmitter.emit).not.toHaveBeenCalled();
    players.forEach(each => expect(each.socketToRoomMock.emit).not.toHaveBeenCalled());
    // The walker still gets their own moves
    expect(countOf(eventNamesAbout(walker, walker), 'playerMoved')).toBeGreaterThan(0);
  });

  describe('Walking into and out of sight', () => {
    let walker: MockedPlayer;
    let still: MockedPlayer;

    beforeEach(() => {
      [walker, still] = crew;
      // From 1500 px away to exactly the Crewmate send radius
      walkTo(walker, FAR_SPOTS[2].x - CREW_SEND_PX, FAR_SPOTS[2].y);
    });

    it('Sends one playerJoined inside the send radius, then only moves', () => {
      const received = positionEventsAbout(still, walker);
      expect(received[0].event).toBe('playerJoined');
      expect(countOf(eventNamesAbout(still, walker), 'playerJoined')).toBe(1);
      expect(countOf(eventNamesAbout(still, walker), 'playerDisconnect')).toBe(0);
      expect(received.slice(1).every(each => each.event === 'playerMoved')).toBe(true);
      expect(distanceBetween(received[0].model.location, FAR_SPOTS[2])).toBeLessThanOrEqual(
        CREW_SEND_PX,
      );
    });

    it('Lets the walker see the still player too, once, at their real spot', () => {
      const received = positionEventsAbout(walker, still);
      expect(received.map(each => each.event)).toEqual(['playerJoined']);
      expect(received[0].model.location).toMatchObject(FAR_SPOTS[2]);
    });

    it('Sends one playerDisconnect at the last spot seen when walking out, then nothing', () => {
      clearSentEvents();
      walkTo(walker, FAR_SPOTS[1].x, FAR_SPOTS[1].y);
      const received = positionEventsAbout(still, walker);
      const names = received.map(each => each.event);
      expect(countOf(names, 'playerDisconnect')).toBe(1);
      expect(names[names.length - 1]).toBe('playerDisconnect');
      expect(countOf(names, 'playerJoined')).toBe(0);
      // No position past the hysteresis band ever reached the still player, the disconnect's
      // included: it carries the last spot they were already sent
      for (const each of received) {
        expect(distanceBetween(each.model.location, FAR_SPOTS[2])).toBeLessThanOrEqual(
          CREW_SEND_PX + VISION_HYSTERESIS_PX,
        );
      }
      const lastMove = received[received.length - 2];
      expect(received[received.length - 1].model.location).toEqual(lastMove.model.location);
      expect(eventNamesAbout(walker, still)).toEqual(['playerDisconnect']);

      clearSentEvents();
      walkTo(walker, FAR_SPOTS[1].x - 100, FAR_SPOTS[1].y);
      expect(eventNamesAbout(still, walker)).toEqual([]);
    });
  });

  it('Shows a still player to a viewer who walks up to them', () => {
    const [viewer, still] = crew;
    walkTo(still, FAR_SPOTS[2].x - 100, FAR_SPOTS[2].y);
    clearSentEvents();
    walkTo(viewer, FAR_SPOTS[2].x - 100 - CREW_SEND_PX + 20, FAR_SPOTS[2].y);
    const received = positionEventsAbout(viewer, still);
    expect(received.map(each => each.event)).toEqual(['playerJoined']);
    expect(received[0].model.location).toMatchObject({ x: FAR_SPOTS[2].x - 100 });
  });

  it('Does not flicker for a player standing on the edge of sight', () => {
    const [walker, still] = crew;
    const insideX = FAR_SPOTS[2].x - CREW_SEND_PX + 10;
    const bandX = FAR_SPOTS[2].x - CREW_SEND_PX - VISION_HYSTERESIS_PX / 2;
    const outsideX = FAR_SPOTS[2].x - CREW_SEND_PX - VISION_HYSTERESIS_PX - 20;
    walkTo(walker, insideX, FAR_SPOTS[2].y);
    for (let round = 0; round < 5; round += 1) {
      walkTo(walker, bandX, FAR_SPOTS[2].y);
      walkTo(walker, insideX, FAR_SPOTS[2].y);
    }
    walkTo(walker, outsideX, FAR_SPOTS[2].y);
    for (let round = 0; round < 5; round += 1) {
      walkTo(walker, bandX, FAR_SPOTS[2].y);
      walkTo(walker, outsideX, FAR_SPOTS[2].y);
    }
    const names = eventNamesAbout(still, walker);
    expect(countOf(names, 'playerJoined')).toBe(1);
    expect(countOf(names, 'playerDisconnect')).toBe(1);
    expect(names[names.length - 1]).toBe('playerDisconnect');
  });

  it('Lets an Impostor see further than a Crewmate', () => {
    const [crewmate] = crew;
    const between = (CREW_SEND_PX + IMPOSTOR_SEND_PX) / 2;
    placeAt(impostor, FAR_SPOTS[1].x, FAR_SPOTS[1].y + between);
    expect(eventNamesAbout(impostor, crewmate)).toEqual(['playerJoined']);
    expect(eventNamesAbout(crewmate, impostor)).toEqual([]);
    clearSentEvents();
    walkTo(crewmate, FAR_SPOTS[1].x + 20, FAR_SPOTS[1].y);
    expect(countOf(eventNamesAbout(impostor, crewmate), 'playerMoved')).toBeGreaterThan(0);
    expect(eventNamesAbout(crewmate, impostor)).toEqual([]);
  });

  it('Lets ghosts see everyone, and never shows a ghost to the living', () => {
    const [victim, , , farCrewmate] = crew;
    placeAt(impostor, FAR_SPOTS[3].x + 50, FAR_SPOTS[3].y);
    placeAt(victim, FAR_SPOTS[3].x, FAR_SPOTS[3].y);
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    arcade.handleCommand(
      {
        type: 'ImpostorCommand',
        gameID: game.id,
        move: { moveType: 'KillPlayer', victimID: idOf(victim) },
      },
      playerOf(impostor),
    );
    nowSpy.mockRestore();
    ackLatestForceMove(impostor);
    expect(game.state.deadPlayers).toContain(idOf(victim));
    placeAt(impostor, FAR_SPOTS[0].x, FAR_SPOTS[0].y);
    clearSentEvents();

    walkTo(farCrewmate, FAR_SPOTS[4].x - 100, FAR_SPOTS[4].y);
    expect(countOf(eventNamesAbout(victim, farCrewmate), 'playerMoved')).toBeGreaterThan(0);
    // The ghost walks right up to the living Crewmate, who is told nothing
    walkTo(victim, FAR_SPOTS[4].x - 200, FAR_SPOTS[4].y);
    expect(eventNamesAbout(farCrewmate, victim)).toEqual([]);
    expect(eventNamesAbout(victim, farCrewmate)).not.toContain('playerDisconnect');
  });

  it('Shows an Impostor leaving a vent only to Crewmates who are close enough', () => {
    const [watcher] = crew;
    const ventCommand = (move: ImpostorMove) =>
      arcade.handleCommand({ type: 'ImpostorCommand', gameID: game.id, move }, playerOf(impostor));
    placeAt(watcher, electricalVent.x + 200, electricalVent.y + 300);
    placeAt(impostor, electricalVent.x + 20, electricalVent.y);
    ventCommand({ moveType: 'EnterVent', ventID: 'VentElectrical' });
    ventCommand({ moveType: 'TravelVent', targetVentID: 'VentMedBay' });
    clearSentEvents();
    // MedBay's vent is about 1140 px from the watcher: beyond the send radius and its band
    ventCommand({ moveType: 'ExitVent' });
    expect(eventNamesAbout(watcher, impostor)).toEqual([]);

    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // Wait out the vent cooldown (PR #53) before going back in
    const nowSpy = jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.now() + VENT_COOLDOWN_SEC * 1000 + 1);
    ventCommand({ moveType: 'EnterVent', ventID: 'VentMedBay' });
    ventCommand({ moveType: 'TravelVent', targetVentID: 'VentElectrical' });
    clearSentEvents();
    ventCommand({ moveType: 'ExitVent' });
    nowSpy.mockRestore();
    const received = positionEventsAbout(watcher, impostor);
    expect(received.map(each => each.event)).toEqual(['playerJoined']);
    expect(received[0].model.location).toMatchObject(electricalVent);
  });

  it('Tells only the players who could see a leaver that they left', () => {
    const [leaver, near, , far] = crew;
    walkTo(leaver, FAR_SPOTS[2].x - 200, FAR_SPOTS[2].y);
    clearSentEvents();
    getEventListener(leaver.socket, 'disconnect')('transport close');
    expect(countOf(eventNamesAbout(near, leaver), 'playerDisconnect')).toBe(1);
    for (const eachViewer of [impostor, far, crew[2]]) {
      expect(eventNamesAbout(eachViewer, leaver)).toEqual([]);
    }
    expect(townEmitter.emit).not.toHaveBeenCalledWith('playerDisconnect', expect.anything());
  });

  it('Does not announce a leaver the estimate alone brought into sight', () => {
    const [leaver, viewer] = crew;
    // Walk to 20 px outside the viewer's sight and leave the last move "still walking"
    const stopX = FAR_SPOTS[2].x - CREW_SEND_PX - 20;
    const steps = Math.ceil((stopX - FAR_SPOTS[1].x) / STEP_PX);
    for (let step = 1; step <= steps; step += 1) {
      clock.advance(HEARTBEAT_MS);
      const stepX = FAR_SPOTS[1].x + ((stopX - FAR_SPOTS[1].x) * step) / steps;
      leaver.moveTo(stepX, FAR_SPOTS[1].y, 'right', true);
    }
    expect(eventNamesAbout(viewer, leaver)).toEqual([]);
    // The server's estimate walks them on into sight, but the viewer was never sent them
    clock.advance(HEARTBEAT_MS);
    expect(town.estimatedLocationOf(idOf(leaver))?.x).toBeGreaterThan(
      FAR_SPOTS[2].x - CREW_SEND_PX,
    );
    getEventListener(leaver.socket, 'disconnect')('transport close');
    expect(eventNamesAbout(viewer, leaver)).toEqual([]);
  });

  it('Lists an area occupant only to the players who may see them', () => {
    const [occupant, near, , far] = crew;
    placeAt(near, FAR_SPOTS[1].x + 300, FAR_SPOTS[1].y);
    clearSentEvents();
    arcade.add(playerOf(occupant));

    const occupantsSentTo = (viewer: MockedPlayer): PlayerID[][] =>
      viewer.socket.emit.mock.calls
        .filter(c => c[0] === 'interactableUpdate' && (c[1] as Interactable).id === 'Arcade1')
        .map(c => (c[1] as Interactable).occupants);
    expect(occupantsSentTo(near)).toEqual([[idOf(occupant)]]);
    for (const eachViewer of [impostor, far]) {
      expect(occupantsSentTo(eachViewer).flat()).not.toContain(idOf(occupant));
      const snapshot = town.getInteractableModelsVisibleTo(idOf(eachViewer));
      expect(snapshot.flatMap(each => each.occupants)).not.toContain(idOf(occupant));
    }
    expect(eventNamesAbout(far, occupant)).toEqual([]);
  });

  it('Shows everyone at the meeting table, and drops only who walks far away after', () => {
    jest.useFakeTimers({ now: Date.now(), doNotFake: ['performance'] });
    // The caller stands at the emergency button in the middle of the meeting table
    placeAt(crew[0], 5090, 1950);
    arcade.handleCommand(
      { type: 'ImpostorCommand', gameID: game.id, move: { moveType: 'CallMeeting' } },
      playerOf(crew[0]),
    );
    players.forEach(each => ackLatestForceMove(each));
    for (const eachViewer of players) {
      for (const eachSubject of players) {
        if (eachViewer !== eachSubject) {
          expect(eventNamesAbout(eachViewer, eachSubject)).toContain('playerJoined');
        }
      }
    }
    // Meeting chat reaches across the table, even between seats out of each other's sight
    getEventListener(
      crew[0].socket,
      'chatMessage',
    )({
      author: 'x',
      sid: nanoid(),
      body: 'who was it?',
      dateCreated: new Date(),
    } as ChatMessage);
    for (const eachViewer of players) {
      expect(eachViewer.socket.emit.mock.calls.some(c => c[0] === 'chatMessage')).toBe(true);
    }

    clearSentEvents();
    const settings = defaultSessionSettings;
    const meetingSec =
      settings.discussionDurationSec + settings.votingDurationSec + settings.resultsDurationSec;
    jest.advanceTimersByTime((meetingSec + 1) * 1000);
    expect(game.state.isMeetingActive).toBe(false);

    // The whole table is inside every send radius, so the end of the meeting changes nothing
    for (const eachSeat of DEFAULT_MEETING_SEATS) {
      for (const otherSeat of DEFAULT_MEETING_SEATS) {
        expect(distanceBetween(eachSeat, otherSeat)).toBeLessThanOrEqual(CREW_SEND_PX);
      }
    }
    for (const eachViewer of players) {
      for (const eachSubject of players) {
        expect(eventNamesAbout(eachViewer, eachSubject)).toEqual([]);
      }
    }
    // Walking away from the table, beyond even an Impostor's send radius and band, drops them
    const walker = crew[0];
    const stayers = players.filter(each => each !== walker);
    walkTo(walker, 5000, 3700);
    for (const eachStayer of stayers) {
      const names = eventNamesAbout(eachStayer, walker);
      expect(countOf(names, 'playerDisconnect')).toBe(1);
      expect(names[names.length - 1]).toBe('playerDisconnect');
      expect(eventNamesAbout(walker, eachStayer)).toEqual(['playerDisconnect']);
    }
  });

  describe('Places without a match in play are unchanged', () => {
    it('Keeps the starter broadcast in the normal town', async () => {
      game.endGame();
      const [townA, townB] = await joinPlayers(2);
      players.push(townA, townB);
      clearSentEvents();
      townA.moveTo(3000, 1000);
      expect(townEmitter.emit).toHaveBeenCalledWith(
        'playerMoved',
        expect.objectContaining({ id: idOf(townA) }),
      );
      expect(eventNamesAbout(townB, townA)).toEqual([]);
    });

    it('Sends lobby moves between far players; the match does not reach Arcade2', async () => {
      const arcade2 = town.getInteractable('Arcade2') as ImpostorArcadeArea;
      const lobby = await joinPlayers(2);
      players.push(...lobby);
      lobby.forEach(each => arcade2.handleCommand({ type: 'JoinGame' }, playerOf(each)));
      lobby[0].moveTo(500, 500);
      lobby[1].moveTo(8000, 6000);
      clearSentEvents();
      lobby[0].moveTo(520, 500);
      expect(eventNamesAbout(lobby[1], lobby[0])).toEqual(['playerMoved']);
      // The running match in Arcade1 is not affected by the lobby either
      walkTo(crew[0], FAR_SPOTS[1].x + 100, FAR_SPOTS[1].y);
      expect(eventNamesAbout(lobby[1], crew[0])).toEqual([]);
      expect(eventNamesAbout(crew[1], crew[0])).toEqual([]);
    });
  });
});
