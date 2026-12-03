// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import InvalidParametersError from '../../../lib/InvalidParametersError';
import { PlayerID, PlayerLocation } from '../../../types/CoveyTownSocket';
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
const NOW_MS = 100000;
const RANGE_PX = 200;

/** A player standing at (x, y); rotation and movement play no part in the kill rules. */
function at(x: number, y: number, moving = false): PlayerLocation {
  return { x, y, rotation: 'front', moving };
}

/**
 * A kill that passes every built-in check: the play phase, an Impostor killer, both players
 * alive, 100 px apart, no cooldown running.
 */
function validContext(overrides: Partial<KillContext> = {}): KillContext {
  return {
    inPlayPhase: true,
    impostorIDs: new Set([KILLER_ID]),
    killerID: KILLER_ID,
    victimID: VICTIM_ID,
    killerLocation: at(1000, 1000),
    victimLocation: at(1100, 1000),
    nowMs: NOW_MS,
    killCooldownEndsAtMs: NOW_MS - 5000,
    killDistancePx: RANGE_PX,
    livingPlayerIDs: new Set([KILLER_ID, VICTIM_ID, BYSTANDER_ID]),
    ...overrides,
  };
}

/** The exact message the validator rejects the context with, or undefined if it accepts it. */
function rejectionOf(validator: KillValidator, context: KillContext): string | undefined {
  try {
    validator.validate(context);
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidParametersError);
    return (error as InvalidParametersError).message;
  }
  return undefined;
}

function withoutPlayer(context: KillContext, playerID: PlayerID): KillContext {
  const living = new Set(context.livingPlayerIDs);
  living.delete(playerID);
  return { ...context, livingPlayerIDs: living };
}

/** One way to break a single built-in check, independent of the ways to break the others. */
interface Breaker {
  name: string;
  message: string;
  apply(context: KillContext): KillContext;
}

/**
 * One breaker per way to fail a built-in check, in the order the validator has to run the checks.
 * Each leaves everything the other breakers look at alone, so any subset can be applied.
 */
const BREAKERS: ReadonlyArray<Breaker> = [
  {
    name: 'game is not in the play phase',
    message: KILL_WRONG_PHASE,
    apply: context => ({ ...context, inPlayPhase: false }),
  },
  {
    name: 'killer is dead',
    message: KILL_NOT_ALLOWED,
    apply: context => withoutPlayer(context, KILLER_ID),
  },
  {
    name: 'killer is not an Impostor',
    message: KILL_NOT_ALLOWED,
    apply: context => ({ ...context, impostorIDs: new Set([BYSTANDER_ID]) }),
  },
  {
    name: 'killer targets themself',
    message: KILL_INVALID_TARGET,
    apply: context => ({ ...context, victimID: KILLER_ID }),
  },
  {
    name: 'victim is dead',
    message: KILL_INVALID_TARGET,
    apply: context => withoutPlayer(context, VICTIM_ID),
  },
  {
    name: 'victim is an Impostor',
    message: KILL_INVALID_TARGET,
    apply: context => ({ ...context, impostorIDs: new Set([...context.impostorIDs, VICTIM_ID]) }),
  },
  {
    name: 'killer position is unknown',
    message: KILL_POSITION_UNKNOWN,
    apply: context => ({ ...context, killerLocation: undefined }),
  },
  {
    name: 'victim position is unknown',
    message: KILL_POSITION_UNKNOWN,
    apply: context => ({ ...context, victimLocation: undefined }),
  },
  {
    name: 'cooldown is running',
    message: KILL_ON_COOLDOWN,
    apply: context => ({ ...context, killCooldownEndsAtMs: context.nowMs + 1 }),
  },
  {
    name: 'victim is out of range',
    message: KILL_OUT_OF_RANGE,
    apply: context => ({ ...context, killDistancePx: 1 }),
  },
];

