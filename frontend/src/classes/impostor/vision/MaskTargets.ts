// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.

/**
 * The renderer's resize event name (Phaser.Renderer.Events.RESIZE), written out so this module
 * stays free of Phaser and can be tested without a browser.
 */
export const RENDERER_RESIZE_EVENT = 'resize';

/** A framebuffer the renderer draws masks into (Phaser's WebGL RenderTarget). */
export interface ResizableTarget {
  width: number;
  height: number;
  resize(width: number, height: number): unknown;
}

/** The parts of Phaser's WebGLRenderer the bitmap masks depend on. */
export interface MaskRenderer {
  width: number;
  height: number;
  maskTarget: ResizableTarget;
  maskSource: ResizableTarget;
  on(event: string, listener: (width: number, height: number) => void): unknown;
  off(event: string, listener: (width: number, height: number) => void): unknown;
}

/**
 * Keeps the two framebuffers that every bitmap mask is drawn into the same size as the screen.
 *
 * Phaser 3.60.0 creates them at the game's first size and never resizes them: RenderTarget sets
 * `autoResize = true` before calling `setAutoResize(true)`, which then sees nothing to do and never
 * listens for the renderer's resize. The ship scene resizes the game as soon as it opens (its
 * sharp view, `fitView`), and again with the window, so without this a mask is drawn into a
 * stale 800 x 600 framebuffer and stretched over the screen: the clear circle and the shadows
 * land away from the player. Their `resize` still works, because `autoResize` is left true.
 *
 * @param renderer the game's WebGL renderer
 * @returns a function that stops keeping them sized (call it when the scene shuts down)
 */
export function keepMaskTargetsSized(renderer: MaskRenderer): () => void {
  const fit = (width: number, height: number) => {
    renderer.maskTarget.resize(width, height);
    renderer.maskSource.resize(width, height);
  };
  fit(renderer.width, renderer.height);
  renderer.on(RENDERER_RESIZE_EVENT, fit);
  return () => {
    renderer.off(RENDERER_RESIZE_EVENT, fit);
  };
}
