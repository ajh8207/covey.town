<!-- AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. -->
# Visibility Layer and Kill Flow (Task 4.B2)

This is the full technical section on how Graveyard Shift decides who may see what, how the server
moves a player, and how a kill is judged and carried out. It is written from the code on `main`.
`technical-overview.md` has a shorter version in its section 3 and feeds the overall architecture;
this file is the detailed one. Names in `code font` are real classes, methods and files, so every
statement can be checked against them.

Contents: 1 the rule, 2 the choke point, 3 every emit path, 4 the visibility rules, 5 resync,
6 public and private state, 7 movement, 8 the kill flow, 9 tests, 10 limits.

## 1. The rule: nothing leaks to a browser

A browser is untrusted. Anyone can open DevTools and read every socket message the page receives,
so anything a client receives must be treated as public to that player. The project's core
invariant is therefore:

> A client never receives data it must not have: another player's role, a ghost's position (if the
> client is living), a venting Impostor's position, votes before the reveal, or whether a kill was
> stopped by a shield.

That is why the server is authoritative. Clients only request ("I want to kill X", "I moved
here"); the server judges the request with its own state, and it decides separately what each
client is told. Hiding a sprite in the browser would not be enough, because the data would already
be in the page. So the filtering happens before the event is sent, on the socket of each player.

The second rule is that the normal town must not change. With no visibility policy installed and
nobody aboard the ship, every position event is the starter's single room broadcast.

## 2. The choke point

All position data goes through one decision in `townService/src/town/Town.ts`:

```text
_mayReceive(viewerID, subjectID)   may this viewer's browser be told about this subject?
```

It has three steps, in this order:

1. A player always receives their own data. The client learns its own `interactableID` from the
   echo of its moves.
2. Two players who are each in a game session, but not the same one, never see each other. Several
   arcade cabinets can run matches at the same time, and each one has its own session.
3. Otherwise the policy of the subject's session decides: `policy.canSee(viewerID, subjectID)`.
   With no policy installed the answer is yes.

`_emitToViewersOf(subject, event, model)` is the one sender for the three events that carry a
player's model (`playerMoved`, `playerJoined`, `playerDisconnect`). With no policy and nobody
aboard it does the starter's broadcast. Otherwise it loops over every connected socket, asks
`_mayReceive`, and emits only to the sockets that pass. Every other path that carries a position
or a player list (the `initialize` snapshot, area models, resync, chat, effects) calls
`_mayReceive` or `_playersVisibleTo` as well, so there is one rule and many callers, not many
copies of the rule. The paths are listed next.

## 3. Every emit path

| Path (event) | Where | How it is filtered |
|---|---|---|
| `playerMoved`, a client walks | `playerMovement`, `_updatePlayerLocation` | `_emitToViewersOf` |
| `playerMoved`, area enter or leave | `InteractableArea.add`, `remove` | Town's notifier |
| `playerMoved`, server move | `Town.forceMove` | same `_updatePlayerLocation` path |
| `playerJoined`, new player | `addPlayer` | `_emitToViewersOf` |
| `playerDisconnect`, leaving | `_removePlayer` | `_emitToViewersOf`, sent before the removal |
| `initialize` snapshot | `TownsController.joinTown` | `getPlayerModelsVisibleTo`, see below |
| `playerJoined`, `playerDisconnect` (resync) | `resyncPositions` | only the difference |
| `interactableUpdate`, an area changed | `_emitAreaUpdate` | `_areaModelFor` cuts the occupants |
| `interactableUpdate`, from a client | `interactableUpdate` handler | with a policy, not relayed |
| `chatMessage` | `chatMessage` handler | `_mayReceiveChat` |
| `impostorTaskEffect` | `sendTaskEffect` | match, same session, `_mayReceive` |
| `impostorVentEffect` | `sendVentEffect` | match, same session, predicate |
| `impostorPrivateUpdate` | `sendPrivateState` | one socket |
| `forceMove` | `Town.forceMove` | one socket |
| `commandResponse` | `interactableCommand` handler | the socket that sent the command |

Details that the table cannot hold:

- **Area enter or leave.** `InteractableArea` keeps a replaceable `_notifyPlayerMoved`. Its default
  is the starter's broadcast. `Town.initializeFromMap` calls `setPlayerMovedNotifier` so the area
  calls `Town._emitPlayerMoved` instead. This is how the area's `playerMoved` (the player's
  `interactableID` changed) goes through the choke point without the area knowing about policies.
  `setAreaChangedNotifier` does the same for the area's own model.
