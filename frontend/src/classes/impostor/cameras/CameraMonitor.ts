// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The security monitor: four live pictures of the ship's hallways, as in Among Us. Each picture is
// an extra Phaser camera that looks at its hallway in the same scene, so what it shows is live:
// the crewmates the server sends (see ImpostorGame's camera sight) walk across it as they walk.
//
// Layers, drawn in this order on top of the ship view: a backdrop camera, the four picture
// cameras, a top camera with the frames and labels. The backdrop and the top camera look at two
// empty places far off the map (where their objects live), so they show only those objects. The
// pictures show only the ship (background, crewmates, bodies): everything else in the scene (the
// HUD, the fog) is told to ignore them. See `_sweep`.
import Phaser from 'phaser';
import { KIT_BODY_FONT } from '../hud/KitStyle';
import {
  BLINK_HALF_PERIOD_MS,
  CAMERA_FEED_WIDTH_PX,
  SECURITY_CAMERAS,
  ScreenBox,
  monitorLayout,
} from './SecurityCameras';

/** Where the backdrop's object lives: far left of the map, where nothing else is. */
const BACKDROP_ORIGIN_X = -40000;

/** Where the frames' and labels' objects live: further left still. */
const TOP_ORIGIN_X = -60000;

/** The colour behind and between the pictures. */
const BACKDROP_COLOUR = 0x05080b;

/** The colour of a picture's frame. */
const FRAME_COLOUR = 0x6f8294;

/** Something the scene draws that a camera may be told to ignore. */
type SceneObject = Phaser.GameObjects.GameObject;

/** What a picture camera is allowed to show, asked every frame. */
export type ShownObjects = () => ReadonlyArray<SceneObject>;

/** The security monitor. Opens on the screen, and closes again. */
export default class CameraMonitor {
  private readonly _scene: Phaser.Scene;

  private readonly _shown: ShownObjects;

  private _isOpen = false;

  /** The extra cameras and the objects made for them, only while the monitor is open */
  private _cameras: Phaser.Cameras.Scene2D.Camera[] = [];

  private _feedCameras: Phaser.Cameras.Scene2D.Camera[] = [];

  private _overlayCameras: Phaser.Cameras.Scene2D.Camera[] = [];

  private _made: SceneObject[] = [];

  private _recDots: Phaser.GameObjects.Arc[] = [];

  /** The scene objects already handed to the cameras (so the sweep is cheap) */
  private _swept = new WeakSet<SceneObject>();

  private _clockMs = 0;

  /**
   * @param scene the ship scene
   * @param shown the scene objects the pictures may show: the ship's background, the crewmates
   *   and the bodies. Everything else is hidden from the pictures.
   */
  constructor(scene: Phaser.Scene, shown: ShownObjects) {
    this._scene = scene;
    this._shown = shown;
  }

  /** @returns true while the monitor is on the screen */
  get isOpen(): boolean {
    return this._isOpen;
  }

  /** Puts the monitor on the screen, sized to the screen as it is now. */
  public open(): void {
    if (this._isOpen) {
      return;
    }
    this._isOpen = true;
    this._swept = new WeakSet();
    this._clockMs = 0;
    const { width, height } = this._scene.cameras.main;
    const layout = monitorLayout(width, height);

    this._overlayCameras.push(this._addCamera(0, 0, width, height, BACKDROP_ORIGIN_X));
    layout.cells.forEach((cell, index) => {
      const camera = SECURITY_CAMERAS[index];
      const picture = this._addCamera(cell.x, cell.y, cell.width, cell.height, 0);
      picture.setZoom(cell.width / CAMERA_FEED_WIDTH_PX);
      picture.centerOn(camera.focusX, camera.focusY);
      picture.setBackgroundColor('#0a0f14');
      this._feedCameras.push(picture);
    });
    this._overlayCameras.push(this._addCamera(0, 0, width, height, TOP_ORIGIN_X));

    this._drawBackdrop(width, height);
    this._drawFrames(layout.cells, layout.header);
  }

  /** Takes the monitor off the screen and gives the scene its cameras back. */
  public close(): void {
    if (!this._isOpen) {
      return;
    }
    this._isOpen = false;
    // Objects keep the bits of the cameras that ignored them, so clear them before the cameras go
    const ids = this._cameras.reduce((bits, camera) => bits + camera.id, 0);
    this._scene.children.list.forEach(child => {
      // eslint-disable-next-line no-bitwise, no-param-reassign
      child.cameraFilter &= ~ids;
    });
    this._cameras.forEach(camera => this._scene.cameras.remove(camera, true));
    this._cameras = [];
    this._feedCameras = [];
    this._overlayCameras = [];
    this._made.forEach(object => object.destroy());
    this._made = [];
    this._recDots = [];
  }

