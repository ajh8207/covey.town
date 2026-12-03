// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { DeepMockProxy, mockDeep, mockReset } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import AgoraVideo from '../lib/AgoraVideo';
import { MockedPlayer, mockPlayer } from '../TestUtils';
import {
  ForceMovePayload,
  Player as PlayerModel,
  PlayerID,
  TownEmitter,
} from '../types/CoveyTownSocket';
import FakeClock from './impostor/FakeClock';
import KillFlow, { KillBody, KillRoster } from './impostor/kills/KillFlow';
import {
  KILL_INVALID_TARGET,
  KILL_NOT_ALLOWED,
  KILL_ON_COOLDOWN,
  KILL_OUT_OF_RANGE,
  KILL_WRONG_PHASE,
} from './impostor/kills/KillValidator';
import SessionVisibilityPolicy, {
  VisibilityClass,
  VisibilityRoster,
} from './impostor/visibility/SessionVisibilityPolicy';
import Town from './Town';

const mockVideoClient = mockDeep<AgoraVideo>();
jest.spyOn(AgoraVideo, 'getInstance').mockReturnValue(mockVideoClient);

const START_MS = 1000000;
const COOLDOWN_SEC = 25;

/** Ship coordinates, far from every town area. The killer and the victim are 111.8 px apart. */
const killerSpot = { x: 5000, y: 4000 };
const victimSpot = { x: 5100, y: 4050 };
const bystanderSpot = { x: 5150, y: 4050 };
const ghostSpot = { x: 5000, y: 4100 };

/**
 * The part of the game session that a kill talks to, in plain fields: it answers the visibility
 * policy (who is alive and who is a ghost) and the kill flow (phase, roles, cooldown, bodies).
 */
class FakeSession implements KillRoster, VisibilityRoster {
  public readonly classes = new Map<PlayerID, VisibilityClass>();

  public impostors = new Set<PlayerID>();

  public playPhase = true;

  public readonly cooldowns = new Map<PlayerID, number>();

  public readonly bodies: KillBody[] = [];

  public visibilityClassOf(playerID: PlayerID): VisibilityClass {
    return this.classes.get(playerID) ?? 'spectator';
  }

  public livingPlayerIDs(): ReadonlySet<PlayerID> {
    const living = new Set<PlayerID>();
    this.classes.forEach((eachClass, playerID) => {
      if (eachClass === 'alive') {
        living.add(playerID);
      }
    });
    return living;
  }

  public impostorIDs(): ReadonlySet<PlayerID> {
    return this.impostors;
  }

  public ventingPlayerIDs(): ReadonlySet<PlayerID> {
    return new Set<PlayerID>();
  }

  public inPlayPhase(): boolean {
    return this.playPhase;
  }

  public killCooldownEndsAtOf(playerID: PlayerID): number | undefined {
    return this.cooldowns.get(playerID);
  }

  public markDead(playerID: PlayerID): void {
    this.classes.set(playerID, 'ghost');
  }

  public addBody(body: KillBody): void {
    this.bodies.push(body);
  }

  public setKillCooldownEndsAt(playerID: PlayerID, endsAtMs: number): void {
    this.cooldowns.set(playerID, endsAtMs);
  }
}

