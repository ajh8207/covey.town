<!-- AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. -->
# Manual Test Scripts: Graveyard Shift (Task 5.B1)

Phaser drawing cannot be unit tested. These checklists cover what only a person watching browser
windows can judge: ghosts, bodies, teleports (the server's `forceMove`), the lobby door, vents,
and the Kill and Report buttons. The rules behind them (who may see whom, kill range, cooldowns)
also have Jest tests. These scripts check the picture on the screen.

Every number, key and button label below was read from the code on `main` (commit `81afa8a`).
Under each script, "Source" gives the file and line. "Check:" marks anything the code could not
confirm: look at it yourself and write down what you saw.

## The scripts

- MT-1: A killed player becomes a ghost, and who sees whom (4 windows).
- MT-2: A ghost drifts through walls but stays inside the ship (4 windows, after MT-1).
- MT-3: Two ghosts, and how ghosts look to each other (5 windows).
- MT-4: The ghost shield (4 windows).
- MT-5: Bodies, Report, and clearing after a meeting (4 windows).
- MT-6: Kill and Report buttons, cooldown ring (4 windows).
- MT-7: Teleports: spawn, kill snap, meeting seats (4 windows).
- MT-8: Lobby door (4 windows, plus 1 late joiner).
- MT-9: Vents (4 windows; one part needs 5).
- MT-10: Dev route for ghosts in the plain town, no match (3 windows).
- MT-11: Dev route for `forceMove` in the plain town, no match (2 windows).
- MT-12: Position heartbeat watcher during a match (4 windows).

## Setup (once per session)

### S1. Start the servers

1. Install packages once: run `npm install` in `townService`, in `frontend` and in `shared`.
2. Terminal 1, in `townService`: `npm start` (port 8081). Start this one first: the frontend's
   `prestart` reads the swagger file that the townService `prestart` writes.
   - If it crashes on Node 18.20, use `node --loader ts-node/esm src/Server.ts` instead.
   - Check: that command skips `prestart`. Run `npm run prestart` once in `townService` first.
3. Create `frontend/.env` (it is git-ignored) with exactly these two lines:
   - `NEXT_PUBLIC_TOWNS_SERVICE_URL=http://localhost:8081`
   - `NEXT_PUBLIC_TOWN_DEV_MODE=true`
4. Terminal 2, in `frontend`: `npm start` (port 3000). Open `http://localhost:3000`.
   Next.js reads `.env` when it starts, so restart it after any edit to the file.
5. Dev mode skips the login and the video call. Every page load joins the town `DEBUG_TOWN` as a
   new player with a random name. Reloading a window creates a NEW player and the old one leaves.

### S2. Dev flags: keep them OFF unless a script says otherwise

- For MT-1 to MT-9, start `townService` with no `DEV_*` variable at all.
  - `DEV_GHOST_ROUTES`: `/dev/ghost` installs its own visibility policy and replaces the
    match's policy, and `/dev/unghost` removes the policy altogether. Use it only in MT-10,
    with no match running.
  - `DEV_FORCEMOVE_ROUTES`: use it only in MT-11, with no match running.
  - `DEV_POSITION_ROUTES` only reads. It is the one flag allowed during a match, in MT-12.
- Do not set `NEXT_PUBLIC_DEV_FORCEMOVE`, `NEXT_PUBLIC_DEV_HEARTBEAT` or
  `NEXT_PUBLIC_DEV_SHIP_CREW` in `frontend/.env`.
  - `NEXT_PUBLIC_DEV_SHIP_CREW=true` turns V into a test key and adds K and R test keys, so the
    Vent and Report keys stop working as described below.
  - The other two make the town scene react to `forceMove` and the heartbeat. Use
    `NEXT_PUBLIC_DEV_FORCEMOVE` in MT-11 only.

### S3. Windows, not background tabs

- Use one separate browser WINDOW per player and tile them on the screen so all of them are
  visible. Browsers stop drawing hidden tabs, so a game you cannot see may lag behind. Timing
  steps (the kill cooldown, the 2 second shield) need every window visible.
- Name the windows A, B, C, D, E in the order they join. The first window to join is the host.

### S4. Get into a match

1. In each window you start in the town (arrow keys move you; Space interacts). Walk to the arcade
   cabinet at the far east (right) edge of the town map, near the bottom right (map x 3680,
   y 1104 and 1240; the town is 3840 x 1440).
   - There are TWO cabinets: "Graveyard Shift" and "Graveyard Shift 2" (the lower one). Each is a
     separate lobby. All windows must use the SAME cabinet.
   - The label above the cabinet reads "Press space to enter Graveyard Shift (n/10 Players)".
2. Press Space. The ship opens in its lobby and you are joined to the crew automatically. The
   first window to do this is the host. The order of joining is the order of seats in MT-7.
3. In the ship: WASD move, E uses things, Escape asks "LEAVE THE SHIP?" (press CANCEL).
   A toast says "Press E at the wall clock to clock in". The counter at the top left reads
   "CREW ABOARD n/10".
4. Open the lobby screen: click the counter, or stand at the wall clock ("CLOCK IN" above it)
   and press E. Close it again with "Back to ship".
   - In "YOUR SUIT", type a Display name (A, B, C, ...) so you can tell the windows apart.
   - The host clicks "Change the rules", sets "Kill Cooldown (sec)" and clicks "Save Settings".
     Use 5 (the minimum) to save time. MT-6 is the exception: leave the default of 20.
   - The host button reads "Need n more crew" until 4 players have joined, then "Start the
     shift". The minimum is 4 players, the maximum 10.
5. The host clicks "Start the shift". Every window shows a full-screen role card ("IMPOSTOR" or
   "CREWMATE") for 4 seconds, then the ship, with everyone seated at the Cafeteria table.
6. Roles are random. Find the Impostor: it is the window that showed "IMPOSTOR", that has a KILL
   button in the bottom right, and that shows its own name in red.
   In these scripts: I = the Impostor window, C1, C2, C3 = the crew windows.
   If you need a different Impostor, leave the match and start again.

### S5. Number of players and kills

- With 4 players there is 1 Impostor. The match ends as soon as the Impostors are as many as
  the crew. With 4 players that is after the SECOND kill (1 Impostor against 1 Crewmate). So
  4 windows allow exactly one kill without ending the match. MT-3 needs 5 windows.
- To end a match quickly: call a meeting (see MT-7), then all living players vote for the
  Impostor. The crew wins ("Crewmates Win!") when the meeting has ended.

---

## MT-1: A killed player becomes a ghost, and who sees whom

- Covers: the ghost rules of the visibility layer, as drawn by the ship scene.
- Players: 4 windows (I, C1, C2, C3). Host Kill Cooldown 5.
- Setup: S1 to S4 done, the role cards are gone, everyone is seated at the Cafeteria table.

1. Wait until the KILL button in I turns lit (see MT-6), walk I close to C1 (well inside 192 px),
   and press Q.
   - You should see in C1: a full-screen kill pop-up, then C1's own body on the floor and C1's
     figure floating above it as a see-through ghost with no legs. C1 can move again.
   - You should see in I: C1's body drop on the floor, and I standing where C1 stood.
   - You should NOT see: any toast starting "Cannot kill". If one shows, I was too far: move
     closer and try again.
   - Check: the killer in the pop-up is a random colour, not necessarily I's colour.
   - [ ] ok
2. Look at C2 and C3 (living crew).
   - You should see: C1's body on the floor.
   - You should NOT see: C1's figure or C1's name tag anywhere, even if C1 floats right past.
   - [ ] ok
3. Look at I (the Impostor is a living player too).
   - You should see: C1's body.
   - You should NOT see: C1's figure or name.
   - [ ] ok
4. Look at C1 (the ghost). Walk C1 around the ship with WASD.
   - You should see: I, C2 and C3 at full opacity with their name tags, and a floating,
     see-through figure for yourself (0.45 opacity) with your own name faint.
   - You should see: a PROTECT button (key Q), grey. A Crewmate ghost gets it (MT-4).
   - You should NOT see: KILL, REPORT or VENT buttons.
   - [ ] ok
5. Walk C1 close to C2, then away. Watch C2 and C3.
   - You should NOT see: any sprite, name, or movement of C1, at any distance.
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- Ghost opacity `GHOST_ALPHA = 0.45`: `frontend/src/components/Town/ImpostorShipScene.ts:163`.
- Becoming a ghost after the pop-up: `ImpostorShipScene.ts:1667` and `:2238` to `:2279`.
- Who is drawn: `crewToDraw` in `frontend/src/classes/impostor/crew/ShipMotion.ts:245`.
- Server hides ghosts from the living: `SessionVisibilityPolicy.ts` in
  `townService/src/town/impostor/visibility/`; the match installs it at
  `townService/src/town/games/ImpostorGame.ts:694`.
- Kill range `KILL_DISTANCE_PX = 192`: `townService/src/town/impostor/kills/KillValidator.ts:38`.

---

## MT-2: A ghost drifts through walls but stays inside the ship

- Covers: DS-13, the ghost ignoring walls while kept inside the ship's outer line.
- Players: 4 windows. Do MT-1 first, so C1 is a ghost. Use C1's window.

1. Walk the ghost C1 straight into an inner wall of a room, then on through it.
   - You should see: C1 passes through the wall and into the next room without stopping.
   - You should NOT see: C1 stuck on the wall.
   - [ ] ok
2. Walk C1 toward the ship's outer edge, where the ship meets black space. The Reactor is at
   the far west end and Navigation at the far east end. Keep holding the key.
   - You should see: C1 stop or slide along the inside of the outer wall. The drawn figure
     (about 72 px wide) never overlaps the outer wall.
   - You should NOT see: C1 float out into the black space around the ship.
   - [ ] ok
3. Hold two keys (for example W and A) against a corner of the outer wall.
   - You should see: the ghost slides along one wall or holds still. It never jumps outside.
   - [ ] ok
4. Walk C1 through the pockets between rooms (the empty spaces enclosed by the ship).
   - You should see: C1 can enter them. They count as inside the outer line.
   - [ ] ok
5. Look at C2 and C3 during all of this.
   - You should NOT see: C1 at all (MT-1).
   - [ ] ok
6. Walk C1 to the lobby door. Check: the door is closed during a match (MT-8). The ghost's
   body is a sensor, so it should also pass through the closed door. Write down what happens.
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- Walls ignored: `_passThroughWalls` makes the body a sensor, `ImpostorShipScene.ts:1361`.
- Kept inside: `_keepGhostInShip`, `ImpostorShipScene.ts:1370`. The outer line is trimmed by
  `HULL_EDGE_CELLS = 2` cells of 32 px: `frontend/src/classes/impostor/crew/ShipInterior.ts:18`.
- The ghost's hover and bob (14 px and 9 px): `GHOST_HOVER_PX` and `GHOST_BOB_PX` in
  `frontend/src/classes/impostor/crew/CrewLook.ts:317` and `:320`.

---

## MT-3: Two ghosts, and how ghosts look to each other

- Covers: a ghost sees everyone, other ghosts are drawn see-through.
- Players: 5 windows (I, C1, C2, C3, C4). Host Kill Cooldown 5. A second kill is needed, and with
  4 windows it would end the match (S5).

1. I kills C1 (MT-1 step 1). Wait for the cooldown ring on I to end, then I kills C2.
   - You should see: the match goes on after the second kill. Both C1 and C2 become ghosts.
   - [ ] ok
2. Look at C1 (ghost). Find C2's ghost.
   - You should see: C2 as a see-through figure (opacity 0.5) with a faint name tag, and your
     own figure see-through too. You also see I, C3 and C4 at full opacity.
   - [ ] ok
3. Look at C2 (ghost), the same way.
   - You should see: C1 see-through, and I, C3, C4 solid.
   - [ ] ok
4. Look at C3 and C4 (living).
   - You should see: two bodies on the floor.
   - You should NOT see: any figure or name for C1 or C2.
   - [ ] ok
5. Look at I.
   - You should see: two bodies.
   - You should NOT see: the ghosts C1 or C2.
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- Ghost to ghost opacity `REMOTE_GHOST_ALPHA = 0.5`:
  `frontend/src/classes/impostor/crew/RemoteCrew.ts:13`.
- Win check that ends a 4 player match after the second kill: `_checkWinConditions`,
  `townService/src/town/games/ImpostorGame.ts:1086` (Impostors win when they are at least as
  many as the crew).

---

## MT-4: The ghost shield

- Covers: a Crewmate ghost's one-time shield, the PROTECT button, and what each player sees.
- Players: 4 windows (I, C1, C2, C3). Host Kill Cooldown 5. After MT-1, C1 is a ghost (G), and
  C2 and C3 are the living crew. Put windows G and I side by side.
- The shield lasts only 2 seconds, so click the buttons with the MOUSE (a click gives the
  window focus and presses the button in one go). Rehearse the two clicks once.

1. In G, look at the bottom right.
   - You should see: a PROTECT button (key Q), grey while no living player is within about
     240 px of G.
   - You should NOT see: KILL, REPORT or VENT.
   - Click PROTECT while it is grey: nothing happens.
   - [ ] ok
2. C2 stands still. Walk G next to C2. Walk I next to C2 too (within 192 px), and wait until
   I's KILL ring has finished.
   - You should see in G: PROTECT turn lit.
   - You should see in I: KILL lit.
   - [ ] ok
3. Click PROTECT in G, then within 2 seconds click KILL in I.
   - You should see in G: a shield bubble around C2 while it lasts.
   - You should see in I: a shield shattering on C2, and the KILL ring restart at its full
     length. C2 is NOT dead.
   - You should NOT see in C2, C3, or anyone else: the bubble, the shatter, a body, or a ghost
     for C2. In I: no "Cannot kill" toast (the kill was legal; the shield used it up), and no
     jump onto C2 (nobody died, so nobody is moved).
   - [ ] ok
4. Look at G again.
   - You should see: the PROTECT button is gone and does not come back (one shield per ghost
     for the whole match).
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- `SHIELD_DURATION_MS = 2000`, `SHIELD_REACH_PX = 260` (server):
  `townService/src/town/impostor/kills/GhostShield.ts:10` and `:13`.
- The button is lit within `PROTECT_RANGE_PX = 240`, a little inside the server's reach:
  `frontend/src/classes/impostor/hud/ActionHudState.ts:20`.
- The button label "PROTECT" and key Q: `frontend/src/classes/impostor/hud/ActionHud.ts:521`;
  Q is bound at `ImpostorShipScene.ts:2034`.
- Only Crewmate ghosts may shield, once: `ProtectCrewmate` at `ImpostorGame.ts:816`.
- A shield stops one legal kill, the cooldown still starts, nobody moves:
  `KillFlow.kill` in `townService/src/town/impostor/kills/KillFlow.ts` (the shield branch
  comes before the `forceMove` call at `:197`).
- Only the ghost sees the bubble (`_protectNearest`, `ImpostorShipScene.ts:2074`); only the
  Impostor sees the shatter (`_showShieldBreaks`, `ImpostorShipScene.ts:2094`, from private
  state).

---

## MT-5: Bodies, Report, and clearing after a meeting

- Covers: where a body appears, who sees it, the Report button, and the meeting.
- Players: 4 windows (I, C1, C2, C3). Host Kill Cooldown 5. Discussion and voting use the defaults
  (15 seconds and 30 seconds).

1. I kills C1 (MT-1 step 1). Note exactly where C1 stood.
   - You should see in every window that has that spot on screen (I, C2, C3, and the ghost C1):
     a body on the floor at C1's feet, dropping with a small animation.
   - Check: the code has no distance or line-of-sight rule for bodies. A body should be drawn
     for anyone whose screen shows its spot, even from another room if it is on screen.
   - [ ] ok
2. In C2, stand far from the body (more than 192 px).
   - You should see: a REPORT button (key R) at the bottom right, grey.
   - You should NOT see: it lit. Press R: nothing happens.
   - [ ] ok
3. Walk C2 close to the body.
   - You should see: REPORT turn lit, with a glow.
   - [ ] ok
4. Walk I close to the body too.
   - You should see: REPORT lit in I as well. A living Impostor may report a body.
   - [ ] ok
5. Look at the ghost C1.
   - You should NOT see: a REPORT button. Dead players cannot report.
   - [ ] ok
6. In C2 press R (or click REPORT).
   - You should see in all windows: a splash "DEAD BODY REPORTED" for about 2 seconds, then the
     meeting screen: DISCUSSION first ("TALK IT OVER"), then VOTING.
   - You should see: the dead player's plate marked dead, with no way to vote for or as them.
   - [ ] ok
7. Behind the meeting screen: all living players are moved to the Cafeteria seats (MT-7).
   Vote. In each living window click "Skip Vote", then "Confirm". The ghost C1 cannot vote.
   - You should see: when every living player has voted, the meeting goes to RESULTS and ends
     (all-skip ejects no one: "No one was ejected. (Skipped)").
   - [ ] ok
8. After the meeting, look at every window.
   - You should NOT see: C1's body anywhere. The server clears all bodies when the meeting
     STARTS, not when it ends.
   - You should NOT see: C1's figure (still a ghost, still hidden from the living).
   - You should see in I: the KILL ring starts again at full length (the cooldown restarts
     after every meeting).
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- Body list and clearing: bodies are added in `ImpostorGame.addBody` and cleared in
  `_startMeeting`, `townService/src/town/games/ImpostorGame.ts:1011` to `:1020`.
- Drawing: `_syncBodies`, `ImpostorShipScene.ts:2202`. The body sits at the victim's feet.
- Report range: client `REPORT_RANGE_PX = 192` (`ActionHudState.ts:12`), server
  `REPORT_DISTANCE_PX = 192` (`KillValidator.ts:44`), checked at `ImpostorGame.ts:852`.
- Report button label "REPORT", key R: `ActionHud.ts:509`, `ImpostorShipScene.ts:2035`.
- Splash text chosen by "was a body on the floor"; `MEETING_SPLASH_MS = 2200`:
  `frontend/src/components/Town/interactables/ImpostorArcade/MeetingSplash.tsx:19`.
- Default phase lengths 15 s discussion, 30 s voting, 5 s results, 1 meeting per player:
  `townService/src/town/impostor/SessionSettings.ts:21` to `:24`.
- Cooldown restart after a meeting: `ImpostorGame.ts:1052`.

---

## MT-6: Kill and Report buttons and the cooldown ring

- Covers: when each button is shown, lit or grey, and the cooldown ring.
- Players: 4 windows. Leave Kill Cooldown at its default of 20 (do not change it).

1. Match starts. Look at a crew window (C1).
   - You should see: of the action buttons, only a REPORT button, grey, bottom right. (The
     round emergency button is also in the corner while you stand at the table; it is not an
     action button, see step 6.)
   - You should NOT see: KILL, VENT or PROTECT.
   - [ ] ok
2. Look at I right after the role card closes.
   - You should see: a REPORT button and a KILL button (key Q), both grey. KILL shows a
     cooldown ring and a number counting down one step per second. The cooldown starts when
     the match starts, so it is already lower than 20 when the role card closes. The row from
     the right is REPORT, then KILL.
   - [ ] ok
3. Walk I next to a crewmate (within 192 px) while the number is still above 0.
   - You should see: KILL stays grey. Press Q: nothing happens.
   - [ ] ok
4. Wait for the number to reach 0.
   - You should see: the ring vanishes with a cream ring flash, and KILL lights up with a
     glow (it is lit because a crewmate is in range).
   - [ ] ok
5. Walk I away until the crewmate is more than 192 px away.
   - You should see: KILL goes grey again. Walk back: it lights again.
   - [ ] ok
6. Look at a window standing at the Cafeteria table (everyone starts there).
   - You should see: a round emergency button pop into the bottom right corner, and the other
     buttons slide left to make room. Walk away from the table and it shrinks out.
   - [ ] ok
7. With KILL lit, press Q (or click the button) in I.
   - You should see: the kill happens (MT-1). The ring restarts at the full 20 and counts down.
   - [ ] ok
8. In a crew window walk to a glowing task station and press E to open its task screen.
   - You should see: the Report button hidden while the task screen is open, and also while the
     leave dialog (Escape) is showing. It comes back when you close them.
   - [ ] ok
9. In I, try the keys. Q kills only when KILL is lit, R reports only when REPORT is lit, and V
   works only within 160 px of a vent (MT-9). A press on a grey button does nothing.
   - You should NOT see: the VENT button unless I stands within 160 px of a vent.
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- Default Kill Cooldown 20 s, allowed 5 to 60: `SessionSettings.ts:19` and `:146`. The host
  field is "Kill Cooldown (sec)", min 5, max 60: `HostSettingsModal.tsx:245` and `:252`.
- The cooldown starts at match start: `ImpostorGame.ts:645`.
- Ring has 360 steps, seconds are rounded up: `ActionHud.ts:32` and `actionHudView` in
  `frontend/src/classes/impostor/hud/ActionHudState.ts:112`.
- Kill range `KILL_RANGE_PX = 192`: `ActionHudState.ts:9`. The server decides every kill.
- Kill is shown only to a living Impostor; Report to every living player.
- The server also refuses a kill on another Impostor (`noImpostorVictims`,
  `ImpostorGame.ts:1183`), and a kill while the killer or victim is in a vent.
- Q and R keys: `ImpostorShipScene.ts:2034` and `:2035`.

---

## MT-7: Teleports (server `forceMove`)

- Covers: spawn at match start, the killer's snap on a kill, the meeting seats, and that a
  forced move is never undone by the player's own older movement.
- Players: 4 windows (I, C1, C2, C3). Host Kill Cooldown 5.
- The server ignores a player's own movement until the client sends its `forceMoveAck`
  (at most 2 seconds). The ship answers at once, so there is nothing to watch; the proof
  is that nobody ever snaps back (steps 1 and 2).

1. Before starting, walk all four windows around the lobby room (the room with the wall clock).
   Click "Start the shift" in the host window.
   - You should see in every window: all four players standing on seats around the round
     Cafeteria table. The host (first to join) is on seat 1, the second to join on seat 2,
     and so on in join order.
   - You should see: other players appear on their seat at once, not gliding across the map
     (Check: a remote player moved more than 500 px is drawn there in one step).
   - You should NOT see: two players on one seat, or anyone left in the lobby room.
   - [ ] ok
2. Wait for the cooldown. In I, stand about 180 px from C1 (KILL lit). Hold the walking key
   that moves I toward C1 and press Q at the same time. (Do not walk away: the server judges
   the range from where it thinks I is, and a kill out of range is refused.)
   - You should see in I: your figure jump onto the spot where C1 stood (the body is there),
     and then keep walking from there at once.
   - You should see in C2 and C3: I jump to the body's spot in one step.
   - You should NOT see: I jump back to where it was before the kill.
   - [ ] ok
3. In C2, walk to the Cafeteria table and click the round emergency button in the bottom right.
   - You should see in every window: a splash for about 2 seconds, then the meeting screen.
     The splash reads "DEAD BODY REPORTED" here, because C1's body is still on the floor: the
     client decides the text by whether any body exists, not by who called the meeting.
   - Check: with no body on the floor the splash reads "EMERGENCY MEETING". To see it, call a
     meeting in another match before any kill.
   - [ ] ok
4. End the meeting (everyone clicks "Skip Vote", then "Confirm"), then look at every window.
   - You should see: every LIVING player standing on a seat, in the order of the living players
     (the dead are not counted), and free to walk. No one is sent anywhere else afterwards.
   - You should see in the ghost's window: C1 is still where it was before the meeting.
   - You should NOT see: the ghost C1 moved to a seat. Only living players are seated.
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- Spawn seats `DEFAULT_MEETING_SEATS`: `townService/src/town/games/ImpostorGame.ts:130`; used
  at `:698` (start) and `:1022` (meeting). They equal `MeetingSeat1..10` in
  `frontend/public/assets/maps/skeld.json`. The ship also seats itself at match start
  (`spawnPlayerAtCafeteriaSeat`, `ImpostorShipScene.ts:2923`).
- Kill snap, `forceMove(killer, body spot, 'KILL')`:
  `townService/src/town/impostor/kills/KillFlow.ts:197`.
- Client handler (sets position, zeroes speed, acknowledges): `ImpostorShipScene.ts:907`.
- Ignoring moves until acknowledged: `Town.ts:256` and `Town.forceMove` at `:461`.
- `FORCE_MOVE_ACK_TIMEOUT_MS = 2000`:
  `townService/src/town/impostor/movement/ForceMoveTracker.ts:6`.
- A far remote player jumps instead of gliding when more than `REMOTE_SNAP_PX = 500` away:
  `frontend/src/classes/impostor/crew/ShipMotion.ts:8`.
- Emergency button appears within `EMERGENCY_REACH = 340` of the table:
  `ImpostorShipScene.ts:213`. Default 1 emergency meeting per player (`SessionSettings.ts:24`).
- Check: the 2 second hold and the late `forceMoveAck` cases cannot be seen in a browser. They
  are covered by `ForceMoveTracker.test.ts` and `Town.forceMove.test.ts`.

---

## MT-8: Lobby door (DS-3)

- Covers: the blast door between the lobby room and the Cafeteria. It is closed exactly while a
  match is running.
- Players: 4 windows, plus a fifth window L (a late joiner) for step 5. L stays in the town.
- Nobody opens or closes the door: there is no button. The door follows the match status in
  each window. It is drawn and solid by the client only; the server does not enforce it.

1. Before the match, in any window walk from the lobby room (the room with the wall clock, at
   the north) south toward the Cafeteria. The doorway between them is at map x 4608 to 4800
   and about y 958 to 1030. Check: it is the way between the two rooms on screen.
   - You should see: an open doorway. You walk through freely both ways.
   - You should NOT see: any blast door.
   - [ ] ok
2. Host clicks "Start the shift". Everyone is placed at the Cafeteria seats (MT-7). Walk any
   crew window from the Cafeteria toward the doorway.
   - You should see: a closed blast door across the doorway in every window: two grey-blue
     panels, a red light in the middle, yellow and black stripes along the bottom.
   - You should see: you are stopped at the door and cannot walk through it.
   - [ ] ok
3. Stand at the door in several windows. Press E, Space and click it.
   - You should NOT see: the door open. No player can open it during a match.
   - [ ] ok
4. Check: nobody is shut in. Everyone was moved to the Cafeteria at the start, so no living
   player is behind the door. Write down if anyone ever is.
   - [ ] ok
5. In window L (still in the town), walk to the SAME cabinet the match uses.
   - You should see: the label "Graveyard Shift: Match in progress (Locked)" in red.
   - You should NOT see: the ship open when you press Space. L cannot join.
   - [ ] ok
6. End the match: call a meeting (MT-7 step 3) and all living players vote for the Impostor.
   - You should see: after the meeting's results, the game-over screen ("VICTORY", "DEFEAT"
     or "MATCH CONCLUDED", and "Crewmates Win!"), and the door open again (no door drawn,
     doorway free) in every window.
   - [ ] ok
