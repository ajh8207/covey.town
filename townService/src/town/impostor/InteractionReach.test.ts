// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The server's copy of the task consoles and the emergency button must match the ship map, the
// station outlines and the client's reach rules, or honest players would be refused.
import fs from 'fs';
import path from 'path';

import { TASK_POOL } from '../games/ImpostorGame';
import {
  CLIENT_EDGE_RANGE_PX,
  CLIENT_EMERGENCY_REACH_PX,
  CLIENT_KEEP_MARGIN_PX,
  emergencyButtonSpot,
  EMERGENCY_REACH_PX,
  ESTIMATE_SLACK_PX,
  taskConsoles,
  TASK_REACH_PX,
  distanceToConsole,
  isWithinEmergencyReach,
  isWithinTaskReach,
  taskConsoleOf,
} from './InteractionReach';

const FRONTEND = path.resolve(__dirname, '../../../../frontend');

function readFrontend(relative: string): string {
  return fs.readFileSync(path.join(FRONTEND, relative), 'utf8');
}

/** A Tiled object as stored in skeld.json (only the fields read here). */
interface MapObject {
  name?: string;
  type?: string;
  x: number;
  y: number;
  polygon?: { x: number; y: number }[];
}

/** One entry of highlights.json. */
interface HighlightEntry {
  station: string;
  x: number;
  y: number;
  width: number;
  height: number;
  reach?: { x: number; y: number; width: number; height: number };
}

interface MapLayer {
  objects?: MapObject[];
  layers?: MapLayer[];
}

function allObjects(layers: MapLayer[]): MapObject[] {
  return layers.flatMap(layer => [...(layer.objects ?? []), ...allObjects(layer.layers ?? [])]);
}

const MAP_OBJECTS = allObjects(
  JSON.parse(readFrontend('public/assets/maps/skeld.json')).layers as MapLayer[],
);
const HIGHLIGHTS = JSON.parse(
  readFrontend('public/assets/ui/highlights/highlights.json'),
) as HighlightEntry[];
const SCENE_SOURCE = readFrontend('src/components/Town/ImpostorShipScene.ts');
const REACH_SOURCE = readFrontend('src/classes/impostor/highlights/StationReach.ts');

describe('InteractionReach', () => {
  describe('in sync with the ship map and the client', () => {
    const stationNames = MAP_OBJECTS.filter(object => object.type === 'TaskStation').map(
      object => object.name as string,
    );

    it('has a console for exactly the TaskStations of skeld.json', () => {
      expect(Object.keys(taskConsoles).sort()).toEqual([...stationNames].sort());
    });

    it('takes each console box from highlights.json the way the ship scene does', () => {
      for (const name of stationNames) {
        const entry = HIGHLIGHTS.find(each => each.station === name);
        // Without an outline the client would use its point range instead of this box.
        expect(entry).toBeDefined();
        if (!entry) {
          return;
        }
        const margin = 40;
        const expected = entry.reach ?? {
          x: entry.x + margin,
          y: entry.y + margin,
          width: entry.width - 2 * margin,
          height: entry.height - 2 * margin,
        };
        expect({ name, ...taskConsoles[name] }).toEqual({ name, ...expected });
      }
    });

    it('covers every station a crewmate can be handed', () => {
      const pooled = TASK_POOL.flatMap(task => task.stages.flatMap(stage => stage.stationIds));
      expect(pooled.filter(station => !taskConsoleOf(station))).toEqual([]);
    });

    it('puts the emergency button at the middle of its polygon points', () => {
      const button = MAP_OBJECTS.find(object => object.name === 'EmergencyButton');
      const points = button?.polygon ?? [];
      expect(points.length).toBeGreaterThan(0);
      const x = (button?.x ?? 0) + points.reduce((sum, p) => sum + p.x, 0) / points.length;
      const y = (button?.y ?? 0) + points.reduce((sum, p) => sum + p.y, 0) / points.length;
      expect(emergencyButtonSpot.x).toBeCloseTo(x, 1);
      expect(emergencyButtonSpot.y).toBeCloseTo(y, 1);
    });

    it('uses the same reach numbers as the client', () => {
      expect(REACH_SOURCE).toContain(`export const EDGE_RANGE = ${CLIENT_EDGE_RANGE_PX};`);
      expect(REACH_SOURCE).toContain(`export const KEEP_MARGIN = ${CLIENT_KEEP_MARGIN_PX};`);
      expect(SCENE_SOURCE).toContain(`const EMERGENCY_REACH = ${CLIENT_EMERGENCY_REACH_PX};`);
      expect(SCENE_SOURCE).toContain('const OUTLINE_MARGIN = 40;');
    });
  });

  describe('the ranges', () => {
    it('adds the estimate error (250 ms at 400 px/s) to each client reach', () => {
      expect(ESTIMATE_SLACK_PX).toBe(100);
      expect(TASK_REACH_PX).toBe(250);
      expect(EMERGENCY_REACH_PX).toBe(440);
    });

    it('measures to the nearest edge of the console, and 0 inside it', () => {
      const box = { x: 100, y: 200, width: 50, height: 40 };
      expect(distanceToConsole({ x: 120, y: 210 }, box)).toBe(0);
      expect(distanceToConsole({ x: 160, y: 220 }, box)).toBe(10);
      expect(distanceToConsole({ x: 153, y: 244 }, box)).toBe(5);
    });

    it('accepts up to TASK_REACH_PX from the box, and refuses past it', () => {
      const box = taskConsoles.FixWiring6;
      const middleY = box.y + box.height / 2;
      const right = box.x + box.width;
      expect(isWithinTaskReach({ x: right + TASK_REACH_PX, y: middleY }, box)).toBe(true);
      expect(isWithinTaskReach({ x: right + TASK_REACH_PX + 1, y: middleY }, box)).toBe(false);
    });

    it('refuses NaN and Infinity positions', () => {
      const box = taskConsoles.SubmitScan;
      expect(isWithinTaskReach({ x: NaN, y: box.y }, box)).toBe(false);
      expect(isWithinTaskReach({ x: box.x, y: Infinity }, box)).toBe(false);
      expect(isWithinEmergencyReach({ x: NaN, y: emergencyButtonSpot.y })).toBe(false);
      expect(isWithinEmergencyReach({ x: emergencyButtonSpot.x, y: -Infinity })).toBe(false);
    });

    it('accepts up to EMERGENCY_REACH_PX from the button, and refuses past it', () => {
      const { x, y } = emergencyButtonSpot;
      expect(isWithinEmergencyReach({ x, y: y + EMERGENCY_REACH_PX })).toBe(true);
      expect(isWithinEmergencyReach({ x, y: y + EMERGENCY_REACH_PX + 1 })).toBe(false);
    });

    it('knows no station by an inherited property name', () => {
      expect(taskConsoleOf('NoSuchStation')).toBeUndefined();
      expect(taskConsoleOf('__proto__')).toBeUndefined();
      expect(taskConsoleOf('constructor')).toBeUndefined();
      expect(taskConsoleOf('toString')).toBeUndefined();
    });
  });
});
