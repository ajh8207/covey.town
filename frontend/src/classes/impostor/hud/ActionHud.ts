// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Phaser from 'phaser';
import { ActionButtonView, ActionHudView } from './ActionHudState';
import { KIT_DISPLAY_FONT, bakeTexture } from './KitStyle';

/** On-screen width of each button, in screen pixels at the base window size. */
const BUTTON_SIZE = 110;

/** Space from the screen edge to the buttons: the same as the emergency button's margin. */
const SCREEN_MARGIN = 24;

/** Space between two neighbouring buttons, in screen pixels at the base window size. */
export const ACTION_BUTTON_GAP = 16;

/** The size of the button art. Everything in a button is drawn in these pixels, then scaled. */
const ART_SIZE = 256;

/** Radius of the button's clickable circle and of the outer edge of its rim, in art pixels. */
const RIM_RADIUS = 122;

/** How far the glow of a lit button reaches from its centre, in art pixels. */
const GLOW_RADIUS = RIM_RADIUS + 44;

/** Radius and thickness of the cooldown ring, which runs along the button's rim, in art pixels. */
const RING_RADIUS = 106;
const RING_THICKNESS = 18;

/**
 * How many steps the cooldown ring moves in. It is redrawn only when it reaches the next step,
 * about one degree of the circle, instead of on every frame.
 */
const RING_STEPS = 360;

/** Colours from the art kit (Job A and B). */
const INK = 0x2a1e35;
const CREAM = 0xf4e6c8;
const CREAM_TEXT = '#f4e6c8';
const INK_TEXT = '#2a1e35';
const AMBER = 0xf5a54a;
const KILL_GLOW = 0xef5a4c;
const REPORT_GLOW = 0xf5a54a;
const PROTECT_GLOW = 0x7fc8b8;

/** The cooldown ring's colours, as CSS: the dark cover, the track and the time left. */
const RING_COVER = 'rgba(27, 23, 48, 0.6)';
const RING_TRACK = 'rgba(42, 30, 53, 0.92)';
const RING_FILL = '#f5a54a';

const HUD_FONT = KIT_DISPLAY_FONT;

/** Text is drawn large and scaled down with its button, so this stays sharp on any screen. */
const TEXT_RESOLUTION = 2;

/** What one button draws and which key it answers to. */
interface ButtonLook {
  texture: string;
  greyTexture: string;
  label: string;
  keyName: string;
  glow: number;
}

/** What the HUD calls when a lit button is pressed. */
export interface ActionHudHandlers {
  onKill: () => void;
  onReport: () => void;
  /** The ghost shield (a Crewmate ghost's one Protect) */
  onProtect: () => void;
  /** Enters or exits a vent (DS-5) */
  onVent: () => void;
}

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * Draws a stand-in Vent button, used only if the art kit's vent button art did not load.
 *
 * @param scene the scene that shows the buttons
 * @param key the texture to make
 * @param lit true for the lit button, false for the grey one
 */
function ensureVentArtTexture(scene: Phaser.Scene, key: string, lit: boolean): void {
  bakeTexture(scene, key, ART_SIZE, ART_SIZE, 1, pen => {
    const centre = ART_SIZE / 2;
    pen.fillStyle(lit ? 0x2b1929 : 0x262432, 1);
    pen.fillCircle(centre, centre, RIM_RADIUS);
    pen.lineStyle(10, lit ? 0xef5a4c : 0x6c6878, 1);
    pen.strokeCircle(centre, centre, RIM_RADIUS);

    const gw = 112;
    const gh = 78;
    const gx = centre - gw / 2;
    const gy = centre - gh / 2 - 4;
    pen.fillStyle(lit ? 0x4b5563 : 0x3d414b, 1);
    pen.fillRoundedRect(gx, gy, gw, gh, 12);
    pen.lineStyle(6, lit ? 0xf4e6c8 : 0x8b8e98, 1);
    pen.strokeRoundedRect(gx, gy, gw, gh, 12);

    pen.fillStyle(0x111827, 1);
    for (let i = -34; i <= 34; i += 17) {
      pen.fillRect(centre + i - 4, gy + 14, 8, gh - 28);
    }
  });
}