7. On the game-over screen, look at the two buttons.
   - You should see: "Return to Lobby", and "Exit to Town (Ns)" with N counting down.
   - Check: "Return to Lobby" brings you back to a lobby spot with the crew counter, and the
     door stays open. The area has a "concluding" phase, so write down what you saw.
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- The door is closed if and only if the status is `IN_PROGRESS`: `_syncLobbyDoor`,
  `ImpostorShipScene.ts:3092`. The collider covers x 4608 to 4800: `ImpostorShipScene.ts:2962`;
  the y range comes from the map object `Door` (about y 958 to 1030):
  `frontend/public/assets/maps/skeld.json`.
- The cabinet text: `ImpostorArcade.ts:111` to `:130` in
  `frontend/src/components/Town/interactables/ImpostorArcade/`.
- Cabinets in the town map: `frontend/public/assets/tilemaps/indoors.json`
  ("Graveyard Shift" at 3680, 1104 and "Graveyard Shift 2" at 3680, 1240).
- Game-over buttons: `GameOverModal.tsx:453` ("Return to Lobby") and `:459` ("Exit to Town").
- Check: the door is a plain drawn shape. It does not animate when it opens or shuts.
- Check: a ghost's body is a sensor, so a ghost should pass through the closed door (MT-2
  step 6). The code does not say. Write down what you saw.

