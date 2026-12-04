// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The pictures the lobby and the meeting screens show: a hat or a pet (the painted picture if the
// manifest lists one, otherwise the one the game draws), the pattern of a suit, and the visor of a
// painted portrait. Each is made once and kept.
import { hatWrap, itemCanvas } from './CosmeticArt';
import { makeCanvas, splitHatCanvas, visorMaskCanvas } from './CosmeticCanvas';
import { PaintedKind, paintedArtUrl } from './CosmeticManifest';
import { drawSkin } from './CosmeticArt';
import { portraitHeads, PortraitPose } from './PortraitFit';

const drawn = new Map<string, string>();

/**
 * The address of the picture of a hat or a pet: the painted one if there is one, otherwise a
 * picture of the one the game draws.
 *
 * @param kind a hat or a pet
 * @param id the item's id
 * @returns an address for an image, or undefined if there is no such item (or no canvas)
 */
export function itemImageUrl(kind: PaintedKind, id: string): string | undefined {
  const painted = paintedArtUrl(kind, id);
  if (painted) {
    return painted;
  }
  const key = `${kind}:${id}`;
  const known = drawn.get(key);
  if (known) {
    return known;
  }
  const url = itemCanvas(kind, id)?.toDataURL('image/png');
  if (url) {
    drawn.set(key, url);
  }
  return url;
}

/**
 * A suit pattern as a picture of a given size: white with the pattern's dark marks, to be
 * multiplied over the suit.
 *
 * @param id the skin's id
 * @param width the picture's width, in pixels
 * @param height the picture's height, in pixels
 * @returns an address for an image, or undefined if there is no such pattern (or no canvas)
 */
export function skinImageUrl(id: string, width: number, height: number): string | undefined {
  const key = `skin:${id}:${width}x${height}`;
  const known = drawn.get(key);
  if (known) {
    return known;
  }
  const made = makeCanvas(width, height);
  if (!made) {
    return undefined;
  }
  made.pen.fillStyle = '#ffffff';
  made.pen.fillRect(0, 0, width, height);
  if (!drawSkin(made.pen, id, width, height)) {
    return undefined;
  }
  const url = made.canvas.toDataURL('image/png');
  drawn.set(key, url);
  return url;
}

/** What a portrait's visor mask is made from: the painting of a pose, once it has loaded. */
const visorMasks = new Map<PortraitPose, string>();

/**
 * The visor of a painted portrait as a white mask, for tinting it. It is made from the painting
 * the first time and kept.
 *
 * @param pose which painting
 * @param artUrl the address of the painting
 * @returns the mask as an image address, or undefined if it cannot be made
 */
export async function portraitVisorMaskUrl(
  pose: PortraitPose,
  artUrl: string,
): Promise<string | undefined> {
  const known = visorMasks.get(pose);
  if (known) {
    return known;
  }
  if (typeof Image === 'undefined') {
    return undefined;
  }
  try {
    const image = new Image();
    image.src = artUrl;
    await image.decode();
    const frame = { name: pose, x: 0, y: 0, w: image.naturalWidth, h: image.naturalHeight };
    const canvas = visorMaskCanvas(
      image,
      image.naturalWidth,
      image.naturalHeight,
      [frame],
      portraitHeads[pose].visorRegion,
    );
    const url = canvas?.toDataURL('image/png');
    if (url) {
      visorMasks.set(pose, url);
    }
    return url;
  } catch {
    return undefined;
  }
}

/** A hat split for a portrait: the picture in front of the head, and maybe one behind it. */
export interface HatLayerUrls {
  front: string;
  back?: string;
}

const hatLayers = new Map<string, HatLayerUrls>();

/**
 * The pictures a hat is drawn with on a portrait: split into the part behind the head and the
 * part in front for a hat that wraps around it, otherwise the whole picture in front.
 *
 * @param id the hat's id
 * @returns the pictures' addresses, or undefined if there is no such hat
 */
export async function hatLayerUrls(id: string): Promise<HatLayerUrls | undefined> {
  const known = hatLayers.get(id);
  if (known) {
    return known;
  }
  const whole = itemImageUrl('hat', id);
  const wrap = hatWrap[id];
  if (!whole || !wrap || typeof Image === 'undefined') {
    return whole ? { front: whole } : undefined;
  }
  try {
    const image = new Image();
    image.src = whole;
    await image.decode();
    const layers = splitHatCanvas(image, image.naturalWidth, wrap);
    const made = layers
      ? { front: layers.front.toDataURL('image/png'), back: layers.back.toDataURL('image/png') }
      : { front: whole };
    hatLayers.set(id, made);
    return made;
  } catch {
    return { front: whole };
  }
}
