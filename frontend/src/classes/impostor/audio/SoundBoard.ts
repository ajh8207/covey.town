// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The ship's sound player: wraps Phaser's sound manager (recordings) and the synth (beeps), picks
// a cue's variant and jitter, fades shared sounds with distance, and owns the master mute. Phaser's
// sound manager belongs to the whole game, not the scene, so everything this board starts is
// stopped and freed when the scene shuts down.
import Phaser from 'phaser';
import { AUDIO_PATH, cues, CueName, CueSpec, soundFiles, cuePlay, DuckSpec } from './SoundCues';
import { SoundSpot, spatialMix } from './SoundFalloff';
import Synth, { SynthHandle } from './Synth';
import { synthRecipe } from './SynthRecipes';
import MuteState from './MuteState';
import { preloadMuteBadges } from './MuteBadges';
import { SettingStore } from './SoundSettings';

/** How to play one cue. */
export interface PlayOptions {
  /** Where on the map it happens: it fades with this player's distance from there */
  at?: SoundSpot;
  /** A stereo position (-1 left to 1 right), for a sound with no place on the map */
  pan?: number;
  /** How many semitones higher (negative is lower), for keypads and button rows */
  semitones?: number;
}

/** A sound that is playing and can be stopped early. */
export interface SoundHandle {
  stop(): void;
}

/** How long the ambience bed takes to fade away when the player leaves the ship, in ms. */
const LOOP_FADE_OUT_MS = 600;

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/** How long a one-shot cut short (the scene ending) takes to fade out, in ms: no click. */
const STOP_FADE_MS = 40;

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/** How fast the ambience dips under a meeting alarm, and how slowly it comes back, in seconds. */
const duckRamp = { downS: 0.08, upS: 0.9 };

/**
 * The safety stage on the game's master output: a gentle compressor that only works near full
 * scale, so several loud sounds at once (a kill pop-up over an alarm) are squeezed smoothly
 * instead of clipping. Its threshold is high, so ordinary sounds pass untouched.
 */
const safetyCompressor = { thresholdDb: -6, kneeDb: 6, ratio: 6, attackS: 0.003, releaseS: 0.25 };

/**
 * A Web Audio compressor adds its own make-up gain (1.8 dB at these settings, measured in Chrome);
 * this trims it back, so quiet sounds come out exactly as loud as they went in.
 */
const SAFETY_TRIM = 0.814;

/**
 * The master output each safety stage was put after. Phaser's sound manager outlives the scene and
 * can rebuild its master node, so the stage is added once per node, never twice.
 */
const safetyStages = new WeakSet<AudioNode>();

/**
 * Puts the safety stage between Phaser's master volume and the speakers, once. The master mute
 * sits before it, so muting still silences everything.
 *
 * @param manager the game's Web Audio sound manager
 */
function addSafetyStage(manager: Phaser.Sound.WebAudioSoundManager): void {
  const master = manager.masterVolumeNode;
  if (!master || safetyStages.has(master)) {
    return;
  }
  const { context } = manager;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = safetyCompressor.thresholdDb;
  limiter.knee.value = safetyCompressor.kneeDb;
  limiter.ratio.value = safetyCompressor.ratio;
  limiter.attack.value = safetyCompressor.attackS;
  limiter.release.value = safetyCompressor.releaseS;
  const trim = context.createGain();
  trim.gain.value = SAFETY_TRIM;
  master.disconnect();
  master.connect(limiter).connect(trim).connect(context.destination);
  safetyStages.add(master);
}

/** The board each ship scene plays through, so task screens can reach it with only the scene. */
const boards = new WeakMap<Phaser.Scene, SoundBoard>();

/**
 * Queues every ship sound for loading, and the mute button's badges.
 *
 * @param scene the scene that is preloading
 */
export function preloadShipSounds(scene: Phaser.Scene): void {
  Object.entries(soundFiles).forEach(([key, file]) => {
    if (!scene.cache.audio.exists(key)) {
      scene.load.audio(key, `${AUDIO_PATH}/${file}`);
    }
  });
  preloadMuteBadges(scene);
}

/**
 * Plays a cue on the scene's sound board. Task screens call this: it does nothing in a scene with
 * no board (the town, or a test).
 *
 * @param scene the scene the task screen is in
 * @param cue the cue
 * @param options where, and at what pitch
 */
export function playShipSound(scene: Phaser.Scene, cue: CueName, options?: PlayOptions): void {
  boards.get(scene)?.play(cue, options);
}

/** Plays the ship's sounds for one scene. */
export default class SoundBoard {
  private readonly _scene: Phaser.Scene;