---

## MT-9: Vents (DS-5)

- Covers: the Impostor entering, travelling between and leaving vents, and who sees the vent
  animation.
- Players: 4 windows (I, C1, C2, C3). A second part needs 5 windows with the host setting
  "Impostors Count" to 2 (the match needs fewer than half the players as Impostors).
- Vent places (14 in all, names as shown on the arrows): Cafeteria, Admin, Nav Hallway,
  Electrical, Security, MedBay, Upper Engine, Upper Reactor, Lower Engine, Lower Reactor,
  Weapons, Nav (Upper), Shields, Nav (Lower).
- Cafeteria vent connects to Admin and Nav Hallway. Electrical connects to Security and MedBay.

1. Walk I to the Cafeteria vent (a dark grate, north-east of the table). Stand within 160 px of it.
   - You should see: a red ring around the vent, and a VENT button (key V) next to KILL, lit.
   - You should NOT see (in a crew window): a VENT button, ever.
   - [ ] ok
2. Stand C1 within about 300 px of that vent (seat 1 is about that far west of it), and keep
   C2 far away (see step 6). In I press V (or click VENT).
   - You should see in I: your figure vanish; the vent lid slides open and shut with a
     small coloured jumper hopping in; arrows with room names ("Admin", "Nav Hallway") around
     the vent. You cannot walk. KILL and REPORT are grey.
   - You should see in C1: the same lid and jumper animation at the vent, and I vanish.
   - You should NOT see in C1: I's figure or name after the animation.
   - [ ] ok
