// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Everything a player can choose for their crewmate: hats, pets, visors, suit patterns ("skins")
// and name plates. They are only for show and change nothing in the game. The server keeps the
// list of the ids it accepts (townService/src/town/impostor/Cosmetics.ts); Cosmetics.test.ts
// here and there check the two lists against the same literal ids.
import { ImpostorPlayerProfile } from '../../../types/CoveyTownSocket';

/** The five things a player can wear or use. */
export type CosmeticSlot = 'hat' | 'pet' | 'visor' | 'skin' | 'nameplate';

/** One item a player can choose. */
export interface CosmeticItem {
  /** The id sent to the server and kept in the profile */
  readonly id: string;
  /** The name shown in the wardrobe */
  readonly name: string;
}

/** A visor colour: the colour laid over the visor glass. */
export interface VisorItem extends CosmeticItem {
  /** The colour, as 0xRRGGBB */
  readonly colour: number;
}

/** Hats worn on top of the helmet. */
export const HATS: ReadonlyArray<CosmeticItem> = [
  { id: 'witch', name: 'Witch hat' },
  { id: 'pumpkin', name: 'Pumpkin' },
  { id: 'crown', name: 'Crown' },
  { id: 'beanie', name: 'Beanie' },
  { id: 'catears', name: 'Cat ears' },
  { id: 'halo', name: 'Halo' },
  { id: 'chef', name: 'Chef hat' },
  { id: 'cowboy', name: 'Cowboy hat' },
  { id: 'tophat', name: 'Top hat' },
  { id: 'headphones', name: 'Headphones' },
  { id: 'sprout', name: 'Sprout' },
  { id: 'party', name: 'Party hat' },
];

/** Small pets that follow the player around the ship. */
export const PETS: ReadonlyArray<CosmeticItem> = [
  { id: 'ghostling', name: 'Ghostling' },
  { id: 'bat', name: 'Bat' },
  { id: 'blackcat', name: 'Black cat' },
  { id: 'pumpkinpal', name: 'Pumpkin pal' },
  { id: 'skullpup', name: 'Skull pup' },
  { id: 'spider', name: 'Spider' },
];

/** Visor colours (the default amber visor is "no choice"). */
export const VISORS: ReadonlyArray<VisorItem> = [
  { id: 'cyan', name: 'Cyan', colour: 0x38d6ff },
  { id: 'magenta', name: 'Magenta', colour: 0xff4fd8 },
  { id: 'lime', name: 'Lime', colour: 0x7dff4a },
  { id: 'crimson', name: 'Crimson', colour: 0xff3b3b },
  { id: 'ice', name: 'Ice', colour: 0xcfeaff },
  { id: 'shadow', name: 'Shadow', colour: 0x232a38 },
  { id: 'gold', name: 'Gold', colour: 0xffd23f },
  { id: 'violet', name: 'Violet', colour: 0x9b6bff },
];

/** Suit patterns laid over the suit colour (a plain suit is "no choice"). */
export const SKINS: ReadonlyArray<CosmeticItem> = [
  { id: 'stripes', name: 'Stripes' },
  { id: 'spots', name: 'Spots' },
  { id: 'camo', name: 'Camo' },
  { id: 'checker', name: 'Checker' },
  { id: 'hazard', name: 'Hazard' },
  { id: 'gradient', name: 'Fade' },
  { id: 'stars', name: 'Stars' },
  { id: 'bones', name: 'Bones' },
];

/** Styles of the plate behind a player's name in meetings. */
export const NAMEPLATES: ReadonlyArray<CosmeticItem> = [
  { id: 'bone', name: 'Bone' },
  { id: 'neon', name: 'Neon' },
  { id: 'slime', name: 'Slime' },
  { id: 'blood', name: 'Blood' },
  { id: 'gold', name: 'Gold' },
  { id: 'frost', name: 'Frost' },
];

/** Every slot's items. */
export const catalogue: Readonly<Record<CosmeticSlot, ReadonlyArray<CosmeticItem>>> = {
  hat: HATS,
  pet: PETS,
  visor: VISORS,
  skin: SKINS,
  nameplate: NAMEPLATES,
};

/** The slots, in the order the wardrobe shows them. */
export const COSMETIC_SLOTS: ReadonlyArray<CosmeticSlot> = [
  'hat',
  'pet',
  'visor',
  'skin',
  'nameplate',
];

/** What the wardrobe calls each slot. */
export const slotTitles: Readonly<Record<CosmeticSlot, string>> = {
  hat: 'Hats',
  pet: 'Pets',
  visor: 'Visors',
  skin: 'Skins',
  nameplate: 'Name plates',
};

/** What a crewmate wears and carries, as the ship draws it. Every part is optional. */
export interface CosmeticLook {
  hat?: string;
  pet?: string;
  visor?: string;
  skin?: string;
}

/**
 * @param slot which kind of cosmetic
 * @param id an id from a profile
 * @returns true if the id is a real item of that slot
 */
export function isCosmeticId(slot: CosmeticSlot, id: unknown): id is string {
  return typeof id === 'string' && catalogue[slot].some(item => item.id === id);
}

/**
 * @param slot which kind of cosmetic
 * @param id an item id
 * @returns the item, or undefined if there is no such item
 */
export function itemOf(slot: CosmeticSlot, id: string | undefined): CosmeticItem | undefined {
  return catalogue[slot].find(item => item.id === id);
}

/**
 * What to draw on a crewmate from their profile. An id that is not a real item (a profile from
 * somewhere unexpected) is left out, so the figure never tries to draw something missing.
 *
 * @param profile a player's profile
 * @returns the hat, pet, visor and skin to draw
 */
export function lookOf(profile: ImpostorPlayerProfile | undefined): CosmeticLook {
  const look: CosmeticLook = {};
  if (isCosmeticId('hat', profile?.hat)) look.hat = profile?.hat;
  if (isCosmeticId('pet', profile?.pet)) look.pet = profile?.pet;
  if (isCosmeticId('visor', profile?.visor)) look.visor = profile?.visor;
  if (isCosmeticId('skin', profile?.skin)) look.skin = profile?.skin;
  return look;
}

/**
 * @param a one look
 * @param b another
 * @returns true if both show the same hat, pet, visor and skin
 */
export function sameLook(a: CosmeticLook, b: CosmeticLook): boolean {
  return a.hat === b.hat && a.pet === b.pet && a.visor === b.visor && a.skin === b.skin;
}

/**
 * @param id a visor id, or undefined for the default amber visor
 * @returns the colour to lay over the visor, or undefined for the default
 */
export function visorColour(id: string | undefined): number | undefined {
  return VISORS.find(item => item.id === id)?.colour;
}
