// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// What the ghost shield looks like. The ghost who casts it sees a soft bubble around the player
// they shielded for as long as it lasts; the Impostor whose kill it stops sees it shatter. Nobody
// else sees either, because only those two browsers are told about the shield.
import Phaser from 'phaser';
import { bakeTexture } from '../hud/KitStyle';

/**
 * How long a shield lasts, in milliseconds. It must equal SHIELD_DURATION_MS in
 * townService/src/town/impostor/kills/GhostShield.ts, which decides it.
 */
export const SHIELD_DURATION_MS = 2000;

/** The shield's colour: the kit's seafoam. */
const SHIELD_COLOUR = 0x7fc8b8;

/** The bubble's radius, in map pixels (the figure is about 154 map pixels tall). */
const BUBBLE_RADIUS = 96;

/** How far above a player's position (the middle of the body) the bubble's middle sits. */
const BUBBLE_RAISE = 38;

/** How many pieces the bubble breaks into. */
const SHARDS = 9;

/** A point on the ship map. */
interface MapSpot {
  x: number;
  y: number;
}

function bubbleKey(scene: Phaser.Scene): string {
  const size = BUBBLE_RADIUS * 2 + 16;
  const middle = size / 2;
  return bakeTexture(scene, 'shield-bubble', size, size, Phaser.Textures.FilterMode.LINEAR, pen => {
    pen.fillStyle(SHIELD_COLOUR, 0.16);
    pen.fillCircle(middle, middle, BUBBLE_RADIUS);
    pen.lineStyle(7, SHIELD_COLOUR, 0.95);
    pen.strokeCircle(middle, middle, BUBBLE_RADIUS);
    // A shine across the top left, so it reads as a bubble.
    pen.lineStyle(6, 0xffffff, 0.55);
    pen.beginPath();
    pen.arc(middle, middle, BUBBLE_RADIUS - 16, Math.PI * 1.1, Math.PI * 1.45);
    pen.strokePath();
  });
}

function shardKey(scene: Phaser.Scene): string {
  return bakeTexture(scene, 'shield-shard', 40, 40, Phaser.Textures.FilterMode.LINEAR, pen => {
    pen.fillStyle(SHIELD_COLOUR, 0.9);
    pen.fillTriangle(4, 36, 20, 2, 36, 30);
    pen.lineStyle(3, 0xffffff, 0.8);
    pen.strokeTriangle(4, 36, 20, 2, 36, 30);
  });
}

/**
 * Shows the bubble of a shield this player cast, following the shielded player until it runs out.
 *
 * @param scene the ship scene
 * @param where where the shielded player is now, or undefined if they cannot be found
 * @param durationMs how long the shield lasts
 */
export function showShieldBubble(
  scene: Phaser.Scene,
  where: () => MapSpot | undefined,
  durationMs: number,
): void {
  const start = where();
  if (!start) {
    return;
  }
  const bubble = scene.add
    .image(start.x, start.y - BUBBLE_RAISE, bubbleKey(scene))
    .setDepth(5)
    .setScale(0.4)
    .setAlpha(0);
  scene.tweens.add({ targets: bubble, scale: 1, alpha: 1, duration: 220, ease: 'Back.Out' });
  const follow = () => {
    const at = where();
    if (at) {
      bubble.setPosition(at.x, at.y - BUBBLE_RAISE);
    }
  };
  scene.events.on('postupdate', follow);
  scene.time.delayedCall(durationMs, () => {
    scene.tweens.add({
      targets: bubble,
      alpha: 0,
      scale: 1.15,
      duration: 260,
      onComplete: () => {
        scene.events.off('postupdate', follow);
        bubble.destroy();
      },
    });
  });
  scene.events.once('shutdown', () => scene.events.off('postupdate', follow));
}

/**
 * Shows a shield shattering around a player: what the Impostor sees when a shield stops their
 * kill. A flash, the bubble breaking into pieces that fly off, and a short "SHIELDED" word.
 *
 * @param scene the ship scene
 * @param at where the shielded player is (the middle of the body)
 * @param textResolution the text resolution, so the word stays sharp at the ship's zoom
 */
export function showShieldBreak(scene: Phaser.Scene, at: MapSpot, textResolution: number): void {
  const x = at.x;
  const y = at.y - BUBBLE_RAISE;
  const bubble = scene.add.image(x, y, bubbleKey(scene)).setDepth(5);
  scene.tweens.add({
    targets: bubble,
    scale: 1.25,
    alpha: 0,
    duration: 220,
    ease: 'Quad.Out',
    onComplete: () => bubble.destroy(),
  });
  const key = shardKey(scene);
  const ring = BUBBLE_RADIUS * 0.8;
  for (let i = 0; i < SHARDS; i += 1) {
    const angle = (i / SHARDS) * Math.PI * 2 + Math.random() * 0.4;
    const shard = scene.add
      .image(x + Math.cos(angle) * ring, y + Math.sin(angle) * ring, key)
      .setDepth(6)
      .setRotation(angle);
    scene.tweens.add({
      targets: shard,
      x: x + Math.cos(angle) * BUBBLE_RADIUS * 2.1,
      y: y + Math.sin(angle) * BUBBLE_RADIUS * 2.1 + 40,
      rotation: angle + Phaser.Math.FloatBetween(-4, 4),
      alpha: 0,
      scale: 0.5,
      duration: Phaser.Math.Between(520, 760),
      ease: 'Cubic.Out',
      onComplete: () => shard.destroy(),
    });
  }
  const word = scene.add
    .text(x, y - BUBBLE_RADIUS - 10, 'SHIELDED', {
      fontFamily: 'Bungee, "Space Grotesk", sans-serif',
      fontSize: '38px',
      color: '#7fc8b8',
      stroke: '#1b1730',
      strokeThickness: 9,
      resolution: textResolution,
    })
    .setOrigin(0.5)
    .setDepth(30);
  scene.tweens.add({
    targets: word,
    y: word.y - 60,
    alpha: { from: 1, to: 0 },
    duration: 1300,
    ease: 'Cubic.In',
    onComplete: () => word.destroy(),
  });
}