3. In I click the "Admin" arrow.
   - You should see: I's view jumps to the Admin vent and the arrows change to that vent's
     links. There is no key for this: you click the arrows.
   - You should NOT see: an arrow to a vent that is not linked (for Admin: only Cafeteria and
     Nav Hallway).
   - [ ] ok
4. In I press V (or click VENT) again.
   - You should see in I: your figure pop out of the Admin vent and you can walk again.
   - You should see in a crew window near the Admin vent: the lid animation and I appear.
   - [ ] ok
5. In a ghost window (kill C3 first, MT-1), watch I enter a vent.
   - You should see: the vent animation anywhere on screen. Check: the Impostor's figure may
     stay drawn at the vent for ghosts, because the server keeps a venting Impostor visible to
     ghosts. Write down what you saw.
   - [ ] ok
6. Radius check. Put C2 in a room at least 900 px from the vent but with the vent still on
   screen (a wide window shows more map to the side), then enter that vent with I.
   - You should see in C2: I vanish.
   - You should NOT see in C2: the lid and jumper animation.
   - Check: this is hard to line up by eye. If the vent is not on C2's screen, skip it. The
     radius is covered by `Town.vents.test.ts`.
   - [ ] ok
7. Enter a vent with I. In C1 walk to the Cafeteria table and click the emergency button.
   - You should see: a meeting starts (the splash may read "DEAD BODY REPORTED" if C3's body from
     step 5 is still on the floor). I is taken out of the vent, placed on a seat, and no longer
     in a vent after the meeting.
   - [ ] ok
