// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Which hats and pets have a painted picture. The game draws every item itself (CosmeticArt.ts);
// a painted picture dropped into assets/ui/cosmetics/hats/<id>.png (or pets/<id>.png) and listed
// in assets/ui/cosmetics/manifest.json replaces the drawn one everywhere, with no code change.
import { CosmeticSlot, isCosmeticId } from './CosmeticsCatalogue';

/** Where the list of painted pictures is. */
export const MANIFEST_URL = '/assets/ui/cosmetics/manifest.json';

/** Where the painted pictures of a kind are, and the ids that have one. */
export interface CosmeticManifest {
  hats: ReadonlyArray<string>;
  pets: ReadonlyArray<string>;
  /** The pets with a walk loop at pets/<id>_walk.png, and how many frames it has */
  petWalks: Readonly<Record<string, number>>;
  /**
   * The pets cut into parts at pets/<id>_rig.png (the body, then each foot, side by side), and
   * how many feet each has
   */
  petRigs: Readonly<Record<string, number>>;
}

/** Each frame of a walk loop is a square of this many pixels, side by side in one strip. */
export const WALK_FRAME_PX = 320;

/** The most frames a walk loop may have. */
const MAX_WALK_FRAMES = 32;

/** The kinds of item that can have a painted picture. */
export type PaintedKind = Extract<CosmeticSlot, 'hat' | 'pet'>;

let manifest: CosmeticManifest = { hats: [], pets: [], petWalks: {}, petRigs: {} };

const listeners = new Set<() => void>();

/**
 * Takes the manifest as it was read from the file. Only ids of real items are kept, so a
 * mistake in the file never makes the game look for something that does not exist.
 *
 * @param raw the parsed file, or anything
 */
export function setManifest(raw: unknown): void {
  const read = (key: string, kind: PaintedKind): string[] => {
    const list = (raw as Record<string, unknown> | null)?.[key];
    return Array.isArray(list) ? list.filter(id => isCosmeticId(kind, id)) : [];
  };
  const walks = (raw as Record<string, unknown> | null)?.petWalks;
  const petWalks: Record<string, number> = {};
  if (walks && typeof walks === 'object' && !Array.isArray(walks)) {
    Object.entries(walks as Record<string, unknown>).forEach(([id, frames]) => {
      const whole = Number.isInteger(frames) && (frames as number) >= 2;
      if (isCosmeticId('pet', id) && whole && (frames as number) <= MAX_WALK_FRAMES) {
        petWalks[id] = frames as number;
      }
    });
  }
  const rigs = (raw as Record<string, unknown> | null)?.petRigs;
  const petRigs: Record<string, number> = {};
  if (rigs && typeof rigs === 'object' && !Array.isArray(rigs)) {
    Object.entries(rigs as Record<string, unknown>).forEach(([id, rig]) => {
      const feet = (rig as { feet?: unknown } | null)?.feet;
      if (isCosmeticId('pet', id) && Array.isArray(feet) && feet.length >= 1 && feet.length <= 8) {
        petRigs[id] = feet.length;
      }
    });
  }
  manifest = { hats: read('hats', 'hat'), pets: read('pets', 'pet'), petWalks, petRigs };
  listeners.forEach(listener => listener());
}

/**
 * @param kind a hat or a pet
 * @param id the item's id
 * @returns the painted picture's address, or undefined if the item has none
 */
export function paintedArtUrl(kind: PaintedKind, id: string): string | undefined {
  const list = kind === 'hat' ? manifest.hats : manifest.pets;
  return list.includes(id) ? `/assets/ui/cosmetics/${kind}s/${id}.png` : undefined;
}

/**
 * @param id a pet's id
 * @returns the address of the pet's walk loop and its number of frames, or undefined for none
 */
export function petWalkOf(id: string): { url: string; frames: number } | undefined {
  const frames = manifest.petWalks[id];
  return frames ? { url: `/assets/ui/cosmetics/pets/${id}_walk.png`, frames } : undefined;
}

/**
 * @param id a pet's id
 * @returns the address of the pet's parts and how many feet it has, or undefined for none
 */
export function petRigOf(id: string): { url: string; feet: number } | undefined {
  const feet = manifest.petRigs[id];
  return feet ? { url: `/assets/ui/cosmetics/pets/${id}_rig.png`, feet } : undefined;
}

/**
 * Calls a function whenever the manifest is read.
 *
 * @param listener what to call
 * @returns a function that stops the calls
 */
export function onManifest(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Reads the manifest file once (the browser calls this when the wardrobe opens). */
export async function loadManifest(): Promise<void> {
  try {
    const response = await fetch(MANIFEST_URL);
    if (response.ok) {
      setManifest(await response.json());
    }
  } catch {
    // no manifest: every item is drawn by the game
  }
}
