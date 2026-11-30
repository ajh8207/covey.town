import { ShipLayout } from '../ShipLayout';

/** Maximum distance in map pixels from which an Impostor may enter a vent. */
export const VENT_INTERACT_RANGE_PX = 160;

/** Maximum distance in map pixels from a vent at which living Crewmates see vent animations. */
export const VENT_EFFECT_VIEW_RADIUS_PX = 900;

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

/** Canonical Skeld vent definitions and network connections (4 rooms/corridors + 2 pairs). */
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

/**
 * Pure graph of Skeld vents used to validate vent entry, travel connections, and exits.
 */
export default class VentNetwork {
  private readonly _ventsById: ReadonlyMap<string, VentNode>;

  /**
   * @param vents vent definitions to index; defaults to {@link SKELD_VENTS}
   */
  constructor(vents: readonly VentNode[] = SKELD_VENTS) {
    this._ventsById = new Map(vents.map(v => [v.id, v]));
  }

  /**
   * Builds a {@link VentNetwork} using coordinates from a parsed {@link ShipLayout}
   * when available, falling back to {@link SKELD_VENTS}.
   *
   * @param layout parsed Skeld map layout
   */
  public static fromShipLayout(layout: ShipLayout): VentNetwork {
    if (layout.vents.length === 0) {
      return new VentNetwork();
    }
    const layoutByName = new Map(layout.vents.map(v => [v.name, v]));
    const nodes = SKELD_VENTS.map(node => {
      const mapObj = layoutByName.get(node.id);
      return mapObj ? { ...node, x: mapObj.x, y: mapObj.y } : node;
    });
    return new VentNetwork(nodes);
  }

  /** @returns the vent node for `ventID`, or undefined if unknown */
  public getVent(ventID: string): VentNode | undefined {
    return this._ventsById.get(ventID);
  }

  /** @returns true if `toVentID` is directly reachable from `fromVentID` */
  public areConnected(fromVentID: string, toVentID: string): boolean {
    const from = this._ventsById.get(fromVentID);
    return from !== undefined && from.connectedTo.includes(toVentID);
  }

  /** @returns all vents directly reachable from `ventID` */
  public getConnectedVents(ventID: string): VentNode[] {
    const from = this._ventsById.get(ventID);
    if (!from) {
      return [];
    }
    return from.connectedTo
      .map(id => this._ventsById.get(id))
      .filter((v): v is VentNode => v !== undefined);
  }

  /**
   * @param location player coordinates to check
   * @param ventID target vent ID
   * @param maxRangePx max Euclidean distance (defaults to {@link VENT_INTERACT_RANGE_PX})
   * @returns true if `ventID` exists and `location` is within `maxRangePx`
   */
  public isWithinRange(
    location: { x: number; y: number },
    ventID: string,
    maxRangePx: number = VENT_INTERACT_RANGE_PX,
  ): boolean {
    const vent = this._ventsById.get(ventID);
    if (!vent) {
      return false;
    }
    return Math.hypot(location.x - vent.x, location.y - vent.y) <= maxRangePx;
  }
}
