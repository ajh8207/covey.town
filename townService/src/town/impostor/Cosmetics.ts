// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The cosmetics a player may choose for their crewmate (hats, pets, visors, skins and name
// plates). They are only for show: none of them changes how the game plays. The server keeps a
// list of every id it accepts, because nothing a browser sends is trusted. The frontend keeps
// the same lists in classes/impostor/cosmetics/CosmeticsCatalogue.ts, which cannot be imported
// from here; Cosmetics.test.ts there and here check the lists against each other's literal ids.

/** The five things a player can wear or use. */
export type CosmeticSlot = 'hat' | 'pet' | 'visor' | 'skin' | 'nameplate';

/** Hats worn on top of the helmet. */
export const HAT_IDS: ReadonlyArray<string> = [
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
];

/** Small pets that follow the player. */
export const PET_IDS: ReadonlyArray<string> = [
  'ghostling',
  'bat',
  'blackcat',
  'pumpkinpal',
  'skullpup',
  'spider',
];

/** Visor colours (the default amber visor is "no choice"). */
export const VISOR_IDS: ReadonlyArray<string> = [
  'cyan',
  'magenta',
  'lime',
  'crimson',
  'ice',
  'shadow',
  'gold',
  'violet',
];

/** Suit patterns laid over the suit colour (a plain suit is "no choice"). */
export const SKIN_IDS: ReadonlyArray<string> = [
  'stripes',
  'spots',
  'camo',
  'checker',
  'hazard',
  'gradient',
  'stars',
  'bones',
];

/** Styles of the plate behind a player's name in meetings. */
export const NAMEPLATE_IDS: ReadonlyArray<string> = [
  'bone',
  'neon',
  'slime',
  'blood',
  'gold',
  'frost',
];

/** Every slot's accepted ids. */
export const cosmeticIds: Readonly<Record<CosmeticSlot, ReadonlyArray<string>>> = {
  hat: HAT_IDS,
  pet: PET_IDS,
  visor: VISOR_IDS,
  skin: SKIN_IDS,
  nameplate: NAMEPLATE_IDS,
};

/** The slots, in the order they are checked and shown. */
export const COSMETIC_SLOTS: ReadonlyArray<CosmeticSlot> = [
  'hat',
  'pet',
  'visor',
  'skin',
  'nameplate',
];

/**
 * @param slot which kind of cosmetic
 * @param id what a browser sent
 * @returns true if the id is a real item of that slot
 */
export function isCosmeticId(slot: CosmeticSlot, id: unknown): id is string {
  return typeof id === 'string' && cosmeticIds[slot].includes(id);
}
