# Technical Architecture Overview: Graveyard Shift (Task 5.A1)

## Executive Summary

**Graveyard Shift** is a fully synchronous, map-driven social deduction game for 4 to 10 players
embedded directly inside Covey.Town's 2D virtual environment. Unlike traditional Covey.Town modal
activities (such as turn-based board games or video players) which freeze avatar movement and
isolate participants, Graveyard Shift integrates seamlessly with Covey.Town's Phaser 3 engine and
Socket.IO event bus. Players traverse the spaceship map (*The Skeld*), perform multi-station
tasks, report fallen crewmates, call emergency meetings, and vote out hidden Impostors.

This document serves as the master **Technical Architecture Overview** for the project (Task 5.A1).
It synthesizes and unifies the architectural deliverables designed across Sprints 1 through 5:
- **Task 1.A1 (Gurdeep):** Shared Types, Socket Contracts, and Asymmetric State Partitioning.
- **Task 4.B2 (Kush):** Visibility Policy Layer, Position Emission Choke Point, and Kill Flow.
- **Task 4.C2 (Arthur):** Task System, Station Progress Tracking, and Minigame Engine Architecture.
- **Task 5.D2 (Nick):** Meeting State Machine, Pure Vote Tallying, and Audio/Chat Filters.
- **Task 4.A1 (Gurdeep):** Full Session Orchestration, Cafeteria Spawning, and Win Conditions.

---

## 1. High-Level System Architecture

The application is structured into three primary architectural tiers:
1. **Frontend Presentation & Input Tier:** A hybrid React and Phaser 3 architecture. React manages
   DOM overlays (lobby menus, settings modals, voting screens, role reveals, and game over
   results), while Phaser 3 (`ImpostorShipScene`) handles continuous physics, 60 FPS sprite
   rendering, station glow shaders, and local movement intent.
2. **Session Controller & Client State Tier:** `ImpostorSessionController` synchronizes public game
   state (`ImpostorGameState`) and player-confidential state (`ImpostorPrivateState`), exposing
   reactive React hooks (`useMyRole`, `useImpostorPhase`, `useIsPlayer`) to decouple UI components.
3. **Server-Authoritative Backend Tier:** `TownService` encapsulates game logic within
   `ImpostorGame` and `ImpostorArcadeArea`. The backend acts as the sole source of truth for role
   distribution, task completion verification, elimination validity, meeting timers, and player
   visibility filtering.

### 1.1 Architectural Component Diagram

```mermaid
flowchart TD
    subgraph Client ["Frontend Client (React + Phaser 3)"]
        UI["React Modals<br/>(Lobby, Meeting, Eject, GameOver)"]
        Scene["Phaser 3 Scene<br/>(ImpostorShipScene, Figures, HUDs)"]
        Ctrl["ImpostorSessionController<br/>(Diffing, Hooks, Private State)"]
        TownCtrl["TownController<br/>(Socket.io Client, Heartbeat)"]
        
        UI -->|User Actions| Ctrl
        Scene -->|Station Overlap| Ctrl
        Ctrl -->|Emit Moves / Cmds| TownCtrl
    end

    subgraph Transport ["Socket.IO Event Layer"]
        Events["Socket.IO Transport<br/>(interactableUpdate, forceMove,<br/>privateUpdate)"]
    end

    subgraph Server ["Backend TownService (Node.js)"]
        Town["Town Host Core<br/>(Position Choke, Audio/Chat)"]
        Area["ImpostorArcadeArea<br/>(Lobby Lifecycle, Handoff)"]
        Game["ImpostorGame<br/>(Orchestrator, Rules, Win Eval)"]
        
        subgraph Subsystems ["Domain Subsystem Engines"]
            VisPolicy["SessionVisibilityPolicy<br/>(Matrix Filter, Ghost Hide)"]
            KillEng["KillFlow & KillValidator<br/>(Range Checks, Cooldowns)"]
            TaskMgr["TaskManager<br/>(Multi-Stage Stations, Quotas)"]
            MeetMgr["MeetingManager & VoteTally<br/>(Phase Machine, Anonymous)"]
        end
        
        Town -->|Host Bridge| Game
        Area -->|Lifecycle Delegation| Game
        Game --> VisPolicy
        Game --> KillEng
        Game --> TaskMgr
        Game --> MeetMgr
    end

    TownCtrl <-->|WebSocket| Events
    Events <-->|WebSocket| Town
```

---

## 2. Shared Protocol & Asymmetric State (Task 1.A1)

