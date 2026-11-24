/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 *
 * Plays each remote voice through the browser's Web Audio, with its own volume and left-right
 * position (SpatialMix), so a player's voice comes from where they stand on the map.
 */
import { centredMix, SpatialMix } from './SpatialMix';

/** Plays remote voices with a volume and a side each; VideoCallController uses it */
export interface AudioMixer {
  /**
   * Starts playing a player's voice.
   *
   * @param playerID whose voice it is
   * @param track their microphone, as the browser receives it
   */
  attach(playerID: string, track: MediaStreamTrack): void;

  /**
   * Stops playing a player's voice.
   *
   * @param playerID whose voice to stop
   */
  detach(playerID: string): void;

  /**
   * Sets how loud a player's voice is and which side it comes from. Kept for a voice that is
   * attached later.
   *
   * @param playerID whose voice to change
   * @param mix the volume and side
   */
  setMix(playerID: string, mix: SpatialMix): void;

  /** Stops every voice and releases the audio device */
  close(): void;
}

/** Seconds a change of volume or side takes, so movement sounds smooth rather than stepped */
const GLIDE_SECONDS = 0.12;

/** One playing voice and the audio nodes it runs through */
interface Voice {
  source: MediaStreamAudioSourceNode;
  panner: StereoPannerNode;
  gain: GainNode;
  /**
   * A muted element holding the same stream. Chrome only delivers a remote WebRTC stream to
   * Web Audio while the stream is also attached to a media element.
   */
  keepAlive: HTMLAudioElement;
}

/** @returns true when this browser can place voices left and right */
export function isSpatialAudioSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.AudioContext === 'function' &&
    typeof window.StereoPannerNode === 'function'
  );
}

/**
 * The Web Audio AudioMixer. The audio context starts on the first voice; browsers keep it
 * suspended until the player clicks or presses a key, so it resumes on the next one.
 */
export default class SpatialAudioMixer implements AudioMixer {
  private _context?: AudioContext;

  private _voices = new Map<string, Voice>();

  private _mixes = new Map<string, SpatialMix>();

  private readonly _resume = () => {
    this._context?.resume().catch(() => {});
  };

  /** {@inheritDoc AudioMixer.attach} */
  public attach(playerID: string, track: MediaStreamTrack): void {
    this.detach(playerID);
    const context = this._audioContext();
    const stream = new MediaStream([track]);
    const keepAlive = new Audio();
    keepAlive.muted = true;
    keepAlive.srcObject = stream;
    keepAlive.play().catch(() => {});
    const source = context.createMediaStreamSource(stream);
    const panner = context.createStereoPanner();
    const gain = context.createGain();
    source.connect(panner).connect(gain).connect(context.destination);
    this._voices.set(playerID, { source, panner, gain, keepAlive });
    const mix = this._mixes.get(playerID) ?? centredMix;
    gain.gain.value = mix.volume;
    panner.pan.value = mix.pan;
  }

  /** {@inheritDoc AudioMixer.detach} */
  public detach(playerID: string): void {
    const voice = this._voices.get(playerID);
    if (!voice) {
      return;
    }
    voice.source.disconnect();
    voice.panner.disconnect();
    voice.gain.disconnect();
    voice.keepAlive.srcObject = null;
    this._voices.delete(playerID);
  }

  /** {@inheritDoc AudioMixer.setMix} */
  public setMix(playerID: string, mix: SpatialMix): void {
    this._mixes.set(playerID, mix);
    const voice = this._voices.get(playerID);
    if (voice && this._context) {
      const now = this._context.currentTime;
      voice.gain.gain.setTargetAtTime(mix.volume, now, GLIDE_SECONDS / 3);
      voice.panner.pan.setTargetAtTime(mix.pan, now, GLIDE_SECONDS / 3);
    }
  }

  /** {@inheritDoc AudioMixer.close} */
  public close(): void {
    [...this._voices.keys()].forEach(playerID => this.detach(playerID));
    this._mixes.clear();
    document.removeEventListener('pointerdown', this._resume);
    document.removeEventListener('keydown', this._resume);
    this._context?.close().catch(() => {});
    this._context = undefined;
  }

  private _audioContext(): AudioContext {
    if (!this._context) {
      this._context = new AudioContext();
      document.addEventListener('pointerdown', this._resume);
      document.addEventListener('keydown', this._resume);
    }
    this._resume();
    return this._context;
  }
}
