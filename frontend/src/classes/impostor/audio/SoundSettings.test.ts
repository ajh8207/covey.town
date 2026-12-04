// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { MUTE_STORAGE_KEY, SettingStore, storeMute, storedMute } from './SoundSettings';

/** A store kept in a plain map, like localStorage. */
function memoryStore(): SettingStore & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

/** A store that refuses every read and write, like blocked site data. */
const blockedStore: SettingStore = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

describe('the remembered mute', () => {
  it('starts unmuted when nothing was saved', () => {
    expect(storedMute(memoryStore())).toBe(false);
    expect(storedMute(undefined)).toBe(false);
  });

  it('remembers a mute and an unmute', () => {
    const store = memoryStore();
    storeMute(store, true);
    expect(store.values.get(MUTE_STORAGE_KEY)).toBe('true');
    expect(storedMute(store)).toBe(true);
    storeMute(store, false);
    expect(storedMute(store)).toBe(false);
  });

  it('never throws when storage is blocked or missing', () => {
    expect(() => storeMute(blockedStore, true)).not.toThrow();
    expect(storedMute(blockedStore)).toBe(false);
    expect(() => storeMute(undefined, true)).not.toThrow();
  });
});
