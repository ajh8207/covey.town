// LLM link: https://chatgpt.com/share/6ad40bf8-6d2c-83ea-bf68-7a6772cb09c6
import Phaser from 'phaser';
import TownController from '../../classes/TownController';
import UnlockManifoldsTask from '../../classes/impostor/tasks/UnlockManifoldsTask';
import ImpostorSessionController from '../../classes/interactable/ImpostorSessionController';
import { isImpostorArea } from '../../types/TypeUtils';
import TownGameScene from './TownGameScene';

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * How fast the player walks in the ship, as a Matter velocity (pixels per physics step). Named so
 * the server-side speed check (DS-6) can be given the same limit.
 */
export const SHIP_MOVEMENT_SPEED = 4;

const HUD_FONT =
  'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const HUD_RES = 3;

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

  private _sessionController?: ImpostorSessionController;

  private _unlockManifoldsTask!: UnlockManifoldsTask;

  private _player!: Phaser.Physics.Matter.Sprite;

  private _spawnX = 0;

  private _spawnY = 0;

  private _lastGameStatus?: string;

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

  private _lobbyHUD?: Phaser.GameObjects.Container;

  private _leaveConfirmDialog?: Phaser.GameObjects.Container;

  private _isPausedForDialog = false;

  private _isLeaving = false;

  private _gameUpdatedListener?: () => void;

  private _toastNotice?: Phaser.GameObjects.Container;

  /**
   * Initializes the scene with the existing town controller.
   *
   * @param data - The data passed when launching the scene,
   * including the town controller instance and optional session controller.
   */
  init(data: {
    townController: TownController;
    sessionController?: ImpostorSessionController;
  }): void {
    this._townController = data?.townController;
    this._sessionController = data?.sessionController;
    if (!this._sessionController && this._townController) {
      this._sessionController = this._townController.gameAreas.find(c =>
        isImpostorArea(c.toInteractableAreaModel()),
      ) as ImpostorSessionController | undefined;
    }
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
    if (this._townController.paused) {
      this._townController.unPause();
    }
    this.cameras.main.setBackgroundColor('#30343b');
    this._unlockManifoldsTask = new UnlockManifoldsTask(this, () => {
      this._sessionController?.completeTask('UnlockManifolds').catch(err => {
        console.error('Error completing task:', err);
      });
    });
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
        fontFamily: HUD_FONT,
        fontSize: '32px',
        color: '#ffffff',
        backgroundColor: '#111827',
        padding: { x: 12, y: 8 },
        fontStyle: 'bold',
        resolution: HUD_RES,
      })
      .setOrigin(0.5)
      .setDepth(500)
      .setVisible(false);
    // Using the original Covey.Town character sprite
    this._player = this.matter.add.sprite(450, 300, 'atlas', 'misa-front');

    this._player.setScale(3);
    // AI assistance: written with Claude Code, prompted by Kush; see docs/ship-art-v2/README.md.
    // The sprite frame is 32 x 64 but the character fills only its bottom 43 rows, so the default
    // body keeps a 63 px empty box above the head and stops players short of north walls. Collide
    // with the lower body only, and draw the sprite so its feet stay on the body.
    this._player.setRectangle(72, 78);
    this._player.setOrigin(0.5, 0.797);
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

    this._spawnX = spawnObject.x;
    this._spawnY = spawnObject.y;
    this.resetPlayerToSpawn();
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

    this._createLobbyHUD();

    this._gameUpdatedListener = () => {
      this._updateLobbyHUD();
    };
    const onExitShip = () => {
      this._leaveShip();
    };
    this._sessionController?.addListener('gameUpdated', this._gameUpdatedListener);
    this._sessionController?.addListener('playersChange', this._gameUpdatedListener);
    this._townController?.addListener('interactableAreasChanged', this._gameUpdatedListener);
    this._townController?.addListener('exitImpostorShip', onExitShip);

    this.events.once('shutdown', () => {
      this._townController?.removeListener('exitImpostorShip', onExitShip);
      if (this._gameUpdatedListener) {
        if (this._sessionController) {
          this._sessionController.removeListener('gameUpdated', this._gameUpdatedListener);
          this._sessionController.removeListener('playersChange', this._gameUpdatedListener);
        }
        this._townController?.removeListener('interactableAreasChanged', this._gameUpdatedListener);
        this._gameUpdatedListener = undefined;
      }
      this._closeLeaveConfirmDialog();
      if (this._toastNotice) {
        this._toastNotice.destroy();
        this._toastNotice = undefined;
      }
      if (this._lobbyHUD) {
        this._lobbyHUD.destroy();
        this._lobbyHUD = undefined;
      }
    });

    this.input.keyboard?.on('keydown-ESC', async () => {
      if (this._leaveConfirmDialog) {
        this._closeLeaveConfirmDialog();
        return;
      }

      if (this._unlockManifoldsTask.isOpen) {
        this._unlockManifoldsTask.close();
        return;
      }

      const status = this._sessionController?.status;
      if (status === 'IN_PROGRESS') {
        this._showLeaveConfirmDialog();
      } else {
        await this._leaveShip();
      }
    });

    this.input.keyboard?.on('keydown-ENTER', async () => {
      if (this._leaveConfirmDialog) {
        this._closeLeaveConfirmDialog();
        await this._leaveShip();
        return;
      }
      if (
        !this._unlockManifoldsTask.isOpen &&
        this._lobbyHUD?.visible &&
        this._sessionController?.isHost
      ) {
        if (this._sessionController.canStart) {
          try {
            await this._sessionController.startGame();
          } catch (err) {
            console.error('Failed to start game:', err);
            this._showToastNotice(`Error starting match: ${(err as Error).message}`);
          }
        } else {
          const players = this._sessionController.players;
          const minPlayers = this._sessionController.minPlayers;
          this._showToastNotice(
            `Need at least ${minPlayers} players to start ` +
              `(${players.length}/${minPlayers} joined)`,
          );
        }
      }
    });
  }

  /**
   * Updates the player's position based on keyboard input (WASD)
   * and applies velocity to the player's Matter.js body.
   * This method is called on every game tick.
   */
  update(): void {
    if (
      this._isPausedForDialog ||
      this._unlockManifoldsTask.isOpen ||
      this._townController.paused
    ) {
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

  /**
   * Resets the player sprite to their designated spawn seat position
   * and zeroes out their physics velocity.
   */
  public resetPlayerToSpawn(): void {
    if (this._player && this._spawnX !== undefined && this._spawnY !== undefined) {
      this._player.setPosition(this._spawnX, this._spawnY);
      const body = this._player.body as MatterJS.BodyType;
      if (body) {
        this.matter.body.setVelocity(body, { x: 0, y: 0 });
      }
    }
  }

  private _createLobbyHUD(): void {
    if (this._sessionController?.status === 'IN_PROGRESS') {
      return;
    }

    const hud = this.add.container(40, 40).setDepth(900).setScrollFactor(0);
    this._lobbyHUD = hud;

    const bg = this.add.graphics();
    bg.fillStyle(0x0f172a, 0.88);
    bg.fillRoundedRect(0, 0, 700, 460, 16);
    bg.lineStyle(3, 0x3b82f6, 0.9);
    bg.strokeRoundedRect(0, 0, 700, 460, 16);
    hud.add(bg);

    const title = this.add
      .text(350, 40, 'GRAVEYARD SHIFT LOBBY', {
        fontFamily: HUD_FONT,
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#60a5fa',
        resolution: HUD_RES,
      })
      .setOrigin(0.5);
    hud.add(title);

    const statusText = this.add
      .text(350, 90, '', {
        fontFamily: HUD_FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#facc15',
        resolution: HUD_RES,
      })
      .setOrigin(0.5);
    hud.add(statusText);

    const rosterText = this.add.text(40, 130, '', {
      fontFamily: HUD_FONT,
      fontSize: '24px',
      color: '#e2e8f0',
      lineSpacing: 10,
      resolution: HUD_RES,
    });
    hud.add(rosterText);

    const startBtnContainer = this.add.container(350, 350).setScrollFactor(0);
    hud.add(startBtnContainer);

    const leavePrompt = this.add
      .text(350, 420, 'Press [ESC] to Leave Lobby', {
        fontFamily: HUD_FONT,
        fontSize: '22px',
        color: '#94a3b8',
        fontStyle: 'italic',
        resolution: HUD_RES,
      })
      .setOrigin(0.5);
    hud.add(leavePrompt);

    this._updateLobbyHUD();
  }

  private _updateLobbyHUD(): void {
    if (!this._lobbyHUD) return;

    if (this._sessionController?.status === 'IN_PROGRESS') {
      if (!this._sessionController.isPlayer) {
        this._leaveShip();
        return;
      }
      if (this._lobbyHUD.visible) {
        this._lobbyHUD.setVisible(false);
        if (this._sessionController.myRole === 'Impostor') {
          this._showToastNotice(
            'You are the Impostor. Eliminate the crewmates without getting caught!',
          );
        } else {
          this._showToastNotice('MATCH STARTED! Complete tasks or find the Impostor!');
        }
      }
      this._lastGameStatus = 'IN_PROGRESS';
      return;
    }

    if (this._sessionController?.status === 'OVER') {
      if (this._lobbyHUD.visible) {
        this._lobbyHUD.setVisible(false);
      }
      this._lastGameStatus = 'OVER';
      return;
    }

    const currentStatus = this._sessionController?.status;
    if (
      this._lastGameStatus &&
      this._lastGameStatus !== currentStatus &&
      (currentStatus === 'WAITING_FOR_PLAYERS' || currentStatus === 'WAITING_TO_START')
    ) {
      this.resetPlayerToSpawn();
      this._unlockManifoldsTask?.reset();
    }
    this._lastGameStatus = currentStatus;

    this._lobbyHUD.setVisible(true);

    if (!this._sessionController && this._townController) {
      this._sessionController = this._townController.gameAreas.find(c =>
        isImpostorArea(c.toInteractableAreaModel()),
      ) as ImpostorSessionController | undefined;
    }

    const controller = this._sessionController;
    const players = controller?.players ?? [];
    const minPlayers = controller?.minPlayers ?? 4;
    const maxPlayers = controller?.maxPlayers ?? 10;
    const isHost = controller?.isHost ?? false;
    const canStart = controller?.canStart ?? false;

    const statusText = this._lobbyHUD.getAt(2) as Phaser.GameObjects.Text;
    const canStartStatus = canStart ? 'Ready to Start' : 'Waiting for Players';
    statusText.setText(`${players.length} / ${maxPlayers} Players (${canStartStatus})`);
    statusText.setColor(canStart ? '#4ade80' : '#facc15');

    const rosterText = this._lobbyHUD.getAt(3) as Phaser.GameObjects.Text;
    const ourPlayerId = this._townController?.ourPlayer?.id;
    const hostId = controller?.host?.id;

    if (players.length === 0) {
      rosterText.setText('Waiting for players to join...');
    } else {
      const names = players.slice(0, 5).map(p => {
        let tag = p.userName;
        if (p.id === hostId) tag += ' [HOST]';
        if (p.id === ourPlayerId) tag += ' [YOU]';
        return tag;
      });
      if (players.length > 5) {
        names.push(`...and ${players.length - 5} more`);
      }
      rosterText.setText(names.join('\n'));
    }

    const startBtnContainer = this._lobbyHUD.getAt(4) as Phaser.GameObjects.Container;
    startBtnContainer.removeAll(true);

    if (isHost) {
      const btnW = 340;
      const btnH = 65;

      if (canStart) {
        const startBtn = this.add
          .rectangle(0, 0, btnW, btnH, 0x16a34a)
          .setScrollFactor(0)
          .setInteractive({ useHandCursor: true });

        const btnText = this.add
          .text(0, -9, 'START GAME', {
            fontFamily: HUD_FONT,
            fontSize: '24px',
            fontStyle: 'bold',
            color: '#ffffff',
            resolution: HUD_RES,
          })
          .setOrigin(0.5);

        const subText = this.add
          .text(0, 16, '(Click or Press ENTER)', {
            fontFamily: HUD_FONT,
            fontSize: '15px',
            color: '#bbf7d0',
            resolution: HUD_RES,
          })
          .setOrigin(0.5);

        startBtn.on('pointerdown', async () => {
          try {
            await this._sessionController?.startGame();
          } catch (err) {
            console.error('Failed to start game:', err);
            this._showToastNotice(`Error starting match: ${(err as Error).message}`);
          }
        });
        startBtn.on('pointerover', () => {
          startBtn.setFillStyle(0x22c55e);
        });
        startBtn.on('pointerout', () => {
          startBtn.setFillStyle(0x16a34a);
        });

        startBtnContainer.add([startBtn, btnText, subText]);
      } else {
        const waitingBtn = this.add
          .rectangle(0, 0, btnW, btnH, 0x475569, 0.85)
          .setScrollFactor(0)
          .setInteractive({ useHandCursor: true });

        const btnText = this.add
          .text(0, 0, `START GAME (${players.length}/${minPlayers} Players)`, {
            fontFamily: HUD_FONT,
            fontSize: '20px',
            fontStyle: 'bold',
            color: '#cbd5e1',
            resolution: HUD_RES,
          })
          .setOrigin(0.5);

        waitingBtn.on('pointerdown', () => {
          this._showToastNotice(
            `Need at least ${minPlayers} players to start ` +
              `(${players.length}/${minPlayers} joined)`,
          );
        });
        waitingBtn.on('pointerover', () => {
          waitingBtn.setFillStyle(0x64748b, 0.95);
        });
        waitingBtn.on('pointerout', () => {
          waitingBtn.setFillStyle(0x475569, 0.85);
        });

        startBtnContainer.add([waitingBtn, btnText]);
      }
    } else {
      const waitingNotice = this.add
        .text(0, 0, 'Waiting for host to start match...', {
          fontFamily: HUD_FONT,
          fontSize: '22px',
          color: '#94a3b8',
          resolution: HUD_RES,
        })
        .setOrigin(0.5);
      startBtnContainer.add(waitingNotice);
    }
  }

  private _showLeaveConfirmDialog(): void {
    if (this._leaveConfirmDialog) return;

    this._isPausedForDialog = true;
    const camera = this.cameras.main;
    const centerX = camera.width / 2;
    const centerY = camera.height / 2;

    const dialog = this.add.container(0, 0).setDepth(2000).setScrollFactor(0);
    this._leaveConfirmDialog = dialog;

    const backdrop = this.add
      .rectangle(centerX, centerY, camera.width * 4, camera.height * 4, 0x000000, 0.75)
      .setScrollFactor(0)
      .setInteractive();
    dialog.add(backdrop);

    const cardW = 900;
    const cardH = 460;

    const cardBg = this.add.graphics();
    cardBg.fillStyle(0x1e293b, 0.98);
    cardBg.fillRoundedRect(centerX - cardW / 2, centerY - cardH / 2, cardW, cardH, 20);
    cardBg.lineStyle(4, 0xef4444, 1);
    cardBg.strokeRoundedRect(centerX - cardW / 2, centerY - cardH / 2, cardW, cardH, 20);
    dialog.add(cardBg);

    const title = this.add
      .text(centerX, centerY - 140, 'LEAVE MATCH?', {
        fontFamily: HUD_FONT,
        fontSize: '48px',
        fontStyle: 'bold',
        color: '#ef4444',
        resolution: HUD_RES,
      })
      .setOrigin(0.5);
    dialog.add(title);

    const desc = this.add
      .text(
        centerX,
        centerY - 40,
        'Are you sure you want to leave the game in progress?\nYou will forfeit this match.',
        {
          fontFamily: HUD_FONT,
          fontSize: '28px',
          color: '#cbd5e1',
          align: 'center',
          lineSpacing: 10,
          resolution: HUD_RES,
        },
      )
      .setOrigin(0.5);
    dialog.add(desc);

    const btnW = 320;
    const btnH = 80;
    const leaveBtnX = centerX - 190;
    const leaveBtnY = centerY + 100;

    const leaveBtn = this.add
      .rectangle(leaveBtnX, leaveBtnY, btnW, btnH, 0xdc2626)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });

    const leaveBtnText = this.add
      .text(leaveBtnX, leaveBtnY, 'Leave Match', {
        fontFamily: HUD_FONT,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffffff',
        resolution: HUD_RES,
      })
      .setOrigin(0.5);

    leaveBtn.on('pointerdown', async () => {
      this._closeLeaveConfirmDialog();
      await this._leaveShip();
    });
    leaveBtn.on('pointerover', () => {
      leaveBtn.setFillStyle(0xef4444);
    });
    leaveBtn.on('pointerout', () => {
      leaveBtn.setFillStyle(0xdc2626);
    });

    const cancelBtnX = centerX + 190;
    const cancelBtnY = centerY + 100;

    const cancelBtn = this.add
      .rectangle(cancelBtnX, cancelBtnY, btnW, btnH, 0x475569)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });

    const cancelBtnText = this.add
      .text(cancelBtnX, cancelBtnY, 'Cancel', {
        fontFamily: HUD_FONT,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffffff',
        resolution: HUD_RES,
      })
      .setOrigin(0.5);

    cancelBtn.on('pointerdown', () => {
      this._closeLeaveConfirmDialog();
    });
    cancelBtn.on('pointerover', () => {
      cancelBtn.setFillStyle(0x64748b);
    });
    cancelBtn.on('pointerout', () => {
      cancelBtn.setFillStyle(0x475569);
    });

    dialog.add([leaveBtn, leaveBtnText, cancelBtn, cancelBtnText]);
  }

  private _closeLeaveConfirmDialog(): void {
    if (this._leaveConfirmDialog) {
      this._leaveConfirmDialog.destroy();
      this._leaveConfirmDialog = undefined;
      this._isPausedForDialog = false;
    }
  }

  private _showToastNotice(message: string): void {
    if (this._toastNotice) {
      this._toastNotice.destroy();
      this._toastNotice = undefined;
    }
    const camera = this.cameras.main;
    const centerX = camera.width / 2;
    const toast = this.add.container(centerX, 80).setDepth(2100).setScrollFactor(0);
    this._toastNotice = toast;

    const bg = this.add.graphics();
    bg.fillStyle(0x1e293b, 0.95);
    bg.fillRoundedRect(-280, -25, 560, 50, 10);
    bg.lineStyle(2, 0xeab308, 1);
    bg.strokeRoundedRect(-280, -25, 560, 50, 10);

    const txt = this.add
      .text(0, 0, message, {
        fontFamily: HUD_FONT,
        fontSize: '20px',
        color: '#fef08a',
        fontStyle: 'bold',
        resolution: HUD_RES,
      })
      .setOrigin(0.5);

    toast.add([bg, txt]);

    this.time.delayedCall(3000, () => {
      if (this._toastNotice === toast) {
        this._toastNotice.destroy();
        this._toastNotice = undefined;
      }
    });
  }

  private async _leaveShip(): Promise<void> {
    if (this._isLeaving) {
      return;
    }
    this._isLeaving = true;
    this._townController.exitShipScene();
    this._closeLeaveConfirmDialog();
    if (this._toastNotice) {
      this._toastNotice.destroy();
      this._toastNotice = undefined;
    }
    if (this._lobbyHUD) {
      this._lobbyHUD.destroy();
      this._lobbyHUD = undefined;
    }
    if (this._sessionController && this._sessionController.isPlayer) {
      try {
        await this._sessionController.leaveGame();
      } catch (err) {
        console.error('Error leaving game:', err);
      }
    }
    if (this._gameUpdatedListener && this._sessionController) {
      this._sessionController.removeListener('gameUpdated', this._gameUpdatedListener);
      this._gameUpdatedListener = undefined;
    }
    this.scene.stop('impostorShip');
    const townGameScene = this.scene.get('coveyBoard') as TownGameScene;
    if (townGameScene) {
      this.scene.resume('coveyBoard');
      townGameScene.resume();
    }
    this._townController.unPause();
    this._isLeaving = false;
  }
}
