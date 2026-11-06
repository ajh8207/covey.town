# Remaining ship tasks: design (Nov 6, 2026)

Scope: the 13 tasks whose consoles are painted in the ship but had no station or screen. Sabotage
fixes (Reactor scanners, Comms) and the Security cameras are separate, later pieces.

Pattern: each task has a pure engine with unit tests, socket positions in a layout file, and a
panel screen on the shared TaskPanelFrame. Panels are SVG on the art kit bezel (Job AB), except
thrusters and gyro (Job D) and the chute (Job AA, reused). Submit Scan has no panel.

Map: 16 new TaskStation objects (13 tasks, counting the three outlets as step 2 of Divert Power and
both engines for Align), each on open floor in front of its console.

Rules agreed with Kush:
- Divert Power: the switchboard picks one random room; only that room's outlet becomes ready.
- Empty Garbage and Empty Chute are step 1; the Storage hatch is ready only after one of them.
- Inspect Sample: 20 seconds, keeps running while the panel is closed.
- Submit Scan: only on the pad, 8 seconds, seen only by this player for now. The player is held in
  place during the scan, and ESC cancels it.
- The helm is one sprite: Chart Course uses its top half, Stabilize Steering its bottom half.
