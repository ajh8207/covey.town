// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The master mute: remembered in this browser (localStorage), so a player who muted the ship stays
// muted next time. Storage can be missing or refuse (a private window, blocked site data), so every
// read and write is guarded and the game simply plays sound then. Tested in Jest.

/** Where the mute choice is kept in localStorage. */
export const MUTE_STORAGE_KEY = 'graveyardShift.soundMuted';

/**
 * The key that mutes and unmutes, as Phaser names it (keydown-N). N is free in the ship: E, W, A,
 * S, D, Q, R, V, M, H, K, F, Escape, Enter, the brackets, minus, plus, comma and period are taken.
 */
export const MUTE_KEY = 'N';

/** The part of localStorage the mute setting uses. */
export interface SettingStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * This browser's localStorage, if the page may use it.
 *
 * @returns the store, or undefined when there is none or it is blocked
 */
export function browserStore(): SettingStore | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Whether the player muted the ship last time.
 *
 * @param store where the setting is kept
 * @returns true if muted; false if never set or unreadable
 */
export function storedMute(store: SettingStore | undefined): boolean {
  try {
    return store?.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Remembers the mute choice. A store that refuses is ignored: the choice then lasts this visit.
 *
 * @param store where the setting is kept
 * @param muted true when muted
 */
export function storeMute(store: SettingStore | undefined, muted: boolean): void {
  try {
    store?.setItem(MUTE_STORAGE_KEY, String(muted));
  } catch {
    // Blocked storage: keep the choice for this visit only.
  }
}
