// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Every sound the ship can make, in one table: which recorded files (or which synthesized recipe)
// a cue plays, on which bus, how loud, and how much each repeat may vary. No Phaser, so it is
// tested in Jest. Tune the game's sound here.
import { SynthRecipeName } from './SynthRecipes';
import { ImpostorRole } from '../../../types/CoveyTownSocket';

/** Where the audio files are served from. */
export const AUDIO_PATH = '/assets/audio';

/**
 * A volume group. Each has its own level, so the ambience can sit well under voice chat while
 * the effects stay clear.
 */
export type SoundBus = 'sfx' | 'ui' | 'ambience';

/** How loud each bus is (0 to 1). Agora voice chat is always on in a match, so all sit under it. */
export const busVolume: Readonly<Record<SoundBus, number>> = {
  sfx: 0.55,
  ui: 0.45,
  ambience: 0.3,
};

/** Every recorded file the ship loads: its sound key and its file in AUDIO_PATH. */
export const soundFiles: Readonly<Record<string, string>> = Object.fromEntries(
  [
    'step_deck',
    'step_carpet',
    'step_tile',
    'step_plate',
    'step_grate',
    'door_open',
    'door_close',
    'kill_pop',
    'kill_bonk',
    'kill_zap',
    'kill_punch',
    'kill_fall',
    'kill_slash_1',
    'kill_slash_2',
    'amb_dungeon',
    'amb_hum',
    'amb_creak_1',
    'amb_creak_2',
    'amb_clank_1',
    'amb_clank_2',
    'amb_rattle',
    'amb_groan',
    'amb_moan',
    'ui_open',
    'ui_close',
    'ui_click',
    'ui_success',
    'ui_fail',
    'ui_switch',
    'ui_tick',
    'ui_swipe',
    'task_laser_1',
    'task_laser_2',
    'task_boom',
    'task_plug',
    'task_lever',
    'task_dump',
    'cannon',
    'vent',
    'alarm_report',
    'alarm_emergency',
    'reveal_crew',
    'reveal_impostor',
  ].map(name => [`sfx_${name}`, `${name}.ogg`]),
);

/** A cue that plays one of a few recordings. */
export interface SampleSource {
  kind: 'sample';
  /** Sound keys (from soundFiles); one is picked at random each time, never the same twice */
  keys: readonly string[];
  /** Playback rate (1 = as recorded; lower is deeper and slower) */
  rate?: number;
}

/** A cue that is synthesized on the spot (beeps, boops, alarms). */
export interface SynthSource {
  kind: 'synth';
  /** Which recipe in SynthRecipes */
  recipe: SynthRecipeName;
}

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * How far a cue pushes the ambience down while it plays, so an important moment (a meeting
 * alarm) is heard clearly over the bed instead of fighting it.
 */
export interface DuckSpec {
  /** The ambience level while ducked, as a share of its normal level (0.4 is about 8 dB down) */
  gain: number;
  /** How long it stays down, in milliseconds, before it rises back */
  holdMs: number;
}

/** How one cue sounds. */
export interface CueSpec {
  /** Which volume group it belongs to */
  bus: SoundBus;
  /** Its own volume (0 to 1), before the bus level and the distance falloff */
  volume: number;
  /** What it plays */
  source: SampleSource | SynthSource;
  /** How far each play's rate may stray, as a share (0.06 = up to 6% higher or lower) */
  rateJitter?: number;
  /** How far each play's volume may stray, as a share */
  volumeJitter?: number;
  /** If set, the ambience dips under this cue while it plays */
  duck?: DuckSpec;
}

/** The floor materials a footstep can sound like. */
export type FloorSurface = 'deck' | 'carpet' | 'tile' | 'plate' | 'grate';

const sample = (keys: readonly string[], rate?: number): SampleSource => ({
  kind: 'sample',
  keys: keys.map(key => `sfx_${key}`),
  rate,
});

const synth = (recipe: SynthRecipeName): SynthSource => ({ kind: 'synth', recipe });

/**
 * A footstep cue: one recording of one floor, played exactly the same every step, with no pitch or
 * level change (Kush: every step the same single note, nothing random).
 *
 * @param name the recording, such as step_tile
 * @param volume the cue's volume
 * @returns the cue
 */
const step = (name: string, volume: number): CueSpec => ({
  bus: 'sfx',
  volume,
  source: sample([name]),
});

/**
 * A distant ambience one-shot: its loudness varies a lot (near or far), its pitch hardly at all.
 *
 * @param keys the recordings
 * @param volume the cue's volume
 * @returns the cue
 */
const distant = (keys: readonly string[], volume: number): CueSpec => ({
  bus: 'ambience',
  volume,
  source: sample(keys),
  rateJitter: 0.03,
  volumeJitter: 0.25,
});

