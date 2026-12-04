// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The victim's kill pop-up, over everything on the victim's own screen, as agreed in the browser
// mock-up: a dark backdrop, thick red-to-white impact lines flickering out from the middle, a
// jagged burst panel with a black outline that pops in, the floor of the room the victim was in
// inside it (darkened, with a soft halo and a red edge), and the sharp kill in both players'
// colours on top. It is drawing only: the server decides every kill.
//
// Smooth by design: everything is drawn on the graphics card from pictures it already has (the
// room floors, two small soft glows made once, and the sharp kill loaded in the background when
// the player boards), so starting the pop-up uploads nothing and the frame rate holds.
import Phaser from 'phaser';
import CrewKill, { killMeta } from './CrewKill';
import { KILL_FPS, KILL_FRAMES, KillName } from './CrewLook';
import {
  BURST_OUTLINE,
  FADE_MS,
  HOLD_S,
  IMPACT_REDRAW_MS,
  ImpactWedge,
  ScreenPoint,
  burstOutline,
  impactWedges,
  killBoxScale,
  popIn,
  popupCentre,
} from './KillPopupLook';
import { FLOOR_ROOMS } from './KillRoom';

const FLOOR_PATH = '/assets/ui/killfloors';

const SHARP_PATH = '/assets/ui/crew3d/killhi';

/** The sharp kill renders' layout; it must match pack_kills_hi.py in the art tools. */
const sharpLayout = {
  renderWidth: 1300,
  renderHeight: 550,
  feetY: 505.1,
  gapPx: 337,
  maskScale: 0.5,
  /** Each kill's box over every frame of both players, as left and right edges, in render
   * pixels from the killer's render (the victim's is gapPx to the right); top 0, bottom 550 */
  boxes: { bonk: [153, 1461], zap: [496, 1461], glove: [482, 1461] } as Record<
    KillName,
    [number, number]
  >,
};

/** How long to wait for the sharp frames before using the small ones, in milliseconds. */
const SHARP_WAIT_MS = 1500;

/** Draw order: backdrop and lines, then the panel, its outline, and the kill on top. */
const depths = { back: 3000, panel: 3001, outline: 3002, kill: 3003 };

/** A soft white disc, opaque in the middle and clear at the edge (tinted for the halo). */
const GLOW_KEY = 'killpopup_glow';

/** Clear in the middle, darkening towards the edge and beyond (tinted for the red edge). */
const EDGE_KEY = 'killpopup_edge';

/** Where the edge texture's gradient ends, as a fraction of its half-size (solid beyond). */
const EDGE_REACH = 0.8;

/** The impact lines' colour stops along each line: where, colour, opacity. */
const RED_STOPS: Array<[number, number, number]> = [
  [0, 0xe2283a, 0],
  [0.18, 0xe2283a, 0.95],
  [0.65, 0xff9696, 0.7],
  [1, 0xffffff, 0],
];
const WHITE_STOPS: Array<[number, number, number]> = [
  [0, 0xffffff, 0],
  [0.18, 0xfff0f0, 0.85],
  [0.65, 0xffffff, 0.55],
  [1, 0xffffff, 0],
];

/**
 * The texture key of a room's floor.
 *
 * @param room a room in FLOOR_ROOMS
 * @returns its key
 */
export function floorKey(room: string): string {
  return `killfloor_${room}`;
}

/**
 * Queues every room's floor for loading (small pictures, about 800 KB in all).
 *
 * @param scene the scene that is preloading
 */
export function preloadKillFloors(scene: Phaser.Scene): void {
  FLOOR_ROOMS.forEach(room => scene.load.image(floorKey(room), `${FLOOR_PATH}/floor_${room}.jpg`));
}

const sharpKeys = (kill: KillName) => ({ pic: `killhi_${kill}`, suit: `killhi_${kill}_suit` });

/** Makes a small square canvas texture once; it is uploaded straight away, not mid-game. */
function makeSoftTexture(
  scene: Phaser.Scene,
  key: string,
  stops: Array<[number, string]>,
  reach: number,
  outside?: string,
): void {
  if (scene.textures.exists(key)) {
    return;
  }
  const size = 256;
  const texture = scene.textures.createCanvas(key, size, size) as Phaser.Textures.CanvasTexture;
  const ctx = texture.getContext();
  if (outside) {
    ctx.fillStyle = outside;
    ctx.fillRect(0, 0, size, size);
  }
  const radius = (size / 2) * reach;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, radius);
  stops.forEach(([at, colour]) => gradient.addColorStop(at, colour));
  ctx.globalCompositeOperation = 'copy';
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
  ctx.fill();
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/**
 * Gets the pop-up ready while the player walks about: the two soft glow textures, smooth
 * filtering on the floors, and the sharp frames of the kill this player will see if killed,
 * loaded in the background (one kill, about 1.2 MB to download).
 *
 * @param scene the ship scene, after its preload
 * @param kill the kill animation this player's pop-up will show
 */
