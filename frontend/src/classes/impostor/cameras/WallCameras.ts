// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The four security cameras on the ship's hallway walls, each with its red light: the light blinks
// while a living player watches the monitors in Security and is dark otherwise (as in Among Us),
// so a player who sees a blinking light knows they are being watched.
import Phaser from 'phaser';
import { SECURITY_CAMERAS, lightIsLit } from './SecurityCameras';

/** The colour of a lit light. */
const LIGHT_ON = 0xff2b2b;

/** The colour of a dark light (a dull red lens, as on a camera that is off). */
const LIGHT_OFF = 0x3b1616;

/** Where the light sits on the camera, relative to the camera's wall mount. */
const lightAt = { x: 38, y: -12 };

/** Draws the camera's body: bracket, arm, housing and lens. */
function drawBody(pen: Phaser.GameObjects.Graphics): void {
  // wall plate and arm
  pen.fillStyle(0x59636f, 1);
  pen.fillRoundedRect(-30, -52, 60, 16, 4);
  pen.fillStyle(0x3f4955, 1);
  pen.fillRect(-8, -38, 16, 16);
  // housing
  pen.fillStyle(0x1f2630, 1);
  pen.fillRoundedRect(-55, -26, 110, 52, 12);
  pen.lineStyle(4, 0x6b7888, 1);
  pen.strokeRoundedRect(-55, -26, 110, 52, 12);
  // lens
  pen.fillStyle(0x070a0e, 1);
  pen.fillCircle(-14, 2, 19);
  pen.lineStyle(4, 0x7b8a9c, 1);
  pen.strokeCircle(-14, 2, 19);
  pen.fillStyle(0x3d6985, 0.9);
  pen.fillCircle(-20, -4, 6);
}

/** The four wall cameras and their lights. */
export default class WallCameras {
  private readonly _lights: Phaser.GameObjects.Arc[] = [];

  private readonly _glows: Phaser.GameObjects.Arc[] = [];

  private readonly _parts: Phaser.GameObjects.Container[] = [];

  private _lit = false;

  /**
   * Hangs the cameras on the walls, lights dark.
   *
   * @param scene the ship scene
   */
  constructor(scene: Phaser.Scene) {
    SECURITY_CAMERAS.forEach(camera => {
      const pen = scene.make.graphics({}, false);
      drawBody(pen);
      const glow = scene.add.circle(lightAt.x, lightAt.y, 26, LIGHT_ON, 0.35).setVisible(false);
      const light = scene.add.circle(lightAt.x, lightAt.y, 9, LIGHT_OFF);
      const mount = scene.add.container(camera.x, camera.y, [pen, glow, light]).setDepth(0.6);
      this._parts.push(mount);
      this._glows.push(glow);
      this._lights.push(light);
    });
  }

  /**
   * Blinks the lights while the cameras are watched, and darkens them when not. Only touches the
   * lights when they change.
   *
   * @param watched whether a living player is watching the cameras now
   * @param timeMs the scene's clock, in milliseconds
   */
  public update(watched: boolean, timeMs: number): void {
    const lit = lightIsLit(watched, timeMs);
    if (lit === this._lit) {
      return;
    }
    this._lit = lit;
    this._lights.forEach(light => light.setFillStyle(lit ? LIGHT_ON : LIGHT_OFF));
    this._glows.forEach(glow => glow.setVisible(lit));
  }

  /** Takes the cameras off the walls. */
  public destroy(): void {
    this._parts.forEach(part => part.destroy());
    this._parts.length = 0;
    this._lights.length = 0;
    this._glows.length = 0;
  }
}
