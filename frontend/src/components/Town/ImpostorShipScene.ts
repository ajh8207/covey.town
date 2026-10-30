// LLM link: https://chatgpt.com/share/6ad40bf8-6d2c-83ea-bf68-7a6772cb09c6
import Phaser from 'phaser';
import TownController from '../../classes/TownController';
import UnlockManifoldsTask from '../../classes/impostor/tasks/UnlockManifoldsTask';

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * How fast the player walks in the ship, as a Matter velocity (pixels per physics step). Named so
 * the server-side speed check (DS-6) can be given the same limit.
 */
export const SHIP_MOVEMENT_SPEED = 4;

export default class ImpostorShipScene extends Phaser.Scene {
  /**
   * Creates the impostor ship scene with the key `impostorShip`.
   */
  constructor() {
    super({
      key: 'impostorShip',
      physics: {
        matter: {
          gravity: { x: 0, y: 0 },
          debug: false,
        },
      },
    });
  }

  private _townController!: TownController;

  private _unlockManifoldsTask!: UnlockManifoldsTask;

  private _player!: Phaser.Physics.Matter.Sprite;

  private _taskX = 0;

  private _taskY = 0;

  private _interactionPrompt!: Phaser.GameObjects.Text;

  private _interactKey!: Phaser.Input.Keyboard.Key;

