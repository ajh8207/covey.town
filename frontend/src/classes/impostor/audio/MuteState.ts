// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The master mute's own state. Phaser's Web Audio sound manager reads `mute` back from the audio
// thread, which lags what was just set (and never moves before the first click unlocks audio), so
// the speaker icon and the toggle must not read it. This keeps the truth itself and only writes it
// to the manager. Pure, so it is tested in Jest without Phaser.
import { SettingStore, storeMute, storedMute } from './SoundSettings';

/** The part of a sound manager the mute writes to. */
export interface MuteTarget {
  /** True silences everything; may read back stale */
  mute: boolean;
}

/** Whether the ship is muted, kept apart from the sound manager that applies it. */
export default class MuteState {
  private readonly _target: MuteTarget;

  private readonly _store?: SettingStore;

  private _muted: boolean;

  /**
   * Starts from the remembered choice and applies it to the manager.
   *
   * @param target the sound manager
   * @param store where the choice is remembered
   */
  constructor(target: MuteTarget, store: SettingStore | undefined) {
    this._target = target;
    this._store = store;
    this._muted = storedMute(store);
    this.reapply();
  }

  /** True while the ship is muted: what the icon shows and the next tap flips. */
  get muted(): boolean {
    return this._muted;
  }

  /**
   * Mutes or unmutes, applies it to the manager and remembers it.
   *
   * @param muted true to mute
   */
  public set(muted: boolean): void {
    this._muted = muted;
    this.reapply();
    storeMute(this._store, muted);
  }

  /**
   * Writes the state to the manager again. Called when audio unlocks or the context starts
   * running, so what is heard always matches the icon.
   */
  public reapply(): void {
    this._target.mute = this._muted;
  }
}
