# Task System & Mini-Game Architecture (Task 4.C2)

## 1. Overview

The Graveyard Shift task system allows Crewmates to complete assigned
tasks throughout the spaceship. Each task is associated with one or more
ship stations and may require completing multiple stages in a particular
order.

The system separates task logic from presentation and game-wide
progress tracking:

-   **TaskEngine:** Defines the basic interface for implementing task
    logic.
-   **Mini-Game Implementation:** Handles the rules and interactions
    specific to an individual task.
-   **Task UI:** Displays the mini-game, instructions, and completion
    feedback.
-   **Frontend TaskManager:** Lives in
    `frontend/src/classes/impostor/tasks/TaskManager.ts` and defines
    `registerTask` and `assignTasks` for client-side task definitions.
    The running game does not currently use it, and only its own test
    imports it. The ship scene creates task screens through `_taskFor`
    and keeps them in `_tasks`, so new mini-games do not need to be
    registered here.
-   **Backend TaskManager:** Lives in
    `townService/src/town/impostor/TaskManager.ts`. Tracks player
    assignments, validates station completion, and maintains task
    progress.
-   **Task HUD:** Displays the player's assigned tasks and the overall
    Crewmate progress bar.

The server is authoritative for task assignments and match progress. The
client handles mini-game interactions and reports completed stations to
the server.

## 2. TaskEngine Interface

Originally introduced in Task 2.C2, the TaskEngine interface provides a
common contract for task-specific logic.

The interface requires two methods:

-   **isComplete():** Returns whether the task has been completed.
-   **reset():** Resets the task to its initial state.

Individual engines can expose additional properties and methods required
by their mini-game.

The engine does not need to know how its task is displayed. Its
responsibility is to enforce the rules and report completion.

## 3. Task Assignments and List Format

Tasks are assigned individually to Crewmates. Each logical task has a
unique identifier and one or more associated ship stations.

The assignment system supports both single-station tasks and multi-stage
tasks.

### 3.1 Single-Station Tasks

A single-station task requires the player to complete one particular
station. Its assignment identifies the logical task and the associated
station.

Each station represents an independent task instance, and completing one
does not automatically complete other stations.

### 3.2 Multi-Stage Tasks

Some tasks require visiting multiple stations. These assignments are
organized into an ordered list of stages.

Each stage specifies:

-   Which ship stations are available for that stage.
-   How many stations must be completed before progressing.
-   Whether stations must be completed in a particular order.
-   Which stations have already been completed.

The backend represents these requirements using `TaskDefinition` and
`TaskStage`. A `TaskDefinition` contains a task identifier and its
stages. Each `TaskStage` contains the available `stationIds`, the
`requiredCount`, and an optional `ordered` property.

For example, the structures are represented as:

```ts
interface TaskDefinition {
  id: string;
  stages: TaskStage[];
}

interface TaskStage {
  stationIds: string[];
  requiredCount: number;
  ordered?: boolean;
}
```

The overall assignment also has a unique identifier for the logical
task.

For example, Download Data has two stages. In the first stage, the
player downloads data from one of several available consoles:
DownloadData1, DownloadData2, DownloadData4, DownloadData5, or
DownloadData6. The player must complete one of these stations. In the
second stage, the player must upload that data at DownloadData3 in
Admin. Completing the first stage unlocks the second.

### 3.3 Assignment and Progress Tracking

The backend TaskManager maintains player assignments and completion
progress.

The shared `ImpostorTask` type defines the client-facing task
representation. It includes the following properties:

- `taskID`: The identifier of the logical task.
- `name`: The task's display name.
- `completed`: Whether the logical task has been completed.
- `stationIds`: The stations associated with the task.
- `completedStations`: The stations already completed.
- `requiredCount`: The total number of stations the player must finish for
  this task (the sum of each server `TaskStage.requiredCount`, set in
  `getPlayerTasks`).

Each server `TaskStage` also has its own `requiredCount`
(`townService/src/town/impostor/TaskManager.ts`), used to decide when that
stage is finished.

A player's assigned tasks and completion information are included in
their private game state. This prevents other players from accessing
confidential task assignments.

Public game state only exposes aggregate progress through the number of
completed tasks and the total number of tasks.

The overall progress bar is calculated from the completed-task count and
total-task count.

The total task quota is based on the number of active Crewmates and the
configured tasks-per-player setting.

When a player disconnects, `removePlayer` deletes their entire task
assignment. `ImpostorGame` recalculates `tasksCompleted` and
`totalTasks` from the remaining assignments and checks the task
victory condition again.

Impostors receive fake task assignments created on the server and
included in their private game state through `tasksForPlayer`.
However, the `CompleteTask` handler ignores completion moves from
players who are not Crewmates, so fake tasks cannot contribute to the
Crewmates' victory condition.

## 4. Mini-Game Integration

Each task mini-game is implemented separately so that new tasks can be
added without changing the core task assignment system.

The client-side ship scene connects map stations to their corresponding
task implementations.

### 4.1 Task Interaction Flow

The general interaction flow is:

1.  The player approaches an available task station.
2.  The station becomes interactable and displays its interaction
    prompt.
