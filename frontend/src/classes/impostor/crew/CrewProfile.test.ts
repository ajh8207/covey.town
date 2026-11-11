// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { CREW_COLOURS, crewColour } from './CrewLook';
import {
  CREW_COLOUR_NAMES,
  CrewProfileStore,
  DISPLAY_NAME_MAX,
  cleanDisplayName,
  sameProfile,
} from './CrewProfile';

describe('CrewProfile', () => {
  describe('cleanDisplayName', () => {
    it('keeps an ordinary name as typed', () => {
      expect(cleanDisplayName('Kush')).toBe('Kush');
    });

    it('drops leading spaces and doubled spaces, but keeps one trailing space', () => {
      expect(cleanDisplayName('   Night   Owl ')).toBe('Night Owl ');
    });

    it('cuts a name that is too long', () => {
      expect(cleanDisplayName('x'.repeat(40))).toHaveLength(DISPLAY_NAME_MAX);
    });

    it('removes control characters', () => {
      expect(cleanDisplayName('Ku\u0007sh\u007f')).toBe('Kush');
    });

    it('turns a line break into a space', () => {
      expect(cleanDisplayName('Night\nOwl')).toBe('Night Owl');
    });
  });

  describe('sameProfile', () => {
    it('ignores a space typed at the end of a name', () => {
      expect(
        sameProfile({ displayName: 'Kush ', colour: 2 }, { displayName: 'Kush', colour: 2 }),
      ).toBe(true);
    });

    it('treats no profile as an empty one', () => {
      expect(sameProfile({}, undefined)).toBe(true);
      expect(sameProfile({ colour: 0 }, undefined)).toBe(false);
    });

    it('tells different names and colours apart', () => {
      expect(sameProfile({ displayName: 'A' }, { displayName: 'B' })).toBe(false);
      expect(sameProfile({ colour: 1 }, { colour: 2 })).toBe(false);
    });
  });

  describe('CrewProfileStore', () => {
    let store: CrewProfileStore;
    const otherThan = (playerID: string) =>
      CREW_COLOURS.findIndex(colour => colour !== crewColour(playerID));

    beforeEach(() => {
      store = new CrewProfileStore();
    });

    afterEach(() => {
      store.clear();
    });

    it('shows the user name until a display name is set', () => {
      expect(store.displayNameOf('p1', 'user-p1')).toBe('user-p1');
      store.setDisplayName('p1', 'Kush');
      expect(store.displayNameOf('p1', 'user-p1')).toBe('Kush');
    });

    it('goes back to the user name when the display name is emptied or only spaces', () => {
      store.setDisplayName('p1', 'Kush');
      store.setDisplayName('p1', '   ');
      expect(store.displayNameOf('p1', 'user-p1')).toBe('user-p1');
      expect(store.ownProfileOf('p1')).toEqual({});
    });

    it('changes the colour the player is drawn in', () => {
      const index = otherThan('p1');
      store.setColour('p1', index);
      expect(crewColour('p1')).toBe(CREW_COLOURS[index]);
      expect(store.profileOf('p1').colour).toBe(index);
    });

    it.each([-1, CREW_COLOURS.length, 1.5, NaN, 0xe4483c])('ignores %p as a colour', colour => {
      const before = crewColour('p1');
      store.setColour('p1', colour);
      expect(crewColour('p1')).toBe(before);
      expect(store.ownProfileOf('p1')).toBeUndefined();
    });

    it('keeps the name when the colour changes, and the colour when the name changes', () => {
      store.setDisplayName('p1', 'Kush');
      store.setColour('p1', 4);
      store.setDisplayName('p1', 'Kush R');
      expect(store.profileOf('p1')).toEqual({ displayName: 'Kush R', colour: 4 });
    });

    it('shows what the server says about every player', () => {
      const index = otherThan('p2');
      store.applyShared({ p2: { displayName: 'Night Owl', colour: index } });
      expect(store.displayNameOf('p2', 'user-p2')).toBe('Night Owl');
      expect(crewColour('p2')).toBe(CREW_COLOURS[index]);
      expect(store.ownProfileOf('p2')).toBeUndefined();
    });

    it('goes back to the colour from the ID when the server no longer lists a player', () => {
      const before = crewColour('p2');
      store.applyShared({ p2: { colour: otherThan('p2') } });
      store.applyShared({});
      expect(crewColour('p2')).toBe(before);
    });

    it('shows a choice made here over the server until it is taken back', () => {
      store.applyShared({ p1: { displayName: 'Old', colour: 1 } });
      store.setDisplayName('p1', 'New');
      expect(store.profileOf('p1')).toEqual({ displayName: 'New', colour: 1 });
      store.dropOwn('p1');
      expect(store.profileOf('p1')).toEqual({ displayName: 'Old', colour: 1 });
    });

    it('tells listeners about each change until they unsubscribe', () => {
      const listener = jest.fn();
      const stop = store.subscribe(listener);
      store.setDisplayName('p1', 'Kush');
      store.setColour('p1', 0);
      store.applyShared({ p2: { colour: 3 } });
      expect(listener).toHaveBeenCalledTimes(3);
      stop();
      store.setDisplayName('p1', 'Other');
      expect(listener).toHaveBeenCalledTimes(3);
    });

    it('does not tell listeners when the server sends the same list again', () => {
      store.applyShared({ p2: { colour: 3 } });
      const listener = jest.fn();
      store.subscribe(listener);
      store.applyShared({ p2: { colour: 3 } });
      expect(listener).not.toHaveBeenCalled();
    });
  });

  it('has a name for every crew colour', () => {
    expect(CREW_COLOUR_NAMES).toHaveLength(CREW_COLOURS.length);
  });
});
