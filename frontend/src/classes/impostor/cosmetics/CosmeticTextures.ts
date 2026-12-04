// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Turns the cosmetic pictures into Phaser textures: the hats and pets (drawn by the game, or
// painted pictures from the manifest), the visor mask, the suit patterns, and where a hat goes on
// every frame of the crewmate. Everything is made once and kept, the first time it is needed.
import Phaser from 'phaser';
import { HAT_SIZE, hatWrap, itemCanvas } from './CosmeticArt';
import {
  FrameRect,
  headSpotsFromImage,
  skinAtlasCanvas,
  splitHatCanvas,
  visorMaskCanvas,
} from './CosmeticCanvas';
import {
  MANIFEST_URL,
  PaintedKind,
  WALK_FRAME_PX,
  paintedArtUrl,
  petRigOf,
  petWalkOf,
  setManifest,
} from './CosmeticManifest';
import { HeadSpot } from './HeadAnchors';
import { catalogue } from './CosmeticsCatalogue';

/** The key the manifest is loaded under. */
const MANIFEST_KEY = 'cosmetics-manifest';

/**
 * @param kind a hat or a pet
 * @param id an item id
 * @returns the key of the item's texture
 */
export function itemTextureKey(kind: PaintedKind, id: string): string {
  return `cosmetic-${kind}-${id}`;
}

/**
 * @param id a pet's id
 * @returns the key of the pet's walk loop texture
 */
export function walkTextureKey(id: string): string {
  return `cosmetic-petwalk-${id}`;
}

/**
 * A pet's walk loop, if it has one and it has loaded.
 *
 * @param scene the scene
 * @param id the pet's id
 * @returns the texture key and the number of frames, or undefined
 */
export function petWalkTexture(
  scene: Phaser.Scene,
  id: string,
): { key: string; frames: number } | undefined {
  const walk = petWalkOf(id);
  const key = walkTextureKey(id);
  if (!walk || !scene.textures.exists(key)) {
    return undefined;
  }
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
  return { key, frames: walk.frames };
}

/**
 * @param id a pet's id
 * @returns the key of the pet's parts texture
 */
export function rigTextureKey(id: string): string {
  return `cosmetic-petrig-${id}`;
}

/**
 * A pet's parts (frame 0 the body, then one frame per foot), if it has them and they loaded.
 *
 * @param scene the scene
 * @param id the pet's id
 * @returns the texture key and the number of feet, or undefined
 */
export function petRigTexture(
  scene: Phaser.Scene,
  id: string,
): { key: string; feet: number } | undefined {
  const rig = petRigOf(id);
  const key = rigTextureKey(id);
  if (!rig || !scene.textures.exists(key)) {
    return undefined;
  }
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
  return { key, feet: rig.feet };
}

/**
 * Queues the manifest and the painted pictures it lists. Call while the scene preloads. A hat or
 * pet with no painted picture is drawn by the game when it is first needed.
 *
 * @param scene the scene that is preloading
 */
export function preloadCosmeticArt(scene: Phaser.Scene): void {
  scene.load.json(MANIFEST_KEY, MANIFEST_URL);
  scene.load.once(`filecomplete-json-${MANIFEST_KEY}`, () => {
    setManifest(scene.cache.json.get(MANIFEST_KEY));
    (['hat', 'pet'] as const).forEach(kind =>
      catalogue[kind].forEach(item => {
        const url = paintedArtUrl(kind, item.id);
        if (url) {
          scene.load.image(itemTextureKey(kind, item.id), url);
        }
      }),
    );
    catalogue.pet.forEach(item => {
      const rig = petRigOf(item.id);
      if (rig) {
        scene.load.spritesheet(rigTextureKey(item.id), rig.url, {
          frameWidth: WALK_FRAME_PX,
          frameHeight: WALK_FRAME_PX,
        });
      }
      const walk = petWalkOf(item.id);
      if (walk) {
        scene.load.spritesheet(walkTextureKey(item.id), walk.url, {
          frameWidth: WALK_FRAME_PX,
          frameHeight: WALK_FRAME_PX,
        });
      }
    });
  });
}

/**
 * The texture of a hat or a pet, made if it does not exist yet.
 *
 * @param scene the scene
 * @param kind a hat or a pet
 * @param id the item's id
 * @returns the texture's key, or undefined if the item cannot be drawn
 */
