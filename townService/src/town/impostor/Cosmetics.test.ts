// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { createPlayerForTesting } from '../../TestUtils';
import Player from '../../lib/Player';
import ImpostorGame from '../games/ImpostorGame';
import FakeClock from './FakeClock';
import {
  cosmeticIds,
  COSMETIC_SLOTS,
  HAT_IDS,
  NAMEPLATE_IDS,
  PET_IDS,
  SKIN_IDS,
  VISOR_IDS,
  isCosmeticId,
} from './Cosmetics';
import { PROFILE_COSMETIC_INVALID_MESSAGE, checkedProfile } from './PlayerProfile';
import SessionHost from './SessionHost';

describe('Cosmetics (server)', () => {
  it('lists the same items as the browser (keep the two lists equal)', () => {
    expect(HAT_IDS).toEqual([
      'witch',
      'pumpkin',
      'crown',
      'beanie',
      'catears',
      'halo',
      'chef',
      'cowboy',
      'tophat',
      'headphones',
      'sprout',
      'party',
    ]);
    expect(PET_IDS).toEqual(['ghostling', 'bat', 'blackcat', 'pumpkinpal', 'skullpup', 'spider']);
    expect(VISOR_IDS).toEqual([
      'cyan',
      'magenta',
      'lime',
      'crimson',
      'ice',
      'shadow',
      'gold',
      'violet',
    ]);
    expect(SKIN_IDS).toEqual([
      'stripes',
      'spots',
      'camo',
      'checker',
      'hazard',
      'gradient',
      'stars',
      'bones',
    ]);
    expect(NAMEPLATE_IDS).toEqual(['bone', 'neon', 'slime', 'blood', 'gold', 'frost']);
  });

  it('has no repeated id inside a slot, and lists every slot', () => {
    COSMETIC_SLOTS.forEach(slot => {
      expect(new Set(cosmeticIds[slot]).size).toBe(cosmeticIds[slot].length);
    });
    expect(Object.keys(cosmeticIds).sort()).toEqual([...COSMETIC_SLOTS].sort());
  });

  describe('isCosmeticId', () => {
    it('accepts a real item of that slot only', () => {
      expect(isCosmeticId('hat', 'witch')).toBe(true);
      expect(isCosmeticId('pet', 'witch')).toBe(false);
      expect(isCosmeticId('hat', 'nope')).toBe(false);
    });

    it('refuses what is not a string', () => {
      [undefined, null, 3, {}, ['witch']].forEach(value =>
        expect(isCosmeticId('hat', value)).toBe(false),
      );
    });
  });

  describe('checkedProfile with cosmetics', () => {
    it('keeps every valid choice', () => {
      const full = {
        displayName: 'Owl',
        colour: 3,
        hat: 'crown',
        pet: 'bat',
        visor: 'cyan',
        skin: 'camo',
        nameplate: 'gold',
      };
      expect(checkedProfile(full, [])).toEqual(full);
    });

    it('keeps a profile with only a cosmetic', () => {
      expect(checkedProfile({ hat: 'party' }, [])).toEqual({ hat: 'party' });
    });

    it.each(COSMETIC_SLOTS)('refuses a %s that is not on the list', slot => {
      expect(() => checkedProfile({ [slot]: 'made-up' }, [])).toThrowError(
        PROFILE_COSMETIC_INVALID_MESSAGE,
      );
      expect(() => checkedProfile({ [slot]: 7 }, [])).toThrowError(
        PROFILE_COSMETIC_INVALID_MESSAGE,
      );
      expect(() => checkedProfile({ [slot]: 'x'.repeat(5000) }, [])).toThrowError(
        PROFILE_COSMETIC_INVALID_MESSAGE,
      );
    });

    it('drops anything else that was sent along', () => {
      expect(checkedProfile({ hat: 'witch', role: 'Impostor', secret: 1 }, [])).toEqual({
        hat: 'witch',
      });
    });
  });

  describe('ImpostorGame.setProfile with cosmetics', () => {
    let game: ImpostorGame;
    let players: Player[];

    beforeEach(() => {
      const host: SessionHost = {
        setVisibilityPolicy() {},
        resyncPositions() {},
        forceMove() {},
        sendPrivateState() {},
        sendTaskEffect() {},
        sendVentEffect() {},
        estimatedLocationOf: () => undefined,
        isInMatch: () => false,
        setPlayersInMatch() {},
        setPlayersAboard() {},
        setMeetingActive() {},
      };
      game = new ImpostorGame(host, new FakeClock(1_000_000));
      players = Array.from({ length: 2 }, () => createPlayerForTesting());
      players.forEach(p => game.join(p));
    });

    it('puts the choices in the public state for everyone to see', () => {
      game.setProfile(players[0], { colour: 2, hat: 'witch', pet: 'bat' });
      expect(game.state.profiles?.[players[0].id]).toEqual({
        colour: 2,
        hat: 'witch',
        pet: 'bat',
      });
    });

    it('refuses an invalid cosmetic and keeps the old profile', () => {
      game.setProfile(players[0], { hat: 'witch' });
      expect(() => game.setProfile(players[0], { hat: 'made-up' })).toThrowError(
        PROFILE_COSMETIC_INVALID_MESSAGE,
      );
      expect(game.state.profiles?.[players[0].id]).toEqual({ hat: 'witch' });
    });

    it('lets a player change a hat back to none by sending a profile without it', () => {
      game.setProfile(players[0], { hat: 'witch', colour: 1 });
      game.setProfile(players[0], { colour: 1 });
      expect(game.state.profiles?.[players[0].id]).toEqual({ colour: 1 });
    });
  });
});