describe('KillFlow with the real Town as its host (3.B2)', () => {
  const townEmitter: DeepMockProxy<TownEmitter> = mockDeep<TownEmitter>();
  let clock: FakeClock;
  let town: Town;
  let session: FakeSession;
  let flow: KillFlow;
  let killer: MockedPlayer;
  let victim: MockedPlayer;
  let bystander: MockedPlayer;
  let ghost: MockedPlayer;
  let allPlayers: MockedPlayer[];
  const labels = new Map<PlayerID, string>();

  function idOf(mockedPlayer: MockedPlayer): PlayerID {
    if (!mockedPlayer.player) {
      throw new Error('Mocked player was not added to the town');
    }
    return mockedPlayer.player.id;
  }

  /**
   * Everything `viewer` received by any route of its own, oldest first, as 'playerMoved:victim'
   * for an event about a player and just the event name for any other event.
   */
  function receivedBy(viewer: MockedPlayer): string[] {
    return [viewer.socket.emit.mock.calls, viewer.socketToRoomMock.emit.mock.calls].flatMap(
      eachRoute =>
        eachRoute.map(eachCall => {
          const payload = eachCall[1] as PlayerModel | undefined;
          const subject = payload?.id !== undefined ? labels.get(payload.id) : undefined;
          return subject ? `${eachCall[0]}:${subject}` : (eachCall[0] as string);
        }),
    );
  }

  function forceMovesReceivedBy(viewer: MockedPlayer): ForceMovePayload[] {
    return viewer.socket.emit.mock.calls
      .filter(eachCall => eachCall[0] === 'forceMove')
      .map(eachCall => eachCall[1] as ForceMovePayload);
  }

  function clearSentEvents(): void {
    for (const eachPlayer of allPlayers) {
      eachPlayer.socket.emit.mockClear();
      eachPlayer.socketToRoomMock.emit.mockClear();
    }
    mockReset(townEmitter);
  }

  /** Everything the kill flow and the Town know that a rejected kill must leave alone */
  function stateOfTheMatch(): string {
    return JSON.stringify({
      classes: Array.from(session.classes.entries()),
      cooldowns: Array.from(session.cooldowns.entries()),
      bodies: session.bodies,
      locations: allPlayers.map(eachPlayer => eachPlayer.player?.location),
      estimates: allPlayers.map(eachPlayer => town.estimatedLocationOf(idOf(eachPlayer))),
    });
  }

  beforeEach(async () => {
    clock = new FakeClock(START_MS);
    town = new Town(nanoid(), false, nanoid(), townEmitter, clock);
    killer = mockPlayer(town.townID);
    victim = mockPlayer(town.townID);
    bystander = mockPlayer(town.townID);
    ghost = mockPlayer(town.townID);
    allPlayers = [killer, victim, bystander, ghost];
    killer.player = await town.addPlayer(killer.userName, killer.socket);
    victim.player = await town.addPlayer(victim.userName, victim.socket);
    bystander.player = await town.addPlayer(bystander.userName, bystander.socket);
    ghost.player = await town.addPlayer(ghost.userName, ghost.socket);
    labels.clear();
    labels.set(idOf(killer), 'killer');
    labels.set(idOf(victim), 'victim');
    labels.set(idOf(bystander), 'bystander');
    labels.set(idOf(ghost), 'ghost');
    killer.moveTo(killerSpot.x, killerSpot.y, 'left', false);
    victim.moveTo(victimSpot.x, victimSpot.y, 'back', false);
    bystander.moveTo(bystanderSpot.x, bystanderSpot.y, 'front', false);
    ghost.moveTo(ghostSpot.x, ghostSpot.y, 'front', false);

    // A match in progress: everyone is in it, the killer is the only Impostor, and a fourth
    // player died earlier and is a ghost already.
    town.setPlayersInMatch(allPlayers.map(eachPlayer => idOf(eachPlayer)));
    session = new FakeSession();
    session.classes.set(idOf(killer), 'alive');
    session.classes.set(idOf(victim), 'alive');
    session.classes.set(idOf(bystander), 'alive');
    session.classes.set(idOf(ghost), 'ghost');
    session.impostors = new Set([idOf(killer)]);
    town.setVisibilityPolicy(new SessionVisibilityPolicy(session));
    town.resyncPositions();
    flow = new KillFlow(town, session, clock, COOLDOWN_SEC);
    clearSentEvents();
  });

  it('Starts with the living not knowing the ghost, and the ghost knowing everyone', () => {
    // Guards the setup: the checks below only mean something if this is the starting point.
    for (const eachPlayer of allPlayers) {
      expect(receivedBy(eachPlayer)).toEqual([]);
    }
    bystander.moveTo(bystanderSpot.x + 1, bystanderSpot.y, 'front', false);
    ghost.moveTo(ghostSpot.x + 1, ghostSpot.y, 'front', false);
    expect(receivedBy(ghost)).toEqual(['playerMoved:bystander', 'playerMoved:ghost']);
    expect(receivedBy(killer)).toEqual(['playerMoved:bystander']);
  });

  describe('A legal kill', () => {
    it('Tells only the killer to move, to the victim spot, with the reason KILL', () => {
      flow.kill(idOf(killer), idOf(victim));
      expect(forceMovesReceivedBy(killer)).toEqual([
        { location: { x: victimSpot.x, y: victimSpot.y }, seq: 1, reason: 'KILL' },
      ]);
      for (const eachOther of [victim, bystander, ghost]) {
        expect(forceMovesReceivedBy(eachOther)).toEqual([]);
      }
      expect(townEmitter.emit).not.toHaveBeenCalled();
    });
    it('Tells a living bystander that the killer moved, then that the victim is gone', () => {
      flow.kill(idOf(killer), idOf(victim));
      expect(receivedBy(bystander)).toEqual(['playerMoved:killer', 'playerDisconnect:victim']);
    });
    it('Tells the living bystander nothing else about the victim', () => {
      flow.kill(idOf(killer), idOf(victim));
      const aboutVictim = receivedBy(bystander).filter(eachEvent => eachEvent.endsWith(':victim'));
      expect(aboutVictim).toEqual(['playerDisconnect:victim']);
    });
    it('Tells the killer about their own move, the victim leaving and the forced move', () => {
      flow.kill(idOf(killer), idOf(victim));
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
      // Since EX-13 a move brings the mover's own player list in line, so the killer learns the
      // victim is gone during the forced move itself, before the forceMove event.
      expect(receivedBy(killer)).toEqual([
        'playerMoved:killer',
        'playerDisconnect:victim',
        'forceMove',
      ]);
    });
    it('Lets the victim, now a ghost, see everyone, including the ghost hidden while alive', () => {
      // While alive the victim could not see the earlier ghost (the setup resync removed it); as a
      // ghost they see everyone, so the resync adds it back. Nobody is hidden from them.
      flow.kill(idOf(killer), idOf(victim));
      expect(receivedBy(victim)).toEqual(['playerMoved:killer', 'playerJoined:ghost']);
    });
    it('Lets the other ghost keep seeing everyone: only the killer moved', () => {
      flow.kill(idOf(killer), idOf(victim));
      expect(receivedBy(ghost)).toEqual(['playerMoved:killer']);
    });
    it('Keeps both ghosts seeing every later move of the living', () => {
      flow.kill(idOf(killer), idOf(victim));
      clearSentEvents();
      bystander.moveTo(bystanderSpot.x + 5, bystanderSpot.y, 'front', true);
      expect(receivedBy(victim)).toEqual(['playerMoved:bystander']);
      expect(receivedBy(ghost)).toEqual(['playerMoved:bystander']);
    });
    it('Keeps the victim hidden from the living: their later moves reach only the ghosts', () => {
      flow.kill(idOf(killer), idOf(victim));
      clearSentEvents();
      victim.moveTo(victimSpot.x + 50, victimSpot.y, 'right', true);
      expect(receivedBy(ghost)).toEqual(['playerMoved:victim']);
      expect(receivedBy(victim)).toEqual(['playerMoved:victim']);
      expect(receivedBy(killer)).toEqual([]);
      expect(receivedBy(bystander)).toEqual([]);
    });
    it('Moves the killer on the server onto the victim, keeping the way they face', () => {
      flow.kill(idOf(killer), idOf(victim));
      expect(killer.player?.location).toMatchObject({
        x: victimSpot.x,
        y: victimSpot.y,
        rotation: 'left',
      });
      expect(town.estimatedLocationOf(idOf(killer))).toMatchObject({
        x: victimSpot.x,
        y: victimSpot.y,
      });
    });
    it('Records the death, the body at the victim, and the killer cooldown in the roster', () => {
      const result = flow.kill(idOf(killer), idOf(victim));
      expect(session.visibilityClassOf(idOf(victim))).toBe('ghost');
      expect(session.visibilityClassOf(idOf(killer))).toBe('alive');
      expect(session.bodies).toHaveLength(1);
      expect(session.bodies[0].playerID).toBe(idOf(victim));
      expect(session.bodies[0].location).toMatchObject({ x: victimSpot.x, y: victimSpot.y });
      expect(session.cooldowns.get(idOf(killer))).toBe(START_MS + COOLDOWN_SEC * 1000);
      expect(result).toEqual({
        victimID: idOf(victim),
        killerID: idOf(killer),
        body: session.bodies[0],
        killCooldownEndsAtMs: START_MS + COOLDOWN_SEC * 1000,
        shielded: false,
      });
    });
    it('Judges the range with the Town estimate: a victim walking away is still found', () => {
      // The victim walks right at 400 px/s for 150 ms, so the estimate is 60 px ahead of the report
      victim.moveTo(victimSpot.x, victimSpot.y, 'right', true);
      clock.advance(150);
      clearSentEvents();
      const result = flow.kill(idOf(killer), idOf(victim));
      expect(result.body?.location.x).toBeCloseTo(victimSpot.x + 60, 5);
      expect(forceMovesReceivedBy(killer)[0].location.x).toBeCloseTo(victimSpot.x + 60, 5);
    });
  });

  describe('A rejected kill', () => {
    const rejections: ReadonlyArray<{
      name: string;
      message: string;
      killer: () => PlayerID;
      victim: () => PlayerID;
      setUp?: () => void;
    }> = [
      {
        name: 'a Crewmate tries to kill',
        message: KILL_NOT_ALLOWED,
        killer: () => idOf(bystander),
        victim: () => idOf(victim),
      },
      {
        name: 'the target is a ghost',
        message: KILL_INVALID_TARGET,
        killer: () => idOf(killer),
        victim: () => idOf(ghost),
      },
      {
        name: 'the killer targets themself',
        message: KILL_INVALID_TARGET,
        killer: () => idOf(killer),
        victim: () => idOf(killer),
      },
      {
        name: 'the game is not in the play phase',
        message: KILL_WRONG_PHASE,
        killer: () => idOf(killer),
        victim: () => idOf(victim),
        setUp: () => {
          session.playPhase = false;
        },
      },
      {
        name: 'the cooldown is running',
        message: KILL_ON_COOLDOWN,
        killer: () => idOf(killer),
        victim: () => idOf(victim),
        setUp: () => {
          session.cooldowns.set(idOf(killer), START_MS + 1);
        },
      },
      {
        name: 'the victim is out of range',
        message: KILL_OUT_OF_RANGE,
        killer: () => idOf(killer),
        victim: () => idOf(bystander),
        setUp: () => {
          bystander.moveTo(9000, 4000, 'front', false);
        },
      },
    ];

    it.each(rejections.map(eachRejection => [eachRejection.name, eachRejection] as const))(
      'Sends nothing to anyone and changes nothing when %s',
      (_name, rejection) => {
        rejection.setUp?.();
        clearSentEvents();
        const stateBefore = stateOfTheMatch();

        expect(() => flow.kill(rejection.killer(), rejection.victim())).toThrow(rejection.message);

        for (const eachPlayer of allPlayers) {
          expect(receivedBy(eachPlayer)).toEqual([]);
        }
        expect(townEmitter.emit).not.toHaveBeenCalled();
        expect(stateOfTheMatch()).toBe(stateBefore);
      },
    );
    it('Sends nothing and changes nothing for a second kill on the same victim', () => {
      flow.kill(idOf(killer), idOf(victim));
      clearSentEvents();
      const stateBefore = stateOfTheMatch();
      expect(() => flow.kill(idOf(killer), idOf(victim))).toThrow(KILL_INVALID_TARGET);
      for (const eachPlayer of allPlayers) {
        expect(receivedBy(eachPlayer)).toEqual([]);
      }
      expect(townEmitter.emit).not.toHaveBeenCalled();
      expect(stateOfTheMatch()).toBe(stateBefore);
      expect(session.bodies).toHaveLength(1);
    });
    it('Sends nothing for a kill the cooldown stops right after a legal kill', () => {
      flow.kill(idOf(killer), idOf(victim));
      clearSentEvents();
      expect(() => flow.kill(idOf(killer), idOf(bystander))).toThrow(KILL_ON_COOLDOWN);
      for (const eachPlayer of allPlayers) {
        expect(receivedBy(eachPlayer)).toEqual([]);
      }
    });
  });
});