export function ensureItemTexture(
  scene: Phaser.Scene,
  kind: PaintedKind,
  id: string,
): string | undefined {
  const key = itemTextureKey(kind, id);
  if (scene.textures.exists(key)) {
    return key;
  }
  const canvas = itemCanvas(kind, id);
  if (!canvas) {
    return undefined;
  }
  scene.textures.addCanvas(key, canvas)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

/** The frames of an atlas texture, as boxes in its picture. */
function framesOf(texture: Phaser.Textures.Texture): FrameRect[] {
  return texture
    .getFrameNames()
    .map(name => {
      const frame = texture.get(name);
      return { name, x: frame.cutX, y: frame.cutY, w: frame.cutWidth, h: frame.cutHeight };
    })
    .filter(frame => frame.w > 0 && frame.h > 0);
}

/** Adds the frames of an atlas to a canvas texture made from a picture laid out like it. */
function addFrames(texture: Phaser.Textures.Texture, frames: ReadonlyArray<FrameRect>): void {
  frames.forEach(frame => texture.add(frame.name, 0, frame.x, frame.y, frame.w, frame.h));
}

/** Where a hat goes on each frame of an atlas, by atlas key. */
const headSpotCache = new WeakMap<Phaser.Textures.Texture, Map<string, HeadSpot>>();

/**
 * Where a hat goes on every frame of a crewmate atlas, measured once from the picture.
 *
 * @param scene the scene
 * @param atlasKey the full crewmate atlas, or the ghost atlas
 * @returns the head in each frame, by frame name
 */
export function headSpotsOf(scene: Phaser.Scene, atlasKey: string): ReadonlyMap<string, HeadSpot> {
  const texture = scene.textures.get(atlasKey);
  const known = headSpotCache.get(texture);
  if (known) {
    return known;
  }
  const image = texture.getSourceImage() as HTMLImageElement;
  const spots = headSpotsFromImage(image, image.width, image.height, framesOf(texture));
  headSpotCache.set(texture, spots);
  return spots;
}

/**
 * The suit mask atlas with a pattern laid over it, made if it does not exist yet. Used in place of
 * the plain suit atlas; it has the same frames.
 *
 * @param scene the scene
 * @param suitKey the plain suit mask atlas
 * @param skinId the pattern
 * @returns the key of the patterned atlas, or undefined if it cannot be made
 */
export function ensureSkinTexture(
  scene: Phaser.Scene,
  suitKey: string,
  skinId: string,
): string | undefined {
  const key = `${suitKey}-skin-${skinId}`;
  if (scene.textures.exists(key)) {
    return key;
  }
  const suit = scene.textures.get(suitKey);
  const image = suit.getSourceImage() as HTMLImageElement;
  const frames = framesOf(suit);
  const canvas = skinAtlasCanvas(image, image.width, image.height, frames, skinId);
  if (!canvas) {
    return undefined;
  }
  const made = scene.textures.addCanvas(key, canvas);
  if (!made) {
    return undefined;
  }
  made.setFilter(Phaser.Textures.FilterMode.LINEAR);
  addFrames(made, frames);
  return key;
}

/**
 * The visor glass of a crewmate atlas as a white mask with the glass's own softness, made if it
 * does not exist yet. A sprite of it, tinted, recolours the visor.
 *
 * @param scene the scene
 * @param atlasKey the full crewmate atlas, or the ghost atlas
 * @returns the key of the mask atlas, or undefined if it cannot be made
 */
export function ensureVisorMask(scene: Phaser.Scene, atlasKey: string): string | undefined {
  const key = `${atlasKey}-visor-mask`;
  if (scene.textures.exists(key)) {
    return key;
  }
  const base = scene.textures.get(atlasKey);
  const image = base.getSourceImage() as HTMLImageElement;
  const frames = framesOf(base);
  const canvas = visorMaskCanvas(image, image.width, image.height, frames);
  if (!canvas) {
    return undefined;
  }
  const made = scene.textures.addCanvas(key, canvas);
  if (!made) {
    return undefined;
  }
  made.setFilter(Phaser.Textures.FilterMode.LINEAR);
  addFrames(made, frames);
  return key;
}

/** The textures a hat is drawn with: one in front of the helmet, and maybe one behind it. */
export interface HatTextures {
  front: string;
  back?: string;
}

/**
 * The textures of a hat, made the first time: a hat that wraps around the head is split into
 * the part behind the helmet and the part in front (see hatWrap).
 *
 * @param scene the scene
 * @param id the hat's id
 * @returns the texture keys, or undefined if the hat cannot be drawn
 */
export function ensureHatTextures(scene: Phaser.Scene, id: string): HatTextures | undefined {
  const whole = ensureItemTexture(scene, 'hat', id);
  const wrap = hatWrap[id];
  if (!whole || !wrap) {
    return whole ? { front: whole } : undefined;
  }
  const frontKey = `${whole}-front`;
  const backKey = `${whole}-back`;
  if (!scene.textures.exists(frontKey)) {
    const image = scene.textures.get(whole).getSourceImage() as HTMLImageElement;
    const layers = splitHatCanvas(image, image.width || HAT_SIZE, wrap);
    if (!layers) {
      return { front: whole };
    }
    scene.textures.addCanvas(frontKey, layers.front)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    scene.textures.addCanvas(backKey, layers.back)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }
  return { front: frontKey, back: backKey };
}
