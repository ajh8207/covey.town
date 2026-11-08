import {
  createSessionSettings,
  defaultSessionSettings,
  impostorCountForPlayerCount,
} from './SessionSettings';

describe('SessionSettings', () => {
  describe('defaultSessionSettings', () => {
    it('provides correct default values matching game rules', () => {
      expect(defaultSessionSettings.minPlayers).toBe(4);
      expect(defaultSessionSettings.maxPlayers).toBe(10);
      expect(defaultSessionSettings.killCooldownSec).toBe(20);
      expect(defaultSessionSettings.sabotageCooldownSec).toBe(30);
      expect(defaultSessionSettings.discussionDurationSec).toBe(15);
      expect(defaultSessionSettings.votingDurationSec).toBe(30);
      expect(defaultSessionSettings.resultsDurationSec).toBe(5);
      expect(defaultSessionSettings.emergencyMeetingsPerPlayer).toBe(1);
      expect(defaultSessionSettings.tasksPerCrewmate).toBe(4);
    });

    it('is an immutable frozen object', () => {
      expect(Object.isFrozen(defaultSessionSettings)).toBe(true);
    });
  });

  describe('createSessionSettings', () => {
    it('returns exact defaults when no overrides are provided', () => {
      const settings = createSessionSettings();
      expect(settings).toEqual(defaultSessionSettings);
    });

    it('applies partial overrides while preserving other defaults', () => {
      const settings = createSessionSettings({
        killCooldownSec: 15,
        tasksPerCrewmate: 6,
      });
      expect(settings.killCooldownSec).toBe(15);
      expect(settings.tasksPerCrewmate).toBe(6);
      expect(settings.minPlayers).toBe(defaultSessionSettings.minPlayers);
      expect(settings.votingDurationSec).toBe(defaultSessionSettings.votingDurationSec);
    });

    it('throws if minPlayers is less than 4', () => {
      expect(() => createSessionSettings({ minPlayers: 3 })).toThrow(
        'minPlayers (3) cannot be less than 4',
      );
    });

    it('throws if minPlayers is greater than maxPlayers', () => {
      expect(() => createSessionSettings({ minPlayers: 8, maxPlayers: 6 })).toThrow(
        'minPlayers (8) cannot be greater than maxPlayers (6)',
      );
    });

    it('throws if any cooldown, duration, or count is negative', () => {
      expect(() => createSessionSettings({ killCooldownSec: -1 })).toThrow(
        'cooldowns, durations, and counts cannot be negative',
      );
      expect(() => createSessionSettings({ discussionDurationSec: -5 })).toThrow(
        'cooldowns, durations, and counts cannot be negative',
      );
      expect(() => createSessionSettings({ tasksPerCrewmate: -2 })).toThrow(
        'cooldowns, durations, and counts cannot be negative',
      );
    });

    it('throws if any setting is not a valid number, NaN, or non-integer', () => {
      expect(() => createSessionSettings({ tasksPerCrewmate: NaN })).toThrow(
        'must be a valid number',
      );
      expect(() =>
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore
        createSessionSettings({ killCooldownSec: 'abc' }),
      ).toThrow('must be a valid number');
      expect(() => createSessionSettings({ tasksPerCrewmate: 0.5 })).toThrow('must be an integer');
      expect(() => createSessionSettings({ killCooldownSec: 15.5 })).toThrow('must be an integer');
    });

    it('throws if any setting exceeds upper or lower bounds', () => {
      expect(() => createSessionSettings({ tasksPerCrewmate: 11 })).toThrow(
        'tasksPerCrewmate cannot exceed 10',
      );
      expect(() => createSessionSettings({ killCooldownSec: 61 })).toThrow(
        'killCooldownSec must be between 5 and 60 seconds',
      );
      expect(() => createSessionSettings({ killCooldownSec: 4 })).toThrow(
        'killCooldownSec must be between 5 and 60 seconds',
      );
      expect(() => createSessionSettings({ sabotageCooldownSec: 65 })).toThrow(
        'sabotageCooldownSec must be between 5 and 60 seconds',
      );
      expect(() => createSessionSettings({ emergencyMeetingsPerPlayer: 6 })).toThrow(
        'emergencyMeetingsPerPlayer cannot exceed 5',
      );
      expect(() => createSessionSettings({ discussionDurationSec: 125 })).toThrow(
        'discussionDurationSec cannot exceed 120 seconds',
      );
      expect(() => createSessionSettings({ votingDurationSec: 125 })).toThrow(
        'votingDurationSec must be between 10 and 120 seconds',
      );
      expect(() => createSessionSettings({ votingDurationSec: 5 })).toThrow(
        'votingDurationSec must be between 10 and 120 seconds',
      );
      expect(() => createSessionSettings({ resultsDurationSec: 35 })).toThrow(
        'resultsDurationSec must be between 5 and 30 seconds',
      );
    });
  });

  describe('impostorCountForPlayerCount', () => {
    it('throws when player count is below minPlayers (4)', () => {
      expect(() => impostorCountForPlayerCount(0)).toThrow('minimum 4 players required');
      expect(() => impostorCountForPlayerCount(1)).toThrow('minimum 4 players required');
      expect(() => impostorCountForPlayerCount(2)).toThrow('minimum 4 players required');
      expect(() => impostorCountForPlayerCount(3)).toThrow('minimum 4 players required');
    });

    it('throws when player count exceeds maxPlayers (10)', () => {
      expect(() => impostorCountForPlayerCount(11)).toThrow('maximum 10 players allowed');
      expect(() => impostorCountForPlayerCount(20)).toThrow('maximum 10 players allowed');
    });

    it('returns 1 Impostor for 4, 5, or 6 players', () => {
      expect(impostorCountForPlayerCount(4)).toBe(1);
      expect(impostorCountForPlayerCount(5)).toBe(1);
      expect(impostorCountForPlayerCount(6)).toBe(1);
    });

    it('returns 2 Impostors for 7, 8, 9, or 10 players', () => {
      expect(impostorCountForPlayerCount(7)).toBe(2);
      expect(impostorCountForPlayerCount(8)).toBe(2);
      expect(impostorCountForPlayerCount(9)).toBe(2);
      expect(impostorCountForPlayerCount(10)).toBe(2);
    });

    it('respects custom settings boundaries', () => {
      const custom = createSessionSettings({ minPlayers: 5, maxPlayers: 12 });
      expect(() => impostorCountForPlayerCount(4, custom)).toThrow('minimum 5 players required');
      expect(impostorCountForPlayerCount(5, custom)).toBe(1);
      expect(impostorCountForPlayerCount(11, custom)).toBe(2);
      expect(impostorCountForPlayerCount(12, custom)).toBe(2);
      expect(() => impostorCountForPlayerCount(13, custom)).toThrow('maximum 12 players allowed');
    });
  });
});
