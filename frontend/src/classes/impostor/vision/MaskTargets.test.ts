// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { EventEmitter } from 'events';
import {
  MaskRenderer,
  RENDERER_RESIZE_EVENT,
  ResizableTarget,
  keepMaskTargetsSized,
} from './MaskTargets';

/**
 * A framebuffer that behaves like Phaser 3.60's mask RenderTargets: it keeps its first size unless
 * someone calls resize (the renderer's resize event never reaches it).
 */
class StaleTarget implements ResizableTarget {
  width: number;

  height: number;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  resize(width: number, height: number): this {
    this.width = width;
    this.height = height;
    return this;
  }
}

/** A renderer booted at the town's 800 x 600 view, as TownMap creates the game */
function bootedRenderer(): MaskRenderer & EventEmitter & { resizeTo(w: number, h: number): void } {
  const emitter = new EventEmitter();
  return Object.assign(emitter, {
    width: 800,
    height: 600,
    maskTarget: new StaleTarget(800, 600),
    maskSource: new StaleTarget(800, 600),
    resizeTo(width: number, height: number) {
      this.width = width;
      this.height = height;
      emitter.emit(RENDERER_RESIZE_EVENT, width, height);
    },
  });
}

describe('keepMaskTargetsSized (the bitmap mask framebuffers follow the screen)', () => {
  it('Catches up with a resize that happened before the ship opened its sight', () => {
    const renderer = bootedRenderer();
    // The ship scene's sharp view: 2.0 render scale on a 16:9 window
    renderer.resizeTo(2133, 1200);
    keepMaskTargetsSized(renderer);
    for (const target of [renderer.maskTarget, renderer.maskSource]) {
      expect([target.width, target.height]).toEqual([2133, 1200]);
    }
  });

  it('Follows every later resize (window resized, full screen), then stops when told', () => {
    const renderer = bootedRenderer();
    const stop = keepMaskTargetsSized(renderer);
    renderer.resizeTo(1600, 900);
    expect([renderer.maskTarget.width, renderer.maskSource.height]).toEqual([1600, 900]);
    renderer.resizeTo(1066, 600);
    expect([renderer.maskSource.width, renderer.maskTarget.height]).toEqual([1066, 600]);
    stop();
    renderer.resizeTo(3000, 1200);
    expect(renderer.maskTarget.width).toBe(1066);
    expect(renderer.listenerCount(RENDERER_RESIZE_EVENT)).toBe(0);
  });
});
