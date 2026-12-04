// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The pixel work behind the visors, the suit patterns and the head positions, on plain canvases
// (no Phaser), so the same code can be tested and looked at outside the game. The game turns the
// canvases made here into textures (CosmeticTextures.ts).
import { HAT_SIZE, HatWrap, drawSkin } from './CosmeticArt';
import { HeadSpot, measureHead } from './HeadAnchors';

/** One frame of an atlas: its name and its box in the atlas picture. */
export interface FrameRect {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Makes a canvas and its pen, or nothing where there is no canvas (a test without one).
 *
 * @param width the canvas's width
 * @param height the canvas's height
 * @returns the canvas and its pen, or undefined
 */
export function makeCanvas(
  width: number,
  height: number,
): { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D } | undefined {
  if (typeof document === 'undefined') {
    return undefined;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  return pen ? { canvas, pen } : undefined;
}

/** The visor is looked for only in the top of a frame, so the chest stripe is left alone. */
export const VISOR_REGION_SHARE = 0.5;

/** The hue range of the amber visor glass, in degrees. */
const visorHue = { from: 16, to: 54 } as const;

/**
 * How much of a pixel is visor glass: 0 for ink, suit and helmet, up to 1 for the amber glass.
 * The tint laid over the visor is as strong as this, so the edge of the glass fades out the way
 * it was painted and the dark outline around it is never touched.
 *
 * @param red 0 to 255
 * @param green 0 to 255
 * @param blue 0 to 255
 * @param alpha 0 to 255
 * @returns from 0 to 1
 */
export function visorAmount(red: number, green: number, blue: number, alpha: number): number {
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const value = max / 255;
  const saturation = max === 0 ? 0 : (max - min) / max;
  // The glow around the glass is the same amber, darker; it is included, fading with its brightness
  if (alpha === 0 || saturation < 0.25 || value < 0.22) {
    return 0;
  }
  const delta = max - min;
  let hue: number;
  if (max === red) {
    hue = (60 * (green - blue)) / delta;
  } else if (max === green) {
    hue = 60 * (2 + (blue - red) / delta);
  } else {
    hue = 60 * (4 + (red - green) / delta);
  }
  hue = (hue + 360) % 360;
  if (hue < visorHue.from || hue > visorHue.to) {
    return 0;
  }
  const amount =
    Math.min(1, (saturation - 0.2) / 0.4) * Math.min(1, (value - 0.2) / 0.35) * (alpha / 255);
  // a little stronger than the glow itself, so the amber halo around the glass takes the colour
  return Math.min(1, amount * 1.9);
}

/**
 * Cuts the visor glass out of the crewmate's frames: white with the glass's own softness, ready
 * to be tinted any colour.
 *
 * @param image the atlas picture of the full crewmate
 * @param width the picture's width
 * @param height the picture's height
 * @param frames every frame of the atlas
 * @param regionShare how much of the top of each frame the glass is looked for in
 * @returns a canvas the same size as the atlas, white where there is glass
 */
export function visorMaskCanvas(
  image: CanvasImageSource,
  width: number,
  height: number,
  frames: ReadonlyArray<FrameRect>,
  regionShare = VISOR_REGION_SHARE,
): HTMLCanvasElement | undefined {
  const made = makeCanvas(width, height);
  if (!made) {
    return undefined;
  }
  made.pen.drawImage(image, 0, 0);
  const data = made.pen.getImageData(0, 0, width, height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const amount = visorAmount(px[i], px[i + 1], px[i + 2], px[i + 3]);
    px[i] = 255;
    px[i + 1] = 255;
    px[i + 2] = 255;
    px[i + 3] = Math.round(amount * 255);
  }
  // the glass is in the head; whatever matches below it (the orange stripe on the chest) is not
  frames.forEach(frame => {
    for (let y = frame.y + Math.floor(frame.h * regionShare); y < frame.y + frame.h; y += 1) {
      for (let x = frame.x; x < frame.x + frame.w; x += 1) {
        px[(y * width + x) * 4 + 3] = 0;
      }
    }
  });
  made.pen.putImageData(data, 0, 0);
  return made.canvas;
}

/**
 * Lays a pattern over the suit mask atlas, frame by frame. The pattern is drawn only where the
 * mask already has pixels, so it never leaves the suit or touches the outline; it lies in each
 * frame's own corner, so it travels with the crewmate as a printed pattern would.
 *
 * @param suitImage the suit mask atlas picture (white where the suit is)
 * @param width the picture's width
 * @param height the picture's height
 * @param frames every frame of the atlas
 * @param skinId which pattern
 * @returns a canvas the same size as the atlas, or undefined if there is no such pattern
 */
export function skinAtlasCanvas(
  suitImage: CanvasImageSource,
  width: number,
  height: number,
  frames: ReadonlyArray<FrameRect>,
  skinId: string,
): HTMLCanvasElement | undefined {
  const made = makeCanvas(width, height);
  if (!made) {
    return undefined;
  }
  const { pen, canvas } = made;
  pen.drawImage(suitImage, 0, 0);
  pen.globalCompositeOperation = 'source-atop';
  let known = true;
  frames.forEach(frame => {
    pen.save();
    pen.beginPath();
    pen.rect(frame.x, frame.y, frame.w, frame.h);
    pen.clip();
    pen.translate(frame.x, frame.y);
    known = drawSkin(pen, skinId, frame.w, frame.h) && known;
    pen.restore();
  });
  pen.globalCompositeOperation = 'source-over';
  return known ? canvas : undefined;
}

/**
 * Measures the helmet in every frame of an atlas.
 *
 * @param image the atlas picture
 * @param width the picture's width
 * @param height the picture's height
 * @param frames every frame of the atlas
 * @returns where a hat goes in each frame, by frame name (empty if the picture cannot be read)
 */
export function headSpotsFromImage(
  image: CanvasImageSource,
  width: number,
  height: number,
  frames: ReadonlyArray<FrameRect>,
): Map<string, HeadSpot> {
  const spots = new Map<string, HeadSpot>();
  const made = makeCanvas(width, height);
  if (!made) {
    return spots;
  }
  try {
    made.pen.drawImage(image, 0, 0);
    frames.forEach(frame => {
      const { data } = made.pen.getImageData(frame.x, frame.y, frame.w, frame.h);
      const spot = measureHead(data, frame.w, frame.h);
      if (spot) {
        spots.set(frame.name, spot);
      }
    });
  } catch {
    // a picture the browser will not let us read: hats are simply not drawn
  }
  return spots;
}

/**
 * Splits a hat picture into the part behind the helmet and the part in front of it. Each pixel
 * goes to exactly one layer, so drawn together they are the picture itself.
 *
 * @param image the hat picture (a square laid out like the HAT_SIZE design)
 * @param size the picture's side, in pixels
 * @param wrap which part goes behind
 * @returns the two layers, or undefined where there is no canvas
 */
export function splitHatCanvas(
  image: CanvasImageSource,
  size: number,
  wrap: HatWrap,
): { back: HTMLCanvasElement; front: HTMLCanvasElement } | undefined {
  const k = size / HAT_SIZE;
  const layer = (keepBack: boolean) => {
    const made = makeCanvas(size, size);
    if (!made) {
      return undefined;
    }
    const { pen, canvas } = made;
    pen.drawImage(image, 0, 0, size, size);
    pen.globalCompositeOperation = keepBack ? 'destination-in' : 'destination-out';
    pen.beginPath();
    const top = wrap.fromY * k;
    const height = (wrap.toY + 1 - wrap.fromY) * k;
    const side = size / 2 - wrap.gap * k;
    pen.rect(0, top, side, height);
    pen.rect(size - side, top, side, height);
    pen.fill();
    return canvas;
  };
  const back = layer(true);
  const front = layer(false);
  return back && front ? { back, front } : undefined;
}
