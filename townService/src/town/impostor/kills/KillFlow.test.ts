// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import InvalidParametersError from '../../../lib/InvalidParametersError';
import {
  ForceMoveReason,
  ImpostorPrivateState,
  PlayerID,
  PlayerLocation,
} from '../../../types/CoveyTownSocket';
import FakeClock from '../FakeClock';
import SessionHost from '../SessionHost';
import VisibilityPolicy from '../visibility/VisibilityPolicy';
import KillFlow, { KillBody, KillRoster } from './KillFlow';
import KillValidator, {
  KillCheck,
  KillContext,
  KILL_DISTANCE_PX,
  KILL_INVALID_TARGET,
  KILL_NOT_ALLOWED,
  KILL_ON_COOLDOWN,
  KILL_OUT_OF_RANGE,
  KILL_POSITION_UNKNOWN,
  KILL_WRONG_PHASE,
} from './KillValidator';

const KILLER_ID = 'killer';
const VICTIM_ID = 'victim';
const BYSTANDER_ID = 'bystander';
const OTHER_IMPOSTOR_ID = 'other-impostor';
const TOWN_PLAYER_ID = 'town-player';
const START_MS = 1000000;
const COOLDOWN_SEC = 25;

/** The killer is walking left, 111.8 px from the victim, who is standing still */
const killerAt: PlayerLocation = { x: 1000, y: 1000, rotation: 'left', moving: true };
const victimAt: PlayerLocation = { x: 1100, y: 1050, rotation: 'back', moving: false };

/** One call on the mock host or the mock roster, in the order it happened */
interface Call {
  name: string;
  args: unknown[];
}

/** The calls that change something, in the order the flow has to make them */
const CHANGES_IN_ORDER = [
  'roster.markDead',
  'roster.addBody',
  'roster.setKillCooldownEndsAt',
  'host.forceMove',
  'host.resyncPositions',
];

/** The calls that only ask, which the flow needs to judge a request */
const QUESTIONS = [
  'host.estimatedLocationOf',
  'roster.livingPlayerIDs',
  'roster.impostorIDs',
  'roster.inPlayPhase',
  'roster.killCooldownEndsAtOf',
];

/** A SessionHost that does nothing but remember every call, in the list it is given */
class MockHost implements SessionHost {
  /** What estimatedLocationOf answers; a player missing here has no estimate */
  public readonly locations = new Map<PlayerID, PlayerLocation>();

  private readonly _calls: Call[];

  constructor(calls: Call[]) {
    this._calls = calls;
  }

  public setVisibilityPolicy(policy: VisibilityPolicy | undefined): void {
    this._calls.push({ name: 'host.setVisibilityPolicy', args: [policy] });
  }

  public resyncPositions(): void {
    this._calls.push({ name: 'host.resyncPositions', args: [] });
  }

  public forceMove(
    playerID: PlayerID,
    location: Partial<PlayerLocation>,
    reason: ForceMoveReason,
  ): void {
    this._calls.push({ name: 'host.forceMove', args: [playerID, location, reason] });
    const current = this.locations.get(playerID);
    if (current) {
      this.locations.set(playerID, { ...current, ...location });
    }
  }

  public sendPrivateState(playerID: PlayerID, state: ImpostorPrivateState): void {
    this._calls.push({ name: 'host.sendPrivateState', args: [playerID, state] });
  }

  public estimatedLocationOf(playerID: PlayerID): PlayerLocation | undefined {
    this._calls.push({ name: 'host.estimatedLocationOf', args: [playerID] });
    return this.locations.get(playerID);
  }

  public isInMatch(playerID: PlayerID): boolean {
    this._calls.push({ name: 'host.isInMatch', args: [playerID] });
    return true;
  }

  public setPlayersAboard(): void {}

  public sendTaskEffect(): void {}

  public sendVentEffect(): void {}

  public setPlayersInMatch(playerIDs: ReadonlyArray<PlayerID>): void {
    this._calls.push({ name: 'host.setPlayersInMatch', args: [playerIDs] });
  }

  public setMeetingActive(active: boolean): void {
    this._calls.push({ name: 'host.setMeetingActive', args: [active] });
  }
}

