<!-- AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. -->
# Ship sound credits

The ship's sounds come from five places: the vinish.dev sound library (CC BY 4.0, credit
required), renders made with earshot (MIT), three Kenney recordings (CC0), two role-reveal stingers
synthesized offline for this game, and a few sounds synthesized in the browser. Nothing here comes
from Among Us.

## vinish.dev (CC BY 4.0)

Sound effects by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0.

vinish.dev makes these sounds with its own code and releases them under the Creative Commons
Attribution 4.0 International licence (https://creativecommons.org/licenses/by/4.0/): they may be
used, changed and shared, commercial use included, on the one condition that they are credited and
that changes are noted. See `LICENSES/vinish-cc-by-4.0.txt`. An AI agent (Claude Code), prompted by
Kush, picked the sounds from the library's WAV masters (48 kHz, 16-bit) and made the changes listed
below with Python (numpy, scipy) and ffmpeg.

Steps applied to every vinish one-shot (everything but the bed): mixed down to mono (the game pans
and fades a sound by where it happens on the map), the silent tail trimmed, a short cosine fade at
each end, 5 ms of silence added before and 20 ms after (so the Ogg Vorbis decoder cannot touch the
fades), the level set so its loudness (momentary maximum) matches the sound it replaced (the
meeting alarms: -16 LUFS, the loudest files), and an Ogg Vorbis encode at 48 kHz. Each file was
then decoded and checked again: loudness, true peak at or under -1 dBTP, and earshot's audit (see
below).

Each file, its vinish.dev sound(s) and the changes made:

- amb_dungeon.ogg: "Ambience - Dungeon (loop)"; encoded to Ogg Vorbis, otherwise unchanged
  (stereo, 16 s, seamless).
- amb_moan.ogg: "Horror - Ghostly Moan"; first 3.2 s, mono, low-passed at 1.8 kHz, faded out over
  0.6 s, turned down 3 dB.
- alarm_report.ogg: "Timer - Time's Up Buzzer", "Sci-Fi Door - Heavy Hatch", "Item - Key Unlocks a
  Lock", "Impact - Heavy Slam" and "Impact - Metal Clang", layered: the buzzer's first 0.62 s
  (low-passed at 4.5 kHz); at 0.56 s the hatch's opening bolt (0 to 0.30 s) with the key's bolt
  (0.78 to 0.98 s, -3 dB); at 0.80 s the hatch running open (0.55 to 1.30 s, -6 dB); at 1.05 s the
  slam (first 1.0 s) with the clang (first 0.9 s, -8 dB). Mono, turned down 4 dB.
- alarm_emergency.ogg: "Alarm - Red Alert Klaxon (loop)" from 0.08 s, played once through (two
  whoops), over the opening bolt of "Sci-Fi Door - Heavy Hatch" (0 to 0.30 s, -4 dB). Mono, turned
  down 1.6 dB.
- door_open.ogg: "Sci-Fi Door - Open"; mono, turned down 0.9 dB.
- door_close.ogg: "Sci-Fi Door - Close"; mono, turned down 0.5 dB.
- ui_open.ogg: "Menu - Open"; mono, turned down 4.6 dB.
- ui_close.ogg: "Menu - Close"; mono, turned down 4.3 dB.
- ui_success.ogg: "UI Success - Marimba Triad"; mono, turned down 5.6 dB.
- ui_fail.ogg: "UI Error - Denied Thud"; turned down 7.5 dB.
- ui_click.ogg: "UI Click - Metal Tick"; turned down 2.6 dB.
- ui_switch.ogg: "UI Toggle - Switch On"; turned down 5.2 dB.
- ui_tick.ogg: "Menu - Cursor Move Soft"; faded out over 30 ms, turned down 6.5 dB.
- ui_swipe.ogg: "Sci-Fi Machine - Keycard Accepted"; only its card swipe (the first 0.14 s, before
  the beeps), mono, turned up 6 dB.
- task_lever.ogg: "Sci-Fi Weapon - Swap"; mono, turned down 1.4 dB.
- task_laser_1.ogg: "Laser - Pew"; faded out over 40 ms, turned down 8 dB.
- task_laser_2.ogg: "Laser - Pew"; pitched down one semitone, faded out over 40 ms, turned down
  8 dB.