- **The `initialize` snapshot.** `joinTown` builds `currentPlayers` with
  `getPlayerModelsVisibleTo(newPlayer.id)` and `interactables` with
  `getInteractableModelsVisibleTo(newPlayer.id)`. Both use `_mayReceive`, so a player who joins in
  the middle of a match does not get a ghost in the snapshot. `addPlayer` records what the snapshot
  will contain in `_knownPlayersByViewer` before it returns.
- **Area models.** `_areaModelFor` copies the model with only the occupants the viewer may see.
  `_sendAreaModel` compares the JSON with the copy last sent to that viewer (`_sentAreasByViewer`)
  and sends nothing if it is the same, because an unchanged update would show that a hidden
  occupant came or went. The game state inside the model is not filtered per viewer; section 6
  explains why that is safe.
- **Client relay.** The starter relays a client's own viewing-area update to the room. With a
  policy installed the occupant list in that model is what the sender could see (a ghost sees
  everyone), so the server sends its own model, filtered for each viewer, instead.
- **Chat.** The sender is the socket's player, never `message.author`, which the browser makes up.
  During a match, a message goes only to players who may see the sender, and two match players
  receive each other's messages only while a meeting is active. It is not stored in the history.
- **Task and vent effects.** `sendTaskEffect` goes to the other players of the same match who
  pass `_mayReceive`. `sendVentEffect` goes to match players of the same session. A living
  non-Impostor receives it only within `VENT_EFFECT_VIEW_RADIUS_PX` (900 px) of the vent, by the
  predicate `ImpostorGame` passes in; ghosts and Impostors always receive it.
- **Still broadcast on purpose.** `townClosing` and `townSettingsUpdated` carry no player data.

```mermaid
flowchart LR
    subgraph Sources["Where a position or list starts"]
        W["playerMovement from a client"]
        FM["Town.forceMove"]
        AR["InteractableArea add and remove"]
        JL["addPlayer and _removePlayer"]
        SN["TownsController initialize"]
        RS["resyncPositions"]
        AM["area model change"]
        CH["chatMessage"]
    end
    subgraph Choke["Town.ts choke point"]
        UL["_updatePlayerLocation"]
        EM["_emitPlayerMoved"]
        ETV["_emitToViewersOf"]
        MR["_mayReceive"]
        MRC["_mayReceiveChat"]
    end
    subgraph Policy["Rule"]
        CS["VisibilityPolicy canSee"]
    end
    subgraph Out["Only the allowed sockets"]
        S1["playerMoved"]
        S2["playerJoined and playerDisconnect"]
        S3["interactableUpdate"]
        S4["initialize lists"]
        S5["chatMessage"]
    end
    W --> UL
    FM --> UL
    UL --> EM
    AR --> EM
    EM --> ETV
    JL --> ETV
    ETV --> MR
    SN --> MR
    RS --> MR
    AM --> MR
    CH --> MRC
    MRC --> MR
    MR --> CS
    MR --> S1
    MR --> S2
    MR --> S3
    MR --> S4
    MRC --> S5
```

## 4. The visibility rules

`VisibilityPolicy` (`impostor/visibility/VisibilityPolicy.ts`) is one method, `canSee(viewerID,
subjectID)`. It is pure: no sockets, no timers. `SessionVisibilityPolicy` implements it for an
Impostor match. It asks a `VisibilityRoster` (the game) to classify each player and applies a
table. `ImpostorGame` is the roster: `visibilityClassOf` returns `ghost` for anyone in the dead
set (a ghost stays a ghost until the game ends, even after leaving, because the Town asks about a
leaving player while it announces the departure), `alive` for a living player, `spectator` for a
player in the game who is neither, and `outsider` for everyone else.

