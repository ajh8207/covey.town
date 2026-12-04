// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// A pet that follows its owner around the ship, as in Among Us: it trails a little behind,
// hops while it travels, and bobs gently when it waits. Where it goes is worked out in the
// browser from where its owner is, so the server sends nothing about it: a pet shows nothing
// its owner's position does not already show, and is hidden whenever its owner is.
import Phaser from 'phaser';
import { applySightMask } from '../vision/SightMask';
import { PET_GROUND_Y, PET_SIZE } from './CosmeticArt';
import {
  PET_HEIGHT_SHARE,
  PetGait,
  PetState,
  footOffset,
  petPose,
  stepPhaseFor,
  walkFrame,
  loopFps,
} from './PetMotion';
import { PetFollower } from './PetTrail';

/** A pet in the scene. */
export default class CrewPet {
  private readonly _image: Phaser.GameObjects.Sprite;

  /** The pet's walk loop, if it has one */
  private readonly _walk?: { key: string; frames: number };

  /** How long the pet has been walking, in seconds */
  private _walkS = 0;

  /** A soft shadow on the floor, which stays down while the pet hops or hovers */
  private readonly _shadow: Phaser.GameObjects.Ellipse;

  private readonly _gait: PetGait;

  private _state?: PetState;

  /** Walks the pet along its owner's path, so it goes round walls instead of through them */
  private readonly _follower = new PetFollower();

  /** The pet's still picture, which a walker shows while it stands */
  private readonly _stillKey: string;

  /** The feet of a pet cut into parts, drawn behind its body, which then has no feet */
  private readonly _feet: Phaser.GameObjects.Sprite[] = [];

  /** How far through its steps the pet is, in radians */
  private _stepPhase = 0;

  /** How much of a step is shown: eases in when it starts walking and out when it stops */
  private _stepAmount = 0;

  private _lastSpot?: { x: number; y: number };

  /**
   * @param scene the ship scene
   * @param textureKey the key of the pet's picture (it must be loaded)
   * @param gait how the pet moves
   * @param walk the pet's walk loop, which replaces its still picture
   * @param rig the pet cut into parts (its body and feet), whose feet step as it walks
   */
  constructor(
    scene: Phaser.Scene,
    textureKey: string,
    gait: PetGait = 'hop',
    walk?: { key: string; frames: number },
    rig?: { key: string; feet: number },
  ) {
    this._walk = rig ? undefined : walk;
    this._stillKey = textureKey;
    // a flyer or floater keeps hovering and plays its loop all the time; a hopper with a walk
    // loop walks on the floor instead
    this._gait = (walk || rig) && gait === 'hop' ? 'walk' : gait;
    this._shadow = scene.add.ellipse(0, 0, 10, 4, 0x000000, 0.28).setVisible(false);
    for (let foot = 0; foot < (rig?.feet ?? 0); foot += 1) {
      // made before the body, so they are drawn under it
      this._feet.push(
        scene.add
          .sprite(0, 0, rig?.key ?? textureKey, foot + 1)
          .setOrigin(0.5, PET_GROUND_Y / PET_SIZE)
          .setVisible(false),
      );
    }
    this._image = scene.add
      .sprite(
        0,
        0,
        rig ? rig.key : this._walk?.key ?? textureKey,
        rig || this._walk ? 0 : undefined,
      )
      .setOrigin(0.5, PET_GROUND_Y / PET_SIZE)
      .setVisible(false);
  }

  /**
   * Draws this frame.
   *
   * @param ownerX where the owner's feet are, in map pixels
   * @param ownerY where the owner's feet are, in map pixels
   * @param ownerFacesLeft true if the owner faces left
   * @param dtMs milliseconds since the last frame
   * @param ownerHeightPx the owner's height on the map, which the pet's size follows
   */
  public update(
    ownerX: number,
    ownerY: number,
    ownerFacesLeft: boolean,
    dtMs: number,
    ownerHeightPx: number,
  ): void {
    this._state = this._follower.step({ x: ownerX, y: ownerY }, ownerFacesLeft, dtMs);
    const { x, y, facing } = this._state;
    // one scale for both directions, from the picture's own size, so a painted picture of any
    // resolution is shown the same size as the drawn one
    const height = ownerHeightPx * PET_HEIGHT_SHARE;
    const scale = height / this._image.height;
    const pose = petPose(this._state, this._gait);
    if (this._walk) {
      const playing = this._state.moving || this._gait !== 'walk';
      this._walkS = playing ? this._walkS + dtMs / 1000 : 0;
      if (playing) {
        const frame = walkFrame(this._walkS, this._walk.frames, loopFps(this._gait));
        this._image.setTexture(this._walk.key, frame);
      } else {
        // a walker that stands shows its still picture (the cat sits down)
        this._image.setTexture(this._stillKey);
      }
    }
    this._image
      .setPosition(x, y - pose.lift * height)
      .setRotation(pose.lean)
      .setScale(facing * scale, scale)
      // just behind its owner where they stand on the same line
      .setDepth(0.5 + y / 100000 - 0.000002);
    // the shadow shrinks a little as the pet rises, so a hop reads as a hop
    const shadowWidth = height * 0.62 * (1 - Math.min(0.5, pose.lift));
    if (this._feet.length > 0) {
      const last = this._lastSpot;
      const moved = last ? Math.hypot(x - last.x, y - last.y) : 0;
      this._stepPhase += stepPhaseFor(moved, height);
      // ease the step in and out over about a fifth of a second
      const target = this._state.moving ? 1 : 0;
      this._stepAmount += (target - this._stepAmount) * Math.min(1, (dtMs / 1000) * 6);
      this._feet.forEach((foot, index) => {
        const step = footOffset(this._stepPhase, index, this._stepAmount);
        foot
          .setPosition(x + step.reach * scale * facing, y - pose.lift * height - step.lift * scale)
          .setRotation(pose.lean)
          .setScale(facing * scale, scale)
          .setDepth(0.5 + y / 100000 - 0.000005);
      });
    }
    this._lastSpot = { x, y };
    this._shadow
      .setPosition(x, y)
      .setSize(shadowWidth, shadowWidth * 0.28)
      .setDepth(0.5 + y / 100000 - 0.00001);
  }

  /**
   * Shows or hides the pet.
   *
   * @param visible whether to draw it
   */
  public setVisible(visible: boolean): void {
    this._image.setVisible(visible);
    this._shadow.setVisible(visible);
    this._feet.forEach(foot => foot.setVisible(visible));
  }

  /**
   * Makes the pet see-through or solid.
   *
   * @param alpha from 0 (invisible) to 1 (solid)
   */
  public setAlpha(alpha: number): void {
    this._image.setAlpha(alpha);
    this._shadow.setAlpha(alpha);
    this._feet.forEach(foot => foot.setAlpha(alpha));
  }

  /**
   * Draws the pet through the local player's sight mask (EX-13), or without one.
   *
   * @param mask the mask, or undefined for none
   */
  public setSightMask(mask: Phaser.Display.Masks.BitmapMask | undefined): void {
    applySightMask(this._image, mask);
    applySightMask(this._shadow, mask);
    this._feet.forEach(foot => applySightMask(foot, mask));
  }

  /** Removes the pet from the scene. */
  public destroy(): void {
    this._image.destroy();
    this._shadow.destroy();
    this._feet.forEach(foot => foot.destroy());
  }
}
