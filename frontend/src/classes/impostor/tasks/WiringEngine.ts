import { TaskEngine } from './TaskEngine';

export type WireColor = 'red' | 'blue' | 'yellow' | 'green';

/** Default wire colors for the Wiring task. */
const DEFAULT_WIRE_COLORS: WireColor[] = ['red', 'blue', 'yellow', 'green'];

/**
 * Engine for the Wiring task.
 *
 * Players must connect each wire to its matching color.
 */
export default class WiringEngine implements TaskEngine {
  private _connectedWires: Set<WireColor> = new Set();

  private readonly _wireColors: readonly WireColor[];

  constructor(wireColors: readonly WireColor[] = DEFAULT_WIRE_COLORS) {
    if (new Set(wireColors).size !== wireColors.length) {
      throw new Error('Wire colors must be unique');
    }

    if (wireColors.length === 0) {
      throw new Error('At least one wire is required');
    }

    this._wireColors = [...wireColors];
  }

  /**
   * Connects two wires if their colors match.
   *
   * @returns True if the connection is correct, false otherwise.
   */
  connectWires(leftColor: WireColor, rightColor: WireColor): boolean {
    if (this.isComplete()) {
      return false;
    }

    if (!this._wireColors.includes(leftColor) || !this._wireColors.includes(rightColor)) {
      return false;
    }

    if (leftColor !== rightColor || this._connectedWires.has(leftColor)) {
      return false;
    }

    this._connectedWires.add(leftColor);
    return true;
  }

  /**
   * Returns the number of correctly connected wires.
   */
  get progress(): number {
    return this._connectedWires.size;
  }

  /**
   * Returns the total number of wires.
   */
  get totalWires(): number {
    return this._wireColors.length;
  }

  /**
   * Returns the colors that have been connected.
   */
  get connectedWires(): readonly WireColor[] {
    return [...this._connectedWires];
  }

  /**
   * Checks whether every wire has been connected.
   */
  isComplete(): boolean {
    return this._connectedWires.size === this._wireColors.length;
  }

  /**
   * Resets the wiring task.
   */
  reset(): void {
    this._connectedWires.clear();
  }
}