/**
 * Loads the Kill, Report, Protect and Vent button art (art kit Job A).
 *
 * @param scene the scene that will show the buttons
 */
export function preloadActionHud(scene: Phaser.Scene): void {
  scene.load.image('hud-kill', '/assets/ui/hud/btn_eliminate.png');
  scene.load.image('hud-kill-grey', '/assets/ui/hud/btn_eliminate_disabled.png');
  scene.load.image('hud-report', '/assets/ui/hud/btn_report.png');
  scene.load.image('hud-report-grey', '/assets/ui/hud/btn_report_disabled.png');
  scene.load.image('hud-protect', '/assets/ui/hud/btn_protect.png');
  scene.load.image('hud-protect-grey', '/assets/ui/hud/btn_protect_disabled.png');
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  // The vent button from Kush's art repo (see public/assets/ui/vents/README.md).
  scene.load.image('hud-vent', '/assets/ui/vents/btn_vent.png');
  scene.load.image('hud-vent-grey', '/assets/ui/vents/btn_vent_disabled.png');
}

/**
 * One round HUD button: grey and lit art, a pulsing glow, a cooldown ring, a label and a key.
 *
 * Every part is an image. The parts that never change (glow, label plate, key cap, flash) are
 * drawn once into textures, and the cooldown ring is painted onto its own small canvas only when
 * it moves a step, because Phaser rebuilds a Graphics shape's triangles on every frame.
 */
class ActionButton {
  private readonly _scene: Phaser.Scene;

  private readonly _onPress: () => void;

  private readonly _root: Phaser.GameObjects.Container;

  private readonly _glow: Phaser.GameObjects.Image;

  private readonly _litArt: Phaser.GameObjects.Image;

  private readonly _ring: Phaser.GameObjects.Image;

  private readonly _ringTexture: Phaser.Textures.CanvasTexture;

  private readonly _count: Phaser.GameObjects.Text;

  private readonly _flash: Phaser.GameObjects.Image;

  /** How far the button has popped in: 0 is gone, 1 is fully there. */
  private readonly _reveal = { value: 0 };

  /** A short size kick when the button lights up or is pressed. */
  private readonly _punch = { value: 1 };

  /** The small growth while the pointer is over a lit button. */
  private readonly _hover = { value: 1 };

  private _shown = false;

  private _ready = false;

  /** The step the cooldown ring was last drawn at: 0 is no cooldown, RING_STEPS is a full ring. */
  private _ringStep = 0;

  private _seconds = 0;

