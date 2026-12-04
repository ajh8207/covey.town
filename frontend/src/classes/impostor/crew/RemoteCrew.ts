// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Draws the other crewmates in the ship: one crew figure each, gliding to the positions the server
// sends, with their name floating above, as in Among Us. Which crewmates to draw, and how they
// move, are the pure rules in ShipMotion.ts.
import Phaser from 'phaser';
import { PlayerID, PlayerLocation } from '../../../types/CoveyTownSocket';
import { CosmeticLook } from '../cosmetics/CosmeticsCatalogue';
import { KIT_BODY_FONT } from '../hud/KitStyle';
import SightMask, { fullSight, applySightMask } from '../vision/SightMask';
import CrewFigure from './CrewFigure';
import { CrewTuning } from './CrewLook';
import { followTarget } from './ShipMotion';

/** How see-through a ghost is drawn, for a ghost who sees them. */
export const REMOTE_GHOST_ALPHA = 0.5;

/** One other crewmate, as this frame should show them. */
export interface RemoteCrewmate {
  id: PlayerID;
  /** The newest position the server sent (the body's centre) */
  location: PlayerLocation;
  /** The suit colour */
  colour: number;
  /** The name to float above them */
  name: string;
  /** The name's colour, as CSS (see nameTagColour) */
  nameColour: string;
  /** Whether to draw them see-through, as a ghost */
  ghost: boolean;
  /** Their hat, pet, visor and suit pattern, if they chose any */
  look?: CosmeticLook;
}

/** A crewmate on screen. */
interface Drawn {
  figure: CrewFigure;
  tag: Phaser.GameObjects.Text;
  x: number;
  y: number;
  colour: number;
  name: string;
  nameColour: string;
}

/**
 * Adds a floating name tag, in the look of this player's own one.
 *
 * @param scene the scene to draw in
 * @param resolution the text resolution, so it stays sharp at the ship's zoom
 * @returns the tag, anchored at its bottom centre
 */
export function addNameTag(scene: Phaser.Scene, resolution: number): Phaser.GameObjects.Text {
  return scene.add
    .text(0, 0, '', {
      fontFamily: KIT_BODY_FONT,
      fontSize: '34px',
      fontStyle: 'bold',
      stroke: '#1b1730',
      strokeThickness: 9,
      resolution,
    })
    .setOrigin(0.5, 1)
    .setDepth(20);
}

/** The other crewmates in the ship. */
export default class RemoteCrew {
  private readonly _scene: Phaser.Scene;

  private readonly _textResolution: number;

  private readonly _feetBelowBody: number;

  private readonly _drawn = new Map<PlayerID, Drawn>();

  /** The local player's sight (EX-13), which decides how much of each crewmate shows */
  private _sight?: SightMask;

  /** Whether to draw everyone in full (the security monitor is on the screen) */
  private _fullSight = false;

  /**
   * @param scene the ship scene
   * @param textResolution the text resolution for the name tags
   * @param feetBelowBody how far below a position (the body's centre) the feet are, in map pixels
   */
  constructor(scene: Phaser.Scene, textResolution: number, feetBelowBody: number) {
    this._scene = scene;
    this._textResolution = textResolution;
    this._feetBelowBody = feetBelowBody;
  }

  /**
   * Draws this frame: adds crewmates who came aboard, removes those who left (or who must not be
   * seen any more), and moves and poses the rest.
   *
   * @param crew the crewmates to show now
   * @param dtMs milliseconds since the last frame
   * @param tuning the live tuning (figure size and walk speed)
   */
  public update(crew: ReadonlyArray<RemoteCrewmate>, dtMs: number, tuning: CrewTuning): void {
    const shown = new Set(crew.map(each => each.id));
    this._drawn.forEach((drawn, id) => {
      if (!shown.has(id)) {
        this._remove(id, drawn);
      }
    });
    crew.forEach(each => this._draw(each, dtMs, tuning));
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Draws every crewmate (figure and name) through the local player's sight from now on, so they
   * fade out and in at the edge of sight instead of popping.
   *
   * @param sight the local player's sight
   */
  public useSight(sight: SightMask): void {
    this._sight = sight;
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Draws every crewmate in full, through no sight, while the security monitor is on the screen:
   * the pictures show hallways far from the player, where their own sight would hide everyone.
   * The server only sends the crewmates a camera shows, so nothing extra is revealed.
   *
   * @param on whether to ignore the local player's sight
   */
  public setFullSight(on: boolean): void {
    this._fullSight = on;
  }

  /** @returns every crewmate's figure and name in the scene, for the monitor's pictures to show */
  public displayObjects(): ReadonlyArray<Phaser.GameObjects.GameObject> {
    const objects: Phaser.GameObjects.GameObject[] = [];
    this._drawn.forEach(drawn => objects.push(drawn.figure.displayObject, drawn.tag));
    return objects;
  }

  /** Removes every crewmate from the scene. */
  public destroy(): void {
    this._drawn.forEach((drawn, id) => this._remove(id, drawn));
  }

  private _draw(crewmate: RemoteCrewmate, dtMs: number, tuning: CrewTuning): void {
    const known = this._drawn.get(crewmate.id);
    const pose = followTarget(known, crewmate.location, dtMs);
    const drawn = known ?? this._add(crewmate);
    drawn.x = pose.x;
    drawn.y = pose.y;
    if (crewmate.colour !== drawn.colour) {
      drawn.colour = crewmate.colour;
      drawn.figure.setColour(crewmate.colour);
    }
    const feetY = pose.y + this._feetBelowBody;
    drawn.figure.setGhost(crewmate.ghost);
    drawn.figure.setLook(crewmate.look ?? {});
    drawn.figure.update(pose.x, feetY, dtMs, pose.intentX, pose.walking, tuning);
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    const sight = this._fullSight ? fullSight : this._sight?.drawFor(pose) ?? fullSight;
    drawn.figure.setVisible(sight.visible);
    drawn.figure.setSightMask(sight.mask);
    drawn.figure.setAlpha((crewmate.ghost ? REMOTE_GHOST_ALPHA : 1) * sight.alpha);
    if (crewmate.name !== drawn.name) {
      drawn.name = crewmate.name;
      drawn.tag.setText(crewmate.name);
    }
    if (crewmate.nameColour !== drawn.nameColour) {
      drawn.nameColour = crewmate.nameColour;
      drawn.tag.setColor(crewmate.nameColour);
    }
    drawn.tag
      .setVisible(sight.visible)
      .setAlpha((crewmate.ghost ? 0.6 : 1) * sight.alpha)
      .setPosition(
        pose.x,
        feetY - tuning.figureHeightMapPx - drawn.figure.nameLiftPx(tuning.figureHeightMapPx) - 10,
      );
    applySightMask(drawn.tag, sight.mask);
  }

  private _add(crewmate: RemoteCrewmate): Drawn {
    const drawn: Drawn = {
      figure: new CrewFigure(this._scene, crewmate.colour),
      tag: addNameTag(this._scene, this._textResolution),
      x: crewmate.location.x,
      y: crewmate.location.y,
      colour: crewmate.colour,
      name: '',
      nameColour: '',
    };
    this._drawn.set(crewmate.id, drawn);
    return drawn;
  }

  private _remove(id: PlayerID, drawn: Drawn): void {
    drawn.figure.destroy();
    drawn.tag.destroy();
    this._drawn.delete(id);
  }
}