- task_boom.ogg: "Explosion - Small Pop"; cut to 0.9 s, faded out over 0.2 s, mono, turned down
  2.5 dB.
- cannon.ogg: "Laser - Heavy Cannon"; mono, turned down 4.1 dB.

Per-sound credit lines, in the form vinish.dev asks for:

- "Ambience - Dungeon (loop)" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
- "Horror - Ghostly Moan" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
  (cut, low-passed)
- "Timer - Time's Up Buzzer" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
  (cut, low-passed, layered)
- "Sci-Fi Door - Heavy Hatch" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
  (cut, layered)
- "Item - Key Unlocks a Lock" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
  (cut, layered)
- "Impact - Heavy Slam" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
  (cut, layered)
- "Impact - Metal Clang" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
  (cut, layered)
- "Alarm - Red Alert Klaxon (loop)" by vinish.dev (https://vinish.dev/free-sound-effects),
  CC BY 4.0 (layered)
- "Sci-Fi Door - Open" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
- "Sci-Fi Door - Close" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
- "Menu - Open" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
- "Menu - Close" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
- "UI Success - Marimba Triad" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
- "UI Error - Denied Thud" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
- "UI Click - Metal Tick" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
- "UI Toggle - Switch On" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
- "Menu - Cursor Move Soft" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
- "Sci-Fi Machine - Keycard Accepted" by vinish.dev (https://vinish.dev/free-sound-effects),
  CC BY 4.0 (cut)
- "Sci-Fi Weapon - Swap" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
- "Laser - Pew" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0
  (one take pitched down)
- "Explosion - Small Pop" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0 (cut)
- "Laser - Heavy Cannon" by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0

earshot's audit after encoding: every vinish file is clean except three warnings that are the
sounds themselves, not faults: alarm_emergency.ogg ("rising glide" and "ring": the klaxon's whoop),
ui_click.ogg ("ring": the metal tick), and amb_dungeon.ogg ("edge", "truncated" and "rising glide":
a loop starts and ends mid-sound, which earshot allows for a loop). The bed's seam was checked on
the decoded file: the step across the seam (0.0035) is smaller than the largest step within 20 ms
of either end (0.0053).

## Rendered with earshot

The other sounds were rendered with **earshot** (MIT licence, by Leon Lin,
https://github.com/Leonxlnx/earshot, commit 7a7f7c5), a tool that renders sound effects offline
from words and small layer recipes. An AI agent (Claude Code), prompted by Kush, wrote the text
prompts and recipes below, rendered the files and chose the takes. earshot's README says everything
it renders is free to use, commercial use included, with no credit required (README, "Licence");
we credit it anyway. earshot's learned designs are new takes of public-domain recordings (CC0 or
public-domain dedications, credited in earshot's own `earshot/data/*/CREDITS.md` files), not sounds
invented from nothing.

Every earshot file passed earshot's own audit (no clicks, no cut tail, no clipping; the hum, as a
loop, starts and ends mid-sound, which earshot allows for a loop). Where noted,
the render was then changed with ffmpeg. All files are Ogg Vorbis at 48 kHz: mono for the
one-shots, stereo for the hum.

ffmpeg steps on every earshot one-shot: a 2 ms fade in and a 5 ms fade out (4 ms and 10 ms on
kill_bonk and kill_zap), so the Vorbis encoding cannot leave a click at either end. Some files were
also turned down so the encoded file keeps 1 dB of true-peak headroom: every footstep -2.6 dB,
kill_bonk -3 dB, vent -2.2 dB, task_plug -3.9 dB.

Below, "seed" is earshot's take number (`--seed`, or the n-th take of `--n`, counted from 0) and
"LUFS" is the loudness each file was rendered to (`--lufs`, momentary maximum). A recipe is written
as its "says" text, then its layers.

### The ship hum under the dungeon bed

`amb_hum.ogg` (24 s, a seamless loop) plays about 10 dB under the vinish dungeon loop. It was the
ship's whole bed before; it mixes four earshot ambience beds, each rendered with
`earshot make "seamless loop 30 seconds" --sound <id> --dur 30`. They were then filtered, mixed
and looped in Python (numpy and scipy): the first and last second of each were dropped, each was
filtered (2nd-order high-pass and low-pass) and set to a level, the mix was cut to 24 s, and its
first 3 s were crossfaded with the 3 s after its end (equal power), so the end runs straight into
the start. The whole bed was set to -24 LUFS integrated. For its new place under the dungeon loop,
the mix was then high-passed at 150 Hz (2nd order, filtered as a repeating loop so the seam stays
seamless), so its low hum does not stack on the dungeon's rumble.

- fridge/hum (a steady low air-handling hum): 35 to 400 Hz, -5 dB.
- room_tone/quiet (soft ventilation air): 60 to 3500 Hz, 0 dB.
- factory/workshop (faint distant machinery): 80 to 450 Hz, -17 dB.
- space_hum/ship (a little engine body): 35 to 300 Hz, -10 dB.

### Footsteps

The lobby and every hallway share one floor, the deck. It is one file, rendered with
`earshot make --recipe <recipe> --lufs -20` (seed 0), and the game plays it the same way every
time (no pitch or volume variation), so every step is the same firm step:

- step_deck: "a firm warm boot step on a solid deck floor": step/metal, take (seed) 3,
  size 0.5, bright -0.3, ring -0.6, 90 to 5000 Hz; thump/book +4 semitones at -6 dB,
  120 to 900 Hz; cut to 0.22 s.

The other floors are recipes rendered with `earshot make --recipe <recipe> --n 4 --lufs -20`
(seeds 0 to 3). Kush listened and wanted every step to sound the same, so each floor ships ONE
take, played with no pitch or volume variation: carpet seed 0, tile seed 0 (the dull, low take he
preferred; the bright, sharp takes were dropped), plate seed 0, grate seed 2. earshot has no carpet
or metal-grating step, so the carpet is a muffled wooden step and the grate is the metal step with
a faint rattle of metal beads.

- step_carpet: "a muffled footstep on carpet": step/floorboard, 60 to 1100 Hz, hard -0.8,
  bright -0.8, cut to 0.35 s.
- step_tile: "a soft shoe step on a tiled floor": step/tile, 90 to 4500 Hz, bright -0.5,
  hard -0.5, cut to 0.4 s.
- step_plate: "a soft boot step on a metal deck plate": step/metal, 70 to 3800 Hz, size 0.4,
  bright -0.4, hard -0.3, cut to 0.4 s.
- step_grate: "a boot step on a metal grating": step/metal, 120 to 5000 Hz, size -0.3,
  ring 0.3, hard -0.2; cabasa/hit at -15 dB, 1500 to 6000 Hz; cut to 0.4 s.

### Distant ambience one-shots

Recipes rendered with `--n 3 --lufs -22`.

- amb_creak_1, amb_creak_2 (seeds 0, 1): "a slow metal hull creak far away in a big ship":
  door/creak cut 0 to 1.8 s, -5 semitones, 90 to 2200 Hz, space hall.
- amb_groan (seed 0): "a soft low groan of a ship's hull far away": door/creak cut 0.2 to 1.6 s,
  -14 semitones, stretched 1.5 times, 50 to 700 Hz, space hall.
- amb_clank_1, amb_clank_2 (seeds 0, 2): "a metal bar dropped somewhere far off in the ship":
  metal/drop, -6 semitones, 80 to 1400 Hz, space hall.
- amb_rattle (seed 0): "a loose vent grille rattling briefly in a distant duct": dice/roll
  -9 semitones and can/drop -8 semitones at -6 dB, both 100 to 1200 Hz, space hall.

### Effects and task sounds

- kill_slash_1, kill_slash_2 (seeds 0, 1, -18 LUFS): "a quick knife slash": swing/blade -3 dB;
  knife/slice at 0.08 s, cut to 0.45 s, -2 dB.
- kill_zap (seed 0, -18 LUFS): "a soft sci-fi zap": zap/laser, 100 to 5000 Hz.
- kill_bonk (seed 0, -18 LUFS): "a hollow bonk on a head": hit/wood, -3 semitones, 60 to 4000 Hz.
- vent (seed 0, -18 LUFS): "a metal vent hatch clanking shut": shield/block, 80 to 4500 Hz,
  space room.
- task_dump (seed 0, -18 LUFS): "a chute releasing garbage into space with a rush of air":
  whoosh/deep under 3000 Hz; can/drop -3 semitones, -10 dB; space room.
- task_plug (-20 LUFS): `earshot make "a plug pushed into a socket" --sound switch/power_strip`.

## Kenney recordings

Three recordings are from Kenney audio packs (www.kenney.nl), released under Creative Commons Zero
(CC0 1.0, public domain): http://creativecommons.org/publicdomain/zero/1.0/. The licence file of
each pack, as shipped in its zip, is in `LICENSES/`. Crediting Kenney is not required by CC0; we do
it anyway.

| File | Source pack | Original file | Changes |
|---|---|---|---|
| kill_pop.ogg | Sci-Fi Sounds | lowFrequency_explosion_001.ogg | none |
| kill_punch.ogg | Impact Sounds | impactPunch_heavy_001.ogg | none |
| kill_fall.ogg | Impact Sounds | impactSoft_heavy_000.ogg | none |

| Pack | Page | Licence file in LICENSES/ |
|---|---|---|
| Impact Sounds (1.0) | https://kenney.nl/assets/impact-sounds | kenney-impact-sounds.txt |
| Sci-Fi Sounds | https://kenney.nl/assets/sci-fi-sounds | kenney-sci-fi-sounds.txt |

## Synthesized in the browser

The keypad and reactor beeps and boops, the leaf suck, the vent travel whoosh, the MedBay scan hum,
the kill sting and the game-over sting are not recordings: they are synthesized in the browser with
Web Audio (`frontend/src/classes/impostor/audio/SynthRecipes.ts`), from sine and triangle waves and
filtered noise only, through a gentle low-pass. The keypad notes stay synthesized because they are
pitched up to almost two octaves, which a recording could only do by playing faster and shorter.

<!-- AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. -->
## Role reveal stingers (synthesized offline)

`reveal_crew.ogg` and `reveal_impostor.ogg` play under the role reveal card at the start of a
match. They are original: an AI agent (Claude Code), prompted by Kush, built every layer in Python
(numpy and scipy, by a build script kept outside the repo) and encoded them with ffmpeg; Kush chose
this pair by ear from six candidates. The Crewmate stinger is fully synthesized; the Impostor
stinger layers three vinish.dev sounds (credited below) with a synthesized boom. Nothing from Among
Us is in them: its reveal sound was not copied, sampled or matched (no pitches, melody or rhythm
taken), and the timing comes from this game's own card animation.

Both share one family. From 0 to 0.17 s a short inhale (white noise through a band-pass sweeping
500 Hz to 7 kHz, over a sub tone rising 45 to 95 Hz) runs into the hit at 0.17 s, timed to the
role word finishing its stamp-in; the tail is faded to silence by 3.4 s (the card closes at 4 s).

- reveal_crew.ogg (Crewmate): a wide D major add-nine chord of detuned band-limited saw waves
  (D2 to D5), its low-pass closing from about 6.6 kHz to 1.4 kHz over the first second; a
  suspended G and B fade out while the F sharp third fades in (tense, then hopeful); a sine boom
  falling 110 to 52 Hz; eight soft high bells (inharmonic partials) on D major notes.
- reveal_impostor.ogg (Impostor): a synthesized sine boom, layered with three vinish.dev sounds,
  each by vinish.dev (https://vinish.dev/free-sound-effects), CC BY 4.0, changed as noted:
  "Transition - Braam" (0.02 to 3.3 s, layered, reverb added); "Transition - Sub Drop" (first
  2.6 s, layered); "Horror - Stinger" (first 2.4 s, low-passed at 5 kHz, turned down 15 dB).

Both: a synthetic hall reverb (decaying noise, 2.4 to 2.6 s), a 28 Hz high-pass, 5 ms of silence
before and 20 ms after, stereo, level set to -16 LUFS momentary maximum (the meeting alarms' level),
true peak under -1 dBTP, Ogg Vorbis at 48 kHz. Each was decoded and checked again: loudness, true
peak and earshot's audit (clean, no clicks, no cut tail, no clipping).
