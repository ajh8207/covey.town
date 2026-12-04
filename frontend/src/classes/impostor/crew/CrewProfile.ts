// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// What players chose for themselves in the lobby: a display name and a suit colour. The server
// keeps every player's choices in the public game state and this store mirrors them, so every
// browser shows the same names and colours. This player's own choices are also kept here from
// the moment they are made, so the screen changes at once while the server is being told.
import { ImpostorPlayerProfile } from '../../../types/CoveyTownSocket';
import { COSMETIC_SLOTS, CosmeticSlot, isCosmeticId } from '../cosmetics/CosmeticsCatalogue';
import { CREW_COLOURS, chooseCrewColour } from './CrewLook';

/** The longest display name allowed, in characters: the server's DISPLAY_NAME_MAX_LENGTH. */
export const DISPLAY_NAME_MAX = 16;

/** What each crew colour is called, in the order of CREW_COLOURS. */
export const CREW_COLOUR_NAMES: readonly string[] = [
  'Tomato',
  'Cobalt',
  'Lime',
  'Tangerine',
  'Grape',
  'Sky',
  'Mustard',
  'Bubblegum',
  'Mint',
  'Cream',
];

/** A player's choices. The colour is a position in CREW_COLOURS. */
export type CrewProfile = ImpostorPlayerProfile;

/**
 * Tidies a display name as it is typed: no control characters, no leading or doubled spaces, and
 * no longer than DISPLAY_NAME_MAX. A trailing space is kept so the next word can be typed.
 *
 * @param raw the text from the name box
 * @returns the name to keep
 */
export function cleanDisplayName(raw: string): string {
  const spaced = raw.replace(/\s+/g, ' ');
  const printable = [...spaced].filter(char => char >= ' ' && char !== '\u007f').join('');
  return printable.trimStart().slice(0, DISPLAY_NAME_MAX);
}

/**
 * Whether two profiles show the same thing. A space typed at the end of a name does not count,
 * because the server trims it.
 *
 * @param a one profile
 * @param b the other, or undefined for a player with no profile
 * @returns true if both have the same name, colour and cosmetics
 */
export function sameProfile(a: CrewProfile, b: CrewProfile | undefined): boolean {
  const name = (profile: CrewProfile | undefined) => profile?.displayName?.trim() ?? '';
  return (
    name(a) === name(b) &&
    a.colour === b?.colour &&
    COSMETIC_SLOTS.every(slot => a[slot] === b?.[slot])
  );
}

/** Keeps every player's choices and tells listeners when one changes. */
export class CrewProfileStore {
  /** What the server says each player chose. */
  private _shared = new Map<string, CrewProfile>();

  /** What was chosen in this browser, which wins here until the server says otherwise. */
  private readonly _own = new Map<string, CrewProfile>();

  private readonly _listeners = new Set<() => void>();

  /**
   * A player's choices as this browser shows them.
   *
   * @param playerID the player's ID
   * @returns their choices, empty if they made none
   */
  public profileOf(playerID: string): CrewProfile {
    return this._own.get(playerID) ?? this._shared.get(playerID) ?? {};
  }

  /**
   * What was chosen for a player in this browser, whether or not the server has it yet.
   *
   * @param playerID the player's ID
   * @returns the choices, or undefined if none were made here
   */
  public ownProfileOf(playerID: string): CrewProfile | undefined {
    return this._own.get(playerID);
  }

  /**
   * The name to show for a player: their display name, or the fallback if they have none.
   *
   * @param playerID the player's ID
   * @param fallback the player's user name
   * @returns the name to show
   */
  public displayNameOf(playerID: string, fallback: string): string {
    return this.profileOf(playerID).displayName?.trim() || fallback;
  }

  /**
   * Sets a player's display name in this browser. An empty name goes back to the user name.
   *
   * @param playerID the player's ID
   * @param raw the text from the name box
   */
  public setDisplayName(playerID: string, raw: string): void {
    const rest: CrewProfile = { ...this.profileOf(playerID) };
    delete rest.displayName;
    const displayName = cleanDisplayName(raw);
    this._own.set(playerID, displayName ? { ...rest, displayName } : rest);
    this._notify();
  }

  /**
   * Sets a player's suit colour in this browser. A number that is not a position in CREW_COLOURS
   * is ignored.
   *
   * @param playerID the player's ID
   * @param colour a position in CREW_COLOURS
   */
  public setColour(playerID: string, colour: number): void {
    if (!Number.isInteger(colour) || colour < 0 || colour >= CREW_COLOURS.length) {
      return;
    }
    this._own.set(playerID, { ...this.profileOf(playerID), colour });
    this._repaint(playerID);
    this._notify();
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Sets one cosmetic of a player in this browser: a hat, pet, visor, skin or name plate. An id
   * that is not a real item of that slot is ignored; undefined takes the cosmetic off.
   *
   * @param playerID the player's ID
   * @param slot which kind of cosmetic
   * @param id the item's id, or undefined for none
   */
  public setCosmetic(playerID: string, slot: CosmeticSlot, id: string | undefined): void {
    if (id !== undefined && !isCosmeticId(slot, id)) {
      return;
    }
    const rest: CrewProfile = { ...this.profileOf(playerID) };
    delete rest[slot];
    this._own.set(playerID, id === undefined ? rest : { ...rest, [slot]: id });
    this._notify();
  }

  /**
   * Takes back what was chosen for a player in this browser (the server refused it), so the
   * server's version shows again.
   *
   * @param playerID the player's ID
   */
  public dropOwn(playerID: string): void {
    if (this._own.delete(playerID)) {
      this._repaint(playerID);
      this._notify();
    }
  }

  /**
   * Takes the server's list of every player's choices. Listeners are told only if it changed.
   *
   * @param profiles the choices by player ID, from the public game state
   */
  public applyShared(profiles: Readonly<Record<string, CrewProfile>> | undefined): void {
    const next = new Map(Object.entries(profiles ?? {}));
    const ids = new Set([...this._shared.keys(), ...next.keys()]);
    const changed = [...ids].filter(id => !sameProfile(next.get(id) ?? {}, this._shared.get(id)));
    this._shared = next;
    if (changed.length > 0) {
      changed.forEach(id => this._repaint(id));
      this._notify();
    }
  }

  /**
   * Calls a listener whenever any choice changes.
   *
   * @param listener what to call
   * @returns a function that stops the calls
   */
  public subscribe(listener: () => void): () => void {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  /** Forgets every choice. */
  public clear(): void {
    const ids = [...this._shared.keys(), ...this._own.keys()];
    this._shared = new Map();
    this._own.clear();
    ids.forEach(id => this._repaint(id));
    this._notify();
  }

  /** Makes the colour a player is drawn in follow their profile. */
  private _repaint(playerID: string): void {
    const { colour } = this.profileOf(playerID);
    chooseCrewColour(playerID, colour === undefined ? undefined : CREW_COLOURS[colour]);
  }

  private _notify(): void {
    this._listeners.forEach(listener => listener());
  }
}

/** The choices of the players this browser knows about. */
export const crewProfiles = new CrewProfileStore();