  public constructor(scene: Phaser.Scene, look: ButtonLook, onPress: () => void) {
    this._scene = scene;
    this._onPress = onPress;
    const linear = Phaser.Textures.FilterMode.LINEAR;
    [look.texture, look.greyTexture].forEach(key => scene.textures.get(key).setFilter(linear));

    const glowSize = (GLOW_RADIUS + 2) * 2;
    const glowKey = bakeTexture(scene, `hud-glow-${look.glow}`, glowSize, glowSize, linear, pen => {
      for (let layer = 0; layer < 5; layer += 1) {
        pen.fillStyle(look.glow, 0.11);
        pen.fillCircle(glowSize / 2, glowSize / 2, RIM_RADIUS + 8 + layer * 9);
      }
    });
    this._glow = scene.add.image(0, 0, glowKey).setVisible(false);
    scene.tweens.add({
      targets: this._glow,
      alpha: { from: 0.45, to: 1 },
      duration: 850,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    const greyArt = scene.add.image(0, 0, look.greyTexture);
    this._litArt = scene.add.image(0, 0, look.texture).setAlpha(0);

    const ringKey = `hud-ring-${look.keyName}`;
    this._ringTexture = (
      scene.textures.exists(ringKey)
        ? scene.textures.get(ringKey)
        : scene.textures.createCanvas(ringKey, ART_SIZE, ART_SIZE)
    ) as Phaser.Textures.CanvasTexture;
    this._ringTexture.setFilter(linear);
    this._ring = scene.add.image(0, 0, ringKey).setVisible(false);

    this._count = scene.add
      .text(0, -4, '', {
        fontFamily: HUD_FONT,
        fontSize: '104px',
        fontStyle: 'bold',
        color: CREAM_TEXT,
        stroke: INK_TEXT,
        strokeThickness: 12,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const flashSize = (RIM_RADIUS + 8) * 2;
    const flashKey = bakeTexture(scene, 'hud-flash', flashSize, flashSize, linear, pen => {
      pen.lineStyle(12, CREAM, 1);
      pen.strokeCircle(flashSize / 2, flashSize / 2, RIM_RADIUS);
    });
    this._flash = scene.add.image(0, 0, flashKey).setAlpha(0);

    this._root = scene.add
      .container(0, 0, [
        this._glow,
        greyArt,
        this._litArt,
        this._ring,
        this._count,
        ...this._labelParts(look.label),
        ...this._keyCapParts(look.keyName),
        this._flash,
      ])
      .setSize(ART_SIZE, ART_SIZE)
      .setScrollFactor(0)
      .setDepth(950)
      .setVisible(false);
    // A container's hit area is measured from its top left corner, not its centre.
    this._root.setInteractive(
      new Phaser.Geom.Circle(ART_SIZE / 2, ART_SIZE / 2, RIM_RADIUS),
      Phaser.Geom.Circle.Contains,
    );
    this._root.on('pointerdown', () => this.press());
    this._root.on('pointerover', () => this._tweenHover(this._ready ? 1.07 : 1));
    this._root.on('pointerout', () => this._tweenHover(1));
  }

  /** The dark name plate across the bottom of the rim, like the kit's "NIGHTJAR" plate. */
  private _labelParts(label: string): Phaser.GameObjects.GameObject[] {
    const y = 108;
    const text = this._scene.add
      .text(0, y, label, {
        fontFamily: HUD_FONT,
        fontSize: '34px',
        fontStyle: 'bold',
        color: CREAM_TEXT,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    const width = Math.ceil(text.width) + 44;
    const height = 52;
    const edge = 3;
    // The width is part of the name, because it follows the font, which may load late.
    const plateKey = bakeTexture(
      this._scene,
      `hud-label-${label}-${width}`,
      width + edge * 2,
      height + edge * 2,
      Phaser.Textures.FilterMode.LINEAR,
      pen => {
        pen.fillStyle(INK, 1);
        pen.fillRoundedRect(edge, edge, width, height, 14);
        pen.lineStyle(4, AMBER, 1);
        pen.strokeRoundedRect(edge, edge, width, height, 14);
      },
    );
    return [this._scene.add.image(0, y, plateKey), text];
  }

  /** The small keyboard key on the top left of the rim, drawn like the ship's E hint. */
  private _keyCapParts(keyName: string): Phaser.GameObjects.GameObject[] {
    const x = -84;
    const y = -84;
    const size = 54;
    const capKey = bakeTexture(
      this._scene,
      'hud-keycap',
      size + 8,
      size + 12,
      Phaser.Textures.FilterMode.LINEAR,
      pen => {
        pen.fillStyle(INK, 1);
        pen.fillRoundedRect(0, 0, size + 8, size + 12, 12);
        pen.fillStyle(CREAM, 1);
        pen.fillRoundedRect(4, 4, size, size, 9);
      },
    );
    const cap = this._scene.add.image(x - size / 2 - 4, y - size / 2 - 4, capKey).setOrigin(0, 0);
    const letter = this._scene.add
      .text(x, y, keyName, {
        fontFamily: HUD_FONT,
        fontSize: '36px',
        fontStyle: 'bold',
        color: INK_TEXT,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    return [cap, letter];
  }

  /** Whether the button still takes up a slot in the row (it is on screen or popping out). */
  public get inRow(): boolean {
    return this._reveal.value > 0.01;
  }

  /** Runs the button's action if it is lit, with a small press kick. */
  public press(): void {
    if (!this._ready) {
      return;
    }
    this._kick(0.9);
    this._onPress();
  }

  /**
   * Moves the button to a new look, animating whatever changed.
   *
   * @param view how the button should look now
   */
  public apply(view: ActionButtonView): void {
    if (view.shown !== this._shown) {
      this._shown = view.shown;
      this._scene.tweens.killTweensOf(this._reveal);
      this._scene.tweens.add({
        targets: this._reveal,
        value: view.shown ? 1 : 0,
        duration: view.shown ? 320 : 160,
        ease: view.shown ? 'Back.Out' : 'Quad.In',
      });
    }
    if (view.ready !== this._ready) {
      this._setReady(view.ready);
    }
    const ringStep = Math.ceil(view.cooldownFraction * RING_STEPS);
    if (ringStep !== this._ringStep) {
      if (this._ringStep > 0 && ringStep === 0) {
        this._playFlash();
      }
      this._ringStep = ringStep;
      this._ring.setVisible(ringStep > 0);
      if (ringStep > 0) {
        this._paintRing(ringStep / RING_STEPS);
      }
    }
    if (view.cooldownSeconds !== this._seconds) {
      this._seconds = view.cooldownSeconds;
      this._count.setText(this._seconds > 0 ? String(this._seconds) : '');
    }
  }

  /**
   * Keeps the button at a fixed on-screen place and size. Objects that ignore scrolling are still
   * scaled by the camera zoom around the view's centre, so both are converted back by the zoom.
   *
   * @param screenX where its centre goes on screen, in pixels
   * @param screenY where its centre goes on screen, in pixels
   * @param size its on-screen width, in pixels
   */
  public place(screenX: number, screenY: number, size: number): void {
    const reveal = this._reveal.value;
    if (reveal <= 0.01) {
      this._root.setVisible(false);
      return;
    }
    const camera = this._scene.cameras.main;
    const { zoom } = camera;
    const middleX = camera.width / 2;
    const middleY = camera.height / 2;
    this._root
      .setVisible(true)
      .setAlpha(Math.min(1, reveal))
      .setPosition(middleX + (screenX - middleX) / zoom, middleY + (screenY - middleY) / zoom)
      .setScale(((size / ART_SIZE) * reveal * this._punch.value * this._hover.value) / zoom);
  }

  /** Removes the button and everything animating it. Its textures stay, for the next time. */
  public destroy(): void {
    [this._reveal, this._punch, this._hover, this._glow, this._litArt, this._flash].forEach(
      target => this._scene.tweens.killTweensOf(target),
    );
    this._root.destroy(true);
  }

  private _setReady(ready: boolean): void {
    this._ready = ready;
    this._glow.setVisible(ready);
    this._scene.tweens.killTweensOf(this._litArt);
    this._scene.tweens.add({
      targets: this._litArt,
      alpha: ready ? 1 : 0,
      duration: 140,
      ease: 'Sine.Out',
    });
    if (this._root.input) {
      this._root.input.cursor = ready ? 'pointer' : 'default';
    }
    if (ready) {
      this._kick(1.14);
    } else {
      this._tweenHover(1);
    }
  }

  /** Jumps the button to a size for a moment and lets it spring back. */
  private _kick(size: number): void {
    this._scene.tweens.killTweensOf(this._punch);
    this._punch.value = size;
    this._scene.tweens.add({
      targets: this._punch,
      value: 1,
      duration: 260,
      ease: 'Back.Out',
    });
  }

  private _tweenHover(size: number): void {
    this._scene.tweens.killTweensOf(this._hover);
    this._scene.tweens.add({
      targets: this._hover,
      value: size,
      duration: 120,
      ease: 'Sine.Out',
    });
  }

  /** A cream ring that bursts outwards the moment the cooldown ends. */
  private _playFlash(): void {
    this._scene.tweens.killTweensOf(this._flash);
    this._flash.setAlpha(0.95).setScale(0.92);
    this._scene.tweens.add({
      targets: this._flash,
      alpha: 0,
      scale: 1.35,
      duration: 420,
      ease: 'Quad.Out',
    });
  }

  /**
   * Paints the cooldown ring onto its canvas: the dark cover, the track, and the time left as an
   * arc with round ends, clockwise from the top.
   *
   * @param fraction how much of the cooldown is left, above 0 and at most 1
   */
  private _paintRing(fraction: number): void {
    const pen = this._ringTexture.context;
    const centre = ART_SIZE / 2;
    const top = -Math.PI / 2;
    pen.clearRect(0, 0, ART_SIZE, ART_SIZE);
    pen.fillStyle = RING_COVER;
    pen.beginPath();
    pen.arc(centre, centre, RING_RADIUS, 0, Math.PI * 2);
    pen.fill();
    pen.lineWidth = RING_THICKNESS;
    pen.lineCap = 'round';
    pen.strokeStyle = RING_TRACK;
    pen.beginPath();
    pen.arc(centre, centre, RING_RADIUS, 0, Math.PI * 2);
    pen.stroke();
    pen.strokeStyle = RING_FILL;
    pen.beginPath();
    pen.arc(centre, centre, RING_RADIUS, top, top + Math.PI * 2 * fraction);
    pen.stroke();
    this._ringTexture.refresh();
  }
}

/**
 * The Kill and Report buttons in the bottom right corner of the ship. It only draws: the scene
 * tells it how each button should look, and the server decides whether any action is allowed.
 */
export default class ActionHud {
  private readonly _scene: Phaser.Scene;

  private readonly _renderScale: number;

  private readonly _kill: ActionButton;

  private readonly _report: ActionButton;

  private readonly _protect: ActionButton;

  private readonly _vent: ActionButton;

  /**
   * Creates the buttons, hidden.
   *
   * @param scene the scene to draw in
   * @param handlers what to call when a lit button is pressed
   * @param renderScale how much larger than the base size the scene draws on this screen
   */
  public constructor(scene: Phaser.Scene, handlers: ActionHudHandlers, renderScale: number) {
    this._scene = scene;
    this._renderScale = renderScale;
    this._kill = new ActionButton(
      scene,
      {
        texture: 'hud-kill',
        greyTexture: 'hud-kill-grey',
        label: 'KILL',
        keyName: 'Q',
        glow: KILL_GLOW,
      },
      handlers.onKill,
    );
    this._report = new ActionButton(
      scene,
      {
        texture: 'hud-report',
        greyTexture: 'hud-report-grey',
        label: 'REPORT',
        keyName: 'R',
        glow: REPORT_GLOW,
      },
      handlers.onReport,
    );
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    this._protect = new ActionButton(
      scene,
      {
        texture: 'hud-protect',
        greyTexture: 'hud-protect-grey',
        label: 'PROTECT',
        keyName: 'Q',
        glow: PROTECT_GLOW,
      },
      handlers.onProtect,
    );
    // Only if the vent art did not load: baking it in preload would stop the loader using the file.
    ensureVentArtTexture(scene, 'hud-vent', true);
    ensureVentArtTexture(scene, 'hud-vent-grey', false);
    this._vent = new ActionButton(
      scene,
      {
        texture: 'hud-vent',
        greyTexture: 'hud-vent-grey',
        label: 'VENT',
        keyName: 'V',
        glow: KILL_GLOW,
      },
      handlers.onVent,
    );
  }

  /** Presses the Kill button, as its key does. Does nothing unless it is lit. */
  public pressKill(): void {
    this._kill.press();
  }

  /** Presses the Report button, as its key does. Does nothing unless it is lit. */
  public pressReport(): void {
    this._report.press();
  }

  /** Presses the Protect button, as its key does. Does nothing unless it is lit. */
  public pressProtect(): void {
    this._protect.press();
  }

  /** Presses the Vent button, as its key does. Does nothing unless it is lit. */
  public pressVent(): void {
    this._vent.press();
  }

  /**
   * Applies the new looks and lays the buttons out in a row from the bottom right corner.
   *
   * @param view how the buttons should look
   * @param reservedRight room to leave at the corner for the emergency button, at the base size
   */
  public update(view: ActionHudView, reservedRight: number): void {
    this._kill.apply(view.kill);
    this._report.apply(view.report);
    this._protect.apply(view.protect);
    this._vent.apply(view.vent);
    const camera = this._scene.cameras.main;
    const size = BUTTON_SIZE * this._renderScale;
    const step = size + ACTION_BUTTON_GAP * this._renderScale;
    const screenY = camera.height - SCREEN_MARGIN * this._renderScale - size / 2;
    let screenX = camera.width - (SCREEN_MARGIN + reservedRight) * this._renderScale - size / 2;
    [this._report, this._kill, this._vent, this._protect].forEach(button => {
      button.place(screenX, screenY, size);
      if (button.inRow) {
        screenX -= step;
      }
    });
  }

  /** Removes all buttons. */
  public destroy(): void {
    this._kill.destroy();
    this._report.destroy();
    this._protect.destroy();
    this._vent.destroy();
  }
}