3.  The player activates the station.
4.  The corresponding mini-game opens.
5.  The player completes the mini-game.
6.  The task implementation records local completion.
7.  The client reports the completed station through the session
    controller.
8.  The server validates the completion against the player's assignment
    and updates overall progress.
9.  Updated private and public state refreshes the task list and
    progress bar.

The server remains authoritative. Completing a mini-game locally does
not independently award progress toward a Crewmate victory.

### 4.2 Adding a New Mini-Game

To add another mini-game, the following components must be implemented
and connected.

**Step 1: Implement the task engine**

Create a new engine that follows the TaskEngine interface, defined in
`frontend/src/classes/impostor/tasks/TaskEngine.ts`. It must
provide completion checking and reset functionality while implementing
any additional methods or properties required by the mini-game.

Keep the task rules separate from the visual presentation.

**Step 2: Create the mini-game interface**

Create a task component that implements the ShipTask interface, defined
in `frontend/src/classes/impostor/tasks/ShipTask.ts`. It should use the
engine to validate actions, display progress and completion feedback,
and support opening and closing the task.

The interface should not independently modify server task progress.

**Step 3: Connect the task to its station**

Register the new task in the ship scene's `_taskFor(station)` method
in `frontend/src/components/Town/ImpostorShipScene.ts`. This determines
which mini-game implementation should be created for each map station.

The task class's `static preload(scene)` method must also be called from
the scene's `preload()` so that its required assets are loaded.

The station's map object name must match the identifier used by the task
assignment system.

If multiple stations share the same mini-game, they can use the same
implementation with separate instances.

For paired interactions that require an earlier step, `_isReady`
gates access to the next interaction. This is used by tasks such as
Download Data and the later Fuel Engines steps.

Which stations open during a match is decided on the client by
`stationsToDo` in `frontend/src/classes/impostor/highlights/StationReach.ts`,
which the scene's `_allowedStations()` uses. It opens only the next station
of each task, except that the last two stations of `Fuel` and `AlignEngines`
open in any order. If a new task's last stage takes several stations in any
order, add an entry for it to `anyOrderTail` in that file. Without one, only
one station opens at a time.

**Step 4: Add the task to the assignment pool**

Add the logical task and its associated stations to `TASK_POOL` in
`townService/src/town/games/ImpostorGame.ts`.

For multi-stage tasks, specify the available stations and completion
requirements for each stage.

Ensure that the assignment configuration matches the station names used
in the ship map. `assignPlayerTasks` rejects duplicate station IDs
across the task pool and throws an error if the requested number of
tasks exceeds the available pool size.

**Step 5: Connect completion reporting**

For a new task, the mini-game should set its `isCompleted` state to
`true` when the player successfully completes it. The ship scene checks
it and reports each station once through the session controller.
Unlock Manifolds is the exception: it calls `completeTask` from its
own callback.

The session controller uses `completeTask(taskID)` in
`ImpostorSessionController.ts` to send a `CompleteTask` move to the
server. The `taskID` sent in this move represents the station ID, not
the logical task ID.

The server checks whether the station belongs to the player's assignment
and whether the completion is valid before updating progress.

Never directly increment the public task progress from the frontend.

**Step 6: Add tests**

Tests should cover:

-   Initial task state.
-   Correct and incorrect player interactions.
-   Completion conditions.
-   Reset behavior.
-   Multi-stage progression, if applicable.
-   Interface completion and dismissal behavior.
-   Integration with task completion reporting.

## 5. Task HUD and Progress Display

The task HUD provides two separate views of progress.

**Personal Task List**

Displays the current player's assigned tasks and their completion
status. Station ordering and availability are determined by the player's
private task assignments.

The backend's `markStationComplete` method validates that the station is
assigned to the player and that the required stage ordering is
satisfied. On the client, two checks enforce ordering. `stationsToDo`
(in `StationReach.ts`, used by the scene's `_allowedStations()`) opens
only the next station of each task, with the any-order tail described
in Step 3. The `_isReady` check also gates paired interactions that
require an earlier step.

**Team Task Bar**

Displays aggregate Crewmate progress using the publicly available
completed-task and total-task counts.

The frontend updates the HUD by passing a `TaskHudView` to
`TaskHud.update()`. The view contains the player's task lines, role,
and overall crew task completion share. The HUD redraws the task list
when its contents change and animates the progress bar when the
completion share increases.

The HUD updates without requiring the player to reopen a task or
refresh the scene.

## 6. Important Implementation Rules

When extending the task system, maintain the following rules:

-   Keep task-specific rules inside their respective engines.
-   Keep mini-game presentation separate from task logic.
-   Use consistent station identifiers between the ship map and task
    assignments.
-   Register any-order final stages in `anyOrderTail` so all of their
    stations open.
-   Let the backend validate station completion.
-   Never increment public task progress directly from the frontend.
-   Keep personal assignments in private game state.
-   Ensure impostor fake tasks never contribute to task victory.
-   Reset task state between matches.
-   Do not report sabotage fixes as normal task completions. (The
    Sabotage move is still a stub until task 5.D1.)

These rules allow new mini-games and task types to be added without
rewriting the task assignment, session, or HUD systems.