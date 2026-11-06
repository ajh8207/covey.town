// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Phaser from 'phaser';
import HoldEngine from './HoldEngine';
import { ShipTask } from './ShipTask';

/** How long the scan takes, in milliseconds. */
const SCAN_MS = 8000;

/** How long the "scan complete" message stays, in milliseconds. */
const CLOSE_TIME = 900;

/** How many rings rise at once, and how long one takes to rise, in milliseconds. */
const RINGS = 3;
const RING_RISE_MS = 1500;

/** Where the rings start below the player's position, and how far up they go (map px). */
const RING_FLOOR = 40;
const RING_HEIGHT = 195;

const LABEL_FONT = 'Inter, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/**
 * Submit Scan (MedBay scanner pad): the ship scene walks the player to the middle of the pad,
 * then rings of light rise around them for eight seconds. For now only this player sees it;
 * showing it to everyone needs other players in the ship scene and a server event.
 */
export default class ScanTask implements ShipTask {
  /** The map station this task belongs to. */
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private readonly _player: () => { x: number; y: number };

  private readonly _engine = new HoldEngine(SCAN_MS);

  private _beam?: Phaser.GameObjects.Graphics;

  private _label?: Phaser.GameObjects.Text;

  private _timer?: Phaser.Time.TimerEvent;

  private _stopListening?: () => void;

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   * @param player where the player is now (the beam follows the player's position)
   */
  constructor(scene: Phaser.Scene, stationName: string, player: () => { x: number; y: number }) {
    this._scene = scene;
    this.objectName = stationName;
    this._player = player;
  }

  public get isOpen(): boolean {
    return this._beam !== undefined;
  }

  public get isCompleted(): boolean {
    return this._isCompleted;
  }

  public open(): void {
    if (this._beam || this._isCompleted) return;
    const scene = this._scene;
    this._engine.reset();
    this._engine.hold();
    const beam = scene.add.graphics().setDepth(700);
    const resolution = (scene.registry.get('textResolution') as number | undefined) ?? 1;
    const label = scene.add
      .text(0, 0, '', {
        fontFamily: LABEL_FONT,
        fontSize: '40px',
        fontStyle: 'bold',
        color: '#f4e6c8',
        stroke: '#2a1e35',
        strokeThickness: 8,
        resolution,
      })
      .setOrigin(0.5)
      .setDepth(701);
    this._beam = beam;
    this._label = label;
    const onUpdate = (time: number) => {
      // close() can run earlier in the same update step (a timer, or ESC), after which this
      // listener still fires once.
      if (!this._beam) return;
      const at = this._player();
      beam.clear();
      // A fixed ring on the floor, and rings that rise from the feet to above the head.
      beam.lineStyle(8, 0x7fc8b8, 0.9);
      beam.strokeEllipse(at.x, at.y + RING_FLOOR, 230, 80);
      for (let ring = 0; ring < RINGS; ring += 1) {
        const rise = (time / RING_RISE_MS + ring / RINGS) % 1;
        beam.lineStyle(10, 0x7fc8b8, 1 - rise * 0.75);
        beam.strokeEllipse(at.x, at.y + RING_FLOOR - rise * RING_HEIGHT, 190, 62);
      }
      label.setPosition(at.x, at.y - 230);
      const done = this._engine.isComplete();
      label.setText(
        done ? 'SCAN COMPLETE' : 'SCANNING ' + Math.floor(this._engine.progress() * 100) + '%',
      );
      if (done && !this._isCompleted) {
        this._isCompleted = true;
        this._timer = scene.time.delayedCall(CLOSE_TIME, () => this.close());
      }
    };
    scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    this._stopListening = () => scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
  }

  /** Stops the scan; a scan that did not finish starts over next time. */
  public close(): void {
    if (!this._beam) return;
    this._timer?.remove(false);
    this._timer = undefined;
    this._stopListening?.();
    this._stopListening = undefined;
    this._engine.reset();
    this._beam.destroy();
    this._label?.destroy();
    this._beam = undefined;
    this._label = undefined;
  }
}
