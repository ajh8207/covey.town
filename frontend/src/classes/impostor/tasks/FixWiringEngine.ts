// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';
import { WIRE_COLOURS, WireColour } from './SwitchboardPanelLayout';

/** Puts colours in a random order (Fisher-Yates); tests pass their own order instead. */
function shuffled(colours: WireColour[]): WireColour[] {
  const result = [...colours];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const swap = result[i];
    result[i] = result[j];
    result[j] = swap;
  }
  return result;
}

/**
 * Handles the logic for the Fix Wiring task: four coloured wires start on the left, in a fixed
 * order, and each must be plugged into the right-hand jack of the same colour. The right-hand
 * colours are put in a new random order every time the task starts.
 */
export default class FixWiringEngine implements TaskEngine {
  private readonly _order: (colours: WireColour[]) => WireColour[];

  private _rightColours: WireColour[];

  private readonly _connected = new Set<number>();

  /**
   * @param order puts the right-hand colours in order; random by default, fixed in tests
   */
  constructor(order: (colours: WireColour[]) => WireColour[] = shuffled) {
    this._order = order;
    this._rightColours = this._order([...WIRE_COLOURS]);
  }

  /** The colour of each left jack's wire, top to bottom. */
  get leftColours(): ReadonlyArray<WireColour> {
    return WIRE_COLOURS;
  }

  /** The colour each right jack wants, top to bottom. */
  get rightColours(): ReadonlyArray<WireColour> {
    return this._rightColours;
  }

  /**
   * Whether the wire from a left jack is plugged in.
   *
   * @param leftIndex the left jack, 0 at the top
   * @returns true once that wire went into its matching jack
   */
  isConnected(leftIndex: number): boolean {
    return this._connected.has(leftIndex);
  }

  /**
   * Plugs the wire from a left jack into a right jack.
   *
   * @param leftIndex the left jack the wire comes from, 0 at the top
   * @param rightIndex the right jack it is dropped on, 0 at the top
   * @returns true if the colours match and the wire was not plugged in yet; false otherwise
   */
  connect(leftIndex: number, rightIndex: number): boolean {
    const colour = WIRE_COLOURS[leftIndex];
    if (colour === undefined || this._connected.has(leftIndex)) {
      return false;
    }
    if (this._rightColours[rightIndex] !== colour) {
      return false;
    }
    this._connected.add(leftIndex);
    return true;
  }

  /** Whether every wire is plugged into its matching jack. */
  isComplete(): boolean {
    return this._connected.size === WIRE_COLOURS.length;
  }

  /** Unplugs every wire and puts the right-hand colours in a new order. */
  reset(): void {
    this._connected.clear();
    this._rightColours = this._order([...WIRE_COLOURS]);
  }
}
