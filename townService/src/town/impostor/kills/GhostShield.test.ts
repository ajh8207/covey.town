// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import GhostShields, {
  SHIELD_DURATION_MS,
  SHIELD_NOT_ALLOWED_MESSAGE,
  SHIELD_OUT_OF_REACH_MESSAGE,
  SHIELD_REACH_PX,
  SHIELD_TARGET_MESSAGE,
  SHIELD_USED_MESSAGE,
  SHIELD_WRONG_PHASE_MESSAGE,
  ShieldRequest,
} from './GhostShield';

const NOW = 1000000;

function request(changes: Partial<ShieldRequest> = {}): ShieldRequest {
  return {
    inPlayPhase: true,
    ghostID: 'ghost',
    targetID: 'crew',
    crewmateGhost: true,
    livingPlayerIDs: new Set(['crew', 'other', 'impostor']),
    ghostLocation: { x: 100, y: 100 },
    targetLocation: { x: 200, y: 100 },
    nowMs: NOW,
    ...changes,
  };
}

describe('GhostShields', () => {
  let shields: GhostShields;

  beforeEach(() => {
    shields = new GhostShields();
  });

  it('Shields a living player near a Crewmate ghost for the shield duration', () => {
    expect(shields.protect(request())).toBe(NOW + SHIELD_DURATION_MS);
    expect(shields.isShielded('crew', NOW + SHIELD_DURATION_MS - 1)).toBe(true);
    expect(shields.isShielded('crew', NOW + SHIELD_DURATION_MS)).toBe(false);
    expect(shields.isShielded('other', NOW)).toBe(false);
  });
  it('Gives each ghost one shield per match', () => {
    shields.protect(request());
    expect(shields.hasUsed('ghost')).toBe(true);
    expect(() => shields.protect(request({ targetID: 'other' }))).toThrow(SHIELD_USED_MESSAGE);
    expect(() => shields.protect(request({ ghostID: 'ghost2' }))).not.toThrow();
  });
  it('Refuses a ghost that is not a Crewmate, and a living player', () => {
    expect(() => shields.protect(request({ crewmateGhost: false }))).toThrow(
      SHIELD_NOT_ALLOWED_MESSAGE,
    );
    expect(shields.hasUsed('ghost')).toBe(false);
  });
  it('Refuses outside play, such as during a meeting', () => {
    expect(() => shields.protect(request({ inPlayPhase: false }))).toThrow(
      SHIELD_WRONG_PHASE_MESSAGE,
    );
  });
  it('Refuses a target that is dead, unknown or the ghost itself', () => {
    expect(() => shields.protect(request({ targetID: 'dead' }))).toThrow(SHIELD_TARGET_MESSAGE);
    expect(() => shields.protect(request({ targetID: 'ghost' }))).toThrow(SHIELD_TARGET_MESSAGE);
  });
  it('Refuses a target out of reach, or when a position is unknown', () => {
    const far = { x: 100 + SHIELD_REACH_PX + 1, y: 100 };
    expect(() => shields.protect(request({ targetLocation: far }))).toThrow(
      SHIELD_OUT_OF_REACH_MESSAGE,
    );
    expect(() => shields.protect(request({ ghostLocation: undefined }))).toThrow(
      SHIELD_OUT_OF_REACH_MESSAGE,
    );
    const edge = { x: 100 + SHIELD_REACH_PX, y: 100 };
    expect(() => shields.protect(request({ targetLocation: edge }))).not.toThrow();
  });
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  it('Refuses a position that is not a number (NaN), so a broken estimate cannot shield', () => {
    const broken = { x: NaN, y: 100 };
    expect(() => shields.protect(request({ targetLocation: broken }))).toThrow(
      SHIELD_OUT_OF_REACH_MESSAGE,
    );
    expect(() => shields.protect(request({ ghostLocation: { x: 100, y: NaN } }))).toThrow(
      SHIELD_OUT_OF_REACH_MESSAGE,
    );
    expect(shields.hasUsed('ghost')).toBe(false);
  });
  it('Stops one kill: the shield breaks on it, and a second kill gets through', () => {
    shields.protect(request());
    expect(shields.breakIfShielded('crew', NOW + 500)).toBe(true);
    expect(shields.isShielded('crew', NOW + 600)).toBe(false);
    expect(shields.breakIfShielded('crew', NOW + 700)).toBe(false);
  });
  it('Does not stop a kill after the shield ran out', () => {
    shields.protect(request());
    expect(shields.breakIfShielded('crew', NOW + SHIELD_DURATION_MS)).toBe(false);
  });
  it('Keeps the later end when two ghosts shield the same player', () => {
    shields.protect(request());
    shields.protect(request({ ghostID: 'ghost2', nowMs: NOW + 1500 }));
    expect(shields.isShielded('crew', NOW + 3000)).toBe(true);
  });
});
