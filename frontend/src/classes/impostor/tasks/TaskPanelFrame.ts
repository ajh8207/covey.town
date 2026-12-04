// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Phaser from 'phaser';
import { panelPoint, PanelPoint, PanelSize, TASK_PANEL_DISPLAY_WIDTH } from './PanelGeometry';
import { playShipSound } from '../audio/SoundBoard';

const CLOSE_TEXTURE = 'task-frame-close';
const LABEL_FONT = 'Inter, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/** Colours from the art kit's palette, for the task panels' text and drawn parts. */
export const panelColours = {
  amber: '#f5a54a',
  coral: '#e8574a',
  plum: '#2a1e35',
  cream: '#f4e6c8',
};

/** A task panel on screen: its container, and helpers to place parts on the panel's art. */
export interface TaskPanelFrame {
  /** Holds every object of the panel; destroy it to remove the panel. */
  container: Phaser.GameObjects.Container;

  /** World pixels per panel-art pixel. */
  scale: number;

  /** Where a point of the panel art (panel pixels) is on screen. */
  onScreen(point: PanelPoint): PanelPoint;

  /**
   * Shows a line of text under the panel, in cream unless another colour is given. A coral line
   * is a mistake, and buzzes.
   */
  showStatus(message: string, colour?: string): void;
}

/**
 * Loads the art every task panel shares (the close button). Call it from the scene's preload().
 *
 * @param scene the scene that opens task panels
 */
export function preloadTaskPanelFrame(scene: Phaser.Scene): void {
  scene.load.image(CLOSE_TEXTURE, '/assets/ui/tasks/btn_close.png');
}

/**
 * Samples textures linearly. The game renders with pixelArt: true (nearest-neighbour), but the
 * panel art is smooth and drawn smaller than its textures, so it would look jagged otherwise.
 *
 * @param scene the scene that owns the textures
 * @param keys the texture keys
 */
export function smoothTextures(scene: Phaser.Scene, keys: ReadonlyArray<string>): void {
  keys.forEach(key => {
    if (scene.textures.exists(key)) {
      scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
  });
}

/**
 * Draws a task panel in the middle of the view: the panel art, a title above it, a status line
 * under it and a close button on its top right corner.
 *
 * @param scene the scene to draw in
 * @param options the panel art's texture and size, the title, and what closing does
 * @returns the panel, ready for the task's own parts
 */
export function createTaskPanelFrame(
  scene: Phaser.Scene,
  options: { panelTexture: string; panel: PanelSize; title: string; onClose: () => void },
): TaskPanelFrame {
  smoothTextures(scene, [options.panelTexture, CLOSE_TEXTURE]);
  const camera = scene.cameras.main;
  const centre = { x: camera.width / 2, y: camera.height / 2 };
  const scale = TASK_PANEL_DISPLAY_WIDTH / options.panel.width;
  const panelHeight = options.panel.height * scale;

  const container = scene.add.container(0, 0).setDepth(1000).setScrollFactor(0);
  container.add(
    scene.add
      .image(centre.x, centre.y, options.panelTexture)
      .setDisplaySize(TASK_PANEL_DISPLAY_WIDTH, panelHeight),
  );

  const textStyle = {
    fontFamily: LABEL_FONT,
    fontStyle: 'bold',
    color: panelColours.cream,
    stroke: panelColours.plum,
  };
  container.add(
    scene.add
      .text(centre.x, centre.y - panelHeight / 2 - 45, options.title, {
        ...textStyle,
        fontSize: '56px',
        strokeThickness: 10,
      })
      .setOrigin(0.5),
  );
  const status = scene.add
    .text(centre.x, centre.y + panelHeight / 2 + 45, '', {
      ...textStyle,
      fontSize: '36px',
      strokeThickness: 8,
    })
    .setOrigin(0.5);
  container.add(status);

  const closeButton = scene.add
    .image(
      centre.x + TASK_PANEL_DISPLAY_WIDTH / 2 - 8,
      centre.y - panelHeight / 2 + 8,
      CLOSE_TEXTURE,
    )
    .setDisplaySize(90, 90)
    .setDepth(1001)
    .setScrollFactor(0)
    .setInteractive({ useHandCursor: true });
  closeButton.on('pointerdown', options.onClose);
  container.add(closeButton);

  return {
    container,
    scale,
    onScreen: point => panelPoint(point, options.panel, centre),
    showStatus: (message, colour = panelColours.cream) => {
      status.setColor(colour).setText(message);
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Every
      // task shows a mistake in coral, so one place gives every task its error buzz.
      if (colour === panelColours.coral) {
        playShipSound(scene, 'taskFail');
      }
    },
  };
}

/**
 * Draws every text on a panel at the scene's on-screen text resolution (the ship scene stores it
 * as 'textResolution'), so text shrunk by the camera zoom is not resampled into a blur.
 *
 * @param scene the scene the panel is in
 * @param container the panel's container
 */
export function sharpenPanelText(
  scene: Phaser.Scene,
  container: Phaser.GameObjects.Container,
): void {
  const resolution = scene.registry.get('textResolution') as number | undefined;
  if (resolution === undefined) {
    return;
  }
  container.list.forEach(child => {
    if (child instanceof Phaser.GameObjects.Text) {
      child.setResolution(resolution);
    }
  });
}

/**
 * Where the pointer is, in the coordinates of a panel's parts. Panels ignore camera scrolling but
 * are still scaled by the camera zoom around the view's centre, so undo that zoom.
 *
 * @param camera the scene's main camera
 * @param pointer the pointer
 * @returns the pointer position in panel-part coordinates
 */
export function pointerOnPanel(
  camera: Phaser.Cameras.Scene2D.Camera,
  pointer: Phaser.Input.Pointer,
): PanelPoint {
  const middleX = camera.width / 2;
  const middleY = camera.height / 2;
  return {
    x: middleX + (pointer.x - camera.x - middleX) / camera.zoom,
    y: middleY + (pointer.y - camera.y - middleY) / camera.zoom,
  };
}
