// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Plays the synthesized sounds (SynthRecipes) with Web Audio: an oscillator or a band of filtered
// noise per voice, each with a quick rise and a smooth fade. It feeds Phaser's sound output, so
// the master mute silences it too. It never plays on a suspended audio context: those sounds would
// all burst out at once when the browser unlocks audio.
import { SynthVoice, ToneVoice, NoiseVoice, synthLengthS } from './SynthRecipes';

/** Silence, for exponential fades (which cannot reach 0). */
const SILENT = 0.0001;

/** How long a stopped sound takes to fade out, in seconds (no click). */
const STOP_FADE_S = 0.08;

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/** Every synthesized sound passes a gentle low-pass here, so no beep or alarm sounds piercing. */
const SOFTEN_HZ = 4500;

/** A synthesized sound that is playing. */
export interface SynthHandle {
  /** Fades it out at once. */
  stop(): void;
}

/** Plays synthesized sounds on one audio context. */
export default class Synth {
  private readonly _context: AudioContext;

  /** Where every sound goes first: the softening low-pass, which feeds the output. */
  private readonly _input: AudioNode;

  private _noise?: AudioBuffer;

  /** The sounds still playing, so they can all be stopped when the scene ends. */
  private readonly _playing = new Set<SynthHandle>();

  /**
   * @param context the audio context (Phaser's)
   * @param output where the sound goes (Phaser's master output, so its mute applies)
   */
  constructor(context: AudioContext, output: AudioNode) {
    this._context = context;
    const soften = context.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = SOFTEN_HZ;
    soften.Q.value = 0.7;
    soften.connect(output);
    this._input = soften;
  }

  /**
   * Plays a sound now.
   *
   * @param voices the sound's voices
   * @param volume its level (0 to 1)
   * @param pan its stereo position (-1 left to 1 right)
   * @returns the playing sound, or undefined if audio is not running yet
   */
  public play(voices: readonly SynthVoice[], volume: number, pan: number): SynthHandle | undefined {
    const context = this._context;
    if (context.state !== 'running' || voices.length === 0) {
      return undefined;
    }
    const startAt = context.currentTime + 0.005;
    const level = context.createGain();
    level.gain.value = volume;
    if (pan !== 0 && typeof context.createStereoPanner === 'function') {
      const panner = context.createStereoPanner();
      panner.pan.value = pan;
      level.connect(panner).connect(this._input);
    } else {
      level.connect(this._input);
    }
    const sources = voices.map(voice =>
      voice.kind === 'tone'
        ? this._tone(voice, startAt, level)
        : this._noiseBurst(voice, startAt, level),
    );
    const handle: SynthHandle = {
      stop: () => {
        const now = context.currentTime;
        level.gain.cancelScheduledValues(now);
        level.gain.setValueAtTime(level.gain.value, now);
        level.gain.linearRampToValueAtTime(0, now + STOP_FADE_S);
        sources.forEach(source => {
          try {
            source.stop(now + STOP_FADE_S + 0.01);
          } catch {
            // Already stopped.
          }
        });
      },
    };
    let finished = false;
    const finish = () => {
      if (!finished) {
        finished = true;
        level.disconnect();
        this._playing.delete(handle);
      }
    };
    let left = sources.length;
    sources.forEach(source => {
      source.onended = () => {
        left -= 1;
        if (left === 0) {
          finish();
        }
      };
    });
    this._playing.add(handle);
    // A backstop in case a browser never fires onended (a closed context).
    window.setTimeout(finish, (synthLengthS(voices) + 1) * 1000);
    return handle;
  }

  /** Stops every sound still playing. */
  public stopAll(): void {
    [...this._playing].forEach(handle => handle.stop());
    this._playing.clear();
  }

  /**
   * Schedules one oscillator note.
   *
   * @param voice the note
   * @param startAt the sound's start, in context seconds
   * @param output where it goes
   * @returns its source, to stop it early
   */
  private _tone(voice: ToneVoice, startAt: number, output: AudioNode): AudioScheduledSourceNode {
    const context = this._context;
    const start = startAt + voice.startS;
    const end = start + voice.durationS;
    const oscillator = context.createOscillator();
    oscillator.type = voice.wave;
    oscillator.frequency.setValueAtTime(voice.freq, start);
    if (voice.freqEnd !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(voice.freqEnd, end);
    }
    oscillator.connect(this._envelope(voice, start, end)).connect(output);
    oscillator.start(start);
    oscillator.stop(end + 0.02);
    return oscillator;
  }

  /**
   * Schedules one burst of band-passed noise.
   *
   * @param voice the burst
   * @param startAt the sound's start, in context seconds
   * @param output where it goes
   * @returns its source, to stop it early
   */
  private _noiseBurst(
    voice: NoiseVoice,
    startAt: number,
    output: AudioNode,
  ): AudioScheduledSourceNode {
    const context = this._context;
    const start = startAt + voice.startS;
    const end = start + voice.durationS;
    const source = context.createBufferSource();
    source.buffer = this._noiseBuffer();
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = voice.q;
    filter.frequency.setValueAtTime(voice.filterHz, start);
    if (voice.filterEndHz !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(voice.filterEndHz, end);
    }
    source.connect(filter).connect(this._envelope(voice, start, end)).connect(output);
    source.start(start);
    source.stop(end + 0.02);
    return source;
  }

  /**
   * A gain that rises to the voice's level over its attack, then fades to silence by its end.
   *
   * @param voice the voice
   * @param start when it starts, in context seconds
   * @param end when it ends
   * @returns the gain node
   */
  private _envelope(voice: SynthVoice, start: number, end: number): GainNode {
    const envelope = this._context.createGain();
    envelope.gain.setValueAtTime(SILENT, start);
    envelope.gain.linearRampToValueAtTime(voice.gain, start + voice.attackS);
    envelope.gain.exponentialRampToValueAtTime(SILENT, end);
    return envelope;
  }

  /** One second of white noise, made once and looped by every noise voice. */
  private _noiseBuffer(): AudioBuffer {
    if (!this._noise) {
      const { sampleRate } = this._context;
      this._noise = this._context.createBuffer(1, sampleRate, sampleRate);
      const samples = this._noise.getChannelData(0);
      for (let i = 0; i < samples.length; i += 1) {
        samples[i] = Math.random() * 2 - 1;
      }
    }
    return this._noise;
  }
}