| Viewer \ Subject | alive | ghost | spectator | outsider |
|---|---|---|---|---|
| alive | yes | no | no | yes |
| ghost | yes | yes | yes | yes |
| spectator | yes | yes | yes | yes |
| outsider | yes | no | no | yes |

Players in play are seen by everyone. Ghosts and spectators are seen only by ghosts and
spectators. A player always sees themself, whatever the table says.

On top of the table, a policy takes extra `VisibilityRule`s. A rule can only hide: it never shows
what the table hides, so adding a rule cannot leak a position and the order of rules does not
matter. `ImpostorGame.startGame` installs one, the vent rule: a player who is inside a vent is
hidden from viewers who are `alive` or `outsider`. Ghosts and spectators keep seeing them. A
teammate Impostor is `alive` too, so the rule hides a venting Impostor from the teammates'
position events as well; the teammates still learn about it from the vent effect, which every
Impostor receives.

Two limits of the table, both checked in the code:

- The `spectator` class exists and is tested, but a normal match cannot produce one: `_join`
  refuses a join while the game is in progress, and a player who leaves is removed from the
  player list. A ghost who leaves stays a ghost.
- The town and match separation rule (DS-17) is not built. The policy accepts a rule of that
  shape (the test `SessionVisibilityPolicy.test.ts` shows one), but no such rule is installed.
  See section 10.

The call order the session follows is written in `SessionHost.ts`: mark the death in the roster
first, then call `resyncPositions()`; at game end call `setVisibilityPolicy(undefined)` first, then
`resyncPositions()`. `setVisibilityPolicy` itself tells no client anything.

## 5. Resync

Changing who may see whom does not send anything by itself. `Town.resyncPositions()` brings every
client in line. For each connected viewer it compares `_mayReceive(viewer, subject)` with
`_knownPlayersByViewer`, the set of players that viewer's browser was told about:

- may see now, not known: send `playerJoined`;
- known, may not see now: send `playerDisconnect`;
- otherwise nothing. A browser never gets a second `playerJoined` for someone it has, because its
  handler appends and would draw a duplicate sprite.

Then it resends each area whose occupant list, as that viewer may see it, differs from the copy
last sent. `ImpostorGame` calls it at game start (after the policy is installed), at game end
(after it is removed), after an ejection by vote, when an Impostor enters or leaves a vent, when a
meeting starts while someone is in a vent, and `KillFlow` calls it after a kill.

Because the resync sends the subject's model as it is now, the `playerDisconnect` for a hidden
player carries their current location. For a death that is the spot the viewers last saw. For a
vent it is not; see section 10.

## 6. Public and private state

The game has two states, in `shared/types/CoveyTownSocket.d.ts`.

**Public: `ImpostorGameState`.** It is part of the area model, so every client in the town
receives it in `interactableUpdate` (only the occupant list is filtered). Because everyone gets
it, it must hold nothing secret. It has: `status`, `alivePlayers`, `deadPlayers`, `bodies` (who
died and where), `tasksCompleted` and `totalTasks` (counts only), the meeting fields
(`isMeetingActive`, `meetingPhase`, `meetingCaller`, `meetingTimerSec`), `hasVoted` (who has
voted, never for whom), `votes` and `ejectedPlayer` (filled only in the RESULTS phase), `winner`
and `winReason`, `finalRoles` (filled only once the game is over, so the roles become public
exactly then), `playerNames`, `profiles`, `isConcluding` and `settings`. Who is dead and where the
bodies are is public on purpose: a body must be findable and reportable.

**Private: `ImpostorPrivateState`.** It goes only to the one player, as `impostorPrivateUpdate`,
through `SessionHost.sendPrivateState`, which is a single socket lookup. It has:

