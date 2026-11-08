import { ImpostorGameSettings } from '../../types/CoveyTownSocket';

/**
 * Configuration settings for an Impostor game session.
 */
export interface SessionSettings extends ImpostorGameSettings {
  /** Minimum number of players required to start a game (default: 4) */
  minPlayers: number;
  /** Maximum number of players permitted in a game (default: 10) */
  maxPlayers: number;
}

/**
 * Default settings for an Impostor session.
 */
export const defaultSessionSettings: Readonly<SessionSettings> = Object.freeze({
  minPlayers: 4,
  maxPlayers: 10,
  killCooldownSec: 20,
  sabotageCooldownSec: 30,
  discussionDurationSec: 15,
  votingDurationSec: 30,
  resultsDurationSec: 5,
  emergencyMeetingsPerPlayer: 1,
  tasksPerCrewmate: 4,
});

/**
 * Returns the number of impostors that should be assigned for a given player count.
 *
 * Rules:
 * - 4 to 6 players: 1 Impostor
 * - 7 to 10 players: 2 Impostors
 *
 * @param playerCount Number of participating players
 * @param settings Optional SessionSettings to use for min and max player boundaries
 * @throws Error if playerCount < settings.minPlayers or playerCount > settings.maxPlayers
 */
export function impostorCountForPlayerCount(
  playerCount: number,
  settings: SessionSettings = defaultSessionSettings,
): number {
  if (playerCount < settings.minPlayers) {
    throw new Error(
      `Cannot start Impostor game: minimum ` +
        `${settings.minPlayers} players required, got ${playerCount}`,
    );
  }
  if (playerCount > settings.maxPlayers) {
    throw new Error(
      `Cannot start Impostor game: maximum ` +
        `${settings.maxPlayers} players allowed, got ${playerCount}`,
    );
  }
  if (playerCount <= 6) {
    return 1;
  }
  return 2;
}

/**
 * Allowed settings keys that can be configured by a player.
 */
export const ALLOWED_HOST_SETTING_KEYS: ReadonlyArray<keyof ImpostorGameSettings> = [
  'impostorCount',
  'tasksPerCrewmate',
  'killCooldownSec',
  'sabotageCooldownSec',
  'emergencyMeetingsPerPlayer',
  'discussionDurationSec',
  'votingDurationSec',
  'resultsDurationSec',
];

/**
 * Creates a complete SessionSettings object by merging optional overrides with defaults.
 *
 * @param overrides Partial settings to override default values
 * @returns Complete SessionSettings object
 * @throws Error if any value is not an integer, outside bounds, or negative
 */
export function createSessionSettings(overrides?: Partial<SessionSettings>): SessionSettings {
  const merged = {
    ...defaultSessionSettings,
    ...overrides,
  };

  const numericKeys: (keyof SessionSettings)[] = [
    'minPlayers',
    'maxPlayers',
    'killCooldownSec',
    'sabotageCooldownSec',
    'discussionDurationSec',
    'votingDurationSec',
    'resultsDurationSec',
    'emergencyMeetingsPerPlayer',
    'tasksPerCrewmate',
  ];
  for (const key of numericKeys) {
    const val = merged[key];
    if (typeof val !== 'number' || Number.isNaN(val) || !Number.isFinite(val)) {
      throw new Error(`Invalid settings: ${key} must be a valid number`);
    }
    if (!Number.isInteger(val)) {
      throw new Error(`Invalid settings: ${key} must be an integer`);
    }
  }

  if (merged.minPlayers < 4) {
    throw new Error(`Invalid settings: minPlayers (${merged.minPlayers}) cannot be less than 4`);
  }
  if (merged.minPlayers > merged.maxPlayers) {
    throw new Error(
      `Invalid settings: minPlayers (${merged.minPlayers}) cannot be greater than ` +
        `maxPlayers (${merged.maxPlayers})`,
    );
  }
  if (merged.impostorCount === null || merged.impostorCount === undefined) {
    merged.impostorCount = undefined;
  } else {
    const val = merged.impostorCount;
    if (typeof val !== 'number' || Number.isNaN(val) || !Number.isFinite(val)) {
      throw new Error('Invalid settings: impostorCount must be a valid number');
    }
    if (!Number.isInteger(val) || val < 1 || val > 2) {
      throw new Error('Invalid settings: impostorCount must be 1 or 2');
    }
  }
  if (
    merged.killCooldownSec < 0 ||
    merged.sabotageCooldownSec < 0 ||
    merged.discussionDurationSec < 0 ||
    merged.votingDurationSec < 0 ||
    merged.resultsDurationSec < 0 ||
    merged.emergencyMeetingsPerPlayer < 0 ||
    merged.tasksPerCrewmate < 0
  ) {
    throw new Error('Invalid settings: cooldowns, durations, and counts cannot be negative');
  }
  if (merged.tasksPerCrewmate === 0 || merged.tasksPerCrewmate < 1) {
    throw new Error('Invalid settings: tasksPerCrewmate must be at least 1');
  }
  if (merged.tasksPerCrewmate > 10) {
    throw new Error('Invalid settings: tasksPerCrewmate cannot exceed 10');
  }
  if (merged.killCooldownSec < 5 || merged.killCooldownSec > 60) {
    throw new Error('Invalid settings: killCooldownSec must be between 5 and 60 seconds');
  }
  if (merged.sabotageCooldownSec < 5 || merged.sabotageCooldownSec > 60) {
    throw new Error('Invalid settings: sabotageCooldownSec must be between 5 and 60 seconds');
  }
  if (merged.emergencyMeetingsPerPlayer > 5) {
    throw new Error('Invalid settings: emergencyMeetingsPerPlayer cannot exceed 5');
  }
  if (merged.discussionDurationSec > 120) {
    throw new Error('Invalid settings: discussionDurationSec cannot exceed 120 seconds');
  }
  if (merged.votingDurationSec < 10 || merged.votingDurationSec > 120) {
    throw new Error('Invalid settings: votingDurationSec must be between 10 and 120 seconds');
  }
  if (merged.resultsDurationSec < 5 || merged.resultsDurationSec > 30) {
    throw new Error('Invalid settings: resultsDurationSec must be between 5 and 30 seconds');
  }

  return merged;
}
