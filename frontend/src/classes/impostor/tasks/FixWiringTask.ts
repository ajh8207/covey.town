// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The art is the
// switchboard panel from the Graveyard Shift art repo (Job C).
import Phaser from 'phaser';
import FixWiringEngine from './FixWiringEngine';
import { PanelPoint } from './PanelGeometry';
import { ShipTask } from './ShipTask';
import {
  CABLE_THICKNESS,
  plugPart,
  SWITCHBOARD_IN_JACKS,
  SWITCHBOARD_IN_LAMPS,
  SWITCHBOARD_JACK_RADIUS,
  SWITCHBOARD_LAMP_SIZE,
  SWITCHBOARD_OUT_JACKS,
  SWITCHBOARD_OUT_LAMPS,
  switchboardPanel,
  switchboardPowerLamp,
  WIRE_COLOURS,
  WireColour,
} from './SwitchboardPanelLayout';
import {
  createTaskPanelFrame,
  panelColours,
  pointerOnPanel,
  sharpenPanelText,
  smoothTextures,
  TaskPanelFrame,
} from './TaskPanelFrame';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Sounds.
import { playShipSound } from '../audio/SoundBoard';

const ASSET_PATH = '/assets/ui/tasks';
const PANEL_TEXTURE = 'task-switchboard-panel';
const LAMP_UNLIT_TEXTURE = 'task-lamp-unlit';
const LAMP_AMBER_TEXTURE = 'task-lamp-amber';
const INSTRUCTIONS = 'DRAG EACH PLUG TO THE JACK OF ITS COLOUR';

/** How long the panel stays after the last wire goes in, in milliseconds. */
const CLOSE_TIME = 900;

/** How long a "wrong jack" message stays, in milliseconds. */
const WRONG_MESSAGE_TIME = 900;

/** Cable colours, matched to the plug art. */
const cableColours: Record<WireColour, number> = {
  red: 0xe8574a,
  yellow: 0xf2c14e,
  blue: 0x4a6fd8,
  green: 0x5fc9a8,
};

function plugTexture(colour: WireColour): string {
  return `task-plug-${colour}`;
}

function lampTexture(colour: WireColour): string {
  return `task-lamp-${colour}`;
}

/**
 * The Fix Wiring task: drag each coloured plug from the left of the switchboard to the right-hand
 * jack whose lamp has the same colour. One instance per FixWiring station on the map.
 */
export default class FixWiringTask implements ShipTask {
  /** The map station this task belongs to, e.g. FixWiring3. */
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private readonly _engine = new FixWiringEngine();

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the switchboard art. Call it once from the scene's preload().
   *
   * @param scene the scene that will open the task
   */
  public static preload(scene: Phaser.Scene): void {
    scene.load.image(PANEL_TEXTURE, `${ASSET_PATH}/switchboard_panel.png`);
    scene.load.image(LAMP_UNLIT_TEXTURE, `${ASSET_PATH}/lamp_unlit.png`);
    scene.load.image(LAMP_AMBER_TEXTURE, `${ASSET_PATH}/lamp_lit_amber.png`);
    WIRE_COLOURS.forEach(colour => {
      scene.load.image(plugTexture(colour), `${ASSET_PATH}/plug_${colour}.png`);
      scene.load.image(lampTexture(colour), `${ASSET_PATH}/lamp_lit_${colour}.png`);
    });
  }

  public get isOpen(): boolean {
    return this._frame !== undefined;
  }

  public get isCompleted(): boolean {
    return this._isCompleted;
  }

