// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The ship map, in two looks. Pressing M opens the blueprint: every room and hallway flat (blue
// for a Crewmate, red for an Impostor) with black outlines and white room names, on a
// see-through panel, a mark on each station of this player's tasks still to do, and a dot where
// they are. The admin table in Admin opens the admin map: an X-ray green screen with a grid,
// glowing room outlines, and one colourless crewmate icon per player in each room, as in the
// genre (how many, never who).
import Phaser from 'phaser';
import { KIT_BODY_FONT, KIT_DISPLAY_FONT, bakeTexture } from './KitStyle';
import {
  BlueprintShape,
  RoomHeadcount,
  TaskMarker,
  adminMapColours,
  blueprintColours,
} from './ShipBlueprint';

/** The blueprint is drawn this many pixels wide, then scaled to fit the screen. */
const MAP_DRAW_WIDTH = 1600;

/** Room between the panel's edge and the blueprint, and the height of the title row. */
const PANEL_PAD = 36;
const TITLE_HEIGHT = 64;

/** The share of the screen the panel may take. */
const FIT_WIDTH = 0.9;
const FIT_HEIGHT = 0.86;

/** Text is drawn large and scaled down, so it stays sharp. */
const TEXT_RESOLUTION = 2;

/** The outlines' thickness on the blueprint, and on the admin map. */
const LINE_WIDTH = 7;
const ADMIN_LINE_WIDTH = 5;

/** The admin map's grid spacing, in panel pixels. */
const GRID_STEP = 40;

/** The colour of the task marks. */
const MARK_YELLOW = 0xffd23f;
const MARK_INK = 0x1b1730;

/** The admin map's text and crew icons. */
const ADMIN_TEXT = '#c8ffd8';
const ADMIN_ICON = 0xc8ffd8;

/** How the crew icons of one room are laid out: this many to a row, this far apart. */
const CROWD_ROW = 4;
const CROWD_GAP_X = 34;
const CROWD_GAP_Y = 42;

/** The two looks: the M blueprint, or the admin table's live headcount. */
export type ShipMapMode = 'plan' | 'admin';

/** Where this player is, and their suit colour. */
export interface MapPlayer {
  x: number;
  y: number;
  colour: number;
}

/** What the map shows while it is open. */
export interface ShipMapView {
  /** Whether this player is an Impostor in a running match (the red blueprint) */
  impostor: boolean;
  /** This player's stations still to do (the blueprint only) */
  markers: ReadonlyArray<TaskMarker>;
  /** Where this player is (the blueprint only) */
  me: MapPlayer;
  /** How many crewmates are in each room (the admin map only) */
  headcounts?: ReadonlyArray<RoomHeadcount>;
}

/**
 * The ship map. Each look is drawn once into textures (the room shapes never change); only the
 * marks, the dot and the crew icons are redrawn, and only when they change.
 */
export default class ShipMap {
  private readonly _scene: Phaser.Scene;

  private readonly _shapes: ReadonlyArray<BlueprintShape>;

  private readonly _scale: number;

  private readonly _mapHeight: number;

  private readonly _root: Phaser.GameObjects.Container;

  private readonly _marks: Phaser.GameObjects.Container;

  private readonly _crowd: Phaser.GameObjects.Container;

  private readonly _markKey: string;

  private readonly _iconKey: string;

  private readonly _title: Phaser.GameObjects.Text;

  private readonly _hint: Phaser.GameObjects.Text;

  private readonly _labels: Phaser.GameObjects.Text[];

  /** This player's dot (tinted their colour), its white ring and the YOU label. */
  private readonly _me: Phaser.GameObjects.Image;

  private readonly _meRing: Phaser.GameObjects.Image;

  private readonly _meLabel: Phaser.GameObjects.Text;

  private _panel?: Phaser.GameObjects.Image;

  private _blueprint?: Phaser.GameObjects.Image;

  private _mode: ShipMapMode = 'plan';

  private _style?: string;

  private _marksKey = '';

  private _crowdKey = '';