/** A KillRoster over plain fields that a test can set; it remembers every call it gets */
interface MockRoster extends KillRoster {
  living: Set<PlayerID>;
  impostors: Set<PlayerID>;
  playPhase: boolean;
  readonly cooldowns: Map<PlayerID, number>;
  readonly bodies: KillBody[];
}

/** A MockRoster that remembers every call in the list it is given */
function createMockRoster(calls: Call[]): MockRoster {
  const roster: MockRoster = {
    living: new Set<PlayerID>(),
    impostors: new Set<PlayerID>(),
    playPhase: true,
    cooldowns: new Map<PlayerID, number>(),
    bodies: [],
    livingPlayerIDs() {
      calls.push({ name: 'roster.livingPlayerIDs', args: [] });
      return roster.living;
    },
    impostorIDs() {
      calls.push({ name: 'roster.impostorIDs', args: [] });
      return roster.impostors;
    },
    ventingPlayerIDs() {
      return new Set<PlayerID>();
    },
    inPlayPhase() {
      calls.push({ name: 'roster.inPlayPhase', args: [] });
      return roster.playPhase;
    },
    killCooldownEndsAtOf(playerID) {
      calls.push({ name: 'roster.killCooldownEndsAtOf', args: [playerID] });
      return roster.cooldowns.get(playerID);
    },
    markDead(playerID) {
      calls.push({ name: 'roster.markDead', args: [playerID] });
      roster.living.delete(playerID);
    },
    addBody(body) {
      calls.push({ name: 'roster.addBody', args: [body] });
      roster.bodies.push(body);
    },
    setKillCooldownEndsAt(playerID, endsAtMs) {
      calls.push({ name: 'roster.setKillCooldownEndsAt', args: [playerID, endsAtMs] });
      roster.cooldowns.set(playerID, endsAtMs);
    },
  };
  return roster;
}

