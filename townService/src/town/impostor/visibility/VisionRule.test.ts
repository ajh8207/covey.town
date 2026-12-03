// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { PlayerID, PlayerLocation } from '../../../types/CoveyTownSocket';
import { SHIP_MOVEMENT_SPEED_PX_PER_S } from '../movement/MovementSpeeds';
import { MAX_EXTRAPOLATION_MS } from '../movement/PositionTracker';
import SessionVisibilityPolicy, {
  VisibilityClass,
  VisibilityRule,
} from './SessionVisibilityPolicy';
import VisionRule, {
  CREWMATE_VISION_RADIUS_PX,
  IMPOSTOR_VISION_RADIUS_PX,
  VISION_HYSTERESIS_PX,
  VISION_SEND_RADIUS_FACTOR,
  VisionRoster,
  isWithinVision,
  sendRadiusOf,
  visionRadiusOf,
} from './VisionRule';

/** How far away a Crewmate is still sent other players */
const CREW_SEND_PX = sendRadiusOf(false);

/** How far away an Impostor is still sent other players */
const IMPOSTOR_SEND_PX = sendRadiusOf(true);

function at(x: number, y: number): PlayerLocation {
  return { x, y, rotation: 'front', moving: false };
}

/** A match the test sets up by hand */
class FakeMatch implements VisionRoster {
  classes = new Map<PlayerID, VisibilityClass>();

  impostors = new Set<PlayerID>();

  inPlay = true;

  locations = new Map<PlayerID, PlayerLocation>();

  visibilityClassOf(playerID: PlayerID): VisibilityClass {
    return this.classes.get(playerID) ?? 'outsider';
  }

  inPlayPhase(): boolean {
    return this.inPlay;
  }

  impostorIDs(): ReadonlySet<PlayerID> {
    return this.impostors;
  }
}

