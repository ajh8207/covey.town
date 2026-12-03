<!-- AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. -->
# Walls block sight (EX-9, screen side): design

## Intent
In a match, a living player must not see other players who are behind a wall, the way Among Us
works: walls cast shadows from where you stand, and anything in shadow is not drawn. A player half
hidden by a corner shows only the visible half. Ghosts keep seeing through walls.

## Goals
- Shadows from the ship's walls, computed from the local player's position every frame.
- Remote players, their name tags and bodies are drawn only where the local player can see:
  inside the vision circle (EX-13) AND not behind a wall. Partial occlusion shows a partial body.
- The ship itself stays visible: shadowed floor is darkened by the same translucent tint as the
  fog outside the circle, never pitch black.
- No pop-in: players move smoothly into and out of sight at wall edges.

## Non-goals
- No server change. The server keeps its 2x vision circle (EX-13): it may send a player who is
  behind a wall but within twice the vision radius; only the screen hides them. A hacked browser
  could see players behind walls within that circle (accepted, chosen on Dec 3 over server
  line-of-sight, which causes pop-in at corners and costs 2 to 3 days before the Dec 9 freeze).
- Not for ghosts (they see through walls), not in the lobby, the town or during meetings.
- No shadow for doors (door sabotage, PR #45, is not merged) and no light sabotage.

## Approaches considered
1. Screen-only visibility polygon (chosen). Cast rays from the player to wall corners, build the
   visible area, use it as a mask for remote players and as the cut-out of the shadow tint.
2. Screen plus server line of sight. True wallhack protection, but popping at corners (Riot's
   VALORANT experience) and the same geometry on the server for every pair. Rejected for now.
3. Per-player raycast only (hide a whole player if their centre is behind a wall). Cheap but no
   half-bodies, and players blink at corners. Rejected.

## How (builder's notes)
- Walls: the `Collision` layer of `frontend/public/assets/maps/skeld.json`: 259 polygons, about
  1,590 edges, loaded once into a list of segments with a spatial bucket so each frame only uses
  walls near the player (within the vision radius plus a margin).
- Visibility polygon: angle sweep over the segment endpoints near the player (Red Blob Games
  method), plus the vision circle as the outer bound. Pure function, unit-tested on small rooms
  and corners; budget well under 2 ms per frame for the ship.
- Drawing: one mask shape per frame from the polygon, intersected with the EX-13 soft circle;
  remote crew, name tags and bodies are drawn through it; the shadow tint covers everything
  outside it. Keep the EX-13 distance fade so players still fade, not pop, at the circle edge;
  at wall edges the mask edge moves continuously as people walk, so they slide in and out.
- Sources: ship scene (`ImpostorShipScene.ts`, Arthur's) only gets small hooks; the geometry and
  mask code live in Kush's `frontend/src/classes/impostor/vision/`.

## Done when
- Tests: visibility polygon on test rooms (corner, doorway, pillar), segment loading matches the
  map, mask/fade numbers; full frontend suite, tsc, lint.
- In the browser with 4 windows: a crewmate behind a wall is not drawn; at a corner only the
  visible half shows; a ghost sees everyone; no flicker while walking along a wall; frame rate
  stays smooth.
