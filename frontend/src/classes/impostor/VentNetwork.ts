/** Maximum distance in map pixels from which an Impostor may enter a vent. */
export const VENT_INTERACT_RANGE_PX = 160;

/** A single vent node on the ship map and its connected destination vents. */
export interface VentNode {
  /** Unique vent object name matching `skeld.json` */
  readonly id: string;
  /** Human-readable room label for UI prompts */
  readonly label: string;
  /** Horizontal map coordinate in pixels */
  readonly x: number;
  /** Vertical map coordinate in pixels */
  readonly y: number;
  /** IDs of vents directly reachable from this vent */
  readonly connectedTo: readonly string[];
}

/** Canonical Skeld vent definitions and network connections. */
export const SKELD_VENTS: readonly VentNode[] = [
  {
    id: 'VentCafeteria',
    label: 'Cafeteria',
    x: 5380,
    y: 1600,
    connectedTo: ['VentAdmin', 'VentNavHallway'],
  },
  {
    id: 'VentAdmin',
    label: 'Admin',
    x: 5750,
    y: 3850,
    connectedTo: ['VentCafeteria', 'VentNavHallway'],
  },
  {
    id: 'VentNavHallway',
    label: 'Nav Hallway',
    x: 7250,
    y: 3150,
    connectedTo: ['VentCafeteria', 'VentAdmin'],
  },
  {
    id: 'VentElectrical',
    label: 'Electrical',
    x: 3450,
    y: 3650,
    connectedTo: ['VentSecurity', 'VentMedBay'],
  },
  {
    id: 'VentSecurity',
    label: 'Security',
    x: 2700,
    y: 3000,
    connectedTo: ['VentElectrical', 'VentMedBay'],
  },
  {
    id: 'VentMedBay',
    label: 'MedBay',
    x: 3350,
    y: 2850,
    connectedTo: ['VentElectrical', 'VentSecurity'],
  },
  {
    id: 'VentUpperEngine',
    label: 'Upper Engine',
    x: 2130,
    y: 1980,
    connectedTo: ['VentUpperReactor'],
  },
  {
    id: 'VentUpperReactor',
    label: 'Upper Reactor',
    x: 1350,
    y: 2550,
    connectedTo: ['VentUpperEngine'],
  },
  {
    id: 'VentLowerEngine',
    label: 'Lower Engine',
    x: 1970,
    y: 4420,
    connectedTo: ['VentLowerReactor'],
  },
  {
    id: 'VentLowerReactor',
    label: 'Lower Reactor',
    x: 1420,
    y: 3250,
    connectedTo: ['VentLowerEngine'],
  },
  {
    id: 'VentWeapons',
    label: 'Weapons',
    x: 6850,
    y: 2050,
    connectedTo: ['VentNavUpper'],
  },
  {
    id: 'VentNavUpper',
    label: 'Nav (Upper)',
    x: 8160,
    y: 2680,
    connectedTo: ['VentWeapons'],
  },
  {
    id: 'VentShields',
    label: 'Shields',
    x: 6750,
    y: 4550,
    connectedTo: ['VentNavLower'],
  },
  {
    id: 'VentNavLower',
    label: 'Nav (Lower)',
    x: 8220,
    y: 3120,
    connectedTo: ['VentShields'],
  },
];

const ventsById = new Map(SKELD_VENTS.map(v => [v.id, v]));

/** @returns the vent node for `ventID`, or undefined if unknown */
export function getVentNode(ventID: string): VentNode | undefined {
  return ventsById.get(ventID);
}

/** @returns all vents directly reachable from `ventID` */
export function getConnectedVents(ventID: string): VentNode[] {
  const from = ventsById.get(ventID);
  if (!from) {
    return [];
  }
  return from.connectedTo
    .map(id => ventsById.get(id))
    .filter((v): v is VentNode => v !== undefined);
}

/** @returns the closest vent within `maxRangePx` of `(x, y)`, or undefined */
export function findNearestVent(
  x: number,
  y: number,
  maxRangePx: number = VENT_INTERACT_RANGE_PX,
): VentNode | undefined {
  let best: VentNode | undefined;
  let bestDist = maxRangePx;
  for (const vent of SKELD_VENTS) {
    const d = Math.hypot(x - vent.x, y - vent.y);
    if (d <= bestDist) {
      bestDist = d;
      best = vent;
    }
  }
  return best;
}