describe('VisionRule (EX-13)', () => {
  describe('isWithinVision', () => {
    it('Lets a subject come into sight at the radius, not beyond it', () => {
      expect(isWithinVision(500, 500, false)).toBe(true);
      expect(isWithinVision(500.5, 500, false)).toBe(false);
    });
    it('Keeps a subject already in sight until the radius plus the hysteresis', () => {
      expect(isWithinVision(500 + VISION_HYSTERESIS_PX, 500, true)).toBe(true);
      expect(isWithinVision(500 + VISION_HYSTERESIS_PX + 0.5, 500, true)).toBe(false);
    });
  });

  describe('The radii', () => {
    it('Give an Impostor a wider radius than a Crewmate', () => {
      expect(visionRadiusOf(true)).toBe(IMPOSTOR_VISION_RADIUS_PX);
      expect(visionRadiusOf(false)).toBe(CREWMATE_VISION_RADIUS_PX);
      expect(IMPOSTOR_VISION_RADIUS_PX).toBeGreaterThan(CREWMATE_VISION_RADIUS_PX);
    });
    it('Send up to twice the vision radius: 1000 px to a Crewmate, 1300 to an Impostor', () => {
      expect(VISION_SEND_RADIUS_FACTOR).toBe(2);
      expect(CREW_SEND_PX).toBe(1000);
      expect(IMPOSTOR_SEND_PX).toBe(1300);
    });
    it('Have a band wider than the furthest the position estimate can run ahead', () => {
      const furthestRunAheadPx = (SHIP_MOVEMENT_SPEED_PX_PER_S * MAX_EXTRAPOLATION_MS) / 1000;
      expect(VISION_HYSTERESIS_PX).toBeGreaterThanOrEqual(furthestRunAheadPx);
    });
    it('Are the same as the frontend fog uses', () => {
      const fogSource = readFileSync(
        resolve(__dirname, '../../../../../frontend/src/classes/impostor/vision/VisionFog.ts'),
        'utf8',
      );
      expect(fogSource).toContain(`CREWMATE_VISION_RADIUS_PX = ${CREWMATE_VISION_RADIUS_PX};`);
      expect(fogSource).toContain(`IMPOSTOR_VISION_RADIUS_PX = ${IMPOSTOR_VISION_RADIUS_PX};`);
      expect(fogSource).toContain(`SERVER_SEND_RADIUS_FACTOR = ${VISION_SEND_RADIUS_FACTOR};`);
    });
  });

  describe('hides', () => {
    let match: FakeMatch;
    let rule: VisionRule;
    const crewA = 'crewA';
    const crewB = 'crewB';
    const impostor = 'impostor';

    beforeEach(() => {
      match = new FakeMatch();
      [crewA, crewB, impostor].forEach(each => match.classes.set(each, 'alive'));
      match.impostors.add(impostor);
      match.locations.set(crewA, at(1000, 1000));
      match.locations.set(crewB, at(1000 + CREW_SEND_PX, 1000));
      match.locations.set(impostor, at(1000, 1000 + (CREW_SEND_PX + 50)));
      rule = new VisionRule(match, id => match.locations.get(id));
    });

    it('Sends a living player within a Crewmate send radius, hides one beyond it', () => {
      expect(rule.hides(crewA, crewB)).toBe(false);
      match.locations.set(crewB, at(1001 + CREW_SEND_PX, 1000));
      expect(rule.hides(crewB, crewA)).toBe(true);
    });

    it('Lets an Impostor see a Crewmate who cannot see them back', () => {
      expect(rule.hides(impostor, crewA)).toBe(false);
      expect(rule.hides(crewA, impostor)).toBe(true);
    });

    it('Remembers in sight for each direction separately (the radii differ)', () => {
      expect(rule.hides(impostor, crewA)).toBe(false);
      // The Impostor keeps seeing crewA in the band; crewA still does not see the Impostor
      match.locations.set(impostor, at(1000, 1000 + IMPOSTOR_SEND_PX + 50));
      expect(rule.hides(impostor, crewA)).toBe(false);
      expect(rule.hides(crewA, impostor)).toBe(true);
    });

    it('Keeps a seen player across the band, then needs the radius to see them again', () => {
      const band = CREW_SEND_PX + VISION_HYSTERESIS_PX / 2;
      expect(rule.hides(crewA, crewB)).toBe(false);
      match.locations.set(crewB, at(1000 + band, 1000));
      expect(rule.hides(crewA, crewB)).toBe(false);
      expect(rule.hides(crewA, crewB)).toBe(false);
      match.locations.set(crewB, at(1000 + CREW_SEND_PX + VISION_HYSTERESIS_PX + 1, 1000));
      expect(rule.hides(crewA, crewB)).toBe(true);
      match.locations.set(crewB, at(1000 + band, 1000));
      expect(rule.hides(crewA, crewB)).toBe(true);
      expect(rule.hides(crewA, crewB)).toBe(true);
    });

    it('Hides when either position is unknown (fail closed)', () => {
      match.locations.delete(crewB);
      expect(rule.hides(crewA, crewB)).toBe(true);
      expect(rule.hides(crewB, crewA)).toBe(true);
    });

    it('Limits nothing for a ghost or spectator viewer, or about a non-living subject', () => {
      match.locations.set(crewB, at(9000, 7000));
      match.classes.set(crewA, 'ghost');
      expect(rule.hides(crewA, crewB)).toBe(false);
      match.classes.set(crewA, 'spectator');
      expect(rule.hides(crewA, crewB)).toBe(false);
      match.classes.set(crewA, 'outsider');
      expect(rule.hides(crewA, crewB)).toBe(false);
      match.classes.set(crewA, 'alive');
      match.classes.set(crewB, 'ghost');
      expect(rule.hides(crewA, crewB)).toBe(false);
    });

    it('Limits nothing during a meeting, and forgets who was in sight', () => {
      match.locations.set(crewB, at(1000 + CREW_SEND_PX, 1000));
      expect(rule.hides(crewA, crewB)).toBe(false);
      match.inPlay = false;
      match.locations.set(crewB, at(9000, 7000));
      expect(rule.hides(crewA, crewB)).toBe(false);
      // Back in play, in the band: not remembered from before the meeting, so hidden
      match.inPlay = true;
      match.locations.set(crewB, at(1000 + CREW_SEND_PX + 50, 1000));
      expect(rule.hides(crewA, crewB)).toBe(true);
    });

    it('Plugged into the session policy, never reveals what the base table hides', () => {
      const policy = new SessionVisibilityPolicy(match, [rule]);
      expect(policy.canSee(crewA, crewB)).toBe(true);
      match.classes.set(crewB, 'ghost');
      expect(policy.canSee(crewA, crewB)).toBe(false);
      match.locations.set(crewA, at(9000, 7000));
      expect(policy.canSee(crewA, crewA)).toBe(true);
    });

    it('Is named, for test names and debugging', () => {
      const asRule: VisibilityRule = rule;
      expect(asRule.name).toContain('EX-13');
    });
  });
});
