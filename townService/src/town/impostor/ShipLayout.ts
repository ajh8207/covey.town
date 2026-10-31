export type ShipObjectType = 'ShipRoom' | 'TaskStation' | 'Door' | 'MeetingSeat' | 'SpawnSeat';

export interface ShipPoint {
  x: number;
  y: number;
}

export interface ShipLayoutObject {
  id: number;
  name: string;
  type: ShipObjectType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  polygon: ShipPoint[];
  properties: unknown[];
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

const SUPPORTED_TYPES: readonly ShipObjectType[] = [
  'ShipRoom',
  'TaskStation',
  'Door',
  'MeetingSeat',
  'SpawnSeat',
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
  /** All ship rooms parsed from map */
  public readonly shipRooms: ShipLayoutObject[];

  /** All task stations parsed from map */
  public readonly taskStations: ShipLayoutObject[];

  /** All doors parsed from map */
  public readonly doors: ShipLayoutObject[];

  /** All meeting seats parsed from map */
  public readonly meetingSeats: ShipLayoutObject[];

  /** All spawn seats parsed from map */
  public readonly spawnSeats: ShipLayoutObject[];

  private constructor(objects: ShipLayoutObject[]) {
    this.shipRooms = objects.filter(object => object.type === 'ShipRoom');
    this.taskStations = objects.filter(object => object.type === 'TaskStation');
    this.doors = objects.filter(object => object.type === 'Door');
    this.meetingSeats = objects.filter(object => object.type === 'MeetingSeat');
    this.spawnSeats = objects.filter(object => object.type === 'SpawnSeat');
  }

  /**
   * Builds a ShipLayout from an already-loaded Tiled JSON map.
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
  public getAllObjects(): ShipLayoutObject[] {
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
   */
  public getObjectById(id: number): ShipLayoutObject | undefined {
    return this.getAllObjects().find(object => object.id === id);
  }

  /**
   * Finds a task station by its Tiled object name.
   */
  public getTaskStation(name: string): ShipLayoutObject | undefined {
    return this.taskStations.find(object => object.name === name);
  }
}