To protect game integrity against client-side memory inspection, Graveyard Shift enforces strict
**Asymmetric State Partitioning**. Secret information (such as assigned roles, teammate identities,
and personal task assignments) is completely omitted from the public room state broadcast.

### 2.1 State Division

- **Public Game State (`ImpostorGameState`):**
  Broadcast to all connected clients in the area via `interactableUpdate`. Contains public metadata
  such as `status`, `alivePlayers`, `deadPlayers`, `bodies` (corpse coordinates), `tasksCompleted`,
  `totalTasks`, `isMeetingActive`, `meetingPhase`, `hasVoted` (player IDs who have cast ballots),
  and `winner`. Role assignments are strictly omitted.
- **Private Game State (`ImpostorPrivateState`):**
  Dispatched privately to each player's individual socket via `impostorPrivateUpdate`. Contains
  confidential data:
  - `role`: `'Crewmate'` or `'Impostor'`.
  - `impostorTeammates`: Array of fellow Impostor player IDs (populated only for Impostors).
  - `tasks`: The player's assigned task list with station IDs and completion statuses.
  - `killCooldownEndsAt`: Absolute epoch millisecond timestamp when the kill cooldown expires.
  - `emergencyMeetingsRemaining`: The caller's remaining emergency meeting quota.

### 2.2 Player Moves & Commands

Clients interact with `ImpostorGame` through typed move payloads (`ImpostorMove`):
- `CompleteTask`: Submitted when a player finishes a station mini-game.
- `KillPlayer`: Issued by an Impostor targeting a nearby crewmate.
- `CallMeeting`: Triggered from the cafeteria emergency meeting button.
- `ReportBody`: Triggered when overlapping with a fallen crewmate's corpse.
- `CastVote`: Casts a ballot for a player ID or `'SKIP'`.

Host and lobby actions use interactable commands (`InteractableCommand`):
- `JoinGame`: Adds a player to the waiting room.
- `StartGame`: Initiates role assignment and transitions to the ship.
- `UpdateSettings`: Customizes match parameters (impostor count, cooldowns, task quotas).

### 2.3 Server-Authoritative Movement Handshake (`forceMove`)

Teleporting avatars for meeting discussions, cafeteria spawning, or kill executions poses race
conditions with buffered client movement packets. The server enforces an acknowledged handshake:

```mermaid
sequenceDiagram
    autonumber
    participant Client as Frontend (Phaser Scene)
    participant Server as TownService (SessionHost)

    Note over Server: Event occurs (e.g. Meeting Called, Kill Snap)
    Server->>Client: forceMove({ location, seq, reason })
    Note over Server: Suppress incoming playerMoved for client until ACK
    Note over Client: Freeze physics, snap sprite coordinates, center camera
    Client->>Server: forceMoveAck(seq)
    Note over Server: Restore regular movement processing
```

---

## 3. Visibility Layer, Movement & Elimination Engine (Task 4.B2)

The visibility system guarantees that living crewmates cannot see or hear eliminated players
(ghosts), while ghosts and spectators can observe all participants across the ship.

### 3.1 Visibility Matrix (`SessionVisibilityPolicy`)

Player visibility is governed by a pure matrix evaluator implementing `SessionVisibilityPolicy`:

| Viewer Class | Target: Living | Target: Ghost | Target: Town Bystander |
| :--- | :---: | :---: | :---: |
| **Living Crewmate** | Visible | **Hidden** | **Hidden** |
| **Living Impostor** | Visible | **Hidden** | **Hidden** |
| **Ghost (Eliminated)** | Visible | Visible | **Hidden** |
| **Spectator / Bystander** | Visible | Visible | Visible |

### 3.2 Position Emission Choke Point

All position broadcasts pass through a centralized filtering point in `Town._emitPlayerMoved()`:
1. When player $P$ moves, the server identifies the active `SessionVisibilityPolicy`.
2. For each connected socket $S$ belonging to player $V$, the server evaluates
   `policy.canSee(viewerID, movedPlayerID)`.
3. If `canSee` evaluates to `false`, the packet is completely dropped for that recipient.
4. When a player dies or meetings start/end, `Town.resyncPositions()` forces an immediate
   per-viewer snapshot broadcast, instantly stripping dead avatars from living players' screens.

### 3.3 Movement Heartbeat & Dead Reckoning