| Field | Who receives it |
|---|---|
| `gameID`, `role`, `tasks`, `emergencyMeetingsRemaining` | the player themself |
| `impostorTeammates` | Impostors only |
| `killCooldownEndsAt` | Impostors only |
| `currentVentID` | an Impostor inside a vent |
| `shieldUsed` | Crewmates only (their own ghost shield) |
| `shieldBlockedAt`, `shieldBlockedVictim` | the Impostor whose kill a shield stopped |

`sabotageCooldownEndsAt` is declared in the type but nothing sends it yet. `ImpostorGame` builds
the message in `_sendPrivateStateForPlayer`, from state only it holds (the roles, the tasks and the
cooldowns).

Other places where a secret stays on the server: a rejected command returns its error only to the
sender (`commandResponse`); a kill cooldown never appears in the public state; and the ghost
shield leaves no public trace (section 8).

## 7. Movement

### 7.1 forceMove and the acknowledgement

Sometimes the server must put a player somewhere: the seats at the start and at a meeting, the
victim's spot for a killer, a vent. A move the client sent before it saw the teleport would undo
it, so the server uses a handshake. `ForceMoveTracker` is the pure state for it and `Town.forceMove`
is the caller:

1. The tracker issues a sequence number for that player. Numbers count up per player (1, 2, 3),
   so a client learns nothing about the forced moves of others.
2. The server sets the player's position, announces it to whoever may see them (through the usual
   `_updatePlayerLocation`), and records it in the `PositionTracker` as standing still, so the
   estimate does not walk the player on from the new spot.
3. Only that player's socket gets `forceMove` with `{ location, seq, reason }`. The reasons are
   `SPAWN` (game start), `MEETING`, `KILL` and `VENT`.
