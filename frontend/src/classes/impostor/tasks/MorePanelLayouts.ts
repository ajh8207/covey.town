// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * Where the parts of the remaining task panels go, in each panel art's 2048 x 1536 pixel space:
 * the memory panel (Start Reactor) from panels2.json (Job D), and the fuel, card reader, garbage
 * and light switch panels from panels3.json (Job AA) in the Graveyard Shift art repo.
 */
import { PanelPoint, PanelSize } from './PanelGeometry';

/** Every task panel art is 2048 x 1536 panel pixels. */
export const standardPanel: PanelSize = { width: 2048, height: 1536 };

/** The power lamp in the bottom right corner of every Job D and Job AA panel, and its size. */
export const cornerPowerLamp = { x: 1848, y: 1450, size: 100 };

const GRID = [0, 1, 2];

/** Start Reactor: the 3 x 3 lamps that show the pattern, row by row. */
export const REACTOR_LAMPS: ReadonlyArray<PanelPoint> = GRID.flatMap(row =>
  GRID.map(column => ({ x: 330 + column * 242, y: 524 + row * 242 })),
);

/** Start Reactor: the 3 x 3 buttons the player repeats the pattern on, row by row. */
export const REACTOR_BUTTONS: ReadonlyArray<PanelPoint> = GRID.flatMap(row =>
  GRID.map(column => ({ x: 1232 + column * 242, y: 524 + row * 242 })),
);

/** Start Reactor: the five stage lamps along the bottom, left to right. */
export const REACTOR_STAGE_LAMPS: ReadonlyArray<PanelPoint> = [744, 884, 1024, 1164, 1304].map(
  x => ({ x, y: 1340 }),
);

/** Start Reactor part sizes, in panel pixels. */
export const reactorParts = { lamp: 240, button: 220, stageLamp: 100 };

/** Fuel: the tank window (the fuel fills it from the bottom up to the full mark). */
export const fuelTank = { x: 300, y: 340, width: 520, height: 920, fullY: 400 };

/** Fuel: the display (centre and size). */
export const fuelDisplay = { x: 1480, y: 510, width: 660, height: 220 };

/** Fuel: the big button the player holds down (centre and size). */
export const fuelButton = { x: 1480, y: 950, size: 320 };

/** Card reader: the display (centre and size). */
export const cardDisplay = { x: 610, y: 405, width: 820, height: 150 };

/** Card reader: the red and green lamps, and their size. */
export const cardLamps = { red: { x: 1700, y: 405 }, green: { x: 1830, y: 405 }, size: 120 };

/**
 * Card reader: the slot. A card in the slot hangs from it with its top edge at `top`, and its
 * centre slides from `startX` to `endX` during a swipe.
 */
export const cardSlot = { startX: 560, endX: 1500, top: 540 };

/** Card reader: where the card waits in the wallet, and the card's size. */
export const cardInWallet = { x: 760, y: 1010, width: 760, height: 480 };

/** Garbage: the chute; the debris lies on the hatch at its bottom. */
export const garbageChute = { left: 460, right: 960, pileTop: 900, hatchY: 1180, hatchHeight: 70 };

/** Garbage: the lever slot the handle slides down, and the handle's size. */
export const garbageLever = { x: 1640, topY: 440, bottomY: 1160, size: 240 };

/** Light switches: the lamp above each switch, left to right. */
export const LIGHT_LAMPS: ReadonlyArray<PanelPoint> = [424, 724, 1024, 1324, 1624].map(x => ({
  x,
  y: 450,
}));

/** Light switches: the switches, left to right. */
export const LIGHT_SWITCHES: ReadonlyArray<PanelPoint> = LIGHT_LAMPS.map(lamp => ({
  x: lamp.x,
  y: 980,
}));

/** Light switches: lamp size and switch size, in panel pixels. */
export const lightParts = { lamp: 128, switchWidth: 180, switchHeight: 400 };
