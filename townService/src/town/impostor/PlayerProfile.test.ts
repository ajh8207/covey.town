// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { nanoid } from 'nanoid';
import { mock } from 'jest-mock-extended';
import { createPlayerForTesting } from '../../TestUtils';
import {
  GAME_ID_MISSMATCH_MESSAGE,
  PLAYER_NOT_IN_GAME_MESSAGE,
} from '../../lib/InvalidParametersError';
import Player from '../../lib/Player';
import { TownEmitter } from '../../types/CoveyTownSocket';
import ImpostorArcadeArea from '../games/ImpostorArcadeArea';
import ImpostorGame from '../games/ImpostorGame';
import {
  CREW_COLOUR_COUNT,
  DISPLAY_NAME_MAX_LENGTH,
  PROFILE_COLOUR_INVALID_MESSAGE,
  PROFILE_INVALID_MESSAGE,
  PROFILE_NAME_INVALID_MESSAGE,
  PROFILE_NAME_TAKEN_MESSAGE,
  PROFILE_NAME_TOO_LONG_MESSAGE,
  PROFILE_ONLY_IN_LOBBY_MESSAGE,
  checkedProfile,
  tidiedDisplayName,
} from './PlayerProfile';

describe('PlayerProfile', () => {
  describe('tidiedDisplayName', () => {
    it('Trims, and makes every run of spaces one space', () => {
      expect(tidiedDisplayName('  Night \t  Owl\n')).toBe('Night Owl');
    });

    it('Removes control characters', () => {
      expect(tidiedDisplayName('Ku\u0007sh\u007f')).toBe('Kush');
    });
  });

  describe('checkedProfile', () => {
    it('Keeps a good name and colour', () => {
      expect(checkedProfile({ displayName: ' Night Owl ', colour: 4 }, [])).toEqual({
        displayName: 'Night Owl',
        colour: 4,
      });
    });

    it('Drops anything that is not a name or a colour', () => {
      const sent = { displayName: 'Kush', role: 'Impostor', html: '<b>x</b>' };
      expect(checkedProfile(sent, [])).toEqual({ displayName: 'Kush' });
    });

    it('Treats an empty or blank name as no name', () => {
      expect(checkedProfile({ displayName: '   ', colour: 1 }, [])).toEqual({ colour: 1 });
      expect(checkedProfile({}, [])).toEqual({});
    });

    it.each([null, undefined, 'Kush', 7, ['Kush']])('Refuses %p as a profile', sent => {
      expect(() => checkedProfile(sent, [])).toThrowError(PROFILE_INVALID_MESSAGE);
    });

    it.each([7, null, { name: 'x' }, ['Kush']])('Refuses %p as a name', displayName => {
      expect(() => checkedProfile({ displayName }, [])).toThrowError(PROFILE_NAME_INVALID_MESSAGE);
    });

    it('Accepts a name of exactly the longest length and refuses one more', () => {
      const longest = 'x'.repeat(DISPLAY_NAME_MAX_LENGTH);
      expect(checkedProfile({ displayName: longest }, []).displayName).toBe(longest);
      expect(() => checkedProfile({ displayName: `${longest}x` }, [])).toThrowError(
        PROFILE_NAME_TOO_LONG_MESSAGE,
      );
    });

    it('Refuses a name another player uses, whatever the case or spacing', () => {
      expect(() => checkedProfile({ displayName: 'night  OWL' }, ['Night Owl'])).toThrowError(
        PROFILE_NAME_TAKEN_MESSAGE,
      );
    });

    it('Accepts every colour in range', () => {
      for (let colour = 0; colour < CREW_COLOUR_COUNT; colour += 1) {
        expect(checkedProfile({ colour }, []).colour).toBe(colour);
      }
    });

    it.each([-1, CREW_COLOUR_COUNT, 1.5, NaN, Infinity, '3', null, 0xe4483c])(
      'Refuses %p as a colour',
      colour => {
        expect(() => checkedProfile({ colour }, [])).toThrowError(PROFILE_COLOUR_INVALID_MESSAGE);
      },
    );
  });

  describe('ImpostorGame.setProfile', () => {
    let game: ImpostorGame;
    let players: Player[];

    beforeEach(() => {
      game = new ImpostorGame();
      players = Array.from({ length: 5 }, () => createPlayerForTesting());
      players.slice(0, 4).forEach(player => game.join(player));
    });

    it('Shows the profile to everyone, in the public game state', () => {
      game.setProfile(players[0], { displayName: 'Night Owl', colour: 2 });
      expect(game.toModel().state.profiles).toEqual({
        [players[0].id]: { displayName: 'Night Owl', colour: 2 },
      });
    });

    it('Replaces the whole profile each time, and removes it when emptied', () => {
      game.setProfile(players[0], { displayName: 'Night Owl', colour: 2 });
      game.setProfile(players[0], { colour: 5 });
      expect(game.state.profiles?.[players[0].id]).toEqual({ colour: 5 });
      game.setProfile(players[0], {});
      expect(game.state.profiles?.[players[0].id]).toBeUndefined();
    });

    it('Keeps each player apart', () => {
      game.setProfile(players[0], { colour: 2 });
      game.setProfile(players[1], { colour: 7 });
      expect(game.state.profiles).toEqual({
        [players[0].id]: { colour: 2 },
        [players[1].id]: { colour: 7 },
      });
    });

    it('Refuses a player who is not in the game', () => {
      expect(() => game.setProfile(players[4], { colour: 1 })).toThrowError(
        PLAYER_NOT_IN_GAME_MESSAGE,
      );
    });

    it('Refuses the display name of another player, but allows keeping your own', () => {
      game.setProfile(players[0], { displayName: 'Night Owl' });
      expect(() => game.setProfile(players[1], { displayName: 'night owl' })).toThrowError(
        PROFILE_NAME_TAKEN_MESSAGE,
      );
      expect(() =>
        game.setProfile(players[0], { displayName: 'Night Owl', colour: 3 }),
      ).not.toThrow();
    });

    it('Refuses the user name of another player', () => {
      const taken = players[2].userName;
      if (taken.length <= DISPLAY_NAME_MAX_LENGTH) {
        expect(() => game.setProfile(players[1], { displayName: taken })).toThrowError(
          PROFILE_NAME_TAKEN_MESSAGE,
        );
      } else {
        expect(() => game.setProfile(players[1], { displayName: taken })).toThrowError(
          PROFILE_NAME_TOO_LONG_MESSAGE,
        );
      }
    });

    it('Leaves the old profile in place when a new one is refused', () => {
      game.setProfile(players[0], { displayName: 'Night Owl', colour: 2 });
      expect(() => game.setProfile(players[0], { colour: 99 })).toThrowError(
        PROFILE_COLOUR_INVALID_MESSAGE,
      );
      expect(game.state.profiles?.[players[0].id]).toEqual({ displayName: 'Night Owl', colour: 2 });
    });

    it('Removes the profile of a player who leaves the lobby', () => {
      game.setProfile(players[1], { colour: 7 });
      game.leave(players[1]);
      expect(game.state.profiles?.[players[1].id]).toBeUndefined();
    });

    it('Refuses a change once the match has started, and keeps the profiles through it', () => {
      game.setProfile(players[1], { displayName: 'Night Owl', colour: 7 });
      game.startGame(players[0]);
      expect(() => game.setProfile(players[1], { colour: 1 })).toThrowError(
        PROFILE_ONLY_IN_LOBBY_MESSAGE,
      );
      expect(game.state.profiles?.[players[1].id]).toEqual({ displayName: 'Night Owl', colour: 7 });
    });

    it('Keeps the profile of a player who leaves during the match, for the final roster', () => {
      game.setProfile(players[1], { displayName: 'Night Owl' });
      game.startGame(players[0]);
      game.leave(players[1]);
      expect(game.state.profiles?.[players[1].id]).toEqual({ displayName: 'Night Owl' });
    });
  });

  describe('SetProfile command', () => {
    let area: ImpostorArcadeArea;
    let player: Player;

    beforeEach(() => {
      area = new ImpostorArcadeArea(
        nanoid(),
        { x: 0, y: 0, width: 100, height: 100 },
        mock<TownEmitter>(),
      );
      player = createPlayerForTesting();
      area.add(player);
    });

    it('Sets the profile in the area model that every player receives', () => {
      const { gameID } = area.handleCommand({ type: 'JoinGame' }, player);
      const result = area.handleCommand(
        { type: 'SetProfile', gameID, profile: { displayName: 'Night Owl', colour: 3 } },
        player,
      );
      expect(result).toBeUndefined();
      expect(area.toModel().game?.state.profiles).toEqual({
        [player.id]: { displayName: 'Night Owl', colour: 3 },
      });
    });

    it('Refuses a command for another game', () => {
      area.handleCommand({ type: 'JoinGame' }, player);
      expect(() =>
        area.handleCommand(
          { type: 'SetProfile', gameID: nanoid(), profile: { colour: 1 } },
          player,
        ),
      ).toThrowError(GAME_ID_MISSMATCH_MESSAGE);
    });

    it('Refuses a command when there is no game', () => {
      expect(() =>
        area.handleCommand(
          { type: 'SetProfile', gameID: nanoid(), profile: { colour: 1 } },
          player,
        ),
      ).toThrow();
    });

    it('Passes on the reason when the game refuses the profile', () => {
      const { gameID } = area.handleCommand({ type: 'JoinGame' }, player);
      expect(() =>
        area.handleCommand({ type: 'SetProfile', gameID, profile: { colour: 42 } }, player),
      ).toThrowError(PROFILE_COLOUR_INVALID_MESSAGE);
    });
  });
});
