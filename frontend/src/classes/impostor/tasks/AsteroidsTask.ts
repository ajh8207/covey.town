// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Phaser from 'phaser';
import { PanelPoint } from './PanelGeometry';
import { ShipTask } from './ShipTask';
import {
  createTaskPanelFrame,
  panelColours,
  pointerOnPanel,
  sharpenPanelText,
  smoothTextures,
  TaskPanelFrame,
} from './TaskPanelFrame';
import CountEngine from './CountEngine';
import { standardPanel } from './MorePanelLayouts';
import { asteroidPanel } from './RemainingPanelLayouts';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Sounds.
import { playShipSound } from '../audio/SoundBoard';

const ASSETS = '/assets/ui/tasks/';
const DISPLAY_FONT = '"Courier New", Courier, monospace';
const PANEL = 'task-asteroids-panel';
const LAMP_OFF = 'task-lamp-unlit';
const LAMP_ON = 'task-lamp-green';

/** How many asteroid pictures there are (asteroid_0.png to asteroid_8.png). */
const ASTEROID_KINDS = 9;

function asteroidTexture(kind: number): string {
  return 'task-asteroid-' + (kind % ASTEROID_KINDS);
}

const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'asteroids_panel.png'],
  [LAMP_OFF, 'lamp_unlit.png'],
  [LAMP_ON, 'lamp_lit_green.png'],
  ...Array.from({ length: ASTEROID_KINDS }, (_, i): [string, string] => [
    asteroidTexture(i),
    'asteroid_' + i + '.png',
  ]),
];

/** How many asteroids must be shot. */
const TARGET = 10;

/** A new asteroid every this many milliseconds. */
const SPAWN_MS = 650;

/** Asteroid speed, in panel pixels per millisecond. */
const SPEED = 0.35;

/** How long a laser shot stays on screen, in milliseconds. */
const LASER_MS = 140;

/** How long the panel stays after the task is done, in milliseconds. */
const CLOSE_TIME = 900;

/** One asteroid crossing the radar: where it goes (panel pixels), its size and its picture. */
interface Rock extends PanelPoint {
  vx: number;
  vy: number;
  size: number;
  spin: number;
  image: Phaser.GameObjects.Image;
}

/**
 * Clear Asteroids (asteroid radar, art kit Job AB): asteroids drift across the radar; click to
 * fire the ship's laser at them until ten are destroyed. Each shot draws a quick beam from the gun
 * at the bottom of the radar to the point clicked.
 */
