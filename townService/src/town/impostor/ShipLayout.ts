/** Supported object types for Skeld ship layout */
export type ShipObjectType =
  | 'ShipRoom'
  | 'TaskStation'
  | 'Door'
  | 'MeetingSeat'
  | 'SpawnSeat'
  | 'Vent';

/** Point represented by absolute map coordinates */
export interface ShipPoint {
  /** Horizontal position in map pixels */
  readonly x: number;
  /** Vertical position in map pixels */
  readonly y: number;
}

/** Supported object imported from the ship map */
export interface ShipLayoutObject {
  /** Unique identifier for the object */
  readonly id: number;
  /** Name of the object */
  readonly name: string;
  /** Type of the object */
  readonly type: ShipObjectType;
  /** Horizontal position in map pixels */
  readonly x: number;
  /** Vertical position in map pixels */
  readonly y: number;
  /** Width of the object in map pixels */
  readonly width: number;
  /** Height of the object in map pixels */
  readonly height: number;
  /** Rotation of the object in degrees */
  readonly rotation: number;
  /** Polygon defining the object's shape in absolute map coordinates */
  readonly polygon: readonly ShipPoint[];
  /** Additional properties associated with the object */
  readonly properties: readonly unknown[];
}

interface TiledObject {
  id: number;
  name?: string;
  type?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  rotation?: number;
  polygon?: ShipPoint[];
  properties?: unknown[];
}

interface TiledLayer {
  name?: string;
  type: string;
  objects?: TiledObject[];
  layers?: TiledLayer[];
}

interface TiledMap {
  layers: TiledLayer[];
}

/** Supported ship object types for the impostor ship layout */
const SUPPORTED_TYPES: readonly ShipObjectType[] = [
  'ShipRoom',
  'TaskStation',
  'Door',
  'MeetingSeat',
  'SpawnSeat',
  'Vent',
];

function isShipObjectType(type: string | undefined): type is ShipObjectType {
  return type !== undefined && SUPPORTED_TYPES.some(supportedType => supportedType === type);
}

/**
 * Parses Tiled map objects used by the server-side Impostor Ship.
 *
 * Polygon coordinates are converted from object-relative coordinates
 * into absolute map coordinates, accounting for object rotation.
 */
export class ShipLayout {
  /** ShipRoom objects parsed from the Tiled map */
  public readonly shipRooms: readonly ShipLayoutObject[];

  /** TaskStation objects parsed from the Tiled map */
  public readonly taskStations: readonly ShipLayoutObject[];

  /** Door objects parsed from the Tiled map */
  public readonly doors: readonly ShipLayoutObject[];

  /** MeetingSeat objects parsed from the Tiled map */
  public readonly meetingSeats: readonly ShipLayoutObject[];

  /** SpawnSeat objects parsed from the Tiled map */
  public readonly spawnSeats: readonly ShipLayoutObject[];

  /** Vent objects parsed from the Tiled map */
  public readonly vents: readonly ShipLayoutObject[];

  private constructor(objects: ShipLayoutObject[]) {
    this.shipRooms = objects.filter(object => object.type === 'ShipRoom');
    this.taskStations = objects.filter(object => object.type === 'TaskStation');
    this.doors = objects.filter(object => object.type === 'Door');
    this.meetingSeats = objects.filter(object => object.type === 'MeetingSeat');
    this.spawnSeats = objects.filter(object => object.type === 'SpawnSeat');
    this.vents = objects.filter(object => object.type === 'Vent');
  }

  /**
   * Builds a ShipLayout from an already-loaded Tiled JSON map.
   *
   * @param map Tiled JSON map containing the ship objects.
   * @returns Parsed ship layout.
   * @throws Error if no Objects layer is found.
   */
  public static fromMap(map: TiledMap): ShipLayout {
    const objectLayers: TiledLayer[] = [];

    const findObjectLayers = (layers: TiledLayer[]): void => {
      for (const layer of layers) {
        if (layer.type === 'objectgroup' && layer.name === 'Objects') {
          objectLayers.push(layer);
        }

        if (layer.type === 'group' && layer.layers) {
          findObjectLayers(layer.layers);
        }
      }
    };

    findObjectLayers(map.layers);

    if (objectLayers.length === 0) {
      throw new Error('ShipLayout: Objects layer not found in Skeld map');
    }

    const objects: ShipLayoutObject[] = [];

    for (const layer of objectLayers) {
      for (const tiledObject of layer.objects ?? []) {
        if (isShipObjectType(tiledObject.type)) {
          const rotation = tiledObject.rotation ?? 0;
          const radians = (rotation * Math.PI) / 180;
          const cos = Math.cos(radians);
          const sin = Math.sin(radians);

          const polygon = (tiledObject.polygon ?? []).map(point => ({
            x: tiledObject.x + point.x * cos - point.y * sin,
            y: tiledObject.y + point.x * sin + point.y * cos,
          }));

          objects.push({
            id: tiledObject.id,
            name: tiledObject.name ?? '',
            type: tiledObject.type,
            x: tiledObject.x,
            y: tiledObject.y,
            width: tiledObject.width ?? 0,
            height: tiledObject.height ?? 0,
            rotation,
            polygon,
            properties: tiledObject.properties ?? [],
          });
        }
      }
    }

    return new ShipLayout(objects);
  }

  /**
   * Returns all supported objects in the layout.
   */
  public getAllObjects(): readonly ShipLayoutObject[] {
    return [
      ...this.shipRooms,
      ...this.taskStations,
      ...this.doors,
      ...this.meetingSeats,
      ...this.spawnSeats,
    ];
  }

  /**
   * Finds a supported object by its Tiled object ID.
   *
   * @param id Tiled object ID to search for.
   * @returns Matching object, or undefined if not found.
   */
  public getObjectById(id: number): ShipLayoutObject | undefined {
    return this.getAllObjects().find(object => object.id === id);
  }

  /**
   * Finds a task station by its Tiled object name.
   *
   * @param name Name of the task station.
   * @returns Matching task station, or undefined if not found.
   */
  public getTaskStation(name: string): ShipLayoutObject | undefined {
    return this.taskStations.find(object => object.name === name);
  }

  /**
   * Finds a door by its Tiled object name (e.g. 'Door' for the lobby blast door in Task DS-3).
   *
   * @param name Name of the door.
   * @returns Matching door, or undefined if not found.
   */
  public getDoor(name: string): ShipLayoutObject | undefined {
    return this.doors.find(object => object.name === name);
  }

  /**
   * Checks whether a point lies inside an object's polygon (ray casting).
   * Objects without a polygon, such as meeting seats, never contain anything.
   *
   * @param object Ship object to test.
   * @param point Position in absolute map coordinates.
   * @returns True if the point is inside the polygon.
   */
  public static contains(object: ShipLayoutObject, point: ShipPoint): boolean {
    const vertices = object.polygon;
    let inside = false;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i, i += 1) {
      const a = vertices[i];
      const b = vertices[j];
      const straddles = a.y > point.y !== b.y > point.y;
      if (straddles && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
        inside = !inside;
      }
    }
    return inside;
  }

  /**
   * Finds the first ship room containing the given point.
   *
   * Some rooms may consist of multiple polygons. For example, Shields has
   * multiple room objects, so this method checks every room polygon.
   *
   * @param point - The map position to check.
   * @returns The first matching room, or undefined if the point is outside all rooms.
   */
  public roomAt(point: ShipPoint): ShipLayoutObject | undefined {
    return this.shipRooms.find(room => ShipLayout.contains(room, point));
  }
}