8. Stand a crewmate next to a vent, wait until I's KILL is lit, then enter that vent with I
   and press Q.
   - You should see: KILL grey, and nothing happens. There is no kill from inside a vent.
   - [ ] ok
9. Five window part: start a new match with 5 windows and the host's Impostors Count set to
   2, so there is a second Impostor I2. I enters a vent.
   - You should see in I2: the vent animation, wherever on screen.
   - Check: I2 may also lose sight of I's figure, because the server's vent rule hides a venting
     Impostor from every living viewer, Impostors included. Write down what you saw.
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- Entry range `VENT_INTERACT_RANGE_PX = 160` (server and client):
  `townService/src/town/impostor/vents/VentNetwork.ts:4`,
  `frontend/src/classes/impostor/VentNetwork.ts:2`.
- Animation radius for living crew `VENT_EFFECT_VIEW_RADIUS_PX = 900`: `VentNetwork.ts:7`.
  Ghosts, spectators and Impostors always get it: `_sendVentEffect`, `ImpostorGame.ts:935`.
- Vent list and links: `SKELD_VENTS`, `VentNetwork.ts:24`.
- Enter, travel, exit: `ImpostorGame.ts:954` onward. Travel arrows (clickable circles, orbit
  radius 145): `_rebuildVentArrows`, `ImpostorShipScene.ts:2467`.