export default class AsteroidsTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new CountEngine(TARGET);

  private readonly _onShot?: () => void;

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   * @param onShot called on every shot (the ship scene fires the hull cannon outside Weapons)
   */
  constructor(scene: Phaser.Scene, stationName: string, onShot?: () => void) {
    this._scene = scene;
    this.objectName = stationName;
    this._onShot = onShot;
  }

  /**
   * Loads the asteroid radar art and the asteroid pictures. Call it once from the scene's
   * preload().
   *
   * @param scene the scene that will open the task
   */
  public static preload(scene: Phaser.Scene): void {
    TEXTURE_FILES.forEach(([key, file]) => scene.load.image(key, ASSETS + file));
  }

  public get isOpen(): boolean {
    return this._frame !== undefined;
  }

  public get isCompleted(): boolean {
    return this._isCompleted;
  }

  public open(): void {
    if (this._frame || this._isCompleted) return;
    const scene = this._scene;
    smoothTextures(
      scene,
      TEXTURE_FILES.map(([key]) => key),
    );
    const frame = createTaskPanelFrame(scene, {
      panelTexture: PANEL,
      panel: standardPanel,
      title: 'CLEAR ASTEROIDS',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;
    this._engine.reset();

    const radar = asteroidPanel.radar;
    // Rocks enter and leave inside the rim, so none is drawn over the panel around the radar.
    const edge = radar.r - 70;
    const gun = frame.onScreen({ x: radar.x, y: radar.y + radar.r - 20 });
    const displayAt = frame.onScreen(asteroidPanel.display);
    const display = scene.add
      .text(displayAt.x, displayAt.y, '0/' + TARGET, {
        fontFamily: DISPLAY_FONT,
        fontSize: '52px',
        fontStyle: 'bold',
        color: panelColours.amber,
      })
      .setOrigin(0.5);
    const lampAt = frame.onScreen(asteroidPanel.lamp);
    const lamp = scene.add
      .image(lampAt.x, lampAt.y, LAMP_OFF)
      .setDisplaySize(asteroidPanel.lamp.size * scale, asteroidPanel.lamp.size * scale);
    const laser = scene.add.graphics();
    container.add([display, lamp, laser]);

    let rocks: Rock[] = [];
    let sinceSpawn = SPAWN_MS;
    let spawned = 0;
    const spawn = () => {
      const from = Math.random() * Math.PI * 2;
      const to = from + Math.PI + (Math.random() - 0.5);
      const start = { x: radar.x + edge * Math.cos(from), y: radar.y + edge * Math.sin(from) };
      const end = { x: radar.x + edge * Math.cos(to), y: radar.y + edge * Math.sin(to) };
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      const size = 70 + Math.random() * 50;
      const image = scene.add.image(0, 0, asteroidTexture(spawned));
      image.setScale((size * scale) / Math.max(image.width, image.height));
      container.add(image);
      container.bringToTop(laser);
      spawned += 1;
      rocks.push({
        ...start,
        vx: ((end.x - start.x) / length) * SPEED,
        vy: ((end.y - start.y) / length) * SPEED,
        size,
        spin: (Math.random() - 0.5) * 0.004,
        image,
      });
    };
    const onUpdate = (_time: number, delta: number) => {
      // close() can run earlier in the same update step, after which this still fires once.
      if (this._isCompleted || !this._frame) return;
      sinceSpawn += delta;
      if (sinceSpawn >= SPAWN_MS) {
        sinceSpawn = 0;
        spawn();
      }
      rocks = rocks.filter(rock => {
        rock.x += rock.vx * delta;
        rock.y += rock.vy * delta;
        if (Math.hypot(rock.x - radar.x, rock.y - radar.y) > edge + 1) {
          rock.image.destroy();
          return false;
        }
        const at = frame.onScreen(rock);
        rock.image.setPosition(at.x, at.y);
        rock.image.rotation += rock.spin * delta;
        return true;
      });
    };
    const fire = (target: PanelPoint) => {
      laser.clear();
      laser.lineStyle(14 * scale, 0xf5a54a, 0.45);
      laser.lineBetween(gun.x, gun.y, target.x, target.y);
      laser.lineStyle(5 * scale, 0xf4e6c8, 1);
      laser.lineBetween(gun.x, gun.y, target.x, target.y);
      laser.fillStyle(0xf5a54a, 0.9);
      laser.fillCircle(gun.x, gun.y, 16 * scale);
      this._timers.push(scene.time.delayedCall(LASER_MS, () => laser.clear()));
      playShipSound(scene, 'laserShot');
      this._onShot?.();
    };
    const onDown = (pointer: Phaser.Input.Pointer) => {
      if (this._isCompleted) return;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      const centre = frame.onScreen(radar);
      if (Math.hypot(at.x - centre.x, at.y - centre.y) > radar.r * scale) return;
      fire(at);
      const hit = rocks.find(rock => {
        const r = frame.onScreen(rock);
        return Math.hypot(r.x - at.x, r.y - at.y) <= (rock.size / 2 + 14) * scale;
      });
      if (!hit) return;
      playShipSound(scene, 'asteroidHit');
      rocks = rocks.filter(rock => rock !== hit);
      scene.tweens.add({
        targets: hit.image,
        scale: hit.image.scale * 1.6,
        alpha: 0,
        duration: 220,
        onComplete: () => hit.image.destroy(),
      });
      this._engine.add();
      display.setText(this._engine.count + '/' + TARGET);
      if (this._engine.isComplete()) {
        lamp.setTexture(LAMP_ON);
        this._isCompleted = true;
        frame.showStatus('ASTEROIDS CLEARED', panelColours.amber);
        this._timers.push(scene.time.delayedCall(CLOSE_TIME, () => this.close()));
      }
    };
    scene.input.on('pointerdown', onDown);
    scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    this._stopListening = () => {
      scene.input.off('pointerdown', onDown);
      scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
    };
    frame.showStatus('CLICK TO FIRE. DESTROY ' + TARGET + ' ASTEROIDS');
    sharpenPanelText(scene, container);
  }

  /** Hides the panel and starts the task over. */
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
}
