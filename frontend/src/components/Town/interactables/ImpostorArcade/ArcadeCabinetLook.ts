// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.

/** Texture key the town scene loads the cabinet strip under. */
export const ARCADE_CABINET_TEXTURE = 'arcadeCabinet';

/** Key of the shared idle animation. */
export const ARCADE_CABINET_ANIMATION = 'arcadeCabinetIdle';

/** Path of the cabinet strip, relative to the site root. */
export const ARCADE_CABINET_PATH = '/assets/ui/arcade/graveyard-shift-cabinet.png';

/** Width of one frame in the strip, in pixels. */
export const ARCADE_FRAME_WIDTH = 64;

/** Height of one frame in the strip, in pixels. */
export const ARCADE_FRAME_HEIGHT = 104;

/** Number of idle frames in the strip. */
export const ARCADE_FRAME_COUNT = 4;

/** Idle loop speed: about 160 ms per frame. */
export const ARCADE_FRAME_RATE = 1000 / 160;

/** Frame pixel that must sit on the arcade object's centre. */
export const arcadeAnchorPixel = { x: 32, y: 72 };

/** Sprite origin (0 to 1) that puts the anchor pixel on the sprite position. */
export const arcadeOrigin = {
  x: arcadeAnchorPixel.x / ARCADE_FRAME_WIDTH,
  y: arcadeAnchorPixel.y / ARCADE_FRAME_HEIGHT,
};

/** Depth of the player sprite in the town scene. */
export const PLAYER_DEPTH = 6;

/** Cabinet depth while the player stands in front of it: above the floor and world layer. */
export const ARCADE_DEPTH_BEHIND_PLAYER = 5.5;

/** Cabinet depth while the player stands behind it: it hides the player. */
export const ARCADE_DEPTH_IN_FRONT_OF_PLAYER = 6.5;

/** Pixels below the object's centre where the cabinet's base (its sort line) is drawn. */
export const ARCADE_BASE_OFFSET = 14;

/**
 * Picks the frame an animation starts on, so two cabinets are not in lock-step.
 *
 * @param name The arcade object's name from the map.
 * @returns A frame index from 0 to ARCADE_FRAME_COUNT - 1, the same for the same name.
 */
export function startFrame(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % 1000003;
  }
  return hash % ARCADE_FRAME_COUNT;
}

/**
 * Chooses the cabinet depth so a tall sprite sorts like a piece of furniture: a player whose
 * feet are below the cabinet's base is drawn over it, a player behind it is hidden by it.
 *
 * @param playerY World y of the player sprite.
 * @param cabinetY World y of the arcade object's centre.
 * @returns The depth to give the cabinet sprite.
 */
export function cabinetDepth(playerY: number, cabinetY: number): number {
  return playerY > cabinetY + ARCADE_BASE_OFFSET
    ? ARCADE_DEPTH_BEHIND_PLAYER
    : ARCADE_DEPTH_IN_FRONT_OF_PLAYER;
}

/** An axis-aligned rectangle in world pixels: top-left corner plus size. */
export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Solid box of a cabinet, relative to its anchor pixel: the whole drawn cabinet, beacon on top
 * included, but not the floor glow. The art's solid body is pixel columns 7 to 56 and rows 0 to
 * 98 of the frame; the anchor is pixel (32, 72). The box is 48 px wide (24 each side) and ends
 * 24 px below the anchor, so a player standing against the front or a side still overlaps the
 * 64 x 64 interaction zone by 8 px (zone edge at 32 minus box edge at 24). Above the top the
 * player cannot reach the zone: nobody can walk behind the cabinet or onto it.
 */
export const arcadeFootprint = { left: -24, top: -72, width: 48, height: 96 };

/** The interaction zone is the arcade object's 64 x 64 map rectangle, centred on the anchor. */
export const ARCADE_ZONE_SIZE = 64;

/**
 * The local player's physics body, relative to the sprite position (the sprite is 32 x 64 with
 * its origin in the middle, and the scene calls setSize(30, 40) and setOffset(0, 24)).
 */
export const playerBodyOffset = { left: -16, top: -8, width: 30, height: 40 };

/**
 * Where the solid box (the cabinet footprint) is in the world.
 *
 * @param anchorX World x of the arcade object's centre (the sprite's anchor pixel).
 * @param anchorY World y of the arcade object's centre.
 * @returns The footprint rectangle that blocks the player.
 */
export function cabinetFootprint(anchorX: number, anchorY: number): PixelRect {
  return {
    x: anchorX + arcadeFootprint.left,
    y: anchorY + arcadeFootprint.top,
    width: arcadeFootprint.width,
    height: arcadeFootprint.height,
  };
}

/**
 * Where the interaction zone (the box the player's body must overlap for Space to work) is.
 *
 * @param anchorX World x of the arcade object's centre.
 * @param anchorY World y of the arcade object's centre.
 * @returns The 64 x 64 zone rectangle.
 */
export function interactionZone(anchorX: number, anchorY: number): PixelRect {
  return {
    x: anchorX - ARCADE_ZONE_SIZE / 2,
    y: anchorY - ARCADE_ZONE_SIZE / 2,
    width: ARCADE_ZONE_SIZE,
    height: ARCADE_ZONE_SIZE,
  };
}

/**
 * Where the local player's physics body is for a given sprite position.
 *
 * @param spriteX World x of the player sprite.
 * @param spriteY World y of the player sprite.
 * @returns The body rectangle Arcade physics uses for overlaps and collisions.
 */
export function playerBody(spriteX: number, spriteY: number): PixelRect {
  return {
    x: spriteX + playerBodyOffset.left,
    y: spriteY + playerBodyOffset.top,
    width: playerBodyOffset.width,
    height: playerBodyOffset.height,
  };
}

/**
 * Whether two rectangles share some area. Rectangles that only touch along an edge do not count,
 * which is how Arcade physics decides an overlap.
 *
 * @param a The first rectangle.
 * @param b The second rectangle.
 * @returns True if the rectangles overlap.
 */
export function rectsOverlap(a: PixelRect, b: PixelRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