- Only a living Impostor, never during a meeting: `_assertCanVent`, `ImpostorGame.ts:923`.
- Key V and the VENT label: `ImpostorShipScene.ts:2037`, `ActionHud.ts:532`.
- Hidden from the living: `ventHidingRule`, `ImpostorGame.ts:686`.

---

## MT-10: Dev route for ghosts in the plain town (no match)

- Covers: the visibility layer without a match: a ghost vanishes for the living and still sees
  them. Dev only.
- Players: 3 windows in the town. Do NOT press Space at a cabinet in any window.
- Setup: stop `townService`, start it with `DEV_GHOST_ROUTES=true`:
  - bash: `DEV_GHOST_ROUTES=true npm start`
  - PowerShell: `$env:DEV_GHOST_ROUTES='true'; npm start`
  - Check: putting the line in `townService/.env` may also work. It depends on whether the file
    is loaded before the route is registered, so use the shell form.
  - Open the routes in a 4th browser tab on port 8081 (it shows plain text, it is not a player).
- `?player=1` is the first player that joined, `?player=2` the second, and so on.

1. Open `http://localhost:8081/dev/ghost?player=1`.
   - You should see in the tab: `{"ghostIDs":["..."]}`.
   - You should see: windows 2 and 3 lose the sprite and name of player 1. Window 1 still shows
     players 2 and 3.
   - You should NOT see: any movement of player 1 in windows 2 and 3 while you walk in window 1.
   - [ ] ok
