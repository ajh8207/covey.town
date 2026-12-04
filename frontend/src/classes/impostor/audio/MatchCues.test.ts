// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ChangeWatch, MatchCueWatch, MatchView } from './MatchCues';

const playing = (more: Partial<MatchView> = {}): MatchView => ({
  status: 'IN_PROGRESS',
  bodyCount: 0,
  ...more,
});

describe('MatchCueWatch', () => {
  it('plays nothing on the first look, even mid-meeting', () => {
    const watch = new MatchCueWatch();
    expect(watch.observe(playing({ meetingPhase: 'DISCUSSION' }))).toEqual([]);
  });

  it('sounds the emergency alarm when a meeting starts with no body seen', () => {
    const watch = new MatchCueWatch();
    watch.observe(playing());
    expect(watch.observe(playing({ meetingPhase: 'DISCUSSION' }))).toEqual(['meetingEmergency']);
  });

  it('sounds the body alarm when a body was on the floor before the meeting', () => {
    const watch = new MatchCueWatch();
    watch.observe(playing());
    watch.observe(playing({ bodyCount: 1 }));
    // The server clears the bodies in the same update that starts the meeting.
    expect(watch.observe(playing({ meetingPhase: 'DISCUSSION' }))).toEqual(['meetingBody']);
  });

  it('forgets the body once its meeting has started', () => {
    const watch = new MatchCueWatch();
    watch.observe(playing({ bodyCount: 1 }));
    watch.observe(playing({ meetingPhase: 'DISCUSSION' }));
    watch.observe(playing());
    expect(watch.observe(playing({ meetingPhase: 'DISCUSSION' }))).toEqual(['meetingEmergency']);
  });

  it('stays quiet through the meeting phases and the results', () => {
    const watch = new MatchCueWatch();
    watch.observe(playing());
    watch.observe(playing({ meetingPhase: 'DISCUSSION' }));
    expect(watch.observe(playing({ meetingPhase: 'VOTING' }))).toEqual([]);
    expect(watch.observe(playing({ meetingPhase: 'RESULTS' }))).toEqual([]);
    expect(watch.observe(playing())).toEqual([]);
  });

  it('plays the game-over sting once when the match ends', () => {
    const watch = new MatchCueWatch();
    watch.observe(playing());
    expect(watch.observe({ status: 'OVER', bodyCount: 0 })).toEqual(['gameOver']);
    expect(watch.observe({ status: 'OVER', bodyCount: 0 })).toEqual([]);
  });

  it('does not carry a body from one match into the next', () => {
    const watch = new MatchCueWatch();
    watch.observe(playing({ bodyCount: 2 }));
    watch.observe({ status: 'OVER', bodyCount: 2 });
    watch.observe({ status: 'WAITING_TO_START', bodyCount: 0 });
    watch.observe(playing());
    expect(watch.observe(playing({ meetingPhase: 'DISCUSSION' }))).toEqual(['meetingEmergency']);
  });

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  describe('the role reveal', () => {
    const lobby: MatchView = { status: 'WAITING_TO_START', bodyCount: 0 };

    it('plays the Crewmate stinger when the match starts with the role already known', () => {
      const watch = new MatchCueWatch();
      watch.observe(lobby);
      watch.observe({ ...lobby, role: 'Crewmate' });
      expect(watch.observe(playing({ role: 'Crewmate' }))).toEqual(['roleRevealCrew']);
    });

    it('plays the Impostor stinger when the role arrives after the match has started', () => {
      const watch = new MatchCueWatch();
      watch.observe(lobby);
      expect(watch.observe(playing())).toEqual([]);
      expect(watch.observe(playing({ role: 'Impostor' }))).toEqual(['roleRevealImpostor']);
    });

    it('plays once per match, however many updates follow', () => {
      const watch = new MatchCueWatch();
      watch.observe(lobby);
      expect(watch.observe(playing({ role: 'Impostor' }))).toEqual(['roleRevealImpostor']);
      expect(watch.observe(playing({ role: 'Impostor' }))).toEqual([]);
      expect(watch.observe(playing({ role: 'Impostor', bodyCount: 1 }))).toEqual([]);
    });

    it('stays silent for a player who first looks at a match already running', () => {
      const watch = new MatchCueWatch();
      expect(watch.observe(playing({ role: 'Crewmate' }))).toEqual([]);
      expect(watch.observe(playing({ role: 'Crewmate' }))).toEqual([]);
    });

    it("plays again for the next match, with that match's role", () => {
      const watch = new MatchCueWatch();
      watch.observe(lobby);
      watch.observe(playing({ role: 'Impostor' }));
      watch.observe({ status: 'OVER', bodyCount: 0, role: 'Impostor' });
      watch.observe({ ...lobby, role: 'Crewmate' });
      expect(watch.observe(playing({ role: 'Crewmate' }))).toEqual(['roleRevealCrew']);
    });
  });
});

describe('ChangeWatch', () => {
  it('only reports changes after the first value it trusts', () => {
    const door = new ChangeWatch<boolean>();
    expect(door.changed(true, false)).toBe(false);
    expect(door.changed(true)).toBe(false);
    expect(door.changed(true)).toBe(false);
    expect(door.changed(false)).toBe(true);
    expect(door.changed(false)).toBe(false);
    expect(door.changed(true)).toBe(true);
  });
});