/**
 * Checks every entry is a CueSpec while keeping the entries' own names as the cue names.
 *
 * @param table the cue table
 * @returns the same table
 */
const cueTable = <T extends Record<string, CueSpec>>(table: T): T => table;

/** Every cue by name. */
export const cues = cueTable({
  // Footsteps: this player's own only, one per foot landing. Each floor has its own recordings at
  // one shared loudness; the volumes only even out the last dB or two, so walking from room to room
  // does not jump in level. The pitch varies by at most 3%: more than that sounds warbly.
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The deck
  // under the lobby and every hallway: one firm step played exactly the same every time, with
  // no pitch or volume variation (Kush: the same walking sound, on one single note).
  stepDeck: {
    bus: 'sfx',
    volume: 0.38,
    source: sample(['step_deck']),
  },
  stepCarpet: step('step_carpet', 0.48),
  stepTile: step('step_tile', 0.49),
  stepPlate: step('step_plate', 0.5),
  stepGrate: step('step_grate', 0.49),
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The lobby
  // door: vinish.dev's sci-fi door, a hiss and servo with a lock clunk, and a swish with a slam.
  doorOpen: { bus: 'sfx', volume: 0.7, source: sample(['door_open']) },
  doorClose: { bus: 'sfx', volume: 0.7, source: sample(['door_close']) },
  // The victim's kill pop-up, in time with its frames
  killPop: { bus: 'sfx', volume: 0.5, source: sample(['kill_pop']) },
  killSting: { bus: 'sfx', volume: 0.5, source: synth('killSting') },
  killBonk: { bus: 'sfx', volume: 0.85, source: sample(['kill_bonk']) },
  killZap: { bus: 'sfx', volume: 0.7, source: sample(['kill_zap']) },
  killPunch: { bus: 'sfx', volume: 0.8, source: sample(['kill_punch']) },
  killLand: { bus: 'sfx', volume: 0.45, source: sample(['kill_fall'], 1.1) },
  killFall: { bus: 'sfx', volume: 0.8, source: sample(['kill_fall'], 0.92) },
  // The killer's slash as they snap onto the victim
  killSlash: {
    bus: 'sfx',
    volume: 0.8,
    source: sample(['kill_slash_1', 'kill_slash_2']),
    rateJitter: 0.03,
  },
  // Ambience: a quiet bed loop, played exactly as recorded (any rate change on a low hum warbles),
  // and rare distant one-shots that vary in loudness and only a touch in pitch.
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The bed is
  // vinish.dev's dungeon loop (Kush's pick: wind, drips and far chains, 16 s), with the old ship
  // hum (24 s, high-passed so the two lows do not stack) about 10 dB under it: the two loops line
  // up again only every 48 s, so the dungeon's drips do not repeat in an obvious 16 s pattern.
  ambienceBed: { bus: 'ambience', volume: 0.65, source: sample(['amb_dungeon']) },
  ambienceHum: { bus: 'ambience', volume: 0.25, source: sample(['amb_hum']) },
  ambienceCreak: distant(['amb_creak_1', 'amb_creak_2'], 0.6),
  ambienceClank: distant(['amb_clank_1', 'amb_clank_2'], 0.5),
  ambienceRattle: distant(['amb_rattle'], 0.5),
  ambienceGroan: distant(['amb_groan'], 0.6),
  ambienceMoan: distant(['amb_moan'], 0.45),
  // Task screens: the shared frame and the scene play these for every task
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The task
  // sounds below are vinish.dev recordings now, each played the same way every time (Kush does not
  // want random pitch changes); see CREDITS.md for which sound each one is.
  panelOpen: { bus: 'ui', volume: 0.6, source: sample(['ui_open']) },
  panelClose: { bus: 'ui', volume: 0.55, source: sample(['ui_close']) },
  taskSuccess: { bus: 'ui', volume: 0.7, source: sample(['ui_success']) },
  taskFail: { bus: 'ui', volume: 0.6, source: sample(['ui_fail']) },
  // Task screens: each task's own sounds
  press: { bus: 'ui', volume: 0.45, source: sample(['ui_click']) },
  beep: { bus: 'ui', volume: 0.5, source: synth('beep') },
  boop: { bus: 'ui', volume: 0.5, source: synth('boop') },
  tick: { bus: 'ui', volume: 0.35, source: sample(['ui_tick']) },
  toggle: { bus: 'ui', volume: 0.8, source: sample(['ui_switch']) },
  // Two takes a semitone apart: a cue never plays the same take twice in a row, so with two they
  // simply alternate (variety with nothing random).
  laserShot: { bus: 'ui', volume: 0.5, source: sample(['task_laser_1', 'task_laser_2']) },
  asteroidHit: { bus: 'ui', volume: 0.55, source: sample(['task_boom']) },
  cardSwipe: { bus: 'ui', volume: 0.6, source: sample(['ui_swipe']) },
  wirePlug: { bus: 'ui', volume: 0.6, source: sample(['task_plug']), rateJitter: 0.03 },
  lever: { bus: 'ui', volume: 0.85, source: sample(['task_lever']) },
  garbageDump: { bus: 'sfx', volume: 0.75, source: sample(['task_dump']) },
  leafSuck: { bus: 'ui', volume: 0.45, source: synth('suck') },
  // Shared with other players (the server already decides who sees these)
  hullCannon: { bus: 'sfx', volume: 0.8, source: sample(['cannon']) },
  garbageOut: { bus: 'sfx', volume: 0.75, source: sample(['task_dump']) },
  scanHum: { bus: 'sfx', volume: 0.45, source: synth('scan') },
  ventClank: { bus: 'sfx', volume: 0.75, source: sample(['vent']), rateJitter: 0.03 },
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The duct
  // whoosh as this Impostor travels between vents: their own browser only (no one else hears it).
  ventWhoosh: { bus: 'sfx', volume: 0.6, source: synth('ventWhoosh') },
  // Match moments
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The two
  // meeting alarms are the loudest cues (about 7 dB over the task sounds) and dip the ambience
  // while they play. A reported body is a prison-door call: a heavy buzzer, the bolt thrown, the
  // door running open and slamming. An emergency is a red-alert klaxon over the same bolt clunk,
  // so the two sound like one family but cannot be mistaken for each other.
  meetingEmergency: {
    bus: 'sfx',
    volume: 0.85,
    source: sample(['alarm_emergency']),
    duck: { gain: 0.4, holdMs: 2400 },
  },
  meetingBody: {
    bus: 'sfx',
    volume: 0.85,
    source: sample(['alarm_report']),
    duck: { gain: 0.4, holdMs: 2100 },
  },
  gameOver: { bus: 'sfx', volume: 0.5, source: synth('gameOverSting') },
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The role
  // reveal card: a short inhale into a hit as the role word stamps in, then a tail that is silent
  // by 3.4 s (the card closes at 4 s). Both roles share the inhale and the synth engine; the
  // Crewmate lands on a bright open chord, the Impostor on a low boom and a dark sinking stab.
  // They sit in the alarm tier and hold the ambience down for the whole card.
  roleRevealCrew: {
    bus: 'sfx',
    volume: 0.85,
    source: sample(['reveal_crew']),
    duck: { gain: 0.4, holdMs: 3000 },
  },
  roleRevealImpostor: {
    bus: 'sfx',
    volume: 0.85,
    source: sample(['reveal_impostor']),
    duck: { gain: 0.4, holdMs: 3000 },
  },
});