4. While the player owes an acknowledgement, the `playerMovement` handler drops their own moves
   (and the heartbeat's). Other players are not affected.
5. The client's `onForceMove` in `ImpostorShipScene` moves the sprite, zeroes its velocity and
   calls `TownController.ackForceMove(seq)`, which emits `forceMoveAck`.
6. Only the awaited number releases the player. A stale or invented number, an acknowledgement
   when none is awaited, and one that arrives late are ignored. A second `forceMove` while one is
   waiting replaces it (the newest wins).
7. If the acknowledgement is lost, the player is released after `FORCE_MOVE_ACK_TIMEOUT_MS`
   (2000 ms), so a lost message cannot freeze anyone. `forget` clears everything on disconnect.

A player who is not connected is ignored, because the session can race a disconnect.

### 7.2 Heartbeat and position estimate

The kill range needs to know where players are now, not where they were when they last changed
direction. A walking ship client only sends a position when its direction or its moving flag
changes. `MovementHeartbeat` (client) fills the gap: every `HEARTBEAT_INTERVAL_MS` (100 ms) it
re-sends the current position, only while the player is walking. It starts with the first ship
position and stops when the player leaves the ship.

On the server, `PositionTracker` records each accepted position with a clock time. `estimate`
walks the last position along its rotation at the player's speed for the time since, never more
than `MAX_EXTRAPOLATION_MS` (250 ms), so a client that stops sending is not walked through walls
forever. A standing player is not moved. Speeds are `TOWN_MOVEMENT_SPEED_PX_PER_S` (175) in the
town and `SHIP_MOVEMENT_SPEED_PX_PER_S` (400) for a player in the match or aboard, asked at
estimate time through `_isOnShip`. The frontend has copies of these numbers; the server must not
import from the frontend, so the two files say to keep them equal. Moves ignored while a forced
move is pending are not recorded, so they do not move the estimate. `Town.estimatedLocationOf` is
the `SessionHost` method the kill flow calls.

The server does not yet check a reported position against the speed limit (task DS-6), so a
modified client can still report any coordinates; see section 10.

## 8. The kill flow

### 8.1 Judging the request: `KillValidator`

The Kill button calls `ImpostorSessionController.killPlayer`, which sends an `ImpostorCommand`
with the move `KillPlayer`. `ImpostorArcadeArea` passes it to `ImpostorGame.applyMove`, which calls
`KillFlow.kill`. `KillFlow` gathers a `KillContext` (the phase, the roster, the cooldown, the clock
time and the estimated positions of both players) and hands it to `KillValidator`. The validator is
pure: no sockets, no clock, and it throws `InvalidParametersError` with the message of the first
check that fails. The built-in checks run in this order:

| # | Check | Message |
|---|---|---|
| 1 | The game is in the play phase | `KILL_WRONG_PHASE` |
| 2 | The killer is alive | `KILL_NOT_ALLOWED` |
| 3 | The killer is an Impostor | `KILL_NOT_ALLOWED` |
| 4 | The killer is not in a vent | `KILL_NOT_ALLOWED` |
| 5 | The victim is not the killer | `KILL_INVALID_TARGET` |
| 6 | The victim is alive | `KILL_INVALID_TARGET` |
| 7 | The victim is not in a vent | `KILL_INVALID_TARGET` |
| 8 | The victim is not an Impostor (DS-16) | `KILL_INVALID_TARGET` |
| 9 | Both positions are known | `KILL_POSITION_UNKNOWN` |
| 10 | The cooldown has ended | `KILL_ON_COOLDOWN` |
| 11 | The distance is at most `KILL_DISTANCE_PX` (192) | `KILL_OUT_OF_RANGE` |

`ImpostorGame` still passes its own `noImpostorVictims` as an extra check after these. It is now
redundant, because check 8 refuses an Impostor victim first. Extra checks run last.

**Why this order.** The order is a privacy rule, because an error message is data sent to the
requester.

- Checks 1 to 4 look only at the phase and at the killer's own standing. A Crewmate who sends a
  kill during play always gets the same `KILL_NOT_ALLOWED`, however far away or unknown the target
  is, so they learn nothing about positions or cooldowns. (Outside play, the phase check answers
  first with `KILL_WRONG_PHASE`, which says nothing about positions either.)
- Checks 5 to 8 reject a dead, absent, hidden or Impostor victim before any position is looked at,
  and with the same message. A reply never tells a living player how far away a ghost is, and a
  venting victim looks the same as a dead one. The vent checks are built in, not extra, for this
  reason: an extra check would run after the range check and would reveal that the target was in
  range. The Impostor-victim check (DS-16) is built in for the same reason: an Impostor who aims at
  a partner never learns whether they were in range or off cooldown.
- Only after that do the checks that need positions run (9 to 11). From check 9 on, the requester
  is a living Impostor aiming at a living, visible player, so the cooldown and the range tell them
  nothing they do not already know (their cooldown is in their own private state). This is my
  reading of the design; the code comments state the first two rules.
- The cooldown and range tests are written as "allowed if now is at least the end" and "allowed
  if the distance is at most the range", so a NaN on either side is rejected, never accepted.

**Why 192 px.** It is six 32 px tiles, about two character widths from center to center. The server
judges with estimates that can be up to 250 ms ahead, which is up to 100 px at 400 px/s, so the
range has to leave room for that.

### 8.2 Carrying it out: `KillFlow`

If the kill is legal, `KillFlow.kill` does this, in this order:

1. If a ghost shield covers the victim (see 8.3), the shield breaks, the killer's cooldown starts,
   and the method returns. Nobody dies and nobody moves.
2. Otherwise it copies the victim's estimated position as the body's location, then:
   `markDead(victim)`, `addBody`, `setKillCooldownEndsAt(killer)` on the roster (the game);
3. `host.forceMove(killer, the victim's x and y, 'KILL')`: the killer snaps onto the body and
   keeps the way they were facing;
4. `host.resyncPositions()`, last, so every client is brought to the final state.

`markDead` comes before the resync because the visibility policy reads the dead set to hide the
victim from the living. Back in `ImpostorGame.applyMove`, the killer then gets
`impostorPrivateUpdate` with the new cooldown, and the win conditions are checked (for example
when the Impostors now equal the Crewmates).

A rejected kill changes nothing. The only calls made before the verdict are questions. The error
goes back to the killer alone, as a `commandResponse` with `isOK: false`.

### 8.3 The ghost shield

`GhostShields` (`impostor/kills/GhostShield.ts`) holds the shields of one match. A Crewmate ghost
may shield one living player within `SHIELD_REACH_PX` (260 px) for `SHIELD_DURATION_MS` (2000 ms),
once per match. When an Impostor makes a legal kill on a shielded player, `breakIfShielded` stops
it: the shield is gone, the killer's cooldown starts as after a real kill, and nobody dies. The
shield is judged after the validator, so only a legal kill is stopped. It leaves nothing public:

- Only the killer's private state carries `shieldBlockedAt` and `shieldBlockedVictim`. The victim
  and everyone else get nothing.
- `ImpostorArcadeArea.handleCommand` compares the game model before and after an `ImpostorCommand`
  and sends the area update only if the public state changed. Without this rule a stopped kill, a
  shield, or an Impostor's fake task would still send every browser an `interactableUpdate` at
  that moment, and a crewmate could tell that a kill on them was stopped.

### 8.4 What each client receives from one kill

This is the order of events captured at each client when an Impostor kills a living Crewmate
through the real arcade area and `Town` (a throwaway test, not committed; Town-level tests with
sockets are listed in section 9).

- Killer: `playerMoved` (own echo), `forceMove` with reason KILL, `playerDisconnect` (the victim),
  `interactableUpdate`, then `impostorPrivateUpdate`.
- Victim, now a ghost: `playerMoved` (the killer) and `interactableUpdate`. Nothing is hidden
  from a ghost, so there is no `playerDisconnect`. If there were earlier ghosts, or an Impostor
  in a vent, the resync would also send the new ghost a `playerJoined` for each of them, because
  they became visible to it. The capture had none.
- Any other living player: `playerMoved` (the killer), `playerDisconnect` (the victim) and
  `interactableUpdate`.

The capture called the arcade area directly, so the killer's `commandResponse` is not in the
lists; the Town sends it last.

The one `interactableUpdate` per client is sent by `resyncPositions`, because the public state
(`alivePlayers`, `deadPlayers`, `bodies`) already changed when it ran. The area update that
`ImpostorArcadeArea` sends right after is then identical to the copy already sent, so
`_sendAreaModel` skips it.

```mermaid
sequenceDiagram
    autonumber
    participant K as Killer browser
    participant A as ImpostorArcadeArea
    participant G as ImpostorGame
    participant F as KillFlow
    participant T as Town
    participant C as Other living browsers
    participant V as Victim browser

    K->>A: interactableCommand ImpostorCommand KillPlayer
    A->>G: applyMove
    G->>F: kill(killer, victim)
    F->>T: estimatedLocationOf killer and victim
    F->>F: KillValidator, 11 checks in order
    alt a check fails
        F-->>G: throws InvalidParametersError
        T-->>K: commandResponse isOK false, nothing else changes
    else a ghost shield covers the victim
        F->>G: setKillCooldownEndsAt, nobody dies
        G-->>K: impostorPrivateUpdate with shieldBlockedAt
        T-->>K: commandResponse isOK true
        Note over C,V: no event reaches them, the public state is unchanged
    else legal kill
        F->>G: markDead, addBody, setKillCooldownEndsAt
        F->>T: forceMove killer onto the body, reason KILL
        T-->>C: playerMoved killer
        T-->>V: playerMoved killer
        T-->>K: forceMove seq reason
        F->>T: resyncPositions
        T-->>C: playerDisconnect victim
        T-->>C: interactableUpdate public state
        T-->>V: interactableUpdate public state
        T-->>K: playerDisconnect victim and interactableUpdate
        G-->>K: impostorPrivateUpdate with the new cooldown
        T-->>K: commandResponse isOK true
        K->>T: forceMoveAck seq, the killer is released
    end
```

## 9. Tests that prove it

All paths below are under `townService/src/town/` unless they start with `frontend/`. Run the
backend ones with `npx jest <path>` in `townService`.

- Visibility rules: `impostor/visibility/SessionVisibilityPolicy.test.ts` (the truth table, the
  rules, the extra-rule shape).
- The choke point and every path, with captured socket traffic: `Town.test.ts` (per-recipient
  `playerMoved`, the area paths, `playerJoined`, `playerDisconnect`, the `initialize` snapshot,
  chat, `resyncPositions`, area updates, and the no-policy case that must equal the starter);
  `InteractableArea.test.ts` (the notifiers); `TownsController.test.ts` (the `initialize` event).
- Concurrent sessions: `Town.multiArcade.test.ts`.
- forceMove and the estimate: `impostor/movement/ForceMoveTracker.test.ts`,
  `impostor/movement/PositionTracker.test.ts`, `Town.forceMove.test.ts`, `Town.positions.test.ts`,
  and on the client `frontend/src/classes/impostor/MovementHeartbeat.test.ts` and
  `frontend/src/classes/TownController.test.ts`.
- The kill: `impostor/kills/KillValidator.test.ts` (the order and each message),
  `impostor/kills/KillFlow.test.ts` (the steps against a fake host), `Town.killFlow.test.ts` (a
  kill through a real `Town` with sockets, showing what the living receive),
  `impostor/kills/GhostShield.test.ts`, `games/ImpostorGame.test.ts` (the shield: only the Impostor
  learns of it), and `games/ImpostorArcadeArea.test.ts` (no update when nothing public changed).
- Vents: `Town.vents.test.ts`, `games/ImpostorGame.vents.test.ts`.

## 10. Known limits and accepted risks

These are things the layer does not do. None of them leaks a role or a ghost position to a living
player in a normal match.

1. **Walls are enforced by the client.** Collision runs in the browser, and the server does not
   check a path. A modified client can walk through walls. There is no `MovementValidator` yet:
   the server does not reject a position that is too far from the last one (task DS-6), and the
   250 ms cap bounds only the estimate. A ghost also walks through walls on the client (DS-13).
   This is an accepted risk.
2. **Audio grouping is decided in the client.** `TownController.nearbyPlayers` chooses whose voice
   and video to play from the player list the browser holds, using an audio policy (`canHear`)
   that leaves out ghosts. The server does not gate the voice channel itself, so a modified
   client could listen to more than an honest one. This is an accepted risk.
3. **A vent hides a player with `playerDisconnect`, and shows them with `playerJoined`.** There is
   no dedicated event, and the resync sends the model as it is now. Checked by capture: a living
   Crewmate far from the vent, who receives no vent effect, gets a `playerDisconnect` whose
   location is the vent's coordinates, not the place where they last saw the Impostor. The stock
   client ignores the location of that event, but a modified client can read it. A viewer can also
   tell a vent from a death, because deaths appear in the public `deadPlayers`. This was noted as
   accepted in the review of PR #43 (the DS-5 vent work).
4. **Town bystanders still receive match positions.** `_mayReceive` has no rule for town versus
   match, so a player standing in the town (in no session) receives the `playerMoved` of living
   players aboard, in ship coordinates (checked by capture). They never receive ghosts, roles or
   private state. The DS-17 rule, which would hide them, is not built; the policy is ready for it.
5. **Estimated positions can be up to 250 ms off.** The kill range uses estimates for both
   players, so a lagging connection is judged on its last report walked on for at most 250 ms.
6. **Public state is not filtered per viewer.** It is safe because it holds nothing secret (section
   6). A new field added to `ImpostorGameState` is sent to every client in the town, so a secret
   must go into the private state instead.
7. **Dev routes.** `DEV_GHOST_ROUTES`, `DEV_FORCEMOVE_ROUTES` and `DEV_POSITION_ROUTES` switch on
   test-only endpoints (`DevGhostRoutes.ts`, `DevForceMoveRoutes.ts`, `DevPositionRoutes.ts`). They
   are off unless the variable is set to `true`, and each acts only on the town named
   `DEBUG_TOWN`.
