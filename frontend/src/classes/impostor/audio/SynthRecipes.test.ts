// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { SCAN_HUM_S, SynthRecipeName, synthLengthS, synthRecipe } from './SynthRecipes';

const RECIPE_NAMES: SynthRecipeName[] = [
  'beep',
  'boop',
  'suck',
  'ventWhoosh',
  'scan',
  'killSting',
  'gameOverSting',
];

describe('synthRecipe', () => {
  it('gives every sound at least one voice with a real length and a safe level', () => {
    RECIPE_NAMES.forEach(name => {
      const voices = synthRecipe(name);
      expect(voices.length).toBeGreaterThan(0);
      voices.forEach(voice => {
        expect(voice.startS).toBeGreaterThanOrEqual(0);
        expect(voice.durationS).toBeGreaterThan(voice.attackS);
        expect(voice.gain).toBeGreaterThan(0);
        expect(voice.gain).toBeLessThanOrEqual(1);
      });
    });
  });

  it('keeps the short sounds short and the scan as long as a scan', () => {
    expect(synthLengthS(synthRecipe('beep'))).toBeLessThan(0.2);
    expect(synthLengthS(synthRecipe('boop'))).toBeLessThan(0.2);
    expect(synthLengthS(synthRecipe('gameOverSting'))).toBeLessThan(2);
    expect(synthLengthS(synthRecipe('scan'))).toBeCloseTo(SCAN_HUM_S, 0);
  });

  it('shifts every tone by the semitones asked, and an octave doubles it', () => {
    const plain = synthRecipe('boop');
    const octave = synthRecipe('boop', 12);
    plain.forEach((voice, i) => {
      const up = octave[i];
      if (voice.kind === 'tone' && up.kind === 'tone') {
        expect(up.freq).toBeCloseTo(voice.freq * 2);
        expect(up.freqEnd).toBeCloseTo((voice.freqEnd ?? 0) * 2);
      }
    });
  });

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  it('keeps the voices that sound together under 0.8, so a recipe cannot clip', () => {
    RECIPE_NAMES.forEach(name => {
      const voices = synthRecipe(name);
      voices.forEach(at => {
        const together = voices.filter(
          voice => voice.startS <= at.startS && at.startS < voice.startS + voice.durationS,
        );
        expect(together.reduce((sum, voice) => sum + voice.gain, 0)).toBeLessThanOrEqual(0.8);
      });
    });
  });

  it('uses only soft waveforms', () => {
    RECIPE_NAMES.forEach(name =>
      synthRecipe(name).forEach(voice => {
        if (voice.kind === 'tone') {
          expect(['sine', 'triangle']).toContain(voice.wave);
        }
      }),
    );
  });

  it('leaves noise bursts alone when shifted', () => {
    expect(synthRecipe('suck', 7)).toEqual(synthRecipe('suck'));
  });

  it('measures a sound from its start to the end of its last voice', () => {
    expect(synthLengthS([])).toBe(0);
    expect(synthLengthS(synthRecipe('gameOverSting'))).toBeCloseTo(1.8);
  });
});
