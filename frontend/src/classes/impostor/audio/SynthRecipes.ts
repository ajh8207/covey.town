// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The synthesized sounds (beeps, boops and stings), written as plain data: a list of tones and
// noise bursts with their timing. Synth.ts plays them with Web Audio. No Phaser and no Web Audio
// here, so it is tested in Jest.

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Only the soft
// waveforms: square and sawtooth waves are full of loud high overtones and sounded harsh and buzzy.
/** A waveform an oscillator can play. */
export type Wave = 'sine' | 'triangle';

/** One oscillator note: it rises over attackS, then fades away by the end of durationS. */
export interface ToneVoice {
  kind: 'tone';
  wave: Wave;
  /** Seconds after the sound starts */
  startS: number;
  durationS: number;
  /** Frequency at the start, in hertz */
  freq: number;
  /** Frequency it glides to by the end, if it glides */
  freqEnd?: number;
  /** Peak level (0 to 1) */
  gain: number;
  attackS: number;
}

/** One burst of filtered white noise (a swipe, a hiss, a whoosh). */
export interface NoiseVoice {
  kind: 'noise';
  startS: number;
  durationS: number;
  /** Centre of the band-pass filter at the start, in hertz */
  filterHz: number;
  /** Centre it sweeps to by the end, if it sweeps */
  filterEndHz?: number;
  /** How narrow the band is (higher is narrower) */
  q: number;
  gain: number;
  attackS: number;
}

/** One part of a synthesized sound. */
export type SynthVoice = ToneVoice | NoiseVoice;

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The progress
// tick, the card swipe and the two meeting alarms are recordings now (SoundCues), so their recipes
// are gone. The keypad and reactor notes stay synthesized: they are pitched up to almost two
// octaves, which a recording can only do by playing faster and shorter.
/** The names of the synthesized sounds. */
export type SynthRecipeName =
  | 'beep'
  | 'boop'
  | 'suck'
  | 'ventWhoosh'
  | 'scan'
  | 'killSting'
  | 'gameOverSting';

/** How long the MedBay scan hum lasts if nothing stops it (the scan takes 8 s). */
export const SCAN_HUM_S = 8;

const tone = (
  wave: Wave,
  startS: number,
  durationS: number,
  freq: number,
  gain: number,
  freqEnd?: number,
): ToneVoice => ({ kind: 'tone', wave, startS, durationS, freq, freqEnd, gain, attackS: 0.008 });

const noise = (
  startS: number,
  durationS: number,
  filterHz: number,
  filterEndHz: number,
  gain: number,
): NoiseVoice => ({
  kind: 'noise',
  startS,
  durationS,
  filterHz,
  filterEndHz,
  q: 1.2,
  gain,
  attackS: 0.02,
});

/**
 * Every recipe's voices. The voices that sound at the same moment add up to at most about 0.75, so
 * a recipe never pushes the output near its limit.
 */
const recipes: Readonly<Record<SynthRecipeName, readonly SynthVoice[]>> = {
  // A short high blip and a lower falling one: the task screens' beeps and boops.
  beep: [tone('sine', 0, 0.08, 1046, 0.5)],
  boop: [tone('sine', 0, 0.11, 523, 0.5, 392)],
  // A leaf sucked into the O2 vent.
  suck: [noise(0, 0.32, 3200, 300, 0.6)],
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  // Air rushing through a duct as an Impostor travels between vents: a low band of noise that
  // swells up and falls away again, soft enough to sit under the ambience.
  ventWhoosh: [noise(0, 0.24, 260, 1100, 0.32), noise(0.18, 0.3, 1100, 220, 0.32)],
  // The MedBay scanner: a soft sweep that rises once a second for the whole scan.
  scan: Array.from({ length: SCAN_HUM_S }, (_, i) => tone('sine', i, 0.95, 320, 0.3, 880)),
  // The victim's pop-up: a dark low fifth under a noise hit.
  killSting: [
    noise(0, 0.18, 1200, 200, 0.35),
    tone('triangle', 0, 0.9, 110, 0.2),
    tone('triangle', 0, 0.9, 164.8, 0.12),
    tone('sine', 0, 0.6, 220, 0.08, 160),
  ],
  // Game over: a minor chord that rolls in and rings out.
  gameOverSting: [220, 261.6, 329.6, 440].map((freq, i) =>
    tone('triangle', i * 0.12, 1.8 - i * 0.12, freq, 0.17),
  ),
};

/**
 * The voices of a synthesized sound, shifted in pitch.
 *
 * @param name which sound
 * @param semitones how many semitones higher (negative is lower); 0 plays it as written
 * @returns its voices
 */
export function synthRecipe(name: SynthRecipeName, semitones = 0): SynthVoice[] {
  const shift = 2 ** (semitones / 12);
  return recipes[name].map(voice =>
    voice.kind === 'tone'
      ? {
          ...voice,
          freq: voice.freq * shift,
          freqEnd: voice.freqEnd === undefined ? undefined : voice.freqEnd * shift,
        }
      : voice,
  );
}

/**
 * How long a synthesized sound lasts.
 *
 * @param voices its voices
 * @returns seconds from its start to the end of its last voice
 */
export function synthLengthS(voices: readonly SynthVoice[]): number {
  return Math.max(0, ...voices.map(voice => voice.startS + voice.durationS));
}
