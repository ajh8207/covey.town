// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import fs from 'fs';
import path from 'path';
import {
  AMBIENCE_LOOPS,
  busVolume,
  CueName,
  cuePlay,
  cues,
  CueSpec,
  revealCues,
  soundFiles,
  stepCues,
} from './SoundCues';

const AUDIO_FOLDER = path.join(__dirname, '..', '..', '..', '..', 'public', 'assets', 'audio');

/** A number source that returns the given values in turn, then repeats the last. */
function sequence(...values: number[]): () => number {
  let next = 0;
  return () => values[Math.min(next++, values.length - 1)];
}

describe('the cue table', () => {
  const entries = Object.entries(cues) as Array<[CueName, CueSpec]>;

  it('only names recordings that are in the file list', () => {
    entries.forEach(([, cue]) => {
      if (cue.source.kind === 'sample') {
        cue.source.keys.forEach(key => expect(soundFiles[key]).toBeDefined());
      }
    });
  });

  it('has every listed recording on disk', () => {
    Object.values(soundFiles).forEach(file => {
      expect(fs.existsSync(path.join(AUDIO_FOLDER, file))).toBe(true);
    });
  });

  it('keeps every volume and rate in a sane range', () => {
    entries.forEach(([, cue]) => {
      expect(cue.volume).toBeGreaterThan(0);
      expect(cue.volume).toBeLessThanOrEqual(1);
      expect(cue.rateJitter ?? 0).toBeLessThan(0.5);
      expect(cue.volumeJitter ?? 0).toBeLessThan(0.5);
    });
  });

  it('keeps the ambience under the effects, so it sits below voice chat', () => {
    expect(busVolume.ambience).toBeLessThan(busVolume.sfx);
    expect(cues.ambienceBed.volume * busVolume.ambience).toBeLessThan(0.2);
  });

  it('has a footstep cue for every floor that plays recordings', () => {
    Object.values(stepCues).forEach(cue => expect(cues[cue].source.kind).toBe('sample'));
  });

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  it('plays every ambience loop at its recorded pitch and level, never jittered', () => {
    AMBIENCE_LOOPS.forEach(name => {
      const bed: CueSpec = cues[name];
      expect(bed.bus).toBe('ambience');
      expect(bed.source.kind === 'sample' ? bed.source.rate ?? 1 : 1).toBe(1);
      expect(bed.rateJitter ?? 0).toBe(0);
      expect(bed.volumeJitter ?? 0).toBe(0);
    });
  });

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  it('keeps the ship hum well under the dungeon bed', () => {
    // Both files are mastered near -24 LUFS, so the volumes set the balance: about 10 dB apart.
    const ratioDb = 20 * Math.log10(cues.ambienceHum.volume / cues.ambienceBed.volume);
    expect(ratioDb).toBeLessThan(-8);
  });

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  it('dips the ambience under the meeting alarms and the role reveals, and nothing else', () => {
    const ducking = (Object.entries(cues) as Array<[CueName, CueSpec]>)
      .filter(([, cue]) => cue.duck)
      .map(([name]) => name)
      .sort();
    expect(ducking).toEqual([
      'meetingBody',
      'meetingEmergency',
      'roleRevealCrew',
      'roleRevealImpostor',
    ]);
    ducking.forEach(name => {
      const { duck } = cues[name] as CueSpec;
      expect(duck?.gain).toBeGreaterThan(0);
      expect(duck?.gain).toBeLessThan(1);
      expect(duck?.holdMs).toBeGreaterThan(0);
    });
  });

  it('never lets an alarm share a recording with a task error or the lobby door', () => {
    const keysOf = (name: CueName): readonly string[] => {
      const cue: CueSpec = cues[name];
      return cue.source.kind === 'sample' ? cue.source.keys : [];
    };
    const names: CueName[] = [
      'meetingBody',
      'meetingEmergency',
      'taskFail',
      'doorOpen',
      'doorClose',
    ];
    const keys = names.flatMap(keysOf);
    expect(keys).toHaveLength(names.length);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('alternates the two laser takes, with no random pitch', () => {
    const laser: CueSpec = cues.laserShot;
    const first = cuePlay(laser, () => 0);
    const second = cuePlay(laser, () => 0, first.key);
    const third = cuePlay(laser, () => 0.99, second.key);
    expect(second.key).not.toBe(first.key);
    expect(third.key).toBe(first.key);
    [first, second, third].forEach(play => expect(play.rate).toBe(1));
  });

  it('plays the footstep of every floor as one recording, exactly the same each time', () => {
    Object.values(stepCues).forEach(name => {
      const cue: CueSpec = cues[name];
      expect(cue.source.kind === 'sample' ? cue.source.keys.length : 0).toBe(1);
      expect(cue.source.kind === 'sample' ? cue.source.rate ?? 1 : 1).toBe(1);
      expect(cue.rateJitter ?? 0).toBe(0);
      expect(cue.volumeJitter ?? 0).toBe(0);
    });
  });

  it('plays every step on the shared lobby and hallway deck exactly the same', () => {
    const deck: CueSpec = cues[stepCues.deck];
    expect(deck.source.kind === 'sample' ? deck.source.keys : []).toEqual(['sfx_step_deck']);
    expect(deck.rateJitter ?? 0).toBe(0);
    expect(deck.volumeJitter ?? 0).toBe(0);
  });

  it('never shifts a recording by more than about two semitones', () => {
    entries.forEach(([, cue]) => {
      const rate = cue.source.kind === 'sample' ? cue.source.rate ?? 1 : 1;
      const jitter = cue.rateJitter ?? 0;
      expect(rate * (1 + jitter)).toBeLessThanOrEqual(1.13);
      expect(rate * (1 - jitter)).toBeGreaterThanOrEqual(0.88);
    });
  });
});

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
describe('the role reveal cues', () => {
  /** How long the reveal card stays up (RoleRevealModal's ROLE_REVEAL_DURATION_MS). */
  const cardMs = 4000;

  /** How long the ambience takes to rise back after a duck (SoundBoard's duckRamp.upS). */
  const duckRiseMs = 900;

  /**
   * How long an Ogg Vorbis file plays: the granule position on its last page, in samples.
   *
   * @param file the file in the audio folder
   * @returns its length in milliseconds
   */
  const oggLengthMs = (file: string): number => {
    const bytes = fs.readFileSync(path.join(AUDIO_FOLDER, file));
    const last = bytes.lastIndexOf(Buffer.from('OggS'));
    const samples = Number(bytes.readBigInt64LE(last + 6));
    return (samples / 48000) * 1000;
  };

  const reveals = Object.values(revealCues).map(name => ({ name }));

  it('gives each role its own recording', () => {
    const keys = reveals.map(({ name }) => {
      const cue: CueSpec = cues[name];
      return cue.source.kind === 'sample' ? cue.source.keys : [];
    });
    keys.forEach(each => expect(each).toHaveLength(1));
    expect(new Set(keys.flat()).size).toBe(reveals.length);
  });

  it('plays the reveals in the alarm tier, exactly as recorded', () => {
    reveals.forEach(({ name }) => {
      const cue: CueSpec = cues[name];
      expect(cue.bus).toBe(cues.meetingBody.bus);
      expect(cue.volume).toBe(cues.meetingBody.volume);
      expect(cue.source.kind === 'sample' ? cue.source.rate ?? 1 : 0).toBe(1);
      expect(cue.rateJitter ?? 0).toBe(0);
      expect(cue.volumeJitter ?? 0).toBe(0);
    });
  });

  it('ends each reveal, and its duck, before the card closes', () => {
    reveals.forEach(({ name }) => {
      const cue: CueSpec = cues[name];
      const file = cue.source.kind === 'sample' ? soundFiles[cue.source.keys[0]] : '';
      const lengthMs = oggLengthMs(file);
      expect(lengthMs).toBeGreaterThan(2500);
      expect(lengthMs).toBeLessThan(cardMs - 300);
      expect(cue.duck?.holdMs ?? 0).toBeGreaterThan(lengthMs * 0.75);
      expect((cue.duck?.holdMs ?? 0) + duckRiseMs).toBeLessThanOrEqual(cardMs);
    });
  });
});

describe('cuePlay', () => {
  it('never picks the recording played last time when there is a choice', () => {
    const cue = cues.ambienceCreak;
    for (let i = 0; i < 20; i += 1) {
      const first = cuePlay(cue, Math.random);
      const second = cuePlay(cue, Math.random, first.key);
      expect(second.key).not.toBe(first.key);
    }
  });

  it('jitters the rate and volume within the cue limits', () => {
    const cue = cues.ambienceClank;
    const lowest = cuePlay(cue, sequence(0, 0, 0));
    const highest = cuePlay(cue, sequence(0.999, 0.999, 0.999));
    const rate = cue.source.kind === 'sample' ? cue.source.rate ?? 1 : 1;
    const volume = cue.volume * busVolume[cue.bus];
    expect(lowest.rate).toBeCloseTo(rate * (1 - (cue.rateJitter ?? 0)));
    expect(highest.rate).toBeLessThanOrEqual(rate * (1 + (cue.rateJitter ?? 0)));
    expect(lowest.volume).toBeCloseTo(volume * (1 - (cue.volumeJitter ?? 0)));
    expect(highest.volume).toBeLessThanOrEqual(volume * (1 + (cue.volumeJitter ?? 0)));
  });

  it('plays a synth cue by its recipe, at the bus level', () => {
    const play = cuePlay(cues.beep, Math.random);
    expect(play.recipe).toBe('beep');
    expect(play.key).toBeUndefined();
    expect(play.volume).toBeCloseTo(cues.beep.volume * busVolume.ui);
  });
});
