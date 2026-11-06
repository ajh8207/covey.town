// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * Where the parts of the switchboard (Fix Wiring) task panel go, in the panel art's 2048 x 1536
 * pixel space, copied from `panels.json` (Job C, `panel_switchboard`) in the Graveyard Shift art
 * repo. The art itself is in `frontend/public/assets/ui/tasks/`.
 */
import { PanelPoint, PanelSize } from './PanelGeometry';

/** The four wire colours. */
export type WireColour = 'red' | 'yellow' | 'blue' | 'green';

/** The wire colours in left-jack order, top to bottom. */
export const WIRE_COLOURS: ReadonlyArray<WireColour> = ['red', 'yellow', 'blue', 'green'];

/** The size of the switchboard art's coordinate space. */
export const switchboardPanel: PanelSize = { width: 2048, height: 1536 };

const ROWS = [350, 630, 910, 1190];

/** The left jacks, where each coloured plug starts, top to bottom. */
export const SWITCHBOARD_OUT_JACKS: ReadonlyArray<PanelPoint> = ROWS.map(y => ({ x: 330, y }));

/** The lamps next to the left jacks, top to bottom; each lights once its wire is in. */
export const SWITCHBOARD_OUT_LAMPS: ReadonlyArray<PanelPoint> = ROWS.map(y => ({ x: 470, y }));

/** The right jacks, where the plugs must go, top to bottom. */
export const SWITCHBOARD_IN_JACKS: ReadonlyArray<PanelPoint> = ROWS.map(y => ({ x: 1640, y }));

/** The lamps next to the right jacks, top to bottom; they show which colour each jack wants. */
export const SWITCHBOARD_IN_LAMPS: ReadonlyArray<PanelPoint> = ROWS.map(y => ({ x: 1790, y }));

/** How close (panel pixels) a dropped plug must be to a right jack's centre to go in. */
export const SWITCHBOARD_JACK_RADIUS = 130;

/** Width and height of a jack lamp, in panel pixels. */
export const SWITCHBOARD_LAMP_SIZE = 120 * 0.882;

/** The power lamp at the bottom, lit when every wire is connected. */
export const switchboardPowerLamp = { x: 1024, y: 1460, size: 120 * 0.706 };

/** A plug: its size in panel pixels and its tip (the point that sits in a jack) as fractions. */
export const plugPart = { width: 380, height: 124, originX: 340 / 380, originY: 62 / 124 };

/** Thickness of a cable, in panel pixels. */
export const CABLE_THICKNESS = 48;