To prevent location spoofing, the client runs a 100 ms `MovementHeartbeat`. The backend
`PositionTracker` maintains continuous position estimates, bounding allowable displacement
against `SHIP_MOVEMENT_SPEED` (4 px/frame) and rejecting invalid coordinates.

### 3.4 Elimination Flow (`KillFlow` & `KillValidator`)

Eliminations are executed through `KillFlow.kill(killerID, victimID)`:
1. **Validation (`KillValidator`):** Verifies that the match is in progress, no meeting is active,
   the killer is a living Impostor whose cooldown has expired, the victim is a living Crewmate,
   and Euclidean distance satisfies $D \le 80\text{ px}$.
2. **Ghost Shield Check (`GhostShield`):** If a ghost has shielded the target, the kill is
   intercepted. The killer's cooldown resets to full, the shield shatters, but the victim survives.
3. **State Mutation:** If unshielded, the victim is marked dead, their corpse (`KillBody`) is added
   to public state, the killer is snapped to the victim's location via `forceMove`, and
   `resyncPositions()` is dispatched to turn the victim invisible to living crew.

```mermaid
sequenceDiagram
    autonumber
    participant K as Impostor Client
    participant S as Server (KillFlow)
    participant V as Victim Client
    participant G as Ghost Shield

    K->>S: move: KillPlayer(victimID)
    S->>S: KillValidator: verify role, range <= 80px, cooldown
    alt Victim is Shielded
        S->>G: breakIfShielded(victimID)
        Note over S: Kill consumed! Cooldown resets. Nobody dies.
        S-->>K: privateState: killCooldownEndsAt (Reset)
    else Legal Unshielded Kill
        S->>S: Mark victim dead & spawn corpse body
        S->>K: forceMove(victimLocation, 'KILL')
        S->>S: Town.resyncPositions()
        Note over V: Victim becomes Ghost; hidden from living crew
        S-->>K: privateState: killCooldownEndsAt (Reset)
    end
```

---

## 4. Task System & Minigame Engines (Task 4.C2)

The task subsystem tracks individual crewmate assignments and aggregate team progress toward a
task-based victory.

### 4.1 Task Manager Architecture

- **Backend `TaskManager`:** Manages server-authoritative task pools and station assignments. It
  validates station order, enforces task quotas, recalculates totals upon player disconnects, and
  evaluates the task victory condition ($tasksCompleted \ge totalTasks$).
- **Frontend `TaskManager`:** Maintains client-side instances of active `TaskEngine` minigames,
  driving interactive modals and station highlight glows in `ImpostorShipScene`.

### 4.2 Multi-Station & Multi-Stage Tasks

Tasks are modeled as ordered or unordered stages:
- **Fix Wiring (Multi-station Ordered):** Assigned exactly 3 stations chosen randomly from 6
  shipwide panels (`FixWiring1` through `FixWiring6`). Stations must be completed in strict
  assigned numerical sequence.
- **Download Data (Multi-stage Sequential):** Stage 1 requires downloading data from one assigned
  room (`DownloadData1`, `2`, `4`, `5`, or `6`). Stage 2 directs the player to Weapons
  (`DownloadData3`) to upload the acquired data.
- **Fuel Engines (Multi-station Two-Stage):** Stage 1 requires filling the fuel can at Storage
  (`Fuel`). Stage 2 requires fueling both Upper and Lower Engines.
- **Single-Station Puzzles:** Unlock Manifolds (scrambled 1–10 keypad), Swipe Card, Prime Shields,
  Clean O2 Filter, Calibrate Distributor, and Clear Asteroids.

### 4.3 Task Progress Calibration

The total task quota is dynamically calibrated based on active crewmate count:
$$\text{totalTasks} = \text{crewmateCount} \times \text{tasksPerCrewmate}$$

If a crewmate disconnects mid-game, their incomplete tasks are automatically subtracted from
`totalTasks`, ensuring the match remains winnable for the remaining crew.

---

## 5. Meetings, Voting & Audio/Chat Filtering (Task 5.D2)

When an emergency meeting is called or a dead body is reported, normal gameplay is paused and
players gather in the cafeteria to deduce the Impostors' identities.

### 5.1 Meeting Lifecycle State Machine

Emergency meetings are orchestrated by `MeetingManager`, cycling through three phases:

```mermaid
stateDiagram-v2
    [*] --> DISCUSSION: Emergency Button / Report Body
    
    state DISCUSSION {
        direction LR
        timer1: Discussion Timer Ticking
        voting_locked: Voting Buttons Disabled
    }
    
    DISCUSSION --> VOTING: Discussion Timer Expires
    
    state VOTING {
        direction LR
        timer2: Voting Timer Ticking
        cast_ballots: Players Cast Votes
        has_voted: hasVoted List Updates Publicly
        secret_target: Vote Targets Kept Confidential
    }
    
    VOTING --> RESULTS: All Alive Players Voted / Timer Expires
    
    state RESULTS {
        direction LR
        tally: Pure VoteTally Evaluated
        reveal_votes: All Votes Disclosed
        eject_actor: Ejected Player / Tie / Skip Revealed
    }
    
    RESULTS --> [*]: Ejection Animation Complete
```

### 5.2 Pure Vote Tallying (`VoteTally`)

At the conclusion of voting, `tallyVotes()` calculates the outcome:
- **Plurality Victory:** The player receiving the strict plurality of votes is ejected.
- **Tie Resolution:** If two or more players receive equal highest votes, no ejection occurs
  (`'TIE'`).
- **Skip Plurality:** If `'SKIP'` receives equal or higher votes than any player, no ejection
  occurs (`'SKIP'`).
- **Non-Voters:** Players who fail to vote before timer expiry are treated as abstentions and do
  not count toward the skip total.

### 5.3 Communication Filters

During a live game, player communication is partitioned by `Town` filters:
1. **Audio Isolation (`nearbyPlayers()`):**
   - In standard play, players use Covey.Town proximity audio.
   - Ghosts are silenced to living players.
   - During meetings, proximity constraints are bypassed: all living and ghost players in the
     match receive global audio coverage across the meeting room.
2. **Text Chat Filtering:**
   - In-game chat messages are routed strictly between match participants.
   - Ghosts can chat freely with fellow ghosts without alerting living crew.
   - Living crewmates can send text messages only during active meetings.

---

## 6. Match Orchestration & Win Conditions (Task 4.A1)

`ImpostorGame` serves as the central session coordinator, managing lobby state transitions,
map automation, and continuous win condition verification.

### 6.1 Match Lifecycle

1. **`WAITING_FOR_PLAYERS`:** Players gather in the arcade area. Host customizes settings.
2. **`WAITING_TO_START`:** Minimum player count reached (4+ players). Host clicks Start Game.
3. **`IN_PROGRESS`:**
   - `RoleAssigner` distributes secret roles (using seeded RNG for determinism).
   - `TaskManager` assigns balanced task quotas to Crewmates.
   - Players are teleported to the 10 cafeteria meeting seats via `forceMove`.
   - The animated lobby blast door seals the spawn room (`Task DS-3`).
4. **`OVER`:** Match concludes. Blast doors reopen. Full roster and winner are revealed.

### 6.2 Win Condition Matrix

The win evaluator checks four terminal conditions after every elimination, vote, and disconnect:

| Condition | Winner | Reason Code | Rule Summary |
| :--- | :---: | :---: | :--- |
| **Tasks Done** | Crewmates | `TASKS_COMPLETED` | $\text{tasksCompleted} \ge \text{totalTasks}$ |
| **Impostors Out** | Crewmates | `IMPOSTORS_ELIMINATED` | All living Impostors eliminated. |
| **Impostor Majority** | Impostors | `IMPOSTOR_MAJORITY` | Living Impostors $\ge$ Crewmates. |
| **Opponent Drop** | Survivors | `OPPONENT_DISCONNECT` | An entire opposing team disconnects. |

---

## 7. Subsystem Verification & Source Reference

| Subsystem | Source Location | Test Suite |
| :--- | :--- | :--- |
| **Shared Contracts** | `shared/types/CoveyTownSocket.d.ts` | `ImpostorSessionController.test.ts` |
| **Visibility Policy** | `townService/.../visibility/` | `SessionVisibilityPolicy.test.ts` |
| **Kill & Shield** | `townService/.../kills/` | `KillFlow.test.ts`, `GhostShield.test.ts` |
| **Task Manager** | `townService/TaskManager.ts` | `TaskManager.test.ts`, `WiringEngine.test.ts` |
| **Meeting Mgr** | `MeetingManager.ts` | `MeetingManager.test.ts`, `VoteTally.test.ts` |
| **Game Session** | `townService/.../ImpostorGame.ts` | `ImpostorGame.test.ts` |
| **Ship Scene** | `ImpostorShipScene.ts` | `LobbyScreen.test.tsx`, `MeetingModal.test.tsx` |

---
*Assisted-By: Antigravity (Google DeepMind Gemini)*