2. Open `http://localhost:8081/dev/ghost?player=2`.
   - You should see: windows 1 and 2 (ghosts) see each other. Window 3 sees neither.
   - [ ] ok
3. Open `http://localhost:8081/dev/unghost`.
   - You should see: `{"ghostIDs":[]}`, and all three windows see all three players again.
   - [ ] ok
4. Open `http://localhost:8081/dev/ghost?player=9`.
   - You should see: a message like "Give a player as ?name=<userName> or ?player=<1 to 3>",
     and no change in any window.
   - [ ] ok
5. Check: the town scene has no see-through drawing for ghosts. Only the ship scene draws
   ghosts see-through (MT-1, MT-3).
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- `DEV_GHOST_ROUTES`, routes `/dev/ghost` and `/dev/unghost`:
  `townService/src/town/impostor/visibility/DevGhostRoutes.ts:7`, `:75`, `:102`. They act only on
  the town named `DEBUG_TOWN` (`:10`).
- Registered in `townService/src/Server.ts:50`, `:55` and `:61` (ghost, forceMove, position).

---

## MT-11: Dev route for `forceMove` in the plain town (no match)

- Covers: a server teleport seen in a browser, without a match.
- Players: 2 windows in the town. Do NOT press Space at a cabinet.
- Setup:
  - Start `townService` with `DEV_FORCEMOVE_ROUTES=true` (shell forms as in MT-10).
  - Add `NEXT_PUBLIC_DEV_FORCEMOVE=true` to `frontend/.env`, restart the frontend, reload both
    windows. Remove the line again after this script (S2).