  /**
   * Keeps the pictures to the ship and blinks the REC lights. Call once a frame, after the
   * crewmates have been drawn.
   *
   * @param dtMs milliseconds since the last frame
   */
  public update(dtMs: number): void {
    if (!this._isOpen) {
      return;
    }
    this._clockMs += dtMs;
    this._sweep();
    const on = Math.floor(this._clockMs / BLINK_HALF_PERIOD_MS) % 2 === 0;
    this._recDots.forEach(dot => dot.setAlpha(on ? 1 : 0.2));
  }

  /** Closes the monitor if it is open. */
  public destroy(): void {
    this.close();
  }

  /** Adds a camera that does not take the pointer, scrolled to a place far off the map. */
  private _addCamera(
    x: number,
    y: number,
    width: number,
    height: number,
    scrollX: number,
  ): Phaser.Cameras.Scene2D.Camera {
    const camera = this._scene.cameras.add(x, y, width, height);
    camera.inputEnabled = false;
    camera.roundPixels = false;
    camera.setScroll(scrollX, 0);
    this._cameras.push(camera);
    return camera;
  }

  /**
   * Hands each scene object, once, to the cameras that must not show it. The two overlay cameras
   * show none of the scene (their own objects are made far away, so they never need ignoring);
   * a picture camera shows only what `_shown` lists. A new object (a popup, a crewmate coming
   * into the ship) is handled the frame it appears.
   */
  private _sweep(): void {
    const shown = new Set(this._shown());
    this._scene.children.list.forEach(child => {
      if (this._swept.has(child)) {
        return;
      }
      this._swept.add(child);
      this._overlayCameras.forEach(camera => camera.ignore(child));
      if (!shown.has(child)) {
        this._feedCameras.forEach(camera => camera.ignore(child));
      }
    });
  }

  /** Keeps an object made for the monitor, so closing it can destroy it. */
  private _own<T extends SceneObject>(object: T): T {
    this._made.push(object);
    // The sweep must leave the monitor's own objects to the overlay cameras
    this._swept.add(object);
    return object;
  }

  private _drawBackdrop(width: number, height: number): void {
    this._own(
      this._scene.add.rectangle(
        BACKDROP_ORIGIN_X + width / 2,
        height / 2,
        width,
        height,
        BACKDROP_COLOUR,
        1,
      ),
    );
  }

  private _drawFrames(cells: ReadonlyArray<ScreenBox>, header: ScreenBox): void {
    const scene = this._scene;
    const at = (box: ScreenBox) => ({ x: TOP_ORIGIN_X + box.x, y: box.y });
    const text = (x: number, y: number, label: string, size: number, colour: string) =>
      this._own(
        scene.add
          .text(x, y, label, {
            fontFamily: KIT_BODY_FONT,
            fontSize: `${Math.round(size)}px`,
            fontStyle: 'bold',
            color: colour,
          })
          .setDepth(2),
      );

    const title = at(header);
    text(
      title.x,
      title.y + header.height * 0.2,
      'SECURITY CAMERAS',
      header.height * 0.42,
      '#d6e4ee',
    );
    text(
      title.x + header.width,
      title.y + header.height * 0.32,
      '[E] OR [ESC]  LEAVE THE MONITORS',
      header.height * 0.26,
      '#8aa0b2',
    ).setOrigin(1, 0);

    const pen = this._own(scene.add.graphics().setDepth(1));
    cells.forEach((cell, index) => {
      const { x, y } = at(cell);
      // scanlines over the picture, then its frame
      pen.fillStyle(0x000000, 0.1);
      for (let line = 2; line < cell.height; line += 4) {
        pen.fillRect(x, y + line, cell.width, 1);
      }
      pen.lineStyle(Math.max(3, header.height * 0.09), FRAME_COLOUR, 1);
      pen.strokeRect(x, y, cell.width, cell.height);
      // the label, on a dark strip
      const label = `CAM ${index + 1}  ${SECURITY_CAMERAS[index].label}`;
      const labelSize = Math.max(10, cell.height * 0.07);
      pen.fillStyle(0x000000, 0.6);
      pen.fillRect(x, y, cell.width * 0.5, labelSize * 1.9);
      text(x + labelSize * 0.5, y + labelSize * 0.45, label, labelSize, '#dff3ff');
      // the blinking REC light, top right
      const dot = this._own(
        scene.add
          .circle(
            x + cell.width - labelSize * 3.9,
            y + labelSize * 0.95,
            labelSize * 0.38,
            0xff2b2b,
          )
          .setDepth(2),
      );
      this._recDots.push(dot);
      text(x + cell.width - labelSize * 3.2, y + labelSize * 0.45, 'LIVE', labelSize, '#ffb4b4');
    });
  }
}
