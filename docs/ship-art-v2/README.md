# Ship art v2: furnished ship, colliders and map objects (handoff)

> AI assistance: the art, the map data, the code change and this document were produced with Claude Code
> (Anthropic's Claude), prompted by Kush. Session records: see the commit messages on this branch.

**Status:** a proposal on its own branch, nothing on `main` changes. The ship map, ship scene and task
stations are Arthur's; the meeting seats are Nick's. Take any part, change it, or leave it.

![Overview of the new ship](overview.jpg)

## Try it

Check out this branch, run the town service and the frontend as usual and enter the ship. Nothing else
is needed: the new image and map replace `frontend/public/assets/ship/The_Skeld_map.jpg` and
`frontend/public/assets/maps/skeld.json`. Do a hard refresh (Ctrl+Shift+R) so the old image is not
cached.

## The commits (each can be taken on its own, in this order)

| # | Commit | Files | Needed for |
|---|---|---|---|
| 1 | New ship image and colliders | `The_Skeld_map.jpg`, `skeld.json` (`Collision` layer only) | the look and the walls |
| 2 | Map objects moved to fit the new ship | `skeld.json` (`Objects` layer only) | commit 1 to be playable |
| 3 | Smaller player collision body | `ImpostorShipScene.ts` (+6 lines) | walking right up to walls |
| 4 | Map invariant tests | `townService/src/town/impostor/ShipMap.test.ts` (new) | guarding the map |
| 5 | This document and its attachments | `docs/ship-art-v2/` | reference only |

The JSON was written in Tiled's own format, so each commit's diff shows only the objects that changed.

## What changed in the map

**Image.** The whole ship is redrawn (8842 x 6174 px, same size and position as before): themed floors
per room, thin back walls, lamp light, space outside the hull, and 70 furniture items, task consoles,
floor decals and wall panels (AI-generated sprites in one consistent style). Before and after, room by
room: `compare/`.

**Colliders (`Collision` layer).** The 17 hand-traced shapes are replaced by 267 traced from the new
drawing:

- 174 `Wall` polygons along the hull and room walls,
- 33 `Wall Face` polygons, one per drawn back wall (`blocksVision: true`),
- 60 furniture polygons named `<Room> <Item>` (for example `Cafeteria Meeting Table`), each covering the
  drawn shape and leaving a 28 px gap at its front so a player seems to touch the front face. Each has a
  `blocksVision` flag (true for tall items), for a future sight system.

Every polygon is a simple, closed outline: all 267 build as Matter bodies with Phaser's own
`poly-decomp`, the same way `ImpostorShipScene` builds them (a self-intersecting outline once crashed the
scene while building bodies).

**Objects (`Objects` layer, commit 2).** Same 55 objects, same names, types and ids. Moved:

| Object | Move | Why |
|---|---|---|
| `MeetingSeat1` to `MeetingSeat10` | 38 to 190 px each | onto the 10 floor marks on a ring of r 300 around the meeting table; on `main`, seats 9 and 10 fall inside the new table |
| `Door` (Lobby) | 320 px left | the Lobby doorway in the new drawing is 320 px further left |
| `SpawnSeat1` | (-237, -80) | stays inside the moved Lobby |
| `DownloadData6` | 407 px down | its wall spot became the second Galley wiring panel; on `main` it falls inside a wall |
| `FixWiring6` | (+195, +217) | onto the Galley's slanted top-left wall |
| `Leaves` | 75 px left | onto the Storage dump hatch |
| 23 `ShipRoom` outlines | redrawn | to follow the new floors (82 to 100 % overlap with the old shapes; the Lobby grows with its door) |

`UnlockManifolds`, the only station the scene uses today, did not move and stays on open floor within
the scene's 180 px range.

**What breaks if only commit 1 is taken.** With `main`'s objects and the new colliders: `MeetingSeat9`
and `MeetingSeat10` are inside the meeting table, `Fuel` inside the fuel cans, `StartReactor` inside the
reactor core, `DownloadData6` and `DownloadData2` inside walls. Commit 2 fixes all six. (Wall-mounted
stations such as `FixWiring*` sit on the `Wall Face` strip on purpose, like a panel on the wall.)

**Player body (commit 3).** The misa frame is 32 x 64 but the character fills only its bottom 43 rows,
so the default body kept a 63 px empty box above the head and stopped players short of north walls.
The body is now 72 x 78 on the lower part of the sprite, and the sprite is drawn so its feet stay on it.

## Checks run on this branch

- `townService`: `npx jest`: 31 suites, 904 tests passed (includes the new `ShipMap.test.ts` and
  `ShipLayout.test.ts` against the new map).
- `frontend`: `npx jest -i`: 27 suites, 465 tests passed (run locally with a preload that stubs the
  native `canvas` module, which is not built on this Windows machine; nothing in the repo changed for
  that).
- `npx tsc --noEmit` in both projects, ESLint and Prettier on the changed files, line length: clean.
- All 267 collision polygons build as Matter bodies; every doorway is passable for a 40 px and a 64 px
  body; every console is within 180 px of open floor.

## Open items

- **New task consoles have no stations yet.** The drawing has consoles for tasks that are not in the map
  (for example Clear Asteroids, Prime Shields, Chart Course). `stations_proposal.json` lists the
  stations to keep, move, add and remove. Not applied: stations are Arthur's call.
- **Characters draw over furniture.** There is no depth sorting yet, so a player walking behind a tall
  item is drawn on top of it. The furniture is also available as separate transparent sprites
  (`sprites/`, with footprints in `furniture_layout.json`) if the scene later draws furniture as sprites
  sorted by y.
- **`skeld.tmx` is not updated.** The Tiled source still has the old map; `skeld.json` is the file the
  game loads. Re-exporting from Tiled would overwrite these changes.
- **Character art** (DS-1) is Nick's and is not part of this branch.

## Files in this folder

- `overview.jpg`: the whole ship at 1/5 scale.
- `compare/<Room>.jpg`: the earlier code-drawn furniture (left) and the final sprites (right), per room.
- `sprites/`: the 45 furniture, console, floor and wall sprites as transparent PNGs (longest side 512 px).
- `furniture_layout.json`: every item's footprint, kind, mount, task, station name and sprite.
- `stations_proposal.json`: proposed task-station changes for the new consoles (not applied).

## How the art was made

The ship (floors, walls, lights) is drawn in code from the map's room shapes. Each piece of furniture is
an image generated from a text prompt (Google's Nano Banana Pro, no reference images) on a flat green
background, cut out, scaled to its footprint, and drawn from the back of the room to the front with a
shadow. The colliders are traced from the drawn shapes, and checks for open floor, doorway passage and
console reach run before anything is written. Kush can re-render the map if objects or furniture need to
move.