  public open(): void {
    if (this._frame || this._isCompleted) return;
    this._engine.reset();

    const scene = this._scene;
    smoothTextures(scene, [
      PANEL_TEXTURE,
      LAMP_UNLIT_TEXTURE,
      LAMP_AMBER_TEXTURE,
      ...WIRE_COLOURS.flatMap(colour => [plugTexture(colour), lampTexture(colour)]),
    ]);
    const frame = createTaskPanelFrame(scene, {
      panelTexture: PANEL_TEXTURE,
      panel: switchboardPanel,
      title: 'FIX WIRING',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    const lampSize = SWITCHBOARD_LAMP_SIZE * scale;
    const addLamp = (at: PanelPoint, texture: string, size = lampSize) => {
      const point = frame.onScreen(at);
      const lamp = scene.add.image(point.x, point.y, texture).setDisplaySize(size, size);
      container.add(lamp);
      return lamp;
    };
    const outLamps = SWITCHBOARD_OUT_LAMPS.map(at => addLamp(at, LAMP_UNLIT_TEXTURE));
    SWITCHBOARD_IN_LAMPS.forEach((at, j) => addLamp(at, lampTexture(this._engine.rightColours[j])));
    const powerLamp = addLamp(
      switchboardPowerLamp,
      LAMP_UNLIT_TEXTURE,
      switchboardPowerLamp.size * scale,
    );

    const cables = scene.add.graphics();
    const draggedCable = scene.add.graphics();
    container.add([cables, draggedCable]);

    const outJacks = SWITCHBOARD_OUT_JACKS.map(jack => frame.onScreen(jack));
    const inJacks = SWITCHBOARD_IN_JACKS.map(jack => frame.onScreen(jack));
    const thickness = CABLE_THICKNESS * scale;
    const drawCable = (
      graphics: Phaser.GameObjects.Graphics,
      from: PanelPoint,
      to: PanelPoint,
      colour: WireColour,
    ) => {
      const sag = 40 + Math.abs(to.x - from.x) * 0.12;
      const curve = new Phaser.Curves.QuadraticBezier(
        new Phaser.Math.Vector2(from.x, from.y),
        new Phaser.Math.Vector2((from.x + to.x) / 2, Math.max(from.y, to.y) + sag),
        new Phaser.Math.Vector2(to.x, to.y),
      );
      const points = curve.getPoints(32);
      graphics.lineStyle(thickness + 6, 0x2a1e35, 1);
      graphics.strokePoints(points);
      graphics.lineStyle(thickness, cableColours[colour], 1);
      graphics.strokePoints(points);
    };

    const plugs = WIRE_COLOURS.map((colour, i) =>
      scene.add
        .image(outJacks[i].x, outJacks[i].y, plugTexture(colour))
        .setOrigin(plugPart.originX, plugPart.originY)
        .setDisplaySize(plugPart.width * scale, plugPart.height * scale)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true }),
    );
    container.add(plugs);
    // The cable leaves a plug from its back end, a little in from the plug's left edge.
    const backOf = (plug: Phaser.GameObjects.Image): PanelPoint => ({
      x: plug.x - (plugPart.originX * plugPart.width - 10) * scale,
      y: plug.y,
    });

    let dragging: number | undefined;
    plugs.forEach((plug, i) => {
      plug.on('pointerdown', () => {
        if (!this._engine.isConnected(i) && !this._engine.isComplete()) {
          dragging = i;
        }
      });
    });
    const onMove = (pointer: Phaser.Input.Pointer) => {
      if (dragging === undefined) return;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      plugs[dragging].setPosition(at.x, at.y);
      draggedCable.clear();
      drawCable(draggedCable, outJacks[dragging], backOf(plugs[dragging]), WIRE_COLOURS[dragging]);
    };
    const onUp = () => {
      if (dragging === undefined) return;
      const wire = dragging;
      dragging = undefined;
      draggedCable.clear();
      const plug = plugs[wire];
      const reach = SWITCHBOARD_JACK_RADIUS * scale;
      const jack = inJacks.findIndex(at => Math.hypot(at.x - plug.x, at.y - plug.y) <= reach);
      if (jack >= 0 && this._engine.connect(wire, jack)) {
        plug.setPosition(inJacks[jack].x, inJacks[jack].y).disableInteractive();
        playShipSound(scene, 'wirePlug');
        outLamps[wire].setTexture(lampTexture(WIRE_COLOURS[wire]));
        drawCable(cables, outJacks[wire], backOf(plug), WIRE_COLOURS[wire]);
        if (this._engine.isComplete()) {
          this._finish(frame, powerLamp);
        }
        return;
      }
      if (jack >= 0) {
        this._showForAWhile(frame, 'WRONG JACK: MATCH THE LAMP COLOUR', panelColours.coral);
      }
      scene.tweens.add({
        targets: plug,
        x: outJacks[wire].x,
        y: outJacks[wire].y,
        duration: 180,
        ease: 'Quad.Out',
      });
    };
    scene.input.on('pointermove', onMove);
    scene.input.on('pointerup', onUp);
    scene.input.on('pointerupoutside', onUp);
    this._stopListening = () => {
      scene.input.off('pointermove', onMove);
      scene.input.off('pointerup', onUp);
      scene.input.off('pointerupoutside', onUp);
    };

    frame.showStatus(INSTRUCTIONS);
    sharpenPanelText(scene, container);
  }

  public close(): void {
    if (!this._frame) return;
    this._timers.forEach(timer => timer.remove(false));
    this._timers = [];
    this._stopListening?.();
    this._stopListening = undefined;
    this._engine.reset();
    this._scene.tweens.killTweensOf(this._frame.container.list);
    this._frame.container.destroy();
    this._frame = undefined;
  }

  private _finish(frame: TaskPanelFrame, powerLamp: Phaser.GameObjects.Image): void {
    this._isCompleted = true;
    powerLamp.setTexture(LAMP_AMBER_TEXTURE);
    frame.showStatus('WIRING FIXED', panelColours.amber);
    this._timers.push(this._scene.time.delayedCall(CLOSE_TIME, () => this.close()));
  }

  private _showForAWhile(frame: TaskPanelFrame, message: string, colour: string): void {
    frame.showStatus(message, colour);
    this._timers.push(
      this._scene.time.delayedCall(WRONG_MESSAGE_TIME, () => {
        if (!this._engine.isComplete()) {
          frame.showStatus(INSTRUCTIONS);
        }
      }),
    );
  }
}