describe('KillValidator', () => {
  let validator: KillValidator;

  beforeEach(() => {
    validator = new KillValidator();
  });

  describe('rejection messages', () => {
    it('Has a different non-empty message for each kind of rejection', () => {
      const messages = [
        KILL_INVALID_TARGET,
        KILL_NOT_ALLOWED,
        KILL_ON_COOLDOWN,
        KILL_OUT_OF_RANGE,
        KILL_POSITION_UNKNOWN,
        KILL_WRONG_PHASE,
      ];
      expect(new Set(messages).size).toBe(messages.length);
      messages.forEach(eachMessage => expect(eachMessage.length).toBeGreaterThan(0));
    });
    it('Throws an InvalidParametersError whose message is the constant, not a copy of it', () => {
      const context = validContext({ killCooldownEndsAtMs: NOW_MS + 1 });
      expect(() => validator.validate(context)).toThrow(InvalidParametersError);
      expect(rejectionOf(validator, context)).toBe(KILL_ON_COOLDOWN);
    });
  });

  describe('a kill that passes every check', () => {
    it('Is accepted', () => {
      expect(rejectionOf(validator, validContext())).toBeUndefined();
    });
    it('Leaves the context typed with both positions known', () => {
      const context: KillContext = validContext();
      validator.validate(context);
      // This compiles only because validate narrows the type; an unknown position cannot get here.
      expect(context.killerLocation.x + context.victimLocation.x).toBe(2100);
    });
    it('Is accepted when only the killer and the victim are alive', () => {
      const context = validContext({ livingPlayerIDs: new Set([KILLER_ID, VICTIM_ID]) });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Ignores rotation, movement and the area a player stands in', () => {
      const context = validContext({
        killerLocation: { x: 1000, y: 1000, rotation: 'left', moving: true, interactableID: 'a' },
        victimLocation: { x: 1100, y: 1000, rotation: 'back', moving: true },
      });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Does not change the context it is given', () => {
      const context = Object.freeze(
        validContext({
          killerLocation: Object.freeze(at(1000, 1000)),
          victimLocation: Object.freeze(at(1100, 1000)),
        }),
      );
      const livingBefore = Array.from(context.livingPlayerIDs);
      expect(rejectionOf(validator, context)).toBeUndefined();
      expect(rejectionOf(validator, withoutPlayer(context, VICTIM_ID))).toBe(KILL_INVALID_TARGET);
      expect(Array.from(context.livingPlayerIDs)).toEqual(livingBefore);
    });
    it('Gives the same answer every time and from every validator', () => {
      const context = validContext({ killDistancePx: 99 });
      expect(rejectionOf(validator, context)).toBe(KILL_OUT_OF_RANGE);
      expect(rejectionOf(validator, context)).toBe(KILL_OUT_OF_RANGE);
      expect(rejectionOf(new KillValidator(), context)).toBe(KILL_OUT_OF_RANGE);
    });
  });

  describe('each check on its own', () => {
    it.each(BREAKERS.map(eachBreaker => [eachBreaker.name, eachBreaker] as const))(
      'Rejects when the %s and nothing else is wrong',
      (_name, breaker) => {
        expect(rejectionOf(validator, breaker.apply(validContext()))).toBe(breaker.message);
      },
    );
  });

  describe('game phase', () => {
    it('Rejects when the game is not in the play phase and nothing else is wrong', () => {
      const context = validContext({ inPlayPhase: false });
      expect(rejectionOf(validator, context)).toBe(KILL_WRONG_PHASE);
    });
    it('Accepts the same kill once the game is in the play phase', () => {
      expect(rejectionOf(validator, validContext({ inPlayPhase: true }))).toBeUndefined();
    });
    it('Rejects outside the play phase whatever else is wrong, even a Crewmate', () => {
      const everythingWrong = validContext({
        inPlayPhase: false,
        impostorIDs: new Set(),
        victimID: KILLER_ID,
        killerLocation: undefined,
        killCooldownEndsAtMs: NOW_MS + 5000,
        killDistancePx: 1,
        livingPlayerIDs: new Set(),
      });
      expect(rejectionOf(validator, everythingWrong)).toBe(KILL_WRONG_PHASE);
    });
    it('Uses a message of its own, not the one for a killer who may never kill', () => {
      expect(KILL_WRONG_PHASE).not.toBe(KILL_NOT_ALLOWED);
    });
  });

  describe('killer is an Impostor', () => {
    it('Rejects a killer who is not in impostorIDs and nothing else is wrong', () => {
      const context = validContext({ impostorIDs: new Set([BYSTANDER_ID]) });
      expect(rejectionOf(validator, context)).toBe(KILL_NOT_ALLOWED);
    });
    it('Rejects every killer when there are no Impostors', () => {
      const context = validContext({ impostorIDs: new Set() });
      expect(rejectionOf(validator, context)).toBe(KILL_NOT_ALLOWED);
    });
    it('Accepts the killer when other Impostors are listed too', () => {
      const context = validContext({ impostorIDs: new Set([BYSTANDER_ID, KILLER_ID]) });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Stops an Impostor from targeting another Impostor (DS-16)', () => {
      const context = validContext({ impostorIDs: new Set([KILLER_ID, VICTIM_ID]) });
      expect(rejectionOf(validator, context)).toBe(KILL_INVALID_TARGET);
    });
    it('Still rejects a dead Impostor, who stays listed in impostorIDs', () => {
      const context = withoutPlayer(validContext(), KILLER_ID);
      expect(context.impostorIDs.has(KILLER_ID)).toBe(true);
      expect(rejectionOf(validator, context)).toBe(KILL_NOT_ALLOWED);
    });
    it.each([
      ['out of range', { killDistancePx: 1 }],
      ['on cooldown', { killCooldownEndsAtMs: NOW_MS + 5000 }],
      ['with no position for the victim', { victimLocation: undefined }],
      [
        'with no position for either player',
        { killerLocation: undefined, victimLocation: undefined },
      ],
      ['a dead victim', { livingPlayerIDs: new Set([KILLER_ID, BYSTANDER_ID]) }],
      ['themself as the victim', { victimID: KILLER_ID }],
      ['a victim very far away', { victimLocation: at(9000, 9000) }],
    ] as ReadonlyArray<readonly [string, Partial<KillContext>]>)(
      'Tells a Crewmate only that the kill is not allowed, also %s (no range oracle)',
      (_name, overrides) => {
        const crewmate = validContext({ impostorIDs: new Set([BYSTANDER_ID]), ...overrides });
        expect(rejectionOf(validator, crewmate)).toBe(KILL_NOT_ALLOWED);
      },
    );
    it('Gives a Crewmate one answer wherever the victim stands, even where nobody does', () => {
      const answers = [at(1100, 1000), at(9000, 9000), undefined].map(eachVictimLocation =>
        rejectionOf(
          validator,
          validContext({
            impostorIDs: new Set([BYSTANDER_ID]),
            victimLocation: eachVictimLocation,
          }),
        ),
      );
      expect(answers).toEqual([KILL_NOT_ALLOWED, KILL_NOT_ALLOWED, KILL_NOT_ALLOWED]);
    });
  });

  describe('basic validity', () => {
    it('Rejects a killer who is not alive', () => {
      const context = withoutPlayer(validContext(), KILLER_ID);
      expect(rejectionOf(validator, context)).toBe(KILL_NOT_ALLOWED);
    });
    it('Rejects a killer who is not in the match at all', () => {
      const context = validContext({ killerID: 'spectator' });
      expect(rejectionOf(validator, context)).toBe(KILL_NOT_ALLOWED);
    });
    it('Rejects a killer when nobody is alive', () => {
      const context = validContext({ livingPlayerIDs: new Set() });
      expect(rejectionOf(validator, context)).toBe(KILL_NOT_ALLOWED);
    });
    it('Rejects a player killing themself, even standing on their own spot', () => {
      const context = validContext({ victimID: KILLER_ID, victimLocation: at(1000, 1000) });
      expect(rejectionOf(validator, context)).toBe(KILL_INVALID_TARGET);
    });
    it('Rejects a victim who is dead', () => {
      const context = withoutPlayer(validContext(), VICTIM_ID);
      expect(rejectionOf(validator, context)).toBe(KILL_INVALID_TARGET);
    });
    it('Rejects a victim who is not in the match at all', () => {
      const context = validContext({ victimID: 'town-player' });
      expect(rejectionOf(validator, context)).toBe(KILL_INVALID_TARGET);
    });
    it('Does not say where a dead victim is: out of range and unknown give the same answer', () => {
      const dead = withoutPlayer(validContext(), VICTIM_ID);
      const farAway = { ...dead, victimLocation: at(9000, 9000) };
      const nowhere = { ...dead, victimLocation: undefined };
      expect(rejectionOf(validator, dead)).toBe(KILL_INVALID_TARGET);
      expect(rejectionOf(validator, farAway)).toBe(KILL_INVALID_TARGET);
      expect(rejectionOf(validator, nowhere)).toBe(KILL_INVALID_TARGET);
    });
    it('Does not say how far away a dead killer is from anyone', () => {
      const context = {
        ...withoutPlayer(validContext(), KILLER_ID),
        victimLocation: at(9000, 9000),
      };
      expect(rejectionOf(validator, context)).toBe(KILL_NOT_ALLOWED);
    });
  });

  describe('victim is not an Impostor (DS-16)', () => {
    const bothImpostors = (overrides: Partial<KillContext> = {}): KillContext =>
      validContext({ impostorIDs: new Set([KILLER_ID, VICTIM_ID]), ...overrides });

    it('Rejects an Impostor victim with KILL_INVALID_TARGET and nothing else wrong', () => {
      expect(rejectionOf(validator, bothImpostors())).toBe(KILL_INVALID_TARGET);
    });
    it('Still passes a Crewmate victim when other Impostors are in the match', () => {
      const context = validContext({ impostorIDs: new Set([KILLER_ID, 'partner']) });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it.each([
      ['out of range', { killDistancePx: 1 }],
      ['far away', { victimLocation: at(9000, 9000) }],
      ['on cooldown', { killCooldownEndsAtMs: NOW_MS + 5000 }],
      ['with no position for the victim', { victimLocation: undefined }],
      [
        'with no position for either player',
        { killerLocation: undefined, victimLocation: undefined },
      ],
    ] as ReadonlyArray<readonly [string, Partial<KillContext>]>)(
      'Gives the same answer when the Impostor victim is %s (leaks no range or cooldown)',
      (_name, overrides) => {
        expect(rejectionOf(validator, bothImpostors(overrides))).toBe(KILL_INVALID_TARGET);
      },
    );
    it('Gives one answer whatever the range, cooldown and positions are', () => {
      const answers = [
        bothImpostors(),
        bothImpostors({ killDistancePx: 1 }),
        bothImpostors({ killCooldownEndsAtMs: NOW_MS + 5000 }),
        bothImpostors({ victimLocation: undefined }),
      ].map(eachContext => rejectionOf(validator, eachContext));
      expect(new Set(answers)).toEqual(new Set([KILL_INVALID_TARGET]));
    });
    it('Runs before the position, cooldown and range checks but after the phase and killer', () => {
      expect(rejectionOf(validator, bothImpostors({ inPlayPhase: false }))).toBe(KILL_WRONG_PHASE);
      const deadKiller = withoutPlayer(bothImpostors(), KILLER_ID);
      expect(rejectionOf(validator, deadKiller)).toBe(KILL_NOT_ALLOWED);
      const crewmate = bothImpostors({ impostorIDs: new Set([VICTIM_ID]) });
      expect(rejectionOf(validator, crewmate)).toBe(KILL_NOT_ALLOWED);
    });
    it('Rejects a dead Impostor victim too, who stays listed in impostorIDs', () => {
      const context = withoutPlayer(bothImpostors(), VICTIM_ID);
      expect(rejectionOf(validator, context)).toBe(KILL_INVALID_TARGET);
    });
    it('Needs no extra check: the built-in rule rejects without one', () => {
      const extra = jest.fn<string | undefined, [KillContext]>(() => undefined);
      expect(rejectionOf(new KillValidator([extra]), bothImpostors())).toBe(KILL_INVALID_TARGET);
      expect(extra).not.toHaveBeenCalled();
    });
  });

  describe('known positions', () => {
    it('Rejects when the server has no position for the killer', () => {
      const context = validContext({ killerLocation: undefined });
      expect(rejectionOf(validator, context)).toBe(KILL_POSITION_UNKNOWN);
    });
    it('Rejects when the server has no position for the victim', () => {
      const context = validContext({ victimLocation: undefined });
      expect(rejectionOf(validator, context)).toBe(KILL_POSITION_UNKNOWN);
    });
    it('Rejects when neither position is known', () => {
      const context = validContext({ killerLocation: undefined, victimLocation: undefined });
      expect(rejectionOf(validator, context)).toBe(KILL_POSITION_UNKNOWN);
    });
    it('Never lets an unknown position pass, whatever else is fine', () => {
      const context = validContext({
        victimLocation: undefined,
        killCooldownEndsAtMs: undefined,
        killDistancePx: Number.MAX_VALUE,
      });
      expect(rejectionOf(validator, context)).toBe(KILL_POSITION_UNKNOWN);
    });
    it('Asks about positions before the cooldown and the range', () => {
      const context = validContext({
        killerLocation: undefined,
        killCooldownEndsAtMs: NOW_MS + 5000,
        killDistancePx: 1,
      });
      expect(rejectionOf(validator, context)).toBe(KILL_POSITION_UNKNOWN);
    });
    it('Treats the point (0, 0) as a known position', () => {
      const context = validContext({ killerLocation: at(0, 0), victimLocation: at(0, 100) });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
  });

  describe('cooldown', () => {
    it('Allows a kill exactly when the cooldown ends', () => {
      const context = validContext({ killCooldownEndsAtMs: NOW_MS });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Rejects a kill 1 ms before the cooldown ends', () => {
      const context = validContext({ killCooldownEndsAtMs: NOW_MS + 1 });
      expect(rejectionOf(validator, context)).toBe(KILL_ON_COOLDOWN);
    });
    it('Rejects a kill long before the cooldown ends', () => {
      const context = validContext({ killCooldownEndsAtMs: NOW_MS + 20000 });
      expect(rejectionOf(validator, context)).toBe(KILL_ON_COOLDOWN);
    });
    it('Allows a kill long after the cooldown ended', () => {
      const context = validContext({ killCooldownEndsAtMs: 0 });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Allows a kill when no cooldown is running', () => {
      const context = validContext({ killCooldownEndsAtMs: undefined });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Allows a kill with no cooldown running at time 0', () => {
      const context = validContext({ nowMs: 0, killCooldownEndsAtMs: undefined });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Allows a kill when the cooldown ends at time 0 and it is time 0', () => {
      const context = validContext({ nowMs: 0, killCooldownEndsAtMs: 0 });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Rejects when the cooldown end is not a number', () => {
      const context = validContext({ killCooldownEndsAtMs: Number.NaN });
      expect(rejectionOf(validator, context)).toBe(KILL_ON_COOLDOWN);
    });
    it('Rejects when the time is not a number', () => {
      const context = validContext({ nowMs: Number.NaN });
      expect(rejectionOf(validator, context)).toBe(KILL_ON_COOLDOWN);
    });
    it('Asks about the cooldown before the range', () => {
      const context = validContext({ killCooldownEndsAtMs: NOW_MS + 1, killDistancePx: 1 });
      expect(rejectionOf(validator, context)).toBe(KILL_ON_COOLDOWN);
    });
  });

  describe('range', () => {
    it('Allows a victim exactly at the range, straight across', () => {
      const context = validContext({ victimLocation: at(1000 + RANGE_PX, 1000) });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Allows a victim exactly at the range, straight up and down', () => {
      const context = validContext({ victimLocation: at(1000, 1000 - RANGE_PX) });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Allows a victim exactly at the range along a diagonal (a 3-4-5 triangle)', () => {
      const context = validContext({ victimLocation: at(1000 + 120, 1000 + 160) });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Rejects a victim 0.001 px beyond the range', () => {
      const context = validContext({ victimLocation: at(1000 + RANGE_PX + 0.001, 1000) });
      expect(rejectionOf(validator, context)).toBe(KILL_OUT_OF_RANGE);
    });
    it('Rejects a victim 0.001 px beyond the range along a diagonal', () => {
      const context = validContext({ victimLocation: at(1000 + 120.001, 1000 + 160.001) });
      expect(rejectionOf(validator, context)).toBe(KILL_OUT_OF_RANGE);
    });
    it('Measures the straight line, not the sum of the two axes', () => {
      // 120 + 120 = 240 > 200, but the straight line is 169.7.
      const context = validContext({ victimLocation: at(1000 + 120, 1000 + 120) });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Measures the straight line, not the larger of the two axes', () => {
      // The larger axis is 150 <= 200, but the straight line is 212.1.
      const context = validContext({ victimLocation: at(1000 + 150, 1000 + 150) });
      expect(rejectionOf(validator, context)).toBe(KILL_OUT_OF_RANGE);
    });
    it('Gives the same answer whichever of the two is on the left', () => {
      const near = validContext({ victimLocation: at(1000 - RANGE_PX, 1000) });
      const far = validContext({ victimLocation: at(1000 - RANGE_PX - 1, 1000) });
      expect(rejectionOf(validator, near)).toBeUndefined();
      expect(rejectionOf(validator, far)).toBe(KILL_OUT_OF_RANGE);
    });
    it('Allows two players standing on the same spot', () => {
      const context = validContext({ victimLocation: at(1000, 1000) });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
    it('Measures across the origin and with negative coordinates', () => {
      const context = validContext({ killerLocation: at(-50, -50), victimLocation: at(50, 50) });
      expect(rejectionOf(validator, context)).toBeUndefined();
      const tooFar = validContext({ killerLocation: at(-150, -150), victimLocation: at(150, 150) });
      expect(rejectionOf(validator, tooFar)).toBe(KILL_OUT_OF_RANGE);
    });
    it('Allows only the same spot when the range is 0', () => {
      const sameSpot = validContext({ killDistancePx: 0, victimLocation: at(1000, 1000) });
      const apart = validContext({ killDistancePx: 0, victimLocation: at(1000.001, 1000) });
      expect(rejectionOf(validator, sameSpot)).toBeUndefined();
      expect(rejectionOf(validator, apart)).toBe(KILL_OUT_OF_RANGE);
    });
    it('Rejects every kill when the range is negative, even on the same spot', () => {
      const sameSpot = validContext({ killDistancePx: -1, victimLocation: at(1000, 1000) });
      const apart = validContext({ killDistancePx: -200 });
      expect(rejectionOf(validator, sameSpot)).toBe(KILL_OUT_OF_RANGE);
      expect(rejectionOf(validator, apart)).toBe(KILL_OUT_OF_RANGE);
    });
    it('Rejects when the range is not a number', () => {
      const context = validContext({ killDistancePx: Number.NaN });
      expect(rejectionOf(validator, context)).toBe(KILL_OUT_OF_RANGE);
    });
    it('Rejects when a coordinate is not a number', () => {
      const killerBad = validContext({ killerLocation: at(Number.NaN, 1000) });
      const victimBad = validContext({ victimLocation: at(1100, Number.NaN) });
      expect(rejectionOf(validator, killerBad)).toBe(KILL_OUT_OF_RANGE);
      expect(rejectionOf(validator, victimBad)).toBe(KILL_OUT_OF_RANGE);
    });
  });

  describe('order of the checks', () => {
    it('Puts the phase before a dead killer', () => {
      const context = withoutPlayer(validContext({ inPlayPhase: false }), KILLER_ID);
      expect(rejectionOf(validator, context)).toBe(KILL_WRONG_PHASE);
    });
    it('Puts the phase before a killer who is not an Impostor', () => {
      const context = validContext({ inPlayPhase: false, impostorIDs: new Set() });
      expect(rejectionOf(validator, context)).toBe(KILL_WRONG_PHASE);
    });
    it('Puts a killer who is not an Impostor before a bad target', () => {
      const context = validContext({ impostorIDs: new Set(), victimID: KILLER_ID });
      expect(rejectionOf(validator, context)).toBe(KILL_NOT_ALLOWED);
    });
    it('Puts a bad target after both new checks, as the fourth and fifth checks', () => {
      const selfKill = validContext({ victimID: KILLER_ID });
      const deadVictim = withoutPlayer(validContext(), VICTIM_ID);
      expect(rejectionOf(validator, selfKill)).toBe(KILL_INVALID_TARGET);
      expect(rejectionOf(validator, deadVictim)).toBe(KILL_INVALID_TARGET);
      expect(rejectionOf(validator, { ...selfKill, inPlayPhase: false })).toBe(KILL_WRONG_PHASE);
      expect(rejectionOf(validator, { ...deadVictim, impostorIDs: new Set() })).toBe(
        KILL_NOT_ALLOWED,
      );
    });
    it('Puts a dead killer before a bad target', () => {
      const context = withoutPlayer(validContext({ victimID: KILLER_ID }), KILLER_ID);
      expect(rejectionOf(validator, context)).toBe(KILL_NOT_ALLOWED);
    });
    it('Puts a bad target before an unknown position', () => {
      const context = withoutPlayer(validContext({ victimLocation: undefined }), VICTIM_ID);
      expect(rejectionOf(validator, context)).toBe(KILL_INVALID_TARGET);
    });
    it('Puts an Impostor victim before an unknown position, the cooldown and the range', () => {
      const context = validContext({
        impostorIDs: new Set([KILLER_ID, VICTIM_ID]),
        killerLocation: undefined,
        killCooldownEndsAtMs: NOW_MS + 5000,
        killDistancePx: 1,
      });
      expect(rejectionOf(validator, context)).toBe(KILL_INVALID_TARGET);
    });
    it('Puts the cooldown before the range', () => {
      const context = validContext({ killCooldownEndsAtMs: NOW_MS + 1, killDistancePx: 1 });
      expect(rejectionOf(validator, context)).toBe(KILL_ON_COOLDOWN);
    });
    it('Reports the first failing check for every combination of failing checks', () => {
      const mismatches: string[] = [];
      for (let mask = 1; mask < 2 ** BREAKERS.length; mask++) {
        const broken = BREAKERS.filter(
          (_breaker, index) => Math.floor(mask / 2 ** index) % 2 === 1,
        );
        const context = broken.reduce(
          (current, eachBreaker) => eachBreaker.apply(current),
          validContext(),
        );
        const actual = rejectionOf(validator, context);
        if (actual !== broken[0].message) {
          const names = broken.map(eachBreaker => eachBreaker.name).join(' + ');
          mismatches.push(`${names}: got ${actual}, wanted ${broken[0].message}`);
        }
      }
      expect(mismatches).toEqual([]);
    });
  });

  describe('extra checks', () => {
    it('Runs an extra check once, with the same context, when the built-in checks pass', () => {
      const extra = jest.fn<string | undefined, [KillContext]>(() => undefined);
      const context = validContext();
      expect(rejectionOf(new KillValidator([extra]), context)).toBeUndefined();
      expect(extra).toHaveBeenCalledTimes(1);
      expect(extra.mock.calls[0][0]).toBe(context);
    });
    it('Rejects even when an extra check returns an empty message', () => {
      const extra: KillCheck = () => '';
      expect(rejectionOf(new KillValidator([extra]), validContext())).toBe('');
    });
    it('Rejects with the message an extra check returns', () => {
      const extra: KillCheck = () => 'Kills are not allowed during a meeting';
      expect(rejectionOf(new KillValidator([extra]), validContext())).toBe(
        'Kills are not allowed during a meeting',
      );
    });
    it.each(BREAKERS.map(eachBreaker => [eachBreaker.name, eachBreaker] as const))(
      'Does not run an extra check when the %s',
      (_name, breaker) => {
        const extra = jest.fn<string | undefined, [KillContext]>(() => 'extra');
        const context = breaker.apply(validContext());
        expect(rejectionOf(new KillValidator([extra]), context)).toBe(breaker.message);
        expect(extra).not.toHaveBeenCalled();
      },
    );
    it('Runs extra checks in the order given and stops at the first rejection', () => {
      const calls: string[] = [];
      const passes: KillCheck = () => {
        calls.push('passes');
        return undefined;
      };
      const firstFailure: KillCheck = () => {
        calls.push('firstFailure');
        return 'first';
      };
      const secondFailure: KillCheck = () => {
        calls.push('secondFailure');
        return 'second';
      };
      const extraValidator = new KillValidator([passes, firstFailure, secondFailure]);
      expect(rejectionOf(extraValidator, validContext())).toBe('first');
      expect(calls).toEqual(['passes', 'firstFailure']);
    });
    it('Keeps the checks it was built with when the list is changed afterwards', () => {
      const extraChecks: KillCheck[] = [];
      const extraValidator = new KillValidator(extraChecks);
      extraChecks.push(() => 'added later');
      expect(rejectionOf(extraValidator, validContext())).toBeUndefined();
    });
    it('Takes a rule of the session as an extra check, run after the built-in ones', () => {
      // A rule that needs the session's own state closes over it, runs after the built-in checks
      // and returns a message of its own.
      const session = { witnessIDs: new Set<PlayerID>() };
      const noKillsOnWitnesses: KillCheck = context =>
        session.witnessIDs.has(context.victimID) ? KILL_INVALID_TARGET : undefined;
      const sessionValidator = new KillValidator([noKillsOnWitnesses]);

      expect(rejectionOf(sessionValidator, validContext())).toBeUndefined();

      session.witnessIDs.add(VICTIM_ID);
      expect(rejectionOf(sessionValidator, validContext())).toBe(KILL_INVALID_TARGET);
      expect(rejectionOf(validator, validContext())).toBeUndefined();
    });
    it('Does not run an extra check outside the play phase', () => {
      const extra = jest.fn<string | undefined, [KillContext]>(() => undefined);
      const duringMeeting = validContext({ inPlayPhase: false });
      expect(rejectionOf(new KillValidator([extra]), duringMeeting)).toBe(KILL_WRONG_PHASE);
      expect(extra).not.toHaveBeenCalled();
    });
  });

  describe('default kill distance', () => {
    it('Is six 32 px tiles', () => {
      expect(KILL_DISTANCE_PX).toBe(6 * 32);
    });
    it('Allows a victim exactly at the default distance and rejects one 1 px further', () => {
      const exactly = validContext({
        killDistancePx: KILL_DISTANCE_PX,
        victimLocation: at(1000 + KILL_DISTANCE_PX, 1000),
      });
      const further = validContext({
        killDistancePx: KILL_DISTANCE_PX,
        victimLocation: at(1000 + KILL_DISTANCE_PX + 1, 1000),
      });
      expect(rejectionOf(validator, exactly)).toBeUndefined();
      expect(rejectionOf(validator, further)).toBe(KILL_OUT_OF_RANGE);
    });
    it('Allows a victim standing right next to the killer (about 90 px between centers)', () => {
      const context = validContext({
        killDistancePx: KILL_DISTANCE_PX,
        victimLocation: at(1090, 1000),
      });
      expect(rejectionOf(validator, context)).toBeUndefined();
    });
  });

  describe('venting rules (DS-5)', () => {
    it('Rejects a kill when the killer is inside a vent before checking range or cooldown', () => {
      const context = validContext({
        ventingPlayerIDs: new Set(['killer']),
        victimLocation: at(9999, 9999),
        killCooldownEndsAtMs: 999999999,
      });
      expect(rejectionOf(validator, context)).toBe(KILL_NOT_ALLOWED);
    });

    it('Rejects a kill when the victim is inside a vent before checking range', () => {
      const context = validContext({
        ventingPlayerIDs: new Set(['victim']),
        victimLocation: at(9999, 9999),
      });
      expect(rejectionOf(validator, context)).toBe(KILL_INVALID_TARGET);
    });
  });
});