export function prepareKillPopup(scene: Phaser.Scene, kill: KillName): void {
  makeSoftTexture(
    scene,
    GLOW_KEY,
    [
      [0, 'rgba(255,255,255,1)'],
      [1, 'rgba(255,255,255,0)'],
    ],
    1,
  );
  makeSoftTexture(
    scene,
    EDGE_KEY,
    [
      [0.45, 'rgba(255,255,255,0)'],
      [1, 'rgba(255,255,255,1)'],
    ],
    EDGE_REACH,
    'rgba(255,255,255,1)',
  );
  FLOOR_ROOMS.forEach(room => {
    if (scene.textures.exists(floorKey(room))) {
      scene.textures.get(floorKey(room)).setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
  });
  const keys = sharpKeys(kill);
  const missing = [keys.pic, keys.suit].filter(key => !scene.textures.exists(key));
  if (missing.length === 0) {
    return;
  }
  missing.forEach(key => scene.load.multiatlas(key, `${SHARP_PATH}/${key}.json`, SHARP_PATH));
  scene.load.once(Phaser.Loader.Events.COMPLETE, () =>
    [keys.pic, keys.suit].forEach(key => {
      if (scene.textures.exists(key)) {
        scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
    }),
  );
  scene.load.start();
}

/**
 * Frees a kill's sharp frames (about 50 MB of graphics memory).
 *
 * @param scene the ship scene
 * @param kill the kill to free
 */
export function freeSharpKill(scene: Phaser.Scene, kill: KillName): void {
  Object.values(sharpKeys(kill)).forEach(key => {
    if (scene.textures.exists(key)) {
      scene.textures.remove(key);
    }
  });
}

/** What a pop-up shows. */
export interface KillPopupOptions {
  /** Which kill animation plays (prepared with prepareKillPopup for a smooth start) */
  kill: KillName;
  /** The room whose floor fills the panel; plain white if undefined */
  room?: string;
  /** The killer's suit colour */
  killerColour: number;
  /** The victim's (this player's) suit colour */
  victimColour: number;
}

/** One victim pop-up, from its start until it has faded away. */
export default class KillPopup {
  private readonly _scene: Phaser.Scene;

  private readonly _options: KillPopupOptions;

  private readonly _width: number;

  private readonly _height: number;

  private readonly _zoom: number;

  /** The burst's centre, in screen pixels. */
  private readonly _centre: ScreenPoint;

  private readonly _back: Phaser.GameObjects.Container;

  private readonly _lines: Phaser.GameObjects.Graphics;

  private readonly _panel: Phaser.GameObjects.Container;

  private readonly _maskShape: Phaser.GameObjects.Graphics;

  private readonly _outline: Phaser.GameObjects.Graphics;

  private _pair?: Phaser.GameObjects.Container;

  private _sharp?: Phaser.GameObjects.Sprite[];

  private _small?: CrewKill;

  private _elapsedMs = 0;

  private _sinceLinesMs = 0;

  /** Time since the kill itself appeared; negative until it has. */
  private _killMs = -1;

  private _fading = false;

  private _destroyed = false;

  /**
   * Starts the pop-up on the scene's main camera.
   *
   * @param scene the scene to draw in (its floors and small kill atlases must be loaded)
   * @param options what to show
   */
  constructor(scene: Phaser.Scene, options: KillPopupOptions) {
    this._scene = scene;
    this._options = options;
    const camera = scene.cameras.main;
    this._width = camera.width;
    this._height = camera.height;
    this._zoom = camera.zoom;
    const w = this._width;
    const h = this._height;
    this._centre = { x: w * popupCentre.x, y: h * popupCentre.y };

    // Backdrop and impact lines: one container at the screen's centre, fixed to the camera and
    // scaled against its zoom, so its children are placed in screen pixels from the centre.
    const backdrop = scene.add.rectangle(0, 0, w + 8, h + 8, 0x0b0814, 1).setAlpha(0);
    this._lines = scene.add.graphics();
    this._back = scene.add.container(0, 0, [backdrop, this._lines]).setScrollFactor(0);
    this._place(this._back, w / 2, h / 2, 1);
    this._back.setDepth(depths.back);
    scene.tweens.add({ targets: backdrop, alpha: 1, duration: 180 });
    this._drawLines();

    // The panel: the room's floor, darkened, with a soft halo and a red edge, clipped to a new
    // random burst. Children are placed in screen pixels from the burst's centre, so the pop-in
    // can scale and turn the panel, its clip shape and its outline together about that centre.
    const outline = burstOutline(Math.random, w, h).map(p => ({
      x: p.x - this._centre.x,
      y: p.y - this._centre.y,
    }));
    this._panel = scene.add.container(0, 0, this._panelLayers()).setScrollFactor(0);
    this._panel.setDepth(depths.panel);
    this._maskShape = scene.make.graphics({}, false).setScrollFactor(0);
    this._maskShape.fillStyle(0xffffff).fillPoints(outline, true);
    this._panel.setMask(this._maskShape.createGeometryMask());
    this._outline = scene.add.graphics().setScrollFactor(0).setDepth(depths.outline);
    const thickness = Math.max(2, BURST_OUTLINE * h);
    this._outline.lineStyle(thickness, 0x160f1c, 1).strokePoints(outline, true, true);
    // Round joins, as in the mock-up: a dot at every corner fills the gap between two edges.
    this._outline.fillStyle(0x160f1c, 1);
    outline.forEach(p => this._outline.fillCircle(p.x, p.y, thickness / 2));
    this._applyPopIn();

    this._startKill();
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Milliseconds since the kill animation itself started (negative until its frames are ready),
   * so the kill's sounds follow the frames actually shown.
   */
  get killElapsedMs(): number {
    return this._killMs;
  }

  /** True once the kill has played and held on the victim down; the body can drop now. */
  get ended(): boolean {
    return this._killMs >= (KILL_FRAMES / KILL_FPS) * 1000 + HOLD_S * 1000;
  }

  /**
   * Moves the pop-up on.
   *
   * @param dtMs milliseconds since the last frame
   */
  public update(dtMs: number): void {
    if (this._destroyed) {
      return;
    }
    const step = Math.min(Math.max(dtMs, 0), 100);
    this._elapsedMs += step;
    this._sinceLinesMs += step;
    if (this._sinceLinesMs >= IMPACT_REDRAW_MS) {
      this._sinceLinesMs = 0;
      this._drawLines();
    }
    this._applyPopIn();
    if (this._killMs < 0) {
      if (this._sharpReady()) {
        this._showSharpKill();
      } else if (this._elapsedMs >= SHARP_WAIT_MS) {
        this._showSmallKill();
      }
    }
    if (this._killMs >= 0) {
      this._killMs += step;
      this._showKillFrame(step);
    }
  }

  /**
   * Fades the pop-up away and then removes it.
   *
   * @param onDone called once it is gone
   */
  public fadeOut(onDone?: () => void): void {
    if (this._fading || this._destroyed) {
      return;
    }
    this._fading = true;
    const fader = { alpha: 1 };
    this._scene.tweens.add({
      targets: fader,
      alpha: 0,
      duration: FADE_MS,
      onUpdate: () => {
        [this._back, this._panel, this._outline, this._pair].forEach(o => o?.setAlpha(fader.alpha));
        this._small?.setAlpha(fader.alpha);
      },
      onComplete: () => {
        this.destroy();
        onDone?.();
      },
    });
  }

  /** Removes the pop-up at once. */
  public destroy(): void {
    if (this._destroyed) {
      return;
    }
    this._destroyed = true;
    this._panel.clearMask(true);
    [this._back, this._panel, this._outline, this._maskShape, this._pair].forEach(o =>
      o?.destroy(),
    );
    this._small?.destroy();
  }

  /**
   * Moves an object fixed to the camera to a screen point, at a scale in screen pixels, against
   * the camera's zoom (which scales everything about the screen's centre).
   *
   * @param object the object
   * @param x screen x in pixels
   * @param y screen y in pixels
   * @param scale size in screen pixels per unit
   */
  private _place(
    object: Phaser.GameObjects.Components.Transform,
    x: number,
    y: number,
    scale: number,
  ): void {
    object.setPosition(
      this._width / 2 + (x - this._width / 2) / this._zoom,
      this._height / 2 + (y - this._height / 2) / this._zoom,
    );
    object.setScale(scale / this._zoom);
  }

  /** The panel's layers, in screen pixels from the burst's centre. */
  private _panelLayers(): Phaser.GameObjects.GameObject[] {
    const scene = this._scene;
    const w = this._width;
    const h = this._height;
    // The panel covers the screen; its middle is the screen's middle, not the burst's centre.
    const mid = { x: w / 2 - this._centre.x, y: h / 2 - this._centre.y };
    const { room } = this._options;
    if (!room || !scene.textures.exists(floorKey(room))) {
      return [scene.add.rectangle(mid.x, mid.y, w, h, 0xfffdf8, 1)];
    }
    const floor = scene.add.image(mid.x, mid.y, floorKey(room));
    // Cover the screen, centred, without stretching the tiles.
    floor.setScale(Math.max(w / floor.width, h / floor.height));
    const layers: Phaser.GameObjects.GameObject[] = [
      floor,
      scene.add.rectangle(mid.x, mid.y, w, h, 0x140a20, 0.38),
    ];
    if (scene.textures.exists(GLOW_KEY)) {
      layers.push(
        scene.add
          .image(0.5 * w - this._centre.x, 0.633 * h - this._centre.y, GLOW_KEY)
          .setDisplaySize(2 * 0.3 * w, 2 * 0.35 * h)
          .setTint(0xc9b8ff)
          .setAlpha(0.38),
      );
    }
    if (scene.textures.exists(EDGE_KEY)) {
      layers.push(
        scene.add
          .image(0, 0, EDGE_KEY)
          .setDisplaySize((2 * 0.62 * w) / EDGE_REACH, (2 * 0.62 * h) / EDGE_REACH)
          .setTint(0x5a0a14)
          .setAlpha(0.75),
      );
    }
    return layers;
  }

  private _applyPopIn(): void {
    const look = popIn(this._elapsedMs);
    [this._panel, this._maskShape, this._outline].forEach(object => {
      this._place(object, this._centre.x, this._centre.y, look.scale);
      object.setAngle(look.angle);
    });
    this._panel.setAlpha(look.alpha);
    this._outline.setAlpha(look.alpha);
  }

  /** Redraws the impact lines: each a thin wedge, in bands that fade in and out along it. */
  private _drawLines(): void {
    const w = this._width;
    const h = this._height;
    this._lines.clear();
    const reach = Math.hypot(w, h);
    impactWedges(Math.random, w, h).forEach(wedge => this._drawWedge(wedge, reach));
  }

  /**
   * Draws one impact line as bands between its colour stops, in screen pixels from the centre.
   *
   * @param wedge the line
   * @param reach how far its outer corners are from the pop-up's centre
   */
  private _drawWedge(wedge: ImpactWedge, reach: number): void {
    const g = this._lines;
    const w = this._width;
    const h = this._height;
    const inner = Math.hypot(wedge.inner.x - this._centre.x, wedge.inner.y - this._centre.y);
    // How far along the wedge's sides (inner tip to outer corner) the fade ends.
    const fadeEndAlong = (reach * 0.75 - inner) / (reach - inner);
    const at = (corner: ScreenPoint, t: number) => ({
      x: wedge.inner.x + (corner.x - wedge.inner.x) * t - w / 2,
      y: wedge.inner.y + (corner.y - wedge.inner.y) * t - h / 2,
    });
    const stops = wedge.white ? WHITE_STOPS : RED_STOPS;
    for (let i = 0; i < stops.length - 1; i++) {
      const [s0, c0, a0] = stops[i];
      const [s1, c1, a1] = stops[i + 1];
      const p0 = at(wedge.outerA, s0 * fadeEndAlong);
      const q0 = at(wedge.outerB, s0 * fadeEndAlong);
      const p1 = at(wedge.outerA, s1 * fadeEndAlong);
      const q1 = at(wedge.outerB, s1 * fadeEndAlong);
      // A triangle takes the gradient's top-left, top-right and bottom-left colours at its three
      // corners, in that order.
      g.fillGradientStyle(c0, c0, c1, c1, a0, a0, a1, a1);
      g.fillTriangle(p0.x, p0.y, q0.x, q0.y, p1.x, p1.y);
      g.fillGradientStyle(c1, c1, c0, c0, a1, a1, a0, a0);
      g.fillTriangle(q1.x, q1.y, p1.x, p1.y, q0.x, q0.y);
    }
  }

  private _sharpReady(): boolean {
    const keys = sharpKeys(this._options.kill);
    return this._scene.textures.exists(keys.pic) && this._scene.textures.exists(keys.suit);
  }

  /** Starts the kill at once if its sharp frames are ready, else asks for them now. */
  private _startKill(): void {
    if (this._sharpReady()) {
      this._showSharpKill();
      return;
    }
    // Not prepared (or still downloading): update() shows it when it arrives, or the small
    // animation if it is late.
    prepareKillPopup(this._scene, this._options.kill);
  }

  private _showSharpKill(): void {
    const keys = sharpKeys(this._options.kill);
    const originY = sharpLayout.feetY / sharpLayout.renderHeight;
    const layer = (key: string, frame: string, x: number, tint?: number) => {
      const sprite = this._scene.add.sprite(x, 0, key, frame).setOrigin(0.5, originY);
      if (tint !== undefined) {
        // The suit masks are white and half size: tinted and multiplied in, they colour the suits
        // but leave the ink lines black.
        sprite
          .setScale(1 / sharpLayout.maskScale)
          .setTint(tint)
          .setBlendMode(Phaser.BlendModes.MULTIPLY);
      }
      return sprite;
    };
    const half = sharpLayout.gapPx / 2;
    // Victim first, killer in front; each mask is drawn right after its own picture, so the
    // killer covers the victim's colour where they overlap.
    const sprites = [
      layer(keys.pic, 'victim_00', half),
      layer(keys.suit, 'victim_suit_00', half, this._options.victimColour),
      layer(keys.pic, 'killer_00', -half),
      layer(keys.suit, 'killer_suit_00', -half, this._options.killerColour),
    ];
    // Fit the whole animation's box and centre it on the burst. The pair's own origin is midway
    // between the two players' feet.
    const [left, right] = sharpLayout.boxes[this._options.kill];
    const scale = killBoxScale(
      { width: right - left, height: sharpLayout.renderHeight },
      this._width,
      this._height,
    );
    const boxCentre = {
      x: (left + right) / 2 - (sharpLayout.renderWidth / 2 + half),
      y: sharpLayout.renderHeight / 2 - sharpLayout.feetY,
    };
    const pair = this._scene.add.container(0, 0, sprites).setScrollFactor(0);
    this._place(
      pair,
      this._centre.x - boxCentre.x * scale,
      this._centre.y - boxCentre.y * scale,
      scale,
    );
    pair.setDepth(depths.kill);
    this._pair = pair;
    this._sharp = sprites;
    this._killMs = 0;
  }

  /** The small kill animation every client has, if the sharp one is not ready in time. */
  private _showSmallKill(): void {
    const { kill, killerColour, victimColour } = this._options;
    const meta = killMeta(this._scene, kill);
    const small = new CrewKill(
      this._scene,
      kill,
      { x: 0, y: 0 },
      true,
      killerColour,
      victimColour,
      meta.figureHeightPx,
    );
    // Each small frame is already the whole animation's box, with its origin at the victim's feet.
    const frame = this._scene.textures.getFrame(`kill_${kill}`, `${kill}_00`);
    const box = { width: frame.realWidth, height: frame.realHeight };
    const scale = killBoxScale(box, this._width, this._height);
    const pivot = frame.customPivot ? { x: frame.pivotX, y: frame.pivotY } : { x: 0.5, y: 0.5 };
    const feetX = this._centre.x - (0.5 - pivot.x) * box.width * scale;
    const feetY = this._centre.y - (0.5 - pivot.y) * box.height * scale;
    small.pinToScreen(
      this._width / 2 + (feetX - this._width / 2) / this._zoom,
      this._height / 2 + (feetY - this._height / 2) / this._zoom,
      scale / this._zoom,
      depths.kill,
    );
    this._small = small;
    this._killMs = 0;
  }

  /**
   * Shows the kill frame for the time played, holding on the last one.
   *
   * @param stepMs milliseconds since the last frame
   */
  private _showKillFrame(stepMs: number): void {
    const lastFrame = KILL_FRAMES - 1;
    const index = Math.min(lastFrame, Math.floor((this._killMs / 1000) * KILL_FPS));
    if (this._sharp) {
      const n = String(index).padStart(2, '0');
      const [victim, victimSuit, killer, killerSuit] = this._sharp;
      victim.setFrame(`victim_${n}`, false, false);
      victimSuit.setFrame(`victim_suit_${n}`, false, false);
      killer.setFrame(`killer_${n}`, false, false);
      killerSuit.setFrame(`killer_suit_${n}`, false, false);
    } else if (this._small && this._killMs < (lastFrame / KILL_FPS) * 1000) {
      // The small animation swaps to the body alone after its last frame; stop just before, so
      // it holds on the last frame with both players, like the sharp one.
      this._small.update(stepMs);
    }
  }
}
