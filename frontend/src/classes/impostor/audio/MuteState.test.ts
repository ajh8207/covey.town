// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { BADGE_MUTED_KEY, BADGE_ON_KEY, badgeKey, muteLabel } from './MuteLook';
import MuteState, { MuteTarget } from './MuteState';
import { MUTE_STORAGE_KEY, SettingStore } from './SoundSettings';

/**
 * A sound manager like Phaser's Web Audio one: setting mute only schedules a change, and reading
 * it back gives the value the audio thread last rendered. Until render() runs (always, before the
 * first click that unlocks the audio) the read is stale.
 */
class StaleManager implements MuteTarget {
  /** What the audio thread has rendered. */
  private _rendered = false;

  private _scheduled = false;

  get mute(): boolean {
    return this._rendered;
  }

  set mute(value: boolean) {
    this._scheduled = value;
  }

  /** The audio thread catching up, as it does once the context is running. */
  public render(): void {
    this._rendered = this._scheduled;
  }
}

/** A store kept in a plain map, like localStorage. */
function memoryStore(saved?: string): SettingStore & { values: Map<string, string> } {
  const values = new Map<string, string>();
  if (saved !== undefined) {
    values.set(MUTE_STORAGE_KEY, saved);
  }
  return {
    values,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe('MuteState', () => {
  it('shows the old bug: reading the manager right after setting it is stale', () => {
    const manager = new StaleManager();
    manager.mute = true;
    expect(manager.mute).toBe(false);
  });

  it('starts unmuted, so the icon shows sound on while sound plays', () => {
    const state = new MuteState(new StaleManager(), memoryStore());
    expect(state.muted).toBe(false);
  });

  it('starts muted when the player muted last time', () => {
    const state = new MuteState(new StaleManager(), memoryStore('true'));
    expect(state.muted).toBe(true);
  });

  it('flips on the first tap even though the manager has not caught up', () => {
    const manager = new StaleManager();
    const state = new MuteState(manager, memoryStore());
    state.set(!state.muted);
    expect(state.muted).toBe(true);
    state.set(!state.muted);
    expect(state.muted).toBe(false);
  });

  it('hands every change to the manager and remembers it', () => {
    const manager = new StaleManager();
    const store = memoryStore();
    const state = new MuteState(manager, store);
    state.set(true);
    manager.render();
    expect(manager.mute).toBe(true);
    expect(store.values.get(MUTE_STORAGE_KEY)).toBe('true');
  });

  it('puts its own state back on the manager when audio unlocks', () => {
    const manager = new StaleManager();
    const state = new MuteState(manager, memoryStore('true'));
    // Something else (a rebuilt master node) reset the manager to sound on.
    manager.mute = false;
    state.reapply();
    manager.render();
    expect(manager.mute).toBe(true);
    expect(state.muted).toBe(true);
  });

  it('draws the badge and label from its own state, while the manager is still stale', () => {
    const manager = new StaleManager();
    const state = new MuteState(manager, memoryStore());
    expect(badgeKey(state.muted)).toBe(BADGE_ON_KEY);
    expect(muteLabel(state.muted)).toBe('Sound on (N)');
    state.set(!state.muted);
    expect(manager.mute).toBe(false);
    expect(badgeKey(state.muted)).toBe(BADGE_MUTED_KEY);
    expect(muteLabel(state.muted)).toBe('Muted (N)');
  });
});
