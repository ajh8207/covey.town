// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The ship's blueprint for the M map: every room and hallway outline from the ship map's
// ShipRoom objects, the room names, the colours for each side, and where this player's tasks are.
// Pure geometry, no Phaser, so it is tested in Jest.
import { ImpostorTask } from '../../../types/CoveyTownSocket';
import { stationsToDo } from '../highlights/StationReach';
import { MapPoint, TiledShape, killRoom } from '../crew/KillRoom';

/** A room or hallway on the blueprint. */
export interface BlueprintShape {
  /** The ShipRoom object's name, such as UpperEngine */
  name: string;
  /** The outline, in map pixels */
  points: MapPoint[];
  /** Whether it is a hallway (drawn, but not named) */
  hallway: boolean;
  /** The name shown on the blueprint; undefined for hallways */
  label?: string;
  /** Where the name goes: the middle of the outline */
  labelAt: MapPoint;
}

/** ShipRoom objects that are not rooms. */
const notRooms: ReadonlySet<string> = new Set(['EmergencyButton']);

/** Names written as the ship's signs write them, not split into words. */
const labelExceptions: Readonly<Record<string, string>> = { MedBay: 'MEDBAY', O2: 'O2' };

/**
 * The name of a room as the blueprint shows it: words split at capitals, in capitals.
 *
 * @param name the ShipRoom object's name, such as UpperEngine
 * @returns the label, such as UPPER ENGINE
 */
export function roomLabel(name: string): string {
  return labelExceptions[name] ?? name.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toUpperCase();
}

/**
 * The middle of an outline (its centre of area), where its name is written.
 *
 * @param points the outline
 * @returns the middle point
 */
export function outlineMiddle(points: ReadonlyArray<MapPoint>): MapPoint {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const cross = points[j].x * points[i].y - points[i].x * points[j].y;
    area += cross;
    cx += (points[j].x + points[i].x) * cross;
    cy += (points[j].y + points[i].y) * cross;
  }
  if (Math.abs(area) < 1e-6) {
    const n = Math.max(1, points.length);
    return {
      x: points.reduce((sum, p) => sum + p.x, 0) / n,
      y: points.reduce((sum, p) => sum + p.y, 0) / n,
    };
  }
  return { x: cx / (3 * area), y: cy / (3 * area) };
}

/**
 * Every room and hallway outline on the ship map.
 *
 * @param objects every object on the map
 * @returns the shapes to draw, rooms named
 */
export function blueprintShapes(objects: ReadonlyArray<TiledShape>): BlueprintShape[] {
  return objects
    .filter(o => o.type === 'ShipRoom' && o.name && !notRooms.has(o.name))
    .filter(o => (o.polygon?.length ?? 0) >= 3)
    .map(o => {
      const name = o.name as string;
      const points = (o.polygon ?? []).map(p => ({
        x: (o.x ?? 0) + (p.x ?? 0),
        y: (o.y ?? 0) + (p.y ?? 0),
      }));
      const hallway = /Hallway$/.test(name);
      return {
        name,
        points,
        hallway,
        label: hallway ? undefined : roomLabel(name),
        labelAt: outlineMiddle(points),
      };
    });
}

/**
 * The room a point is in, or in a hallway the nearest room, as its blueprint label.
 *
 * @param point the point, in map pixels
 * @param shapes the blueprint's shapes
 * @returns the room's label, or undefined when there are no rooms
 */
export function roomOfPoint(
  point: MapPoint,
  shapes: ReadonlyArray<BlueprintShape>,
): string | undefined {
  const rooms = shapes.filter(shape => !shape.hallway);
  const name = killRoom(
    point,
    rooms.map(room => ({ name: room.name, points: room.points })),
  );
  return name === undefined ? undefined : roomLabel(name);
}

/** The colours of the blueprint for one side. */
export interface BlueprintColours {
  /** Room floors */
  room: number;
  /** Hallway floors, a shade darker */
  hallway: number;
  /** The outlines */
  line: number;
  /** The see-through panel behind the map */
  panel: number;
  /** The panel's edge */
  panelEdge: number;
}

/**
 * The blueprint's colours: blue for a Crewmate, red for an Impostor (Kush's design, Nov 10).
 * Only this player's own browser knows its role, so nobody else learns anything from it.
 *
 * @param impostor whether this player is an Impostor in a running match
 * @returns the colours
 */
export function blueprintColours(impostor: boolean): BlueprintColours {
  return impostor
    ? { room: 0xc4313b, hallway: 0xa52a33, line: 0x07080d, panel: 0x22080c, panelEdge: 0xff6b6b }
    : { room: 0x2b6fd6, hallway: 0x2459b0, line: 0x07080d, panel: 0x081530, panelEdge: 0x7fb4ff };
}

/** The admin map's colours: an X-ray green screen with glowing outlines. */
export const adminMapColours: Readonly<BlueprintColours> = {
  room: 0x0d3b1f,
  hallway: 0x0a2f19,
  line: 0x8dffb0,
  panel: 0x03140a,
  panelEdge: 0x8dffb0,
};

/** A station the player still has to visit, and where to mark it. */
export interface TaskMarker {
  station: string;
  at: MapPoint;
}

/**
 * Where to mark this player's tasks on the blueprint: each station of their unfinished tasks
 * that they have not done yet. A finished station loses its mark.
 *
 * @param tasks this player's tasks, from their private state
 * @param stationAt where each station is, in map pixels (undefined if it is not on the map)
 * @returns one marker per station still to do
 */
export function taskMarkers(
  tasks: ReadonlyArray<ImpostorTask>,
  stationAt: (station: string) => MapPoint | undefined,
): TaskMarker[] {
  return [...stationsToDo(tasks)].flatMap(station => {
    const at = stationAt(station);
    return at ? [{ station, at }] : [];
  });
}

/**
 * Whether a point is inside an outline (even-odd rule).
 *
 * @param point the point, in map pixels
 * @param points the outline
 * @returns true if the point is inside
 */
export function insideOutline(point: MapPoint, points: ReadonlyArray<MapPoint>): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    const crosses = a.y > point.y !== b.y > point.y;
    if (crosses && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** How many crewmates stand in one room, for the admin map. */
export interface RoomHeadcount {
  /** The room's ShipRoom name */
  name: string;
  /** Where to draw the crowd: the room's middle */
  at: MapPoint;
  count: number;
}

/**
 * The admin map's headcount, as in the genre: how many crewmates stand in each room right now,
 * without saying who. Players in hallways are not counted, and rooms with nobody are left out.
 *
 * @param positions where each living crewmate is, in map pixels
 * @param shapes the blueprint's shapes
 * @returns one headcount per room with someone in it, in the blueprint's order
 */
export function roomHeadcounts(
  positions: ReadonlyArray<MapPoint>,
  shapes: ReadonlyArray<BlueprintShape>,
): RoomHeadcount[] {
  return shapes
    .filter(shape => !shape.hallway)
    .map(shape => ({
      name: shape.name,
      at: shape.labelAt,
      count: positions.filter(position => insideOutline(position, shape.points)).length,
    }))
    .filter(room => room.count > 0);
}