  /**
   * @param scene the ship scene
   * @param shapes the rooms and hallways to draw
   * @param mapSize the ship map's size, in map pixels
   */
  public constructor(
    scene: Phaser.Scene,
    shapes: ReadonlyArray<BlueprintShape>,
    mapSize: { width: number; height: number },
  ) {
    this._scene = scene;
    this._shapes = shapes;
    this._scale = MAP_DRAW_WIDTH / Math.max(1, mapSize.width);
    this._mapHeight = Math.round(mapSize.height * this._scale);
    const linear = Phaser.Textures.FilterMode.LINEAR;
    this._markKey = bakeTexture(scene, 'ship-map-mark', 44, 44, linear, pen => {
      pen.fillStyle(MARK_YELLOW, 1);
      pen.fillCircle(22, 22, 18);
      pen.lineStyle(4, MARK_INK, 1);
      pen.strokeCircle(22, 22, 18);
      pen.fillStyle(MARK_INK, 1);
      pen.fillRoundedRect(19, 10, 6, 15, 3);
      pen.fillCircle(22, 31, 3.5);
    });
    // A plain crewmate, white so it can be tinted: body, backpack and a dark visor. No colour,
    // so the admin map shows how many are in a room but never who.
    this._iconKey = bakeTexture(scene, 'ship-map-crew-icon', 40, 46, linear, pen => {
      pen.fillStyle(0xffffff, 1);
      pen.fillRoundedRect(2, 16, 10, 18, 4);
      pen.fillRoundedRect(8, 4, 28, 36, 13);
      pen.fillRoundedRect(10, 34, 10, 10, 3);
      pen.fillRoundedRect(24, 34, 10, 10, 3);
      pen.fillStyle(0x063d1c, 1);
      pen.fillRoundedRect(20, 11, 16, 10, 5);
    });
    const meKey = bakeTexture(scene, 'ship-map-me', 40, 40, linear, pen => {
      pen.fillStyle(0xffffff, 1);
      pen.fillCircle(20, 20, 13);
    });
    // A white ring with a dark edge, so this player never looks like a yellow task mark.
    const ringKey = bakeTexture(scene, 'ship-map-me-ring', 64, 64, linear, pen => {
      pen.lineStyle(12, 0x07080d, 1);
      pen.strokeCircle(32, 32, 20);
      pen.lineStyle(6, 0xffffff, 1);
      pen.strokeCircle(32, 32, 20);
    });
    this._meRing = scene.add.image(0, 0, ringKey);
    this._meLabel = scene.add
      .text(0, 0, 'YOU', {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '22px',
        color: '#ffffff',
        stroke: '#07080d',
        strokeThickness: 6,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5, 1);
    scene.tweens.add({
      targets: this._meRing,
      scale: { from: 1, to: 1.25 },
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this._marks = scene.add.container(0, 0);
    this._crowd = scene.add.container(0, 0);
    this._me = scene.add.image(0, 0, meKey);
    this._title = scene.add.text(PANEL_PAD, 18, '', {
      fontFamily: KIT_DISPLAY_FONT,
      fontSize: '34px',
      color: '#ffffff',
      resolution: TEXT_RESOLUTION,
    });
    this._hint = scene.add
      .text(MAP_DRAW_WIDTH + PANEL_PAD, 26, '', {
        fontFamily: KIT_BODY_FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffffff',
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(1, 0);
    this._labels = shapes
      .filter(shape => shape.label)
      .map(shape => {
        const [x, y] = this._toPanel(shape.labelAt);
        return scene.add
          .text(x, y, shape.label ?? '', {
            fontFamily: KIT_DISPLAY_FONT,
            fontSize: '26px',
            color: '#ffffff',
            stroke: '#07080d',
            strokeThickness: 6,
            resolution: TEXT_RESOLUTION,
          })
          .setOrigin(0.5);
      });
    this._root = scene.add
      .container(0, 0, [
        this._title,
        this._hint,
        ...this._labels,
        this._crowd,
        this._marks,
        this._meRing,
        this._me,
        this._meLabel,
      ])
      .setScrollFactor(0)
      .setDepth(1000)
      .setVisible(false);
  }

  /** True while the map is open. */
  public get isOpen(): boolean {
    return this._root.visible;
  }

  /** Which look the map has now. */
  public get mode(): ShipMapMode {
    return this._mode;
  }

  /**
   * Opens the map in one of its looks.
   *
   * @param mode the blueprint (M) or the admin map (the admin table)
   */
  public open(mode: ShipMapMode): void {
    this._mode = mode;
    this._root.setVisible(true);
  }

  /** Opens the blueprint if the map is closed, and closes the map if it is open. */
  public toggle(): void {
    if (this._root.visible) {
      this.close();
    } else {
      this.open('plan');
    }
  }

  /** Closes the map. */
  public close(): void {
    this._root.setVisible(false);
  }

  /**
   * Redraws what changed while the map is open: the look, the task marks and the dot (the
   * blueprint), or the crew icons (the admin map).
   *
   * @param view what to show
   */
  public update(view: ShipMapView): void {
    if (!this._root.scene || !this._root.visible) {
      return;
    }
    const admin = this._mode === 'admin';
    let style = 'blue';
    if (admin) {
      style = 'admin';
    } else if (view.impostor) {
      style = 'red';
    }
    if (style !== this._style) {
      this._style = style;
      this._drawLook(style);
    }
    this._marks.setVisible(!admin);
    [this._me, this._meRing, this._meLabel].forEach(part => part.setVisible(!admin));
    this._crowd.setVisible(admin);
    if (admin) {
      this._drawCrowd(view.headcounts ?? []);
    } else {
      const key = view.markers.map(mark => mark.station).join(',');
      if (key !== this._marksKey) {
        this._marksKey = key;
        this._drawMarks(view.markers);
      }
      const [x, y] = this._toPanel(view.me);
      this._me.setPosition(x, y).setTint(view.me.colour);
      this._meRing.setPosition(x, y);
      this._meLabel.setPosition(x, y - 26);
    }
    this._place();
  }

  /** Removes the map from the scene. */
  public destroy(): void {
    this._scene.tweens.killTweensOf(this._marks.list);
    this._scene.tweens.killTweensOf(this._meRing);
    this._root.destroy();
  }

  /** A map position, in the panel's pixels. */
  private _toPanel(point: { x: number; y: number }): [number, number] {
    return [PANEL_PAD + point.x * this._scale, TITLE_HEIGHT + PANEL_PAD + point.y * this._scale];
  }

  /** Draws one look's panel and rooms (once each), and sets its title, hint and name colours. */
  private _drawLook(style: string): void {
    const admin = style === 'admin';
    const colours = admin ? adminMapColours : blueprintColours(style === 'red');
    const linear = Phaser.Textures.FilterMode.LINEAR;
    const width = MAP_DRAW_WIDTH + PANEL_PAD * 2;
    const height = this._mapHeight + PANEL_PAD * 2 + TITLE_HEIGHT;
    const panelKey = bakeTexture(
      this._scene,
      `ship-map-panel-${style}`,
      width,
      height,
      linear,
      pen => {
        pen.fillStyle(colours.panel, 1);
        pen.fillRoundedRect(0, 0, width, height, 28);
        if (admin) {
          // The X-ray screen's grid.
          pen.lineStyle(2, 0x1d6b37, 0.75);
          for (let x = GRID_STEP; x < width; x += GRID_STEP) {
            pen.lineBetween(x, 8, x, height - 8);
          }
          for (let y = GRID_STEP; y < height; y += GRID_STEP) {
            pen.lineBetween(8, y, width - 8, y);
          }
        }
        pen.lineStyle(5, colours.panelEdge, 1);
        pen.strokeRoundedRect(3, 3, width - 6, height - 6, 26);
      },
    );
    const lineWidth = admin ? ADMIN_LINE_WIDTH : LINE_WIDTH;
    const pad = LINE_WIDTH;
    const mapKey = bakeTexture(
      this._scene,
      `ship-map-rooms-${style}`,
      MAP_DRAW_WIDTH + pad * 2,
      this._mapHeight + pad * 2,
      linear,
      pen => {
        // Hallways first, so the rooms' outlines sit on top where they meet.
        [...this._shapes]
          .sort((a, b) => Number(b.hallway) - Number(a.hallway))
          .forEach(shape => {
            const points = shape.points.map(
              p => new Phaser.Math.Vector2(pad + p.x * this._scale, pad + p.y * this._scale),
            );
            pen.fillStyle(shape.hallway ? colours.hallway : colours.room, admin ? 0.8 : 1);
            pen.fillPoints(points, true);
            pen.lineStyle(lineWidth, colours.line, 1);
            pen.strokePoints(points, true, true);
          });
      },
    );
    this._panel?.destroy();
    this._blueprint?.destroy();
    this._panel = this._scene.add
      .image(0, 0, panelKey)
      .setOrigin(0, 0)
      .setAlpha(admin ? 0.94 : 0.82);
    this._blueprint = this._scene.add
      .image(PANEL_PAD - pad, TITLE_HEIGHT + PANEL_PAD - pad, mapKey)
      .setOrigin(0, 0);
    this._root.addAt([this._panel, this._blueprint], 0);
    const textColour = admin ? ADMIN_TEXT : '#ffffff';
    this._title.setText(admin ? 'ADMIN' : 'SHIP MAP').setColor(textColour);
    this._hint
      .setText(admin ? 'LIVE CREW COUNT      E  CLOSE' : '!  YOUR TASKS      M  CLOSE')
      .setColor(textColour);
    this._labels.forEach(label => label.setColor(textColour));
  }

  /** Puts a pulsing mark on each station still to do. */
  private _drawMarks(markers: ReadonlyArray<TaskMarker>): void {
    this._scene.tweens.killTweensOf(this._marks.list);
    this._marks.removeAll(true);
    markers.forEach((marker, index) => {
      const [x, y] = this._toPanel(marker.at);
      const mark = this._scene.add.image(x, y, this._markKey);
      this._marks.add(mark);
      this._scene.tweens.add({
        targets: mark,
        scale: { from: 1, to: 1.22 },
        duration: 620,
        yoyo: true,
        repeat: -1,
        delay: (index % 4) * 120,
        ease: 'Sine.InOut',
      });
    });
  }

  /** Puts one colourless crewmate icon per player in the middle of each room, below its name. */
  private _drawCrowd(headcounts: ReadonlyArray<RoomHeadcount>): void {
    const key = headcounts.map(room => `${room.name}:${room.count}`).join(',');
    if (key === this._crowdKey) {
      return;
    }
    this._crowdKey = key;
    this._crowd.removeAll(true);
    headcounts.forEach(room => {
      const [x, y] = this._toPanel(room.at);
      const rows = Math.ceil(room.count / CROWD_ROW);
      for (let i = 0; i < room.count; i += 1) {
        const row = Math.floor(i / CROWD_ROW);
        const inRow = row === rows - 1 ? room.count - row * CROWD_ROW : CROWD_ROW;
        const column = i % CROWD_ROW;
        const iconX = x + (column - (inRow - 1) / 2) * CROWD_GAP_X;
        const iconY = y + 40 + row * CROWD_GAP_Y;
        this._crowd.add(this._scene.add.image(iconX, iconY, this._iconKey).setTint(ADMIN_ICON));
      }
    });
  }

  /** Centres the panel in the view, as large as fits (converted back by the camera zoom). */
  private _place(): void {
    const camera = this._scene.cameras.main;
    const width = MAP_DRAW_WIDTH + PANEL_PAD * 2;
    const height = this._mapHeight + PANEL_PAD * 2 + TITLE_HEIGHT;
    const fit = Math.min((camera.width * FIT_WIDTH) / width, (camera.height * FIT_HEIGHT) / height);
    const left = (camera.width - width * fit) / 2;
    const top = (camera.height - height * fit) / 2;
    const middleX = camera.width / 2;
    const middleY = camera.height / 2;
    this._root
      .setPosition(
        middleX + (left - middleX) / camera.zoom,
        middleY + (top - middleY) / camera.zoom,
      )
      .setScale(fit / camera.zoom);
  }
}