  private _keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };

  /**
   * Initializes the scene with the existing town controller.
   *
   * @param data - The data passed when launching the scene,
   * including the town controller instance.
   */
  init(data: { townController: TownController }): void {
    this._townController = data?.townController;
  }

  /**
   * Preloads the assets needed for the impostor ship scene, including
   * the Skeld background image and the tilemap JSON file.
   */
  preload(): void {
    this.load.image('skeld-bg', '/assets/ship/The_Skeld_map.jpg');
    this.load.tilemapTiledJSON('skeld-map', '/assets/maps/skeld.json');
  }

  /**
   * Creates the impostor ship scene, including the layer and
   * collision boundaries, and ESC key handler.
   *
   * Pressing ESC stops this scene, unpauses the town controller,
   * resumes the town and CoveyBoard scenes
   */
  create(): void {
    this.cameras.main.setBackgroundColor('#30343b');
    this._unlockManifoldsTask = new UnlockManifoldsTask(this);
    const map = this.make.tilemap({ key: 'skeld-map' });
    // Display the complete map as one image.
    const background = this.add.image(0, 0, 'skeld-bg').setOrigin(0, 0);

    // Use the image dimensions for the camera bounds.
    const mapWidth = background.width;
    const mapHeight = background.height;
    const taskObject = map.objects
      .flatMap(layer => layer.objects)
      .find(object => object.name === 'UnlockManifolds');

    if (!taskObject || taskObject.x === undefined || taskObject.y === undefined) {
      throw new Error('UnlockManifolds object not found in skeld.json');
    }

    this._taskX = taskObject.x;
    this._taskY = taskObject.y;

    this._interactionPrompt = this.add
      .text(this._taskX, this._taskY - 100, 'Press [E] to interact', {
        fontSize: '32px',
        color: '#ffffff',
        backgroundColor: '#111827',
        padding: { x: 12, y: 8 },
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(500)
      .setVisible(false);
    // Using the original Covey.Town character sprite
    this._player = this.matter.add.sprite(450, 300, 'atlas', 'misa-front');

    this._player.setScale(3);
    this._player.setFixedRotation();
    this._player.setFriction(0, 0, 0);
    this._player.setBounce(0);

    const playerBody = this._player.body as MatterJS.BodyType;
    this.matter.body.setInertia(playerBody, Infinity);

    const spawnObject = map.objects
      .flatMap(layer => layer.objects)
      .find(object => object.name === 'SpawnSeat1');

    if (!spawnObject || spawnObject.x === undefined || spawnObject.y === undefined) {
      throw new Error('SpawnSeat1 object not found in skeld.json');
    }

    this._player.setPosition(spawnObject.x, spawnObject.y);
    // WASD controls.
    const keyboard = this.input.keyboard;
    if (!keyboard) {
      throw new Error('Keyboard input is unavailable');
    }
    this._interactKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this._keys = keyboard.addKeys('W,A,S,D') as {
      W: Phaser.Input.Keyboard.Key;
      A: Phaser.Input.Keyboard.Key;
      S: Phaser.Input.Keyboard.Key;
      D: Phaser.Input.Keyboard.Key;
    };
    const collisionLayer = map.getObjectLayer('Collision');

    if (collisionLayer === null) {
      console.warn('Collision layer not found in the tilemap.');
    }

    collisionLayer?.objects.forEach(obj => {
      if (!obj.polygon) {
        console.warn('Collision object does not have a polygon:', obj);
        return;
      }

      const x = obj.x ?? 0;
      const y = obj.y ?? 0;
      const angle = Phaser.Math.DegToRad(obj.rotation ?? 0);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      // Convert Tiled points to rotated world coordinates.
      const vertices = obj.polygon.map(point => {
        const px = point.x ?? 0;
        const py = point.y ?? 0;

        return {
          x: x + px * cos - py * sin,
          y: y + px * sin + py * cos,
        };
      });
      // Calculate the polygon's area centroid.
      let area2 = 0;
      let centroidX = 0;
      let centroidY = 0;

      for (let i = 0; i < vertices.length; i++) {
        const current = vertices[i];
        const next = vertices[(i + 1) % vertices.length];
        const cross = current.x * next.y - next.x * current.y;

        area2 += cross;
        centroidX += (current.x + next.x) * cross;
        centroidY += (current.y + next.y) * cross;
      }

      centroidX /= 3 * area2;
      centroidY /= 3 * area2;

      const body = this.matter.add.fromVertices(
        centroidX,
        centroidY,
        [vertices],
        {
          isStatic: true,
          friction: 0,
          restitution: 0,
        },
        true,
        0.01,
        10,
      );

      if (body) {
        // Align the body's bounding box with the polygon's bounding box
        const xs = vertices.map(v => v.x);
        const ys = vertices.map(v => v.y);
        const expectedCenterX = (Math.min(...xs) + Math.max(...xs)) / 2;
        const expectedCenterY = (Math.min(...ys) + Math.max(...ys)) / 2;

        const actualCenterX = (body.bounds.min.x + body.bounds.max.x) / 2;
        const actualCenterY = (body.bounds.min.y + body.bounds.max.y) / 2;

        this.matter.body.setPosition(
          body,
          {
            x: body.position.x + (expectedCenterX - actualCenterX),
            y: body.position.y + (expectedCenterY - actualCenterY),
          },
          true,
        );
      }
    });

    const camera = this.cameras.main;
    camera.setBounds(0, 0, mapWidth, mapHeight);
    camera.setZoom(0.4);
    camera.startFollow(this._player, true);

    this.input.keyboard?.once('keydown-ESC', () => {
      this.scene.stop('impostorShip');
      this._townController.unPause();
      this.scene.resume('coveyBoard');
      this.scene.resume('town');
    });
  }

  /**
   * Updates the player's position based on keyboard input (WASD)
   * and applies velocity to the player's Matter.js body.
   * This method is called on every game tick.
   */
  update(): void {
    if (this._unlockManifoldsTask.isOpen) {
      const body = this._player.body as MatterJS.BodyType;
      this.matter.body.setVelocity(body, { x: 0, y: 0 });
      return;
    }

    const distance = Phaser.Math.Distance.Between(
      this._player.x,
      this._player.y,
      this._taskX,
      this._taskY,
    );

    const inRange = distance <= 180;

    this._interactionPrompt.setVisible(
      inRange && !this._unlockManifoldsTask.isOpen && !this._unlockManifoldsTask.isCompleted,
    );

    if (inRange && Phaser.Input.Keyboard.JustDown(this._interactKey)) {
      this._unlockManifoldsTask.open();
      return;
    }

    const body = this._player.body as MatterJS.BodyType;

    let dx = 0;
    let dy = 0;

    if (this._keys.A.isDown) dx -= 1;
    if (this._keys.D.isDown) dx += 1;
    if (this._keys.W.isDown) dy -= 1;
    if (this._keys.S.isDown) dy += 1;

    if (dx !== 0 || dy !== 0) {
      const length = Math.sqrt(dx * dx + dy * dy);
      dx /= length;
      dy /= length;
    }

    this.matter.body.setVelocity(body, {
      x: dx * SHIP_MOVEMENT_SPEED,
      y: dy * SHIP_MOVEMENT_SPEED,
    });
    if (dx < 0) {
      this._player.anims.play('misa-left-walk', true);
    } else if (dx > 0) {
      this._player.anims.play('misa-right-walk', true);
    } else if (dy < 0) {
      this._player.anims.play('misa-back-walk', true);
    } else if (dy > 0) {
      this._player.anims.play('misa-front-walk', true);
    } else {
      this._player.anims.stop();
      this._player.setTexture('atlas', 'misa-front');
    }
  }
}