describe('KillFlow', () => {
  let calls: Call[];
  let host: MockHost;
  let roster: MockRoster;
  let clock: FakeClock;
  let flow: KillFlow;

  function callNames(): string[] {
    return calls.map(eachCall => eachCall.name);
  }

  /** Every call that is not a plain question: a change to the roster or a request to the host */
  function callsBeyondQuestions(): string[] {
    return callNames().filter(eachName => !QUESTIONS.includes(eachName));
  }

  /** The arguments of the one call with this name; fails if there is not exactly one */
  function argsOfOnly(name: string): unknown[] {
    const matching = calls.filter(eachCall => eachCall.name === name);
    expect(matching).toHaveLength(1);
    return matching[0].args;
  }

  /** The message the flow rejects the request with, or undefined if it carried the kill out */
  function rejectionOf(
    killerID = KILLER_ID,
    victimID = VICTIM_ID,
    theFlow = flow,
  ): string | undefined {
    try {
      theFlow.kill(killerID, victimID);
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidParametersError);
      return (error as InvalidParametersError).message;
    }
    return undefined;
  }

  beforeEach(() => {
    calls = [];
    host = new MockHost(calls);
    roster = createMockRoster(calls);
    clock = new FakeClock(START_MS);
    host.locations.set(KILLER_ID, killerAt);
    host.locations.set(VICTIM_ID, victimAt);
    host.locations.set(BYSTANDER_ID, { x: 1150, y: 1050, rotation: 'front', moving: false });
    host.locations.set(OTHER_IMPOSTOR_ID, { x: 1000, y: 1100, rotation: 'front', moving: false });
    roster.living = new Set([KILLER_ID, VICTIM_ID, BYSTANDER_ID, OTHER_IMPOSTOR_ID]);
    roster.impostors = new Set([KILLER_ID, OTHER_IMPOSTOR_ID]);
    flow = new KillFlow(host, roster, clock, COOLDOWN_SEC);
  });

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  describe('a legal kill on a player a ghost shielded', () => {
    let shieldedFlow: KillFlow;
    let shielded: Set<string>;

    beforeEach(() => {
      shielded = new Set([VICTIM_ID]);
      shieldedFlow = new KillFlow(host, roster, clock, COOLDOWN_SEC, undefined, undefined, {
        breakIfShielded: victimID => shielded.delete(victimID),
      });
    });

    it('Kills nobody, adds no body and moves nobody, but starts the killer cooldown', () => {
      const result = shieldedFlow.kill(KILLER_ID, VICTIM_ID);
      expect(result).toEqual({
        victimID: VICTIM_ID,
        killerID: KILLER_ID,
        killCooldownEndsAtMs: START_MS + COOLDOWN_SEC * 1000,
        shielded: true,
      });
      expect(callsBeyondQuestions()).toEqual(['roster.setKillCooldownEndsAt']);
      expect(roster.bodies).toHaveLength(0);
    });
    it('Lets the next kill on the same player through, as the shield broke', () => {
      shieldedFlow.kill(KILLER_ID, VICTIM_ID);
      clock.advance(COOLDOWN_SEC * 1000);
      expect(shieldedFlow.kill(KILLER_ID, VICTIM_ID).shielded).toBe(false);
      expect(argsOfOnly('roster.markDead')).toEqual([VICTIM_ID]);
    });
    it('Refuses an illegal kill first: a shield never makes a refusal a used kill', () => {
      clock.advance(1);
      shieldedFlow.kill(KILLER_ID, VICTIM_ID);
      expect(() => shieldedFlow.kill(KILLER_ID, VICTIM_ID)).toThrow(InvalidParametersError);
    });
  });

  describe('a legal kill', () => {
    it('Makes the five changes in the agreed order and asks nothing else of anyone', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      expect(callsBeyondQuestions()).toEqual(CHANGES_IN_ORDER);
    });
    it('Marks the victim dead before it resyncs positions', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      const names = callNames();
      expect(names.indexOf('roster.markDead')).toBeGreaterThanOrEqual(0);
      expect(names.indexOf('roster.markDead')).toBeLessThan(names.indexOf('host.resyncPositions'));
    });
    it('Moves the killer before it resyncs positions', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      const names = callNames();
      expect(names.indexOf('host.forceMove')).toBeGreaterThanOrEqual(0);
      expect(names.indexOf('host.forceMove')).toBeLessThan(names.indexOf('host.resyncPositions'));
    });
    it('Makes the resync the last call of all, and makes it once', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      expect(callNames()[calls.length - 1]).toBe('host.resyncPositions');
      expect(callNames().filter(eachName => eachName === 'host.resyncPositions')).toHaveLength(1);
    });
    it('Marks the victim dead, and only the victim', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      expect(argsOfOnly('roster.markDead')).toEqual([VICTIM_ID]);
      expect(Array.from(roster.living).sort()).toEqual(
        [BYSTANDER_ID, KILLER_ID, OTHER_IMPOSTOR_ID].sort(),
      );
    });
    it("Moves the killer onto the victim's x and y with the reason KILL", () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      expect(argsOfOnly('host.forceMove')).toStrictEqual([
        KILLER_ID,
        { x: victimAt.x, y: victimAt.y },
        'KILL',
      ]);
    });
    it('Leaves the way the killer faces alone: only x and y are sent', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      const sentLocation = argsOfOnly('host.forceMove')[1] as Partial<PlayerLocation>;
      expect(Object.keys(sentLocation).sort()).toEqual(['x', 'y']);
      expect(host.locations.get(KILLER_ID)).toEqual({
        x: victimAt.x,
        y: victimAt.y,
        rotation: 'left',
        moving: true,
      });
    });
    it('Sets the cooldown of the killer to now plus the cooldown in milliseconds', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      expect(argsOfOnly('roster.setKillCooldownEndsAt')).toEqual([
        KILLER_ID,
        START_MS + COOLDOWN_SEC * 1000,
      ]);
      expect(roster.cooldowns.get(KILLER_ID)).toBe(1025000);
    });
    it.each([
      [0.5, 500],
      [1, 1000],
      [60, 60000],
      [0, 0],
    ])('Turns a cooldown of %s seconds into %s milliseconds', (seconds, milliseconds) => {
      const otherFlow = new KillFlow(host, roster, clock, seconds);
      otherFlow.kill(KILLER_ID, VICTIM_ID);
      expect(roster.cooldowns.get(KILLER_ID)).toBe(START_MS + milliseconds);
    });
    it('Counts the cooldown from the time of the request, not from when the flow was built', () => {
      clock.advance(7000);
      flow.kill(KILLER_ID, VICTIM_ID);
      expect(roster.cooldowns.get(KILLER_ID)).toBe(START_MS + 7000 + COOLDOWN_SEC * 1000);
    });
    it('Sets no cooldown for the victim or anyone else', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      expect(Array.from(roster.cooldowns.keys())).toEqual([KILLER_ID]);
    });
    it("Puts the body at the victim's estimated location, not the killer's", () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      expect(argsOfOnly('roster.addBody')).toEqual([{ playerID: VICTIM_ID, location: victimAt }]);
      expect(roster.bodies).toHaveLength(1);
      expect(roster.bodies[0].location).not.toEqual(killerAt);
    });
    it('Keeps its own copy of that location in the body', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      expect(roster.bodies[0].location).not.toBe(victimAt);
      expect(roster.bodies[0].location).toEqual(victimAt);
    });
    it('Returns the difference: who died, who killed, the body and the new cooldown end', () => {
      const result = flow.kill(KILLER_ID, VICTIM_ID);
      expect(result).toEqual({
        victimID: VICTIM_ID,
        killerID: KILLER_ID,
        body: { playerID: VICTIM_ID, location: victimAt },
        killCooldownEndsAtMs: START_MS + COOLDOWN_SEC * 1000,
        shielded: false,
      });
      expect(result.body).toEqual(roster.bodies[0]);
      expect(result.killCooldownEndsAtMs).toBe(roster.cooldowns.get(KILLER_ID));
    });
    it('Judges the positions the host estimated, for the killer and for the victim', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      const asked = calls
        .filter(eachCall => eachCall.name === 'host.estimatedLocationOf')
        .map(eachCall => eachCall.args[0])
        .sort();
      expect(asked).toEqual([KILLER_ID, VICTIM_ID].sort());
    });
    it('Allows a kill exactly when the killer cooldown ends', () => {
      roster.cooldowns.set(KILLER_ID, START_MS);
      expect(rejectionOf()).toBeUndefined();
      expect(roster.bodies).toHaveLength(1);
    });
  });

  describe('the context it judges', () => {
    it('Is built from the host, the roster, the clock and the distance', () => {
      roster.cooldowns.set(KILLER_ID, START_MS - 1);
      // A snapshot taken during the check: the roster's own sets change once the kill happens
      const seen: KillContext[] = [];
      const spy: KillCheck = context => {
        seen.push({
          ...context,
          livingPlayerIDs: new Set(context.livingPlayerIDs),
          impostorIDs: new Set(context.impostorIDs),
        });
        return undefined;
      };
      const spyingFlow = new KillFlow(host, roster, clock, COOLDOWN_SEC, new KillValidator([spy]));
      spyingFlow.kill(KILLER_ID, VICTIM_ID);
      expect(seen).toHaveLength(1);
      expect(seen[0]).toEqual({
        inPlayPhase: true,
        killerID: KILLER_ID,
        victimID: VICTIM_ID,
        killerLocation: killerAt,
        victimLocation: victimAt,
        nowMs: START_MS,
        killCooldownEndsAtMs: START_MS - 1,
        killDistancePx: KILL_DISTANCE_PX,
        livingPlayerIDs: new Set([KILLER_ID, VICTIM_ID, BYSTANDER_ID, OTHER_IMPOSTOR_ID]),
        impostorIDs: new Set([KILLER_ID, OTHER_IMPOSTOR_ID]),
        ventingPlayerIDs: new Set(),
      });
    });
    it('Says the game is not in the play phase when the roster says so', () => {
      roster.playPhase = false;
      expect(rejectionOf()).toBe(KILL_WRONG_PHASE);
    });
  });

  describe('the kill distance', () => {
    it('Defaults to KILL_DISTANCE_PX: a victim exactly that far away is allowed', () => {
      host.locations.set(VICTIM_ID, {
        ...victimAt,
        x: killerAt.x + KILL_DISTANCE_PX,
        y: killerAt.y,
      });
      expect(rejectionOf()).toBeUndefined();
    });
    it('Defaults to KILL_DISTANCE_PX: a victim 1 px further away is out of range', () => {
      host.locations.set(VICTIM_ID, {
        ...victimAt,
        x: killerAt.x + KILL_DISTANCE_PX + 1,
        y: killerAt.y,
      });
      expect(rejectionOf()).toBe(KILL_OUT_OF_RANGE);
    });
    it('Takes another distance from the constructor', () => {
      // The victim is 111.8 px away
      const closeFlow = new KillFlow(host, roster, clock, COOLDOWN_SEC, undefined, 111);
      const farFlow = new KillFlow(host, roster, clock, COOLDOWN_SEC, undefined, 112);
      expect(rejectionOf(KILLER_ID, VICTIM_ID, closeFlow)).toBe(KILL_OUT_OF_RANGE);
      expect(rejectionOf(KILLER_ID, VICTIM_ID, farFlow)).toBeUndefined();
    });
  });

  describe('a validator of its own', () => {
    it('Runs its extra checks after the built-in ones and rejects with their message', () => {
      const extra: KillCheck = () => 'Kills are paused';
      const strictFlow = new KillFlow(
        host,
        roster,
        clock,
        COOLDOWN_SEC,
        new KillValidator([extra]),
      );
      expect(rejectionOf(KILLER_ID, VICTIM_ID, strictFlow)).toBe('Kills are paused');
      expect(callsBeyondQuestions()).toEqual([]);
    });
    it('Is not asked anything about a kill the built-in checks reject', () => {
      const extra = jest.fn<string | undefined, [KillContext]>(() => undefined);
      const spyingFlow = new KillFlow(
        host,
        roster,
        clock,
        COOLDOWN_SEC,
        new KillValidator([extra]),
      );
      roster.playPhase = false;
      expect(rejectionOf(KILLER_ID, VICTIM_ID, spyingFlow)).toBe(KILL_WRONG_PHASE);
      expect(extra).not.toHaveBeenCalled();
    });
  });

  describe('a rejected kill changes nothing', () => {
    interface Rejection {
      name: string;
      message: string;
      killerID?: PlayerID;
      victimID?: PlayerID;
      setUp?: () => void;
    }

    const rejections: ReadonlyArray<Rejection> = [
      {
        name: 'game is not in the play phase',
        message: KILL_WRONG_PHASE,
        setUp: () => {
          roster.playPhase = false;
        },
      },
      {
        name: 'killer is dead',
        message: KILL_NOT_ALLOWED,
        setUp: () => {
          roster.living.delete(KILLER_ID);
        },
      },
      { name: 'killer is a Crewmate', message: KILL_NOT_ALLOWED, killerID: BYSTANDER_ID },
      { name: 'killer is not in the match', message: KILL_NOT_ALLOWED, killerID: TOWN_PLAYER_ID },
      { name: 'killer targets themself', message: KILL_INVALID_TARGET, victimID: KILLER_ID },
      {
        name: 'victim is another Impostor',
        message: KILL_INVALID_TARGET,
        victimID: OTHER_IMPOSTOR_ID,
      },
      {
        name: 'victim is dead',
        message: KILL_INVALID_TARGET,
        setUp: () => {
          roster.living.delete(VICTIM_ID);
        },
      },
      {
        name: 'victim is not in the match',
        message: KILL_INVALID_TARGET,
        victimID: TOWN_PLAYER_ID,
      },
      {
        name: 'host has no position for the killer',
        message: KILL_POSITION_UNKNOWN,
        setUp: () => {
          host.locations.delete(KILLER_ID);
        },
      },
      {
        name: 'host has no position for the victim',
        message: KILL_POSITION_UNKNOWN,
        setUp: () => {
          host.locations.delete(VICTIM_ID);
        },
      },
      {
        name: 'cooldown is running',
        message: KILL_ON_COOLDOWN,
        setUp: () => {
          roster.cooldowns.set(KILLER_ID, START_MS + 1);
        },
      },
      {
        name: 'victim is out of range',
        message: KILL_OUT_OF_RANGE,
        setUp: () => {
          host.locations.set(VICTIM_ID, { ...victimAt, x: 5000 });
        },
      },
    ];

    it.each(rejections.map(eachRejection => [eachRejection.name, eachRejection] as const))(
      'Throws and calls nothing but questions when the %s',
      (_name, rejection) => {
        rejection.setUp?.();
        const livingBefore = Array.from(roster.living).sort();
        const cooldownsBefore = Array.from(roster.cooldowns.entries());
        const locationsBefore = Array.from(host.locations.entries());

        const message = rejectionOf(rejection.killerID, rejection.victimID);

        expect(message).toBe(rejection.message);
        expect(callsBeyondQuestions()).toEqual([]);
        expect(Array.from(roster.living).sort()).toEqual(livingBefore);
        expect(Array.from(roster.cooldowns.entries())).toEqual(cooldownsBefore);
        expect(Array.from(host.locations.entries())).toEqual(locationsBefore);
        expect(roster.bodies).toEqual([]);
      },
    );
    it('Throws instead of returning a result', () => {
      roster.playPhase = false;
      expect(() => flow.kill(KILLER_ID, VICTIM_ID)).toThrow(InvalidParametersError);
    });
    it('Can try again after a rejection, and then carries the kill out', () => {
      roster.playPhase = false;
      expect(rejectionOf()).toBe(KILL_WRONG_PHASE);
      roster.playPhase = true;
      expect(rejectionOf()).toBeUndefined();
      expect(callsBeyondQuestions()).toEqual(CHANGES_IN_ORDER);
    });
  });

  describe('positions the host does not know', () => {
    it('Rejects with KILL_POSITION_UNKNOWN when the host answers undefined for the victim', () => {
      host.locations.delete(VICTIM_ID);
      expect(rejectionOf()).toBe(KILL_POSITION_UNKNOWN);
    });
    it('Rejects with KILL_POSITION_UNKNOWN when the host answers undefined for the killer', () => {
      host.locations.delete(KILLER_ID);
      expect(rejectionOf()).toBe(KILL_POSITION_UNKNOWN);
    });
    it('Rejects with KILL_POSITION_UNKNOWN when it knows neither', () => {
      host.locations.clear();
      expect(rejectionOf()).toBe(KILL_POSITION_UNKNOWN);
    });
    it('Does not say where a dead victim is: unknown and far away give the same answer', () => {
      roster.living.delete(VICTIM_ID);
      host.locations.delete(VICTIM_ID);
      const whenUnknown = rejectionOf();
      host.locations.set(VICTIM_ID, { ...victimAt, x: 9000 });
      expect(whenUnknown).toBe(KILL_INVALID_TARGET);
      expect(rejectionOf()).toBe(KILL_INVALID_TARGET);
    });
  });

  describe('a second kill on the same victim', () => {
    it('Is rejected when the same killer tries again', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      calls.length = 0;
      expect(rejectionOf()).toBe(KILL_INVALID_TARGET);
      expect(callsBeyondQuestions()).toEqual([]);
    });
    it('Is rejected when another Impostor tries it', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      calls.length = 0;
      expect(rejectionOf(OTHER_IMPOSTOR_ID, VICTIM_ID)).toBe(KILL_INVALID_TARGET);
      expect(callsBeyondQuestions()).toEqual([]);
    });
    it('Leaves exactly one body, one death, one move, one resync and one cooldown', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      rejectionOf();
      rejectionOf(OTHER_IMPOSTOR_ID, VICTIM_ID);
      expect(roster.bodies).toHaveLength(1);
      expect(callNames().filter(eachName => eachName === 'roster.markDead')).toHaveLength(1);
      expect(callNames().filter(eachName => eachName === 'host.forceMove')).toHaveLength(1);
      expect(callNames().filter(eachName => eachName === 'host.resyncPositions')).toHaveLength(1);
      expect(roster.cooldowns.size).toBe(1);
    });
  });

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  describe('an Impostor aiming at another Impostor (DS-16)', () => {
    it('Is rejected by the default validator, which has no extra check', () => {
      expect(rejectionOf(KILLER_ID, OTHER_IMPOSTOR_ID)).toBe(KILL_INVALID_TARGET);
    });
    it('Changes nothing: no death, no body, no cooldown, no move, no resync', () => {
      rejectionOf(KILLER_ID, OTHER_IMPOSTOR_ID);
      const names = callNames();
      ['roster.markDead', 'roster.addBody', 'roster.setKillCooldownEndsAt'].forEach(eachName =>
        expect(names).not.toContain(eachName),
      );
      ['host.forceMove', 'host.resyncPositions', 'host.sendPrivateState'].forEach(eachName =>
        expect(names).not.toContain(eachName),
      );
      expect(roster.living.has(OTHER_IMPOSTOR_ID)).toBe(true);
      expect(roster.bodies).toEqual([]);
      expect(roster.cooldowns.size).toBe(0);
    });
    it('Says the same thing when the partner is out of range or the killer is on cooldown', () => {
      const answers = [rejectionOf(KILLER_ID, OTHER_IMPOSTOR_ID)];
      host.locations.set(OTHER_IMPOSTOR_ID, { ...victimAt, x: 9000 });
      answers.push(rejectionOf(KILLER_ID, OTHER_IMPOSTOR_ID));
      roster.cooldowns.set(KILLER_ID, START_MS + 5000);
      answers.push(rejectionOf(KILLER_ID, OTHER_IMPOSTOR_ID));
      host.locations.delete(OTHER_IMPOSTOR_ID);
      answers.push(rejectionOf(KILLER_ID, OTHER_IMPOSTOR_ID));
      expect(answers).toEqual(Array(4).fill(KILL_INVALID_TARGET));
    });
    it('Still lets the same Impostor kill a Crewmate afterwards', () => {
      rejectionOf(KILLER_ID, OTHER_IMPOSTOR_ID);
      expect(rejectionOf(KILLER_ID, VICTIM_ID)).toBeUndefined();
      expect(roster.living.has(OTHER_IMPOSTOR_ID)).toBe(true);
      expect(roster.bodies).toHaveLength(1);
    });
  });

  describe('who may kill, and when', () => {
    it('Rejects a kill by a Crewmate', () => {
      expect(rejectionOf(BYSTANDER_ID, VICTIM_ID)).toBe(KILL_NOT_ALLOWED);
      expect(roster.bodies).toEqual([]);
    });
    it('Tells a Crewmate the same thing whether the victim is near, far away or nowhere', () => {
      const answers: Array<string | undefined> = [];
      for (const eachVictimLocation of [victimAt, { ...victimAt, x: 9000 }, undefined]) {
        if (eachVictimLocation) {
          host.locations.set(VICTIM_ID, eachVictimLocation);
        } else {
          host.locations.delete(VICTIM_ID);
        }
        answers.push(rejectionOf(BYSTANDER_ID, VICTIM_ID));
      }
      expect(answers).toEqual([KILL_NOT_ALLOWED, KILL_NOT_ALLOWED, KILL_NOT_ALLOWED]);
    });
    it('Rejects every kill outside the play phase, also by an Impostor', () => {
      roster.playPhase = false;
      expect(rejectionOf(KILLER_ID, VICTIM_ID)).toBe(KILL_WRONG_PHASE);
      expect(rejectionOf(OTHER_IMPOSTOR_ID, VICTIM_ID)).toBe(KILL_WRONG_PHASE);
      expect(rejectionOf(BYSTANDER_ID, VICTIM_ID)).toBe(KILL_WRONG_PHASE);
      expect(callsBeyondQuestions()).toEqual([]);
    });
    it('Lets the Impostor kill again once the cooldown has run out, and not before', () => {
      flow.kill(KILLER_ID, VICTIM_ID);
      calls.length = 0;
      clock.advance(COOLDOWN_SEC * 1000 - 1);
      expect(rejectionOf(KILLER_ID, BYSTANDER_ID)).toBe(KILL_ON_COOLDOWN);
      expect(callsBeyondQuestions()).toEqual([]);
      clock.advance(1);
      expect(rejectionOf(KILLER_ID, BYSTANDER_ID)).toBeUndefined();
      expect(callsBeyondQuestions()).toEqual(CHANGES_IN_ORDER);
      expect(roster.cooldowns.get(KILLER_ID)).toBe(START_MS + 2 * COOLDOWN_SEC * 1000);
    });
  });
});
