// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * Where the parts of the last task panels go, in each panel art's 2048 x 1536 pixel space: the
 * thrusters and gyro panels from panels2.json (Job D) and the shields, power, asteroid, chart, O2,
 * distributor and sample panels from panels4.json (Job AB) in the Graveyard Shift art repo.
 */
import { PanelPoint } from './PanelGeometry';

/** Align Engine Output (thrusters panel): the slider knob path and the thrust marker path. */
export const thrusters = {
  knobX: 1662,
  marker: { x: 980 },
  targetY: 794,
  knobTravel: 414,
  markerTravel: 390,
  knob: { width: 300, height: 170 },
  markerSize: { width: 560, height: 140 },
};

/** Stabilize Steering (gyro panel): the three rings, their notches (degrees clockwise from up). */
export const gyro = {
  centre: { x: 1024, y: 682 },
  radii: [392, 282, 172],
  notches: [38, 150, 262],
  bead: 96,
};

const hexCentre = { x: 1024, y: 800 };
const HEX_RADIUS = 165;
const HEX_GAP = Math.sqrt(3) * HEX_RADIUS + 14;

/** Prime Shields: the centres of the seven hexagons (the middle one first). */
export const SHIELD_HEXES: ReadonlyArray<PanelPoint> = [
  hexCentre,
  ...[0, 1, 2, 3, 4, 5].map(k => ({
    x: hexCentre.x + HEX_GAP * Math.cos((Math.PI / 3) * k),
    y: hexCentre.y + HEX_GAP * Math.sin((Math.PI / 3) * k),
  })),
];

/** The radius of each shield hexagon, in panel pixels. */
export const SHIELD_HEX_RADIUS = HEX_RADIUS;

/** Divert Power (power sliders): the three slider tracks, their labels, and the display. */
export const divertPanel = {
  trackX: [624, 1024, 1424],
  topY: 700,
  bottomY: 1100,
  labelY: 1250,
  display: { x: 1024, y: 375 },
  knob: { width: 300, height: 170 },
};

/** Accept Diverted Power (power outlet): the meter bars, the switch and its lamp. */
export const outletPanel = {
  meter: { x: 380, y: 380, width: 540, barHeight: 70, step: 110, count: 8 },
  switchAt: { x: 1475, y: 770, width: 220, height: 490 },
  lamp: { x: 1475, y: 1180, size: 128 },
};

/** Clear Asteroids: the round radar screen, the counter display and the lamp. */
export const asteroidPanel = {
  radar: { x: 880, y: 800, r: 500 },
  display: { x: 1670, y: 505 },
  lamp: { x: 1670, y: 1150, size: 120 },
};

/** Chart Course and Clean O2 Filter: the big screen. */
export const bigScreen = { x: 240, y: 290, width: 1568, height: 1040 };

/** Clean O2 Filter: the vent the leaves must be dragged into. */
export const o2Vent = { x: 260, y: 560, width: 220, height: 480 };

/** Calibrate Distributor: the three dials, their buttons and their lamps. */
export const distributorPanel = {
  dialX: [510, 1024, 1538],
  dialY: 650,
  dialRadius: 150,
  buttonY: 1080,
  buttonSize: 220,
  lampOffsetX: 170,
  lampY: 390,
  lampSize: 100,
};

/** Inspect Sample: the display, the five tubes, their lamps and the start button. */
export const samplePanel = {
  display: { x: 1024, y: 375 },
  tubeX: [420, 650, 880, 1110, 1340],
  tubeTop: 600,
  tubeBottom: 1060,
  tubeWidth: 130,
  tubeLampY: 1180,
  tubeLampSize: 90,
  button: { x: 1689, y: 930, size: 180 },
};