  private readonly _manager: Phaser.Sound.BaseSoundManager;

  private readonly _webAudio?: Phaser.Sound.WebAudioSoundManager;

  private readonly _synth?: Synth;

  /** The mute, kept here because the manager's own `mute` reads back stale. */
  private readonly _mute: MuteState;

  /** Stops listening for the audio context starting; undefined with no Web Audio. */
  private _stopContextWatch?: () => void;

  /** Where this player is now, for distance falloff. */
  private readonly _listener: () => SoundSpot | undefined;

  /** The recording each cue played last, so the next one picks another. */
  private readonly _lastKey = new Map<CueName, string>();

  /** Every recording this board started that is still alive. */
  private readonly _live = new Set<Phaser.Sound.BaseSound>();

  /** The looping recordings among them (the ambience bed), faded out rather than cut. */
  private readonly _loops = new Set<Phaser.Sound.BaseSound>();

  /** The level each loop plays at, so a duck can bring it back there. */
  private readonly _loopLevels = new Map<Phaser.Sound.BaseSound, number>();

  /**
   * Makes the board for a scene, applies the remembered mute, and frees everything on shutdown.
   *
   * @param scene the ship scene
   * @param listener where this player stands now
   * @param store where the mute choice is remembered
   */
  constructor(
    scene: Phaser.Scene,
    listener: () => SoundSpot | undefined,
    store: SettingStore | undefined,
  ) {
    this._scene = scene;
    this._manager = scene.sound;
    this._listener = listener;
    if (scene.sound instanceof Phaser.Sound.WebAudioSoundManager) {
      this._webAudio = scene.sound;
      addSafetyStage(scene.sound);
      this._synth = new Synth(scene.sound.context, scene.sound.destination);
    }
    this._mute = new MuteState(this._manager, store);
    this._watchUnlock();
    boards.set(scene, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  /**
   * True once the browser lets the page play sound (after the first click or key press). Before
   * that nothing is started, so no sounds queue up and burst out together at the unlock.
   */
  get ready(): boolean {
    if (this._manager.locked) {
      return false;
    }
    return !this._webAudio || this._webAudio.context.state === 'running';
  }

  /** True while the ship is muted. */
  get muted(): boolean {
    return this._mute.muted;
  }

  /**
   * Mutes or unmutes everything (recordings and synth alike) and remembers the choice.
   *
   * @param muted true to mute
   */
  public setMuted(muted: boolean): void {
    this._mute.set(muted);
  }

  /**
   * Plays a cue once.
   *
   * @param cue the cue
   * @param options where it happens, its pan or its pitch
   * @returns the playing sound, or undefined if nothing played (audio locked, file missing)
   */
  public play(cue: CueName, options: PlayOptions = {}): SoundHandle | undefined {
    if (!this.ready) {
      return undefined;
    }
    const choice = cuePlay(cues[cue], Math.random, this._lastKey.get(cue));
    const listener = this._listener();
    const mix =
      options.at && listener
        ? spatialMix(options.at, listener)
        : { gain: 1, pan: options.pan ?? 0 };
    const volume = choice.volume * mix.gain;
    const semitones = options.semitones ?? 0;
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    const spec: CueSpec = cues[cue];
    if (spec.duck) {
      this._duckLoops(spec.duck);
    }
    if (choice.recipe) {
      const handle: SynthHandle | undefined = this._synth?.play(
        synthRecipe(choice.recipe, semitones),
        volume,
        mix.pan,
      );
      return handle;
    }
    if (!choice.key || !this._scene.cache.audio.exists(choice.key)) {
      return undefined;
    }
    this._lastKey.set(cue, choice.key);
    const sound = this._manager.add(choice.key);
    this._live.add(sound);
    sound.once(Phaser.Sound.Events.COMPLETE, () => this._free(sound));
    sound.play({ volume, rate: choice.rate * 2 ** (semitones / 12), pan: mix.pan });
    return { stop: () => this._free(sound) };
  }

  /**
   * Starts a cue looping (the ambience bed) at a fade-in. Stopped by the handle or on shutdown.
   *
   * @param cue the cue
   * @param fadeInMs how long it takes to reach its level
   * @returns the loop, or undefined if it could not start
   */
  public loop(cue: CueName, fadeInMs: number): SoundHandle | undefined {
    if (!this.ready) {
      return undefined;
    }
    const choice = cuePlay(cues[cue], Math.random);
    if (!choice.key || !this._scene.cache.audio.exists(choice.key)) {
      return undefined;
    }
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. One loop
    // per recording: asking again returns the one already playing, so beds never stack.
    const playing = [...this._loops].find(loop => loop.key === choice.key);
    if (playing) {
      return { stop: () => this._free(playing) };
    }
    const sound = this._manager.add(choice.key, { loop: true, volume: 0, rate: choice.rate });
    this._live.add(sound);
    this._loops.add(sound);
    this._loopLevels.set(sound, choice.volume);
    sound.play();
    if (sound instanceof Phaser.Sound.WebAudioSound && this._webAudio) {
      // A smooth ramp on the audio clock. A tween would set the volume once per frame, in small
      // steps that can be heard as a faint zipper on a low hum.
      const gain = sound.volumeNode.gain;
      const now = this._webAudio.context.currentTime;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(0, now);
      gain.linearRampToValueAtTime(choice.volume, now + fadeInMs / 1000);
    } else {
      this._scene.tweens.add({ targets: sound, volume: choice.volume, duration: fadeInMs });
    }
    return {
      stop: () => {
        this._scene.tweens.killTweensOf(sound);
        this._free(sound);
      },
    };
  }

  /**
   * Stops and frees everything this board started, and unregisters it. A loop fades out over
   * LOOP_FADE_OUT_MS (the sound manager outlives the scene, so it can finish after it).
   */
  public destroy(): void {
    this._loops.forEach(loop => {
      this._live.delete(loop);
      if (loop instanceof Phaser.Sound.WebAudioSound && this._webAudio) {
        const now = this._webAudio.context.currentTime;
        const gain = loop.volumeNode.gain;
        // Hold the level it has now (it may still be fading in), then fade from there.
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(gain.value, now);
        gain.setTargetAtTime(0, now, LOOP_FADE_OUT_MS / 4000);
        window.setTimeout(() => loop.destroy(), LOOP_FADE_OUT_MS);
      } else {
        loop.destroy();
      }
    });
    this._loops.clear();
    this._loopLevels.clear();
    [...this._live].forEach(sound => this._free(sound));
    this._synth?.stopAll();
    this._stopContextWatch?.();
    if (boards.get(this._scene) === this) {
      boards.delete(this._scene);
    }
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Puts the mute on the manager again when audio unlocks and when the context starts running:
   * a change made while the context was suspended is applied late by the audio thread, and this
   * makes sure what is heard matches the icon.
   */
  private _watchUnlock(): void {
    const reapply = () => this._mute.reapply();
    this._manager.on(Phaser.Sound.Events.UNLOCKED, reapply);
    const context = this._webAudio?.context;
    const onState = () => {
      if (context?.state === 'running') {
        reapply();
      }
    };
    context?.addEventListener('statechange', onState);
    this._stopContextWatch = () => {
      this._manager.off(Phaser.Sound.Events.UNLOCKED, reapply);
      context?.removeEventListener('statechange', onState);
    };
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Dips every loop (the ambience bed) under an important cue, holds it there, then brings it back
   * smoothly, all on the audio clock. A second alarm during a duck simply restarts it.
   *
   * @param duck how far down and for how long
   */
  private _duckLoops(duck: DuckSpec): void {
    if (!this._webAudio) {
      return;
    }
    const now = this._webAudio.context.currentTime;
    const holdUntil = now + duck.holdMs / 1000;
    this._loops.forEach(loop => {
      const level = this._loopLevels.get(loop);
      if (level === undefined || !(loop instanceof Phaser.Sound.WebAudioSound)) {
        return;
      }
      const gain = loop.volumeNode.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(level * duck.gain, now + duckRamp.downS);
      gain.setValueAtTime(level * duck.gain, holdUntil);
      gain.linearRampToValueAtTime(level, holdUntil + duckRamp.upS);
    });
  }

  /**
   * Stops a recording and frees it.
   *
   * @param sound the recording
   */
  private _free(sound: Phaser.Sound.BaseSound): void {
    if (!this._live.delete(sound)) {
      return;
    }
    this._loops.delete(sound);
    this._loopLevels.delete(sound);
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. A sound
    // still playing fades out over a few milliseconds first: cutting a wave mid-swing clicks.
    if (sound.isPlaying && sound instanceof Phaser.Sound.WebAudioSound && this._webAudio) {
      const gain = sound.volumeNode.gain;
      const now = this._webAudio.context.currentTime;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(0, now + STOP_FADE_MS / 1000);
      window.setTimeout(() => {
        sound.stop();
        sound.destroy();
      }, STOP_FADE_MS + 10);
      return;
    }
    sound.stop();
    sound.destroy();
  }
}