- Town coordinates: the town map is 3840 x 1440 px (not the ship's coordinates).

1. Walk window 1's player a little. Open
   `http://localhost:8081/dev/forcemove?player=1&x=400&y=400&reason=SPAWN`.
   Check: (400, 400) is only an example. If it lands inside a wall or off the map, pick open
   floor on the screen and change x and y.
   - You should see in the tab: `{"moved":"...","location":{"x":400,"y":400},"reason":"SPAWN"}`.
   - You should see in window 1: its player jump to the point (400, 400). Window 2 shows
     player 1 at the same spot.
   - You should see: window 1 can walk on at once, from the new spot.
   - You should NOT see: window 1 snap back to where it was.
   - [ ] ok
2. Open the same URL without `y`.
   - You should see: a message "Give a position as ?x=<number>&y=<number>", and nobody moves.
   - [ ] ok
3. Open it with `reason=FOO`.
   - You should see: a message "The reason must be one of MEETING, KILL, SPAWN", and nobody
     moves.
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- `DEV_FORCEMOVE_ROUTES` and the route: `DevForceMoveRoutes.ts:12` and `:62`, in
  `townService/src/town/impostor/movement/`. Allowed reasons: `:28`.
- Town scene handler, only with the frontend flag: `frontend/src/components/Town/DevForceMove.ts`
  and `TownGameScene.ts:553`.
- The route's reason list lacks `VENT`, which the shared type `ForceMoveReason` has.

---

## MT-12: Position heartbeat watcher during a match

- Covers: the server's idea of a walking player's position stays fresh (100 ms heartbeat).
- Players: 4 windows in a running match (S4). Dev only, read only.
- Setup: start `townService` with `DEV_POSITION_ROUTES=true` (shell forms as in MT-10). Do not set
  the other dev flags. This is the one script that uses a dev flag during a match; the route
  changes nothing.

1. Open `http://localhost:8081/dev/position/watch?player=1` in a 5th browser window, next to
   the first window you opened (`player=n` counts in the order the windows were opened, not
   the order of joining the crew). The page refreshes about 5 times a second.
   - You should see: `inMatch: true` and `speedPxPerS: 400`.
   - Check: if you see `inMatch: false` and 175, the town's match list was not filled for this
     player. Write it down.
   - [ ] ok
2. Hold D in window 1 for a few seconds.
   - You should see: `recorded` x grow, and `recordedAgeMs` stay small (a few hundred ms at
     most) while you walk.
   - Check: the design allows at most 250 ms of extrapolation. Write down the largest age seen.
   - [ ] ok
3. Stop walking.
   - You should see: `recordedAgeMs` keep growing, and `estimate` stop moving (it adds at
     most 250 ms of walking).
   - [ ] ok

Result: [ ] PASS  [ ] FAIL    Notes: ______________________________________________

Source:
- `DEV_POSITION_ROUTES`, `/dev/position`, `/dev/position/watch`: `DevPositionRoutes.ts:13`,
  `:81`, `:112`, in `townService/src/town/impostor/movement/`.
- `HEARTBEAT_INTERVAL_MS = 100`: `frontend/src/classes/impostor/MovementHeartbeat.ts:5`.
  `MAX_EXTRAPOLATION_MS = 250`: `townService/src/town/impostor/movement/PositionTracker.ts:5`.
- Ship speed 400 px/s, town speed 175 px/s: `MovementSpeeds.ts:17` and `:8`.

---

## Results sheet

Tester: ______________  Date: ____________  Commit tested: ____________

- [ ] MT-1
- [ ] MT-2
- [ ] MT-3
- [ ] MT-4
- [ ] MT-5
- [ ] MT-6
- [ ] MT-7
- [ ] MT-8
- [ ] MT-9
- [ ] MT-10
- [ ] MT-11
- [ ] MT-12

Failures and "Check:" notes (script, step, what you saw):

- ______________________________________________________________________________
- ______________________________________________________________________________
