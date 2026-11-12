// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { hasLeftLobby, isLobbyStatus, LobbyUi, rosterChange } from './LobbyUi';

describe('LobbyUi', () => {
  describe('isLobbyStatus', () => {
    it('is true only while the game waits in its lobby', () => {
      expect(isLobbyStatus('WAITING_FOR_PLAYERS')).toBe(true);
      expect(isLobbyStatus('WAITING_TO_START')).toBe(true);
      expect(isLobbyStatus('IN_PROGRESS')).toBe(false);
      expect(isLobbyStatus('OVER')).toBe(false);
      expect(isLobbyStatus(undefined)).toBe(false);
    });
  });

  describe('hasLeftLobby', () => {
    it('sends a crewmate who left the lobby back to town', () => {
      expect(hasLeftLobby(true, 'WAITING_FOR_PLAYERS', false)).toBe(true);
      expect(hasLeftLobby(true, 'WAITING_TO_START', false)).toBe(true);
    });

    it('keeps a crewmate who is still in the lobby', () => {
      expect(hasLeftLobby(true, 'WAITING_FOR_PLAYERS', true)).toBe(false);
    });

    it('keeps someone whose join has not arrived yet, or failed', () => {
      expect(hasLeftLobby(false, 'WAITING_FOR_PLAYERS', false)).toBe(false);
    });

    it('leaves a match and its end to their own rules', () => {
      expect(hasLeftLobby(true, 'IN_PROGRESS', false)).toBe(false);
      expect(hasLeftLobby(true, 'OVER', false)).toBe(false);
    });
  });

  describe('rosterChange', () => {
    it('finds who joined', () => {
      expect(rosterChange(['a'], ['a', 'b', 'c'])).toEqual({ joined: ['b', 'c'], left: [] });
    });

    it('finds who left', () => {
      expect(rosterChange(['a', 'b'], ['b'])).toEqual({ joined: [], left: ['a'] });
    });

    it('finds both when one player replaces another', () => {
      expect(rosterChange(['a', 'b'], ['b', 'c'])).toEqual({ joined: ['c'], left: ['a'] });
    });

    it('reports nothing when the roster is the same, in any order', () => {
      expect(rosterChange(['a', 'b'], ['b', 'a'])).toEqual({ joined: [], left: [] });
    });
  });

  describe('open and close', () => {
    let ui: LobbyUi;

    beforeEach(() => {
      ui = new LobbyUi();
    });

    it('starts closed', () => {
      expect(ui.isOpen).toBe(false);
    });

    it('tells listeners once per real change', () => {
      const listener = jest.fn();
      ui.subscribe(listener);
      ui.open();
      ui.open();
      expect(ui.isOpen).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);
      ui.close();
      ui.close();
      expect(ui.isOpen).toBe(false);
      expect(listener).toHaveBeenCalledTimes(2);
    });

    it('stops telling a listener that unsubscribed', () => {
      const listener = jest.fn();
      const stop = ui.subscribe(listener);
      stop();
      ui.open();
      expect(listener).not.toHaveBeenCalled();
    });

    it('remembers for a moment that it was just closed', () => {
      expect(ui.closedWithin(300, 1000)).toBe(false);
      ui.open();
      ui.close(1000);
      expect(ui.closedWithin(300, 1200)).toBe(true);
      expect(ui.closedWithin(300, 1301)).toBe(false);
    });
  });
});