/** The name of a cue in cues. */
export type CueName = keyof typeof cues;

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/** The loops that make the ambience bed, started together when the ship's sound starts. */
export const AMBIENCE_LOOPS: readonly CueName[] = ['ambienceBed', 'ambienceHum'];

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/** The reveal stinger for each secret role. */
export const revealCues: Readonly<Record<ImpostorRole, CueName>> = {
  Crewmate: 'roleRevealCrew',
  Impostor: 'roleRevealImpostor',
};

/** The footstep cue for each floor material. */
export const stepCues: Readonly<Record<FloorSurface, CueName>> = {
  deck: 'stepDeck',
  carpet: 'stepCarpet',
  tile: 'stepTile',
  plate: 'stepPlate',
  grate: 'stepGrate',
};

/** One play of a cue, with its random variant and jitter already chosen. */
export interface CuePlay {
  /** The sound key to play, for a sample cue */
  key?: string;
  /** The recipe to synthesize, for a synth cue */
  recipe?: SynthRecipeName;
  /** The volume, bus level included (0 to 1) */
  volume: number;
  /** The playback rate */
  rate: number;
}

/**
 * Picks how one cue plays this time: which recording (never the one played last time, if there
 * is a choice), and a slightly different rate and volume, so repeats do not sound identical.
 *
 * @param cue the cue's spec
 * @param random a number source in [0, 1); injected so tests can fix it
 * @param lastKey the recording this cue played last time, if any
 * @returns what to play
 */
export function cuePlay(cue: CueSpec, random: () => number, lastKey?: string): CuePlay {
  const spread = (share: number | undefined) => 1 + (share ?? 0) * (random() * 2 - 1);
  const volume = Math.min(1, cue.volume * busVolume[cue.bus] * spread(cue.volumeJitter));
  if (cue.source.kind === 'synth') {
    return { recipe: cue.source.recipe, volume, rate: 1 };
  }
  const { keys } = cue.source;
  const choices = keys.length > 1 ? keys.filter(key => key !== lastKey) : keys;
  const key = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))];
  return { key, volume, rate: (cue.source.rate ?? 1) * spread(cue.rateJitter) };
}
