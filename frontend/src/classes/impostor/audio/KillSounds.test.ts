// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { KILL_FPS, KILL_FRAMES, KILL_NAMES } from '../crew/CrewLook';
import { VictimKillSounds, victimKillCues } from './KillSounds';

const frameMs = (frame: number) => (frame * 1000) / KILL_FPS;

describe('VictimKillSounds', () => {
  it('plays nothing until the kill animation has started', () => {
    const sounds = new VictimKillSounds('bonk');
    expect(sounds.due(-1)).toEqual([]);
  });

  it('plays the bonk on its hit frame and the fall on its drop frame', () => {
    const sounds = new VictimKillSounds('bonk');
    expect(sounds.due(frameMs(10) + 1)).toEqual([]);
    expect(sounds.due(frameMs(11) + 1)).toEqual(['killBonk']);
    expect(sounds.due(frameMs(25) + 1)).toEqual([]);
    expect(sounds.due(frameMs(26) + 1)).toEqual(['killFall']);
  });

  it('plays each cue once, however many frames pass', () => {
    const sounds = new VictimKillSounds('glove');
    const heard: string[] = [];
    for (let ms = 0; ms < frameMs(KILL_FRAMES) + 2000; ms += 16) {
      heard.push(...sounds.due(ms));
    }
    expect(heard).toEqual(['killPunch', 'killLand', 'killFall']);
  });

  it('plays every cue passed in one long frame, in order', () => {
    const sounds = new VictimKillSounds('zap');
    expect(sounds.due(frameMs(KILL_FRAMES))).toEqual(['killZap', 'killFall']);
  });

  it('places every cue inside the animation, the hit before the fall', () => {
    KILL_NAMES.forEach(kill => {
      const frames = victimKillCues[kill].map(cue => cue.frame);
      frames.forEach(frame => expect(frame).toBeLessThan(KILL_FRAMES));
      expect([...frames].sort((a, b) => a - b)).toEqual(frames);
      expect(victimKillCues[kill][frames.length - 1].cue).toBe('killFall');
    });
  });
});
